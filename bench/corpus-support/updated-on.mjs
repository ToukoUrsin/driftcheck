// Sets lastEdited in web/public/support.json to the date each article shows as "Updated on" (its dateModified),
// read live from support.atlassian.com. The sitemap lastmod used before is not the date readers see.
// Usage: node bench/corpus-support/updated-on.mjs
import fs from 'node:fs';
const F = new URL('../../web/public/support.json', import.meta.url);
const rows = JSON.parse(fs.readFileSync(F, 'utf8'));
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36' };
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const seen = new Map(); let changed = 0, failed = 0;
for (const r of rows) {
  const u = r.liveUrl || r.url;
  if (!seen.has(u)) {
    let d = null;
    for (let i = 0; i < 3 && !d; i++) { try { const t = await (await fetch(u, { headers: UA })).text(); d = ((/itemProp="dateModified" content="([^"]+)"/i.exec(t) || [])[1] || '').slice(0, 10) || null; } catch {} if (!d) await sleep(1500 * (i + 1)); }
    seen.set(u, d); await sleep(200);
  }
  const d = seen.get(u);
  if (!d) { failed++; continue; }
  if (r.lastEdited !== d) { r.lastEdited = d; changed++; }
}
fs.writeFileSync(F, JSON.stringify(rows));
console.error(JSON.stringify({ articles: seen.size, rows: rows.length, changed, failed, at: new Date().toISOString() }));
