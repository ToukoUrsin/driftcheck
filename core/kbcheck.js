// One code path for knowledge-base checks, shared by the Forge app and the public demo:
// sentences that cite a work item and say its bug is open / tracked / not fixed, judged against the work item.
import { judgeKb, claimOf } from './kb.js';
import { keyedSentences, storageToBlocks } from './kbtext.js';

export const PUBLIC_PROJECTS = ['JRASERVER', 'JSWSERVER', 'JSDSERVER', 'CONFSERVER', 'BSERV', 'BAM', 'CWD', 'JRACLOUD', 'CONFCLOUD', 'JSDCLOUD', 'JSWCLOUD', 'FE', 'CRUC'];

/**
 * storage: Confluence storage format (or plain article HTML); space: the source space key (its version lives in it);
 * projects: project keys to look for; getTickets(keys) -> { KEY: raw REST issue }.
 * Returns { findings: [{ unit, f }], agree: [{ unit, key }], tickets, units }.
 */
export async function checkKb({ storage, title, space, projects, getTickets, follow = true }) {
  const projs = [...new Set(projects)].filter((p) => /^[A-Z][A-Z0-9_]+$/.test(p));
  if (!projs.length) return { findings: [], agree: [], tickets: {}, units: [] };
  const re = new RegExp('\\b(' + projs.join('|') + ')-\\d+\\b', 'g');
  const units = keyedSentences(storage, re, { follow });
  if (!units.length) return { findings: [], agree: [], tickets: {}, units };
  const tickets = await getTickets([...new Set(units.flatMap((u) => u.keys))]);
  const text = storageToBlocks(storage).map((x) => x.text).join('\n');
  // keys that already carry a Driftcheck note on this page: the reader sees what Jira says, so the page is fixed for them
  const noted = new Set([...text.matchAll(/Update \(Driftcheck[^)]*\):[^\n]*/g)].flatMap((m) => m[0].match(re) || []));
  const findings = [], agree = [];
  for (const u of units) {
    if (/^\s*Update \(Driftcheck\b/.test(u.sentence)) continue; // the note itself
    const found = judgeKb({ ...u, space, title }, tickets, text).filter((f) => u.inherited || !noted.has(f.key)); // a dated note under the keyed line does not fix a later line that says the same
    for (const f of found) findings.push({ unit: u, f });
    if (!found.length && claimOf(u.sentence).open) for (const k of u.keys.filter((x) => tickets[x])) agree.push({ unit: u, key: k });
  }
  return { findings, agree, tickets, units };
}
