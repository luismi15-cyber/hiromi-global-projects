/**
 * Reseñas. CommonJS a propósito: un `import` en este archivo hace que
 * Vercel aborte la función antes de ejecutar nada (FUNCTION_INVOCATION_FAILED).
 * Sin DATABASE_URL responde 200 y una lista vacía. No inventa reseñas.
 */
var crypto = require("node:crypto");
var sentry = require("./_sentry");

var SERVICES = [
  "construccion",
  "reformas",
  "pintura",
  "personal",
  "limpieza-turistica",
  "limpieza-fin-obra",
  "montaje"
];
var URLISH = /(https?:\/\/|www\.)/i;
var SPAM = /\b(viagra|casino|porn|xxx)\b/i;

/* Moderación: vocabulario grosero e insultos. Se comprueba el nombre y el
   comentario, en español e inglés, con y sin tildes, y con letras repetidas
   (mierdaaa). Las palabras de la lista son insultos claros; las opiniones
   normales, aunque sean críticas (retraso, precio, calidad, "no me gustó"),
   pasan sin problema. */
var BLOCKED_WORDS = ["puto", "puta", "putos", "putas", "cabron", "cabrones", "cabronazo", "mierda", "mierdas", "joder", "jodido", "jodida", "jodidos", "gilipollas", "idiota", "idiotas", "imbecil", "imbeciles", "subnormal", "subnormales", "hijoputa", "maldito", "maldita", "malditos", "desgraciado", "desgraciada", "sinverguenza", "sinverguenzas", "cerdo", "cerda", "cerdos", "asqueroso", "asquerosa", "asquerosos", "culo", "culos", "hostia", "hostias", "pendejo", "pendeja", "pendejos", "zorra", "zorras", "perra", "perras", "mamon", "fuck", "fucking", "shit", "asshole", "bitch", "bastard", "dick", "cunt", "whore", "slut", "motherfucker"];
var BLOCKED_PHRASES = ["hijo de puta", "hijo de la gran puta", "me cago en"];
function normalizeText(value) {
  return String(value || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/(.)\1{2,}/g, "$1")
    .replace(/\s+/g, " ").trim();
}
function hasBlocked(text) {
  var raw = String(text || "");
  if (/\bco\u00f1o\b/i.test(raw)) return true;
  var clean = normalizeText(raw);
  var words = new RegExp("\\b(?:" + BLOCKED_WORDS.join("|") + ")\\b");
  if (words.test(clean)) return true;
  return BLOCKED_PHRASES.some(function (phrase) { return clean.indexOf(phrase) !== -1; });
}

function empty(response) {
  response.status(200).json({
    available: false,
    configured: false,
    reviews: [],
    count: 0,
    average: null
  });
}

function clean(value, max) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function validate(body) {
  if (body && typeof body.company_site === "string" && body.company_site.trim()) {
    return { ok: false, error: "spam" };
  }
  var name = clean(body && body.name, 80);
  var comment = clean(body && body.comment, 500);
  var serviceRaw = clean(body && body.service, 40);
  var rating = Number(body && body.rating);
  if (!name || name.length < 2) return { ok: false, error: "name" };
  if (!Number.isFinite(rating) || rating < 0.5 || rating > 5 || !Number.isInteger(rating * 2)) {
    return { ok: false, error: "rating" };
  }
  if (comment.length < 10 || comment.length > 500) return { ok: false, error: "comment" };
  if (URLISH.test(name) || URLISH.test(comment) || SPAM.test(name) || SPAM.test(comment) || hasBlocked(name) || hasBlocked(comment)) {
    return { ok: false, error: "blocked" };
  }
  return {
    ok: true,
    review: {
      id: crypto.randomBytes(8).toString("hex"),
      name: name,
      service: SERVICES.indexOf(serviceRaw) >= 0 ? serviceRaw : "",
      rating: rating,
      comment: comment
    }
  };
}

function toPublic(rows) {
  var reviews = (rows || []).map(function (row) {
    return {
      id: row.id,
      name: row.name,
      service: row.service || "",
      rating: Number(row.rating),
      comment: row.comment,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || ""),
      likes: Number(row.likes) || 0,
      reply: row.reply || "",
      repliedBy: row.replied_by || "",
      repliedAt: row.replied_at instanceof Date ? row.replied_at.toISOString() : (row.replied_at ? String(row.replied_at) : "")
    };
  });
  var count = reviews.length;
  var average = count
    ? Math.round((reviews.reduce(function (sum, item) { return sum + item.rating; }, 0) / count) * 10) / 10
    : null;
  return { available: true, configured: true, reviews: reviews, count: count, average: average };
}

