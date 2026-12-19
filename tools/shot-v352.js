#!/usr/bin/env node
/**
 * v3.52 확인 — 쌍둥이 누끼(닫힌 순백 제거)·눕히기 0°/90° 이미지 분리 핫픽스 라이브/로컬 캡처
 *  사용: node tools/shot-v352.js [outDir] [url] [prefix]
 *   · 390×844: ① 눕히기 + 0° · 뒤에서 보기 (flat.webp · 77×32)
 *              ② 눕히기 + 90° · 뒤에서 보기 (side.webp 회전 · 57×32)
 *              ③ 세우기 · 뒤에서 보기 (front.webp)
 *   · 각 단계의 이미지 href·data-cutout·data-align·rot90·박스 치수·깨진 이미지·가로 넘침을 JSON 으로 남긴다.
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v352";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DEEPLINK = "?car=sportage-nq5&stroller=inglesina-twin-sketch";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v352-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], steps: {} };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (p, name) => {
    const fp = path.join(OUT, name);
    await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.hidden = true; });
    await p.screenshot({ path: fp });
    report.shots.push(fp);
    return fp;
  };
  const settle = async (p) => {
    await wait(450);
    await p.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
    await wait(250);
  };
  const click = async (p, sel) => {
    const ok = await p.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, sel);
    await wait(450);
    return ok;
  };
  const heroProbe = (p) => p.evaluate(() => {
    const hero = document.querySelector(".herofit .stroller");
    const rear = hero && hero.querySelector(".diag-panel__rear");
    const plan = hero && hero.querySelector(".diag-panel__plan");
    const imgOf = (root) => {
      const im = root && root.querySelector('image[data-el="stroller-photo"], image[data-el="plan-stroller-photo"]');
      if (!im) return null;
      const pg = root.querySelector('g[data-el="plan-stroller"]');
      return {
        href: im.getAttribute("href"), cutout: im.getAttribute("data-cutout"), type: im.getAttribute("data-type"),
        stance: im.getAttribute("data-stance"), align: im.getAttribute("data-align"),
        rot90: pg ? pg.getAttribute("data-rot90") : null, rotate: /rotate\(90 /.test(root.innerHTML),
        natural: { w: im.getAttribute("width"), h: im.getAttribute("height") }
      };
    };
    const imgs = Array.from(document.images).map((im) => ({ src: im.getAttribute("src"), ok: im.complete && im.naturalWidth > 0 }));
    return {
      heroId: hero ? hero.dataset.id : null,
      pose: (hero && hero.querySelector(".posechip.is-active[data-pose]") || { dataset: {} }).dataset.pose,
      rotActive: !!(hero && hero.querySelector(".posechip--rot.is-active")),
      view: hero && hero.querySelector(".diag-slides") ? hero.querySelector(".diag-slides").getAttribute("data-view") : null,
      rear: imgOf(rear),
      plan: imgOf(plan),
      rearText: rear ? rear.textContent.replace(/\s+/g, " ").trim().slice(0, 160) : null,
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      brokenImgs: imgs.filter((i) => !i.ok && /\.(webp|png|jpg)(\?|$)/i.test(i.src || "")).map((i) => i.src)
    };
  });

  await page.goto(base + DEEPLINK, { waitUntil: "load" });
  await wait(1500);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
  await wait(250);
  await settle(page);
  report.steps.initial = await heroProbe(page);

  const scrollHero = () => page.evaluate(() => {
    const h = document.querySelector(".herofit .stroller");
    if (h) window.scrollTo(0, Math.max(0, h.getBoundingClientRect().top + window.scrollY - 8));
  });

  /* ① 눕히기 0° · 뒤에서 보기 */
  await click(page, ".herofit .stroller [data-pose=\"flat\"]");
  if (await page.evaluate(() => !!document.querySelector(".herofit .stroller .posechip--rot.is-active"))) {
    await click(page, ".herofit .stroller .posechip--rot");
  }
  await click(page, ".herofit .stroller .diag-tab[data-view=\"rear\"]");
  await settle(page);
  await scrollHero();
  await wait(250);
  await shot(page, TAG + "-01-inglesina-flat-0-rear.png");
  report.steps.flat0Rear = await heroProbe(page);

  /* ② 눕히기 90° · 뒤에서 보기 */
  await click(page, ".herofit .stroller .posechip--rot");
  await click(page, ".herofit .stroller .diag-tab[data-view=\"rear\"]");
  await settle(page);
  await shot(page, TAG + "-02-inglesina-flat-90-rear.png");
  report.steps.flat90Rear = await heroProbe(page);

  /* ③ 세우기 · 뒤에서 보기 */
  await click(page, ".herofit .stroller [data-pose=\"upright\"]");
  if (await page.evaluate(() => !!document.querySelector(".herofit .stroller .posechip--rot.is-active"))) {
    await click(page, ".herofit .stroller .posechip--rot");
  }
  await click(page, ".herofit .stroller .diag-tab[data-view=\"rear\"]");
  await settle(page);
  await shot(page, TAG + "-03-inglesina-upright-rear.png");
  report.steps.uprightRear = await heroProbe(page);

  await browser.close();
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    shots: report.shots.length, errors: report.errors,
    steps: Object.fromEntries(Object.entries(report.steps).map(([k, v]) => [k, {
      pose: v.pose, rotActive: v.rotActive, view: v.view,
      rear: v.rear && { href: v.rear.href, cutout: v.rear.cutout, align: v.rear.align, rotate: v.rear.rotate, w: v.rear.natural && v.rear.natural.w, h: v.rear.natural && v.rear.natural.h },
      rearText: v.rearText, brokenImgs: v.brokenImgs, docScrollW: v.docScrollW, docClientW: v.docClientW
    }]))
  }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
