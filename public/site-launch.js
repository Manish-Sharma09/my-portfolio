// SiteLaunch: a 3D send-off when a project card is clicked.
//
// The card's screenshot lifts off the page as a solid browser window, turns
// once through a tunnel of frames, then rushes the camera as the live site
// opens in its new tab. The site's server is contacted straight away, so the
// time is spent warming the connection.
//
//   Click or Enter   skip ahead and open now
//   Escape           stay on the portfolio
//
// Clicks with a modifier key, middle clicks and visitors who prefer reduced
// motion get the plain link.

const LINKS = '[data-project] a[target="_blank"][href^="http"]';
const FLY = 1150; // ms: lift off and turn
const DIVE = 420; // ms: rush the camera
const DEPTH = 30; // px: thickness of the window
const EYE = 1200; // px: camera distance, same as `perspective` in motion.css

export class SiteLaunch {
  constructor() {
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('click', (event) => {
      const link = event.target.closest?.(LINKS);
      if (!link || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (this.still.matches || !link.animate) return;
      event.preventDefault();
      if (!this.el) this._start(link);
    });
  }

  _start(link) {
    this.url = link.href;
    const card = link.closest('[data-project]');
    const name = card.querySelector('h3')?.textContent.trim() || link.hostname;
    const host = link.hostname.replace(/^www\./, '');
    this._warm(link.origin);
    this._build(card, name, host);

    this.timers = [];
    this.off = new AbortController();
    const { signal } = this.off;
    this.el.addEventListener('click', (e) => {
      if (this.el.dataset.state !== 'blocked') this._open();
      else {
        // Let the fallback link do its own work before the curtain goes.
        if (e.target.closest('a')) setTimeout(() => this._close(), 0);
        else this._close();
      }
    }, { signal });
    for (const type of ['wheel', 'touchmove']) {
      this.el.addEventListener(type, (e) => e.preventDefault(), { signal, passive: false });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this._close();
      else if (e.key === 'Enter' && this.el.dataset.state !== 'blocked') {
        e.preventDefault();
        this._open();
      }
    }, { signal });

    this._fly(card);
    this._count();
    this.timers.push(setTimeout(() => this._dive(), FLY));
    this.timers.push(setTimeout(() => this._open(), FLY + DIVE - 60));
  }

  _warm(origin) {
    const hint = document.createElement('link');
    hint.rel = 'preconnect';
    hint.href = origin;
    document.head.append(hint);
    setTimeout(() => hint.remove(), 10000);
  }

  _build(card, name, host) {
    const el = document.createElement('div');
    el.className = 'launch';
    el.innerHTML = `
      <div class="launch-stage" aria-hidden="true">
        ${Array.from({ length: 7 }, (_, i) => `<i class="launch-ring" style="--i:${i}"></i>`).join('')}
        <div class="launch-window" style="--depth:${DEPTH}px">
          <div class="launch-face launch-front">
            <div class="launch-bar"><b></b><b></b><b></b><span></span></div>
            <div class="launch-shot"></div>
          </div>
          <div class="launch-face launch-back"><strong></strong></div>
          <i class="launch-side launch-left"></i><i class="launch-side launch-right"></i>
          <i class="launch-side launch-top"></i><i class="launch-side launch-bottom"></i>
        </div>
      </div>
      <div class="launch-info">
        <p role="status"><small>Opening</small><span></span></p>
        <a target="_blank" rel="noreferrer noopener">Open site</a>
        <output aria-hidden="true">0</output>
      </div>
      <div class="launch-line" aria-hidden="true"><i></i></div>`;
    el.querySelector('.launch-bar span').textContent = host;
    el.querySelector('.launch-back strong').textContent = name;
    el.querySelector('.launch-info p span').textContent = name;
    el.querySelector('.launch-info a').href = this.url;

    // The card's own colours fill the window; its screenshot sits on top.
    const grain = card.querySelector('.grain');
    const mesh = [grain, grain?.firstElementChild]
      .filter(Boolean)
      .map((node) => getComputedStyle(node).backgroundImage)
      .find((image) => image !== 'none');
    if (mesh) el.style.setProperty('--mesh', mesh);
    const thumb = card.querySelector('img[data-thumb]');
    if (thumb?.complete && thumb.naturalWidth) {
      const shot = new Image();
      el.style.setProperty('--ratio', Math.min(thumb.naturalHeight / thumb.naturalWidth, 0.7));
      shot.alt = '';
      shot.src = thumb.currentSrc || thumb.src;
      el.querySelector('.launch-shot').append(shot);
    }
    document.body.append(el);
    this.el = el;
    this.window = el.querySelector('.launch-window');
  }

  _pose(x, y, z, rx, ry, rz, s) {
    return `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;
  }

  _fly(card) {
    const from = (card.querySelector('img[data-thumb]') || card).getBoundingClientRect();
    const to = this.window.getBoundingClientRect();
    const x = from.left + from.width / 2 - (to.left + to.width / 2);
    const y = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    this.window.animate(
      [
        { transform: this._pose(x, y, 0, 0, 0, 0, s), easing: 'cubic-bezier(0.5, 0, 0.7, 0.6)' },
        { transform: this._pose(x * 0.55, y * 0.5 - 24, 160, 16, -95, -5, (s + 1) / 2), offset: 0.36, easing: 'cubic-bezier(0.25, 0.4, 0.3, 1)' },
        { transform: this._pose(0, 0, 0, 7, -384, 2, 1), offset: 0.88, easing: 'ease-in-out' },
        { transform: this._pose(0, 0, -50, 3, -370, 0, 1) },
      ],
      { duration: FLY, fill: 'forwards' },
    );
  }

  _dive() {
    this.el.dataset.state = 'dive';
    this.window.animate(
      [
        { transform: this._pose(0, 0, -50, 3, -370, 0, 1) },
        { transform: this._pose(0, 0, EYE * 0.86, 0, -360, 0, 1) },
      ],
      { duration: DIVE, easing: 'cubic-bezier(0.7, 0, 0.9, 0.5)', fill: 'forwards' },
    );
  }

  _count() {
    const el = this.el;
    const out = el.querySelector('output');
    const line = el.querySelector('.launch-line i');
    const began = performance.now();
    const step = (now) => {
      if (this.el !== el) return;
      const t = Math.min(Math.max(now - began, 0) / (FLY + DIVE - 60), 1);
      const value = 1 - (1 - t) ** 2;
      out.textContent = String(Math.round(value * 100));
      line.style.transform = `scaleX(${value})`;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  _open() {
    if (!this.el || this.opened) return;
    this.opened = true;
    this.timers.forEach(clearTimeout);
    // Without "noopener" here the browser tells us whether the tab was blocked;
    // the link back to this page is cut by hand instead.
    const tab = window.open(this.url, '_blank');
    if (tab) {
      try { tab.opener = null; } catch { /* already on another origin */ }
      this._close();
      return;
    }
    // Popup blocked: stop here and offer the link to click.
    this.el.dataset.state = 'blocked';
    this.window.getAnimations().forEach((a) => a.cancel());
    this.el.querySelector('.launch-info small').textContent = 'Ready';
    this.el.querySelector('.launch-info a').focus({ preventScroll: true });
  }

  _close() {
    const el = this.el;
    if (!el) return;
    this.timers.forEach(clearTimeout);
    this.off.abort();
    this.el = null;
    this.opened = false;
    el.style.pointerEvents = 'none';
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' });
    setTimeout(() => el.remove(), 400);
  }
}
