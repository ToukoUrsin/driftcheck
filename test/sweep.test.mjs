// Unit tests for "Fix a whole space" (bulk fixed-in notes) and the article importer helpers. Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCursor, compactCheck, noteable, tally } from '../src/lib/sweep.js';
import { applyNotes, noteSummary, importedArticle, sourceSpace, dropClutter } from '../src/lib/kbservice.js';
import { WALL_ARTICLES, SAMPLE_ARTICLES, ARTICLE_SETS } from '../src/lib/articles.js';

const ART = '<h2>Cause</h2><p>This is an open issue being tracked at <a href="https://jira.atlassian.com/browse/JRASERVER-45878">JRASERVER-45878</a>.</p>' +
  '<p>Unrelated paragraph.</p><p>Exports are slow. This is a known bug, please vote for CONFSERVER-1234.</p>';
const row = (key, context, jira) => ({ id: 'kb:' + key, keys: [key], context, kb: true, fixable: true, result: { verdict: 'disagree', key, says: 'being tracked', jira, note: 'Update (Driftcheck): ' + key + ' is ' + jira + ' on Jira.' } });

test('nextCursor reads the cursor from a Confluence v2 next link', () => {
  assert.equal(nextCursor('/wiki/api/v2/spaces/9/pages?limit=250&cursor=eyJpZCI6MTJ9%3D&status=current'), 'eyJpZCI6MTJ9=');
  assert.equal(nextCursor('/wiki/api/v2/spaces/9/pages?cursor=abc'), 'abc');
  assert.equal(nextCursor(undefined), null);
  assert.equal(nextCursor('/wiki/api/v2/spaces/9/pages?limit=250'), null);
});

test('applyNotes adds every note on one storage string, and noteSummary keeps the single-note message', () => {
  const rows = [row('JRASERVER-45878', 'This is an open issue being tracked at JRASERVER-45878.', 'fixed in 9.1.0'), row('CONFSERVER-1234', 'This is a known bug, please vote for CONFSERVER-1234.', 'fixed in 8.5.0')];
  const { storage, applied, missed } = applyNotes(ART, rows);
  assert.equal(applied.length, 2);
  assert.equal(missed.length, 0);
  assert.equal((storage.match(/ac:name="info"/g) || []).length, 2);
  assert.ok(storage.indexOf('JRASERVER-45878 is fixed in 9.1.0') < storage.indexOf('Unrelated paragraph'));
  assert.ok(storage.indexOf('CONFSERVER-1234 is fixed in 8.5.0') > storage.indexOf('please vote'));
  assert.equal(noteSummary(rows.slice(0, 1)), 'added a fixed-in note for JRASERVER-45878 (Jira: fixed in 9.1.0)');
  assert.match(noteSummary(rows), /^added 2 fixed-in notes: JRASERVER-45878 \(Jira: fixed in 9\.1\.0\); CONFSERVER-1234/);
  const many = Array.from({ length: 12 }, (_, i) => row('JRASERVER-' + (100 + i), 'x', 'fixed in 9.1.0 (resolved 2022-07-21)'));
  assert.ok(noteSummary(many).length <= 230);
});

test('applyNotes reports a note with no place to go', () => {
  const { applied, missed } = applyNotes(ART, [row('BAM-1', 'BAM-1 is tracked.', 'fixed')]);
  assert.equal(applied.length, 0);
  assert.equal(missed.length, 1);
});

