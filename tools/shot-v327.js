#!/usr/bin/env node
/**
 * v3.27 확인 — 390×844 라이브(또는 로컬)
 * 뒤에서 보기 눕히기(flat) 컷아웃 좌우 반전 수정 — 시청자를 향한 면이 컷을 정한다.
 *   ① 세우기         57×37  → 정면(front) 컷
 *   ② 눕히기         70×37  → 긴 옆면이 앞 → side 컷을 90° 눕힘(rot90)
 *   ③ 눕히기+90°회전 57×37  → 끝면이 앞 → flat 컷 (회전 없음)
 *   ④ 세우기+90°회전 37×37? → side 컷
 * 사용: node tools/shot-v327.js [outDir] [url]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HERO = '.stroller[data-id="oyster4"]';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v327-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], probes: {} };
  const base = URL0.replace(/\?.*$/, "");

  const rearSlide = async () => {
    await page.evaluate((s) => {
      const tab = document.querySelector(s + ' .diag-tab[data-view="rear"]');
      if (tab) tab.click();
      const slides = document.querySelector(s + " .diag-slides");
      if (slides) slides.scrollLeft = 0;
    }, HERO);
    await wait(450);
  };
  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };
  /* 패널을 화면 위쪽에 맞춘 뒤 뷰포트 그대로 찍는다 */
  const panelShot = async (name) => {
    await page.evaluate((s) => {
      const n = document.querySelector(s + " .diag-panel");
      if (n) window.scrollTo(0, n.getBoundingClientRect().top + window.scrollY - 70);
    }, HERO);
    await wait(500);
    await rearSlide();
    return shot(name);
  };

  /* 도면 상태를 수치로 남긴다 — 속성·박스·이미지 사각형 */
  const probe = () => page.evaluate(() => {
    const hero = document.querySelector('.stroller[data-id="oyster4"]');
    if (!hero) return null;
    const rear = hero.querySelector('.diag-slide[data-slide="rear"]');
    if (!rear) return null;
    const img = rear.querySelector('[data-el="stroller-photo"]');
    const box = rear.querySelector('[data-box="stroller"]');
    const label = rear.querySelector('[data-el="stroller-label"]');
    const g = img && img.closest("g[transform]");
    const n = (el, k) => el ? Math.round(parseFloat(el.getAttribute(k)) * 100) / 100 : null;
    const slides = hero.querySelector(".diag-slides");
    return {
      stance: img && img.getAttribute("data-stance"),
      cut: img && img.getAttribute("data-cutout"),
      align: img && img.getAttribute("data-align"),
      transform: (g && g.getAttribute("transform")) || "",
      href: img && img.getAttribute("href"),
      box: { w: n(box, "width"), h: n(box, "height"), cmX: n(box, "data-cm-x") },
      image: { w: n(img, "width"), h: n(img, "height") },
      label: label && label.textContent,
      slideView: slides && slides.getAttribute("data-view"),
      scrollLeft: slides && Math.round(slides.scrollLeft),
      pose: (() => { const b = hero.querySelector(".posechip.is-active[data-pose]"); return b && b.getAttribute("data-pose"); })(),
      rotBtn: !!hero.querySelector(".posechip--rot.is-active"),
      url: decodeURIComponent(location.search || "")
    };
  });

  await page.goto(base + "?car=carnival-ka4&q=" + encodeURIComponent("오이스터4") + "&pose=upright", { waitUntil: "load" });
  await wait(1700);
  await page.evaluate((s) => {
    const tab = document.querySelector(s + ' .diag-tab[data-view="rear"]');
    if (tab) tab.click();
  }, HERO);
  await wait(700);
  await rearSlide();

  const at = async (label, opts) => {
    if (opts) {
      await page.evaluate((o) => {
        const h = document.querySelector('.stroller[data-id="oyster4"]');
        if (!h) return;
        if (o.pose) {
          const b = h.querySelector('[data-pose="' + o.pose + '"]');
          if (b) b.click();
        }
        const rot = h.querySelector(".posechip--rot");
        const on = rot && rot.classList.contains("is-active");
        if (o.rot !== undefined && rot && on !== o.rot) rot.click();
      }, opts);
      await wait(2400);
      await rearSlide();
    }
    report.probes[label] = await probe();
  };

  await at("upright");
  await shot("v327-01-rear-upright.png");
  await panelShot("v327-01b-panel-upright.png");

  await at("flat", { pose: "flat", rot: false });
  await shot("v327-02-rear-flat.png");
  await panelShot("v327-02b-panel-flat.png");

  await at("flatRot", { pose: "flat", rot: true });
  await shot("v327-03-rear-flat-rot90.png");
  await panelShot("v327-03b-panel-flat-rot90.png");

  await at("uprightRot", { pose: "upright", rot: true });
  await shot("v327-04-rear-upright-rot90.png");
  await panelShot("v327-04b-panel-upright-rot90.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v327-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.probes).forEach((k) => {
    const x = report.probes[k];
    if (!x) { console.log(k, "null"); return; }
    console.log(k.padEnd(11), x.stance, x.cut, "align=" + x.align, "box=" + x.box.w + "×" + x.box.h,
      "label=" + x.label, x.href && x.href.split("/").pop(), (x.transform || "no-rot"));
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
