#!/usr/bin/env node
/**
 * v3.22 유모차 타입별 9종 실사 컷아웃 확인 — 390×844
 * ① 디럭스(믹스 넥스트) 뒤에서 보기 세우기 / 위에서 보기 눕히기
 * ② 절충형(오이스터4) 위에서 보기 세우기
 * ③ 휴대용(요요2) 위에서 보기 세우기 → 90° 회전, 뒤에서 보기 눕히기
 * ④ 컷아웃 파일 9종이 모두 실제로 로드되는지(fetch 200 + <image> 존재) 확인
 * ⑤ 공유 카드 PNG 에 새 컷아웃이 인라인되어 깨지지 않는지
 * 사용: node tools/shot-v322.js [outDir] [url]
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

async function waitSlideSettled(page, view) {
  const target = view === "top" ? 1 : 0;
  const state = () => page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (!s || !s.clientWidth) return { ok: false, sl: -1 };
    const want = Math.round(s.clientWidth * t);
    const sl = Math.round(s.scrollLeft);
    return { ok: Math.abs(sl - want) <= 1, sl };
  }, target);
  let last = await state();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await wait(60);
    const now = await state();
    if (now.ok && last.ok && now.sl === last.sl) { await wait(220); return state(); }
    last = now;
  }
  await page.evaluate((t) => {
    const s = document.querySelector(".stroller--hero .diag-slides");
    if (s) { s.style.scrollSnapType = "none"; s.scrollLeft = s.clientWidth * t; }
  }, target);
  await wait(220);
  return state();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v322-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, shots: [] };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };

  const measure = () => page.evaluate(() => {
    const panel = document.querySelector(".stroller--hero .diag-panel");
    if (!panel) return null;
    const plan = panel.querySelector('.diag-slide[data-slide="top"] svg[data-view="plan"]');
    const rear = panel.querySelector('.diag-slide[data-slide="rear"] svg[data-view="rear"]');
    const g = plan && plan.querySelector('[data-el="plan-stroller"]');
    const pimg = plan && plan.querySelector('[data-el="plan-stroller-photo"]');
    const rimg = rear && rear.querySelector('[data-el="stroller-photo"]');
    const box = plan && plan.querySelector('[data-box="plan-stroller"]');
    const abs = (svg, el) => {
      if (!svg || !el) return null;
      const a = svg.getBoundingClientRect(), b = el.getBoundingClientRect();
      return { x: Math.round(b.x - a.x), y: Math.round(b.y - a.y), w: Math.round(b.width), h: Math.round(b.height), svgW: Math.round(a.width), svgH: Math.round(a.height) };
    };
    return {
      title: (document.getElementById("result-title") || {}).textContent || null,
      planStance: g && g.getAttribute("data-stance"),
      planCutout: g && g.getAttribute("data-cutout"),
      planType: g && g.getAttribute("data-stroller-type"),
      planRotated: g && g.getAttribute("data-rotated"),
      planTransform: g && g.getAttribute("transform"),
      planImgHref: pimg && pimg.getAttribute("href"),
      planImgBox: abs(plan, pimg),
      planBox: abs(plan, box),
      rearCutout: rimg && rimg.getAttribute("data-cutout"),
      rearType: rimg && rimg.getAttribute("data-type"),
      rearStance: rimg && rimg.getAttribute("data-stance"),
      rearImgHref: rimg && rimg.getAttribute("href"),
      rearImgBox: abs(rear, rimg),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

  /* ①~③ 세 가지 타입 시나리오 — 검색으로 hero 카드를 바꾼다 */
  const cases = [
    { name: "nuna-mixx-next", query: "믹스 넥스트", key: "deluxe", label: "디럭스" },
    { name: "oyster4", query: "오이스터4", key: "mid", label: "절충형" },
    { name: "babyzen-yoyo2", query: "요요2", key: "compact", label: "휴대용" }
  ];

  const setSearch = async (q) => {
    await page.evaluate((q2) => {
      const s = document.getElementById("stroller-search");
      s.value = q2;
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }, q);
    await wait(900);
  };
  const clickPose = async (pose) => {
    await page.evaluate((p) => {
      const el = document.querySelector(".stroller--hero .diag-panel [data-pose='" + p + "']");
      if (el) el.click();
    }, pose);
    await wait(3000);          // 토스트(2.8초)가 사라진 뒤 깨끗한 화면
  };
  const clickRot = async () => {
    await page.evaluate(() => {
      const el = document.querySelector(".stroller--hero .diag-panel [data-rot='1']");
      if (el) el.click();
    });
    await wait(3000);
  };
  const tab = async (view) => {
    await page.evaluate((v) => {
      const t = document.querySelector(".stroller--hero .diag-tab[data-view='" + v + "']");
      if (t) t.click();
    }, view);
    await waitSlideSettled(page, view);
  };
  const scrollCard = async () => {
    await page.evaluate(() => {
      const p = document.querySelector(".stroller--hero .diag-panel");
      if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
    });
    await wait(260);
  };

  report.cases = {};
  for (const cs of cases) {
    await page.goto(base + "?car=carnival-ka4", { waitUntil: "load" });
    await wait(900);
    await setSearch(cs.query);
    await scrollCard();
    const item = { label: cs.label, key: cs.key };

    /* 뒤에서 보기 · 세우기 */
    await clickPose("upright");
    await tab("rear");
    await scrollCard();
    item.rearUpright = await measure();
    await shot("v322-" + cs.key + "-1-rear-upright.png");

    /* 위에서 보기 · 세우기 */
    await tab("top");
    await scrollCard();
    item.topUpright = await measure();
    await shot("v322-" + cs.key + "-2-top-upright.png");

    /* 위에서 보기 · 눕히기 */
    await clickPose("flat");
    await scrollCard();
    item.topFlat = await measure();
    await shot("v322-" + cs.key + "-3-top-flat.png");

    /* 뒤에서 보기 · 눕히기 */
    await tab("rear");
    await scrollCard();
    item.rearFlat = await measure();
    await shot("v322-" + cs.key + "-4-rear-flat.png");

    /* 위에서 보기 · 세우기 + 90° 회전 */
    await clickPose("upright");
    await tab("top");
    await clickRot();
    await scrollCard();
    item.topUprightRot = await measure();
    await shot("v322-" + cs.key + "-5-top-upright-rot90.png");

    report.cases[cs.key] = item;
  }

  /* ④ 컷아웃 9종 파일 로드 확인 */
  report.assets = await page.evaluate(async () => {
    const keys = ["deluxe", "mid", "compact"], views = ["front", "side", "flat"];
    const out = [];
    for (const k of keys) {
      for (const v of views) {
        const src = "assets/stroller-" + k + "-" + v + ".webp";
        try {
          const r = await fetch(src);
          out.push({ src, ok: !!r.ok, bytes: r.ok ? (await r.blob()).size : 0 });
        } catch (e) { out.push({ src, ok: false, bytes: 0, error: String(e) }); }
      }
    }
    return out;
  });

  /* ⑤ 공유 카드 PNG — 새 컷아웃 인라인 확인 */
  try {
    const cardData = await page.evaluate(async () => {
      const stroller = window.STF_DATA.strollers.find((x) => x.id === "oyster4");
      const trunk = { w: 127, d: 115, h: 108, segment: "MPV" };
      const fit = window.STF.evaluateFit(trunk, stroller, { pose: "flat" });
      const planSvg = window.STF.renderPlanSVG(trunk, stroller, fit, {});
      const rearSvg = window.STF.renderRearSVG(trunk, stroller, fit, {});
      const inlinePlan = await window.STF.svgWithInlineAssets(planSvg);
      const inlineRear = await window.STF.svgWithInlineAssets(rearSvg);
      const canvas = await window.STF.renderShareCard(
        { stroller, fit, carrier: null },
        { trunk, trunkLabel: "기아 카니발 (KA4)", carId: "carnival-ka4", pose: "flat" }
      );
      const ctx = canvas.getContext("2d");
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonWhite = 0;
      for (let i = 0; i < d.length; i += 4000) { if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) nonWhite++; }
      const leftRaw = /href="assets\/stroller-/.test(planSvg) + /href="assets\/stroller-/.test(rearSvg);
      const leftInline = /href="assets\/stroller-/.test(inlinePlan) + /href="assets\/stroller-/.test(inlineRear);
      return {
        w: canvas.width, h: canvas.height, nonWhite,
        rawAssetRefs: leftRaw, inlineLeftRefs: leftInline,
        dataUriCount: (inlinePlan.match(/data:image\/webp/g) || []).length + (inlineRear.match(/data:image\/webp/g) || []).length,
        png: canvas.toDataURL("image/png")
      };
    });
    fs.writeFileSync(path.join(OUT, "v322-6-share-card-flat.png"), Buffer.from(cardData.png.split(",")[1], "base64"));
    delete cardData.png;
    report.shareCard = cardData;
    report.shots.push(path.join(OUT, "v322-6-share-card-flat.png"));
  } catch (e) {
    report.shareCardError = String((e && e.message) || e);
  }

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v322-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
