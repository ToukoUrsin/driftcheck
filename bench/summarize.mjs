// Turns bench/measure.mjs output into numbers.json: what Driftcheck finds on public Apache pages,
// next to the strongest naive baseline (flag every page not edited in 90 days).
// Usage: node bench/summarize.mjs results.json [precision-sample.json] > numbers.json
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { normIssue } from '../core/compare.js';

const r = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const grades = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')) : null;
const today = new Date(r.today + 'T00:00:00Z');
const DAY = 86400000;

const pages = r.pages;
const withClaims = pages.filter((p) => p.claims.some((c) => c.result && c.result.verdict !== 'unknown'));
const claims = withClaims.flatMap((p) => p.claims.filter((c) => c.result && c.result.verdict !== 'unknown').map((c) => ({ ...c, page: p })));
const dis = claims.filter((c) => c.result.verdict === 'disagree');
const sev3 = dis.filter((c) => c.result.severity === 3);
const sev3Pages = new Set(sev3.map((c) => c.page.id));
// Grades are matched to today's serious flags by page id + work item key; grades for flags the rules no longer raise are ignored.
const flagKey = (pageId, issue) => pageId + '|' + issue;
const live = new Set(sev3.map((c) => flagKey(c.page.id, c.result.key || c.keys[0])));
if (grades) grades.items = grades.items.filter((x) => live.has(flagKey(String(x.id).split(':')[0], x.issue)));
const ungraded = grades ? [...live].filter((k) => !grades.items.some((x) => flagKey(String(x.id).split(':')[0], x.issue) === k)) : [];
// Ground truth for the baselines: pages holding a serious flag that grading confirmed (falls back to all serious flags without grades).
const confirmed = grades ? new Set(grades.items.filter((x) => x.grade === 'correct').map((x) => String(x.id).split(':')[0])) : sev3Pages;
const stale = withClaims.filter((p) => (today - new Date(p.lastEdited)) / DAY > 90);
const staleHit = stale.filter((p) => confirmed.has(p.id));
const freshMiss = [...confirmed].filter((id) => !stale.some((p) => p.id === id)).length;
// Stronger baseline: flag a page when any ticket it mentions changed status after the page was last edited.
const rawIssues = JSON.parse(readFileSync(path.join(path.dirname(process.argv[2]), 'issues.json'), 'utf8')).issues;
const iss = Object.fromEntries(Object.entries(rawIssues).map(([k, v]) => [k, normIssue(v)]));
const moved = withClaims.filter((p) => p.claims.some((c) => (c.keys || []).some((k) => { const i = iss[k]; const t = i && (i.statusSince || i.resolved); return t && t > String(p.lastEdited).slice(0, 10); })));
const movedHit = moved.filter((p) => confirmed.has(p.id));
const movedMiss = [...confirmed].filter((id) => !moved.some((p) => p.id === id)).length;

let precision = null;
if (grades) {
  const g = grades.items.filter((x) => x.grade === 'correct' || x.grade === 'wrong');
  const ok = g.filter((x) => x.grade === 'correct').length;
  precision = { sampled: g.length, correct: ok, rate: +(ok / g.length).toFixed(3), ungraded_serious_flags: ungraded.length, seed: grades.seed, method: grades.method };
}
const precRate = precision ? precision.rate : 1;

let commit = null; try { commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch (e) {}
const out = {
  measured_on_commit: commit,
  data: { source: 'cwiki.apache.org (Confluence REST, public) + issues.apache.org (Jira REST, public)', fetched_at: r.fetchedAt, today: r.today, spaces: [...new Set(pages.map((p) => p.space))] },
  pages_read: pages.length,
  pages_with_checkable_claims: withClaims.length,
  claims_checked: claims.length,
  claims_agree: claims.length - dis.length,
  claims_disagree: dis.length,
  serious_disagreements: sev3.length,
  pages_with_serious_disagreement: sev3Pages.size,
  pages_with_confirmed_serious_disagreement: confirmed.size,
  precision_sample: precision,
  baseline: {
    name: 'stale-page flag: page not edited for 90+ days (what Confluence analytics / page-age reports give you today)',
    pages_flagged: stale.length,
    flagged_pages_that_contain_a_serious_disagreement: staleHit.length,
    pages_with_serious_disagreement_it_misses: freshMiss,
    hit_rate: +(staleHit.length / stale.length).toFixed(3),
    names_the_wrong_line: false,
  },
  baseline_ticket_moved: {
    name: 'ticket-moved flag: page mentions a ticket whose Jira status changed after the page was last edited (a page-vs-Jira timestamp check, no reading of what the page says)',
    pages_flagged: moved.length,
    flagged_pages_that_contain_a_serious_disagreement: movedHit.length,
    pages_with_serious_disagreement_it_misses: movedMiss,
    hit_rate: +(movedHit.length / moved.length).toFixed(3),
    names_the_wrong_line: false,
  },
  driftcheck: {
    pages_flagged: sev3Pages.size,
    hit_rate_estimate: precRate,
    names_the_wrong_line: true,
  },
  headline: `On ${pages.length.toLocaleString('en')} public Apache Kafka/Flink wiki pages (${withClaims.length.toLocaleString('en')} with checkable statements), Driftcheck found ${sev3.length} serious statements Jira contradicts on ${sev3Pages.size} pages` + (precision ? ` (${precision.correct}/${precision.sampled} checked one by one as correct)` : '') + `. Of the ${withClaims.length.toLocaleString('en')} pages with checkable statements, a 90-day stale-page rule flags ${stale.length.toLocaleString('en')} (${staleHit.length} hold a confirmed contradiction), and a ticket-changed-after-the-page rule flags ${moved.length.toLocaleString('en')} (${movedHit.length} hold one).`,
};
console.log(JSON.stringify(out, null, 2));
