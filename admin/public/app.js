// Grout Control: the app. Huss huss huss.
import { Page, firstDiff, getLead, setLead, getRich, setRich, getRaw, setRaw, unitOf, removeUnit, moveUnit, cloneAfter, setStagger, pathOf, serializeChildren } from './engine.js';
import { PAGES, SITE, SITE_PAGE_FILES } from './schema.js';

const $ = (s, c = document) => c.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------------------------------------------------------------- state
const S = {
  pages: {},          // file -> Page
  assets: [],
  banned: [],
  git: {},
  active: localStorage.getItem('gc-active') || 'home',
  open: new Set(JSON.parse(localStorage.getItem('gc-open') || '["Hero","Page hero"]')),
  undo: [], redo: [],
  pending: new Set(), // files with un-snapshotted edits
  edits: 0,
  aura: Number(localStorage.getItem('gc-aura') || 0),
  device: 'desktop',
  anims: false,
  saving: false,
  mode: 'local',
  siteOrigin: location.origin,
};
const VIEWS = [
  ...PAGES.map((p) => ({ id: p.id, title: p.title, emoji: p.emoji, file: p.file })),
  { sep: true },
  { id: 'site', title: 'Site-wide', emoji: '🌍' },
  { id: 'assets', title: 'CV & images', emoji: '🖼️' },
  { id: 'ship', title: 'Ship it', emoji: '🚀' },
];
const pageDef = (id) => PAGES.find((p) => p.id === id);
const previewFile = () => pageDef(S.active)?.file || 'index.html';

// ---------------------------------------------------------------- memes
const TIPS = [
  '🎬 Picture abhi baaki hai mere dost: after saving, Ship it.',
  '🤫 Itna sannata kyun hai bhai? Go edit something.',
  '🍟 Find & replace takes a fanum tax on every match.',
  '🤝 Bhai ne bola karne ka, toh karne ka. Ctrl+S.',
  '🧍 NPC behaviour: leaving a field empty. Fill the gaps.',
  '🫨 Control Uday, control: Ctrl+Z works across pages.',
  '💅 Ate and left no crumbs? Save to find out.',
  '🧱 Ctrl+S = grout bhar do. Gaps band, kaam khatam.',
  '⠿ Drag the grip to reorder anything. Mast plan hai.',
  '🥁 Tung tung tung sahur… type “tung” anywhere for brainrot mode.',
  '🍳 Rasode mein kaun tha? If a file changes on disk, I will tell you. No silent overwrites.',
  '🤷 6… 7… keep saving, something happens at 67 aura.',
  '📄 CV mangoge, CV denge: swap the PDF in “CV & images”.',
  '🕵️ No project names. Describe what it does, not what it is called.',
  '↶ Galti se mistake? Ctrl+Z. Undo works across pages too.',
  '👀 Click a field and the preview jumps to it. Ye kya ho raha hai? Magic.',
  '🔫 Delete karoge toh pehle poochunga. Ab tera kya hoga, Kaalia?',
];
const SAVED_LINES = [
  ['🧱', 'Grout bhar diya! Arif bhai proud hai.'],
  ['😈', 'Mogambo khush hua. Saved.'],
  ['💅', 'Ate and left no crumbs. Saved.'],
  ['📈', 'We are so back. Saved.'],
  ['🎶', 'Bhai bhai bhai… saved!'],
  ['🎉', 'Pawri ho rahi hai. Changes saved.'],
];
const DELETE_LINES = [
  ['😵', 'Moye moye ho jayega', 'Pakka delete? This removes it from the page.'],
  ['🥲', 'Bas kar pagle, rulayega kya?', 'Sure you want to delete this?'],
  ['🙏', 'Utha le re baba…', 'Mereko nahi, isko utha le. Delete this item?'],
  ['🔫', 'Ab tera kya hoga, Kaalia?', 'This item is about to be chopped. Undo (Ctrl+Z) can still save it.'],
];

// ---------------------------------------------------------------- api
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body && !(opts.body instanceof Blob) && !(opts.body instanceof File) ? { 'Content-Type': 'application/json' } : {},
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  if (res.status === 401 && path !== '/api/login') { showGate(); throw new Error('login'); }
  return { ok: res.ok, status: res.status, data: data || {} };
}

// ---------------------------------------------------------------- gate
function showGate(msg) {
  $('#app').hidden = true;
  $('#gate').hidden = false;
  if (msg) $('#gateMsg').textContent = msg;
  if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname)) {
    $('.gate__fine').innerHTML = 'Hosted on Vercel. The password is <code>ADMIN_PASSWORD</code> in the project settings.';
  }
  setTimeout(() => $('#gatePass').focus(), 50);
}
$('#gateForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pass = $('#gatePass').value;
  const r = await api('/api/login', { method: 'POST', body: JSON.stringify({ password: pass }) });
  if (r.ok) {
    $('#gatePass').value = '';
    $('#gateMsg').textContent = 'Aao kabhi haveli pe 🏰';
    await boot();
    return;
  }
  const card = $('.gate__card');
  card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  $('#gateMsg').textContent = r.status === 429
    ? `Pawri band hai 🚫🎉 ${r.data.wait}s ruko, phir try karo.`
    : pick(['Kehna kya chahte ho? 🤔 Galat password.', 'Skill issue. Try again 🫠', "It's so over… wrong password 📉", 'Tumse na ho payega? Phir se try karo 🎯']);
});
$('#logoutBtn').addEventListener('click', async () => {
  if (anyDirty() && !(await confirmModal({ emoji: '🫣', title: 'Unsaved changes hain', text: 'Log out anyway? Unsaved edits will be lost.', yes: 'Haan, nikal jao', no: 'Ruko' }))) return;
  await api('/api/logout', { method: 'POST', body: '{}' });
  window.onbeforeunload = null;
  location.reload();
});

// ---------------------------------------------------------------- boot
async function boot() {
  const r = await api('/api/state');
  if (!r.ok) return;
  ingest(r.data, true);
  $('#gate').hidden = true;
  $('#app').hidden = false;
  if (!VIEWS.some((v) => v.id === S.active)) S.active = 'home';
  if (S.mode === 'hosted') {
    $('#saveBtn span').textContent = 'Grout bhar do (live)';
    $('#shipBtn span').textContent = 'Deploys';
    $('#shipBtn').firstChild.textContent = '📡 ';
  }
  renderNav();
  renderView();
  refreshPreview(true);
  updateStatus();
  greet();
  $('#auraNum').textContent = S.aura.toLocaleString();
  const broken = Object.values(S.pages).filter((p) => !p.ok);
  if (broken.length) toast(`⚠️ ${broken.map((p) => p.file).join(', ')} opened read-only (round-trip check failed).`, 'bad', 8000);
  else toast('Sab pages loaded, round-trip check passed ✅ Let him cook 🧑‍🍳', 'good');
}
function ingest(data, fresh) {
  for (const [file, p] of Object.entries(data.pages)) {
    if (fresh || !S.pages[file]) S.pages[file] = new Page(file, p.text, p.sha);
  }
  S.mode = data.mode || 'local';
  S.siteOrigin = data.siteOrigin || location.origin;
  S.assets = data.assets;
  S.banned = data.banned || [];
  S.git = data.git || {};
}

