#!/usr/bin/env node
/**
 * v3.62 라이브 검증 — 아반떼 (AD) + 상단 '빠듯' 알약 필터 ON 상태에서
 * 보고 있는 카드의 자세(자동 → 세우기 → 눕히기)를 바꿔도
 *   ① 상단 여유·빠듯·불가 숫자 불변
 *   ② 보고 있던 유모차 카드(익스플로리 X)가 필터에서 사라지거나 다른 유모차로 바뀌지 않음
 *   ③ 그 카드의 배지·여유 수치·도면은 실제로 바뀜
 * 를 390×844 라이브 화면으로 캡처·계측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v362.js [baseUrl]
 *   → browser/v362-live-01-tight-auto.png · 02-tight-upright.png · 03-tight-flat.png · v362-live.json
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v362-live-" + Date.now())],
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
      const plan = c.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
      const sum = c.querySelector(".dsum");
      const active = c.querySelector(".posechip.is-active[data-pose]");
      return {
        id: c.dataset.id,
        name: (c.querySelector(".stroller__name") || {}).textContent || "",
        cls: c.className,
        verdict: (c.querySelector(".verdict") || {}).textContent || "",
        dsum: sum ? sum.textContent.replace(/\s+/g, " ").trim() : null,
        dsumKind: sum ? sum.getAttribute("data-sum") : null,
        stance: plan ? plan.getAttribute("data-stance") : null,
        rotated: plan ? plan.getAttribute("data-rotated") : null,
        cutout: plan ? plan.getAttribute("data-cutout") : null,
        poseActive: active ? active.getAttribute("data-pose") : null,
        rotActive: !!c.querySelector(".posechip--rot.is-active")
      };
    });
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      title: document.title,
      pills: Array.from(document.querySelectorAll("#summaryBar .vpill")).map((b) =>
        b.getAttribute("data-verdict") + ":" + ((b.querySelector("b") || {}).textContent || "") +
        (b.classList.contains("is-on") ? " (on)" : "")).join(" · "),
      resultSub: (document.getElementById("result-sub") || {}).textContent || "",
      tightOn: !!document.querySelector('.vpill[data-verdict="tight"].is-on'),
      cards,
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

  const clickCard = (sel) => page.evaluate((s) => {
    const card = document.querySelector(".stroller");
    const btn = card && card.querySelector(s);
    if (btn) btn.click();
  }, sel);

  const url = BASE + "?car=avante-ad";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await wait(1800);

  /* 빠듯 알약 필터 ON */
  await page.click('.vpill[data-verdict="tight"]');
  await wait(500);
  await placeTop();
  await wait(300);
  const p1 = await probe();
  await page.screenshot({ path: path.join(OUT, "v362-live-01-tight-auto.png") });
  report.steps.push({ step: "tight-auto", shot: "v362-live-01-tight-auto.png", probe: p1 });

  /* 같은 카드에서 세우기 — 토스트가 사라진 뒤 도면이 가리지 않게 캡처 */
  await clickCard('[data-pose="upright"]');
  await page.waitForFunction(() => { const t = document.getElementById("toast"); return !t || t.hidden; }, { timeout: 5000 });
  await wait(200);
  await placeTop();
  await wait(300);
  const p2 = await probe();
  await page.screenshot({ path: path.join(OUT, "v362-live-02-tight-upright.png") });
  report.steps.push({ step: "tight-upright", shot: "v362-live-02-tight-upright.png", probe: p2 });

  /* 같은 카드에서 눕히기 — 토스트가 사라진 뒤 캡처 */
  await clickCard('[data-pose="flat"]');
  await page.waitForFunction(() => { const t = document.getElementById("toast"); return !t || t.hidden; }, { timeout: 5000 });
  await wait(200);
  await placeTop();
  await wait(300);
  const p3 = await probe();
  await page.screenshot({ path: path.join(OUT, "v362-live-03-tight-flat.png") });
  report.steps.push({ step: "tight-flat", shot: "v362-live-03-tight-flat.png", probe: p3 });

  report.url = url;
  await browser.close();
  fs.writeFileSync(path.join(OUT, "v362-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
