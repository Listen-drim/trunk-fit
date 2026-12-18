#!/usr/bin/env node
/**
 * v3.36 확인 — 390×844 로컬(또는 라이브)
 *  ① 레이 + 드래곤플라이 플러스 + 20인치×2 + 기저귀 가방 — 가방 위 2단 금지(1개만 가능·2단 0)
 *  ② 쏘나타 디엣지 + 드래곤플라이 플러스 단일 검색 — 개구부 경고 1줄·슬림 광고 고지·베스트 매치 줄 숨김
 * 사용: node tools/shot-v336.js [outDir] [url] [prefix]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser"));
const URL0 = process.argv[3] || "file://" + path.join(ROOT, "index.html");
const TAG = process.argv[4] || "v336";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(process.env.CHROME_TMP || os.tmpdir(), "trunkfit-v336-profile")],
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
    const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    const flag = hero ? hero.querySelector(".flag") : null;
    const disc = document.getElementById("disclosure");
    const note = document.querySelector(".openingnote");
    const rear = hero ? hero.querySelector('.diag-slide[data-slide="rear"]') : null;
    const top = hero ? hero.querySelector('.diag-slide[data-slide="top"]') : null;
    const box = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        text: txt(el), h: Math.round(r.height * 10) / 10, w: Math.round(r.width * 10) / 10,
        fontSize: cs.fontSize, lineHeight: cs.lineHeight, borderTop: cs.borderTopWidth,
        background: cs.backgroundColor, scrollW: el.scrollWidth, clientW: el.clientWidth
      };
    };
    const view = hero && hero.querySelector(".diag-tab.is-active[data-view]");
    return {
      carValue: txt(document.getElementById("ctrl-car-value")),
      cargoValue: txt(document.getElementById("ctrl-cargo-value")),
      cards: qsa(".stroller").length,
      heroId: hero ? hero.dataset.id : null,
      heroClass: hero ? hero.className : null,
      view: view ? view.getAttribute("data-view") : null,
      flag: flag ? { text: txt(flag.querySelector(".flag__text")), hasCompare: !!flag.querySelector(".cmp-btn") } : null,
      badge: txt(hero && hero.querySelector(".cbadge")),
      badgeClass: hero && hero.querySelector(".cbadge") ? hero.querySelector(".cbadge").className : null,
      heroCompareInBadges: !!(hero && hero.querySelector(".stroller__badges .cmp-btn")),
      disclosure: box(disc),
      openingNote: box(note),
      rearCarriers: rear ? qsa('[data-el="carrier"]', rear).length : 0,
      topCarriers: top ? qsa('[data-el="carrier"]', top).length : 0,
      topPhotos: top ? qsa('[data-el="cargo-photo"]', top).map((e) => ({
        href: e.getAttribute("href"), cut: e.getAttribute("data-cut")
      })) : [],
      tierBadges: top ? qsa('[data-el="cargo-tier-badge"]', top).length : 0,
      tierTexts: top ? qsa('[data-el="cargo-tier-text"]', top).map((e) => e.textContent) : [],
      topLabels: top ? qsa('[data-el="cargo-label"]', top).map((e) => e.textContent) : []
    };
  });

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await wait(100);
  };

  /* ① 레이 + 드래곤플라이 + 20인치×2 + 기저귀 가방 — 가방 위 2단 금지 */
  await open("?car=ray&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("드래곤플라이"));
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(450);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(100);
  report.steps.rayBag = await readScreen();
  /* 수정 확인의 핵심인 "총 3개 중 1개만 가능 · …" 배지와 한 개만 남은 탑뷰를 함께 보이도록 배지로 스크롤 */
  await page.evaluate(() => {
    const b = document.querySelector(".stroller--hero .cbadge");
    if (b) b.scrollIntoView({ block: "center" });
  });
  await wait(200);
  await shot(TAG + "-01-ray-bag.png");

  /* ② 쏘나타 디엣지 + 드래곤플라이 단일 검색 — 1줄 개구부 경고·슬림 광고 고지·베스트 매치 숨김 */
  await open("?car=sonata&q=" + encodeURIComponent("드래곤플라이"));
  report.steps.sonataSingle = await readScreen();
  await shot(TAG + "-02-sonata-single.png");

  report.errors = errors;
  fs.writeFileSync(path.join(OUT, TAG + "-report.json"), JSON.stringify(report, null, 2));
  Object.keys(report.steps).forEach((k) => {
    const s = report.steps[k];
    console.log(k.padEnd(15), "| cards=" + s.cards, "| hero=" + s.heroId, "| view=" + s.view,
      "| flag=" + (s.flag ? s.flag.text : "none"), "| badge=" + s.badge,
      "| top=" + s.topCarriers + "/tier" + s.tierBadges,
      "| disc h=" + (s.disclosure && s.disclosure.h) + " border=" + (s.disclosure && s.disclosure.borderTop) + " bg=" + (s.disclosure && s.disclosure.background),
      "| note h=" + (s.openingNote && s.openingNote.h));
  });
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
