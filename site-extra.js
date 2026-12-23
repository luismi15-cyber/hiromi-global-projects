(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var lang = function () { return document.documentElement.lang === "en" ? "en" : "es"; };
  var t = function (es, en) { return lang() === "en" ? en : es; };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function clock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + pad(sec % 60);
  }

  var preview = document.querySelector("[data-open-player]");
  var previewVideo = document.querySelector("video.clip");
  var player = document.getElementById("player");
  var video = document.getElementById("player-video");
  if (preview && player && video) {
    var seek = player.querySelector("[data-act='seek']");
    var vol = player.querySelector("[data-act='vol']");
    var time = player.querySelector("[data-time]");
    var playBtn = player.querySelector("[data-act='play']");
    var muteBtn = player.querySelector("[data-act='mute']");
    var scrollY = 0;

    function labels() {
      playBtn.setAttribute("aria-label", video.paused ? t("Reproducir", "Play") : t("Pausa", "Pause"));
      muteBtn.setAttribute("aria-label", video.muted ? t("Activar sonido", "Unmute") : t("Silenciar", "Mute"));
      player.querySelector("[data-act='back']").setAttribute("aria-label", t("Retroceder 10 segundos", "Rewind 10 seconds"));
      player.querySelector("[data-act='fwd']").setAttribute("aria-label", t("Avanzar 10 segundos", "Forward 10 seconds"));
      player.querySelector("[data-act='full']").setAttribute("aria-label", t("Pantalla completa", "Fullscreen"));
      player.querySelector("[data-player-close]").setAttribute("aria-label", t("Cerrar", "Close"));
      seek.setAttribute("aria-label", t("Posición", "Position"));
      vol.setAttribute("aria-label", t("Volumen", "Volume"));
    }

    function paint() {
      var dur = video.duration || 0;
      var cur = video.currentTime || 0;
      if (dur && document.activeElement !== seek) seek.value = String(Math.round((cur / dur) * 1000));
      time.textContent = clock(cur) + " / " + clock(dur);
      playBtn.textContent = video.paused ? "▶" : "❚❚";
      muteBtn.textContent = video.muted || video.volume === 0 ? "🔇" : "🔊";
      labels();
    }

    function openPlayer() {
      if (previewVideo) previewVideo.pause();
      scrollY = window.scrollY;
      document.documentElement.classList.add("player-open");
      while (video.firstChild) video.removeChild(video.firstChild);
      var source = document.createElement("source");
      source.src = preview.getAttribute("data-src");
      source.type = "video/mp4";
      video.appendChild(source);
      video.poster = preview.getAttribute("data-poster") || "";
      video.load();
      if (!player.open) player.showModal();
      video.play().catch(function () {});
      playBtn.focus();
      paint();
    }

    function closePlayer() {
      video.pause();
      while (video.firstChild) video.removeChild(video.firstChild);
      video.load();
      if (player.open) player.close();
      document.documentElement.classList.remove("player-open");
      window.scrollTo(0, scrollY);
      preview.focus();
    }

    preview.addEventListener("click", openPlayer);
    player.querySelector("[data-player-close]").addEventListener("click", closePlayer);
    player.addEventListener("click", function (event) { if (event.target === player) closePlayer(); });
    player.addEventListener("close", function () {
      document.documentElement.classList.remove("player-open");
    });
    playBtn.addEventListener("click", function () { video.paused ? video.play() : video.pause(); });
    player.querySelector("[data-act='back']").addEventListener("click", function () { video.currentTime = Math.max(0, video.currentTime - 10); });
    player.querySelector("[data-act='fwd']").addEventListener("click", function () { video.currentTime = Math.min(video.duration || 0, video.currentTime + 10); });
    seek.addEventListener("input", function () {
      if (!video.duration) return;
      video.currentTime = (Number(seek.value) / 1000) * video.duration;
    });
    vol.addEventListener("input", function () {
      video.volume = Number(vol.value);
      video.muted = video.volume === 0;
      paint();
    });
    muteBtn.addEventListener("click", function () { video.muted = !video.muted; paint(); });
    player.querySelector("[data-act='full']").addEventListener("click", function () {
      var node = player.querySelector(".player-frame");
      if (document.fullscreenElement) document.exitFullscreen();
      else if (node.requestFullscreen) node.requestFullscreen();
    });
    video.addEventListener("waiting", function () { player.querySelector(".player-frame").classList.add("is-waiting"); });
    video.addEventListener("playing", function () { player.querySelector(".player-frame").classList.remove("is-waiting"); });
    video.addEventListener("canplay", function () { player.querySelector(".player-frame").classList.remove("is-waiting"); });
    video.addEventListener("timeupdate", paint);
    video.addEventListener("play", paint);
    video.addEventListener("pause", paint);
    var badge = document.getElementById("clip-duration");
    if (badge && preview) {
      var probed = false;
      function probeDuration() {
        if (probed) return;
        probed = true;
        var probe = document.createElement("video");
        probe.preload = "metadata";
        probe.src = preview.getAttribute("data-src");
        probe.addEventListener("loadedmetadata", function () { badge.textContent = clock(probe.duration); });
      }
      var host = preview.closest("figure") || preview;
      if (!("IntersectionObserver" in window)) probeDuration();
      else {
        var watch = new IntersectionObserver(function (entries) {
          if (entries.some(function (entry) { return entry.isIntersecting; })) {
            probeDuration();
            watch.disconnect();
          }
        }, { rootMargin: "160px" });
        watch.observe(host);
      }
    }
    video.addEventListener("play", paint);
    video.addEventListener("pause", paint);
    document.addEventListener("keydown", function (event) {
      if (!player.open) return;
      var key = event.key.toLowerCase();
      if (key === " " || key === "k") { event.preventDefault(); video.paused ? video.play() : video.pause(); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); video.currentTime = Math.max(0, video.currentTime - 10); }
      else if (event.key === "ArrowRight") { event.preventDefault(); video.currentTime = Math.min(video.duration || 0, video.currentTime + 10); }
      else if (key === "f") { event.preventDefault(); player.querySelector("[data-act='full']").click(); }
      else if (key === "m") { event.preventDefault(); video.muted = !video.muted; paint(); }
      else if (event.key === "Escape") closePlayer();
    });
    window.addEventListener("hiromi-lang", labels);
  }

  document.querySelectorAll("[data-machine]").forEach(function (tab) {
    tab.addEventListener("click", function () {
      var id = tab.getAttribute("data-machine");
      document.querySelectorAll("[data-machine]").forEach(function (btn) {
        var on = btn === tab;
        btn.setAttribute("aria-selected", on ? "true" : "false");
        btn.tabIndex = on ? 0 : -1;
      });
      document.querySelectorAll("[data-machine-panel]").forEach(function (panel) {
        panel.hidden = panel.getAttribute("data-machine-panel") !== id;
      });
    });
  });
  var machineTabs = Array.prototype.slice.call(document.querySelectorAll("[data-machine]"));
  if (machineTabs.length) {
    machineTabs[0].parentElement.addEventListener("keydown", function (event) {
      var i = machineTabs.indexOf(document.activeElement);
      if (i < 0) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      var next = machineTabs[(i + (event.key === "ArrowRight" ? 1 : machineTabs.length - 1)) % machineTabs.length];
      next.click();
      next.focus();
    });
  }

  var form = document.getElementById("review-form");
  var list = document.getElementById("review-list");
  var rail = document.getElementById("review-rail");
  var allBtn = document.getElementById("review-all");
  var empty = document.getElementById("review-empty");
  var summary = document.getElementById("review-summary");
  var note = document.getElementById("review-note");
  var stars = document.getElementById("review-stars");
  var comment = document.getElementById("review-comment");
  var counter = document.getElementById("review-count");
  var rating = 0;

  function rel(iso) {
    var then = new Date(iso).getTime();
    var days = Math.floor((Date.now() - then) / 86400000);
    if (days <= 0) return t("hoy", "today");
    if (days === 1) return t("ayer", "yesterday");
    return t("hace " + days + " días", days + " days ago");
  }
  function serviceName(key) {
    var el = document.querySelector("span[data-service-label='" + key + "']");
    if (!el) return "";
    var span = el.querySelector("[data-i18n]") || el.querySelector("[data-lang='" + lang() + "']");
    return span ? span.textContent : el.textContent;
  }
  function starsText(target, value) {
    target.textContent = "";
    target.setAttribute("aria-label", t(value + (value === 1 ? " estrella" : " estrellas"), value + (value === 1 ? " star" : " stars")));
    for (var i = 1; i <= 5; i += 1) {
      var star = document.createElement("span");
      star.className = "rating-star";
      star.textContent = "★";
      star.style.setProperty("--fill", Math.max(0, Math.min(100, (value - i + 1) * 100)) + "%");
      star.setAttribute("aria-hidden", "true");
      target.appendChild(star);
    }
  }

  var labelsEs = ["", "Insuficiente", "Regular", "Correcto", "Muy bien", "Excelente"];
  var labelsEn = ["", "Poor", "Fair", "Fine", "Very good", "Excellent"];
  function paintStars(value, preview) {
    if (!stars) return;
    var shown = preview || value;
    stars.querySelectorAll(".rating-star").forEach(function (star, index) {
      star.style.setProperty("--fill", Math.max(0, Math.min(100, (shown - index) * 100)) + "%");
    });
    stars.setAttribute("aria-valuenow", String(value));
    stars.setAttribute("aria-valuetext", value ? value + " " + t("de 5 estrellas", "out of 5 stars") : "");
    var label = document.getElementById("star-label");
    var whole = Math.floor(shown);
    var labelText = shown
      ? (lang() === "en" ? labelsEn[whole] : labelsEs[whole]) + (shown % 1 ? "½" : "")
      : t("Pulse una estrella", "Choose a star");
    if (label) label.textContent = labelText;
  }

  if (stars) {
    function ratingAtPointer(event) {
      var star = event.target.closest(".rating-star");
      if (!star || !stars.contains(star)) return 0;
      var index = Array.prototype.indexOf.call(stars.children, star);
      var rect = star.getBoundingClientRect();
      return index + (event.clientX - rect.left < rect.width / 2 ? 0.5 : 1);
    }
    stars.addEventListener("pointermove", function (event) {
      var preview = ratingAtPointer(event);
      if (preview) paintStars(rating, preview);
    });
    stars.addEventListener("pointerleave", function () { paintStars(rating, 0); });
    stars.addEventListener("click", function (event) {
      rating = ratingAtPointer(event);
      if (rating) paintStars(rating, 0);
    });
    stars.addEventListener("keydown", function (event) {
      if (!["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Home") rating = 0.5;
      else if (event.key === "End") rating = 5;
      else rating = Math.min(5, Math.max(0.5, rating + (event.key === "ArrowRight" || event.key === "ArrowUp" ? 0.5 : -0.5)));
      paintStars(rating, 0);
    });
    paintStars(0, 0);
  }

  function likedKey(id) { return "hiromi-like-" + id; }
  function updateLikeCards(id, state) {
    document.querySelectorAll(".review-card[data-review-id]").forEach(function (card) {
      if (card.getAttribute("data-review-id") !== id) return;
      var like = card.querySelector(".like-btn");
      var useful = card.querySelector(".useful-link");
      var count = card.querySelector(".like-count");
      var status = card.querySelector(".like-status");
      if (like) {
        like.textContent = state.liked ? "♥" : "♡";
        like.disabled = state.liked || state.pending;
        like.setAttribute("aria-pressed", state.liked ? "true" : "false");
        like.setAttribute("aria-busy", state.pending ? "true" : "false");
      }
      if (useful) {
        useful.textContent = state.liked ? t("Gracias", "Thank you") : t("¿Le resultó útil?", "Was this useful?");
        useful.disabled = state.liked || state.pending;
        useful.setAttribute("aria-pressed", state.liked ? "true" : "false");
        useful.setAttribute("aria-busy", state.pending ? "true" : "false");
      }
      if (count && state.likes !== undefined) count.textContent = String(state.likes);
      if (status) status.textContent = state.error || "";
    });
  }
  function when(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleDateString(lang() === "en" ? "en-GB" : "es-ES", { day: "numeric", month: "short", year: "numeric" });
    } catch (error) {
      return date.toISOString().slice(0, 10);
    }
  }
  function makeCard(item) {
    var card = document.createElement("article");
    card.className = "review-card";
    var top = document.createElement("div");
    top.className = "review-top";
    var avatar = document.createElement("span");
    avatar.className = "review-avatar";
    avatar.textContent = (item.name || "?").trim().charAt(0).toUpperCase();
    var who = document.createElement("div");
    var name = document.createElement("h3");
    name.textContent = item.name;
    var meta = document.createElement("p");
    meta.className = "review-meta";
    meta.textContent = [when(item.createdAt), rel(item.createdAt), serviceName(item.service)].filter(Boolean).join(" · ");
    who.appendChild(name);
    who.appendChild(meta);
    top.appendChild(avatar);
    top.appendChild(who);
    var stars = document.createElement("p");
    stars.className = "review-stars";
    starsText(stars, Number(item.rating) || 0);
    var body = document.createElement("p");
    body.className = "review-body";
    var text = item.comment || "";
    var limit = 140;
    if (text.length > limit) {
      body.textContent = text.slice(0, limit).replace(/\s+\S*$/, "") + "… ";
      var more = document.createElement("button");
      more.type = "button";
      more.className = "review-more";
      more.textContent = t("leer más", "read more");
      more.addEventListener("click", function () {
        body.textContent = text;
      });
      body.appendChild(more);
    } else body.textContent = text;
    var useful = document.createElement("p");
    useful.className = "review-useful";
    var liked = false;
    try { liked = localStorage.getItem(likedKey(item.id)) === "1"; } catch (error) {}
    var usefulButton = document.createElement("button");
    usefulButton.type = "button";
    usefulButton.className = "useful-link";
    usefulButton.textContent = liked ? t("Gracias", "Thank you") : t("¿Le resultó útil?", "Was this useful?");
    usefulButton.disabled = liked;
    usefulButton.setAttribute("aria-pressed", liked ? "true" : "false");
    var like = document.createElement("button");
    like.type = "button";
    like.className = "like-btn";
    like.textContent = liked ? "♥" : "♡";
    like.disabled = liked;
    like.setAttribute("aria-pressed", liked ? "true" : "false");
    card.setAttribute("data-review-id", item.id);
    like.setAttribute("aria-label", t("Me gusta", "Like"));
    var count = document.createElement("span");
    count.className = "like-count";
    count.textContent = String(item.likes || 0);
    var likeStatus = document.createElement("span");
    likeStatus.className = "like-status";
    likeStatus.setAttribute("role", "status");
    likeStatus.setAttribute("aria-live", "polite");
    function submitLike() {
      if (liked) return;
      updateLikeCards(item.id, { liked: false, pending: true });
      fetch("/api/resenas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "like", id: item.id })
      }).then(function (r) {
        return r.json().then(function (payload) { return { ok: r.ok, payload: payload }; });
      }).then(function (result) {
        var payload = result.payload;
        if (!result.ok || !payload || !payload.ok || !Number.isFinite(Number(payload.likes))) {
          throw new Error("like failed");
        }
        liked = true;
        try { localStorage.setItem(likedKey(item.id), "1"); } catch (error) {}
        updateLikeCards(item.id, { liked: true, pending: false, likes: Number(payload.likes) });
        document.querySelectorAll(".review-card[data-review-id]").forEach(function (reviewCard) {
          if (reviewCard.getAttribute("data-review-id") === item.id) {
            var button = reviewCard.querySelector(".like-btn");
            if (button) {
              button.classList.remove("is-pop");
              void button.offsetWidth;
              button.classList.add("is-pop");
            }
          }
        });
      }).catch(function () {
        updateLikeCards(item.id, {
          liked: false,
          pending: false,
          likes: Number(item.likes) || 0,
          error: t("No se pudo registrar. Inténtelo de nuevo.", "Could not register your like. Please try again.")
        });
      });
    }
    usefulButton.addEventListener("click", submitLike);
    like.addEventListener("click", submitLike);
    useful.appendChild(usefulButton);
    useful.appendChild(like);
    useful.appendChild(count);
    useful.appendChild(likeStatus);
    card.appendChild(top);
    card.appendChild(stars);
    card.appendChild(body);
    card.appendChild(useful);
    return card;
  }
  function render(data) {
    var host = rail || list;
    if (!host) return;
    if (rail) rail.textContent = "";
    if (list) list.textContent = "";
    var count = data && data.count ? data.count : 0;
    if (summary) {
      summary.textContent = "";
      if (count) {
        summary.hidden = false;
        var score = document.createElement("div");
        score.className = "review-scorebox";
        var figure = document.createElement("p");
        figure.className = "review-score";
        figure.textContent = String(data.average);
        var stars = document.createElement("p");
        stars.className = "review-stars";
        starsText(stars, Number(data.average) || 0);
        var total = document.createElement("p");
        total.className = "review-total";
        total.textContent = count + " " + t(count === 1 ? "opinión" : "opiniones", count === 1 ? "review" : "reviews");
        score.appendChild(figure);
        score.appendChild(stars);
        score.appendChild(total);
        var bars = document.createElement("div");
        bars.className = "review-bars";
        var buckets = {};
        for (var bucket = 0.5; bucket <= 5; bucket += 0.5) buckets[bucket] = 0;
        (data.reviews || []).forEach(function (item) {
          var score = Number(item.rating);
          if (buckets[score] !== undefined) buckets[score] += 1;
        });
        for (var s = 5; s >= 0.5; s -= 0.5) {
          var row = document.createElement("div");
          row.className = "dist";
          var name = document.createElement("span");
          name.textContent = Number.isInteger(s) ? String(s) : s.toFixed(1);
          var bar = document.createElement("i");
          var fill = document.createElement("b");
          fill.style.width = Math.round((buckets[s] / count) * 100) + "%";
          bar.appendChild(fill);
          var num = document.createElement("span");
          num.textContent = Math.round((buckets[s] / count) * 100) + "%";
          row.appendChild(name);
          row.appendChild(bar);
          row.appendChild(num);
          bars.appendChild(row);
        }
        summary.appendChild(score);
        summary.appendChild(bars);
      } else summary.hidden = true;
    }
    if (empty) empty.hidden = count !== 0;
    (data.reviews || []).forEach(function (item) {
      if (rail) rail.appendChild(makeCard(item));
      if (list) list.appendChild(makeCard(item));
    });
    if (rail) rail.hidden = count === 0;
    if (allBtn) allBtn.hidden = count === 0;
    if (list && !list.classList.contains("is-open")) list.hidden = true;
    if (count) ensureAggregate(data.average, count);
  }
  function paintReviewAll() {
    if (!allBtn || !list) return;
    var span = allBtn.querySelector("[data-i18n]");
    if (!span) return;
    var open = list.classList.contains("is-open");
    var key = open ? "review-all-hide" : "t230";
    var fallback = open ? t("Ocultar opiniones", "Hide reviews") : t("Ver todas las opiniones", "See all reviews");
    span.textContent = (window.hiromiT && window.hiromiT(key)) || fallback;
  }
  if (allBtn && list) {
    allBtn.addEventListener("click", function () {
      var open = list.classList.toggle("is-open");
      list.hidden = !open;
      paintReviewAll();
    });
    window.addEventListener("hiromi-lang", paintReviewAll);
  }

  function ensureAggregate(average, count) {
    var old = document.getElementById("review-ld");
    if (old) old.remove();
    var script = document.createElement("script");
    script.id = "review-ld";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "GeneralContractor",
      "name": "HIROMI GLOBAL PROJECTS S.L.",
      "aggregateRating": { "@type": "AggregateRating", "ratingValue": average, "reviewCount": count }
    });
    document.head.appendChild(script);
  }

  if (comment && counter) {
    comment.addEventListener("input", function () {
      counter.textContent = String(comment.value.length) + " / 500";
    });
  }

  function loadReviews() {
    if (form) form.hidden = false;
    fetch("/api/resenas").then(function (r) { return r.json(); }).then(function (data) {
      if (!data || data.available === false) {
        if (empty) empty.hidden = false;
        return;
      }
      render(data);
    }).catch(function () {
      if (form) form.hidden = false;
      if (empty) empty.hidden = false;
    });
  }

  /* Moderación en el cliente (misma lista que el servidor): si la reseña
     tiene vocabulario grosero o insultos no se envía y se avisa en español. */
  var BLOCKED_WORDS = ["puto", "puta", "putos", "putas", "cabron", "cabrones", "cabronazo", "mierda", "mierdas", "joder", "jodido", "jodida", "jodidos", "gilipollas", "idiota", "idiotas", "imbecil", "imbeciles", "subnormal", "subnormales", "hijoputa", "maldito", "maldita", "malditos", "desgraciado", "desgraciada", "sinverguenza", "sinverguenzas", "cerdo", "cerda", "cerdos", "asqueroso", "asquerosa", "asquerosos", "culo", "culos", "hostia", "hostias", "pendejo", "pendeja", "pendejos", "zorra", "zorras", "perra", "perras", "mamon", "fuck", "fucking", "shit", "asshole", "bitch", "bastard", "dick", "cunt", "whore", "slut", "motherfucker"];
  var BLOCKED_PHRASES = ["hijo de puta", "hijo de la gran puta", "me cago en"];
  function normalizeReviewText(value) {
    return String(value || "").toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/(.)\1{2,}/g, "$1")
      .replace(/\s+/g, " ").trim();
  }
  function hasBlockedReview(text) {
    var raw = String(text || "");
    if (/\bco\u00f1o\b/i.test(raw)) return true;
    var clean = normalizeReviewText(raw);
    var words = new RegExp("\\b(?:" + BLOCKED_WORDS.join("|") + ")\\b");
    if (words.test(clean)) return true;
    return BLOCKED_PHRASES.some(function (phrase) { return clean.indexOf(phrase) !== -1; });
  }
  function blockedNote() {
    return t("Su reseña no se envió porque contiene palabras groseras o insultos. Puede escribir su opinión con otras palabras y volver a enviarla.", "Your review was not sent because it contains rude words or insults. You can write your opinion in other words and send it again.");
  }

  function reviewHeld(name, comment, rating) {
    var text = String(name || "") + " " + String(comment || "");
    var insult = /\b(idiota|imb[eé]cil|subnormal|gilipollas|hijo\s*de\s*puta|hijoputa|cabron|cabrón|puto|puta|mierda|estafa|estafadores|timo|basura|asco|asqueroso|in[uú]til|fuck|shit|asshole|bitch|scam|trash|disgusting|useless)\b/i;
    var hostile = /\b(nunca\s+m[aá]s|no\s+volv[aá]is|no\s+contraten|peor\s+empresa|worst|never\s+again|do\s+not\s+hire|don't\s+hire)\b/i;
    var constructive = /\b(mejor|suger\w*|detalle|plazo|acabad\w*|limpieza|podr[ií]a|aunque|sin\s+embargo|falta|retraso|comunicaci[oó]n|puntual|calidad|equipo|presupuesto|however|suggest\w*|could|finish|delay|communication|clean\w*|quality|team|quote|would)\b/i;
    if (insult.test(text)) return true;
    if (rating >= 3 && rating <= 5 && !hostile.test(text)) return false;
    if (rating >= 0.5 && rating < 3 && text.length >= 40 && constructive.test(text) && !hostile.test(text)) return false;
    return true;
  }

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (note) note.textContent = "";
      var payload = {
        action: "create",
        name: form.name.value,
        service: form.service.value,
        comment: comment.value,
        rating: rating,
        company_site: form.company_site.value
      };
      var token = "";
      var widget = document.getElementById("review-turnstile");
      if (widget && window.turnstile) {
        try { token = window.turnstile.getResponse(widget.dataset.widgetId || "") || ""; } catch (error) { token = ""; }
      }
      payload.turnstile = token;
      if (hasBlockedReview(payload.name) || hasBlockedReview(payload.comment)) {
        if (note) { note.classList.remove("is-ok"); note.textContent = blockedNote(); }
        return;
      }
      fetch("/api/resenas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then(function (r) { return r.json().then(function (body) { return { ok: r.ok, status: r.status, body: body }; }); }).then(function (result) {
        if (result.body && result.body.available === false) {
          if (note) {
            note.classList.remove("is-ok");
            note.textContent = t("Gracias. Las reseñas se activarán muy pronto.", "Thank you. Reviews will be enabled very soon.");
          }
          return;
        }
        if (!result.ok) {
          if (note) {
            note.classList.remove("is-ok");
            note.textContent = result.body && result.body.error === "blocked"
              ? blockedNote()
              : t("Revise el nombre, las estrellas y el comentario (10 a 500 caracteres, sin enlaces).", "Check the name, the stars and the comment (10 to 500 characters, no links).");
          }
          return;
        }
        form.reset();
        rating = 0;
        paintStars(0, 0);
        if (counter) counter.textContent = "0 / 500";
        if (note) {
          note.classList.add("is-ok");
          var held = reviewHeld(payload.name, payload.comment, payload.rating) || result.body.status !== "approved";
          note.textContent = held
          ? t("Gracias, su comentario ha sido recibido para revisión.", "Thank you, your comment has been received for review.")
          : t("Reseña publicada.", "Review published.");
        }
        loadReviews();
      }).catch(function () {
        if (note) note.textContent = t("No se ha podido enviar.", "It could not be sent.");
      });
    });
    loadReviews();
    window.addEventListener("hiromi-lang", function () {
      paintStars(rating, 0);
      loadReviews();
    });
    var reviewBox = document.getElementById("review-turnstile");
    function paintReviewGate(sitekey) {
      if (!reviewBox || !window.turnstile) return;
      if (reviewBox.dataset.widgetId) {
        try { window.turnstile.remove(reviewBox.dataset.widgetId); } catch (error) {}
      }
      var visibleDummy = sitekey === "3x00000000000000000000FF" || sitekey === "1x00000000000000000000AA";
      var id = window.turnstile.render(reviewBox, {
        sitekey: visibleDummy ? "1x00000000000000000000BB" : sitekey,
        theme: document.documentElement.getAttribute("data-applied") === "dark" ? "dark" : "light",
        appearance: "interaction-only",
        size: "flexible",
        language: document.documentElement.lang === "en" ? "en" : "es"
      });
      reviewBox.dataset.widgetId = id;
      reviewBox.dataset.sitekey = sitekey;
    }
    function ensureReviewGate() {
      var key = "3x00000000000000000000FF";
      fetch("/api/verificar").then(function (r) { return r.json(); }).then(function (data) {
        paintReviewGate(data && data.siteKey ? data.siteKey : key);
      }).catch(function () { paintReviewGate(key); });
    }
    if (window.turnstile) ensureReviewGate();
    else {
      var gateScript = document.createElement("script");
      gateScript.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      gateScript.async = true;
      gateScript.onload = ensureReviewGate;
      document.head.appendChild(gateScript);
    }
    new MutationObserver(function () {
      if (reviewBox && reviewBox.dataset.sitekey) paintReviewGate(reviewBox.dataset.sitekey);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-applied"] });
  }

  if (!reduce && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.querySelectorAll(".tilt").forEach(function (card) {
      if (card.dataset.tiltBound) return;
      card.dataset.tiltBound = "1";
    });
  }
})();
