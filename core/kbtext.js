// Turns Confluence storage format into sentences that cite work-item keys, with the heading they sit under.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-', hellip: '...' };
export function decode(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const BLOCK = /<\/?(p|li|ul|ol|h[1-6]|tr|td|th|table|tbody|thead|div|br|hr|blockquote|pre|ac:task|ac:rich-text-body|ac:layout-cell|ac:layout-section)\b[^>]*>/gi;
export function storageToBlocks(storage) {
  let s = storage || '';
  // code / noformat / panels of logs: drop their bodies (stack traces, config) — they are not claims
  s = s.replace(/<ac:structured-macro[^>]*ac:name="(code|noformat)"[\s\S]*?<\/ac:structured-macro>/gi, '\n');
  s = s.replace(/<ac:plain-text-body>[\s\S]*?<\/ac:plain-text-body>/gi, '\n');
  // struck-through text is retracted (Driftcheck strikes the stale sentence it notes): not a claim
  s = s.replace(/<(s|del|strike)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  // jira macro -> its key
  s = s.replace(/<ac:structured-macro[^>]*ac:name="jira"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi, (m, body) => {
    const k = /<ac:parameter ac:name="key">([^<]+)<\/ac:parameter>/i.exec(body); return k ? ' ' + k[1].trim() + ' ' : ' ';
  });
  // other macro parameters are config, not text
  s = s.replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/gi, ' ');
  // links keep their visible text; a bare link to /browse/KEY with no key in its text gets the key appended
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, txt) => {
    const k = /\/browse\/([A-Z][A-Z0-9_]+-\d+)/.exec(href); const t = txt.replace(/<[^>]+>/g, '');
    return k && !t.includes(k[1]) ? ' ' + t + ' (' + k[1] + ') ' : ' ' + t + ' ';
  });
  const out = []; let heading = '';
  const parts = s.split(/(<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>)/i);
  for (const part of parts) {
    const hm = /^<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>$/i.exec(part);
    if (hm) { heading = clean(hm[1]); continue; }
    for (const b of part.replace(BLOCK, '\n').split('\n')) { const t = clean(b); if (t) out.push({ heading, text: t }); }
  }
  return out;
}
// inline tags (a heading split as Resol<span>ution</span>) join without a space; other tags are word breaks
const INLINE = /<\/?(span|strong|em|b|i|u|code|sup|sub|mark|font|ac:emoticon)\b[^>]*>/gi;
function clean(h) { return decode(h.replace(/<!--[\s\S]*?-->/g, '').replace(INLINE, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
export function sentences(text) {
  // split on . ! ? followed by space + capital, but not inside version numbers or "e.g."
  const out = []; let cur = '';
  const toks = text.split(/(?<=[.!?])\s+(?=[A-Z(\[])/);
  for (const t of toks) { cur = cur ? cur + ' ' + t : t; if (!/\b(e\.g|i\.e|etc|vs|approx|ver|v)\.$/i.test(cur)) { out.push(cur); cur = ''; } }
  if (cur) out.push(cur);
  return out;
}
// a key-less sentence that points back at the work item cited just before it ("Since the bug has not been fixed yet, ...")
export const BACKREF = /\b(the|this|that)\s+(known\s+)?(bug|issue|defect|problem|ticket|feature\s+request|suggestion|fix)\b/i;
/** follow: also return key-less sentences that refer back ("the bug", "this issue") to the single work item cited in the
 *  nearest keyed sentence at most 8 blocks above; those units carry inherited: true and the keyed sentence as from. */
export function keyedSentences(storage, keyRe, { follow = false } = {}) {
  const res = [];
  const blocks = storageToBlocks(storage);
  let last = null;
  blocks.forEach((b, bi) => {
    const ss = sentences(b.text);
    ss.forEach((sen, si) => {
      const keys = [...new Set([...sen.matchAll(keyRe)].map((m) => m[0]))];
      if (!keys.length) {
        if (follow && last && last.keys.length === 1 && bi - last.bi <= 8 && BACKREF.test(sen) && !/[A-Z][A-Z0-9_]+-\d+/.test(sen) && !/^\s*Update \(Driftcheck\b/.test(sen))
          res.push({ heading: b.heading, sentence: sen, keys: last.keys, prev: '', next: '', inherited: true, from: last.sentence.slice(0, 400) });
        return;
      }
      last = { keys, bi, sentence: sen };
      // context: the sentence before (same block, else previous block) and after
      const prev = si > 0 ? ss[si - 1] : (blocks[bi - 1]?.text || '');
      const next = si < ss.length - 1 ? ss[si + 1] : (blocks[bi + 1]?.text || '');
      res.push({ heading: b.heading, sentence: sen, keys, prev: prev.slice(-400), next: next.slice(0, 400) });
    });
  });
  return res;
}
