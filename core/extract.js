// Finds the claims a Confluence page makes about Jira work items.
// A claim is "this page says <work item> has <status | fix version | owner | due date> = <value>".
// Sources, strongest first: status lozenges and typed table columns next to an issue reference,
// "Label: value" blocks (page properties / KIP-style headers), plain sentences, and a release
// number in the page title. Every claim keeps the source offsets needed to rewrite it in place.

import { parse, walk, find, textOf, macroParam, isMacro } from './storage.js';

export const KEY_RE = /\b([A-Z][A-Z0-9_]{1,19}-[1-9]\d{0,6})\b/g;
const VERSION_RE = /(?:^|[^\w.])v?(\d+(?:\.\d+){1,3})(?![\w.]*\d)/i;

/** Classify a table header or "Label:" into the kind of claim its values make. */
export function classifyLabel(label) {
  const t = String(label || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 40) return null;
  if (/\b(doc|document|page|review|approval|vote|voting|discussion|kip|proposal|design)\b/.test(t) && !/\b(jira|issue|ticket)\b/.test(t)) return null;
  if (/\b(status|state|progress|done)\b/.test(t)) return 'status';
  if (/\b(due|eta|deadline|target date|release date|ship date|go live|date|when)\b/.test(t) && !/\b(created|updated|start|started|last)\b/.test(t)) return 'date';
  if (/\b(fix ?version|fix version s|version|versions|release|released|milestone|target|target release|shipped in|ships in|landed in)\b/.test(t) && !/\b(notes?|java|jdk|jre|scala|python|go|node|os|kernel|docker|image|kubernetes|k8s|zookeeper|api|protocol|schema|client|server|library|dependency|minimum|min|max|supported|compatible|compatibility)\b/.test(t)) return 'version';
  if (/\b(owner|owners|assignee|assigned|dri|lead|responsible|who|developer|engineer|driver|implementer)\b/.test(t)) return 'owner';
  if (/\b(jira|jiras|issue|issues|ticket|tickets|key|epic|story|task|work item|bug)\b/.test(t)) return 'key';
  return null;
}

/** Issue keys referenced inside a node: Jira macros, /browse/ links, and plain-text keys of known projects. */
export function keysIn(node, projectKeys) {
  const out = new Map();
  walk(node, (n) => {
    if (isMacro(n, 'jira')) {
      const k = macroParam(n, 'key');
      if (k && /^[A-Z][A-Z0-9_]+-\d+$/.test(k.trim())) out.set(k.trim(), 'macro');
      return false;
    }
    if (n.tag === 'a' && n.attrs.href) {
      const m = /\/browse\/([A-Z][A-Z0-9_]+-\d+)/.exec(n.attrs.href);
      // Templates link the project's first item as a placeholder: <a href=".../browse/KAFKA-1">here</a>
      const placeholder = m && /-1$/.test(m[1]) && !textOf(n).includes(m[1]) && !n.attrs['data-card-appearance'];
      if (m && !placeholder) out.set(m[1], 'link');
    }
    if (n.tag === 'ri:url' && n.attrs['ri:value']) {
      const m = /\/browse\/([A-Z][A-Z0-9_]+-\d+)/.exec(n.attrs['ri:value']);
      if (m) out.set(m[1], 'link');
    }
    if (n.tag === 'ri:page' || n.tag === 'ac:image') return false;
    if (n.tag === '#text') {
      for (const m of n.text.matchAll(KEY_RE)) {
        const proj = m[1].split('-')[0];
        if (!projectKeys || projectKeys.has(proj)) if (!out.has(m[1])) out.set(m[1], 'text');
      }
    }
  });
  // Template placeholders ("Change the link from KAFKA-1 to your own ticket") are not claims.
  const txt = textOf(node);
  for (const k of [...out.keys()]) {
    if (new RegExp('(change|replace)[^.]{0,40}' + k, 'i').test(txt)) out.delete(k);
  }
  return [...out.keys()];
}

