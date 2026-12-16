/*
 * 결과 카드의 "뒤에서 보기" 패널을 그대로 그려 PNG용 SVG로 저장한다.
 * (Chromium 실행이 막힌 환경에서 도면을 눈으로 확인·공유하기 위한 렌더러)
 * 실행: node tools/make-rear-shot.js > ../shots/trunkfit_v3_rear.svg
 */
const path = require("path");
const STF = require(path.join(__dirname, "..", "app.js"));
const DATA = require(path.join(__dirname, "..", "data.js"));

const carId = process.argv[2] || "sportage-nq5";
const strollerId = process.argv[3] || "bugaboo-fox5";
const car = DATA.cars.find((c) => c.id === carId);
const stroller = DATA.strollers.find((s) => s.id === strollerId);

const trunk = {
  w: car.w, d: car.d, h: car.h,
  openingW: car.openingW, openingH: car.openingH,
  segment: car.segment
};
const fit = STF.evaluateFit(trunk, stroller);
const carrier = STF.evaluateCarrier(trunk, fit.perm);
const rear = STF.renderRearSVG(trunk, stroller, fit, {
  carrier: carrier.status === "fit" ? carrier : null
});

const inner = rear.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(rear);
const vw = parseFloat(vb[1]);
const vh = parseFloat(vb[2]);

const vote = fit.status === "no" ? "적재 불가" : (fit.rating === "roomy" ? "여유 적재" : "딱 맞음");
const voteColor = fit.status === "no" ? "#d81b47" : (fit.rating === "roomy" ? "#059669" : "#b45309");
const voteBg = fit.status === "no" ? "#fde8ed" : (fit.rating === "roomy" ? "#e6f6ef" : "#fdf2e2");
const fullComment = STF.commentFor({ stroller, fit, carrier }, { carrier: true });
const comment = fullComment.length > 34 ? fullComment.slice(0, 33) + "…" : fullComment;

const W = 390;
const cardX = 10, cardW = W - 20;
const pad = 14;
const panelX = cardX + pad, panelW = cardW - pad * 2;
const panelPad = 10;
const scale = (panelW - panelPad * 2) / vw;
const rearH = vh * scale;
const headH = 20;
const footH = 16;
const chipsH = 24;
const noteH = 30;
const panelH = panelPad + headH + rearH + footH + chipsH + noteH + panelPad;
const headerH = 96;
const cardH = headerH + panelH + pad;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const chips = fit.status === "no"
  ? [["깊이/높이 부족", "−" + STF.fmtNum(fit.deficit)]]
  : [["가로 여유", "+" + STF.fmtNum(fit.clear.w)], ["세로 여유", "+" + STF.fmtNum(fit.clear.d)], ["높이 여유", "+" + STF.fmtNum(fit.clear.h)]];

