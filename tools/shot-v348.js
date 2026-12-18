#!/usr/bin/env node
/**
 * v3.48 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 해치백·왜건 전용 트렁크 사진 계측
 *  ① 폭스바겐 골프 8세대(해치백) + 스토케 요요3 `뒤에서 보기` → trunk-hatch.webp · data-body-type=hatch
 *  ② 볼보 V60 1세대(왜건) + 스토케 요요3 `뒤에서 보기` → trunk-hatch.webp · hatch
 *  ③ 기존 세단(쏘나타) + 스토케 요요3 `뒤에서 보기` → trunk-sedan.webp · sedan (불변 확인)
 * 사용: node tools/shot-v348.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v348";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v348-profile")],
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
    const rearSlide = q('.diag-slide[data-slide="rear"]');
    const bodyImg = q('.diag-slide[data-slide="rear"] [data-el="body-photo"]');
    const cavity = q('.diag-slide[data-slide="rear"] [data-el="cavity"]');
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
    const caption = rearSlide ? ((rearSlide.innerHTML.match(/<text[^>]*font-size="9"[^>]*>([^<]*)</) || [])[1] || null) : null;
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
      bodyPhoto: bodyImg ? {
        href: attr(bodyImg, "href"), bodyType: attr(bodyImg, "data-body-type"), open: attr(bodyImg, "data-open"),
        x: +bodyImg.getAttribute("x"), y: +bodyImg.getAttribute("y"),
        w: +bodyImg.getAttribute("width"), h: +bodyImg.getAttribute("height")
      } : null,
      cavity: cavity ? { x: +cavity.getAttribute("x"), y: +cavity.getAttribute("y"), w: +cavity.getAttribute("width"), h: +cavity.getAttribute("height"), cmW: attr(cavity, "data-cm-w") } : null,
      caption,
      rear: rear ? { href: attr(rear, "href"), cut: attr(rear, "data-cutout"), type: attr(rear, "data-type"), stance: attr(rear, "data-stance"), align: attr(rear, "data-align") } : null,
      rearBox: box(rbox),
      plan: planG ? { cut: attr(planG, "data-cutout"), type: attr(planG, "data-stroller-type"), rot90: attr(planG, "data-rot90"), href: attr(planImg, "href") } : null,
      planBox: box(pbox),
      url: decodeURIComponent(location.search || ""),
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      brokenImgs: imgs.filter((i) => !i.ok && /\.(webp|png|jpg)$/i.test(i.src || "")).map((i) => i.src)
    };
  });

  /* ① 폭스바겐 골프 8세대(해치백) + 스토케 요요3 (뒤에서 보기) */
  await open("?car=vw-golf8&q=" + encodeURIComponent("요요3"));
  report.steps.golf = await probe();
  await shot(TAG + "-01-golf-yoyo3.png");

  /* ② 볼보 V60 1세대(왜건) + 스토케 요요3 (뒤에서 보기) */
  await open("?car=volvo-v60-1&q=" + encodeURIComponent("요요3"));
  report.steps.v60 = await probe();
  await shot(TAG + "-02-v60-yoyo3.png");

  /* ③ 기존 세단(쏘나타) + 스토케 요요3 (뒤에서 보기) — 불변 확인 */
  await open("?car=sonata&q=" + encodeURIComponent("요요3"));
  report.steps.sonata = await probe();
  await shot(TAG + "-03-sonata-yoyo3.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
