import { createHash, randomBytes } from "node:crypto";

export const SERVICES = [
  "construccion",
  "reformas",
  "pintura",
  "personal",
  "limpieza-turistica",
  "limpieza-fin-obra",
  "montaje"
];

const SPAM = /\b(viagra|casino|porn|xxx|puto|puta|cabron|cabrón|mierda|fuck|shit|asshole|bastard|bitch)\b/i;
const URLISH = /(https?:\/\/|www\.)/i;
const INSULT = /\b(idiota|imb[eé]cil|subnormal|gilipollas|hijo\s*de\s*puta|hijoputa|cabron|cabrón|puto|puta|mierda|estafa|estafador(?:es)?|timo|timador(?:es)?|ladron(?:es)?|basura|asco|asqueroso|in[uú]til(?:es)?|fuck|shit|asshole|bitch|bastard|scam(?:mer|mers)?|ripoff|trash|disgusting|useless)\b/i;
const HOSTILE = /\b(nunca\s+m[aá]s|no\s+volv[aá]is|no\s+contraten|peor\s+empresa|worst|never\s+again|do\s+not\s+hire|don'?t\s+hire)\b/i;
const CONSTRUCTIVE = /\b(mejor(?:ar|a)?|suger\w*|detalle|plazo|acabad\w*|limpieza|podr[ií]a|aunque|sin\s+embargo|falta|retraso|comunicaci[oó]n|puntual|calidad|equipo|presupuesto|however|suggest\w*|could|finish|delay|communication|clean(?:ing)?|quality|team|quote|would)\b/i;

export function publishDecision(review) {
  const text = `${review && review.name ? review.name : ""} ${review && review.comment ? review.comment : ""}`.toLowerCase();
  const rating = Number(review && review.rating);
  if (INSULT.test(text) || SPAM.test(text)) return "held";
  if (rating >= 3 && rating <= 5 && !HOSTILE.test(text)) return "approved";
  const constructive = text.length >= 40 && CONSTRUCTIVE.test(text) && !HOSTILE.test(text);
  if (rating >= 0.5 && rating < 3 && constructive) return "approved";
  return "held";
}

export function cleanText(value, max) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function hashKey(parts) {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
}

export function newId() {
  return randomBytes(8).toString("hex");
}

export function validateCreate(body) {
  if (body && typeof body.company_site === "string" && body.company_site.trim()) {
    return { ok: false, error: "spam" };
  }
  const name = cleanText(body && body.name, 80);
  const comment = cleanText(body && body.comment, 500);
  const serviceRaw = cleanText(body && body.service, 40);
  const service = SERVICES.includes(serviceRaw) ? serviceRaw : "";
  const rating = Number(body && body.rating);
  if (!name || name.length < 2) return { ok: false, error: "name" };
  if (!Number.isFinite(rating) || rating < 0.5 || rating > 5 || !Number.isInteger(rating * 2)) {
    return { ok: false, error: "rating" };
  }
  if (comment.length < 10 || comment.length > 500) return { ok: false, error: "comment" };
  if (URLISH.test(name) || URLISH.test(comment) || SPAM.test(name) || SPAM.test(comment)) {
    return { ok: false, error: "blocked" };
  }
  return {
    ok: true,
    review: {
      id: newId(),
      name,
      service,
      rating,
      comment,
      createdAt: new Date().toISOString(),
      likes: 0,
      status: "pending"
    }
  };
}

export function toPublic(all) {
  const reviews = (Array.isArray(all) ? all : [])
    .filter((item) => item && item.status === "approved")
    .map((item) => ({
      id: item.id,
      name: item.name,
      service: item.service || "",
      rating: item.rating,
      comment: item.comment,
      createdAt: item.createdAt,
      likes: Number(item.likes) || 0
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const count = reviews.length;
  const average = count
    ? Math.round((reviews.reduce((sum, item) => sum + item.rating, 0) / count) * 10) / 10
    : 0;
  return { available: true, reviews, count, average: count ? average : null };
}

export function decideStatus(review, autoPublish) {
  if (!autoPublish) return "pending";
  return publishDecision(review) === "approved" ? "approved" : "pending";
}

export function addReview(all, review, autoPublish) {
  const next = Array.isArray(all) ? all.slice() : [];
  next.push({ ...review, status: decideStatus(review, autoPublish) });
  return next;
}

export function likeReview(all, id, member) {
  const next = Array.isArray(all) ? all.map((item) => ({ ...item, likers: Array.isArray(item.likers) ? item.likers.slice() : [] })) : [];
  const item = next.find((entry) => entry.id === id && entry.status === "approved");
  if (!item) return { ok: false, list: next };
  if (item.likers.includes(member)) return { ok: true, list: next, likes: item.likes || 0, duplicate: true };
  item.likers.push(member);
  item.likes = (Number(item.likes) || 0) + 1;
  return { ok: true, list: next, likes: item.likes, duplicate: false };
}

export function moderate(all, id, status) {
  if (status !== "approved" && status !== "rejected") return { ok: false, list: all };
  const next = Array.isArray(all) ? all.map((item) => ({ ...item })) : [];
  const item = next.find((entry) => entry.id === id);
  if (!item) return { ok: false, list: next };
  item.status = status;
  return { ok: true, list: next, status };
}
