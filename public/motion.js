import { SpiderManCursor } from '/spiderman-cursor.js?v=1';
import { PullCord } from '/pull-cord.js?v=1';
import { SiteLaunch } from '/site-launch.js?v=1';
// Extra motion layer. Pairs with /motion.css and runs after the main site
// script. Each effect is independent and quietly does nothing when its
// elements are missing, the visitor prefers reduced motion, or the browser
// lacks the feature.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const root = document.documentElement;
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

// Hero layers follow the pointer at different depths and drift on scroll.
function heroDepth() {
  const hero = document.getElementById('top');
  if (!hero || reduceMotion.matches) return;
  const layers = Array.from(hero.querySelectorAll('[data-depth], [data-drift]')).map((el) => ({
    el,
    depth: Number(el.dataset.depth ?? 0),
    drift: Number(el.dataset.drift ?? 0),
  }));
  if (!layers.length) return;

  let targetX = 0;
  let targetY = 0;
  let x = 0;
  let y = 0;
  let frame = 0;
  let lastScrolled = -1;

  const render = () => {
    x += (targetX - x) * 0.08;
    y += (targetY - y) * 0.08;
    // With smooth scrolling on, follow the eased position, not the raw one.
    const scrolled = window.smoothScrollTop ? window.smoothScrollTop() : window.scrollY;
    const moving = Math.abs(scrolled - lastScrolled) > 0.05;
    lastScrolled = scrolled;
    layers.forEach(({ el, depth, drift }) => {
      const dx = x * depth;
      const dy = y * depth * 0.6 + scrolled * drift;
      el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
    });
    const settled = !moving && Math.abs(targetX - x) < 0.001 && Math.abs(targetY - y) < 0.001;
    frame = settled ? 0 : requestAnimationFrame(render);
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  if (finePointer.matches) {
    hero.addEventListener(
      'pointermove',
      (event) => {
        targetX = (event.clientX / window.innerWidth) * 2 - 1;
        targetY = (event.clientY / window.innerHeight) * 2 - 1;
        wake();
      },
      { passive: true },
    );
    hero.addEventListener('pointerleave', () => {
      targetX = 0;
      targetY = 0;
      wake();
    });
  }
  window.addEventListener(
    'scroll',
    () => {
      if (window.scrollY < hero.offsetHeight) wake();
    },
    { passive: true },
  );
  wake();
}

// The experience rail fills as the reader scrolls, lighting each role's dot.
function timeline() {
  const list = document.querySelector('#experience ol');
  if (!list) return;
  const roles = Array.from(list.children).filter((el) => el.tagName === 'LI');
  const fill = document.createElement('span');
  fill.className = 'fx-rail-fill';
  fill.setAttribute('aria-hidden', 'true');
  list.prepend(fill);

  if (reduceMotion.matches) {
    list.style.setProperty('--fx-progress', '1');
    roles.forEach((role) => role.classList.add('fx-passed'));
    return;
  }

  let queued = false;
  let active = false;
  const update = () => {
    queued = false;
    const line = window.innerHeight * 0.62;
    const rect = list.getBoundingClientRect();
    const progress = rect.height > 0 ? clamp((line - rect.top) / rect.height, 0, 1) : 0;
    list.style.setProperty('--fx-progress', progress.toFixed(4));
    roles.forEach((role) => {
      const dot = role.querySelector(':scope > span');
      const top = (dot ?? role).getBoundingClientRect().top;
      role.classList.toggle('fx-passed', top < line);
    });
  };
  const onScroll = () => {
    if (!active || queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  new IntersectionObserver((entries) => {
    active = entries.some((entry) => entry.isIntersecting);
    if (active) update();
  }).observe(list);
  update();
}

// The tech tickers speed up and lean while the page is being scrolled.
function tickerVelocity() {
  if (reduceMotion.matches) return;
  const tickers = Array.from(document.querySelectorAll('.marquee')).map((el) => ({
    el,
    animation: el.querySelector('.marquee-track')?.getAnimations?.()[0],
  }));
  if (!tickers.length) return;

  let lastY = window.scrollY;
  let velocity = 0;
  let frame = 0;

  const render = () => {
    const y = window.scrollY;
    velocity += (clamp(y - lastY, -80, 80) - velocity) * 0.2;
    lastY = y;
    const speed = Math.abs(velocity);
    const idle = speed < 0.05;
    tickers.forEach(({ el, animation }) => {
      if (animation) animation.playbackRate = idle ? 1 : 1 + Math.min(speed / 14, 3);
      el.style.setProperty('--fx-skew', idle ? '0deg' : `${clamp(velocity * -0.08, -4, 4).toFixed(2)}deg`);
    });
    frame = idle ? 0 : requestAnimationFrame(render);
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!frame) frame = requestAnimationFrame(render);
    },
    { passive: true },
  );
}

// Featured project previews tilt toward the pointer.
function previewTilt() {
  if (!finePointer.matches || reduceMotion.matches) return;
  document.querySelectorAll('[data-project]').forEach((card) => {
    const preview = card.querySelector('[style*="--from"]');
    if (!preview) return;
    preview.classList.add('fx-tilt');
    card.addEventListener(
      'pointermove',
      (event) => {
        const rect = preview.getBoundingClientRect();
        const px = clamp((event.clientX - rect.left) / rect.width, -0.5, 1.5) - 0.5;
        const py = clamp((event.clientY - rect.top) / rect.height, -0.5, 1.5) - 0.5;
        preview.classList.add('is-tilting');
        preview.style.setProperty('--fx-rx', `${(py * -5).toFixed(2)}deg`);
        preview.style.setProperty('--fx-ry', `${(px * 6).toFixed(2)}deg`);
      },
      { passive: true },
    );
    card.addEventListener('pointerleave', () => {
      preview.classList.remove('is-tilting');
      preview.style.setProperty('--fx-rx', '0deg');
      preview.style.setProperty('--fx-ry', '0deg');
    });
  });
}

// Filtering projects: the cards that stay deal back in, one after another.
function filterShuffle() {
  if (reduceMotion.matches) return;
  // Bubbles up after the filter's own click handler has shown and hidden cards.
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('[data-filter]')) return;
    const fold = window.innerHeight * 1.5;
    let order = 0;
    document.querySelectorAll('[data-project].is-in').forEach((card) => {
      if (card.hidden) return;
      const top = card.getBoundingClientRect().top;
      if (top > fold || top < -window.innerHeight) return;
      card.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 20px, 0) scale(0.97)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 560,
          delay: Math.min(order, 9) * 45,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'backwards',
        },
      );
      order += 1;
    });
  });
}