async function database() {
  var url = process.env.DATABASE_URL;
  if (!url) return null;
  var imported = await import("@neondatabase/serverless");
  var sql = imported.neon(url);
  await sql`CREATE TABLE IF NOT EXISTS hiromi_reviews (
    id text PRIMARY KEY,
    name text NOT NULL,
    service text NOT NULL DEFAULT '',
    rating numeric(2,1) NOT NULL,
    comment text NOT NULL,
    status text NOT NULL,
    likes integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS reply text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS replied_by text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS replied_at timestamptz`;
  var ratingColumn = await sql`SELECT data_type FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'hiromi_reviews'
      AND column_name = 'rating'`;
  if (ratingColumn[0] && ratingColumn[0].data_type !== "numeric") {
    await sql`ALTER TABLE hiromi_reviews
      ALTER COLUMN rating TYPE numeric(2,1)
      USING rating::numeric(2,1)`;
  }
  return sql;
}

async function turnstileOk(token, request) {
  if (!token) return true;
  var secret = process.env.TURNSTILE_SECRET_KEY || "1x0000000000000000000000000000000AA";
  var params = new URLSearchParams();
  params.set("secret", secret);
  params.set("response", token);
  var forwarded = request.headers && request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) params.set("remoteip", forwarded.split(",")[0].trim());
  var result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params
  });
  var data = await result.json();
  return !!(data && data.success);
}

async function handler(request, response) {
  try {
    var sql = await database();
    if (!sql) {
      empty(response);
      return;
    }
    if (request.method === "GET") {
      var rows = await sql`SELECT id, name, service, rating, comment, likes, created_at, reply, replied_by, replied_at
        FROM hiromi_reviews
        WHERE status = 'approved'
        ORDER BY created_at DESC`;
      response.status(200).json(toPublic(rows));
      return;
    }
    if (request.method !== "POST") {
      response.status(405).json({ error: "method" });
      return;
    }
    var body = request.body || {};
    if (body.action === "like") {
      var id = typeof body.id === "string" ? body.id : "";
      if (!/^[a-f0-9]{16}$/i.test(id)) {
        response.status(400).json({ error: "review" });
        return;
      }
      var likedRows = await sql`UPDATE hiromi_reviews
        SET likes = likes + 1
        WHERE id = ${id} AND status = 'approved'
        RETURNING likes`;
      if (!likedRows.length) {
        response.status(404).json({ error: "review" });
        return;
      }
      response.status(200).json({ ok: true, likes: Number(likedRows[0].likes) });
      return;
    }
    var token = typeof body.turnstile === "string" ? body.turnstile : "";
    if (token && !(await turnstileOk(token, request))) {
      response.status(400).json({ error: "turnstile" });
      return;
    }
    var checked = validate(body);
    if (!checked.ok) {
      response.status(400).json({ error: checked.error });
      return;
    }
    var review = checked.review;
    /* Moderación (interruptor del maestro en /editar): ON (por defecto)
     * la reseña nueva queda PENDIENTE y no se ve en la web hasta que el
     * maestro la aprueba; OFF se publica sola al enviarla. Si no se puede
     * leer el ajuste, por seguridad queda PENDIENTE. */
    var moderar = true;
    try {
      var modRows = await sql`SELECT valor FROM hiromi_panel_ajustes WHERE clave = 'moderacionResenas'`;
      if (modRows.length) moderar = modRows[0].valor !== false;
    } catch (e) { moderar = true; }
    var estadoNuevo = moderar ? "pending" : "approved";
    await sql`INSERT INTO hiromi_reviews (id, name, service, rating, comment, status)
      VALUES (${review.id}, ${review.name}, ${review.service}, ${review.rating}, ${review.comment}, ${estadoNuevo})`;
    response.status(200).json({ ok: true, status: estadoNuevo });
  } catch (error) {
    console.error("Failed to handle reviews request");
    sentry.captureException(error, { path: "/api/resenas", method: request.method });
    response.status(500).json({ error: "internal" });
  }
}

module.exports = handler;
