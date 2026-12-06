// Votes and watchers on jira.atlassian.com for the work items cited by the live wall statements.
// Usage: node bench/votes-kb.mjs > bench/corpus-kb/votes.json
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const wall = JSON.parse(fs.readFileSync(path.join(here, 'corpus-kb', 'wall.json'), 'utf8'));
const keys = [...new Set(wall.filter((w) => w.liveStale).map((w) => w.key))];
const out = {};
for (let i = 0; i < keys.length; i += 40) {
  const ch = keys.slice(i, i + 40);
  const u = 'https://jira.atlassian.com/rest/api/2/search?maxResults=50&fields=votes,watches&jql=' + encodeURIComponent('key in (' + ch.join(',') + ')');
  const j = await (await fetch(u, { headers: { accept: 'application/json' } })).json();
  for (const is of j.issues) out[is.key] = { votes: is.fields.votes?.votes ?? 0, watchers: is.fields.watches?.watchCount ?? 0 };
}
const sum = (k) => Object.values(out).reduce((a, x) => a + x[k], 0);
console.log(JSON.stringify({ fetched_at: new Date().toISOString().slice(0, 10), source: 'jira.atlassian.com REST (public)', work_items: Object.keys(out).length, votes: sum('votes'), watchers: sum('watchers'), items: out }, null, 1));
