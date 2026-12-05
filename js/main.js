/* =========================================================
   Suleman Ahmed Cheema — QA portfolio
   Interactions & animation logic (optional: GSAP, ScrollTrigger, Lenis in js/vendor)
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
    // Only the link sitting on the dark pill gets light text; every other link stays readable.
    $$('.nav__link', navList).forEach((l) => l.classList.toggle('is-on-pill', l === el));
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
      link.addEventListener('mouseenter', () => movePill(link));
      link.addEventListener('focus', () => movePill(link));
    });
    navList.addEventListener('mouseleave', reset);
    navList.addEventListener('focusout', (e) => { if (!navList.contains(e.relatedTarget)) reset(); });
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
  const BUG_PAGES = { 'QA-101': 'Home', 'QA-102': 'About', 'QA-103': 'Skills', 'QA-104': 'Contact' };
  const found = new Set((store.get(BUG_KEY) || '').split(',').filter(Boolean));
  const meterEl = $('[data-bug-meter]');
  let reportBtn = null;

  const renderMeter = () => {
    if (!meterEl) return;
    const done = found.size >= BUG_TOTAL;
    $('[data-bug-count]', meterEl).textContent = `${found.size}/${BUG_TOTAL}`;
    meterEl.classList.toggle('is-done', done);
    if (done && !reportBtn) {
      reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'bug-meter__btn';
      reportBtn.textContent = 'view report';
      reportBtn.addEventListener('click', () => openSignoff(false));
      meterEl.appendChild(reportBtn);
    } else if (!done && reportBtn) {
      reportBtn.remove();
      reportBtn = null;
    }
  };

  /* Confetti: small checkmarks, squares and dots in the site's signal colours */
  const confetti = () => {
    if (reduceMotion.matches) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(root);
    const colors = ['--accent', '--pass', '--mark', '--fail'].map((v) => css.getPropertyValue(v).trim());
    const pieces = Array.from({ length: 160 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const angle = (fromLeft ? -60 : -120) + (Math.random() - 0.5) * 50;
      const speed = 9 + Math.random() * 10;
      return {
        x: fromLeft ? -10 : W + 10, y: H * 0.75,
        vx: Math.cos(angle * Math.PI / 180) * speed, vy: Math.sin(angle * Math.PI / 180) * speed,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        size: 6 + Math.random() * 7, shape: i % 3, color: colors[i % colors.length],
      };
    });
    const start = performance.now();
    const frame = (now) => {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = t > 2600 ? Math.max(0, 1 - (t - 2600) / 900) : 1;
      pieces.forEach((p) => {
        p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
        if (p.shape === 0) ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.6);
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2.6, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-p.size / 2, 0); ctx.lineTo(-p.size / 8, p.size / 2.4); ctx.lineTo(p.size / 2, -p.size / 2.4); ctx.stroke(); }
        ctx.restore();
      });
      if (t < 3500) requestAnimationFrame(frame); else canvas.remove();
    };
    requestAnimationFrame(frame);
  };

  /* The surprise: a release sign-off report with an APPROVED stamp */
  let signoff = null;
  const buildSignoff = () => {
    const d = document.createElement('dialog');
    d.className = 'signoff';
    d.setAttribute('aria-labelledby', 'signoff-title');
    d.innerHTML = `
      <div class="signoff__paper">
        <button class="icon-btn signoff__close" type="button" aria-label="Close report" data-close>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <p class="signoff__meta">release-signoff.txt · bug-hunt build ${BUG_TOTAL}/${BUG_TOTAL}</p>
        <h2 id="signoff-title">Every bug found. Release approved.</h2>
        <p class="signoff__lede">You tracked down all ${BUG_TOTAL} bugs hidden on this site. That's the kind of attention to detail I bring to every release. If your team needs it, let's talk.</p>
        <table class="signoff__table">
          <caption class="visually-hidden">Defects found</caption>
          <thead><tr><th scope="col">ID</th><th scope="col">Found on</th><th scope="col">Status</th></tr></thead>
          <tbody>${Object.entries(BUG_PAGES).map(([id, page]) => `<tr><td>${id}</td><td>${page} page</td><td><span class="signoff__ok">✓ closed</span></td></tr>`).join('')}</tbody>
        </table>
        <div class="signoff__result">
          <p class="signoff__summary"><strong>${BUG_TOTAL} passed</strong> · 0 failed · 0 flaky</p>
          <div class="stamp" aria-hidden="true">Approved<small>for release</small></div>
        </div>
        <div class="signoff__actions">
          <a class="btn" href="contact.html"><span>Let's work together</span>
            <svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
          <button class="btn btn--ghost" type="button" data-replay>Hide the bugs again</button>
        </div>
      </div>`;
    document.body.appendChild(d);
    // Freeze the page behind the modal; release it however the dialog closes (button, Esc, backdrop).
    d.addEventListener('close', () => root.classList.remove('modal-open'));
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
    $('[data-replay]', d).addEventListener('click', () => {
      found.clear();
      store.set(BUG_KEY, '');
      $$('.bug[data-bug]').forEach((b) => { b.hidden = false; b.classList.remove('is-caught'); });
      renderMeter();
      d.close();
      toast('BUGS REDEPLOYED', `${BUG_TOTAL} new bugs are hiding across the site. Happy hunting.`);
    });
    return d;
  };
  const openSignoff = (celebrate) => {
    signoff = signoff || buildSignoff();
    signoff.classList.toggle('is-celebrating', celebrate);
    root.classList.add('modal-open');
    if (typeof signoff.showModal === 'function') signoff.showModal();
    else signoff.setAttribute('open', '');
    if (celebrate) confetti();
  };

  $$('.bug[data-bug]').forEach((bug) => {
    const id = bug.dataset.bug;
    if (found.has(id)) bug.hidden = true;
    bug.addEventListener('click', () => {
      found.add(id);
      store.set(BUG_KEY, Array.from(found).join(','));
      bug.classList.add('is-caught');
      setTimeout(() => { bug.hidden = true; }, 500);
      renderMeter();
      if (found.size >= BUG_TOTAL) {
        setTimeout(() => openSignoff(true), 450);
      } else {
        toast(`DEFECT ${id} LOGGED`, `${bug.dataset.title}. ${BUG_TOTAL - found.size} still hiding on other pages.`);
      }
    });
  });
  renderMeter();

  /* ---------- Motion: Lenis smooth scroll + GSAP ScrollTrigger ----------
     Libraries live in js/vendor and load (deferred) before this file.
     Everything here is an extra: the site still works if they fail to load,
     and none of it runs for people who prefer reduced motion. */
  const { gsap, ScrollTrigger, Lenis } = window;
  if (gsap && ScrollTrigger && Lenis && !reduceMotion.matches) {
    gsap.registerPlugin(ScrollTrigger);

    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
    window.lenis = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);

    // Freeze smooth scroll while the sign-off dialog is open.
    new MutationObserver(() => {
      if (root.classList.contains('modal-open')) lenis.stop(); else lenis.start();
    }).observe(root, { attributes: true, attributeFilter: ['class'] });

    // In-page links (e.g. #experience) glide instead of jumping; the skip link keeps native focus behaviour.
    $$('a[href^="#"]:not(.skip-link)').forEach((a) => {
      a.addEventListener('click', (e) => {
        const target = a.hash.length > 1 && document.getElementById(a.hash.slice(1));
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target, { offset: -90 });
        history.pushState(null, '', a.hash);
      });
    });

    // Hero drifts up and fades as you scroll past it; the test runner moves at a different speed for depth.
    const heroCopy = $('.hero__grid > div:first-child');
    const heroRunner = $('.hero .runner');
    if (heroCopy) {
      const st = { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true };
      gsap.to(heroCopy, { yPercent: -18, opacity: 0.15, ease: 'none', scrollTrigger: st });
      if (heroRunner) gsap.to(heroRunner, { y: -120, rotate: -1.5, ease: 'none', scrollTrigger: { ...st } });
    }
    const pageHero = $('.page-hero .wrap');
    if (pageHero) {
      gsap.to(pageHero, {
        yPercent: -22, opacity: 0.2, ease: 'none',
        scrollTrigger: { trigger: '.page-hero', start: 'top top', end: 'bottom top', scrub: true },
      });
    }

    // Marquee reacts to scroll speed: it skews and speeds up with Lenis velocity, then settles.
    const marquee = $('.marquee');
    if (marquee) {
      const groups = $$('.marquee__group', marquee);
      const anim = $('.marquee__track', marquee).getAnimations?.()[0];
      const skew = groups.map((g) => gsap.quickTo(g, 'skewX', { duration: 0.4, ease: 'power3' }));
      lenis.on('scroll', ({ velocity }) => {
        const v = gsap.utils.clamp(-12, 12, velocity * 0.35);
        skew.forEach((to) => to(-v));
        if (anim) anim.playbackRate = 1 + Math.min(Math.abs(velocity) * 0.12, 5);
      });
    }

    // Call-to-action panel grows into place as it scrolls up.
    const cta = $('.cta');
    if (cta) {
      gsap.fromTo(cta.parentElement, { scale: 0.88, opacity: 0.6 }, {
        scale: 1, opacity: 1, ease: 'none',
        scrollTrigger: { trigger: cta, start: 'top bottom', end: 'top 55%', scrub: true },
      });
    }

    /* ---- Text effects in the style of React Bits (vanilla GSAP, no React) ----
       SplitText's aria:'auto' keeps each element read as one sentence by screen readers. */
    const { SplitText, ScrambleTextPlugin } = window;
    if (SplitText) {
      gsap.registerPlugin(SplitText);
      if (ScrambleTextPlugin) gsap.registerPlugin(ScrambleTextPlugin);

      // Hide the targets until fonts are in, so words are measured and split correctly.
      const textTargets = $$('.page-hero h1, .hero__role, .page-hero .eyebrow');
      gsap.set(textTargets, { autoAlpha: 0 });
      const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
      fontsReady.then(() => {
        gsap.set(textTargets, { autoAlpha: 1 });
        // "Blur Text": inner-page titles arrive word by word out of a blur.
        $$('.page-hero h1').forEach((h) => {
          const split = SplitText.create(h, { type: 'words', aria: 'auto' });
          gsap.from(split.words, {
            opacity: 0, filter: 'blur(12px)', y: 24,
            duration: 0.9, ease: 'power3.out', stagger: 0.07, delay: 0.1,
          });
        });

        // "Scroll Float": section headings float up letter by letter, scrubbed to the scroll.
        $$('.section-head h2').forEach((h) => {
          const split = SplitText.create(h, { type: 'words,chars', aria: 'auto' });
          gsap.fromTo(split.chars,
            { opacity: 0, yPercent: 120, scaleY: 2.3, scaleX: 0.7, transformOrigin: '50% 0%' },
            {
              opacity: 1, yPercent: 0, scaleY: 1, scaleX: 1, ease: 'back.inOut(2)', stagger: 0.03,
              scrollTrigger: { trigger: h, start: 'top bottom-=10%', end: 'bottom center+=10%', scrub: true },
            });
        });

        // "Scroll Reveal": the CTA question lights up word by word as you read down.
        $$('.cta h2').forEach((h) => {
          const split = SplitText.create(h, { type: 'words', aria: 'auto' });
          gsap.fromTo(split.words, { opacity: 0.15, filter: 'blur(4px)' }, {
            opacity: 1, filter: 'blur(0px)', ease: 'none', stagger: 0.05,
            scrollTrigger: { trigger: h, start: 'top bottom-=5%', end: 'bottom 55%', scrub: true },
          });
        });

        // "Decrypted Text": the hero role line and page eyebrows decode from random characters.
        if (ScrambleTextPlugin) {
          $$('.hero__role, .page-hero .eyebrow').forEach((el) => {
            const text = el.textContent;
            el.textContent = '';
            gsap.to(el, {
              duration: 1.4, delay: 0.25, ease: 'none',
              scrambleText: { text, chars: '01!<>-_\\/[]{}=+*^?#', revealDelay: 0.3, speed: 0.6 },
            });
          });
        }

        ScrollTrigger.refresh();
      });
    }

    // "Shiny Text": a light sweep across the status pill label (pure CSS, see .shiny).
    const statusPill = $('.status-pill');
    if (statusPill) {
      const node = Array.from(statusPill.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim());
      if (node) {
        const span = document.createElement('span');
        span.className = 'shiny';
        node.replaceWith(span);
        span.appendChild(node);
      }
    }

    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    window.addEventListener('load', () => ScrollTrigger.refresh());
  }

  /* ---------- Misc ---------- */
  $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
  onScroll();
})();