// ---------------------------------------------------------------- change tracking
let snapTimer = null;
let previewTimer = null;
function changed(files, { snap = false } = {}) {
  files = [].concat(files).filter(Boolean);
  files.forEach((f) => { S.pages[f].refresh(); S.pending.add(f); });
  S.edits += 1;
  $('#editCount').textContent = S.edits;
  const huss = $('#huss'); huss.classList.remove('pulse'); void huss.offsetWidth; huss.classList.add('pulse');
  clearTimeout(snapTimer);
  if (snap) flushSnap(); else snapTimer = setTimeout(flushSnap, 700);
  updateStatus();
  renderNavDots();
  markCardsDirty();
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => refreshPreview(), 450);
}
function flushSnap() {
  clearTimeout(snapTimer);
  const did = [...S.pending].filter((f) => S.pages[f].snapshot());
  S.pending.clear();
  if (did.length) { S.undo.push(did); S.redo = []; }
  updateUndoBtns();
}
function undoRedo(dir) {
  flushSnap();
  const from = dir === 'undo' ? S.undo : S.redo;
  const to = dir === 'undo' ? S.redo : S.undo;
  const entry = from.pop();
  if (!entry) { toast(dir === 'undo' ? 'Undo karne ko kuch nahi. NPC moment 🧍' : 'Redo bhi khali hai.', 'meh'); return; }
  entry.forEach((f) => S.pages[f][dir]());
  to.push(entry);
  renderView();
  refreshPreview();
  updateStatus();
  renderNavDots();
  updateUndoBtns();
  toast(`${dir === 'undo' ? '↶ Undo. Galti se mistake theek' : '↷ Redo. Wapas aa gaya'} (${entry.join(', ')})`, 'wow', 2200);
}
function updateUndoBtns() {
  $('#undoBtn').disabled = !S.undo.length && !S.pending.size;
  $('#redoBtn').disabled = !S.redo.length;
}
const anyDirty = () => Object.values(S.pages).some((p) => p.dirty);
function updateStatus(state) {
  const el = $('#status');
  const dirty = Object.values(S.pages).filter((p) => p.dirty);
  let s = state;
  if (!s) s = dirty.length ? 'dirty' : 'clean';
  el.dataset.state = s;
  const [emoji, text] = {
    clean: ['😎', 'Chill guy. Sab saved.'],
    dirty: ['🫣', `${dirty.length} page${dirty.length > 1 ? 's' : ''} unsaved. Grout bharna baqi hai.`],
    saving: ['🏃', 'Huss huss huss… saving'],
    error: ['💀', "It's so over. Save failed."],
  }[s];
  $('.status__emoji', el).textContent = emoji;
  $('.status__text', el).textContent = text;
  $('#saveBtn').disabled = !dirty.length || S.saving;
  window.onbeforeunload = dirty.length ? () => 'Unsaved changes' : null;
}

// ---------------------------------------------------------------- nav
function renderNav() {
  const nav = $('#nav');
  nav.replaceChildren(...VIEWS.map((v, i) => (v.sep ? h('div', { class: 'nav__sep' }) : h('button', {
    class: 'nav__item', type: 'button', 'data-view': v.id, 'aria-current': S.active === v.id ? 'page' : null,
    title: i < 9 ? `Alt+${i + 1}` : null,
    onclick: () => go(v.id),
  }, h('span', { class: 'em', text: S.mode === 'hosted' && v.id === 'ship' ? '📡' : v.emoji }), S.mode === 'hosted' && v.id === 'ship' ? 'Deploys' : v.title, h('span', { class: 'dot', hidden: true })))));
  renderNavDots();
}
function renderNavDots() {
  for (const btn of $('#nav').querySelectorAll('[data-view]')) {
    const v = VIEWS.find((x) => x.id === btn.dataset.view);
    const dot = $('.dot', btn);
    let n = 0;
    if (v.file) n = S.pages[v.file]?.dirty ? 1 : 0;
    if (v.id === 'ship') n = (S.git.changed || []).length + (S.git.ahead || 0);
    dot.hidden = !n;
    dot.textContent = v.id === 'ship' ? n : '●';
  }
}
function go(id) {
  S.active = id;
  localStorage.setItem('gc-active', id);
  for (const b of $('#nav').querySelectorAll('[data-view]')) b.setAttribute('aria-current', b.dataset.view === id ? 'page' : 'false');
  renderView();
  refreshPreview(true);
  $('#panel').scrollTop = 0;
}

// ---------------------------------------------------------------- views
function renderView() {
  const panel = $('#panel');
  const keepScroll = panel.scrollTop;
  panel.replaceChildren();
  if (S.active === 'assets') renderAssets(panel);
  else if (S.active === 'ship') renderShip(panel);
  else if (S.active === 'site') renderSite(panel);
  else renderPage(panel, pageDef(S.active));
  panel.scrollTop = keepScroll;
}
function pageHead(title, meme, file) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h1', { text: title }), h('p', { text: meme })),
    file ? h('span', { class: 'file', text: file }) : null);
}

function renderPage(panel, def) {
  const page = S.pages[def.file];
  panel.append(pageHead(`${def.emoji} ${def.title}`, def.meme, def.file));
  if (!page.ok) {
    const d = firstDiff(page.baseText, page.parts ? page.build() : '');
    panel.append(h('div', { class: 'readonly' },
      h('b', { text: '🔒 Read-only: this page would not round-trip exactly, so I won’t touch it (no silent rewrites).' }),
      h('p', { text: `First difference near line ${d.line}. Expected / got:` }),
      h('pre', { text: `${d.expected}\n---\n${d.got}` })));
    return;
  }
  for (const card of def.cards) {
    const root = card.root ? resolve(page.doc, card.root) : page.doc;
    if (!root) continue;
    panel.append(cardShell(card, () => {
      const body = [];
      if (card.warn) body.push(h('div', { class: 'note warn', text: `🚨 ${card.warn}` }));
      if (card.note) body.push(h('div', { class: 'note', text: card.note }));
      if (card.type === 'sections') body.push(sectionsEditor(page));
      else body.push(...renderFields(card.fields, root, page.file));
      return body;
    }, page.file));
  }
}

function cardShell(card, build, file) {
  const key = card.title;
  const isOpen = S.open.has(key);
  const el = h('article', { class: `card${isOpen ? ' open' : ''}`, 'data-card': key, 'data-file': file || '' });
  const body = h('div', { class: 'card__body' });
  let built = false;
  const ensure = () => { if (!built) { body.append(...build()); built = true; } };
  if (isOpen) ensure();
  const head = h('div', { class: 'card__head', role: 'button', tabindex: '0', 'aria-expanded': String(isOpen) },
    h('span', { class: 'card__emoji', text: card.emoji }),
    h('div', {}, h('div', { class: 'card__title', text: card.title }), h('div', { class: 'card__meme', text: card.meme })),
    h('span', { class: 'dirty-tag', hidden: true, text: 'edited' }),
    h('span', { class: 'card__chev', text: '▶' }));
  const toggle = () => {
    ensure();
    const open = el.classList.toggle('open');
    head.setAttribute('aria-expanded', String(open));
    if (open) S.open.add(key); else S.open.delete(key);
    localStorage.setItem('gc-open', JSON.stringify([...S.open]));
  };
  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  el.append(head, body);
  return el;
}
function markCardsDirty() {
  // A card is “edited” if any of its fields differs from what is saved on disk.
  for (const c of document.querySelectorAll('.card[data-card]')) {
    const tag = $('.dirty-tag', c);
    if (tag) tag.hidden = !c.querySelector('.field.is-changed, .item.is-new');
  }
}

function resolve(root, sel) {
  if (typeof sel === 'function') return sel(root.ownerDocument || root);
  if (sel === ':scope') return root;
  return root.querySelector(sel);
}

// ---------------------------------------------------------------- fields
function renderFields(fields, root, file) {
  const out = [];
  for (const f of fields) {
    const el = f.type === 'multi' ? null : resolve(root, f.sel);
    if (f.type !== 'multi' && !el && f.type !== 'opt') continue;
    const node = renderField(f, el, root, file);
    if (node) out.push(node);
  }
  return out;
}

function inputFor(f, value) {
  const multiline = f.multiline || (typeof value === 'string' && value.length > 90);
  const input = multiline ? h('textarea', { rows: Math.min(8, Math.max(2, Math.ceil((value || '').length / 70))) }) : h('input', { type: f.input || 'text' });
  input.value = value ?? '';
  return input;
}

function fieldShell(f, input, extra) {
  const id = `f${Math.random().toString(36).slice(2, 9)}`;
  input.id = id;
  const wrap = h('div', { class: 'field' },
    h('label', { for: id }, f.label, extra?.badge ? h('span', { class: 'badge', text: extra.badge }) : null),
    input,
    f.hint ? h('div', { class: 'field__hint', text: f.hint }) : null,
    h('div', { class: 'field__err' }));
  return wrap;
}

function bindInput(wrap, input, { get, set, el, file, validate, files }) {
  const original = get();
  const err = $('.field__err', wrap);
  const optional = /\(optional\)/.test($('label', wrap)?.textContent || '');
  const check = (v) => {
    if (optional) return;
    wrap.classList.toggle('is-empty', !String(v).trim());
    err.textContent = !String(v).trim() ? '🧱 Yahan gap hai. Grout bhar do.' : '';
  };
  check(original);
  input.addEventListener('input', () => {
    const v = input.value;
    if (validate) {
      const msg = v.trim() ? validate(v.trim()) : null;
      if (msg) { err.textContent = msg; wrap.classList.add('is-empty'); return; }
    }
    const touched = set(v);
    check(v);
    wrap.classList.toggle('is-changed', v !== original);
    changed(files ? touched : file);
  });
  input.addEventListener('focus', () => { if (el) focusPreview(el); });
}

