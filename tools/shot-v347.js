#!/usr/bin/env node
/**
 * v3.47 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 지프 랭글러 4도어(JL) 계측
 *  ① 지프 랭글러 (JL 4도어) + 스토케 요요3 `뒤에서 보기` → 차량 정보 102×90×90.2 · 출처 · 히어로 카드
 *  ② 지프 랭글러 (JL 4도어) + 부가부 폭스5 `위에서 보기` → 탑뷰 컷·박스 계측
 * 사용: node tools/shot-v347.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v347";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v347-profile")],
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
  const settle = async () => {
    await wait(450);
    await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
    await wait(250);
  };
  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1500);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(250);
    await settle();
  };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    if (!hero) return null;
    const q = (s) => hero.querySelector(s);
    const rear = q('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
    const rbox = q('.diag-slide[data-slide="rear"] [data-box="stroller"]');
    const planG = q('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
    const planImg = q('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
    const pbox = q('.diag-slide[data-slide="top"] [data-box="plan-stroller"]');
    const attr = (el, k) => el ? el.getAttribute(k) : null;
    const box = (el) => el ? { w: +el.getAttribute("width"), h: +el.getAttribute("height") } : null;
    const info = document.getElementById("car-info");
    const src = document.querySelector("#car-info .info__src a");
    const dims = Array.from(document.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/");
    const slides = q(".diag-slides");
    const imgs = Array.from(document.images).map((im) => ({ src: im.getAttribute("src"), ok: im.complete && im.naturalWidth > 0, nw: im.naturalWidth, nh: im.naturalHeight }));
    return {
      badge: (document.getElementById("data-badge") || {}).textContent,
      title: (document.getElementById("result-title") || {}).textContent,
      carInfoTitle: ((document.querySelector("#car-info .info__title") || {}).textContent || "").trim(),
      dims,
      dimsText: ((document.querySelector("#car-info .info__dims") || {}).textContent || "").replace(/\s+/g, " ").trim(),
      sourceLabel: src ? src.textContent : null,
      sourceHref: src ? src.getAttribute("href") : null,
      infoHidden: info ? info.hidden : null,
      heroId: hero.dataset.id,
      heroName: ((q(".stroller__brand") || {}).textContent || "") + " " + ((q(".stroller__name") || {}).textContent || ""),
      view: slides ? slides.getAttribute("data-view") : null,
      verdict: ((q(".cbadge") || {}).textContent || "").replace(/\s+/g, " ").trim(),
      rear: rear ? { href: attr(rear, "href"), cut: attr(rear, "data-cutout"), type: attr(rear, "data-type"), stance: attr(rear, "data-stance"), align: attr(rear, "data-align") } : null,
      rearBox: box(rbox),
      plan: planG ? { cut: attr(planG, "data-cutout"), type: attr(planG, "data-stroller-type"), rot90: attr(planG, "data-rot90"), href: attr(planImg, "href") } : null,
      planBox: box(pbox),
      url: decodeURIComponent(location.search || ""),
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      brokenImgs: imgs.filter((i) => !i.ok && /\.(webp|png|jpg)$/i.test(i.src || "")).map((i) => i.src)
    };
  });

  /* ① 지프 랭글러 + 스토케 요요3 (뒤에서 보기) */
  await open("?car=jeep-wrangler-jl&q=" + encodeURIComponent("요요3"));
  report.steps.yoyo3 = await probe();
  await shot(TAG + "-01-jeep-yoyo3.png");

  /* ② 지프 랭글러 + 부가부 폭스5 (위에서 보기) */
  await open("?car=jeep-wrangler-jl&q=" + encodeURIComponent("폭스5"));
  report.steps.fox5Rear = await probe();
  await page.evaluate(() => { const b = document.querySelector('.stroller--hero .diag-tab[data-view="top"]'); if (b) b.click(); });
  await wait(500);
  await settle();
  report.steps.fox5Top = await probe();
  await shot(TAG + "-02-jeep-fox5-top.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
