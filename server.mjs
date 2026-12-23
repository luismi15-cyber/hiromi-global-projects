/**
 * Servidor estático local, sin dependencias.
 * Uso: npm run dev
 * Puerto: variable de entorno PORT (por defecto 4178). Escucha en 0.0.0.0.
 * En Vercel o Netlify no hace falta: publican los archivos tal cual.
 */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  addReview,
  hashKey,
  likeReview,
  moderate,
  toPublic,
  validateCreate,
  decideStatus
} from "./lib/reviews.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const statsHandler = require("./api/stats.js");
const healthHandler = require("./api/health.js");
const adminHandler = require("./api/admin.js");
const host = "0.0.0.0";
const parsedPort = Number(process.env.PORT);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 4178;

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".map": "application/json; charset=utf-8"
};

function resolvePath(urlPath) {
  let decoded = "/";
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const relative = decoded.replace(/^\/+/, "");
  const absolute = path.resolve(root, relative);
  if (absolute !== root && !absolute.startsWith(root + path.sep)) return null;
  return absolute;
}

async function locate(absolute) {
  try {
    const stat = await fs.stat(absolute);
    if (stat.isDirectory()) {
      const index = path.join(absolute, "index.html");
      await fs.access(index);
      return index;
    }
    return stat.isFile() ? absolute : null;
  } catch {
    return null;
  }
}

function send(response, status, body, type) {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(body);
}

const visitsFile = path.join(root, "data", "visitas.json");
const reviewsFile = path.join(root, "data", "resenas.json");
const reviewHits = new Map();

async function readVisits() {
  try {
    return JSON.parse(await fs.readFile(visitsFile, "utf8"));
  } catch {
    return { total: 0, days: {} };
  }
}

function madridDay() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
}

function visitSummary(store, day) {
  const events = Object.assign({ whatsapp: 0, instagram: 0, tiktok: 0, call: 0 }, store.events || {});
  const list = store.days && Array.isArray(store.days[day]) ? store.days[day] : [];
  return {
    available: true,
    configured: false,
    total: store.total || 0,
    today: list.length,
    whatsapp: events.whatsapp,
    instagram: events.instagram,
    tiktok: events.tiktok,
    call: events.call,
    reviews: 0,
    average: null,
    events
  };
}

async function handleVisits(request, response, url) {
  const store = await readVisits();
  const queryDay = url.searchParams.get("day") || "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(queryDay) ? queryDay : madridDay();
  if (request.method === "GET") {
    send(response, 200, JSON.stringify(visitSummary(store, day)), "application/json; charset=utf-8");
    return;
  }
  if (request.method !== "POST") {
    send(response, 405, "Method not allowed", "text/plain; charset=utf-8");
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  let body = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { body = {}; }
  const allowed = ["whatsapp", "instagram", "tiktok", "call"];
  const eventName = allowed.includes(body.event) ? body.event : (allowed.includes(body.type) ? body.type : "");
  if (eventName) {
    store.events = Object.assign({ whatsapp: 0, instagram: 0, tiktok: 0, call: 0 }, store.events || {});
    store.events[eventName] += 1;
    await fs.mkdir(path.dirname(visitsFile), { recursive: true });
    await fs.writeFile(visitsFile, JSON.stringify(store));
    send(response, 200, JSON.stringify(visitSummary(store, day)), "application/json; charset=utf-8");
    return;
  }
  const postedDay = madridDay();
  const rawId = typeof body.visitor === "string" ? body.visitor : (typeof body.id === "string" ? body.id : "");
  const id = rawId.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64);
  if (id.length < 8) {
    send(response, 400, JSON.stringify({ error: "bad request" }), "application/json; charset=utf-8");
    return;
  }
  store.days = store.days || {};
  store.days[postedDay] = store.days[postedDay] || [];
  if (!store.days[postedDay].includes(id)) {
    store.days[postedDay].push(id);
    store.total = (store.total || 0) + 1;
  }
  await fs.mkdir(path.dirname(visitsFile), { recursive: true });
  await fs.writeFile(visitsFile, JSON.stringify(store));
  send(response, 200, JSON.stringify(visitSummary(store, postedDay)), "application/json; charset=utf-8");
}

function clientIp(request) {
  const xf = request.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf) return xf.split(",")[0].trim();
  return request.socket && request.socket.remoteAddress ? request.socket.remoteAddress : "local";
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

async function readReviews() {
  try { return JSON.parse(await fs.readFile(reviewsFile, "utf8")); } catch { return []; }
}

async function writeReviews(list) {
  await fs.mkdir(path.dirname(reviewsFile), { recursive: true });
  await fs.writeFile(reviewsFile, JSON.stringify(list, null, 2));
}

