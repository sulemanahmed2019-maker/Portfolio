// The engine: parse a page, edit its DOM, write it back byte-for-byte.
//
// The site's content lives in hand-written HTML, so the dashboard edits that HTML
// directly (same mechanism the site uses). To make sure we never rewrite anything
// you did not touch, every page is round-tripped on load: parse -> serialize must
// reproduce the file exactly, or the page opens read-only.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const SVG_NS = 'http://www.w3.org/2000/svg';
const KEEP_EMPTY = new Set(['alt', 'value', 'content', 'href', 'src', 'title', 'placeholder', 'action', 'style', 'class']);

const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
// URL query strings in attributes are written with bare & (…&family=Geist…), so keep those as-is.
const escAttr = (s) => s.replace(/&(?![A-Za-z0-9_-]+=)/g, '&amp;').replace(/"/g, '&quot;').replace(/\u00a0/g, '&nbsp;');

export function serializeChildren(node) {
  let s = '';
  for (const c of node.childNodes) s += serializeNode(c, node);
  return s;
}
export function serializeNode(n, parent) {
  if (n.nodeType === 3) return parent && RAW.has(parent.localName) ? n.data : escText(n.data);
  if (n.nodeType === 8) return `<!--${n.data}-->`;
  if (n.nodeType !== 1) return '';
  const tag = n.localName;
  let s = `<${tag}`;
  for (const a of n.attributes) s += a.value === '' && !KEEP_EMPTY.has(a.name) ? ` ${a.name}` : ` ${a.name}="${escAttr(a.value)}"`;
  const svg = n.namespaceURI === SVG_NS;
  if (svg && !n.childNodes.length) return `${s}/>`;
  s += '>';
  if (!svg && VOID.has(tag)) return s;
  return `${s}${serializeChildren(n)}</${tag}>`;
}

function split(text) {
  const hs = text.indexOf('<head>');
  const he = text.indexOf('</head>');
  const bs = text.indexOf('<body>');
  const be = text.lastIndexOf('</body>');
  if ([hs, he, bs, be].some((i) => i < 0)) return null;
  const post = text.slice(be);
  // The HTML parser moves whitespace after </body> and </html> into <body>.
  const extra = post.replace(/<\/body>|<\/html>/g, '');
  return {
    pre: text.slice(0, hs + 6),
    mid: text.slice(he, bs + 6),
    post,
    extra: /^\s*$/.test(extra) ? extra : '',
  };
}

export class Page {
  constructor(file, text, sha) {
    this.file = file;
    this.load(text, sha);
  }
  load(text, sha) {
    this.baseText = text;
    this.sha = sha;
    this.parts = split(text);
    this.doc = new DOMParser().parseFromString(text, 'text/html');
    this.ok = !!this.parts && this.build() === text;
    this.history = [text];
    this.hi = 0;
    this.cache = text;
  }
  build() {
    const { pre, mid, post, extra } = this.parts;
    let body = serializeChildren(this.doc.body);
    if (extra && body.endsWith(extra)) body = body.slice(0, body.length - extra.length);
    return pre + serializeChildren(this.doc.head) + mid + body + post;
  }
  refresh() { this.cache = this.build(); return this.cache; }
  get dirty() { return this.cache !== this.baseText; }
  // ---- undo / redo: snapshots of the whole file, coalesced while typing
  snapshot() {
    const t = this.refresh();
    if (t === this.history[this.hi]) return false;
    this.history = this.history.slice(0, this.hi + 1);
    this.history.push(t);
    if (this.history.length > 200) this.history.shift();
    this.hi = this.history.length - 1;
    return true;
  }
  restore(text) {
    this.doc = new DOMParser().parseFromString(text, 'text/html');
    this.refresh();
  }
  undo() { if (this.hi <= 0) return false; this.hi -= 1; this.restore(this.history[this.hi]); return true; }
  redo() { if (this.hi >= this.history.length - 1) return false; this.hi += 1; this.restore(this.history[this.hi]); return true; }
  markSaved(sha) {
    this.baseText = this.cache;
    this.sha = sha;
  }
}

/** Show where two strings first differ (for the read-only warning). */
export function firstDiff(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const line = a.slice(0, i).split('\n').length;
  return { line, expected: a.slice(i, i + 60), got: b.slice(i, i + 60) };
}

// ---------- text helpers used by the content schema -----------------------

/** First text node that has real text, so icons and trailing whitespace stay put. */
const leadCache = new WeakMap();
function leadNode(el) {
  const cached = leadCache.get(el);
  if (cached && cached.parentNode === el) return cached;
  for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) { leadCache.set(el, n); return n; }
  return null;
}
export function getLead(el) { const n = leadNode(el); return n ? n.data.trim() : ''; }
export function setLead(el, v) {
  let n = leadNode(el);
  if (!n) {
    n = el.ownerDocument.createTextNode('');
    // put it after any leading decoration (like the pulse dot) but before trailing icons
    const firstEl = [...el.childNodes].find((c) => c.nodeType === 1 && c.localName !== 'span');
    el.insertBefore(n, firstEl || null);
  }
  const m = n.data.match(/^(\s*)[\s\S]*?(\s*)$/);
  n.data = (m ? m[1] : '') + v + (m ? m[2] : '');
  leadCache.set(el, n);
}

