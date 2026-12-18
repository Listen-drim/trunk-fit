#!/usr/bin/env node
/**
 * v3.38 확인 — 390×844 로컬(또는 라이브)
 *  ① 단종 모델 카드 — [단종 · 검색하기] 버튼이 [이미지 저장] 옆에서 1줄 높이로 통일
 *  ② 스포티지 축척 복원된 도면 + 펼친 `판정 기준·한계` 4줄
 *  ③ 트래버스 — 캔버스 확장(잘림 없음), 기준 배율 1.349 px/cm 유지
 * 사용: node tools/shot-v338.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v338";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v338-profile")],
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
    await wait(1200);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(100);
  };

  /* ---------- ① 단종 모델 버튼 1줄 높이 ---------- */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("실버크로스"));
  const btn = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll(".stroller"));
    const card = cards.find((c) => c.dataset.avail === "discontinued") || cards[0];
    if (!card) return null;
    const q = (s) => card.querySelector(s);
    const info = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects()).filter((x) => x.width > 0.5 && x.height > 0.5);
      const lines = [];
      rects.forEach((x) => {
        const hit = lines.find((l) => Math.abs(l.top - x.top) < 3);
        if (hit) { hit.left = Math.min(hit.left, x.left); hit.right = Math.max(hit.right, x.right); }
        else lines.push({ top: x.top, left: x.left, right: x.right });
      });
      return {
        text: el.textContent.replace(/\s+/g, " ").trim(), h: Math.round(r.height * 10) / 10, w: Math.round(r.width * 10) / 10,
        top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10,
        fontSize: cs.fontSize, whiteSpace: cs.whiteSpace, scrollH: el.scrollHeight, clientH: el.clientHeight,
        scrollW: el.scrollWidth, clientW: el.clientWidth, lineCount: lines.length
      };
    };
    const coup = q(".btn--coupang"), save = q(".btn--saveimg");
    const row = q(".stroller__actions");
    return {
      cardId: card.dataset.id, avail: card.dataset.avail, cards: cards.length,
      heroId: document.querySelector(".stroller--hero") ? document.querySelector(".stroller--hero").dataset.id : null,
      coupang: info(coup), save: info(save),
      row: row ? (() => { const r = row.getBoundingClientRect(); return { h: Math.round(r.height * 10) / 10, top: Math.round(r.top * 10) / 10 }; })() : null
    };
  });
  report.steps.discontinuedButton = btn;
  /* 단종 버튼 줄을 화면 가운데로 */
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    const cards = Array.from(document.querySelectorAll(".stroller"));
    const card = cards.find((c) => c.dataset.avail === "discontinued") || cards[0];
    if (card && card.querySelector(".stroller__actions")) {
      const r = card.querySelector(".stroller__actions").getBoundingClientRect();
      window.scrollTo(0, Math.max(0, r.top + window.scrollY - 420));
    }
  });
  await wait(300);
  await shot(TAG + "-01-discontinued-button.png");

  /* ---------- ② 스포티지 도면 + 펼친 판정 기준·한계 4줄 ---------- */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("폭스5"));
  const sp = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const svg = hero ? hero.querySelector(".diag-slide.is-active svg.diag") : null;
    const all = hero ? Array.from(hero.querySelectorAll("svg.diag")) : [];
    const scales = all.map((s) => {
      const vb = (s.getAttribute("viewBox") || "").split(/\s+/).map(Number);
      const view = s.getAttribute("data-view");
      const cav = s.querySelector('[data-el="cavity"]');
      const floor = s.querySelector('[data-el="floor"]');
      let pxPerCm = null;
      if (cav) pxPerCm = parseFloat(cav.getAttribute("width")) / parseFloat(cav.getAttribute("data-cm-w"));
      else if (floor) pxPerCm = parseFloat(floor.getAttribute("width")) / parseFloat(floor.getAttribute("data-cm-w"));
      return { view, vbW: vb[2], vbH: vb[3], pxPerCm: pxPerCm && Math.round(pxPerCm * 1000) / 1000 };
    });
    const details = document.getElementById("method");
    if (details) details.open = true;
    const items = details ? Array.from(details.querySelectorAll("ul li")).map((li) => li.textContent.replace(/\s+/g, " ").trim()) : [];
    return { heroId: hero && hero.dataset.id, view: svg && svg.getAttribute("data-view"), scales, methodItems: items };
  });
  report.steps.sportageDiagram = sp;
  /* ②-a: 스포티지 도면(축척 복원 1.349/1.704) */
  await shot(TAG + "-02a-sportage-scale.png");
  /* ②-b: 펼친 판정 기준·한계 4줄 */
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    const details = document.getElementById("method");
    if (!details) return;
    const r = details.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, r.top + window.scrollY - 300));
  });
  await wait(300);
  await shot(TAG + "-02b-method-4lines.png");

  /* ---------- ③ 트래버스 캔버스 확장 도면 ---------- */
  await open("?car=traverse");
  const tr = await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const all = hero ? Array.from(hero.querySelectorAll("svg.diag")) : [];
    const scales = all.map((s) => {
      const vb = (s.getAttribute("viewBox") || "").split(/\s+/).map(Number);
      const view = s.getAttribute("data-view");
      const cav = s.querySelector('[data-el="cavity"]');
      const floor = s.querySelector('[data-el="floor"]');
      let pxPerCm = null;
      if (cav) pxPerCm = parseFloat(cav.getAttribute("width")) / parseFloat(cav.getAttribute("data-cm-w"));
      else if (floor) pxPerCm = parseFloat(floor.getAttribute("width")) / parseFloat(floor.getAttribute("data-cm-w"));
      return { view, vbW: vb[2], vbH: vb[3], pxPerCm: pxPerCm && Math.round(pxPerCm * 1000) / 1000,
        maxWidthStyle: s.style.maxWidth };
    });
    return { heroId: hero && hero.dataset.id, scales };
  });
  report.steps.traverse = tr;
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    if (hero) {
      const r = hero.getBoundingClientRect();
      window.scrollTo(0, Math.max(0, r.top + window.scrollY - 8));
    }
  });
  await wait(300);
  await shot(TAG + "-03-traverse-diagram.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
