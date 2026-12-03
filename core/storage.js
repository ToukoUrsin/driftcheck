// Minimal, dependency-free parser for Confluence "storage format" (XHTML with ac:/ri: tags).
// It keeps the exact source offsets of every node so a fix can rewrite one claim in place
// without re-serialising (and possibly mangling) the rest of the page.

const VOID = new Set(['br', 'hr', 'img', 'col', 'input', 'meta', 'link', 'wbr', 'source', 'area']);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

/** Decode the HTML entities that appear in storage format text. */
export function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Encode text for storage format. */
export function encode(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function parseAttrs(s) {
  const attrs = {};
  const re = /([^\s=/]+)\s*(?:=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(s))) attrs[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? m[5] ?? '');
  return attrs;
}

/**
 * Parse storage format into a tree. Every element node has:
 *   tag, attrs, children, start (offset of "<"), end (offset after the closing tag),
 *   innerStart, innerEnd (offsets of the content between the tags).
 * Text nodes have tag "#text", text (decoded), raw, start, end. CDATA becomes a "#cdata" node.
 */
export function parse(src) {
  const root = { tag: '#root', attrs: {}, children: [], start: 0, end: src.length, innerStart: 0, innerEnd: src.length };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\/([a-zA-Z][\w:.-]*)\s*>|<([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let last = 0, m;
  const pushText = (a, b) => {
    if (b > a) stack[stack.length - 1].children.push({ tag: '#text', raw: src.slice(a, b), text: decode(src.slice(a, b)), start: a, end: b });
  };
  while ((m = re.exec(src))) {
    pushText(last, m.index);
    last = re.lastIndex;
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) {
      top.children.push({ tag: '#cdata', text: m[1], start: m.index, end: re.lastIndex });
    } else if (m[2]) {
      const name = m[2].toLowerCase();
      let i = stack.length - 1;
      while (i > 0 && stack[i].tag !== name) i--;
      if (i > 0) {
        for (let k = stack.length - 1; k >= i; k--) {
          const n = stack[k];
          n.innerEnd = k === i ? m.index : m.index;
          n.end = k === i ? re.lastIndex : m.index;
        }
        stack.length = i;
      }
    } else if (m[3]) {
      const name = m[3].toLowerCase();
      const node = { tag: name, attrs: parseAttrs(m[4] || ''), children: [], start: m.index, end: re.lastIndex, innerStart: re.lastIndex, innerEnd: re.lastIndex };
      top.children.push(node);
      if (!m[5] && !VOID.has(name)) stack.push(node);
    }
  }
  pushText(last, src.length);
  for (let k = stack.length - 1; k > 0; k--) { stack[k].innerEnd = src.length; stack[k].end = src.length; }
  return root;
}

/** Depth-first walk. fn(node, parent) may return false to skip children. */
export function walk(node, fn, parent = null) {
  if (fn(node, parent) === false) return;
  for (const c of node.children || []) walk(c, fn, node);
}

export function find(node, pred) {
  const out = [];
  walk(node, (n) => { if (pred(n)) out.push(n); });
  return out;
}

/** The value of an <ac:parameter ac:name="..."> inside a macro. */
export function macroParam(macro, name) {
  for (const c of macro.children || []) {
    if (c.tag === 'ac:parameter' && (c.attrs['ac:name'] || '') === name) return textOf(c);
  }
  return null;
}

export function isMacro(n, name) {
  return n.tag === 'ac:structured-macro' && (!name || n.attrs['ac:name'] === name);
}

/** Plain text of a node. Macros are skipped except the "status" macro, which reads as its title. */
export function textOf(node) {
  if (node.tag === '#text') return node.text;
  if (node.tag === '#cdata') return '';
  if (isMacro(node, 'status')) return ' ' + (macroParam(node, 'title') || '') + ' ';
  if (node.tag === 'ac:parameter' && node.attrs['ac:name'] !== undefined && node.children.every((c) => c.tag === '#text')) {
    return node.children.map((c) => c.text).join('');
  }
  if (isMacro(node)) return ' ';
  let s = '';
  for (const c of node.children || []) s += textOf(c);
  if (/^(p|li|div|h[1-6]|br|tr|td|th)$/.test(node.tag)) s = ' ' + s + ' ';
  return s;
}
