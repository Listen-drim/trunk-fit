#!/usr/bin/env node
/**
 * v3.28 확인 — 390×844 라이브(또는 로컬)
 * 탑뷰 `적재 불가` 오른쪽 위 사유 스탬프 흰 배경 박스 잘림 수정.
 *   ① 아반떼 CN7 + 오이스터4 세우기 → "높이 15cm 부족"
 *   ② 모닝 + 폭스5 세우기        → "높이 21cm 부족"
 * 화면 캡처 + getBBox() 실측(텍스트 폭 vs 배경 rect) + 흰 배경 라벨 전수 스윕
 * (plan-reason-bg · plan-stroller-dims-bg · 뒤에서 보기 stroller-label · 캐리어 캡션)
 * 사용: node tools/shot-v328.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v328";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CASES = [
  { key: "avante-oyster4", car: "avante", q: "오이스터4", note: "아반떼 CN7 + 오이스터4 세우기 (높이 15cm 부족)" },
  { key: "morning-fox5", car: "morning", q: "폭스5", note: "모닝 + 폭스5 세우기 (높이 21cm 부족)" }
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v328-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], cases: {}, sweep: null };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };

  /* 화면에 그려진 탑뷰 스탬프·치수 칩을 getBBox() 로 실측 (SVG 사용자 좌표 = rect 속성 좌표) */
  const measureHero = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero");
    if (!hero) return null;
    const top = hero.querySelector('.diag-slide[data-slide="top"]');
    const rear = hero.querySelector('.diag-slide[data-slide="rear"]');
    const box = (el) => { const b = el.getBBox(); return { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2) }; };
    const rectOf = (el) => ({ x: +(+el.getAttribute("x")).toFixed(2), y: +(+el.getAttribute("y")).toFixed(2), w: +(+el.getAttribute("width")).toFixed(2), h: +(+el.getAttribute("height")).toFixed(2) });
    const fit = (textEl, bgEl) => {
      if (!textEl || !bgEl) return null;
      const tb = box(textEl), r = rectOf(bgEl);
      return {
        text: textEl.textContent, fontSize: +textEl.getAttribute("font-size"), anchor: textEl.getAttribute("text-anchor") || "start",
        textBBox: tb, rect: r,
        padL: +(tb.x - r.x).toFixed(2), padR: +(r.x + r.w - (tb.x + tb.w)).toFixed(2),
        padT: +(tb.y - r.y).toFixed(2), padB: +(r.y + r.h - (tb.y + tb.h)).toFixed(2),
        inside: tb.x >= r.x && tb.y >= r.y && tb.x + tb.w <= r.x + r.w && tb.y + tb.h <= r.y + r.h
      };
    };
    const rsn = fit(top.querySelector('[data-el="plan-reason"]'), top.querySelector('[data-el="plan-reason-bg"]'));
    const dimsTxt = top.querySelector('[data-el="plan-stroller-dims"]');
    const dims = dimsTxt ? fit(dimsTxt, top.querySelector('[data-el="plan-stroller-dims-bg"]')) : null;
    const stLab = rear.querySelector('[data-el="stroller-label"]');
    const stLabFit = stLab ? fit(stLab, stLab.previousElementSibling) : null;
    const cargoLet = rear.querySelector('[data-el="cargo-label"]');
    const cargoFit = cargoLet && cargoLet.previousElementSibling && cargoLet.previousElementSibling.tagName === "rect"
      ? fit(cargoLet, cargoLet.previousElementSibling) : null;
    return {
      heroId: hero.dataset.id, heroNo: hero.classList.contains("stroller--no"),
      view: top.closest(".diag-slides").getAttribute("data-view"),
      pose: (hero.querySelector(".posechip.is-active[data-pose]") || {}).getAttribute && hero.querySelector(".posechip.is-active[data-pose]").getAttribute("data-pose"),
      flag: (hero.querySelector(".flag__text") || {}).textContent || "",
      reason: rsn, dims: dims, strollerLabel: stLabFit, cargo: cargoFit,
      url: decodeURIComponent(location.search || "")
    };
  });

  /* 흰 배경 라벨 전수 스윕 — 고유 문구별로 한 번씩 렌더해 getBBox 로 배경 대비 여유를 잰다 */
  const sweep = () => page.evaluate(() => {
    const holder = document.createElement("div");
    holder.style.cssText = "position:absolute;left:-9999px;top:0;width:400px;";
    document.body.appendChild(holder);
    const box = (el) => { const b = el.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    const rectOf = (el) => ({ x: +el.getAttribute("x"), y: +el.getAttribute("y"), w: +el.getAttribute("width"), h: +el.getAttribute("height") });
    const check = (textEl, bgEl) => {
      if (!textEl || !bgEl) return null;
      const tb = box(textEl), r = rectOf(bgEl);
      return { pl: +(tb.x - r.x).toFixed(2), pr: +(r.x + r.w - (tb.x + tb.w)).toFixed(2), pt: +(tb.y - r.y).toFixed(2), pb: +(r.y + r.h - (tb.y + tb.h)).toFixed(2) };
    };
    const acc = (bucket, row, lyric) => {
      bucket.n++;
      if (!row) { bucket.missing++; return; }
      if (row.pl < bucket.minPadX) { bucket.minPadX = row.pl; bucket.worst = lyric; }
      if (row.pr < bucket.minPadX) { bucket.minPadX = row.pr; bucket.worst = lyric; }
      if (row.pt < bucket.minPadY) { bucket.minPadY = row.pt; bucket.worstY = lyric + " pt=" + row.pt; }
      if (row.pb < bucket.minPadY) { bucket.minPadY = row.pb; bucket.worstY = lyric + " pb=" + row.pb; }
      if (row.pl < 0 || row.pr < 0 || row.pt < 0 || row.pb < 0) { bucket.bad++; if (bucket.badList.length < 8) bucket.badList.push(lyric + " " + JSON.stringify(row)); }
    };
    const mk = () => ({ n: 0, bad: 0, missing: 0, minPadX: 1e9, minPadY: 1e9, worst: "", worstY: "", badList: [] });
    const res = { reason: mk(), dims: mk(), strollerLabel: mk(), cargoLabel: mk(), cargoSpec: mk() };
    const cars = window.STF_DATA.cars, sts = window.STF_DATA.strollers, STF = window.STF;
    const seenReason = new Set(), seenDims = new Set(), seenRear = new Set();
    holder.innerHTML = "";
    cars.forEach((c) => {
      if (!STF.hasDims(c)) return;
      const t = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment };
      sts.forEach((s) => {
        const f = STF.evaluateFit(t, s, {});
        if (f.status === "unknown") return;
        const p = f.perm || f.missPerm;
        if (!p) return;
        if (f.status === "no") {
          const key = f.missAxis + ":" + STF.fmtNum(f.deficit);
          if (!seenReason.has(key)) {
            seenReason.add(key);
            holder.innerHTML = STF.renderPlanSVG(t, s, f, {});
            const svg = holder.firstElementChild;
            const txEl = svg.querySelector('[data-el="plan-reason"]');
            const row = check(txEl, svg.querySelector('[data-el="plan-reason-bg"]'));
            /* v3.28 이전 계산(글자 수 × 6.4px + 6)과 비교 — 예전 배경이 글자보다 짧았는지 */
            if (txEl.getBBox().width > txEl.textContent.length * 6.4 + 3) res.reason.oldBad = (res.reason.oldBad || 0) + 1;
            acc(res.reason, row, txEl.textContent);
          }
        }
        const dk = STF.fmtNum(p.w) + " × " + STF.fmtNum(p.d);
        if (!seenDims.has(dk)) {
          seenDims.add(dk);
          const svgStr = STF.renderPlanSVG(t, s, f, {});
          const has = svgStr.includes('data-el="plan-stroller-dims"');
          if (has) {
            holder.innerHTML = svgStr;
            const svg = holder.firstElementChild;
            acc(res.dims, check(svg.querySelector('[data-el="plan-stroller-dims"]'), svg.querySelector('[data-el="plan-stroller-dims-bg"]')), dk);
          }
        }
        const rk = STF.fmtNum(p.w) + " × " + STF.fmtNum(p.h);
        if (!seenRear.has(rk)) {
          seenRear.add(rk);
          const svgStr = STF.renderRearSVG(t, s, f, {});
          holder.innerHTML = svgStr;
          const svg = holder.firstElementChild;
          const lab = svg.querySelector('[data-el="stroller-label"]');
          if (lab) acc(res.strollerLabel, check(lab, lab.previousElementSibling), rk);
        }
      });
    });
    /* 캐리어 캡션 — 실제 화면에 나오는 차종 하나(카니발) × 프리셋 전부 */
    const ka4 = cars.find((c) => c.id === "carnival-ka4");
    const kt = { w: ka4.w, d: ka4.d, h: ka4.h, openingW: ka4.openingW, openingH: ka4.openingH, segment: ka4.segment };
    (STF.CARGO_PRESETS || []).forEach((preset) => {
      sts.forEach((s) => {
        const f = STF.evaluateFit(kt, s, {});
        if (f.status === "unknown" || !f.perm) return;
        const car = STF.evaluateCarrier(kt, f.perm, preset.id);
        if (!car || car.status !== "fit") return;
        const svgStr = STF.renderRearSVG(kt, s, f, { carrier: car });
        holder.innerHTML = svgStr;
        const svg = holder.firstElementChild;
        const lab = svg.querySelector('[data-el="cargo-label"]');
        const spec = svg.querySelector('[data-el="cargo-spec"]');
        if (lab && lab.previousElementSibling && lab.previousElementSibling.tagName === "rect") {
          const bg = lab.previousElementSibling;
          acc(res.cargoLabel, check(lab, bg), preset.name || preset.id);
          if (spec) acc(res.cargoSpec, check(spec, bg), preset.name || preset.id);
        }
      });
    });
    holder.remove();
    return res;
  });

  for (let ci = 0; ci < CASES.length; ci++) {
    const c = CASES[ci];
    await page.goto(base + "?car=" + c.car + "&q=" + encodeURIComponent(c.q), { waitUntil: "load" });
    await wait(1700);
    /* 히어로 카드 자세를 세우기로 → 높이 부족(적재 불가) */
    await page.evaluate(() => {
      const b = document.querySelector('.stroller--hero [data-pose="upright"]');
      if (b) b.click();
    });
    await wait(1700);
    await page.evaluate(() => {
      const tab = document.querySelector('.stroller--hero .diag-tab[data-view="top"]');
      if (tab) tab.click();
      const sw = document.querySelector('.stroller--hero .diag-slides');
      if (sw) sw.scrollLeft = (sw.clientWidth || 0) * 1;
    });
    await wait(700);
    const m = await measureHero();
    report.cases[c.key] = m;
    await shot(TAG + "-0" + (ci + 1) + "-top-" + c.key + ".png");
    /* 도면 패널을 화면 위쪽에 정렬해 한 장 더 */
    await page.evaluate(() => {
      const n = document.querySelector(".stroller--hero .diag-panel");
      if (n) window.scrollTo(0, n.getBoundingClientRect().top + window.scrollY - 70);
    });
    await wait(450);
    await shot(TAG + "-0" + (ci + 1) + "b-panel-" + c.key + ".png");
  }

  report.sweep = await sweep();
  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));

  Object.keys(report.cases).forEach((k) => {
    const x = report.cases[k];
    if (!x) { console.log(k, "null"); return; }
    const r = x.reason;
    console.log(k, "| hero=" + x.heroId, "no=" + x.heroNo, "pose=" + x.pose, "| flag:", x.flag);
    if (r) console.log("   reason:", JSON.stringify(r.text), "textBBox w=" + r.textBBox.w, "x=" + r.textBBox.x,
      "| rect w=" + r.rect.w, "x=" + r.rect.x, "h=" + r.rect.h, "| pad L/R/T/B=" + [r.padL, r.padR, r.padT, r.padB].join("/"), "inside=" + r.inside);
    if (x.dims) console.log("   dims:", JSON.stringify(x.dims.text), "textW=" + x.dims.textBBox.w, "rectW=" + x.dims.rect.w, "pad=" + x.dims.padL + "/" + x.dims.padR, "inside=" + x.dims.inside);
  });
  console.log("sweep:", JSON.stringify(report.sweep));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
