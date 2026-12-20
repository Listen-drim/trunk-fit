#!/usr/bin/env node
/**
 * v3.60 라이브 검증 — 라이브 페이지(390×844)에서 세단 개구부(openingW·openingH) 안내와
 * '개구부 통과 주의' 경고가 실제 화면에 뜨는지 캡처·계측한다.
 * 사용: node tools/shot-live-v360.js [baseUrl]
 *   → browser/v360-live-01-g60-opening.png · 02-g60-warnbox.png · 03-dn8-opening.png · 04-g70-warnbox.png · v360-live.json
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

const CASES = [
  { car: "bmw-5-g60", stroller: "bugaboo-fox5", note: "개구부 42.5cm", closeup: "v360-live-02-g60-warnbox.png" },
  { car: "sonata-dn8", stroller: "stokke-xploryx", note: "개구부 45cm", closeup: null },
  { car: "g70", stroller: "tavo-traveler-s4", note: "개구부 38cm", closeup: "v360-live-04-g70-warnbox.png" }
];
const TOP_SHOTS = ["v360-live-01-g60-opening.png", "v360-live-03-dn8-opening.png", "v360-live-05-g70-opening.png"];
/* v3.60 히어로 카드가 경고를 담은 차종만 클로즈업을 찍는다 — DN8은 상단 캡처 1장으로 충분 */
const CLOSEUP_NAMES = { "bmw-5-g60": "v360-live-02-g60-warnbox.png", "g70": "v360-live-04-g70-warnbox.png" };

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v360-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, errors, cases: [] };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".herofit .stroller") || document.querySelector(".stroller");
    const note = document.querySelector(".openingnote");
    const warn = hero ? hero.querySelector(".warnbox") : null;
    const info = document.querySelector("#car-info");
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      title: document.title,
      openingNote: note ? note.textContent.replace(/\s+/g, " ").trim() : null,
      heroId: hero ? hero.dataset.id : null,
      warnbox: warn ? warn.textContent.replace(/\s+/g, " ").trim() : null,
      carInfo: info ? info.textContent.replace(/\s+/g, " ").trim().slice(0, 200) : null,
      infoPill: (document.querySelector("#car-info .info__title .pill") || {}).textContent || null,
      broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });

  const placeTop = () => page.evaluate(() => {
    const bar = document.querySelector("#summaryBar");
    const ctrl = document.querySelector("#ctrlbar");
    if (!bar) return;
    const ctrlBottom = ctrl ? Math.max(0, ctrl.getBoundingClientRect().bottom) : 0;
    const y = bar.getBoundingClientRect().top + window.scrollY - ctrlBottom - 6;
    window.scrollTo(0, Math.max(0, y));
  });

  let topIdx = 0;
  for (const c of CASES) {
    const url = BASE + "?car=" + c.car + "&stroller=" + c.stroller;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await wait(1800);
    await placeTop();
    await wait(300);
    const topName = TOP_SHOTS[topIdx++];
    await page.screenshot({ path: path.join(OUT, topName) });
    const p = await probe();
    report.cases.push({ car: c.car, stroller: c.stroller, url: url, topShot: topName, top: p });

    if (CLOSEUP_NAMES[c.car]) {
      await page.evaluate(() => {
        const w = document.querySelector(".herofit .stroller .warnbox") || document.querySelector(".stroller .warnbox");
        if (w) w.scrollIntoView({ block: "center" });
      });
      await wait(400);
      await page.screenshot({ path: path.join(OUT, CLOSEUP_NAMES[c.car]) });
      report.cases[report.cases.length - 1].warnShot = CLOSEUP_NAMES[c.car];
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v360-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
