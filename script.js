/* =========================================================
   InkPenguin · 墨企鵝 — interactions
   ========================================================= */
(function () {
  'use strict';

  /* ---------- theme toggle: procedural WebGL ink diffusion ---------- */
  const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  const setThemeAttr = mode => {
    document.documentElement.setAttribute('data-theme', mode === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem('ink_theme', mode); } catch (e) {}
  };
  let themeLayer = null;
  let pendingTheme = null;
  let themeFallback = 0;
  let themeFrame = 0;
  let portraitSwitched = false;
  const finishThemeTransition = () => {
    if (!themeLayer || !pendingTheme) return;
    clearTimeout(themeFallback);
    cancelAnimationFrame(themeFrame);
    setThemeAttr(pendingTheme);
    document.documentElement.classList.toggle('portrait-dark', pendingTheme === 'dark');
    document.documentElement.classList.remove('theme-ink-active');
    themeLayer.remove();
    themeLayer = null;
    pendingTheme = null;
  };

  const compileShader = (gl, type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const createInkRenderer = (canvas, target) => {
    const gl = canvas.getContext('webgl', {
      alpha: true, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: true, powerPreference: 'high-performance'
    });
    if (!gl) return null;

    const vertexSource = `
      attribute vec2 a_position;
      void main(){ gl_Position=vec4(a_position,0.0,1.0); }
    `;
    const fragmentSource = `
      precision mediump float;
      uniform vec2 u_resolution;
      uniform float u_progress;
      uniform float u_direction;

      float hash(vec2 p){
        return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),
                   mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);
      }
      float fbm(vec2 p){
        float v=0.0, a=0.5;
        for(int i=0;i<4;i++){
          v+=a*noise(p);
          p=p*2.03+vec2(17.1,9.2);
          a*=0.5;
        }
        return v;
      }
      void main(){
        vec2 uv=gl_FragCoord.xy/u_resolution;
        float aspect=u_resolution.x/u_resolution.y;
        float broad=fbm(uv*5.0+vec2(u_progress*0.17,-u_progress*0.11));
        float fine=fbm(uv*13.0+vec2(4.3,8.7));
        vec2 p=uv-0.5;
        p.x*=aspect;
        float maxD=length(vec2(0.5*aspect,0.5));
        float radius=mix(-0.13,maxD+0.32,u_progress);
        float field=radius-(length(p)+(broad-0.5)*0.18+(fine-0.5)*0.045);
        float core=smoothstep(-0.012,0.045,field);
        float wash=smoothstep(-0.12,0.012,field)*(1.0-core);
        float reveal=core+wash*(0.18+0.36*broad);
        if(u_progress>0.965) reveal=1.0;
        vec3 dark=mix(vec3(0.075,0.066,0.061),vec3(0.25,0.225,0.20),
                      clamp(wash*(0.4+0.6*broad),0.0,1.0));
        vec3 paper=mix(vec3(0.957,0.937,0.894),vec3(0.89,0.855,0.79),
                       wash*(0.25+0.35*broad));
        vec3 oldBackground=mix(paper,dark,u_direction);
        vec3 targetBackground=mix(dark,paper,u_direction);
        gl_FragColor=vec4(mix(oldBackground,targetBackground,reveal),1.0);
      }
    `;
    const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) return null;
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1
    ]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const resolution = gl.getUniformLocation(program, 'u_resolution');
    const progress = gl.getUniformLocation(program, 'u_progress');
    gl.uniform1f(gl.getUniformLocation(program, 'u_direction'), target === 'light' ? 1 : 0);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const width = Math.round(innerWidth*dpr);
      const height = Math.round(innerHeight*dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width=width;
        canvas.height=height;
        gl.viewport(0,0,width,height);
      }
      gl.uniform2f(resolution,width,height);
    };
    return value => {
      resize();
      gl.uniform1f(progress,value);
      gl.drawArrays(gl.TRIANGLES,0,6);
    };
  };

  const runThemeTransition = target => {
    const reduce = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (themeLayer) finishThemeTransition();
    pendingTheme = target;
    portraitSwitched = false;
    themeLayer = document.createElement('canvas');
    themeLayer.className = 'theme-ink-canvas';
    themeLayer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(themeLayer);
    const render = createInkRenderer(themeLayer, target);
    if (!render) {
      finishThemeTransition();
      return;
    }
    render(0);
    document.documentElement.classList.toggle('portrait-dark', currentTheme() === 'dark');
    document.documentElement.classList.add('theme-ink-active');
    void document.body.offsetWidth;
    setThemeAttr(target);
    const duration = reduce ? 260 : 960;
    const start = performance.now();
    const draw = now => {
      if (!themeLayer) return;
      const raw = Math.min(1,(now-start)/duration);
      const eased = 1-Math.pow(1-raw,1.8);
      render(eased);
      if (!portraitSwitched) {
        const portrait = document.querySelector('.ink-portrait--art');
        if (portrait) {
          const rect = portrait.getBoundingClientRect();
          const dx = ((rect.left+rect.width/2)/innerWidth-0.5)*(innerWidth/innerHeight);
          const dy = (rect.top+rect.height/2)/innerHeight-0.5;
          const maxD = Math.hypot(0.5*(innerWidth/innerHeight),0.5);
          const touchAt = (Math.hypot(dx,dy)+0.13)/(maxD+0.45);
          if (eased >= touchAt) {
            document.documentElement.classList.toggle('portrait-dark',target === 'dark');
            portraitSwitched = true;
          }
        }
      }
      if (raw < 1) themeFrame=requestAnimationFrame(draw);
      else finishThemeTransition();
    };
    themeFrame=requestAnimationFrame(draw);
    themeFallback=window.setTimeout(finishThemeTransition,duration+300);
  };
  [document.getElementById('themeToggle'), document.getElementById('themeToggleMobile')].forEach(btn => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (themeLayer) finishThemeTransition();
      runThemeTransition(currentTheme() === 'dark' ? 'light' : 'dark');
    });
  });

  /* ---------- brush landing: a small ink bloom on every primary click ---------- */
  document.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const ink = document.createElement('span');
    ink.className = 'click-ink' + (currentTheme() === 'dark' ? ' click-ink--dark' : '');
    ink.style.left = event.clientX + 'px';
    ink.style.top = event.clientY + 'px';
    ink.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ink);
    ink.addEventListener('animationend', () => ink.remove(), { once: true });
  }, { passive: true });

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
      menu.setAttribute('aria-hidden', String(!open));
      document.body.style.overflow = open ? 'hidden' : '';
    });
    menu.querySelectorAll('a').forEach(a =>
      a.addEventListener('click', () => {
        menu.classList.remove('open');
        toggle.classList.remove('open');
        menu.setAttribute('aria-hidden', 'true');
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

  /* ---------- work cards: let the ink bloom from the pointer ---------- */
  document.querySelectorAll('.work-card').forEach(card => {
    const setInkOrigin = event => {
      const rect = card.getBoundingClientRect();
      const spread = 0.28; // matches the negative inset of .wc-ink
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      card.style.setProperty('--ink-card-x', ((spread + x) / (1 + spread * 2) * 100) + '%');
      card.style.setProperty('--ink-card-y', ((spread + y) / (1 + spread * 2) * 100) + '%');
    };
    card.addEventListener('pointerenter', setInkOrigin);
  });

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
