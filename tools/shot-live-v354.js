#!/usr/bin/env node
/**
 * v3.54 라이브 검증 — 라이브 페이지(390×844)에서 추가 짐 5종 × 뒤/위 × 0°/90° 를 캡처하고
 * 깨진 이미지·가로 넘침·페이지 에러·실제 컷 href 를 계측한다.
 * 사용: node tools/shot-live-v354.js [baseUrl] [prefix]
 *   → browser/<prefix>-<cargo>-<view>-<rot>.png (히어로 카드 도면 패널) · browser/<prefix>.json
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const BASE = (process.argv[2] || "https://listen-drim.github.io/trunk-fit/").replace(/\?.*$/, "");
const PREFIX = process.argv[3] || "v354-live";
const OUT = path.join(ROOT, "browser");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CARGOES = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
const CAR = "sportage-nq5";

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v354-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, car: CAR, errors, rows: [] };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".herofit .stroller");
    if (!hero) return { hero: false };
    const activeView = hero.querySelector(".diag-slides") ? hero.querySelector(".diag-slides").getAttribute("data-view") : null;
    const panel = activeView === "top" ? hero.querySelector(".diag-panel__plan") : hero.querySelector(".diag-panel__rear");
    const svg = panel ? panel.querySelector("svg.diag") : null;
    const imgs = svg ? Array.from(svg.querySelectorAll("image")).map((im) => ({
      el: im.getAttribute("data-el"), href: im.getAttribute("href"), cut: im.getAttribute("data-cut"),
      rot: im.parentElement && im.parentElement.getAttribute("data-rot90")
    })) : [];
    const slidesEl = hero.querySelector(".diag-slides");
    const allImgs = Array.from(document.images);
    return {
      hero: true, view: activeView, scrollLeft: slidesEl ? Math.round(slidesEl.scrollLeft) : null, imgs,
      broken: allImgs.filter((im) => !im.complete || im.naturalWidth === 0).map((im) => im.currentSrc || im.src),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      version: Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0]
    };
  });

  for (const cargo of CARGOES) {
    const url = BASE + "?car=" + CAR + "&stroller=bugaboo-fox5&cargo=" + cargo;
    for (const view of ["rear", "top"]) {
      for (const rot of [false, true]) {
        /* 조합마다 새로 열어 이전 조작(탭·90° 토글)의 재렌더가 상태를 되돌리지 않게 한다 */
        await page.goto(url, { waitUntil: "load" });
        await wait(800);
        await page.evaluate(() => {
          const hero = document.querySelector(".herofit");
          if (hero) hero.scrollIntoView({ block: "start" });
        });
        await wait(250);
        if (view === "top") {
          await page.evaluate(() => {
            const b = document.querySelector('.herofit .stroller .diag-tab[data-view="top"]');
            if (b) b.click();
          });
          await wait(1100);
        }
        if (rot) {
          await page.evaluate(() => { const b = document.querySelector(".herofit .stroller .posechip--rot"); if (b) b.click(); });
          await wait(1700);
        }
        const p = await probe();
        /* element.screenshot 은 스크롤을 되돌려 '뒤에서 보기'가 찍히므로,
           지금 보이는 화면에서 도면 패널 영역만 clip 으로 잘라 찍는다(스크롤 그대로) */
        /* page.screenshot(clip) 은 화면 밖 캡처 경로로 들어가며 카드 캐러셀 스크롤을 되돌린다.
           그래서 지금 보이는 뷰포트 전체를 찍고, 패널 영역은 따로 재서 tools/crop-v354-live.py 가 자른다 */
        const rect = await page.evaluate(() => {
          const el = document.querySelector(".herofit .stroller .diag-panel");
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        });
        const slNow = await page.evaluate(() => {
          const sl = document.querySelector(".herofit .stroller .diag-slides");
          return sl ? Math.round(sl.scrollLeft) : null;
        });
        const outName = PREFIX + "-" + cargo + "-" + view + "-" + (rot ? "90" : "0") + ".png";
        if (rect && rect.width > 10 && rect.height > 10) {
          await page.screenshot({ path: path.join(OUT, outName.replace(/\.png$/, "-vp.png")) });
        }
        report.rows.push({ cargo, view, rot, outName, rect, scrollLeftBeforeShot: slNow, ...p });
      }
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, PREFIX + ".json"), JSON.stringify(report, null, 1));
  const bad = report.rows.filter((r) => !r.hero || r.broken.length || r.overflow > 0 || !r.imgs.length);
  console.log(JSON.stringify({ rows: report.rows.length, errors: errors.length, bad: bad.length,
    worstOverflow: Math.max(...report.rows.map((r) => r.overflow || 0)), version: report.rows[0].version,
    brokenTotal: report.rows.reduce((n, r) => n + (r.broken ? r.broken.length : 0), 0) }, null, 1));
  report.rows.forEach((r) => {
    const c = (r.imgs || []).filter((i) => i.el === "carrier" || i.el === "cargo-photo");
    console.log([r.cargo, r.view, r.rot ? "90" : "0", c.map((i) => i.cut + ":" + (i.href || "").split("/").pop() + (i.rot === "1" ? "+rot" : "")).join(",")].join(" | "));
  });
})().catch((e) => { console.error(e); process.exit(1); });
