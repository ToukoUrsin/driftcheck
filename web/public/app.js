(() => {
  document.documentElement.classList.add('js');
  const cmp = document.querySelector('.compare');
  if (cmp && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { cmp.classList.add('seen'); io.disconnect(); } }), { threshold: 0.4 });
    io.observe(cmp);
  } else if (cmp) cmp.classList.add('seen');
  if (cmp) setTimeout(() => cmp.classList.add('seen'), 4000);

  const form = document.getElementById('check');
  const input = document.getElementById('page');
  const go = document.getElementById('go');
  const out = document.getElementById('out');
  const ex = document.getElementById('examples');
  let seq = 0, ctl = null;
  const KIND = { status: 'Status', version: 'Release', owner: 'Owner', date: 'Due' };
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (v != null) n.setAttribute(k, v); } for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : String(k)); return n; };
  const clean = (v) => String(v ?? '').replace(/^[\s\["']+|[\s\]"']+$/g, '');
  const fmtDate = (s) => s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  fetch('/featured.json').then((r) => r.json()).then((f) => {
    for (const p of f.pages) {
      const b = el('button', { type: 'button', 'aria-pressed': 'false', 'data-id': p.id }, p.title.replace(/\s*\(.*\)$/, '').slice(0, 60));
      b.addEventListener('click', () => { input.value = p.url; ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); run(p.url, true); });
      ex.append(el('li', {}, b));
    }
  }).catch(() => {});

  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) { out.replaceChildren(el('p', { class: 'err' }, 'Paste a cwiki.apache.org page link or a page id first, or pick an example below.')); input.focus(); return; } ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); run(v, true); });
  // The checked page lives in the URL (?page=…), so reload, back and sharing a link all work.
  const fromUrl = () => { const v = new URLSearchParams(location.search).get('page'); if (v) { input.value = v; run(v, false); } else { out.replaceChildren(); input.value = ''; } };
  window.addEventListener('popstate', fromUrl);
  if (new URLSearchParams(location.search).get('page')) { fromUrl(); document.getElementById('try').scrollIntoView(); }

  async function run(v, push) {
    const my = ++seq; if (ctl) ctl.abort(); ctl = new AbortController();
    if (push) { const u = new URL(location.href); u.searchParams.set('page', v); u.hash = 'try'; if (u.href !== location.href) history.pushState(null, '', u); }
    go.disabled = true; go.textContent = 'Checking…';
    out.replaceChildren(el('p', { class: 'status' }, 'Reading the page on cwiki.apache.org and asking issues.apache.org…'));
    const t0 = performance.now();
    try {
      const r = await fetch('/api/check?page=' + encodeURIComponent(v), { signal: ctl.signal });
      const j = await r.json().catch(() => ({ error: 'Unexpected answer from the server.' }));
      if (my !== seq) return;
      if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
      render(j, Math.round(performance.now() - t0));
    } catch (e) {
      if (my !== seq || e.name === 'AbortError') return;
      out.replaceChildren(el('p', { class: 'err' }, e.message || 'Something went wrong. Try again.'));
    } finally { if (my === seq) { go.disabled = false; go.textContent = 'Check page'; } }
  }

  function render(j, ms) {
    const rows = j.rows || [];
    const dis = rows.filter((r) => r.result.verdict === 'disagree').sort((a, b) => (b.result.severity || 0) - (a.result.severity || 0));
    const agr = rows.filter((r) => r.result.verdict === 'agree');
    const unk = rows.filter((r) => r.result.verdict === 'unknown');
    const head = el('div', { class: 'res-head' }, el('h3', {}, el('a', { href: j.url }, j.title)));
    const meta = el('p', { class: 'res-meta' }, (j.live ? 'Checked live in ' + (ms / 1000).toFixed(1) + ' s' : (j.note || 'Cached result')) + (j.lastEdited ? ' · page last edited ' + fmtDate(j.lastEdited) : ''));
    const ser = dis.filter((r) => r.result.severity === 3).length;
    const tally = el('ul', { class: 'tally' }, ser ? el('li', { class: 't-dis' }, ser + ' serious') : null, dis.length - ser ? el('li', { class: 't-min' }, (dis.length - ser) + ' minor') : null, !dis.length ? el('li', { class: 't-dis-0' }, '0 disagree') : null, el('li', { class: 't-agr' }, agr.length + ' agree'), unk.length ? el('li', { class: 't-unk' }, unk.length + ' can’t check') : null);
    const kids = [head, meta, tally];
    if (!rows.length) kids.push(el('p', {}, 'Nothing to check here: Driftcheck found no status, release, owner or due date written next to a Jira ticket key in a form it reads (status lines, tables and lists).'));
    else if (!dis.length && !agr.length) kids.push(el('p', {}, 'It found ' + unk.length + ' statement' + (unk.length === 1 ? '' : 's') + ' about tickets, but none it can check. ' + (unk.some((r) => /decision/.test(r.result.why || '')) ? '“Accepted” or “Approved” records a decision about a proposal, not whether the work shipped, so Driftcheck leaves it alone.' : 'See why below.')));
    if (rows.length) {
      const checked = [...dis, ...agr];
      if (checked.length) {
        const body = el('tbody', {}, checked.slice(0, 30).map(row));
        kids.push(el('table', { class: 'claims' }, el('thead', {}, el('tr', {}, el('th', {}, 'Ticket'), el('th', {}, ''), el('th', {}, 'Page says'), el('th', {}, 'Jira says'))), body));
        if (checked.length > 30) { const b = el('button', { type: 'button', class: 'link-btn' }, 'Show all ' + checked.length + ' checked statements'); b.addEventListener('click', () => { body.replaceChildren(...checked.map(row)); b.remove(); }); kids.push(el('p', { class: 'small more' }, b)); }
      }
      if (unk.length) kids.push(el('details', { class: 'unk' }, el('summary', {}, unk.length + ' statement' + (unk.length === 1 ? '' : 's') + ' it can’t check, and why'), el('ul', {}, unk.map((r) => el('li', {}, el('span', { class: 'k' }, r.keys[0] || ''), ' ' + (KIND[r.kind] || '') + ' “' + clean(r.value).slice(0, 60) + '”: ' + (r.result.why || 'not checkable'))))));
    }
    out.replaceChildren(...kids);
    // on a phone the result lands below the fold: bring it into view
    if (out.getBoundingClientRect().top > innerHeight - 120) out.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function row(r) {
    const key = r.result.key || r.keys[0];
    const v = r.result.verdict;
    const iss = r.issue;
    return el('tr', { class: v === 'disagree' ? 'dis' : '' },
      el('td', {}, iss ? el('a', { class: 'k', href: iss.url }, key) : el('span', { class: 'k' }, key)),
      el('td', {}, el('span', { class: 'verdict v-' + (v === 'disagree' && r.result.severity !== 3 ? 'minor' : v) }, v === 'disagree' ? (r.result.severity === 3 ? 'Disagrees' : 'Minor') : v === 'agree' ? 'Agrees' : 'Can’t check')),
      el('td', { 'data-l': 'Page:' }, el('span', { class: 'kind' }, KIND[r.kind] || ''), clean(r.result.says ?? r.value), r.context ? el('span', { class: 'ctx' }, '“' + String(r.context).slice(0, 140) + (String(r.context).length > 140 ? '…' : '') + '”') : null),
      el('td', { 'data-l': 'Jira:' }, v === 'agree' ? (iss ? iss.status + (iss.resolution ? ' (' + iss.resolution + ')' : '') + (iss.fixVersions?.length ? ', ' + iss.fixVersions.join(', ') : '') : 'Agrees') : String(r.result.jira || ''), v === 'disagree' && r.result.severity < 3 ? el('span', { class: 'ctx' }, 'Minor: ' + (r.result.why || 'shown, not counted as serious')) : null));
  }
})();
