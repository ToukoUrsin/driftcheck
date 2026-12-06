// Fetches every public page on confluence.atlassian.com (Atlassian's product docs and knowledge base)
// that cites a work item on Atlassian's public Jira (jira.atlassian.com), and those work items.
// Usage: node bench/fetch-atlassian.mjs OUTDIR
import fs from 'node:fs';
const OUT = process.argv[2] || 'data/atlassian';
fs.mkdirSync(OUT, { recursive: true });
const UA = { 'User-Agent': 'driftcheck-bench/1.0 (+https://hk-codegeist2026.fly.dev)', Accept: 'application/json' };
export const PROJECTS = ['JRASERVER', 'JSWSERVER', 'JSDSERVER', 'CONFSERVER', 'BSERV', 'BAM', 'CWD', 'JRACLOUD', 'CONFCLOUD', 'JSDCLOUD', 'JSWCLOUD'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: UA }); if (r.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; } if (!r.ok) return null; return await r.json(); } catch { await sleep(1500 * (i + 1)); }
  }
  return null;
}
const pages = new Map();
for (const proj of PROJECTS) {
  let start = 0, n = 0;
  for (;;) {
    const u = 'https://confluence.atlassian.com/rest/api/content/search?limit=50&start=' + start + '&expand=body.storage,version,space&cql=' + encodeURIComponent('type=page and text~"' + proj + '"');
    const j = await get(u);
    if (!j || !j.results || !j.results.length) break;
    for (const p of j.results) if (!pages.has(p.id)) pages.set(p.id, { id: p.id, title: p.title, space: p.space?.key, spaceName: p.space?.name, edited: p.version?.when, url: 'https://confluence.atlassian.com' + p._links.webui, storage: p.body?.storage?.value || '' });
    n += j.results.length; start += j.results.length;
    if (j.results.length < 50 || start >= 3000) break;
  }
  console.error(proj, n, 'pages; total unique', pages.size);
}
fs.writeFileSync(OUT + '/pages.json', JSON.stringify([...pages.values()]));
const keyRe = new RegExp('\\b(' + PROJECTS.join('|') + ')-\\d+\\b', 'g');
const keys = new Set();
for (const p of pages.values()) for (const m of p.storage.matchAll(keyRe)) keys.add(m[0]);
const all = [...keys];
const issues = {};
const fields = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype,updated,created,statuscategorychangedate';
for (let i = 0; i < all.length; i += 100) {
  const chunk = all.slice(i, i + 100);
  const j = await get('https://jira.atlassian.com/rest/api/2/search?maxResults=100&fields=' + fields + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'));
  if (j && j.issues) for (const it of j.issues) issues[it.key] = it;
  else for (const k of chunk) { const one = await get('https://jira.atlassian.com/rest/api/2/issue/' + k + '?fields=' + fields); if (one) issues[one.key] = one; }
  if (i % 1000 === 0) console.error('issues', Object.keys(issues).length, '/', all.length);
}
fs.writeFileSync(OUT + '/issues.json', JSON.stringify(issues));
fs.writeFileSync(OUT + '/fetched.json', JSON.stringify({ at: new Date().toISOString(), pages: pages.size, keys: all.length, issues: Object.keys(issues).length }));
console.error('done', pages.size, 'pages', all.length, 'keys', Object.keys(issues).length, 'issues');
