#!/usr/bin/env node
/**
 * 신규 3종 카드의 쿠팡 버튼 실화면 검증 — 390px.
 * 사용: node tools/shot-links.js [출력폴더]
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "shots"));
const BASE = "file://" + path.join(ROOT, "index.html") + "?car=sportage-nq5";
const TARGETS = ["오이스터 미니 플러스", "조이 팩트", "누나 트리브 넥스트"];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const out = [];

  for (const name of TARGETS) {
    await page.goto(BASE + "&q=" + encodeURIComponent(name.split(" ")[0]), { waitUntil: "networkidle0" });
    await page.waitForSelector(".stroller .btn--coupang", { timeout: 20000 });
    const info = await page.evaluate((target) => {
      const cards = Array.from(document.querySelectorAll(".stroller"));
      const full = (c) => ((c.querySelector(".stroller__brand") || {}).textContent || "").split(" · ")[0].trim() + " " +
        ((c.querySelector(".stroller__name") || {}).textContent || "").trim();
      const card = cards.find((c) => full(c) === target);
      if (!card) return { found: false, titles: cards.map((c) => ((c.querySelector(".stroller__brand") || {}).textContent || "").split(" · ")[0] + " " + (c.querySelector(".stroller__name") || {}).textContent) };
      const btn = card.querySelector(".btn--coupang");
      return {
        found: true,
        name: card.querySelector(".stroller__name").textContent,
        href: btn.getAttribute("href"),
        text: btn.textContent.trim(),
        target: btn.getAttribute("target"),
        rel: btn.getAttribute("rel"),
        avail: card.dataset.avail,
        price: (card.querySelector(".spec--grow b") || {}).textContent
      };
    }, name);
    out.push({ query: name, ...info });
    if (info.found) {
      const el = await page.evaluateHandle((target) => {
        return Array.from(document.querySelectorAll(".stroller")).find((c) =>
          ((((c.querySelector(".stroller__brand") || {}).textContent || "").split(" · ")[0].trim() + " " +
          ((c.querySelector(".stroller__name") || {}).textContent || "").trim()) === target));
      }, name);
      const file = path.join(OUT, "card390-" + name.replace(/\s+/g, "-") + ".png");
      await el.asElement().screenshot({ path: file });
      out[out.length - 1].shot = file;
    }
  }

  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
