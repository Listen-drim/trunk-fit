#!/usr/bin/env node
/**
 * v3.16 확인용 캡처 — 390×844 모바일에서 ① SUV 뒤에서 보기 ② 세단 뒤에서 보기
 * ③ 위에서 보기(스튜디오 라이트) ④ 공유 카드 PNG.
 * 사용: node tools/shot-v316.js [출력폴더] [URL]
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

/**
 * 가로 스냅 스크롤(뒤에서 보기 ↔ 위에서 보기)이 완전히 끝날 때까지 기다린다.
 * scrollLeft가 목표 지점(= clientWidth × index)에 1px 이내로 붙고, 두 프레임 연속
 * 그대로인 뒤에야 높이 전환(.18s)까지 끝난 것으로 본다. 끝나지 않으면 직접 고정한다.
 */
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
      await wait(220); // .diag-slides 높이 전환(0.18s) 종료
      return state();
    }
    last = now;
  }
  /* 애니메이션이 멈추지 않았다면 스냅 없이 즉시 고정 */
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
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files", "--font-render-hinting=none"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shots = {};

  /* ① SUV — 스포티지 NQ5 + 20인치 기내 캐리어 */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await wait(450);
  await page.screenshot({ path: path.join(OUT, "v316-mobile-suv.png") });
  await (await page.$(".stroller--hero")).screenshot({ path: path.join(OUT, "v316-hero-suv.png") });
  await (await page.$('.stroller--hero .diag-panel')).screenshot({ path: path.join(OUT, "v316-panel-suv.png") });
  shots.suv = await page.evaluate(() => {
    const svg = document.querySelector('.stroller--hero .diag-slide[data-slide="rear"] svg');
    return {
      rearSvg: svg && svg.getAttribute("viewBox"),
      summary: document.querySelector(".stroller--hero .dsum") && document.querySelector(".stroller--hero .dsum").textContent,
      bodyType: document.querySelector(".stroller--hero [data-body-type]") &&
        document.querySelector(".stroller--hero [data-body-type]").getAttribute("data-body-type"),
      tailgate: !!document.querySelector('.stroller--hero [data-el="tailgate"]'),
      panelBg: getComputedStyle(document.querySelector(".stroller--hero .diag-panel")).backgroundImage.slice(0, 90),
      overflowX: document.documentElement.scrollWidth
    };
  });

  /* ② 세단 — 아반떼 CN7 */
  await page.goto(BASE + "?car=avante&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await wait(400);
  await page.screenshot({ path: path.join(OUT, "v316-mobile-sedan.png") });
  await (await page.$(".stroller--hero")).screenshot({ path: path.join(OUT, "v316-hero-sedan.png") });
  await (await page.$('.stroller--hero .diag-panel')).screenshot({ path: path.join(OUT, "v316-panel-sedan.png") });
  shots.sedan = await page.evaluate(() => ({
    bodyType: document.querySelector(".stroller--hero [data-body-type]") &&
      document.querySelector(".stroller--hero [data-body-type]").getAttribute("data-body-type"),
    gate: document.querySelector('.stroller--hero [data-el="tailgate"]') &&
      document.querySelector('.stroller--hero [data-el="tailgate"]').getAttribute("data-gate-h"),
    overflowX: document.documentElement.scrollWidth
  }));

  /* ③ 위에서 보기 — SUV */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-tab", { timeout: 20000 });
  await wait(300);
  await page.evaluate(() => {
    const t = document.querySelector('.stroller--hero .diag-tab[data-view="top"]');
    if (t) t.click();
  });
  const settled = await waitSlideSettled(page, "top");
  /* 패널이 화면 안에 오도록 세로로만 맞춘 뒤 캡처 (가로 스크롤은 건드리지 않음) */
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero .diag-panel");
    if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
  });
  await wait(180);
  await page.screenshot({ path: path.join(OUT, "v316-mobile-top.png") });
  await (await page.$('.stroller--hero .diag-panel')).screenshot({ path: path.join(OUT, "v316-panel-top.png") });
  shots.top = await page.evaluate((settled) => {
    const svg = document.querySelector('.stroller--hero .diag-slide[data-slide="top"] svg');
    const s = document.querySelector(".stroller--hero .diag-slides");
    return {
      settled: settled,
      afterShot: { sl: Math.round(s.scrollLeft), cw: s.clientWidth },
      planSvg: svg && svg.getAttribute("viewBox"),
      hasStudio: !!document.querySelector('.stroller--hero [data-el="studio"]'),
      activeTab: document.querySelector(".stroller--hero .diag-tab.is-active") &&
        document.querySelector(".stroller--hero .diag-tab.is-active").textContent,
      overflowX: document.documentElement.scrollWidth
    };
  }, settled);

  /* ④ 공유 카드 PNG — 실제 생성 경로(renderShareCard → canvas) */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .btn--saveimg", { timeout: 20000 });
  await wait(450);
  const card = await page.evaluate(async () => {
    const car = STF_DATA.cars.find((c) => c.id === "sportage-nq5");
    const el = document.querySelector(".stroller--hero");
    const stroller = STF_DATA.strollers.find((s) => s.id === el.dataset.id);
    const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW, openingH: car.openingH, segment: car.segment };
    const fit = STF.evaluateFit(trunk, stroller);
    const carrier = STF.evaluateCarrier(trunk, fit.perm);
    const row = { stroller: stroller, fit: fit, carrier: carrier, carrierAlt: false };
    const canvas = await STF.renderShareCard(row, { carId: car.id, carName: car.brand + " " + car.name, trunk: trunk, cargoId: "carry20" });
    /* 카드가 빈 캔버스가 아닌지 — 어두운 픽셀 비율 샘플링 */
    const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0, total = 0;
    for (let i = 0; i < d.length; i += 4 * 53) { total++; if (d[i] + d[i + 1] + d[i + 2] < 600) dark++; }
    return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height, darkRatio: +(dark / total).toFixed(3) };
  });
  const png = Buffer.from(card.dataUrl.split(",")[1], "base64");
  fs.writeFileSync(path.join(OUT, "v316-share-card.png"), png);
  shots.card = { width: card.width, height: card.height, darkRatio: card.darkRatio, bytes: png.length };
  console.log(JSON.stringify({ shots, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
  await browser.close();
})();
