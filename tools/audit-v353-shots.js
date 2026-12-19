#!/usr/bin/env node
/**
 * v3.53 시각 감사 — 지정 차종·유모차의 히어로 카드 도면(뒤/위 × 0°/90°)을 추가 짐 5종마다 캡처.
 * 사용: node tools/audit-v353-shots.js <car> <stroller> <outPrefix> [baseUrl]
 *   → browser/<prefix>-<cargo>-<view>-<rot>.png (도면 패널만) + browser/<prefix>.json
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const CAR = process.argv[2] || "sportage-nq5";
const STROLLER = process.argv[3] || "bugaboo-fox5";
const PREFIX = process.argv[4] || "v353-audit";
const URL0 = process.argv[5] || "file://" + path.join(ROOT, "index.html");
const OUT = path.join(ROOT, "browser");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CARGOES = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v353-audit")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = URL0.replace(/\?.*$/, "");
  const report = { car: CAR, stroller: STROLLER, errors, rows: [] };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".herofit .stroller");
    if (!hero) return { hero: false };
    const activeView = hero.querySelector(".diag-slides").getAttribute("data-view");
    const panel = hero.querySelector(".diag-panel");
    const root = activeView === "top" ? hero.querySelector(".diag-panel__plan") : hero.querySelector(".diag-panel__rear");
    const svg = root.querySelector("svg.diag");
    const imgs = Array.from(svg.querySelectorAll('image[data-el="carrier"], image[data-el="cargo-photo"]')).map((im) => {
      const g = im.closest("g[data-el='cargo-photo-wrap']");
      const r = im.getBoundingClientRect();
      return {
        href: (im.getAttribute("href") || "").split("/").pop(), cut: im.getAttribute("data-cut"),
        kind: im.getAttribute("data-cargo-kind"), cutRatio: +(im.getAttribute("data-cut-ratio") || 0),
        x: +im.getAttribute("x"), y: +im.getAttribute("y"), w: +im.getAttribute("width"), h: +im.getAttribute("height"),
        cmW: im.getAttribute("data-w"), cmH: im.getAttribute("data-h"),
        rot90: g ? g.getAttribute("data-rot90") : null,
        gTransform: g ? g.getAttribute("transform") : null,
        screen: { w: Math.round(r.width), h: Math.round(r.height) }
      };
    });
    const boxes = Array.from(svg.querySelectorAll('rect[data-el="carrier"]')).map((r) => {
      const b = r.getBoundingClientRect();
      return { x: +r.getAttribute("x"), y: +r.getAttribute("y"), w: +r.getAttribute("width"), h: +r.getAttribute("height"),
        screen: { w: Math.round(b.width), h: Math.round(b.height) } };
    });
    const pose = (hero.querySelector(".posechip.is-active[data-pose]") || { dataset: {} }).dataset.pose;
    const rot = !!(hero.querySelector(".posechip--rot.is-active"));
    const pr = panel.getBoundingClientRect();
    return { hero: true, view: activeView, pose, rot, imgs, boxes, panel: { x: pr.x, y: pr.y, w: pr.width, h: pr.height } };
  });

  for (const cargo of CARGOES) {
    const url = base + "?car=" + CAR + "&stroller=" + STROLLER + "&cargo=" + cargo;
    await page.goto(url, { waitUntil: "load" });
    await wait(1000);
    for (const view of ["rear", "top"]) {
      await page.evaluate((v) => {
        const b = document.querySelector('.herofit .stroller .diag-tab[data-view="' + v + '"]');
        if (b) b.click();
      }, view);
      await wait(350);
      for (const rot of [false, true]) {
        const isRot = await page.evaluate(() => !!document.querySelector('.herofit .stroller .posechip--rot.is-active'));
        if (isRot !== rot) {
          await page.evaluate(() => { const b = document.querySelector('.herofit .stroller .posechip--rot'); if (b) b.click(); });
          await wait(350);
        }
        // 회전 후 보기 탭이 뒤로 돌아갔으면 다시 원하는 탭으로
        await page.evaluate((v) => {
          const h = document.querySelector('.herofit .stroller');
          const cur = h.querySelector('.diag-slides').getAttribute('data-view');
          if (cur !== v) { const b = h.querySelector('.diag-tab[data-view="' + v + '"]'); if (b) b.click(); }
        }, view);
        await wait(250);
        await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
        await wait(200);
        await page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.hidden = true; });
        // 보기 탭을 확실히 맞추고(순간 이동) 슬라이드 스크롤을 고정한 뒤 패널만 crop 캡처
        await page.evaluate((v) => {
          const h = document.querySelector(".herofit .stroller");
          const slides = h.querySelector(".diag-slides");
          const b = h.querySelector('.diag-tab[data-view="' + v + '"]');
          if (b && !b.classList.contains("is-active")) b.click();
          slides.style.scrollSnapType = "none";
          slides.scrollLeft = v === "top" ? (slides.clientWidth || 0) : 0;
        }, view);
        await wait(700);
        await page.evaluate((v) => {
          const h = document.querySelector(".herofit .stroller");
          const slides = h.querySelector(".diag-slides");
          slides.scrollLeft = v === "top" ? (slides.clientWidth || 0) : 0;
        }, view);
        await wait(200);
        const p = await probe();
        const name = PREFIX + "-" + cargo + "-" + view + "-" + (rot ? "90" : "0") + ".png";
        const clip = await page.evaluate(() => {
          const h = document.querySelector(".herofit .stroller");
          h.querySelector(".diag-panel").scrollIntoView({ block: "center" });
          return true;
        });
        await page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.hidden = true; });
        await wait(150);
        const crop = await page.evaluate((v) => {
          const h = document.querySelector(".herofit .stroller");
          const sl = v === "top" ? h.querySelector(".diag-panel__plan") : h.querySelector(".diag-panel__rear");
          const r = sl.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }, view);
        await page.screenshot({ path: path.join(OUT, name) });
        report.rows.push({ cargo, view, rot, name, crop, ...p });
      }
      await page.evaluate(() => {
        const b = document.querySelector('.herofit .stroller .posechip--rot');
        if (b && b.classList.contains("is-active")) b.click();
      });
      await wait(200);
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, PREFIX + ".json"), JSON.stringify(report, null, 2));
  console.log("rows", report.rows.length, "errors", errors.length);
})().catch((e) => { console.error(e); process.exit(1); });
