(() => {
  const list = document.getElementById('wall-all'), prod = document.getElementById('f-prod'), kind = document.getElementById('f-kind'), q = document.getElementById('f-q'), count = document.getElementById('f-count');
  const product = (x) => { const s = (x.spaceName || x.space || ''); for (const p of ['Jira Service Management', 'Service Management', 'Jira', 'Confluence', 'Bitbucket', 'Bamboo', 'Crowd', 'Fisheye', 'Crucible', 'Automation']) if (s.toLowerCase().includes(p.toLowerCase())) return p === 'Service Management' ? 'Jira Service Management' : p; return /^JSD/.test(x.key) ? 'Jira Service Management' : /^CONF/.test(x.key) ? 'Confluence' : /^BSERV/.test(x.key) ? 'Bitbucket' : /^BAM/.test(x.key) ? 'Bamboo' : /^CWD/.test(x.key) ? 'Crowd' : 'Jira'; };
  let all = [];
  fetch('/wall.json').then((r) => r.json()).then((w) => {
    all = w.filter((x) => x.liveStale).sort((a, b) => (b.lastEdited || '').localeCompare(a.lastEdited || ''));
    for (const p of [...new Set(all.map(product))].sort()) prod.append(new Option(p, p));
    draw();
  });
  function draw() {
    const qq = q.value.trim().toLowerCase();
    const xs = all.filter((x) => (!prod.value || product(x) === prod.value) && (!kind.value || x.kind === kind.value) && (!qq || (x.title + ' ' + x.key + ' ' + x.sentence).toLowerCase().includes(qq)));
    count.textContent = xs.length + ' of ' + all.length;
    list.replaceChildren(...xs.map(window.__wallItem));
  }
  [prod, kind].forEach((e) => e.addEventListener('change', draw)); q.addEventListener('input', draw);
})();
