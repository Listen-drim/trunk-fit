#!/usr/bin/env node
/**
 * v3.24 확인 — 390×844
 * ① 첫 화면 · 스크롤 화면(상단 ctrlbar 슬림 · 고정 헤더 없음)
 * ② '트렁크 도면' 라벨 삭제 + 보기 탭이 폭을 나눠 가짐
 * ③ 스펙 1줄 · 캐리어 배지 1줄 pill
 * ④ 푸터 상세 출처 아코디언(접힘/펼침) + 파트너스 고지 유지
 * ⑤ 내 차 시트: 차종 목록 한 줄 탭 → 선택 + 자동 닫힘
 * ⑥ 탑뷰 눕히기: 세로 박스(57×70)에 컷 90° 정렬
 * 사용: node tools/shot-v324.js [outDir] [url]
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v324-profile")],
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

  /* ---------- ① 첫 화면 ---------- */
  await page.goto(base + "?car=carnival-ka4", { waitUntil: "load" });
  await wait(1200);
  await page.evaluate(() => {
    const s = document.getElementById("stroller-search");
    if (s) { s.value = "오이스터4"; s.dispatchEvent(new Event("input", { bubbles: true })); }
  });
  await wait(1600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(400);
  await shot("v324-01-first.png");
  report.probes.first = await page.evaluate(() => ({
    topbar: document.querySelector(".topbar").getBoundingClientRect().height,
    ctrlbar: Math.round(document.querySelector(".ctrlbar").getBoundingClientRect().height),
    ctrlbarSticky: getComputedStyle(document.querySelector(".ctrlbar")).position,
    topbarPos: getComputedStyle(document.querySelector(".topbar")).position,
    viewport: [innerWidth, innerHeight],
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));

  /* ---------- ②③ 스크롤 화면 (뒤에서 보기) ---------- */
  const scrollPanelTop = async () => {
    await page.evaluate(() => {
      const p = document.querySelector(".stroller--hero .diag-panel");
      if (!p) return;
      const bar = document.querySelector(".ctrlbar");
      const off = (bar ? bar.getBoundingClientRect().height : 0) + 8;
      const y = p.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo(0, Math.max(0, y));
    });
    await wait(400);
  };
  await scrollPanelTop();
  await shot("v324-02-scrolled-rear.png");
  report.probes.rear = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero");
    const r = (sel) => { const el = hero.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      tag: !!hero.querySelector(".diag-panel__tag"),
      tabs: r(".diag-tabs"), head: r(".diag-panel__head"),
      specs: r(".specs"), specsText: hero.querySelector(".specs").textContent.replace(/\s+/g, " ").trim(),
      cbadge: r(".cbadge"), cbadgeText: hero.querySelector(".cbadge").textContent.replace(/\s+/g, " ").trim(),
      cardH: Math.round(hero.getBoundingClientRect().height),
      photo: (() => { const el = hero.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]'); return el && { cut: el.getAttribute("data-cutout"), align: el.getAttribute("data-align") }; })()
    };
  });

  /* ---------- ⑥ 탑뷰 눕히기: 세로 박스에 컷 90° 정렬 ---------- */
  await page.evaluate(() => {
    const b = document.querySelector('.stroller--hero [data-pose="flat"]');
    if (b) b.click();
  });
  await wait(2500);
  await page.evaluate(() => {
    const t = document.querySelector('.stroller--hero .diag-tab[data-view="top"]');
    if (t) t.click();
  });
  await wait(1200);
  await scrollPanelTop();
  await shot("v324-03-top-flat.png");
  report.probes.topFlat = await page.evaluate(() => {
    const box = document.querySelector('.stroller--hero [data-box="plan-stroller"]');
    const g = document.querySelector('.stroller--hero [data-el="plan-stroller"]');
    const img = document.querySelector('.stroller--hero [data-el="plan-stroller-photo"]');
    return {
      box: box && { w: +box.getAttribute("width"), h: +box.getAttribute("height") },
      rotatedAttr: g && g.getAttribute("data-rotated"),
      align: g && g.getAttribute("data-align"),
      transform: g && g.getAttribute("transform"),
      cut: g && g.getAttribute("data-cutout"),
      img: img && { w: +img.getAttribute("width"), h: +img.getAttribute("height") }
    };
  });

  /* ---------- ④ 푸터 아코디언 ---------- */
  await page.evaluate(() => {
    const f = document.querySelector(".footer");
    if (f) f.scrollIntoView({ block: "center" });
  });
  await wait(400);
  await shot("v324-04-footer-closed.png");
  report.probes.footer = await page.evaluate(() => {
    const d = document.getElementById("footer-src");
    const disc = document.getElementById("disclosure");
    return {
      detailsOpen: d && d.open,
      summary: d && d.querySelector("summary").textContent,
      footerH: Math.round(document.querySelector(".footer").getBoundingClientRect().height),
      disclosureVisible: !!disc && disc.getBoundingClientRect().height > 0,
      disclosureText: disc && disc.textContent.replace(/\s+/g, " ").trim()
    };
  });
  await page.evaluate(() => { document.getElementById("footer-src").open = true; });
  await wait(300);
  await shot("v324-05-footer-open.png");
  await page.evaluate(() => { document.getElementById("footer-src").open = false; });

  /* ---------- ⑤ 내 차 시트: 목록 탭 → 선택 + 자동 닫힘 ---------- */
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(300);
  await page.evaluate(() => document.getElementById("ctrl-car").click());
  await wait(600);
  await shot("v324-06-car-sheet.png");
  await page.evaluate(() => {
    const s = document.getElementById("car-search");
    s.value = "카니발";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);
  await shot("v324-07-car-sheet-search.png");
  const sheetBefore = await page.evaluate(() => ({
    hidden: document.getElementById("sheet-car").hidden,
    rows: Array.from(document.querySelectorAll("#car-list [data-car-id]")).map((r) => ({
      id: r.getAttribute("data-car-id"), name: r.querySelector(".carlist__name").textContent,
      current: r.classList.contains("is-current")
    })),
    selectValue: document.getElementById("car-select").value
  }));
  /* 이미 선택된 차종을 다시 탭 → 닫혀야 한다 */
  await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll("#car-list [data-car-id]"));
    const cur = rows.find((r) => r.classList.contains("is-current")) || rows[0];
    cur.click();
  });
  await wait(700);
  const sheetAfter = await page.evaluate(() => ({
    hidden: document.getElementById("sheet-car").hidden,
    url: location.search,
    ctrlCar: document.getElementById("ctrl-car-value").textContent,
    expanded: document.getElementById("ctrl-car").getAttribute("aria-expanded")
  }));
  report.probes.carSheet = { before: sheetBefore, after: sheetAfter };

  /* 부분 치수 차종(캐스퍼)은 시트를 열어 둔 채 직접 입력으로 유도 */
  await page.evaluate(() => document.getElementById("ctrl-car").click());
  await wait(500);
  await page.evaluate(() => {
    const s = document.getElementById("car-search");
    s.value = "캐스퍼";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);
  await page.evaluate(() => {
    const row = document.querySelector('#car-list [data-car-id="casper"]');
    if (row) row.click();
  });
  await wait(800);
  report.probes.casper = await page.evaluate(() => ({
    hidden: document.getElementById("sheet-car").hidden,
    customShown: !document.getElementById("custom-panel").hidden,
    w: document.getElementById("custom-w").value,
    d: document.getElementById("custom-d").value
  }));
  await shot("v324-08-car-sheet-casper.png");
  await page.evaluate(() => { const c = document.querySelector("#sheet-car .sheet__close"); if (c) c.click(); });

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v324-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
