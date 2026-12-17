#!/usr/bin/env node
/**
 * 라이브(https://listen-drim.github.io/trunk-fit/) 390px 캡처 — v3.16 확인용.
 * 사용: node tools/shot-live-v316.js [출력폴더]
 *   PUPPETEER_EXECUTABLE_PATH 로 크로미움 실행 파일을 지정할 수 있습니다.
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const OUT = path.resolve(process.argv[2] || "/workspace/browser");
const SITE = "https://listen-drim.github.io/trunk-fit/";
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 가로 스냅 스크롤이 목표 위치에 붙어 두 프레임 멈출 때까지 기다린다. */
async function waitSlideSettled(page, view) {
  const target = view === "top" ? 1 : 0;
  const state = () => page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (!s || !s.clientWidth) return { ok: false, sl: -1, cw: 0 };
    const want = Math.round(s.clientWidth * t);
    const sl = Math.round(s.scrollLeft);
    return { ok: Math.abs(sl - want) <= 1, sl: sl, cw: s.clientWidth, want: want };
  }, target);

  let last = await state();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await wait(60);
    const now = await state();
    if (now.ok && last.ok && now.sl === last.sl) {
      await wait(220);
      return state();
    }
    last = now;
  }
  const forced = await page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (!s) return null;
    s.style.scrollSnapType = "none";
    s.scrollLeft = s.clientWidth * t;
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() =>
      r({ sl: Math.round(s.scrollLeft), cw: s.clientWidth, forced: true }))));
  }, target);
  await wait(220);
  return forced;
}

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

  const open = async (query) => {
    await page.goto(SITE + query, { waitUntil: "networkidle0", timeout: 60000 });
    await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 30000 });
    await wait(600);
  };
  const facts = () => page.evaluate(() => ({
    bodyType: document.querySelector(".stroller--hero [data-body-type]") &&
      document.querySelector(".stroller--hero [data-body-type]").getAttribute("data-body-type"),
    summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
    legend: document.querySelector(".stroller--hero .diag__legend") &&
      document.querySelector(".stroller--hero .diag__legend").textContent,
    diagramBottom: Math.round(document.querySelector(".stroller--hero .diag-panel").getBoundingClientRect().bottom),
    overflowX: document.documentElement.scrollWidth
  }));

  /* ① 스포티지 NQ5 · 뒤에서 보기 */
  await open("?car=sportage-nq5&cargo=carry20");
  await page.screenshot({ path: path.join(OUT, "v316-live-suv-rear.png") });
  out.suv = await facts();

  /* ② 아반떼 CN7 · 뒤에서 보기 */
  await open("?car=avante&cargo=carry20");
  await page.screenshot({ path: path.join(OUT, "v316-live-sedan-rear.png") });
  out.sedan = await facts();

  /* ③ 스포티지 NQ5 · 위에서 보기 (스냅 스크롤 종료 후) */
  await open("?car=sportage-nq5&cargo=carry20");
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  out.topSettled = await waitSlideSettled(page, "top");
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero .diag-panel");
    if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
  });
  await wait(200);
  await page.screenshot({ path: path.join(OUT, "v316-live-top.png") });
  out.top = await page.evaluate(() => ({
    activeTab: document.querySelector(".stroller--hero .diag-tab.is-active") &&
      document.querySelector(".stroller--hero .diag-tab.is-active").textContent,
    scrollLeft: Math.round(document.querySelector(".stroller--hero .diag-slides").scrollLeft),
    clientWidth: document.querySelector(".stroller--hero .diag-slides").clientWidth,
    overflowX: document.documentElement.scrollWidth
  }));

  /* ④ PNG 요약 카드 — 라이브 페이지의 renderShareCard 경로 그대로 */
  await open("?car=sportage-nq5&cargo=carry20");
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
  fs.writeFileSync(path.join(OUT, "v316-live-share-card.png"), png);
  out.card = { bytes: png.length };

  console.log(JSON.stringify({ out, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
  await browser.close();
})();
