import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "assets", "descargas");
const base = process.env.HIROMI_ORIGIN || "http://127.0.0.1:4178";

const qrBuild = spawn(process.execPath, [path.join(root, "scripts", "build-qr.mjs")], {
  cwd: root,
  stdio: "inherit"
});
const qrExit = await new Promise((resolve) => qrBuild.on("close", resolve));
if (qrExit !== 0) process.exit(qrExit || 1);

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  const req = createRequire("/home/ubuntu/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.js");
  ({ chromium } = req("playwright"));
}

const zero = { top: "0", right: "0", bottom: "0", left: "0" };

async function pdf(page, file, extra) {
  await page.pdf({
    path: file,
    printBackground: true,
    preferCSSPageSize: true,
    margin: zero,
    ...extra
  });
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await fs.mkdir(outDir, { recursive: true });

await page.goto(base + "/materials/triptico.html", { waitUntil: "networkidle" });
await page.emulateMedia({ media: "print" });
await pdf(page, path.join(outDir, "triptico-hiromi.pdf"), { width: "297mm", height: "210mm" });

for (const lang of ["es", "en"]) {
  await page.goto(base + "/materials/triptico.html", { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  await page.evaluate((code) => {
    document.querySelectorAll(".spread").forEach((el) => {
      el.style.setProperty("display", el.lang === code ? "grid" : "none", "important");
    });
  }, lang);
  await pdf(page, path.join(outDir, "triptico-hiromi-" + lang + ".pdf"), { width: "297mm", height: "210mm" });
}

await page.goto(base + "/materials/tarjeta.html", { waitUntil: "networkidle" });
await page.emulateMedia({ media: "print" });
await page.evaluate(() => { document.body.classList.add("pdf-trim"); });
await page.addStyleTag({ content: "@page { size: 85mm 55mm; margin: 0; }" });
await pdf(page, path.join(outDir, "tarjeta-hiromi-redonda.pdf"), { width: "85mm", height: "55mm" });

await page.goto(base + "/materials/tarjeta.html", { waitUntil: "networkidle" });
await page.emulateMedia({ media: "print" });
await page.evaluate(() => { document.body.classList.add("pdf-bleed"); });
await page.addStyleTag({ content: "@page { size: 91mm 61mm; margin: 0; }" });
await pdf(page, path.join(outDir, "tarjeta-hiromi-sangrado.pdf"), { width: "91mm", height: "61mm" });

await page.goto(base + "/materials/tarjeta.html", { waitUntil: "networkidle" });
await page.emulateMedia({ media: "print" });
await page.evaluate(() => { document.body.classList.add("pdf-impose"); });
await page.addStyleTag({ content: "@page { size: A4 portrait; margin: 8mm; }" });
await pdf(page, path.join(outDir, "tarjeta-hiromi-10.pdf"), { width: "210mm", height: "297mm", preferCSSPageSize: false });

const shot = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 300 / 96 });
await shot.goto(base + "/materials/tarjeta.html", { waitUntil: "networkidle" });
await shot.locator("#master-front").screenshot({ path: path.join(outDir, "tarjeta-anverso.png"), omitBackground: true });
await shot.locator("#master-back").screenshot({ path: path.join(outDir, "tarjeta-reverso.png"), omitBackground: true });

await browser.close();

const { execFileSync } = await import("node:child_process");
const merge = path.join(outDir, "tarjeta-hiromi.pdf");
try {
  execFileSync("pdfunite", [
    path.join(outDir, "tarjeta-hiromi-sangrado.pdf"),
    path.join(outDir, "tarjeta-hiromi-redonda.pdf"),
    merge
  ]);
} catch {
  await fs.copyFile(path.join(outDir, "tarjeta-hiromi-redonda.pdf"), merge);
}
console.log("PDFs escritos en assets/descargas");
