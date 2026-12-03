// Builds web/public/evidence.html from web/public/flags.json and numbers.json.
// Usage: node bench/site.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const f = JSON.parse(readFileSync('web/public/flags.json', 'utf8'));
const n = JSON.parse(readFileSync('numbers.json', 'utf8'));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ok = f.items.filter((x) => x.grade === 'correct').length;
const items = [...f.items].sort((a, b) => (a.grade === b.grade ? 0 : a.grade === 'wrong' ? -1 : 1));
const li = (x) => '<li><span class="g ' + (x.grade === 'correct' ? 'g-right">Right' : 'g-wrong">Wrong') + '</span><span class="t"><a href="' + esc(x.url) + '">' + esc(x.page) + '</a></span>'
  + '<span class="sv">Page says <b>' + esc(String(x.page_says).replace(/^["\[]+|["\]]+$/g, '')) + '</b> · <a class="k" href="https://issues.apache.org/jira/browse/' + esc(x.issue) + '">' + esc(x.issue) + '</a> in Jira: <b>' + esc(x.jira_says) + '</b></span>'
  + '<span class="why">' + esc(x.reason || '') + '</span></li>';
const body = '<h1>Every serious flag, graded</h1>'
  + '<p class="measure">Driftcheck’s serious flags on ' + n.pages_read.toLocaleString('en') + ' public Apache Kafka and Flink wiki pages (data fetched ' + esc(String(n.data.fetched_at || '').slice(0, 10) || n.data.today) + '). ' + ok + ' of ' + f.items.length + ' are right. The ' + (f.items.length - ok) + ' counted as wrong come first, each with its reason.</p>'
  + '<p class="measure small"><strong>How they were graded.</strong> ' + esc(f.method) + '</p>'
  + '<p class="measure small">Not counted as serious, but shown in the app: release lines implied only by a page title, owner and due-date mismatches, a page that drops a proposal whose ticket was done another way, tickets closed as “Later”, and open umbrella tickets whose sub-tasks may have shipped. Numbers: <a href="https://github.com/ToukoUrsin/driftcheck/blob/main/numbers.json">numbers.json</a>.</p>'
  + '<ul class="flags">' + items.map(li).join('') + '</ul>';
const shell = readFileSync('web/public/privacy.html', 'utf8');
const head = shell.slice(0, shell.indexOf('<main'));
const foot = shell.slice(shell.indexOf('</main>') + 7);
writeFileSync('web/public/evidence.html', head.replace(/<title>[^<]*<\/title>/, '<title>Every serious flag, graded · Driftcheck</title>') + '<main class="legal">' + body + '</main>' + foot);
console.log('evidence', f.items.length, ok);
