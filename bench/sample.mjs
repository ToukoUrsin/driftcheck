// Draws a seeded random sample of serious disagreements for hand-checking.
// Usage: node bench/sample.mjs results.json [seed] [n]
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let s = +(process.argv[3] || 20261203); const n = +(process.argv[4] || 40);
const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const all = r.pages.flatMap((p) => p.claims.filter((c) => c.result?.verdict === 'disagree' && c.result.severity === 3).map((c) => ({ p, c })));
const idx = all.map((_, i) => i);
for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
console.log(JSON.stringify(idx.slice(0, n).map((i) => { const { p, c } = all[i]; return { id: p.id + ':' + c.id, page: p.title, url: p.url, kind: c.kind, page_says: c.value, context: String(c.context || '').slice(0, 160), issue: c.result.key, jira_says: c.result.jira }; }), null, 1));
