/* Panel lateral, tema en desplegable y reducir movimiento. */
(function () {
  "use strict";

  var root = document.documentElement;
  var panel = document.getElementById("side-panel");
  var scrim = document.querySelector(".side-scrim");
  var toggle = document.querySelector(".nav-toggle");
  if (!panel || !toggle) return;

  var lockedY = 0;

  function setOpen(open) {
    panel.classList.toggle("is-open", open);
    if (scrim) {
      scrim.hidden = false;
      scrim.classList.toggle("is-open", open);
    }
    panel.setAttribute("aria-hidden", open ? "false" : "true");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    var lang = root.lang === "en" ? "en" : "es";
    toggle.setAttribute("aria-label", open ? (lang === "en" ? "Close menu" : "Cerrar menú") : (lang === "en" ? "Open menu" : "Abrir menú"));
    document.body.classList.toggle("side-open", open);
    if (open) {
      lockedY = window.scrollY || 0;
      document.body.style.top = "-" + lockedY + "px";
      document.body.style.position = "fixed";
      document.body.style.width = "100%";
    } else {
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.width = "";
      window.scrollTo(0, lockedY);
    }
  }

  toggle.addEventListener("click", function (event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    setOpen(!panel.classList.contains("is-open"));
  }, true);

  panel.addEventListener("click", function (event) {
    if (event.target.closest("[data-side-close], .side-nav a")) setOpen(false);
  });
  if (scrim) scrim.addEventListener("click", function () { setOpen(false); });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") setOpen(false);
  });

  function syncLang() {
    var lang = root.lang === "en" ? "en" : "es";
    panel.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      var code = btn.getAttribute("data-set-lang");
      btn.setAttribute("aria-pressed", code === lang ? "true" : "false");
      /* ES = España, EN = England. Nunca un ES en el botón inglés. */
      var label = btn.querySelector("span");
      if (label) label.textContent = code === "en" ? "EN" : "ES";
      btn.setAttribute("lang", code === "en" ? "en" : "es");
    });
  }
  syncLang();

  panel.querySelectorAll("[data-set-lang]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (window.hiromiApplyLang) window.hiromiApplyLang(btn.getAttribute("data-set-lang"));
      syncLang();
    });
  });

  function syncTheme() {
    var theme = root.getAttribute("data-theme") || "system";
    document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
      var on = btn.getAttribute("data-set-theme") === theme;
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
  }

  document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (window.hiromiApplyTheme) window.hiromiApplyTheme(btn.getAttribute("data-set-theme"));
      syncTheme();
      var pop = document.querySelector(".theme-pop");
      if (pop) pop.classList.remove("is-open");
    });
  });

  var motionBox = panel.querySelector("[data-reduce-motion]");
  function motionOn() {
    return root.classList.contains("reduce-motion");
  }
  if (motionBox) {
    motionBox.checked = motionOn();
    motionBox.addEventListener("change", function () {
      var reduce = motionBox.checked;
      root.classList.toggle("reduce-motion", reduce);
      root.classList.toggle("motion-full", !reduce);
      try { localStorage.setItem("hiromi-motion", reduce ? "reduce" : "full"); } catch (error) {}
    });
  }

  function markCurrent() {
    var current = document.querySelector('#site-nav a[aria-current="true"]');
    var href = current ? current.getAttribute("href") : "";
    panel.querySelectorAll(".side-nav a").forEach(function (link) {
      if (href && link.getAttribute("href") === href) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }
  window.addEventListener("scroll", markCurrent, { passive: true });
  markCurrent();

  panel.querySelectorAll(".side-nav a").forEach(function (link) {
    link.addEventListener("mousemove", function (event) {
      if (root.classList.contains("reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches && !root.classList.contains("motion-full")) return;
      var box = link.getBoundingClientRect();
      var x = (event.clientX - box.left) / box.width - 0.5;
      var y = (event.clientY - box.top) / box.height - 0.5;
      link.style.transform = "perspective(700px) rotateY(" + (x * 6) + "deg) rotateX(" + (-y * 4) + "deg)";
    });
    link.addEventListener("mouseleave", function () { link.style.transform = ""; });
  });

  document.addEventListener("hiromi-lang", syncLang);
  syncLang();
  syncTheme();
  if (location.hash === "#abrir-menu") setOpen(true);
})();