function renderField(f, el, root, file) {
  switch (f.type) {
    case 'text': {
      const input = inputFor(f, getLead(el));
      const wrap = fieldShell(f, input);
      bindInput(wrap, input, { get: () => getLead(el), set: (v) => setLead(el, v), el, file });
      return wrap;
    }
    case 'rich': {
      const val = getRich(el);
      if (val === null) {
        const input = inputFor({ ...f, multiline: true }, getRaw(el));
        const wrap = fieldShell(f, input, { badge: 'raw HTML' });
        wrap.classList.add('is-raw');
        bindInput(wrap, input, { get: () => getRaw(el), set: (v) => setRaw(el, v), el, file });
        return wrap;
      }
      const input = inputFor(f, val);
      const wrap = fieldShell({ ...f, hint: f.hint || '**bold**  ·  ==highlight==' }, input);
      bindInput(wrap, input, { get: () => getRich(el) ?? '', set: (v) => setRich(el, v), el, file });
      return wrap;
    }
    case 'attr': {
      if (!el.hasAttribute(f.attr)) return null;
      const input = inputFor(f, el.getAttribute(f.attr));
      const wrap = fieldShell(f, input);
      bindInput(wrap, input, { get: () => el.getAttribute(f.attr), set: (v) => el.setAttribute(f.attr, v), el: el.closest('body') ? el : null, file });
      return wrap;
    }
    case 'custom': {
      const input = inputFor(f, f.get(el));
      const wrap = fieldShell(f, input);
      bindInput(wrap, input, { get: () => f.get(el), set: (v) => f.set(el, v), el, file });
      return wrap;
    }
    case 'multi': {
      const input = inputFor(f, f.get(S.pages));
      const wrap = fieldShell(f, input);
      bindInput(wrap, input, { get: () => f.get(S.pages), set: (v) => f.set(S.pages, v.trim()), validate: f.validate, files: true });
      return wrap;
    }
    case 'list': return listEditor(f, el, file);
    case 'chips': return chipsEditor(f, el, root, file);
    case 'opt': return optEditor(f, el, root, file);
    case 'cats': {
      const cur = new Set((el.getAttribute('data-cat') || '').split(/\s+/).filter(Boolean));
      const box = h('div', { class: 'cats' }, ...f.options.map((o) => h('label', {},
        h('input', { type: 'checkbox', checked: cur.has(o), onchange: (e) => {
          const now = new Set((el.getAttribute('data-cat') || '').split(/\s+/).filter(Boolean));
          if (e.target.checked) now.add(o); else now.delete(o);
          if (!now.size) { e.target.checked = true; toast('Kam se kam ek category toh do, warna filter me gum ho jayega 👻', 'meh'); return; }
          el.setAttribute('data-cat', f.options.filter((x) => now.has(x)).join(' '));
          changed(file);
        } }), o)));
      return h('div', { class: 'field' }, h('span', { class: 'field__label', text: f.label }), box);
    }
    case 'toggle': {
      return h('label', { class: 'toggle-line' }, h('input', { type: 'checkbox', checked: el.classList.contains(f.cls), onchange: (e) => {
        el.classList.toggle(f.cls, e.target.checked);
        if (!el.getAttribute('class')) el.removeAttribute('class');
        changed(file);
      } }), f.label);
    }
    default: return null;
  }
}

// ---------------------------------------------------------------- lists
function itemsOf(container, sel) {
  const s = sel.replace(/^:scope\s*>\s*/, '');
  return [...container.children].filter((c) => c.matches(s));
}
function labelOf(f, item) {
  for (const sub of f.fields) {
    const el = sub.type === 'multi' ? null : resolve(item, sub.sel);
    if (!el) continue;
    let v = '';
    if (sub.type === 'text') v = getLead(el);
    else if (sub.type === 'rich') v = (getRich(el) ?? el.textContent).replace(/\*\*|==/g, '');
    else if (sub.type === 'custom') v = sub.get(el);
    if (v && v.trim()) return v.trim();
  }
  return item.textContent.trim().slice(0, 60) || '(empty)';
}
function applyStagger(f, items) {
  if (!f.stagger) return;
  items.forEach((it, i) => setStagger(it, f.stagger === 'mod3' ? i % 3 : i));
}
function blankify(fields, item) {
  for (const sub of fields) {
    const el = sub.type === 'multi' ? null : resolve(item, sub.sel);
    if (!el) continue;
    const word = `New ${sub.label.toLowerCase()}`;
    if (sub.type === 'text') setLead(el, word);
    else if (sub.type === 'rich') setRich(el, word);
    else if (sub.type === 'list') itemsOf(el, sub.item).slice(1).forEach(removeUnit);
    else if (sub.type === 'chips') itemsOf(el, sub.item).slice(1).forEach(removeUnit);
  }
}

function listEditor(f, container, file, after) {
  const wrap = h('div', { class: 'list' });
  const render = (flashIdx) => {
    const items = itemsOf(container, f.item);
    wrap.replaceChildren(h('div', { class: 'list__head' }, h('b', { text: f.label }), h('span', { class: 'list__count', text: `${items.length} ${f.itemName || 'item'}${items.length === 1 ? '' : 's'}` })));
    items.forEach((item, i) => wrap.append(itemEditor(f, item, i, items, file, render, flashIdx === i, after)));
    if (!f.fixed) {
      wrap.append(h('button', { class: 'add-btn', type: 'button', onclick: () => {
        const last = items[items.length - 1];
        const clone = cloneAfter(last);
        blankify(f.fields, clone);
        applyStagger(f, itemsOf(container, f.item));
        changed(file, { snap: true });
        after?.();
        S.openItems.add(clone);
        render(items.length);
        toast(`➕ New ${f.itemName || 'item'} added. Ab grout bhar do 🧱`, 'good', 1800);
      } }, `➕ Add ${f.itemName || 'item'}`));
    }
  };
  render();
  return wrap;
}
S.openItems = new WeakSet();

