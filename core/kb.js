// Knowledge-base claims: what a sentence in a doc or KB article says about a bug's state,
// and whether the work item on Jira contradicts it for this page's readers (version-aware).

// ---- page version from a versioned doc space key (confluence.atlassian.com conventions) ----
const SPACE_PRODUCT = [
  [/^(adminjiraserver|jiracoreserver|jirasoftwareserver|jiraserver|jirasoftware|jiracore)/i, ['JRASERVER', 'JSWSERVER'], 'Jira'],
  [/^(servicedeskserver|servicemanagementserver)/i, ['JSDSERVER'], 'Jira Service Management'],
  [/^conf(?=\d)/i, ['CONFSERVER'], 'Confluence'],
  [/^bamboo(?=\d)/i, ['BAM'], 'Bamboo'],
  [/^bitbucketserver(?=\d)/i, ['BSERV'], 'Bitbucket'],
  [/^crowd(?=\d)/i, ['CWD'], 'Crowd'],
];
export function pageVersion(spaceKey) {
  if (!spaceKey) return null;
  const m = /^([A-Za-z]+?)(\d{2,4})(?:[A-Za-z]*)$/.exec(spaceKey);
  if (!m) return null;
  const sp = SPACE_PRODUCT.find(([re]) => re.test(spaceKey));
  if (!sp) return null;
  const d = m[2]; let major, minor;
  if (d[0] === '0') { major = +d[1]; minor = +(d.slice(2) || 0); }
  else if (d.length === 2) { major = +d[0]; minor = +d[1]; }
  else if (d.length === 4) { major = +d.slice(0, 2); minor = +d[2]; }
  else if (/^1[0-2]/.test(d)) { major = +d.slice(0, 2); minor = +d.slice(2); }
  else { major = +d[0]; minor = +d.slice(1); }
  return { product: sp[2], projects: sp[1], major, minor, label: sp[2] + ' ' + major + '.' + minor };
}

// ---- versions ----
export function parseVer(s) {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(s || ''));
  return m ? [+m[1], +m[2], +(m[3] || 0)] : null;
}
export function cmpVer(a, b) { for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; }

// ---- Jira side ----
// Jira localizes resolution and status names (anonymous calls follow Accept-Language, users their profile language),
// so the verdict comes from language-free fields first: the resolution id on jira.atlassian.com, where ids are fixed
// (GET /rest/api/2/resolution, checked 2026-12-12), and status.statusCategory.key; English names are the fallback.
const FIXED_RES = /^(fixed|done|implemented|resolved|released|delivered)$/i;
const UNFIXED_RES = /^(won'?t fix|won'?t do|timed out|obsolete|low engagement|not a bug|cannot reproduce|answered|invalid|incomplete|handled by support|not being considered)$/i;
const MOVED_RES = /^(duplicate|tracked elsewhere)$/i;
/** jira.atlassian.com resolution id -> [English name, state]; state null where the name path also says nothing. */
export const PUBLIC_RESOLUTIONS = {
  1: ['Fixed', 'fixed'], 16: ['Deployed', 'fixed'], 17: ['Done', 'fixed'],
  2: ["Won't Fix", 'closed-unfixed'], 4: ['Incomplete', 'closed-unfixed'], 5: ['Cannot Reproduce', 'closed-unfixed'], 6: ['Invalid', 'closed-unfixed'],
  8: ['Handled by Support', 'closed-unfixed'], 9: ['Answered', 'closed-unfixed'], 10: ['Timed out', 'closed-unfixed'], 11: ['Obsolete', 'closed-unfixed'],
  12: ['Not a bug', 'closed-unfixed'], 10000: ["Won't Do", 'closed-unfixed'], 10300: ['Low Engagement', 'closed-unfixed'],
  3: ['Duplicate', 'moved'], 15: ['Tracked Elsewhere', 'moved'],
  7: ['Resolved Locally', null], 13: ['Unsolved Mysteries', null], 14: ['Purchased', null], 18: ['Support Request', null],
  10100: ['Incorrectly Filed', null], 10200: ['Spam', null], 10400: ['Unsupported - Server EoS', null],
};
const PUBLIC_JIRA_RE = /^https?:\/\/jira\.atlassian\.com(\/|$)/i;
/** The resolution of a raw Jira issue: { id, name (English where the id is known), state: 'fixed'|'closed-unfixed'|'moved'|'closed-other' } or null. */
export function resolutionOf(raw) {
  const r = raw?.fields?.resolution;
  if (!r) return null;
  const id = r.id != null ? String(r.id) : null;
  const pub = PUBLIC_JIRA_RE.test(r.self || raw.self || raw._url || '');
  const known = pub && id ? PUBLIC_RESOLUTIONS[id] : null;
  const name = known ? known[0] : r.name || null;
  if (known) return { id, name, state: known[1] || 'closed-other', byId: true };
  const state = !name ? 'closed-other' : FIXED_RES.test(name) ? 'fixed' : UNFIXED_RES.test(name) ? 'closed-unfixed' : MOVED_RES.test(name) ? 'moved' : 'closed-other';
  return { id, name, state, byId: false };
}
export function ticketState(raw) {
  if (!raw || !raw.fields) return { known: false };
  const f = raw.fields;
  const r = resolutionOf(raw);
  const cat = f.status?.statusCategory?.key || null; // new | indeterminate | done, the same in every language
  const fixVersions = (f.fixVersions || []).map((v) => ({ name: v.name, date: v.releaseDate || null, ver: parseVer(v.name) }));
  // no resolution: open, unless the status is in the done category (closed without one: not known to be fixed)
  const state = r ? r.state : cat === 'done' ? 'closed-other' : 'open';
  return { known: true, key: raw.key, summary: f.summary, type: f.issuetype?.name, status: f.status?.name, category: cat, resolution: r ? r.name : null, resolutionId: r ? r.id : null, resolved: f.resolutiondate ? f.resolutiondate.slice(0, 10) : null, fixVersions, state };
}