const clip = (s, n = 160) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Read a status lozenge, user mention, date or version out of one cell / value node. */
function readValue(kind, node) {
  if (kind === 'status') {
    const lz = find(node, (n) => isMacro(n, 'status'))[0];
    if (lz) {
      const title = (macroParam(lz, 'title') || '').trim();
      if (title) return { value: title, loc: { type: 'status-macro', start: lz.start, end: lz.end, colour: macroParam(lz, 'colour') } };
    }
    const t = clip(textOf(node), 60);
    if (t && t.length <= 40) return { value: t, loc: textLoc(node) };
    return null;
  }
  if (kind === 'owner') {
    const u = find(node, (n) => n.tag === 'ri:user')[0];
    if (u) {
      const id = u.attrs['ri:account-id'] || u.attrs['ri:userkey'] || u.attrs['ri:username'];
      if (id) return { value: id, user: true, loc: { type: 'user', start: u.start, end: u.end } };
    }
    const t = clip(textOf(node), 60);
    if (t && t.length <= 40 && /[a-z]/i.test(t)) return { value: t, user: false, loc: textLoc(node) };
    return null;
  }
  if (kind === 'date') {
    const tm = find(node, (n) => n.tag === 'time' && n.attrs.datetime)[0];
    if (tm) return { value: tm.attrs.datetime, iso: tm.attrs.datetime.slice(0, 10), loc: { type: 'time', start: tm.start, end: tm.end } };
    const t = clip(textOf(node), 60);
    const iso = parseDate(t);
    if (iso) return { value: t, iso, loc: textLoc(node) };
    return null;
  }
  if (kind === 'version') {
    const t = clip(textOf(node), 80);
    const m = VERSION_RE.exec(t);
    if (m) return { value: m[1], loc: textLoc(node, m[1]) };
    return null; // only numbered versions count as a claim (skips TBD, <Flink Version>, etc.)
  }
  return null;
}

/** Where a fix would write: the single text node of a cell (or the text node holding needle). */
function textLoc(node, needle) {
  const texts = find(node, (n) => n.tag === '#text' && n.text.trim());
  if (needle) {
    const t = texts.find((n) => n.raw.includes(needle));
    if (t) { const i = t.raw.indexOf(needle); return { type: 'text', start: t.start + i, end: t.start + i + needle.length }; }
  }
  if (texts.length === 1) {
    const t = texts[0], lead = t.raw.length - t.raw.trimStart().length;
    return { type: 'text', start: t.start + lead, end: t.start + t.raw.trimEnd().length };
  }
  return null;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
/** Parse the date formats people type into pages. Returns YYYY-MM-DD or null (no year -> null). */
export function parseDate(s) {
  if (!s) return null;
  let m = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(s);
  if (m) return m[0];
  m = /\b(\d{1,2})(?:st|nd|rd|th)?[\s.\-/]+([A-Za-z]{3,9})\.?,?[\s.\-/]+(20\d\d)\b/.exec(s);
  if (m) { const mo = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()]; if (mo) return iso(m[3], mo, m[1]); }
  m = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/.exec(s);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return iso(m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], m[2]);
  m = /\b(\d{1,2})\.(\d{1,2})\.(20\d\d)\b/.exec(s);
  if (m) return iso(m[3], m[2], m[1]);
  return null;
}
const iso = (y, mo, d) => {
  const D = new Date(Date.UTC(+y, +mo - 1, +d));
  return D.getUTCDate() === +d ? D.toISOString().slice(0, 10) : null;
};

/** Rows of a table, not descending into nested tables. */
function rowsOf(table) {
  const rows = [];
  walk(table, (n) => {
    if (n !== table && n.tag === 'table') return false;
    if (n.tag === 'tr') { rows.push(n); return false; }
  });
  return rows.map((tr) => ({ tr, cells: tr.children.filter((c) => c.tag === 'td' || c.tag === 'th') }));
}

