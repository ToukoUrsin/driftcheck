// Support requests (Jira Service Management, or any Jira work item) that link knowledge-base articles:
// read every article the request links, find the bug-state lines Jira contradicts, and say what each means for this customer.
import api, { route, fetch } from '@forge/api';
import { articleLinks, adfText, customerVersion, forCustomer, replyText, internalNote, tinyToId } from '../../core/support.js';
import { parseVer } from '../../core/kb.js';
import { kbRows } from './kbservice.js';
import { projectKeys, siteBase } from './service.js';

const CAC = 'https://confluence.atlassian.com';
const as = (app) => (app ? api.asApp() : api.asUser());
const MARK = 'Driftcheck:';

/** The request's own text: summary, description and comments (Driftcheck's notes left out), plus the affects-versions field. */
export async function requestText(issueKey, asApp = false) {
  const r = await as(asApp).requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,versions,project,reporter,issuetype`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('Jira ' + r.status + ' reading ' + issueKey);
  const is = await r.json();
  const c = await as(asApp).requestJira(route`/rest/api/3/issue/${issueKey}/comment?maxResults=100&orderBy=created`, { headers: { Accept: 'application/json' } });
  const comments = c.ok ? ((await c.json()).comments || []).map((x) => ({ id: x.id, text: adfText(x.body), public: x.jsdPublic !== false, author: x.author?.displayName || '', app: x.author?.accountType === 'app', created: x.created })) : [];
  const human = comments.filter((x) => !x.app && !x.text.trim().startsWith(MARK));
  const desc = adfText(is.fields.description);
  return { key: is.key, summary: is.fields.summary || '', description: desc, comments: human, project: is.fields.project?.key, versions: (is.fields.versions || []).map((v) => v.name), reporter: is.fields.reporter?.displayName || null };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const deEnt = (s) => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));
function supportArticleHtml(html) {
  const a = html.indexOf('class="kb-article__body"'); const b = html.indexOf('class="kb-article-last-published"', a);
  const m = a > 0 ? html.slice(a, b > a ? b : a + 400000) : ((/<article[^>]*id="maincontent"[^>]*>([\s\S]*?)<\/article>/i.exec(html) || [])[1] || '');
  return ('<div ' + m).replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
}
async function getHtml(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Driftcheck Forge app)', Accept: 'text/html' }, redirect: 'follow' });
  if (!r.ok) throw new Error('article ' + r.status);
  return { url: r.url, text: await r.text() };
}

/** Read one linked article: { title, url, storage, sourceSpace, pageId, version, editable }. */
async function readArticle(a, asApp) {
  if (a.source === 'site') {
    const id = a.pageId || (a.tiny ? tinyToId(a.tiny) : null);
    if (!id) throw new Error('no page id in the link');
    const r = await as(asApp).requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status === 404 || r.status === 403 ? 'page not readable' : 'Confluence ' + r.status);
    const p = await r.json();
    return { title: p.title, url: a.url, storage: p.body?.storage?.value || '', pageId: p.id, version: p.version?.number, editable: true };
  }
  if (a.source === 'atlassian-confluence') {
    let id = a.pageId || (a.url.match(/-(\d{4,12})\.html$/) || [])[1];
    if (!id) { const live = await getHtml(a.url).catch(() => null); id = live && (/ajs-page-id" content="(\d+)"/.exec(live.text) || [])[1]; }
    if (!id) throw new Error('no page id in the link');
    const r = await fetch(CAC + '/rest/api/content/' + encodeURIComponent(id) + '?expand=body.storage,version,space', { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('confluence.atlassian.com ' + r.status);
    const p = await r.json();
    let storage = p.body?.storage?.value || '';
    const moved = /https:\/\/support\.atlassian\.com\/[^"<\s]+/.exec(storage);
    if (moved && /Page Migrated|has been moved/i.test(storage)) storage = supportArticleHtml((await getHtml(moved[0].replace(/&amp;/g, '&'))).text);
    return { title: p.title, url: CAC + (p._links?.webui || ''), storage, sourceSpace: p.space?.key, editable: false };
  }
  const live = await getHtml(a.url);
  const t = /<title>([^<]+)<\/title>/i.exec(live.text);
  return { title: deEnt(deEnt(t ? t[1] : a.url)).replace(/\s*\|.*$/, '').trim(), url: live.url || a.url, storage: supportArticleHtml(live.text), sourceSpace: /cloud/i.test(new URL(live.url || a.url).pathname.split('/')[1] || '') ? 'CLOUDKB' : 'SUPPORTKB', editable: false };
}

const finding = (row) => {
  const r = row.result || {}, is = row.issue || {};
  return { kind: r.kind, key: r.key || row.keys[0], jira: r.jira, says: r.says, claim: r.claim, listed: r.listed,
    ticket: { state: is.state || (r.kind === 'says-tracked-but-closed-unfixed' ? 'closed-unfixed' : 'fixed'), resolution: is.resolution, resolved: (/(\d{4}-\d{2}-\d{2})/.exec(String(r.jira || '')) || [])[1] || null, fixVersions: (is.fixVersions || []).map((n) => ({ name: n, ver: parseVer(n) })) } };
};

/**
 * Every KB article linked on a request, checked against Jira, with what each stale line means for this customer.
 * opts: { version: override the customer's release, asApp: run as the app (triggers) }
 */
export async function checkRequest(issueKey, opts = {}) {
  const req = await requestText(issueKey, !!opts.asApp);
  const base = await siteBase().catch(() => '');
  const host = base ? new URL(base).hostname : null;
  const all = [req.summary, req.description, ...req.comments.map((c) => c.text)].join('\n');
  const links = articleLinks(all, host);
  // the customer's release: what the customer wrote (summary, description, their comments), else the affects-versions field
  const cv = opts.version ? customerVersion('version ' + opts.version) || customerVersion(opts.version) : customerVersion([req.summary, req.description, ...req.comments.filter((c) => c.author === req.reporter).map((c) => c.text)].join('\n'), req.versions);
  const keys = opts.projectKeys || (opts.asApp ? new Set() : await projectKeys().catch(() => new Set()));
  const articles = [];
  for (const a of links.slice(0, 8)) {
    try {
      const art = await readArticle(a, !!opts.asApp);
      const rows = await kbRows({ title: art.title, sourceSpace: art.sourceSpace }, art.storage, a.source === 'site' ? keys : new Set(), base, { asApp: !!opts.asApp });
      const where = req.comments.find((c) => c.text.includes(a.url) || (a.pageId && c.text.includes(a.pageId)));
      const stale = rows.filter((r) => r.result.verdict === 'disagree').map((r) => {
        const f = finding(r);
        // the stale words may sit in the line before ("tracked in the following bug:" + "KEY - summary"): quote both
        const says = String(r.result.says || '').toLowerCase();
        const quote = !says || r.context.toLowerCase().includes(says) || !r.before ? r.context : r.before.replace(/^.*?(?=[^.!?]*$)/, '').trim() + ' ' + r.context;
        return { ...r, quote, customer: forCustomer(f, cv), reply: replyText({ title: art.title, f, cv }), note: internalNote({ title: art.title, url: art.url, f, cv, sentence: quote }) };
      }).reduce((gs, s) => {
        // one card per work item: two lines about the same bug ("tracked in KEY" and later "not fixed yet") get one reply and one fix
        const g = gs.find((x) => x.result.key === s.result.key);
        if (g) { g.quotes.push(s.quote); g.ids.push(s.id); g.id = g.ids.join('|'); } else gs.push({ ...s, quotes: [s.quote], ids: [s.id] });
        return gs;
      }, []);
      // the other work items it cites that Jira shows closed: what each means for this customer's release
      const cited = (rows.tickets || []).filter((t) => t.resolution && t.category === 'done' && !stale.some((s) => s.result.key === t.key)).map((t) => {
        // the state comes from the resolution id / status category (kbservice issueOf); the English name is the fallback
        const fixed = t.state ? t.state === 'fixed' : /^(fixed|done|resolved|deployed|released)$/i.test(t.resolution);
        const f = { kind: fixed ? 'says-open-but-fixed' : 'says-tracked-but-closed-unfixed', key: t.key, jira: (fixed ? 'fixed' : 'closed as ' + t.resolution) + (t.fixVersions.length ? ' in ' + t.fixVersions.join(', ') : ''), ticket: { state: fixed ? 'fixed' : 'closed-unfixed', resolution: t.resolution, resolved: null, fixVersions: t.fixVersions.map((n) => ({ name: n, ver: parseVer(n) })) } };
        return { key: t.key, summary: t.summary, jira: f.jira, customer: forCustomer(f, cv) };
      });
      articles.push({ source: a.source, link: a.url, url: art.url || a.url, title: art.title, pageId: art.pageId || null, version: art.version || null, editable: art.editable, linkedIn: where ? { author: where.author, public: where.public, created: where.created } : { author: 'request', public: true }, stale, cited, checked: rows.filter((r) => r.result.verdict === 'agree').length });
    } catch (e) {
      articles.push({ source: a.source, link: a.url, url: a.url, title: a.url, error: String(e.message || e).slice(0, 160), stale: [], checked: 0 });
    }
  }
  return { key: req.key, summary: req.summary, customerVersion: cv, versionFrom: opts.version ? 'you' : cv ? 'request' : null, articles, stale: articles.reduce((n, a) => n + a.stale.length, 0), checkedAt: new Date().toISOString() };
}

const adfPara = (text) => ({ type: 'doc', version: 1, content: String(text).split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) });
/** Add a comment to the request: to the customer (public) or an internal note. On a non-service project every comment is internal to Jira. */
export async function addComment(issueKey, text, isPublic, asApp = false) {
  const body = { body: adfPara(text), properties: [{ key: 'sd.public.comment', value: { internal: !isPublic } }] };
  const r = await as(asApp).requestJira(route`/rest/api/3/issue/${issueKey}/comment`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) return { ok: false, reason: 'Jira ' + r.status + ': ' + (await r.text()).slice(0, 200) };
  const j = await r.json();
  return { ok: true, id: j.id };
}

export { MARK };
