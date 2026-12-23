/**
 * Contadores reales de Actividad (Neon). CommonJS a propósito.
 * Sin DATABASE_URL o si Neon falla: 200 con ceros, sin romper el frontend.
 */
"use strict";

var sentry = require("./_sentry");

var EVENTS = { whatsapp: true, instagram: true, tiktok: true, call: true };
var schemaReady = false;
var hits = new Map();
var DAY_VISIT_CAP = 10000;

function madridDay() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
}

function emptyPayload() {
  return {
    available: false,
    configured: false,
    today: 0,
    total: 0,
    whatsapp: 0,
    instagram: 0,
    tiktok: 0,
    call: 0,
    reviews: 0,
    average: null,
    events: { whatsapp: 0, instagram: 0, tiktok: 0, call: 0 }
  };
}

function send(response, status, payload, cache) {
  response.setHeader("Cache-Control", cache);
  response.setHeader("CDN-Cache-Control", cache);
  response.setHeader("Vercel-CDN-Cache-Control", cache);
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.status(status).json(payload);
}

function cleanVisitor(value) {
  var text = String(value || "").replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64);
  if (text.length < 8 || text.length > 64) return "";
  return text;
}

function readBody(request) {
  var body = request && request.body;
  if (!body) return {};
  if (typeof body === "string") {
    try { return JSON.parse(body); } catch (error) { return {}; }
  }
  if (typeof body === "object") return body;
  return {};
}

function header(request, name) {
  var headers = request && request.headers ? request.headers : {};
  var value = headers[name] || headers[name.toLowerCase()];
  return typeof value === "string" ? value : "";
}

