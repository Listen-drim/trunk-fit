#!/usr/bin/env node
/**
 * v3.46 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 트라이크 끝면 컷 계측
 *  ① 스포티지 NQ5 + 두나 리키 S5 `뒤에서 보기 + 눕히기 + 90° 회전` → stroller-trike-flat-end.webp · flatEnd · 회전 없음
 *  ② 스포티지 NQ5 + 두나 리키 S5 `뒤에서 보기 + 눕히기`(기본) → stroller-trike-side.webp · side · rot90 유지
 *  ③ 스포티지 NQ5 + 두나 리키 S5 `위에서 보기 + 눕히기 + 90° 회전` → stroller-trike-front.webp · front 그대로(불변)
 * 사용: node tools/shot-v346.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v346";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v346-profile")],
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
    const rslide = q('.diag-slide[data-slide="rear"]');
    const planG = q('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
    const planImg = q('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
    const pbox = q('.diag-slide[data-slide="top"] [data-box="plan-stroller"]');
    const attr = (el, k) => el ? el.getAttribute(k) : null;
    const box = (el) => el ? { w: +el.getAttribute("width"), h: +el.getAttribute("height") } : null;
    const imgs = Array.from(document.images).map((im) => ({ src: im.getAttribute("src"), ok: im.complete && im.naturalWidth > 0, nw: im.naturalWidth, nh: im.naturalHeight }));
    const slides = q(".diag-slides");
    return {
      heroId: hero.dataset.id,
      heroName: ((q(".stroller__brand") || {}).textContent || "") + " " + ((q(".stroller__name") || {}).textContent || ""),
      view: slides ? slides.getAttribute("data-view") : null,
      rear: rear ? { href: attr(rear, "href"), cut: attr(rear, "data-cutout"), type: attr(rear, "data-type"), stance: attr(rear, "data-stance"),
        align: attr(rear, "data-align"), sx: attr(rear, "data-fit-sx"), sy: attr(rear, "data-fit-sy") } : null,
      rearBox: box(rbox),
      rearHasRotate90: rslide ? /<g transform="rotate\(90 /.test(rslide.innerHTML) : null,
      plan: planG ? { cut: attr(planG, "data-cutout"), type: attr(planG, "data-stroller-type"), rot90: attr(planG, "data-rot90"),
        href: attr(planImg, "href"), sx: attr(planImg, "data-fit-sx"), sy: attr(planImg, "data-fit-sy") } : null,
      planBox: box(pbox),
      url: decodeURIComponent(location.search || ""),
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      flatEndImg: imgs.filter((i) => /stroller-trike-flat-end\.webp/.test(i.src || ""))
    };
  });

  const q46 = "?car=sportage-nq5&q=" + encodeURIComponent("리키");

  /* ① 뒤에서 보기 + 눕히기 + 90° 회전 */
  await open(q46 + "&pose=flat&rot=1");
  report.steps.end = await probe();
  await shot(TAG + "-01-liki-flat-rot-rear.png");

  /* ③ 같은 상태에서 위에서 보기 탭으로 전환 (눕히기 + 90° 회전 유지) */
  await page.evaluate(() => { const b = document.querySelector('.stroller--hero .diag-tab[data-view="top"]'); if (b) b.click(); });
  await wait(500);
  await settle();
  report.steps.planFlatRot = await probe();
  await shot(TAG + "-03-liki-flat-rot-top.png");

  /* ② 뒤에서 보기 + 눕히기(기본) */
  await open(q46 + "&pose=flat");
  report.steps.base = await probe();
  await shot(TAG + "-02-liki-flat-rear.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
