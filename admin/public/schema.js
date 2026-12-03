// The content map: every editable thing on the site, where it lives in the HTML,
// and how to read and write it. Selectors are relative to each card's root.

import { getLead, setLead } from './engine.js';

// ---------- field builders ----------
const text = (label, sel, o = {}) => ({ type: 'text', label, sel, ...o });
const rich = (label, sel, o = {}) => ({ type: 'rich', label, sel, ...o });
const attr = (label, sel, name, o = {}) => ({ type: 'attr', label, sel, attr: name, ...o });
const custom = (label, sel, get, set, o = {}) => ({ type: 'custom', label, sel, get, set, ...o });
const list = (label, sel, item, fields, o = {}) => ({ type: 'list', label, sel, item, fields, ...o });
const chips = (label, sel, item, o = {}) => ({ type: 'chips', label, sel, item, ...o });
const opt = (label, sel, create, fields) => ({ type: 'opt', label, sel, create, fields });

const sectionOf = (id) => (doc) => doc.getElementById(id)?.closest('section');

// Insert a block of markup inside `root`, indented like its first element child.
function insertBlock(root, html, before) {
  const doc = root.ownerDocument;
  const first = root.firstElementChild;
  const ws = first && first.previousSibling && first.previousSibling.nodeType === 3 ? first.previousSibling.data : '\n';
  const tpl = doc.createElement('template');
  tpl.innerHTML = html.replace(/\n/g, ws);
  const ref = before ? root.querySelector(before) : null;
  const block = tpl.content.firstElementChild;
  if (ref) {
    // …block, newline+indent, then the element it goes before
    root.insertBefore(block, ref);
    root.insertBefore(doc.createTextNode(ws), ref);
  } else {
    // append after the last element, before the closing indentation
    const anchor = root.lastChild && root.lastChild.nodeType === 3 && !root.lastChild.data.trim() ? root.lastChild : null;
    root.insertBefore(doc.createTextNode(ws), anchor);
    root.insertBefore(block, anchor);
  }
}

// ---------- reusable blocks ----------
const sectionHead = (opts = {}) => [
  text('Section label', '.section-index', { hint: 'Like “02 / What I do”. Auto-renumbers when you reorder sections.' }),
  rich('Heading', '.section-head h2'),
  ...(opts.noIntro ? [] : [text('Intro line', '.section-head > p', { multiline: true })]),
];
const cta = () => [
  rich('Heading', 'h2'),
  text('Text', '.cta p', { multiline: true }),
  text('Button text', 'a.btn > span'),
  attr('Button link', 'a.btn', 'href'),
];
const pageHero = () => ({
  title: 'Page hero', emoji: '🦸', meme: 'Main apni favourite hoon 💅', root: '.page-hero',
  fields: [text('Eyebrow', '.eyebrow'), rich('Headline', 'h1', { hint: 'Wrap words in ==double equals== for the yellow highlight.' }), rich('Intro', '.lede', { multiline: true })],
});
const metaCard = () => ({
  title: 'Search & share preview', emoji: '🔎', meme: 'What Google and WhatsApp see. It is giving first impression.', root: 'head',
  fields: [
    text('Browser tab title', 'title'),
    attr('Search description', 'meta[name="description"]', 'content', { multiline: true }),
    attr('Share title', 'meta[property="og:title"]', 'content'),
    attr('Share description', 'meta[property="og:description"]', 'content', { multiline: true }),
    attr('Share image alt text', 'meta[property="og:image:alt"]', 'content'),
  ],
});
const sectionsCard = () => ({ title: 'Section order', emoji: '🛶', meme: 'Picture abhi baaki hai: arrange the scenes 🎬', type: 'sections', root: 'main' });

