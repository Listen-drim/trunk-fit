#!/usr/bin/env node
/**
 * v3.61 라이브 검증 — 라이브 페이지(390×844)에서 세단 적재 턱 단차(sillStep) 안내 한 줄이
 * 실제 화면에 한 줄로 깔끔하게 뜨는지 캡처·계측한다.
 * 사용: node tools/shot-live-v361.js [baseUrl]
 *   → browser/v361-live-01-g60-top.png · 02-g60-warnbox-sill.png · 03-g80-top-sill.png · 04-w206-top-sill.png · v361-live.json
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
  { car: "bmw-5-g60", stroller: "bugaboo-fox5", top: "v361-live-01-g60-top.png", warn: "v361-live-02-g60-warnbox-sill.png" },
  { car: "g80", stroller: "", top: "v361-live-03-g80-top-sill.png", warn: null },
  { car: "benz-c-w206", stroller: "", top: "v361-live-04-w206-top-sill.png", warn: null }
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v361-live-" + Date.now())],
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
    const sill = warn ? warn.querySelector(".warnbox__sill") : null;
    const lines = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      return Math.round(el.getBoundingClientRect().height / lh);
    };
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      title: document.title,
      openingNote: note ? note.textContent.replace(/\s+/g, " ").trim() : null,
      openingNoteLines: lines(note),
      openingNoteClass: note ? note.className : null,
      heroId: hero ? hero.dataset.id : null,
      warnbox: warn ? warn.textContent.replace(/\s+/g, " ").trim() : null,
      sillNote: sill ? sill.textContent.replace(/\s+/g, " ").trim() : null,
      sillNoteLines: lines(sill),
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

  for (const c of CASES) {
    const url = BASE + "?car=" + c.car + (c.stroller ? "&stroller=" + c.stroller : "");
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await wait(1800);
    await placeTop();
    await wait(300);
    await page.screenshot({ path: path.join(OUT, c.top) });
    const p = await probe();
    const entry = { car: c.car, stroller: c.stroller || null, url: url, topShot: c.top, top: p };
    report.cases.push(entry);

    if (c.warn) {
      await page.evaluate(() => {
        const w = document.querySelector(".herofit .stroller .warnbox") || document.querySelector(".stroller .warnbox");
        if (w) w.scrollIntoView({ block: "center" });
      });
      await wait(400);
      await page.screenshot({ path: path.join(OUT, c.warn) });
      entry.warnShot = c.warn;
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v361-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
