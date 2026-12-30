// PullCord: a lamp pull-chain that hangs from the header and switches the theme.
//
// The chain is a real 3D rope (Verlet particles with x, y and z) seen through a
// perspective camera, so it swings toward and away from the viewer as well as
// sideways. The handle is a solid of revolution, lit per slice from its true
// surface normals. Pull the handle down past its click point and let go, or
// just tap it, to flip the light.
//
// It never changes the theme itself: it presses the header's own
// [data-theme-toggle] button, which stays the keyboard and screen reader route.
//
//   const cord = new PullCord({ toggle: button });
//   cord.origin();  // { x, y } of the handle, in viewport pixels
//   cord.destroy();

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

const defaults = {
  beads: 12, // links between the header and the handle
  spacing: 6, // px between beads
  payout: 46, // px of extra chain the switch lets out when pulled
  clickAt: 0.5, // fraction of the payout at which the switch clicks
  gravity: 2600, // px/s^2
  drag: 1.7, // air drag per second; lower swings for longer
  springRate: 15, // rad/s of the spring that winds the chain back in
  springDamping: 0.6, // lower throws the handle up harder when it returns
  camera: 420, // px from the eye to the page; lower exaggerates depth
};

const STEP = 1 / 240;
const HANDLE = 30; // px, length of the handle
const WIDTH = 400;
const HEIGHT = 280;
// Direction to the lamp: up, left and toward the viewer (y points down).
const LIGHT = [-0.46, -0.52, 0.72];
// Half-way vector between the lamp and the viewer, for the highlight.
const HALF = (() => {
  const h = [LIGHT[0], LIGHT[1], LIGHT[2] + 1];
  const n = Math.hypot(...h);
  return h.map((v) => v / n);
})();

// Handle outline: [distance along the axis, radius], both in px.
const OUTLINE = [
  [0, 1.6], [1, 3], [3.4, 3.3], [4.4, 2.6], [5.4, 3.9], [7.4, 4.1], [8.2, 3.5],
  [9.5, 4], [12, 5.2], [15, 6.9], [18, 8.2], [21, 8.9], [23.5, 8.8], [26, 7.7],
  [28, 5.9], [29.3, 3.7], [30, 0.6],
];
// The outline resampled along a smooth curve, so the shading has no bands.
const PROFILE = OUTLINE.slice(0, -1).flatMap(([t0, r0], i) => {
  const [t1, r1] = OUTLINE[i + 1];
  const before = OUTLINE[Math.max(i - 1, 0)];
  const after = OUTLINE[Math.min(i + 2, OUTLINE.length - 1)];
  const m0 = ((r1 - before[1]) / (t1 - before[0])) * (t1 - t0);
  const m1 = ((after[1] - r0) / (after[0] - t0)) * (t1 - t0);
  const cuts = Math.ceil((t1 - t0) / 0.75);
  return Array.from({ length: cuts }, (_, k) => {
    const u = k / cuts;
    const r = (2 * u ** 3 - 3 * u ** 2 + 1) * r0 + (u ** 3 - 2 * u ** 2 + u) * m0
      + (3 * u ** 2 - 2 * u ** 3) * r1 + (u ** 3 - u ** 2) * m1;
    return [t0 + (t1 - t0) * u, Math.max(r, 0.3)];
  });
}).concat([OUTLINE.at(-1)]);
const BRASS_END = 8.2; // everything above this is the metal cap
const BRASS = [214, 158, 66];
const AMBER = [255, 178, 66];

export class PullCord {
  constructor(options = {}) {
    this.c = { ...defaults, ...options };
    this.toggle = this.c.toggle || document.querySelector('#site-header [data-theme-toggle]');
    this.bar = this.toggle?.closest('.shell > div');
    if (!this.toggle || !this.bar) return;

    this.root = document.documentElement;
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.off = new AbortController();
    this._build();
    this._measure();
    this._reset();
    this._listen();
    this._whenVisible(() => this._enter());
  }

  // ---------- Public ----------
  origin() {
    const p = this._project(this._handleCentre());
    return { x: this.ax + p.x, y: this.ay + p.y };
  }

