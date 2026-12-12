// Compares each claim a page makes with what Jira says right now.
// Works with Jira Cloud (REST v3) and Jira Server/DC (REST v2) issue JSON.
import { resolutionOf } from './kb.js';

/** Map the words people put in lozenges and status columns to Jira's three status categories. */
const WORDS = [
  ['dropped', /\b(cancel+ed|won'?t (do|fix)|wontfix|dropped|discarded|rejected|abandoned|descoped|out of scope|deferred|obsolete|superseded|withdrawn|not doing)\b/],
  ['blocked', /\b(blocked|on hold|paused|stuck|waiting on)\b/],
  ['done', /\b(done|complete|completed|finished|fixed|resolved|merged|shipped|released|closed|landed|deployed|delivered|live|implemented|adopted|ready|green)\b/],
  ['indeterminate', /\b(in progress|wip|ongoing|started|in review|review|in dev|in development|doing|testing|in qa|qa|being worked on|active|implementing|under implementation|known error|investigating|under investigation|root cause analysis|awaiting fix|fix pending|workaround in place)\b/],
  ['new', /\b(to ?do|not started|open|planned|backlog|new|proposed|draft|under discussion|discussion|voting|idea|pending|todo|unstarted|not yet)\b/],
];
export function claimCategory(value) {
  const t = String(value || '').toLowerCase().replace(/[_\-]+/g, ' ').trim();
  if (!t || /\b(partial|partially|part \d|some|mostly|accepted|approved|agreed|subsumed|superseded|replaced by|merged into)\b/.test(t)) return null; // partial claims can't be checked against one item
  if (/\b(not done|not complete|not finished|not merged|not released|not shipped|incomplete)\b/.test(t)) return 'indeterminate';
  if (/^\W*closed\W*$|\bwas closed\b|^\W*closed\b/.test(t)) return 'closed';
  for (const [cat, re] of WORDS) if (re.test(t)) return cat;
  return null;
}

const DROP_RES = /\b(won'?t|invalid|cannot reproduce|not a (problem|bug)|abandoned|incomplete|rejected|obsolete|declined|later|unresolved)\b/i;
// Resolutions that say nothing about whether the work shipped (it moved to another item, or a bulk cleanup).
const NEUTRAL_RES = /\b(duplicate|auto ?closed|superseded|moved)\b/i;

/** Normalise one Jira issue (v2 or v3 JSON) to the fields we compare. */
export function normIssue(raw, base) {
  const f = raw.fields || {};
  const cat = f.status?.statusCategory?.key || null; // new | indeterminate | done (the same in every display language)
  // a resolution id known on jira.atlassian.com decides before its (possibly localized) name; English names are the fallback
  const r = resolutionOf(raw);
  const res = r ? r.name : null;
  const byId = r && r.byId && r.state !== 'closed-other' ? r.state : null;
  const neutral = byId ? byId === 'moved' : !!res && NEUTRAL_RES.test(res);
  const drop = byId ? byId === 'closed-unfixed' : !!res && DROP_RES.test(res);
  let category = cat === 'done' ? (neutral ? 'neutral' : drop ? 'dropped' : 'done') : cat;
  if (category !== 'done' && category !== 'dropped' && category !== 'neutral' && res && !drop && !neutral) category = 'done';
  return {
    key: raw.key,
    url: base ? base.replace(/\/$/, '') + '/browse/' + raw.key : null,
    summary: f.summary || '',
    status: f.status?.name || '?',
    category,
    resolution: res,
    resolved: f.resolutiondate ? f.resolutiondate.slice(0, 10) : null,
    statusSince: f.statuscategorychangedate ? f.statuscategorychangedate.slice(0, 10) : null,
    fixVersions: (f.fixVersions || []).map((v) => ({ name: v.name, released: !!v.released, releaseDate: v.releaseDate || null })),
    // Cloud users have an accountId shared by Jira and Confluence; Server/DC user keys differ per product.
    assignee: f.assignee ? { id: f.assignee.accountId || f.assignee.key || f.assignee.name, name: f.assignee.displayName, cloud: !!f.assignee.accountId } : null,
    due: f.duedate || null,
    // Umbrella items: sub-tasks often ship in the planned release while the parent's fix version moves on.
    subtasks: { total: (f.subtasks || []).length, done: (f.subtasks || []).filter((s) => s.fields?.status?.statusCategory?.key === 'done').length },
  };
}

// "kubernetes-operator-1.7.0", "v1.7", "1.7.0" all compare as "1.7".
const vnorm = (v) => { const s = String(v || '').toLowerCase(); const m = /(\d+(?:\.\d+)*)/.exec(s); return (m ? m[1] : s).replace(/(\.0)+$/, '').trim(); };
const CAT_LABEL = { new: 'not started', indeterminate: 'in progress', done: 'done', dropped: "won't do", blocked: 'blocked' };

/**
 * Verdict for one claim. Returns { verdict: 'agree'|'disagree'|'unknown', severity: 1-3, says, jira, why }.
 * severity 3 = a reader would act on the wrong fact (says done/shipped but it isn't, or vice versa).
 */
export function judge(claim, issues, today = new Date().toISOString().slice(0, 10), ctx = {}) {
  const list = claim.keys.map((k) => issues[k]).filter((i) => i && i.category !== 'neutral');
  if (!list.length) return { verdict: 'unknown', why: 'work item not found or closed as duplicate' };
  if (claim.kind === 'status') {
    let says = claimCategory(claim.value);
    if (!says) return { verdict: 'unknown', why: /\b(accepted|approved|agreed|adopted)\b/i.test(String(claim.value)) ? 'records a decision (accepted / approved), not whether the work shipped: not checked' : /\b(partial|partially|some|mostly)\b/i.test(String(claim.value)) ? 'partial status: can’t be checked against one work item' : 'status word not recognised' };
    const inScope = (i) => !claim.scope || !i.fixVersions.length || i.fixVersions.some((v) => vnorm(v.name) === vnorm(claim.scope));
    const bad = list.filter((i) => {
      const is = i.category;
      // On a release page ("Release Plan 4.0.0") "not done" is only wrong if it actually shipped in 4.0.0.
      if (claim.scope && says !== 'done' && says !== 'dropped') return is === 'done' && i.fixVersions.length > 0 && inScope(i);
      if (says === 'closed') return is !== 'done' && is !== 'dropped';
      if (says === 'done') return is !== 'done';
      if (says === 'dropped') return is === 'done';
      if (says === 'blocked') return is === 'done' || is === 'dropped';
      if (says === 'indeterminate') return is === 'done' || is === 'dropped';
      if (says === 'new') return is === 'done' || is === 'dropped' || is === 'indeterminate';
      return false;
    });
    if (!bad.length) return { verdict: 'agree', says: claim.value };
    const i = bad[0];
    let sev = says === 'done' || says === 'closed' || i.category === 'done' || i.category === 'dropped' ? 3 : 1;
    if (bad.length < list.length) sev = 1;
    // A proposal can be rejected while its ticket was fixed another way: show it, but not as serious.
    let why = list.length > 1 ? bad.length + ' of ' + list.length + ' linked work items disagree' : null;
    if (says === 'dropped' && i.category === 'done') { sev = 2; why = 'the page drops it, Jira says the work item was done (possibly another way)'; }
    if (/\blater\b/i.test(i.resolution || '') && sev === 3) { sev = 2; why = 'Jira closed it as "Later": deferred, not decided'; }
    // An umbrella ticket stays open while its parts ship, and merged code can leave a ticket open for other branches.
    if (sev === 3 && (says === 'done' || says === 'closed') && i.category !== 'done') {
      if ((i.subtasks && i.subtasks.total > 0) || /\bumbrella\b/i.test(i.summary || '')) { sev = 2; why = 'umbrella work item still open; the page may mean the parts that shipped'; }
      else if (/\bmerged\b/i.test(String(claim.value))) { sev = 2; why = 'code merged; a Jira ticket often stays open for other branches or follow-ups'; }
    }
    const when = i.category === 'done' || i.category === 'dropped' ? (i.resolved || i.statusSince) : i.statusSince;
    return { verdict: 'disagree', severity: sev, key: i.key, says: claim.value, jira: i.status + (i.resolution && i.category !== 'indeterminate' ? ' (' + i.resolution + ')' : '') + (when ? ' since ' + when : ''), suggested: i.status, why };
  }
  if (claim.kind === 'version') {
    const want = vnorm(claim.value);
    const bad = list.filter((i) => !i.fixVersions.some((v) => vnorm(v.name) === want));
    if (bad.length < list.length) return { verdict: 'agree', says: claim.value };
    const i = bad[0];
    if (!i.fixVersions.length) {
      // No fix version in Jira: only a real conflict when the page says it shipped, or the item was dropped.
      if (i.category === 'dropped') return { verdict: 'disagree', severity: claim.weak ? 2 : 3, key: i.key, says: claim.value, jira: i.status + ' (' + i.resolution + '), no fix version' };
      if (claim.done && i.category !== 'done') return { verdict: 'disagree', severity: 3, key: i.key, says: 'shipped in ' + claim.value, jira: i.status + ', no fix version' };
      return { verdict: 'unknown', why: 'no fix version in Jira' };
    }
    // A fix version on another release line ("kubernetes-operator-1.16.0" vs a page's "2.4.0") is not comparable.
    if (i.fixVersions.every((v) => /^[a-z][\w-]*?-\d/i.test(v.name)) && !/[a-z]/i.test(claim.value)) return { verdict: 'unknown', why: 'different release line' };
    const names = i.fixVersions.map((v) => v.name).join(', ');
    // A title-implied release, where the row itself names Jira's release ("most of it went out in 3.6"): not a contradiction.
    if (claim.weak && claim.context) { const ctxv = (String(claim.context).match(/\d+(?:\.\d+)+/g) || []).map(vnorm); if (i.fixVersions.some((v) => ctxv.includes(vnorm(v.name)))) return { verdict: 'unknown', why: 'the row itself mentions Jira’s release ' + names }; }
    // The page names a release Jira doesn't have (renamed, e.g. 0.8.3 -> 0.9.0.0, or never created): show it, not serious.
    const proj = i.key.split('-')[0], known = ctx.versions && ctx.versions[proj];
    if (known && known.size && !known.has(want)) return { verdict: 'disagree', severity: 2, key: i.key, says: claim.value, jira: 'fix version ' + names + '; Jira ' + proj + ' has no release ' + claim.value, suggested: i.fixVersions[i.fixVersions.length - 1].name, why: 'release ' + claim.value + ' is not a version in Jira (renamed or never created)' };
    const st = i.subtasks || { total: 0, done: 0 };
    if (i.category !== 'done' && st.total > 0) return { verdict: 'disagree', severity: 2, key: i.key, says: claim.value, jira: 'fix version ' + names + ' · ' + i.status + ' · ' + st.done + ' of ' + st.total + ' sub-tasks done', suggested: null, why: 'umbrella work item still open; its sub-tasks may have shipped in ' + claim.value };
    return { verdict: 'disagree', severity: claim.weak ? 2 : 3, key: i.key, says: claim.value, jira: 'fix version ' + names + (i.category === 'done' ? '' : ' · ' + i.status), suggested: i.fixVersions[i.fixVersions.length - 1].name, why: claim.weak ? 'release implied by the page title, not written next to the ticket' : null };
  }
  if (claim.kind === 'owner') {
    const i = list[0];
    if (claim.user && i.assignee && !i.assignee.cloud) return { verdict: 'unknown', why: 'user mention on a Server/Data Center site: its user id can’t be matched to the Jira assignee' };
    if (!claim.user) {
      if (!i.assignee) return { verdict: 'unknown', why: 'unassigned in Jira' };
      const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^@/, '').trim();
      const a = fold(i.assignee.name);
      const ok = fold(claim.value).split(/\s*(?:\/|,|&|\band\b)\s*/).filter(Boolean).some((b) => a.includes(b) || b.includes(a) || a.split(/\s+/)[0] === b.split(/\s+/)[0]);
      return ok ? { verdict: 'agree', says: claim.value } : { verdict: 'disagree', severity: 2, key: i.key, says: claim.value, jira: 'assignee ' + i.assignee.name, suggested: i.assignee.id };
    }
    if (!i.assignee) return i.category === 'done' ? { verdict: 'unknown' } : { verdict: 'disagree', severity: 1, key: i.key, says: claim.value, jira: 'unassigned' };
    return i.assignee.id === claim.value ? { verdict: 'agree', says: claim.value } : { verdict: 'disagree', severity: 2, key: i.key, says: claim.value, jira: 'assignee ' + i.assignee.name, suggested: i.assignee.id, suggestedName: i.assignee.name };
  }
  if (claim.kind === 'date') {
    const i = list[0];
    if (!claim.iso) return { verdict: 'unknown' };
    if (i.due && i.due !== claim.iso) return { verdict: 'disagree', severity: 2, key: i.key, says: claim.iso, jira: 'due ' + i.due, suggested: i.due };
    if (!i.due && claim.iso < today && i.category !== 'done' && i.category !== 'dropped') return { verdict: 'disagree', severity: 2, key: i.key, says: claim.iso, jira: 'still ' + i.status + ', date passed', suggested: null };
    return { verdict: i.due ? 'agree' : 'unknown', says: claim.iso };
  }
  return { verdict: 'unknown' };
}

/** Check every claim; returns claims with verdicts, worst first. */
/** ctx.versions: { PROJECTKEY: Set of normalised release names } (optional). */
export function check(claims, issues, today, ctx = {}) {
  const out = claims.map((c) => ({ ...c, result: judge(c, issues, today, ctx) }));
  const rank = (c) => (c.result.verdict === 'disagree' ? 10 + (c.result.severity || 0) : c.result.verdict === 'agree' ? 1 : 0);
  return out.sort((a, b) => rank(b) - rank(a));
}

export { CAT_LABEL, vnorm };
