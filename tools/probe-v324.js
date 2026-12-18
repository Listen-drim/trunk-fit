#!/usr/bin/env node
/** v3.24 레이아웃 계측 — 390×844. 상단 고정 영역·카드 높이·스펙/배지/푸터 크기 */
const path = require("path");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");
const os = require("os");
const ROOT = path.resolve(__dirname, "..");
const URL0 = process.argv[2] || "file://" + path.join(ROOT, "index.html");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(os.tmpdir(), "trunkfit-probe-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL0.replace(/\?.*$/, "") + "?car=carnival-ka4", { waitUntil: "load" });
  await wait(900);
  await page.evaluate(() => {
    const s = document.getElementById("stroller-search");
    s.value = "오이스터4";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(1200);

  const info = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top) };
    };
    const cs = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const s = getComputedStyle(el);
      return { position: s.position, padding: s.padding, gap: s.gap, minHeight: s.minHeight, font: s.fontSize };
    };
    const hero = document.querySelector(".stroller--hero");
    const specs = hero && hero.querySelector(".specs");
    return {
      topbar: r(".topbar"), topbarCss: cs(".topbar"),
      ctrlbar: r(".ctrlbar"), ctrlbarCss: cs(".ctrlbar"),
      ctrlCar: r(".ctrl--car"), ctrlCarCss: cs(".ctrl--car"),
      ctrlHalf: r(".ctrl--half"), ctrlHalfCss: cs(".ctrl--half"),
      seatquick: r(".seatquick"),
      diagHead: r(".stroller--hero .diag-panel__head"),
      tag: r(".stroller--hero .diag-panel__tag"),
      specs: r(".stroller--hero .specs"), specsText: specs && specs.textContent.replace(/\s+/g, " ").trim(),
      specSpans: specs ? Array.from(specs.children).map((c) => ({ t: c.textContent.replace(/\s+/g, " ").trim(), h: Math.round(c.getBoundingClientRect().height) })) : null,
      cbadge: r(".stroller--hero .cbadge"), cbadgeText: (hero && hero.querySelector(".cbadge") || {}).textContent,
      card: r(".stroller--hero"),
      footer: r(".footer"),
      viewport: { w: innerWidth, h: innerHeight },
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  console.log(JSON.stringify({ info, errors }, null, 2));
  await browser.close();
})();
