#!/usr/bin/env node
/**
 * v3.44 확인 — 390×844 로컬(또는 라이브) 스크린샷
 *  ① 트라이크 필터 시트(유형 칩 5개 · '트라이크' 선택 → 10종 결과 보기 → 10종 목록)
 *  ② 스포티지 NQ5 + 타보 트래블러 S4 세우기 — 뒤에서 보기 · 위에서 보기(trike 윗모습)
 *  ③ 스포티지 NQ5 + 올보르 앨빈 트라이크 세우기 — 뒤에서 보기
 *  ④ 스포티지 NQ5 + 에이블 유모카 플러스 세우기 — 뒤에서 보기
 * 사용: node tools/shot-v344.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v344";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v344-profile")],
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
  const fonts = () => page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1500);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(250);
    await fonts();
    await wait(300);
  };

  /* 도면 계측 — 히어로 카드의 뒤·위 도면 컷 속성 */
  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    if (!hero) return null;
    const rear = hero.querySelector(".diag-slide[data-slide=\"rear\"] [data-el=\"stroller-photo\"]");
    const rbox = hero.querySelector(".diag-slide[data-slide=\"rear\"] [data-box=\"stroller\"]");
    const planG = hero.querySelector(".diag-slide[data-slide=\"top\"] [data-el=\"plan-stroller\"]");
    const planImg = hero.querySelector(".diag-slide[data-slide=\"top\"] [data-el=\"plan-stroller-photo\"]");
    const pbox = hero.querySelector(".diag-slide[data-slide=\"top\"] [data-box=\"plan-stroller\"]");
    const attr = (el, k) => el ? el.getAttribute(k) : null;
    const box = (el) => el ? { w: +el.getAttribute("width"), h: +el.getAttribute("height") } : null;
    return {
      heroId: hero.dataset.id,
      heroBrand: (hero.querySelector(".stroller__brand") || {}).textContent || "",
      view: (hero.querySelector(".diag-slides") || {}).getAttribute && hero.querySelector(".diag-slides").getAttribute("data-view"),
      rear: rear ? { href: attr(rear, "href"), cut: attr(rear, "data-cutout"), type: attr(rear, "data-type"), stance: attr(rear, "data-stance"),
        align: attr(rear, "data-align"), sx: attr(rear, "data-fit-sx"), sy: attr(rear, "data-fit-sy") } : null,
      rearBox: box(rbox),
      plan: planG ? { cut: attr(planG, "data-cutout"), type: attr(planG, "data-stroller-type"), rot90: attr(planG, "data-rot90"),
        ratio: attr(planG, "data-cutout-ratio"), href: attr(planImg, "href"), sx: attr(planImg, "data-fit-sx"), sy: attr(planImg, "data-fit-sy") } : null,
      planBox: box(pbox),
      badge: (document.getElementById("data-badge") || {}).textContent || "",
      url: decodeURIComponent(location.search || "")
    };
  });

  /* ① 필터 시트 — 유형 칩에 트라이크, 선택 시 10종 결과 보기 → 목록 */
  await open("?car=sportage-nq5");
  await page.click("#ctrl-filter");
  await wait(500);
  const typeChips = await page.evaluate(() => Array.from(document.querySelectorAll("#filter-type .chip")).map((c) => c.dataset.type + ((c.querySelector(".chip__ico svg")) ? "+ico" : "")));
  report.steps.typeChips = typeChips;
  await page.evaluate(() => {
    const c = Array.from(document.querySelectorAll("#filter-type .chip")).find((x) => x.dataset.type === "트라이크");
    if (c) c.click();
  });
  await wait(500);
  report.steps.filterFoot = await page.evaluate(() => (document.getElementById("apply-filter") || {}).textContent || "");
  report.steps.filterSheetOpen = await page.evaluate(() => !document.getElementById("sheet-filter").hidden);
  await shot(TAG + "-01-trike-filter-sheet.png");
  await page.click("#apply-filter");
  await wait(700);
  report.steps.filteredCards = await page.evaluate(() => Array.from(document.querySelectorAll(".stroller")).map((c) => c.dataset.id));
  await page.evaluate(() => { const r = document.getElementById("results"); if (r) window.scrollTo(0, r.getBoundingClientRect().top + window.scrollY - 8); });
  await wait(400);
  await fonts();
  await shot(TAG + "-02-trike-filter-list.png");

  /* ② 스포티지 NQ5 + 타보 트래블러 S4 세우기 — 뒤에서 보기 → 위에서 보기 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("트래블러 S4") + "&pose=upright");
  report.steps.tavoS4UprightRear = await probe();
  await shot(TAG + "-03-tavo-s4-upright-rear.png");
  await page.evaluate(() => { const b = document.querySelector(".stroller--hero .diag-tab[data-view=\"top\"]"); if (b) b.click(); });
  await wait(500);
  await fonts();
  await wait(300);
  report.steps.tavoS4UprightTop = await probe();
  await page.evaluate(() => { const p = document.querySelector(".stroller--hero .diag-panel"); if (p) window.scrollTo(0, p.getBoundingClientRect().top + window.scrollY - 60); });
  await wait(300);
  await shot(TAG + "-04-tavo-s4-upright-top.png");

  /* ③ 스포티지 NQ5 + 올보르 앨빈 트라이크 세우기 — 뒤에서 보기 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("앨빈") + "&pose=upright");
  report.steps.aalborgAlvinUprightRear = await probe();
  await shot(TAG + "-05-aalborg-alvin-upright-rear.png");

  /* ④ 스포티지 NQ5 + 에이블 유모카 플러스 세우기 — 뒤에서 보기 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("유모카 플러스") + "&pose=upright");
  report.steps.ableYumocaPlusUprightRear = await probe();
  await shot(TAG + "-06-able-yumoca-plus-upright-rear.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
