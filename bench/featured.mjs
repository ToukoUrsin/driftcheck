// Builds web/public/featured.json (cached results for the demo's example pages) and
// web/public/flags.json (every serious flag with its hand grade) from measure + grades output.
// Usage: node bench/featured.mjs results.json bench/precision-grades.json
import { readFileSync, writeFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const g = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const issues = JSON.parse(readFileSync(process.argv[2].replace(/results\.json$/, 'issues.json'), 'utf8'));
const PICK = (process.env.PICK || '').split(',').filter(Boolean);
const byId = new Map(r.pages.map((p) => [p.id, p]));
const slim = (k) => { const i = issues.issues[k]; if (!i) return null; const f = i.fields; return { key: k, url: 'https://issues.apache.org/jira/browse/' + k, summary: f.summary, status: f.status?.name, resolution: f.resolution?.name || null, fixVersions: (f.fixVersions || []).map((v) => v.name) }; };
const pages = PICK.map((id) => byId.get(id)).filter(Boolean).map((p) => ({ id: p.id, title: p.title, space: p.space, url: p.url, lastEdited: p.lastEdited, rows: p.claims.filter((c) => c.result && c.result.verdict !== 'unknown').map((c) => ({ ...c, issue: slim(c.result.key || c.keys[0]) })) }));
writeFileSync('web/public/featured.json', JSON.stringify({ checkedAt: r.fetchedAt, pages }));
writeFileSync('web/public/flags.json', JSON.stringify({ checkedAt: r.fetchedAt, method: g.method, items: g.items }, null, 1));
console.log('featured', pages.length, 'flags', g.items.length);
