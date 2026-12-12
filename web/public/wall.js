(() => {
  const list = document.getElementById('wall-all'), prod = document.getElementById('f-prod'), kind = document.getElementById('f-kind'), q = document.getElementById('f-q'), count = document.getElementById('f-count');
  const product = (x) => { const s = (x.spaceName || x.space || ''); for (const p of ['Jira Service Management', 'Service Management', 'Jira', 'Confluence', 'Bitbucket', 'Bamboo', 'Crowd', 'Fisheye', 'Crucible', 'Automation']) if (s.toLowerCase().includes(p.toLowerCase())) return p === 'Service Management' ? 'Jira Service Management' : p; return /^JSD/.test(x.key) ? 'Jira Service Management' : /^CONF/.test(x.key) ? 'Confluence' : /^BSERV/.test(x.key) ? 'Bitbucket' : /^BAM/.test(x.key) ? 'Bamboo' : /^CWD/.test(x.key) ? 'Crowd' : 'Jira'; };
  const gk = (x) => x.key + '|' + (x.sentence || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const mk = (t, a = {}, ...k) => { const n = document.createElement(t); for (const [x, v] of Object.entries(a)) n.setAttribute(x, v); n.append(...k); return n; };
  let all = [], nGroups = 0, shown = 30; const PAGE = 30;
  fetch(list.dataset.src || '/wall.json').then((r) => r.json()).then((w) => {
    all = w.filter((x) => x.liveStale); if (!list.dataset.src) all.sort((a, b) => (b.lastEdited || '').localeCompare(a.lastEdited || '')); // /support: the file's order, clearest first
    nGroups = new Set(all.map(gk)).size;
    for (const p of [...new Set(all.map(product))].sort()) prod.append(new Option(p, p));
    draw();
  });
  function draw() {
    const qq = q.value.trim().toLowerCase();
    const xs = all.filter((x) => (!prod.value || product(x) === prod.value) && (!kind.value || x.kind === kind.value || (kind.value === 'claim' && !x.linkTitle) || (kind.value === 'link-title' && x.linkTitle)) && (!qq || (x.title + ' ' + x.key + ' ' + x.sentence + ' ' + (x.spaceName || '')).toLowerCase().includes(qq)));
    const g = new Map(); for (const x of xs) { const k = gk(x); (g.get(k) || g.set(k, []).get(k)).push(x); }
    const groups = [...g.values()]; if (!list.dataset.src) groups.sort((a, b) => b.length - a.length);
    count.textContent = list.dataset.src ? xs.length + ' of ' + all.length + ' lines' : groups.length + ' of ' + nGroups + ' statements · ' + xs.length + ' of ' + all.length + ' places';
    if (!groups.length) { list.replaceChildren(mk('li', { class: 'w-empty' }, 'Nothing matches. Try a work item key (e.g. JRASERVER-45878), a product, or clear the filters.')); return; }
    // a page at a time: 211 cards at once make a 60,000 px phone page
    const items = groups.slice(0, shown).map((gr) => {
      const li = window.__wallItem(gr[0]);
      if (gr.length > 1) li.append(mk('details', { class: 'w-more' }, mk('summary', {}, 'Live in ' + gr.length + ' places'), mk('ul', {}, ...gr.map((x) => mk('li', {}, mk('a', { href: x.liveUrl || x.url }, (x.spaceName || x.space) + (x.migrated ? ' (support.atlassian.com)' : '')))))));
      return li;
    });
    if (groups.length > shown) {
      const b = mk('button', { type: 'button', class: 'btn w-page' }, 'Show ' + Math.min(PAGE, groups.length - shown) + ' more (' + (groups.length - shown) + ' left)');
      b.addEventListener('click', () => { shown += PAGE; draw(); });
      items.push(mk('li', { class: 'w-empty' }, b));
    }
    list.replaceChildren(...items);
  }
  const reset = () => { shown = PAGE; draw(); };
  [prod, kind].forEach((e) => e.addEventListener('change', reset)); q.addEventListener('input', reset);
})();