  destroy() {
    this.off.abort();
    this.themeWatch?.disconnect();
    this.preloadWatch?.disconnect();
    this.resizeWatch?.disconnect();
    cancelAnimationFrame(this.frame);
    this.layer?.remove();
    this.glow?.remove();
  }

  // ---------- Setup ----------
  _build() {
    this.glow = document.createElement('div');
    this.glow.className = 'pull-cord-glow';
    this.glow.setAttribute('aria-hidden', 'true');
    this.layer = document.createElement('div');
    this.layer.className = 'pull-cord';
    this.layer.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.grip = document.createElement('div');
    this.grip.className = 'pull-cord-grip';
    this.grip.title = 'Pull the cord';
    this.layer.append(this.canvas, this.grip);
    document.body.append(this.glow, this.layer);
    this.ctx = this.canvas.getContext('2d');
    this._scale();
  }

  _scale() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = WIDTH * this.dpr;
    this.canvas.height = HEIGHT * this.dpr;
    this.bead = this._beadSprite();
  }

  // One brass ball, shaded once and stamped for every link.
  _beadSprite() {
    const size = 16 * this.dpr;
    const el = document.createElement('canvas');
    el.width = el.height = size;
    const g = el.getContext('2d');
    const r = size / 2;
    const fill = g.createRadialGradient(r * 0.68, r * 0.6, 0, r, r, r);
    fill.addColorStop(0, '#fff6dc');
    fill.addColorStop(0.22, '#f3c873');
    fill.addColorStop(0.6, '#b97f2a');
    fill.addColorStop(0.9, '#5f3c0d');
    fill.addColorStop(1, '#7d5218');
    g.fillStyle = fill;
    g.beginPath();
    g.arc(r, r, r - 0.5, 0, Math.PI * 2);
    g.fill();
    return el;
  }

  // The chain leaves the header at the bottom edge of the bar, under the button.
  _measure() {
    const button = this.toggle.getBoundingClientRect();
    this.ax = button.left + button.width / 2;
    this.ay = this.bar.getBoundingClientRect().bottom - 1;
  }

  // Particles live in viewport pixels, so when the header moves the chain is
  // left behind for a moment and swings, as it would.
  _reset(swing = 0) {
    const n = this.c.beads;
    this.pay = 0;
    this.payV = 0;
    this.lit = 0;
    this.hand = null;
    this.tug = null;
    this.nodes = [];
    for (let i = 0; i <= n + 1; i++) {
      const s = i <= n ? i * this.c.spacing : n * this.c.spacing + HANDLE * 0.6;
      const x = this.ax + Math.sin(swing) * s;
      const y = this.ay + Math.cos(swing) * s;
      const z = Math.sin(swing) * s * 0.5;
      // The handle is far heavier than a bead, so it leads and the chain follows.
      this.nodes.push({ x, y, z, px: x, py: y, pz: z, w: i === 0 ? 0 : i > n ? 0.12 : 1 });
    }
  }

  _whenVisible(run) {
    if (!('preload' in this.root.dataset)) return run();
    this.preloadWatch = new MutationObserver(() => {
      if ('preload' in this.root.dataset) return;
      this.preloadWatch.disconnect();
      run();
    });
    this.preloadWatch.observe(this.root, { attributes: true, attributeFilter: ['data-preload'] });
  }

  _enter() {
    this._measure();
    this._reset(this.still.matches ? 0 : 0.75);
    this.layer.dataset.ready = 'true';
    this._wake();
  }

  // ---------- Input ----------
  _listen() {
    const { signal } = this.off;
    const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal, ...opts });
    const grip = this.grip;

    on(grip, 'pointerdown', (e) => {
      if (e.button !== 0 || this.hand) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const h = this.nodes.at(-1);
      this.tug = null;
      this.hand = {
        id: e.pointerId, sx: e.clientX, sy: e.clientY,
        dx: h.x - e.clientX, dy: h.y - e.clientY, x: h.x, y: h.y, moved: false,
      };
      grip.dataset.held = 'true';
      this._wake();
    });
    on(grip, 'pointermove', (e) => {
      const h = this.hand;
      if (!h || e.pointerId !== h.id) return;
      h.x = e.clientX + h.dx;
      h.y = e.clientY + h.dy;
      if (Math.hypot(e.clientX - h.sx, e.clientY - h.sy) > 6) h.moved = true;
      this._wake();
    });
    const release = (e, cancelled) => {
      const h = this.hand;
      if (!h || e.pointerId !== h.id) return;
      this.hand = null;
      delete grip.dataset.held;
      this._wake();
      if (cancelled) return;
      if (!h.moved) this._pull();
      else if (this._armed()) this._switch();
    };
    on(grip, 'pointerup', (e) => release(e, false));
    on(grip, 'pointercancel', (e) => release(e, true));
    on(grip, 'lostpointercapture', (e) => release(e, true));

    // A fast mouse brushing past knocks the chain. Slow approaches are left
    // alone so the handle does not run away from someone reaching for it.
    let last = null;
    on(window, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.hand || this.still.matches) return;
      const now = e.timeStamp;
      const was = last;
      last = { x: e.clientX, y: e.clientY, t: now };
      if (!was || now - was.t > 80) return;
      const dt = Math.max(now - was.t, 4) / 1000;
      const vx = (e.clientX - was.x) / dt;
      const vy = (e.clientY - was.y) / dt;
      const speed = Math.hypot(vx, vy);
      if (speed < 700) return;
      let hit = false;
      for (const p of this.nodes) {
        const near = 1 - Math.hypot(p.x - e.clientX, p.y - e.clientY) / 26;
        if (!p.w || near <= 0) continue;
        const push = near * Math.min(1, 700 / speed) * 0.5 * STEP;
        p.px -= vx * push;
        p.pz += speed * push * 0.6; // brushed away from the viewer
        hit = true;
      }
      if (hit) this._wake();
    }, { passive: true });

    // Scrolling stirs the air around the chain.
    this.scrollY = window.scrollY;
    this.wind = 0;
    on(window, 'scroll', () => {
      this.wind = clamp(this.wind + (window.scrollY - this.scrollY) * 9, -900, 900);
      this.scrollY = window.scrollY;
      this._wake();
    }, { passive: true });
    on(window, 'resize', () => {
      if (Math.min(window.devicePixelRatio || 1, 2) !== this.dpr) this._scale();
      this._wake();
    });
    on(document.getElementById('site-header'), 'transitionend', () => this._wake());
    this.resizeWatch = new ResizeObserver(() => this._wake());
    this.resizeWatch.observe(this.bar);

    // Whoever flips the theme, the lamp and the chain react.
    this.theme = this.root.dataset.theme;
    this.themeWatch = new MutationObserver(() => {
      if (this.root.dataset.theme === this.theme) return;
      this.theme = this.root.dataset.theme;
      if (!this.switching && !this.still.matches) this._pull(false);
      this._flash();
      this._wake();
    });
    this.themeWatch.observe(this.root, { attributes: true, attributeFilter: ['data-theme'] });
  }

  _armed() {
    return this.pay >= this.c.payout * this.c.clickAt;
  }

  // An invisible hand tugs the handle; the light flips at the bottom.
  _pull(flips = true) {
    if (this.tug) return;
    if (this.still.matches) {
      if (flips) this._switch();
      return;
    }
    this.tug = { t: 0, flips };
    this._wake();
  }

  _switch() {
    this.switching = true;
    this.toggle.click();
    // The theme changes inside a view transition, a frame or two from now.
    clearTimeout(this.switchTimer);
    this.switchTimer = setTimeout(() => { this.switching = false; }, 900);
  }

  // The lamp catches with a flicker, or dies away.
  _flash() {
    if (this.still.matches || !this.glow.animate) return;
    const { x, y } = this.origin();
    this.glow.style.setProperty('--x', `${x}px`);
    this.glow.style.setProperty('--y', `${y}px`);
    const on = this.theme !== 'dark';
    this.lit = on ? 1 : 0.6;
    this.glow.getAnimations().forEach((a) => a.cancel());
    this.glow.animate(
      on
        ? [
            { opacity: 0 },
            { opacity: 0.9, offset: 0.07 },
            { opacity: 0.25, offset: 0.13 },
            { opacity: 1, offset: 0.24 },
            { opacity: 0 },
          ]
        : [{ opacity: 0.55 }, { opacity: 0.2, offset: 0.3 }, { opacity: 0 }],
      { duration: on ? 1500 : 1000, easing: 'ease-out' },
    );
  }

  // ---------- Physics ----------
  _step(h) {
    const c = this.c;
    const nodes = this.nodes;
    const tip = nodes.at(-1);
    const slack = c.beads * c.spacing + HANDLE * 0.6;
    let hold = null;

    if (this.hand) {
      hold = { x: this.hand.x, y: Math.max(this.hand.y, this.ay + HANDLE), z: 22 };
    } else if (this.tug) {
      const t = (this.tug.t += h);
      const k = Math.min(t / 0.15, 1);
      const reach = slack + c.payout * 0.95 * (1 - (1 - k) ** 3);
      hold = { x: tip.x + (this.ax - tip.x) * 0.02, y: this.ay + reach, z: 16 * k };
      if (t > 0.17) {
        const { flips } = this.tug;
        this.tug = null;
        hold = null;
        if (flips) this._switch();
      }
    }

    // The switch lets chain out against its spring, then winds it back.
    if (hold) {
      const dx = hold.x - this.ax;
      const dy = hold.y - this.ay;
      const far = Math.hypot(dx, dy, hold.z);
      const over = Math.max(far - slack, 0);
      const want = this.tug ? Math.min(over, c.payout) : c.payout * (1 - Math.exp(-over / c.payout));
      this.payV = 0;
      this.pay += (want - this.pay) * (1 - Math.exp(-45 * h));
      const reach = Math.min(1, (slack + this.pay) / far);
      hold.x = this.ax + dx * reach;
      hold.y = this.ay + dy * reach;
      hold.z *= reach;
    } else {
      this.payV += (-(c.springRate ** 2) * this.pay - 2 * c.springDamping * c.springRate * this.payV) * h;
      this.pay += this.payV * h;
      if (this.pay < 0) {
        this.pay = 0;
        this.payV *= -0.3; // the stop inside the switch
      }
    }

    // Integrate.
    const keep = Math.exp(-c.drag * h);
    const g = c.gravity * h * h;
    const wind = this.wind * h * h;
    nodes[0].x = this.ax;
    nodes[0].y = this.ay;
    nodes[0].z = 0;
    for (let i = 1; i < nodes.length; i++) {
      const p = nodes[i];
      const vx = (p.x - p.px) * keep;
      const vy = (p.y - p.py) * keep;
      const vz = (p.z - p.pz) * keep;
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.x += vx + wind * 0.25;
      p.y += vy + g;
      p.z += vz + wind;
    }
    this.wind *= Math.exp(-7 * h);
    if (hold) {
      const f = 1 - Math.exp(-60 * h);
      tip.x += (hold.x - tip.x) * f;
      tip.y += (hold.y - tip.y) * f;
      tip.z += (hold.z - tip.z) * f;
    }

    // Links keep their length; the header's edge is a ceiling.
    const tipW = tip.w;
    if (hold) tip.w = 0.004;
    for (let pass = 0; pass < 14; pass++) {
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1];
        const b = nodes[i];
        const rest = i === 1 ? c.spacing + this.pay : i === nodes.length - 1 ? HANDLE * 0.6 : c.spacing;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const k = (d - rest) / d / (a.w + b.w);
        a.x += dx * k * a.w;
        a.y += dy * k * a.w;
        a.z += dz * k * a.w;
        b.x -= dx * k * b.w;
        b.y -= dy * k * b.w;
        b.z -= dz * k * b.w;
      }
      for (let i = 1; i < nodes.length; i++) if (nodes[i].y < this.ay + 2) nodes[i].y = this.ay + 2;
    }
    tip.w = tipW;
  }

  // ---------- Loop: runs only while something is moving ----------
  _wake() {
    this.quiet = 0;
    if (this.frame || !this.layer.dataset.ready) return;
    this.last = performance.now();
    this.debt = 0;
    this.frame = requestAnimationFrame((t) => this._tick(t));
  }

  _tick(now) {
    this.frame = 0;
    const dt = clamp((now - this.last) / 1000, 0, 0.034);
    this.last = now;
    const ax = this.ax;
    const ay = this.ay;
    this._measure();
    if (Math.abs(ax - this.ax) + Math.abs(ay - this.ay) > 0.05) this.quiet = 0;

    if (this.still.matches && !this.hand) {
      this._reset();
    } else {
      this.debt += dt;
      while (this.debt >= STEP) {
        this._step(STEP);
        this.debt -= STEP;
      }
    }
    const target = this.hand && this._armed() ? 1 : 0;
    this.lit += (target - this.lit) * (1 - Math.exp(-(target ? 24 : 3.2) * dt));
    this._draw();

    let speed = this.pay + this.lit * 20;
    for (const p of this.nodes) if (p.w) speed = Math.max(speed, Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz) / STEP);
    this.quiet = speed < 4 && !this.hand && !this.tug ? this.quiet + dt : 0;
    if (this.quiet < 0.4) this.frame = requestAnimationFrame((t) => this._tick(t));
  }

  // ---------- Drawing ----------
  // Perspective about the point where the chain leaves the header.
  _project(p) {
    const s = this.c.camera / (this.c.camera - clamp(p.z, -300, 200));
    return { x: (p.x - this.ax) * s, y: (p.y - this.ay) * s, s };
  }

  _axis() {
    const a = this.nodes.at(-2);
    const b = this.nodes.at(-1);
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
    return [(b.x - a.x) / d, (b.y - a.y) / d, (b.z - a.z) / d];
  }

  _handleCentre() {
    const top = this.nodes.at(-2);
    const [x, y, z] = this._axis();
    return { x: top.x + x * 20, y: top.y + y * 20, z: top.z + z * 20 };
  }

  _draw() {
    const { ctx, dpr } = this;
    const left = this.ax - WIDTH / 2;
    this.canvas.style.transform = `translate3d(${left}px, ${this.ay}px, 0)`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.translate(WIDTH / 2, 0);

    const centre = this._project(this._handleCentre());
    this._halo(centre);
    this._chain();
    this._handle();
    this._grommet();
    this.grip.style.transform = `translate3d(${this.ax + centre.x}px, ${this.ay + centre.y}px, 0) translate(-50%, -50%)`;
  }

  // Light the handle gives off: an ember in the dark, a flare when it clicks.
  _halo({ x, y, s }) {
    const ember = this.root.dataset.theme === 'dark' ? 0.22 : 0;
    const power = clamp(ember + this.lit * 0.7, 0, 0.9);
    if (power < 0.01) return;
    const { ctx } = this;
    const r = (30 + this.lit * 16) * s;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(255 196 100 / ${power})`);
    g.addColorStop(0.45, `rgb(255 180 76 / ${power * 0.32})`);
    g.addColorStop(1, 'rgb(255 170 60 / 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  _chain() {
    const { ctx, nodes } = this;
    const { spacing } = this.c;
    const links = nodes.slice(0, -1);
    ctx.beginPath();
    links.forEach((n, i) => {
      const p = this._project(n);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.strokeStyle = '#8a5f20';
    ctx.lineWidth = 1.1;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Beads that have come out of the switch sit between the first two nodes.
    const beads = links.slice(1);
    const [a, b] = links;
    const run = spacing + this.pay;
    for (let s = run - spacing; s > 1; s -= spacing) {
      const k = s / run;
      beads.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
    }
    beads.sort((p, q) => p.z - q.z);
    for (const n of beads) {
      const p = this._project(n);
      const r = 2.35 * p.s;
      ctx.drawImage(this.bead, p.x - r, p.y - r, r * 2, r * 2);
    }
  }

  // The handle is a lathe-turned solid: stack its slices far to near and light
  // each across its width from the real normal at that point.
  _handle() {
    const { ctx } = this;
    const top = this.nodes.at(-2);
    const a = this._axis();
    // e1 lies in the page across the handle; e2 points at the viewer.
    const flat = Math.hypot(a[0], a[1]);
    const e1 = flat > 1e-3 ? [a[1] / flat, -a[0] / flat, 0] : [1, 0, 0];
    let e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]];
    if (e2[2] < 0) e2 = e2.map((v) => -v);
    const angle = Math.atan2(e1[1], e1[0]);

    const rings = PROFILE.map(([t, r]) => {
      const p = this._project({ x: top.x + a[0] * t, y: top.y + a[1] * t, z: top.z + a[2] * t });
      return { t, r, x: p.x, y: p.y, R: r * p.s };
    });
    const order = rings.slice(1).map((_, i) => i);
    if (a[2] < 0) order.reverse();

    for (const i of order) {
      const p = rings[i];
      const q = rings[i + 1];
      const wide = Math.max(p.R, q.R);
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2;
      const shade = ctx.createLinearGradient(
        mx - e1[0] * wide, my - e1[1] * wide, mx + e1[0] * wide, my + e1[1] * wide,
      );
      const slope = -(q.r - p.r) / (q.t - p.t);
      const metal = q.t <= BRASS_END;
      for (let k = 0; k <= 10; k++) {
        const u = clamp(-1 + k / 5, -0.985, 0.985);
        const v = Math.sqrt(1 - u * u);
        const n = [0, 1, 2].map((m) => e1[m] * u + e2[m] * v + a[m] * slope);
        shade.addColorStop(k / 10, this._light(n, metal));
      }
      ctx.fillStyle = shade;
      ctx.strokeStyle = shade; // a hair of overlap hides the seams
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(p.x - e1[0] * p.R, p.y - e1[1] * p.R);
      ctx.lineTo(p.x + e1[0] * p.R, p.y + e1[1] * p.R);
      ctx.lineTo(q.x + e1[0] * q.R, q.y + e1[1] * q.R);
      ctx.lineTo(q.x - e1[0] * q.R, q.y - e1[1] * q.R);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Round the edge facing the viewer when the handle tips in depth.
      const tilt = Math.abs(a[2]);
      if (tilt > 0.02) {
        const near = a[2] > 0 ? q : p;
        ctx.beginPath();
        ctx.ellipse(near.x, near.y, near.R, near.R * tilt, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _light(n, metal) {
    const len = Math.hypot(...n);
    const dot = (v) => (n[0] * v[0] + n[1] * v[1] + n[2] * v[2]) / len;
    const base = metal ? BRASS : AMBER;
    const diffuse = Math.max(dot(LIGHT), 0);
    const shine = Math.max(dot(HALF), 0) ** (metal ? 22 : 46) * (metal ? 150 : 190);
    const rim = (1 - Math.max(n[2] / len, 0)) ** 3 * 46; // light bounced off the page
    const dim = this.root.dataset.theme === 'dark' ? 0.86 : 1;
    const level = (0.3 + diffuse * 0.8) * dim + this.lit * 0.45;
    const rgb = base.map((v, i) => Math.round(clamp(v * level + shine * dim + rim * [1, 0.75, 0.4][i], 0, 255)));
    return `rgb(${rgb.join(' ')})`;
  }

  // The brass collar the chain passes through.
  _grommet() {
    const { ctx } = this;
    const g = ctx.createLinearGradient(-7, 0, 7, 0);
    g.addColorStop(0, '#6d4611');
    g.addColorStop(0.3, '#fbdc98');
    g.addColorStop(0.55, '#c68c34');
    g.addColorStop(1, '#5a390c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-6.5, 0, 13, 3, [0, 0, 2, 2]);
    ctx.roundRect(-4, 3, 8, 2.4, [0, 0, 2, 2]);
    ctx.fill();
  }
}
