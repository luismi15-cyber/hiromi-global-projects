/* HIROMI GLOBAL PROJECTS SL
   Idioma, menú, revelado suave y una inclinación muy leve en tarjetas.
   No depende de librerías. El contenido sigue siendo legible sin este archivo:
   el idioma por defecto es español y el menú móvil se muestra en flujo. */
(function () {
  "use strict";

  var KEY = "hiromi-lang";
  var root = document.documentElement;

  function readLang() {
    var lang = root.lang === "en" ? "en" : "es";
    try {
      var saved = localStorage.getItem(KEY);
      if (!root.dataset.booted && (saved === "es" || saved === "en")) lang = saved;
    } catch (error) {
      /* almacenamiento no disponible: se queda el idioma del documento */
    }
    return lang;
  }

  function applyLang(lang) {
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
      sw.setAttribute("aria-label", en ? "Switch to Spanish" : "Cambiar a inglés");
    });
    if (typeof syncThemeButton === "function") syncThemeButton();
    document.dispatchEvent(new CustomEvent("hiromi-lang"));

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
      applyLang(root.lang === "en" ? "es" : "en");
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
        var shown = Math.round(eased * target);
        if (shown < 1) shown = 1;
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
  function wantedDetail(text) {
    var label = String(text || "").toLowerCase();
    return label.indexOf("incluye") !== -1 || label.indexOf("includes") !== -1 || label.indexOf("espacio") !== -1 || label.indexOf("space") !== -1;
  }
  function openService(card) {
    if (!svcDialog || !card) return;
    var iconHost = document.getElementById("svc-dialog-icon");
    var titleHost = document.getElementById("svc-dialog-title");
    var body = document.getElementById("svc-dialog-body");
    var icon = card.querySelector(".icon-tile svg");
    var title = card.querySelector("h3");
    var more = card.querySelector(".svc-more");
    iconHost.textContent = "";
    titleHost.textContent = "";
    body.textContent = "";
    if (icon) iconHost.appendChild(icon.cloneNode(true));
    if (title) titleHost.appendChild(title.cloneNode(true));
    if (more) {
      var keep = false;
      Array.prototype.forEach.call(more.children, function (el) {
        if (el.tagName === "H4") keep = wantedDetail(el.textContent);
        if (keep) body.appendChild(el.cloneNode(true));
      });
    }
    if (!svcDialog.open) svcDialog.showModal();
  }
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
    svcDialog.querySelector("[data-svc-close]").addEventListener("click", function () { svcDialog.close(); });
    svcDialog.addEventListener("click", function (event) {
      if (event.target === svcDialog) svcDialog.close();
    });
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
    shareBtn.addEventListener("click", function () {
      if (navigator.share) {
        navigator.share({ title: shareText, text: shareText, url: pageUrl }).catch(function () {});
        return;
      }
      shareMenu.hidden = !shareMenu.hidden;
    });
    var copyBtn = shareMenu.querySelector("[data-share='copy']");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var done = function () {
          if (!shareToast) return;
          shareToast.hidden = false;
          window.setTimeout(function () { shareToast.hidden = true; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(pageUrl).then(done).catch(done);
        } else {
          done();
        }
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

  var lastScroll = window.scrollY;
  var floatHidden = false;
  var scrollAcc = 0;
  var scrollFrame = 0;
  window.addEventListener("scroll", function () {
    var y = window.scrollY;
    var delta = y - lastScroll;
    lastScroll = y;
    if ((delta > 0 && scrollAcc < 0) || (delta < 0 && scrollAcc > 0)) scrollAcc = 0;
    scrollAcc += delta;
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = 0;
      if (lastScroll < 48) {
        scrollAcc = 0;
        if (floatHidden) {
          floatHidden = false;
          document.documentElement.classList.remove("is-hide-chrome");
        }
        return;
      }
      if (!floatHidden && scrollAcc >= 60) {
        floatHidden = true;
        scrollAcc = 0;
        document.documentElement.classList.add("is-hide-chrome");
      } else if (floatHidden && scrollAcc <= -12) {
        floatHidden = false;
        scrollAcc = 0;
        document.documentElement.classList.remove("is-hide-chrome");
      }
    });
  }, { passive: true });

  var trustBoard = document.getElementById("trust-board");
  if (trustBoard) {
    var dayKey = new Date().toISOString().slice(0, 10);
    var storeKey = "hiromi-visit-" + dayKey;
    var seen = false;
    try { seen = localStorage.getItem(storeKey) === "1"; } catch (error) {}
    function paintTrust(data, reviews) {
      var values = {
        today: data && data.today || 0,
        total: data && data.total || 0,
        whatsapp: data && data.events && data.events.whatsapp || 0,
        instagram: data && data.events && data.events.instagram || 0,
        tiktok: data && data.events && data.events.tiktok || 0,
        call: data && data.events && data.events.call || 0,
        reviews: reviews && reviews.count || 0,
        average: reviews && reviews.count ? reviews.average : 0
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
          el.textContent = String(Math.round(target * t));
          if (t < 1) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    }
    function loadTrust() {
      Promise.all([
        fetch("/api/visitas?day=" + dayKey).then(function (r) { return r.json(); }),
        fetch("/api/resenas").then(function (r) { return r.json(); }).catch(function () { return { count: 0, average: 0 }; })
      ]).then(function (pair) { paintTrust(pair[0], pair[1]); }).catch(function () {});
    }
    var visitBody = JSON.stringify({ day: dayKey, id: String(Date.now()) + Math.random().toString(16).slice(2) });
    fetch("/api/visitas", {
      method: seen ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: seen ? undefined : visitBody
    }).then(function () {
      try { localStorage.setItem(storeKey, "1"); } catch (error) {}
      loadTrust();
    }).catch(loadTrust);
    document.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest("a[href]");
      if (!link) return;
      var href = link.getAttribute("href") || "";
      var eventName = "";
      if (href.indexOf("wa.me") !== -1) eventName = "whatsapp";
      else if (href.indexOf("instagram.com/hiromiglobal") !== -1) eventName = "instagram";
      else if (href.indexOf("tiktok.com/@hiromiglobal") !== -1) eventName = "tiktok";
      else if (href.indexOf("tel:") === 0) eventName = "call";
      if (!eventName) return;
      fetch("/api/visitas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: eventName })
      }).then(loadTrust).catch(function () {});
    });
  }

  window.hiromiApplyLang = applyLang;
  window.hiromiApplyTheme = applyTheme;
})();

