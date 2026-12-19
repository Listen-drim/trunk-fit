#!/usr/bin/env node
/**
 * v3.53 콘택트 시트 — 추가 짐 5종 × 뷰(뒤/위) × 0°/90° 도면을 한 장에 모은다.
 * 사용: node tools/sheet-v353.js [carId] [strollerId] [prefix] [baseUrl]
 *   → browser/<prefix>-rear-sheet.png · browser/<prefix>-top-sheet.png
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { execFileSync } = require("child_process");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const STF = require(path.join(ROOT, "app.js"));
const DATA = require(path.join(ROOT, "data.js"));
const CAR = process.argv[2] || "sportage-nq5";
const STROLLER = process.argv[3] || "bugaboo-fox5";
const PREFIX = process.argv[4] || "v353-cargo";
const OUT = path.join(ROOT, "browser");
const CARGOES = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
const dpr = 2;

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "v353-sheet")],
    defaultViewport: { width: 900, height: 900, deviceScaleFactor: dpr },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const car = DATA.cars.find((c) => c.id === CAR);
  const stroller = DATA.strollers.find((s) => s.id === STROLLER);
  const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW ?? null, openingH: car.openingH ?? null, segment: car.segment };
  const jobs = [];
  for (const view of ["rear", "plan"]) {
    for (const cargoId of CARGOES) {
      for (const rotated of [false, true]) {
        const fit = STF.evaluateFit(trunk, stroller, { rotated });
        const cargo = STF.evaluateCarrier(trunk, fit.perm, STF.cargoById(cargoId));
        const shown = cargo.status === "fit" ? cargo : null;
        const svg = view === "plan"
          ? STF.renderPlanSVG(trunk, stroller, fit, { carrier: shown })
          : STF.renderRearSVG(trunk, stroller, fit, { carrier: shown });
        const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F4F7FA;display:flex;align-items:center;justify-content:center;height:100vh;font-family:'Noto Sans KR',sans-serif}svg{width:100%;height:auto;max-height:98vh}</style>${svg}`;
        const file = path.join(ROOT, "_v353-sheet.html");
        fs.writeFileSync(file, html);
        await page.goto("file://" + file, { waitUntil: "load" });
        await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
        await new Promise((r) => setTimeout(r, 250));
        const el = await page.$("svg");
        const outName = PREFIX + "-" + (view === "plan" ? "top" : "rear") + "-" + cargoId + "-" + (rotated ? "90" : "0") + ".png";
        await el.screenshot({ path: path.join(OUT, outName) });
        const cut = view === "plan"
          ? STF.cargoPlanCutout({ cargoId, fw: cargo.footprint?.w, fd: cargo.footprint?.d, fh: cargo.footprint?.h })
          : STF.cargoRearCutout({ cargoId, fw: cargo.footprint?.w, fd: cargo.footprint?.d, fh: cargo.footprint?.h });
        jobs.push({ view, cargoId, rotated, outName, cut: cut && { key: cut.key, rot: cut.rot, src: cut.src, err: Math.round(cut.err * 100) / 100 }, fp: cargo.footprint });
      }
    }
  }
  await browser.close();
  try { fs.unlinkSync(path.join(ROOT, "_v353-sheet.html")); } catch (e) {}
  fs.writeFileSync(path.join(OUT, PREFIX + "-sheet.json"), JSON.stringify({ car: CAR, stroller: STROLLER, jobs }, null, 1));
  console.log(JSON.stringify(jobs.map((j) => [j.view, j.cargoId, j.rotated ? 90 : 0, j.fp && (j.fp.w + "×" + j.fp.d + "×" + j.fp.h), j.cut && (j.cut.key + (j.cut.rot ? "+rot" : "") + " err " + j.cut.err)])));
})().catch((e) => { console.error(e); process.exit(1); });
