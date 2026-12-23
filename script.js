/* HIROMI GLOBAL PROJECTS SL
   Idioma, menú, revelado suave y una inclinación muy leve en tarjetas.
   No depende de librerías. El contenido sigue siendo legible sin este archivo:
   el idioma por defecto es español y el menú móvil se muestra en flujo. */
(function () {
  "use strict";

  var KEY = "hiromi-lang";
  var root = document.documentElement;

  /* RONDA 3: solo manda lo guardado en localStorage. Si no hay nada,
     el idioma del documento (espanol por defecto). Sin puerta "booted"
     ni idioma del navegador: antes, una vez marcado booted, readLang
     ignoraba lo guardado. */
  function readLang() {
    try {
      var saved = localStorage.getItem(KEY);
      if (saved === "es" || saved === "en") return saved;
    } catch (error) {
      /* almacenamiento no disponible: se queda el idioma del documento */
    }
    return root.lang === "en" ? "en" : "es";
  }

  function applyLang(lang) {
    if (window.hiromiApplyLang && window.hiromiApplyLang !== applyLang) { window.hiromiApplyLang(lang); return; }
    if (lang !== "es" && lang !== "en") lang = "es";
    root.lang = lang;
    root.dataset.booted = "1";
    try {
      localStorage.setItem(KEY, lang);
    } catch (error) {
      /* modo privado u origen file: el idioma funciona igual en la sesión */
    }

    var title = root.getAttribute("data-title-" + lang);
    if (title) document.title = title;

    var description = root.getAttribute("data-desc-" + lang);
    var meta = document.querySelector('meta[name="description"]');
    if (meta && description) meta.setAttribute("content", description);

    ["og:title", "og:description", "og:locale"].forEach(function (property) {
      var node = document.querySelector('meta[property="' + property + '"]');
      if (!node) return;
      if (property === "og:title" && title) node.setAttribute("content", title);
      if (property === "og:description" && description) node.setAttribute("content", description);
      if (property === "og:locale") node.setAttribute("content", lang === "en" ? "en_GB" : "es_ES");
    });

    document.querySelectorAll("[data-aria-es]").forEach(function (el) {
      var value = el.getAttribute("data-aria-" + lang);
      if (value) {
        el.setAttribute("aria-label", value);
        if (el.hasAttribute("data-tip")) el.title = value;
      }
    });

    document.querySelectorAll("[data-alt-es]").forEach(function (el) {
      var value = el.getAttribute("data-alt-" + lang);
      if (value) el.setAttribute("alt", value);
    });

    document.querySelectorAll(".lang-toggle").forEach(function (sw) {
      var en = lang === "en";
      sw.removeAttribute("aria-checked");
      sw.removeAttribute("role");
      var label = en ? "Switch to Spanish" : "Cambiar a inglés";
      sw.setAttribute("aria-label", label);
      sw.setAttribute("title", label);
    });
    if (typeof syncThemeButton === "function") syncThemeButton();
    window.dispatchEvent(new CustomEvent("hiromi-lang"));

    var menuButton = document.querySelector(".nav-toggle");
    var menu = document.querySelector("#site-nav");
    if (menuButton && menu) {
      var openNow = menu.classList.contains("is-open");
      menuButton.setAttribute("aria-label", openNow
        ? (lang === "en" ? "Close menu" : "Cerrar menú")
        : (lang === "en" ? "Open menu" : "Abrir menú"));
    }
  }

  document.querySelectorAll(".lang-toggle").forEach(function (sw) {
    sw.addEventListener("click", function () {
      var next = root.lang === "en" ? "es" : "en";
      if (window.hiromiApplyLang) { applyLang(next); return; }
      /* i18n.js no ha cargado: guardar la eleccion y recargar; el script
         del <head> aplica el idioma guardado antes de pintar. */
      try { localStorage.setItem(KEY, next); } catch (error) {}
      location.reload();
    });
  });

  var themeOrder = ["light", "dark", "system"];
  var themeMedia = window.matchMedia("(prefers-color-scheme: dark)");

  function applyTheme(theme) {
    if (theme !== "light" && theme !== "dark") theme = "system";
    var dark = theme === "dark" || (theme === "system" && themeMedia.matches);
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-applied", dark ? "dark" : "light");
    root.style.colorScheme = dark ? "dark" : "light";
    try { localStorage.setItem("hiromi-theme", theme); } catch (error) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#071422" : "#0A2540");
    syncThemeButton();
  }

  function syncThemeButton() {
    var theme = root.getAttribute("data-theme") || "system";
    if (theme !== "light" && theme !== "dark") theme = "system";
    var lang = root.lang === "en" ? "en" : "es";
    var label = theme === "light"
      ? (lang === "en" ? "Theme: light" : "Tema: claro")
      : theme === "dark"
        ? (lang === "en" ? "Theme: dark" : "Tema: oscuro")
        : (lang === "en" ? "Theme: system" : "Tema: sistema");
    document.querySelectorAll(".theme-toggle").forEach(function (btn) {
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
    document.querySelectorAll("[data-theme-choice]").forEach(function (choice) {
      var on = choice.getAttribute("data-theme-choice") === theme;
      choice.classList.toggle("is-on", on);
      choice.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  document.querySelectorAll(".theme-menu").forEach(function (menu) {
    var btn = menu.querySelector(".theme-toggle");
    var pop = menu.querySelector(".theme-pop");
    if (!btn || !pop) return;
    btn.addEventListener("click", function (event) {
      event.stopPropagation();
      var open = pop.hasAttribute("hidden");
      document.querySelectorAll(".theme-pop").forEach(function (other) { other.hidden = true; });
      pop.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
  document.querySelectorAll("[data-theme-choice]").forEach(function (choice) {
    choice.addEventListener("click", function (event) {
      event.stopPropagation();
      applyTheme(choice.getAttribute("data-theme-choice"));
      document.querySelectorAll(".theme-pop").forEach(function (pop) { pop.hidden = true; });
      document.querySelectorAll(".theme-menu .theme-toggle").forEach(function (btn) {
        btn.setAttribute("aria-expanded", "false");
      });
    });
  });
  document.addEventListener("click", function () {
    document.querySelectorAll(".theme-pop").forEach(function (pop) { pop.hidden = true; });
    document.querySelectorAll(".theme-menu .theme-toggle").forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
  });
  document.querySelectorAll(".theme-toggle").forEach(function (btn) {
    if (btn.closest(".theme-menu")) return;
    btn.addEventListener("click", function () {
      var current = root.getAttribute("data-theme") || "system";
      var index = themeOrder.indexOf(current);
      applyTheme(themeOrder[(index + 1) % themeOrder.length]);
    });
  });

  if (themeMedia.addEventListener) {
    themeMedia.addEventListener("change", function () {
      if ((root.getAttribute("data-theme") || "system") === "system") applyTheme("system");
    });
  }

  applyLang(readLang());

  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector("#site-nav");

  var lockedY = 0;

  function setMenu(open) {
    if (!nav || !toggle) return;
    if (open) {
      lockedY = window.scrollY || 0;
      document.body.style.top = "-" + lockedY + "px";
      nav.classList.add("is-open");
      document.body.classList.add("nav-open");
      var first = nav.querySelector("a");
      if (first) first.focus();
    } else {
      nav.classList.remove("is-open");
      document.body.classList.remove("nav-open");
      document.body.style.top = "";
      window.scrollTo(0, lockedY);
    }
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    var lang = root.lang === "en" ? "en" : "es";
    toggle.setAttribute("aria-label", open
      ? (lang === "en" ? "Close menu" : "Cerrar menú")
      : (lang === "en" ? "Open menu" : "Abrir menú"));
  }

  function closeMenu() {
    setMenu(false);
  }

  if (toggle && nav) {
    root.classList.add("js");
    toggle.hidden = false;
    toggle.addEventListener("click", function () {
      setMenu(!nav.classList.contains("is-open"));
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });

    nav.addEventListener("keydown", function (event) {
      if (event.key !== "Tab" || !nav.classList.contains("is-open")) return;
      var items = nav.querySelectorAll("a");
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        closeMenu();
        toggle.focus();
      }
    });

    document.addEventListener("click", function (event) {
      if (!nav.classList.contains("is-open")) return;
      if (nav.contains(event.target) || toggle.contains(event.target)) return;
      closeMenu();
    });

    var desktop = window.matchMedia("(min-width: 960px)");
    var onDesktop = function (event) {
      if (event.matches) closeMenu();
    };
    if (desktop.addEventListener) desktop.addEventListener("change", onDesktop);
  }

  var header = document.querySelector(".header");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  var blocks = document.querySelectorAll(".reveal");
  var markIn = function (el) { el.classList.add("is-in"); };
  var inView = function (el) {
    var rect = el.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight * 0.96;
  };
  var revealVisible = function () {
    blocks.forEach(function (el) {
      if (!el.classList.contains("is-in") && inView(el)) markIn(el);
    });
  };

  if (reduce || typeof IntersectionObserver !== "function") {
    document.documentElement.classList.add("is-settled");
    blocks.forEach(markIn);
  } else {
    root.classList.add("reveal-ready");
    revealVisible();
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          markIn(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.05, rootMargin: "0px 0px 48px 0px" }
    );
    blocks.forEach(function (el) {
      if (!el.classList.contains("is-in")) observer.observe(el);
    });
    window.addEventListener("scroll", revealVisible, { passive: true });
    window.addEventListener("resize", revealVisible);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) revealVisible();
    });
    window.setTimeout(function () {
      document.documentElement.classList.add("is-settled");
      blocks.forEach(markIn);
    }, 800);
  }

  /* RONDA 9: aparicion al bajar para cuadros, iconos, vinetas e
     imagenes de toda la web. No toca el sistema .reveal anterior.
     Las clases se ponen desde JS (no hay que editar el HTML): cada
     elemento entra desde un lado, desde arriba o desde abajo, con
     perspectiva 3D y un escalonado corto dentro de su grupo.
     Sin IntersectionObserver o con movimiento reducido no se oculta
     nada (no se pone rv-ready). Si el observador falla, el control
     por scroll/resize/visibilidad marca lo que ya esta en pantalla.
     No hay temporizador global: lo que esta abajo sigue oculto
     hasta bajar hasta ello. Las metricas ya tienen su propia
     animacion (trust-board) y el hero la suya: no se les pone .rv.
     Los iconos de valores de la portada (.hero-values) quedan fuera
     a proposito: Luis aclara cual es el quinto icono y que palabra
     lleva (3 arriba y 2 abajo) antes de tocarlos. */
  (function scrollReveal() {
    if (reduce || typeof IntersectionObserver !== "function") return;
    var SELECTOR = [
      ".svc-card", ".value", ".bento-cell", ".card", ".contact-card",
      ".review-card", ".faq-item", ".machine-panel", ".shot",
      ".machine-tab", ".industry-chip", ".calc-card", ".zone-card",
      ".seal", ".contact-aside", ".steps-grid li", ".qualities li",
      ".svc-peek li", ".svc-more li", ".seal li",
      ".machine-panel li", ".footer-grid > *", ".about-grid > *",
      ".contact-grid > *", "main .kicker", "main .lede"
    ].join(", ");
    var DIRS = ["rv-left", "rv-right", "rv-up", "rv-down"];
    var items = [];
    document.querySelectorAll(SELECTOR).forEach(function (el) {
      if (el.classList.contains("reveal") || el.classList.contains("rv")) return;
      if (el.closest(".side-panel, header, dialog, #lightbox, #player, .float-wa, .float-ig, .float-tt, .to-top")) return;
      if (el.closest(".hero")) return;
      if (el.closest(".trust-board")) return;
      el.classList.add("rv");
      var parent = el.parentElement;
      var sibs = parent ? Array.prototype.filter.call(parent.children, function (c) { return c.classList.contains("rv"); }) : [];
      var idx = sibs.indexOf(el);
      var dir;
      if (el.tagName === "LI") dir = "rv-left";
      else if (el.matches("figure, .shot")) dir = idx % 2 ? "rv-down" : "rv-up";
      else dir = DIRS[idx % 4];
      el.classList.add(dir);
      el.style.setProperty("--rv-d", String((idx % 4) * 70) + "ms");
      items.push(el);
    });
    if (!items.length) return;
    var markRvIn = function (el) { el.classList.add("is-in"); };
    var rvVisible = function () {
      items.forEach(function (el) {
        if (!el.classList.contains("is-in") && inView(el)) markRvIn(el);
      });
    };
    root.classList.add("rv-ready");
    rvVisible();
    var rvObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          markRvIn(entry.target);
          rvObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -6% 0px" }
    );
    items.forEach(function (el) {
      if (!el.classList.contains("is-in")) rvObserver.observe(el);
    });
    window.addEventListener("scroll", rvVisible, { passive: true });
    window.addEventListener("resize", rvVisible);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) rvVisible();
    });
    window.addEventListener("load", function () { window.setTimeout(rvVisible, 300); });
  })();

  var board = document.querySelector(".trust-board");
  if (board) {
    var finishCount = function (el, target) {
      el.textContent = String(target);
    };
    var playCount = function (el, target) {
      if (el.getAttribute("data-counted") === "1") return;
      el.setAttribute("data-counted", "1");
      finishCount(el, target);
      if (reduce || document.hidden) return;
      var start = performance.now();
      var dur = 700;
      var frame = function (now) {
        if (document.hidden) {
          finishCount(el, target);
          return;
        }
        var t = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - t, 3);
        var shown = Math.round(target * (0.6 + 0.4 * eased));
        el.textContent = String(t < 1 ? shown : target);
        if (t < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      window.setTimeout(function () { finishCount(el, target); }, dur + 40);
    };
    var armCounts = function () {
      if (board.getAttribute("data-armed") === "1") return;
      board.setAttribute("data-armed", "1");
      var step = 0;
      board.querySelectorAll(".metric-value[data-count]").forEach(function (el) {
        var raw = (el.getAttribute("data-count") || "").trim();
        var target = Number(raw);
        var card = el.closest(".metric");
        if (!raw || !isFinite(target) || target <= 0) {
          if (card) card.classList.add("is-held");
          return;
        }
        if (card) card.classList.remove("is-held");
        if (reduce) {
          el.textContent = String(target);
          return;
        }
        var delay = step * 90;
        step += 1;
        window.setTimeout(function () { playCount(el, target); }, delay);
      });
    };
    if (reduce || !("IntersectionObserver" in window)) {
      armCounts();
    } else {
      var watch = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            armCounts();
            watch.unobserve(board);
          });
        },
        { threshold: 0.35 }
      );
      watch.observe(board);
    }
  }

  if (!reduce && fine) {
    document.querySelectorAll(".tilt").forEach(function (card) {
      card.addEventListener("pointermove", function (event) {
        var rect = card.getBoundingClientRect();
        var px = (event.clientX - rect.left) / rect.width;
        var py = (event.clientY - rect.top) / rect.height;
        var rotY = (px - 0.5) * 10;
        var rotX = (0.5 - py) * 10;
        card.style.transform = "rotateX(" + rotX.toFixed(2) + "deg) rotateY(" + rotY.toFixed(2) + "deg)";
      });
      card.addEventListener("pointerleave", function () {
        card.style.transform = "";
      });
    });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('#site-nav a[href^="#"]'));
  if (links.length && "IntersectionObserver" in window) {
    var map = {};
    links.forEach(function (link) {
      var id = link.getAttribute("href").slice(1);
      var section = document.getElementById(id);
      if (section) map[id] = link;
    });
    var spy = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var link = map[entry.target.id];
          if (!link) return;
          if (entry.isIntersecting) {
            links.forEach(function (item) {
              item.removeAttribute("aria-current");
            });
            link.setAttribute("aria-current", "true");
          }
        });
      },
      { rootMargin: "-40% 0px -50% 0px", threshold: 0.01 }
    );
    Object.keys(map).forEach(function (id) {
      spy.observe(document.getElementById(id));
    });
  }

  document.querySelectorAll("[data-print]").forEach(function (button) {
    button.addEventListener("click", function () {
      window.print();
    });
  });

  var bg = document.querySelector(".hero-bg");
  if (bg && !reduce && fine && window.innerWidth >= 900) {
    window.addEventListener("scroll", function () {
      var shift = Math.min(window.scrollY, 420) * 0.12;
      bg.style.transform = "translate3d(0," + shift.toFixed(1) + "px,0)";
    }, { passive: true });
  }

  var toTop = document.querySelector(".to-top");
  if (toTop) {
    var onTop = function () {
      toTop.hidden = window.scrollY < 480;
    };
    onTop();
    window.addEventListener("scroll", onTop, { passive: true });
    toTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });
  }

  var dialog = document.getElementById("lightbox");
  var lbImg = document.getElementById("lb-img");
  var lbVideo = document.getElementById("lb-video");
  var lbCap = document.getElementById("lb-caption");
  var shots = Array.prototype.slice.call(document.querySelectorAll(".shot-open"));
  var lbIndex = 0;

  function lbLang() {
    return document.documentElement.lang === "en" ? "en" : "es";
  }

  function clearVideoSource(video) {
    video.pause();
    video.removeAttribute("src");
    while (video.firstChild) video.removeChild(video.firstChild);
  }

  function setVideoSource(video, url) {
    clearVideoSource(video);
    var source = document.createElement("source");
    source.src = url;
    source.type = "video/mp4";
    video.appendChild(source);
    video.load();
  }

  function stopLightboxVideo() {
    if (!lbVideo) return;
    clearVideoSource(lbVideo);
    lbVideo.hidden = true;
  }

  function showShot(index) {
    if (!shots.length || !dialog || !lbImg) return;
    lbIndex = (index + shots.length) % shots.length;
    var button = shots[lbIndex];
    var lang = lbLang();
    var alt = button.getAttribute("data-alt-" + lang) || "";
    var kind = button.getAttribute("data-kind");
    document.querySelectorAll("video.clip").forEach(function (video) { video.pause(); });
    if (kind === "video" && lbVideo) {
      lbImg.hidden = true;
      lbImg.removeAttribute("src");
      lbVideo.hidden = false;
      lbVideo.poster = button.getAttribute("data-poster") || "";
      setVideoSource(lbVideo, button.getAttribute("data-full"));
      lbVideo.play().catch(function () {});
    } else {
      stopLightboxVideo();
      lbImg.hidden = false;
      lbImg.src = button.getAttribute("data-full");
      lbImg.alt = alt;
    }
    lbCap.textContent = alt;
    if (!dialog.open) dialog.showModal();
  }

  shots.forEach(function (button, index) {
    button.addEventListener("click", function () { showShot(index); });
  });

  var svcDialog = document.getElementById("svc-dialog");
  var openServiceCard = null;
  function openService(card) {
    if (!svcDialog || !card) return;
    openServiceCard = card;
    var iconHost = document.getElementById("svc-dialog-icon");
    var titleHost = document.getElementById("svc-dialog-title");
    var body = document.getElementById("svc-dialog-body");
    var icon = card.querySelector(".icon-tile img, .icon-tile svg");
    var photo = document.getElementById("svc-dialog-photo");
    if (photo && card.getAttribute("data-photo")) photo.setAttribute("src", card.getAttribute("data-photo"));
    var title = card.querySelector("h3");
    var more = card.querySelector(".svc-more");
    iconHost.textContent = "";
    titleHost.textContent = "";
    body.textContent = "";
    if (icon) iconHost.appendChild(icon.cloneNode(true));
    if (title) titleHost.appendChild(title.cloneNode(true));
    if (more) {
      Array.prototype.forEach.call(more.children, function (el) {
        body.appendChild(el.cloneNode(true));
      });
    }
    if (!svcDialog.open) svcDialog.showModal();
  }
  window.hiromiOpenService = openService;
  function refreshLightboxLang() {
    if (!dialog || !dialog.open || !shots.length || !lbCap) return;
    var button = shots[lbIndex];
    var alt = button.getAttribute("data-alt-" + lbLang()) || "";
    lbCap.textContent = alt;
    if (lbImg && !lbImg.hidden) lbImg.alt = alt;
  }
  function refreshOpenLangUi() {
    if (svcDialog && svcDialog.open && openServiceCard) openService(openServiceCard);
    refreshLightboxLang();
  }
  window.addEventListener("hiromi-lang", refreshOpenLangUi);
  window.addEventListener("hiromi-contenido", refreshOpenLangUi);
  document.querySelectorAll(".svc-card details").forEach(function (details) {
    var summary = details.querySelector("summary");
    if (!summary) return;
    summary.addEventListener("click", function (event) {
      event.preventDefault();
      details.open = false;
      openService(details.closest(".svc-card"));
    });
  });
  if (svcDialog) {
    var svcClose = svcDialog.querySelector("[data-svc-close]");
    if (svcClose) svcClose.addEventListener("click", function () { svcDialog.close(); });
    svcDialog.addEventListener("click", function (event) {
      if (event.target === svcDialog) svcDialog.close();
    });
    var svcDragY = null;
    svcDialog.addEventListener("pointerdown", function (event) {
      if (event.target.closest("button, a, input, select, textarea")) return;
      if (svcDialog.scrollTop > 0) return;
      svcDragY = event.clientY;
    });
    svcDialog.addEventListener("pointermove", function (event) {
      if (svcDragY === null) return;
      var dy = Math.max(0, event.clientY - svcDragY);
      svcDialog.classList.toggle("is-dragging", dy > 0);
      svcDialog.style.transform = dy ? "translateY(" + dy + "px)" : "";
    });
    function endSvcDrag(event) {
      if (svcDragY === null) return;
      var dy = event.clientY - svcDragY;
      svcDragY = null;
      svcDialog.classList.remove("is-dragging");
      svcDialog.style.transform = "";
      if (dy > 70) svcDialog.close();
    }
    svcDialog.addEventListener("pointerup", endSvcDrag);
    svcDialog.addEventListener("pointercancel", endSvcDrag);
  }

  if (dialog) {
    dialog.querySelector("[data-close]").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("close", stopLightboxVideo);
    dialog.querySelector("[data-prev]").addEventListener("click", function () { showShot(lbIndex - 1); });
    dialog.querySelector("[data-next]").addEventListener("click", function () { showShot(lbIndex + 1); });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight") showShot(lbIndex + 1);
      if (event.key === "ArrowLeft") showShot(lbIndex - 1);
    });
    var touchX = 0;
    dialog.addEventListener("touchstart", function (event) {
      touchX = event.changedTouches[0].clientX;
    }, { passive: true });
    dialog.addEventListener("touchend", function (event) {
      var dx = event.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) < 40) return;
      showShot(lbIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  var clips = Array.prototype.slice.call(document.querySelectorAll("video.clip"));
  clips.forEach(function (video) {
    var play = video.closest(".clip-wrap") && video.closest(".clip-wrap").querySelector(".clip-play");
    if (reduce) {
      video.pause();
      video.removeAttribute("loop");
      if (play) play.hidden = false;
    }
    if (play) {
      play.addEventListener("click", function (event) {
        event.stopPropagation();
        if (video.paused) {
          armClip(video);
          video.play().catch(function () {});
        } else {
          video.pause();
        }
      });
    }
  });

  function armClip(video) {
    if (video.getAttribute("src") || video.querySelector("source")) return;
    var src = video.getAttribute("data-src");
    if (!src) return;
    video.preload = "none";
    video.src = src;
  }
  document.querySelectorAll(".clip-sound").forEach(function (btn) {
    var video = btn.parentNode && btn.parentNode.querySelector("video.clip");
    if (!video) return;
    btn.addEventListener("click", function () {
      var on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      var label = on
        ? (root.lang === "en" ? "Turn sound off" : "Silenciar")
        : (root.lang === "en" ? "Turn sound on" : "Activar sonido");
      btn.setAttribute("aria-label", label);
      video.muted = !on;
      if (on) video.volume = 0.65;
      if (video.paused) {
        armClip(video);
        video.play().catch(function () {});
      }
    });
  });
  if (!reduce && "IntersectionObserver" in window && clips.length) {
    var clipObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35 && !(dialog && dialog.open)) {
          armClip(video);
          video.muted = true;
          var sound = video.parentNode && video.parentNode.querySelector(".clip-sound");
          if (sound && sound.getAttribute("aria-pressed") === "true") video.muted = false;
          video.play().catch(function () {});
        } else {
          video.pause();
        }
      });
    }, { threshold: [0, 0.35, 0.8] });
    clips.forEach(function (video) { clipObserver.observe(video); });
  }
  var badge = document.getElementById("clip-duration");
  if (badge && clips[0]) {
    clips[0].addEventListener("loadedmetadata", function () {
      var sec = Math.max(0, Math.floor(clips[0].duration || 0));
      badge.textContent = Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60);
    });
  }

  var heroBg = document.querySelector(".hero-bg");
  if (heroBg && !reduce) {
    window.addEventListener("scroll", function () {
      var y = Math.min(window.scrollY, 700);
      heroBg.style.transform = "translate3d(0," + (y * 0.18).toFixed(1) + "px,0)";
    }, { passive: true });
  }

  var shareBtn = document.getElementById("share-btn");
  var shareMenu = document.getElementById("share-menu");
  var shareToast = document.getElementById("share-toast");
  if (shareBtn && shareMenu) {
    var pageUrl = location.href.split("#")[0];
    var shareText = "HIROMI GLOBAL PROJECTS S.L.";
    shareMenu.querySelectorAll("a[data-share]").forEach(function (link) {
      var kind = link.getAttribute("data-share");
      if (kind === "whatsapp") link.href = "https://wa.me/?text=" + encodeURIComponent(shareText + " " + pageUrl);
      if (kind === "facebook") link.href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(pageUrl);
      if (kind === "x") link.href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(shareText) + "&url=" + encodeURIComponent(pageUrl);
      if (kind === "linkedin") link.href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(pageUrl);
      if (kind === "email") link.href = "mailto:?subject=" + encodeURIComponent(shareText) + "&body=" + encodeURIComponent(pageUrl);
    });
    function toastCopied() {
      if (!shareToast) return;
      shareToast.hidden = false;
      window.setTimeout(function () { shareToast.hidden = true; }, 1800);
    }
    function copyLink() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pageUrl).then(toastCopied).catch(function () {
          shareMenu.hidden = false;
        });
        return;
      }
      shareMenu.hidden = false;
    }
    shareBtn.addEventListener("click", function () {
      if (navigator.share) {
        navigator.share({ title: shareText, text: shareText, url: pageUrl }).catch(function (error) {
          if (error && error.name === "AbortError") return;
          shareMenu.hidden = false;
        });
        return;
      }
      shareMenu.hidden = !shareMenu.hidden;
    });
    var copyBtn = shareMenu.querySelector("[data-share='copy']");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        copyLink();
      });
    }
  }

  if (fine && !reduce) {
    document.querySelectorAll(".svc-card").forEach(function (card) {
      card.addEventListener("pointermove", function (event) {
        var rect = card.getBoundingClientRect();
        var x = (event.clientX - rect.left) / rect.width - 0.5;
        var y = (event.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = "perspective(700px) rotateY(" + (x * 10) + "deg) rotateX(" + (-y * 10) + "deg)";
      });
      card.addEventListener("pointerleave", function () { card.style.transform = ""; });
    });
  }

  /* Ronda 7: flotantes + barra superior, instantaneos DE VERDAD.
     La ronda 5 fallaba en el telefono: aplazaba la decision a
     requestAnimationFrame (que Android pausa durante el arrastre
     tactil) y perdia el delta de los eventos scroll que llegaban
     mientras habia un rAF pendiente, asi que bajar despacio no
     ocultaba nada hasta parar el dedo. Aqui NO hay rAF: cada evento
     scroll / touchmove / wheel decide en el mismo momento, con el
     scrollY actual. El cambio de estado solo ocurre tras 2 px
     ACUMULADOS en la misma direccion; si la direccion se invierte,
     el acumulado se reinicia, asi un vaiven de 1 px no parpadea.
     Cerca de arriba (y <= 48) siempre visibles. */
  var lastY = window.scrollY || 0;
  var chromeHidden = false;
  var chromeAcc = 0;
  var applyChrome = function () {
    var y = window.scrollY || 0;
    if (y <= 48) {
      lastY = y;
      chromeAcc = 0;
      if (chromeHidden) {
        chromeHidden = false;
        document.documentElement.classList.remove("is-hide-chrome");
      }
      return;
    }
    var d = y - lastY;
    lastY = y;
    if (!d) return;
    if (chromeAcc !== 0 && (d > 0) !== (chromeAcc > 0)) chromeAcc = 0;
    chromeAcc += d;
    if (!chromeHidden && chromeAcc >= 2) {
      chromeHidden = true;
      chromeAcc = 0;
      document.documentElement.classList.add("is-hide-chrome");
    } else if (chromeHidden && chromeAcc <= -2) {
      chromeHidden = false;
      chromeAcc = 0;
      document.documentElement.classList.remove("is-hide-chrome");
    }
  };
  window.addEventListener("scroll", applyChrome, { passive: true });
  window.addEventListener("touchmove", applyChrome, { passive: true });
  window.addEventListener("wheel", applyChrome, { passive: true });
  applyChrome();

  var trustBoard = document.getElementById("trust-board");
  if (trustBoard) {
    function madridDay() {
      try {
        return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
      } catch (error) {
        return new Date().toISOString().slice(0, 10);
      }
    }
    function visitorId() {
      var key = "hiromi-visitor";
      var id = "";
      try { id = localStorage.getItem(key) || ""; } catch (error) {}
      id = String(id).replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64);
      if (id.length >= 8) return id;
      id = (Date.now().toString(16) + Math.random().toString(16).slice(2) + "hiromi").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
      try { localStorage.setItem(key, id); } catch (error) {}
      return id;
    }
    function postStats(payload) {
      var body = JSON.stringify(payload);
      return fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body,
        keepalive: true
      }).catch(function () {
        try {
          if (navigator.sendBeacon) {
            var blob = new Blob([body], { type: "application/json" });
            navigator.sendBeacon("/api/stats", blob);
          }
        } catch (error) {}
      });
    }
    var dayKey = madridDay();
    var storeKey = "hiromi-visit-" + dayKey;
    var seen = false;
    try { seen = localStorage.getItem(storeKey) === "1"; } catch (error) {}
    function paintTrust(data, reviews) {
      var events = data && data.events ? data.events : {};
      var values = {
        today: data && data.today || 0,
        total: data && data.total || 0,
        whatsapp: data && data.whatsapp || events.whatsapp || 0,
        instagram: data && data.instagram || events.instagram || 0,
        tiktok: data && data.tiktok || events.tiktok || 0,
        call: data && data.call || events.call || 0,
        reviews: data && data.reviews || (reviews && reviews.count) || 0,
        average: data && data.average != null ? data.average : (reviews && reviews.count ? reviews.average : 0)
      };
      Object.keys(values).forEach(function (key) {
        var el = trustBoard.querySelector('[data-trust="' + key + '"]');
        if (!el) return;
        if (key === "average") {
          el.textContent = String(values.average);
          return;
        }
        var target = values[key];
        if (reduce) { el.textContent = String(target); return; }
        var start = performance.now();
        var frame = function (now) {
          var t = Math.min(1, (now - start) / 700);
          el.textContent = String(Math.round(target * (0.6 + 0.4 * t)));
          if (t < 1) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    }
    function loadTrust() {
      Promise.all([
        fetch("/api/stats").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
        fetch("/api/resenas").then(function (r) { return r.json(); }).catch(function () { return { count: 0, average: 0 }; })
      ]).then(function (pair) { paintTrust(pair[0], pair[1]); }).catch(function () {});
    }
    function statsReady(data) {
      return !!(data && data.available === true);
    }
    function startTrust() {
      var visitPayload = { type: "visit", visitor: visitorId(), day: dayKey, id: visitorId() };
      var start = seen
        ? fetch("/api/stats").then(function (r) { return r.ok ? r.json() : {}; })
        : postStats(visitPayload).then(function (r) { return r && r.json ? r.json() : {}; });
      start.then(function (data) {
        if (statsReady(data) && data.configured === true) {
          try { localStorage.setItem(storeKey, "1"); } catch (error) {}
          paintTrust(data, { count: data.reviews, average: data.average });
          return;
        }
        if (statsReady(data)) {
          try { localStorage.setItem(storeKey, "1"); } catch (error) {}
        }
        loadTrust();
      }).catch(loadTrust);
    }
    if ("requestIdleCallback" in window) window.requestIdleCallback(startTrust, { timeout: 1800 });
    else window.setTimeout(startTrust, 1);
    document.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest("a[href]");
      if (!link) return;
      var href = link.getAttribute("href") || "";
      var eventName = "";
      if (href.indexOf("wa.me") !== -1) eventName = "whatsapp";
      else if (href.indexOf("instagram.com/") !== -1) eventName = "instagram";
      else if (href.indexOf("tiktok.com/") !== -1) eventName = "tiktok";
      else if (href.indexOf("tel:") === 0) eventName = "call";
      if (!eventName) return;
      postStats({ type: eventName, event: eventName }).then(function (response) {
        if (response && response.json) {
          return response.json().then(function (data) {
            if (data && data.configured === true) paintTrust(data, { count: data.reviews, average: data.average });
            else loadTrust();
          });
        }
        loadTrust();
      }).catch(function () {});
    });
  }

  if (!window.hiromiApplyLang) window.hiromiApplyLang = applyLang;
  window.hiromiApplyTheme = applyTheme;
  window.addEventListener("hiromi-lang", function () {
    syncThemeButton();
    var menuButton = document.querySelector(".nav-toggle");
    var panel = document.getElementById("side-panel");
    if (menuButton) {
      var openNow = panel ? panel.classList.contains("is-open") : false;
      var lang = root.lang === "en" ? "en" : "es";
      menuButton.setAttribute("aria-label", openNow
        ? (lang === "en" ? "Close menu" : "Cerrar menú")
        : (lang === "en" ? "Open menu" : "Abrir menú"));
    }
  });
})();

