#!/usr/bin/env node
/**
 * v3.53 전수 감사 프로브 — 추가 짐 프리셋 × 자세 × 90° 회전 × 뷰(뒤/위)의
 * 실제 도면 이미지(href·컷·회전)와 점선 박스 치수(cm·px)를 DOM 에서 읽어 JSON 으로 남긴다.
 * 사용: node tools/probe-v353.js [out.json] [baseUrl]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser", "v353-probe.json"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CARGOES = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
const COMBOS = [
  { car: "sportage-nq5", stroller: "bugaboo-fox5" },
  { car: "avante", stroller: "bugaboo-fox5" },
  { car: "ray", stroller: "stokke-yoyo3" },
  { car: "carnival-ka4", stroller: "bugaboo-fox5" }
];

(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v353-probe")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = URL0.replace(/\?.*$/, "");
  const report = { errors, rows: [] };

  const probe = () => page.evaluate(() => {
    const hero = document.querySelector(".herofit .stroller");
    if (!hero) return { hero: false };
    const activeView = hero.querySelector(".diag-slides") ? hero.querySelector(".diag-slides").getAttribute("data-view") : null;
    const root = activeView === "top" ? hero.querySelector(".diag-panel__plan") : hero.querySelector(".diag-panel__rear");
    const svg = root ? root.querySelector("svg.diag") : null;
    if (!svg) return { hero: true, svg: false };
    const view = svg.getAttribute("data-view");
    // svg 내 모든 이미지·점선 박스
    const imgs = Array.from(svg.querySelectorAll("image")).map((im) => ({
      el: im.getAttribute("data-el"), href: im.getAttribute("href"),
      cut: im.getAttribute("data-cut"), kind: im.getAttribute("data-cargo-kind"),
      cutRatio: im.getAttribute("data-cut-ratio"),
      x: +im.getAttribute("x"), y: +im.getAttribute("y"),
      w: +im.getAttribute("width"), h: +im.getAttribute("height"),
      cmW: im.getAttribute("data-w"), cmH: im.getAttribute("data-h"),
      par: im.getAttribute("preserveAspectRatio"),
      parentRot: im.parentElement && im.parentElement.getAttribute("transform"),
      parentRot90: im.parentElement && im.parentElement.getAttribute("data-rot90"),
      parentCut: im.parentElement && im.parentElement.getAttribute("data-cut")
    }));
    const boxes = Array.from(svg.querySelectorAll('rect[data-el="carrier"], rect[data-el="cargo-outline"]')).map((r) => ({
      el: r.getAttribute("data-el"), x: +r.getAttribute("x"), y: +r.getAttribute("y"),
      w: +r.getAttribute("width"), h: +r.getAttribute("height"),
      cmW: r.getAttribute("data-w"), cmD: r.getAttribute("data-d"), cmH: r.getAttribute("data-h"),
      cargoId: r.getAttribute("data-cargo-id"), dash: r.getAttribute("stroke-dasharray")
    }));
    const pose = (hero.querySelector(".posechip.is-active[data-pose]") || { dataset: {} }).dataset.pose;
    const rot = !!(hero.querySelector(".posechip--rot.is-active"));
    /* 카드의 추가 짐 표시 (carrierBadge) */
    const badge = hero.querySelector(".cargo-badge, [data-el='carrier-badge']");
    return { hero: true, view, pose, rot, imgs, boxes, badge: badge ? badge.textContent.trim() : null };
  });

  for (const combo of COMBOS) {
    for (const cargo of CARGOES) {
      const url = base + "?car=" + combo.car + "&stroller=" + combo.stroller + "&cargo=" + cargo;
      await page.goto(url, { waitUntil: "load" });
      await wait(900);
      for (const view of ["rear", "top"]) {
        // view 탭 클릭 (히어로 카드 안)
        await page.evaluate((v) => {
          const b = document.querySelector('.herofit .stroller .diag-tab[data-view="' + v + '"]');
          if (b) b.click();
        }, view);
        await wait(350);
        // 0° 와 90°
        for (const rot of [false, true]) {
          const isRot = await page.evaluate(() => !!document.querySelector('.herofit .stroller .posechip--rot.is-active'));
          if (isRot !== rot) {
            await page.evaluate(() => { const b = document.querySelector('.herofit .stroller .posechip--rot'); if (b) b.click(); });
            await wait(350);
          }
          const p = await probe();
          report.rows.push({ combo, cargo, view, rot, ...p });
        }
        // rot 원복
        await page.evaluate(() => {
          const b = document.querySelector('.herofit .stroller .posechip--rot');
          if (b && b.classList.contains("is-active")) b.click();
        });
        await wait(200);
      }
    }
  }
  await browser.close();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log("rows", report.rows.length, "errors", errors.length);
  fs.writeFileSync(path.join(path.dirname(OUT), "v353-probe.txt"), report.rows.map((r) => {
    const im = (r.imgs || []).filter((i) => i.el === "carrier" || i.el === "cargo-photo");
    return [r.combo.car, r.cargo, r.view, r.rot ? "rot90" : "rot0", r.pose,
      im.map((i) => `${i.cut || "?"}|${(i.href || "").split("/").pop()}|px ${i.w.toFixed(1)}x${i.h.toFixed(1)}|cm ${i.cmW}x${i.cmH}|par ${i.par}|pRot ${i.parentRot || ""}${i.parentRot90 ? "|rot90=" + i.parentRot90 : ""}`).join(" ;; ")
    ].join(" | ");
  }).join("\n"));
  console.error(JSON.stringify({ errors }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
