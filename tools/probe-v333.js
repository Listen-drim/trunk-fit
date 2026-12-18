#!/usr/bin/env node
/**
 * v3.33 탐침 — 도면 SVG 와 라벨 좌표를 텍스트로 덤프한다.
 * 사용: node tools/probe-v333.js [outDir]
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "browser-probe"));
const URL0 = "file://" + path.join(ROOT, "index.html");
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
  const base = URL0;

  const open = async (query) => {
    await page.goto(base + query, { waitUntil: "load" });
    await wait(1000);
  };

  const dump = async (tag) => {
    const data = await page.evaluate(() => {
      const hero = document.querySelector(".stroller--hero") || document.querySelector(".stroller");
      const read = (slide) => {
        const el = hero ? hero.querySelector('.diag-slide[data-slide="' + slide + '"] svg') : null;
        if (!el) return null;
        const texts = Array.from(el.querySelectorAll("text")).map((t) => ({
          el: t.getAttribute("data-el"), x: +t.getAttribute("x"), y: +t.getAttribute("y"),
          anchor: t.getAttribute("text-anchor"), fs: t.getAttribute("font-size"), txt: t.textContent
        }));
        const rects = Array.from(el.querySelectorAll("rect")).map((r) => ({
          el: r.getAttribute("data-el"), x: +r.getAttribute("x"), y: +r.getAttribute("y"),
          w: +r.getAttribute("width"), h: +r.getAttribute("height"), fill: r.getAttribute("fill")
        }));
        return { html: el.outerHTML, vb: el.getAttribute("viewBox"), texts, rects };
      };
      return { rear: read("rear"), top: read("top") };
    });
    for (const k of ["rear", "top"]) {
      if (data[k]) fs.writeFileSync(path.join(OUT, tag + "-" + k + ".svg"), data[k].html);
    }
    fs.writeFileSync(path.join(OUT, tag + ".json"), JSON.stringify(data, null, 2));
    return data;
  };

  await open("?car=sonata&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("부가부 드래곤플라이 플러스"));
  await dump("01-sonata-stack-rear");
  await page.click('.stroller--hero .diag-tab[data-view="top"]');
  await wait(600);
  await dump("01-sonata-stack-top");

  await open("?car=sportage-nq5&cargo=wagon&q=" + encodeURIComponent("부가부 폭스 5 리뉴"));
  await dump("02-sportage-wagon-rear");

  await open("?car=sonata&cargo=carry20&q=" + encodeURIComponent("부가부 드래곤플라이 플러스"));
  await dump("03-sonata-single20-rear");

  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
