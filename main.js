/* ============================================================
   Seen website. Two parts, no dependencies:

   1. The wordmark's eyes (every page with the site header).
   2. The home page's story: which of the five steps is on, and the
      swipe-and-match sequence that plays on the fifth.

   Everything here is decoration on top of a page that is complete
   without it: with JavaScript off, all the text and both store
   buttons are still there and the stage rests on step one.
   ============================================================ */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. Eyes ----------
     The irises follow the pointer across the screen. Left alone for
     2.5s they wander: right, left, middle, every 1.4s. Distances are
     in the wordmark's own units (it is 906 wide). */
  var irises = [].slice.call(document.querySelectorAll(".iris"));
  var glances = [44, -10, 21];
  var glance = 0;
  var idle;

  function look(x) {
    irises.forEach(function (iris) {
      iris.style.transform = "translateX(" + x + "px)";
    });
  }
  function wander() {
    look(glances[glance++ % glances.length]);
    idle = setTimeout(wander, 1400);
  }
  if (irises.length) {
    window.addEventListener(
      "pointermove",
      function (e) {
        look(-10 + (e.clientX / window.innerWidth) * 54);
        clearTimeout(idle);
        if (!reduceMotion) idle = setTimeout(wander, 2500);
      },
      { passive: true }
    );
    if (!reduceMotion) wander();
  }

  /* ---------- 2. Story ---------- */
  var stage = document.querySelector(".stage");
  if (!stage) return;

  var steps = [].slice.call(document.querySelectorAll(".step"));
  var narrow = window.matchMedia("(max-width: 820px)");
  var deck = stage.querySelector(".deck");
  var match = stage.querySelector(".mm");
  var cards = [].slice.call(deck.querySelectorAll(".sw"));
  var kernels = match.querySelector(".kern");
  var timers = [];
  var animations = [];
  var canAnimate = typeof deck.animate === "function";

  // The step whose middle is nearest the reading line wins: the middle
  // of the screen, or three quarters down on a phone, where the stage
  // is pinned across the top half. CSS does the rest from data-s.
  function pick() {
    var line = window.innerHeight * (narrow.matches ? 0.75 : 0.5);
    var best = 0;
    var bestDistance = Infinity;
    steps.forEach(function (step, i) {
      var r = step.getBoundingClientRect();
      var middle = r.top + Math.min(r.height, window.innerHeight) / 2;
      var distance = Math.abs(middle - line);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    });
    if (stage.dataset.s === String(best)) return;
    stage.dataset.s = best;
    steps.forEach(function (step, i) {
      step.classList.toggle("on", i === best);
    });
    if (best === steps.length - 1) play();
    else stop();
  }

  /* ----- Swipe and match -----
     Four cards: no, yes, no, yes. Each leans (420ms) and shows its
     stamp, holds, then flies off (450ms) as the next comes forward;
     1450ms a card. The last yes is the match. */
  function at(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }
  function animate(el, keyframes, options) {
    var a = el.animate(keyframes, Object.assign({ fill: "forwards" }, options));
    animations.push(a);
    return a;
  }
  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
    animations.forEach(function (a) {
      a.cancel();
    });
    animations = [];
    kernels.innerHTML = "";
    match.style.opacity = 0;
    cards.forEach(function (card) {
      card.style.opacity = 0;
      card.querySelector(".stamp").style.opacity = 0;
    });
  }
  var BEHIND = "translateY(10px) scale(.95)";
  function behind(i) {
    var card = cards[i];
    if (!card) return;
    card.style.zIndex = 10 - i;
    animate(card, [{ opacity: 0, transform: BEHIND }, { opacity: 0.6, transform: BEHIND }], { duration: 250 });
  }
  function front(i) {
    var card = cards[i];
    if (!card) return;
    card.style.zIndex = 10 - i;
    animate(card, [{ opacity: 0.6, transform: BEHIND }, { opacity: 1, transform: "none" }], {
      duration: 250,
      easing: "ease-out",
    });
  }
  function play() {
    stop();
    // Reduced motion (or no Web Animations): straight to the match.
    if (reduceMotion || !canAnimate) {
      match.style.opacity = 1;
      return;
    }
    cards[0].style.zIndex = 10;
    animate(cards[0], [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    behind(1);
    var t = 600;
    cards.forEach(function (card, i) {
      var dir = card.dataset.d === "yes" ? 1 : -1;
      var stamp = card.querySelector(".stamp");
      var leaning = "translateX(" + 60 * dir + "px) rotate(" + 5 * dir + "deg)";
      var gone = "translateX(" + 560 * dir + "px) rotate(" + 24 * dir + "deg)";
      at(t, function () {
        animate(card, [{ transform: "none", opacity: 1 }, { transform: leaning, opacity: 1 }], {
          duration: 420,
          easing: "ease-out",
        });
        animate(stamp, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 80 });
      });
      at(t + 900, function () {
        animate(card, [{ transform: leaning, opacity: 1 }, { transform: gone, opacity: 0 }], {
          duration: 450,
          easing: "ease-in",
        });
        front(i + 1);
        behind(i + 2);
      });
      t += 1450;
    });
    at(t - 100, showMatch);
  }
  function showMatch() {
    var out = "cubic-bezier(.33,1,.68,1)";
    match.style.opacity = 1;
    animate(match.querySelector(".mpw"), [{ transform: "scale(.7)" }, { transform: "scale(1)" }], {
      duration: 300,
      easing: out,
    });
    animate(
      match.querySelector(".f-left"),
      [{ transform: "translateX(-140px)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 320, delay: 100, easing: out }
    );
    animate(
      match.querySelector(".f-right"),
      [{ transform: "translateX(140px)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 320, delay: 100, easing: out }
    );
    animate(
      match.querySelector(".mt"),
      [
        { transform: "scale(.5)", opacity: 0, offset: 0 },
        { transform: "scale(.5)", opacity: 1, offset: 0.25 },
        { transform: "scale(1.12)", opacity: 1, offset: 0.69 },
        { transform: "scale(1)", opacity: 1 },
      ],
      { duration: 500 }
    );
    at(420, popcorn);
  }
  // Fourteen kernels thrown up from between the two faces, alternating
  // sides, falling under gravity and fading over their last 0.2s.
  function popcorn() {
    var COUNT = 14;
    var SPREAD = 0.45; // seconds over which they launch
    var FLIGHT = 0.75; // seconds each one lasts
    var GRAVITY = 1100;
    var start = performance.now();
    var pieces = [];
    for (var i = 0; i < COUNT; i++) {
      var side = i % 2 ? -1 : 1;
      var size = 14 + Math.round(Math.random() * 6);
      var lobe = size * 0.62;
      var el = document.createElement("div");
      el.className = "kp";
      el.style.width = el.style.height = size + "px";
      el.style.opacity = 0;
      el.innerHTML =
        '<b style="width:' + lobe + "px;height:" + lobe + "px;left:0;top:" + size * 0.25 + 'px"></b>' +
        '<b style="width:' + lobe + "px;height:" + lobe + "px;right:0;top:" + size * 0.25 + 'px"></b>' +
        '<b style="width:' + lobe + "px;height:" + lobe + "px;left:" + size * 0.19 + 'px;top:0"></b>' +
        '<i style="width:' + size * 0.34 + "px;height:" + size * 0.34 + "px;left:" + size * 0.33 + 'px;bottom:0"></i>';
      kernels.appendChild(el);
      pieces.push({
        el: el,
        delay: (i / COUNT) * SPREAD + Math.random() * 0.03,
        vx: side * (30 + Math.random() * 120),
        vy: -(380 + Math.random() * 100),
        spin: (Math.random() - 0.5) * 540,
      });
    }
    (function frame(now) {
      var elapsed = (now - start) / 1000;
      pieces.forEach(function (p) {
        var s = elapsed - p.delay;
        if (s <= 0 || s >= FLIGHT) {
          p.el.style.opacity = 0;
          return;
        }
        var left = FLIGHT - s;
        p.el.style.opacity = left < 0.2 ? left / 0.2 : 1;
        p.el.style.transform =
          "translate(" + p.vx * s + "px," + (p.vy * s + 0.5 * GRAVITY * s * s) + "px) " +
          "scale(" + (0.3 + 0.7 * Math.min(1, s / 0.08)) + ") rotate(" + p.spin * s + "deg)";
      });
      if (elapsed < SPREAD + FLIGHT + 0.1) requestAnimationFrame(frame);
    })(start);
  }

  stop();
  window.addEventListener("scroll", pick, { passive: true });
  window.addEventListener("resize", pick);
  pick();
})();