/** Rich text: **bold** <-> <strong>, ==highlight== <-> <span class="mark">. */
export function getRich(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.data;
    else if (n.nodeType === 1 && !n.children.length && n.localName === 'strong') out += `**${n.textContent}**`;
    else if (n.nodeType === 1 && !n.children.length && n.localName === 'span' && n.classList.contains('mark')) out += `==${n.textContent}==`;
    else if (n.nodeType === 8) continue;
    else return null; // something we can't express safely: caller falls back to raw HTML
  }
  return out;
}
export function setRich(el, str) {
  const doc = el.ownerDocument;
  const markClass = el.querySelector('span.mark')?.getAttribute('class') || 'mark';
  const nodes = [];
  const re = /\*\*([^*]+?)\*\*|==([^=]+?)==/g;
  let last = 0;
  let m;
  while ((m = re.exec(str))) {
    if (m.index > last) nodes.push(doc.createTextNode(str.slice(last, m.index)));
    if (m[1] !== undefined) { const s = doc.createElement('strong'); s.textContent = m[1]; nodes.push(s); }
    else { const s = doc.createElement('span'); s.setAttribute('class', markClass); s.textContent = m[2]; nodes.push(s); }
    last = re.lastIndex;
  }
  if (last < str.length) nodes.push(doc.createTextNode(str.slice(last)));
  el.replaceChildren(...nodes);
}
export function getRaw(el) { return serializeChildren(el); }
export function setRaw(el, html) {
  const tpl = el.ownerDocument.createElement('template');
  tpl.innerHTML = html;
  el.replaceChildren(...tpl.content.childNodes);
}

// ---------- structural helpers (lists, sections) ---------------------------

/** An item plus the whitespace and comments that belong in front of it. */
export function unitOf(el) {
  const nodes = [el];
  let p = el.previousSibling;
  while (p && (p.nodeType === 8 || (p.nodeType === 3 && !p.data.trim()))) { nodes.unshift(p); p = p.previousSibling; }
  return nodes;
}
export function removeUnit(el) {
  unitOf(el).forEach((n) => n.remove());
}
export function moveUnit(el, ref, after) {
  const unit = unitOf(el);
  const refUnit = unitOf(ref);
  const parent = ref.parentNode;
  if (after) {
    const anchor = ref.nextSibling;
    unit.forEach((n) => parent.insertBefore(n, anchor));
  } else {
    unit.forEach((n) => parent.insertBefore(n, refUnit[0]));
  }
}
export function cloneAfter(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  if (clone.hasAttribute('id')) clone.removeAttribute('id');
  clone.querySelectorAll('[aria-labelledby]').forEach((n) => n.removeAttribute('aria-labelledby'));
  const ws = el.previousSibling && el.previousSibling.nodeType === 3 && !el.previousSibling.data.trim() ? el.previousSibling.data : '';
  const anchor = el.nextSibling;
  if (ws) el.parentNode.insertBefore(el.ownerDocument.createTextNode(ws), anchor);
  el.parentNode.insertBefore(clone, anchor);
  return clone;
}
export function setStagger(el, n) {
  const s = el.getAttribute('style');
  if (s && /--i:\s*\d+/.test(s)) el.setAttribute('style', s.replace(/--i:\s*\d+/, `--i:${n}`));
}

/** Child-index path from <body>, used to point at the same element in the preview. */
export function pathOf(el) {
  const path = [];
  while (el && el.parentElement && el.localName !== 'body') {
    path.unshift([...el.parentElement.children].indexOf(el));
    el = el.parentElement;
  }
  return el && el.localName === 'body' ? path : null;
}