function itemEditor(f, item, i, items, file, rerender, flash, after) {
  const open = S.openItems.has(item);
  const el = h('div', { class: `item${open ? ' open' : ''}${flash ? ' flash' : ''}`, draggable: f.fixed ? null : 'false' });
  const body = h('div', { class: 'item__body' });
  let built = false;
  const ensure = () => { if (!built) { body.append(...renderFields(f.fields, item, file)); built = true; } };
  if (open) ensure();
  const label = h('span', { class: 'item__label', text: labelOf(f, item), title: 'Click to edit' });
  const toggle = () => { ensure(); const o = el.classList.toggle('open'); if (o) { S.openItems.add(item); focusPreview(item); } else S.openItems.delete(item); };
  label.addEventListener('click', toggle);
  body.addEventListener('input', () => { label.textContent = labelOf(f, item); });

  const move = (to) => {
    const target = items[to];
    if (!target) return;
    moveUnit(item, target, to > i);
    applyStagger(f, itemsOf(item.parentNode, f.item));
    changed(file, { snap: true });
    after?.();
    rerender(to);
  };
  const tools = h('div', { class: 'item__tools' },
    h('button', { class: 'icon-btn', type: 'button', title: 'Move up', disabled: i === 0, onclick: () => move(i - 1) }, '↑'),
    h('button', { class: 'icon-btn', type: 'button', title: 'Move down', disabled: i === items.length - 1, onclick: () => move(i + 1) }, '↓'),
    f.fixed ? null : h('button', { class: 'icon-btn', type: 'button', title: 'Duplicate', onclick: () => {
      cloneAfter(item);
      applyStagger(f, itemsOf(item.parentNode, f.item));
      changed(file, { snap: true });
      after?.();
      rerender(i + 1);
      toast('⧉ Duplicate ban gaya. Ctrl+C Ctrl+V ka baap.', 'good', 1500);
    } }, '⧉'),
    f.fixed ? null : h('button', { class: 'icon-btn is-danger', type: 'button', title: 'Delete', onclick: async () => {
      if (items.length <= 1) { toast('Last wala hai bhai. Isko delete kiya toh naya kis ka clone karun? 🤷 Edit it instead.', 'meh', 3500); return; }
      if (item.querySelector('.bug')) { toast('🐞 Isme hidden bug hai. Delete kiya toh bug hunt toot jayega. Mana hai.', 'bad', 4000); return; }
      const [emoji, title, text] = pick(DELETE_LINES);
      const ok = await confirmModal({ emoji, title, text: `${text}\n\n“${labelOf(f, item).slice(0, 80)}”`, yes: 'Haan, uda do 💥', no: 'Nahi bhai, rehne do', danger: true });
      if (!ok) return;
      const parent = item.parentNode;
      removeUnit(item);
      applyStagger(f, itemsOf(parent, f.item));
      changed(file, { snap: true });
      after?.();
      rerender();
      toast('🗑️ Deleted. Galti se mistake?', 'meh', 4500, { label: '↶ Undo', fn: () => undoRedo('undo') });
    } }, '🗑'));

  const grip = h('span', { class: 'item__grip', title: 'Drag to reorder', text: '⠿' });
  el.append(h('div', { class: 'item__head' }, grip, h('span', { class: 'item__num', text: String(i + 1).padStart(2, '0') }), label, tools), body);

  // drag & drop with the grip
  grip.addEventListener('pointerdown', () => { el.draggable = true; });
  el.addEventListener('dragstart', (e) => { DRAG.item = item; DRAG.list = f; DRAG.items = items; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  el.addEventListener('dragend', () => { el.draggable = false; el.classList.remove('dragging'); });
  el.addEventListener('dragover', (e) => {
    if (DRAG.list !== f || DRAG.items !== items || DRAG.item === item) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const below = e.clientY > r.top + r.height / 2;
    el.classList.toggle('drop-after', below); el.classList.toggle('drop-before', !below);
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop-after', 'drop-before'));
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    const below = el.classList.contains('drop-after');
    el.classList.remove('drop-after', 'drop-before');
    if (DRAG.list !== f || DRAG.item === item) return;
    moveUnit(DRAG.item, item, below);
    const now = itemsOf(item.parentNode, f.item);
    applyStagger(f, now);
    changed(file, { snap: true });
    after?.();
    rerender(now.indexOf(DRAG.item));
    if (Math.random() < .5) toast('👌 Mast plan hai. Reordered.', 'wow', 1300);
  });
  return el;
}
const DRAG = {};

// ---------------------------------------------------------------- chips
function chipsEditor(f, container, root, file) {
  const wrap = h('div', { class: 'field' }, h('span', { class: 'field__label', text: f.label }));
  const box = h('div', { class: 'chips' });
  wrap.append(box);
  const mirror = () => {
    if (!f.mirror) return;
    const m = root.querySelector(f.mirror);
    if (m) m.replaceChildren(...[...container.childNodes].map((n) => n.cloneNode(true)));
  };
  const render = () => {
    const items = itemsOf(container, f.item);
    box.replaceChildren(...items.map((it) => {
      const input = h('input', { type: 'text', value: getLead(it), size: Math.max(2, getLead(it).length) });
      input.addEventListener('input', () => { input.size = Math.max(2, input.value.length); setLead(it, input.value); mirror(); changed(file); });
      input.addEventListener('focus', () => focusPreview(it));
      const chip = h('span', { class: 'chip', draggable: 'true' }, input,
        h('button', { type: 'button', title: 'Remove', onclick: () => {
          if (itemsOf(container, f.item).length <= 1) { toast('Ek toh rehne do 🥲 (I need one to copy from)', 'meh'); return; }
          removeUnit(it); mirror(); changed(file, { snap: true }); render();
        } }, '✕'));
      chip.addEventListener('dragstart', (e) => { DRAG.chip = it; DRAG.box = box; chip.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
      chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
      chip.addEventListener('dragover', (e) => { if (DRAG.box === box) e.preventDefault(); });
      chip.addEventListener('drop', (e) => {
        e.preventDefault();
        if (DRAG.box !== box || DRAG.chip === it) return;
        const r = chip.getBoundingClientRect();
        moveUnit(DRAG.chip, it, e.clientX > r.left + r.width / 2);
        mirror(); changed(file, { snap: true }); render();
      });
      return chip;
    }));
    const add = h('input', { class: 'chips__add', type: 'text', placeholder: '+ add & Enter' });
    add.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !add.value.trim()) return;
      e.preventDefault();
      const all = itemsOf(container, f.item);
      const clone = cloneAfter(all[all.length - 1]);
      setLead(clone, add.value.trim());
      mirror(); changed(file, { snap: true }); render();
      $('.chips__add', box)?.focus();
    });
    box.append(add);
  };
  render();
  return wrap;
}

// ---------------------------------------------------------------- optional blocks
function optEditor(f, el, root, file) {
  const wrap = h('div', { class: 'opt' });
  const render = () => {
    const cur = resolve(root, f.sel);
    if (!cur) {
      wrap.replaceChildren(h('button', { class: 'add-btn', type: 'button', onclick: () => {
        f.create(root); changed(file, { snap: true }); render();
      } }, `➕ Add ${f.label.toLowerCase()}`));
      return;
    }
    wrap.replaceChildren(
      h('div', { class: 'opt__head' }, h('span', { text: f.label }),
        h('button', { class: 'btn btn--sm', type: 'button', onclick: async () => {
          if (!(await confirmModal({ emoji: '✂️', title: `Remove ${f.label.toLowerCase()}?`, text: 'This block disappears from the card.', yes: 'Hata do', no: 'Rehne do', danger: true }))) return;
          removeUnit(cur); changed(file, { snap: true }); render();
        } }, 'Remove')),
      ...renderFields(f.fields, cur, file));
  };
  render();
  return wrap;
}

// ---------------------------------------------------------------- section order
function sectionLabel(el) {
  const unit = unitOf(el);
  const comment = unit.find((n) => n.nodeType === 8)?.data.trim();
  const idx = el.querySelector('.section-index')?.textContent.trim();
  const head = el.querySelector('h1, h2')?.textContent.trim();
  return { name: comment || el.getAttribute('aria-label') || head || el.className, sub: idx || head || '' };
}
function sectionsEditor(page) {
  const main = page.doc.querySelector('main');
  const wrap = h('div', { class: 'sec-list' });
  const autoNum = h('input', { type: 'checkbox', checked: localStorage.getItem('gc-renum') !== '0', onchange: (e) => localStorage.setItem('gc-renum', e.target.checked ? '1' : '0') });
  const renumber = () => {
    if (!autoNum.checked) return;
    let n = 0;
    for (const sec of main.children) {
      for (const lab of sec.querySelectorAll('.section-index')) {
        const m = lab.textContent.match(/^(\s*)(\d{2})(\s*\/[\s\S]*)$/);
        if (m) { n += 1; lab.textContent = `${m[1]}${String(n).padStart(2, '0')}${m[3]}`; }
      }
    }
  };
  const render = () => {
    const secs = [...main.children];
    wrap.replaceChildren(...secs.map((sec, i) => {
      const { name, sub } = sectionLabel(sec);
      const hasBug = !!sec.querySelector('.bug');
      const move = (to) => { moveUnit(sec, secs[to], to > i); renumber(); changed(page.file, { snap: true }); render(); };
      const row = h('div', { class: 'sec', draggable: 'true' },
        h('span', { class: 'item__grip', text: '⠿' }),
        h('span', { class: 'item__num', text: String(i + 1).padStart(2, '0') }),
        h('div', { class: 'sec__name' }, name, h('div', { class: 'sec__meta', text: `${sub}${hasBug ? '  ·  🐞 has a hidden bug' : ''}` })),
        h('button', { class: 'icon-btn', type: 'button', disabled: i === 0, onclick: () => move(i - 1) }, '↑'),
        h('button', { class: 'icon-btn', type: 'button', disabled: i === secs.length - 1, onclick: () => move(i + 1) }, '↓'),
        h('button', { class: 'icon-btn is-danger', type: 'button', title: 'Delete section', onclick: async () => {
          if (hasBug) { toast('🐞 Is section me hidden bug hai. Delete = bug hunt khatam. Mana hai.', 'bad', 4000); return; }
          if (!(await confirmModal({ emoji: '💣', title: 'Poora section uda dein?', text: `“${name}” and everything in it disappears from ${page.file}.`, yes: 'Haan, moye moye', no: 'Nahi!', danger: true }))) return;
          removeUnit(sec); renumber(); changed(page.file, { snap: true }); renderView();
          toast('Section gaya. Ctrl+Z se wapas aa sakta hai.', 'meh', 4500, { label: '↶ Undo', fn: () => undoRedo('undo') });
        } }, '🗑'));
      row.addEventListener('dragstart', () => { DRAG.sec = sec; row.style.opacity = '.4'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; });
      row.addEventListener('dragover', (e) => { if (DRAG.sec && DRAG.sec !== sec) e.preventDefault(); });
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!DRAG.sec || DRAG.sec === sec) return;
        const r = row.getBoundingClientRect();
        moveUnit(DRAG.sec, sec, e.clientY > r.top + r.height / 2);
        DRAG.sec = null; renumber(); changed(page.file, { snap: true }); render();
        toast('🫨 Control Uday, control! Sections reordered.', 'wow', 1800);
      });
      row.addEventListener('click', (e) => { if (!e.target.closest('button')) focusPreview(sec); });
      return row;
    }));
  };
  render();
  return h('div', { class: 'field' }, h('label', { class: 'toggle-line' }, autoNum, 'Auto-renumber “01 / …” labels when reordering'), wrap);
}