// Sentence patterns. Kept strict on purpose: a false alarm costs more trust than a miss.
const NEG = /\b(not|n't|never|will|won't|to be|once|when|after|until|before|should|must|need|needs|if|planned|expected|hopefully|ready to|going to|soon|almost|nearly|partially|partly)\b[^.;]{0,25}$/i;
const PROSE = [
  { kind: 'status', re: /\b(?:is|was|are|were|has been|have been|now)\s+(done|complete|completed|finished|fixed|resolved|merged|shipped|released|closed|landed|deployed|live)\b/i },
  { kind: 'status', re: /\b(?:is|are)\s+(?:still\s+)?(in progress|in review|being worked on|blocked|on hold|not started)\b/i },
  { kind: 'version', re: /\b(?:released|shipped|fixed|landed|available|included|delivered|ships|lands)\s+(?:in|with)\s+(?:version\s+|release\s+|v)?(\d+(?:\.\d+){1,3})\b/i, done: true },
  { kind: 'version', re: /\b(?:targeted|targeting|planned|scheduled|slated|aimed|committed)\s+(?:for|at)\s+(?:version\s+|release\s+|v)?(\d+(?:\.\d+){1,3})\b/i },
  { kind: 'date', re: /\b(?:due|by|eta|deadline|ships on|lands on|done by|ready by)\s*:?\s*((?:\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\.?,?\s+20\d\d)|(?:[A-Za-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d\d)|(?:20\d\d-\d\d-\d\d))/i },
];

/**
 * Extract claims from one page.
 * @param {string} storage  page body in storage format
 * @param {object} opts     { title, projectKeys:Set|null }
 */
export function extractClaims(storage, opts = {}) {
  const root = parse(storage);
  const claims = [];
  const used = new Set(); // nodes already consumed by a table or kv unit
  const projectKeys = opts.projectKeys || null;
  const add = (keys, kind, read, source, unit, label) => {
    if (!read || !keys.length) return;
    claims.push({ keys, kind, value: read.value, scope: opts.titleVersion || null, iso: read.iso, user: read.user, source, label: label || null, context: clip(textOf(unit), 200), loc: read.loc || null, done: read.done || false });
  };

  // 1) Tables
  for (const table of find(root, (n) => n.tag === 'table')) {
    const rows = rowsOf(table);
    if (!rows.length) continue;
    walk(table, (n) => { used.add(n); });
    const isHeader = (r) => r.cells.length > 1 && r.cells.every((c) => c.tag === 'th');
    const hIdx = rows.findIndex(isHeader);
    const kvTable = hIdx === -1 && rows.length >= 2 && rows.every((r) => r.cells.length === 2 && r.cells[0].tag === 'th');
    if (kvTable) {
      const kv = rows.map((r) => ({ label: textOf(r.cells[0]).trim(), type: classifyLabel(textOf(r.cells[0])), node: r.cells[1] }));
      const keys = [...new Set(kv.filter((x) => x.type === 'key').flatMap((x) => keysIn(x.node, projectKeys)))];
      for (const x of kv) if (x.type && x.type !== 'key') add(keys, x.type, readValue(x.type, x.node), 'kv-table', table, x.label);
      continue;
    }
    const headers = hIdx >= 0 ? rows[hIdx].cells.map((c) => textOf(c).trim()) : [];
    const types = headers.map(classifyLabel);
    for (const [ri, r] of rows.entries()) {
      if (ri <= hIdx) continue;
      const keyCells = r.cells.filter((_, i) => types[i] === 'key');
      let keys = [...new Set((keyCells.length ? keyCells : r.cells.filter((_, i) => !types[i] || types[i] === 'key')).flatMap((c) => keysIn(c, projectKeys)))];
      if (!keys.length) keys = keysIn(r.tr, projectKeys);
      if (!keys.length || keys.length > 5) continue;
      let hasStatus = false;
      r.cells.forEach((c, i) => {
        const t = types[i];
        if (t && t !== 'key') { const v = readValue(t, c); if (v) { add(keys, t, v, 'table', r.tr, headers[i]); if (t === 'status') hasStatus = true; } }
      });
      if (!hasStatus) {
        const lz = find(r.tr, (n) => isMacro(n, 'status'))[0];
        if (lz) add(keys, 'status', readValue('status', { tag: 'x', children: [lz] }), 'lozenge', r.tr, null);
      }
      if (opts.titleVersion && !r.cells.some((_, i) => types[i] === 'version')) {
        claims.push({ keys, kind: 'version', value: opts.titleVersion, source: 'title', label: 'page title', context: clip(textOf(r.tr), 200), loc: null, weak: true });
      }
    }
  }

  // 2) "Label: value" blocks (page properties without a table, KIP-style headers)
  const blocks = find(root, (n) => /^(p|li|h[1-6])$/.test(n.tag) && !used.has(n));
  const kvBlocks = [];
  for (const b of blocks.slice(0, 60)) {
    const t = textOf(b).replace(/\s+/g, ' ').trim();
    const m = /^([A-Za-z][A-Za-z ]{1,20}?)\s*:\s*(.{1,80})$/.exec(t);
    if (m && m[1].trim().split(/\s+/).length <= 3) { const type = classifyLabel(m[1]); if (type) kvBlocks.push({ label: m[1], type, node: b }); }
  }
  const kvKeyBlocks = kvBlocks.filter((x) => x.type === 'key');
  const kvKeys = [...new Set(kvKeyBlocks.flatMap((x) => keysIn(x.node, projectKeys)))];
  if (kvKeys.length && kvKeys.length <= 5) {
    for (const x of kvBlocks) {
      if (x.type === 'key') continue;
      const v = readValue(x.type, x.node);
      if (v) {
        // strip the "Label:" part from text values so the value is just the claim
        if (typeof v.value === 'string' && !v.user && !v.iso && x.type !== 'version') v.value = v.value.replace(/^[^:]{1,32}:\s*/, '');
        if (x.type === 'version' && !VERSION_RE.test(v.value)) continue;
        add(kvKeys, x.type, v, 'kv', x.node, x.label);
      }
      used.add(x.node);
    }
  }

  // 3) Sentences and inline lozenges
  for (const b of blocks) {
    if (used.has(b)) continue;
    if (b.tag === 'li' && b.children.some((c) => c.tag === 'p')) continue; // its <p> is checked on its own
    // Only this block's own text: skip nested lists so a parent bullet doesn't inherit children's claims.
    const own = { ...b, children: b.children.filter((c) => c.tag !== 'ul' && c.tag !== 'ol') };
    const keys = keysIn(own, projectKeys);
    if (keys.length !== 1) continue;
    const lz = find(own, (n) => isMacro(n, 'status'))[0];
    if (lz) { add(keys, 'status', readValue('status', { tag: 'x', children: [lz] }), 'lozenge', own); continue; }
    const text = textOf(own).replace(/\s+/g, ' ');
    for (const sent of text.split(/(?<=[.;!?])\s+/)) {
      if (!sent.includes(keys[0])) continue;
      const after = sent.slice(sent.indexOf(keys[0]));
      for (const p of PROSE) {
        const m = p.re.exec(after);
        if (!m) continue;
        if (NEG.test(after.slice(0, m.index + 1))) continue;
        // "Until KEY is resolved, ..." says the work is still open; "once / when / if KEY is resolved" says nothing about today
        const pre = sent.slice(0, sent.indexOf(keys[0]));
        if (p.kind === 'status' && /\b(until|till|before)\s*$/i.test(pre) && /^\S+\s+(is|gets|has\s+been)\b/i.test(after)) { add(keys, 'status', { value: 'open' }, 'prose', own); continue; }
        if (/\b(once|when|if|unless|as\s+soon\s+as)\s*$/i.test(pre) && /^\S+\s+(is|gets|has\s+been)\b/i.test(after)) continue;
        const read = p.kind === 'date' ? { value: m[1], iso: parseDate(m[1]), loc: textLoc(own, m[1]) } : { value: m[1], loc: p.kind === 'version' ? textLoc(own, m[1]) : null, done: !!p.done };
        if (p.kind === 'date' && !read.iso) continue;
        add(keys, p.kind, read, 'prose', own);
        if (p.done && !claims.some((c) => c.kind === 'status' && c.source === 'prose' && c.keys[0] === keys[0])) claims.push({ keys, kind: 'status', value: 'released', source: 'prose', context: clip(sent), loc: null, implied: true });
      }
    }
  }
  return claims.map((c, i) => ({ id: i + 1, ...c }));
}

/** "Release Plan 4.0.0" / "Release notes v2.3" / "2.3 release" -> "4.0.0" */
export function versionFromTitle(title) {
  const m = /\brelease\s*(?:plan|notes|candidate)?\s*[:\-–]?\s*v?(\d+(?:\.\d+){1,3})\b/i.exec(title || '') || /^\s*v?(\d+(?:\.\d+){1,3})\s+release\b/i.exec(title || '');
  return m ? m[1] : null;
}
