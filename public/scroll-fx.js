// Scroll motion in the manner of gsap.com/scroll, built on GSAP with
// ScrollTrigger and ScrollSmoother (all three in /vendor):
//   1. smooth scrolling        the page glides to where the wheel sent it
//   2. parallax                elements marked data-speed move at their own pace
//   3. pin                     the About card holds still while its copy scrolls
//   4. scrub                   a few pieces are tied to the scroll position
// Pairs with the "Scroll motion" block in /motion.css. Nothing here hides
// content, so if the library is missing the page simply scrolls natively.
// Skipped entirely under reduced motion. Touch devices keep native scrolling
// (smoothing fights the finger) but still get the scrubbed pieces.
(function () {
  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  var ScrollSmoother = window.ScrollSmoother;
  var html = document.documentElement;
  if (!gsap || !ScrollTrigger) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  gsap.registerPlugin(ScrollTrigger);
  html.classList.add('gsap-on');
  var all = function (selector) {
    return gsap.utils.toArray(selector);
  };

  // ---------- 1 + 2. Smooth scrolling and data-speed parallax ----------
  var smoother = null;
  var wrapper = document.getElementById('smooth-wrapper');
  var content = document.getElementById('smooth-content');
  var mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (ScrollSmoother && wrapper && content && mouse) {
    gsap.registerPlugin(ScrollSmoother);
    html.classList.add('smooth-on');
    smoother = ScrollSmoother.create({
      wrapper: wrapper,
      content: content,
      smooth: 1.1,
      effects: true,
      smoothTouch: false,
    });
    // Other scripts (the hero layers) read the eased position from here.
    window.smoothScrollTop = function () {
      return smoother.scrollTop();
    };
  }

  // ---------- 3. Pin: the About card ----------
  // It used position: sticky, which cannot work inside the smoothed page.
  var card = document.querySelector('#about .card-base.sticky');
  if (smoother && card) {
    gsap.matchMedia().add('(min-width: 64rem)', function () {
      var column = card.parentElement;
      var top = 112;
      card.classList.add('is-pinned');
      ScrollTrigger.create({
        trigger: card,
        start: 'top ' + top + 'px',
        endTrigger: column,
        end: function () {
          return 'bottom ' + (top + card.offsetHeight) + 'px';
        },
        pin: true,
        pinSpacing: false,
        invalidateOnRefresh: true,
      });
      return function () {
        card.classList.remove('is-pinned');
      };
    });
  }

  // ---------- 4. Scrub: tied to the scroll position, reversing on the way up ----------
  // The header mark turns as the page scrolls, like a wheel on the road.
  var mark = document.querySelector('#site-header a[href="#top"] svg, #site-header a[href="/"] svg');
  if (mark) {
    gsap.to(mark, {
      rotation: 720,
      ease: 'none',
      transformOrigin: '50% 50%',
      scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 1 },
    });
  }

  // Each Work screenshot drifts against its coloured tile, and the tile's
  // gradient slides the other way.
  all('.work-grid .shot-frame').forEach(function (frame) {
    var tile = frame.parentElement;
    var scroll = { trigger: tile, start: 'top bottom', end: 'bottom top', scrub: 1 };
    gsap.set(frame, { yPercent: -50, y: 0 });
    gsap.fromTo(frame, { y: 18 }, { y: -18, ease: 'none', scrollTrigger: scroll });
    var mesh = tile.firstElementChild;
    if (mesh && mesh !== frame) {
      gsap.fromTo(mesh, { yPercent: -6 }, { yPercent: 6, ease: 'none', scrollTrigger: Object.assign({}, scroll) });
    }
  });

  // The Experience rail's company plates swing level as each row comes up.
  all('#experience .xp-logo').forEach(function (plate) {
    gsap.fromTo(
      plate,
      { rotation: -7, scale: 0.9 },
      {
        rotation: 0,
        scale: 1,
        ease: 'none',
        scrollTrigger: { trigger: plate, start: 'top 95%', end: 'top 60%', scrub: 1 },
      },
    );
  });

  // Late images and fonts change the page height; measure again once loaded.
  window.addEventListener('load', function () {
    ScrollTrigger.refresh();
  });
})();
