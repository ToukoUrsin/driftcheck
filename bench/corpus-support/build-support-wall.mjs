// support.json for the site's /support page: every line from the support.atlassian.com scan (scan.json) that the blind
// graders (grade-labels.jsonl) confirmed STALE. Usage: node bench/corpus-support/build-support-wall.mjs > web/public/support.json
import fs from 'node:fs';
import path from 'node:path';
import { RELEASE_GUIDE } from '../../core/kb.js';
const here = path.dirname(new URL(import.meta.url).pathname);
const scan = JSON.parse(fs.readFileSync(path.join(here, 'scan.json'), 'utf8'));
const units = fs.readFileSync(path.join(here, 'grade-units.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const labels = new Map(fs.readFileSync(path.join(here, 'grade-labels.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse).map((l) => [l.uid, l.label]));
const nice = (seg) => seg.split('-').map((w) => (w === 'for' || w === 'and' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
const unent = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const out = [];
/** flags the 11 Dec rule (core/kb.js RELEASE_GUIDE) no longer makes: a "Known problems" list in an upgrade guide to one release */
export const ruledOut = (r) => RELEASE_GUIDE.test(r.title || '') && (r.says === r.heading || r.says === r.before);
/**
 * A bare link title: the line is only the work item's key, or its key and title ("JRASERVER-62072 - Database connectivity
 * issue causes scheduled jobs to break"), maybe with a status word after it ("CLOSED"). It makes no claim of its own; the
 * claim is the lead-in above it ("This is tracked in:"). The title is Jira's summary as fetched, or an older one: the same
 * first five words, with nothing added after Jira's current summary (a line that goes on, "... is the existing feature request"
 * or "... (fixed in 8.13.5)", says something itself).
 */
const words = (s) => unent(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
export const linkTitle = (r) => {
  const m = /^\s*([A-Z][A-Z0-9]+-\d+)\b\s*[-:–—]?\s*([\s\S]*)$/.exec(String(r.sentence || ''));
  if (!m || m[1] !== r.key) return false;
  const rest = words(m[2]); const sum = words(r.ticket?.summary);
  while (rest.length && /^(closed|open|resolved|fixed)$/.test(rest[rest.length - 1])) rest.pop();
  if (!rest.length || rest.join(' ') === sum.join(' ')) return true;
  if (sum.length && rest.slice(0, sum.length).join(' ') === sum.join(' ')) return false;
  let same = 0; while (same < rest.length && rest[same] === sum[same]) same++;
  return same >= 5;
};
for (const u of units) {
  if (labels.get(u.uid) !== 'STALE') continue;
  const r = scan.rows.find((x) => x.url === u.page.url && x.sentence === u.sentence);
  if (!r) throw new Error('no scan row for ' + u.uid);
  if (ruledOut(r)) continue;
  const seg = new URL(r.url).pathname.split('/')[1] || '';
  out.push({ title: unent(r.title), url: r.url, liveUrl: r.url, space: 'SUPPORTKB', spaceName: 'support.atlassian.com · ' + nice(seg), lastEdited: r.lastmod || null, kind: r.kind, key: r.key, sentence: r.sentence, before: r.before || '', jira: r.jira, ticketUrl: 'https://jira.atlassian.com/browse/' + r.key, liveStale: true, resolved: r.ticket?.resolved || null, ...(linkTitle(r) ? { linkTitle: true } : {}) });
}
// clearest first: the article itself says the bug is open, in its own words, about a work item resolved long ago
const STRONG = /not\s+(yet\s+)?(been\s+)?(fixed|resolved)|known\s+(bug|issue|defect)|being\s+tracked|currently\s+(being|tracked|affected|open)|there\s+is\s+a\s+(known\s+)?bug|unresolved|still\s+open|no\s+fix\s+(is\s+)?(available|yet)/i;
const score = (w) => (STRONG.test(w.sentence) ? 4 : 0) + (w.kind === 'says-open-but-fixed' ? 2 : 0) + (/^\s*[A-Z][A-Z0-9]+-\d+/.test(w.sentence) ? -3 : 0) + (/JRASERVER-62072/.test(w.key) ? 9 : 0) + Math.min(3, (Date.now() - Date.parse(w.resolved || Date.now())) / 3.15e10 / 3) + (w.lastEdited && w.lastEdited >= '2024' ? 1 : 0);
out.forEach((w, i) => { w.i = i; });
out.sort((a, b) => score(b) - score(a) || a.i - b.i).forEach((w) => { delete w.i; delete w.resolved; });
if (!import.meta.url.endsWith('?lib')) process.stdout.write(JSON.stringify(out) + '\n');
