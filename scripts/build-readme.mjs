// Regenerates README.md from career.yaml (in the portfolio repo) + live GitHub data.
// Usage: node scripts/build-readme.mjs [path/to/career.yaml]
//   With no path, career.yaml is fetched from the public portfolio repo.
//   Set GITHUB_TOKEN for higher API limits (GitHub Actions provides one).
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';

const OWNER = 'sunbeam20';
const CAREER_URL = `https://raw.githubusercontent.com/${OWNER}/${OWNER}.github.io/main/career.yaml`;

const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'profile-readme-builder' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const gh = async (path) => {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status}`);
  return res.json();
};

const yamlText = process.argv[2]
  ? readFileSync(process.argv[2], 'utf8')
  : await (await fetch(CAREER_URL)).text();
const c = parse(yamlText);
const p = c.profile;

// ── live data ───────────────────────────────────────────────
const repos = (await gh(`/users/${OWNER}/repos?per_page=100&type=owner`))
  .filter((r) => !r.fork && !r.private && r.name !== OWNER);
const byName = Object.fromEntries(repos.map((r) => [r.name, r]));

// Language share by bytes across public repos (skip coursework-free noise like HTML/CSS)
const langBytes = {};
for (const r of repos) {
  const langs = await gh(`/repos/${OWNER}/${r.name}/languages`);
  for (const [l, b] of Object.entries(langs)) {
    if (['HTML', 'CSS', 'SCSS', 'Blade', 'Shell', 'Dockerfile'].includes(l)) continue;
    langBytes[l] = (langBytes[l] || 0) + b;
  }
}
const totalBytes = Object.values(langBytes).reduce((a, b) => a + b, 0) || 1;
const topLangs = Object.entries(langBytes).sort((a, b) => b[1] - a[1]).slice(0, 6);

// Latest releases across repos
const releases = [];
for (const r of repos) {
  const rel = await gh(`/repos/${OWNER}/${r.name}/releases?per_page=1`).catch(() => []);
  if (rel[0]) releases.push({ repo: r.name, tag: rel[0].tag_name, url: rel[0].html_url, date: rel[0].published_at.slice(0, 10) });
}
releases.sort((a, b) => b.date.localeCompare(a.date));

// ── badges ──────────────────────────────────────────────────
const LOGOS = {
  TypeScript: ['3178C6', 'typescript'], JavaScript: ['F7DF1E', 'javascript', 'black'], React: ['61DAFB', 'react', 'black'],
  'Next.js': ['000000', 'nextdotjs'], 'Vue 3': ['4FC08D', 'vuedotjs'], 'Tailwind CSS': ['06B6D4', 'tailwindcss'],
  'Redux Toolkit': ['764ABC', 'redux'], 'Node.js': ['339933', 'nodedotjs'], Express: ['000000', 'express'],
  Laravel: ['FF2D20', 'laravel'], PHP: ['777BB4', 'php'], Prisma: ['2D3748', 'prisma'], Oracle: ['F80000', 'oracle'],
  PostgreSQL: ['4169E1', 'postgresql'], MySQL: ['4479A1', 'mysql'], MongoDB: ['47A248', 'mongodb'],
  Python: ['3776AB', 'python'], Selenium: ['43B02A', 'selenium'], 'Google Apps Script': ['4285F4', 'google'],
  Zapier: ['FF4A00', 'zapier'], Java: ['007396', 'openjdk'], 'C++': ['00599C', 'cplusplus'], Git: ['F05032', 'git'],
  Vercel: ['000000', 'vercel'],
};
const badge = (name) => {
  const [color, logo, logoColor = 'white'] = LOGOS[name] ?? ['555555', ''];
  const label = encodeURIComponent(name.replace(/-/g, '--').replace(/ /g, '_'));
  return `![${name}](https://img.shields.io/badge/-${label}-${color}?logo=${logo}&logoColor=${logoColor})`;
};

// ── render ──────────────────────────────────────────────────
const bar = (pct) => '█'.repeat(Math.round(pct / 4)) + '░'.repeat(25 - Math.round(pct / 4));
const featured = c.projects.filter((x) => x.public && x.featured);
const recent = repos.filter((r) => !/^coursework/i.test(r.description ?? '')).sort((a, b) => b.pushed_at.localeCompare(a.pushed_at)).slice(0, 5);

const out = [];
out.push(`# Hi, I'm ${p.short_name} 👋`, '');
out.push(`**${p.title}** · ${p.location}. ${p.tagline}`, '');
out.push(p.summary.trim(), '');
const links = [`🌐 [Portfolio](${p.site_url})`, `💼 [LinkedIn](${p.links.linkedin})`];
if (p.links.facebook) links.push(`📘 [Facebook](${p.links.facebook})`);
if (p.email) links.push(`✉️ [Email](mailto:${p.email})`);
out.push(links.join(' · '), '');
if (p.available_for_freelance) out.push(`> 🟢 **Open to freelance projects:** business web apps, ERP modules, inventory & POS, ecommerce and automation. [Get in touch](${p.site_url}/#contact).`, '');

out.push('## Featured projects', '', '| Project | What it is | Stack | Links |', '|---|---|---|---|');
for (const f of featured) {
  const r = f.repo && byName[f.repo];
  const l = [];
  if (f.demo) l.push(`[Live](${f.demo})`);
  if (r) l.push(`[Code](${r.html_url})`);
  if (r?.stargazers_count) l.push(`★ ${r.stargazers_count}`);
  out.push(`| **${f.name}** | ${f.summary} | ${(f.stack ?? []).slice(0, 4).join(', ')} | ${l.join(' · ') || '—'} |`);
}
out.push('');

out.push('## Recently active', '');
for (const r of recent) out.push(`- [**${r.name}**](${r.html_url})${r.description ? ` – ${r.description}` : ''} <sub>(${r.pushed_at.slice(0, 10)})</sub>`);
out.push('');

if (releases.length) {
  out.push('## Latest releases', '');
  for (const r of releases.slice(0, 5)) out.push(`- [${r.repo} ${r.tag}](${r.url}) <sub>(${r.date})</sub>`);
  out.push('');
}

out.push('## Experience', '');
for (const e of c.experience) {
  const when = e.start === e.end ? `${e.start}` : `${e.start} – ${e.end}`;
  out.push(`- **${e.role}**, ${e.company} (${when})${e.highlights?.[0] ? ` – ${e.highlights[0]}` : ''}`);
}
for (const ed of c.education ?? []) out.push(`- 🎓 ${ed.degree ? `${ed.degree}, ` : ''}${ed.school}`);
out.push('');

out.push('## Tech', '');
out.push(Object.values(c.skills).flat().filter((s) => LOGOS[s]).map(badge).join('\n'), '');

if (topLangs.length) {
  out.push('<details><summary><b>Languages across my public repos</b></summary>', '', '```text');
  for (const [l, b] of topLangs) {
    const pct = (b / totalBytes) * 100;
    out.push(`${l.padEnd(12)} ${bar(pct)} ${pct.toFixed(1).padStart(5)}%`);
  }
  out.push('```', '</details>', '');
}

out.push(`<sub>This README is regenerated automatically from my [career.yaml](https://github.com/${OWNER}/${OWNER}.github.io/blob/main/career.yaml) and live GitHub data.</sub>`, '');

writeFileSync(new URL('../README.md', import.meta.url), out.join('\n'));
console.log(`README.md written: ${featured.length} featured, ${recent.length} recent, ${releases.length} releases, ${topLangs.length} languages`);
