#!/usr/bin/env node
/**
 * v3.42 확인 — 390×844 로컬(또는 라이브) 스크린샷
 *  ① 스포티지 R + 뉴퀴드2 — 보조 배지 왼쪽(제목 아래) 이동, 도면 위아래 여백 균형(위 14/아래 14 · 상단 16.02px · 라벨 아래 17px),
 *     연한 초록 채움(7%) + 눕히기 정중앙 정렬 + 미세 비율 보정(≤1.15×) 확인
 *  ② 스포티지 NQ5 + 요요3 세우기 — 바닥 밀착(xMidYMax) + 미세 비율 보정 확인
 * 사용: node tools/shot-v342.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v342";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v342-profile")],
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
    await wait(1500);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(250);
  };

  /* 카드 머리(배지) + 도면 계측 */
  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    if (!hero) return null;
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
    const right = hero.querySelector(".stroller__badges");
    const tags = hero.querySelector(".stroller__tags");
    const rear = hero.querySelector("svg.diag--rear");
    const vb = rear ? rear.viewBox.baseVal : null;
    const photo = rear && rear.querySelector('[data-el="body-photo"]');
    const sImg = rear && rear.querySelector('[data-el="stroller-photo"]');
    const sBox = rear && rear.querySelector('[data-box="stroller"]');
    const texts = rear ? Array.from(rear.querySelectorAll("text")) : [];
    const maxTextY = texts.reduce((m, t) => Math.max(m, parseFloat(t.getAttribute("y")) || 0), 0);
    const panel = hero.querySelector(".diag-panel");
    return {
      heroId: hero.dataset.id,
      rightCol: right ? Array.from(right.children).map((e) => e.className + ":" + e.textContent.trim()) : null,
      leftTags: tags ? Array.from(tags.children).map((e) => e.className + ":" + e.textContent.trim()) : null,
      leftTagsParent: tags && tags.parentElement ? tags.parentElement.className : null,
      rightRect: r(right), tagsRect: r(tags), topRect: r(hero.querySelector(".stroller__top")),
      panelRect: r(panel), svgRear: r(rear), svgViewBox: vb ? { w: Math.round(vb.width * 10) / 10, h: Math.round(vb.height * 10) / 10 } : null,
      photoTopGap: photo ? Math.round(parseFloat(photo.getAttribute("y")) * 10) / 10 : null,
      photoBottomGap: photo && vb ? Math.round((vb.height - parseFloat(photo.getAttribute("y")) - parseFloat(photo.getAttribute("height"))) * 10) / 10 : null,
      belowText: vb ? Math.round((vb.height - maxTextY) * 10) / 10 : null,
      strollerBox: sBox ? { fill: sBox.getAttribute("fill"), stroke: sBox.getAttribute("stroke"), w: sBox.getAttribute("width"), h: sBox.getAttribute("height") } : null,
      strollerImg: sImg ? {
        par: sImg.getAttribute("preserveAspectRatio"), cut: sImg.getAttribute("data-cutout"), stance: sImg.getAttribute("data-stance"),
        sx: sImg.getAttribute("data-fit-sx"), sy: sImg.getAttribute("data-fit-sy"), transform: sImg.getAttribute("transform"),
        x: sImg.getAttribute("x"), y: sImg.getAttribute("y"), w: sImg.getAttribute("width"), h: sImg.getAttribute("height")
      } : null,
      cssPanelPad: panel ? getComputedStyle(panel).padding : null,
      url: decodeURIComponent(location.search || "")
    };
  });

  /* ① 스포티지 R + 뉴퀴드2 (뒤에서 보기 · 자동 → 눕히기) */
  await open("?car=kia-sportage-sl&q=" + encodeURIComponent("뉴퀴드2"));
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await wait(400);
  report.steps.sportageR = await probe();
  await shot(TAG + "-01-sportage-r-quid2.png");

  /* ② 스포티지 NQ5 + 요요3 세우기 */
  await open("?car=sportage-nq5&q=" + encodeURIComponent("요요3") + "&pose=upright");
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await wait(400);
  report.steps.sportageNq5 = await probe();
  await shot(TAG + "-02-sportage-nq5-yoyo3-upright.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
