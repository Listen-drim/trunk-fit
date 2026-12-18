#!/usr/bin/env node
/**
 * v3.25 확인 — 390×844
 * ① 유모차 시트에서 '줄즈에어2'(띄어쓰기 없이) → 매칭 목록 1줄
 * ② '오이스터' → 목록 3줄(브랜드·모델·유형·치수)
 * ③ 목록 한 줄 탭 → 그 유모차 결과 + 시트 즉시 닫힘
 * ④ 유형 필터(디럭스) + '요요' → 필터 때문에 가려짐 → '필터 풀고 찾기'
 * ⑤ 필터를 풀어도 0건 → '유모차 제보하기'
 * ⑥ 유모차를 바꾸면 자세 자동(최적)·회전 해제
 * 사용: node tools/shot-v325.js [outDir] [url]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v325-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, shots: [], probes: {} };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };
  const typeQuery = async (v) => {
    await page.evaluate((val) => {
      const s = document.getElementById("stroller-search");
      s.value = val;
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }, v);
    await wait(700);
  };
  const sheetState = () => page.evaluate(() => ({
    sheet: !document.getElementById("sheet-filter").hidden,
    list: !document.getElementById("stroller-list").hidden,
    rows: Array.from(document.querySelectorAll("#stroller-list [data-stroller-id]")).map((r) => ({
      id: r.getAttribute("data-stroller-id"),
      text: r.textContent.replace(/\s+/g, " ").trim(),
      blocked: r.classList.contains("is-blocked"),
      h: Math.round(r.getBoundingClientRect().height)
    })),
    hint: !document.getElementById("stroller-filter-hint").hidden
      ? document.getElementById("stroller-filter-hint-text").textContent : "",
    report: !document.getElementById("stroller-report").hidden
      ? document.getElementById("stroller-report-link").getAttribute("href") : "",
    pose: (() => { const b = document.querySelector(".stroller .posechip.is-active[data-pose]"); return b && b.getAttribute("data-pose"); })(),
    rot: !!document.querySelector(".stroller .posechip--rot.is-active"),
    url: decodeURIComponent(location.search || "")
  }));

  /* 준비: 카니발 + 세우기·회전으로 두고 시작 */
  await page.goto(base + "?car=carnival-ka4", { waitUntil: "load" });
  await wait(1400);
  await page.evaluate(() => {
    const b = document.querySelector('.stroller [data-pose="upright"]');
    if (b) b.click();
  });
  await wait(1600);
  await page.evaluate(() => {
    const b = document.querySelector(".stroller [data-rot]");
    if (b) b.click();
  });
  await wait(1600);
  report.probes.before = await sheetState();

  /* ① 시트를 열고 '줄즈에어2' — 띄어쓰기 없이도 바로 목록 */
  await page.evaluate(() => document.getElementById("ctrl-filter").click());
  await wait(700);
  await shot("v325-01-filter-sheet.png");
  await typeQuery("줄즈에어2");
  report.probes.spacing = await sheetState();
  await shot("v325-02-list-joolz-nospace.png");

  /* ② '오이스터' — 여러 줄 목록 */
  await typeQuery("오이스터");
  report.probes.multi = await sheetState();
  await shot("v325-03-list-oyster.png");

  /* ③ 한 줄 탭 → 그 유모차 결과 + 시트 닫힘 */
  await page.evaluate(() => {
    const row = document.querySelector('#stroller-list [data-stroller-id="oyster4"]');
    if (row) row.click();
  });
  await wait(2200);
  report.probes.tap = await page.evaluate(() => ({
    sheet: !document.getElementById("sheet-filter").hidden,
    rows: Array.from(document.querySelectorAll(".stroller[data-id]")).map((c) => c.dataset.id),
    search: document.getElementById("stroller-search").value,
    url: decodeURIComponent(location.search || ""),
    pose: (() => { const b = document.querySelector(".stroller .posechip.is-active[data-pose]"); return b && b.getAttribute("data-pose"); })(),
    rot: !!document.querySelector(".stroller .posechip--rot.is-active"),
    ctrlValue: document.getElementById("ctrl-filter-value").textContent.trim()
  }));
  await shot("v325-04-after-tap.png");

  /* ⑥ 자세 초기화 확인용: 세우기 + 회전을 다시 켜고 검색어만 바꾼다 */
  await page.evaluate(() => {
    const b = document.querySelector('.stroller [data-pose="upright"]');
    if (b) b.click();
  });
  await wait(1400);
  await page.evaluate(() => {
    const b = document.querySelector(".stroller [data-rot]");
    if (b) b.click();
  });
  await wait(1500);
  report.probes.poseSet = await page.evaluate(() => ({
    pose: (() => { const b = document.querySelector(".stroller .posechip.is-active[data-pose]"); return b && b.getAttribute("data-pose"); })(),
    rot: !!document.querySelector(".stroller .posechip--rot.is-active"),
    url: decodeURIComponent(location.search || "")
  }));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => document.getElementById("ctrl-filter").click());
  await wait(600);
  await typeQuery("부가부");
  report.probes.poseAfterSearch = await sheetState();
  await page.evaluate(() => {
    const c = document.querySelector("#sheet-filter .sheet__close");
    if (c) c.click();
  });
  await wait(500);
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero");
    if (p) {
      const bar = document.querySelector(".ctrlbar");
      const off = (bar ? bar.getBoundingClientRect().height : 0) + 8;
      window.scrollTo(0, Math.max(0, p.getBoundingClientRect().top + window.scrollY - off));
    }
  });
  await wait(600);
  await shot("v325-05-pose-auto-reset.png");

  /* ④ 필터 충돌 — 유형 디럭스 + '요요' */
  await page.evaluate(() => document.getElementById("ctrl-filter").click());
  await wait(600);
  await typeQuery("요요");
  await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((b) => b.dataset.type === "디럭스");
    if (c) c.click();
  });
  await wait(900);
  report.probes.conflict = await sheetState();
  await shot("v325-06-filter-conflict.png");

  /* '필터 풀고 찾기' 1탭 */
  await page.evaluate(() => document.getElementById("stroller-clear-filters").click());
  await wait(1200);
  report.probes.cleared = await sheetState();
  await shot("v325-07-filter-cleared.png");

  /* ⑤ 0건 → 제보 */
  await typeQuery("없는유모차zzz");
  report.probes.zero = await sheetState();
  await shot("v325-08-report.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v325-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
