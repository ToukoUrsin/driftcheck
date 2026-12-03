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
  let busy = false;
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (v != null) n.setAttribute(k, v); } for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : String(k)); return n; };
  const fmtDate = (s) => s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  fetch('/featured.json').then((r) => r.json()).then((f) => {
    for (const p of f.pages) {
      const b = el('button', { type: 'button', 'aria-pressed': 'false', 'data-id': p.id }, p.title.replace(/\s*\(.*\)$/, '').slice(0, 60));
      b.addEventListener('click', () => { input.value = p.url; ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); run(p.url); });
      ex.append(el('li', {}, b));
    }
  }).catch(() => {});

  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) { input.focus(); return; } ex.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); run(v); });

  async function run(v) {
    if (busy) return;
    busy = true; go.disabled = true; go.textContent = 'Checking…';
    out.replaceChildren(el('p', { class: 'status' }, 'Reading the page on cwiki.apache.org and asking issues.apache.org…'));
    const t0 = performance.now();
    try {
      const r = await fetch('/api/check?page=' + encodeURIComponent(v));
      const j = await r.json().catch(() => ({ error: 'Unexpected answer from the server.' }));
      if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
      render(j, Math.round(performance.now() - t0));
    } catch (e) {
      out.replaceChildren(el('p', { class: 'err' }, e.message || 'Something went wrong. Try again.'));
    } finally { busy = false; go.disabled = false; go.textContent = 'Check page'; }
  }

  function render(j, ms) {
    const rows = j.rows || [];
    const dis = rows.filter((r) => r.result.verdict === 'disagree').sort((a, b) => (b.result.severity || 0) - (a.result.severity || 0));
    const agr = rows.filter((r) => r.result.verdict === 'agree');
    const unk = rows.filter((r) => r.result.verdict === 'unknown');
    const head = el('div', { class: 'res-head' }, el('h3', {}, el('a', { href: j.url }, j.title)));
    const meta = el('p', { class: 'res-meta' }, (j.live ? 'Checked live in ' + (ms / 1000).toFixed(1) + ' s' : (j.note || 'Cached result')) + (j.lastEdited ? ' · page last edited ' + fmtDate(j.lastEdited) : ''));
    const tally = el('ul', { class: 'tally' }, el('li', { class: 't-dis' }, dis.length + ' disagree'), el('li', { class: 't-agr' }, agr.length + ' agree'), unk.length ? el('li', { class: 't-unk' }, unk.length + ' can’t check') : null);
    const kids = [head, meta, tally];
    if (!rows.length) kids.push(el('p', {}, 'This page makes no statement about a Jira ticket that can be checked: no status, release, owner or due date next to a ticket key.'));
    else {
      const shown = [...dis, ...agr].slice(0, 30);
      const body = el('tbody', {}, shown.map(row));
      kids.push(el('table', { class: 'claims' }, el('thead', {}, el('tr', {}, el('th', {}, 'Ticket'), el('th', {}, ''), el('th', {}, 'Page says'), el('th', {}, 'Jira says'))), body));
      if (dis.length + agr.length > shown.length) kids.push(el('p', { class: 'small more' }, 'Showing ' + shown.length + ' of ' + (dis.length + agr.length) + ' checked statements.'));
    }
    out.replaceChildren(...kids);
  }

  function row(r) {
    const key = r.result.key || r.keys[0];
    const v = r.result.verdict;
    const iss = r.issue;
    return el('tr', { class: v === 'disagree' ? 'dis' : '' },
      el('td', {}, iss ? el('a', { class: 'k', href: iss.url }, key) : el('span', { class: 'k' }, key)),
      el('td', {}, el('span', { class: 'verdict v-' + v }, v === 'disagree' ? 'Disagrees' : v === 'agree' ? 'Agrees' : 'Can’t check')),
      el('td', { 'data-l': 'Page:' }, String(r.result.says ?? r.value), r.context ? el('span', { class: 'ctx' }, '“' + String(r.context).slice(0, 140) + (String(r.context).length > 140 ? '…' : '') + '”') : null),
      el('td', { 'data-l': 'Jira:' }, v === 'agree' ? (iss ? iss.status + (iss.resolution ? ' (' + iss.resolution + ')' : '') + (iss.fixVersions?.length ? ', ' + iss.fixVersions.join(', ') : '') : 'Agrees') : String(r.result.jira || '')));
  }
})();
