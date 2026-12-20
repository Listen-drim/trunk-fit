#!/usr/bin/env node
/**
 * v3.63 라이브 검증 — 뉴나 표기·검색 별칭(뉴나/누나/nuna) + 쿠팡 파트너스 subId 부착
 *   ① 검색 '뉴나' → 뉴나 4종 카드(브랜드 표기 '뉴나 · 유형')와 카드별 쿠팡 href ?subId=trunkfit
 *   ② 검색 '누나'·'nuna' 도 같은 4종
 *   ③ X-MAS 배너 href ?subId=trunkfit-xmas
 * 를 390×844 라이브 화면으로 캡처·계측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v363.js [baseUrl]
 *   → browser/v363-live-01-nuna-search.png · v363-live-02-nuna-subid.png · v363-live.json
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const BASE = (process.argv[2] || "https://listen-drim.github.io/trunk-fit/").replace(/\?.*$/, "");
const OUT = path.join(ROOT, "browser");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v363-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, errors, steps: [] };

  const probe = () => page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll(".stroller")).map((c) => {
      const a = c.querySelector(".btn--coupang");
      return {
        id: c.dataset.id,
        brand: (c.querySelector(".stroller__brand") || {}).textContent || "",
        name: (c.querySelector(".stroller__name") || {}).textContent || "",
        verdict: (c.querySelector(".verdict") || {}).textContent || "",
        couponHref: a ? a.getAttribute("href") : null,
        couponSubId: a ? (/[?&]subId=([^&"]+)/.exec(a.getAttribute("href") || "") || [])[1] || null : null
      };
    });
    const promo = document.getElementById("promo-xmas");
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      url: location.href,
      searchValue: (document.getElementById("stroller-search") || {}).value || "",
      cards,
      cardCount: cards.length,
      promoHref: promo ? promo.getAttribute("href") : null,
      promoSubId: promo ? (/[?&]subId=([^&"]+)/.exec(promo.getAttribute("href") || "") || [])[1] || null : null,
      broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });

  const go = async (q) => {
    await page.goto(BASE + "?car=sportage-nq5&q=" + encodeURIComponent(q), { waitUntil: "domcontentloaded", timeout: 60000 });
    await wait(1800);
  };

  /* ① 검색 '뉴나' + 상단 캡처 */
  await go("뉴나");
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(300);
  const p1 = await probe();
  await page.screenshot({ path: path.join(OUT, "v363-live-01-nuna-search.png") });
  report.steps.push({ step: "search-뉴나", shot: "v363-live-01-nuna-search.png", probe: p1 });

  /* ② 검색 '뉴나' 결과에서 카드 쿠팡 버튼·배너 href 를 확인할 수 있는 HUD 를 띄워 캡처 */
  const hud = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll(".stroller"));
    const first = cards[0];
    const box = document.createElement("div");
    box.id = "v363-live-hud";
    box.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#0B2338;color:#fff;" +
      "font:600 10.5px/1.5 ui-monospace,monospace;padding:8px 10px;border-radius:10px;white-space:pre-wrap;word-break:break-all;" +
      "box-shadow:0 8px 24px rgba(0,0,0,.35)";
    const lines = ["v3.63 라이브 subId 실측 (" + location.host + ")"];
    cards.forEach((c) => {
      const a = c.querySelector(".btn--coupang");
      lines.push((c.querySelector(".stroller__name") || {}).textContent + " → " + (a ? a.getAttribute("href") : "none"));
    });
    const promo = document.getElementById("promo-xmas");
    lines.push("X-MAS → " + (promo ? promo.getAttribute("href") : "none"));
    box.textContent = lines.join("\n");
    document.body.appendChild(box);
    if (first) first.scrollIntoView({ block: "start" });
    window.scrollBy(0, 120);
    return box.textContent;
  });
  await wait(400);
  const p2 = await probe();
  await page.screenshot({ path: path.join(OUT, "v363-live-02-nuna-subid.png") });
  report.steps.push({ step: "nuna-subid-hud", shot: "v363-live-02-nuna-subid.png", hud, probe: p2 });

  /* ③ 검색 '누나' · 'nuna' 도 같은 4종인지 라이브 확인(캡처 없음) */
  await go("누나");
  const p3 = await probe();
  report.steps.push({ step: "search-누나", probe: p3 });
  await go("nuna");
  const p4 = await probe();
  report.steps.push({ step: "search-nuna", probe: p4 });

  report.url = BASE + "?car=sportage-nq5&q=" + encodeURIComponent("뉴나");
  await browser.close();
  fs.writeFileSync(path.join(OUT, "v363-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
