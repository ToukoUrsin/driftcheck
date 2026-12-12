// Replies, panel lines and Rovo say what the article's line says, never more. Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeKb, claimKind, claimPhrase } from '../core/kb.js';
import { keyedSentences } from '../core/kbtext.js';
import { replyText } from '../core/support.js';

const RE = /\b(JRASERVER|CONFSERVER)-\d+\b/g;
const t = (key, status, res, fix) => ({ key, fields: { summary: 'Mail queue fills up', status: { name: status, statusCategory: { key: res ? 'done' : 'new' } }, resolution: res ? { name: res } : null, fixVersions: (fix || []).map((name) => ({ name })), resolutiondate: res ? '2023-08-30T00:00:00.000+0000' : null, issuetype: { name: 'Bug' } } });
const judge = (html, ticket, title = 'Mail queue') => { const u = keyedSentences(html, RE); return judgeKb({ ...u[0], space: 'SUPPORTKB', title }, { [ticket.key]: ticket }, html); };

test('"Due to the bug tracked in KEY": the reply, the panel and Rovo say it points to the bug, not that it calls it open', () => {
  const html = '<p>Due to the bug tracked in <a href="https://jira.atlassian.com/browse/JRASERVER-67279">JRASERVER-67279</a>, outgoing mail stays in the queue.</p>';
  const f = judge(html, t('JRASERVER-67279', 'Closed', 'Fixed', ['9.4.18', '9.11.0']));
  assert.equal(f.length, 1);
  assert.equal(f[0].claim, 'tracked');
  assert.match(f[0].why, /^The article points to JRASERVER-67279 as the bug that tracks this and does not say it is fixed\. Jira: fixed in 9\.4\.18, 9\.11\.0/);
  const r = replyText({ title: 'Mail queue', f: f[0], cv: null });
  assert.match(r, /^An update to "Mail queue": it points to JRASERVER-67279 as the bug that tracks this and does not say it is fixed, but Jira shows it fixed in 9\.4\.18/);
  assert.doesNotMatch(r, /still open|describes|unresolved/);
  // the reply and the panel use the same words
  assert.ok(r.includes(claimPhrase('JRASERVER-67279', f[0].claim, f[0].says)) && f[0].why.includes(claimPhrase('JRASERVER-67279', f[0].claim, f[0].says)));
});

test('each kind of line is described as what it says', () => {
  const k = (s) => claimKind(s);
  assert.equal(k('tracked in'), 'tracked');
  assert.equal(k('being tracked'), 'tracked');
  assert.equal(k('has not been fixed'), 'open');
  assert.equal(k('still open'), 'open');
  assert.equal(k('Until JRASERVER-1 is fixed'), 'until-fixed');
  assert.equal(k('in the meantime'), 'until-fixed');
  assert.equal(k('please vote'), 'follow');
  assert.equal(k('a known bug'), 'known');
  assert.equal(k('Known issues'), 'listed');
  assert.equal(k('Known problems', true), 'listed');
  assert.equal(k(''), 'cites');
  assert.equal(claimPhrase('X-1', 'open'), 'says X-1 is not fixed yet');
  assert.equal(claimPhrase('X-1', 'until-fixed'), 'gives steps to use until X-1 is fixed');
  assert.equal(claimPhrase('X-1', 'cites'), 'cites X-1 and does not say it is fixed');
  assert.equal(claimPhrase('X-1', 'known'), 'calls X-1 a known issue and does not say it is fixed');
  assert.equal(claimPhrase('X-1', 'follow'), 'asks readers to follow X-1 for a fix');
});

test('a line that says the bug is not fixed is quoted as saying so; a workaround line as a workaround until the fix', () => {
  const fx = t('JRASERVER-62072', 'Closed', 'Fixed', ['9.11.0']);
  const a = judge('<p>This bug JRASERVER-62072 has not been fixed yet.</p>', fx)[0];
  assert.equal(a.claim, 'open');
  assert.match(replyText({ title: 'Mail queue', f: a, cv: null }), /it says JRASERVER-62072 is not fixed yet, but Jira shows it fixed in 9\.11\.0/);
  const b = judge('<p>Until JRASERVER-62072 is fixed, restart the mail queue job every hour.</p>', fx)[0];
  assert.equal(b.claim, 'until-fixed');
  assert.match(replyText({ title: 'Mail queue', f: b, cv: null }), /it gives steps to use until JRASERVER-62072 is fixed, but Jira shows it fixed/);
});

test('a reply for a finding without a stored claim kind works it out from the stale words, never "still open"', () => {
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-67279', says: 'tracked in', jira: 'fixed in 9.11.0', ticket: { state: 'fixed', resolution: 'Fixed', resolved: '2023-08-30', fixVersions: [{ name: '9.11.0', ver: [9, 11, 0] }] } };
  const r = replyText({ title: 'Mail queue', f, cv: null });
  assert.match(r, /points to JRASERVER-67279 as the bug that tracks this and does not say it is fixed/);
  assert.doesNotMatch(r, /still open/);
});

test('a closed-unfixed bug the article tracks: says it points to the bug, then that no fix is coming', () => {
  const f = judge('<p>This problem is tracked in JRASERVER-1234.</p>', t('JRASERVER-1234', 'Closed', "Won't Fix", []))[0];
  assert.equal(f.kind, 'says-tracked-but-closed-unfixed');
  assert.match(f.why, /^The article points to JRASERVER-1234 as the bug that tracks this; Jira closed it as Won't Fix/);
  const r = replyText({ title: 'T', f, cv: null });
  assert.match(r, /^A correction to "T": it points to JRASERVER-1234 as the bug that tracks this, but that is out of date\./);
});
