/**
 * Genera el QR y escribe la línea de dominio en la tarjeta y el tríptico.
 * Edite "url" y "domain" en qr.config.json y ejecute npm run build
 * (o npm run qr y después npm run build:pdf).
 * Si "domain" está vacío, la línea bajo el QR no se muestra.
 * Uso: npm run qr
 */
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "qr.config.json");
const outPath = path.join(root, "assets", "qr-whatsapp.svg");

const config = JSON.parse(await fs.readFile(configPath, "utf8"));
const url = typeof config.url === "string" ? config.url.trim() : "";
const domain = typeof config.domain === "string" ? config.domain.trim() : "";
if (!url) {
  console.error("qr.config.json necesita un campo url.");
  process.exit(1);
}

const errorCorrectionLevel = "H";
const margin = 4;
const qr = QRCode.create(url, { errorCorrectionLevel });
const modules = qr.modules.size;
const svg = await QRCode.toString(url, {
  type: "svg",
  errorCorrectionLevel,
  margin,
  color: { dark: "#0A2540", light: "#FFFFFF" }
});

const marked = svg.replace(
  "<svg ",
  `<svg role="img" aria-label="Código QR de la web" `
);

await fs.writeFile(outPath, marked);

const href = url.replace(/&/g, "&amp;");
const domainHtml = domain
  ? `<span class="qr-domain" data-qr-domain>${domain.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</span>`
  : `<span class="qr-domain" data-qr-domain hidden></span>`;

for (const file of ["materials/tarjeta.html", "materials/triptico.html"]) {
  const full = path.join(root, file);
  let html = await fs.readFile(full, "utf8");
  html = html.replace(/(<figure class="qr-block">\s*<a href=")[^"]*(")/g, `$1${href}$2`);
  html = html.replace(/<span class="qr-domain" data-qr-domain(?: hidden)?>([^<]*)<\/span>/g, domainHtml);
  await fs.writeFile(full, html);
}

console.log(
  `QR ${modules}×${modules} módulos, nivel ${errorCorrectionLevel}, silencio ${margin} módulos, escrito en assets/qr-whatsapp.svg`
);
console.log(url);
console.log(domain ? `Dominio visible: ${domain}` : "Dominio vacío: la línea bajo el QR queda oculta.");
