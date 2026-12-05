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

export default async function handler(request, response) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    response.status(204).end();
    return;
  }
  if (request.method === "GET") {
    const total = Number(await upstash(["GET", "hiromi:visits"])) || 0;
    response.status(200).json({ total: total });
    return;
  }
  if (request.method !== "POST") {
    response.status(405).end();
    return;
  }
  const body = request.body || {};
  const day = typeof body.day === "string" ? body.day : "";
  const id = typeof body.id === "string" ? body.id.slice(0, 80) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !id) {
    response.status(400).json({ error: "bad request" });
    return;
  }
  const added = Number(await upstash(["SADD", "hiromi:day:" + day, id])) || 0;
  let total = Number(await upstash(["GET", "hiromi:visits"])) || 0;
  if (added === 1) total = Number(await upstash(["INCR", "hiromi:visits"])) || total + 1;
  response.status(200).json({ total: total });
}
