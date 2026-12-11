// One code path for knowledge-base checks, shared by the Forge app and the public demo:
// sentences that cite a work item and say its bug is open / tracked / not fixed, judged against the work item.
import { judgeKb, claimOf, ticketState } from './kb.js';
import { keyedSentences, storageToBlocks } from './kbtext.js';

export const PUBLIC_PROJECTS = ['JRASERVER', 'JSWSERVER', 'JSDSERVER', 'CONFSERVER', 'BSERV', 'BAM', 'CWD', 'JRACLOUD', 'CONFCLOUD', 'JSDCLOUD', 'JSWCLOUD', 'FE', 'CRUC'];

/**
 * storage: Confluence storage format (or plain article HTML); space: the source space key (its version lives in it);
 * projects: project keys to look for; getTickets(keys) -> { KEY: raw REST issue }.
 * Returns { findings: [{ unit, f }], agree: [{ unit, key }], tickets, units }.
 */
/** why an open-sounding line was not flagged: the reader should see the reason, not a blanket "Jira agrees" */
export function agreeWhy(u, raw, text) {
  const st = ticketState(raw);
  if (!st.known) return { why: 'unknown' };
  if (st.state === 'open') return { why: 'open' };
  if (st.state !== 'fixed') return { why: 'closed-other' };
  const named = st.fixVersions.filter((v) => v.ver && /\d+\.\d+\.\d+/.test(v.name) && text.includes(v.name)).map((v) => v.name);
  if (named.length) return { why: 'names-fix', versions: named };
  const c = claimOf(u.sentence);
  if (c.noted || /\b(fixed|resolved)\b|\bupgrade\b|\b(and|or)\s+(later|higher|above)\b/i.test(u.next || '')) return { why: 'noted' };
  if (c.scoped) return { why: 'scoped' };
  return { why: 'version' };
}

export async function checkKb({ storage, title, space, projects, getTickets, follow = true }) {
  const projs = [...new Set(projects)].filter((p) => /^[A-Z][A-Z0-9_]+$/.test(p));
  if (!projs.length) return { findings: [], agree: [], tickets: {}, units: [] };
  const re = new RegExp('\\b(' + projs.join('|') + ')-\\d+\\b', 'g');
  const units = keyedSentences(storage, re, { follow });
  if (!units.length) return { findings: [], agree: [], tickets: {}, units };
  const tickets = await getTickets([...new Set(units.flatMap((u) => u.keys))]);
  const text = storageToBlocks(storage).map((x) => x.text).join('\n');
  // keys that already carry a Driftcheck note on this page: the reader sees what Jira says, so the page is fixed for them
  const notes = [...text.matchAll(/Update \(Driftcheck[^)]*\):[^\n]*/g)].map((m) => ({ at: m.index, keys: m[0].match(re) || [] }));
  const noted = new Set(notes.flatMap((n) => n.keys));
  // a later line that points back at the bug is fixed only by a note right after it (same block or the next one)
  const notedAfter = (u, key) => { const i = text.indexOf(u.sentence.slice(0, 60)); if (i < 0) return false; const end = i + u.sentence.length;
    return notes.some((n) => n.keys.includes(key) && n.at >= end - 5 && (text.slice(end, n.at).match(/\n/g) || []).length <= 1); };
  const findings = [], agree = [];
  for (const u of units) {
    if (/^\s*Update \(Driftcheck\b/.test(u.sentence)) continue; // the note itself
    const found = judgeKb({ ...u, space, title }, tickets, text).filter((f) => (u.inherited ? !notedAfter(u, f.key) : !noted.has(f.key))); // a dated note under the keyed line does not fix a later line that says the same
    for (const f of found) findings.push({ unit: u, f });
    if (!found.length && claimOf(u.sentence).open) for (const k of u.keys.filter((x) => tickets[x])) agree.push({ unit: u, key: k, ...agreeWhy(u, tickets[k], text) });
  }
  return { findings, agree, tickets, units };
}
