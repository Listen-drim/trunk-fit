#!/usr/bin/env node
/**
 * v3.50 확인 — 390×844 로컬(또는 라이브) 스크린샷 + 쿠팡 X-MAS B안 가로형 미니 카드 계측
 *  ① 대가성 문구 바로 아래 B안 미니 카드(높이 ~88px · 64×64 썸네일 · 보기 ›) 렌더·링크·계측
 *  ② 카드가 화면에 보이도록 스크롤한 캡처
 *  ③ 만료(2026-12-26 00:00 KST) 시뮬레이션 — 카드가 자동으로 사라지는지 확인
 * 사용: node tools/shot-v350.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v350";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v350-profile")],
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
    const disc = document.getElementById("disclosure");
    const promo = document.getElementById("promo-xmas");
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const rect = (el) => el ? (() => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })() : null;
    const css = (el, p) => el ? getComputedStyle(el)[p] : null;
    const thumb = promo ? promo.querySelector(".promo-card__thumb") : null;
    const cta = promo ? promo.querySelector(".promo-card__cta") : null;
    const imgs = Array.from(document.images).map((im) => ({ src: im.getAttribute("src"), ok: im.complete && im.naturalWidth > 0, nw: im.naturalWidth, nh: im.naturalHeight }));
    return {
      badge: (document.getElementById("data-badge") || {}).textContent,
      title: (document.getElementById("result-title") || {}).textContent,
      disclosure: disc ? { text: disc.textContent.replace(/\s+/g, " ").trim(), rect: rect(disc), next: disc.nextElementSibling ? disc.nextElementSibling.className : null } : null,
      promo: promo ? {
        tag: promo.tagName, href: promo.getAttribute("href"), target: promo.getAttribute("target"), rel: promo.getAttribute("rel"),
        dataPromo: promo.getAttribute("data-promo"),
        text: promo.textContent.replace(/\s+/g, " ").trim(),
        titleText: (promo.querySelector(".promo-card__title") || {}).textContent,
        subText: (promo.querySelector(".promo-card__sub") || {}).textContent,
        ctaText: (promo.querySelector(".promo-card__cta") || {}).textContent,
        rect: rect(promo), cssPosition: css(promo, "position"), cssDisplay: css(promo, "display"),
        thumb: thumb ? { src: thumb.getAttribute("src"), rect: rect(thumb), nw: thumb.naturalWidth, nh: thumb.naturalHeight, radius: css(thumb, "borderRadius") } : null,
        cta: cta ? { rect: rect(cta), bg: css(cta, "backgroundColor"), color: css(cta, "color") } : null,
        nextAfterPromo: promo.nextElementSibling ? promo.nextElementSibling.className : null
      } : null,
      heroId: hero ? hero.dataset.id : null,
      heroRect: rect(hero),
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      brokenImgs: imgs.filter((i) => !i.ok && /\.(webp|png|jpg)$/i.test(i.src || "")).map((i) => i.src),
      now: new Date().toString()
    };
  });

  /* ① 기본: 스포티지 NQ5 + 요요3 — 대가성 문구 + B안 미니 카드 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("요요3"));
  report.steps.top = await probe();
  await shot(TAG + "-01-top.png");

  /* ② 카드가 화면 중앙에 오도록 스크롤한 캡처 */
  await page.evaluate(() => {
    const el = document.getElementById("disclosure");
    if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 90));
  });
  await wait(350);
  report.steps.promoScrolled = await probe();
  await shot(TAG + "-02-promo-card.png");

  /* ③ 만료 시뮬레이션(2026-12-26 00:00 KST) — 카드 자동 숨김 */
  const EXP = Date.parse("2026-12-26T00:00:00+09:00");
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await p2.evaluateOnNewDocument((exp) => { const OrigDate = Date; Date.now = () => exp; }, EXP);
  await p2.goto(base + "?car=sportage-nq5&q=" + encodeURIComponent("요요3"), { waitUntil: "load" });
  await wait(1200);
  await p2.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; const el = document.getElementById("disclosure"); if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 90)); });
  await wait(400);
  report.steps.expired = await p2.evaluate(() => {
    const disc = document.getElementById("disclosure");
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    return {
      hasPromo: !!document.getElementById("promo-xmas"),
      disclosureNext: disc && disc.nextElementSibling ? disc.nextElementSibling.className : null,
      heroId: hero ? hero.dataset.id : null,
      now: new Date().toString()
    };
  });
  await p2.screenshot({ path: path.join(OUT, TAG + "-03-expired.png") });
  report.shots.push(path.join(OUT, TAG + "-03-expired.png"));
  await p2.close();

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
