#!/usr/bin/env node
/**
 * v3.67 라이브 검증 — 실사용 한 줄 요약(공개 후기 검증 20종) · 리콜 뉴스 확인 ↗ (전 67종)
 *   ① 부가부 폭스 5 카드: 실사용 한 줄 요약 박스 + 당근 시세 + 리콜 뉴스 확인 알약이 나란히
 *   ② 요약 없는 모델(에그3) 카드: 박스 숨김 + 당근·리콜 뉴스 알약만 깔끔히
 * 를 390×844 라이브 화면으로 캡처·계측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v367.js [baseUrl]
 *   → browser/v367-live-01-fox5-summary-recall.png · v367-live-02-unreviewed-clean.png · v367-live.json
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v367-live-" + Date.now())],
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
      const box = c.querySelector(".reviewbox");
      const dg = c.querySelector(".btn--daangn");
      const rc = c.querySelector(".btn--recall");
      const sp = c.querySelector(".specs");
      const act = c.querySelector(".stroller__actions");
      const alt = c.querySelector(".stroller__alt");
      const r = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const dgR = r(dg), rcR = r(rc);
      return {
        id: c.dataset.id,
        brand: (c.querySelector(".stroller__brand") || {}).textContent || "",
        name: (c.querySelector(".stroller__name") || {}).textContent || "",
        verdict: (c.querySelector(".verdict") || {}).textContent || "",
        hasReviewBox: !!box,
        reviewText: box ? box.textContent.replace(/\s+/g, " ").trim() : null,
        reviewRect: r(box),
        specsNextIsReview: !!(box && sp && sp.nextElementSibling === box),
        reviewNextIsActions: !!(box && act && box.nextElementSibling === act),
        specsNextIsActions: !!(sp && !box && sp.nextElementSibling === act),
        altNextOfActions: !!(act && alt && act.nextElementSibling === alt),
        daangnText: dg ? dg.textContent.replace(/\s+/g, " ").trim() : null,
        daangnHref: dg ? dg.getAttribute("href") : null,
        recallText: rc ? rc.textContent.replace(/\s+/g, " ").trim() : null,
        recallHref: rc ? rc.getAttribute("href") : null,
        recallTarget: rc ? rc.getAttribute("target") : null,
        recallRel: rc ? rc.getAttribute("rel") : null,
        recallDataVerdict: rc ? rc.dataset.verdict : null,
        daangnRect: dgR,
        recallRect: rcR,
        pillsSideBySide: !!(dgR && rcR && Math.abs(dgR.top - rcR.top) <= 2 && rcR.left >= dgR.right - 1),
        pillsSameRowWrapOk: !!(dgR && rcR && rcR.right <= Math.round(window.innerWidth)),
        altRect: r(alt)
      };
    });
    const wrongVer = Array.from(document.scripts).map((s) => s.getAttribute("src") || "").filter((s) => /(app|data)\.js/.test(s));
    const cssHref = (document.querySelector('link[rel="stylesheet"]') || {}).getAttribute ? document.querySelector('link[rel="stylesheet"]').getAttribute("href") : null;
    return {
      url: location.href,
      appSrc: wrongVer,
      cssHref,
      cardCount: cards.length,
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

  /* ① 부가부 폭스 5 — 실사용 한 줄 요약 + 당근 + 리콜 뉴스 알약 */
  await page.goto(BASE + "?car=sportage-nq5&q=" + encodeURIComponent("부가부 폭스"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await wait(1800);
  await focusCard('.stroller[data-id="bugaboo-fox5"] .reviewbox');
  const p1 = await probe();
  const shot1 = "v367-live-01-fox5-summary-recall.png";
  await page.screenshot({ path: path.join(OUT, shot1) });
  report.steps.push({ step: "fox5-summary-recall", shot: shot1, probe: p1 });

  /* ② 요약 없는 모델(에그3) — 박스 숨김 + 당근·리콜 뉴스 알약만 */
  await page.goto(BASE + "?car=sportage-nq5&q=" + encodeURIComponent("에그3"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await wait(1800);
  await focusCard('.stroller[data-id="egg3"] .stroller__alt');
  const p2 = await probe();
  const shot2 = "v367-live-02-unreviewed-clean.png";
  await page.screenshot({ path: path.join(OUT, shot2) });
  report.steps.push({ step: "unreviewed-clean", shot: shot2, probe: p2 });

  /* ③ 리콜 뉴스 URL 1건 HTTP 상태 (실제 첫 카드 href 로 이동해 확인) */
  const recallHref = p1.cards[0] ? p1.cards[0].recallHref : null;
  let recallHttp = null;
  if (recallHref) {
    try {
      const resp = await page.goto(recallHref, { waitUntil: "domcontentloaded", timeout: 60000 });
      await wait(800);
      recallHttp = { href: recallHref, status: resp ? resp.status() : null, finalUrl: page.url(), title: await page.title() };
    } catch (e) {
      recallHttp = { href: recallHref, error: String(e && e.message || e) };
    }
  }
  report.recallHttp = recallHttp;

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v367-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
