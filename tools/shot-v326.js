#!/usr/bin/env node
/**
 * v3.26 확인 — 390×844 라이브
 * 카니발(KA4) + 오이스터4 탑뷰에서 자세별 컷을 눈으로 확인한다.
 *  ① 세우기        → 3열 flat(위에서 본 상단·핸들바) 57×37 → 회전 없음
 *  ② 눕히기        → 1열 front(눕힌 앞면) 70×57 → 90° 돌려 넣음
 *  ③ 눕히기+90°회전 → front 그대로 57×70 → 회전 없음
 *  ④ 세우기+90°회전 → flat 을 돌려 37×57
 * 사용: node tools/shot-v326.js [outDir] [url]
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
const PANEL = HERO + " .diag-panel";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v326-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], probes: {} };
  const base = URL0.replace(/\?.*$/, "");

  const topSlide = async () => {
    await page.evaluate((s) => {
      const slides = document.querySelector(s + " .diag-slides");
      if (slides) slides.scrollLeft = (slides.clientWidth || 0) * 1;
    }, HERO);
    await wait(450);
  };
  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };
  /* 패널을 화면 위쪽에 맞춘 뒤 뷰포트 그대로 찍는다(captureBeyondViewport 는 중첩 스크롤·이미지를 놓친다) */
  const panelShot = async (name) => {
    await page.evaluate((s) => {
      const n = document.querySelector(s);
      if (n) window.scrollTo(0, n.getBoundingClientRect().top + window.scrollY - 70);
    }, PANEL);
    await wait(500);
    await topSlide();          /* 창 스크롤 뒤 슬라이더가 다시 스냅되므로 여기서 한 번 더 맞춘다 */
    return shot(name);
  };

  /* 도면 상태를 수치로 남긴다 — 속성·박스·이미지 사각형 */
  const probe = () => page.evaluate(() => {
    const top = document.querySelector('.stroller[data-id="oyster4"] .diag-slide[data-slide="top"]');
    if (!top) return null;
    const g = top.querySelector('[data-el="plan-stroller"]');
    const img = top.querySelector('[data-el="plan-stroller-photo"]');
    const box = top.querySelector('[data-box="plan-stroller"]');
    const slides = document.querySelector('.stroller[data-id="oyster4"] .diag-slides');
    const n = (el, k) => el ? Math.round(parseFloat(el.getAttribute(k)) * 100) / 100 : null;
    const r = g ? parseFloat(g.getAttribute("data-cutout-ratio")) : null;
    /* 실제로 그려진(눈에 보이는) 그림 크기 — meet + 그룹 회전 반영 */
    let drawn = null;
    const iw = n(img, "width"), ih = n(img, "height");
    if (iw && ih && r) {
      const dw = Math.min(iw, ih * r), dh = dw / r;
      const rot = g.getAttribute("data-rot90") === "1";
      drawn = { w: Math.round((rot ? dh : dw) * 10) / 10, h: Math.round((rot ? dw : dh) * 10) / 10, long: (rot ? dw : dh) > (rot ? dh : dw) ? "h" : "v" };
    }
    return {
      stance: g && g.getAttribute("data-stance"),
      cut: g && g.getAttribute("data-cutout"),
      rot90: g && g.getAttribute("data-rot90"),
      rotated: g && g.getAttribute("data-rotated"),
      transform: (g && g.getAttribute("transform")) || "",
      href: img && img.getAttribute("href"),
      ratio: r,
      box: { w: n(box, "width"), h: n(box, "height") },
      image: { w: iw, h: ih },
      drawn: drawn,
      slideView: slides && slides.getAttribute("data-view"),
      scrollLeft: slides && Math.round(slides.scrollLeft),
      pose: (() => { const b = document.querySelector('.stroller[data-id="oyster4"] .posechip.is-active[data-pose]'); return b && b.getAttribute("data-pose"); })(),
      url: decodeURIComponent(location.search || "")
    };
  });

  await page.goto(base + "?car=carnival-ka4&q=" + encodeURIComponent("오이스터4") + "&pose=upright", { waitUntil: "load" });
  await wait(1700);
  await page.evaluate(() => {
    const hero = document.querySelector('.stroller[data-id="oyster4"]');
    const tab = hero && hero.querySelector('.diag-tab[data-view="top"]');
    if (tab) tab.click();
  });
  await wait(900);
  await topSlide();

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
      await topSlide();
    }
    report.probes[label] = await probe();
  };

  await at("upright");
  await shot("v326-01-top-upright.png");
  await panelShot("v326-01b-panel-upright.png");

  await at("flat", { pose: "flat" });
  await shot("v326-02-top-flat.png");
  await panelShot("v326-02b-panel-flat.png");

  await at("flatRot", { pose: "flat", rot: true });
  await shot("v326-03-top-flat-rot90.png");
  await panelShot("v326-03b-panel-flat-rot90.png");

  await at("uprightRot", { pose: "upright", rot: true });
  await shot("v326-04-top-upright-rot90.png");
  await panelShot("v326-04b-panel-upright-rot90.png");

  /* 목록 카드(작은 도면)에서도 자세별 그림이 서로 다른지 */
  await at("listFlat", { pose: "flat", rot: false });
  await page.evaluate(() => window.scrollTo(0, 560));
  await wait(700);
  await shot("v326-05-list-flat.png");
  await at("listUpright", { pose: "upright" });
  await wait(700);
  await shot("v326-06-list-upright.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v326-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.probes).forEach((k) => {
    const x = report.probes[k];
    console.log(k.padEnd(11), x.stance, x.cut, "rot90=" + x.rot90, "rotated=" + x.rotated,
      "box=" + x.box.w + "×" + x.box.h, "drawn=" + (x.drawn && x.drawn.w + "×" + x.drawn.h), x.href.split("/").pop());
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
