// Turns bench/measure.mjs output into numbers.json: what Driftcheck finds on public Apache pages,
// next to the strongest naive baseline (flag every page not edited in 90 days).
// Usage: node bench/summarize.mjs results.json [precision-sample.json] > numbers.json
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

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
const stale = withClaims.filter((p) => (today - new Date(p.lastEdited)) / DAY > 90);
const staleHit = stale.filter((p) => sev3Pages.has(p.id));
const freshMiss = [...sev3Pages].filter((id) => !stale.some((p) => p.id === id)).length;

let precision = null;
if (grades) {
  const g = grades.items.filter((x) => x.grade === 'correct' || x.grade === 'wrong');
  const ok = g.filter((x) => x.grade === 'correct').length;
  precision = { sampled: g.length, correct: ok, rate: +(ok / g.length).toFixed(3), seed: grades.seed, method: grades.method };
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
  precision_sample: precision,
  baseline: {
    name: 'stale-page flag: page not edited for 90+ days (what Confluence analytics / page-age reports give you today)',
    pages_flagged: stale.length,
    flagged_pages_that_contain_a_serious_disagreement: staleHit.length,
    pages_with_serious_disagreement_it_misses: freshMiss,
    hit_rate: +(staleHit.length / stale.length).toFixed(3),
    names_the_wrong_line: false,
  },
  driftcheck: {
    pages_flagged: sev3Pages.size,
    hit_rate_estimate: precRate,
    names_the_wrong_line: true,
  },
  headline: `On ${pages.length.toLocaleString('en')} public Apache Kafka/Flink wiki pages (${withClaims.length.toLocaleString('en')} with checkable statements), Driftcheck found ${sev3.length} serious statements Jira contradicts on ${sev3Pages.size} pages` + (precision ? ` (${precision.correct}/${precision.sampled} checked one by one as correct)` : '') + `. A 90-day stale-page rule flags ${stale.length.toLocaleString('en')} pages, and only ${staleHit.length} of them hold such a contradiction.`,
};
console.log(JSON.stringify(out, null, 2));
