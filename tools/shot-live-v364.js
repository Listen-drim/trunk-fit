#!/usr/bin/env node
/**
 * v3.64 라이브 검증 — 당근 중고 시세 보조 링크 · 검증·수익 기준 모달
 *   ① 유모차 카드: 쿠팡 메인 버튼 아래 작은 '당근 중고 시세 보기 ↗' 보조 링크
 *   ② 푸터 '검증·수익 기준' → 모달 열림(문구·제보 링크) · X/배경/ESC 닫힘 실측
 * 를 390×844 라이브 화면으로 캡처·계측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v364.js [baseUrl]
 *   → browser/v364-live-01-card-daangn.png · v364-live-02-how-modal.png · v364-live.json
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v364-live-" + Date.now())],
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
      const cp = c.querySelector(".btn--coupang");
      const dg = c.querySelector(".btn--daangn");
      const cpRect = cp ? cp.getBoundingClientRect() : null;
      const dgRect = dg ? dg.getBoundingClientRect() : null;
      return {
        id: c.dataset.id,
        brand: (c.querySelector(".stroller__brand") || {}).textContent || "",
        name: (c.querySelector(".stroller__name") || {}).textContent || "",
        verdict: (c.querySelector(".verdict") || {}).textContent || "",
        couponHref: cp ? cp.getAttribute("href") : null,
        couponSubId: cp ? (/[?&]subId=([^&"]+)/.exec(cp.getAttribute("href") || "") || [])[1] || null : null,
        couponRect: cpRect ? { top: Math.round(cpRect.top), height: Math.round(cpRect.height) } : null,
        daangnHref: dg ? dg.getAttribute("href") : null,
        daangnText: dg ? dg.textContent.replace(/\s+/g, " ").trim() : null,
        daangnTarget: dg ? dg.getAttribute("target") : null,
        daangnRel: dg ? dg.getAttribute("rel") : null,
        daangnVerdict: dg ? dg.dataset.verdict : null,
        daangnRect: dgRect ? { top: Math.round(dgRect.top), height: Math.round(dgRect.height) } : null,
        daangnBelowCoupon: !!(cpRect && dgRect && dgRect.top >= cpRect.bottom - 1),
        daangnSmaller: !!(cpRect && dgRect && dgRect.height < cpRect.height),
        altNext: !!(c.querySelector(".stroller__actions") &&
          c.querySelector(".stroller__actions").nextElementSibling === c.querySelector(".stroller__alt"))
      };
    });
    const promo = document.getElementById("promo-xmas");
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      url: location.href,
      cardCount: cards.length,
      cards,
      promoSubId: promo ? (/[?&]subId=([^&"]+)/.exec(promo.getAttribute("href") || "") || [])[1] || null : null,
      broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });

  const go = async (q) => {
    await page.goto(BASE + "?car=sportage-nq5&q=" + encodeURIComponent(q), { waitUntil: "domcontentloaded", timeout: 60000 });
    await wait(1800);
  };

  /* ① 검색 '뉴나' → 카드의 쿠팡 버튼 아래 당근 보조 링크가 보이는 화면 */
  await go("뉴나");
  await page.evaluate(() => {
    const a = document.querySelector(".stroller .stroller__actions");
    if (a) a.scrollIntoView({ block: "center" });
  });
  await wait(400);
  const p1 = await probe();
  await page.screenshot({ path: path.join(OUT, "v364-live-01-card-daangn.png") });
  report.steps.push({ step: "card-daangn", shot: "v364-live-01-card-daangn.png", probe: p1 });

  /* ② 푸터 '검증·수익 기준' 클릭 → 모달 열림 캡처 */
  await page.evaluate(() => {
    const o = document.getElementById("how-open");
    if (o) o.scrollIntoView({ block: "center" });
  });
  await wait(200);
  await page.click("#how-open");
  await wait(450);
  const modal1 = await page.evaluate(() => {
    const m = document.getElementById("how-modal");
    const cs = m ? getComputedStyle(m) : null;
    const card = m && m.querySelector(".howbox__card");
    return {
      hidden: m ? m.hidden : null,
      display: cs ? cs.display : null,
      bodyLocked: document.body.classList.contains("modal-open"),
      title: (document.getElementById("how-title") || {}).textContent || "",
      text: m ? m.textContent.replace(/\s+/g, " ").trim() : "",
      reportHref: (m && m.querySelector("a[href*='docs.google.com/forms']") || {}).getAttribute
        ? m.querySelector("a[href*='docs.google.com/forms']").getAttribute("href") : null,
      cardRect: card ? (() => { const r = card.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; })() : null,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });
  await page.screenshot({ path: path.join(OUT, "v364-live-02-how-modal.png") });
  report.steps.push({ step: "how-modal-open", shot: "v364-live-02-how-modal.png", modal: modal1 });

  /* ③ 닫기 3경로 실측 — X · 배경 · ESC */
  await page.click("#how-close");
  await wait(200);
  const closedByX = await page.evaluate(() => document.getElementById("how-modal").hidden &&
    !document.body.classList.contains("modal-open"));
  await page.click("#how-open");
  await wait(250);
  await page.evaluate(() => {
    const m = document.getElementById("how-modal");
    if (m) m.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await wait(200);
  const closedByBackdrop = await page.evaluate(() => document.getElementById("how-modal").hidden &&
    !document.body.classList.contains("modal-open"));
  await page.click("#how-open");
  await wait(250);
  await page.keyboard.press("Escape");
  await wait(200);
  const closedByEsc = await page.evaluate(() => document.getElementById("how-modal").hidden &&
    !document.body.classList.contains("modal-open"));
  report.steps.push({ step: "how-modal-close", closedByX, closedByBackdrop, closedByEsc });

  /* ④ 당근 검색 URL 1건 HTTP 상태 확인(리다이렉트 포함) */
  const sampleHref = p1.cards[0] ? p1.cards[0].daangnHref : null;
  let daangnHttp = null;
  if (sampleHref) {
    try {
      const res = await fetch(sampleHref, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0" } });
      daangnHttp = { href: sampleHref, status: res.status, finalUrl: res.url };
    } catch (e) {
      daangnHttp = { href: sampleHref, error: String(e && e.message || e) };
    }
  }
  report.daangnHttp = daangnHttp;
  report.url = BASE + "?car=sportage-nq5&q=" + encodeURIComponent("뉴나");

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v364-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
