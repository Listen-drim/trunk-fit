#!/usr/bin/env node
/*
 * 후면 뷰 일러스트 확인용 랩 — 차체 타입 5종을 한 장에 렌더해 PNG로 저장한다.
 * 사용: node tools/rear-lab.js [출력경로]
 *   기본 출력: shots/rear-lab.png · PUPPETEER_EXECUTABLE_PATH 로 크로미움 지정
 */
const path = require("path");
const fs = require("fs");
const STF = require(path.join(__dirname, "..", "app.js"));
const DATA = require(path.join(__dirname, "..", "data.js"));

const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "shots", "rear-lab.png"));
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";

const CASES = [
  ["sportage-nq5", "stokke-yoyo3", "중형 SUV"],
  ["avante", "stokke-yoyo3", "세단"],
  ["morning", "stokke-yoyo3", "경차"],
  ["carnival-ka4", "stokke-yoyo3", "MPV"],
  ["seltos", "stokke-yoyo3", "소형 SUV"],
  ["model-3", "stokke-xploryx", "세단(개구부 낮음)"]
];

function rearSVG(carId, strollerId) {
  const car = DATA.cars.find((c) => c.id === carId);
  const stroller = DATA.strollers.find((s) => s.id === strollerId);
  const trunk = {
    w: car.w, d: car.d, h: car.h,
    openingW: car.openingW, openingH: car.openingH,
    segment: car.segment, seatMode: null
  };
  const fit = STF.evaluateFit(trunk, stroller);
  const ca = STF.evaluateCarrier(trunk, fit.perm);
  return STF.renderRearSVG(trunk, stroller, fit, { carrier: ca.status === "fit" ? ca : null });
}

const cards = CASES.map(([car, st, label]) => {
  const carData = DATA.cars.find((c) => c.id === car);
  return `<figure><figcaption>${label} · ${carData.name}</figcaption>${rearSVG(car, st)}</figure>`;
}).join("");

/* 금지: <text> 없는 콤팩트 확인 */
const compact = CASE0();
function CASE0() {
  const car = DATA.cars.find((c) => c.id === "sportage-nq5");
  const stroller = DATA.strollers.find((s) => s.id === "stokke-yoyo3");
  const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH, segment: car.segment };
  const fit = STF.evaluateFit(trunk, stroller);
  return STF.renderRearSVG(trunk, stroller, fit, { compact: true });
}

const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.min.css">
<style>
  body { margin:0; background:#F4F6F8; font-family:Pretendard,-apple-system,sans-serif; padding:14px; }
  .wrap { display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; }
  figure { margin:0; background:#162235; border-radius:12px; padding:8px; }
  figcaption { color:#B7C7D3; font-size:11px; margin-bottom:4px; }
  .diag { display:block; width:100%; height:auto; }
  .cmp { margin-top:12px; background:#162235; border-radius:12px; padding:8px; }
  .cmp .diag { width:50%; }
</style></head><body>
<div class="wrap">${cards}</div>
<div class="cmp"><div style="color:#B7C7D3;font-size:11px">콤팩트(작은 카드) 미리보기</div>${compact}</div>
</body></html>`;

const tmp = path.join(__dirname, "..", "shots", "_rear-lab.html");
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(tmp, html, "utf8");

(async () => {
  const puppeteer = require("puppeteer");
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: CHROME || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files", "--font-render-hinting=none"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 820, height: 900, deviceScaleFactor: 2 });
  await page.goto("file://" + tmp, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: OUT, fullPage: true });
  await browser.close();
  console.log("saved", OUT);
})();
