#!/usr/bin/env node
/**
 * v3.39 확인 — 390×844 로컬(또는 라이브) 스크린샷
 *  스포티지 NQ5 + 휴대용 유모차(요요3) 세우기 → 교체된 넓은 정면 컷아웃 확인
 * 사용: node tools/shot-v339.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v339";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v339-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], steps: {} };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1400);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(150);
  };

  /* ① 스포티지 NQ5 + 요요3 세우기 — 뒤에서 보기 카드 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("요요3") + "&pose=upright");
  const info = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const img = hero ? hero.querySelector('[data-el="stroller-photo"]') : null;
    const box = hero ? hero.querySelector('[data-box="stroller"]') : null;
    const imgBox = img ? img.getBoundingClientRect() : null;
    const boxRect = box ? box.getBoundingClientRect() : null;
    return {
      heroId: hero && hero.dataset.id,
      poseChip: document.querySelector(".posechip.is-active") ? document.querySelector(".posechip.is-active").textContent.trim() : null,
      photoHref: img ? (img.getAttribute("href") || img.getAttribute("xlink:href")) : null,
      cutout: img ? img.getAttribute("data-cutout") : null,
      type: img ? img.getAttribute("data-type") : null,
      imgBox: imgBox && { w: Math.round(imgBox.width * 10) / 10, h: Math.round(imgBox.height * 10) / 10 },
      box: boxRect && { w: Math.round(boxRect.width * 10) / 10, h: Math.round(boxRect.height * 10) / 10 },
      verdict: (document.querySelector(".verdict, .result-summary, .summary") || {}).textContent
        ? document.querySelector(".verdict, .result-summary, .summary").textContent.replace(/\s+/g, " ").trim().slice(0, 120) : null
    };
  });
  /* 이미지 로드 확인 */
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await wait(400);
  report.steps.yoyo3Upright = info;
  await shot(TAG + "-01-sportage-yoyo3-upright.png");

  /* ② 스포티지 NQ5 + 버터플라이2 세우기 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("버터플라이2") + "&pose=upright");
  const info2 = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const img = hero ? hero.querySelector('[data-el="stroller-photo"]') : null;
    return {
      heroId: hero && hero.dataset.id,
      photoHref: img ? (img.getAttribute("href") || img.getAttribute("xlink:href")) : null,
      cutout: img ? img.getAttribute("data-cutout") : null
    };
  });
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await wait(400);
  report.steps.butterfly2Upright = info2;
  await shot(TAG + "-02-sportage-butterfly2-upright.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
