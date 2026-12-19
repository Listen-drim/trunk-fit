#!/usr/bin/env node
/**
 * v3.51 확인 — 쌍둥이(가로형) 유형·잉글레시나 뉴트윈스케치 도면 스크린샷 + 320/360/390 레이아웃 계측
 *  사용: node tools/shot-v351.js [outDir] [url] [prefix]
 *   · 390×844: ① 유모차 선택창 쌍둥이 탭/가이드 ② 세우기(뒤에서 보기)
 *              ③ 눕히기(위에서 보기) ④ 눕히기+90° 회전(뒤에서 보기)
 *   · 320/360/390: 유형 칩 6개 · 5칸 미니 수치표 · 쌍둥이 1줄 가이드(줄바꿈·잘림·가로 넘침)
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v351";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DEEPLINK = "?car=sportage-nq5&stroller=inglesina-twin-sketch";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v351-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], steps: {}, layout: {} };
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
  const open = async (p, query) => {
    await p.goto(base + query, { waitUntil: "load" });
    await wait(1500);
    await p.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 0); });
    await wait(250);
    await settle(p);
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
      return { href: im.getAttribute("href"), cutout: im.getAttribute("data-cutout"), type: im.getAttribute("data-type"), stance: im.getAttribute("data-stance"),
        align: im.getAttribute("data-align"), rot90: pg ? pg.getAttribute("data-rot90") : null,
        rotate: /rotate\(90 /.test(root.innerHTML) };
    };
    const rect = (el) => el ? (() => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })() : null;
    const imgs = Array.from(document.images).map((im) => ({ src: im.getAttribute("src"), ok: im.complete && im.naturalWidth > 0 }));
    return {
      badge: (document.getElementById("data-badge") || {}).textContent,
      ctrlFilter: (document.getElementById("ctrl-filter-value") || {}).textContent,
      guideTitle: (document.getElementById("type-guide-title") || {}).textContent,
      guidePeriod: (document.getElementById("type-guide-period") || {}).textContent,
      guideSentence: (document.getElementById("type-guide-sentence") || {}).textContent,
      guideCount: (document.getElementById("type-guide-countnum") || {}).textContent,
      heroId: hero ? hero.dataset.id : null,
      poseActive: (hero && hero.querySelector(".posechip.is-active[data-pose]") || {}).dataset ? hero.querySelector(".posechip.is-active[data-pose]").dataset.pose : null,
      rotActive: !!(hero && hero.querySelector(".posechip--rot.is-active")),
      view: hero && hero.querySelector(".diag-slides") ? hero.querySelector(".diag-slides").getAttribute("data-view") : null,
      rear: imgOf(rear), plan: imgOf(plan),
      heroRect: rect(hero),
      docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      brokenImgs: imgs.filter((i) => !i.ok && /\.(webp|png|jpg)$/i.test(i.src || "")).map((i) => i.src)
    };
  });

  /* ① 390 — 유모차 선택창 쌍둥이 탭/가이드 */
  await open(page, DEEPLINK);
  report.steps.initial = await heroProbe(page);
  await click(page, "#ctrl-filter");
  await settle(page);
  await shot(page, TAG + "-01-filter-twin.png");
  report.steps.filterSheet = await page.evaluate(() => {
    const r = (el) => el ? (() => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })() : null;
    const chips = Array.from(document.querySelectorAll("#filter-type .chip")).map((c) => ({ type: c.dataset.type, active: c.classList.contains("is-active"), rect: r(c) }));
    return {
      chips,
      gridHidden: document.getElementById("type-guide-grid").hidden,
      typeHidden: document.getElementById("type-guide-type").hidden,
      title: document.getElementById("type-guide-title").textContent,
      period: document.getElementById("type-guide-period").textContent,
      sentence: document.getElementById("type-guide-sentence").textContent,
      count: document.getElementById("type-guide-countnum").textContent,
      guide: r(document.getElementById("type-guide")),
      apply: document.getElementById("apply-filter").textContent,
      docScrollW: document.documentElement.scrollWidth
    };
  });
  await click(page, "#apply-filter");
  await settle(page);

  /* ② 세우기 — 뒤에서 보기 */
  await page.evaluate(() => { const h = document.querySelector(".herofit .stroller"); if (h) window.scrollTo(0, Math.max(0, h.getBoundingClientRect().top + window.scrollY - 8)); });
  await click(page, '.herofit .stroller [data-pose="upright"]');
  await click(page, '.herofit .stroller .diag-tab[data-view="rear"]');
  await settle(page);
  await shot(page, TAG + "-02-inglesina-upright-rear.png");
  report.steps.uprightRear = await heroProbe(page);

  /* ③ 눕히기 — 위에서 보기 */
  await click(page, '.herofit .stroller [data-pose="flat"]');
  await click(page, '.herofit .stroller .diag-tab[data-view="top"]');
  await settle(page);
  await shot(page, TAG + "-03-inglesina-flat-top.png");
  report.steps.flatTop = await heroProbe(page);

  /* ④ 눕히기 + 90° 회전 — 뒤에서 보기 */
  await click(page, '.herofit .stroller [data-rot="1"]');
  await click(page, '.herofit .stroller .diag-tab[data-view="rear"]');
  await settle(page);
  await shot(page, TAG + "-04-inglesina-flat-rot-rear.png");
  report.steps.flatRotRear = await heroProbe(page);

  /* ⑤ 320/360/390 레이아웃 — 칩 6개·5칸 수치표·쌍둥이 1줄 가이드 */
  for (const width of [320, 360, 390]) {
    const p = await browser.newPage();
    await p.setViewport({ width, height: 844, deviceScaleFactor: 2 });
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await open(p, "?car=sportage-nq5");
    await click(p, "#ctrl-filter");
    await settle(p);
    const all = await p.evaluate(() => {
      const r = (el) => el ? (() => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10, right: Math.round(b.right * 10) / 10 } })() : null;
      const clip = (el) => el ? { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight } : null;
      const chips = Array.from(document.querySelectorAll("#filter-type .chip")).map((c) => ({ type: c.dataset.type, rect: r(c) }));
      const rows = new Set(chips.map((c) => c.rect.y)).size;
      const rowEl = document.getElementById("filter-type");
      const cells = Array.from(document.querySelectorAll("#type-guide-grid .tgcell")).map((c) => ({
        type: c.dataset.type, rect: r(c),
        label: clip(c.querySelector(".tgcell__label")), num: clip(c.querySelector(".tgcell__num"))
      }));
      return {
        chipCount: chips.length, chipRows: rows, chips, rowEl: { rect: r(rowEl), clip: clip(rowEl) },
        cells,
        grid: r(document.getElementById("type-guide-grid")),
        guide: r(document.getElementById("type-guide")),
        sheet: r(document.querySelector("#sheet-filter .sheet__panel")),
        docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth
      };
    });
    await shot(p, TAG + "-05-" + width + "-filter-all.png");
    await click(p, '#filter-type .chip[data-type="쌍둥이"]');
    await settle(p);
    const twin = await p.evaluate(() => {
      const r = (el) => el ? (() => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10, right: Math.round(b.right * 10) / 10 } })() : null;
      const clip = (el) => el ? { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight } : null;
      const top = document.querySelector("#type-guide-type .typeguide__top");
      const g = document.getElementById("type-guide");
      const kids = [".typeguide__title", ".typeguide__period", ".typeguide__count", ".typeguide__sentence"].map((s) => {
        const el = document.querySelector("#type-guide-type " + s);
        const cs = el ? getComputedStyle(el) : null;
        return el ? { sel: s, rect: r(el), clip: clip(el), lh: cs ? parseFloat(cs.lineHeight) : null, fs: cs ? parseFloat(cs.fontSize) : null, text: el.textContent } : null;
      });
      return {
        title: document.getElementById("type-guide-title").textContent,
        period: document.getElementById("type-guide-period").textContent,
        sentence: document.getElementById("type-guide-sentence").textContent,
        count: document.getElementById("type-guide-countnum").textContent,
        car: document.getElementById("type-guide-car").textContent,
        top: { rect: r(top), clip: clip(top) },
        guide: r(g), guideClip: clip(g),
        kids,
        apply: document.getElementById("apply-filter").textContent,
        docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth
      };
    });
    await shot(p, TAG + "-06-" + width + "-filter-twin.png");
    report.layout[width] = { all, twin, errors: errs };
    await p.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    shots: report.shots.length, errors: report.errors,
    steps: {
      initial: { hero: report.steps.initial.heroId, cut: report.steps.initial.rear && report.steps.initial.rear.cutout },
      uprightRear: report.steps.uprightRear.rear,
      flatTop: report.steps.flatTop.plan,
      flatRotRear: report.steps.flatRotRear.rear
    },
    layout: Object.fromEntries(Object.entries(report.layout).map(([w, v]) => [w, {
      docScrollW: v.all.docScrollW, clientW: v.all.docClientW, chipRows: v.all.chipRows,
      cells: v.all.cells.map((c) => c.type + ":" + (c.label.sw <= c.label.cw && c.num.sw <= c.num.cw ? "ok" : "clip")),
      twinSentence: v.twin.kids[3] && { h: v.twin.kids[3].rect.h, lh: v.twin.kids[3].lh, sw: v.twin.kids[3].clip.sw, cw: v.twin.kids[3].clip.cw },
      twinTop: v.twin.top.clip, twinGuideClip: v.twin.guideClip, twinDocScrollW: v.twin.docScrollW
    }]))
  }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
