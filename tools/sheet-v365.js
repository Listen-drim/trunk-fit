#!/usr/bin/env node
/**
 * v3.65 트라이크 도면 시트 — 두나 리키 S5 3자세(눕히기/세우기/중간) × 0°/90° 회전의
 * 뒤에서 보기·위에서 보기를 나란히 모아 한 장으로 캡처한다.
 * 사용: node tools/sheet-v359.js
 *   → browser/v365-live-02-trike-views-sheet.png · browser/v365-live-02-trike-views-sheet.json
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const STF = require(path.join(ROOT, "app.js"));
const DATA = require(path.join(ROOT, "data.js"));
const OUT = path.join(ROOT, "browser");
const CAR = "sportage-nq5";
const SID = "doona-liki-s5";

const car = DATA.cars.find((c) => c.id === CAR);
const stroller = DATA.strollers.find((s) => s.id === SID);
const trunk = { w: car.w, d: car.d, h: car.h, openingW: car.openingW ?? null, openingH: car.openingH ?? null, segment: car.segment };

/* 3자세 × 0°/90°. 눕히기·세우기는 evaluateFit 그대로, 중간(mid)은 트라이크의 중간 변(32)을
   높이로 둔 배치(59.5×23.3×32 / 23.3×59.5×32)를 evaluateFit 결과에 덮어 fit 객체를 만든다. */
const base = STF.evaluateFit(trunk, stroller, { pose: "flat", rotated: false });
function midFit(pw, pd) {
  const perm = { w: pw, d: pd, h: 32 };
  const clear = { w: Math.max(0, Math.round((trunk.w - pw) * 10) / 10), d: Math.max(0, Math.round((trunk.d - pd) * 10) / 10), h: Math.max(0, Math.round((trunk.h - 32) * 10) / 10) };
  return Object.assign({}, base, { pose: "auto", rotated: false, perm: perm, clear: clear, clearance: Math.min(clear.w, clear.d, clear.h), status: "fit", rating: "roomy", missPerm: null, missAxis: null, deficit: 0 });
}
const combos = [
  { ko: "눕히기", pose: "flat", rot: 0, fit: STF.evaluateFit(trunk, stroller, { pose: "flat", rotated: false }) },
  { ko: "눕히기", pose: "flat", rot: 90, fit: STF.evaluateFit(trunk, stroller, { pose: "flat", rotated: true }) },
  { ko: "세우기", pose: "upright", rot: 0, fit: STF.evaluateFit(trunk, stroller, { pose: "upright", rotated: false }) },
  { ko: "세우기", pose: "upright", rot: 90, fit: STF.evaluateFit(trunk, stroller, { pose: "upright", rotated: true }) },
  { ko: "중간", pose: "auto", rot: 0, fit: midFit(59.5, 23.3) },
  { ko: "중간", pose: "auto", rot: 90, fit: midFit(23.3, 59.5) }
];

const rows = combos.map((cb) => {
  const f = cb.fit;
  const p = f.perm || f.missPerm;
  const stance = STF.stanceOf(stroller, p);
  const rear = STF.renderRearSVG(trunk, stroller, f, {});
  const top = STF.renderPlanSVG(trunk, stroller, f, {});
  const rearCut = (/data-el="stroller-photo" data-cutout="(\w+)" data-type="\w+" data-stance="(\w+)" data-align="(\w+)"/.exec(rear) || []);
  const topCut = (/data-el="plan-stroller" data-stance="(\w+)" data-rotated="[01]" data-cutout="(\w+)"[^>]*data-rot90="([01])"/.exec(top) || []);
  const rearBox = (/data-box="stroller" data-cm-x="([\d.]+)"/.exec(rear) || [])[1];
  const topBox = (/data-box="plan-stroller" data-cm-x="([\d.]+)"/.exec(top) || [])[1];
  return {
    title: cb.ko + " " + cb.rot + "°", pose: cb.pose, rot: cb.rot,
    perm: p.w + "×" + p.d + "×" + p.h, stance,
    rearCut: rearCut[1], rearAlign: rearCut[3], topCut: topCut[2], topRot90: topCut[3], topStance: topCut[1],
    boxCmX: [rearBox, topBox], rear, top
  };
});

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "v365-sheet-" + Date.now())],
    defaultViewport: { width: 1180, height: 900, deviceScaleFactor: 1.5 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const cell = (svg) => `<div class="cell">${svg}</div>`;
  const body = rows.map((r) => `<div class="row">
    <div class="cap"><b>${r.title}</b><span>${r.perm} · stance ${r.stance}</span>
      <span>뒤: ${r.rearCut}${r.rearAlign === "rot90" ? " rot90" : ""} · 위: ${r.topCut}${r.topRot90 === "1" ? " rot90" : ""}</span>
      <span>박스 cm-x 뒤 ${r.boxCmX[0]} / 위 ${r.boxCmX[1]}</span></div>
    <div class="pair">${cell(r.rear)}${cell(r.top)}</div>
  </div>`).join("");
  const html = `<!doctype html><meta charset="utf-8"><base href="file://${ROOT}/">
  <style>
    body{margin:0;background:#EEF2F5;font-family:'Noto Sans CJK KR','Noto Sans KR',sans-serif;color:#0f172a}
    h1{font-size:17px;margin:14px 16px 4px}
    .grid{display:grid;grid-template-columns:1fr;gap:10px;padding:8px 14px 16px}
    .row{display:grid;grid-template-columns:150px 1fr;gap:10px;background:#fff;border:1px solid #d7dee5;border-radius:10px;padding:8px}
    .cap{display:flex;flex-direction:column;gap:4px;font-size:11px;line-height:1.35}
    .cap b{font-size:14px}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .cell{border:1px solid #e2e8f0;border-radius:6px;padding:2px;background:#F8FAFC;display:flex;align-items:center;justify-content:center}
    .cell svg{width:100%;height:auto;max-height:250px}
  </style>
  <h1>v3.65 트라이크(두나 리키 S5) 스포티지 NQ5 — 3자세 × 0°/90° · 뒤에서 보기 | 위에서 보기</h1>
  <div class="grid">${body}</div>`;
  const file = path.join(ROOT, "_v365-sheet.html");
  fs.writeFileSync(file, html);
  await page.goto("file://" + file, { waitUntil: "load" });
  await page.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: path.join(OUT, "v365-live-02-trike-views-sheet.png"), fullPage: true });
  await browser.close();
  try { fs.unlinkSync(file); } catch (e) {}
  fs.writeFileSync(path.join(OUT, "v365-live-02-trike-views-sheet.json"),
    JSON.stringify(rows.map((r) => ({ title: r.title, perm: r.perm, stance: r.stance, rearCut: r.rearCut, rearAlign: r.rearAlign, topCut: r.topCut, topRot90: r.topRot90, topStance: r.topStance, boxCmX: r.boxCmX })), null, 1));
  console.log(JSON.stringify(rows.map((r) => [r.title, r.perm, r.stance, "rear=" + r.rearCut + (r.rearAlign === "rot90" ? "/rot90" : ""), "top=" + r.topCut + (r.topRot90 === "1" ? "/rot90" : ""), "cmx=" + r.boxCmX.join("/")])));
})().catch((e) => { console.error(e); process.exit(1); });
