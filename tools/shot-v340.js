#!/usr/bin/env node
/**
 * v3.40 확인 — 390×844 로컬(또는 라이브) 스크린샷
 *  ① 스포티지 NQ5 + 절충형 유모차(누나 익싸 스위브) 세우기 → 넓은 정면 컷아웃(0.736) 확인
 *  ② 추가 짐 바텀시트 열린 화면 — 2줄 안내문·중복 라벨 없이 정리된 시트
 * 사용: node tools/shot-v340.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v340";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v340-profile")],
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

  /* ① 스포티지 NQ5 + 누나 익싸 스위브 세우기 — 뒤에서 보기 카드 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("익싸 스위브") + "&pose=upright");
  const info = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const img = hero ? hero.querySelector('[data-el="stroller-photo"]') : null;
    const box = hero ? hero.querySelector('[data-box="stroller"]') : null;
    const imgBox = img ? img.getBoundingClientRect() : null;
    const boxRect = box ? box.getBoundingClientRect() : null;
    const r = (n) => Math.round(n * 10) / 10;
    return {
      heroId: hero && hero.dataset.id,
      poseChip: document.querySelector(".posechip.is-active") ? document.querySelector(".posechip.is-active").textContent.trim() : null,
      photoHref: img ? (img.getAttribute("href") || img.getAttribute("xlink:href")) : null,
      cutout: img ? img.getAttribute("data-cutout") : null,
      type: img ? img.getAttribute("data-type") : null,
      imgBox: imgBox && { w: r(imgBox.width), h: r(imgBox.height) },
      box: boxRect && { w: r(boxRect.width), h: r(boxRect.height) }
    };
  });
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await wait(500);
  report.steps.ixxaUpright = info;
  await shot(TAG + "-01-sportage-ixxa-upright.png");

  /* ② 추가 짐 바텀시트 열린 화면 */
  await page.click("#ctrl-cargo");
  await wait(700);
  const sheet = await page.evaluate(() => {
    const s = document.getElementById("sheet-cargo");
    const panel = s ? s.querySelector(".sheet__panel") : null;
    const chips = document.getElementById("cargo-chips");
    const title = document.getElementById("cargo-title");
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height * 10) / 10 }; };
    return {
      hidden: s ? s.hidden : null,
      panel: panel ? r(panel) : null,
      hintCount: s ? s.querySelectorAll("p.hint, .hint--tight").length : null,
      cargoLabel: !!document.getElementById("cargo-label"),
      chipsLabelledBy: chips ? chips.getAttribute("aria-labelledby") : null,
      titleText: title ? title.textContent.trim() : null,
      chipCount: s ? s.querySelectorAll("#cargo-chips .cargo-chip").length : null,
      total: (document.getElementById("cargo-total") || {}).textContent
    };
  });
  report.steps.cargoSheet = sheet;
  await shot(TAG + "-02-cargo-sheet.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
