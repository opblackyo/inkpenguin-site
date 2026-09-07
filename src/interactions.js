export function initInteractions() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const nav = document.querySelector('.nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const toggle = document.querySelector('.nav__toggle');
  const menu = document.querySelector('.mobile-menu');
  const main = document.querySelector('main');
  const footer = document.querySelector('.footer');
  function setMenu(open, focus = true) {
    menu.classList.toggle('open', open);
    toggle.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
    menu.setAttribute('aria-hidden', String(!open));
    menu.inert = !open;
    main.inert = open;
    footer.inert = open;
    document.body.classList.toggle('menu-open', open);
    if (focus) (open ? menu.querySelector('a') : toggle).focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  menu.querySelectorAll('a,button').forEach(link => link.addEventListener('click', () => setMenu(false, false)));
  document.querySelector('#themeToggle').addEventListener('click', () => {
    if (menu.classList.contains('open')) setMenu(false, false);
  });
  document.addEventListener('keydown', event => {
    if (!menu.classList.contains('open')) return;
    if (event.key === 'Escape') setMenu(false);
    if (event.key === 'Tab') {
      const focusable = [toggle, ...menu.querySelectorAll('a,button')];
      const index = focusable.indexOf(document.activeElement);
      event.preventDefault();
      focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
    }
  });
  matchMedia('(min-width: 901px)').addEventListener('change', event => { if (event.matches) setMenu(false, false); });

  const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('in');
    entry.target.classList.remove('reveal-pending');
    if (entry.target.matches('.seal-stamp') && !reduced.matches) entry.target.classList.add('stamp-in');
    reveal.unobserve(entry.target);
  }), { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });
  document.querySelectorAll('.reveal, .seal-stamp').forEach((element, index) => {
    if (element.getBoundingClientRect().top < innerHeight) {
      element.classList.add('in');
      if (!reduced.matches && element.closest('.hero')) {
        element.animate([
          { opacity: 0, transform: 'translateY(16px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 700, delay: Math.min(index * 55, 275), easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
      }
    } else {
      if (!reduced.matches) element.classList.add('reveal-pending');
      reveal.observe(element);
    }
  });

  document.querySelectorAll('.work-card').forEach(card => {
    card.addEventListener('pointerenter', event => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--ink-card-x', ((0.28 + (event.clientX - rect.left) / rect.width) / 1.56 * 100) + '%');
      card.style.setProperty('--ink-card-y', ((0.28 + (event.clientY - rect.top) / rect.height) / 1.56 * 100) + '%');
    });
  });

  let toastTimer;
  const status = document.querySelector('.site-status');
  document.querySelectorAll('[data-soon], .work-card[href="#"]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      status.textContent = link.querySelector('.wc-cn')?.textContent
        ? `${link.querySelector('.wc-cn').textContent}，內容整理中。` : '筆記整理中，敬請期待。';
      status.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => status.classList.remove('is-visible'), 2500);
    });
  });

  const droplets = new Set();
  document.addEventListener('pointerdown', event => {
    if (reduced.matches || event.button !== 0 || !event.isPrimary) return;
    if (event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (droplets.size >= 8) { const first = droplets.values().next().value; first.remove(); droplets.delete(first); }
    const drop = document.createElement('span');
    const surface = event.target.closest('[data-ink-theme]');
    const dark = (surface?.dataset.inkTheme || document.documentElement.dataset.theme) === 'dark';
    drop.className = 'click-ink' + (dark ? ' click-ink--dark' : '');
    drop.style.left = event.clientX + 'px';
    drop.style.top = event.clientY + 'px';
    drop.style.setProperty('--drop-angle', `${Math.random() * 80 - 40}deg`);
    drop.setAttribute('aria-hidden', 'true');
    document.body.append(drop);
    droplets.add(drop);
    drop.addEventListener('animationend', event => {
      if (event.animationName !== 'clickInkFade') return;
      droplets.delete(drop);
      drop.remove();
    });
  }, { passive: true });

  const cursor = document.querySelector('.cursor-ink');
  let pointerFrame = 0;
  let x = 0, y = 0, cx = 0, cy = 0, previous = 0;
  function stopCursor() {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    cursor.classList.remove('is-visible');
  }
  function follow(now) {
    const factor = 1 - Math.exp(-Math.min(now - previous, 40) / 45);
    previous = now;
    cx += (x - cx) * factor;
    cy += (y - cy) * factor;
    cursor.style.translate = `${cx.toFixed(2)}px ${cy.toFixed(2)}px`;
    pointerFrame = Math.hypot(x - cx, y - cy) > 0.1 ? requestAnimationFrame(follow) : 0;
  }
  document.addEventListener('pointermove', event => {
    if (!finePointer.matches || reduced.matches || event.pointerType === 'touch') return;
    x = event.clientX; y = event.clientY;
    if (!cursor.classList.contains('is-visible')) { cx = x; cy = y; }
    cursor.classList.add('is-visible');
    cursor.classList.toggle('is-hovering', !!event.target.closest('a,button,.research-item'));
    if (!pointerFrame) { previous = performance.now(); pointerFrame = requestAnimationFrame(follow); }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', stopCursor);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCursor(); });
  reduced.addEventListener('change', () => {
    stopCursor();
    if (reduced.matches) {
      document.querySelectorAll('.reveal-pending').forEach(element => element.classList.remove('reveal-pending'));
      droplets.forEach(drop => drop.remove()); droplets.clear();
    }
  });
  finePointer.addEventListener('change', stopCursor);

  document.querySelector('.footer-egg').addEventListener('click', event => {
    if (!reduced.matches) event.currentTarget.animate(
      [{ transform: 'rotate(0)' }, { transform: 'rotate(-.8deg)' }, { transform: 'rotate(0)' }],
      { duration: 380, easing: 'ease-out' },
    );
  });
}
