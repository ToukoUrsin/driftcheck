// Downloads the public Apache Confluence pages and Jira issues that the benchmark measures.
// Usage: node bench/fetch-apache.mjs <outDir> [SPACE:titlePrefix ...]
// Defaults: Kafka release plans + KIPs, Flink FLIPs. Read-only public REST, no auth, polite pacing.
import fs from 'node:fs/promises';
import path from 'node:path';

const out = process.argv[2] || 'data/apache';
const specs = process.argv.slice(3).length ? process.argv.slice(3) : ['KAFKA:Release Plan', 'KAFKA:KIP-', 'FLINK:FLIP-'];
const CW = 'https://cwiki.apache.org/confluence/rest/api';
const UA = { 'User-Agent': 'driftcheck-benchmark (public data research)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { ...UA, Accept: 'application/json' } });
      if (r.ok) return await r.json();
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
      throw new Error(r.status + ' ' + url);
    } catch (e) { if (i === tries - 1) throw e; await sleep(2000 * (i + 1)); }
  }
}

await fs.mkdir(path.join(out, 'pages'), { recursive: true });
const index = [];
for (const spec of specs) {
  const [space, prefix] = spec.split(':');
  let start = 0;
  for (;;) {
    const cql = 'space=' + space + ' and type=page and title ~ "' + prefix.replace(/-$/, '') + '"';
    const j = await get(CW + '/content/search?cql=' + encodeURIComponent(cql) + '&limit=50&start=' + start + '&expand=body.storage,version');
    for (const p of j.results) {
      if (!p.title.toLowerCase().startsWith(prefix.toLowerCase())) continue;
      const rec = { id: p.id, space, title: p.title, url: 'https://cwiki.apache.org/confluence/pages/viewpage.action?pageId=' + p.id, lastEdited: p.version?.when, storage: p.body?.storage?.value || '' };
      await fs.writeFile(path.join(out, 'pages', p.id + '.json'), JSON.stringify(rec));
      index.push({ id: p.id, space, title: p.title, lastEdited: rec.lastEdited });
    }
    process.stderr.write(spec + ' ' + (start + j.results.length) + '\n');
    if (j.results.length < 50) break;
    start += 50;
    await sleep(300);
  }
}
await fs.writeFile(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log('pages', index.length);
