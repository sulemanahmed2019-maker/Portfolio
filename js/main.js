/* =========================================================
   Suleman Ahmed Cheema — QA portfolio
   Interactions & animation logic (no dependencies)
   ========================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---------- Theme ---------- */
  const themeBtn = $('[data-theme-toggle]');
  const syncThemeBtn = () => {
    if (!themeBtn) return;
    const dark = root.dataset.theme === 'dark';
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#0f1012' : '#f3f0e8';
  };
  themeBtn?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => { root.dataset.theme = next; syncThemeBtn(); };
    store.set('theme', next);
    if (document.startViewTransition && !reduceMotion.matches) document.startViewTransition(apply);
    else apply();
  });
  syncThemeBtn();

  /* ---------- Header state + scroll progress ---------- */
  const header = $('.site-header');
  const progress = $('.progress');
  let ticking = false;
  const onScroll = () => {
    const y = window.scrollY;
    header?.classList.toggle('is-scrolled', y > 8);
    if (progress) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.setProperty('--progress', max > 0 ? Math.min(y / max, 1).toFixed(4) : 0);
    }
    updateTimeline();
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });

  /* ---------- Nav: sliding pill + mobile menu ---------- */
  const navList = $('.nav__list');
  const pill = $('.nav__pill');
  const current = $('.nav__link[aria-current="page"]');
  const movePill = (el) => {
    if (!pill || !navList) return;
    if (!el) { pill.style.width = '0'; return; }
    const listBox = navList.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    pill.style.width = `${box.width}px`;
    pill.style.transform = `translateX(${box.left - listBox.left}px)`;
  };
  if (pill && navList) {
    const reset = () => movePill(current);
    // Position without animating on first paint.
    pill.style.transition = 'none';
    reset();
    requestAnimationFrame(() => requestAnimationFrame(() => { pill.style.transition = ''; }));
    $$('.nav__link', navList).forEach((link) => {
      link.addEventListener('mouseenter', () => {
        movePill(link);
        $$('.nav__link', navList).forEach((l) => { l.style.color = l === link ? 'var(--bg)' : ''; });
      });
    });
    navList.addEventListener('mouseleave', () => {
      reset();
      $$('.nav__link', navList).forEach((l) => { l.style.color = ''; });
    });
    window.addEventListener('resize', reset);
    document.fonts?.ready.then(reset);
  }

  const menuBtn = $('.menu-btn');
  const setMenu = (open) => {
    if (!menuBtn || !navList) return;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    navList.classList.toggle('is-open', open);
  };
  menuBtn?.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuBtn?.getAttribute('aria-expanded') === 'true') { setMenu(false); menuBtn.focus(); }
  });
  document.addEventListener('click', (e) => {
    if (menuBtn?.getAttribute('aria-expanded') === 'true' && !e.target.closest('.nav')) setMenu(false);
  });

  /* ---------- Reveal on scroll ---------- */
  const revealEls = $$('.reveal, .mark');
  if ('IntersectionObserver' in window && !reduceMotion.matches) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('is-in'); io.unobserve(entry.target); }
      });
    }, { threshold: 0, rootMargin: '0px 0px -60px 0px' });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Cursor spotlight on cards ---------- */
  $$('.card--spot').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });

  /* ---------- Count-up numbers ---------- */
  const counters = $$('[data-count]');
  const runCount = (el) => {
    const target = Number(el.dataset.count);
    if (reduceMotion.matches) { el.textContent = target; return; }
    const dur = 1100;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min((now - start) / dur, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if (counters.length && 'IntersectionObserver' in window) {
    const cio = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { runCount(entry.target); cio.unobserve(entry.target); }
      });
    }, { threshold: 0.6 });
    counters.forEach((el) => cio.observe(el));
  } else {
    counters.forEach((el) => { el.textContent = el.dataset.count; });
  }

  /* ---------- Home: live test runner ---------- */
  const runner = $('[data-runner]');
  if (runner) {
    const items = $$('.runner__item', runner);
    const meter = $('.runner__meter span', runner);
    const summary = $('.runner__summary', runner);
    const rerun = $('.runner__rerun', runner);
    const live = $('[data-runner-live]', runner);
    let timers = [];

    const finish = () => {
      summary.innerHTML = `<strong>${items.length} passed</strong> · 0 failed`;
      if (live) live.textContent = `Test run complete: ${items.length} passed, 0 failed.`;
      rerun.disabled = false;
    };
    const run = () => {
      timers.forEach(clearTimeout); timers = [];
      rerun.disabled = true;
      items.forEach((it) => { it.classList.remove('is-pass', 'is-running'); $('.runner__time', it).textContent = ''; });
      meter.style.width = '0%';
      summary.textContent = 'running…';

      if (reduceMotion.matches) {
        items.forEach((it) => { it.classList.add('is-pass'); $('.runner__time', it).textContent = it.dataset.ms + 'ms'; });
        meter.style.width = '100%';
        finish();
        return;
      }
      let t = 450;
      items.forEach((it, i) => {
        timers.push(setTimeout(() => it.classList.add('is-running'), t));
        t += 420 + Math.random() * 380;
        timers.push(setTimeout(() => {
          it.classList.remove('is-running');
          it.classList.add('is-pass');
          $('.runner__time', it).textContent = it.dataset.ms + 'ms';
          meter.style.width = `${((i + 1) / items.length) * 100}%`;
          if (i === items.length - 1) finish();
        }, t));
      });
    };
    rerun.addEventListener('click', run);

    if ('IntersectionObserver' in window) {
      const rio = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) { run(); rio.disconnect(); }
      }, { threshold: 0.35 });
      rio.observe(runner);
    } else run();
  }

  /* ---------- About: timeline line draws as you scroll ---------- */
  const timeline = $('.timeline');
  function updateTimeline() {
    if (!timeline) return;
    if (reduceMotion.matches) { timeline.style.setProperty('--line-progress', 1); return; }
    const r = timeline.getBoundingClientRect();
    const vh = window.innerHeight;
    const p = (vh * 0.75 - r.top) / r.height;
    timeline.style.setProperty('--line-progress', Math.max(0, Math.min(1, p)).toFixed(3));
  }

  /* ---------- Skills: category filter ---------- */
  const filterBar = $('[data-filters]');
  if (filterBar) {
    const cards = $$('[data-cat]');
    const buttons = $$('.filter', filterBar);
    const status = $('[data-filter-status]');
    buttons.forEach((btn) => {
      const cat = btn.dataset.filter;
      const n = cat === 'all' ? cards.length : cards.filter((c) => c.dataset.cat.split(' ').includes(cat)).length;
      const count = $('.count', btn);
      if (count) count.textContent = n;
    });
    const apply = (cat) => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === cat)));
      let shown = 0;
      cards.forEach((card) => {
        card.classList.add('is-in'); // never leave a filtered card waiting on scroll-reveal
        const match = cat === 'all' || card.dataset.cat.split(' ').includes(cat);
        if (match) shown++;
        if (reduceMotion.matches) { card.hidden = !match; return; }
        if (match && card.hidden) {
          card.hidden = false;
          card.classList.remove('is-entering');
          void card.offsetWidth;
          card.classList.add('is-entering');
        } else if (!match && !card.hidden) {
          card.classList.add('is-leaving');
          setTimeout(() => { card.hidden = true; card.classList.remove('is-leaving'); }, 220);
        }
      });
      if (status) status.textContent = `Showing ${shown} skill ${shown === 1 ? 'group' : 'groups'}.`;
    };
    buttons.forEach((btn) => btn.addEventListener('click', () => apply(btn.dataset.filter)));
  }

  /* ---------- Contact: copy to clipboard ---------- */
  $$('[data-copy]').forEach((btn) => {
    const label = btn.textContent;
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = 'copied ✓';
        btn.classList.add('is-copied');
      } catch {
        btn.textContent = 'copy failed';
      }
      setTimeout(() => { btn.textContent = label; btn.classList.remove('is-copied'); }, 1800);
    });
  });

  /* ---------- Contact: form with assertion-style validation ---------- */
  const form = $('#contactForm');
  if (form) {
    const FORM_ENDPOINT = 'https://formspree.io/f/mkoldzgd';
    const statusEl = $('#formStatus');
    const submitBtn = $('#submitBtn');
    const rules = {
      name: (v) => v.trim().length >= 2 ? [true, 'expect(name).toBeTruthy() ✓'] : [false, 'expect(name) failed: please enter your name'],
      email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? [true, 'expect(email).toBeValid() ✓'] : [false, 'expect(email) failed: please enter a valid email address'],
      message: (v) => v.trim().length >= 10 ? [true, 'expect(message.length).toBeGreaterThan(10) ✓'] : [false, 'expect(message) failed: please write at least 10 characters'],
    };
    const check = (input, show = true) => {
      const rule = rules[input.name];
      if (!rule) return true;
      const [ok, msg] = rule(input.value);
      const field = input.closest('.field');
      const out = $('.assert', field);
      if (show) {
        field.classList.toggle('is-valid', ok);
        field.classList.toggle('is-invalid', !ok);
        out.textContent = msg;
        input.setAttribute('aria-invalid', String(!ok));
      }
      return ok;
    };
    const inputs = $$('input[name], textarea[name]', form).filter((i) => rules[i.name]);
    inputs.forEach((input) => {
      input.addEventListener('blur', () => { if (input.value) check(input); });
      input.addEventListener('input', () => { if (input.closest('.field').classList.contains('is-invalid') || input.closest('.field').classList.contains('is-valid')) check(input); });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const results = inputs.map((i) => check(i));
      if (results.includes(false)) {
        statusEl.className = 'form-status is-err';
        statusEl.textContent = `${results.filter((r) => !r).length} check(s) failed. Please fix the highlighted fields.`;
        inputs[results.indexOf(false)].focus();
        return;
      }
      if (form.querySelector('[name="_gotcha"]').value) return; // bot
      submitBtn.disabled = true;
      const original = submitBtn.querySelector('span').textContent;
      submitBtn.querySelector('span').textContent = 'Sending…';
      statusEl.className = 'form-status';
      statusEl.textContent = '';
      try {
        const res = await fetch(FORM_ENDPOINT, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: new FormData(form),
        });
        if (!res.ok) throw new Error('Request failed');
        form.reset();
        inputs.forEach((i) => { const f = i.closest('.field'); f.classList.remove('is-valid', 'is-invalid'); $('.assert', f).textContent = ''; i.removeAttribute('aria-invalid'); });
        statusEl.className = 'form-status is-ok';
        statusEl.textContent = 'Message sent. Thank you, I will get back to you soon.';
      } catch {
        statusEl.className = 'form-status is-err';
        statusEl.innerHTML = 'Something went wrong. Please email me directly at <a href="mailto:sulemanahmed2019@gmail.com">sulemanahmed2019@gmail.com</a>.';
      } finally {
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = original;
      }
    });
  }

  /* ---------- Toasts ---------- */
  const toastRegion = $('.toast-region');
  const toast = (title, body) => {
    if (!toastRegion) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg><div><span class="toast__id"></span><span class="toast__body"></span></div>`;
    $('.toast__id', el).textContent = title;
    $('.toast__body', el).textContent = body;
    toastRegion.appendChild(el);
    setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 320); }, 4200);
  };

  /* ---------- Bug hunt (one hidden bug per page) ---------- */
  const BUG_TOTAL = 4;
  const BUG_KEY = 'bugs-logged';
  const found = new Set((store.get(BUG_KEY) || '').split(',').filter(Boolean));
  const meterEl = $('[data-bug-meter]');
  const renderMeter = () => {
    if (!meterEl) return;
    $('[data-bug-count]', meterEl).textContent = `${found.size}/${BUG_TOTAL}`;
    meterEl.classList.toggle('is-done', found.size >= BUG_TOTAL);
  };
  $$('.bug[data-bug]').forEach((bug) => {
    const id = bug.dataset.bug;
    if (found.has(id)) { bug.hidden = true; return; }
    bug.addEventListener('click', () => {
      found.add(id);
      store.set(BUG_KEY, Array.from(found).join(','));
      bug.classList.add('is-caught');
      setTimeout(() => { bug.hidden = true; }, 500);
      renderMeter();
      if (found.size >= BUG_TOTAL) {
        toast('ALL DEFECTS CLOSED', 'You found every hidden bug. Sharp eyes. That is the job.');
      } else {
        toast(`DEFECT ${id} LOGGED`, `${bug.dataset.title}. ${BUG_TOTAL - found.size} still hiding on other pages.`);
      }
    });
  });
  renderMeter();

  /* ---------- Misc ---------- */
  $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
  onScroll();
})();
