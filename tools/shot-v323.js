#!/usr/bin/env node
/**
 * v3.23 확인 — 390×844
 * ① 위에서 보기 · 세우기: 입면(front/side) 대신 위에서 본 flat 컷
 * ② 90° 회전: flat 컷이 그룹과 함께 돌고 박스(37×57) 안에 앉는다
 * ③ 캐리어(20인치 기내) 는 유모차 옆(side)에 입구 쪽으로 나란히
 * ④ 뒤에서 보기: 자세별 입면 컷 그대로 + 캐리어는 유모차 바로 옆
 * 사용: node tools/shot-v323.js [outDir] [url]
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v323-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, shots: [] };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name, clip) => {
    const p = path.join(OUT, name);
    await page.screenshot(clip ? { path: p, clip } : { path: p });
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
    const cargo = plan && plan.querySelector('[data-el="carrier"]');
    const rearCargo = rear && rear.querySelector('[data-el="carrier"]');
    const abs = (svg, el) => {
      if (!svg || !el) return null;
      const a = svg.getBoundingClientRect(), b = el.getBoundingClientRect();
      return { x: Math.round(b.x - a.x), y: Math.round(b.y - a.y), w: Math.round(b.width), h: Math.round(b.height), svgW: Math.round(a.width), svgH: Math.round(a.height) };
    };
    const num = (el, k) => (el ? parseFloat(el.getAttribute(k)) : null);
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
      planBoxCm: box && { x: num(box, "data-cm-x") },
      planDimsText: (plan && plan.querySelector('[data-el="plan-stroller-dims"]') || {}).textContent || null,
      carrierCm: cargo && { x: num(cargo, "data-cm-x"), y: num(cargo, "data-cm-y"), id: cargo.getAttribute("data-cargo-id"), spec: cargo.getAttribute("data-cargo-spec") },
      carrierBox: abs(plan, cargo),
      carrierSvgRect: cargo && { x: num(cargo, "x"), y: num(cargo, "y"), w: num(cargo, "width"), h: num(cargo, "height") },
      rearCutout: rimg && rimg.getAttribute("data-cutout"),
      rearType: rimg && rimg.getAttribute("data-type"),
      rearImgHref: rimg && rimg.getAttribute("href"),
      rearCarrierCmX: rearCargo && num(rearCargo, "data-cm-x"),
      strip: (() => {
        try {
          const st = window.STF_DATA.strollers.find((x) => x.id === "oyster4");
          const car = { w: 127, d: 115, h: 108, segment: "MPV" };
          const pose = (document.querySelector('.stroller--hero .diag-panel .posechip.is-active') || {}).dataset;
          const rot = !!document.querySelector('.stroller--hero .diag-panel .posechip--rot.is-active');
          const fit = window.STF.evaluateFit(car, st, { pose: pose && pose.pose, rotated: rot });
          const ev = window.STF.evaluateCarrier(car, fit.perm, "carry20");
          return { status: ev.status, strip: ev.strip, footprint: ev.footprint, roomW: ev.roomW, roomD: ev.roomD };
        } catch (e) { return { error: String(e && e.message || e) }; }
      })(),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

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
    await wait(3000);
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
  const planRect = async () => page.evaluate(() => {
    const s = document.querySelector('.stroller--hero .diag-slide[data-slide="top"] svg[data-view="plan"]');
    if (!s) return null;
    const r = s.getBoundingClientRect();
    return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height };
  });
  const panelShot = async (name) => {
    /* 전체 페이지를 찍고, 도면(svg) 사각형을 기록해 두었다가 밖에서 잘라낸다(clip 좌표 해석 차이 회피) */
    const rect = await planRect();
    const p = path.join(OUT, name);
    await page.screenshot({ path: p, fullPage: true });
    report.shots.push(p);
    report.crops = report.crops || {};
    report.crops[name] = { rect, scale: 2 };
    return p;
  };

  /* 카니발 + 오이스터4 (20인치 기내 캐리어는 기본값) */
  await page.goto(base + "?car=carnival-ka4", { waitUntil: "load" });
  await wait(1200);
  await setSearch("오이스터4");
  await scrollCard();
  report.cases = {};

  await clickPose("upright");
  await tab("top");
  await scrollCard();
  report.cases.topUpright = await measure();
  await shot("v323-01-top-upright.png");
  await panelShot("v323-03-panel-upright.png");

  await clickRot();
  await scrollCard();
  report.cases.topUprightRot = await measure();
  await shot("v323-02-top-upright-rot90.png");
  await panelShot("v323-04-panel-upright-rot90.png");

  await tab("rear");
  await scrollCard();
  report.cases.rearUprightRot = await measure();
  await shot("v323-05-rear-upright-rot90.png");

  /* 회전 해제 → 눕히기(비교용) */
  await clickRot();
  await clickPose("flat");
  await tab("top");
  await scrollCard();
  report.cases.topFlat = await measure();
  await shot("v323-06-top-flat.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v323-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
