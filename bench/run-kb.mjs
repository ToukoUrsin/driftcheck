// Runs the KB checker over units. Usage: node bench/run-kb.mjs DATADIR UNITS.jsonl OUT.jsonl
import fs from 'node:fs';
import { judgeKb } from '../core/kb.js';
import { storageToBlocks } from '../core/kbtext.js';
const [D, U, O] = process.argv.slice(2);
const issues = JSON.parse(fs.readFileSync(D + '/issues.json', 'utf8'));
const pages = JSON.parse(fs.readFileSync(D + '/pages.json', 'utf8'));
const textOf = new Map(pages.map((p) => [String(p.id), storageToBlocks(p.storage).map((b) => b.text).join('\n')]));
const lines = fs.readFileSync(U, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const out = [];
for (const u0 of lines) {
  const u = u0.page ? { uid: u0.uid, n: u0.n, pid: u0.uid.split(':')[0], space: /support\.atlassian\.com/.test(u0.page.url || '') ? (/cloud/i.test(new URL(u0.page.url).pathname.split('/')[1]) ? 'CLOUDKB' : 'SUPPORTKB') : u0.page.space, title: u0.page.title, heading: u0.heading, sentence: u0.sentence, prev: u0.before, next: u0.after, keys: u0.tickets.map((t) => t.key), inherited: !!u0.inherited } : u0;
  const f = judgeKb(u, issues, textOf.get(u.pid) || '');
  out.push(JSON.stringify({ uid: u.uid, n: u.n, flag: f.length > 0, findings: f.map(({ ticket, ...x }) => x) }));
}
fs.writeFileSync(O, out.join('\n') + '\n');
console.log(out.length, 'units', out.filter((l) => l.includes('"flag":true')).length, 'flagged');
