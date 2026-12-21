#!/usr/bin/env node
/**
 * v3.71 라이브 검증 — 인기 15차종 SEO 가이드 페이지
 *   /guide/ (허브 · 15개 카드) → browser/v371-live-01-guide-index-15.png
 *   /guide/model-y.html (신규 차종 상세) → browser/v371-live-02-guide-sample.png
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules CHROME_TMP=/workspace/.tmpchrom node tools/shot-live-v371.js [baseUrl]
 *   → browser/v371-live.json 에 HTTP 상태·title·canonical·h1·카드/CTA·가로 넘침·깨진 이미지·에러 기록
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const BASE = (process.argv[2] || "https://listen-drim.github.io/trunk-fit/").replace(/\/?$/, "/");
const OUT = path.join(ROOT, "browser");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v371-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, errors, steps: [] };

  const probe = () => page.evaluate(() => ({
    url: location.href,
    title: document.title,
    canonical: (document.querySelector('link[rel="canonical"]') || {}).href || null,
    description: (document.querySelector('meta[name="description"]') || {}).content || null,
    h1: (document.querySelector("h1") || {}).textContent || null,
    ga: Array.from(document.scripts).some((s) => /googletagmanager\.com\/gtag\/js\?id=G-80RTWSRES4/.test(s.src)) ||
      !!document.querySelector('script[src*="G-80RTWSRES4"]'),
    gaInline: Array.from(document.scripts).some((s) => !s.src && /G-80RTWSRES4/.test(s.textContent || "")),
    jsonLd: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => {
      try { return JSON.parse(s.textContent)["@type"]; } catch (e) { return "parse-error"; }
    }),
    cards: Array.from(document.querySelectorAll(".gcard")).map((c) => ({
      car: c.dataset.car, href: c.getAttribute("href"),
      chips: Array.from(c.querySelectorAll(".pill")).map((p) => p.textContent.trim())
    })),
    summary: (() => { const p = document.querySelector("p.lead[data-total]"); return p ? { total: p.dataset.total, roomy: p.dataset.roomy, tight: p.dataset.tight, no: p.dataset.no } : null; })(),
    typeRows: Array.from(document.querySelectorAll("tr[data-type]")).map((r) => [r.dataset.type, r.dataset.total, r.dataset.roomy, r.dataset.tight, r.dataset.no]),
    faqCount: document.querySelectorAll(".qa").length,
    ctaHref: (document.querySelector("a.cta") || {}).getAttribute ? document.querySelector("a.cta").getAttribute("href") : null,
    ctaText: (document.querySelector("a.cta") || {}).textContent || null,
    dims: Array.from(document.querySelectorAll(".dim b")).map((b) => b.textContent),
    broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    height: document.documentElement.scrollHeight
  }));

  async function capture(step, rel, shot) {
    const url = BASE + rel;
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    const status = resp ? resp.status() : null;
    await wait(1200);
    const p = await probe();
    p.httpStatus = status;
    await page.screenshot({ path: path.join(OUT, shot) });
    report.steps.push({ step, url, shot, probe: p });
    return p;
  }

  await capture("guide-index-15", "guide/", "v371-live-01-guide-index-15.png");
  await capture("guide-model-y", "guide/model-y.html", "v371-live-02-guide-sample.png");

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v371-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
