#!/usr/bin/env node
/**
 * v3.18 라이브 확인 — 390×844 에서
 *   ① 스포티지 NQ5 · 위에서 보기(3헤드레스트 + 가로 높이 게이지)
 *   ② 스파크 · 위에서 보기(2헤드레스트 + 짧은 깊이) / 싼타페 MX5 3열 세움도 함께
 *   ③ 아반떼 CN7 · 위에서 보기(세단 격벽)
 *   ④ 스포티지 NQ5 · 뒤에서 보기 + 유모차 '세우기'
 *   ⑤ 탭 전환 시 카드 높이 불변(제로 레이아웃 시프트) 수치 확인
 * 사용: node tools/shot-live-v318.js [outDir] [https://listen-drim.github.io/trunk-fit/]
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
    if (!s || !s.clientWidth) return { ok: false, sl: -1 };
    const want = Math.round(s.clientWidth * t);
    const sl = Math.round(s.scrollLeft);
    return { ok: Math.abs(sl - want) <= 1, sl };
  }, target);
  let last = await state();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await wait(60);
    const now = await state();
    if (now.ok && last.ok && now.sl === last.sl) { await wait(220); return state(); }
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
  page.on("requestfailed", (r) => {
    if (/google-analytics/.test(r.url())) return;
    errors.push("REQFAIL " + r.url() + " " + (r.failure() && r.failure().errorText));
  });
  const out = { url: BASE };
  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    return { file: name, bytes: fs.statSync(p).size };
  };
  const focusPanel = async () => {
    await page.evaluate(() => {
      const p = document.querySelector(".stroller--hero .diag-panel");
      if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
    });
    await wait(220);
  };
  const panelInfo = () => page.evaluate(() => {
    const panel = document.querySelector(".stroller--hero .diag-panel");
    const slides = panel.querySelector(".diag-slides");
    const planSvg = panel.querySelector('.diag-slide[data-slide="top"] svg.diag--plan');
    const photo = panel.querySelector('[data-el="plan-body-photo"]');
    const gauge = panel.querySelector(".diag--gauge");
    return {
      slidesH: slides.style.height,
      planViewBox: planSvg && planSvg.getAttribute("viewBox"),
      headrests: photo && photo.getAttribute("data-headrests"),
      asset: photo && photo.getAttribute("data-plan-asset"),
      bands: panel.querySelectorAll('[data-el="plan-band"]').length,
      gauge: gauge && gauge.getAttribute("viewBox"),
      scrollW: document.documentElement.scrollWidth
    };
  });

  /* ① 스포티지 · 위에서 보기 */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 25000 });
  await wait(900);
  const rearH1 = await page.evaluate(() => Math.round(document.querySelector(".stroller--hero .diag-panel").getBoundingClientRect().height));
  await page.evaluate(() => document.querySelector('.stroller--hero .diag-tab[data-view="top"]').click());
  await waitSlideSettled(page, "top");
  await focusPanel();
  out.suv = await shot("v318-live-suv-top.png");
  out.suvInfo = await panelInfo();
  const panelH2 = await page.evaluate(() => Math.round(document.querySelector(".stroller--hero .diag-panel").getBoundingClientRect().height));
  out.heightShift = { rear: rearH1, top: panelH2, diff: Math.abs(panelH2 - rearH1) };

  /* ② 경차(스파크) · 위에서 보기 */
  await page.goto(BASE + "?car=spark&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-tab", { timeout: 25000 });
  await wait(700);
  await page.evaluate(() => document.querySelector('.stroller--hero .diag-tab[data-view="top"]').click());
  await waitSlideSettled(page, "top");
  await focusPanel();
  out.kei = await shot("v318-live-kei-top.png");
  out.keiInfo = await panelInfo();

  /* ②-b 싼타페 3열 세움(짧은 깊이 37cm) · 위에서 보기 */
  await page.goto(BASE + "?car=santafe-mx5&seat=row3-up&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-tab", { timeout: 25000 });
  await wait(700);
  await page.evaluate(() => document.querySelector('.stroller--hero .diag-tab[data-view="top"]').click());
  await waitSlideSettled(page, "top");
  await focusPanel();
  out.threeUp = await shot("v318-live-3rdup-top.png");
  out.threeUpInfo = await panelInfo();

  /* ③ 세단(아반떼) · 위에서 보기 */
  await page.goto(BASE + "?car=avante&cargo=carry20", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-tab", { timeout: 25000 });
  await wait(700);
  await page.evaluate(() => document.querySelector('.stroller--hero .diag-tab[data-view="top"]').click());
  await waitSlideSettled(page, "top");
  await focusPanel();
  out.sedan = await shot("v318-live-sedan-top.png");
  out.sedanInfo = await panelInfo();

  /* ④ 뒤에서 보기 + 유모차 '세우기' */
  await page.goto(BASE + "?car=sportage-nq5&cargo=carry20&pose=upright", { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .posepick", { timeout: 25000 });
  await wait(900);
  await focusPanel();
  out.pose = await shot("v318-live-pose-upright.png");
  out.poseInfo = await page.evaluate(() => {
    const panel = document.querySelector(".stroller--hero .diag-panel");
    const active = panel.querySelector(".posechip.is-active");
    return {
      activePose: active && active.getAttribute("data-pose"),
      url: location.search,
      panelH: Math.round(panel.getBoundingClientRect().height)
    };
  });

  /* ⑤ 자세 칩을 눌러도(눕히기) 높이가 그대로인지 */
  await page.evaluate(() => document.querySelector('.stroller--hero [data-pose="flat"]').click());
  await wait(500);
  out.poseClickInfo = await page.evaluate(() => ({
    active: document.querySelector(".stroller--hero .posechip.is-active").getAttribute("data-pose"),
    url: location.search,
    panelH: Math.round(document.querySelector(".stroller--hero .diag-panel").getBoundingClientRect().height),
    slidesH: document.querySelector(".stroller--hero .diag-slides").style.height
  }));
  await focusPanel();
  out.poseFlat = await shot("v318-live-pose-flat.png");

  out.errors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
