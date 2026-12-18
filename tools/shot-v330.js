#!/usr/bin/env node
/**
 * v3.30 확인 — 390×844 로컬(또는 라이브)
 * 차량·추가 짐을 바꾸면 자세(auto)·90° 회전(false)이 자동 초기화되는지 실제 화면에서 확인한다.
 *   ① 카니발 + 오이스터4에서 세우기 + 90° 회전 → 차량을 아반떼(CN7)로 변경
 *      → 자세 자동·회전 해제, 여유 판정 복귀, 안내 토스트
 *   ② 아반떼에서 다시 세우기 + 회전 → 추가 짐을 24인치로 변경
 *      → 자세 자동·회전 해제, 여유 판정 복귀
 *   ③ 위에서 보기 탭을 켠 뒤 차량 변경 → 보기 탭 유지·자세 자동
 * 사용: node tools/shot-v330.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v330";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v330-profile")],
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

  const readScreen = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero");
    const poseEl = hero && hero.querySelector(".posechip.is-active[data-pose]");
    const rotEl = hero && hero.querySelector(".posechip--rot.is-active");
    const tabEl = hero && hero.querySelector(".diag-tab.is-active[data-view]");
    const sumEl = hero && hero.querySelector(".dsum");
    const toast = document.getElementById("toast");
    return {
      heroId: hero ? hero.dataset.id : null,
      heroNo: !!hero && hero.classList.contains("stroller--no"),
      pose: poseEl ? poseEl.getAttribute("data-pose") : null,
      rotated: !!rotEl,
      view: tabEl ? tabEl.getAttribute("data-view") : null,
      verdict: sumEl ? sumEl.getAttribute("data-sum") : null,
      verdictText: sumEl ? sumEl.textContent.replace(/\s+/g, " ").trim() : null,
      carValue: (document.getElementById("ctrl-car-value") || {}).textContent || "",
      cargoValue: (document.getElementById("ctrl-cargo-value") || {}).textContent || "",
      toast: toast ? toast.textContent : "",
      url: decodeURIComponent(location.search || "")
    };
  });

  /* ① 카니발 + 오이스터4 → 세우기 + 90° 회전 */
  await page.goto(base + "?car=carnival-ka4&q=" + encodeURIComponent("오이스터4"), { waitUntil: "load" });
  await wait(900);
  report.steps.start = await readScreen();

  await page.click('.stroller--hero [data-pose="upright"]');
  await wait(250);
  await page.click('.stroller--hero [data-rot="1"]');
  await wait(350);
  report.steps.carnivalUprightRot = await readScreen();
  await shot(TAG + "-01-carnival-upright-rot.png");

  /* 차량을 아반떼(CN7)로 변경 */
  await page.click("#ctrl-car");
  await wait(350);
  await page.click('#car-list [data-car-id="avante"]');
  await wait(450);
  report.steps.avanteAfter = await readScreen();
  await shot(TAG + "-02-avante-auto.png");

  /* ② 아반떼에서 다시 세우기 + 회전 → 추가 짐 24인치 */
  await page.click('.stroller--hero [data-pose="upright"]');
  await wait(200);
  await page.click('.stroller--hero [data-rot="1"]');
  await wait(350);
  report.steps.avanteUprightRot = await readScreen();

  await page.click("#ctrl-cargo");
  await wait(350);
  await page.click('#cargo-chips .cargo-chip[data-cargo-id="carry24"]');
  await wait(450);
  report.steps.avanteCarry24After = await readScreen();
  await shot(TAG + "-03-avante-carry24-auto.png");

  /* ③ 위에서 보기 탭을 켜고 차량을 다시 카니발로 바꿔도 탭 유지 */
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(250);
  await page.click('.stroller--hero [data-pose="upright"]');
  await wait(200);
  await page.click('.stroller--hero [data-rot="1"]');
  await wait(300);
  await page.click("#ctrl-car");
  await wait(350);
  await page.click('#car-list [data-car-id="carnival-ka4"]');
  await wait(450);
  report.steps.carnivalTopAfter = await readScreen();
  await shot(TAG + "-04-carnival-top-auto.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(22), "car=" + s.carValue.trim(), "| cargo=" + s.cargoValue.trim(),
      "| hero=" + s.heroId, "no=" + s.heroNo, "pose=" + s.pose, "rot=" + s.rotated, "view=" + s.view, "verdict=" + s.verdict,
      "| toast=" + s.toast.slice(0, 40));
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