// ---------------------------------------------------------------- site-wide
function renderSite(panel) {
  panel.append(pageHead(`${SITE.emoji} ${SITE.title}`, SITE.meme));
  for (const card of SITE.cards) {
    panel.append(cardShell(card, () => {
      if (card.type === 'footer') return [footerEditor()];
      if (card.type === 'replace') return [replaceEditor()];
      if (card.type === 'guard') return [guardEditor()];
      return renderFields(card.fields, document, null);
    }));
  }
}
function footerEditor() {
  const files = ['index.html', 'about.html', 'skills.html', 'contact.html'].filter((f) => S.pages[f]?.doc.querySelector('.footer-links'));
  const master = S.pages[files[0]].doc.querySelector('.footer-links');
  const mirror = () => {
    for (const f of files.slice(1)) {
      const ul = S.pages[f].doc.querySelector('.footer-links');
      ul.replaceChildren(...[...master.childNodes].map((n) => ul.ownerDocument.importNode(n, true)));
    }
    changed(files);
  };
  // Make every edit inside the list also copy to the other pages.
  const f = { type: 'list', label: 'Links (same on every page)', item: 'li', itemName: 'link',
    fields: [{ type: 'text', label: 'Text', sel: 'a' }, { type: 'attr', label: 'Link', sel: 'a', attr: 'href' }] };
  const el = listEditor(f, master, files[0], mirror);
  el.addEventListener('input', () => setTimeout(mirror));
  return h('div', {}, h('div', { class: 'note', text: `Edits here are copied to ${files.join(', ')}.` }), el);
}

const REPLACE_ATTRS = ['content', 'aria-label', 'alt', 'title', 'data-title', 'data-copy', 'placeholder'];
function walkReplace(doc, find, repl, opts, apply) {
  let n = 0;
  const flags = opts.caseSensitive ? 'g' : 'gi';
  const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  const visit = (root) => {
    const tw = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node = root;
    while (node) {
      if (node.nodeType === 3 && !['script', 'style'].includes(node.parentNode?.localName)) {
        const m = node.data.match(re); if (m) { n += m.length; if (apply) node.data = node.data.replace(re, repl); }
      } else if (node.nodeType === 1) {
        for (const a of [...REPLACE_ATTRS, ...(opts.links ? ['href'] : [])]) {
          const v = node.getAttribute(a);
          if (v == null) continue;
          const m = v.match(re); if (m) { n += m.length; if (apply) node.setAttribute(a, v.replace(re, repl)); }
        }
      }
      node = tw.nextNode();
    }
  };
  visit(doc.head); visit(doc.body);
  return n;
}
function replaceEditor() {
  const find = h('input', { type: 'text', placeholder: 'Find… (e.g. old job title)' });
  const repl = h('input', { type: 'text', placeholder: 'Replace with…' });
  const cs = h('input', { type: 'checkbox' });
  const links = h('input', { type: 'checkbox' });
  const out = h('div', { class: 'note', text: 'Searches visible text, titles, descriptions and alt text on every page.' });
  const count = () => {
    if (!find.value) { out.textContent = 'Type something to find.'; return null; }
    const opts = { caseSensitive: cs.checked, links: links.checked };
    const per = SITE_PAGE_FILES.map((f) => [f, walkReplace(S.pages[f].doc, find.value, '', opts, false)]).filter(([, n]) => n);
    out.textContent = per.length ? `Kitne aadmi the? ${per.map(([f, n]) => `${f} ×${n}`).join(' · ')}` : 'Kuch nahi mila. Mewing in silence 🤫';
    return per;
  };
  find.addEventListener('input', count); cs.addEventListener('change', count); links.addEventListener('change', count);
  const go = h('button', { class: 'btn btn--yellow', type: 'button', onclick: async () => {
    const per = count();
    if (!per || !per.length) return;
    const total = per.reduce((a, [, n]) => a + n, 0);
    if (!(await confirmModal({ emoji: '🔁', title: `Replace ${total} match${total > 1 ? 'es' : ''}?`, text: `“${find.value}” → “${repl.value}” on ${per.map(([f]) => f).join(', ')}. You can undo before saving.`, yes: 'Sab badal do', no: 'Ruko' }))) return;
    const opts = { caseSensitive: cs.checked, links: links.checked };
    per.forEach(([f]) => walkReplace(S.pages[f].doc, find.value, repl.value, opts, true));
    changed(per.map(([f]) => f), { snap: true });
    count();
    toast(`🍟 Fanum tax collected: ${total} replaced.`, 'good');
  } }, '🔁 Replace everywhere');
  return h('div', { class: 'field' },
    h('div', { class: 'grid2' }, find, repl),
    h('label', { class: 'toggle-line' }, cs, 'Match case'),
    h('label', { class: 'toggle-line' }, links, 'Also inside link addresses (href)'),
    out, go);
}
function bannedHits() {
  const hits = [];
  for (const p of Object.values(S.pages)) {
    const textOnly = p.cache.replace(/<script[\s\S]*?<\/script>/g, '');
    for (const w of S.banned) {
      const re = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      const m = textOnly.match(re);
      if (m) hits.push({ file: p.file, word: w, n: m.length });
    }
  }
  return hits;
}
function guardEditor() {
  const hits = bannedHits();
  return h('div', { class: 'field' },
    h('div', { class: 'note' }, S.banned.length
      ? `Watching ${S.banned.length} banned project name${S.banned.length > 1 ? 's' : ''} from admin/banned-words.local.txt (git-ignored, never deployed).`
      : 'No list yet. Put one project name per line in admin/banned-words.local.txt (it is git-ignored) and restart. Then every save is checked.'),
    h('div', { class: `note${hits.length ? ' warn' : ''}`, text: hits.length ? `🚨 Found: ${hits.map((x) => `“${x.word}” in ${x.file}`).join(', ')}` : '✅ Clean. Koi project ka naam nahi mila.' }));
}