(function () {
      /* Verificación en segundo plano: la puerta "Verificando..." ya no se muestra
         nunca. La portada sale directa. Turnstile se ejecuta invisible, sin
         bloquear nada; si falla o pide interacción, la web sigue funcionando y
         solo la reseña usa su propio widget visible. */
      var gate = document.getElementById("entrada");
      if (gate) { gate.hidden = true; gate.setAttribute("aria-hidden", "true"); }
      document.documentElement.classList.remove("entrada-on");
      var box = document.getElementById("turnstile-box");
      if (box) {
        box.className = "turnstile-bg";
        box.setAttribute("aria-hidden", "true");
        document.body.appendChild(box);
      }
      window.hiromiVerified = false;
      function verify(token) {
        if (!token) return;
        fetch("/api/verificar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token }) })
          .then(function (r) { return r.json(); }).then(function (d) { window.hiromiVerified = !!(d && d.ok); })
          .catch(function () { window.hiromiVerified = false; });
      }
      function mount(sitekey) {
        try {
          if (!window.turnstile || !box) return;
          var id = window.turnstile.render(box, {
            sitekey: sitekey, size: "invisible",
            callback: function (token) { verify(token); },
            "error-callback": function () { window.hiromiVerified = false; }
          });
          try { window.turnstile.execute(id); } catch (e) {}
        } catch (e) { window.hiromiVerified = false; }
      }
      function load() {
        var fallback = "3x00000000000000000000FF";
        function go(key) {
          if (window.turnstile) { mount(key); return; }
          var s = document.createElement("script");
          s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
          s.async = true; s.onload = function () { mount(key); };
          document.head.appendChild(s);
        }
        fetch("/api/verificar").then(function (r) { return r.json(); })
          .then(function (d) { go(d && d.siteKey ? d.siteKey : fallback); })
          .catch(function () { go(fallback); });
      }
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
      else window.setTimeout(load, 400);
    })();
    
(function () {
  var reduce = document.documentElement.classList.contains("reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Hero carousel: auto cada 5 s, anterior/siguiente, miniaturas, pausa con reduce-motion */
  var car = document.getElementById("hero-carousel");
  if (car) {
    var slides = Array.prototype.slice.call(car.querySelectorAll(".hero-slide"));
    var thumbs = Array.prototype.slice.call(car.querySelectorAll("[data-hero-thumb]"));
    var idx = 0, timer = null;
    function show(i) {
      idx = (i + slides.length) % slides.length;
      slides.forEach(function (s, k) {
        s.classList.toggle("is-active", k === idx);
        s.classList.toggle("is-prev", k === (idx + slides.length - 1) % slides.length);
        s.classList.toggle("is-next", k === (idx + 1) % slides.length);
      });
      thumbs.forEach(function (t, k) { t.classList.toggle("is-active", k === idx); });
    }
    function next() { show(idx + 1); }
    function prev() { show(idx - 1); }
    var nx = car.querySelector("[data-hero-next]"); if (nx) nx.addEventListener("click", function () { next(); restart(); });
    var pv = car.querySelector("[data-hero-prev]"); if (pv) pv.addEventListener("click", function () { prev(); restart(); });
    thumbs.forEach(function (t) { t.addEventListener("click", function () { show(parseInt(t.getAttribute("data-hero-thumb"), 10)); restart(); }); });
    function restart() { if (timer) window.clearInterval(timer); if (!reduce) timer = window.setInterval(next, 5000); }
    car.addEventListener("pointerenter", function () { if (timer) window.clearInterval(timer); });
    car.addEventListener("pointerleave", restart);
    restart(); show(0);
    /* Hero 3D: la foto se inclina siguiendo el dedo/ratón (también táctil) */
    if (!reduce) {
      var panel = car.querySelector(".hero-track");
      car.addEventListener("pointermove", function (e) {
        var r = car.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        if (panel) panel.style.transform = "rotateX(" + (-py * 6).toFixed(1) + "deg) rotateY(" + (px * 8).toFixed(1) + "deg)";
      });
      car.addEventListener("pointerleave", function () { if (panel) panel.style.transform = ""; });
    }
  }
  /* Tarjetas de servicio: toque = levanta el icono en 3D (móvil) */
  document.querySelectorAll(".svc-card").forEach(function (c) {
    c.addEventListener("pointerdown", function () { c.classList.add("is-tapped"); });
    c.addEventListener("pointerup", function () { window.setTimeout(function () { c.classList.remove("is-tapped"); }, 450); });
  });
  /* Modal de servicio: Anterior / Siguiente entre las 7 líneas */
  var cards = Array.prototype.slice.call(document.querySelectorAll(".svc-card"));
  var dialog = document.getElementById("svc-dialog");
  var cur = 0;
  function openCard(i) {
    if (!dialog || !cards.length) return;
    cur = (i + cards.length) % cards.length;
    if (window.hiromiOpenService) window.hiromiOpenService(cards[cur]);
  }
  var pv2 = dialog && dialog.querySelector("[data-svc-prev]");
  var nx2 = dialog && dialog.querySelector("[data-svc-next]");
  if (pv2) pv2.addEventListener("click", function () { openCard(cur - 1); });
  if (nx2) nx2.addEventListener("click", function () { openCard(cur + 1); });
  document.querySelectorAll(".svc-card").forEach(function (c, i) {
    c.addEventListener("click", function () { cur = i; });
  });
  /* Galería: filtros por píldoras */
  document.querySelectorAll("[data-filter]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-filter]").forEach(function (b) { b.classList.toggle("is-active", b === btn); });
      var f = btn.getAttribute("data-filter");
      document.querySelectorAll("#proyectos .shot").forEach(function (fig) {
        fig.classList.toggle("is-hidden", f !== "all" && fig.getAttribute("data-kind") !== f);
      });
    });
  });
  /* Calculadora: deslizador + casillas, sin precios inventados */
  var m2 = document.getElementById("calc-m2"), out = document.getElementById("calc-m2-out"),
      gaugeNum = document.getElementById("calc-gauge-num"), arc = document.getElementById("calc-arc"),
      result = document.getElementById("calc-result");
  function calc() {
    if (!m2) return;
    var v = parseInt(m2.value, 10);
    if (out) out.textContent = String(v);
    if (gaugeNum) gaugeNum.textContent = String(v);
    if (arc) arc.setAttribute("stroke-dashoffset", String(283 - (283 * (v - 20) / 280)).slice(0, 6));
    var T = window.hiromiT || function (k) { return ""; };
    var calcAlias = { "limpieza-turistica": "limpieza", "limpieza-fin-obra": "fin" };
    var chosen = Array.prototype.map.call(document.querySelectorAll("[data-calc-svc]:checked"), function (c) {
      var k = c.getAttribute("data-calc-key");
      var mapped = k ? (calcAlias[k] || k) : "";
      var label = c.parentElement ? c.parentElement.querySelector("[data-i18n]") : null;
      return (mapped && T("svc-name-" + mapped)) || (label && label.textContent) || c.getAttribute("data-calc-svc");
    });
    var size = v < 80 ? T("calc-size-small") : v < 180 ? T("calc-size-medium") : T("calc-size-large");
    if (result) result.textContent = v + " m², " + size + " · " + (chosen.length ? chosen.join(", ") : T("calc-none")) + ". " + T("calc-first");
  }
  if (m2) { m2.addEventListener("input", calc); document.querySelectorAll("[data-calc-svc]").forEach(function (c) { c.addEventListener("change", calc); }); window.addEventListener("hiromi-lang", calc); calc(); }
  /* Zona: píldoras con tarjeta en perspectiva */
  var currentZone = "marbella";
  function paintZone() {
    var T = window.hiromiT || function (k) { return ""; };
    var line = document.getElementById("zone-text");
    if (line) { var txt = T("zone-" + currentZone); if (txt) line.textContent = txt; }
  }
  document.querySelectorAll("[data-zone]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-zone]").forEach(function (b) { b.classList.toggle("is-active", b === btn); });
      var name = document.getElementById("zone-name"); if (name) name.textContent = btn.getAttribute("data-zone");
      currentZone = btn.getAttribute("data-zone-key") || "marbella";
      paintZone();
      var card = document.getElementById("zone-card");
      if (card) { card.style.transform = "rotateY(8deg)"; window.setTimeout(function () { card.style.transform = ""; }, 350); }
    });
  });
  window.addEventListener("hiromi-lang", paintZone);
  paintZone();
  /* Nivel 100: image sequence on scroll en #reserva (fotos reales obra-1..6) */
  var sec = document.getElementById("reserva"), stage = document.getElementById("reserva-stage"), bar = document.getElementById("reserva-bar");
  if (sec && stage) {
    var frames = Array.prototype.slice.call(stage.querySelectorAll(".reserva-frame"));
    frames.forEach(function (f) {
      f.addEventListener("error", function () { f.setAttribute("data-error", "1"); paint(); });
      if (f.complete && f.naturalWidth === 0) f.setAttribute("data-error", "1");
    });
    var raf = 0;
    function paint() {
      raf = 0;
      var good = frames.filter(function (f) { return f.getAttribute("data-error") !== "1"; });
      if (!good.length) good = frames;
      var r = sec.getBoundingClientRect();
      var total = sec.offsetHeight - window.innerHeight;
      var p = total > 0 ? Math.max(0, Math.min(1, -r.top / total)) : 1;
      var fi = Math.min(good.length - 1, Math.floor(p * good.length));
      good.forEach(function (f, k) { f.classList.toggle("is-active", k === fi); });
      frames.forEach(function (f) { if (good.indexOf(f) === -1) f.classList.remove("is-active"); });
      var active = good[fi];
      if (active) active.style.transform = "rotateY(" + ((-18 + p * 36).toFixed(1)) + "deg) scale(" + (0.96 + p * 0.04).toFixed(3) + ")";
      if (bar) bar.style.width = (p * 100).toFixed(1) + "%";
    }
    function onScroll() { if (!raf) raf = window.requestAnimationFrame(paint); }
    if (reduce) { frames.forEach(function (f, k) { f.classList.toggle("is-active", k === 0); }); if (bar) bar.style.width = "100%"; }
    else { window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onScroll); window.addEventListener("load", paint); if ("IntersectionObserver" in window) { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) paint(); }); }, { threshold: 0.05 }); io.observe(sec); } paint(); }
  }
})();
