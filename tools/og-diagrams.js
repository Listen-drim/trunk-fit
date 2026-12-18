/*
 * og-image.png 용 도면 SVG 뽑기 — app.js 의 실제 렌더러를 그대로 씁니다.
 * 실행: node tools/og-diagrams.js /workspace/tmp/og [carId] [strollerId] [pose]
 *   → <out>/rear.svg, plan.svg, og-data.json
 * 그다음 tools/make-og-image.py 가 카드로 조립해 PNG 로 굽습니다.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA = require(path.join(ROOT, "data.js"));
const STF = require(path.join(ROOT, "app.js"));

const outDir = process.argv[2] || "/workspace/tmp/og";
const carId = process.argv[3] || "carnival-ka4";
const strollerId = process.argv[4] || "bugaboo-fox5";
const pose = process.argv[5] || "auto";
const car = DATA.cars.find((c) => c.id === carId);
const stroller = DATA.strollers.find((s) => s.id === strollerId);
if (!car || !stroller) {
  console.error("없는 차종/유모차:", carId, strollerId);
  process.exit(1);
}
const trunk = {
  w: car.w, d: car.d, h: car.h,
  openingW: car.openingW, openingH: car.openingH, segment: car.segment
};
const fit = STF.evaluateFit(trunk, stroller, { pose: pose });
const carrier = STF.evaluateCarrier(trunk, fit.perm);
const opts = { carrier: carrier.status === "fit" ? carrier : null, pose: pose };
const stance = STF.stanceOf(stroller, fit.perm || fit.missPerm);

fs.mkdirSync(outDir, { recursive: true });
const rear = STF.renderRearSVG(trunk, stroller, fit, opts);
const plan = STF.renderPlanSVG(trunk, stroller, fit, opts);
fs.writeFileSync(path.join(outDir, "rear.svg"), rear);
fs.writeFileSync(path.join(outDir, "plan.svg"), plan);
fs.writeFileSync(path.join(outDir, "og-data.json"), JSON.stringify({
  car: car.brand + " " + car.name,
  stroller: stroller.brand + " " + stroller.model,
  carCount: DATA.cars.length,
  strollerCount: DATA.strollers.length,
  pose: pose,
  stance: stance,
  status: fit.status,
  perm: fit.perm || fit.missPerm,
  clearance: fit.clearance,
  clear: fit.clear,
  carrierFit: carrier.status === "fit"
}, null, 2));
console.log("rear", rear.length, "plan", plan.length, "carrier", carrier.status,
  "status", fit.status, "stance", stance, "clearance", fit.clearance);
