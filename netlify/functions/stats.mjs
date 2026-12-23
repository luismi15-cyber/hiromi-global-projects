const EVENTS = { whatsapp: true, instagram: true, tiktok: true, call: true };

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

function json(payload, status, cache) {
  return Response.json(payload, {
    status: status || 200,
    headers: { "Cache-Control": cache || "no-store" }
  });
}

function cleanVisitor(value) {
  const text = String(value || "").replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64);
  return text.length >= 8 && text.length <= 64 ? text : "";
}

async function database() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const imported = await import("@neondatabase/serverless");
  const sql = imported.neon(url);
  await sql`CREATE TABLE IF NOT EXISTS hiromi_stats (
    kind text NOT NULL,
    day text NOT NULL DEFAULT '',
    visitor text NOT NULL DEFAULT '',
    n integer NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, day, visitor)
  )`;
  return sql;
}

async function snapshot(sql, day) {
  const rows = await sql`SELECT
      COUNT(*) FILTER (WHERE kind = 'visit' AND day = ${day})::int AS today,
      COUNT(*) FILTER (WHERE kind = 'visit')::int AS total,
      COALESCE(SUM(n) FILTER (WHERE kind = 'whatsapp'), 0)::int AS whatsapp,
      COALESCE(SUM(n) FILTER (WHERE kind = 'instagram'), 0)::int AS instagram,
      COALESCE(SUM(n) FILTER (WHERE kind = 'tiktok'), 0)::int AS tiktok,
      COALESCE(SUM(n) FILTER (WHERE kind = 'call'), 0)::int AS call
    FROM hiromi_stats`;
  const stats = rows[0] || {};
  let reviews = 0;
  let average = null;
  try {
    const reviewRows = await sql`SELECT COUNT(*)::int AS reviews,
      CASE WHEN COUNT(*) = 0 THEN NULL ELSE ROUND(AVG(rating)::numeric, 1) END AS average
      FROM hiromi_reviews WHERE status = 'approved'`;
    reviews = reviewRows[0] ? Number(reviewRows[0].reviews) || 0 : 0;
    average = reviews && reviewRows[0].average != null ? Number(reviewRows[0].average) : null;
  } catch {
    reviews = 0;
    average = null;
  }
  const whatsapp = Number(stats.whatsapp) || 0;
  const instagram = Number(stats.instagram) || 0;
  const tiktok = Number(stats.tiktok) || 0;
  const call = Number(stats.call) || 0;
  return {
    available: true,
    configured: true,
    today: Number(stats.today) || 0,
    total: Number(stats.total) || 0,
    whatsapp,
    instagram,
    tiktok,
    call,
    reviews,
    average,
    events: { whatsapp, instagram, tiktok, call }
  };
}

export default async function handler(request) {
  const cache = request.method === "GET"
    ? "public, s-maxage=30, stale-while-revalidate=120"
    : "no-store";
  try {
    if (request.method !== "GET" && request.method !== "POST") {
      return json({ error: "method" }, 405, "no-store");
    }
    const sql = await database();
    if (!sql) return json(emptyPayload(), 200, cache);
    const day = madridDay();
    if (request.method === "POST") {
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      const eventName = EVENTS[body.type] ? body.type : (EVENTS[body.event] ? body.event : "");
      const visitor = cleanVisitor(body.visitor || body.id);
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
        return json({ error: "bad request" }, 400, "no-store");
      }
    }
    return json(await snapshot(sql, day), 200, cache);
  } catch {
    return json(emptyPayload(), 200, request.method === "GET" ? cache : "no-store");
  }
}
