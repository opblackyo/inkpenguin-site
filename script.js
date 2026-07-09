/* =========================================================
   InkPenguin · 墨企鵝 — interactions
   ========================================================= */
(function () {
  'use strict';

  /* ---------- theme toggle: ink reveal via View Transitions API ---------- */
  const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  const setThemeAttr = mode => {
    document.documentElement.setAttribute('data-theme', mode === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem('ink_theme', mode); } catch (e) {}
  };
  let fxBusy = false;
  const runThemeTransition = target => {
    const reduce = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (!document.startViewTransition || reduce) { setThemeAttr(target); return; }
    if (fxBusy) return;
    fxBusy = true;
    const root = document.documentElement;
    root.classList.add(target === 'dark' ? 'vt-dark' : 'vt-light');
    const vt = document.startViewTransition(() => setThemeAttr(target));
    vt.finished.finally(() => {
      root.classList.remove('vt-dark', 'vt-light');
      fxBusy = false;
    });
  };
  [document.getElementById('themeToggle'), document.getElementById('themeToggleMobile')].forEach(btn => {
    if (!btn) return;
    btn.addEventListener('click', () => runThemeTransition(currentTheme() === 'dark' ? 'light' : 'dark'));
  });

  /* ---------- nav: scrolled state ---------- */
  const nav = document.querySelector('.nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  const toggle = document.querySelector('.nav__toggle');
  const menu = document.querySelector('.mobile-menu');
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.classList.toggle('open', open);
      toggle.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
      document.body.style.overflow = open ? 'hidden' : '';
    });
    menu.querySelectorAll('a').forEach(a =>
      a.addEventListener('click', () => {
        menu.classList.remove('open');
        toggle.classList.remove('open');
        document.body.style.overflow = '';
      })
    );
  }

  /* ---------- "coming soon" links (Blog) ---------- */
  document.querySelectorAll('[data-soon]').forEach(a => {
    const label = a.querySelector('i');
    a.addEventListener('click', e => {
      e.preventDefault();
      if (!label) return;
      label.dataset.orig = label.dataset.orig || label.textContent;
      label.textContent = '整理中';
      clearTimeout(a._t);
      a._t = setTimeout(() => (label.textContent = label.dataset.orig), 1400);
    });
  });

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver(
    entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
  );
  document.querySelectorAll('.reveal, .brush-divider').forEach(el => io.observe(el));

  /* ---------- seal stamp: play when in view ---------- */
  const sealIO = new IntersectionObserver(
    entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.remove('stamp-in');
          void en.target.offsetWidth; // reflow -> replay
          en.target.classList.add('stamp-in');
          sealIO.unobserve(en.target);
        }
      });
    },
    { threshold: 0.4 }
  );
  const observeVisibleStamps = () =>
    document.querySelectorAll('.seal-stamp').forEach(s => {
      if (s.offsetParent !== null) sealIO.observe(s);
    });
  observeVisibleStamps();

  /* ---------- HERO switcher ---------- */
  const switchBtns = document.querySelectorAll('.hero-switch button');
  const setHero = which => {
    document.body.setAttribute('data-hero', which);
    switchBtns.forEach(b => b.classList.toggle('is-active', b.dataset.set === which));
    try { localStorage.setItem('ink_hero', which); } catch (e) {}
    // re-trigger reveals + stamp for the now-visible hero
    requestAnimationFrame(() => {
      document.querySelectorAll('.hero[data-variant="' + which + '"] .reveal').forEach(el => {
        el.classList.remove('in');
        void el.offsetWidth;
        el.classList.add('in');
      });
      document.querySelectorAll('.hero[data-variant="' + which + '"] .seal-stamp').forEach(s => {
        s.classList.remove('stamp-in');
        void s.offsetWidth;
        s.classList.add('stamp-in');
      });
    });
  };
  switchBtns.forEach(b => b.addEventListener('click', () => setHero(b.dataset.set)));
  try {
    const saved = localStorage.getItem('ink_hero');
    if (saved === 'a' || saved === 'b') setHero(saved);
  } catch (e) {}

  /* ---------- cursor ink follow ---------- */
  const cursor = document.querySelector('.cursor-ink');
  if (cursor && window.matchMedia('(hover:hover)').matches) {
    let x = 0, y = 0, cx = 0, cy = 0;
    window.addEventListener('mousemove', e => { x = e.clientX; y = e.clientY; }, { passive: true });
    const loop = () => {
      cx += (x - cx) * 0.18;
      cy += (y - cy) * 0.18;
      cursor.style.left = cx + 'px';
      cursor.style.top = cy + 'px';
      requestAnimationFrame(loop);
    };
    loop();
    document.querySelectorAll('a,button,.work-card,.research-item').forEach(el => {
      el.addEventListener('mouseenter', () => (cursor.style.transform = 'translate(-50%,-50%) scale(2.4)'));
      el.addEventListener('mouseleave', () => (cursor.style.transform = 'translate(-50%,-50%) scale(1)'));
    });
  }

  /* ---------- footer easter egg: gentle "guu-guu" ---------- */
  const egg = document.querySelector('.footer-egg');
  if (egg) {
    egg.addEventListener('click', () => {
      egg.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }],
        { duration: 380, easing: 'ease-in-out' }
      );
    });
  }
})();
