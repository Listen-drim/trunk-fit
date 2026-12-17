#!/usr/bin/env node
/**
 * v3.13 확인용 캡처 — 390×844 모바일에서 첫 화면 · 컨트롤 바 · 바텀시트 3장.
 * 사용: node tools/shot-v313.js [출력폴더] [URL]
 *   기본은 로컬 index.html (?car=sportage-nq5), 라이브는 두 번째 인자로 URL 을 넘깁니다.
 *   PUPPETEER_EXECUTABLE_PATH 또는 CHROME_PATH 로 크로미움 실행 파일을 지정할 수 있습니다.
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "shots"));
const URL = process.argv[3] || "file://" + path.join(ROOT, "index.html") + "?car=sportage-nq5";
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || "";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: CHROME || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files", "--font-render-hinting=none"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: "networkidle0" });
  await page.waitForSelector(".stroller--hero .diag-panel", { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 400));

  /* ① 첫 화면 — 스크롤 0 에서 컨트롤 바 + 베스트 매치 도면 */
  await page.screenshot({ path: path.join(OUT, "v313-mobile-first.png") });
  const first = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    };
    return {
      ctrlbar: box("#ctrlbar"),
      verdict: box("#summaryBar"),
      disclosure: box("#disclosure"),
      heroTerm: box(".stroller--hero .stroller__name"),
      diagram: box(".stroller--hero .diag-panel"),
      viewport: { w: innerWidth, h: innerHeight },
      overflowX: document.documentElement.scrollWidth
    };
  });

  /* ② 내 차 시트 */
  await page.click("#ctrl-car");
  await page.waitForSelector("#sheet-car:not([hidden])", { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 320));
  await page.screenshot({ path: path.join(OUT, "v313-mobile-sheet-car.png") });
  const carSheet = await page.evaluate(() => {
    const s = document.getElementById("sheet-car");
    const p = s.querySelector(".sheet__panel").getBoundingClientRect();
    return {
      role: s.getAttribute("role"), ariaModal: s.getAttribute("aria-modal"),
      hidden: s.hidden, panelTop: Math.round(p.top), panelHeight: Math.round(p.height),
      inputInPanel: !!document.getElementById("car-search").closest("#sheet-car"),
      bodyLocked: document.body.classList.contains("sheet-open")
    };
  });
  await page.keyboard.press("Escape");
  await new Promise((r) => setTimeout(r, 200));
  const escClosed = await page.evaluate(() => document.getElementById("sheet-car").hidden);

  /* ③ 유모차 필터 시트 (휴대용 칩을 눌러 활성 상태를 보여 준다) */
  await page.click("#ctrl-filter");
  await page.waitForSelector("#sheet-filter:not([hidden])", { timeout: 5000 });
  await page.evaluate(() => {
    const chip = Array.from(document.querySelectorAll("#filter-type .chip")).find((c) => c.dataset.type === "휴대용");
    if (chip) chip.click();
  });
  await new Promise((r) => setTimeout(r, 320));
  await page.screenshot({ path: path.join(OUT, "v313-mobile-sheet-filter.png") });
  const filterSheet = await page.evaluate(() => {
    const s = document.getElementById("sheet-filter");
    const p = s.querySelector(".sheet__panel").getBoundingClientRect();
    return {
      hidden: s.hidden, panelTop: Math.round(p.top), panelHeight: Math.round(p.height),
      applyLabel: document.getElementById("apply-filter").textContent,
      ctrlValue: document.getElementById("ctrl-filter-value").textContent,
      badge: document.getElementById("ctrl-filter-count").textContent
    };
  });

  /* ④ 추가 짐 시트(참고) */
  await page.keyboard.press("Escape");
  await page.click("#ctrl-cargo");
  await page.waitForSelector("#sheet-cargo:not([hidden])", { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 320));
  await page.screenshot({ path: path.join(OUT, "v313-mobile-sheet-cargo.png") });
  await page.keyboard.press("Escape");

  /* 결과 전체(스크롤) 한 장 — 데스크탑 폭도 확인 */
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluate(() => window.scrollTo(0, 420));
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: path.join(OUT, "v313-mobile-scrolled.png") });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: path.join(OUT, "v313-desktop-first.png") });

  console.log(JSON.stringify({ first, carSheet, escClosed, filterSheet, errors }, null, 2));
  await browser.close();
})();
