#!/usr/bin/env node
/**
 * v3.65 라이브 검증 — 트라이크 4컷 정밀 누끼 · 중간 90° 뒤뷰 끝면 컷(flatEnd rot90)
 *   베뉴 + 두나 리키 S5 + 자동 자세 + 90° 회전 = 중간 90°(23.3×59.5×32, 높이 32cm) 히어로 카드.
 *   뒤에서 보기 도면이 세운 side(0.617)가 아니라 끝면 flatEnd(1.359) rot90 으로 그려지는지 실측한다.
 * 사용: NODE_PATH=/workspace/.testdeps/node_modules node tools/shot-live-v365.js [baseUrl]
 *   → browser/v365-live-01-trike-mid90-rear.png · browser/v365-live.json
 *   (v365-live-02-trike-views-sheet.png 는 tools/sheet-v365.js 가 만든다)
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const BASE = (process.argv[2] || "https://listen-drim.github.io/trunk-fit/").replace(/\?.*$/, "");
const OUT = path.join(ROOT, "browser");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v365-live-" + Date.now())],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { base: BASE, errors, steps: [] };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero");
    const card = hero || document.querySelector(".stroller");
    const rearImg = card && card.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
    const rearBox = card && card.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
    const planG = card && card.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
    const planImg = card && card.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
    const heroDiag = card && card.querySelector(".diag");
    return {
      version: (Array.from(document.scripts).map((s) => s.src).filter((s) => /app\.js/.test(s))[0] || ""),
      dataVersion: (Array.from(document.scripts).map((s) => s.src).filter((s) => /data\.js/.test(s))[0] || ""),
      url: location.href,
      title: document.title,
      heroId: card ? card.dataset.id : null,
      heroClass: card ? card.className : null,
      heroName: card ? ((card.querySelector(".stroller__brand") || {}).textContent || "") + " " + ((card.querySelector(".stroller__name") || {}).textContent || "") : "",
      summary: card && card.querySelector(".dsum") ? card.querySelector(".dsum").textContent.replace(/\s+/g, " ").trim() : null,
      verdict: card && card.querySelector(".verdict") ? card.querySelector(".verdict").textContent.trim() : null,
      poseActive: card && card.querySelector(".posechip.is-active[data-pose]") ? card.querySelector(".posechip.is-active[data-pose]").getAttribute("data-pose") : null,
      rotActive: !!(card && card.querySelector(".posechip--rot.is-active")),
      rearHref: rearImg ? rearImg.getAttribute("href") : null,
      rearCutout: rearImg ? rearImg.getAttribute("data-cutout") : null,
      rearType: rearImg ? rearImg.getAttribute("data-type") : null,
      rearStance: rearImg ? rearImg.getAttribute("data-stance") : null,
      rearAlign: rearImg ? rearImg.getAttribute("data-align") : null,
      rearFit: rearImg ? [rearImg.getAttribute("data-fit-sx"), rearImg.getAttribute("data-fit-sy")] : null,
      rearBox: rearBox ? [rearBox.getAttribute("width"), rearBox.getAttribute("height"), rearBox.getAttribute("data-cm-x")] : null,
      planCutout: planG ? planG.getAttribute("data-cutout") : null,
      planRot90: planG ? planG.getAttribute("data-rot90") : null,
      planHref: planImg ? planImg.getAttribute("href") : null,
      diagRect: heroDiag ? (() => { const r = heroDiag.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; })() : null,
      midPortraitSideCount: Array.from(document.querySelectorAll(".stroller")).filter((c) => {
        const img = c.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const bx = c.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
        if (!img || !bx || img.getAttribute("data-stance") !== "mid" || img.getAttribute("data-type") !== "trike") return false;
        /* 중간 90° = 세로 박스(폭 < 높이). 이 자리에 side 가 남아 있으면 버그 */
        return parseFloat(bx.getAttribute("width")) < parseFloat(bx.getAttribute("height")) && img.getAttribute("data-cutout") === "side";
      }).length,
      midCount: Array.from(document.querySelectorAll(".stroller")).filter((c) => {
        const img = c.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        return img && img.getAttribute("data-stance") === "mid" && img.getAttribute("data-type") === "trike";
      }).length,
      broken: Array.from(document.images).filter((im) => !im.complete || im.naturalWidth === 0).length,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });

  const url = BASE + "?car=venue&stroller=doona-liki-s5&rot=1";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await wait(2200);
  /* 히어로 카드의 도면을 화면 안에 — 상단 바 아래로 */
  await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const diag = hero && hero.querySelector(".diag");
    if (diag) diag.scrollIntoView({ block: "center" });
  });
  await wait(500);
  const p1 = await probe();
  await page.screenshot({ path: path.join(OUT, "v365-live-01-trike-mid90-rear.png") });
  report.steps.push({ step: "mid90-rear", shot: "v365-live-01-trike-mid90-rear.png", probe: p1 });

  /* 위에서 보기 탭 전환 — 위뷰 컷·상태도 함께 기록(스크린샷은 대표 1장만) */
  await page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const tab = hero && hero.querySelector('.diag-tab[data-view="top"]');
    if (tab) tab.click();
  });
  await wait(500);
  const p2 = await probe();
  report.steps.push({ step: "mid90-top", probe: p2 });
  report.url = url;

  await browser.close();
  fs.writeFileSync(path.join(OUT, "v365-live.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
