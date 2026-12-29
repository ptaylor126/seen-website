/* ============================================================
   The lists pages. Three small jobs, each an extra on top of a page
   that is complete without it:

   1. On a phone, the "get the app" buttons go straight to that
      phone's store. They are plain links, so they also work inside
      apps' own browsers (TikTok, Instagram). On a computer they stay
      as written: down to the two store badges.
   2. "Send" opens the phone's share menu with this list's link, or
      copies the link and says so.
   3. The bar at the bottom steps aside once the store badges are on
      screen.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- 1. Store links ---------- */
  var ua = navigator.userAgent || "";
  var isAndroid = /Android/i.test(ua);
  // An iPad says it is a Mac; a Mac has no touch screen.
  var isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var store = isIos ? document.body.dataset.ios : isAndroid ? document.body.dataset.play : "";
  if (store) {
    [].forEach.call(document.querySelectorAll("[data-store]"), function (a) {
      a.href = store;
    });
  }

  /* ---------- 2. Send ---------- */
  var toastEl = document.getElementById("toast");
  var toastTimer;
  function toast(message, ms) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("on");
    }, ms || 2200);
  }

  var canonical = document.querySelector('link[rel="canonical"]');
  var url = canonical ? canonical.href : location.href;
  var heading = document.querySelector('meta[property="og:title"]');
  var title = heading ? heading.content : document.title;

  // For browsers with no clipboard access: select the link in a
  // off-screen field and ask the browser to copy it.
  function copyTheOldWay() {
    var field = document.createElement("textarea");
    field.value = url;
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, url.length);
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {}
    document.body.removeChild(field);
    return ok;
  }
  function copied(ok) {
    if (ok) toast("Link copied");
    // Nothing worked: show the address so it can be typed or held.
    else toast("Copy this link: " + url.replace(/^https?:\/\//, ""), 6000);
  }
  function copy() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(
        function () {
          copied(true);
        },
        function () {
          copied(copyTheOldWay());
        }
      );
    } else {
      copied(copyTheOldWay());
    }
  }
  function send() {
    if (navigator.share) {
      navigator.share({ title: title, url: url }).catch(function (err) {
        // Closing the share menu is not a failure.
        if (!err || err.name !== "AbortError") copy();
      });
    } else {
      copy();
    }
  }
  [].forEach.call(document.querySelectorAll("[data-share]"), function (button) {
    button.hidden = false;
    button.addEventListener("click", send);
  });

  /* ---------- 3. The bar ---------- */
  var bar = document.getElementById("bar");
  var end = document.getElementById("get");
  if (bar && end && "IntersectionObserver" in window) {
    new IntersectionObserver(
      function (entries) {
        var e = entries[0];
        bar.classList.toggle("off", e.isIntersecting || e.boundingClientRect.top < 0);
      },
      { threshold: 0.3 }
    ).observe(end);
  }
})();