// ---- the sentence side ----
// claims that the work item is still unresolved, in the present tense
const OPEN = [
  /\b(is|are|'s|it's|issue's|bug's|this's)\s+(currently\s+|still\s+)?(being\s+)?tracked\b/i,
  /\b(currently|still)\s+(being\s+)?tracked\b/i,
  /\bbeing\s+tracked\b/i,
  /\btracked\s+(as|in|under|on|at|by|here|via)\b(?![^.]*\b(was|were|got)\s+(fixed|resolved))/i,
  /\b(an?|the)\s+open\s+(issue|bug|defect|problem|request)\b/i,
  /\b(this|there)\s+is\s+(a|an|currently\s+a|currently\s+an)\s+(known\s+)?(bug|issue|defect|problem)\b/i,
  /\b(a|an|the)\s+known\s+(bug|issue|defect|problem|limitation)\b/i,
  /\bknown\s+(bug|issue|defect|problem)s?\s+(tracked|reported|logged|raised)\b/i,
  /\b(has|have)\s+not\s+(yet\s+)?been\s+(fixed|resolved|addressed|implemented)\b/i,
  /\b(is|are)\s+not\s+(yet\s+)?(fixed|resolved|addressed|implemented|supported)\s+(yet|at\s+the\s+moment|currently)\b/i,
  /\bno\s+(fix|resolution|solution)\s+(is\s+)?(currently\s+)?(available|yet|at\s+this\s+time)\b/i,
  /\b(until|before)\s+(this|the|a)\s+(bug|issue|fix|problem|ticket|suggestion|feature)\s+(is|gets|has\s+been)\s+(fixed|resolved|implemented|addressed|released)/i,
  /\b(awaiting|waiting\s+for)\s+(a\s+)?fix\b/i,
  // IT known-error pages (Atlassian's ITSM known errors template: the workaround "while the error is active", "solutions in progress")
  /\b([Uu]ntil|UNTIL|[Bb]efore)\s+[A-Z][A-Z0-9]+-\d+\s+(is|gets|has\s+been)\s+(fixed|resolved|implemented|addressed|released|closed|done)\b/,
  /\b(permanent\s+)?(fix|solution|resolution)\s+(is|are)\s+(currently\s+|still\s+)?(in\s+progress|being\s+(worked\s+on|developed|rolled\s+out|tested))\b/i,
  /\bin\s+progress\s+(under|in)\s+[A-Z][A-Z0-9]+-\d+/,
  /\b(this\s+is\s+an?|an?\s+active|an?\s+open)\s+known\s+error\b/i,
  /\bplease\s+(vote|watch|monitor|track)\b/i,
  /\bplease\s+follow\s+(this|the|that)\s+(bug|issue|ticket|suggestion|feature\s+request|request)\b/i,
  /\bvote\s+(for|on)\s+(this|the|it)\b/i,
  /\b(watch|follow|monitor)\s+(this|the)\s+(bug|issue|ticket|suggestion|feature\s+request)\b[^.]*\b(updates|progress|fix|status)\b/i,
  /\bfor\s+(further\s+)?(updates|progress)\b/i,
  /\b(we\s+are|team\s+is|developers\s+are)\s+(currently\s+)?(working|investigating|looking)\b/i,
  /\b(there\s+is|we\s+have)\s+(a|an)\s+(open\s+)?(feature\s+request|suggestion|improvement\s+request)\b/i,
  /\b(feature\s+request|suggestion)\s+(is\s+)?(currently\s+)?(open|being\s+tracked|tracked|raised)\b/i,
  /\b(is|are)\s+(currently\s+)?not\s+(yet\s+)?(supported|possible|available)\b/i,
  /\bcurrently\s+(no|not)\b/i,
  /\b(an?|the)\s+open\s+(feature\s+request|suggestion|improvement(\s+request)?|bug\s+report|ticket)\b/i,
  /\b(there\s+is|we\s+have)\s+(an?\s+)?(open\s+|known\s+)?(bug(\s+report|\s+ticket)?|feature\s+request|suggestion|improvement(\s+request)?)\b/i,
  /\bwe\s+have\s+(the\s+)?(below|following)\s+(feature\s+request|suggestion|improvement|bug)/i,
  /\b(has\s+been|have\s+been|was)\s+(raised|opened|filed|created|logged)\s+to\s+(fix|correct|implement|improve|track|resolve)\b/i,
  /\bopened\s+an?\s+(improvement|feature)\s+request\b/i,
  /\bwhen\b[^.]{0,80}\bis\s+(resolved|fixed|implemented)\b/i,
  /\bwill\s+be\s+(fixed|resolved|provided|providing|shipped|addressed|implemented|available)\b/i,
  /\b(are|is|'re)\s+going\s+to\s+(ship|fix|provide|implement|release)\b/i,
  /\bin\s+the\s+near\s+future\b/i,
  /\bworking\s+(to|towards|on)\s+(address|fix|resolv|improv|a\s+fix|automat)/i,
  /\b(we\s+are|we're)\s+aware\s+of\s+(this|these|the)\b/i,
  /\bcurrently,?\s+(we\s+have|there\s+is|being\s+affected|affected|will\s+not|does\s+not|doesn't|cannot|can't)\b/i,
  /\b(is|are)\s+(also\s+)?(currently\s+)?not\s+(yet\s+)?(supported|possible|available)\b/i,
  /\bnot\s+support(ed)?\b[^.]{0,60}\byet\b/i,
  /\b(an?\s+)?unresolved\s+(bug|issue|problem)\b/i,
  /\bstill\s+(an?\s+)?(open|unresolved)\b/i,
  /\btracks\s+(the\s+)?(implementation|fix|progress|this|work)\b/i,
  /\bplease\s+(add\s+a\s+comment|comment)\b[^.]{0,60}\b(request|issue|ticket|suggestion)\b/i,
  /\bwe\s+are\s+planning\b/i,
  /\bworkaround\s+for\s+the\s+(feature\s+request|bug|suggestion|issue)\b/i,
  /\b(be|is|are)\s+aware\s+of\s+(the|this)\s+(bug|issue)\b/i,
  /\b(affects?|affected|impacts?)\b[^.]{0,40}\b\d+(\.\d+)*\s*(\+|and\s+(higher|later|above|newer))/i,
  /\b(track|follow|monitor|watch)\b[^.]{0,30}\b(progress|resolution|status|updates)\b/i,
  /\b(keep\s+watch|voting\s+(and|or)\s+watching|vote\s+(for|on)\b[^.]{0,40}\bto\s+be\s+(resolved|fixed|implemented))/i,
  /\b(is|are)\s+(currently\s+)?(under\s+review|being\s+(investigated|discussed|reviewed|worked\s+on|considered|addressed))\b/i,
  /\bwe\s+are\s+(currently\s+)?(tracking|facing|aware)\b/i,
  /\bin\s+the\s+meantime\b/i,
  /\b(intends?\s+to|would|will)\s+(improve|change|address|fix|help|enable|resolve|rectif)/i,
  /\b(a\s+)?feature\s+(is\s+)?open\b/i,
  /\bonce\s+we\s+(have\s+)?(completed|implemented|fixed|resolved|released)\b/i,
  /\bwill\s+be\s+(present|rectified|resolved)\b/i,
  /\bworking\s+on\s+a\s+(permanent\s+)?(fix|solution)\b|\bfor\s+working\s+on\s+a\s+permanent\b/i,
  /\b(probably|likely|may\s+be)\s+(you'?re\s+)?(running\s+into|hitting|impacted\s+by|affected\s+by)\s+(this|the)\s+(bug|issue)\b/i,
  /\bwe\s+aim\s+to\s+(have\s+)?(a\s+)?fix\b/i,
  /\bwhile\b[^.]{0,120}\b(isn'?t|is\s+not|hasn'?t\s+been|has\s+not\s+been)\s+(implemented|fixed|resolved|released)\b/i,
  /\b(there\s+are|is)\s+(also\s+)?(a\s+)?known\s+(issues?|bugs?|problems?)\b/i,
  /\b(an?\s+)?existing\s+(suggestion|feature\s+request|improvement\s+request|bug)\b/i,
  /\bongoing\s+(bug|issue|problem|feature\s+request|suggestion|improvement\s+request)\b/i,
  /\bworkaround\s+for\s+(this|that)\s+(bug|issue|problem)\b/i,
  /\b(is|are)\s+(already\s+)?(raised|opened|filed|logged)\b[^.]{0,40}\bto\s+track\b/i,
  /\btracks\s+an?\s+(improvement|feature|request|bug)\b/i,
  /\bwatch\s+and\s+follow\b|\bbecome\s+a\s+watcher\b|\bnotified\s+when\s+a\s+fix(ed)?\s+(version\s+)?is\s+released\b/i,
  /\b(already\s+)?in\s+review\s+by\b/i,
  /\b(can|could|may|might)\s+be\s+(resolved|fixed|addressed)\s+in\s+the\s+future\b/i,
  /\bfor\s+the\s+status\s+of\b/i,
  /\bfor\s+tracking\s+(this|the)\b|\btracking\s+the\s+(root\s+cause|long[-\s]term\s+fix|fix|permanent\s+fix)\b|\b(that|which)\s+(are|is)\s+tracking\b/i,
  /\b(cannot|can'?t|unable\s+to)\b[^.]{0,80}\bat\s+this\s+time\b/i,
  /\bwhile\s+we\s+wait\s+for\b|\bwait(ing)?\s+for\s+(the\s+)?(bug|issue|fix|feature)\b[^.]{0,40}\b(to\s+be|is)\s+(fixed|resolved|implemented)/i,
  /\bfuture\s+versions?\s+(of\s+\w+\s+)?will\b/i,
  /\bthere\s+is\s+an?\s+(\w+\s+)?bug\s+(for|about|on)\s+this\b/i,
  /\byou\s+are\s+(likely\s+|probably\s+)?(affected|impacted)\s+by\s+(the|this)\s+bug\b/i,
  /\bbug\b[^.]{0,30}\bapplies\b/i,
  /\b(face|hit|hitting|encounter|facing)\b[^.]{0,30}\bbugs?\s+(listed|below|mentioned)/i,
  /\binterested\s+in\s+voting\b|\bvoting\s+and\s+following\b|\bwatch\s+and\s+vote\b/i,
  /\b(features?|requests?|suggestions?)\s+to\s+provide\b[^.]{0,40}\bin\s+the\s+future\b/i,
  /\brecognized\s+as\s+(the\s+following|a)\s+bug\b/i,  /\bplease\s+(make\s+a\s+)?comment\s+on\b/i,
  /\bpotentially\s+(include|add|provide|implement)\b/i,
  /\bfollowing\s+open\s+(feature\s+request|suggestion|bug)\b/i,
  /\b(it'?s|is|are)\s+not\s+yet\s+(implemented|fixed|resolved|available|supported)\b/i,
  /\bstill\s+attracting\b/i,
  /\boutstanding\s+(public\s+)?(suggestion|feature\s+request|bug|issue)\b/i,
  /\bcurrently\s+in\s+progress\b/i,
  /\b(is|are|was|has\s+been)\s+(logged|raised|submitted|filed)\s+as\s+an?\s+(feature\s+request|suggestion|bug|improvement)\b/i,
  /\b(don'?t|do\s+not)\s+(yet\s+)?have\s+a\s+(fix|solution)\b/i,
  /\b(are|is)\s+in\s+place\s+to\s+address\b/i,
  /\b(bugs?|issues?)\s+that\s+(are|is)\s+currently\s+(reported|open|tracked|known)\b/i,
  /\bknown\s+(issues|bugs)\b[^.]*:\s*$/i,
  /\b(is|are|'s)\s+(caused\s+by|due\s+to)\s+(a|an|the)\s+([\w-]+\s+){0,2}limitation\b/i,
  /\b(is|are|'s)\s+due\s+to\s+(the|a|an)\s+(public|existing|known|ongoing|current)\s+bug\b/i,
  /\brequest\s+the\s+ability\b|\bto\s+request\s+(this|the)\b/i,
];
const UNBOUNDED = /\b(affects?|affected|impacts?)\b[^.]{0,40}\b\d+(\.\d+)*\s*(\+|and\s+(higher|later|above|newer))/i;
const RETRACTED = /\b(erroneously|incorrectly|mistakenly|wrongly)\s+(marked|listed|reported)\b/i;
const POINTER = /^\s*(please\s+)?(see|refer\s+to|check)\b|for\s+(more\s+)?(information|details)\b/i;
// a watch/vote line after the last item of a list of keys belongs to the list, not to that item: NEXT_CLAIM2 only for a lone key
const NEXT_CLAIM2 = /\bfor\s+now\b[^.]{0,40}\b(work\s*around|get\s+around)\b|\badd\s+yourself\s+as\s+a\s+watcher\b|\b(click|use)\s+the\s+vote\b|\bvote\s+and\s+watch\b/i;
const NEXT_CLAIM = /\bplease\s+(vote|watch)\b|\bvote\s+(on|for)\s+(this|it)\b|\bwatch\s*list\b|\buntil\s+(these|this|it|the\s+(underlying|bug|issue|request))\b/i;
// the sentence or its neighbours already note a fix / state
const NOTED = /\b(fixed|resolved|implemented|addressed|shipped|released|available|introduced|added|delivered|included)\s+(in|on|as\s+of|from|since|with)\b|\bhas\s+been\s+(fixed|resolved|implemented|addressed|released|closed)|\bwas\s+(fixed|resolved|implemented|addressed|closed)|\b(and|or)\s+(later|higher|above|newer)\b|\bupgrade\s+to\b|\bnow\s+(fixed|possible|available|supported)\b|\bas\s+of\s+(jira|confluence|bamboo|bitbucket|crowd|version|v?\d)|\bfix(ed)?\s+version|\bwon'?t\s+fix|\bclosed\s+as\b|\bno\s+longer\b|\bnot\s+reproducible\b|\bdeprecated\b|\bstarting\s+(with\s+|from\s+|in\s+)?(jira|confluence|bamboo|bitbucket|crowd|version|v?\d)|\bhas\s+been\s+tracked\b/i;
// past-tense or conditional framing: about older versions, not a claim about today
const SCOPED = /\b(versions?\s+(lower|earlier|older|prior|before|below)|(lower|earlier|older)\s+than|prior\s+to|before\s+(jira|confluence|bamboo|bitbucket|crowd|version|v?\d)|if\s+you\s+are\s+(on|using|running)|affected\s+versions?|affects?\s+(jira|confluence|bamboo|bitbucket|crowd|versions?|v?\d)|up\s+to\s+(version\s+)?\d|\d+\.\d+(\.\d+)?\s*(and|or)\s*(earlier|lower|older|below)|\bwas\s+(a\s+)?(known\s+)?(bug|issue|tracked)|\bwere\s+tracked|\bused\s+to\b|\bhistorically\b)/i;
const STATED_FIX = /\b(?:fixed|resolved|implemented|addressed|available)\s+(?:in|on|as\s+of|from|since)\s+(?:(?:jira|confluence|bamboo|bitbucket|crowd|jsm|service\s+management|version|data\s+center|server|software|core)\s+)*v?(\d+\.\d+(?:\.\d+)?)/gi;

export function claimOf(sentence) {
  const s = sentence || '';
  const open = OPEN.find((re) => re.test(s));
  const unb = UNBOUNDED.test(s);
  return { open: !!open, cue: open ? (s.match(open) || [''])[0] : null, noted: unb ? /\b(fixed|resolved)\s+in\b/i.test(s) : NOTED.test(s.replace(/\bnot\s+(yet\s+)?(fixed|resolved|implemented|addressed|available|supported|released)\s+(in|on)\b/gi, ' ')), scoped: unb ? false : SCOPED.test(s), statedFix: RETRACTED.test(s) ? [] : [...s.matchAll(STATED_FIX)].map((m) => m[1]) };
}

function lineOf(v) { return v ? v[0] + '.' + v[1] : null; }
// OnDemand build lines (6.3-OD-3) mean nothing to readers: name the public releases when there are any
const shown = (vs) => { const p = vs.filter((v) => !/-OD-|\bOD\d/i.test(v.name)); return p.length ? p : vs; };
function fixText(st) {
  const vs = shown(st.fixVersions.filter((v) => v.ver));
  if (!vs.length) return st.fixVersions.some((v) => /cloud/i.test(v.name)) ? 'fixed in Cloud' : ((/^fixed$/i.test(st.resolution || '') ? 'fixed' : 'resolved' + (st.resolution && !/^(done|resolved)$/i.test(st.resolution) ? ' (' + st.resolution + ')' : '')) + (st.resolved ? ' on ' + st.resolved : ''));
  return 'fixed in ' + vs.map((v) => v.name).join(', ') + (st.resolved ? ' (resolved ' + st.resolved + ')' : '');
}
// promises of pending work: contradicted when the item is closed without a fix
const PENDING = /\b(ongoing|future|intends?|tracked|tracking|tracks|vote|watch|monitor|follow|until|yet|planned|planning|will\s+be|going\s+to|working|investigating|awaiting|waiting|for\s+(further\s+)?(updates|progress)|near\s+future|being\s+affected)\b/i;
const KNOWN_HEAD = /\b(known\s+(issues?|bugs?|problems?|limitations?)|open\s+(issues|bugs))\b/i;
const isCloudProj = (p) => /CLOUD$/.test(p);
const CLOUD_ONLY = /platform\s+notice:?\s*cloud(?!\s+and\s+(data\s+center|server))|cloud\s+only\b|applies\s+to\s+atlassian\s+products\s+on\s+the\s+cloud\s+platform/i;
const DC_ONLY = /platform\s+notice:?\s*(data\s+center|server)(?!\s+and\s+cloud)|(data\s+center|server)(\s+and\s+(data\s+center|server))?\s+only\b|applies\s+to\s+atlassian\s+products\s+on\s+the\s+(data\s+center|server)/i;
/** 'cloud' | 'dc' | null from the space, title and the page's platform notice */
export function pagePlatform(space, title, text = '') {
  if (/^(CLOUDKB|JIRACLOUD|CONFCLOUD|automationkb)/i.test(space || '')) return 'cloud';
  const head = (text || '').slice(0, 1500);
  if (CLOUD_ONLY.test(head)) return 'cloud';
  if (DC_ONLY.test(head)) return 'dc';
  if (pageVersion(space)) return 'dc';
  if (/\bcloud\b/i.test(title || '') && !/server|data\s+center/i.test(title || '')) return 'cloud';
  if (/server|data\s+center/i.test(title || '')) return 'dc';
  return null;
}
/** version of a release-notes / EAP page from its title, in an unversioned space */
export function titleVersion(space, title) {
  const m = /^(Jira|Confluence|Bamboo|Bitbucket|Crowd|Jira Service Management)[^\d]{0,40}?(\d+)\.(\d+)(?:\.(\d+))?[^.]*\b(release\s+notes|EAP|upgrade\s+notes)/i.exec(title || '');
  if (!m) return null;
  const prod = { jira: ['JRASERVER', 'JSWSERVER'], confluence: ['CONFSERVER'], bamboo: ['BAM'], bitbucket: ['BSERV'], crowd: ['CWD'], 'jira service management': ['JSDSERVER'] }[m[1].toLowerCase()];
  return prod ? { product: m[1], projects: prod, major: +m[2], minor: +m[3], patch: m[4] != null ? +m[4] : null, label: m[1] + ' ' + m[2] + '.' + m[3] + (m[4] != null ? '.' + m[4] : ''), releaseNotes: true } : null;
}

/** Is the item fixed for readers of page version pv (same line, or every fix line older)? */
export function fixedFor(st, pv) {
  const vers = st.fixVersions.filter((v) => v.ver);
  if (!pv) return vers.length ? { yes: true, from: vers } : { yes: st.state === 'fixed', from: [] };
  if (!vers.length) return { yes: null, from: [] };
  const same = vers.filter((v) => v.ver[0] === pv.major && v.ver[1] === pv.minor);
  if (same.length) return { yes: true, from: same, sameLine: true };
  if (vers.every((v) => cmpVer([v.ver[0], v.ver[1], 0], [pv.major, pv.minor, 0]) < 0)) return { yes: true, from: vers };
  return { yes: false, from: vers };
}

/**
 * unit: {sentence, prev, next, keys, space, heading, title}
 * tickets: {KEY: raw jira issue}
 * pageText: whole page text (optional) — a full fix version (x.y.z) named anywhere on the page counts as noted
 * returns one finding per key that Jira contradicts, else []
 */
/** "Readers on 9.11.0 or later have the fix (also in 9.4.18 for the 9.4 line)": several fix versions are usually backports, so "a / b or later" would cover releases that never got it. */
function fixedFrom(vs) {
  const s = [...vs].sort((a, b) => cmpVer(b.ver, a.ver));
  const top = s[0], back = s.slice(1).filter((v) => !(v.ver[0] === top.ver[0] && v.ver[1] === top.ver[1]));
  return 'Readers on ' + top.name + ' or later have the fix' + (back.length ? ' (also in ' + back.map((v) => v.name + ' for the ' + v.ver[0] + '.' + v.ver[1] + ' line').join(', ') + ')' : '') + '; on earlier versions the workaround still applies.';
}

/** title of a guide scoped to one release: "Upgrade Guide from 7.2+ to Jira 7.6", "How to Upgrade Jira Data Center to Version 7.2x" */
export const RELEASE_GUIDE = /\bupgrade\s+guide\b|\bupgrad(e|ing)\b[^.]{0,60}?\bto\s+(version\s+)?\d+\.\d+/i;
const INHERIT_OPEN = /\b(has|have|is|are)\s+not\s+(yet\s+)?(been\s+)?(fixed|resolved|addressed|released)\b|\b(until|before|once|when)\s+(the|this|that)\s+(known\s+)?(bug|issue|defect|problem|fix|feature\s+request|suggestion)\s+(is|gets|has\s+been|will\s+be)\s+(fixed|resolved|implemented|addressed|released|available|shipped)\b|\b(please\s+)?(vote|watch)\s+(for\s+|on\s+)?(this|the|that|it)\b|\bbeing\s+tracked\b|\bnot\s+(yet\s+)?(been\s+)?(fixed|resolved)\s+yet\b|\b(no|without\s+a)\s+fix\s+(is\s+)?(available|yet)\b|\bstill\s+(open|unresolved|being\s+worked|under\s+investigation)\b/i;
export function judgeKb(unit, tickets, pageText = '') {
  // the ticket's own summary is quoted in the sentence; its words describe the symptom, not the state
  let s = unit.sentence || '';
  for (const k of unit.keys) { const sum = tickets[k]?.fields?.summary; if (sum && sum.length > 8) { const i = s.toLowerCase().indexOf(sum.toLowerCase().slice(0, 60)); if (i >= 0) s = s.slice(0, i) + ' ' + s.slice(i + sum.length); } }
  let c = claimOf(s);
  // a sentence that only points back ("the bug", "this issue"): accept only plain open-state wording, never a stated fix version
  // (product names differ there: "fixed in JSM 5.11" is Jira 9.11) and never "X will fix the problem" (a remedy, not the bug's state)
  if (unit.inherited) { if (!INHERIT_OPEN.test(s)) return []; unit = { ...unit, prev: '', next: '' }; c = { ...c, statedFix: [] }; }
  // "tracked in the following bug:" + "KEY - summary": the claim sits in the line before
  const prevLead = unit.prev && (/:\s*$/.test(unit.prev) || /\b(following|below|here)\b[^.]{0,20}$/i.test(unit.prev)) && !/[A-Z][A-Z0-9]+-\d+/.test(unit.prev) ? claimOf(unit.prev) : null;
  if (!c.open && prevLead && prevLead.open && !prevLead.noted && !prevLead.scoped) c = { ...c, open: true, cue: prevLead.cue, pendingCue: PENDING.test(unit.prev) };
  if (!c.open && unit.prev && !/[A-Z][A-Z0-9]+-\d+/.test(unit.prev) && POINTER.test(s)) { const pc = claimOf(unit.prev); if (pc.open && !pc.noted && !pc.scoped && /\bcurrently\b|\bnot\s+(yet|possible|supported)|\bno\s+workaround\b/i.test(unit.prev)) c = { ...c, open: true, cue: pc.cue }; }
  if (!c.open && unit.next && !/[A-Z][A-Z0-9]+-\d+/.test(unit.next) && NEXT_CLAIM.test(unit.next)) c = { ...c, open: true, cue: (unit.next.match(NEXT_CLAIM) || [''])[0], pendingCue: true, nextClaim: true };
  if (!c.open && unit.next && !/[A-Z][A-Z0-9]+-\d+/.test(unit.next) && !/[A-Z][A-Z0-9]+-\d+/.test(unit.prev || '') && NEXT_CLAIM2.test(unit.next)) c = { ...c, open: true, cue: (unit.next.match(NEXT_CLAIM2) || [''])[0], pendingCue: true, nextClaim: true };
  const BARE = /^\s*(\(?\s*[A-Z][A-Z0-9]+-\d+|https?:\/\/\S+|please\s+refer\s+to\b)/i;
  if (!c.open && unit.prev && !/[A-Z][A-Z0-9]+-\d+/.test(unit.prev) && BARE.test(s)) { const pc = claimOf(unit.prev); if (pc.open && !pc.noted && !pc.scoped && /\b(bugs?|track\w*|ongoing|known|limitation|fix|address)\b/i.test(pc.cue || '')) c = { ...c, open: true, cue: pc.cue, pendingCue: PENDING.test(unit.prev) }; }
  const labelPrev = unit.prev && unit.prev.split(/\s+/).length <= 5 && !/[.!?]\s*$/.test(unit.prev) && KNOWN_HEAD.test(unit.prev);
  const headOpen = !c.open && (KNOWN_HEAD.test(unit.heading || '') || labelPrev) && (/^[A-Z][A-Z0-9]+-\d+\b/.test(s.trim()) || POINTER.test(s));
  // a "Known problems" list in an upgrade guide to one release is that release's history, not a claim about today
  if (headOpen && RELEASE_GUIDE.test(unit.title || '')) return [];
  if (headOpen) c = { ...c, open: true, cue: labelPrev && !KNOWN_HEAD.test(unit.heading || '') ? unit.prev : unit.heading };
  if (!c.open && !c.statedFix.length) return [];
  const pending = c.pendingCue || PENDING.test(c.cue || '') || PENDING.test(s);
  const pv0 = pageVersion(unit.space) || titleVersion(unit.space, unit.title);
  const plat = pagePlatform(unit.space, unit.title, pageText);
  const out = [];
  for (const key of unit.keys) {
    const st = ticketState(tickets[key]);
    if (!st.known || st.state === 'moved' || st.state === 'closed-other') continue;
    const proj = key.split('-')[0];
    if (isCloudProj(proj) ? plat === 'dc' : plat === 'cloud') continue; // Cloud ticket on a DC-only page (or the reverse): not comparable
    const pv = pv0 && pv0.projects.includes(proj) ? pv0 : null;
    // release notes listing an item fixed in this very release
    if (pv && pv.releaseNotes && st.fixVersions.some((v) => v.ver && v.ver[0] === pv.major && v.ver[1] === pv.minor && (pv.patch != null ? v.ver[2] === pv.patch : /\b(fixed|resolved|closed)\b/i.test(unit.heading || '')))) continue;
    // ---- stated fix version vs Jira ----
    if (c.statedFix.length && (!c.open || c.noted)) {
      if (st.state === 'closed-unfixed' || st.state === 'open') {
        out.push({ key, kind: 'says-fixed-but-not-fixed', severity: 2, says: 'fixed in ' + c.statedFix[0], jira: st.state === 'open' ? st.status + ' (unresolved)' : 'closed as ' + st.resolution, why: 'The page says ' + key + ' is fixed in ' + c.statedFix[0] + '; Jira ' + (st.state === 'open' ? 'still shows it unresolved (' + st.status + ')' : 'closed it as ' + st.resolution) + '.', applies: 'All readers.', ticket: st, pageVersion: pv?.label || null });
        continue;
      }
      const vers = st.fixVersions.filter((v) => v.ver);
      if (st.state === 'fixed' && vers.length) {
        for (const sv of c.statedFix) {
          const p = parseVer(sv); if (!p) continue;
          if (vers.some((v) => cmpVer(v.ver, p) === 0)) continue;
          const same = vers.filter((v) => v.ver[0] === p[0] && v.ver[1] === p[1]);
          const earlierThanLine = same.length && same.every((v) => cmpVer(v.ver, p) > 0);
          const lineMissing = !same.length && vers.every((v) => cmpVer([v.ver[0], v.ver[1], 0], [p[0], p[1], 0]) > 0);
          if (earlierThanLine || lineMissing) {
            const real = same.length ? same : vers;
            out.push({ key, kind: 'fixed-version-mismatch', severity: 1, says: 'fixed in ' + sv, jira: 'fixed in ' + real.map((v) => v.name).join(', '), why: 'The page says ' + key + ' is fixed in ' + sv + '; Jira lists the fix in ' + real.map((v) => v.name).join(', ') + ', so readers on ' + sv + ' still have the bug.', applies: 'Readers on ' + sv + ' or later, before ' + [...real].sort((a, b) => cmpVer(a.ver, b.ver))[0].name + ', still have it.', ticket: st, pageVersion: pv?.label || null });
            break;
          }
        }
      }
      continue;
    }
    if (!c.open || c.noted || c.scoped) continue;
    if (!c.nextClaim && NOTED.test(unit.next || '')) continue;
    if (st.state === 'open') continue;
    if (st.state === 'fixed') {
      const vers = st.fixVersions.filter((v) => v.ver);
      if (pageText && vers.some((v) => /\d+\.\d+\.\d+/.test(v.name) && (unit.inherited ? pageText.replace(/Update \(Driftcheck[^\n]*/g, '') : pageText).includes(v.name))) continue;
      const ff = fixedFor(st, pv);
      if (!ff.yes) continue; // correct for this version's readers, or unknown
      const from = ff.sameLine ? ff.from[0].name : null;
      const claim = claimKind(c.cue, headOpen);
      out.push({ key, kind: 'says-open-but-fixed', severity: 3, says: c.cue, claim, jira: fixText(st),
        why: (pv ? 'This is the ' + pv.label + ' documentation. ' : '') + 'The article ' + claimPhrase(key, claim, c.cue) + '. Jira: ' + fixText(st) + '.', listed: headOpen || undefined,
        applies: pv ? (from ? 'Readers on ' + from + ' or later have the fix.' : 'Readers on ' + pv.label + ' have the fix.') : (vers.length ? fixedFrom(shown(vers)) : 'Jira gives no release for the fix; check that it has reached the reader before dropping the workaround.'),
        ticket: st, pageVersion: pv?.label || null });
    } else if (st.state === 'closed-unfixed' && pending) {
      const claim = claimKind(c.cue, headOpen);
      out.push({ key, kind: 'says-tracked-but-closed-unfixed', severity: 2, says: c.cue, claim, jira: 'closed as ' + st.resolution + (st.resolved ? ' on ' + st.resolved : ''), why: 'The article ' + claimPhrase(key, claim, c.cue, true) + '; Jira closed it as ' + st.resolution + (st.resolved ? ' on ' + st.resolved : '') + ', so no fix is coming from it.', applies: 'All readers.', ticket: st, pageVersion: pv?.label || null });
    }
  }
  return out;
}

// ---- what the article's line actually says (never stronger) ----
/** The kind of bug-state claim a cue makes: 'listed' (under a "Known issues" heading), 'until-fixed' (steps to use until it is
 *  fixed), 'tracked' (names the work item that tracks the problem), 'follow' (asks readers to vote, watch or follow it),
 *  'open' (says in so many words it is not fixed, or a fix is still coming), 'known' (calls it a known bug), else 'cites'. */
export function claimKind(cue, listed = false) {
  const c = String(cue || '').trim();
  if (listed || /^(known|open)\s+(issues?|bugs?|problems?|limitations?)(\s+(in|with|for)\s+[^.:]{1,40})?\s*:?$/i.test(c)) return 'listed';
  if (/\b(until|before|in\s+the\s+meantime|while\b|workaround|wait(ing)?\s+for\b(?!\s+a\s+fix))/i.test(c)) return 'until-fixed';
  if (/\btrack(ed|ing|s)?\b/i.test(c)) return 'tracked';
  if (/\b(vote|voting|watch(er)?|follow(ing)?|monitor|comment|notified|for\s+(further\s+)?(updates|progress)|for\s+the\s+status)\b/i.test(c)) return 'follow';
  if (/\b(not\s+(yet\s+)?(been\s+)?(fixed|resolved|addressed|implemented|released|supported|possible|available)|not\s+support|still|unresolved|no\s+(fix|resolution|solution)|(don'?t|do\s+not)\s+(yet\s+)?have|open|outstanding|ongoing|awaiting|waiting|in\s+progress|in\s+review|being\s+(worked|investigated|developed|discussed|reviewed|considered|addressed|rolled|tested)|under\s+review|working|will|going\s+to|planning|planned|future|intends?|aim|currently|cannot|can'?t|unable|active)\b/i.test(c)) return 'open';
  if (/\b(known|bugs?|limitation|recogni[sz]ed|affect\w*|impact\w*|due\s+to|caused\s+by)\b/i.test(c)) return 'known';
  return 'cites';
}
/** What the article says about a work item, in words no stronger than its own: "it <phrase>" / "The article <phrase>".
 *  closedUnfixed: Jira closed it without a fix (no "does not say it is fixed": the point there is that no fix is coming). */
export function claimPhrase(key, kind, cue, closedUnfixed = false) {
  const notSaid = closedUnfixed ? '' : ' and does not say it is fixed';
  switch (kind) {
    case 'listed': return 'lists ' + key + ' under \u201c' + String(cue || 'Known issues').trim() + '\u201d';
    case 'until-fixed': return 'gives steps to use until ' + key + ' is fixed';
    case 'tracked': return 'points to ' + key + ' as the bug that tracks this' + notSaid;
    case 'follow': return 'asks readers to follow ' + key + ' for a fix';
    case 'open': return closedUnfixed ? 'presents ' + key + ' as work still to come' : 'says ' + key + ' is not fixed yet';
    case 'known': return 'calls ' + key + ' a known issue' + notSaid;
    default: return 'cites ' + key + (closedUnfixed ? ' as pending work' : notSaid);
  }
}

export function fixedInNote(f) {
  if (f.kind === 'says-open-but-fixed') return 'Update (Driftcheck, ' + new Date().toISOString().slice(0, 10) + '): Jira shows ' + f.key + ' ' + f.jira.charAt(0).toLowerCase() + f.jira.slice(1) + '. ' + (f.applies || '');
  if (f.kind === 'says-tracked-but-closed-unfixed') return 'Update (Driftcheck, ' + new Date().toISOString().slice(0, 10) + '): ' + f.key + ' was closed as ' + f.ticket.resolution + (f.ticket.resolved ? ' on ' + f.ticket.resolved : '') + '; no fix is planned under it.';
  return 'Update (Driftcheck): ' + f.why;
}
