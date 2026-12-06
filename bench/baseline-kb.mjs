// Strongest fair baseline: one plain frontier-model call per unit, same input the labellers saw.
// Usage: hsec exec --only CLIPROXY_API_KEY -- pool-anthropic node bench/baseline-kb.mjs UNITS.jsonl OUT.jsonl [model]
import fs from 'node:fs';
const [U, O, MODEL = 'claude-opus-5-5'] = process.argv.slice(2);
const BASE = process.env.ANTHROPIC_BASE_URL || 'http://127.0.0.1:8317';
const KEY = process.env.ANTHROPIC_API_KEY || process.env.CLIPROXY_API_KEY;
const units = fs.readFileSync(U, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const done = new Map(fs.existsSync(O) ? fs.readFileSync(O, 'utf8').split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return [j.uid, j]; }).filter(([, j]) => j.label !== 'ERROR') : []);
const SYS = 'You check Atlassian product documentation and knowledge-base articles against Atlassian\'s public Jira. Given one sentence from a page (with its page, heading and neighbouring sentences) and a snapshot of each Jira work item it cites, decide whether the sentence tells this page\'s readers something about the work item\'s state that Jira contradicts (for example it calls the bug open, known, being tracked, not fixed yet, or asks readers to vote for it, while Jira shows it fixed or closed; or it says fixed in a version Jira does not list). Take the page\'s product version into account: versioned doc spaces encode a version (BAMBOO0903 = Bamboo 9.3, CONF95 = Confluence 9.5, ADMINJIRASERVER112 = Jira 11.2) and a known-bug note is correct for readers of a version that does not have the fix yet; KB spaces (JIRAKB, CONFKB, ...) are read on every supported version. Answer with JSON only: {"label":"STALE"|"OK"|"UNSURE","key":"<key or null>","reason":"<one sentence>"}';
async function call(u) {
  const body = { model: MODEL, max_tokens: 4000, system: SYS, messages: [{ role: 'user', content: JSON.stringify({ page: u.page, heading: u.heading, before: u.before, sentence: u.sentence, after: u.after, tickets: u.tickets }) }] };
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(BASE + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
      if (!r.ok) { await new Promise((s) => setTimeout(s, 3000 * (i + 1))); continue; }
      const j = await r.json(); const t = (j.content || []).map((c) => c.text || '').join('');
      const m = /\{[\s\S]*\}/.exec(t); const p = m ? JSON.parse(m[0]) : null;
      if (p && p.label) return { ...p, model: j.model };
    } catch { await new Promise((s) => setTimeout(s, 3000 * (i + 1))); }
  }
  return { label: 'ERROR' };
}
const todo = units.filter((u) => !done.has(u.uid));
let k = 0;
await Promise.all(Array.from({ length: Number(process.env.CONC || 4) }, async () => { while (k < todo.length) { const u = todo[k++]; const r = await call(u); fs.appendFileSync(O, JSON.stringify({ uid: u.uid, n: u.n, ...r }) + '\n'); } }));
console.log('done', units.length);
