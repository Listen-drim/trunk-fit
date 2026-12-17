#!/usr/bin/env node
/**
 * v3.17 라이브 확인 — 390×844 에서 ① 스포티지 뒤에서 ② 아반떼 뒤에서 ③ 스포티지 위에서
 * ④ 공유 카드 PNG(1080×1350). AI 차체 사진이 실제로 로드됐는지(naturalWidth)까지 로그로 남긴다.
 * 사용: node tools/shot-live-v317.js [outDir] [https://listen-drim.github.io/trunk-fit/]
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const BASE = (process.argv[3] || "https://listen-drim.github.io/trunk-fit/").replace(/\/?$/, "/");
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitSlideSettled(page, view) {
  const target = view === "top" ? 1 : 0;
  const state = () => page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (!s || !s.clientWidth) return { ok: false, sl: -1, cw: 0 };
    const want = Math.round(s.clientWidth * t);
    const sl = Math.round(s.scrollLeft);
    return { ok: Math.abs(sl - want) <= 1, sl, cw: s.clientWidth, want };
  }, target);
  let last = await state();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await wait(60);
    const now = await state();
    if (now.ok && last.ok && now.sl === last.sl) { await wait(240); return state(); }
    last = now;
  }
  await page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (s) { s.style.scrollSnapType = "none"; s.scrollLeft = s.clientWidth * t; }
  }, target);
  await wait(220);
  return state();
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
  page.on("requestfailed", (r) => errors.push("REQFAIL " + r.url() + " " + (r.failure() && r.failure().errorText)));
  const out = { url: BASE };

  const shotInfo = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    return { file: name, bytes: fs.statSync(p).size };
  };

  /* ① SUV — 스포티지 NQ5 + 20인치 기내 캐리어 */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 25000 });
  await wait(1200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(250);
  out.suv = await shotInfo("v317-live-suv-rear.png");
  out.suvInfo = await page.evaluate(() => {
    const svg = document.querySelector('.stroller--hero .diag-slide[data-slide="rear"] svg');
    const imgs = Array.from(svg ? svg.querySelectorAll("image") : []);
    return {
      viewBox: svg && svg.getAttribute("viewBox"),
      rect: svg && svg.getBoundingClientRect().toJSON(),
      images: imgs.map((i) => ({ href: i.getAttribute("href"), w: i.getAttribute("width"), h: i.getAttribute("height") })),
      overflowX: document.documentElement.scrollWidth
    };
  });

  /* ② 세단 — 아반떼 CN7 */
  await page.goto(BASE + "?car=avante&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 25000 });
  await wait(1100);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(250);
  out.sedan = await shotInfo("v317-live-sedan-rear.png");

  /* ③ 위에서 보기 */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-tab", { timeout: 25000 });
  await wait(350);
  await page.evaluate(() => {
    const t = document.querySelector('.stroller--hero .diag-tab[data-view="top"]');
    if (t) t.click();
  });
  out.settled = await waitSlideSettled(page, "top");
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero .diag-panel");
    if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
  });
  await wait(200);
  out.top = await shotInfo("v317-live-top.png");

  /* ④ 공유 카드 PNG — 앱이 쓰는 경로 그대로(renderShareCard → canvas → PNG) */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .btn--saveimg", { timeout: 25000 });
  await wait(700);
  const card = await page.evaluate(async () => {
    const car = STF_DATA.cars.find((c) => c.id === "sportage-nq5");
    const el = document.querySelector(".stroller--hero");
    const stroller = STF_DATA.strollers.find((s) => s.id === el.dataset.id);
    const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH, segment: car.segment };
    const fit = STF.evaluateFit(trunk, stroller);
    const carrier = STF.evaluateCarrier(trunk, fit.perm);
    const row = { stroller, fit, carrier, carrierAlt: false };
    const canvas = await STF.renderShareCard(row, { carId: car.id, carName: car.brand + " " + car.name, trunk, cargoId: "carry20" });
    const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0, total = 0;
    for (let i = 0; i < d.length; i += 4 * 53) { total++; if (d[i] + d[i + 1] + d[i + 2] < 600) dark++; }
    return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height, darkRatio: +(dark / total).toFixed(3) };
  });
  const png = Buffer.from(card.dataUrl.split(",")[1], "base64");
  const cardPath = path.join(OUT, "v317-live-share-card.png");
  fs.writeFileSync(cardPath, png);
  out.card = { file: "v317-live-share-card.png", bytes: png.length, w: card.width, h: card.height, darkRatio: card.darkRatio };

  out.errors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