test('compactCheck keeps only contradicted statements; tally and noteable count KB notes only', () => {
  const r = { pageId: 7, title: 'P', url: 'u', version: 3, rows: [
    { id: 'a', keys: ['X-1'], kind: 'status', context: 'c', value: 'DONE', fixable: true, result: { verdict: 'disagree', key: 'X-1', says: 'DONE', jira: 'In Progress' } },
    { id: 'kb:X-2:1', keys: ['X-2'], kind: 'bug state', kb: true, context: 'tracked in X-2', fixable: true, result: { verdict: 'disagree', key: 'X-2', says: 'tracked in', jira: 'fixed in 2.0' }, issue: { url: 'https://jira/X-2' } },
    { id: 'b', keys: ['X-3'], kind: 'status', result: { verdict: 'agree' } },
    { id: 'c', keys: ['X-4'], kind: 'date', result: { verdict: 'unknown' } },
  ] };
  const c = compactCheck(r);
  assert.equal(c.pageId, '7');
  assert.equal(c.version, 3);
  assert.equal(c.statements, 3);
  assert.deepEqual(c.findings.map((f) => f.id), ['a', 'kb:X-2:1']);
  assert.equal(c.findings[1].issueUrl, 'https://jira/X-2');
  assert.deepEqual(noteable(c.findings).map((f) => f.id), ['kb:X-2:1']);
  const t = tally([c, { pageId: '8', error: 'boom' }, { pageId: '9', findings: [] }]);
  assert.deepEqual(t, { checked: 3, errors: 1, contradicted: 2, affected: 1, notes: 1, noteArticles: 1 });
});

test('importedArticle: source banner with link, space for version, and a flattened fallback', () => {
  const p = { id: '1688897318', title: 'Commonly asked CSV questions and known issues', _links: { webui: '/spaces/ADMINJIRASERVER112/pages/1688897318/Commonly+asked' }, space: { key: 'ADMINJIRASERVER112' }, version: { when: '2025-01-02T00:00:00Z' },
    body: { storage: { value: '<p>Known issue: JRASERVER-45878.</p><ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[x < y]]></ac:plain-text-body></ac:structured-macro>' } } };
  const a = importedArticle(p);
  assert.equal(a.title, p.title);
  assert.match(a.head, /Imported from Atlassian's public docs: <a href="https:\/\/confluence\.atlassian\.com\/spaces\/ADMINJIRASERVER112\/pages\/1688897318/);
  assert.equal(sourceSpace(a.body), 'ADMINJIRASERVER112');
  assert.ok(a.body.startsWith(a.head) && a.body.includes('JRASERVER-45878'));
  assert.ok(!a.flatBody.slice(a.head.length).includes('ac:structured-macro'));
});

test('the wall set: 40 distinct real page ids, including the CSV and HTTP access tokens articles', () => {
  assert.equal(WALL_ARTICLES.length, 40);
  assert.equal(new Set(WALL_ARTICLES).size, 40);
  assert.ok(WALL_ARTICLES.every((id) => /^\d+$/.test(id)));
  assert.ok(WALL_ARTICLES.includes('1688897318') && WALL_ARTICLES.includes('1822590851'));
  assert.equal(SAMPLE_ARTICLES.length, 8);
  assert.equal(ARTICLE_SETS.wall, WALL_ARTICLES);
});

test('dropClutter removes the Page Migrated box, the robots table and the template instructions', () => {
  const s = '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:parameter ac:name="title">Page Migrated</ac:parameter><ac:rich-text-body><p>This page has been moved.</p></ac:rich-text-body></ac:structured-macro><ac:structured-macro ac:name="details" ac:schema-version="1"><ac:rich-text-body><table><tbody><tr><td>robots</td><td>noindex</td></tr></tbody></table></ac:rich-text-body></ac:structured-macro><ac:structured-macro ac:name="hide"><ac:plain-text-body><![CDATA[x]]></ac:plain-text-body></ac:structured-macro><h1>Solution</h1><ac:structured-macro ac:name="info"><ac:rich-text-body><p>Keep me</p></ac:rich-text-body></ac:structured-macro>';
  const o = dropClutter(s);
  assert.doesNotMatch(o, /Page Migrated|noindex|CDATA/);
  assert.match(o, /<h1>Solution<\/h1>/);
  assert.match(o, /Keep me/);
});
