// Unit tests for the knowledge-base checker (bug-state sentences vs Jira). Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeKb, pageVersion, fixedInNote, pagePlatform } from '../core/kb.js';
import { keyedSentences } from '../core/kbtext.js';
import { addNote } from '../src/lib/kbservice.js';

const RE = /\b(JRASERVER|CONFSERVER)-\d+\b/g;
const t = (key, status, res, fix, date = '2022-07-21T00:00:00.000+0000') => ({ key, fields: { summary: 'S', status: { name: status, statusCategory: { key: status === 'Closed' || status === 'Resolved' ? 'done' : 'new' } }, resolution: res ? { name: res } : null, fixVersions: (fix || []).map((name) => ({ name })), resolutiondate: res ? date : null, issuetype: { name: 'Bug' } } });
const ART = '<h2>Problem</h2><p>Indexing stops after a restart.</p><h2>Cause</h2><p>This is an open issue being tracked at <a href="https://jira.atlassian.com/browse/JRASERVER-45878">JRASERVER-45878</a>.</p>';

test('space keys map to versions', () => {
  const v = (s) => { const p = pageVersion(s); return p && p.major + '.' + p.minor; };
  assert.equal(v('ADMINJIRASERVER112'), '11.2');
  assert.equal(v('JIRASERVER0810'), '8.10');
  assert.equal(v('JIRASERVER095'), '9.5');
});

test('"open issue being tracked" vs a fixed ticket is flagged, with a fixed-in note', () => {
  const units = keyedSentences(ART, RE);
  assert.equal(units.length, 1);
  const f = judgeKb({ ...units[0], space: 'ADMINJIRASERVER112', title: 'Indexing stops' }, { 'JRASERVER-45878': t('JRASERVER-45878', 'Closed', 'Fixed', ['9.1.0']) }, ART);
  assert.equal(f.length, 1);
  assert.equal(f[0].kind, 'says-open-but-fixed');
  assert.match(fixedInNote(f[0]), /9\.1\.0/);
});

test('a still-open ticket is not flagged', () => {
  const units = keyedSentences(ART, RE);
  assert.equal(judgeKb({ ...units[0], space: 'ADMINJIRASERVER112' }, { 'JRASERVER-45878': t('JRASERVER-45878', 'Gathering Impact', null, []) }, ART).length, 0);
});

test('the article already names the fix version: not flagged', () => {
  const art = ART.replace('</p>', ' Fixed in 9.1.0.</p>');
  const units = keyedSentences(art, RE);
  assert.equal(judgeKb({ ...units[0], space: 'ADMINJIRASERVER112' }, { 'JRASERVER-45878': t('JRASERVER-45878', 'Closed', 'Fixed', ['9.1.0']) }, art).length, 0);
});

test('addNote puts an info panel after the stale paragraph', () => {
  const out = addNote(ART, { keys: ['JRASERVER-45878'], context: 'This is an open issue being tracked at JRASERVER-45878.', result: { note: 'Fixed in 9.1.0 (Jira, 21 Jul 2022).' } });
  assert.ok(out.includes('ac:name="info"'));
  assert.ok(out.indexOf('ac:name="info"') > out.indexOf('JRASERVER-45878</a>.</p>'));
});

test('platform notice "Cloud and Data Center" is not a cloud-only page', () => {
  assert.equal(pagePlatform('JIRAKB', 'Unable to find or add Calendar Gadget in Jira', 'Platform Notice: Cloud and Data Center - This article applies equally to both cloud and data center platforms.'), null);
  assert.equal(pagePlatform('JIRAKB', 'x', 'Platform Notice: Cloud - This article applies to Atlassian products on the cloud platform.'), 'cloud');
  assert.equal(pagePlatform('JIRAKB', 'x', 'Platform Notice: Data Center Only - This article only applies to Atlassian products on the Data Center platform.'), 'dc');
});

test('an upgrade guide to one release: its Known problems list is history, not a stale claim', async () => {
  const { judgeKb, RELEASE_GUIDE } = await import('../core/kb.js');
  assert.ok(RELEASE_GUIDE.test('Upgrade Guide from 7.2+ to Jira 7.6'));
  assert.ok(RELEASE_GUIDE.test('How to Upgrade Jira Data Center to Version 7.2x: Complete Step-by-Step Guide'));
  assert.ok(!RELEASE_GUIDE.test('Jira throws timeout errors on install or upgrade'));
  const tickets = { 'JRASERVER-60604': { key: 'JRASERVER-60604', fields: { summary: 'Jira throws protocol violation error', status: { name: 'Closed' }, resolution: { name: 'Fixed' }, resolutiondate: '2018-05-29T00:00:00.000+0000', fixVersions: [{ name: '7.6.6', releaseDate: '2018-05-29' }], versions: [] } } };
  const unit = { sentence: 'JRASERVER-60604 - Jira throws protocol violation error', prev: 'Workaround', next: '', keys: ['JRASERVER-60604'], space: 'SUPPORTKB', heading: 'Known Problems' };
  assert.equal(judgeKb({ ...unit, title: 'Upgrade Guide from 7.2+ to Jira 7.6' }, tickets).length, 0);
  assert.equal(judgeKb({ ...unit, title: 'Reindex fails with a protocol violation error' }, tickets).length, 1);
});

test('an open-sounding line whose fix release the page names elsewhere is not flagged, and says why', async () => {
  const { checkKb } = await import('../core/kbcheck.js');
  const html = '<h2>Solution</h2><p>Please track JRASERVER-73257 for a fix.</p><p>Plugin 6.0.1 comes bundled with Jira 9.0.0, 8.22.3, 8.20.10.</p>';
  const r = await checkKb({ storage: html, title: 'T', space: 'SUPPORTKB', projects: ['JRASERVER'], getTickets: async () => ({ 'JRASERVER-73257': t('JRASERVER-73257', 'Closed', 'Fixed', ['8.20.10', '8.22.3', '9.0.0']) }) });
  assert.equal(r.findings.length, 0);
  assert.equal(r.agree[0].why, 'names-fix');
  assert.deepEqual(r.agree[0].versions, ['8.20.10', '8.22.3', '9.0.0']);
});

test('IT known-error pages (Atlassian\'s ITSM known errors template) against a resolved problem record', async () => {
  const { checkKb } = await import('../core/kbcheck.js');
  const html = '<h2>Workaround</h2><p>Until ITSM-7 is resolved, ask the user to reconnect.</p><h2>Solutions in progress</h2><p>A permanent fix is in progress under ITSM-7: rolling out VPN client 5.2.</p><p>Once ITSM-7 is resolved, remove this page.</p>';
  const tk = { 'ITSM-7': { key: 'ITSM-7', fields: { summary: 'VPN drops', status: { name: 'Resolved', statusCategory: { key: 'done' } }, resolution: { name: 'Done' }, fixVersions: [], resolutiondate: '2026-11-20T10:00:00.000+0000', issuetype: { name: 'Problem' } } } };
  const r = await checkKb({ storage: html, title: 'Known error: VPN drops', space: 'IT', projects: ['ITSM'], getTickets: async () => tk });
  assert.equal(r.findings.length, 2);
  assert.equal(r.findings[0].f.jira, 'resolved on 2026-11-20');
  assert.match(r.findings[0].f.applies, /no release/);
});
