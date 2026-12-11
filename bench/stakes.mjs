// Who waits on the bugs the 191 articles misreport: votes, watchers and comments on jira.atlassian.com, fetched today.
// Usage: node bench/stakes.mjs > bench/corpus-support/stakes.json
import fs from 'node:fs';
const rows = JSON.parse(fs.readFileSync(new URL('../web/public/support.json', import.meta.url), 'utf8'));
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: 'application/json' };
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const get = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404 || r.status === 403) return null; } catch {} await sleep(1500 * (i + 1)); } return null; };
const byKind = {};
for (const r of rows) (byKind[r.kind] ||= new Set()).add(r.key);
const out = { fetched_at: new Date().toISOString(), source: 'web/public/support.json (the 211 confirmed lines)', kinds: {} };
for (const [kind, keys] of Object.entries(byKind)) {
  let votes = 0, watchers = 0, after = 0, withAfter = 0, read = 0;
  for (const k of keys) {
    const t = await get('https://jira.atlassian.com/rest/api/2/issue/' + k + '?fields=votes,watches,resolutiondate');
    await sleep(250);
    if (!t) continue; read++;
    votes += t.fields.votes?.votes || 0; watchers += t.fields.watches?.watchCount || 0;
    const res = t.fields.resolutiondate;
    if (res) {
      const c = await get('https://jira.atlassian.com/rest/api/2/issue/' + k + '/comment?maxResults=1000'); await sleep(250);
      const n = (c?.comments || []).filter((x) => x.created > res).length; after += n; if (n) withAfter++;
    }
  }
  out.kinds[kind] = { work_items: keys.size, readable: read, votes, watchers, comments_after_resolution: after, work_items_with_comments_after_resolution: withAfter };
}
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
