#!/usr/bin/env node
/**
 * v3.21 로컬/라이브 확인 — 390×844
 * ① 카니발(KA4) 7인승 폴딩 + 오이스터4 + 20인치 캐리어 — 위에서 보기 자동 → 세우기 → 90° 회전
 * ② 탑뷰 오른쪽 세로 높이 게이지 제거 확인(.diag-panel__gauge 0, 게이지 CSS 없음)
 * ③ 도면이 카드 가로폭 전체를 쓰는지 실측 — panel·body·plan svg 폭 비교
 * ④ 뒤에서 보기 ↔ 위에서 보기 전환 시 카드 높이 불변(syncPanelHeight)
 * ⑤ 공유 카드 PNG(renderShareCard) 게이지 없이 정상 생성
 * 사용: node tools/shot-v321.js [outDir] [url]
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
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v321-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0 };
  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    return p;
  };

  const base = URL0.replace(/\?.*$/, "");
  await page.goto(base + "?car=carnival-ka4&cargo=carry20", { waitUntil: "load" });
  await wait(1100);
  /* 기준 시나리오: 오이스터4 만 남겨 hero 카드로 만든다 */
  await page.evaluate(() => {
    const s = document.getElementById("stroller-search");
    s.value = "오이스터4";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);

  const measure = () => page.evaluate(() => {
    const panel = document.querySelector(".stroller--hero .diag-panel");
    const slideTop = panel.querySelector('.diag-slide[data-slide="top"]');
    const slideRear = panel.querySelector('.diag-slide[data-slide="rear"]');
    const svg = slideTop.querySelector(".diag-panel__plan svg");
    const body = slideTop.querySelector(".diag-panel__body");
    const planCol = slideTop.querySelector(".diag-panel__plan");
    const slides = panel.querySelector(".diag-slides");
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const box = slideTop.querySelector('[data-box="plan-stroller"]');
    const g = slideTop.querySelector('[data-el="plan-stroller"]');
    const cargo = slideTop.querySelector('[data-el="carrier"]');
    const card = panel.closest(".stroller");
    const cs = getComputedStyle(panel);
    return {
      cardW: card ? Math.round(card.getBoundingClientRect().width) : null,
      panel: r(panel), panelPadX: Math.round(parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)),
      body: r(body), planCol: r(planCol), planSvg: r(svg), bodyChildren: body ? body.children.length : -1,
      gaugeEls: panel.querySelectorAll(".diag-panel__gauge, .diag--gauge, [data-view='gauge'], [data-gauge]").length,
      slides: r(slides), slidesStyleH: slides.style.height,
      topInnerH: r(slideTop.firstElementChild).h, rearInnerH: r(slideRear.firstElementChild).h,
      planViewBox: svg.getAttribute("viewBox"), planStyle: svg.getAttribute("style"),
      planWidthAttr: svg.getAttribute("width"),
      planFillsBody: !!(r(svg) && r(body) && Math.abs(r(svg).w - r(body).w) <= 1),
      planBox: box ? { w: +box.getAttribute("width"), h: +box.getAttribute("height") } : null,
      stance: g && g.getAttribute("data-stance"),
      rotated: g && g.getAttribute("data-rotated"),
      transform: g && g.getAttribute("transform"),
      cargo: cargo ? { id: cargo.getAttribute("data-cargo-id"), x: cargo.getAttribute("data-cm-x"), y: cargo.getAttribute("data-cm-y") } : null,
      dimsChip: (slideTop.querySelector('[data-el="plan-stroller-dims"]') || {}).textContent || null,
      ctrlCarDims: (document.getElementById("ctrl-car-dims") || {}).textContent || null,
      seatLabel: document.getElementById("result-title") ? document.getElementById("result-title").textContent : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      views: {
        rear: panel.querySelector('.diag-slide[data-slide="rear"] svg[data-view="rear"]') ? "svg" : "none",
        top: panel.querySelector('.diag-slide[data-slide="top"] svg[data-view="plan"]') ? "plan" : "none"
      }
    };
  });

  /* 뒤에서 보기 떠 있을 때 카드 높이 */
  await page.evaluate(() => {
    const p = document.querySelector(".stroller--hero .diag-panel");
    if (p) p.scrollIntoView({ block: "center", inline: "nearest" });
  });
  await wait(300);
  report.rear = await measure();

  /* 위에서 보기를 탭으로 연다 */
  await page.evaluate(() => {
    const t = document.querySelector(".stroller--hero .diag-tab[data-view='top']");
    if (t) t.click();
  });
  await waitSlideSettled(page, "top");
  report.viewAfterTab = await page.evaluate(() => document.querySelector(".stroller--hero .diag-slides").getAttribute("data-view"));

  report.auto = await measure();
  report.autoShot = await shot("v321-01-top-auto.png");

  /* 세우기 — 토스트(2.8초)가 사라진 뒤 깨끗한 화면을 찍는다 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-pose='upright']").click());
  await wait(3000);
  report.upright = await measure();
  report.uprightShot = await shot("v321-02-top-upright.png");

  /* 90° 회전 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-panel [data-rot='1']").click());
  await wait(3000);
  report.rotated = await measure();
  report.rotatedUrl = await page.evaluate(() => location.search);
  report.rotatedShot = await shot("v321-03-top-upright-rot90.png");

  /* 같은 화면에서 도면 패널만 따로 크게 확인 */
  const panelEl = await page.$(".stroller--hero .diag-panel");
  if (panelEl) {
    await panelEl.scrollIntoView();
    await wait(200);
    report.panelShot = path.join(OUT, "v321-04-panel-upright-rot90.png");
    await panelEl.screenshot({ path: report.panelShot });
  }

  /* 탭을 오가도 카드 높이 불변 */
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-tab[data-view='rear']").click());
  await waitSlideSettled(page, "rear");
  report.backRear = await measure();
  await page.evaluate(() => document.querySelector(".stroller--hero .diag-tab[data-view='top']").click());
  await waitSlideSettled(page, "top");
  report.backTop = await measure();

  /* 공유 카드 PNG — 게이지 없이 탑뷰 도면이 깨지지 않는지 확인 */
  try {
    const cardData = await page.evaluate(async () => {
      const stroller = window.STF_DATA.strollers.find((x) => x.id === "oyster4");
      const trunk = { w: 127, d: 115, h: 108, segment: "MPV" };
      const fit = window.STF.evaluateFit(trunk, stroller, { pose: "upright", rotated: true });
      const carrier = window.STF.evaluateCarrier(trunk, fit.perm, "carry20");
      const canvas = await window.STF.renderShareCard(
        { stroller, fit, carrier, carrierAlt: false },
        { trunk, trunkLabel: "기아 카니발 (KA4)", carId: "carnival-ka4", cargoId: "carry20", pose: "upright", rotated: true }
      );
      const ctx = canvas.getContext("2d");
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonWhite = 0;
      for (let i = 0; i < d.length; i += 4000) { if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) nonWhite++; }
      return { w: canvas.width, h: canvas.height, nonWhite, png: canvas.toDataURL("image/png"), fit: { status: fit.status, perm: fit.perm, rotated: fit.rotated } };
    });
    fs.writeFileSync(path.join(OUT, "v321-05-share-card-rot90.png"), Buffer.from(cardData.png.split(",")[1], "base64"));
    report.shareCard = { w: cardData.w, h: cardData.h, nonWhite: cardData.nonWhite, fit: cardData.fit,
      file: path.join(OUT, "v321-05-share-card-rot90.png") };
  } catch (e) {
    report.shareCardError = String(e && e.message || e);
  }

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, "v321-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
