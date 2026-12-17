#!/usr/bin/env node
/**
 * v3.14 확인용 캡처 — 390×844 모바일에서 ① SUV 첫 화면 ② 세단 ③ 3열 세움 ④ 공유 카드 PNG.
 * 사용: node tools/shot-v314.js [출력폴더] [URL]
 *   PUPPETEER_EXECUTABLE_PATH 로 크로미움 실행 파일을 지정할 수 있습니다.
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "shots"));
const BASE = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: CHROME || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files", "--font-render-hinting=none"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const shots = {};

  /* ① 기본 SUV — 스포티지 NQ5 */
  await page.goto(BASE + "?car=sportage-nq5", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await wait(400);
  await page.screenshot({ path: path.join(OUT, "v314-mobile-suv.png") });
  const hero = await page.$(".stroller--hero");
  await hero.screenshot({ path: path.join(OUT, "v314-hero-card.png") });
  shots.suv = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width) };
    };
    const svg = document.querySelector('.stroller--hero .diag-slide[data-slide="rear"] svg');
    const vb = svg && svg.getAttribute("viewBox");
    return {
      diagram: box(".stroller--hero .diag-panel"),
      rearSvg: vb,
      rearSvgBox: box('.stroller--hero .diag-slide[data-slide="rear"] svg'),
      summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
      legend: document.querySelector(".stroller--hero .diag__legend") && document.querySelector(".stroller--hero .diag__legend").textContent,
      bodyType: document.querySelector('.stroller--hero [data-body-type]') && document.querySelector('.stroller--hero [data-body-type]').getAttribute("data-body-type"),
      overflowX: document.documentElement.scrollWidth,
      sumRowH: box(".stroller--hero .dchiprow--sum")
    };
  });

  /* ② 세단 — 아반떼 CN7 */
  await page.goto(BASE + "?car=avante", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await wait(350);
  await page.screenshot({ path: path.join(OUT, "v314-mobile-sedan.png") });
  const sedanHero = await page.$(".stroller--hero");
  await sedanHero.screenshot({ path: path.join(OUT, "v314-hero-sedan.png") });
  shots.sedan = await page.evaluate(() => ({
    bodyType: document.querySelector('.stroller--hero [data-body-type]') &&
      document.querySelector('.stroller--hero [data-body-type]').getAttribute("data-body-type"),
    summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
    overflowX: document.documentElement.scrollWidth
  }));

  /* ③ 3열 세움 — 싼타페 MX5 */
  await page.goto(BASE + "?car=santafe-mx5&seat=row3-up", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await wait(350);
  await page.screenshot({ path: path.join(OUT, "v314-mobile-3row.png") });
  const row3Hero = await page.$(".stroller--hero");
  await row3Hero.screenshot({ path: path.join(OUT, "v314-hero-3row.png") });
  shots.row3 = await page.evaluate(() => ({
    bodyType: document.querySelector('.stroller--hero [data-body-type]') &&
      document.querySelector('.stroller--hero [data-body-type]').getAttribute("data-body-type"),
    summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
    headrests: document.querySelectorAll('.stroller--hero [data-el="headrest"]').length,
    seatRows: document.querySelector('.stroller--hero [data-el="seat-row"]') &&
      document.querySelector('.stroller--hero [data-el="seat-row"]').getAttribute("data-seat-rows"),
    overflowX: document.documentElement.scrollWidth
  }));

  /* ④ 공유 카드 PNG — 실제 생성 경로(renderShareCard → canvas)를 그대로 사용 */
  await page.goto(BASE + "?car=sportage-nq5", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .btn--saveimg", { timeout: 20000 });
  await wait(400);
  const dataUrl = await page.evaluate(() => {
    const car = STF_DATA.cars.find((c) => c.id === "sportage-nq5");
    const el = document.querySelector(".stroller--hero");
    const stroller = STF_DATA.strollers.find((s) => s.id === el.dataset.id);
    const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH, segment: car.segment };
    const fit = STF.evaluateFit(trunk, stroller);
    const carrier = STF.evaluateCarrier(trunk, fit.perm);
    const row = { stroller: stroller, fit: fit, carrier: carrier, carrierAlt: false };
    return STF.renderShareCard(row, { carId: car.id, carName: car.brand + " " + car.name, trunk: trunk, cargoId: "carry20" })
      .then((canvas) => canvas.toDataURL("image/png"));
  });
  const png = Buffer.from(dataUrl.split(",")[1], "base64");
  fs.writeFileSync(path.join(OUT, "v314-share-card.png"), png);
  shots.card = { bytes: png.length };

  console.log(JSON.stringify({ shots, errors }, null, 2));
  await browser.close();
})();
