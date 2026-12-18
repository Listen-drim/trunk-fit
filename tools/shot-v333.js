#!/usr/bin/env node
/**
 * v3.33 확인 — 390×844 로컬(또는 라이브)
 * 도면 캡션 겹침·실사 가림 3가지 수정을 실제 화면에서 확인한다.
 *   ① 쏘나타 디엣지 + 드래곤플라이 플러스 + 20인치×2 + 기저귀 가방 → 뒤에서 보기 2단 적층
 *      (안쪽/가려진 짐 캡션 생략 · 얇은 짐 슬림 pill · 입구 45cm 라벨 이동)
 *   ② 같은 조합 → 위에서 보기 (2단 아래 1층 캡션 생략 · 2단 뱃지 + 슬림 라벨)
 *   ③ 스포티지(NQ5) + 폭스 5 + 접이식 웨건 → 뒤에서 보기 (접힌 웨건 슬림 pill)
 * 사용: node tools/shot-v333.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v333";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v333-profile")],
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
    const rear = hero ? hero.querySelector('.diag-slide[data-slide="rear"]') : null;
    const top = hero ? hero.querySelector('.diag-slide[data-slide="top"]') : null;
    const labels = (root) => (root ? Array.from(root.querySelectorAll('[data-el="cargo-label"]')).map((e) => ({
      txt: e.textContent, slim: e.getAttribute("data-slim"), fs: e.getAttribute("font-size"), x: +e.getAttribute("x"), y: +e.getAttribute("y")
    })) : []);
    const specs = (root) => (root ? Array.from(root.querySelectorAll('[data-el="cargo-spec"]')).map((e) => e.textContent) : []);
    const pills = (root) => (root ? Array.from(root.querySelectorAll('[data-el="cargo-slim-bg"]')).map((e) => ({
      x: +e.getAttribute("x"), y: +e.getAttribute("y"), w: +e.getAttribute("width"), h: +e.getAttribute("height")
    })) : []);
    const open = rear ? rear.querySelector('[data-el="opening-label"]') : null;
    const tab = hero && hero.querySelector(".diag-tab.is-active[data-view]");
    return {
      heroId: hero ? hero.dataset.id : null,
      carValue: txt(document.getElementById("ctrl-car-value")),
      cargoValue: txt(document.getElementById("ctrl-cargo-value")),
      view: tab ? tab.getAttribute("data-view") : null,
      rearImgs: q('.diag-slide[data-slide="rear"] [data-el="carrier"]').length,
      rearBehind: q('.diag-slide[data-slide="rear"] [data-el="cargo-behind"]').length,
      rearLabels: labels(rear), rearSpecs: specs(rear), rearPills: pills(rear),
      topCarriers: q('.diag-slide[data-slide="top"] [data-el="carrier"]').length,
      topLabels: labels(top), topSpecs: specs(top), topPills: pills(top),
      topBadges: q('.diag-slide[data-slide="top"] [data-el="cargo-tier-text"]').map((e) => e.textContent),
      opening: open ? { txt: open.textContent, x: +open.getAttribute("x"), y: +open.getAttribute("y"), anchor: open.getAttribute("text-anchor") } : null
    };
  });

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1200);
  };

  /* ① 뒤에서 보기 2단 적층 — 캡션 정리 */
  await open("?car=sonata&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("부가부 드래곤플라이 플러스"));
  report.steps.rearStack = await readScreen();
  await shot(TAG + "-01-rear-stack.png");

  /* ② 위에서 보기 — 2단 아래 1층 캡션 생략 */
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(600);
  report.steps.topStack = await readScreen();
  await shot(TAG + "-02-top-stack.png");

  /* ③ 접힌 웨건 — 슬림 pill */
  await open("?car=sportage-nq5&cargo=wagon&q=" + encodeURIComponent("부가부 폭스 5 리뉴"));
  report.steps.rearWagon = await readScreen();
  await shot(TAG + "-03-rear-wagon-slim.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(11), "| view=" + s.view, "| rear=" + s.rearImgs + " behind=" + s.rearBehind,
      "| rearLabels=" + s.rearLabels.map((l) => l.txt + (l.slim ? "(slim)" : "")).join("/"),
      "| rearSpecs=" + s.rearSpecs.length,
      "| topLabels=" + s.topLabels.map((l) => l.txt + (l.slim ? "(slim)" : "")).join("/"),
      "| topSpecs=" + s.topSpecs.length, "| badges=" + s.topBadges.join(","),
      "| opening=" + (s.opening ? s.opening.txt + "@" + s.opening.x : "-"));
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
