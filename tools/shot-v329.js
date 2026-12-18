#!/usr/bin/env node
/**
 * v3.29 확인 — 390×844 로컬
 * SUV·해치백·왜건 12종의 `h` 가 '적재 커버 아래' 값에서 '천장/개구부 실측' 값으로 바뀐 뒤
 * 화면에 뜨는 트렁크 치수·유모차 판정을 그대로 읽어 기록한다.
 *   ① 싼타페 DM  41   → 74.3   (오이스터4 세우기 70cm 가 이제 들어가는지)
 *   ② 투싼 ix    43   → 74.5
 *   ③ 스포티지 R 52   → 68.1
 *   ④ 티구안 2세대 47 → 76
 *   ⑤ Q2         42   → 75
 *   ⑥ CR-V 4세대 54   → 83.8
 * 사용: node tools/shot-v329.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v329";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CASES = [
  { key: "santafe-dm", car: "hyundai-santafe-dm", before: 41, after: "74.3" },
  { key: "ix35", car: "hyundai-ix35", before: 43, after: "74.5" },
  { key: "sportage-sl", car: "kia-sportage-sl", before: 52, after: "68.1" },
  { key: "tiguan-mk2", car: "vw-tiguan-mk2", before: 47, after: "76" },
  { key: "q2", car: "audi-q2", before: 42, after: "75" },
  { key: "crv-4", car: "honda-crv-4", before: 54, after: "83.8" }
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v329-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], cases: {} };

  const readScreen = () => page.evaluate(() => {
    const txt = (sel) => { const el = document.querySelector(sel); return el ? el.textContent.trim().replace(/\s+/g, " ") : null; };
    const dims = [...document.querySelectorAll("#car-info .info__dims b")].map((e) => e.textContent.trim()).join("/");
    const bar = [...document.querySelectorAll("#ctrl-car-dims, .ctrlbar__dims")].map((e) => e.textContent.trim().replace(/\s+/g, " ")).join(" | ");
    const hero = document.querySelector(".stroller--hero");
    const cards = [...document.querySelectorAll(".card")].slice(0, 3).map((c) => {
      const name = (c.querySelector(".card__title, h3") || {}).textContent || "";
      const flag = (c.querySelector(".flag__text") || {}).textContent || "";
      return { name: name.trim().replace(/\s+/g, " "), flag: flag.trim() };
    });
    return {
      carInfoTitle: txt("#car-info .info__title"),
      dims, bar, cards,
      heroNo: !!hero && hero.classList.contains("stroller--no"),
      url: decodeURIComponent(location.search || "")
    };
  });

  for (const c of CASES) {
    await page.goto(URL0.replace(/\?.*$/, "") + "?car=" + c.car, { waitUntil: "load" });
    await wait(900);
    const info = await readScreen();
    report.cases[c.key] = { car: c.car, before: c.before, expectAfter: c.after, ...info };
    const p = path.join(OUT, `${TAG}-${c.key}.png`);
    await page.screenshot({ path: p });
    report.shots.push(p);
  }

  /* 화면에 보이는 높이가 data.js 값과 같은지, 41cm 같은 '커버 아래' 값이 남아 있지 않은지 */
  const trail = await page.evaluate(() => {
    const bad = [];
    (window.STF_DATA && window.STF_DATA.cars || []).forEach((c) => {
      if (/세단/.test(c.segment)) return;
      if (c.h < 65) bad.push(c.id + ":" + c.h);
    });
    return { under65: bad };
  });
  report.dataTrail = trail;
  report.errors = errors;
  fs.writeFileSync(path.join(OUT, `${TAG}-report.json`), JSON.stringify(report, null, 2));
  await browser.close();
  console.log(JSON.stringify(report, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
