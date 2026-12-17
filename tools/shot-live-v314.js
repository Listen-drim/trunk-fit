#!/usr/bin/env node
/**
 * 라이브(https://listen-drim.github.io/trunk-fit/) 390px 캡처 — v3.14 확인용.
 * 사용: node tools/shot-live-v314.js [출력폴더]
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || "/workspace/browser");
const SITE = "https://listen-drim.github.io/trunk-fit/";
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: CHROME || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const out = {};

  const shot = async (query, name, alsoCard) => {
    await page.goto(SITE + query, { waitUntil: "networkidle0", timeout: 60000 });
    await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 30000 });
    await wait(500);
    await page.screenshot({ path: path.join(OUT, name) });
    if (alsoCard) {
      const el = await page.$(".stroller--hero");
      await el.screenshot({ path: path.join(OUT, alsoCard) });
    }
    return page.evaluate(() => ({
      bodyType: document.querySelector(".stroller--hero [data-body-type]") &&
        document.querySelector(".stroller--hero [data-body-type]").getAttribute("data-body-type"),
      summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
      legend: document.querySelector(".stroller--hero .diag__legend") &&
        document.querySelector(".stroller--hero .diag__legend").textContent,
      diagramBottom: Math.round(document.querySelector(".stroller--hero .diag-panel").getBoundingClientRect().bottom),
      overflowX: document.documentElement.scrollWidth,
      headrests: document.querySelectorAll('.stroller--hero [data-el="headrest"]').length
    }));
  };

  out.suv = await shot("?car=sportage-nq5", "trunkfit-v314-suv-live.png", "trunkfit-v314-suv-card-live.png");
  out.sedan = await shot("?car=avante", "trunkfit-v314-sedan-live.png");
  out.row3 = await shot("?car=santafe-mx5&seat=row3-up", "trunkfit-v314-3row-live.png");

  /* PNG 요약 카드 — 라이브 페이지의 renderShareCard 경로 그대로 */
  const dataUrl = await page.evaluate(() => {
    const car = STF_DATA.cars.find((c) => c.id === "santafe-mx5");
    const el = document.querySelector(".stroller--hero");
    const stroller = STF_DATA.strollers.find((s) => s.id === el.dataset.id);
    const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH,
      segment: car.segment, seatMode: { id: "row3-up", label: "3열 세움" } };
    const fit = STF.evaluateFit(trunk, stroller);
    const carrier = STF.evaluateCarrier(trunk, fit.perm);
    const row = { stroller: stroller, fit: fit, carrier: carrier, carrierAlt: false };
    return STF.renderShareCard(row, {
      carId: car.id, carName: car.brand + " " + car.name + " · 3열 세움", trunk: trunk, cargoId: "carry20"
    }).then((canvas) => canvas.toDataURL("image/png"));
  });
  const png = Buffer.from(dataUrl.split(",")[1], "base64");
  fs.writeFileSync(path.join(OUT, "trunkfit-v314-share-card-live.png"), png);
  out.card = { bytes: png.length };

  console.log(JSON.stringify({ out, errors }, null, 2));
  await browser.close();
})();
