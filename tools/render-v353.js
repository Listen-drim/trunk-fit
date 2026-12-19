#!/usr/bin/env node
/**
 * v3.53 도면 단독 렌더 — 카드 UI 없이 renderRearSVG/renderPlanSVG 결과 SVG 만 HTML 로 깔아 캡처한다.
 * 사용: node tools/render-v353.js <carId> <strollerId> <cargoId> <rear|plan> <rot0|rot90> <out.png> [pose]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const STF = require(path.join(ROOT, "app.js"));
const DATA = require(path.join(ROOT, "data.js"));

const [carId, strollerId, cargoId, view, rotArg, outArg, poseArg] = process.argv.slice(2);
const out = path.resolve(outArg || "browser/v353-render.png");
const pose = poseArg || "auto";
const rotated = rotArg === "rot90";

(async () => {
  const car = DATA.cars.find((c) => c.id === carId);
  const stroller = DATA.strollers.find((s) => s.id === strollerId);
  if (!car || !stroller) throw new Error("car/stroller not found");
  const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW ?? null, openingH: car.openingH ?? null, segment: car.segment, seatMode: car.seatMode };
  const fit = STF.evaluateFit(trunk, stroller, { pose, rotated });
  const cargo = STF.evaluateCarrier(trunk, fit.perm, STF.cargoById(cargoId));
  const svg = view === "plan"
    ? STF.renderPlanSVG(trunk, stroller, fit, { carrier: cargo.status === "fit" ? cargo : null })
    : STF.renderRearSVG(trunk, stroller, fit, { carrier: cargo.status === "fit" ? cargo : null });
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#F4F7FA;display:flex;align-items:center;justify-content:center;min-height:100vh;
      font-family:'Noto Sans KR',sans-serif} svg{width:100%;max-width:${view === "plan" ? 760 : 760}px;height:auto}
  </style>${svg}`;
  const file = path.join(ROOT, "_v353-render.html");
  fs.writeFileSync(file, html);
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "v353-render")],
    defaultViewport: { width: 800, height: 900, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  await page.goto("file://" + file, { waitUntil: "load" });
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await page.waitForTimeout?.(300);
  await new Promise((r) => setTimeout(r, 400));
  const el = await page.$("svg");
  await el.screenshot({ path: out });
  await browser.close();
  try { fs.unlinkSync(file); } catch (e) {}
  console.log(JSON.stringify({ out, footprint: cargo.footprint, cut: view === "plan" ? STF.cargoPlanCutout({ cargoId, fw: cargo.footprint?.w, fd: cargo.footprint?.d, fh: cargo.footprint?.h }) : STF.cargoRearCutout({ cargoId, fw: cargo.footprint?.w, fd: cargo.footprint?.d, fh: cargo.footprint?.h }) }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