// ---------------------------------------------------------------- assets
function renderAssets(panel) {
  panel.append(pageHead('🖼️ CV & images', 'CV mangoge, CV denge. Uploads replace the file and keep its name.'));
  const grid = h('div', { class: 'assets' });
  for (const a of S.assets) {
    const url = `${a.url || `/${a.name}`}?t=${a.version || Math.round(a.mtime)}`;
    const thumb = h('div', { class: 'asset__thumb' });
    if (a.kind === 'pdf') thumb.textContent = '📄'; else thumb.style.backgroundImage = `url("${url}")`;
    const file = h('input', { type: 'file', accept: a.kind === 'pdf' ? 'application/pdf' : a.kind === 'png' ? 'image/png' : '.ico,image/x-icon', hidden: true });
    const drop = h('div', { class: 'drop', role: 'button', tabindex: '0', text: '⬆️ Drop or click to replace' });
    const upload = async (f) => {
      if (!f) return;
      if (!(await confirmModal({ emoji: a.kind === 'pdf' ? '📄' : '🖼️', title: `Replace ${a.label}?`, text: `${f.name} (${(f.size / 1024).toFixed(0)} KB) replaces ${a.name}. ${S.mode === 'hosted' ? 'This commits it to GitHub and goes live after the deploy. The old one stays in git history.' : 'The old one goes to admin/.backups.'}`, yes: 'Replace karo', no: 'Cancel' }))) return;
      drop.textContent = 'Uploading… thoda sabar 🐢';
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(f); });
      const { ok, data } = await api('/api/asset', { method: 'POST', body: JSON.stringify({ name: a.name, data: b64 }) });
      if (!ok) { toast(`💀 ${data.error || 'Upload failed'}`, 'bad', 5000); drop.textContent = '⬆️ Drop or click to replace'; return; }
      S.assets = data.assets; S.git = data.git;
      if (a.name === 'og-image.png') bumpOgVersion();
      confetti(); farmAura(3);
      toast(a.kind === 'pdf' ? '📄 CV replaced. Glow up ✨' : '🖼️ Image replaced. Ye toh bada toing hai.', 'good', 4000);
      renderView(); renderNavDots();
    };
    file.addEventListener('change', () => upload(file.files[0]));
    drop.addEventListener('click', () => file.click());
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter') file.click(); });
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload(e.dataTransfer.files[0]); });
    grid.append(h('div', { class: 'asset' }, thumb, h('b', { text: a.label }), h('div', { class: 'asset__name', text: a.name }),
      h('div', { class: 'asset__meta', text: `${(a.size / 1024).toFixed(0)} KB · ${new Date(a.mtime).toLocaleString()}` }),
      h('a', { href: url, target: '_blank', rel: 'noopener', class: 'asset__meta' }, 'Open current ↗'), drop, file));
  }
  panel.append(grid);
}
function bumpOgVersion() {
  const touched = [];
  for (const f of SITE_PAGE_FILES) {
    for (const m of S.pages[f].doc.querySelectorAll('meta[content*="og-image.png"]')) {
      const v = m.getAttribute('content');
      const nv = /\?v=\d+/.test(v) ? v.replace(/\?v=(\d+)/, (_, n) => `?v=${Number(n) + 1}`) : `${v}?v=2`;
      m.setAttribute('content', nv);
      touched.push(f);
    }
  }
  if (touched.length) {
    changed([...new Set(touched)], { snap: true });
    toast('🔗 Bumped the ?v= on the share image so WhatsApp/LinkedIn refresh it. Now Save.', 'meh', 5000);
  }
}

// ---------------------------------------------------------------- ship
async function renderShip(panel) {
  if (S.mode === 'hosted') return renderDeploys(panel);
  panel.append(pageHead('🚀 Ship it', 'Save puts changes in the files. Ship pushes them to GitHub, then Vercel puts them live.'));
  const box = h('div', { class: 'card open' }, h('div', { class: 'card__body ship-box' }, h('div', { text: 'Git se pooch raha hoon… 🕵️' })));
  panel.append(box);
  const r = await api('/api/git');
  S.git = r.data; renderNavDots();
  const d = await api('/api/diff');
  const body = $('.card__body', box);
  const unsaved = Object.values(S.pages).filter((p) => p.dirty).map((p) => p.file);
  const nothing = !S.git.changed?.length && !S.git.ahead;
  const msg = h('input', { type: 'text', value: suggestMessage() });
  body.replaceChildren(...[
    h('div', { class: 'grid2' },
      h('div', {}, h('b', { text: 'Branch: ' }), h('code', { text: S.git.branch || '?' })),
      h('div', {}, h('b', { text: 'Last commit: ' }), h('span', { text: S.git.last || '–' }))),
    unsaved.length ? h('div', { class: 'note warn', text: `🫣 Unsaved in the dashboard: ${unsaved.join(', ')}. Grout bhar do (save) first, then ship.` }) : null,
    S.git.branch && S.git.branch !== 'main' ? h('div', { class: 'note warn', text: `You are on “${S.git.branch}”. Ship only pushes from main.` }) : null,
    h('div', { class: 'field' }, h('span', { class: 'field__label', text: 'Files that will go live' }),
      h('div', { class: 'ship-files', text: nothing ? 'Khali haath. Kuch save karo pehle 🫙' : (d.data.stat || S.git.changed.join('\n')) + (S.git.ahead ? `\n+ ${S.git.ahead} saved commit(s) not pushed yet` : '') })),
    h('div', { class: 'field' }, h('label', { text: 'Commit message' }), msg),
    h('button', { class: 'btn btn--pink big-ship', type: 'button', disabled: Boolean(nothing || unsaved.length || (S.git.branch && S.git.branch !== 'main')), onclick: () => ship(msg.value) }, '🚀 Ship it live'),
    h('div', { class: 'note', text: 'Only site content files are committed (HTML pages, CV, images). The admin tool itself is never deployed.' })].filter(Boolean));
}
function suggestFrom(files) {
  const names = files.map((f) => f.replace(/\.html$/, '').replace(/^index$/, 'home'));
  return `Update ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''} content`;
}
async function renderDeploys(panel) {
  panel.append(pageHead('📡 Deploys', 'Hosted mode: every save is a commit on main, and Vercel deploys it.'));
  const box = h('div', { class: 'card open' }, h('div', { class: 'card__body ship-box' }, h('div', { text: 'GitHub se pooch raha hoon… 🕵️' })));
  panel.append(box);
  const body = $('.card__body', box);
  const load = async () => {
    const r = await api('/api/git');
    if (!r.ok) { body.replaceChildren(h('div', { class: 'note warn', text: r.data.error || 'Could not reach GitHub.' })); return; }
    const badge = { success: '✅ live', pending: '⏳ deploying', failure: '❌ failed', error: '❌ error', none: '–', unknown: '?' };
    body.replaceChildren(
      h('div', { class: 'note', text: 'Ship button? Not needed here: saving already commits. Picture abhi baaki hai only until Vercel finishes (~1 min).' }),
      h('div', { class: 'deploys' }, ...r.data.commits.map((c) => h('a', { class: 'deploy', href: c.url, target: '_blank', rel: 'noopener' },
        h('code', { text: c.sha }), h('span', { class: 'deploy__title', text: c.title }),
        h('span', { class: 'deploy__date', text: new Date(c.date).toLocaleString() }),
        h('span', { class: `deploy__state is-${c.deploy}`, text: badge[c.deploy] || c.deploy })))),
      h('div', { class: 'top__actions' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: load }, '🔄 Refresh'),
        h('a', { class: 'btn btn--mint', href: S.siteOrigin, target: '_blank', rel: 'noopener' }, 'Open live site ↗')));
  };
  await load();
}
function suggestMessage() {
  const files = S.git.changed || [];
  if (!files.length) return 'Update portfolio content';
  const names = files.map((f) => f.replace('.html', '').replace('index', 'home'));
  return `Update ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''} content`;
}
async function ship(message) {
  const ok = await confirmModal({ emoji: '🚀', title: 'Doodh mangoge, doodh denge. Deploy mangoge…', text: 'This commits the changed files and pushes to main. Vercel deploys it live in about a minute. Pakka?', yes: 'Deploy denge 🚀', no: 'Abhi nahi' });
  if (!ok) return;
  const modal = $('#modal');
  modal.replaceChildren(h('div', { class: 'modal__body' }, h('div', { class: 'huss-run' }, h('span', { text: 'Huss' }), h('span', { text: 'huss' }), h('span', { text: 'huss…' })), h('div', { class: 'huss-track' }, h('i', { text: '🏃' })), h('p', { text: 'Pushing to GitHub while everybody else is out partying.' })));
  modal.showModal();
  const r = await api('/api/ship', { method: 'POST', body: JSON.stringify({ message }) });
  modal.close();
  if (!r.ok) { toast(`😤 Ye bik gayi hai gormint! ${r.data.error || 'Ship failed'}`, 'bad', 9000); renderView(); return; }
  S.git = r.data.git;
  confetti(200); farmAura(10);
  await infoModal({ emoji: '🥁', title: 'Tung tung tung SHIPPED!', text: 'Pushed to main. Vercel is cooking, so give it about a minute, then check the live site.', link: 'https://suleman-qa-portfolio.vercel.app' });
  renderView(); renderNavDots();
}

