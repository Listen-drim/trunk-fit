#!/usr/bin/env node
/**
 * v3.45 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 시트 높이/넘침 계측
 *  ① `전체` 선택 시 슬림 시트 — 유형 칩 2줄 · 세부 필터 접힘 · 4개 유형 적재 요약
 *  ② `절충형` 선택 시 가이드 박스 — 1줄 유형 가이드 + 2줄 적재 가능 수
 *  ③ `세부 필터` 펼친 상태 — 무게·가격·추가 3행
 *  ④ 세부 필터 적용 중 시트를 다시 열면 자동 펼침 + 라벨 '세부 필터 · 1개 적용 중'
 *  ⑤ 초기화 — 유형·세부 필터·검색어 초기화 + 아코디언 접힘
 * 사용: node tools/shot-v345.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v345";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v345-profile")],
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
    const rect = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: +b.top.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1), width: +b.width.toFixed(1), height: +b.height.toFixed(1) };
    };
    const panel = q("#sheet-filter .sheet__panel");
    const body = q("#sheet-filter .sheet__body");
    const step = q("#filter-step");
    const guide = q("#type-guide");
    const more = q("#filter-more");
    const chips = Array.from(document.querySelectorAll("#filter-type .chip"));
    const panelR = panel ? panel.getBoundingClientRect() : null;
    const chipRows = {};
    chips.forEach((c) => { const t = Math.round(c.getBoundingClientRect().top); chipRows[t] = (chipRows[t] || 0) + 1; });
    const main = q("#type-guide-main");
    const sub = q("#type-guide-sub");
    return {
      vw: window.innerWidth, vh: window.innerHeight,
      docScrollW: document.documentElement.scrollWidth,
      docClientW: document.documentElement.clientWidth,
      sheetHidden: q("#sheet-filter") ? q("#sheet-filter").hidden : null,
      panel: rect(panel),
      body: rect(body),
      foot: rect(q("#sheet-filter .sheet__foot")),
      panelOverflowX: panel ? panel.scrollWidth - panel.clientWidth : null,
      bodyOverflowX: body ? body.scrollWidth - body.clientWidth : null,
      bodyOverflowY: body ? body.scrollHeight - body.clientHeight : null,
      stepOverflowX: step ? step.scrollWidth - step.clientWidth : null,
      chipCount: chips.length,
      chipRowCount: Object.keys(chipRows).length,
      chipRowSizes: Object.keys(chipRows).sort((a, b) => a - b).map((k) => chipRows[k]),
      chipsInsidePanel: !!panelR && chips.every((c) => {
        const b = c.getBoundingClientRect();
        return b.right <= panelR.right + 0.5 && b.left >= panelR.left - 0.5;
      }),
      chipMaxRight: chips.length ? +Math.max(...chips.map((c) => c.getBoundingClientRect().right)).toFixed(1) : null,
      panelRight: panelR ? +panelR.right.toFixed(1) : null,
      guide: guide ? {
        main: main ? main.textContent : "",
        sub: sub ? sub.textContent : "",
        subHidden: sub ? sub.hidden : null,
        rect: rect(guide),
        scrollW: guide.scrollWidth, clientW: guide.clientWidth,
        overflowX: guide.scrollWidth - guide.clientWidth
      } : null,
      more: more ? {
        open: more.open,
        label: q("#filter-more-label") ? q("#filter-more-label").textContent : "",
        metaHidden: q("#filter-more-meta") ? q("#filter-more-meta").hidden : null,
        isOn: more.classList.contains("is-on"),
        rect: rect(more),
        summaryRect: rect(more.querySelector("summary"))
      } : null,
      applyText: q("#apply-filter") ? q("#apply-filter").textContent : "",
      resetText: q("#reset-filter") ? q("#reset-filter").textContent : "",
      openDetailsInSheet: document.querySelectorAll("#sheet-filter details[open]").length
    };
  });

  /* ① 전체 선택 — 슬림 시트 */
  await page.goto(base + "?car=sportage-nq5", { waitUntil: "load" });
  await wait(1500);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
  await settle();
  await page.click("#ctrl-filter");
  await settle();
  const m1 = await measure();
  report.metrics.all = m1;
  await shot(TAG + "-01-all-slim.png");

  /* ② 절충형 선택 — 가이드 박스 */
  await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((x) => x.dataset.type === "절충형");
    if (c) c.click();
  });
  await settle();
  const m2 = await measure();
  report.metrics.mid = m2;
  await shot(TAG + "-02-mid-guide.png");

  /* ③ 세부 필터 펼침 */
  await page.evaluate(() => { const s = document.querySelector("#filter-more > summary"); if (s) s.click(); });
  await settle();
  const m3 = await measure();
  report.metrics.detailOpen = m3;
  await shot(TAG + "-03-detail-open.png");

  /* ④ 세부 필터 적용(무게 ~9kg) → 결과 보기(닫힘) → 다시 열기(자동 펼침) */
  await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll("#filter-weight .chip")).find((x) => x.dataset.weight === "9");
    if (c) c.click();
  });
  await wait(300);
  await page.click("#apply-filter");
  await wait(500);
  await page.click("#ctrl-filter");
  await settle();
  const m4 = await measure();
  report.metrics.autoOpen = m4;
  await shot(TAG + "-04-auto-open.png");

  /* ⑤ 초기화 */
  await page.click("#reset-filter");
  await settle();
  const m5 = await measure();
  report.metrics.afterReset = m5;
  await shot(TAG + "-05-reset.png");

  /* 계측 판정 */
  const c = report.checks;
  c.noPageError = errors.length === 0;
  c.docNoHorizontalOverflow = m1.docScrollW <= m1.docClientW + 0 && m1.docScrollW <= 390;
  c.sheetNoOverflowX = m1.panelOverflowX <= 1 && m1.bodyOverflowX <= 1 && m1.stepOverflowX <= 1 &&
    m2.panelOverflowX <= 1 && m3.panelOverflowX <= 1 && m3.stepOverflowX <= 1 && m4.panelOverflowX <= 1;
  c.guideNoOverflow = !!m1.guide && m1.guide.overflowX <= 1 && !!m2.guide && m2.guide.overflowX <= 1;
  c.typeChips5TwoRowsNoClip = m1.chipCount === 5 && m1.chipRowCount === 2 && m1.chipsInsidePanel === true &&
    m1.chipMaxRight <= m1.panelRight && m2.chipRowCount === 2;
  c.collapsedByDefault = m1.more && m1.more.open === false && m1.openDetailsInSheet === 0 && m1.sheetHidden === false;
  c.guideAllSummary = !!m1.guide && /^내 차\(스포티지 NQ5\) 적재 가능 · 디럭스 \d+\/15 · 절충형 \d+\/18 · 휴대용 \d+\/19 · 트라이크 \d+\/10$/.test(m1.guide.main) &&
    m1.guide.subHidden === true;
  c.guideMidLine = !!m2.guide && m2.guide.main === "절충형 · 신생아~36개월 · 첫 유모차로 무난" &&
    /^내 차\(스포티지 NQ5\) 적재 가능 \d+종 \(전체 18종 중\)$/.test(m2.guide.sub) && m2.guide.subHidden === false;
  c.detailExpanded = m3.more && m3.more.open === true && m3.panel.height > m1.panel.height;
  c.autoOpenWithActiveDetail = m4.more && m4.more.open === true && m4.more.label === "세부 필터 · 1개 적용 중" && m4.more.metaHidden === true && m4.more.isOn === true;
  c.resetCollapses = m5.more && m5.more.open === false && m5.more.label === "세부 필터" && m5.more.metaHidden === false && m5.more.isOn === false &&
    /^내 차\(스포티지 NQ5\) 적재 가능 · /.test(m5.guide.main);
  c.slimmerThanExpanded = m1.panel.height < m3.panel.height;
  c.collapsedUnder400 = m1.panel.height < 400;
  c.heights = { allCollapsed: m1.panel.height, midCollapsed: m2.panel.height, detailOpen: m3.panel.height, autoOpen: m4.panel.height, afterReset: m5.panel.height };

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ checks: report.checks, errors }, null, 2));
  await browser.close();
  const failed = Object.keys(c).filter((k) => typeof c[k] === "boolean" && c[k] === false);
  if (failed.length) { console.error("FAILED CHECKS:", failed.join(", ")); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
