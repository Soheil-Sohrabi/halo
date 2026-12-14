(() => {
  const TAU = Math.PI * 2;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const range = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const eout = t => 1 - Math.pow(1 - t, 3);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const body = document.body;
  const T = t => reduce ? 0 : t;               // animation clock (frozen for reduced motion)
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (!location.hash) scrollTo(0, 0);

  // write a style only when it changes (no needless style recalcs every frame)
  const setS = (el, prop, v) => { const k = '_' + prop; if (el[k] !== v) { el[k] = v; el.style[prop] = v; } };

  /* ---------------- canvas sizing: sharp on retina, capped on 4K ---------------- */
  const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
  const BUDGET = 5.2e6; // max backing-store pixels per canvas
  function sizeCanvas(c, w, h) {
    w = Math.max(1, w); h = Math.max(1, h);
    const d = Math.min(DPR_MAX, Math.sqrt(BUDGET / (w * h)));
    const W = Math.round(w * d), H = Math.round(h * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    c._d = d;
  }
  function wipe(ctx) {
    const c = ctx.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(c._d || 1, 0, 0, c._d || 1, 0, 0);
  }

  /* ---------------- pointer ---------------- */
  const mouse = { x: innerWidth * .6, y: innerHeight * .3, nx: 0, ny: 0, sx: 0, sy: 0, vx: 0, vy: 0, px: 0, py: 0, on: false, tap: false };
  const cursor = $('.cursor');
  let cx = mouse.x, cy = mouse.y;
  addEventListener('pointermove', e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.nx = e.clientX / innerWidth * 2 - 1;
    mouse.ny = e.clientY / innerHeight * 2 - 1;
    mouse.on = true;
  }, { passive: true });
  addEventListener('pointerdown', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = mouse.tap = true; }, { passive: true });
  document.addEventListener('pointerover', e => {
    cursor.classList.toggle('hot', !!e.target.closest('a,button'));
    cursor.classList.toggle('pen', !!e.target.closest('.ink'));
  });

  /* ---------------- light: neon stroke + sparkle (no shadowBlur = cheap) ---------------- */
  const PASSES = [[30, .03], [17, .065], [9, .14], [4.4, .45], [1.9, 1]];
  function glowStroke(ctx, runs, k = 1, alpha = 1, sparkle = true) {
    if (alpha <= .003) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, a] of PASSES) {
      ctx.lineWidth = w * k;
      ctx.strokeStyle = `rgba(240,242,255,${a * alpha})`;
      ctx.beginPath();
      for (const run of runs) {
        if (run.length < 2) continue;
        ctx.moveTo(run[0][0], run[0][1]);
        for (let i = 1; i < run.length; i++) ctx.lineTo(run[i][0], run[i][1]);
      }
      ctx.stroke();
    }
    if (sparkle && !reduce) {
      ctx.fillStyle = '#fff';
      for (const run of runs) for (let i = 0; i < run.length; i += 3) {
        if (Math.random() > .5) continue;
        const j = 9 * k, s = Math.random() * 1.7 * k + .4;
        ctx.globalAlpha = Math.random() * .9 * alpha;
        ctx.fillRect(run[i][0] + (Math.random() - .5) * j, run[i][1] + (Math.random() - .5) * j, s, s);
      }
    }
    ctx.restore();
  }

  // star flare sprite, rendered once
  const flareImg = (() => {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), m = S / 2;
    g.globalCompositeOperation = 'lighter';
    const r = g.createRadialGradient(m, m, 0, m, m, m * .42);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.1, 'rgba(255,255,255,.9)');
    r.addColorStop(.35, 'rgba(225,230,255,.25)'); r.addColorStop(1, 'rgba(225,230,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
    const ray = (len, th, rot, a) => {
      g.save(); g.translate(m, m); g.rotate(rot);
      const l = g.createLinearGradient(-len, 0, len, 0);
      l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(.5, `rgba(255,255,255,${a})`); l.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = l;
      g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -th, len, 0); g.quadraticCurveTo(0, th, -len, 0); g.fill();
      g.restore();
    };
    ray(m * .98, 9, 0, 1); ray(m * .9, 9, Math.PI / 2, 1);
    ray(m * .36, 4, Math.PI / 4, .6); ray(m * .36, 4, -Math.PI / 4, .6);
    return c;
  })();
  function flare(ctx, x, y, s = 1, a = 1) {
    if (a <= .003 || s <= 0) return;
    const size = 240 * s;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a;
    ctx.drawImage(flareImg, x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  function project(x, y, z, rx, ry, rz, persp) {
    const cyr = Math.cos(ry), syr = Math.sin(ry);
    const x1 = x * cyr + z * syr, z1 = -x * syr + z * cyr;
    const c = Math.cos(rx), s = Math.sin(rx);
    const y2 = y * c - z1 * s, z2 = y * s + z1 * c;
    const cz = Math.cos(rz), sz = Math.sin(rz);
    const f = persp / (persp - z2);
    return [(x1 * cz - y2 * sz) * f, (x1 * sz + y2 * cz) * f, z2];
  }
  function splitRuns(pts, ox = 0, oy = 0) {
    const front = [], back = [];
    let cur = null, curF = null;
    for (const p0 of pts) {
      const p = [p0[0] + ox, p0[1] + oy, p0[2]];
      const f = p[2] >= 0;
      if (f !== curF) { if (cur) cur.push(p); cur = [p]; curF = f; (f ? front : back).push(cur); }
      else cur.push(p);
    }
    return { front, back };
  }
  function ring(R, rx, ry, rz, prog = 1, n = 200, start = 0) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = start + (i / n) * TAU * prog;
      const w = 1 + Math.sin(a * 3) * .012;
      pts.push(project(Math.cos(a) * R * w, 0, Math.sin(a) * R * w, rx, ry, rz, R * 7));
    }
    return pts;
  }

  // body cut-out of the statue: the far half of a ring is erased where the body is,
  // so it reads as passing behind him (the photo itself is opaque)
  const matte = new Image(); matte.decoding = 'async'; matte.src = 'img/statue-matte.webp';

  /* ---------------- stage: back canvas / statue / [pix] / front canvas ---------------- */
  const ANCHOR = { x: .56, y: .40 }; // where the halo sits on the statue image
  class Stage {
    constructor(el, anchor = ANCHOR) {
      this.el = el; this.anchor = anchor;
      this.back = $('.back', el); this.front = $('.front', el);
      this.bctx = this.back.getContext('2d'); this.fctx = this.front.getContext('2d');
      this.img = $('.statue', el);
      this.water = new Halo.Water($('.water', el), this.img, matte);
      this.visible = false;
      new IntersectionObserver(([e]) => this.visible = e.isIntersecting, { rootMargin: '80px' }).observe(el.closest('.scene'));
      new ResizeObserver(() => this.resize()).observe(el);
      this.img.addEventListener('load', () => this.resize());
      this.resize();
    }
    resize() {
      this.w = this.el.offsetWidth; this.h = this.el.offsetHeight;
      sizeCanvas(this.back, this.w, this.h); sizeCanvas(this.front, this.w, this.h);
      const i = this.img;
      this.ih = i.offsetHeight || this.h; this.iw = i.offsetWidth || this.ih * .745;
      this.ix = i.offsetLeft; this.iy = i.offsetTop;
      this.ax = this.ix + this.iw * this.anchor.x; this.ay = this.iy + this.ih * this.anchor.y;
      this.k = clamp(this.iw / 640, .5, 1.7);
      this.water.size(this.w, this.h);
      if (this.onResize) this.onResize();
    }
    clear() { wipe(this.bctx); wipe(this.fctx); }
  }
  // one screen per section: animations run on a clock from the moment a section arrives,
  // and a section only reacts to its own position while it is sliding out (leave 0 → 1)
  const arrive = {};
  const since = id => reduce ? 99 : (performance.now() - (arrive[id] || 0)) / 1000;
  const leave = sec => reduce ? 0 : clamp(-sec.getBoundingClientRect().top / innerHeight, 0, 1);

  const tmpC = document.createElement('canvas'), tctx = tmpC.getContext('2d');
  Stage.prototype.behind = function (draw) {
    sizeCanvas(tmpC, this.w, this.h); wipe(tctx);
    draw(tctx);
    if (matte.complete && matte.naturalWidth) {
      tctx.save(); tctx.globalCompositeOperation = 'destination-out';
      tctx.drawImage(matte, this.ix, this.iy, this.iw, this.ih);
      tctx.restore();
    }
    const f = this.fctx; f.save(); f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = 'lighter';
    f.drawImage(tmpC, 0, 0); f.restore();
  };

  // the pointer touching a rope: ripples run along it and drops fly off
  let lastT = 0, dt = 0;
  const near = new WeakMap();
  Stage.prototype.touch = function (ropes, calm) {
    if (reduce) return;
    const b = this.front.getBoundingClientRect(), q = b.width / this.w || 1;
    const mx = (mouse.x - b.left) / q, my = (mouse.y - b.top) / q, vx = mouse.vx / q, vy = mouse.vy / q, sp = Math.hypot(vx, vy);
    for (const r of ropes) {
      let best = 1e9, at = 0;
      r.pts.forEach((p, i) => { const d = Math.hypot(p[0] - mx, p[1] - my); if (d < best) { best = d; at = i; } });
      const hit = best < 34 * this.k, was = near.get(r.wave);
      near.set(r.wave, hit);
      if (hit && mouse.on) {
        const p = r.pts[at], f = at / r.pts.length, push = clamp(sp, 0, 1400);
        if (!was || mouse.tap) { r.wave.kick(f, 420 + push * .25); this.water.splash(p, calm ? 8 : 70, vx * .5, vy * .5, this.k); }
        else if (sp > 40) { r.wave.kick(f, (Math.random() < .5 ? -1 : 1) * push * .12); this.water.splash(p, Math.min(calm ? 1 : 10, sp / 80 | 0), vx * .55, vy * .55, this.k); }
      }
      // now and then a drop lets go of the lowest part
      if (Math.random() < dt * .9) { const p = r.pts[Math.random() * r.pts.length | 0]; if (p[2] > 0) this.water.drops.push({ x: p[0], y: p[1] + 6 * this.k, vx: 0, vy: 10, r: (2 + Math.random() * 2) * this.k, s: 1, life: 0 }); }
      r.wave.step(dt);
    }
  };
  Stage.prototype.pour = function (ropes, t, fade) { this.water.render(ropes, [this.ix, this.iy, this.iw, this.ih], T(t) / 1000 + 4, dt, this.k, fade); };

  /* ---------------- floating faceted rocks ---------------- */
  const rocksC = $('.rocks'), rctx = rocksC.getContext('2d');
  const rocks = Array.from({ length: 17 }, (_, i) => {
    const n = 5 + (Math.random() * 3 | 0);
    const verts = Array.from({ length: n }, (_, k) => {
      const a = k / n * TAU + (Math.random() - .5) * .6;
      return [Math.cos(a) * (.6 + Math.random() * .4), Math.sin(a) * (.6 + Math.random() * .4)];
    });
    return {
      x: Math.random(), y: Math.random() * 1.4 - .2,
      r: i < 3 ? 46 + Math.random() * 38 : i < 7 ? 16 + Math.random() * 14 : 4 + Math.random() * 9,
      d: .15 + Math.random() * .85, rot: Math.random() * TAU, vr: (Math.random() - .5) * .00035,
      inner: [(Math.random() - .5) * .5, (Math.random() - .5) * .5], verts, bob: Math.random() * TAU
    };
  });
  function drawRocks(t) {
    sizeCanvas(rocksC, innerWidth, innerHeight);
    wipe(rctx);
    const W = innerWidth, H = innerHeight, sy = scrollY, L = -.9, rs = W < 700 ? .6 : W > 2400 ? 1.8 : 1;
    for (const k of rocks) {
      const x = k.x * W + mouse.sx * 24 * k.d;
      let y = k.y * H - sy * .16 * k.d + Math.sin(T(t) * .0005 + k.bob) * 8 + mouse.sy * 14 * k.d;
      y = ((y % (H * 1.4)) + H * 1.4) % (H * 1.4) - H * .2;
      const rot = k.rot + T(t) * k.vr, cr = Math.cos(rot), sr = Math.sin(rot), R = k.r * rs;
      const P = k.verts.map(([vx, vy]) => [x + (vx * cr - vy * sr) * R, y + (vx * sr + vy * cr) * R]);
      const I = [x + (k.inner[0] * cr - k.inner[1] * sr) * R, y + (k.inner[0] * sr + k.inner[1] * cr) * R];
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        const lit = Math.max(0, Math.cos(Math.atan2((a[1] + b[1]) / 2 - y, (a[0] + b[0]) / 2 - x) - L));
        const v = 18 + lit * 50 * (.4 + k.d * .6) | 0;
        rctx.fillStyle = `rgba(${v},${v + 3 | 0},${v * 1.18 + 5 | 0},${.5 + k.d * .4})`;
        rctx.beginPath(); rctx.moveTo(I[0], I[1]); rctx.lineTo(a[0], a[1]); rctx.lineTo(b[0], b[1]); rctx.closePath(); rctx.fill();
      }
    }
  }

  /* ---------------- preloader (reel: ~0.6 s stroke, ~0.35 s flash) ---------------- */
  const loader = $('.loader'), lc = $('canvas', loader), lctx = lc.getContext('2d');
  let loadStart = 0, loaderDone = false, heroStart = 0;
  function finishLoader(now) {
    loaderDone = true; loader.classList.add('out');

    setTimeout(() => loader.remove(), 600);
  }
  function drawLoader(t) {
    if (!loadStart) loadStart = t;
    const e = (t - loadStart) / 1000;
    const W = innerWidth, H = innerHeight;
    sizeCanvas(lc, W, H); wipe(lctx);
    // the halo bloom plays over the page: the headline and button are never hidden
    const R = Math.min(W, H) * .17, ox = hero.ax || W / 2, oy = hero.ay || H * .48;
    const f = range(e, 0, .7);
    if (f > 0) {
      lctx.save(); lctx.globalCompositeOperation = 'lighter';
      const rr = lerp(R * .4, Math.max(W, H) * .8, eout(f));
      const g = lctx.createRadialGradient(ox, oy, 0, ox, oy, rr);
      g.addColorStop(0, `rgba(255,255,255,${.42 * (1 - f)})`);
      g.addColorStop(.45, `rgba(245,246,255,${.2 * (1 - f)})`);
      g.addColorStop(1, 'rgba(245,246,255,0)');
      lctx.fillStyle = g; lctx.fillRect(0, 0, W, H);
      lctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const q = clamp(f * 1.25 - i * .1, 0, 1);
        if (!q) continue;
        lctx.strokeStyle = `rgba(255,255,255,${(1 - q) * .85})`;
        lctx.beginPath(); lctx.arc(ox, oy, R * (.9 + q * 3.4 + i * .22), 0, TAU); lctx.stroke();
      }
      lctx.restore();
    }
    if (e > .7 && !loaderDone) finishLoader(t);
  }
  // the intro never blocks: it is click-through, ends on any input, has a timer fallback
  // (rAF can stall in background tabs), and is skipped on repeat visits and deep links
  let seen = false; try { seen = sessionStorage.getItem('halo-seen') === '1'; sessionStorage.setItem('halo-seen', '1'); } catch (e) {}
  if (reduce || seen || location.hash) { loader.remove(); loaderDone = true; }
  else {
    const skip = () => { if (!loaderDone) finishLoader(performance.now()); };
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(ev => addEventListener(ev, skip, { once: true, passive: true }));
    setTimeout(skip, 1100);
  }

  /* ---------------- font swaps ---------------- */
  if (!reduce) $$('[data-swap]').forEach((el, i) => {
    setInterval(() => {
      el.style.filter = 'opacity(.15)';
      setTimeout(() => { el.classList.toggle('bl'); el.style.filter = ''; }, 90);
    }, 1500 + i * 230);
  });

  /* ---------------- I · hero ---------------- */
  const heroSec = $('#hero'), cam = $('.cam', heroSec);
  // the orbit sits on the shoulders / back of the head, as in the reel
  const hero = new Stage($('[data-stage="hero"]'), { x: .6, y: .36 });
  hero.onResize = () => { cam.style.transformOrigin = `${hero.ax}px ${hero.ay}px`; };
  hero.onResize();
  const heroTitle = $('.hero-copy');
  // tiltX < 0: seen from slightly above, so the near half is the lower arc (in front of
  // the face and chest) and the far half rises behind the head and back
  const heroWave = new Halo.Wave(220);
  let tiltZ = -.4, tiltX = -.3, heroZ = 0;
  function sceneHero() {
    heroZ = ease(leave(heroSec));
    setS(cam, 'transform', `scale(${(1 + heroZ * 1.2).toFixed(4)})`);
    const o = range(heroZ, 0, .35);
    setS(heroTitle, 'opacity', (1 - o).toFixed(3));
    setS(heroTitle, 'translate', `${(-o * 120).toFixed(1)}px 0`);
    body.classList.toggle('scrolled', scrollY > 30);
  }
  function drawHero(t) {
    const S = hero; S.clear();
    const prog = reduce ? 1 : eout(clamp(since('hero') / .9, 0, 1));
    const R = Math.min(S.iw * .44, innerWidth * .44) * (1 + heroZ * .2);
    tiltZ = lerp(tiltZ, -.4 + mouse.sx * .08, .05);
    tiltX = lerp(tiltX, -.3 - mouse.sy * .06, .05);
    const P = R * 7, start = 2.2;
    const pts = ring(R, tiltX, 0, tiltZ, prog, 220, start).map(([x, y, z]) => [x + S.ax, y + S.ay, z]);
    if (S.water.ok) {
      const ropes = [{ pts, wave: heroWave, open: prog < 1 }];
      S.touch(ropes); S.pour(ropes, t, 1);
    }
    // the spark travels the ring in a continuous loop, behind the body and back out in front
    const sa = reduce ? .9 : start + TAU * prog + T(t) * .0011;
    const sp = project(Math.cos(sa) * R, 0, Math.sin(sa) * R, tiltX, 0, tiltZ, P);
    const fs = (.62 + Math.sin(T(t) * .004) * .05) * prog;
    const { front, back } = S.water.ok ? { front: [], back: [] } : splitRuns(pts);
    S.behind(c => {
      glowStroke(c, back, 1.1);
      if (sp[2] < 0) flare(c, sp[0] + S.ax, sp[1] + S.ay, fs * .8);
    });
    glowStroke(S.fctx, front, 1.1);
    if (sp[2] >= 0) flare(S.fctx, sp[0] + S.ax, sp[1] + S.ay, fs);
  }

  /* ---------------- II · code ---------------- */
  // plays on arrival: the white flood shrinks into a screen, the code types itself,
  // the fresco fades in, the camera pushes in on the gap between the fingers, the spark lights
  const codeSec = $('#code');
  const screen = $('.screen', codeSec), adam = $('.adam', codeSec), cspark = $('.spark', codeSec);
  const codeTitle = $('.code-title'), codeNote = $('.code-note');
  const typers = $$('[data-type]', codeSec).map((el, i) => ({ el, full: el.textContent, n: -1, a: .45 + i * .35, b: 2.1 + i * .35 }));
  typers.forEach(ty => ty.el.textContent = '');
  const GAP = { x: .378, y: .44 }, AR = 3533 / 1685;
  let adamBase = 1, codeVisible = false;
  new IntersectionObserver(([e]) => codeVisible = e.isIntersecting).observe(codeSec);
  // the 1 MB fresco loads only when the reader approaches it
  // (after the page has loaded: on first scroll, or when the browser is idle)
  let adamOn = false;
  const loadAdam = () => { if (adamOn) return; adamOn = true; adam.srcset = adam.dataset.srcset; adam.src = adam.dataset.src; };
  addEventListener('scroll', loadAdam, { once: true, passive: true });
  addEventListener('load', () => setTimeout(() => (window.requestIdleCallback || setTimeout)(loadAdam, { timeout: 2500 }), 1200));
  if (location.hash) loadAdam();
  const sizeAdam = () => { adamBase = Math.round(innerWidth * 1.3); adam.style.width = adamBase + 'px'; };
  sizeAdam(); addEventListener('resize', sizeAdam);
  function sceneCode(t) {
    if (!codeVisible) return;
    const s = since('code'), W = innerWidth, H = innerHeight, mob = W <= 768;
    const bw0 = (mob ? .76 : W <= 1024 ? .46 : .34) * W, bh0 = (mob ? .32 : .4) * H;
    const shrink = ease(range(s, .1, 1.05));
    const w = lerp(W, bw0, shrink), h = lerp(H, bh0, shrink);
    setS(screen, 'width', w.toFixed(1) + 'px'); setS(screen, 'height', h.toFixed(1) + 'px');
    setS(screen, 'top', lerp(50, mob ? 47 : 46, shrink).toFixed(2) + '%');
    // creation of adam, framed on the gap between the fingers
    const zoom = lerp(1.15, 2.5, ease(range(s, 1.9, 3.4)));
    const bw = Math.max(w, h * AR) * zoom, bh = bw / AR;
    setS(adam, 'transform', `translate(${(w / 2 - GAP.x * bw).toFixed(1)}px,${(h / 2 - GAP.y * bh).toFixed(1)}px) scale(${(bw / adamBase).toFixed(4)})`);
    setS(adam, 'opacity', range(s, .8, 1.4).toFixed(3));
    setS(cspark, 'opacity', range(s, 3.1, 3.6).toFixed(3));
    cspark.style.transform = `scale(${(1 + Math.sin(T(t) * .006) * .18).toFixed(3)})`;
    for (const ty of typers) {
      const n = Math.round(ty.full.length * range(s, ty.a, ty.b));
      if (n !== ty.n) {
        ty.n = n; ty.el.textContent = ty.full.slice(0, n);
        if (n > 0 && n < ty.full.length) { const c = document.createElement('span'); c.className = 'caret'; ty.el.appendChild(c); }
      }
    }
    const to = range(s, .35, 1).toFixed(3);
    setS(codeTitle, 'opacity', to); setS(codeNote, 'opacity', to);
  }

  /* ---------------- III · yours ---------------- */
  const ySec = $('#yours');
  const yours = new Stage($('[data-stage="yours"]'));
  const yCopy = $('.y-copy', ySec);
  const ink = $('.ink', ySec), ictx = ink.getContext('2d');
  const pix = $('.pix', ySec), pctx = pix.getContext('2d');
  const ptsEl = $('[data-pts]'), statusEl = $('[data-status]');
  const loops = [];
  let drawing = null, closing = null, yP = 0, cells = null;
  const sizeY = () => { sizeCanvas(ink, ink.offsetWidth, ink.offsetHeight); sizeCanvas(pix, pix.offsetWidth, pix.offsetHeight); cells = null; };
  new ResizeObserver(sizeY).observe(ink);
  new ResizeObserver(sizeY).observe(pix);

  function addLoop(pts, born, phase = 0) {
    const speed = (.00045 + Math.random() * .0003) * (Math.random() < .5 ? -1 : 1);
    loops.push({ pts, speed, phase: phase - born * speed, tilt: (Math.random() - .5) * .25, born, wave: new Halo.Wave(pts.length - 1) });
    if (loops.length > 12) loops.shift();
    syncUndo();
  }
  function syncUndo() { const b = $('[data-undo]'); if (b) b.disabled = !loops.length && !closing; }
  function ellipseLoop(a, b, rot, dx = 0, dy = 0) {
    const pts = [];
    for (let i = 0; i <= 140; i++) {
      const t = i / 140 * TAU;
      const x = Math.cos(t) * a + Math.sin(t * 3) * .02, y = Math.sin(t) * b;
      pts.push([x * Math.cos(rot) - y * Math.sin(rot) + dx, x * Math.sin(rot) + y * Math.cos(rot) + dy]);
    }
    return pts;
  }
  addLoop(ellipseLoop(1.0, .3, -.3, .04, -.02), -1e4, .2);
  addLoop(ellipseLoop(.84, .24, -.1, 0, .14), -1e4, 1.4);
  function randomLoop() {
    const a = .55 + Math.random() * .45, b = .2 + Math.random() * .35, k = Math.random() < .5 ? 1 : 2, rot = (Math.random() - .5) * 1.6;
    const pts = [];
    for (let i = 0; i <= 140; i++) {
      const t = i / 140 * TAU, x = Math.cos(t) * a, y = Math.sin(t * k) * b;
      pts.push([x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    addLoop(pts, performance.now(), Math.random() * TAU);
  }
  function showPts(arr) {
    const last = arr.slice(-7).map(([x, y]) => `[${Math.round(x)}, ${Math.round(y)}]`);
    const rows = [];
    for (let i = 0; i < last.length; i += 3) rows.push('  ' + last.slice(i, i + 3).join(', ') + ',');
    ptsEl.textContent = rows.join('\n') + '\n  ...';
  }
  const local = e => { const r = ink.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const drawHint = $('[data-drawhint]'), liveEl = $('[data-live]'), penBtn = $('[data-pen]');
  const say = m => { statusEl.textContent = m; };
  const announce = m => { say(m); liveEl.textContent = m.replace('›', '').trim(); };
  let touched = false;
  const used = () => { touched = true; drawHint.classList.add('gone'); };
  const toastEl = $('[data-toast]'); let toastT = 0;
  const toast = m => { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2200); };
  let penOn = false;
  const setPen = v => {
    penOn = v; ySec.classList.toggle('pen-on', v);
    penBtn.setAttribute('aria-pressed', String(v));
    penBtn.textContent = v ? '✓ Done' : '✎ Draw';
    if (v) announce('› pen on · drag a loop · page scroll paused here');
  };
  penBtn.addEventListener('click', () => setPen(!penOn));
  ink.addEventListener('pointerdown', e => {
    ink.setPointerCapture(e.pointerId);
    const p = local(e);
    drawing = [p, [p[0] + .5, p[1] + .5]]; closing = null; used();
    say('› 1 pts · drawing');
  });
  ink.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = local(e), q = drawing[drawing.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 4) {
      drawing.push(p);
      const r = ink.getBoundingClientRect();
      showPts(drawing.map(([x, y]) => [x + r.left, y + r.top]));
      statusEl.textContent = `› ${drawing.length} pts · drawing`;
    }
  });
  const finish = () => {
    if (!drawing) return;
    if (drawing.length > 8) { closing = { pts: drawing, start: performance.now() }; syncUndo(); }
    else announce('› too short · drag a bigger loop');
    drawing = null;
  };
  ink.addEventListener('pointerup', finish);
  ink.addEventListener('pointercancel', finish);
  $('[data-clear]').addEventListener('click', () => {
    loops.length = 0; drawing = null; closing = null; syncUndo();
    ptsEl.textContent = '  // empty · draw a loop';
    announce('› cleared · 0 loops · draw a new one');
  });
  $('[data-undo]').addEventListener('click', () => {
    if (closing) closing = null; else loops.pop();
    syncUndo();
    announce(`› undone · ${loops.length} / 12 orbiting`);
  });
  $('[data-demo]').addEventListener('click', () => {
    randomLoop(); used();
    announce(`› loop added · ${loops.length} / 12 orbiting`); toast('✦ A new loop is orbiting');
  });

  // the statue breaks into squares as the section slides away (reel 14.8–15.9 s)
  function drawPix() {
    const q = range(yP, .05, .7);
    wipe(pctx);
    if (!q) return;
    const W = pix.offsetWidth, H = pix.offsetHeight, s = W < 600 ? 22 : W > 2400 ? 64 : 36;
    if (!cells) {
      cells = [];
      const ax = yours.ax / W, ay = yours.ay / H;
      for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
        const d = Math.hypot((x / W - ax) * 1.2, y / H - (ay + .35));
        cells.push([x, y, clamp(.15 + (1 - d) * .35 + Math.random() * .5, 0, 1), Math.random()]);
      }
    }
    for (const [x, y, th, r] of cells) {
      if (q > th) { pctx.fillStyle = '#030407'; pctx.fillRect(x, y, s, s); }
      else if (q > th - .12) {
        const v = 40 + r * 80 | 0;
        pctx.fillStyle = `rgba(${v},${v},${v + 5},${(.4 + r * .5).toFixed(2)})`;
        pctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      }
    }
  }
  function sceneYours() {
    yP = leave(ySec);
    const co = (1 - range(yP, 0, .3)).toFixed(3);
    setS(yCopy, 'opacity', co); setS(drawHint, 'opacity', co);
    if (penOn && (yP > .3 || !yours.visible)) setPen(false);
  }
  function drawYours(t) {
    const S = yours; S.clear(); wipe(ictx);
    const sc = S.iw * .5, ox = S.ax, oy = S.ay;
    const fadeAll = 1 - range(yP, .55, .95);
    let star = null;
    const backs = [], ropes = [], wet = S.water.ok;
    loops.forEach((L, li) => {
      const ry = T(t) * L.speed + L.phase;
      const a = clamp((t - L.born) / 500, 0, 1) * fadeAll;
      const pts = L.pts.map(([x, y]) => project(x * sc, y * sc, 0, L.tilt, ry, 0, sc * 6));
      if (wet) ropes.push({ pts: pts.map(([x, y, z]) => [x + ox, y + oy, z]), wave: L.wave, alpha: a });
      else { const { front, back } = splitRuns(pts, ox, oy); backs.push([back, a]); glowStroke(S.fctx, front, 1.15, a); }
      if (li === 0) {
        let best = null;
        for (const p of pts) if (p[2] > 0 && p[0] > 0 && (!best || p[1] < best[1])) best = p;
        if (best) star = [best[0] + ox, best[1] + oy];
      }
    });
    // far halves pass behind the body
    if (backs.length) S.behind(c => backs.forEach(([b, a]) => glowStroke(c, b, 1.15, a)));
    if (star) flare(S.fctx, star[0], star[1], (.7 + Math.sin(T(t) * .005) * .06), fadeAll);
    // example stroke: a dotted loop drawing itself until the reader draws their own
    if (!touched && !drawing) {
      const k = reduce ? 1 : eout(clamp((t % 2800) / 2000, 0, 1)), fadeE = reduce ? 1 : 1 - range(t % 2800, 2300, 2800);
      const c = S.fctx; c.save();
      c.setLineDash([2, 9]); c.lineCap = 'round'; c.lineWidth = 2.4;
      c.strokeStyle = `rgba(255,255,255,${(.8 * fadeE * fadeAll).toFixed(3)})`;
      c.beginPath();
      const a0 = -2.4, rot = -.32, ex = sc * 1.12, ey = sc * .42;
      let hx = 0, hy = 0;
      for (let i = 0; i <= 90; i++) {
        const a = a0 + i / 90 * TAU * k, x = Math.cos(a) * ex, y = Math.sin(a) * ey;
        hx = ox + x * Math.cos(rot) - y * Math.sin(rot); hy = oy + x * Math.sin(rot) + y * Math.cos(rot);
        i ? c.lineTo(hx, hy) : c.moveTo(hx, hy);
      }
      c.stroke(); c.setLineDash([]);
      if (!reduce && k < 1) {
        c.fillStyle = `rgba(255,255,255,${(.9 * fadeAll).toFixed(3)})`; c.beginPath(); c.arc(hx, hy, 7, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5; c.beginPath(); c.arc(hx, hy, 15, 0, TAU); c.stroke();
      }
      c.restore();
    }
    if (wet) S.touch(ropes, !!drawing);
    const pen = (P) => {
      if (!wet) return glowStroke(ictx, [P], 1.15);
      const ir = ink.getBoundingClientRect(), sr = S.el.getBoundingClientRect();
      ropes.push({ pts: P.map(([x, y]) => [x + ir.left - sr.left, y + ir.top - sr.top, 99]), open: true });
    };
    if (drawing && drawing.length > 1) pen(drawing);
    if (closing) {
      const k = clamp((t - closing.start) / 400, 0, 1);
      const P = closing.pts, a = P[P.length - 1], b = P[0];
      pen([...P, [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]]);
      statusEl.textContent = `› ${P.length} pts · closing loop · orbit in ${(0.4 * (1 - k)).toFixed(1)} s`;
      if (k >= 1) {
        const ir = ink.getBoundingClientRect(), sr = S.el.getBoundingClientRect();
        addLoop([...P, P[0]].map(([x, y]) => [((x + ir.left - sr.left) - ox) / sc, ((y + ir.top - sr.top) - oy) / sc]), t, 0);
        loops[loops.length - 1].born = t - 500;
        announce(`› ${P.length} pts · orbiting · ${loops.length} / 12 loops`); toast('✦ Your loop is orbiting');
        closing = null;
      }
    }
    if (wet) S.pour(ropes, t, fadeAll);
  }

  /* ---------------- IV · contact ---------------- */
  const cSec = $('#contact'), orbCore = $('.orb .core'), fls = $$('.orb .fl');
  function sceneContact() {
    const q = ease(range(since('contact'), .1, 1.3));
    setS(orbCore, 'transform', `scale(${lerp(1.6, .3, q).toFixed(4)})`);
    setS(orbCore, 'opacity', lerp(.75, 1, q).toFixed(3));
    fls.forEach(f => { setS(f, 'opacity', q.toFixed(3)); setS(f, 'transform', `translate(-50%,-50%) scale(${lerp(.2, 1, q).toFixed(3)})`); });
  }

  /* ---------------- hud, nav, menu ---------------- */
  if (matchMedia('(pointer:coarse)').matches) {
    $('#hero').dataset.hint = 'Swipe ↑'; $('#yours').dataset.hint = 'Tap ✎ Draw';
  }
  const scenes = $$('.scene');
  const labelEl = $('[data-label]'), hintEl = $('[data-hint]');
  const navLinks = $$('[data-nav]', $('.pill')), railLinks = $$('[data-rail]'), barEl = $('[data-bar]');
  const menuLinks = $$('#menu a'), menu = $('#menu'), menuBtn = $('.menu-btn'), mCta = $('.m-cta');
  const setMenu = open => {
    menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open));
    $('.mb-t').textContent = open ? 'Close' : 'Menu';
    if (open) menuLinks[0].focus(); else if (document.activeElement && menu.contains(document.activeElement)) menuBtn.focus();
  };
  menuBtn.addEventListener('click', () => setMenu(menu.hidden));
  menuLinks.forEach(a => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) setMenu(false); });
  let curScene = null;
  function chrome(t) {
    setS(rocksC, 'opacity', !reduce && curScene && curScene.id === 'code' ? '.2' : '1');
    const ctaOff = (curScene && curScene.id === 'contact') || penOn || !menu.hidden;
    if (mCta._off !== ctaOff) { mCta._off = ctaOff; mCta.classList.toggle('off', ctaOff); }
    const docH = document.documentElement.scrollHeight - innerHeight;
    setS(barEl, 'transform', `scaleX(${clamp(scrollY / Math.max(1, docH), 0, 1).toFixed(4)})`);
    const mid = innerHeight / 2;
    const s = scenes.find(sc => { const r = sc.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; }) || scenes[0];
    if (s !== curScene) {
      curScene = s;
      arrive[s.id] = t; // its animation plays from here, every time it is reached
      labelEl.textContent = s.dataset.label; hintEl.textContent = s.dataset.hint;
      navLinks.forEach(a => { const on = a.dataset.nav === s.dataset.nav; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
      menuLinks.forEach(a => a.classList.toggle('on', a.dataset.menu === s.id));
      railLinks.forEach(a => { const on = a.dataset.rail === s.id; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current'); });
    }
  }

  /* ---------------- one gesture = one section ---------------- */
  // wheel notch, trackpad swipe, finger swipe, Page Up/Down, arrows and space each move
  // exactly one section with a smooth glide; a section taller than the screen (the
  // contact page on a phone) scrolls natively until its edge first
  const absTop = el => el.getBoundingClientRect().top + scrollY;
  const maxY = () => document.documentElement.scrollHeight - innerHeight;
  const tall = s => s.offsetHeight > innerHeight + 2;
  const curIdx = () => {
    const mid = scrollY + innerHeight / 2; let i = 0;
    scenes.forEach((s, k) => { if (absTop(s) <= mid) i = k; });
    return i;
  };
  let glide = null, idx = 0;
  const easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  function goTo(i, instant) {
    i = clamp(i, 0, scenes.length - 1); idx = i;
    const y = Math.min(Math.round(absTop(scenes[i])), maxY());
    if (reduce || instant) { glide = null; scrollTo(0, y); return; }
    const y0 = scrollY, d = y - y0;
    if (Math.abs(d) < 2) { glide = null; return; }
    glide = { y0, d, t0: performance.now(), dur: clamp(650 + Math.abs(d) / innerHeight * 200, 850, 1250) };
  }
  function stepGlide(t) {
    if (!glide) return;
    const k = clamp((t - glide.t0) / glide.dur, 0, 1);
    scrollTo(0, Math.round(glide.y0 + glide.d * easeIO(k)));
    if (k >= 1) glide = null;
  }
  const step = dir => goTo((glide ? idx : curIdx()) + dir);
  // how far native scrolling may still go inside the current section in this direction
  const roomIn = dir => {
    const s = scenes[curIdx()];
    if (!tall(s)) return 0;
    const r = s.getBoundingClientRect();
    return dir > 0 ? Math.max(0, r.bottom - innerHeight) : Math.max(0, -r.top);
  };

  // wheel: the first event of a gesture moves; the rest of that gesture (including trackpad
  // momentum, which keeps firing for a second or more) is swallowed
  let wLast = 0, wUsed = false, wAcc = 0, wPrev = 0, wRise = 0;
  addEventListener('wheel', e => {
    if (e.ctrlKey || !menu.hidden) return;              // pinch-zoom / open menu
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    if (Math.abs(dy) < Math.abs(e.deltaX)) return;       // horizontal swipe
    const now = performance.now(), gap = now - wLast, a = Math.abs(dy);
    wLast = now;
    if (gap > 220) { wUsed = false; wAcc = 0; wRise = 0; }
    else if (wUsed && !glide) {                         // a fresh swipe during a momentum tail
      wRise = a > wPrev * 1.15 && a > 6 ? wRise + 1 : 0;
      if (wRise >= 3) { wUsed = false; wAcc = 0; wRise = 0; }
    }
    wPrev = a;
    const dir = Math.sign(dy);
    if (!dir) return;
    if (!wUsed && !glide && !drawing) {
      const room = roomIn(dir);
      if (room > 1) {                                   // native scroll inside a tall section
        if (room < a) { e.preventDefault(); scrollBy(0, dir * room); wUsed = true; }
        return;
      }
    }
    e.preventDefault();
    if (wUsed || glide || drawing) return;
    wAcc += dy;
    if (Math.abs(wAcc) >= 24) { wUsed = true; wAcc = 0; step(dir); }
  }, { passive: false });

  // touch: one swipe = one section; drawing with the pen never moves the page
  let tY = null, tX = 0, tMode = '';
  addEventListener('touchstart', e => {
    if (e.touches.length > 1 || !menu.hidden || (penOn && e.target.closest('.ink'))) { tY = null; return; }
    tY = e.touches[0].clientY; tX = e.touches[0].clientX; tMode = '';
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (tY == null || e.touches.length > 1) return;
    const dy = tY - e.touches[0].clientY, dx = tX - e.touches[0].clientX;
    if (!tMode) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      tMode = Math.abs(dx) > Math.abs(dy) ? 'x' : roomIn(Math.sign(dy)) > 1 ? 'native' : 'step';
    }
    if (tMode === 'step' && e.cancelable) e.preventDefault();
  }, { passive: false });
  addEventListener('touchend', e => {
    if (tY == null) return;
    const dy = tY - e.changedTouches[0].clientY;
    if (tMode === 'step' && Math.abs(dy) > 40 && !glide) step(Math.sign(dy));
    tY = null;
  }, { passive: true });

  // keys
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !menu.hidden) return;
    const el = e.target;
    if (el.closest && el.closest('input,textarea,select,[contenteditable]')) return;
    let dir = 0;
    if (e.key === 'PageDown' || e.key === 'ArrowDown' || (e.key === ' ' && !e.shiftKey)) dir = 1;
    else if (e.key === 'PageUp' || e.key === 'ArrowUp' || (e.key === ' ' && e.shiftKey)) dir = -1;
    else if (e.key === 'Home') { e.preventDefault(); goTo(0); return; }
    else if (e.key === 'End') { e.preventDefault(); goTo(scenes.length - 1); return; }
    if (!dir) return;
    if (e.key === ' ' && el.closest && el.closest('button,a')) return; // space presses buttons
    if (!glide && roomIn(dir) > 1) return;               // let the browser scroll a tall section
    e.preventDefault();
    if (e.repeat || glide) return;
    step(dir);
  });

  // anything else that moves the page (scrollbar drag, tab focus, find-in-page, resize)
  // settles onto the nearest section once it stops
  let settleT = 0;
  const settle = () => {
    if (glide || tY != null) return;
    const i = curIdx(), s = scenes[i], top = absTop(s);
    if (tall(s) && scrollY >= top - 1 && scrollY <= top + s.offsetHeight - innerHeight + 1) { idx = i; return; }
    const cands = scenes.map(absTop);
    let best = 0;
    cands.forEach((y, k) => { if (Math.abs(y - scrollY) < Math.abs(cands[best] - scrollY)) best = k; });
    if (Math.abs(cands[best] - scrollY) > 2) goTo(best); else idx = best;
  };
  addEventListener('scroll', () => { clearTimeout(settleT); if (!glide) settleT = setTimeout(settle, 180); }, { passive: true });
  addEventListener('resize', () => { clearTimeout(settleT); settleT = setTimeout(() => { if (!glide && !tall(scenes[idx])) goTo(idx, true); }, 200); });

  // in-page links and progress dots glide to their section
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href').slice(1), sec = document.getElementById(id);
    if (!sec) return;
    e.preventDefault();
    goTo(scenes.indexOf(sec), a._instant);
    if (id === 'yours' || a.classList.contains('skip')) setTimeout(() => $('[data-demo]').focus({ preventScroll: true }), reduce ? 50 : 1000);
    history.replaceState(null, '', '#' + id);
  }));

  /* ---------------- loop ---------------- */
  function frame(t) {
    stepGlide(t);
    dt = reduce ? 0 : Math.min(.033, (t - lastT) / 1000 || 0); lastT = t;
    if (dt) { mouse.vx = lerp(mouse.vx, (mouse.x - (mouse.px || mouse.x)) / dt, .5); mouse.vy = lerp(mouse.vy, (mouse.y - (mouse.py || mouse.y)) / dt, .5); }
    mouse.px = mouse.x; mouse.py = mouse.y;
    mouse.sx = lerp(mouse.sx, mouse.nx, .06); mouse.sy = lerp(mouse.sy, mouse.ny, .06);
    cx = lerp(cx, mouse.x, .25); cy = lerp(cy, mouse.y, .25);
    cursor.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
    chrome(t);
    if (!loaderDone) drawLoader(t);
    drawRocks(t);
    sceneHero(); sceneCode(t); sceneYours(); sceneContact();
    if (hero.visible) drawHero(t);
    if (yours.visible) { drawYours(t); drawPix(); }
    mouse.tap = false;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  if (location.hash) {
    const a = $(`a[href="${location.hash}"]`);
    if (a) addEventListener('load', () => { a._instant = true; a.click(); a._instant = false; }, { once: true });
  }
})();
