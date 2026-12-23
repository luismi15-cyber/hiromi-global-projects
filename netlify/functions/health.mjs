export default async function handler() {
  const timestamp = new Date().toISOString();
  try {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("db unavailable");
    const imported = await import("@neondatabase/serverless");
    const sql = imported.neon(url);
    await sql`SELECT 1`;
    return Response.json(
      { ok: true, service: "hiromi-global", db: "ok", timestamp },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return Response.json(
      { ok: false, service: "hiromi-global", db: "error", timestamp },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
