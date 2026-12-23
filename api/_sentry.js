/**
 * Reporter mínimo a Sentry (envelopes HTTP). CommonJS, sin SDK.
 * No envía secretos, tokens ni DATABASE_URL.
 */
"use strict";

var DSN = "https://4565d95c80dd4471621c2a46379ca7e9@o4512531204210688.ingest.de.sentry.io/4512652534218832";
var ENDPOINT = "https://o4512531204210688.ingest.de.sentry.io/api/4512652534218832/envelope/";

function sanitize(value) {
  var text = String(value == null ? "" : value);
  text = text.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db]");
  text = text.replace(/(DATABASE_URL|GITHUB_TOKEN|HIROMI_ADMIN_SECRETO|TURNSTILE_SECRET_KEY|ADMIN_TOKEN|UPSTASH_REDIS_REST_TOKEN)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
  text = text.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]");
  text = text.replace(/sk-[A-Za-z0-9]+/g, "[redacted]");
  return text.slice(0, 2000);
}

function eventId() {
  var hex = "";
  for (var i = 0; i < 32; i += 1) hex += Math.floor(Math.random() * 16).toString(16);
  return hex;
}

function captureException(error, context) {
  try {
    var err = error instanceof Error ? error : new Error(sanitize(error));
    var id = eventId();
    var payload = {
      event_id: id,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      server_name: "hiromi-global",
      exception: {
        values: [{
          type: err.name || "Error",
          value: sanitize(err.message || "error")
        }]
      },
      tags: {
        runtime: "vercel-node"
      },
      extra: {
        path: context && context.path ? sanitize(context.path) : "",
        method: context && context.method ? sanitize(context.method) : ""
      }
    };
    var envelope = JSON.stringify({ event_id: id, dsn: DSN }) + "\n"
      + JSON.stringify({ type: "event" }) + "\n"
      + JSON.stringify(payload) + "\n";
    if (typeof fetch !== "function") return Promise.resolve();
    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body: envelope
    }).catch(function () {});
  } catch (ignore) {
    return Promise.resolve();
  }
}

module.exports = { captureException: captureException, sanitize: sanitize };