async function handleReviews(request, response) {
  if (request.method === "GET") {
    send(response, 200, JSON.stringify(toPublic(await readReviews())), "application/json; charset=utf-8");
    return;
  }
  if (request.method !== "POST") {
    send(response, 405, "Method not allowed", "text/plain; charset=utf-8");
    return;
  }
  const body = await readBody(request);
  const action = body.action === "like" || body.action === "moderate" ? body.action : "create";
  if (action === "moderate") {
    const token = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
      send(response, 401, JSON.stringify({ error: "unauthorized" }), "application/json; charset=utf-8");
      return;
    }
    const result = moderate(await readReviews(), String(body.id || ""), body.status);
    if (!result.ok) {
      send(response, 400, JSON.stringify({ error: "bad request" }), "application/json; charset=utf-8");
      return;
    }
    await writeReviews(result.list);
    send(response, 200, JSON.stringify({ ok: true, status: result.status }), "application/json; charset=utf-8");
    return;
  }
  const all = await readReviews();
  const ip = clientIp(request);
  if (action === "like") {
    const member = hashKey([ip, new Date().toISOString().slice(0, 10), String(body.id || "")]);
    const result = likeReview(all, String(body.id || ""), member);
    if (!result.ok) {
      send(response, 404, JSON.stringify({ error: "missing" }), "application/json; charset=utf-8");
      return;
    }
    await writeReviews(result.list);
    send(response, 200, JSON.stringify({ ok: true, likes: result.likes }), "application/json; charset=utf-8");
    return;
  }
  const bucket = hashKey(["rate", ip, new Date().toISOString().slice(0, 13)]);
  const hits = (reviewHits.get(bucket) || 0) + 1;
  reviewHits.set(bucket, hits);
  if (hits > 5) {
    send(response, 429, JSON.stringify({ error: "rate" }), "application/json; charset=utf-8");
    return;
  }
  const checked = validateCreate(body);
  if (!checked.ok) {
    send(response, 400, JSON.stringify({ error: checked.error }), "application/json; charset=utf-8");
    return;
  }
  const auto = process.env.REVIEWS_AUTO_PUBLISH !== "false";
  const status = decideStatus(checked.review, auto);
  await writeReviews(addReview(all, checked.review, auto));
  send(response, 200, JSON.stringify({ ok: true, status: status === "approved" ? "approved" : "held" }), "application/json; charset=utf-8");
}

const TEST_SITE = "3x00000000000000000000FF";
const TEST_SECRET = "1x0000000000000000000000000000000AA";

async function handleVerify(request, response) {
  const siteKey = process.env.TURNSTILE_SITE_KEY || TEST_SITE;
  const secret = process.env.TURNSTILE_SECRET_KEY || TEST_SECRET;
  if (request.method === "GET") {
    send(response, 200, JSON.stringify({
      siteKey,
      test: !process.env.TURNSTILE_SITE_KEY || !process.env.TURNSTILE_SECRET_KEY
    }), "application/json; charset=utf-8");
    return;
  }
  if (request.method !== "POST") {
    send(response, 405, JSON.stringify({ ok: false }), "application/json; charset=utf-8");
    return;
  }
  const body = await readBody(request);
  const token = typeof body.token === "string" ? body.token : "";
  if (!token || token.length > 2048) {
    send(response, 400, JSON.stringify({ ok: false }), "application/json; charset=utf-8");
    return;
  }
  const params = new URLSearchParams();
  params.set("secret", secret);
  params.set("response", token);
  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params
  });
  const data = await result.json().catch(() => ({}));
  send(response, data.success ? 200 : 403, JSON.stringify({ ok: !!data.success }), "application/json; charset=utf-8");
}

function vercelRes(response) {
  const api = {
    statusCode: 200,
    setHeader(key, value) { response.setHeader(key, value); return api; },
    status(code) { api.statusCode = code; return api; },
    json(payload) {
      const body = JSON.stringify(payload);
      response.writeHead(api.statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": response.getHeader("Cache-Control") || "no-store"
      });
      response.end(body);
    },
    end(body) {
      if (!response.headersSent) {
        response.writeHead(api.statusCode, {
          "Content-Type": response.getHeader("Content-Type") || "application/json; charset=utf-8",
          "Cache-Control": response.getHeader("Cache-Control") || "no-store"
        });
      }
      response.end(body);
    }
  };
  return api;
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

async function runApi(handler, request, response) {
  request.body = request.method === "POST" || request.method === "PUT" ? await readJsonBody(request) : {};
  await handler(request, vercelRes(response));
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname === "/api/verificar") {
    await handleVerify(request, response);
    return;
  }
  if (url.pathname === "/api/stats" || url.pathname === "/api/visitas") {
    if (process.env.DATABASE_URL) {
      await runApi(statsHandler, request, response);
      return;
    }
    await handleVisits(request, response, url);
    return;
  }
  if (url.pathname === "/api/health") {
    await runApi(healthHandler, request, response);
    return;
  }
  if (url.pathname === "/api/resenas") {
    await handleReviews(request, response);
    return;
  }
  if (url.pathname === "/api/admin" || url.pathname === "/api/admin.js") {
    await adminHandler(request, vercelRes(response));
    return;
  }
  if (url.pathname === "/editar") {
    url.pathname = "/editar.html";
  }
  if (url.pathname.startsWith("/data/")) {
    send(response, 404, "Not found", "text/plain; charset=utf-8");
    return;
  }
  const absolute = resolvePath(url.pathname);
  if (!absolute) {
    send(response, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }

  if (url.pathname === "/favicon.ico") {
    const icon = await fs.readFile(path.join(root, "assets/emblem-oficial.png")).catch(() => null);
    if (icon) {
      send(response, 200, icon, "image/png");
      return;
    }
  }

  const file = await locate(absolute);
  if (!file) {
    const missing = await fs.readFile(path.join(root, "404.html")).catch(() => null);
    if (missing) {
      send(response, 404, missing, "text/html; charset=utf-8");
    } else {
      send(response, 404, "Not found", "text/plain; charset=utf-8");
    }
    return;
  }

  const data = await fs.readFile(file);
  const type = types[path.extname(file).toLowerCase()] || "application/octet-stream";
  if (request.method === "HEAD") {
    response.writeHead(200, {
      "Content-Type": type,
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });
    response.end();
    return;
  }
  if (request.method !== "GET") {
    send(response, 405, "Method not allowed", "text/plain; charset=utf-8");
    return;
  }
  send(response, 200, data, type);
});

server.listen(port, host, () => {
  console.log("HIROMI GLOBAL PROJECTS SL");
  console.log("Local:   http://127.0.0.1:" + port + "/");
  console.log("Red:     http://0.0.0.0:" + port + "/");
});
