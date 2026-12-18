#!/usr/bin/env node
/**
 * v3.45.1 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 유형 가이드 계측
 *  ① `전체` 선택 — 헤더 1줄 + 4칸 미니 수치표(디럭스 13/15 · 절충형 18/18 · 휴대용 19/19 · 트라이크 10/10)
 *  ② `절충형` 선택 — 제목 + 기간 칩 + 문장 1줄 + 오른쪽 `{차량명} 18/18종 가능`
 *  ③ 4개 유형 모두 문장 1줄 · 헤더 1줄 · 넘침/가림 없음
 *  ④ 적재 가능 0종 유형이 있는 차종 — 0종 칸 muted 강조
 * 사용: node tools/shot-v3451.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v3451";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = ["디럭스", "절충형", "휴대용", "트라이크"];
const GUIDE = {
  "디럭스": { period: "신생아~12개월", sentence: "주행감과 안정감이 가장 좋지만 크고 무거워요." },
  "절충형": { period: "신생아~36개월", sentence: "디럭스보다 가볍고 휴대용보다 안정적이라 첫 유모차로 무난해요." },
  "휴대용": { period: "6개월~48개월", sentence: "가볍고 작게 접혀 세단·경차나 여행용으로 좋아요." },
  "트라이크": { period: "12개월~5세", sentence: "걷기 시작하는 시기에 가벼운 동네 외출용으로 좋아요." }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v3451-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], metrics: {}, checks: {} };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };
  const settle = async () => {
    await wait(450);
    await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
    await wait(250);
  };

  const measure = () => page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => Array.from(document.querySelectorAll(s));
    const rect = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: +b.top.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1), width: +b.width.toFixed(1), height: +b.height.toFixed(1) };
    };
    const lineInfo = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) * 1.4);
      const b = el.getBoundingClientRect();
      return { lines: Math.max(1, Math.round(b.height / lh)), height: +b.height.toFixed(2), lineHeight: +lh.toFixed(2), scrollW: el.scrollWidth, clientW: el.clientWidth };
    };
    const inside = (el, outer) => {
      if (!el || !outer) return null;
      const a = el.getBoundingClientRect(), b = outer.getBoundingClientRect();
      return a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
    };
    const panel = q("#sheet-filter .sheet__panel");
    const body = q("#sheet-filter .sheet__body");
    const guide = q("#type-guide");
    const main = q("#type-guide-main");
    const grid = q("#type-guide-grid");
    const typeBox = q("#type-guide-type");
    const title = q("#type-guide-title");
    const period = q("#type-guide-period");
    const count = q("#type-guide-count");
    const car = q("#type-guide-car");
    const countNum = q("#type-guide-countnum");
    const sentence = q("#type-guide-sentence");
    const sub = q("#type-guide-sub");
    const cells = qa("#type-guide-grid .tgcell").map((c) => {
      const num = c.querySelector(".tgcell__num");
      const lab = c.querySelector(".tgcell__label");
      return {
        type: c.dataset.type,
        label: lab ? lab.textContent : "",
        num: num ? num.textContent : "",
        zero: c.classList.contains("is-zero"),
        rect: rect(c),
        insideGuide: inside(c, guide),
        numColor: num ? getComputedStyle(num).color : "",
        numWeight: num ? getComputedStyle(num).fontWeight : "",
        labelColor: lab ? getComputedStyle(lab).color : ""
      };
    });
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").map((v) => +parseFloat(v).toFixed(2)) : [];
    const topItems = [title, period, count].filter((el) => el && !el.hidden);
    const centers = topItems.map((el) => { const b = el.getBoundingClientRect(); return +(b.top + b.height / 2).toFixed(1); });
    const tops = topItems.map((el) => el.getBoundingClientRect().top);
    const bottoms = topItems.map((el) => el.getBoundingClientRect().bottom);
    const topRowOneLine = topItems.length === 0 ? null :
      (Math.max(...bottoms) - Math.min(...tops)) <= 26 && (Math.max(...centers) - Math.min(...centers)) <= 2.5;
    return {
      vw: window.innerWidth, vh: window.innerHeight,
      docScrollW: document.documentElement.scrollWidth,
      docClientW: document.documentElement.clientWidth,
      sheetHidden: q("#sheet-filter") ? q("#sheet-filter").hidden : null,
      panel: rect(panel), body: rect(body), guide: rect(guide), guideHidden: guide ? guide.hidden : null,
      panelOverflowX: panel ? panel.scrollWidth - panel.clientWidth : null,
      bodyOverflowX: body ? body.scrollWidth - body.clientWidth : null,
      guideOverflowX: guide ? guide.scrollWidth - guide.clientWidth : null,
      main: { text: main ? main.textContent : "", hidden: main ? main.hidden : null, rect: rect(main), line: lineInfo(main) },
      grid: { hidden: grid ? grid.hidden : null, rect: rect(grid), cols, cellCount: cells.length },
      cells,
      type: {
        hidden: typeBox ? typeBox.hidden : null,
        rect: rect(typeBox),
        title: title ? title.textContent : "", titleRect: rect(title), titleLine: lineInfo(title),
        period: period ? period.textContent : "", periodRect: rect(period), periodLine: lineInfo(period),
        countText: count ? count.textContent.replace(/\s+/g, " ").trim() : "",
        countHidden: count ? count.hidden : null,
        car: car ? car.textContent : "", carHidden: car ? car.hidden : null, carRect: rect(car),
        countNum: countNum ? countNum.textContent : "", countNumRect: rect(countNum), countNumLine: lineInfo(countNum),
        countAria: count ? count.getAttribute("aria-label") : "",
        sentence: sentence ? sentence.textContent : "", sentenceRect: rect(sentence), sentenceLine: lineInfo(sentence),
        topRowOneLine,
        topCenters: centers,
        insideGuide: [title, period, count, sentence].filter((el) => el && !el.hidden).every((el) => inside(el, guide))
      },
      sub: { text: sub ? sub.textContent : "", hidden: sub ? sub.hidden : null, rect: rect(sub) },
      applyText: q("#apply-filter") ? q("#apply-filter").textContent : "",
      guideInsidePanel: inside(guide, panel)
    };
  });

  /* 기대 수치 — 페이지의 STF.typeFitSummary 로 직접 계산 */
  const expectedFor = (carId, pose, rotated) => page.evaluate((carId, pose, rotated) => {
    const c = DATA.cars.find((x) => x.id === carId);
    const trunk = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH };
    const s = STF.typeFitSummary(trunk, pose || "auto", !!rotated);
    const out = {};
    ["디럭스", "절충형", "휴대용", "트라이크"].forEach((t) => { out[t] = { fit: s.fit[t], total: s.total[t], text: s.fit[t] + "/" + s.total[t] }; });
    return out;
  }, carId, pose, rotated);

  /* ① 전체 선택 — 4칸 미니 수치표 */
  await page.goto(base + "?car=sportage-nq5", { waitUntil: "load" });
  await wait(1500);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
  await settle();
  await page.click("#ctrl-filter");
  await settle();
  const m1 = await measure();
  const ex1 = await expectedFor("sportage-nq5", "auto", false);
  report.expected = ex1;
  report.metrics.all = m1;
  await shot(TAG + "-01-all-grid.png");

  /* ② 절충형 선택 — 제목 + 기간 칩 + 문장 1줄 */
  await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((x) => x.dataset.type === "절충형");
    if (c) c.click();
  });
  await settle();
  const m2 = await measure();
  report.metrics.mid = m2;
  await shot(TAG + "-02-mid-guide.png");

  /* ③ 4개 유형 모두 문장 1줄 · 헤더 1줄 · 가림 없음 */
  const typeMetrics = {};
  for (const t of TYPES) {
    await page.evaluate((t) => {
      const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((x) => x.dataset.type === t);
      if (c) c.click();
    }, t);
    await wait(350);
    typeMetrics[t] = await measure();
  }
  report.metrics.types = typeMetrics;

  /* ④ 0종 유형이 있는 차종 찾기 — 0종 칸 muted 강조 */
  const zeroPick = await page.evaluate(() => {
    const poses = ["auto", "upright", "flat"];
    for (const c of DATA.cars) {
      if (typeof c.w !== "number" || typeof c.d !== "number" || typeof c.h !== "number") continue;
      const trunk = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH };
      for (const pose of poses) {
        for (const rot of [false, true]) {
          const s = STF.typeFitSummary(trunk, pose, rot);
          if (!s.total["디럭스"] && !s.total["절충형"] && !s.total["휴대용"] && !s.total["트라이크"]) continue;
          const t = ["디럭스", "절충형", "휴대용", "트라이크"].find((x) => s.fit[x] === 0);
          if (t) return { id: c.id, name: c.name, pose, rotated: rot, type: t };
        }
      }
    }
    return null;
  });
  report.zeroPick = zeroPick;
  let mz = null;
  if (zeroPick) {
    const qz = "?car=" + encodeURIComponent(zeroPick.id) +
      (zeroPick.pose !== "auto" ? "&pose=" + zeroPick.pose : "") +
      (zeroPick.rotated ? "&rot=1" : "");
    await page.goto(base + qz, { waitUntil: "load" });
    await wait(1200);
    await settle();
    await page.click("#ctrl-filter");
    await settle();
    mz = await measure();
    report.metrics.zero = mz;
    await shot(TAG + "-03-zero-cell.png");
  }

  /* ⑤ 가장 긴 차량명으로 유형 선택 — 오른쪽 `{차량명} N/M종 가능` 1줄 유지(길면 차량명만 말줄임) */
  const longestPick = await page.evaluate(() => {
    let best = null;
    DATA.cars.forEach((c) => {
      if (typeof c.w !== "number" || typeof c.d !== "number" || typeof c.h !== "number") return;
      const name = String(c.name || "").replace(/\s*\(/g, " ").replace(/\)/g, "").replace(/\s+/g, " ").trim();
      if (!best || name.length > best.name.length) best = { id: c.id, name };
    });
    return best;
  });
  report.longestPick = longestPick;
  let ml = null;
  if (longestPick) {
    await page.goto(base + "?car=" + encodeURIComponent(longestPick.id), { waitUntil: "load" });
    await wait(1200);
    await settle();
    await page.click("#ctrl-filter");
    await settle();
    await page.evaluate(() => {
      const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((x) => x.dataset.type === "절충형");
      if (c) c.click();
    });
    await wait(350);
    ml = await measure();
    report.metrics.longName = ml;
    report.longestExpected = await expectedFor(longestPick.id, "auto", false);
    await shot(TAG + "-04-long-name.png");
  }

  /* 계측 판정 */
  const c = report.checks;
  c.noPageError = errors.length === 0;
  c.docNoHorizontalOverflow = m1.docScrollW <= m1.docClientW && m1.docScrollW <= 390;
  c.sheetNoOverflowX = [m1, m2, mz, ml].filter(Boolean).every((m) => m.panelOverflowX <= 1 && m.bodyOverflowX <= 1 && m.guideOverflowX <= 1);
  c.guideInsidePanel = [m1, m2, mz, ml].filter(Boolean).every((m) => m.guideInsidePanel === true);
  c.allHeader = m1.main.text === "스포티지 NQ5 적재 가능" && m1.main.hidden === false && m1.main.line.lines === 1 &&
    m1.main.line.scrollW <= m1.main.line.clientW + 1;
  c.grid4Cols = m1.grid.hidden === false && m1.grid.cellCount === 4 &&
    m1.grid.cols.length === 4 && Math.max(...m1.grid.cols) - Math.min(...m1.grid.cols) <= 1;
  c.gridCells = m1.cells.length === 4 &&
    m1.cells.every((cell, i) => cell.type === TYPES[i] && cell.label === TYPES[i] && cell.num === ex1[TYPES[i]].text &&
      /^\d+\/\d+$/.test(cell.num) && cell.insideGuide === true) &&
    m1.cells.every((cell) => !/·/.test(cell.label + cell.num)) && !/·/.test(m1.main.text);
  c.gridEmphasis = m1.cells.every((cell) => {
    const isZero = ex1[cell.type].fit === 0;
    if (isZero) return cell.zero === true && cell.numColor !== "rgb(15, 118, 110)";
    return cell.zero === false && cell.numColor === "rgb(15, 118, 110)" && +cell.numWeight >= 800;
  });
  c.midTypeBlock = m2.main.hidden === true && m2.grid.hidden === true && m2.type.hidden === false && m2.sub.hidden === true &&
    m2.type.title === "절충형" && m2.type.period === GUIDE["절충형"].period && m2.type.sentence === GUIDE["절충형"].sentence &&
    m2.type.countHidden === false && m2.type.car === "스포티지 NQ5" && m2.type.carHidden === false &&
    m2.type.countNum === ex1["절충형"].fit + "/" + ex1["절충형"].total + "종 가능" &&
    m2.type.countAria === "스포티지 NQ5 기준 " + ex1["절충형"].fit + "/" + ex1["절충형"].total + "종 적재 가능" &&
    m2.type.insideGuide === true;
  const oneLine = (m) => m.type.topRowOneLine === true && m.type.sentenceLine.lines === 1 &&
    m.type.sentenceLine.scrollW <= m.type.sentenceLine.clientW + 1 &&
    m.type.titleLine.lines === 1 && m.type.periodLine.lines === 1 && m.type.countNumLine.lines === 1;
  c.midOneLine = oneLine(m2);
  c.allTypesOneLine = TYPES.every((t) => {
    const m = typeMetrics[t];
    return m.type.hidden === false && m.type.title === t && m.type.period === GUIDE[t].period &&
      m.type.sentence === GUIDE[t].sentence && m.type.insideGuide === true &&
      m.type.countNum === ex1[t].fit + "/" + ex1[t].total + "종 가능" && oneLine(m) &&
      m.guideOverflowX <= 1 && m.panelOverflowX <= 1;
  });
  c.typeLineHeights = Object.fromEntries(TYPES.map((t) => [t, {
    sentenceLines: typeMetrics[t].type.sentenceLine.lines,
    sentenceW: typeMetrics[t].type.sentenceLine.scrollW,
    sentenceClientW: typeMetrics[t].type.sentenceLine.clientW,
    topRowOneLine: typeMetrics[t].type.topRowOneLine
  }]));
  c.longNameOneLine = !ml ? "no-long-name" :
    ml.type.hidden === false && ml.type.insideGuide === true && ml.type.topRowOneLine === true &&
    ml.type.sentenceLine.lines === 1 && ml.type.countHidden === false &&
    ml.type.car === longestPick.name && ml.type.carHidden === false &&
    ml.type.countNum === report.longestExpected["절충형"].fit + "/" + report.longestExpected["절충형"].total + "종 가능" &&
    ml.guideOverflowX <= 1 && ml.panelOverflowX <= 1;
  c.zeroCell = !zeroPick ? "no-zero-case" : false;
  if (zeroPick && mz) {
    const zc = mz.cells.find((cell) => cell.type === zeroPick.type);
    const nz = mz.cells.find((cell) => !cell.zero);
    c.zeroCell = !!zc && zc.zero === true && /^0\/\d+$/.test(zc.num) && zc.numColor !== "rgb(15, 118, 110)" &&
      (!nz || nz.numColor === "rgb(15, 118, 110)");
  }
  c.heights = {
    panelAll: m1.panel.height, guideAll: m1.guide.height,
    panelMid: m2.panel.height, guideMid: m2.guide.height,
    panelZero: mz ? mz.panel.height : null,
    panelLongName: ml ? ml.panel.height : null
  };

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ checks: report.checks, errors, zeroPick, heights: c.heights }, null, 2));
  await browser.close();
  const failed = Object.keys(c).filter((k) => c[k] === false);
  if (failed.length) { console.error("FAILED CHECKS:", failed.join(", ")); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
