import { createInkField, clamp, createInkRenderer } from './ink-field.js';

const surfaceSelector = '.nav, .brand__word > *, .nav__links a, .nav__actions, .heroB-copy > :not(.heroB-wordmark):not(.heroB-tagline):not(.heroB-intro), .ink-letter, .section-head, .about-body p, .research-item, .work-card, .contact-inner > :not(.contact-title), .footer > *, .corner--tr, .project-heading, .catalog-tools, .catalog-result, .project-note, .project-body section, .project-meta, .project-related, .project-breadcrumb';

export function initTheme() {
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Large lettering follows the ink locally; keep one accessible label.
  document.querySelectorAll('.heroB-en, .heroB-cn i, .heroB-tagline, .heroB-intro, .about-title span, .contact-title').forEach(element => {
    const accessibleText = document.createElement('span');
    accessibleText.className = 'sr-only';
    accessibleText.textContent = element.textContent;
    [...element.childNodes].forEach(node => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const fragment = document.createDocumentFragment();
      for (const character of node.textContent) {
        const letter = document.createElement('span');
        letter.className = 'ink-letter';
        letter.setAttribute('aria-hidden', 'true');
        letter.textContent = character;
        fragment.append(letter);
      }
      node.replaceWith(fragment);
    });
    element.append(accessibleText);
  });
  const buttons = [...document.querySelectorAll('.theme-toggle')];
  const canvas = document.createElement('canvas');
  canvas.className = 'theme-ink-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  document.body.append(canvas);
  let renderer = null;
  let unavailable = false;
  function resizeCanvas(width, height) {
    const dpr = Math.min(devicePixelRatio || 1, 1.25, Math.sqrt(1000000 / (width * height)));
    const pixelsWide = Math.round(width * dpr), pixelsHigh = Math.round(height * dpr);
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
  }
  const warmup = () => {
    if (!renderer && !unavailable && !reducedMotion.matches) {
      resizeCanvas(innerWidth, innerHeight);
      renderer = createInkRenderer(canvas);
      unavailable = !renderer;
      // Force the first shader draw before the user starts a transition.
      if (renderer) renderer.draw(createInkField(innerWidth, innerHeight), 0, 'dark');
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(warmup, { timeout: 1500 });
  else setTimeout(warmup, 300);
  let active = null;
  let frame = 0;
  let geometryDirty = true;
  const mode = () => root.dataset.theme === 'dark' ? 'dark' : 'light';

  function updateButtons(target) {
    buttons.forEach(button => {
      button.setAttribute('aria-label', target === 'dark' ? '切換淺色模式' : '切換深色模式');
      button.setAttribute('aria-pressed', String(target === 'dark'));
      button.title = target === 'dark' ? '展開宣紙 · 淺色模式' : '暈開濃墨 · 深色模式';
    });
  }

  function settle(target) {
    cancelAnimationFrame(frame);
    frame = 0;
    root.dataset.theme = target;
    root.classList.remove('theme-ink-active', 'portrait-dark');
    if (active) {
      active.surfaces.forEach(({ element }) => element.removeAttribute('data-ink-theme'));
      active.portraitLayer?.remove();
      active.maskSVG?.remove();
      active.portrait?.removeAttribute('data-ink-theme');
      if (active.portrait) active.portrait.style.transition = '';
    }
    canvas.hidden = true;
    active = null;
    updateButtons(target);
    try { localStorage.setItem('ink_theme', target); } catch { /* private browsing */ }
  }

  function measure() {
    if (!active) return;
    const width = innerWidth;
    const height = innerHeight;
    if (active.width !== width || active.height !== height) {
      active.width = width;
      active.height = height;
      active.field = createInkField(width, height);
      // Soft pigment does not need full Retina resolution.
      resizeCanvas(width, height);
    }
    active.surfaces.forEach(surface => {
      const rect = surface.element.getBoundingClientRect();
      surface.distance = active.field.distance(clamp(rect.left + rect.width / 2, 0, width), clamp(rect.top + rect.height / 2, 0, height));
    });
    if (active.portrait) {
      active.portraitRect = active.portrait.getBoundingClientRect();
      active.mask.setAttribute('width', active.portraitRect.width + 24);
      active.mask.setAttribute('height', active.portraitRect.height + 24);
      const rect = active.portraitRect;
      active.portraitReach = Math.max(...[[rect.left, rect.top], [rect.right, rect.top], [rect.left, rect.bottom], [rect.right, rect.bottom]]
        .map(([x, y]) => active.field.distance(x, y))) + active.field.feather;
    }
    geometryDirty = false;
  }

  function draw(now) {
    if (!active) return;
    if (geometryDirty) measure();
    const progress = clamp((now - active.start) / 960);
    const { field, target } = active;
    renderer.draw(field, progress, target);
    const radius = field.radius(progress);

    // Batch all layout reads in measure(), then perform only writes here.
    active.surfaces.forEach(({ element, distance }) => {
      const covered = radius - distance >= field.feather * 0.05;
      const next = covered ? target : active.from;
      if (element.dataset.inkTheme !== next) element.dataset.inkTheme = next;
    });
    if (active.portraitLayer) {
      const rect = active.portraitRect;
      if (radius >= active.portraitReach) {
        active.portraitLayer.style.maskImage = 'none';
        if (!active.portraitComplete) {
          // The copy and original cast different shadows. Hand back while the
          // ink is still travelling, then fade out the duplicate, not at cleanup.
          active.portrait.style.transition = 'box-shadow 180ms ease-out';
          active.portrait.dataset.inkTheme = target;
          active.portraitLayer.style.transition = 'opacity 180ms ease-out';
          active.portraitLayer.style.opacity = '0';
          active.portraitComplete = true;
        }
      } else if (rect.bottom > 0 && rect.top < innerHeight) {
        active.portraitLayer.style.maskImage = 'url(#portrait-ink-mask)';
        const points = field.points(radius);
        active.maskPath.setAttribute('d', points.map((point, i) => `${i ? 'L' : 'M'}${(point.x - rect.left + 12).toFixed(1)},${(point.y - rect.top + 12).toFixed(1)}`).join('') + 'Z');
        active.maskBlur.setAttribute('stdDeviation', (field.feather * 0.24).toFixed(1));
      }
    }
    if (progress < 1) frame = requestAnimationFrame(draw);
    else settle(target);
  }

  function transition(target) {
    if (active) settle(active.target);
    if (reducedMotion.matches || document.hidden) return settle(target);
    warmup();
    if (!renderer || renderer.gl.isContextLost()) return settle(target);
    const portrait = document.querySelector('.ink-portrait--art');
    let portraitLayer = null;
    let maskSVG = null, maskPath = null, maskBlur = null, mask = null;
    if (portrait) {
      const copy = portrait.cloneNode(true);
      copy.classList.add('ink-portrait--copy');
      copy.dataset.inkTheme = target;
      copy.querySelector('img').alt = '';
      portraitLayer = document.createElement('div');
      portraitLayer.className = 'portrait-transition';
      const ns = 'http://www.w3.org/2000/svg';
      const svg = (name, attributes = {}) => {
        const element = document.createElementNS(ns, name);
        Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
        return element;
      };
      maskSVG = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
      maskSVG.style.position = 'absolute';
      const defs = svg('defs');
      const filter = svg('filter', { id: 'portrait-ink-feather', x: '-30%', y: '-30%', width: '160%', height: '160%', 'color-interpolation-filters': 'sRGB' });
      maskBlur = svg('feGaussianBlur', { stdDeviation: 10 });
      filter.append(maskBlur);
      mask = svg('mask', { id: 'portrait-ink-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1024, height: 1024 });
      maskPath = svg('path', { fill: 'white', filter: 'url(#portrait-ink-feather)' });
      mask.append(maskPath);
      defs.append(filter, mask);
      maskSVG.append(defs);
      document.body.append(maskSVG);
      portraitLayer.style.maskImage = 'url(#portrait-ink-mask)';
      portraitLayer.setAttribute('aria-hidden', 'true');
      portraitLayer.inert = true;
      portraitLayer.append(copy);
      portrait.append(portraitLayer);
    }
    active = { target, from: mode(), start: performance.now(), width: 0, height: 0, portrait, portraitLayer, maskSVG, maskPath, maskBlur, mask,
      surfaces: [...document.querySelectorAll(surfaceSelector)].map(element => ({ element })),
    };
    // Commit the real page theme before the animation. Freeze only the surfaces
    // following the front. Unlisted decorations must not jump at cleanup.
    active.surfaces.forEach(({ element }) => { element.dataset.inkTheme = active.from; });
    if (portrait) portrait.dataset.inkTheme = active.from;
    root.dataset.theme = target;
    measure();
    renderer.draw(active.field, 0, target);
    active.start = performance.now();
    root.classList.add('theme-ink-active');
    canvas.hidden = false;
    geometryDirty = false;
    updateButtons(target);
    frame = requestAnimationFrame(draw);
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    transition((active?.target || mode()) === 'dark' ? 'light' : 'dark');
  }));
  addEventListener('scroll', () => { geometryDirty = true; }, { passive: true });
  addEventListener('resize', () => { geometryDirty = true; }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) settle(active.target); });
  reducedMotion.addEventListener('change', () => { if (active) settle(active.target); });
  addEventListener('pagehide', () => { if (active) settle(active.target); });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer = null;
    unavailable = true;
    if (active) settle(active.target);
  });
  canvas.addEventListener('webglcontextrestored', () => { unavailable = false; warmup(); });
  addEventListener('storage', event => {
    if (event.key === 'ink_theme' && (event.newValue === 'light' || event.newValue === 'dark')) settle(event.newValue);
  });
  updateButtons(mode());
}
