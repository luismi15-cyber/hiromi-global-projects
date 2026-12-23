/**
 * Contadores reales de Actividad (Neon). CommonJS a propósito.
 * Sin DATABASE_URL o si Neon falla: 200 con ceros, sin romper el frontend.
 */
"use strict";

var sentry = require("./_sentry");

var EVENTS = { whatsapp: true, instagram: true, tiktok: true, call: true };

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

async function database() {
  var url = process.env.DATABASE_URL;
  if (!url) return null;
  var imported = await import("@neondatabase/serverless");
  var sql = imported.neon(url);
  await sql`CREATE TABLE IF NOT EXISTS hiromi_stats (
    kind text NOT NULL,
    day text NOT NULL DEFAULT '',
    visitor text NOT NULL DEFAULT '',
    n integer NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, day, visitor)
  )`;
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
      var body = readBody(request);
      var eventName = eventFrom(body);
      var visitor = visitFrom(body);
      if (eventName) {
        await sql`INSERT INTO hiromi_stats (kind, day, visitor, n)
          VALUES (${eventName}, '', '', 1)
          ON CONFLICT (kind, day, visitor)
          DO UPDATE SET n = hiromi_stats.n + 1`;
      } else if (visitor) {
        await sql`INSERT INTO hiromi_stats (kind, day, visitor, n)
          VALUES ('visit', ${day}, ${visitor}, 1)
          ON CONFLICT (kind, day, visitor) DO NOTHING`;
      } else {
        send(response, 400, { error: "bad request" }, "no-store");
        return;
      }
    }
    send(response, 200, await snapshot(sql, day), cache);
  } catch (error) {
    console.error("stats failed");
    await sentry.captureException(error, { path: "/api/stats", method: method });
    send(response, 200, emptyPayload(), method === "GET" ? cache : "no-store");
  }
};
