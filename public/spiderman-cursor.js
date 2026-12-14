// SpiderManCursor: a physics-driven mascot cursor.
//
// A small spiderweb is the real pointer and never lags. Spider-Man hangs from
// it by an elastic web strand tied to his outstretched hand, swings with the
// mouse, sticks to wherever you click, flips on a double click, and stretches
// like a slingshot while the button is held.
//
//   import { SpiderManCursor } from '/spiderman-cursor.js';
//   const cursor = new SpiderManCursor({ size: 64, gravity: 1500 });
//   cursor.destroy(); // removes every listener, frame and element
//
// Everything under `defaults` can be passed to the constructor.

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const easeInOut = (t) => {
  t = clamp(t, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};
// Rises to 1, holds, falls back to 0 over the course of t = 0..1.
const bell = (t, edge = 0.25) => easeInOut(Math.min(t / edge, (1 - t) / edge, 1));
const shortest = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
const DEG = 180 / Math.PI;

// The comic "thwip" burst: the palm-attachment shape from spider-man-with-web.svg.
const IMPACT =
  '<svg viewBox="-62 -58 124 106" xmlns="http://www.w3.org/2000/svg"><path fill="#FFF" stroke="#070B12" stroke-width="9" stroke-linejoin="round" d="M-46 -29Q-11 -10 -6 -51Q1 -13 38 -29Q10 -7 47 7Q13 0 21 38Q-4 10 -28 41Q-10 8 -55 11Q-11 0 -46 -29Z"/></svg>';

const CSS = `
.smc-layer{position:fixed;inset:0;z-index:var(--smc-z,95);pointer-events:none;overflow:hidden;opacity:0;transition:opacity .25s ease;contain:layout style}
.smc-layer[data-visible="true"]{opacity:1}
.smc-layer[data-dim="true"] .smc-hero,.smc-layer[data-dim="true"] .smc-strands{opacity:.3}
.smc-layer>*{position:absolute;top:0;left:0}
.smc-strands{width:100%;height:100%;overflow:visible;transition:opacity .25s ease}
.smc-strands path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.smc-outline{stroke:#070B12}.smc-core{stroke:#ECF8FF}
.smc-hero{will-change:transform;transition:opacity .25s ease;filter:drop-shadow(0 5px 7px rgb(0 0 0 / .22))}
.smc-hero img{display:block;width:100%;height:auto;user-select:none}
.smc-pointer{will-change:transform;transition:opacity .2s ease}
.smc-pointer[data-hidden="true"]{opacity:0}
.smc-web{display:block;overflow:visible}
.smc-web path{vector-effect:non-scaling-stroke}
.smc-pointer .smc-w-outline{stroke-width:3.4px}
.smc-pointer .smc-w-line{stroke-width:1.3px}
.smc-burst .smc-w-outline{stroke-width:3px}
.smc-burst .smc-w-line{stroke-width:1.2px}
.smc-fx{will-change:transform,opacity}
.smc-fx svg{display:block;overflow:visible}
@media (hover:hover) and (pointer:fine){
  .smc-on,.smc-on *{cursor:none!important}
  .smc-on input,.smc-on textarea,.smc-on select,.smc-on [contenteditable=""],.smc-on [contenteditable="true"]{cursor:auto!important}
}`;

export class SpiderManCursor {
  static defaults = {
    size: 64, // Spider-Man's width, in CSS pixels
    pointerSize: 26, // the spiderweb pointer
    webLength: 44, // resting length of the strand between pointer and hand
    gravity: 1500, // px/s²
    swingStrength: 1, // above 1 swings harder and longer, below 1 is calmer
    stiffness: 210, // how firmly the web pulls back when stretched
    webDamping: 9, // how quickly a bounce along the web dies out
    airDrag: 2.4, // how quickly a swing dies out
    windDrag: 0.011, // extra drag at speed; stops a hard flick looping him round and round
    lift: 220, // pointer speed (px/s) at which he weighs half as much, so he trails behind it
    trail: 1400, // how hard a moving pointer streams him out behind it (px/s²)
    speed: 1, // time scale for the whole animation
    hangAngle: 34, // body tilt, in degrees, when hanging straight down
    shotDuration: 0.2, // web travelling to the click
    swingDuration: 1.6, // time spent swinging from the clicked point
    reconnectDuration: 0.4, // pulling back to the pointer
    holdDelay: 0.24, // a press longer than this is a slingshot, not a click
    holdStretch: 1.6, // extra web length at full tension, as a multiple of webLength
    idleDelay: [3, 5], // seconds of stillness before an idle animation
    zIndex: 95,
    interactive: 'a,button,[role="button"],summary,label,select,.card-base,[data-spot]',
    dimOver: '.play-stage', // Spider-Man fades back over these so he doesn't cover them
    assets: { character: '/cursor/spider-man.svg', web: '/cursor/spider-web.svg' },
    // Where the web-shooting hand is in the character artwork (fractions of its
    // width/height), the artwork's height/width ratio, and the body's centre.
    hand: { x: 326 / 1936, y: 698 / 1860 },
    centre: { x: 0.52, y: 0.5 },
    aspect: 1860 / 1936,
  };

  constructor(options = {}) {
    const d = SpiderManCursor.defaults;
    this.config = { ...d, ...options, assets: { ...d.assets, ...options.assets } };
    this.enabled = false;
    this._fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    this._reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    this._onPreference = () => (this._allowed() ? this.init() : this._teardown());
    this._fine.addEventListener('change', this._onPreference);
    this._reduce.addEventListener('change', this._onPreference);
    this._tick = this._tick.bind(this);
    this.ready = this.init();
  }

  _allowed() {
    return this._fine.matches && !this._reduce.matches;
  }

  async init() {
    if (this.enabled || this._loading || !this._allowed()) return;
    this._loading = true;
    let webMarkup;
    try {
      const { assets } = this.config;
      const image = new Image();
      image.src = assets.character;
      [webMarkup] = await Promise.all([
        fetch(assets.web).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${assets.web}: ${r.status}`)))),
        image.decode(),
      ]);
    } catch (error) {
      console.warn('SpiderManCursor: assets failed to load, keeping the normal cursor.', error);
      return;
    } finally {
      this._loading = false;
    }
    if (this.enabled || !this._allowed()) return;
    this._build(webMarkup);
    this._bind();
    this.enabled = true;
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._tick);
  }

  /** Remove everything for good. */
  destroy() {
    this._fine.removeEventListener('change', this._onPreference);
    this._reduce.removeEventListener('change', this._onPreference);
    this._teardown();
  }

  _teardown() {
    if (!this.enabled) return;
    this.enabled = false;
    cancelAnimationFrame(this._raf);
    this._abort.abort();
    this.layer.remove();
    this._style.remove();
    document.documentElement.classList.remove('smc-on');
  }

  // ---------------------------------------------------------------- set-up

  _webSvg(markup, minimal) {
    const source = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    const d = (id) => source.querySelector(`#${id}`)?.getAttribute('d') || '';
    const spokes = d('web-spokes');
    let rings = d('web-rings');
    if (minimal) {
      // The pointer keeps every spoke but only two of the four rings, so it
      // still reads as a web at 26px.
      const loops = rings.split(/(?=M)/);
      rings = loops.filter((_, i) => i % 2 === 1).join('');
    }
    const box = source.getAttribute('viewBox') || '-376 -376 752 752';
    return (
      `<svg class="smc-web" viewBox="${box}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path class="smc-w-outline" stroke="#070B12" d="${spokes}${rings}"/>` +
      `<path class="smc-w-line" stroke="#F1FCFF" d="${spokes}${rings}"/>` +
      `<circle fill="#F1FCFF" stroke="#070B12" stroke-width="${minimal ? 14 : 0}" r="${minimal ? 40 : 11}"/></svg>`
    );
  }

  _build(webMarkup) {
    const c = this.config;
    this._style = document.createElement('style');
    this._style.textContent = CSS;
    document.head.appendChild(this._style);

    this._burstMarkup = this._webSvg(webMarkup, false);
    const layer = (this.layer = document.createElement('div'));
    layer.className = 'smc-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--smc-z', c.zIndex);
    layer.innerHTML =
      '<svg class="smc-strands"><g class="smc-old"></g>' +
      '<path class="smc-outline"/><path class="smc-core"/><path class="smc-outline"/><path class="smc-core"/></svg>' +
      `<div class="smc-hero"><img alt="" draggable="false" src="${c.assets.character}"></div>` +
      `<div class="smc-pointer">${this._webSvg(webMarkup, true)}</div>`;
    document.body.appendChild(layer);
    document.documentElement.classList.add('smc-on');

    this.strands = layer.querySelector('.smc-strands');
    this.oldWebs = layer.querySelector('.smc-old');
    [this.webOutline, this.webCore, this.shotOutline, this.shotCore] = layer.querySelectorAll('.smc-strands > path');
    this.hero = layer.querySelector('.smc-hero');
    this.pointer = layer.querySelector('.smc-pointer');

    this.handX = c.hand.x * c.size;
    this.handY = c.hand.y * c.size * c.aspect;
    this.hero.style.width = `${c.size}px`;
    this.hero.style.transformOrigin = `${this.handX}px ${this.handY}px`;
    this.pointer.style.width = this.pointer.style.height = `${c.pointerSize}px`;

    const x = window.innerWidth / 2;
    const y = window.innerHeight / 2;
    this.t = 0;
    this.mouse = { x, y, vx: 0 };
    this.magnet = { x: 0, y: 0 };
    this.anchor = { x, y };
    this.prevAnchor = { x, y };
    this.anchorV = { x: 0, y: 0 };
    this.weight = 1;
    this.p = { x, y: y + c.webLength, vx: 0, vy: 0 }; // the hand
    this.mode = 'cursor'; // 'cursor' | 'anchored' (hanging from a click) | 'return'
    this.rest = c.webLength;
    this.restFrom = this.restTo = c.webLength;
    this.restAt = 0;
    this.restDur = 0.001;
    this.strandAngle = this.strandTurns = -90; // raw and unwrapped
    this.rot = c.hangAngle;
    this.rotV = 0;
    this.spinBase = 0; // whole turns already completed by flips
    this.flip = null;
    this.flipAngle = 0;
    this.pose = this.poseTarget = 0;
    this.lean = 0;
    this.climb = this.climbTarget = 1;
    this.scale = 1;
    this.scaleV = 0;
    this.pointerScale = 1;
    this.tension = 0;
    this.fx = this.fy = 0;
    this.shot = null;
    this.down = null;
    this.hold = null;
    this.idle = null;
    this.hot = null;
    this.overField = false;
    this.seen = false;
    this.lastMove = 0;
    this.nextIdle = this._idleGap();
  }

  _bind() {
    this._abort = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { passive: true, signal: this._abort.signal });
    const mouseLike = (e) => e.pointerType !== 'touch';

    on(window, 'pointermove', (e) => {
      if (!mouseLike(e)) return;
      const m = this.mouse;
      m.vx = lerp(m.vx, e.clientX - m.x, 0.5);
      m.x = e.clientX;
      m.y = e.clientY;
      this._wake();
      if (!this.seen) {
        this.seen = true;
        this.anchor.x = this.prevAnchor.x = this.p.x = m.x;
        this.anchor.y = this.prevAnchor.y = m.y;
        this.p.y = m.y + this.config.webLength;
        this.layer.dataset.visible = 'true';
      }
    });
    on(window, 'pointerdown', (e) => {
      if (!mouseLike(e) || e.button !== 0) return;
      this.down = { x: e.clientX, y: e.clientY, at: this.t };
      this._wake();
    });
    on(window, 'pointerup', (e) => {
      if (!mouseLike(e) || e.button !== 0 || !this.down) return;
      const press = this.down;
      this.down = null;
      if (this.hold) this._launch();
      else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) this._click(e.clientX, e.clientY);
    });
    const release = () => {
      this.down = null;
      this.hold = null;
    };
    on(window, 'pointercancel', release);
    on(window, 'blur', release);
    on(window, 'dblclick', (e) => this._doubleClick(e.clientX, e.clientY));
    on(document, 'pointerover', (e) => {
      if (!mouseLike(e)) return;
      const el = e.target instanceof Element ? e.target : null;
      const c = this.config;
      this.hot = el?.closest(c.interactive) || null;
      this.overField = !!el?.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]');
      this.pointer.dataset.hidden = String(this.overField);
      this.layer.dataset.dim = String(!!(c.dimOver && el?.closest(c.dimOver)));
    });
    on(document.documentElement, 'pointerleave', () => (this.layer.dataset.visible = 'false'));
    on(document.documentElement, 'pointerenter', () => {
      if (this.seen) this.layer.dataset.visible = 'true';
    });
  }

  // ------------------------------------------------------------ interactions

  _idleGap() {
    const [lo, hi] = this.config.idleDelay;
    return lo + Math.random() * (hi - lo);
  }

  _wake() {
    this.lastMove = this.t;
    if (!this.idle) return;
    this.idle = null;
    this.poseTarget = 0;
    this.climbTarget = 1;
    this.nextIdle = this._idleGap();
  }

  _setRest(to, duration) {
    this.restFrom = Math.hypot(this.p.x - this.anchor.x, this.p.y - this.anchor.y);
    this.restTo = to;
    this.restAt = this.t;
    this.restDur = Math.max(duration, 0.001);
  }

  // Single click: shoot a web at the point, then hang from it.
  _click(x, y) {
    this.shot = { kind: 'attach', x, y, at: this.t, dur: this.config.shotDuration * 0.75, hit: false };
  }

  _attach(x, y) {
    const c = this.config;
    this._dropWeb();
    this.mode = 'anchored';
    this.fixed = { x, y, sx: window.scrollX, sy: window.scrollY };
    this.anchor.x = x;
    this.anchor.y = y;
    this.anchoredAt = this.t;
    this._setRest(c.webLength * 1.3, 0.35);
    // A sideways push so he swings rather than just hanging there.
    const dx = this.p.x - x;
    const dy = this.p.y - y;
    const d = Math.hypot(dx, dy) || 1;
    const side = Math.abs(this.mouse.vx) > 0.5 ? Math.sign(this.mouse.vx) : Math.random() < 0.5 ? -1 : 1;
    const push = 330 * c.swingStrength * side;
    this.p.vx += (dy / d) * push;
    this.p.vy += (-dx / d) * push * 0.4;
  }

  // Leave the current strand behind to fade out, if it isn't the pointer's.
  _dropWeb() {
    if (this.mode !== 'anchored') return;
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const d = this.webCore.getAttribute('d') || '';
    group.innerHTML = `<path class="smc-outline" stroke-width="3" d="${d}"/><path class="smc-core" stroke-width="1.4" d="${d}"/>`;
    this.oldWebs.appendChild(group);
    group.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }).onfinish = () => group.remove();
  }

  _return(quick) {
    if (this.mode === 'cursor' || this.mode === 'return') return;
    this.shot = quick ? null : { kind: 'return', at: this.t, dur: this.config.shotDuration * 0.8, hit: true };
    if (quick) this._reconnect();
  }

  _reconnect() {
    this._dropWeb();
    this.mode = 'return';
    this.anchor.x = this.mouse.x;
    this.anchor.y = this.mouse.y;
    this._setRest(this.config.webLength, this.config.reconnectDuration);
  }

  _doubleClick(x, y) {
    this.shot = null;
    this._return(true);
    this._flip(this.mouse.vx < 0 ? -1 : 1, 0.75);
    this._burst(x, y, 1.7);
    this._speedLines();
    this.scaleV = 2.2;
  }

  _flip(direction, duration) {
    if (!this.flip) this.flip = { at: this.t, dur: duration, dir: direction };
  }

  // Hold released: fire him along the web, past the pointer.
  _launch() {
    const c = this.config;
    const tension = this.tension;
    this.hold = null;
    const dx = this.anchor.x - this.p.x;
    const dy = this.anchor.y - this.p.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = (420 + 1250 * tension) * c.swingStrength;
    this.p.vx += (dx / d) * speed;
    this.p.vy += (dy / d) * speed;
    if (tension > 0.35) this._speedLines();
    this.scaleV = 1.5 * tension;
  }

  // -------------------------------------------------------------- effects

  _effect(html, x, y, size, keyframes, duration) {
    const el = document.createElement('div');
    el.className = 'smc-fx';
    el.innerHTML = html;
    el.style.cssText = `width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;translate:${x}px ${y}px`;
    this.layer.insertBefore(el, this.hero);
    el.animate(keyframes, { duration: duration / this.config.speed, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }).onfinish = () =>
      el.remove();
  }

  // The web that opens where a shot lands, plus the comic burst on top of it.
  _burst(x, y, amount = 1) {
    const turn = Math.random() * 40 - 20;
    this._effect(
      this._burstMarkup.replace('smc-web', 'smc-web smc-burst'),
      x,
      y,
      64 * amount,
      [
        { transform: `rotate(${turn}deg) scale(.1)`, opacity: 0 },
        { transform: `rotate(${turn}deg) scale(1)`, opacity: 1, offset: 0.22 },
        { transform: `rotate(${turn}deg) scale(1.04)`, opacity: 1, offset: 0.7 },
        { transform: `rotate(${turn}deg) scale(1.1)`, opacity: 0 },
      ],
      1500,
    );
    this._effect(
      IMPACT,
      x,
      y,
      30 * amount,
      [
        { transform: 'scale(.2) rotate(-25deg)', opacity: 1 },
        { transform: 'scale(1.15) rotate(8deg)', opacity: 1, offset: 0.45 },
        { transform: 'scale(1.3) rotate(14deg)', opacity: 0 },
      ],
      380,
    );
  }

  // Short comic motion lines flying out from Spider-Man.
  _speedLines() {
    const { x, y } = this._centre();
    const start = Math.random() * 360;
    let lines = '';
    for (let i = 0; i < 8; i += 1) {
      const a = ((start + i * 45) * Math.PI) / 180;
      const [r1, r2] = i % 2 ? [30, 43] : [33, 50];
      const seg = `M${(Math.cos(a) * r1).toFixed(1)} ${(Math.sin(a) * r1).toFixed(1)}L${(Math.cos(a) * r2).toFixed(1)} ${(Math.sin(a) * r2).toFixed(1)}`;
      lines += `<path stroke="#070B12" stroke-width="4.5" d="${seg}"/><path stroke="#F1FCFF" stroke-width="2" d="${seg}"/>`;
    }
    this._effect(
      `<svg viewBox="-55 -55 110 110" fill="none" stroke-linecap="round">${lines}</svg>`,
      x,
      y,
      this.config.size * 1.9,
      [
        { transform: 'scale(.55)', opacity: 0 },
        { transform: 'scale(.9)', opacity: 1, offset: 0.3 },
        { transform: 'scale(1.25)', opacity: 0 },
      ],
      460,
    );
  }

  _centre() {
    const c = this.config;
    const a = this.rot / DEG;
    const ox = (c.centre.x - c.hand.x) * c.size;
    const oy = (c.centre.y - c.hand.y) * c.size * c.aspect;
    return { x: this.p.x + ox * Math.cos(a) - oy * Math.sin(a), y: this.p.y + ox * Math.sin(a) + oy * Math.cos(a) };
  }

  // ----------------------------------------------------------------- frame

  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    const c = this.config;
    const dt = Math.min((now - this._last) / 1000, 1 / 30) * c.speed;
    this._last = now;
    if (dt <= 0) return;
    this.t += dt;
    const t = this.t;
    const { p, mouse } = this;

    // Hover: the pointer and Spider-Man are drawn a little toward the element.
    let hotCentre = null;
    if (this.hot && this.hot.isConnected && !this.down) {
      const r = this.hot.getBoundingClientRect();
      hotCentre = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    const ease = 1 - Math.exp(-dt * 10);
    this.magnet.x += ((hotCentre ? clamp((hotCentre.x - mouse.x) * 0.12, -7, 7) : 0) - this.magnet.x) * ease;
    this.magnet.y += ((hotCentre ? clamp((hotCentre.y - mouse.y) * 0.12, -7, 7) : 0) - this.magnet.y) * ease;
    const px = mouse.x + this.magnet.x;
    const py = mouse.y + this.magnet.y;
    this.pointerScale += ((this.down ? 0.8 : hotCentre ? 1.35 : 1) - this.pointerScale) * (1 - Math.exp(-dt * 14));

    // A press that lasts becomes a slingshot.
    if (this.down && !this.hold && t - this.down.at > c.holdDelay) {
      this.shot = null;
      this._return(true);
      this.hold = { at: t };
    }
    this.tension = this.hold ? Math.min((t - this.hold.at) / 1.3, 1) : Math.max(this.tension - dt * 6, 0);

    // The click sequence: web out, hang and swing, web back to the pointer.
    const shot = this.shot;
    if (shot) {
      const u = (t - shot.at) / shot.dur;
      if (shot.kind === 'return') {
        shot.x = px;
        shot.y = py;
      }
      if (u >= 1 && !shot.hit) {
        shot.hit = true;
        this._burst(shot.x, shot.y);
      }
      if (shot.kind === 'attach' && t - shot.at >= c.shotDuration) {
        this.shot = null;
        this._attach(shot.x, shot.y);
      } else if (shot.kind === 'return' && u >= 1) {
        this.shot = null;
        this._reconnect();
      }
    }
    if (this.mode === 'anchored') {
      this.anchor.x = this.fixed.x - (window.scrollX - this.fixed.sx);
      this.anchor.y = this.fixed.y - (window.scrollY - this.fixed.sy);
      const offScreen = this.anchor.y < -40 || this.anchor.y > window.innerHeight + 40;
      if (!this.shot && (t - this.anchoredAt > c.swingDuration || offScreen)) this._return(offScreen);
    } else {
      this.anchor.x = px;
      this.anchor.y = py;
    }

    // Idle: after a few still seconds, do something small and playful.
    this.fx = this.fy = 0;
    const still = t - this.lastMove;
    if (!this.idle && this.mode === 'cursor' && !this.down && !this.flip && this.seen && still > this.nextIdle) {
      const kinds = ['upside', 'swing', 'look', 'spin', 'climb'].filter((k) => k !== this.lastIdle);
      const kind = (this.lastIdle = kinds[Math.floor(Math.random() * kinds.length)]);
      this.idle = { kind, at: t, dur: { upside: 3.2, swing: 3.4, look: 2.6, spin: 1.5, climb: 3.6 }[kind] };
      if (kind === 'spin') this._flip(Math.random() < 0.5 ? -1 : 1, 1.4);
    }
    if (this.idle) {
      const u = (t - this.idle.at) / this.idle.dur;
      const kind = this.idle.kind;
      if (u >= 1) {
        this.idle = null;
        this.poseTarget = 0;
        this.climbTarget = 1;
        this.lastMove = t;
        this.nextIdle = this._idleGap();
      } else if (kind === 'upside') this.poseTarget = 180 * bell(u);
      else if (kind === 'look') this.poseTarget = 13 * Math.sin(u * Math.PI * 4) * bell(u, 0.15);
      else if (kind === 'swing') this.fx = Math.sin((t - this.idle.at) * 5.3) * 620 * bell(u, 0.3) * c.swingStrength;
      else if (kind === 'climb') this.climbTarget = 1 - 0.6 * bell(u, 0.4);
    }
    this.pose += (this.poseTarget - this.pose) * (1 - Math.exp(-dt * 6));
    this.climb += (this.climbTarget - this.climb) * (1 - Math.exp(-dt * (this.climbTarget < this.climb ? 2.2 : 5)));
    if (this.flip) {
      const u = (t - this.flip.at) / this.flip.dur;
      this.flipAngle = 360 * this.flip.dir * easeInOut(u);
      if (u >= 1) {
        this.spinBase += 360 * this.flip.dir;
        this.flipAngle = 0;
        this.flip = null;
      }
    }

    // Web length: eased between states, shortened by a climb, stretched by a hold.
    const restBase = lerp(this.restFrom, this.restTo, easeOut((t - this.restAt) / this.restDur));
    this.rest = restBase * this.climb * (1 + c.holdStretch * easeOut(this.tension));
    if (this.mode === 'return' && t - this.restAt >= this.restDur) {
      this.mode = 'cursor';
      this.scaleV = 2.6; // the little bounce on reconnecting
    }

    // Gentle floating when nothing else is happening, a tremble under tension,
    // and a slight pull toward whatever is hovered.
    if (still > 0.6) {
      this.fx += Math.sin(t * 1.3) * 60;
      this.fy += Math.sin(t * 1.9) * 45;
    }
    if (this.hold) {
      this.fx += Math.sin(t * 61) * 500 * this.tension ** 2;
      this.fy += Math.cos(t * 47) * 300 * this.tension ** 2;
    }
    let leanTarget = 0;
    if (hotCentre && this.mode === 'cursor') {
      this.fx += clamp((hotCentre.x - p.x) * 5, -260, 260);
      this.fy += clamp((hotCentre.y - p.y) * 2, -120, 120);
      leanTarget = clamp((hotCentre.x - p.x) * 0.12, -12, 12);
    }
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-dt * 7));

    // While the pointer is moving he gets lighter, so he streams out behind it
    // (and follows it all the way round a circle) instead of dangling.
    const follow = this.mode === 'cursor' ? 1 - Math.exp(-dt * 9) : 1;
    const live = this.mode === 'cursor' ? 1 / dt : 0;
    this.anchorV.x += (clamp((this.anchor.x - this.prevAnchor.x) * live, -3000, 3000) - this.anchorV.x) * follow;
    this.anchorV.y += (clamp((this.anchor.y - this.prevAnchor.y) * live, -3000, 3000) - this.anchorV.y) * follow;
    this.prevAnchor.x = this.anchor.x;
    this.prevAnchor.y = this.anchor.y;
    const anchorSpeed = Math.hypot(this.anchorV.x, this.anchorV.y);
    this.weight = 1 / (1 + anchorSpeed / c.lift);
    if (anchorSpeed > 1) {
      const wind = (c.trail * c.swingStrength * Math.tanh(anchorSpeed / 120)) / anchorSpeed;
      this.fx -= this.anchorV.x * wind;
      this.fy -= this.anchorV.y * wind;
    }

    const steps = Math.max(1, Math.ceil(dt * 240));
    for (let i = 0; i < steps; i += 1) this._step(dt / steps);
    this._render(px, py, t);
  }

  _step(h) {
    const c = this.config;
    const { p, anchor } = this;
    const dx = p.x - anchor.x;
    const dy = p.y - anchor.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;

    // The web is a spring that pulls hard when stretched and barely pushes when slack.
    const stretch = d - this.rest;
    const taut = stretch > 0;
    let pull = -(taut ? c.stiffness : c.stiffness * 0.2) * stretch - c.webDamping * (taut ? 1 : 0.3) * (p.vx * nx + p.vy * ny);
    // ...except close in, where it firms up so the hand never passes through the pointer.
    const floor = this.rest * 0.5;
    if (d < floor) pull += c.stiffness * 3 * (floor - d);
    const speed = Math.hypot(p.vx, p.vy);
    const drag = ((c.airDrag + c.windDrag * speed) / c.swingStrength) * (this.mode === 'return' ? 2.4 : 1);
    p.vx += (nx * pull - drag * p.vx + this.fx) * h;
    p.vy += (ny * pull - drag * p.vy + this.fy + c.gravity * this.weight) * h;
    p.x += p.vx * h;
    p.y += p.vy * h;

    // The body turns with the web: the strand always leaves the hand the way
    // it does in the artwork. Angles are unwrapped, so circling the pointer
    // adds up to full turns with no snap back.
    if (d > 4) {
      const angle = Math.atan2(-dy, -dx) * DEG;
      this.strandTurns += shortest(angle - this.strandAngle);
      this.strandAngle = angle;
    }
    const target = this.strandTurns + 90 + c.hangAngle + this.spinBase + this.flipAngle + this.pose + this.lean;
    this.rotV += ((target - this.rot) * 150 - this.rotV * 15) * h;
    this.rot += this.rotV * h;
    this.scaleV += ((1 - this.scale) * 320 - this.scaleV * 16) * h;
    this.scale += this.scaleV * h;

    // Keep him on screen.
    const centre = this._centre();
    const r = c.size * 0.46;
    const ox = centre.x < r ? r - centre.x : centre.x > window.innerWidth - r ? window.innerWidth - r - centre.x : 0;
    const oy = centre.y < r ? r - centre.y : centre.y > window.innerHeight - r ? window.innerHeight - r - centre.y : 0;
    if (ox) {
      p.x += ox;
      if (p.vx * ox < 0) p.vx *= -0.3;
    }
    if (oy) {
      p.y += oy;
      if (p.vy * oy < 0) p.vy *= -0.3;
    }
  }

  _render(px, py, t) {
    const { p, anchor } = this;
    const f = (n) => n.toFixed(2);
    const breathe = Math.sin(t * 2.3) * 0.02;
    const squash = clamp(this.scale, 0.7, 1.4);
    this.hero.style.transform =
      `translate3d(${f(p.x - this.handX)}px,${f(p.y - this.handY)}px,0) rotate(${f(this.rot)}deg) ` +
      `scale(${f(squash * (1 - breathe * 0.4))},${f(squash * (1 + breathe))})`;
    const half = this.config.pointerSize / 2;
    this.pointer.style.transform = `translate3d(${f(px - half)}px,${f(py - half)}px,0) scale(${f(this.pointerScale)})`;

    // The strand: a quadratic curve that sags when slack and bows against the motion.
    const dx = p.x - anchor.x;
    const dy = p.y - anchor.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    const slack = Math.max(0, this.rest - d);
    const cx = (anchor.x + p.x) / 2 - clamp(p.vx * 0.02, -16, 16) + (dy / d) * slack * 0.25;
    const cy = (anchor.y + p.y) / 2 - clamp(p.vy * 0.02, -16, 16) + slack * 0.6;
    const path = `M${f(anchor.x)} ${f(anchor.y)}Q${f(cx)} ${f(cy)} ${f(p.x)} ${f(p.y)}`;
    const thin = clamp(this.config.webLength / d, 0.45, 1) * (1 - this.tension * 0.25);
    this.webOutline.setAttribute('d', path);
    this.webCore.setAttribute('d', path);
    this.webOutline.setAttribute('stroke-width', f(1.6 + 1.8 * thin));
    this.webCore.setAttribute('stroke-width', f(0.7 + 0.9 * thin));

    let shotPath = '';
    if (this.shot) {
      const q = easeOut((t - this.shot.at) / this.shot.dur);
      shotPath = `M${f(p.x)} ${f(p.y)}L${f(lerp(p.x, this.shot.x ?? px, q))} ${f(lerp(p.y, this.shot.y ?? py, q))}`;
    }
    if (shotPath !== this._shotPath) {
      this._shotPath = shotPath;
      this.shotOutline.setAttribute('d', shotPath);
      this.shotCore.setAttribute('d', shotPath);
      this.shotOutline.setAttribute('stroke-width', '4');
      this.shotCore.setAttribute('stroke-width', '2');
    }
  }
}
