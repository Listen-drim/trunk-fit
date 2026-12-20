#!/usr/bin/env node
/**
 * v3.68 라이브 검증 — v3.67 요소(실사용 한 줄 요약 박스·리콜 뉴스 확인 알약) 제거 · 100% 실측 순도 복귀
 *   ① 스포티지 NQ5 + 부가부 폭스 5 카드: 요약 박스·리콜 알약이 사라지고
 *      `실구매가·후기 보기 (쿠팡 ↗)` + `당근 중고 시세 보기 ↗`만 깔끔히 남은 모습
 *   ② 페이지 전체 카드에 .reviewbox·.btn--recall 0건 · 당근 링크 100% 유지
 * 를 390×844 라이브 화면으로 캡처·계측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v368.js [baseUrl]
 *   → browser/v368-live-fox5-clean.png · v368-live.json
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v368-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, errors, steps: [] };

  const probe = () => page.evaluate(() => {
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) };
    };
    const cards = Array.from(document.querySelectorAll(".stroller")).map((c) => {
      const sp = c.querySelector(".specs");
      const act = c.querySelector(".stroller__actions");
      const alt = c.querySelector(".stroller__alt");
      const cp = c.querySelector(".btn--coupang");
      const dg = c.querySelector(".btn--daangn");
      const box = c.querySelector(".reviewbox");
      const rc = c.querySelector(".btn--recall");
      return {
        id: c.dataset.id,
        brand: (c.querySelector(".stroller__brand") || {}).textContent || "",
        name: (c.querySelector(".stroller__name") || {}).textContent || "",
        verdict: (c.querySelector(".verdict") || {}).textContent || "",
        hasReviewBox: !!box,
        hasRecallPill: !!rc,
        specsNextIsActions: !!(sp && act && sp.nextElementSibling === act),
        altNextOfActions: !!(act && alt && act.nextElementSibling === alt),
        altChildCount: alt ? alt.children.length : null,
        altChildClasses: alt ? Array.from(alt.children).map((e) => e.className) : [],
        coupangText: cp ? cp.textContent.replace(/\s+/g, " ").trim() : null,
        coupangHref: cp ? cp.getAttribute("href") : null,
        daangnText: dg ? dg.textContent.replace(/\s+/g, " ").trim() : null,
        daangnHref: dg ? dg.getAttribute("href") : null,
        coupangRect: r(cp),
        daangnRect: r(dg),
        altRect: r(alt)
      };
    });
    const scriptSrcs = Array.from(document.scripts).map((s) => s.getAttribute("src") || "").filter((s) => /(app|data)\.js/.test(s));
    const link = document.querySelector('link[rel="stylesheet"]');
    return {
      url: location.href,
      scriptSrcs,
      cssHref: link ? link.getAttribute("href") : null,
      cardCount: cards.length,
      reviewBoxCount: document.querySelectorAll(".reviewbox").length,
      recallPillCount: document.querySelectorAll(".btn--recall").length,
      reviewTextPresent: /실사용 한 줄 요약/.test(document.body.textContent || ""),
      recallTextPresent: /리콜 뉴스 확인/.test(document.body.textContent || ""),
      cards,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length
    };
  });

  const focusCard = async (sel) => {
    await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (el) el.scrollIntoView({ block: "center" });
    }, sel);
    await wait(450);
  };

  /* ① 스포티지 NQ5 + 부가부 폭스 5 — 요약 박스·리콜 알약 없음 · 쿠팡 + 당근만 */
  await page.goto(BASE + "?car=sportage-nq5&q=" + encodeURIComponent("부가부 폭스"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await wait(1800);
  await focusCard('.stroller[data-id="bugaboo-fox5"] .stroller__alt');
  const p1 = await probe();
  const shot1 = "v368-live-fox5-clean.png";
  await page.screenshot({ path: path.join(OUT, shot1) });
  report.steps.push({ step: "fox5-clean", shot: shot1, probe: p1 });

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v368-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