const panelBottom = headerH + panelH;
const noteY = panelBottom - panelPad - 1;
const chipTop = noteY - noteH + 4;
let chipX = panelX + panelPad;
let chipsSvg = "";
chips.forEach(([label, val]) => {
  const w = 20 + label.length * 10 + val.length * 8;
  chipsSvg += '<g><rect x="' + chipX + '" y="' + chipTop + '" width="' + w + '" height="18" rx="7" fill="rgba(255,255,255,.06)"/>' +
    '<text x="' + (chipX + 7) + '" y="' + (chipTop + 13) + '" font-size="10.5" fill="rgba(216,230,238,.62)" font-family="Pretendard">' +
    esc(label) + ' <tspan font-weight="800" fill="#a7f3d0">' + esc(val) + "</tspan></text></g>";
  chipX += w + 5;
});

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + Math.round(cardH) + '" viewBox="0 0 ' + W + " " + Math.round(cardH) + '" font-family="Pretendard">' +
  '<defs><linearGradient id="pg" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#0b2338"/><stop offset="1" stop-color="#071a29"/></linearGradient></defs>' +
  '<rect width="' + W + '" height="100%" fill="#f2f4f1"/>' +
  /* 카드 */
  '<rect x="' + cardX + '" y="10" width="' + cardW + '" height="' + Math.round(cardH - 10) + '" rx="18" fill="#ffffff" stroke="#e2e7e1"/>' +
  '<rect x="' + cardX + '" y="10" width="3" height="' + Math.round(cardH - 10) + '" rx="2" fill="' + voteColor + '"/>' +
  /* 카드 헤더 */
  '<text x="' + (panelX) + '" y="42" font-size="10.5" font-weight="700" letter-spacing="0.4" fill="#5d6d76">' + esc(stroller.brand + " · " + stroller.type) + "</text>" +
  '<text x="' + panelX + '" y="66" font-size="18" font-weight="800" letter-spacing="-0.5" fill="#0a1f2c">' + esc(stroller.model) + "</text>" +
  '<rect x="' + (cardX + cardW - pad - 58) + '" y="48" width="58" height="22" rx="11" fill="' + voteBg + '"/>' +
  '<text x="' + (cardX + cardW - pad - 29) + '" y="63" font-size="11" font-weight="800" fill="' + voteColor + '" text-anchor="middle">' + vote + "</text>" +
  '<text x="' + panelX + '" y="86" font-size="12.5" font-weight="600" fill="#2c4049">' + esc(comment) + "</text>" +
  /* 도면 패널 */
  '<rect x="' + panelX + '" y="' + headerH + '" width="' + panelW + '" height="' + Math.round(panelH) + '" rx="15" fill="url(#pg)" stroke="rgba(127,190,210,.18)"/>' +
  '<text x="' + (panelX + panelPad + 2) + '" y="' + (headerH + panelPad + 11) + '" font-size="10" font-weight="700" letter-spacing="0.8" fill="rgba(147,197,253,.75)">트렁크 도면</text>' +
  /* 탭 */
  '<rect x="' + (panelX + panelW - panelPad - 158) + '" y="' + (headerH + panelPad - 1) + '" width="158" height="21" rx="10.5" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.09)"/>' +
  '<rect x="' + (panelX + panelW - panelPad - 157) + '" y="' + (headerH + panelPad) + '" width="78" height="19" rx="9.5" fill="rgba(20,184,166,.22)" stroke="rgba(20,184,166,.38)"/>' +
  '<text x="' + (panelX + panelW - panelPad - 118) + '" y="' + (headerH + panelPad + 13) + '" font-size="10" font-weight="700" fill="#9beedd" text-anchor="middle">뒤에서 보기</text>' +
  '<text x="' + (panelX + panelW - panelPad - 39) + '" y="' + (headerH + panelPad + 13) + '" font-size="10" font-weight="700" fill="rgba(216,230,238,.58)" text-anchor="middle">위에서 보기</text>' +
  /* 도면 */
  '<g transform="translate(' + (panelX + panelPad) + " " + (headerH + panelPad + headH) + ") scale(" + scale + ')">' + inner + "</g>" +
  /* 범례 + 점 */
  '<g font-size="9" fill="rgba(216,230,238,.5)">' +
    '<rect x="' + (panelX + panelPad + 2) + '" y="' + (headerH + panelPad + headH + rearH + 5) + '" width="8" height="8" rx="2" fill="rgba(52,211,153,.35)" stroke="#34d399"/>' +
    '<text x="' + (panelX + panelPad + 14) + '" y="' + (headerH + panelPad + headH + rearH + 13) + '">유모차</text>' +
    '<rect x="' + (panelX + panelPad + 48) + '" y="' + (headerH + panelPad + headH + rearH + 5) + '" width="8" height="8" rx="2" fill="rgba(44,108,136,.6)" stroke="rgba(147,197,253,.5)"/>' +
    '<text x="' + (panelX + panelPad + 60) + '" y="' + (headerH + panelPad + headH + rearH + 13) + '">휠하우스</text>' +
  "</g>" +
  '<rect x="' + (panelX + panelW - panelPad - 34) + '" y="' + (headerH + panelPad + headH + rearH + 7) + '" width="22" height="3" rx="1.5" fill="#34d399"/>' +
  '<rect x="' + (panelX + panelW - panelPad - 10) + '" y="' + (headerH + panelPad + headH + rearH + 7) + '" width="14" height="3" rx="1.5" fill="rgba(255,255,255,.2)"/>' +
  chipsSvg +
  '<text x="' + (panelX + panelPad + 2) + '" y="' + noteY + '" font-size="9.5" fill="rgba(216,230,238,.42)">' +
    "휠하우스 내측 최소폭 기준 · 2열 등받이 경사로 상단 깊이는 수 cm 줄어들 수 있음</text>" +
  "</svg>";

process.stdout.write(svg);