// ---------------------------------------------------------------- save
async function save() {
  flushSnap();
  const dirty = Object.values(S.pages).filter((p) => p.dirty && p.ok);
  if (!dirty.length) { toast('Save karne ko kuch nahi. Very demure, very mindful 🧘', 'meh'); return; }
  const hits = bannedHits().filter((x) => dirty.some((p) => p.file === x.file));
  if (hits.length) {
    const go = await confirmModal({ emoji: '🚨', title: 'Bhai kya kar raha hai tu?', text: `A project name is on the site:\n${hits.map((x) => `• “${x.word}” in ${x.file}`).join('\n')}\n\nThe rule is: describe products by what they do, never by name.`, yes: 'Save anyway', no: 'Theek karta hoon', danger: true });
    if (!go) return;
  }
  let message = '';
  if (S.mode === 'hosted') {
    const answer = await confirmModal({
      emoji: '🤝', title: 'Ek baar jo maine commitment kar di…',
      text: `…uske baad main khud ki bhi nahi sunta. This commits ${dirty.map((p) => p.file).join(', ')} to GitHub and the live site updates in about a minute.`,
      yes: 'Commit & go live 🚀', no: 'Ruko zara', input: { label: 'Commit message', value: suggestFrom(dirty.map((p) => p.file)) },
    });
    if (answer === false) return;
    message = answer;
  }
  S.saving = true;
  updateStatus('saving');
  const r = await api('/api/save', { method: 'POST', body: JSON.stringify({ message, changes: dirty.map((p) => ({ file: p.file, text: p.cache, baseSha: p.sha })) }) });
  S.saving = false;
  if (r.status === 409) { updateStatus('error'); return conflict(r.data.conflicts); }
  if (!r.ok) { updateStatus('error'); toast(`💀 We're cooked: ${r.data.error || 'save failed'}`, 'bad', 6000); return; }
  for (const p of dirty) p.markSaved(r.data.saved[p.file]);
  S.git = r.data.git;
  updateStatus();
  renderNavDots();
  renderView();
  confetti();
  farmAura(dirty.length * 2 + 1);
  const [emoji, line] = pick(SAVED_LINES);
  if (S.mode === 'hosted') toast(`${emoji} ${line} Live in ~1 min.`, 'good', 5000, { label: '📡 Deploys', fn: () => go('ship') });
  else toast(`${emoji} ${line}`, 'good', 3500, { label: '🚀 Ship it', fn: () => go('ship') });
  milestone();
}
async function conflict(files) {
  const keep = await confirmModal({
    emoji: '🍳', title: 'Rasode mein kaun tha?!',
    text: `${files.join(', ')} changed ${S.mode === 'hosted' ? 'on GitHub' : 'on disk'} after I loaded it. I did NOT save, so nothing got overwritten.\n\nReload = take the newer version (you lose your unsaved edits on those pages).\nKeep mine = your next save overwrites it.`,
    yes: '🔄 Reload newer version', no: '✋ Keep mine',
  });
  const r = await api('/api/state');
  for (const f of files) {
    const p = S.pages[f];
    if (keep) { p.load(r.data.pages[f].text, r.data.pages[f].sha); }
    else { p.baseText = r.data.pages[f].text; p.sha = r.data.pages[f].sha; p.refresh(); }
  }
  S.undo = S.undo.map((e) => e.filter((f) => !files.includes(f))).filter((e) => e.length);
  renderView(); refreshPreview(); updateStatus(); renderNavDots();
  toast(keep ? 'Disk version loaded. Fresh start 🌱' : 'Kept your edits. Save again when ready.', 'meh');
}
// When you come back to the tab, pick up edits made elsewhere (never overwrite yours).
async function syncFromDisk() {
  if ($('#app').hidden || S.saving) return;
  const r = await api('/api/state').catch(() => null);
  if (!r?.ok) return;
  S.assets = r.data.assets; S.banned = r.data.banned || []; S.git = r.data.git;
  const reloaded = []; const clashes = [];
  for (const [f, d] of Object.entries(r.data.pages)) {
    const p = S.pages[f];
    if (d.sha === p.sha) continue;
    if (!p.dirty) { p.load(d.text, d.sha); reloaded.push(f); } else clashes.push(f);
  }
  if (reloaded.length) {
    S.undo = S.undo.map((e) => e.filter((f) => !reloaded.includes(f))).filter((e) => e.length);
    renderView(); refreshPreview();
    toast(`🔄 ${reloaded.join(', ')} changed ${S.mode === 'hosted' ? 'on GitHub' : 'on disk'}. Loaded the fresh copy (you had no edits there).`, 'meh', 4000);
  }
  if (clashes.length) toast(`🍳 ${clashes.join(', ')} changed on disk AND here. Saving will ask what to do.`, 'bad', 6000);
  renderNavDots();
}
window.addEventListener('focus', syncFromDisk);

// ---------------------------------------------------------------- preview
const frame = $('#frame');
let frameScroll = 0;
let pendingFocus = null;
function refreshPreview(jumpTop) {
  if ($('.work').classList.contains('no-preview')) return;
  const page = S.pages[previewFile()];
  if (!page) return;
  try { frameScroll = jumpTop ? 0 : frame.contentWindow?.scrollY || 0; } catch { frameScroll = 0; }
  const inject = `<base href="${S.siteOrigin}/"><style>${S.anims ? '' : '.reveal{opacity:1!important;transform:none!important;transition:none!important}'}[data-gc-flash]{outline:3px dashed #ff5d8f!important;outline-offset:5px;border-radius:6px}</style>`
    + `<script>(function(){addEventListener('message',function(e){var d=e.data;if(!d||d.gc!=='focus')return;var el=document.body;for(var i=0;i<d.path.length&&el;i++)el=el.children[d.path[i]];if(!el)return;document.querySelectorAll('[data-gc-flash]').forEach(function(n){n.removeAttribute('data-gc-flash')});el.setAttribute('data-gc-flash','');el.scrollIntoView({block:'center',behavior:'smooth'});clearTimeout(window.__gc);window.__gc=setTimeout(function(){el.removeAttribute('data-gc-flash')},1600)});document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a');if(!a)return;e.preventDefault();parent.postMessage({gc:'nav',href:a.getAttribute('href')||''},location.origin==='null'?'*':location.origin)},true);document.addEventListener('submit',function(e){e.preventDefault()},true)})();</script>`;
  $('#frameLoading').classList.add('on');
  frame.srcdoc = page.cache.replace('<head>', `<head>${inject}`);
}
frame.addEventListener('load', () => {
  $('#frameLoading').classList.remove('on');
  try { frame.contentWindow.scrollTo(0, frameScroll); } catch { /* ignore */ }
  if (pendingFocus) { const p = pendingFocus; pendingFocus = null; setTimeout(() => frame.contentWindow.postMessage({ gc: 'focus', path: p }, '*'), 120); }
});
function focusPreview(el) {
  const path = pathOf(el);
  if (!path) return;
  const def = PAGES.find((p) => S.pages[p.file]?.doc === el.ownerDocument);
  if (def && def.file !== previewFile()) return;
  frame.contentWindow?.postMessage({ gc: 'focus', path }, '*');
}
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.data?.gc !== 'nav') return;
  const href = e.data.href.replace(/^\//, '').split('#')[0] || 'index.html';
  const target = PAGES.find((p) => p.file === href || p.file === `${href}.html`);
  if (target) { go(target.id); toast(`${target.emoji} Switched to ${target.title}`, 'wow', 1200); }
  else toast('Preview me bahar mat jao, kaam karo 😤 (links are off in preview)', 'meh', 2000);
});
$('#previewBtn').addEventListener('click', (e) => {
  const work = $('.work');
  const off = work.classList.toggle('no-preview');
  work.id = 'work';
  e.currentTarget.setAttribute('aria-pressed', String(!off));
  if (!off) refreshPreview();
});
for (const b of document.querySelectorAll('[data-device]')) {
  b.addEventListener('click', () => {
    S.device = b.dataset.device;
    document.querySelectorAll('[data-device]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#stage').classList.toggle('mobile', S.device === 'mobile');
  });
}
$('#animToggle').addEventListener('change', (e) => { S.anims = e.target.checked; refreshPreview(); });