function clientIp(request) {
  var forwarded = header(request, "x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return "unknown";
}

function allowedOrigin(request) {
  var origin = header(request, "origin") || header(request, "referer");
  if (!origin) return true;
  try {
    var source = new URL(origin);
    var host = (header(request, "x-forwarded-host") || header(request, "host")).split(",")[0].trim();
    if (host && source.host === host) return true;
    if (source.hostname === "hiromi-global.vercel.app") return true;
    if (source.hostname === "localhost" || source.hostname === "127.0.0.1") return true;
    if (/\.vercel\.app$/.test(source.hostname)) return true;
  } catch (error) {}
  return false;
}

function rateOk(ip, kind) {
  var now = Date.now();
  var key = kind + ":" + ip;
  var limit = kind === "event" ? 30 : 12;
  var row = hits.get(key);
  if (!row || now - row.start > 60000) {
    hits.set(key, { start: now, n: 1 });
    if (hits.size > 4000) hits.clear();
    return true;
  }
  row.n += 1;
  return row.n <= limit;
}

async function database() {
  var url = process.env.DATABASE_URL;
  if (!url) return null;
  var imported = await import("@neondatabase/serverless");
  var sql = imported.neon(url);
  if (!schemaReady) {
    await sql`CREATE TABLE IF NOT EXISTS hiromi_stats (
      kind text NOT NULL,
      day text NOT NULL DEFAULT '',
      visitor text NOT NULL DEFAULT '',
      n integer NOT NULL DEFAULT 0,
      PRIMARY KEY (kind, day, visitor)
    )`;
    schemaReady = true;
  }
  return sql;
}

async function readReviews(sql) {
  try {
    var rows = await sql`SELECT COUNT(*)::int AS reviews,
      CASE WHEN COUNT(*) = 0 THEN NULL
      ELSE ROUND(AVG(rating)::numeric, 1) END AS average
      FROM hiromi_reviews
      WHERE status = 'approved'`;
    var count = rows[0] ? Number(rows[0].reviews) || 0 : 0;
    var average = count && rows[0].average != null ? Number(rows[0].average) : null;
    return { reviews: count, average: average };
  } catch (error) {
    return { reviews: 0, average: null };
  }
}

async function snapshot(sql, day) {
  var rows = await sql`SELECT
      COUNT(*) FILTER (WHERE kind = 'visit' AND day = ${day})::int AS today,
      COUNT(*) FILTER (WHERE kind = 'visit')::int AS total,
      COALESCE(SUM(n) FILTER (WHERE kind = 'whatsapp'), 0)::int AS whatsapp,
      COALESCE(SUM(n) FILTER (WHERE kind = 'instagram'), 0)::int AS instagram,
      COALESCE(SUM(n) FILTER (WHERE kind = 'tiktok'), 0)::int AS tiktok,
      COALESCE(SUM(n) FILTER (WHERE kind = 'call'), 0)::int AS call
    FROM hiromi_stats`;
  var stats = rows[0] || {};
  var reviews = await readReviews(sql);
  var whatsapp = Number(stats.whatsapp) || 0;
  var instagram = Number(stats.instagram) || 0;
  var tiktok = Number(stats.tiktok) || 0;
  var call = Number(stats.call) || 0;
  return {
    available: true,
    configured: true,
    today: Number(stats.today) || 0,
    total: Number(stats.total) || 0,
    whatsapp: whatsapp,
    instagram: instagram,
    tiktok: tiktok,
    call: call,
    reviews: reviews.reviews,
    average: reviews.average,
    events: { whatsapp: whatsapp, instagram: instagram, tiktok: tiktok, call: call }
  };
}

function visitFrom(body) {
  if (body && (body.type === "visit" || body.visitor || (body.day && body.id))) {
    return cleanVisitor(body.visitor || body.id);
  }
  return "";
}

function eventFrom(body) {
  var name = "";
  if (body && typeof body.type === "string" && EVENTS[body.type]) name = body.type;
  else if (body && typeof body.event === "string" && EVENTS[body.event]) name = body.event;
  return name;
}

module.exports = async function handler(request, response) {
  var method = request.method || "GET";
  var cache = method === "GET"
    ? "public, s-maxage=30, stale-while-revalidate=120"
    : "no-store";
  try {
    if (method !== "GET" && method !== "POST") {
      send(response, 405, { error: "method" }, "no-store");
      return;
    }
    var sql = await database();
    if (!sql) {
      send(response, 200, emptyPayload(), cache);
      return;
    }
    var day = madridDay();
    if (method === "POST") {
      if (!allowedOrigin(request)) {
        send(response, 403, { error: "origin" }, "no-store");
        return;
      }
      var body = readBody(request);
      var eventName = eventFrom(body);
      var visitor = visitFrom(body);
      var ip = clientIp(request);
      if (eventName) {
        if (rateOk(ip, "event")) {
          await sql`INSERT INTO hiromi_stats (kind, day, visitor, n)
            VALUES (${eventName}, '', '', 1)
            ON CONFLICT (kind, day, visitor)
            DO UPDATE SET n = hiromi_stats.n + 1`;
        }
      } else if (visitor) {
        if (rateOk(ip, "visit")) {
          var todayRows = await sql`SELECT COUNT(*)::int AS today
            FROM hiromi_stats WHERE kind = 'visit' AND day = ${day}`;
          var today = todayRows[0] ? Number(todayRows[0].today) || 0 : 0;
          if (today < DAY_VISIT_CAP) {
            await sql`INSERT INTO hiromi_stats (kind, day, visitor, n)
              VALUES ('visit', ${day}, ${visitor}, 1)
              ON CONFLICT (kind, day, visitor) DO NOTHING`;
          }
        }
      } else {
        send(response, 400, { error: "bad request" }, "no-store");
        return;
      }
    }
    send(response, 200, await snapshot(sql, day), cache);
  } catch (error) {
    schemaReady = false;
    console.error("stats failed");
    sentry.captureException(error, { path: "/api/stats", method: method });
    send(response, 200, emptyPayload(), method === "GET" ? cache : "no-store");
  }
};
