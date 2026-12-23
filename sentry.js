/* Reporter ultraligero: solo errores reales, sin SDK. */
(function () {
  "use strict";
  var DSN = "https://4565d95c80dd4471621c2a46379ca7e9@o4512531204210688.ingest.de.sentry.io/4512652534218832";
  var ENDPOINT = "https://o4512531204210688.ingest.de.sentry.io/api/4512652534218832/envelope/";
  var seen = {};
  var sent = 0;
  var MAX = 8;

  function noise(text, source) {
    var blob = String(text || "") + " " + String(source || "");
    return /chrome-extension:|moz-extension:|safari-extension:|webkit-masked-url|ResizeObserver loop|Script error\.?$/i.test(blob);
  }

  function id() {
    var hex = "";
    for (var i = 0; i < 32; i += 1) hex += Math.floor(Math.random() * 16).toString(16);
    return hex;
  }

  function send(message, source, line, col, stack) {
    if (sent >= MAX) return;
    var key = String(message || "") + "|" + String(source || "") + "|" + String(line || "");
    if (seen[key] || noise(message, source) || noise(stack, source)) return;
    seen[key] = 1;
    sent += 1;
    var eventId = id();
    var payload = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      exception: {
        values: [{
          type: "Error",
          value: String(message || "error").slice(0, 500)
        }]
      },
      request: { url: String(location.href || "").split("#")[0] },
      extra: {
        source: String(source || "").slice(0, 300),
        line: line || 0,
        col: col || 0
      }
    };
    var envelope = JSON.stringify({ event_id: eventId, dsn: DSN }) + "\n"
      + JSON.stringify({ type: "event" }) + "\n"
      + JSON.stringify(payload) + "\n";
    try {
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: envelope,
        keepalive: true,
        credentials: "omit",
        mode: "cors"
      }).catch(function () {});
    } catch (error) {}
  }

  window.addEventListener("error", function (event) {
    if (!event) return;
    send(event.message, event.filename, event.lineno, event.colno, event.error && event.error.stack);
  });
  window.addEventListener("unhandledrejection", function (event) {
    var reason = event && event.reason;
    var message = reason && reason.message ? reason.message : String(reason || "unhandledrejection");
    var stack = reason && reason.stack ? reason.stack : "";
    send(message, "", 0, 0, stack);
  });
})();