// Theme switch: light spreads in a circle from the pull cord (or the toggle, if
// there is no cord), and going dark draws it back in.
function themeReveal() {
  if (typeof document.startViewTransition !== 'function') return;
  let passThrough = false;
  document.addEventListener(
    'click',
    (event) => {
      const toggle = event.target.closest?.('[data-theme-toggle]');
      if (!toggle || passThrough || reduceMotion.matches) return;
      // Hold the click, then replay it inside a view transition so the
      // site's own handler still does the actual switching.
      event.stopImmediatePropagation();
      event.preventDefault();

      const rect = toggle.getBoundingClientRect();
      const lamp = window.pullCord?.origin();
      const x = lamp?.x ?? rect.left + rect.width / 2;
      const y = lamp?.y ?? rect.top + rect.height / 2;
      const lightsOff = root.dataset.theme !== 'dark';
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

      root.classList.add('fx-theme');
      root.classList.toggle('fx-theme-off', lightsOff);
      const transition = document.startViewTransition(() => {
        passThrough = true;
        toggle.click();
        passThrough = false;
      });
      transition.ready
        .then(() => {
          const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`];
          root.animate(
            { clipPath: lightsOff ? clipPath.reverse() : clipPath },
            {
              duration: 700,
              easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
              fill: 'both',
              pseudoElement: lightsOff ? '::view-transition-old(root)' : '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {});
      transition.finished.finally(() => root.classList.remove('fx-theme', 'fx-theme-off'));
    },
    true,
  );
}

// The cursor ring turns into an "Open" badge over project cards.
function cursorLabel() {
  if (!finePointer.matches || reduceMotion.matches) return;
  if (!document.getElementById('cursor-ring')) return;
  document.querySelectorAll('[data-project] a').forEach((link) => {
    link.addEventListener('pointerenter', () => document.body.classList.add('fx-cursor-open'));
    link.addEventListener('pointerleave', () => document.body.classList.remove('fx-cursor-open'));
  });
}

// Mascot cursor: Spider-Man hanging from a spiderweb pointer. The component
// lives in /spiderman-cursor.js; every option it takes can be set here.
function spiderManCursor() {
  window.spiderManCursor = new SpiderManCursor();
}

// Lamp chain under the header's theme button; pull or tap it to switch theme.
// Options are listed at the top of /pull-cord.js.
function pullCord() {
  const cord = new PullCord();
  if (cord.layer) window.pullCord = cord;
}

// 3D send-off between a project card and its live site.
function siteLaunch() {
  new SiteLaunch();
}

// Header button that shows the whole site in full screen, and leaves it again.
// The button stays hidden where the browser cannot do it (iPhone Safari).
function fullscreenToggle() {
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
  const buttons = document.querySelectorAll('[data-fullscreen-toggle]');
  if (!buttons.length || !request || !exit || enabled === false) return;

  const current = () => document.fullscreenElement || document.webkitFullscreenElement;
  const sync = () => {
    const on = Boolean(current());
    buttons.forEach((button) => {
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', on ? 'Exit full screen' : 'View site in full screen');
      button.title = on ? 'Exit full screen' : 'Full screen';
    });
  };
  buttons.forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => {
      const done = current() ? exit.call(document) : request.call(root);
      if (done && done.catch) done.catch(() => {});
    });
  });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  sync();
}

function init() {
  [heroDepth, timeline, tickerVelocity, previewTilt, filterShuffle, themeReveal, cursorLabel, spiderManCursor, fullscreenToggle, pullCord, siteLaunch].forEach((effect) => {
    try {
      effect();
    } catch (error) {
      console.error(error);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
