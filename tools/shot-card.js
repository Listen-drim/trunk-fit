#!/usr/bin/env node
/**
 * 결과 카드 캡처 — 390px 모바일 실화면 확인용.
 * 사용: node tools/shot-card.js [출력폴더]
 * .stroller 카드의 액션 줄(버튼 2개)과 상세·출처 줄을 닫힌 상태/펼친 상태로 각각 저장합니다.
 */
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "shots"));
const URL = "file://" + path.join(ROOT, "index.html") + "?car=sportage-nq5";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files"]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto(URL, { waitUntil: "networkidle0" });

  await page.waitForSelector(".stroller .btn--coupang", { timeout: 20000 });
  const card = await page.$(".stroller");
  await card.screenshot({ path: path.join(OUT, "card390-closed.png") });

  /* 상세·출처 펼친 상태 */
  await page.$eval(".stroller details.note", (d) => { d.open = true; });
  await new Promise((r) => setTimeout(r, 250));
  await card.screenshot({ path: path.join(OUT, "card390-open.png") });

  /* 액션 줄 버튼 폭 측정 — 펼치기 전후로 같은지 검증 */
  const widths = await page.evaluate(() => {
    const acts = document.querySelector(".stroller__actions");
    const cs = getComputedStyle(acts);
    const coupang = acts.querySelector(".btn--coupang").getBoundingClientRect();
    const save = acts.querySelector(".btn--saveimg").getBoundingClientRect();
    const note = document.querySelector(".stroller details.note").getBoundingClientRect();
    return {
      display: cs.display,
      flexWrap: cs.flexWrap,
      coupang: Math.round(coupang.width),
      save: Math.round(save.width),
      actionsHeight: Math.round(acts.getBoundingClientRect().height),
      noteTop: Math.round(note.top),
      actionsBottom: Math.round(acts.getBoundingClientRect().bottom),
      children: acts.children.length
    };
  });

  /* 닫힌 상태 폭도 측정 */
  await page.$eval(".stroller details.note", (d) => { d.open = false; });
  await new Promise((r) => setTimeout(r, 150));
  const closed = await page.evaluate(() => {
    const acts = document.querySelector(".stroller__actions");
    return {
      coupang: Math.round(acts.querySelector(".btn--coupang").getBoundingClientRect().width),
      save: Math.round(acts.querySelector(".btn--saveimg").getBoundingClientRect().width),
      actionsHeight: Math.round(acts.getBoundingClientRect().height)
    };
  });

  console.log(JSON.stringify({ open: widths, closed }, null, 2));
  await browser.close();
})();
