// the line before is shown only when the claim sits there: a lead-in ending in ':' or a bare key under it; never code or another key
const AGREE = {
  open: () => 'still open on Jira: the article is right',
  'names-fix': (a) => 'Jira: ' + (a.ticket.status || 'closed') + ', fixed in ' + (a.ticket.fixVersions || []).join(', ') + '. The article names ' + a.versions.join(', ') + ' elsewhere, so it is not counted as wrong; read it to be sure',
  noted: (a) => 'Jira: fixed in ' + (a.ticket.fixVersions || []).join(', ') + '; the line or the next one already mentions a fix or an upgrade',
  scoped: () => 'the line is about older versions',
  version: () => 'Jira’s fix does not reach the version this page documents',
  'closed-other': (a) => 'Jira closed it as ' + (a.ticket.resolution || 'other') + ', not as unfixed',
};
function leadOf(b, s) { if (!b || s.length >= 90) return ''; const t = b.split(/(?<=[.:!?])\s/).slice(-1)[0]; return (/:\s*$/.test(t) || (/^\s*\(?[A-Z][A-Z0-9]+-\d+/.test(s) && /[.!?]\s*$/.test(t))) && !/[A-Z][A-Z0-9]+-\d+/.test(t) && !/\b\w+_\w+\b|[{};=]/.test(t) && t.length < 200 ? t + ' ' : ''; }
(() => {
  document.documentElement.classList.add('js');
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (v != null) n.setAttribute(k, v); } for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : String(k)); return n; };
  const fmt = (s) => s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const KIND = { 'says-open-but-fixed': ['Says open', 'tag-open'], 'says-tracked-but-closed-unfixed': ['Says tracked', 'tag-closed'], 'fixed-version-mismatch': ['Wrong version', 'tag-ver'] };
  // highlight the claim words inside a sentence
  const CUE = /(known (?:bug|issue|problem|limitation)s?|open issue|being tracked|is tracked|tracked (?:in|at|under|here|as)|not (?:yet )?(?:been )?fixed|no fix|unresolved|vote|watch|feature request|currently|follow its progress|there (?:is|are) (?:a )?(?:known )?(?:bug|issues?))/i;
  const said = (txt) => { const m = CUE.exec(txt); if (!m) return [txt]; return [txt.slice(0, m.index), el('mark', {}, m[0]), txt.slice(m.index + m[0].length)]; };

  const cut = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n)) + ' …';
  // keep the stale words in view: when they fall past the cut, start just before them
  const clip = (s, n, key) => { if (s.length <= n) return s; const m = CUE.exec(s); const at = m ? m.index : key && s.includes(key) ? s.indexOf(key) : -1; const end = m ? m.index + m[0].length : at + (key || '').length; if (at < 0 || end < n - 20) return cut(s, n); const from = s.lastIndexOf(' ', Math.max(0, Math.min(at - 70, s.length - n + 4))); return '… ' + cut(s.slice(from + 1), n); };
  // ---------- wall teaser ----------
  const wl = document.getElementById('wall-list');
  if (wl) fetch('/wall.json').then((r) => r.json()).then((w) => {
    const pick = ['1688897318', '1822590851', '1346244792', '186515527', '951412236', '1416822839'];
    for (const id of pick) { const x = w.find((y) => y.pageId === id && y.liveStale); if (x) wl.append(wallItem(x)); }
  }).catch(() => {});
  function wallItem(x) {
    const lead = leadOf(x.before, x.sentence);
    return el('li', {},
      el('span', { class: 'w-src' }, (x.spaceName || x.space) + (x.migrated ? ' · now on support.atlassian.com' : '') + (x.lastEdited ? ' · article stamped ' + fmt(x.lastEdited) : '')),
      el('span', { class: 'w-title' }, el('a', { href: x.liveUrl || x.url }, x.title)),
      el('span', { class: 'w-says' }, el('span', { class: 'tag ' + (KIND[x.kind] || ['', ''])[1] }, (KIND[x.kind] || [x.kind])[0]), x.linkTitle ? el('span', { class: 'tag tag-ver', title: 'A bare “KEY - summary” link: the claim is in the lead-in before it' }, 'Link title') : null, '“', ...said(clip((lead + x.sentence).trim(), 220, x.key)), '”'),
      el('span', { class: 'w-jira' }, 'Jira: ', el('a', { class: 'key', href: x.ticketUrl }, x.key), ' ', el('b', { class: x.kind === 'says-tracked-but-closed-unfixed' ? 'st-unfixed' : null }, x.jira)));
  }
  window.__wallItem = wallItem;

  // ---------- live check ----------
  const form = document.getElementById('check'); if (!form) return;
  const input = document.getElementById('page'), cust = document.getElementById('cust'), go = document.getElementById('go'), out = document.getElementById('out'), ex = document.getElementById('examples');
  let seq = 0, ctl = null;
  fetch('/kb-featured.json').then((r) => r.json()).then((f) => {
    for (const p of f.pages) {
      const b = el('button', { type: 'button', 'aria-pressed': 'false' }, p.title.slice(0, 54) + (p.title.length > 54 ? '…' : ''));
      b.addEventListener('click', () => { input.value = p.url; ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); run(p.url, true); });
      ex.append(el('li', {}, b));
    }
  }).catch(() => {});
  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) { out.replaceChildren(el('p', { class: 'err' }, 'Paste a link to an Atlassian doc or KB article first, or pick an example below.')); input.focus(); return; } ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); run(v, true); });
  const fromUrl = () => { const v = new URLSearchParams(location.search).get('url'); if (v) { input.value = v; run(v, false); } };
  window.addEventListener('popstate', fromUrl);
  if (new URLSearchParams(location.search).get('url')) { fromUrl(); document.getElementById('try').scrollIntoView(); }

  async function run(v, push) {
    const my = ++seq; if (ctl) ctl.abort(); ctl = new AbortController();
    if (push) { const u = new URL(location.href); u.searchParams.set('url', v); u.hash = 'try'; if (u.href !== location.href) history.pushState(null, '', u); }
    go.disabled = true; go.textContent = 'Checking…';
    out.replaceChildren(el('p', { class: 'status' }, 'Reading the article and asking jira.atlassian.com…'));
    const t0 = performance.now();
    try {
      const cv = cust && cust.value.trim(); const r = await fetch('/api/kb?url=' + encodeURIComponent(v) + (cv ? '&customer=' + encodeURIComponent(cv) : ''), { signal: ctl.signal });
      const j = await r.json().catch(() => ({ error: 'Unexpected answer from the server.' }));
      if (my !== seq) return;
      if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
      render(j, Math.round(performance.now() - t0));
    } catch (e) {
      if (my !== seq || e.name === 'AbortError') return;
      out.replaceChildren(el('p', { class: 'err' }, e.message || 'Something went wrong. Try again.'));
    } finally { if (my === seq) { go.disabled = false; go.textContent = 'Check article'; } }
  }
  function copyBtn(t) { const b = el('button', { type: 'button', class: 'copy' }, 'Copy'); b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy'; } setTimeout(() => { b.textContent = 'Copy'; }, 1600); }); return b; }
  function render(j, ms) {
    const kids = [el('div', { class: 'res-head' }, el('h3', {}, el('a', { href: j.movedTo || j.url }, j.title))),
      j.releaseUnread ? el('p', { class: 'unread' }, 'Driftcheck couldn’t read a release from “' + j.customerAsked + '”, so nothing below is specific to this customer. Write it like “Jira 9.12.3” or “Confluence Cloud”.') : null,
      el('p', { class: 'res-meta' }, 'Checked live in ' + (ms / 1000).toFixed(1) + ' s' + (j.lastEdited ? ' · last updated ' + fmt(j.lastEdited) : '') + (j.movedTo ? ' · Atlassian moved it to support.atlassian.com; this is the live copy' : '') + ' · cites ' + j.cited + ' work item' + (j.cited === 1 ? '' : 's') + ' on Atlassian’s public Jira')];
    if (!j.findings.length) {
      const unread = (j.items || []).filter((t) => t.verdict === 'resolved-unread');
      kids.push(el('p', {}, !j.cited ? 'This article cites no work item on Atlassian’s public Jira, so there is nothing to check.'
        : 'Driftcheck found no line it can show is out of date.' + (j.agree.length ? ' It read ' + (j.agree.length === 1 ? 'a line that calls' : 'lines that call') + ' a cited bug open or pending; why ' + (j.agree.length === 1 ? 'it was' : 'they were') + ' not counted:' : unread.length ? ' No sentence here reads to it as calling a cited bug open, tracked or pending.' : '')));
      const seen = new Set();
      const ag = j.agree.filter((a) => !seen.has(a.key + a.why) && seen.add(a.key + a.why));
      if (ag.length) kids.push(el('ul', { class: 'agree' }, ag.map((a) => el('li', {}, el('a', { class: 'key', href: a.ticket.url }, a.key), ' “' + clip(a.sentence, 160, a.key) + '” · ', el('span', { class: 'v-' + (a.why === 'open' ? 'agrees' : 'not-counted') }, AGREE[a.why] ? AGREE[a.why](a) : 'not counted')))));
      if (unread.length) kids.push(el('p', { class: 'unread' }, 'Jira shows ' + unread.map((t) => t.key + ' fixed' + (t.fixVersions && t.fixVersions.length ? ' in ' + t.fixVersions.join(', ') : '')).join('; ') + '. Driftcheck reads only some ways of saying a bug is open, so give the article a quick read.'));
    }
    else kids.push(el('div', { class: 'kbres' }, j.findings.map((f) => {
      const lead = leadOf(f.before, f.sentence);
      return el('article', { class: 'kbcard' },
        el('p', { class: 'says' }, el('span', { class: 'tag ' + (KIND[f.kind] || ['', ''])[1] }, f.listed ? 'Listed as known' : (KIND[f.kind] || [f.kind])[0]), '“', ...said((lead + f.sentence).trim()), '”', f.heading ? el('span', { class: 'lead' }, ' · under “' + f.heading + '”') : null),
        ...(f.also || []).map((a) => el('p', { class: 'says' }, el('span', { class: 'lead' }, 'And later: '), '“', ...said(clip(a.sentence, 220, f.key)), '”', a.heading ? el('span', { class: 'lead' }, ' · under “' + a.heading + '”') : null)),
        el('p', { class: 'jira' }, 'Jira: ', el('a', { class: 'key', href: f.ticket.url }, f.key), el('span', {}, f.ticket.summary || ''), el('span', { class: 'st' + (f.kind === 'says-tracked-but-closed-unfixed' ? ' st-unfixed' : '') }, f.jira)),
        el('p', { class: 'why' }, f.why + ' ' + (f.applies || '')),
        f.customer ? el('p', { class: 'cust cust-' + f.customer.status }, el('b', {}, ({ 'has-fix': 'Already fixed', 'needs-upgrade': 'Still affected', 'no-fix-coming': 'No fix coming', 'check-rollout': 'Resolved, no release named', unknown: 'Check the release' })[f.customer.status] + ' · ' + (f.customer.release || j.customerVersion) + ': '), f.customer.line) : null,
        el('div', { class: 'notebox' }, el('b', {}, 'The note the app adds to the article: '), f.note),
        f.reply ? el('div', { class: 'replybox' }, el('b', {}, 'The reply the app writes for ' + (j.customerVersion ? 'this customer' : 'the customer') + ': '), el('span', { class: 'reply-text' }, f.reply), copyBtn(f.reply)) : null);
    })));
    const forC = (j.items || []).filter((t) => t.customer);
    if (j.customerVersion && forC.length) kids.push(el('div', { class: 'custitems' }, el('p', {}, el('b', {}, (j.findings.length ? 'Other fixed bugs it cites, for ' : 'Fixed bugs it cites, for ') + j.customerVersion + ':')),
      el('ul', {}, forC.map((t) => el('li', { class: 'cust cust-' + t.customer.status }, el('a', { class: 'key', href: t.url }, t.key), ' ', el('b', {}, ({ 'has-fix': 'Already fixed', 'needs-upgrade': 'Still affected', unknown: 'Check the release' })[t.customer.status] + ': '), t.customer.line)))));
    // nothing flagged and nothing read as open: show what it cites, open, so the result can be checked
    const bare = !j.findings.length && !(j.agree || []).length;
    if (j.items && j.items.length && (j.items.length > 1 || bare)) kids.push(el('details', { class: 'items', ...(bare ? { open: '' } : {}) }, el('summary', {}, j.items.length === 1 ? 'The cited work item, as Jira has it' : 'All ' + j.items.length + ' cited work items'), el('ul', {}, j.items.map((t) => el('li', {}, el('a', { class: 'key', href: t.url }, t.key), ' ' + (t.status ? t.status + (t.resolution ? ' · ' + t.resolution : '') + (t.fixVersions && t.fixVersions.length ? ' in ' + t.fixVersions.join(', ') : '') : 'not readable on Jira') + ' · ', el('span', { class: 'v-' + t.verdict }, { contradicted: 'the article contradicts Jira (above)', agrees: 'still open on Jira: the article is right', 'not-counted': 'reads as open, not counted (see above)', 'resolved-unread': 'fixed on Jira; no line read as calling it open', 'no-claim': 'cited without saying it is open or fixed: nothing to check' }[t.verdict]))))));
    out.replaceChildren(...kids.filter(Boolean));
    // on a phone the result lands below the fold: bring it into view
    if (out.getBoundingClientRect().top > innerHeight - 120) out.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
})();