// ---------------------------------------------------------------- modal & toasts
function confirmModal({ emoji, title, text, yes, no, danger, input }) {
  return new Promise((resolve) => {
    const m = $('#modal');
    const field = input ? h('input', { type: 'text', class: 'modal__input', value: input.value || '', 'aria-label': input.label }) : null;
    const done = (v) => { m.onclose = null; m.close(); resolve(v && field ? (field.value.trim() || input.value) : v); };
    m.replaceChildren(
      h('div', { class: 'modal__body' }, h('div', { class: 'modal__emoji', text: emoji }), h('h2', { text: title }),
        ...String(text).split('\n\n').map((t) => h('p', { style: 'white-space:pre-line', text: t })),
        field ? h('label', { class: 'field' }, h('span', { class: 'field__label', text: input.label }), field) : null),
      h('div', { class: 'modal__actions' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => done(false) }, no),
        h('button', { class: `btn ${danger ? 'btn--danger' : 'btn--yellow'}`, type: 'button', onclick: () => done(true) }, yes)));
    m.onclose = () => resolve(false);
    m.showModal();
    (field || $('.btn--ghost', m)).focus();
  });
}
function infoModal({ emoji, title, text, link }) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.replaceChildren(
      h('div', { class: 'modal__body' }, h('div', { class: 'modal__emoji', text: emoji }), h('h2', { text: title }), h('p', { text }),
        link ? h('a', { href: link, target: '_blank', rel: 'noopener', class: 'btn btn--mint' }, 'Open live site ↗') : null),
      h('div', { class: 'modal__actions' }, h('button', { class: 'btn btn--yellow', type: 'button', onclick: () => m.close() }, 'Theek hai boss 🤝')));
    m.onclose = () => resolve();
    m.showModal();
  });
}
function toast(text, kind = '', ms = 2600, action) {
  const t = h('div', { class: `toast ${kind}` }, h('span', { text }));
  if (action) t.append(h('button', { type: 'button', onclick: () => { action.fn(); t.remove(); } }, action.label));
  $('#toasts').append(t);
  const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
  setTimeout(kill, ms);
  t.addEventListener('click', (e) => { if (!e.target.closest('button')) kill(); });
  const all = $('#toasts').children;
  if (all.length > 4) all[0].remove();
}

// ---------------------------------------------------------------- fun: greetings, milestones, idle
function greet() {
  const hr = new Date().getHours();
  if (hr >= 0 && hr < 5) setTimeout(() => toast('🌙 Raat ke ' + (hr || 12) + ' baje portfolio edit? Delulu ya dedicated?', 'wow', 4500), 1800);
  else if (S.mode === 'hosted') setTimeout(() => toast('📡 Hosted mode: every save is a commit and goes live. Lock in 🔒', 'meh', 5000), 1800);
}
let saves = 0;
function milestone() {
  saves += 1;
  if (saves === 3) setTimeout(() => toast('🔥 Bahut hard, bahut hard. 3 saves in one sitting.', 'wow', 3500), 1200);
  if (saves === 10) setTimeout(() => toast('🍩 Stop glazing your own portfolio… jk, keep going.', 'wow', 3500), 1200);
}
let idleTimer = null;
function resetIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!$('#app').hidden) toast('🤫 Itna sannata kyun hai bhai?', 'meh', 4000); }, 3 * 60 * 1000);
}
['keydown', 'pointerdown'].forEach((ev) => document.addEventListener(ev, resetIdle, { passive: true }));
resetIdle();

// ---------------------------------------------------------------- fun: aura, confetti, brainrot
function farmAura(n) {
  const before = S.aura;
  S.aura += n;
  localStorage.setItem('gc-aura', S.aura);
  $('#auraNum').textContent = S.aura.toLocaleString();
  const a = $('#aura'); a.classList.remove('bump'); void a.offsetWidth; a.classList.add('bump');
  const crossed67 = Math.floor(before / 67) < Math.floor(S.aura / 67) || String(S.aura).includes('67');
  if (crossed67) setTimeout(() => toast('🤷‍♂️ SIX… SEVEN… 🤷‍♀️ (aura milestone)', 'wow', 3500), 700);
  if (S.aura >= 1000 && before < 1000) setTimeout(() => toast('🧸 1000 aura. Rare Labubu unlocked.', 'wow', 4000), 1200);
}
function confetti(count = 120) {
  const c = $('#confetti');
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const bits = ['🧱', '🎉', '✨', '🥁', '😎', '🛶', '🗿'];
  const ps = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35, vx: (Math.random() - .5) * 18, vy: -Math.random() * 16 - 4,
    r: Math.random() * 6.28, vr: (Math.random() - .5) * .3, s: 14 + Math.random() * 16,
    e: Math.random() < .35 ? pick(bits) : null, col: pick(['#ffd23f', '#ff5d8f', '#3ddc97', '#5b8cff', '#b69cff', '#ff9f43']),
  }));
  let frameN = 0;
  const tick = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.x += p.vx; p.y += p.vy; p.vy += .5; p.vx *= .99; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      if (p.e) { ctx.font = `${p.s}px serif`; ctx.fillText(p.e, -p.s / 2, p.s / 2); } else { ctx.fillStyle = p.col; ctx.fillRect(-p.s / 3, -p.s / 6, p.s / 1.5, p.s / 3); }
      ctx.restore();
    }
    if (++frameN < 140) requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
  };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) tick();
}
const BRAINROT = ['Tung Tung Tung Sahur 🥁', 'Tralalero Tralala 🦈', 'Bombardiro Crocodilo 🐊✈️', 'Ballerina Cappuccina ☕🩰', 'Brr Brr Patapim 🌳', 'Chimpanzini Bananini 🍌', 'Lirili Larila 🐘🌵', 'Glazing 🍩', 'Delulu is the solulu 🫠', 'Fanum tax 🍟', 'Mogambo khush hua 😈', 'Bhai bhai bhai 🎶', 'Utha le re baba 🙏', 'Labubu 🧸', 'Clanker 🤖', 'Mewing 🤫', 'Lock in 🔒'];
let brainrotTimer = null;
function toggleBrainrot(force) {
  const on = document.body.classList.toggle('brainrot', force);
  $('#brainrotBtn').textContent = on ? '🧠 Brainrot: ON (click to heal)' : '🧠 Brainrot mode';
  clearInterval(brainrotTimer);
  const layer = $('#brainrotLayer');
  if (!on) { layer.replaceChildren(); return; }
  toast('🥁 TUNG TUNG TUNG SAHUR. Brainrot mode activated. Saves still work, relax.', 'wow', 3000);
  const spawn = () => {
    const s = h('span', { text: pick(BRAINROT) });
    s.style.left = `${Math.random() * 85}vw`; s.style.top = '100vh';
    s.style.animationDuration = `${7 + Math.random() * 6}s`;
    layer.append(s);
    setTimeout(() => s.remove(), 14000);
  };
  spawn(); brainrotTimer = setInterval(spawn, 1300);
}
$('#brainrotBtn').addEventListener('click', () => toggleBrainrot());
let typed = '';

// ---------------------------------------------------------------- keys & wiring
$('#saveBtn').addEventListener('click', save);
$('#shipBtn').addEventListener('click', () => go('ship'));
$('#undoBtn').addEventListener('click', () => undoRedo('undo'));
$('#redoBtn').addEventListener('click', () => undoRedo('redo'));
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const inField = e.target.closest('input, textarea');
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  if (mod && !inField && e.key.toLowerCase() === 'z') { e.preventDefault(); undoRedo(e.shiftKey ? 'redo' : 'undo'); return; }
  if (mod && !inField && e.key.toLowerCase() === 'y') { e.preventDefault(); undoRedo('redo'); return; }
  if (e.altKey && /^[1-9]$/.test(e.key)) {
    const v = VIEWS.filter((x) => !x.sep)[Number(e.key) - 1];
    if (v) { e.preventDefault(); go(v.id); }
    return;
  }
  if (!inField && e.key.length === 1) {
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'tung') toggleBrainrot(true);
  }
});
let tipI = Math.floor(Math.random() * TIPS.length);
const tipEl = $('#tip');
const rotateTip = () => { tipEl.style.opacity = 0; setTimeout(() => { tipEl.textContent = TIPS[tipI++ % TIPS.length]; tipEl.style.opacity = 1; }, 300); };
rotateTip(); setInterval(rotateTip, 7000);

// go!
boot().catch((err) => { if (err.message !== 'login') { console.error(err); toast(`💀 ${err.message}`, 'bad', 8000); } });
