#!/usr/bin/env node
/**
 * 도면 단독 확인용 — 뒤에서 보기(차체 5종)·위에서 보기를 한 장에 이어 붙여 캡처.
 * 사용: node tools/shot-diagrams.js [out.png] [width]
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "shots", "diagrams.png"));
const W = parseInt(process.argv[3] || "1200", 10);
const DATA = require(path.join(ROOT, "data.js"));
const STF = require(path.join(ROOT, "app.js"));
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";

const CASES = [
  ["avante", "sedan"], ["seltos", "suvS"], ["sportage-nq5", "suvM"],
  ["carnival-ka4", "van"], ["morning", "kei"]
];

function svgFor(carId, strollerId, carrierId) {
  const car = DATA.cars.find((c) => c.id === carId) || DATA.cars[0];
  const st = DATA.strollers.find((s) => s.id === strollerId) || DATA.strollers[0];
  const t = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH, segment: car.segment };
  const f = STF.evaluateFit(t, st);
  const cargo = carrierId ? STF.cargoById(carrierId) : null;
  let carrier = null;
  if (cargo) {
    const cr = STF.evaluateCarrier(t, f.perm, cargo);
    if (cr.status === "fit") carrier = cr;
  }
  return {
    car: car.name,
    rear: STF.renderRearSVG(t, st, f, { carrier: carrier }),
    plan: STF.renderPlanSVG(t, st, f, { carrier: carrier })
  };
}

(async () => {
  const blocks = CASES.map(([id, key], i) => {
    const r = svgFor(id, "bugaboo-fox5", i === 2 ? "carry20" : null);
    return '<section><h2>' + key + " · " + r.car + "</h2><div class=\"row\"><div class=\"cell\">" + r.rear +
      "</div><div class=\"cell\">" + r.plan + "</div></div></section>";
  }).join("");
  const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff;font:12px sans-serif}' +
    ".row{display:flex;gap:10px;align-items:flex-start}.cell{width:" + (W / 2 - 20) + "px}section{margin:8px}" +
    "h2{font-size:12px;color:#334155;margin:6px 0}svg{width:100%;height:auto}</style>" + blocks;
  const file = path.join(ROOT, "_diagrams.html");
  fs.writeFileSync(file, html);
  const browser = await puppeteer.launch(Object.assign({ headless: "new", args: ["--no-sandbox", "--force-device-scale-factor=2"] },
    CHROME ? { executablePath: CHROME } : {}));
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: 900, deviceScaleFactor: 2 });
  await page.goto("file://" + file, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: OUT, fullPage: true });
  await browser.close();
  console.log("saved", OUT);
})();
