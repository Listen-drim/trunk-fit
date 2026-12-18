#!/usr/bin/env node
/**
 * v3.34 확인 — 390×844 로컬(또는 라이브)
 * 캐리어가 세워진 탑뷰(topStanding)와 눕힌 탑뷰(top) 분기를 실제 화면에서 확인한다.
 *   ① 레이 + 드래곤플라이 플러스 + 20인치 기내 캐리어(세워짐 40×23×55) → 위에서 보기 topStanding
 *   ② 레이 + 드래곤플라이 플러스 + 20인치×2 + 기저귀 가방 → 위에서 보기 가방 top + 2단 캐리어 topStanding
 *   ③ 스포티지(NQ5) + 폭스 5 리뉴 + 20인치(눕힘 55×40×23) → 위에서 보기 기존 top 유지(90° 회전)
 * 사용: node tools/shot-v334.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v334";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v334-profile")],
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
    const top = hero ? hero.querySelector('.diag-slide[data-slide="top"]') : null;
    const photos = top ? Array.from(top.querySelectorAll('[data-el="cargo-photo"]')).map((e) => {
      const wrap = e.closest('[data-el="cargo-photo-wrap"]');
      const box = top.querySelector('[data-el="carrier"][data-cargo-id="' + e.getAttribute("data-cargo-kind") + '"]');
      return {
        href: e.getAttribute("href"), cut: e.getAttribute("data-cut"), kind: e.getAttribute("data-cargo-kind"),
        meet: e.getAttribute("preserveAspectRatio"), rot90: wrap ? wrap.getAttribute("data-rot90") : null,
        w: e.getAttribute("width"), h: e.getAttribute("height")
      };
    }) : [];
    const carriers = top ? Array.from(top.querySelectorAll('[data-el="carrier"]')).map((e) => ({
      id: e.getAttribute("data-cargo-id"), w: +e.getAttribute("data-width") || undefined,
      cw: +e.getAttribute("width"), cd: +e.getAttribute("height"), name: e.getAttribute("data-cargo-name"),
      spec: e.getAttribute("data-cargo-spec")
    })) : [];
    const tab = hero && hero.querySelector(".diag-tab.is-active[data-view]");
    return {
      heroId: hero ? hero.dataset.id : null,
      carValue: txt(document.getElementById("ctrl-car-value")),
      cargoValue: txt(document.getElementById("ctrl-cargo-value")),
      view: tab ? tab.getAttribute("data-view") : null,
      photos, carriers,
      topCarriers: top ? top.querySelectorAll('[data-el="carrier"]').length : 0,
      badges: top ? Array.from(top.querySelectorAll('[data-el="cargo-tier-text"]')).map((e) => e.textContent) : [],
      labels: top ? Array.from(top.querySelectorAll('[data-el="cargo-label"]')).map((e) => e.textContent) : []
    };
  });

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1200);
  };
  const toTop = async () => {
    await page.click('.stroller--hero .diag-tab[data-view="top"]');
    await wait(700);
  };

  /* ① 레이 + 드래곤플라이 + 20인치 세워짐 → topStanding */
  await open("?car=ray&cargo=carry20&q=" + encodeURIComponent("드래곤플라이"));
  await toTop();
  report.steps.standing20 = await readScreen();
  await shot(TAG + "-01-top-standing-20.png");

  /* ② 레이 + 드래곤플라이 + 20인치×2 + 기저귀 가방 → 가방 top + 2단 캐리어 topStanding */
  await open("?car=ray&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("드래곤플라이"));
  await toTop();
  report.steps.standingStack = await readScreen();
  await shot(TAG + "-02-top-standing-stack.png");

  /* ③ 스포티지 + 폭스 5 + 20인치 눕힘 → 기존 top 유지 */
  await open("?car=sportage-nq5&cargo=carry20&q=" + encodeURIComponent("폭스5"));
  await toTop();
  report.steps.lying20 = await readScreen();
  await shot(TAG + "-03-top-lying-20.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(14), "|", s.carValue, "| view=" + s.view, "| carriers=" + s.topCarriers,
      "| photos=" + s.photos.map((p) => p.cut + ":" + p.href.split("/").pop() + (p.rot90 === "1" ? "(rot90)" : "")).join(" / "),
      "| labels=" + s.labels.join(","), "| badges=" + s.badges.join(","));
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
