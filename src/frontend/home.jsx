// Confluence app page: import real Atlassian KB articles, check and fix a whole space, or build a demo on an empty site.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Box, Heading, Text, Strong, Select, Label, Button, LoadingButton, SectionMessage, DynamicTable, Link, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { tally, noteable } from '../lib/sweep.js';

const WALL_COUNT = 40;
const errText = (e) => String((e && e.message) || e).slice(0, 200);
/** Run fn over items with n calls in flight (the frontend drives the loop; each call is one short resolver run). */
async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
}
const pageLink = (p) => p.url || '/wiki/pages/viewpage.action?pageId=' + p.pageId;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

const wrap = xcss({ maxWidth: '960px', padding: 'space.300' });
const panel = xcss({ borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200', padding: 'space.200' });

const App = () => {
  const [pick, setPick] = useState(null);
  const [space, setSpace] = useState(null);
  const [sweep, setSweep] = useState(null);
  const [proj, setProj] = useState(null);
  const [seedSpace, setSeedSpace] = useState(null);
  const [seed, setSeed] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [kbSpace, setKbSpace] = useState(null);
  const [kb, setKb] = useState(null);
  const [importing, setImporting] = useState(null);
  const [resolved, setResolved] = useState(null);
  const [supProj, setSupProj] = useState(null);
  const [supSpace, setSupSpace] = useState(null);
  const [sup, setSup] = useState(null);
  const [supBusy, setSupBusy] = useState(false);
  const [ke, setKe] = useState(null);
  const [keBusy, setKeBusy] = useState(false);
  const runKnownError = async () => { setKeBusy(true); setKe(null); try { setKe(await invoke('seedKnownError', { projectKey: supProj.value, spaceKey: supSpace.value })); } catch (e) { setKe({ error: errText(e) }); } setKeBusy(false); };
  const runSupport = async () => { setSupBusy(true); setSup(null); try { setSup(await invoke('seedSupport', { projectKey: supProj.value, spaceKey: supSpace.value })); } catch (e) { setSup({ error: errText(e) }); } setSupBusy(false); };
  useEffect(() => { invoke('pickers').then(setPick); invoke('recentlyResolved').then(setResolved); }, []);
  const runImport = async () => {
    setImporting('sample'); setKb(null);
    try { setKb(await invoke('importArticles', { spaceKey: kbSpace.value })); } catch (e) { setKb({ error: errText(e) }); }
    setImporting(null);
  };
  // 40 articles from the wall, in batches of 4 (each batch is one resolver call, well inside the time limit)
  const runWallImport = async () => {
    setImporting('wall'); setKb(null);
    const B = 4, S = { wall: true, done: 0, total: WALL_COUNT, pages: [] };
    const push = () => setKb({ ...S, pages: [...S.pages] });
    const batch = async (from) => {
      let r;
      try { r = await invoke('importArticles', { spaceKey: kbSpace.value, set: 'wall', from, count: B }); } catch (e) { r = { error: errText(e) }; }
      if (r.error) { if (from === 0) S.error = r.error; else S.pages.push({ id: 'batch' + from, error: 'batch ' + (from / B + 1) + ': ' + r.error }); } else { S.total = r.total; S.pages.push(...r.pages); }
      S.done = Math.min(S.total, S.done + B); push();
    };
    push();
    await batch(0); // creates the parent page once, before the parallel batches
    if (!S.error) { const froms = []; for (let f = B; f < S.total; f += B) froms.push(f); await pool(froms, 3, batch); }
    setImporting(null);
  };

  const spaceOpts = (pick?.spaces || []).map((s) => ({ label: s.name + ' (' + s.key + ')', value: s.key }));
  const projOpts = (pick?.projects || []).map((p) => ({ label: p.name + ' (' + p.key + ')', value: p.key }));
  const sdOpts = (pick?.projects || []).filter((p) => p.type === 'service_desk' || p.type === 'customer_service').map((p) => ({ label: p.name + ' (' + p.key + ')', value: p.key }));

  // "Fix a whole space": list every page, then check each one through its own resolver call, counters updating as results land
  const runSweep = async () => {
    const S = { phase: 'listing', spaceKey: space.value, pages: [], total: 0 };
    const push = () => setSweep({ ...S, pages: [...S.pages] });
    push();
    let list;
    try { list = await invoke('listSpacePages', { spaceKey: space.value }); } catch (e) { list = { error: errText(e) }; }
    if (list.error) { S.phase = 'error'; S.error = list.error; push(); return; }
    Object.assign(S, { phase: 'checking', total: list.pages.length, more: list.more, spaceName: list.spaceName, keys: list.projectKeys });
    push();
    await pool(list.pages, 8, async (p) => {
      let r;
      try { r = await invoke('sweepCheck', { pageIds: [p.id], projectKeys: S.keys }); } catch (e) { r = { error: errText(e) }; }
      const res = r.error ? [{ pageId: p.id, error: r.error }] : r.pages;
      S.pages.push(...res.map((x) => ({ ...x, title: x.title || p.title })));
      push();
    });
    S.phase = 'checked'; push();
  };
  const runFix = async (mode) => {
    const targets = sweep.pages.filter((p) => !p.error && noteable(p.findings).length);
    const S = { ...sweep, phase: 'fixing', fix: { mode, done: 0, added: 0, rewrote: 0, noted: 0, changed: 0, gone: 0, errors: 0, problems: [], target: tally(sweep.pages).notes, pages: targets.length } };
    const push = () => setSweep({ ...S, fix: { ...S.fix, problems: [...S.fix.problems] } });
    push();
    await pool(targets, 8, async (p) => {
      let r;
      try { r = await invoke('sweepFix', { pageId: p.pageId, version: p.version, claimIds: noteable(p.findings).map((f) => f.id), projectKeys: S.keys, mode }); } catch (e) { r = { error: errText(e) }; }
      const F = S.fix;
      if (r.ok) { F.added += r.added; F.rewrote += r.rewrote || 0; F.noted += 1; if (r.missed) F.problems.push({ id: p.pageId, title: p.title, text: plural(r.missed, 'note', 'notes') + ' had no place to go; edit the page' }); }
      else if (r.skipped && /changed/.test(r.reason)) { F.changed += 1; F.problems.push({ id: p.pageId, title: p.title, text: 'skipped: edited since it was checked' }); }
      else if (r.skipped) { F.gone += 1; F.problems.push({ id: p.pageId, title: p.title, text: 'skipped: ' + r.reason }); }
      else { F.errors += 1; F.problems.push({ id: p.pageId, title: p.title, text: r.reason || r.error || 'failed' }); }
      F.done += 1; push();
    });
    S.phase = 'fixed'; push();
  };
  const runSeed = async () => { setSeeding(true); setSeed(null); setSeed(await invoke('seedDemo', { projectKey: proj.value, spaceKey: seedSpace.value })); setSeeding(false); };

  const t = sweep ? tally(sweep.pages) : null;
  // the sentence around the stale words (the bare cue alone, e.g. "for updates", doesn't say what the page claims)
  const around = (q, cue, n = 120) => {
    const s = String(q || '').replace(/\s+/g, ' ').trim(); if (!s) return '"' + cue + '"';
    if (s.length <= n) return s;
    const at = Math.max(0, s.toLowerCase().indexOf(String(cue).toLowerCase()));
    let from = Math.max(0, Math.min(at - 50, s.length - n)); if (from > 0) from = s.indexOf(' ', from) + 1;
    let to = Math.min(s.length, from + n); if (to < s.length) to = s.lastIndexOf(' ', to);
    return (from > 0 ? '… ' : '') + s.slice(from, to) + (to < s.length ? ' …' : '');
  };
  const sweepRows = (sweep?.pages || []).filter((p) => !p.error).flatMap((p) => p.findings.map((f) => ({
    key: p.pageId + f.id,
    cells: [
      { key: 'a', content: <Link href={pageLink(p)} openNewTab>{p.title}</Link> },
      { key: 's', content: <Text size="small">{(f.says && f.quote && !String(f.quote).toLowerCase().includes(String(f.says).toLowerCase()) ? 'Listed under "' + f.says + '": ' : '') + around(f.quote, f.says)}</Text> },
      { key: 'k', content: f.issueUrl ? <Link href={f.issueUrl} openNewTab>{f.key}</Link> : <Text size="small">{f.key}</Text> },
      { key: 'j', content: <Text size="small">{f.jira}</Text> },
    ],
  })));
  const sweepBusy = sweep && ['listing', 'checking', 'fixing'].includes(sweep.phase);

  return (
    <Box xcss={wrap}>
      <Stack space="space.300">
        <Stack space="space.100">
          <Heading size="large">Driftcheck</Heading>
          <Text>Support agents send customers KB articles that say "this is a known bug, no fix yet" long after Jira shipped the fix. Driftcheck checks every article linked on a request against Jira, for the release that customer runs, drafts the correction, and fixes the article for everyone. IT desks get the same check for known-error pages that still call a resolved problem open. It also checks what any Confluence page says about Jira work: "DONE", "ships in 2.4", "owner", "due 12 Dec".</Text>
        </Stack>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Try it on a support request (1 minute)</Heading>
            <Text size="small" color="color.text.subtle">Copies one real Atlassian KB article into a space you choose (its "known bug" line is out of date on Atlassian's own KB today) and raises two demo requests in a service project that link it: a customer on Jira 9.4.12, who still needs the workaround, and one on Jira Service Management 5.12.3 (it ships with Jira 9.12.3), who already has the fix. Open either request: the "KB articles" panel on the right shows the difference. Delete them afterwards.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="sdp">Service project</Label><Select inputId="sdp" options={sdOpts} value={supProj} onChange={setSupProj} isLoading={!pick} placeholder="Service project" /></Box>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="sds">Confluence space for the article</Label><Select inputId="sds" options={spaceOpts} value={supSpace} onChange={setSupSpace} isLoading={!pick} placeholder="Space" /></Box>
              <LoadingButton appearance="primary" isDisabled={!supProj || !supSpace} isLoading={supBusy} onClick={runSupport}>Create support demo</LoadingButton>
              <LoadingButton isDisabled={!supProj || !supSpace} isLoading={keBusy} onClick={runKnownError}>IT known-error demo</LoadingButton>
            </Inline>
            {pick && !sdOpts.length ? <Text size="small" color="color.text.subtlest">No service project on this site: add a Jira Service Management project (the free plan works), or use the Confluence demos below.</Text> : null}
            <Text size="small" color="color.text.subtle">IT known-error demo: for an internal IT desk. Makes a synthetic problem record, a known-error page laid out like Atlassian's ITSM known errors template ("Until the problem is resolved, use this workaround"), resolves the problem the way a team does when the fix is rolled out, and raises an employee's incident whose reply links the page. Pick an IT service project with a Problem work type.</Text>
            {ke?.error ? <SectionMessage appearance="error" title="Couldn't create the IT known-error demo"><Text>{ke.error}</Text></SectionMessage> : null}
            {ke && !ke.error ? (
              <SectionMessage appearance="success" title="IT known-error demo ready">
                <Text><Link href={ke.base + '/browse/' + ke.incident} openNewTab>{ke.incident}</Link>{' · an employee\'s incident; its reply links the known-error page · expect: the page still calls '}<Link href={ke.base + '/browse/' + ke.problem} openNewTab>{ke.problem}</Link>{ke.resolved ? ' open, Jira shows it resolved' : ' open (resolve ' + ke.problem + ' to see the flag)'}</Text>
                <Text size="small">{'Page: '}<Link href={ke.page.url} openNewTab>{ke.page.title}</Link></Text>
              </SectionMessage>
            ) : null}
            {sup?.error ? <SectionMessage appearance="error" title="Couldn't create the support demo"><Text>{sup.error}</Text></SectionMessage> : null}
            {sup && !sup.error ? (
              <SectionMessage appearance="success" title="Support demo ready">
                {sup.requests.map((r) => <Text key={r.key}><Link href={sup.base + '/browse/' + r.key} openNewTab>{r.key}</Link>{' · customer on ' + r.customer + ' · expect: ' + r.expect}</Text>)}
                <Text size="small">{'Article: '}<Link href={sup.article.url} openNewTab>{sup.article.title}</Link></Text>
              </SectionMessage>
            ) : null}
          </Stack>
        </Box>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Try it on real Atlassian KB articles</Heading>
            <Text size="small" color="color.text.subtle">Copies public articles from confluence.atlassian.com (with their source links) into a space you choose. Each one tells readers a bug is open or still tracked; Atlassian's public Jira says otherwise. Open one and the banner shows it. "From the wall" brings 40 more, across Jira, Jira Service Management, Confluence, Bitbucket, Bamboo and Crowd, so "Fix a whole space" below has a real KB to work on.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '320px' })}><Label labelFor="kbs">Space</Label><Select inputId="kbs" options={spaceOpts} value={kbSpace} onChange={setKbSpace} isLoading={!pick} placeholder="Choose a space" /></Box>
              <LoadingButton appearance="primary" isDisabled={!kbSpace || (importing && importing !== 'sample')} isLoading={importing === 'sample'} onClick={runImport}>Import articles</LoadingButton>
              <LoadingButton isDisabled={!kbSpace || (importing && importing !== 'wall')} isLoading={importing === 'wall'} onClick={runWallImport}>{'Import ' + WALL_COUNT + ' real articles from the wall'}</LoadingButton>
            </Inline>
            {kb?.error ? <SectionMessage appearance="error" title="Couldn't import"><Text>{kb.error}</Text></SectionMessage> : null}
            {kb?.wall && !kb.error ? (() => {
              const made = kb.pages.filter((p) => p.pageId);
              const failed = kb.pages.filter((p) => p.error);
              return <Text><Strong>{'Imported ' + made.length + ' of ' + kb.total}</Strong>{(made.filter((p) => p.existed).length ? ' (' + made.filter((p) => p.existed).length + ' already here)' : '') + (failed.length ? ' · ' + failed.length + ' failed' : '') + (kb.done < kb.total ? ' · working…' : ' · done')}</Text>;
            })() : null}
            {kb && !kb.error ? (
              <Stack space="space.050">
                {kb.pages.map((p) => <Text key={p.id} size="small">{p.pageId ? <Link href={'/wiki/pages/viewpage.action?pageId=' + p.pageId} openNewTab>{p.title}</Link> : null}{p.error ? (p.title || p.id) + ': ' + p.error : p.existed ? ' (already here)' : ''}</Text>)}
              </Stack>
            ) : null}
          </Stack>
        </Box>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Fix a whole space</Heading>
            <Text size="small" color="color.text.subtle">Checks every page in the space (up to 500), as you: what each one says about Jira work, against Jira, including Atlassian's public Jira for KB articles. Then one click fixes every stale bug-state line: a short line is rewritten to match Jira, a longer one gets a dated note under it. Nothing changes until you click.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '320px' })}><Label labelFor="sp">Space</Label><Select inputId="sp" options={spaceOpts} value={space} onChange={setSpace} isLoading={!pick} placeholder="Choose a space" /></Box>
              <LoadingButton appearance="primary" isDisabled={!space || sweepBusy} isLoading={sweep?.phase === 'listing' || sweep?.phase === 'checking'} onClick={runSweep}>Check every article</LoadingButton>
            </Inline>
            {sweep?.phase === 'error' ? <SectionMessage appearance="error" title="Couldn't list the pages"><Text>{sweep.error}</Text></SectionMessage> : null}
            {sweep?.phase === 'listing' ? <Text size="small">Listing the pages in this space…</Text> : null}
            {sweep && t && sweep.phase !== 'listing' && sweep.phase !== 'error' ? (
              <Stack space="space.150">
                <Inline space="space.400" shouldWrap>
                  <Text>{'Pages checked '}<Strong>{t.checked + ' of ' + sweep.total}</Strong></Text>
                  <Text>{'Statements Jira contradicts: '}<Strong>{String(t.contradicted)}</Strong></Text>
                  <Text>{'Articles affected: '}<Strong>{String(t.affected)}</Strong></Text>
                  {t.errors ? <Text>{"Couldn't check: "}<Strong>{String(t.errors)}</Strong></Text> : null}
                </Inline>
                {sweep.more ? <Text size="small" color="color.text.subtlest">This space has more than 500 pages; the first 500 are checked.</Text> : null}
                {t.contradicted > t.notes ? <Text size="small" color="color.text.subtlest">{plural(t.contradicted - t.notes, 'statement is', 'statements are') + ' not a KB bug-state line (status, release, owner or date): fix those from the page\'s Driftcheck report.'}</Text> : null}
                {sweepRows.length ? <DynamicTable head={{ cells: [{ key: 'a', content: 'Article' }, { key: 's', content: 'Page says' }, { key: 'k', content: 'Work item' }, { key: 'j', content: 'Jira says' }] }} rows={sweepRows} rowsPerPage={10} /> : null}
                {sweep.phase === 'checked' && !t.contradicted ? <SectionMessage appearance="success" title="Every page matches Jira"><Text>{'Checked ' + plural(t.checked, 'page', 'pages') + '; nothing Jira contradicts.'}</Text></SectionMessage> : null}
                {sweep.phase === 'checked' && t.notes ? (
                  <Inline><Button appearance="primary" onClick={() => setSweep({ ...sweep, phase: 'confirm' })}>{'Fix ' + plural(t.notes, 'stale line', 'stale lines') + ' on ' + plural(t.noteArticles, 'article', 'articles')}</Button></Inline>
                ) : null}
                {sweep.phase === 'confirm' ? (
                  <SectionMessage appearance="warning" title={'Fix ' + plural(t.notes, 'stale line', 'stale lines') + ' on ' + plural(t.noteArticles, 'article', 'articles') + '?'}>
                    <Text>{'Rewrite: a short stale line is replaced with what Jira says now, marked with today\'s date; a line that says more than the bug state gets a dated note under it instead. Notes only: every stale line stays as written, with a dated note under it.'}</Text>
                    <Text>{'Each article is saved as one new page version (roll it back from page history). Articles edited since this check are skipped. Status, release, owner and date statements are not touched.'}</Text>
                    <Inline space="space.100">
                      <Button appearance="primary" onClick={() => runFix('rewrite')}>{'Rewrite ' + plural(t.notes, 'line', 'lines')}</Button>
                      <Button onClick={() => runFix('note')}>{'Add ' + plural(t.notes, 'note', 'notes') + ' only'}</Button>
                      <Button appearance="subtle" onClick={() => setSweep({ ...sweep, phase: 'checked' })}>Cancel</Button>
                    </Inline>
                  </SectionMessage>
                ) : null}
                {sweep.fix ? (
                  <Stack space="space.100">
                    <Text>{'Lines fixed: '}<Strong>{sweep.fix.added + ' of ' + sweep.fix.target}</Strong>{(sweep.fix.mode === 'rewrite' ? ' · rewritten ' + sweep.fix.rewrote + ', noted ' + (sweep.fix.added - sweep.fix.rewrote) : '') + ' · articles done ' + sweep.fix.done + ' of ' + sweep.fix.pages}</Text>
                    {sweep.phase === 'fixed' ? (
                      <SectionMessage appearance={sweep.fix.added ? 'success' : 'warning'}>
                        <Text>{(sweep.fix.mode === 'rewrite' ? 'Fixed ' + plural(sweep.fix.added, 'line', 'lines') + ' on ' + plural(sweep.fix.noted, 'article', 'articles') + ': ' + sweep.fix.rewrote + ' rewritten to match Jira, ' + (sweep.fix.added - sweep.fix.rewrote) + ' with a dated note.' : 'Added ' + plural(sweep.fix.added, 'fixed-in note', 'fixed-in notes') + ' on ' + plural(sweep.fix.noted, 'article', 'articles') + '.') + ' Each article is a page version you can roll back.' + (sweep.fix.changed ? ' Skipped ' + plural(sweep.fix.changed, 'article', 'articles') + ' edited since the check.' : '') + (sweep.fix.gone ? ' ' + plural(sweep.fix.gone, 'article was', 'articles were') + ' no longer stale.' : '') + (sweep.fix.errors ? ' ' + plural(sweep.fix.errors, 'article', 'articles') + ' failed (below).' : '')}</Text>
                      </SectionMessage>
                    ) : null}
                    {sweep.fix.problems.map((p) => <Text key={p.id} size="small">{p.title + ': ' + p.text}</Text>)}
                  </Stack>
                ) : null}
                {(sweep.pages || []).filter((p) => p.error).map((p) => <Text key={'e' + p.pageId} size="small" color="color.text.subtlest">{"Couldn't check " + (p.title || p.pageId) + ': ' + p.error}</Text>)}
              </Stack>
            ) : null}
          </Stack>
        </Box>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Try it on demo data</Heading>
            <Text size="small" color="color.text.subtle">Creates 7 work items (labelled "Driftcheck demo") in a Jira project you choose, plus a release status page in a space you choose that has drifted from them on purpose. Works on an empty site. Delete them afterwards.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="pj">Jira project</Label><Select inputId="pj" options={projOpts} value={proj} onChange={setProj} isLoading={!pick} placeholder="Project" /></Box>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="ss">Confluence space</Label><Select inputId="ss" options={spaceOpts} value={seedSpace} onChange={setSeedSpace} isLoading={!pick} placeholder="Space" /></Box>
              <LoadingButton isDisabled={!proj || !seedSpace} isLoading={seeding} onClick={runSeed}>Create demo</LoadingButton>
            </Inline>
            {seed?.error ? <SectionMessage appearance="error" title="Couldn't create the demo"><Text>{seed.error}</Text></SectionMessage> : null}
            {seed && !seed.error ? (
              <SectionMessage appearance="success" title="Demo ready">
                <Text>{'Created ' + seed.keys.join(', ') + ' and '}{seed.url ? <Link href={seed.url} openNewTab>{seed.title}</Link> : seed.title}{'. Open the page: the banner and the byline show what drifted.'}</Text>
                {(seed.notes || []).map((n) => <Text key={n} size="small">{n}</Text>)}
              </SectionMessage>
            ) : null}
          </Stack>
        </Box>
        {resolved?.items?.length ? (
          <Box xcss={panel}>
            <Stack space="space.100">
              <Heading size="small">Just resolved in Jira</Heading>
              <Text size="small" color="color.text.subtle">Work items resolved since Driftcheck was installed. Pages and KB articles that cite them may now be out of date: open the work item to see them in its "Pages that cite this work item" panel.</Text>
              {resolved.items.map((i) => <Text key={i.key + i.at} size="small">{i.key + ' · ' + i.resolution + (i.fixVersions?.length ? ' in ' + i.fixVersions.join(', ') : '') + ' · ' + i.summary}</Text>)}
            </Stack>
          </Box>
        ) : null}
        {pick?.error ? <SectionMessage appearance="error"><Text>{pick.error}</Text></SectionMessage> : null}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