(function () {
  var gate = document.getElementById("entrada");
  if (!gate) return;
  var storageKey = "hiromi-entrada";
  try {
    if (sessionStorage.getItem(storageKey) === "1") return;
  } catch (error) {}
  var agent = navigator.userAgent || "";
  if (/bot|crawler|spider|facebookexternalhit|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|Googlebot|bingbot|Applebot|preview/i.test(agent)) return;
  gate.hidden = false;
  document.documentElement.classList.add("entrada-on");
  var go = document.getElementById("entrada-go");
  var box = document.getElementById("turnstile-box");
  var status = document.getElementById("entrada-status");
  var closing = false;
  function closeGate() {
    if (closing || !go || go.disabled) return;
    closing = true;
    try { sessionStorage.setItem(storageKey, "1"); } catch (error) {}
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      gate.hidden = true;
      document.documentElement.classList.remove("entrada-on");
      return;
    }
    gate.classList.add("is-out");
    window.setTimeout(function () {
      gate.hidden = true;
      document.documentElement.classList.remove("entrada-on");
    }, 820);
  }
  var tilt = document.getElementById("entrada-tilt");
  var depth = gate.querySelector(".entrada-depth");
  var reduceMotion = document.documentElement.classList.contains("reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var logo = tilt ? tilt.querySelector(".logo-rig") : null;
  if (!reduceMotion && tilt) {
    var raf = 0;
    var nx = 0;
    var ny = 0;
    function paintTilt() {
      raf = 0;
      tilt.style.transform = "rotateX(" + (-ny * 7).toFixed(2) + "deg) rotateY(" + (nx * 9).toFixed(2) + "deg)";
      if (logo) {
        logo.style.transform = (nx === 0 && ny === 0) ? "" : "rotateX(" + (-ny * 14).toFixed(2) + "deg) rotateY(" + (nx * 18).toFixed(2) + "deg)";
      }
      if (depth) depth.style.transform = "translate3d(" + (nx * -22).toFixed(1) + "px," + (ny * -14).toFixed(1) + "px,0)";
    }
    function queue(x, y) {
      nx = x;
      ny = y;
      if (!raf) raf = window.requestAnimationFrame(paintTilt);
    }
    gate.addEventListener("pointermove", function (event) {
      var rect = gate.getBoundingClientRect();
      queue((event.clientX - rect.left) / rect.width - 0.5, (event.clientY - rect.top) / rect.height - 0.5);
    });
    gate.addEventListener("pointerleave", function () { queue(0, 0); });
    window.addEventListener("deviceorientation", function (event) {
      if (event.gamma == null) return;
      var x = Math.max(-1, Math.min(1, event.gamma / 28));
      var y = Math.max(-1, Math.min(1, ((event.beta || 0) - 40) / 35));
      queue(x, y);
    });
    gate.addEventListener("touchstart", function () {
      var orient = window.DeviceOrientationEvent;
      if (orient && typeof orient.requestPermission === "function") {
        orient.requestPermission().catch(function () {});
      }
    }, { once: true });
  }
  if (go) go.addEventListener("click", closeGate);
  function themeName() {
    return document.documentElement.getAttribute("data-applied") === "dark" ? "dark" : "light";
  }
  function mount(sitekey) {
    function render() {
      if (!window.turnstile || !box) return;
      box.textContent = "";
      window.turnstile.render(box, {
        sitekey: sitekey,
        theme: themeName(),
        language: document.documentElement.lang === "en" ? "en" : "es",
        appearance: "always",
        callback: function (token) {
          fetch("/api/verificar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: token })
          }).then(function (response) { return response.json(); }).then(function (data) {
            if (!data || !data.ok) {
              if (status) status.hidden = false;
              return;
            }
            if (status) status.hidden = true;
            if (go) go.disabled = false;
            window.setTimeout(closeGate, 700);
          }).catch(function () {
            if (status) status.hidden = false;
          });
        }
      });
      window.setTimeout(function () { if (status && go && go.disabled) status.hidden = true; }, 1600);
    }
    window.setTimeout(function () {
      if (window.turnstile) {
        render();
        return;
      }
      var script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = render;
      document.head.appendChild(script);
    }, 700);
  }
  var fallback = "3x00000000000000000000FF";
  fetch("/api/verificar").then(function (response) { return response.json(); }).then(function (data) {
    mount(data && data.siteKey ? data.siteKey : fallback);
  }).catch(function () { mount(fallback); });
})();
