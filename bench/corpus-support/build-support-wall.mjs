// support.json for the site's /support page: every line from the support.atlassian.com scan (scan.json) that the blind
// graders (grade-labels.jsonl) confirmed STALE. Usage: node bench/corpus-support/build-support-wall.mjs > web/public/support.json
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const scan = JSON.parse(fs.readFileSync(path.join(here, 'scan.json'), 'utf8'));
const units = fs.readFileSync(path.join(here, 'grade-units.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const labels = new Map(fs.readFileSync(path.join(here, 'grade-labels.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse).map((l) => [l.uid, l.label]));
const nice = (seg) => seg.split('-').map((w) => (w === 'for' || w === 'and' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
const unent = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const out = [];
for (const u of units) {
  if (labels.get(u.uid) !== 'STALE') continue;
  const r = scan.rows.find((x) => x.url === u.page.url && x.sentence === u.sentence);
  if (!r) throw new Error('no scan row for ' + u.uid);
  const seg = new URL(r.url).pathname.split('/')[1] || '';
  out.push({ title: unent(r.title), url: r.url, liveUrl: r.url, space: 'SUPPORTKB', spaceName: 'support.atlassian.com · ' + nice(seg), lastEdited: r.lastmod || null, kind: r.kind, key: r.key, sentence: r.sentence, before: r.before || '', jira: r.jira, ticketUrl: 'https://jira.atlassian.com/browse/' + r.key, liveStale: true });
}
process.stdout.write(JSON.stringify(out) + '\n');