// text of a runner item after the bold area label
const tailText = {
  get: (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(),
  set: (el, v) => {
    [...el.childNodes].filter((n) => n.nodeType === 3).forEach((n) => n.remove());
    el.appendChild(el.ownerDocument.createTextNode(` ${v}`));
  },
};

export const SKILL_CATS = ['manual', 'automation', 'api', 'ai', 'process', 'tools'];

// ---------- pages ----------
export const PAGES = [
  {
    id: 'home', file: 'index.html', title: 'Home', emoji: '🏠', meme: 'Pehla impression, aakhri impression.',
    cards: [
      {
        title: 'Hero', emoji: '🦸', meme: 'Main character energy. Make it hit.', root: '.hero',
        fields: [
          text('Status pill', '.status-pill', { hint: 'The little line with the pulsing dot.' }),
          list('Headline lines', '#hero-title', 'span.line', [rich('Line', ':scope > span', { hint: '==word== gets the highlight.' })], { itemName: 'line' }),
          text('Role line', '.hero__role'),
          rich('Intro', '.lede', { multiline: true }),
          text('Main button text', '.hero__actions a.btn:not(.btn--ghost) > span'),
          attr('Main button link', '.hero__actions a.btn:not(.btn--ghost)', 'href'),
          text('CV button text', '.hero__actions .btn--ghost > span'),
        ],
      },
      {
        title: 'Test runner', emoji: '🧪', meme: 'All green. No clankers were harmed 🤖', root: '[data-runner]',
        fields: [
          text('File name', '.runner__title'),
          list('Checks', '.runner__list', 'li.runner__item', [
            custom('Area', '.runner__name b', (el) => el.textContent.replace(/\s*›\s*$/, ''), (el, v) => { el.textContent = `${v} ›`; }),
            custom('Check', '.runner__name', tailText.get, tailText.set),
            attr('Duration (ms)', ':scope', 'data-ms', { input: 'number' }),
          ], { itemName: 'check' }),
        ],
      },
      {
        title: 'Tool marquee', emoji: '🎠', meme: 'Ghoomta rahe, ghoomta rahe.', root: '.marquee',
        fields: [chips('Tools', '.marquee__group:not([aria-hidden])', 'li', { mirror: '.marquee__group[aria-hidden]' })],
      },
      {
        title: 'At a glance', emoji: '📊', meme: 'Stats mein dum hai 📈', root: sectionOf('glance-title'),
        fields: [
          ...sectionHead(),
          list('Stats', '.stats', '.stat', [
            custom('Number', '[data-count]', (el) => el.getAttribute('data-count'), (el, v) => { el.setAttribute('data-count', v); el.textContent = v; }, { input: 'number' }),
            custom('Suffix (optional)', '.stat__num', (el) => el.querySelector('small')?.textContent || '', (el, v) => {
              let s = el.querySelector('small');
              if (!v) { s?.remove(); return; }
              if (!s) { s = el.ownerDocument.createElement('small'); el.appendChild(s); }
              s.textContent = v;
            }),
            text('Label', '.stat__label'),
          ], { stagger: 'seq', itemName: 'stat' }),
        ],
      },
      {
        title: 'What I do', emoji: '🛠️', meme: 'Three ways. No cap.', root: sectionOf('do-title'),
        fields: [
          ...sectionHead({ noIntro: true }),
          text('Link text', '.link-arrow'),
          attr('Link target', '.link-arrow', 'href'),
          list('Services', '.features', 'article.feature', [
            text('Title', 'h3'),
            rich('Text', 'p', { multiline: true }),
            chips('Tags', '.tag-row', 'span.tag'),
          ], { stagger: 'mod3', itemName: 'service' }),
        ],
      },
      {
        title: 'Currently', emoji: '📍', meme: 'Abhi kya scene hai.', root: '.now',
        fields: [text('Label', '.section-index'), text('Heading', 'h3'), rich('Text', 'p', { multiline: true }), text('Button text', 'a.btn > span'), attr('Button link', 'a.btn', 'href')],
      },
      { title: 'Call to action', emoji: '📣', meme: 'Bhai ne bola karne ka, toh karne ka 💪', root: sectionOf('cta-title'), fields: cta() },
      sectionsCard(),
      metaCard(),
    ],
  },
  {
    id: 'about', file: 'about.html', title: 'About', emoji: '🙋', meme: 'Lore drop.',
    cards: [
      pageHero(),
      {
        title: 'Summary & quick facts', emoji: '📝', meme: 'TL;DR for recruiters with 6 seconds.', root: sectionOf('summary-title'),
        fields: [
          text('Section label', '.section-index'),
          list('Summary paragraphs', '.summary', ':scope > p', [rich('Paragraph', ':scope', { multiline: true })], { itemName: 'paragraph' }),
          list('Quick facts', '.facts', 'li', [text('Label', '.k'), text('Value', '.v')], { itemName: 'fact' }),
        ],
      },
      {
        title: 'Testing loop', emoji: '🔁', meme: 'Lock in. Same loop, every sprint 🔒', root: sectionOf('process-title'),
        fields: [...sectionHead(), list('Steps', 'ol.process', 'li', [text('Step', 'h3'), text('Description', 'p', { multiline: true })], { stagger: 'seq', itemName: 'step' })],
      },
      {
        title: 'Experience', emoji: '💼', meme: 'Real jobs only. Delulu is not the solulu here 🫠', root: '#experience',
        fields: [
          ...sectionHead({ noIntro: true }),
          list('Jobs', '.timeline', 'article.job', [
            custom('Role', 'h3', (el) => getLead(el), (el, v) => setLead(el, v)),
            custom('Company', '.job__company', (el) => el.textContent.replace(/^·\s*/, ''), (el, v) => { el.textContent = `· ${v}`; }),
            text('Dates', '.job__date', { hint: 'Like “November 2024 – August 2026”.' }),
            list('Bullets', 'ul.job__list', 'li', [rich('Bullet', ':scope', { multiline: true, hint: '**bold** for emphasis.' })], { itemName: 'bullet' }),
          ], { itemName: 'job' }),
        ],
      },
      {
        title: "Products I've tested", emoji: '🕵️', meme: 'Anonymous mode ON. No project names, sirf kaam ki baat.', root: sectionOf('domains-title'),
        warn: 'Rule: describe each product by what it does. Never its name.',
        fields: [
          ...sectionHead(),
          list('Products', '.domains', 'article.domain', [text('Kind', '.domain__kind', { hint: 'Like “AI · Property”.' }), text('What it is', 'h3'), rich('What I tested', 'p', { multiline: true })], { stagger: 'mod3', itemName: 'product' }),
        ],
      },
      {
        title: 'Education', emoji: '🎓', meme: 'Degree le li. Ab kya? Testing.', root: sectionOf('edu-title'),
        fields: [
          text('Section label', '.section-index'),
          list('Degrees', ':scope > .wrap', '.edu', [text('Degree', 'h2'), text('School', ':scope > div > p'), text('Dates', ':scope > p.mono')], { itemName: 'degree' }),
        ],
      },
      { title: 'Next-page banner', emoji: '📣', meme: 'Scroll mat roko.', root: (d) => d.querySelector('main section[aria-label="Next"]'), fields: cta() },
      sectionsCard(),
      metaCard(),
    ],
  },
  {
    id: 'skills', file: 'skills.html', title: 'Skills', emoji: '🧰', meme: 'Skill issue? Not here.',
    cards: [
      pageHero(),
      {
        title: 'Filter buttons', emoji: '🎛️', meme: 'Labels only. The filter keys stay put so nothing breaks.', root: '[data-filters]',
        fields: [list('Filters', ':scope', 'button.filter', [text('Label', ':scope')], { fixed: true, itemName: 'filter' })],
      },
      {
        title: 'Skill groups', emoji: '🧠', meme: 'Understood the assignment 📚', root: '.skill-grid',
        fields: [
          list('Groups', ':scope', 'article.skill-card', [
            text('Title', '.skill-card__head h2'),
            text('Badge', '.skill-card__badge'),
            { type: 'cats', label: 'Filter categories', sel: ':scope', options: SKILL_CATS },
            { type: 'toggle', label: 'Wide card', sel: ':scope', cls: 'skill-card--wide' },
            opt('Intro text', ':scope > p', (root) => insertBlock(root, '<p>New intro text.</p>', '.coverage, .checklist, .tag-row'), [rich('Intro', ':scope', { multiline: true })]),
            opt('Coverage grid', '.coverage', (root) => insertBlock(root, '<div class="coverage" role="list" aria-label="Types of testing"><div class="coverage__cell" role="listitem">New type <span aria-hidden="true">✓</span></div></div>', '.checklist, .tag-row'), [
              chips('Cells', ':scope', '.coverage__cell'),
            ]),
            opt('Checklist', '.checklist', (root) => insertBlock(root, '<ul class="checklist">\n  <li>New item</li>\n</ul>', '.tag-row'), [
              list('Items', ':scope', 'li', [text('Item', ':scope')], { itemName: 'item' }),
            ]),
            opt('Tags', '.tag-row', (root) => insertBlock(root, '<div class="tag-row"><span class="tag">New tag</span></div>'), [chips('Tags', ':scope', 'span.tag')]),
          ], { itemName: 'group' }),
        ],
      },
      { title: 'Call to action', emoji: '📣', meme: 'Like what you see? Toh bolo na.', root: (d) => d.querySelector('main section[aria-label="Next"]'), fields: cta() },
      sectionsCard(),
      metaCard(),
    ],
  },
  {
    id: 'contact', file: 'contact.html', title: 'Contact', emoji: '📮', meme: 'Slide into the inbox.',
    cards: [
      pageHero(),
      {
        title: 'Contact channels', emoji: '📞', meme: 'Email, phone, LinkedIn. Ghost mat karna.', root: '.channels',
        note: 'Email, phone and profile links also update across every page from the 🌍 Site-wide tab.',
        fields: [
          list('Channels', ':scope', '.channel', [
            text('Label', '.channel__k'),
            text('Shown value', '.channel__v'),
            custom('Link', ':scope', (el) => (el.matches('a') ? el : el.querySelector('a'))?.getAttribute('href') || '', (el, v) => (el.matches('a') ? el : el.querySelector('a'))?.setAttribute('href', v)),
            attr('Copy button copies', '.copy-btn', 'data-copy'),
          ], { stagger: 'seq', itemName: 'channel' }),
        ],
      },
      {
        title: 'Contact form text', emoji: '✉️', meme: 'Form khud check karta hai. Smart cookie 🍪', root: '#contactForm',
        note: 'Only the words. The form still posts to Formspree exactly as before.',
        fields: [
          text('Heading', 'h2'), text('Intro', ':scope > p', { multiline: true }),
          text('Name label', 'label[for="name"]'), text('Email label', 'label[for="email"]'), text('Message label', 'label[for="message"]'),
          text('Send button', 'button[type="submit"] > span'),
        ],
      },
      sectionsCard(),
      metaCard(),
    ],
  },
  {
    id: '404', file: '404.html', title: '404', emoji: '👻', meme: 'expect(meme).toBeFound()',
    cards: [
      {
        title: 'Not-found page', emoji: '👻', meme: 'Sab moh maya hai. Even this page 🪷', root: 'main',
        fields: [
          text('Eyebrow', '.eyebrow'), rich('Headline', 'h1'), text('Text', '.lede', { multiline: true }),
          list('Buttons', '.hero__actions', 'a.btn', [text('Text', ':scope'), attr('Link', ':scope', 'href')], { itemName: 'button' }),
        ],
      },
      { ...metaCard(), fields: [text('Browser tab title', 'title')] },
    ],
  },
];

// ---------- site-wide fields (span several pages) ----------
const SITE_FILES = ['index.html', 'about.html', 'skills.html', 'contact.html', '404.html'];
const allEls = (pages, sel) => SITE_FILES.flatMap((f) => (pages[f] ? [...pages[f].doc.querySelectorAll(sel)].map((el) => ({ el, f })) : []));
const contact = (pages) => pages['contact.html'].doc;
const channelFor = (pages, sel) => contact(pages).querySelector(sel)?.closest('.channel');

function linkField(label, domain) {
  return {
    type: 'multi', label: `${label} URL`, input: 'url',
    validate: (v) => (v.includes(domain) ? null : `Must be a ${domain} link (warna main isko dhoondh nahi paunga).`),
    get: (pages) => allEls(pages, `a[href*="${domain}"]`)[0]?.el.getAttribute('href') || '',
    set: (pages, v) => allEls(pages, `a[href*="${domain}"]`).map(({ el, f }) => { el.setAttribute('href', v); return f; }),
  };
}
function handleField(label, domain) {
  return {
    type: 'multi', label: `${label} handle (shown on Contact)`,
    get: (pages) => { const c = channelFor(pages, `a.channel[href*="${domain}"]`) || contact(pages).querySelector(`a.channel[href*="${domain}"]`); return c ? getLead(c.querySelector('.channel__v')) : ''; },
    set: (pages, v) => { const c = contact(pages).querySelector(`a.channel[href*="${domain}"]`); if (c) setLead(c.querySelector('.channel__v'), v); return ['contact.html']; },
  };
}

export const SITE = {
  id: 'site', title: 'Site-wide', emoji: '🌍', meme: 'Ek jagah badlo, har jagah badle.',
  cards: [
    {
      title: 'Contact details', emoji: '📇', meme: 'Number badla? Kya scene hai 📞',
      fields: [
        {
          type: 'multi', label: 'Email', input: 'email',
          validate: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'Ye email hai ya mazaak? 🤨'),
          get: (pages) => contact(pages).querySelector('a[href^="mailto:"]')?.textContent.trim() || '',
          set: (pages, v) => {
            const a = contact(pages).querySelector('a[href^="mailto:"]');
            a.setAttribute('href', `mailto:${v}`); a.textContent = v;
            a.closest('.channel')?.querySelector('[data-copy]')?.setAttribute('data-copy', v);
            return ['contact.html'];
          },
        },
        {
          type: 'multi', label: 'Phone', input: 'tel',
          validate: (v) => (/\d{6,}/.test(v.replace(/\D/g, '')) ? null : 'Phone number me digits bhi hote hain bhai.'),
          get: (pages) => contact(pages).querySelector('a[href^="tel:"]')?.textContent.trim() || '',
          set: (pages, v) => {
            const a = contact(pages).querySelector('a[href^="tel:"]');
            a.setAttribute('href', `tel:${v.replace(/[^\d+]/g, '')}`); a.textContent = v;
            a.closest('.channel')?.querySelector('[data-copy]')?.setAttribute('data-copy', v);
            return ['contact.html'];
          },
        },
        linkField('LinkedIn', 'linkedin.com'),
        handleField('LinkedIn', 'linkedin.com'),
        linkField('GitHub', 'github.com'),
        handleField('GitHub', 'github.com'),
      ],
    },
    {
      title: 'Brand', emoji: '🏷️', meme: 'Logo game strong 💪',
      fields: [
        {
          type: 'multi', label: 'Logo initials',
          get: (pages) => allEls(pages, '.brand__mark')[0]?.el.textContent || '',
          set: (pages, v) => allEls(pages, '.brand__mark').map(({ el, f }) => { el.textContent = v; return f; }),
        },
        {
          type: 'multi', label: 'Name next to the logo',
          get: (pages) => allEls(pages, '.brand__text')[0]?.el.textContent || '',
          set: (pages, v) => allEls(pages, '.brand__text').map(({ el, f }) => { el.textContent = v; return f; }),
          hint: 'To change your name everywhere (titles, footer, alt text), use Find & replace below.',
        },
      ],
    },
    { title: 'Footer links', emoji: '🦶', meme: 'Har page ke neeche. Same same.', type: 'footer' },
    { title: 'Find & replace everywhere', emoji: '🔁', meme: 'Ek baar dhoondo, har jagah badlo.', type: 'replace' },
    { title: 'No-project-names guard', emoji: '🚨', meme: 'Bhai kya kar raha hai tu? Naam mat likh.', type: 'guard' },
  ],
};

export const SITE_PAGE_FILES = SITE_FILES;
