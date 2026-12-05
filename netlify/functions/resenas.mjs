import { createHash } from "node:crypto";
import {
  addReview,
  hashKey,
  likeReview,
  moderate,
  toPublic,
  validateCreate,
  decideStatus
} from "../../lib/reviews.mjs";

async function upstash(command) {
  const base = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) return null;
  const response = await fetch(base, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(command)
  });
  if (!response.ok) return null;
  const payload = await response.json();
  return payload.result;
}

async function readAll() {
  const raw = await upstash(["GET", "hiromi:reviews"]);
  if (!raw) return [];
  try { return JSON.parse(raw); } catch { return []; }
}

async function writeAll(list) {
  await upstash(["SET", "hiromi:reviews", JSON.stringify(list)]);
}

export default async function handler(request) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return Response.json({ available: false, reviews: [], count: 0, average: null });
  }
  if (request.method === "GET") return Response.json(toPublic(await readAll()));
  if (request.method !== "POST") return new Response(null, { status: 405 });
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const action = body.action === "like" || body.action === "moderate" ? body.action : "create";
  if (action === "moderate") {
    const token = String(request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const result = moderate(await readAll(), String(body.id || ""), body.status);
    if (!result.ok) return Response.json({ error: "bad request" }, { status: 400 });
    await writeAll(result.list);
    return Response.json({ ok: true, status: result.status });
  }
  const ip = (request.headers.get("x-forwarded-for") || "netlify").split(",")[0].trim();
  const all = await readAll();
  if (action === "like") {
    const member = hashKey([ip, new Date().toISOString().slice(0, 10), String(body.id || "")]);
    const result = likeReview(all, String(body.id || ""), member);
    if (!result.ok) return Response.json({ error: "missing" }, { status: 404 });
    await writeAll(result.list);
    return Response.json({ ok: true, likes: result.likes });
  }
  const bucket = hashKey(["rate", ip, new Date().toISOString().slice(0, 10)]);
  const hits = Number(await upstash(["INCR", "hiromi:rl:" + bucket])) || 1;
  if (hits === 1) await upstash(["EXPIRE", "hiromi:rl:" + bucket, 86400]);
  if (hits > 5) return Response.json({ error: "rate" }, { status: 429 });
  const checked = validateCreate(body);
  if (!checked.ok) return Response.json({ error: checked.error }, { status: 400 });
  const auto = process.env.REVIEWS_AUTO_PUBLISH !== "false";
  const status = decideStatus(checked.review, auto);
  await writeAll(addReview(all, checked.review, auto));
  return Response.json({ ok: true, status: status === "approved" ? "approved" : "held" });
}
