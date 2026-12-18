#!/usr/bin/env node
/**
 * v3.32 확인 — 390×844 로컬(또는 라이브)
 * 추가 짐 실사 컷아웃 12종(캐리어·기저귀 가방·웨건 × front/side/flat/top)과
 * 뒤에서 보기 mid 가로 배치(side+rot90) 수정을 실제 화면에서 확인한다.
 *   ① 쏘나타 디엣지 + 드래곤플라이 플러스 + 20인치×2 + 기저귀 가방 → 뒤에서 보기 2단 적층(캐리어 눕힘 flat)
 *   ② 같은 조합 → 위에서 보기 다중 짐 실사(top 컷 3개)
 *   ③ 스포티지(NQ5) + 폭스 5 + 웨건 → 뒤에서 보기 접힌 웨건(front)
 *   ④ 스포티지(NQ5) + 폭스 5 + 기저귀 가방 → 뒤에서 보기 기저귀 가방 눕힘(flat)
 *   ⑤ 레이 + 부가부 비5 → 뒤에서 보기 유모차 mid 가로 배치(side + 90° 회전)
 * 사용: node tools/shot-v332.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v332";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v332-profile")],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    executablePath: process.env.CHROME_PATH || await chromium.executablePath(),
    headless: chromium.headless
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const report = { url: URL0, errors, shots: [], steps: {} };
  const base = URL0.replace(/\?.*$/, "");

  const shot = async (name) => {
    const p = path.join(OUT, name);
    await page.screenshot({ path: p });
    report.shots.push(p);
    return p;
  };

  const readScreen = () => page.evaluate(() => {
    const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
    const q = (sel) => (hero ? Array.from(hero.querySelectorAll(sel)) : []);
    const imgs = (sel) => q(sel).map((e) => ({
      href: e.getAttribute("href"), cut: e.getAttribute("data-cut"), kind: e.getAttribute("data-cargo-kind"),
      ar: e.getAttribute("preserveAspectRatio"), id: e.getAttribute("data-cargo-id"), tier: e.getAttribute("data-tier"),
      z: e.getAttribute("data-z")
    }));
    const sp = hero ? hero.querySelector('[data-el="stroller-photo"]') : null;
    const wrap = q('.diag-slide[data-slide="top"] [data-el="cargo-photo-wrap"]').map((g) => ({
      cut: g.getAttribute("data-cut"), kind: g.getAttribute("data-cargo-kind"), rot90: g.getAttribute("data-rot90")
    }));
    const tab = hero && hero.querySelector(".diag-tab.is-active[data-view]");
    return {
      heroId: hero ? hero.dataset.id : null,
      carValue: txt(document.getElementById("ctrl-car-value")),
      cargoValue: txt(document.getElementById("ctrl-cargo-value")),
      view: tab ? tab.getAttribute("data-view") : null,
      rearImages: imgs('.diag-slide[data-slide="rear"] [data-el="carrier"]'),
      planImages: imgs('.diag-slide[data-slide="top"] [data-el="cargo-photo"]'),
      planWraps: wrap,
      tierBadges: q('.diag-slide[data-slide="top"] [data-el="cargo-tier-text"]').map((e) => e.textContent),
      behind: q('.diag-slide[data-slide="rear"] [data-el="cargo-behind"]').length,
      strollerPhoto: sp ? { href: sp.getAttribute("href"), cutout: sp.getAttribute("data-cutout"), type: sp.getAttribute("data-type"),
        stance: sp.getAttribute("data-stance"), align: sp.getAttribute("data-align"), ar: sp.getAttribute("preserveAspectRatio") } : null,
      midRot90: /<g transform="rotate\(90 /.test((hero && hero.querySelector('.diag-slide[data-slide="rear"] .diag-panel__rear')) ? hero.querySelector('.diag-slide[data-slide="rear"] .diag-panel__rear').innerHTML : "")
    };
  });

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1200);
  };

  /* ① 뒤에서 보기 2단 적층 — 캐리어 눕힘(flat) */
  await open("?car=sonata&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("부가부 드래곤플라이 플러스"));
  report.steps.rearStack = await readScreen();
  await shot(TAG + "-01-rear-stack-suitcase-flat.png");

  /* ② 위에서 보기 다중 짐 실사(top 컷 3개) */
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(600);
  report.steps.topMulti = await readScreen();
  await shot(TAG + "-02-top-multi-photo.png");

  /* ③ 접힌 웨건 */
  await open("?car=sportage-nq5&cargo=wagon&q=" + encodeURIComponent("부가부 폭스 5 리뉴"));
  report.steps.rearWagon = await readScreen();
  await shot(TAG + "-03-rear-wagon-folded.png");

  /* ④ 기저귀 가방 눕힘(flat) */
  await open("?car=sportage-nq5&cargo=diaper-bag&q=" + encodeURIComponent("부가부 폭스 5 리뉴"));
  report.steps.rearBag = await readScreen();
  await shot(TAG + "-04-rear-bag-flat.png");

  /* ⑤ 유모차 mid 가로 배치 — side 컷 + 90° 회전 */
  await open("?car=ray&q=" + encodeURIComponent("부가부 비5"));
  report.steps.rearMidLandscape = await readScreen();
  await shot(TAG + "-05-rear-mid-landscape.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(17), "| car=" + s.carValue, "| cargo=" + s.cargoValue, "| view=" + s.view,
      "| rear=" + s.rearImages.map((i) => (i.cut || "?") + ":" + (i.tier || "-")).join(","),
      "| plan=" + s.planImages.map((i) => (i.cut || "?") + (i.rot90 ? "r" : "")).join(","),
      "| 2단=" + s.tierBadges.join(","), "| behind=" + s.behind,
      "| stroller=" + (s.strollerPhoto ? s.strollerPhoto.cutout + "/" + s.strollerPhoto.stance + "/" + s.strollerPhoto.align : "-"),
      "| rot90=" + s.midRot90);
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
