#!/usr/bin/env node
/**
 * v3.31 확인 — 390×844 로컬(또는 라이브)
 * 추가 짐 수량 스테퍼(− / +, 최대 4개)와 3D 2단 적층 도면을 실제 화면에서 확인한다.
 *   ① 스포티지(NQ5)+폭스5 → #sheet-cargo 에서 20인치 + 1 → 2개, 기저귀 가방 + 1 → 총 3/4개
 *      (스테퍼 화면 · 컨트롤 바 축약 · URL cargos=)
 *   ② 위에서 보기 — 다중 3개 + 2단 뱃지(기저귀 가방이 캐리어 위 z=40)
 *   ③ 뒤에서 보기 — 2단 짐이 아래 짐 높이에서 시작 · 안쪽 짐 반투명
 *   ④ 24인치 + 1 → 4/4개 최대 · 모든 + 비활성
 * 사용: node tools/shot-v331.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v331";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v331-profile")],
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
    const hero = document.querySelector(".stroller--hero") || document.querySelector('.stroller[data-id="bugaboo-fox5"]');
    const totalEl = document.getElementById("cargo-total");
    const badge = hero && hero.querySelector(".cbadge");
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
    const q = (sel) => (hero ? Array.from(hero.querySelectorAll(sel)) : []);
    const plusBtns = Array.from(document.querySelectorAll('#cargo-chips [data-cargo-step="1"]'));
    return {
      heroId: hero ? hero.dataset.id : null,
      carValue: txt(document.getElementById("ctrl-car-value")),
      cargoValue: txt(document.getElementById("ctrl-cargo-value")),
      total: txt(totalEl),
      totalData: totalEl ? totalEl.getAttribute("data-total") : null,
      badge: txt(badge),
      badgeId: badge ? badge.getAttribute("data-cargo-id") : null,
      badgeFit: !!badge && badge.classList.contains("cbadge--fit"),
      url: decodeURIComponent(location.search || ""),
      sheetOpen: document.getElementById("sheet-cargo").hidden === false,
      plusAllDisabled: plusBtns.length > 0 && plusBtns.every((b) => b.disabled),
      qtys: Array.from(document.querySelectorAll("#cargo-chips .cargo-step__qty")).map((e) => e.textContent).join(","),
      planCarriers: q('.diag-slide[data-slide="top"] [data-el="carrier"]').map((e) => e.getAttribute("data-cargo-id") + ":" + e.getAttribute("data-tier") + ":" + e.getAttribute("data-z")),
      rearCarriers: q('.diag-slide[data-slide="rear"] [data-el="carrier"]').map((e) => e.getAttribute("data-cargo-id") + ":" + e.getAttribute("data-tier") + ":" + e.getAttribute("data-z")),
      tierBadges: q('.diag-slide[data-slide="top"] [data-el="cargo-tier-text"]').map((e) => e.textContent),
      behind: q('.diag-slide[data-slide="rear"] [data-el="cargo-behind"]').length,
      view: (() => { const t = hero && hero.querySelector(".diag-tab.is-active[data-view]"); return t ? t.getAttribute("data-view") : null; })()
    };
  });

  await page.goto(base + "?car=sportage-nq5&q=" + encodeURIComponent("폭스5"), { waitUntil: "load" });
  await wait(900);
  report.steps.start = await readScreen();

  /* ① 추가 짐 시트 — 20인치 + 1, 기저귀 가방 + 1 → 3/4개 */
  await page.click("#ctrl-cargo");
  await wait(350);
  await page.click('#cargo-chips [data-cargo-step="1"][data-cargo-id="carry20"]');
  await wait(450);
  await page.click('#cargo-chips [data-cargo-step="1"][data-cargo-id="diaper-bag"]');
  await wait(550);
  report.steps.sheetStepper = await readScreen();
  await shot(TAG + "-01-sheet-cargo-stepper.png");

  /* ② 위에서 보기 — 다중 3개 + 2단 뱃지 */
  await page.click("#sheet-cargo .sheet__close");
  await wait(3000);   /* 마지막 스테퍼 토스트(2.8s)가 사라진 뒤 도면 캡처 */
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(500);
  report.steps.topMulti = await readScreen();
  await shot(TAG + "-02-top-multi-stack.png");

  /* ③ 뒤에서 보기 — 2단 짐 높이·안쪽 짐 반투명 */
  await page.click('.stroller--hero .diag-tab[data-view="rear"]');
  await wait(500);
  report.steps.rearMulti = await readScreen();
  await shot(TAG + "-03-rear-multi-stack.png");

  /* ④ 24인치 + 1 → 4/4개 최대(모든 + 비활성) */
  await page.click("#ctrl-cargo");
  await wait(350);
  await page.click('#cargo-chips [data-cargo-step="1"][data-cargo-id="carry24"]');
  await wait(550);
  report.steps.sheetMax4 = await readScreen();
  await shot(TAG + "-04-sheet-cargo-max4.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(14), "| cargo=" + s.cargoValue, "| total=" + s.total, "| qtys=" + s.qtys,
      "| badge=" + s.badge.slice(0, 44), "| plan=" + s.planCarriers.join(","), "| rear=" + s.rearCarriers.join(","),
      "| 2단=" + s.tierBadges.join(","), "| behind=" + s.behind, "| plusOff=" + s.plusAllDisabled);
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
