// Every sentence on the fetched Atlassian pages that cites a public Jira key, with its page and ticket.
// Usage: node bench/kb-units.mjs DATADIR  -> DATADIR/units.jsonl
import fs from 'node:fs';
import { keyedSentences } from '../core/kbtext.js';
const D = process.argv[2];
const pages = JSON.parse(fs.readFileSync(D + '/pages.json', 'utf8'));
const PROJ = ['JRASERVER','JSWSERVER','JSDSERVER','CONFSERVER','BSERV','BAM','CWD','JRACLOUD','CONFCLOUD','JSDCLOUD','JSWCLOUD'];
const KRE = new RegExp('\\b(' + PROJ.join('|') + ')-\\d+\\b', 'g');
const out = [];
for (const p of pages) keyedSentences(p.storage, KRE).forEach((u, n) => out.push(JSON.stringify({ uid: p.id + ':' + n, pid: String(p.id), space: p.space, title: p.title, url: p.url, edited: p.edited, ...u })));
fs.writeFileSync(D + '/units.jsonl', out.join('\n') + '\n');
console.log(out.length, 'units');
