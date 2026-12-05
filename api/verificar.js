const TEST_SITE = "3x00000000000000000000FF";
const TEST_SECRET = "1x0000000000000000000000000000000AA";

function siteKey() {
  return process.env.TURNSTILE_SITE_KEY || TEST_SITE;
}

function secret() {
  return process.env.TURNSTILE_SECRET_KEY || TEST_SECRET;
}

export default async function handler(request, response) {
  if (request.method === "GET") {
    response.status(200).json({
      siteKey: siteKey(),
      test: !process.env.TURNSTILE_SITE_KEY || !process.env.TURNSTILE_SECRET_KEY
    });
    return;
  }
  if (request.method !== "POST") {
    response.status(405).json({ ok: false });
    return;
  }
  const body = request.body || {};
  const token = typeof body.token === "string" ? body.token : "";
  if (!token || token.length > 2048) {
    response.status(400).json({ ok: false });
    return;
  }
  const params = new URLSearchParams();
  params.set("secret", secret());
  params.set("response", token);
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) params.set("remoteip", forwarded.split(",")[0].trim());
  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params
  });
  const data = await result.json().catch(function () { return {}; });
  response.status(data.success ? 200 : 403).json({ ok: !!data.success });
}
