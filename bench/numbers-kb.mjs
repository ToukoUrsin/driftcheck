// KB numbers for numbers.json, measured on the current commit.
// Re-runs the frozen KB checker on the three held-out sets (ticket snapshot in DATADIR), compares with the blind
// labels, and reads the committed blind outputs, model baseline and corpus checks.
// Usage: node bench/numbers-kb.mjs DATADIR [DATADIR_D] > kb-numbers.json
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const D = process.argv[2];
const DD = process.argv[3] || null;   // set D's snapshot (support.atlassian.com pages + tickets)
const read = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here }).toString().trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--', 'core', 'bench'], { cwd: here }).toString().trim() !== '';
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
function score(units, pred, idx) { let tp = 0, fp = 0, fn = 0; for (const i of idx) { const u = units[i]; const p = !!pred.get(u.uid); const y = u.label === 'STALE'; if (p && y) tp++; else if (p && !y) fp++; else if (!p && y) fn++; } const P = tp + fp ? tp / (tp + fp) : 0, R = tp + fn ? tp / (tp + fn) : 0; return { tp, fp, fn, precision: +P.toFixed(3), recall: +R.toFixed(3) }; }
function ci(units, pred, key) { seed = 12345; const xs = []; for (let b = 0; b < 2000; b++) { const idx = units.map(() => Math.floor(rnd() * units.length)); xs.push(score(units, pred, idx)[key]); } xs.sort((a, b) => a - b); return [xs[50], xs[1949]]; }
function full(units, pred) { const all = units.map((_, i) => i); return { ...score(units, pred, all), precision_ci95: ci(units, pred, 'precision'), recall_ci95: ci(units, pred, 'recall') }; }
const sets = {};
for (const [name, dir, note, dataDir] of [
  ['A', 'heldout-kb', 'first held-out set: blind run used method v1; then studied and used to improve the method'],
  ['B', 'heldout-kb-b', 'second held-out set: blind run used method v2; then studied and used to improve the method'],
  ['C', 'heldout-kb-c', 'third held-out set: the frozen method (commit 42c2642) run once, blind; studied after that run and used to improve the method'],
  ['D', 'heldout-kb-d', 'fourth held-out set, fresh from support.atlassian.com (sentences never seen in A-C pages): blind run at commit 4ddba15 (with back-references); then studied', DD],
]) {
  if (name === 'D' && !DD) continue;
  const P = path.join(here, dir);
  const labels = read(path.join(P, 'labels.jsonl'));
  const units = labels.filter((l) => l.label !== 'UNSURE');
  const tmp = path.join(os.tmpdir(), 'kbnum-' + name + '.jsonl');
  execFileSync('node', [path.join(here, 'run-kb.mjs'), dataDir || D, path.join(P, 'units.jsonl'), tmp], { stdio: ['ignore', 'ignore', 'ignore'] });
  const now = new Map(read(tmp).map((x) => [x.uid, !!x.flag]));
  const blind = new Map(read(path.join(P, 'blind-out.jsonl')).map((x) => [x.uid, !!x.flag]));
  const base = new Map(read(path.join(P, 'baseline.jsonl')).filter((x) => x.label !== 'ERROR').map((x) => [x.uid, x.label === 'STALE']));
  const both = new Map(units.map((u) => [u.uid, blind.get(u.uid) && base.get(u.uid)]));
  sets[name] = { note, units: labels.length, scored: units.length, unsure_excluded: labels.length - units.length, stale: units.filter((u) => u.label === 'STALE').length,
    driftcheck_blind: full(units, blind), driftcheck_current_commit: full(units, now), baseline_one_call_opus: full(units, base), driftcheck_and_model_agree: score(units, both, units.map((_, i) => i)) };
}
const agreeAll = Object.values(sets).reduce((a, s) => ({ tp: a.tp + s.driftcheck_and_model_agree.tp, fp: a.fp + s.driftcheck_and_model_agree.fp }), { tp: 0, fp: 0 });
const C = path.join(here, 'corpus-kb');
const wall = JSON.parse(fs.readFileSync(path.join(C, 'wall.json'), 'utf8'));
const meth = read(path.join(C, 'method-out.jsonl'));
const flagged = meth.filter((x) => x.flag);
const model = read(path.join(C, 'model-check.jsonl'));
const live = wall.filter((w) => w.liveStale);
const fetched = JSON.parse(fs.readFileSync(path.join(D, 'fetched.json'), 'utf8'));
const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const groupsOf = (xs) => xs.reduce((m, w) => { const k = w.key + '|' + norm(w.sentence); (m.get(k) || m.set(k, []).get(k)).push(w); return m; }, new Map());
const liveGroups = groupsOf(wall.filter((w) => w.liveStale));
const votesFile = path.join(C, 'votes.json');
const votes = fs.existsSync(votesFile) ? JSON.parse(fs.readFileSync(votesFile, 'utf8')) : null;
const kinds = (xs) => xs.reduce((a, w) => ((a[w.kind] = (a[w.kind] || 0) + 1), a), {});
const S = path.join(here, 'corpus-support');
let supportScan = null;
if (fs.existsSync(path.join(S, 'grade-labels.jsonl'))) {
  const sc = JSON.parse(fs.readFileSync(path.join(S, 'scan.json'), 'utf8'));
  const gu0 = read(path.join(S, 'grade-units.jsonl')); const gl = new Map(read(path.join(S, 'grade-labels.jsonl')).map((l) => [l.uid, l]));
  const { ruledOut, linkTitle } = await import('./corpus-support/build-support-wall.mjs?lib');
  const rowOf = (u) => sc.rows.find((x) => x.url === u.page.url && x.sentence === u.sentence);
  const gone = gu0.filter((u) => ruledOut(rowOf(u))); const gu = gu0.filter((u) => !gone.includes(u));
  const rows = sc.rows.filter((r) => !ruledOut(r));
  const st = gu.filter((u) => gl.get(u.uid)?.label === 'STALE');
  supportScan = { source: 'every support.atlassian.com KB article (kb.xml sitemaps) that cites a jira.atlassian.com work item', crawled: '2026-12-10', tickets_fetched: sc.stats.fetched_at,
    scan_commit: '962bbc4', articles: sc.stats.articles, sentences_citing_or_pointing_to_a_key: sc.stats.sentences_citing_or_pointing_to_a_key,
    flagged_lines: rows.length, flagged_articles: new Set(rows.map((r) => r.url)).size,
    rule_added_11_dec: { rule: 'core/kb.js RELEASE_GUIDE: a "Known problems" list in an upgrade guide to one release is that release\'s history, not a claim about today', flags_removed: gone.length, of_them_graded_stale: gone.filter((u) => gl.get(u.uid)?.label === 'STALE').length, of_them_graded_ok: gone.filter((u) => gl.get(u.uid)?.label === 'OK').length },
    blind_grading: 'every flagged line graded by fresh Claude Opus agents with heldout-kb-d/rule.md, seeing sentence, page and ticket but not the method reason',
    graded: gu.length, confirmed_stale: st.length, ok: gu.filter((u) => gl.get(u.uid)?.label === 'OK').length, unsure: gu.filter((u) => gl.get(u.uid)?.label === 'UNSURE').length,
    precision: +(st.length / gu.filter((u) => ['STALE', 'OK'].includes(gl.get(u.uid)?.label)).length).toFixed(3),
    confirmed_articles: new Set(st.map((u) => u.page.url)).size, confirmed_work_items: new Set(st.map((u) => gl.get(u.uid).key)).size,
    confirmed_kinds: kinds(st.map((u) => ({ kind: gl.get(u.uid).kind }))) };
  // the scan file holds every flag the 10 Dec run made; the counts above are after the 11 Dec rule, so they add up to flagged_lines
  supportScan.accounting = { scan_json_flagged_lines: sc.rows.length, removed_by_11_dec_rule: gone.length, flagged_lines: rows.length,
    of_them: { confirmed_stale: st.length, ok: supportScan.ok, unsure: supportScan.unsure } };
  // the headline without bare "KEY - summary" link titles (build-support-wall.mjs linkTitle): lines that state the claim themselves
  const lt = st.filter((u) => linkTitle(rowOf(u))); const claim = st.filter((u) => !lt.includes(u));
  supportScan.without_link_titles = { rule: 'bench/corpus-support/build-support-wall.mjs linkTitle: a line that is only the key, or the key and the work item title (maybe a status word after it), makes no claim of its own; its lead-in does',
    claim_lines: claim.length, claim_articles: new Set(claim.map((u) => u.page.url)).size, claim_work_items: new Set(claim.map((u) => gl.get(u.uid).key)).size,
    claim_kinds: kinds(claim.map((u) => ({ kind: gl.get(u.uid).kind }))),
    link_title_lines: lt.length, link_title_articles: new Set(lt.map((u) => u.page.url)).size,
    articles_with_only_link_titles: [...new Set(lt.map((u) => u.page.url))].filter((x) => !claim.some((u) => u.page.url === x)).length };
  const stf = path.join(S, 'stakes.json');
  if (fs.existsSync(stf)) { const s = JSON.parse(fs.readFileSync(stf, 'utf8')); supportScan.stakes = { method: 'bench/stakes.mjs: votes, watchers and comments posted after the resolution date, on jira.atlassian.com, for the work items the confirmed lines cite, by kind', fetched_at: s.fetched_at, kinds: s.kinds }; }
}
const vendorScans = {};
for (const [name, dir] of [['cloudbees', 'corpus-cloudbees'], ['mariadb', 'corpus-mariadb']]) {
  const V = path.join(here, dir);
  if (!fs.existsSync(path.join(V, 'grade-labels.jsonl'))) continue;
  const sc = JSON.parse(fs.readFileSync(path.join(V, 'scan.json'), 'utf8')); const gl = read(path.join(V, 'grade-labels.jsonl'));
  vendorScans[name] = { method: 'bench/vendor-scan.mjs with core/kbcheck.js unchanged (never tuned on these docs); every flag graded blind by a fresh Claude Opus agent with heldout-kb-d/rule.md',
    fetched_at: sc.stats.fetched_at, jira: sc.stats.jira, articles: sc.stats.articles, articles_with_a_state_claim: sc.stats.articles_with_a_state_claim ?? null,
    sentences_citing_or_pointing_to_a_key: sc.stats.sentences_citing_or_pointing_to_a_key, flagged_lines: sc.stats.flagged_lines, flagged_articles: sc.stats.flagged_articles,
    graded: gl.length, confirmed_stale: gl.filter((l) => l.label === 'STALE').length, ok: gl.filter((l) => l.label === 'OK').length, unsure: gl.filter((l) => l.label === 'UNSURE').length,
    confirmed_work_items: [...new Set(gl.filter((l) => l.label === 'STALE').map((l) => l.key))] };
}
console.log(JSON.stringify({
  measured_on_commit: commit + (dirty ? '+uncommitted' : ''),
  data: { source: 'confluence.atlassian.com (Confluence REST, public) + jira.atlassian.com (Jira REST, public)', fetched_at: fetched.at || fetched.fetchedAt || null, pages: fetched.pages || null, issues: fetched.issues || null },
  labels: 'Each held-out set: sentences drawn at random from Atlassian doc and KB articles that cite a work item; a rule (rule.md) written by a fresh model agent and committed; every sentence labelled STALE / OK / UNSURE by fresh Claude Opus 5.5 agents that saw the sentence, its page and the ticket, before the method ran on it. UNSURE is excluded.',
  baseline: 'One plain Claude Opus 5.5 call per sentence, given the same sentence, context and ticket, asked the same question.',
  heldout: sets,
  support_kb_scan: supportScan,
  vendor_scans: vendorScans,
  driftcheck_and_model_agree_all_sets: { flagged: agreeAll.tp + agreeAll.fp, correct: agreeAll.tp, precision: +(agreeAll.tp / (agreeAll.tp + agreeAll.fp)).toFixed(3) },
  corpus: {
    sentences_citing_a_work_item: meth.length, articles_with_such_sentences: new Set(meth.map((x) => x.uid.split(':')[0])).size,
    driftcheck_flags: flagged.length, articles_flagged: new Set(flagged.map((x) => x.uid.split(':')[0])).size,
    model_double_check: { checked: model.length, agree_stale: model.filter((x) => x.label === 'STALE').length, ok: model.filter((x) => x.label === 'OK').length, unsure: model.filter((x) => x.label === 'UNSURE').length },
    wall: { statements: wall.length, articles: new Set(wall.map((w) => w.pageId)).size, kinds: kinds(wall) },
    live_today: { statements: live.length, articles: new Set(live.map((w) => w.pageId)).size, kinds: kinds(live), moved_to_support_site: wall.filter((w) => w.migrated).length, moved_and_still_saying_it: live.filter((w) => w.migrated).length, checked_on: wall[0]?.liveCheckedAt || null,
      distinct_statements: liveGroups.size, distinct_work_items: new Set(live.map((w) => w.key)).size, distinct_kinds: kinds([...liveGroups.values()].map((g) => g[0])),
      copied_to_more_than_one_place: [...liveGroups.values()].filter((g) => g.length > 1).length,
      most_copied: [...liveGroups.values()].sort((a, b) => b.length - a.length).slice(0, 5).map((g) => ({ key: g[0].key, places: g.length, sentence: g[0].sentence })),
      votes_on_these_work_items: votes ? { work_items: votes.work_items, votes: votes.votes, watchers: votes.watchers, fetched_at: votes.fetched_at, source: votes.source, note: 'Votes and watchers on jira.atlassian.com for the work items the live statements cite (bench/votes-kb.mjs).' } : null,
      distinct_method: 'A distinct statement is one work item plus one sentence (case and spacing ignored); the same sentence copied into several doc versions counts once.',
      method: 'Articles still on confluence.atlassian.com count as live. Articles Atlassian moved to support.atlassian.com count only if the live copy still cites the same work item and at least 80% of the sentence\'s words.' },
  },
}, null, 2));
