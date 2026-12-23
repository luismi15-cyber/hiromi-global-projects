/**
 * Salud para UptimeRobot y cron-job.org. CommonJS.
 * No expone detalles internos ni credenciales.
 */
"use strict";

var sentry = require("./_sentry");
var lastReport = 0;

function send(response, status, payload) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.status(status).json(payload);
}

module.exports = async function handler(request, response) {
  var timestamp = new Date().toISOString();
  if (request.method && request.method !== "GET" && request.method !== "HEAD") {
    send(response, 405, { ok: false, service: "hiromi-global", db: "error", timestamp: timestamp });
    return;
  }
  try {
    var url = process.env.DATABASE_URL;
    if (!url) throw new Error("db unavailable");
    var imported = await import("@neondatabase/serverless");
    var sql = imported.neon(url);
    await sql`SELECT 1`;
    send(response, 200, { ok: true, service: "hiromi-global", db: "ok", timestamp: timestamp });
  } catch (error) {
    var now = Date.now();
    if (now - lastReport > 300000) {
      lastReport = now;
      sentry.captureException(error, { path: "/api/health", method: request.method || "GET" });
    }
    send(response, 503, { ok: false, service: "hiromi-global", db: "error", timestamp: timestamp });
  }
};
