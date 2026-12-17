#!/usr/bin/env node
/**
 * v3.20 로컬/라이브 확인 — 390×844
 * ① 카니발(KA4) 7인승 폴딩 + 오이스터4 + 20인치 캐리어, 위에서 보기 · 세우기 · 90° 회전
 * ② 세로 높이 게이지 오른쪽 배치(칼럼 74~84px, 도면과 안 겹침)
 * ③ 스크롤 시 상단 고정 바 비침 없음(픽셀 대조)
 * ④ 탭 유지(자세 변경 후에도 위에서 보기)
 * 사용: node tools/shot-v320.js [outDir] [url]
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v320-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = {};
  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    return p;
  };

  await page.goto(URL0 + "?car=carnival-ka4&cargo=carry20", { waitUntil: "load" });
  await wait(900);
  /* 기준 시나리오: 오이스터4 만 남겨 hero 카드로 만든다 */
  await page.evaluate(() => {
    const s = document.getElementById("stroller-search");
    s.value = "오이스터4";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);

  /* 위에서 보기를 탭으로 연다 */
  await page.evaluate(() => {
    const t = document.querySelector(".stroller--hero .diag-tab[data-view='top']");
    if (t) t.click();
  });
  await wait(700);
  report.viewAfterTab = await page.evaluate(() => document.querySelector(".stroller--hero .diag-slides").getAttribute("data-view"));

  const measure = () => page.evaluate(() => {
    const panel = document.querySelector(".stroller--hero .diag-panel");
    const plan = panel.querySelector(".diag-panel__plan svg");
    const gauge = panel.querySelector(".diag-panel__gauge svg");
    const col = panel.querySelector(".diag-panel__gauge");
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const wrap = panel.querySelector(".diag-slides");
    const box = panel.querySelector('[data-box="plan-stroller"]');
    const g = panel.querySelector('[data-el="plan-stroller"]');
    const ctrl = document.getElementById("ctrlbar");
    return {
      plan: r(plan), gauge: r(gauge), gaugeCol: r(col), slides: r(wrap),
      gaugeViewBox: gauge.getAttribute("viewBox"),
      gaugeVertical: gauge.getAttribute("data-gauge"),
      planBox: box ? { w: +box.getAttribute("width"), h: +box.getAttribute("height") } : null,
      stance: g && g.getAttribute("data-stance"),
      rotated: g && g.getAttribute("data-rotated"),
      transform: g && g.getAttribute("transform"),
      dots: document.querySelectorAll(".diag-dot").length,
      dashedEmpty: document.querySelectorAll('#results rect[fill="rgba(15,23,42,.04)"]').length,
      ctrlbarBg: getComputedStyle(ctrl).backgroundColor,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      panelBottom: Math.round(panel.getBoundingClientRect().bottom),
      gaugeLabels: Array.from(gauge.querySelectorAll("text")).map((t) => t.textContent)
    };
  });

  report.auto = await measure();
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero .diag-panel");
    p.scrollIntoView({ block: "center" });
  });
  await wait(300);
  report.autoShot = await shot("v320-01-top-auto.png");

  /* 세우기 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-pose='upright']").click());
  await wait(700);
  report.upright = await measure();
  report.uprightShot = await shot("v320-02-top-upright.png");

  /* 90° 회전 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-rot='1']").click());
  await wait(700);
  report.rotated = await measure();
  report.rotatedUrl = await page.evaluate(() => location.search);
  report.rotatedShot = await shot("v320-03-top-upright-rot90.png");

  /* 스크롤 상태의 상단 고정 바 — 뒤 글자 비침 확인용 */
  await page.evaluate(() => window.scrollTo(0, 900));
  await wait(400);
  report.scrollShot = await shot("v320-04-scrolled-ctrlbar.png");
  report.scrollState = await page.evaluate(() => {
    const ctrl = document.getElementById("ctrlbar");
    const r = ctrl.getBoundingClientRect();
    return { ctrlTop: Math.round(r.top), ctrlH: Math.round(r.height), sticky: getComputedStyle(ctrl).position, bg: getComputedStyle(ctrl).backgroundColor };
  });

  /* 뒤에서 보기 탭 유지 — 탭을 뒤로 돌린 뒤 자세 바꾸기 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-tab[data-view='rear']").click());
  await wait(500);
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-pose='flat']").click());
  await wait(600);
  report.viewKeptRear = await page.evaluate(() => document.querySelector(".stroller--hero .diag-slides").getAttribute("data-view"));
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-tab[data-view='top']").click());
  await wait(600);
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-pose='auto']").click());
  await wait(600);
  report.viewKeptTop = await page.evaluate(() => document.querySelector(".stroller--hero .diag-slides").getAttribute("data-view"));
  report.rearShot = await shot("v320-05-rear-pose-auto.png");

  /* 추가 9 — 목록 모든 카드의 자세·회전 줄(compact 포함): 검색을 풀어 전체 목록에서 확인 */
  await page.evaluate(() => {
    const s = document.getElementById("stroller-search");
    s.value = "";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);
  report.cards = await page.evaluate(() => Array.from(document.querySelectorAll(".diag-panel")).map((panel) => {
    const row = panel.querySelector(".posepick");
    const chips = row ? Array.from(row.querySelectorAll(".posechip")) : [];
    const tops = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top)));
    return {
      compact: panel.classList.contains("diag-panel--compact"),
      hasRow: !!row, chips: chips.length, lines: tops.size,
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
      labels: chips.map((c) => c.textContent.trim())
    };
  }));

  /* 목록(2번째) 카드에서 바로 자세를 바꿔 본다 */
  report.listPose = await page.evaluate(() => {
    const panel = document.querySelectorAll(".diag-panel")[1];
    if (!panel) return false;
    panel.querySelector('[data-pose="upright"]').click();
    return true;
  });
  await wait(700);
  report.listPoseState = await page.evaluate(() => {
    const panel = document.querySelectorAll(".diag-panel")[1];
    if (!panel) return null;
    const g = panel.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
    return {
      active: panel.querySelector('[data-pose="upright"]').classList.contains("is-active"),
      stance: g && g.getAttribute("data-stance"),
      search: location.search
    };
  });
  await page.evaluate(() => {
    const card = document.querySelectorAll(".stroller")[1];
    if (card) card.scrollIntoView({ block: "start" });
  });
  await wait(400);
  report.listShot = await shot("v320-06-list-pose-row.png");

  await page.evaluate(() => {
    document.querySelectorAll('.diag-tab[data-view="top"]').forEach((t) => t.click());
  });
  await wait(700);
  await page.evaluate(() => {
    const card = document.querySelectorAll(".stroller")[1];
    if (card) card.scrollIntoView({ block: "start" });
  });
  await wait(400);
  report.listTopShot = await shot("v320-07-list-top.png");

  report.errors = errors;  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v320-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
