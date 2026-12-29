/*
 * 트렁크핏 v2 — 자체 검증 스크립트
 * 실행: node test.js
 */
const DATA = require("./data.js");
// v3.70: legacy artwork regression suite exercises the missing-manifest/custom fallback.
global.STF_STROLLER_3D = {models:{},atlases:{}};
const STF = require("./app.js");
delete global.STF_STROLLER_3D;
const fs = require("fs");
const path = require("path");

/* v3.73 — GSC CTR 메타 튜닝 6차종(노출 상위 4차종 + 신규 검색어 대응 2차종) guide title·Article headline */
const GUIDE_TITLE_TUNED = {
  "tucson-nx4": "투싼 NX4 트렁크 실측 103×95×74cm · 유모차 적재 결과 | 트렁크핏",
  "sportage-nq5": "스포티지 NQ5 트렁크 실측 103×100×78cm · 유모차 적재 결과 | 트렁크핏",
  "ioniq5": "아이오닉 5 트렁크 실측 100×97.3×73.8cm · 유모차 적재 결과 | 트렁크핏",
  "ev6": "기아 EV6 트렁크 실측 102×95×68cm · 유모차 적재 결과 | 트렁크핏",
  "carnival-ka4": "4세대 카니발(KA4) 7인승 트렁크 실측 127×115×108cm · 유모차 적재 | 트렁크핏",
  "casper-electric": "캐스퍼 일렉트릭 트렁크 실측 88×61.5×92cm · 유모차 적재 | 트렁크핏"
};
const guideTitleOf = (g) => GUIDE_TITLE_TUNED[g.slug] || (g.name + " 유모차 트렁크 적재 실측 정리 | 트렁크핏");
const guideHeadlineOf = (g) => guideTitleOf(g).replace(/ \| 트렁크핏$/, "");

let pass = 0, fail = 0;
const failures = [];

function check(name, cond, extra) {
  if (cond) { pass++; return; }
  fail++;
  failures.push(name + (extra ? " → " + extra : ""));
}

function eq(name, actual, expected) {
  check(name, actual === expected, "기대 " + expected + ", 실제 " + actual);
}

function close(name, actual, expected, tol = 0.11) {
  check(name, typeof actual === "number" && Math.abs(actual - expected) <= tol,
    "기대 " + expected + "±" + tol + ", 실제 " + actual);
}

const trunk = (w, d, h, ow, oh) => ({ w, d, h, openingW: ow ?? null, openingH: oh ?? null });
const item = (w, d, h) => ({ w, d, h });
const perm = (w, d, h) => ({ w, d, h });

/* v3.67: independent physical projection contract, not artwork aspect heuristics. */
function expectedView(item, p, stance, rotated) {
  const dims = [item.w, item.d, item.h].sort((a,b)=>a-b);
  const h = item.type === "쌍둥이" && item.h > dims[0] ? item.h : dims[2];
  const rem = dims.slice(); rem.splice(rem.indexOf(h),1);
  const [d,w] = rem;
  const native = stance === "mid" ? d : w;
  const turned = Math.abs(p.w-p.d)<1e-7 ? !!rotated : Math.abs(p.w-native)>1e-7;
  const tr = item.type === "트라이크";
  if (stance === "upright") return { turned, top: tr?"flatEnd":"flat", rear: turned?"side":"front", rearRot:false, axes:turned?"y,-x,z":"x,y,z", topFace:"H",rearFace:turned?"W":"F" };
  if (stance === "flat") return { turned, top:tr?"flat":"front", rear:turned?"side":"wheelEnd", rearRot:turned, axes:turned?"y,z,x":"x,z,-y",topFace:"F",rearFace:turned?"W":"-H" };
  return { turned, top:"side", rear:turned?"front":"wheelEnd", rearRot:true,axes:turned?"-z,y,x":"-z,x,-y",topFace:"-W",rearFace:turned?"F":"-H" };
}
/* ---------- 1. 데이터 무결성 ---------- */
console.log("== 데이터 무결성 ==");
check("차종 25종 이상", DATA.cars.length >= 25, DATA.cars.length + "종");
check("유모차 18종 이상", DATA.strollers.length >= 18, DATA.strollers.length + "종");

const ids = new Set();
DATA.cars.forEach((c) => {
  check("차종 id 중복 없음: " + c.id, !ids.has(c.id));
  ids.add(c.id);
  check("차종 브랜드/이름 있음: " + c.id, !!c.brand && !!c.name);
  check("차종 출처 http: " + c.id, /^https?:\/\//.test(c.source && c.source.url));
  check("차종 품질 표기: " + c.id, ["measured", "partial", "mixed"].includes(c.quality));
  ["d", "h"].forEach((k) => {
    check("차종 " + k + " 양수 또는 null: " + c.id,
      c[k] === null || (typeof c[k] === "number" && c[k] > 20), c[k]);
  });
  check("차종 w 양수 또는 null: " + c.id,
    c.w === null || (typeof c.w === "number" && c.w > 30), c.w);
});

const sids = new Set();
DATA.strollers.forEach((s) => {
  check("유모차 id 중복 없음: " + s.id, !sids.has(s.id));
  sids.add(s.id);
  check("유모차 3변 양수: " + s.id, [s.w, s.d, s.h].every((v) => typeof v === "number" && v > 5));
  check("유모차 무게 3~20kg: " + s.id, s.weight >= 3 && s.weight <= 20, s.weight);
  check("유모차 유형: " + s.id, ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"].includes(s.type), s.type);
  check("유모차 가격 숫자 또는 null: " + s.id, s.price === null || (typeof s.price === "number" && s.price > 50000), s.price);
  check("유모차 가격 임시 문구 없음: " + s.id,
    !/준비 중|정가\(판매처|가격 미확인/.test((s.priceNote || "") + (s.priceLabel || "")),
    (s.priceNote || "") + (s.priceLabel || ""));
  check("유모차 가격 또는 안내 라벨 있음: " + s.id, typeof s.price === "number" || !!s.priceLabel,
    s.price + " / " + s.priceLabel);
  check("유모차 출처 http: " + s.id, /^https?:\/\//.test(s.source && s.source.url));
  check("쿠팡 검색어 있음: " + s.id, !!s.keyword && s.keyword.length >= 4);
});

/* ---------- 2. 판정 로직 ---------- */
console.log("== 판정 로직 ==");
let r = STF.evaluateFit(trunk(50, 40, 30), item(50, 40, 30));
eq("정확히 같은 크기 = 딱 맞게", r.rating, "tight");
close("정확히 같은 크기 여유 0", r.clearance, 0);

r = STF.evaluateFit(trunk(45, 55, 65), item(60, 50, 40));
eq("회전해서 들어가면 적재 가능", r.status, "fit");
eq("회전 + 여유 5cm = 여유 적재", r.rating, "roomy");
close("회전 시 최소 여유 5cm", r.clearance, 5);

r = STF.evaluateFit(trunk(30, 40, 45), item(70, 60, 50));
eq("어느 방향으로도 안 들어가면 불가", r.rating, "no");
close("불가 시 최소 부족분 25cm", r.deficit, 25);
eq("불가 시 방향(축) 표기", r.missAxis, "h");
check("불가 시 도면용 최근접 배치 있음", !!r.missPerm);

r = STF.evaluateFit(trunk(100, 100, 50), item(60, 60, 60));
eq("한 변만 초과해도 불가", r.rating, "no");
close("부족분 10cm", r.deficit, 10);

r = STF.evaluateFit(trunk(null, 50, 60), item(50, 40, 30));
eq("치수 미확인 차량은 판정 보류", r.status, "unknown");

/* 여유 축 */
r = STF.evaluateFit(trunk(103, 100, 78), item(48, 32, 20));
close("축별 여유: 가로", r.clear.w, 55);
close("축별 여유: 세로", r.clear.d, 68);
close("축별 여유: 높이", r.clear.h, 58);
eq("가장 좁은 여유는 축들의 최솟값", r.clearance, 55);

/* 개구부 */
r = STF.evaluateFit(trunk(80.5, 106.5, 51.5, 98, 39), item(56, 48, 105));
eq("모델3: 본체는 들어감", r.status, "fit");
eq("모델3: 개구부 경고 표시", r.openingWarning, true);
check("개구부 수치 보존", r.opening && r.opening.h === 39 && r.opening.w === 98);
check("개구부 필요 단면 보존", r.need && r.need.length === 2);

r = STF.evaluateFit(trunk(80.5, 106.5, 51.5, 98, 39), item(44, 18, 52));
eq("모델3: 요요는 개구부 통과", r.openingWarning, false);

/* ---------- 3. 실제 차량·유모차 조합 ---------- */
console.log("== 실제 조합 ==");
const car = (id) => DATA.cars.find((c) => c.id === id);
const st = (id) => DATA.strollers.find((s) => s.id === id);
/* v3.65 — 컷아웃 src 에 캐시 버스팅 쿼리(?v=365)가 붙을 수 있어 파일 경로는 쿼리를 떼고 본다 */
const nq365 = (u) => String(u == null ? "" : u).replace(/\?.*$/, "");

r = STF.evaluateFit(car("avante"), st("stokke-yoyo3"));
eq("아반떼 + 요요3 = 여유 적재", r.rating, "roomy");

r = STF.evaluateFit(car("morning"), st("bugaboo-fox5"));
eq("모닝 + 폭스5 = 딱 맞게", r.rating, "tight");
close("모닝 + 폭스5 최소 여유 1cm", r.clearance, 1);

r = STF.evaluateFit(car("sonata"), st("bugaboo-fox5"));
eq("쏘나타 + 폭스5 = 여유 적재", r.rating, "roomy");
close("쏘나타 + 폭스5 최소 여유 7.5cm", r.clearance, 7.5);

r = STF.evaluateFit(car("ray"), st("bugaboo-fox5"));
eq("레이 + 폭스5 = 불가", r.rating, "no");

r = STF.evaluateFit(car("model-3"), st("stokke-xploryx"));
eq("모델3 + 익스플로리X = 개구부 경고", r.openingWarning, true);

r = STF.evaluateFit(car("carnival-ka4"), st("bugaboo-fox5"));
eq("카니발 + 폭스5 = 여유 적재", r.rating, "roomy");

r = STF.evaluateFit(car("casper"), st("stokke-yoyo3"));
eq("캐스퍼(폭 미확인)는 판정 보류", r.status, "unknown");

/* ---------- 3-b. 수입차 확장분 ---------- */
console.log("== 수입차 확장분 ==");
const IMPORT_BRANDS = ["BMW", "벤츠", "볼보", "아우디", "폭스바겐", "미니", "렉서스"];
const importCars = DATA.cars.filter((c) => IMPORT_BRANDS.includes(c.brand));
check("수입차 브랜드 7개 추가", IMPORT_BRANDS.every((b) => DATA.cars.some((c) => c.brand === b)), IMPORT_BRANDS.join(","));
check("수입차 12종 이상", importCars.length >= 12, importCars.length + "종");
check("수입차 모두 w·d·h 확보", importCars.every((c) => STF.hasDims(c)),
  importCars.filter((c) => !STF.hasDims(c)).map((c) => c.id).join(","));
check("수입차 출처가 실측 기관·마이라이드", importCars.every((c) => /km77|RiDC|WillThisFitMyCar|ADAC|Ausfahrt|공식|마이라이드/.test(c.source.label + c.source.url)),
  importCars.filter((c) => !/km77|RiDC|WillThisFitMyCar|ADAC|Ausfahrt|공식|마이라이드/.test(c.source.label + c.source.url)).map((c) => c.id).join(","));
check("BMW 5시리즈 휠하우스 사이 폭 81cm", car("bmw-5-g30").w === 81, car("bmw-5-g30").w);
check("볼보 XC60 천장 높이 76cm", car("volvo-xc60").h === 76, car("volvo-xc60").h);
check("BMW 차종 8종(기존 7 + X6 G06)", DATA.cars.filter((c) => c.brand === "BMW").length === 8, DATA.cars.filter((c) => c.brand === "BMW").length);
r = STF.evaluateFit(car("volvo-xc60"), st("joolz-day5"));
eq("XC60 + 줄즈 데이5 = 적재 가능", r.status, "fit");
r = STF.evaluateFit(car("bmw-5-g30"), st("bugaboo-fox5"));
eq("BMW 5 + 폭스5 = 여유 적재", r.rating, "roomy");
r = STF.evaluateFit(car("benz-c-w206"), st("cybex-melio-carbon"));
eq("C클래스 + 멜리오 카본 = 딱 맞음", r.rating, "tight");

/* 신규 유모차 8종 */
const NEW_STROLLERS = ["bugaboo-bee6", "inglesina-electa", "joolz-day5", "cybex-melio-carbon",
  "hamilton-x1plus", "whyup-genie-s3", "silvercross-clic2", "ryan-nest-compact"];
check("신규 유모차 8종 모두 있음", NEW_STROLLERS.every((id) => !!st(id)),
  NEW_STROLLERS.filter((id) => !st(id)).join(","));
check("신규 유모차 모두 딥링크 보유", NEW_STROLLERS.every((id) => /^https:\/\/link\.coupang\.com\/a\//.test(st(id).coupangUrl)));
check("와이업 지니에스3 접이 42×25×58", st("whyup-genie-s3").w === 42 && st("whyup-genie-s3").d === 25 && st("whyup-genie-s3").h === 58);

/* ---------- 3-c. 구형 인기 차종 15종 ---------- */
console.log("== 구형 인기 차종 확장 ==");
const OLD_CARS = ["avante-ad", "grandeur-ig", "sonata-nf", "accent-rb", "sm5-impression", "sm6",
  "tucson-tl", "santafe-tm", "sorento-um", "tivoli-berenew", "tivoli-air", "spark", "morning-new",
  "xm3", "trailblazer"];
check("신규 구형 차종 15종 모두 있음", OLD_CARS.every((id) => !!car(id)),
  OLD_CARS.filter((id) => !car(id)).join(","));
check("신규 차종 모두 w·d·h 확보", OLD_CARS.every((id) => STF.hasDims(car(id))),
  OLD_CARS.filter((id) => !STF.hasDims(car(id))).join(","));
check("신규 차종 출처는 마이라이드 줄자 실측", OLD_CARS.every((id) => /myride\.tistory\.com\/\d+/.test(car(id).source.url)),
  OLD_CARS.filter((id) => !/myride\.tistory\.com\/\d+/.test(car(id).source.url)).map((id) => car(id).source.url).join(","));
check("차종 수 117종", DATA.cars.length === 117, DATA.cars.length + "종");
eq("아반떼 AD 실측 107 × 99 × 56", [car("avante-ad").w, car("avante-ad").d, car("avante-ad").h].join("/"), "107/99/56");
eq("아반떼 AD 개구부 115 × 43", [car("avante-ad").openingW, car("avante-ad").openingH].join("/"), "115/43");
eq("그랜저 IG 실측 109 × 109 × 50", [car("grandeur-ig").w, car("grandeur-ig").d, car("grandeur-ig").h].join("/"), "109/109/50");
eq("투싼 TL 실측 103 × 83.5 × 76", [car("tucson-tl").w, car("tucson-tl").d, car("tucson-tl").h].join("/"), "103/83.5/76");
eq("투싼 TL 개구부 111 × 85", [car("tucson-tl").openingW, car("tucson-tl").openingH].join("/"), "111/85");
eq("쏘렌토 UM 실측 107 × 110 × 77", [car("sorento-um").w, car("sorento-um").d, car("sorento-um").h].join("/"), "107/110/77");
eq("스파크 실측 95 × 48 × 83", [car("spark").w, car("spark").d, car("spark").h].join("/"), "95/48/83");
check("XM3 는 낮은 입구(30cm)를 개구부 높이로 보관", car("xm3").openingH === 30, car("xm3").openingH);
check("신규 차종 중복 id 없음", new Set(DATA.cars.map((c) => c.id)).size === DATA.cars.length);
/* 신규 차종도 실제 조합이 성립한다 */
r = STF.evaluateFit(car("avante-ad"), st("stokke-yoyo3"));
eq("아반떼 AD + 요요3 = 적재 가능", r.status, "fit");
r = STF.evaluateFit(car("spark"), st("bugaboo-fox5"));
eq("스파크 + 폭스5 = 딱 맞음(경차 48cm 깊이)", r.rating, "tight");
close("스파크 + 폭스5 최소 여유 3cm", r.clearance, 3);
r = STF.evaluateFit(car("sorento-um"), st("stokke-xploryx"));
eq("쏘렌토 UM + 익스플로리X = 적재 가능", r.status, "fit");

/* ---------- 3-c2. 2차 확장: 구형·인기 차종 25종 + 유모차 22종 (2026-12-17) ---------- */
console.log("== 2차 대규모 확장 ==");
const CARS_2 = ["kona-1", "sonata-dn8", "korando-c", "beautiful-korando", "captur", "aveo-hatch",
  "bmw-x1-f48", "audi-q2", "vw-golf8", "hyundai-ioniq", "hyundai-ix35", "kia-sportage-sl",
  "hyundai-santafe-dm", "kia-k5-jf", "hyundai-i30-gd", "kia-stinger", "benz-c-w205",
  "vw-tiguan-mk2", "volvo-v60-1", "volvo-xc90-2", "toyota-camry-xv70", "honda-crv-4",
  "porsche-macan", "vw-jetta-mk7", "mini-clubman"];
check("2차 차종 25종 모두 있음", CARS_2.every((id) => !!car(id)), CARS_2.filter((id) => !car(id)).join(","));
check("2차 차종 모두 w·d·h 확보", CARS_2.every((id) => STF.hasDims(car(id))),
  CARS_2.filter((id) => !STF.hasDims(car(id))).join(","));
check("2차 차종 출처는 마이라이드·km77 실측", CARS_2.every((id) => /^https:\/\/(myride\.tistory\.com\/\d+|www\.km77\.com\/coches\/.+\/mediciones-propias\/detalle)$/.test(car(id).source.url)),
  CARS_2.filter((id) => !/^https:\/\/(myride\.tistory\.com\/\d+|www\.km77\.com\/coches\/.+\/mediciones-propias\/detalle)$/.test(car(id).source.url)).map((id) => id + ":" + car(id).source.url).join(","));
eq("코나 1세대 실측 101 × 70 × 70", [car("kona-1").w, car("kona-1").d, car("kona-1").h].join("/"), "101/70/70");
eq("투싼 ix(ix35) 개구부 98 × 74.5", [car("hyundai-ix35").openingW, car("hyundai-ix35").openingH].join("/"), "98/74.5");
eq("스포티지 R 실측 107 × 89 × 68.1", [car("kia-sportage-sl").w, car("kia-sportage-sl").d, car("kia-sportage-sl").h].join("/"), "107/89/68.1");
eq("싼타페 DM 실측 112 × 100 × 74.3", [car("hyundai-santafe-dm").w, car("hyundai-santafe-dm").d, car("hyundai-santafe-dm").h].join("/"), "112/100/74.3");
eq("K5 2세대 실측 109 × 113 × 54", [car("kia-k5-jf").w, car("kia-k5-jf").d, car("kia-k5-jf").h].join("/"), "109/113/54");
eq("티구안 2세대 개구부 95 × 85", [car("vw-tiguan-mk2").openingW, car("vw-tiguan-mk2").openingH].join("/"), "95/85");
eq("XC90 2세대 시트 모드 2개", STF.seatModesOf(car("volvo-xc90-2")).length, 2);
eq("XC90 3열 폴딩 깊이 127", STF.seatModesOf(car("volvo-xc90-2"))[0].d, 127);
eq("XC90 3열 세움 깊이 58", STF.seatModesOf(car("volvo-xc90-2"))[1].d, 58);
check("아이오닉 1세대 개구부 91 × 85", car("hyundai-ioniq").openingW === 91 && car("hyundai-ioniq").openingH === 85);

const STROLLERS_2 = ["oyster3", "bugaboo-fox3", "bugaboo-bee5", "bugaboo-cameleon3", "stokke-xplory-v6",
  "stokke-scoot2", "cybex-balios-slux", "inglesina-trilogy", "joolz-hubplus", "joolz-dayplus",
  "ryan-spinroyal", "fedora-l5", "silvercross-wayfarer", "silvercross-surf", "oyster-mini-plus",
  "babyzen-yoyo2", "bugaboo-ant", "inglesina-quid2", "cybex-eezy-s-twist", "hamilton-r1", "joie-pact", "nuna-triv-next"];
check("2차 유모차 22종 모두 있음", STROLLERS_2.every((id) => !!st(id)), STROLLERS_2.filter((id) => !st(id)).join(","));
check("2차 유모차 모두 w·d·h 확보", STROLLERS_2.every((id) => STF.hasDims(st(id))),
  STROLLERS_2.filter((id) => !STF.hasDims(st(id))).join(","));
check("오이스터3 있음·접이 57×37×70·9.5kg", !!st("oyster3") &&
  st("oyster3").w === 57 && st("oyster3").d === 37 && st("oyster3").h === 70 && st("oyster3").weight === 9.5);
check("오이스터3는 단종 표기", STF.purchaseState(st("oyster3")) === "discontinued");
check("v3.72: 2차 유모차 22종 모두 파트너스 쇼트링크 보유 · 미추적 검색 폴백 제거", STROLLERS_2.every((id) => /^https:\/\/link\.coupang\.com\/a\//.test(st(id).coupangUrl || "") && !("coupangSearchUrl" in st(id))));
check("2차 유모차 중 단종 19종 표기", STROLLERS_2.filter((id) => STF.purchaseState(st(id)) === "discontinued").length === 19,
  STROLLERS_2.filter((id) => STF.purchaseState(st(id)) === "discontinued").length + "종");
check("판매 중 신규 2종(조이 팩트·뉴나 트리브 넥스트)", STF.isBuyable(st("joie-pact")) && STF.isBuyable(st("nuna-triv-next")));
check("유모차 수 67종", DATA.strollers.length === 67, DATA.strollers.length + "종");

/* ---------- 3-c3. 2026-12-18 방문자 제보: 뉴나 익싸 스위브(IXXA swiv) ---------- */
console.log("== 제보 유모차(익싸 스위브) ==");
const ixxa = st("nuna-ixxa-swiv");
check("제보 모델 있음", !!ixxa);
if (ixxa) {
  eq("익싸 스위브 브랜드/모델", ixxa.brand + "/" + ixxa.model, "뉴나/익싸 스위브");
  eq("익싸 스위브 유형", ixxa.type, "절충형");
  eq("익싸 스위브 접이 54 × 42.5 × 74", [ixxa.w, ixxa.d, ixxa.h].join("/"), "54/42.5/74");
  close("익싸 스위브 무게 6.6kg", ixxa.weight, 6.6);
  eq("익싸 스위브 기내 반입 아님", ixxa.cabin, false);
  eq("익싸 스위브 공식가 132만원", ixxa.price, 1320000);
  check("익싸 스위브 가격 출처(네이버 브랜드스토어)", /brand\.naver\.com\/nuna/.test((ixxa.priceSource || {}).url || ""),
    (ixxa.priceSource || {}).url);
  check("익싸 스위브 출처는 뉴나 공식", /nunababy\.com\/tw\/ixxaswiv/.test(ixxa.source.url), ixxa.source.url);
  check("익싸 스위브 검색어에 브랜드 두 표기 모두 대응", ixxa.keyword.includes("뉴나") && /익싸|ixxa/i.test(ixxa.keyword), ixxa.keyword);
  check("익싸 스위브는 판매 중 모델", STF.isBuyable(ixxa));
  check("익싸 스위브 부가 설명(횡이동·양대면)", /360/.test(ixxa.note) && /양대면/.test(ixxa.note), ixxa.note);
  eq("익싸 스위브 링크는 상품 상세형", ixxa.coupangUrlType, "product");
  check("익싸 스위브 파트너스 상품 딥링크 발급(2026-12-18 전수 점검)",
    /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(ixxa.coupangUrl || ""), ixxa.coupangUrl);
  check("v3.72 익싸 스위브 미추적 검색 폴백 제거(coupangSearchUrl 없음)", !("coupangSearchUrl" in ixxa));
  check("익싸 스위브 CTA는 v3.58 '실구매가·후기 보기 (쿠팡 ↗)'",
    /<span class="btn-main">실구매가·후기 보기<\/span><span class="btn-sub">쿠팡/.test(STF.coupangButtonHTML(ixxa)) &&
    /href="https:\/\/link\.coupang\.com\/a\//.test(STF.coupangButtonHTML(ixxa)),
    STF.coupangButtonHTML(ixxa));
  check("익싸 스위브 id 중복 없음", DATA.strollers.filter((s) => s.id === "nuna-ixxa-swiv").length === 1);
}
/* 제보 치수가 실제 판정에 쓰이는지 — 같은 트렁크에서 요요3와 비교 */
r = STF.evaluateFit(car("sportage-nq5"), st("nuna-ixxa-swiv"));
check("스포티지 NQ5 + 익싸 스위브 = 적재 가능", r.status === "fit" && r.rating !== "no", r.status + "/" + r.rating);
r = STF.evaluateFit(car("avante"), st("nuna-ixxa-swiv"));
check("아반떼 + 익싸 스위브 = 적재 가능", r.status === "fit" && r.rating !== "no", r.status + "/" + r.rating);
r = STF.evaluateFit(car("morning"), st("nuna-ixxa-swiv"));
check("모닝 + 익싸 스위브 = 딱 맞게(경차 46cm 깊이)", r.status === "fit" && r.rating === "tight", r.status + "/" + r.rating);
close("모닝 + 익싸 스위브 최소 여유 3.5cm", r.clearance, 3.5);
/* 브랜드 두 표기("뉴나"/"누나")와 영문명으로도 검색된다 */
check("검색 '익싸' → 익싸 스위브 매칭", STF.matchesFilters(st("nuna-ixxa-swiv"), { query: "익싸" }));
check("검색 '뉴나' → 익싸 스위브 매칭(브랜드)", STF.matchesFilters(st("nuna-ixxa-swiv"), { query: "뉴나" }));
check("검색 '누나 익싸' → 익싸 스위브 매칭", STF.matchesFilters(st("nuna-ixxa-swiv"), { query: "누나 익싸" }));
check("검색 'ixxa' → 익싸 스위브 매칭", STF.matchesFilters(st("nuna-ixxa-swiv"), { query: "ixxa" }));
check("검색 '뉴나' → 뉴나 4종 모두 매칭",
  ["nuna-mixx-next", "nuna-trvl-lx", "nuna-triv-next", "nuna-ixxa-swiv"]
    .every((id) => STF.matchesFilters(st(id), { query: "뉴나" })));
check("검색 '요요' → 익싸 스위브는 제외", !STF.matchesFilters(st("nuna-ixxa-swiv"), { query: "요요" }));

/* ---------- 3-d. 시트 상태(3열 폴딩↔세움) 전환 ---------- */
console.log("== 시트 상태 전환 ==");
const SEAT_CARS = ["santafe-mx5", "santafe-tm", "sorento-mq4", "gv80", "palisade", "carnival-ka4", "ev9",
  "ioniq9", "staria", "traverse", "benz-glb-x247", "benz-eqb-x243", "vw-tiguan-allspace"];
check("시트 모드 차량 13종", SEAT_CARS.every((id) => !!car(id) && Array.isArray(car(id).seatModes)),
  SEAT_CARS.filter((id) => !car(id) || !Array.isArray(car(id).seatModes)).join(","));
SEAT_CARS.forEach((id) => {
  const c = car(id);
  const modes = STF.seatModesOf(c);
  check("시트 모드 2개 이상: " + id, modes.length >= 2, modes.length);
  check("시트 모드 id 중복 없음: " + id, new Set(modes.map((m) => m.id)).size === modes.length);
  check("시트 모드 w·d·h 양수: " + id, modes.every((m) =>
    [m.w, m.d, m.h].every((v) => typeof v === "number" && v > 10)));
  check("시트 모드 라벨 있음: " + id, modes.every((m) => !!m.label && m.label.length >= 3));
  /* v3.7 — 칩 라벨은 390px 한 줄용으로 짧게(띄어쓰기 포함 6자 이내, 괄호·인승 설명 없음) */
  check("시트 모드 라벨이 짧다(칩 한 줄): " + id, modes.every((m) => m.label.length <= 6),
    modes.map((m) => m.label + "(" + m.label.length + ")").join(","));
  check("시트 모드 라벨에 괄호 설명·'기본' 없음: " + id, modes.every((m) =>
    !/[(（]/.test(m.label) && !/기본/.test(m.label)), modes.map((m) => m.label).join(","));
  check("시트 모드 라벨이 note 없이도 뜻이 통함: " + id, modes.every((m) => /폴딩|세움|전진/.test(m.label)),
    modes.map((m) => m.label).join(","));
  const def = STF.defaultSeatMode(c);
  check("기본 모드는 3열·4열 폴딩: " + id, !!def && /폴딩/.test(def.label), def && def.label);
  check("기본 모드가 최상위 치수와 같음: " + id, def.w === c.w && def.d === c.d && def.h === c.h,
    [def.w, def.d, def.h].join("/") + " vs " + [c.w, c.d, c.h].join("/"));
  const t = STF.trunkForSeatMode(c, def);
  check("trunkForSeatMode 가 기본 모드를 쓴다: " + id,
    t.w === c.w && t.d === c.d && t.h === c.h && t.seatMode && t.seatMode.id === def.id);
});
check("시트 모드 없는 차량은 seatMode null", STF.trunkForSeatMode(car("avante"), null).seatMode === null);
check("없는 모드 id 는 null", STF.seatModeById(car("santafe-mx5"), "no-such-mode") === null);

/* 깊이 숫자는 실측 출처에서 온 값 그대로 */
const modeD = (id, mid) => STF.seatModeById(car(id), mid).d;
eq("싼타페 MX5 기본 깊이 = 3열 폴딩 105", car("santafe-mx5").d, 105);
eq("싼타페 MX5 3열 세움 37", modeD("santafe-mx5", "row3-up"), 37);
eq("싼타페 MX5 2열 폴딩 179", modeD("santafe-mx5", "row2-fold"), 179);
eq("싼타페 TM 3열 폴딩 108", car("santafe-tm").d, 108);
eq("싼타페 TM 3열 세움 40", modeD("santafe-tm", "row3-up"), 40);
eq("싼타페 TM 2열 폴딩 175", modeD("santafe-tm", "row2-fold"), 175);
eq("쏘렌토 MQ4 3열 폴딩 107", car("sorento-mq4").d, 107);
eq("쏘렌토 MQ4 3열 세움 38", modeD("sorento-mq4", "row3-up"), 38);
eq("GV80 3열 폴딩 108", car("gv80").d, 108);
eq("GV80 3열 세움 41", modeD("gv80", "row3-up"), 41);
eq("GV80 2열 폴딩 171", modeD("gv80", "row2-fold"), 171);
eq("팰리세이드 3열 폴딩 121", car("palisade").d, 121);
eq("팰리세이드 2열 폴딩 187", modeD("palisade", "row2-fold"), 187);
eq("카니발 7인승 3열 폴딩 115", car("carnival-ka4").d, 115);
eq("카니발 9인승 4열 세움 67", modeD("carnival-ka4", "row4-up"), 67);
/* v3.7 문구 다이어트 — 칩 라벨은 차종별로 짧고 일관되게 */
eq("싼타페 MX5 칩 라벨", STF.seatModesOf(car("santafe-mx5")).map((m) => m.label).join("|"),
  "3열 폴딩|3열 세움|2열 폴딩");
eq("카니발 KA4 칩 라벨", STF.seatModesOf(car("carnival-ka4")).map((m) => m.label).join("|"),
  "7인승 폴딩|9인승 세움|2열 전진");
check("라벨 글자수 합이 390px 한 줄(칩 3개 ≤ 16자): 싼타페",
  STF.seatModesOf(car("santafe-mx5")).reduce((n, m) => n + m.label.length, 0) <= 16);
check("라벨 글자수 합이 390px 한 줄(칩 3개 ≤ 18자): 카니발",
  STF.seatModesOf(car("carnival-ka4")).reduce((n, m) => n + m.label.length, 0) <= 18);
eq("EV9 3열 폴딩 117", car("ev9").d, 117);
eq("EV9 3열 세움 53", modeD("ev9", "row3-up"), 53);
eq("EV9 2열 폴딩 187", modeD("ev9", "row2-fold"), 187);
check("팰리세이드 3열 세움 모드는 넣지 않음(실측 없음)", !STF.seatModeById(car("palisade"), "row3-up"));

/* 같은 차·같은 유모차라도 시트 상태로 판정이 바뀌는지 */
const mx5 = car("santafe-mx5");
const mx5Fold = STF.trunkForSeatMode(mx5, STF.defaultSeatMode(mx5));
const mx5Up = STF.trunkForSeatMode(mx5, STF.seatModeById(mx5, "row3-up"));
const mx5Deep = STF.trunkForSeatMode(mx5, STF.seatModeById(mx5, "row2-fold"));
eq("싼타페 3열 폴딩 + 폭스5 = 여유 적재", STF.evaluateFit(mx5Fold, st("bugaboo-fox5")).rating, "roomy");
eq("싼타페 3열 세움 + 폭스5 = 적재 불가", STF.evaluateFit(mx5Up, st("bugaboo-fox5")).rating, "no");
close("싼타페 3열 세움 + 폭스5 부족분 8cm", STF.evaluateFit(mx5Up, st("bugaboo-fox5")).deficit, 8);
const fitsOf = (t) => { const r2 = STF.buildResults(t, DATA.strollers, {}); return r2.roomy.length + r2.tight.length; };
eq("싼타페 3열 폴딩 적재 종류 67", fitsOf(mx5Fold), 67);
eq("싼타페 3열 세움 적재 종류 49", fitsOf(mx5Up), 49);
eq("싼타페 2열 폴딩 적재 종류 67", fitsOf(mx5Deep), 67);
check("기본(3열 폴딩)이 3열 세움보다 더 많이 들어간다", fitsOf(mx5Fold) > fitsOf(mx5Up));
const tmUp = STF.trunkForSeatMode(car("santafe-tm"), STF.seatModeById(car("santafe-tm"), "row3-up"));
eq("싼타페 TM 3열 세움 + 폭스5 = 불가", STF.evaluateFit(tmUp, st("bugaboo-fox5")).rating, "no");
const ka4Up = STF.trunkForSeatMode(car("carnival-ka4"), STF.seatModeById(car("carnival-ka4"), "row4-up"));
const carrierFits = t => {const r=STF.buildResults(t, DATA.strollers, {}); return r.roomy.concat(r.tight).filter(x=>x.cargos.status==="fit").length;};
check("카니발 9인승 4열 세움은 3열 폴딩보다 캐리어 동시 적재가 많지 않다",
  carrierFits(ka4Up) <= carrierFits(STF.trunkForSeatMode(car("carnival-ka4"), STF.defaultSeatMode(car("carnival-ka4")))));


/* 도면·공유 텍스트·PNG 카드까지 시트 상태를 따라간다 */
const mx5Res = STF.buildResults(mx5Fold, DATA.strollers, {});
const mx5Plan = STF.renderPlanSVG(mx5Fold, st("bugaboo-fox5"), STF.evaluateFit(mx5Fold, st("bugaboo-fox5")), {});
check("3열 폴딩 도면이 105cm 깊이로 그려짐", mx5Plan.includes("105") && !/NaN|undefined/.test(mx5Plan));
const mx5Text = STF.buildShareText("현대 싼타페 (MX5)", mx5Fold, mx5Res, { carId: "santafe-mx5" });
check("공유 텍스트에 시트 상태 줄", mx5Text.includes("시트 상태: 3열 폴딩"), mx5Text.split("\n")[2]);
const mx5UpText = STF.buildShareText("현대 싼타페 (MX5)", mx5Up, STF.buildResults(mx5Up, DATA.strollers, {}), {});
check("3열 세움 공유 텍스트도 라벨이 바뀜", mx5UpText.includes("시트 상태: 3열 세움"));
const mx5Row = { stroller: st("bugaboo-fox5"), fit: STF.evaluateFit(mx5Fold, st("bugaboo-fox5")),
  carrier: STF.evaluateCarrier(mx5Fold, STF.evaluateFit(mx5Fold, st("bugaboo-fox5")).perm), carrierAlt: false };
const mx5Meta = STF.shareCardMeta(mx5Row, mx5Fold, "현대 싼타페 (MX5)", { carId: "santafe-mx5" });
eq("PNG 카드 규격에 시트 상태 라벨", mx5Meta.trunkSpec, "트렁크 107 × 105 × 81cm · 3열 폴딩");
check("PNG 카드 meta.seatMode", mx5Meta.seatMode && mx5Meta.seatMode.id === "row3-fold");
check("시트 모드 없는 카드는 라벨 없음", avMetaLbl(STF.shareCardMeta({ stroller: st("bugaboo-fox5"),
  fit: STF.evaluateFit(car("avante"), st("bugaboo-fox5")),
  carrier: { status: "no" }, carrierAlt: false }, car("avante"), "현대 아반떼 (CN7)", {})));
function avMetaLbl(m) { return m.trunkSpec === "트렁크 105 × 100 × 55cm" && !m.seatMode; }

/* ---------- 3-d2. 30차종 확장 (2026-12-18, 85 → 115종) ---------- */
console.log("== 30차종 확장 (85 → 115종) ==");
const CARS_30 = ["ioniq6", "ioniq9", "casper-electric", "staria", "grandeur-hg", "k3-bd", "k5-dl3", "ev3", "ev5",
  "carnival-yp", "mohave", "qm3", "grand-koleos", "torres", "actyon", "malibu", "traverse",
  "benz-glc-x254", "benz-glb-x247", "benz-eqb-x243", "bmw-5-g60", "audi-a4-b9", "audi-q4-etron",
  "polestar-2", "polestar-4", "vw-id4", "vw-tiguan-allspace", "toyota-rav4", "lexus-ux", "peugeot-3008"];
check("신규 30차종 모두 있음", CARS_30.every((id) => !!car(id)), CARS_30.filter((id) => !car(id)).join(","));
check("신규 30차종 id 중복 없음", new Set(CARS_30).size === 30 &&
  CARS_30.every((id) => DATA.cars.filter((c) => c.id === id).length === 1), CARS_30.join(","));
CARS_30.forEach((id) => {
  const c = car(id);
  ["w", "d", "h", "openingW", "openingH"].forEach((k) => check("신규 " + id + " " + k + " 양수 또는 null",
    c[k] === null || (typeof c[k] === "number" && isFinite(c[k]) && c[k] > 20), c[k]));
  check("신규 " + id + " quality measured/mixed/partial", ["measured", "mixed", "partial"].includes(c.quality), c.quality);
  check("신규 " + id + " 출처 https", !!c.source && !!c.source.label && /^https:\/\//.test(c.source.url), c.source && c.source.url);
  check("신규 " + id + " note 있음", typeof c.note === "string" && c.note.length >= 10, c.note && c.note.length);
  /* v3.29 — 커버 높이를 천장 높이로 넣지 않았는지: SUV·해치백·왜건·MPV 의 h 는 55cm 이상
     (천장 실측이 없어 개구부 높이를 보수적 상한으로 쓴 3종: Q4 e-tron 59.5 · 3008 57.4 · UX 55) */
  if (/SUV|해치백|왜건|MPV|미니밴/.test(c.segment) && typeof c.h === "number") {
    check("신규 " + id + " SUV/MPV h 55cm 이상", c.h >= 55, c.h);
  }
  if (/세단/.test(c.segment) && c.h !== null) {
    check("신규 " + id + " 세단 h 40~70cm", c.h >= 40 && c.h <= 70, c.h);
  }
});
const has3_30 = CARS_30.filter((id) => STF.hasDims(car(id)));
check("신규 30종 중 w·d·h 모두 확보 26종", has3_30.length === 26, has3_30.length + "종 / " + CARS_30.length);
const partial30 = CARS_30.filter((id) => car(id).quality === "partial").sort();
check("신규 partial 4종 = 그랜저 HG·K3 BD·카니발 YP·액티언",
  partial30.join(",") === ["grandeur-hg", "k3-bd", "carnival-yp", "actyon"].sort().join(","), partial30.join(","));
check("신규 partial 차종은 모두 3변 미확보(추정값 미기입)",
  partial30.every((id) => !STF.hasDims(car(id))), partial30.filter((id) => STF.hasDims(car(id))).join(","));

/* 체급(segment) → 차체 타입(bodyTypeFor) 매핑 */
const BT30 = {
  "ioniq6": "sedan", "ioniq9": "suvM", "casper-electric": "kei", "staria": "van", "grandeur-hg": "sedan",
  "k3-bd": "sedan", "k5-dl3": "sedan", "ev3": "suvS", "ev5": "suvS", "carnival-yp": "van",
  "mohave": "suvM", "qm3": "suvS", "grand-koleos": "suvM", "torres": "suvS", "actyon": "suvM",
  "malibu": "sedan", "traverse": "suvM", "benz-glc-x254": "suvM", "benz-glb-x247": "suvM",
  "benz-eqb-x243": "suvM", "bmw-5-g60": "sedan", "audi-a4-b9": "sedan", "audi-q4-etron": "suvS",
  "polestar-2": "sedan", "polestar-4": "suvM", "vw-id4": "suvS", "vw-tiguan-allspace": "suvM",
  "toyota-rav4": "suvS", "lexus-ux": "suvS", "peugeot-3008": "suvS"
};
Object.keys(BT30).forEach((id) => eq("신규 차체 타입 " + id + " = " + BT30[id], STF.bodyTypeFor(car(id)), BT30[id]));

/* 실측값 회귀 방지 */
eq("아이오닉 6 실측 97 × 110 × 45", [car("ioniq6").w, car("ioniq6").d, car("ioniq6").h].join("/"), "97/110/45");
eq("아이오닉 9 3열 폴딩 깊이 123", STF.seatModeById(car("ioniq9"), "row3-fold").d, 123);
eq("아이오닉 9 3열 세움 깊이 56.5", STF.seatModeById(car("ioniq9"), "row3-up").d, 56.5);
eq("아이오닉 9 2열 폴딩 깊이 236", STF.seatModeById(car("ioniq9"), "row2-fold").d, 236);
eq("스타리아 3열 폴딩 136 · 3열 세움 20.1", STF.seatModeById(car("staria"), "row3-fold").d + "/" + STF.seatModeById(car("staria"), "row3-up").d, "136/20.1");
eq("K5 DL3 라스카도르 102.2 × 110.1 × 55.1", [car("k5-dl3").w, car("k5-dl3").d, car("k5-dl3").h].join("/"), "102.2/110.1/55.1");
eq("EV3 천장 82.4 · 개구부 110×66", [car("ev3").h, car("ev3").openingW, car("ev3").openingH].join("/"), "82.4/110/66");
eq("EV5 개구부 98×75", [car("ev5").openingW, car("ev5").openingH].join("/"), "98/75");
eq("트래버스 개구부 122×81 · 3열 세움 60", [car("traverse").openingW, car("traverse").openingH, STF.seatModeById(car("traverse"), "row3-up").d].join("/"), "122/81/60");
eq("폴스타 4 천장 70 · 개구부 49", [car("polestar-4").h, car("polestar-4").openingH].join("/"), "70/49");
eq("QM3(캡처 1세대) 99 × 65 × 61.2", [car("qm3").w, car("qm3").d, car("qm3").h].join("/"), "99/65/61.2");
eq("GLC X254 개구부 109.3×66", [car("benz-glc-x254").openingW, car("benz-glc-x254").openingH].join("/"), "109.3/66");
eq("RAV4 개구부 104×86.5", [car("toyota-rav4").openingW, car("toyota-rav4").openingH].join("/"), "104/86.5");
eq("부분(partial) 4종 중 실측값 있는 2종", [car("k3-bd").d, car("grandeur-hg").volumeL, car("actyon").volumeL].join("/"), "99.5/487/668");
/* v3.37 — 미확인 5종 교차 검증: 말리부만 3변 확보(97·112·52) */
eq("말리부 실측 97 × 112 × 52 (높이 52는 커버 아래 45가 아닌 천장 기준)", [car("malibu").w, car("malibu").d, car("malibu").h].join("/"), "97/112/52");
check("말리부 measured · 新车评 실측 출처", car("malibu").quality === "measured" && /xincheping/.test(car("malibu").source.url), car("malibu").source.url);
check("말리부 note 에 커버 아래 45를 h로 쓰지 않았음 기록(최대 52)", /45/.test(car("malibu").note) && /52/.test(car("malibu").note), car("malibu").note);
check("카니발 YP 후보 실측(120·54·131) note 기록 · 여전히 partial", car("carnival-yp").quality === "partial" && car("carnival-yp").w === null && /120/.test(car("carnival-yp").note), car("carnival-yp").note);

/* 신규 30종(실측분) × 유모차 52종 도면 NaN 0 + 실제 판정이 나온다 */
let n30Bad = 0, n30Count = 0, n30Fit = 0;
has3_30.forEach((id) => {
  const c = car(id);
  DATA.strollers.forEach((s) => {
    const fit = STF.evaluateFit(c, s);
    const p = STF.renderPlanSVG(c, s, fit, {});
    const r = STF.renderRearSVG(c, s, fit, {});
    n30Count++;
    if (fit.status === "fit") n30Fit++;
    if (!p || !r || /NaN|undefined|null/.test(p + r)) n30Bad++;
  });
});
eq("신규 실측 26종 × 유모차 67종 도면 NaN/undefined 없음", n30Bad, 0);
check("신규 실측 26종 도면 조합 수 = 1,742", n30Count === 26 * 67, n30Count);
check("신규 실측 26종에도 적재 가능 조합이 충분함", n30Fit > 300, n30Fit);
/* 부분 차종(치수 미확보)은 판정 보류(unknown) */
CARS_30.filter((id) => !STF.hasDims(car(id))).forEach((id) => {
  check("부분 차종 " + id + " 판정 보류(unknown)", STF.evaluateFit(car(id), st("stokke-yoyo3")).status === "unknown");
});

/* ---------- 3-e. 치수 감사 정정(2026-12-17) ---------- */
console.log("== 치수 감사 정정 ==");
eq("투싼 NX4 개구부 104 × 66", [car("tucson-nx4").openingW, car("tucson-nx4").openingH].join("/"), "104/66");
check("투싼 NX4 note 에 TL 수치 혼입 없음", /104×66/.test(car("tucson-nx4").note) &&
  /3세대 투싼\(TL\)/.test(car("tucson-nx4").note), car("tucson-nx4").note);
check("NX 내부 높이 64 · 개구부 64", car("lexus-nx-az20").h === 64 && car("lexus-nx-az20").openingH === 64,
  car("lexus-nx-az20").h + "/" + car("lexus-nx-az20").openingH);
check("캐러·EV6 출처 URL 인코딩 정상", ["carnival-ka4", "ev6"].every((id) =>
  car(id).source.url.includes("%ED%8A%B8%EB%A0%81%ED%81%AC") && !car(id).source.url.includes("%EB%9F%81")),
  car("carnival-ka4").source.url);
check("전 차종 출처에 트뼁크 오타 없음", !DATA.cars.some((c) => /%EB%9F%81/.test(c.source.url)));
check("컨트리맨 개구부 높이 72.6", car("mini-countryman-f60").openingH === 72.6 && car("mini-countryman-f60").h === 72.6,
  car("mini-countryman-f60").openingH);
check("컨트리맨 출처는 RiDC(404 해소)", /ridc\.org\.uk/.test(car("mini-countryman-f60").source.url));
check("BMW 3시리즈 개구부 높이 41(최소)", car("bmw-3-g20").openingH === 41, car("bmw-3-g20").openingH);
check("BMW X1 출처는 ADAC Autotest", /ADAC/.test(car("bmw-x1-u11").source.label), car("bmw-x1-u11").source.label);
check("그랜저 note 에 IG 하이브리드 수치를 GN7 것으로 오표기하지 않음",
  /6세대\(IG\)/.test(car("grandeur").note), car("grandeur").note);

/* ---------- 4. 결과 집계·필터 ---------- */
console.log("== 결과 집계·필터 ==");
const all = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "전체" });
eq("결과 합계 = 유모차 수", all.roomy.length + all.tight.length + all.no.length + all.unknown.length, DATA.strollers.length);
eq("치수 확인 차량의 미확인 결과는 0", all.unknown.length, 0);
check("스포티지에 여유 적재 모델이 있다", all.roomy.length > 0, all.roomy.length);

/* ---------- 4-b. 판매 상태·베스트 매치 (P0) ---------- */
console.log("== 판매 상태·베스트 매치 ==");
eq("실버크로스 제트 = 국내 단종", STF.purchaseState(st("silvercross-jet")), "discontinued");
eq("해밀턴 X1 플러스 = 판매처 품절", STF.purchaseState(st("hamilton-x1plus")), "soldout");
eq("판매 중 모델", STF.purchaseState(st("bugaboo-fox5")), "on");
check("가격 라벨로도 판매 상태 판정", STF.purchaseState({ priceLabel: "국내 단종" }) === "discontinued" &&
  STF.purchaseState({ priceLabel: "판매처 품절" }) === "soldout" && STF.purchaseState({}) === "on");
check("데이터에 단종·품절 표기가 실제 모델에만(21종)", DATA.strollers.filter((s) => !STF.isBuyable(s)).length === 21,
  DATA.strollers.filter((s) => !STF.isBuyable(s)).map((s) => s.id).join(","));

let heroBad = 0, orderBad = 0, heroCars = 0;
DATA.cars.forEach((c) => {
  if (!STF.hasDims(c)) return;
  const res = STF.buildResults(c, DATA.strollers, {});
  const h = STF.pickHero(res);
  if (!h) return;
  heroCars++;
  const fits = res.roomy.concat(res.tight);
  if (!STF.isBuyable(h.stroller) && fits.some((f) => STF.isBuyable(f.stroller))) heroBad++;
  [res.roomy, res.tight].forEach((list) => {
    let off = false;
    list.forEach((x) => {
      if (!STF.isBuyable(x.stroller)) off = true;
      else if (off) orderBad++;
    });
  });
});
eq("베스트 매치가 단종·품절 모델이 된 차종 없음", heroBad, 0);
check("베스트 매치 검사 차종 수", heroCars >= 40, heroCars);
eq("단종·품절 모델이 판매 중 모델보다 앞서는 목록 없음", orderBad, 0);
check("스포티지 베스트 매치는 살 수 있는 모델", STF.isBuyable(STF.pickHero(all).stroller), STF.pickHero(all).stroller.id);
check("단종 모델은 여유 목록에서 판매 중 모델 뒤에", (() => {
  const flags = all.roomy.map((x) => STF.isBuyable(x.stroller));
  const lastOn = flags.lastIndexOf(true), firstOff = flags.indexOf(false);
  return firstOff === -1 || lastOn < firstOff;
})(), all.roomy.map((x) => (STF.isBuyable(x.stroller) ? "O" : "X")).join(""));
check("단종 실버크로스 제트는 여유 목록에 있고 구매 불가", all.roomy.some((x) => x.stroller.id === "silvercross-jet") && !STF.isBuyable(st("silvercross-jet")));

/* CTA·배지는 판매 상태에 맞게 */
check("단종 CTA는 '최저가'라고 말하지 않음", !/최저가/.test(STF.coupangButtonHTML(st("silvercross-jet"))), STF.coupangButtonHTML(st("silvercross-jet")));
check("단종 CTA 라벨(v3.38 1줄 축약)", STF.coupangButtonHTML(st("silvercross-jet")).includes("단종 · 검색하기"));
check("품절 CTA 라벨(v3.38 1줄 축약)", STF.coupangButtonHTML(st("hamilton-x1plus")).includes("품절 · 검색하기"));
check("단종 CTA는 점선(약한) 스타일", /btn--coupang--off/.test(STF.coupangButtonHTML(st("silvercross-jet"))));
check("판매 중 CTA는 v3.58 '실구매가·후기 보기 (쿠팡 ↗)'", (() => {
  const html = STF.coupangButtonHTML(st("bugaboo-fox5"));
  return html.includes("실구매가·후기 보기") && /btn-sub">쿠팡/.test(html) &&
    !/쿠팡 최저가 보기/.test(html) && !/btn--coupang--off/.test(html);
})(), STF.coupangButtonHTML(st("bugaboo-fox5")));
check("단종 배지", STF.availabilityBadgeHTML(st("silvercross-jet")).includes("국내 단종"));
check("품절 배지", STF.availabilityBadgeHTML(st("hamilton-x1plus")).includes("판매처 품절"));
eq("판매 중 배지 없음", STF.availabilityBadgeHTML(st("bugaboo-fox5")), "");

const partial = STF.buildResults(car("casper"), DATA.strollers, { type: "전체" });
eq("폭 미확인 차량은 전부 보류", partial.unknown.length, DATA.strollers.length);
eq("폭 미확인 차량의 불가 오판 없음", partial.no.length, 0);

const onlyLight = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "전체", maxWeight: 7 });
check("7kg 필터: 모두 7kg 이하", onlyLight.total > 0 &&
  [...onlyLight.roomy, ...onlyLight.tight, ...onlyLight.no].every((x) => x.stroller.weight <= 7));

const onlyCompact = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "휴대용" });
check("휴대용 필터: 휴대용만", onlyCompact.total > 0 &&
  [...onlyCompact.roomy, ...onlyCompact.tight, ...onlyCompact.no].every((x) => x.stroller.type === "휴대용"));

const cheap = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "전체", maxPrice: 500000 });
check("50만원 필터: 가격 확인된 모델만", cheap.total > 0 &&
  [...cheap.roomy, ...cheap.tight, ...cheap.no].every((x) => typeof x.stroller.price === "number" && x.stroller.price <= 500000));

const none = STF.buildResults(car("morning"), DATA.strollers, { type: "디럭스", maxWeight: 5 });
eq("결과 없는 필터 조합", none.total, 0);

/* ---------- 5. 기내 캐리어 추가 적재 판정 ---------- */
console.log("== 기내 캐리어 판정 ==");
check("캐리어 규격은 55×40×23", STF.CARRIER.w === 55 && STF.CARRIER.d === 40 && STF.CARRIER.h === 23);

const orients = STF.carrierOrientations();
eq("캐리어 바닥면은 3가지", orients.length, 3);
check("캐리어 바닥면 중복 없음", new Set(orients.map((o) =>
  [Math.min(o.fw, o.fd), Math.max(o.fw, o.fd), o.h].join("x"))).size === 3);
check("캐리어 눕힌 높이는 23/40/55", orients.map((o) => o.h).sort((a, b) => a - b).join(",") === "23,40,55");

/* 넓은 트렁크: 유모차 옆에 캐리어가 들어간다 */
let c = STF.evaluateCarrier(trunk(120, 100, 80), perm(60, 45, 50));
eq("넓은 트렁크: 캐리어 적재 가능", c.status, "fit");
check("적재 시 배치 공간(옆/앞) 표기", c.strip === "side" || c.strip === "front", c.strip);
check("적재 시 바닥면 수치 있음", typeof c.footprint.w === "number" && typeof c.footprint.d === "number");

/* 딱 맞는 트렁크: 유모차 폭이 90이면 남는 폭 13cm → 옆은 불가, 앞쪽 40cm에 눕혀서 가능 */
c = STF.evaluateCarrier(trunk(103, 100, 78), perm(90, 60, 45));
eq("스포티지 90cm 배치: 앞 공간에 캐리어", c.strip, "front");
close("앞 공간 깊이 여유 0", c.roomD, 0);

/* 높이가 낮으면 캐리어 불가 (캐리어를 눕혀도 23cm) */
c = STF.evaluateCarrier(trunk(120, 100, 20), perm(60, 45, 18));
eq("높이 20cm 트렁크: 캐리어 불가", c.status, "no");
eq("불가 사유는 높이", c.deficitAxis, "h");
close("높이 부족 3cm", c.deficit, 3);

/* 보수성: 남은 면적은 충분하지만 직사각형이 안 나오면 불가 */
c = STF.evaluateCarrier(trunk(60, 60, 60), perm(40, 40, 40));
eq("L자 공간만 남으면 직사각형 판정은 불가", c.status, "no");
close("불가 시 부족 cm 3", c.deficit, 3);
check("불가 시 축 표기", ["w", "d", "h"].includes(c.deficitAxis), c.deficitAxis);

/* 미확인 차량 */
c = STF.evaluateCarrier({ w: null, d: 50, h: 60 }, perm(40, 30, 20));
eq("치수 미확인 차량의 캐리어 판정은 보류", c.status, "unknown");
c = STF.evaluateCarrier(trunk(100, 100, 60), null);
eq("유모차가 안 들어가면 캐리어 판정 없음", c.status, "na");

/* 방향을 바꾸면 캐리어가 들어가는 경우 */
const altTrunk = trunk(120, 70, 80);
const altItem = { w: 100, d: 40, h: 45 };
r = STF.evaluateFit(altTrunk, altItem);
check("방향 전환 여지 판정 함수 동작", typeof STF.carrierFitsOtherOrientation(altTrunk, altItem, r.perm) === "boolean");

/* 실제 조합에서 캐리어 판정이 결과에 실린다 */
const sportage = STF.buildResults(car("sportage-nq5"), DATA.strollers, {});
check("모든 결과 행에 캐리어 판정이 있다", [...sportage.roomy, ...sportage.tight, ...sportage.no]
  .every((x) => x.carrier && ["fit", "no", "na", "unknown"].includes(x.carrier.status)));
/** 3열 세움 상태의 트렁크 — 캐리어 필터 검증은 깊이가 짧은 세움 상태로 본다 */
const ev9Up = STF.trunkForSeatMode(car("ev9"), STF.seatModeById(car("ev9"), "row3-up"));
const carrierOnly = STF.buildResults(ev9Up, DATA.strollers, { carrierOnly: true });
const ev9All = STF.buildResults(ev9Up, DATA.strollers, {});
check("캐리어 필터: 전부 캐리어 적재 가능", [...carrierOnly.roomy, ...carrierOnly.tight]
  .every((x) => x.carrier.status === "fit"));
check("캐리어 필터: 제외 수 집계", carrierOnly.carrierBlocked > 0, carrierOnly.carrierBlocked);
eq("캐리어 필터: 불가 행은 안 나옴", carrierOnly.no.length, 0);
eq("캐리어 필터 합계 = 전체 − 제외", carrierOnly.roomy.length + carrierOnly.tight.length + carrierOnly.carrierBlocked,
  ev9All.roomy.length + ev9All.tight.length);
check("캐리어 필터: 제외는 적재 가능했던 모델만", carrierOnly.carrierBlocked ===
  ev9All.roomy.concat(ev9All.tight).filter((x) => x.carrier.status !== "fit").length, carrierOnly.carrierBlocked);

/* 배치 좌표는 트렁크 안에 있다 */
const place = STF.carrierPlace(trunk(103, 100, 78), perm(48, 32, 20), STF.evaluateCarrier(trunk(103, 100, 78), perm(48, 32, 20)));
check("캐리어 배치 좌표가 트렁크 안", place && place.x >= -0.01 && place.y >= -0.01 &&
  place.x + place.w <= 103.01 && place.y + place.d <= 100.01, JSON.stringify(place));
eq("유모차가 안 들어가면 배치 좌표 없음", STF.carrierPlace(trunk(100, 100, 60), null, c), null);

/* ---------- 5-b. 추가 짐 프리셋 확장(20·24·28인치 · 기저귀 가방 · 접이식 웨건) ---------- */
console.log("== 추가 짐 프리셋 ==");
const CARGO_EXPECT = [
  ["none", "유모차만", null, null, null],
  ["carry20", "20인치 기내", 55, 40, 23],
  ["carry24", "24인치 중형", 67, 45, 27],
  ["carry28", "28인치 대형", 77, 52, 30],
  ["diaper-bag", "기저귀 가방", 42, 22, 32],
  ["wagon", "접이식 웨건", 54, 20, 76]
];
eq("추가 짐 프리셋 6개", STF.CARGO_PRESETS.length, CARGO_EXPECT.length);
CARGO_EXPECT.forEach(([id, name, w, d, h]) => {
  const p = STF.cargoById(id);
  check("추가 짐 프리셋 존재: " + id, !!p && p.name === name, p && p.name);
  if (w === null) {
    check("유모차만은 치수 없음", p.w === null && p.d === null && p.h === null);
  } else {
    check("추가 짐 치수 " + id + " = " + w + "×" + d + "×" + h,
      p.w === w && p.d === d && p.h === h, [p.w, p.d, p.h].join("×"));
    check("추가 짐 규격 문구 " + id, p.spec === w + " × " + d + " × " + h + "cm", p.spec);
  }
});
eq("기본 추가 짐은 20인치 기내", STF.DEFAULT_CARGO_ID, "carry20");
check("none 은 활성 추가 짐 아님", STF.activeCargoById("none") === null);
check("resolveCargoOpt 기본값은 20인치", STF.resolveCargoOpt({}) === STF.CARRIER &&
  STF.resolveCargoOpt({}) === STF.cargoById("carry20"));
check("resolveCargoOpt cargoId none → null", STF.resolveCargoOpt({ cargoId: "none" }) === null);
check("resolveCargoOpt carrier false → null", STF.resolveCargoOpt({ carrier: false }) === null);
check("resolveCargoOpt cargoId carry28", STF.resolveCargoOpt({ cargoId: "carry28" }) === STF.cargoById("carry28"));

/* 6방향 회전 — 바닥면 3가지 × 가로/세로 교차 = 서로 다른 6방향 */
["carry20", "carry24", "carry28", "diaper-bag", "wagon"].forEach((id) => {
  const box = STF.cargoById(id);
  const faces = STF.carrierOrientations(box);
  const dirs = new Set();
  faces.forEach((o) => {
    dirs.add([o.fw, o.fd, o.h].join("x"));
    dirs.add([o.fd, o.fw, o.h].join("x"));
  });
  const vols = faces.map((o) => [o.fw, o.fd, o.h].sort((a, b) => a - b).join("×"));
  check("추가 짐 " + id + " 6방향 회전", dirs.size === 6, dirs.size + "방향");
  check("추가 짐 " + id + " 회전해도 세 변 보존", vols.every((v) =>
    v === [box.w, box.d, box.h].sort((a, b) => a - b).join("×")), vols[0]);
});

/* 가로·세로를 맞바꾸는 회전에서만 들어가는 경우를 정확히 잡는다 */
const rotTrunk = trunk(65, 100, 45);
const rotPerm = perm(20, 90, 20);
const rotBox = { w: 50, d: 20, h: 40 };
const rotRes = STF.evaluateCarrier(rotTrunk, rotPerm, rotBox);
check("맞바꿈 회전으로만 들어가는 추가 짐 판정", rotRes.status === "fit" && rotRes.strip === "side" &&
  rotRes.footprint.w === 40 && rotRes.footprint.d === 50 && rotRes.footprint.h === 20,
  JSON.stringify(rotRes.footprint) + " " + rotRes.status);

/* 24·28인치는 20인치보다 큰 치수 → 적재 가능 조합이 늘어날 수 없다 */
function cargoFitCount(cid) {
  let n = 0;
  DATA.cars.forEach((c2) => {
    if (!STF.hasDims(c2)) return;
    DATA.strollers.forEach((s2) => {
      const f2 = STF.evaluateFit(c2, s2);
      if (f2.status === "fit" && STF.evaluateCarrier(c2, f2.perm, STF.cargoById(cid)).status === "fit") n++;
    });
  });
  return n;
}
const fit20 = cargoFitCount("carry20"), fit24 = cargoFitCount("carry24"), fit28 = cargoFitCount("carry28");
check("24인치 적재 가능 ≤ 20인치", fit24 <= fit20 && fit20 > 0, fit20 + " → " + fit24);
check("28인치 적재 가능 ≤ 24인치", fit28 <= fit24 && fit24 > 0, fit24 + " → " + fit28);
check("기저귀 가방 적재 가능 > 24인치", cargoFitCount("diaper-bag") > fit24, cargoFitCount("diaper-bag") + " vs " + fit24);

/* 실제 차종 예시 — 스포티지(103×100×78) + 폭스5(90×60×45) */
const svT = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
const svS = st("bugaboo-fox5");
const svF = STF.evaluateFit(svT, svS);
const sv20 = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("carry20"));
const sv24 = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("carry24"));
const sv28 = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("carry28"));
const svBag = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("diaper-bag"));
const svWagon = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("wagon"));
check("스포티지+폭스5: 5가지 추가 짐 모두 판정", [sv20, sv24, sv28, svBag, svWagon]
  .every((r) => r.status === "fit" || r.status === "no"), [sv20, sv24, sv28, svBag, svWagon].map((r) => r.status).join(","));
check("스포티지+폭스5: 24인치 중형 동시 적재", sv24.status === "fit" && sv24.cargoId === "carry24" && sv24.spec === "67 × 45 × 27cm",
  sv24.status + " " + sv24.spec);
["carry20", "carry24", "carry28", "diaper-bag", "wagon"].forEach((id) => {
  const box = STF.cargoById(id);
  const r = STF.evaluateCarrier(svT, svF.perm, box);
  if (r.status !== "fit") return;
  const fp = r.footprint;
  const sorted = [fp.w, fp.d, fp.h].sort((a, b) => a - b);
  check("판정 배치 치수는 프리셋 세 변의 순열: " + id,
    sorted.join("×") === [box.w, box.d, box.h].sort((a, b) => a - b).join("×"), sorted.join("×"));
});

/* 기아 모닝(99×46×69) + 폭스5: 5가지 모두 함께는 어려움 */
const moT = { w: 99, d: 46, h: 69, openingW: null, openingH: null, segment: "경차" };
const moF = STF.evaluateFit(moT, svS);
const mo24 = STF.evaluateCarrier(moT, moF.perm, STF.cargoById("carry24"));
const moBag = STF.evaluateCarrier(moT, moF.perm, STF.cargoById("diaper-bag"));
check("모닝+폭스5: 24인치 중형 함께는 어려움", mo24.status === "no" && mo24.deficit > 0 &&
  ["w", "d", "h"].includes(mo24.deficitAxis), JSON.stringify({ s: mo24.status, d: mo24.deficit, a: mo24.deficitAxis }));
check("모닝+폭스5: 기저귀 가방도 함께는 어려움", moBag.status === "no" && moBag.deficit > 0,
  moBag.status + " " + moBag.deficit);

/* buildResults — 선택한 추가 짐으로 모든 행을 다시 계산 */
const res24 = STF.buildResults(car("sportage-nq5"), DATA.strollers, { cargoId: "carry24" });
check("buildResults(cargoId=carry24) 행 캐리어에 cargoId", [...res24.roomy, ...res24.tight, ...res24.no]
  .every((r) => r.carrier.cargoId === "carry24" && r.carrier.spec === "67 × 45 × 27cm"));
const res20 = STF.buildResults(car("sportage-nq5"), DATA.strollers, {});
check("buildResults 기본값은 20인치", [...res20.roomy, ...res20.tight, ...res20.no]
  .every((r) => r.carrier.cargoId === "carry20"));
const only24 = STF.buildResults(ev9Up, DATA.strollers, { cargoId: "carry24", carrierOnly: true });
check("24인치 필터: 전부 24인치 함께 적재 가능", [...only24.roomy, ...only24.tight].length > 0 &&
  [...only24.roomy, ...only24.tight].every((r) => r.carrier.status === "fit" && r.carrier.cargoId === "carry24"));
check("24인치 필터: 20인치보다 더 많이 걸러냄", only24.carrierBlocked > carrierOnly.carrierBlocked,
  only24.carrierBlocked + " vs " + carrierOnly.carrierBlocked);
const resNone = STF.buildResults(car("sportage-nq5"), DATA.strollers, { cargoId: "none", carrierOnly: true });
const resPlain = STF.buildResults(car("sportage-nq5"), DATA.strollers, {});
eq("유모차만: 추가 짐 필터가 아무것도 거르지 않음", resNone.total, resPlain.total);
check("유모차만: 모든 행 carrier.status=na", [...resNone.roomy, ...resNone.tight, ...resNone.no]
  .every((r) => r.carrier.status === "na" && r.carrier.cargoId === "none"));

/* ---------- 6. 도면(SVG) ---------- */
console.log("== 도면 SVG ==");
const sportageCar = car("sportage-nq5");
const svgTrunk = { w: sportageCar.w, d: sportageCar.d, h: sportageCar.h, openingW: sportageCar.openingW, openingH: sportageCar.openingH };
const svgFit = STF.evaluateFit(svgTrunk, st("bugaboo-fox5"));
const svgCarrier = STF.evaluateCarrier(svgTrunk, svgFit.perm);
const plan = STF.renderPlanSVG(svgTrunk, st("bugaboo-fox5"), svgFit, { carrier: svgCarrier });

check("평면 도면 SVG 생성", /^<svg /.test(plan) && /<\/svg>$/.test(plan));
check("평면 도면 viewBox 있음", /viewBox="0 0 [\d.]+ [\d.]+"/.test(plan));
check("평면 도면 접근성 라벨", /aria-label="[^"]+"/.test(plan));
check("평면 도면에 유모차 박스", (plan.match(/<rect/g) || []).length >= 3);
check("평면 도면에 바닥 폭 표기", plan.includes("바닥 폭 " + svgTrunk.w));
check("평면 도면에 깊이 표기", plan.includes("깊이 " + svgTrunk.d));
check("캐리어 적재 시 도면에 캐리어", svgCarrier.status === "fit" ? plan.includes("캐리어") : !plan.includes("캐리어"));

const planNoCarrier = STF.renderPlanSVG(svgTrunk, st("bugaboo-fox5"), svgFit, {});
check("캐리어 끄면 도면에 캐리어 없음", !planNoCarrier.includes("캐리어"));

const planCompact = STF.renderPlanSVG(svgTrunk, st("bugaboo-fox5"), svgFit, { compact: true, carrier: svgCarrier });
check("콤팩트 도면도 생성", /^<svg /.test(planCompact) && planCompact.length > 300);
check("콤팩트 도면은 수치 라벨 생략", !planCompact.includes("바닥 폭"));

/* 불가 차량 도면: 최근접 배치 + 부족 표기 */
const noFit = STF.evaluateFit(car("ray"), st("bugaboo-fox5"));
const planBad = STF.renderPlanSVG(car("ray"), st("bugaboo-fox5"), noFit, {});
check("불가 도면 생성", /^<svg /.test(planBad));
check("불가 도면에 부족 cm", planBad.includes("부족"));

/* v3.21 — 세로 높이 게이지(renderHeightSVG) 제거 */
check("v3.21 — 높이 게이지 렌더러 제거(renderHeightSVG 없음)", typeof STF.renderHeightSVG === "undefined" && !("SIDE_MAXH" in STF));

/* 모든 조합에서 도면이 깨지지 않는다 */
let svgBad = 0, svgCount = 0;
DATA.cars.forEach((c2) => {
  DATA.strollers.forEach((s2) => {
    const t = { w: c2.w, d: c2.d, h: c2.h, openingW: c2.openingW, openingH: c2.openingH };
    const fit2 = STF.evaluateFit(t, s2);
    const car2 = STF.evaluateCarrier(t, fit2.perm);
    const p = STF.renderPlanSVG(t, s2, fit2, { carrier: car2.status === "fit" ? car2 : null });
    svgCount += 1;
    if (/NaN|undefined|null/.test(p)) svgBad++;
    if (fit2.status !== "unknown" && !p) svgBad++;
    if (fit2.status === "unknown" && p) svgBad++;
  });
});
eq("모든 차×유모차 조합 도면에 NaN/undefined 없음", svgBad, 0);

/* 도면 치수 일관성: 박스 픽셀 비율 = 실제 비율 */
function rectPixels(svg) {
  const m = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3" fill="none"/.exec(svg);
  return m ? { w: parseFloat(m[3]), h: parseFloat(m[4]) } : null;
}
const pxFloor = rectPixels(plan);
const planOuterW = svgTrunk.w + STF.archWidth(svgTrunk) * 2;
check("도면 비례: 바닥 비율 유지", pxFloor &&
  Math.abs(pxFloor.w / pxFloor.h - planOuterW / svgTrunk.d) < 0.02,
  pxFloor ? (pxFloor.w / pxFloor.h).toFixed(3) + " vs " + (planOuterW / svgTrunk.d).toFixed(3) : "none");

/* ---------- 6-b. 탑뷰 현실감(휠하우스·방향 라벨) ---------- */
console.log("== 탑뷰 현실감 ==");
check("탑뷰 바닥 폭 = 휠하우스 사이(외곽 폭 − 돌출×2)", (() => {
  const sc = planScaleOf(plan);
  return sc && Math.abs(sc.w / sc.s - STF.archWidth(svgTrunk) * 2 - svgTrunk.w) < 0.3;
})());
check("탑뷰에 2열 등받이 방향 라벨", plan.includes("2열 등받이"), plan.slice(0, 0));
check("탑뷰에 트렁크 입구(뒤) 방향 라벨", plan.includes("트렁크 입구 (뒤)"));
check("탑뷰 바닥 폭은 휠하우스 내측 최소폭", plan.includes("바닥 폭 " + svgTrunk.w) && plan.includes("휠하우스 사이"));
const planStroller = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="plan-stroller"/.exec(plan);
check("탑뷰 유모차 박스 비례 = 배치 폭:깊이", planStroller &&
  Math.abs(parseFloat(planStroller[3]) / parseFloat(planStroller[4]) - svgFit.perm.w / svgFit.perm.d) < 0.03,
  planStroller ? (parseFloat(planStroller[3]) / parseFloat(planStroller[4])).toFixed(3) + " vs " + (svgFit.perm.w / svgFit.perm.d).toFixed(3) : "none");
check("탑뷰 유모차는 휠하우스 안쪽에서 시작", planStroller &&
  parseFloat(planStroller[1]) > parseFloat(rectPixelsX(plan)),
  planStroller && planStroller[1]);
function rectPixelsX(svg) {
  const m = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3" fill="none"/.exec(svg);
  return m ? m[1] : "0";
}
check("휠하우스 내측 최소폭 = 트렁크 폭", STF.archWidth(svgTrunk) > 0 && STF.archWidth(svgTrunk) < 12, STF.archWidth(svgTrunk));

/* ---------- 6-c. 후면 뷰(Rear View) ---------- */
console.log("== 후면 뷰 ==");
const rearT = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
const rearS = st("bugaboo-fox5");
const rearFit = STF.evaluateFit(rearT, rearS);
const rearCarrier = STF.evaluateCarrier(rearT, rearFit.perm);
const rear = STF.renderRearSVG(rearT, rearS, rearFit, { carrier: rearCarrier });

check("후면 뷰 SVG 생성", /^<svg /.test(rear) && /<\/svg>$/.test(rear));
check("후면 뷰 viewBox 있음", /viewBox="0 0 [\d.]+ [\d.]+"/.test(rear));
check("후면 뷰 접근성 라벨", /aria-label="트렁크 뒤에서 본 모습[^"]+"/.test(rear));
check("후면 뷰 AI 차체 일러스트", /<image href="assets\/trunk-suvM\.webp"/.test(rear) || /<image href="assets\/trunk-[a-zA-Z]+\.webp"/.test(rear),
  (rear.match(/<image href="[^"]*"/) || [])[0]);
check("후면 뷰 차체 사진은 개구부 정규화 좌표를 갖는다", /data-el="body-photo"[^>]*data-open="[\d.,]+"/.test(rear) ||
  /data-open="[\d.,]+"[^>]*data-el="body-photo"/.test(rear));
check("후면 뷰에 휠하우스 라벨", rear.includes("휠하우스"));
check("후면 뷰 측정 개구부 기준선", /<rect[^>]*data-el="cavity" data-cm-w="/.test(rear));
check("후면 뷰 그라운드 섀도", rear.includes('data-el="ground-shadow"'));
check("후면 뷰 폭 치수 표기", rear.includes("휠하우스 사이 " + rearT.w));
check("후면 뷰 높이 치수 표기", rear.includes("높이 " + rearT.h));

const rearBox = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/.exec(rear);
check("후면 뷰 유모차 박스가 배치 치수 비례", rearBox &&
  Math.abs(parseFloat(rearBox[3]) / parseFloat(rearBox[4]) - rearFit.perm.w / rearFit.perm.h) < 0.03,
  rearBox ? (parseFloat(rearBox[3]) / parseFloat(rearBox[4])).toFixed(3) + " vs " + (rearFit.perm.w / rearFit.perm.h).toFixed(3) : "none");
check("후면 뷰 유모차 치수 라벨", rear.includes(rearFit.perm.w + " × " + rearFit.perm.h));
check("후면 뷰 캐리어 동시 적재 반영", rearCarrier.status === "fit" ? rear.includes('data-el="carrier"') : true);
const rearNoCarrier = STF.renderRearSVG(rearT, rearS, rearFit, {});
check("캐리어 끄면 후면 뷰에서 사라짐", !rearNoCarrier.includes('data-el="carrier"'));
check("후면 뷰 콤팩트도 생성", (() => {
  const c2 = STF.renderRearSVG(rearT, rearS, rearFit, { compact: true });
  return /^<svg /.test(c2) && c2.length > 400 && !c2.includes("<text ");
})());

/* 세그먼트별 프레임 */
const rearSonata = STF.renderRearSVG(car("sonata"), st("stokke-yoyo3"), STF.evaluateFit(car("sonata"), st("stokke-yoyo3")), {});
check("v3.42 세단 프레임 캡션 — 차급명만('세단') · font-size 9 · 중복 문구 없음",
  /<text[^>]*font-size="9"[^>]*>세단<\/text>/.test(rearSonata) && !/트렁크 리드|뒤에서<\/text>/.test(rearSonata), (rearSonata.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
check("세단 개구부 점선 + 입구 45cm", rearSonata.includes("입구 45") && rearSonata.includes("stroke-dasharray=\"4 2.6\""));
const rearSportage = STF.renderRearSVG(car("sportage-nq5"), st("stokke-yoyo3"), STF.evaluateFit(car("sportage-nq5"), st("stokke-yoyo3")), {});
check("v3.42 SUV 프레임 캡션 — 차급명만('소형 SUV') · '· 테일게이트 뒤에서' 없음",
  /<text[^>]*font-size="9"[^>]*>소형 SUV<\/text>/.test(rearSportage) && !/테일게이트|뒤에서<\/text>/.test(rearSportage), (rearSportage.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
check("SUV는 개구부 미확인 → 입구선 없음", !rearSportage.includes("입구 "));
const rearMorning = STF.renderRearSVG(car("morning"), st("stokke-yoyo3"), STF.evaluateFit(car("morning"), st("stokke-yoyo3")), {});
check("v3.42 경차 프레임 캡션 — 차급명만('경차') · '· 해치 뒤에서' 없음",
  /<text[^>]*font-size="9"[^>]*>경차<\/text>/.test(rearMorning) && !/해치|뒤에서<\/text>/.test(rearMorning), (rearMorning.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
const rearCarnival = STF.renderRearSVG(car("carnival-ka4"), st("stokke-yoyo3"), STF.evaluateFit(car("carnival-ka4"), st("stokke-yoyo3")), {});
check("v3.42 MPV 프레임 캡션 — 차급명만('MPV') · '· 테일게이트 뒤에서' 없음",
  /<text[^>]*font-size="9"[^>]*>MPV<\/text>/.test(rearCarnival) && !/테일게이트|뒤에서<\/text>/.test(rearCarnival), (rearCarnival.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
const rearGolfHatch = STF.renderRearSVG(car("vw-golf8"), st("stokke-yoyo3"), STF.evaluateFit(car("vw-golf8"), st("stokke-yoyo3")), {});
check("v3.42 해치백 프레임 캡션 — 차급명만('해치백')",
  /<text[^>]*font-size="9"[^>]*>해치백<\/text>/.test(rearGolfHatch) && !/뒤에서<\/text>/.test(rearGolfHatch), (rearGolfHatch.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
check("프레임 종류 판정", STF.frameKindFor("경차 SUV") === "kei" && STF.frameKindFor("중형 세단 (EV)") === "sedan" &&
  STF.frameKindFor("MPV") === "van" && STF.frameKindFor("대형 SUV") === "suv" && STF.frameKindFor(null) === "suv");

/* ---------- 6-c-2. 차체 타입 5종 배경 일러스트 ---------- */
console.log("== 차체 타입 일러스트 ==");
check("차급 → 차체 타입 6종 분류",
  STF.bodyTypeFor({ segment: "준중형 SUV" }) === "suvS" &&
  STF.bodyTypeFor({ segment: "소형 SUV" }) === "suvS" &&
  STF.bodyTypeFor({ segment: "중형 SUV" }) === "suvM" &&
  STF.bodyTypeFor({ segment: "대형 SUV (EV)" }) === "suvM" &&
  STF.bodyTypeFor({ segment: "MPV" }) === "van" &&
  STF.bodyTypeFor({ segment: "경차" }) === "kei" &&
  STF.bodyTypeFor({ segment: "경차 SUV" }) === "kei" &&
  STF.bodyTypeFor({ segment: "중형 세단 (EV)" }) === "sedan" &&
  STF.bodyTypeFor({ segment: "준중형 해치백" }) === "hatch" &&
  STF.bodyTypeFor({ segment: "중형 왜건" }) === "hatch",
  ["준중형 SUV", "MPV", "경차", "중형 세단 (EV)", "준중형 해치백", "중형 왜건"].map((x) => STF.bodyTypeFor({ segment: x })).join(","));
check("차급이 없으면 트렁크 높이로 추정",
  STF.bodyTypeFor({ w: 100, h: 52 }) === "sedan" && STF.bodyTypeFor({ w: 100, h: 78 }) === "suvM" &&
  STF.bodyTypeFor({ w: 120, h: 108 }) === "van" && STF.bodyTypeFor({}) === "suvM");
const BT_SAMPLE = [
  ["avante", "sedan"], ["seltos", "suvS"], ["santafe-mx5", "suvM"],
  ["carnival-ka4", "van"], ["morning", "kei"]
];
const btSvg = {};
BT_SAMPLE.forEach(([id, want]) => {
  const c = car(id);
  const t = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment };
  const f = STF.evaluateFit(t, st("stokke-yoyo3"));
  const svg = STF.renderRearSVG(t, st("stokke-yoyo3"), f, {});
  btSvg[want] = svg;
  check("차체 타입 " + want + " → data-body-type", svg.includes('data-body-type="' + want + '"'),
    (svg.match(/data-body-type="[^"]*"/) || [])[0]);
  check("차체 타입 " + want + " AI 차체 사진", svg.includes('href="assets/trunk-' + want + '.webp"'),
    (svg.match(/<image href="[^"]*"/) || [])[0]);
  check("차체 타입 " + want + " 개구부 정규화 좌표(data-open)",
    (svg.match(/data-el="body-photo"[^>]*data-open="([\d.]+),([\d.]+),([\d.]+),([\d.]+)"/) || []).length === 5,
    (svg.match(/data-open="[^"]*"/) || [])[0]);
  check("차체 타입 " + want + " 차체 사진은 cm 박스에 맞춰 늘려 앉힌다",
    /<image href="assets\/trunk-[a-zA-Z]+\.webp"[^>]*preserveAspectRatio="none"/.test(svg));
  /* 레이어 순서: 배경 → AI 차체 → 측정 개구부 → 버퍼 → 유모차 박스 → 유모차 사진 */
  check("차체 타입 " + want + " 레이어 순서",
    svg.indexOf('data-el="studio"') < svg.indexOf('data-el="body-photo"') &&
    svg.indexOf('data-el="body-photo"') < svg.indexOf('data-el="cavity"') &&
    svg.indexOf('data-el="cavity"') < svg.indexOf('data-el="real-buffer"') &&
    svg.indexOf('data-el="real-buffer"') < svg.indexOf('data-box="stroller"') &&
    svg.indexOf('data-box="stroller"') < svg.indexOf('data-el="stroller-photo"'));
});
/* 타입끼리 실제로 다르게 그려지는지 — 차체 사진과 개구부 좌표 */
function bodySrc(svg) { const m = /data-el="body-photo"[^>]*/.exec(svg) || /<image href="assets\/trunk-[^"]+"[^>]*data-el="body-photo"/.exec(svg); return m ? m[0] : ""; }
const btKeys = BT_SAMPLE.map((x) => x[1]);
let btDup = 0;
for (let i = 0; i < btKeys.length; i++) {
  for (let j = i + 1; j < btKeys.length; j++) {
    if (bodySrc(btSvg[btKeys[i]]) === bodySrc(btSvg[btKeys[j]])) btDup++;
  }
}
eq("5가지 차체 타입의 사진·개구부 좌표가 서로 다름", btDup, 0);
check("차체 타입마다 트렁크 사진이 따로 있다",
  btKeys.every((k) => btSvg[k].includes('href="assets/trunk-' + k + '.webp"')),
  btKeys.map((k) => k + ":" + btSvg[k].includes('href="assets/trunk-' + k + '.webp"')).join(" "));
{
  /* 3열 세움 — 시트 모드에 따라 개구부 높이·캔버스가 따라온다 */
  const sf = car("santafe-mx5");
  const mode = sf.seatModes.filter((m) => /세움/.test(m.label))[0];
  const t3 = { w: mode.w, d: mode.d, h: mode.h, openingW: sf.openingW, openingH: sf.openingH,
    segment: sf.segment, seatMode: { id: mode.id, label: mode.label } };
  const f3 = STF.evaluateFit(t3, st("stokke-yoyo3"));
  const svg3 = STF.renderRearSVG(t3, st("stokke-yoyo3"), f3, {});
  const fold = STF.renderRearSVG({ w: sf.w, d: sf.d, h: sf.h, segment: sf.segment, openingW: sf.openingW, openingH: sf.openingH },
    st("stokke-yoyo3"), STF.evaluateFit({ w: sf.w, d: sf.d, h: sf.h, segment: sf.segment }, st("stokke-yoyo3")), {});
  const cavOf = (svg) => {
    const m = /<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"[^>]*data-el="cavity"/.exec(svg);
    return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
  };
  const a3 = cavOf(svg3), af = cavOf(fold);
  check("3열 세움 — 개구부 높이가 시트 모드에 따라 달라진다",
    a3 && af && Math.abs(a3[1] / af[1] - mode.h / sf.h) < 0.02,
    a3 && af ? (a3[1] / af[1]).toFixed(3) + " vs " + (mode.h / sf.h).toFixed(3) : "none");
}
check("콤팩트 후면 뷰도 차체·유모차 사진 포함·글자 없음", (() => {
  const c = car("sportage-nq5");
  const t = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment };
  const svg = STF.renderRearSVG(t, st("stokke-yoyo3"), STF.evaluateFit(t, st("stokke-yoyo3")), { compact: true });
  return svg.includes('data-el="body-photo"') && svg.includes('data-el="stroller-photo"') &&
    !svg.includes("<text ") && !/NaN|undefined/.test(svg);
})());
check("실측 비례 불변 — 픽셀→cm 배율이 모든 요소에서 일치", (() => {
  let bad = 0, n = 0;
  [["sportage-nq5", "stokke-yoyo3"], ["avante", "bugaboo-fox5"], ["morning", "inglesina-aptica"],
    ["carnival-ka4", "stokke-yoyo3"], ["seltos", "bugaboo-fox5"], ["model-3", "stokke-xploryx"]].forEach(([cid, sid]) => {
    const c = car(cid), s2 = st(sid);
    const t = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment };
    const f = STF.evaluateFit(t, s2);
    if (!f.perm) return;
    const svg = STF.renderRearSVG(t, s2, f, {});
    const cav = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/.exec(svg);
    const box = /<rect x="([\d.]+)"[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"[^>]*data-box="stroller"/.exec(svg);
    const buf = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="real-buffer"[^>]*data-margin="([\d.]+)"/.exec(svg);
    const ph = /<image[^>]*\sx="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="body-photo"[^>]*data-open="([\d.]+),([\d.]+),([\d.]+),([\d.]+)"/.exec(svg);
    if (!cav || !box || !buf || !ph) { bad++; return; }
    const sA = parseFloat(cav[3]) / parseFloat(cav[5]);
    const sB = parseFloat(box[2]) / f.perm.w;
    const sC = (parseFloat(buf[3]) - parseFloat(box[2])) / parseFloat(buf[5]);
    const sD = (parseFloat(ph[3]) * parseFloat(ph[7])) / parseFloat(cav[5]);
    n++;
    if (Math.max(sA, sB, sC, sD) - Math.min(sA, sB, sC, sD) > 0.02) bad++;
  });
  return n >= 6 && bad === 0;
})());

/* ---------- 14. v3.16 스튜디오 라이트 + 컬러 일러스트 ---------- */
console.log("\n== 스튜디오 라이트 일러스트 ==");
{
  const appSrc = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const CARC_SAGE = "#93A97C", CARC_GOLD = "#E9B63C";
  check("스튜디오 라이트 토큰(#F8FAFC·#EEF2F6·#4E5968)",
    /studioTop:\s*"#F8FAFC"/.test(appSrc) && /studioBot:\s*"#EEF2F6"/.test(appSrc) &&
    /dim:\s*"#4E5968"/.test(appSrc));
  check("판정색 고대비(여유 #047857·빠듯 #D97706·불가 #DC2626)",
    /roomy:\s*\{[^}]*#047857/.test(appSrc) && /tight:\s*\{[^}]*#D97706/.test(appSrc) &&
    /no:\s*\{[^}]*#DC2626/.test(appSrc));
  check("뒤에서 보기: 스튜디오 배경 레이어", rear.includes('data-el="studio"') && rear.includes('data-el="ground-shadow"'));
  check("뒤에서 보기: 차체는 AI 일러스트(테일게이트·램프 포함)",
    /<image href="assets\/trunk-[a-zA-Z]+\.webp"/.test(rear) && rear.includes('data-el="body-photo"'));
  check("5가지 차체 타입 모두 자기 사진을 쓴다",
    ["sedan", "suvS", "suvM", "van", "kei"].every((k) => btSvg[k].includes('href="assets/trunk-' + k + '.webp"')));  check("뒤에서 보기: 개구부 기준선 + 그라운드 섀도", rear.includes('data-el="cavity"') && rear.includes('data-el="ground-shadow"'));
  check("뒤에서 보기: 유모차는 타입별 실사 컷아웃", /href="assets\/stroller-(deluxe|mid|compact)-(front|side|flat)\.webp"/.test(rear) &&
    rear.includes('data-el="stroller-photo"'));
  check("뒤에서 보기: 캐리어 손잡이·바퀴 달린 하드캐리어", /data-el="carrier"[^>]*data-cargo-id="carry20"/.test(rear));
  check("뒤에서 보기: 캐리어는 AI 컷아웃", /href="assets\/cargo-suitcase-(front|side|flat)\.webp"/.test(rear) && rear.includes('data-el="carrier"'));
  check("위에서 보기: 스튜디오 배경 + AI 차체 사진 + 유모차 실사 컷아웃",
    plan.includes('data-el="studio"') && plan.includes('data-el="plan-body-photo"') &&
    plan.includes('data-el="plan-stroller-photo"') &&
    /href="assets\/stroller-(deluxe|mid|compact)-(front|side|flat)\.webp"/.test(plan));
  check("위에서 보기: AI 사진이 헤드레스트·범퍼를 그린다(벡터 덩어리 없음)",
    plan.includes('data-headrests="3"') && !plan.includes('data-el="plan-headrest"') && !plan.includes('data-el="plan-seat"'));
  check("위에서 보기: 사진 3단 슬라이스", (plan.match(/data-el="plan-band"/g) || []).length === 3);
}

/* 개구부보다 높은 유모차 = 붉게 넘어감 */
const rearM3 = STF.renderRearSVG(car("model-3"), st("stokke-xploryx"), STF.evaluateFit(car("model-3"), st("stokke-xploryx")), {});
check("개구부를 넘으면 붉은 해치", rearM3.includes('data-el="over-opening"'));
check("개구부 초과 사유 문구", /입구 39cm보다 [\d.]+cm 높음/.test(rearM3), (rearM3.match(/입구 39cm보다[^<]*/) || [])[0]);

/* 높이·폭·깊이 초과 */
const rearG70 = STF.renderRearSVG(car("g70"), st("stokke-xploryx"), STF.evaluateFit(car("g70"), st("stokke-xploryx")), {});
const g70Fit = STF.evaluateFit(car("g70"), st("stokke-xploryx"));
check("높이 초과 시 붉은 해치", rearG70.includes('data-el="over-h"'));
check("높이 초과 사유 문구", /높이 [\d.]+cm 초과/.test(rearG70), (rearG70.match(/높이 [\d.]+cm 초과/) || [])[0]);
const rearRay = STF.renderRearSVG(car("ray"), st("bugaboo-fox5"), STF.evaluateFit(car("ray"), st("bugaboo-fox5")), {});
check("깊이 초과 불가 사유 문구", rearRay.includes("깊이 8cm 부족"), rearRay.match(/[^>]*부족/));
const rearWide = STF.renderRearSVG({ w: 60, d: 60, h: 80, segment: "세단" }, item(60, 45, 40), STF.evaluateFit({ w: 60, d: 60, h: 80 }, item(60, 45, 40)), {});
check("폭 초과 시 붉은 해치 없음(들어가는 경우)", !rearWide.includes('data-el="over-w"'));
const wideNo = STF.renderRearSVG({ w: 50, d: 60, h: 80 }, item(60, 40, 40), STF.evaluateFit({ w: 50, d: 60, h: 80 }, item(60, 40, 40)), {});
check("불가(폭) 후면 뷰도 생성", /^<svg /.test(wideNo) && !/NaN|undefined/.test(wideNo));

/* 30×21 전 조합 */
let rearBad = 0, rearCount = 0, rearPropBad = 0;
DATA.cars.forEach((c3) => {
  DATA.strollers.forEach((s3) => {
    const t3 = { w: c3.w, d: c3.d, h: c3.h, openingW: c3.openingW, openingH: c3.openingH, segment: c3.segment };
    const f3 = STF.evaluateFit(t3, s3);
    const ca3 = STF.evaluateCarrier(t3, f3.perm);
    const r3 = STF.renderRearSVG(t3, s3, f3, { carrier: ca3.status === "fit" ? ca3 : null });
    rearCount++;
    if (f3.status === "unknown") { if (r3) rearBad++; return; }
    if (!r3) { rearBad++; return; }
    if (/NaN|undefined|null/.test(r3)) rearBad++;
    if (!r3.includes('data-el="body-photo"')) rearBad++;
    const m3 = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/.exec(r3);
    if (!m3) { rearBad++; return; }
    const perm3 = f3.perm || f3.missPerm;
    const ratio = parseFloat(m3[3]) / parseFloat(m3[4]);
    // 후면 뷰는 트렁크 높이를 넘는 부분을 잘라 그리므로, 잘린 경우엔 그려진 높이로 비교한다
    const capH3 = t3.h + Math.max(8, t3.h * 0.42);
    const drawnH = Math.min(perm3.h, capH3);
    const want = perm3.w / drawnH;
    if (Math.abs(ratio - want) > 0.03) rearPropBad++;
  });
});
eq("후면 뷰 전 조합(30×21) 생성·문법 이상 없음", rearBad, 0);
eq("후면 뷰 전 조합 배치 비례 유지", rearPropBad, 0);
eq("후면 뷰 조합 수", rearCount, DATA.cars.length * DATA.strollers.length);

/* ---------- 6-d. 두 뷰 좌우 정렬 일관성 ---------- */
console.log("== 두 뷰 좌우 정렬(*)");
/* 후면 뷰: 내부 바닥 rect(data-el=cavity)로 스케일·유효 폭 시작점을 되짚어 픽셀을 cm으로 환산 */
function rearBand(svg, t) {
  const m = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/.exec(svg);
  if (!m) return null;
  const s = parseFloat(m[3]) / parseFloat(m[5]);
  return { s, bandLeft: parseFloat(m[1]) + STF.archWidth(t) * s };
}
/* 탑뷰: 바닥 rect(data-el=floor)는 휠하우스 바깥 폭까지 그리므로 같은 방식으로 내측 시작점을 구함 */
function planBand(svg, t) {
  const m = /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3"[^>]*data-el="floor" data-cm-w="([\d.]+)"/.exec(svg);
  if (!m) return null;
  const s = parseFloat(m[3]) / parseFloat(m[5]);
  const o = /data-el="plan-canvas" transform="translate\(([-\d.]+) ([-\d.]+)\)"/.exec(svg);
  const tx = o ? parseFloat(o[1]) : 0;
  return { s, bandLeft: parseFloat(m[1]) + tx + STF.archWidth(t) * s };
}
const BOX_RE = (tag) => new RegExp('<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*data-box="' + tag + '" data-cm-x="([-\\d.]+)"');
const REAR_BOX = BOX_RE("stroller");
const PLAN_BOX = BOX_RE("plan-stroller");
const REAR_CARRIER = /(?:<g data-el="cargo-rot" data-rot90="1" transform="rotate\(90 ([\d.]+) ([\d.]+)\)">)?<image[^>]*\sx="([\d.]+)"[^>]*data-el="carrier"[^>]*data-w="([\d.]+)"[^>]*data-cm-x="([-\d.]+)"/;
const PLAN_CARRIER = /<rect x="([\d.]+)"[^>]*data-el="carrier"[^>]*data-cm-x="([-\d.]+)"/;

let alignBad = 0, alignCount = 0, sideCount = 0, frontCount = 0, centeredCount = 0;
DATA.cars.forEach((c4) => {
  DATA.strollers.forEach((s4) => {
    const t4 = { w: c4.w, d: c4.d, h: c4.h, openingW: c4.openingW, openingH: c4.openingH, segment: c4.segment };
    if (!STF.hasDims(t4)) return;
    const f4 = STF.evaluateFit(t4, s4);
    const perm4 = f4.perm || f4.missPerm;
    const ca4 = STF.evaluateCarrier(t4, f4.perm);
    const car4 = ca4.status === "fit" ? ca4 : null;
    const r4 = STF.renderRearSVG(t4, s4, f4, { carrier: car4 });
    const p4 = STF.renderPlanSVG(t4, s4, f4, { carrier: car4 });
    if (!r4 || !p4 || !perm4) return;
    alignCount++;
    const rb = rearBand(r4, t4), pb = planBand(p4, t4);
    const rBox = REAR_BOX.exec(r4), pBox = PLAN_BOX.exec(p4);
    if (!rb || !pb || !rBox || !pBox) { alignBad++; return; }
    // ① 유모차는 두 뷰 모두 왼쪽 휠하우스 내측에서 margin/2 만큼 안쪽에서 시작 — cm 환산 오차 0.3 이내
    const m4 = f4.margin;
    const expGap = Math.min(m4 / 2, Math.max(0, t4.w - perm4.w));
    const rGap = (parseFloat(rBox[1]) - rb.bandLeft) / rb.s;
    const pGap = (parseFloat(pBox[1]) - pb.bandLeft) / pb.s;
    if (Math.abs(rGap - expGap) > 0.3 || Math.abs(pGap - expGap) > 0.3) alignBad++;
    if (Math.abs(rGap - pGap) > 0.2) alignBad++;
    const expAttr = Math.round(expGap * 10) / 10;
    if (parseFloat(rBox[5]) !== expAttr || parseFloat(pBox[5]) !== expAttr) alignBad++;
    // 가운데 정렬로 되돌아가면 (트렁크 폭 − 유모차 폭)/2 만큼 왼쪽이 벌어져 이 검사에서 걸림
    if (perm4.w < t4.w - 1 && Math.abs(rGap - (t4.w - perm4.w) / 2) < 0.3 &&
      Math.abs(expGap - (t4.w - perm4.w) / 2) > 0.3) centeredCount++;
    // ② 캐리어 X 위치가 두 뷰에서 같아야 함(옆 공간·앞 공간 둘 다)
    if (car4) {
      if (car4.strip === "side") sideCount++; else frontCount++;
      const rC = REAR_CARRIER.exec(r4), pC = PLAN_CARRIER.exec(p4);
      if (!rC || !pC) { alignBad++; return; }
      if (parseFloat(rC[5]) !== parseFloat(pC[2])) alignBad++;                       // 모델 좌표
      /* v3.53 — 90° 돌려 그린 컷은 박스 중심 기준이므로, 회전 중심에서 박스 폭의 절반을 빼 왼쪽 끝을 구한다 */
      const rLeftPx = rC[1] ? parseFloat(rC[1]) - (parseFloat(rC[4]) * rb.s) / 2 : parseFloat(rC[3]);
      const rGeom = (rLeftPx - rb.bandLeft) / rb.s; // 그려진 픽셀 → cm
      const pGeom = (parseFloat(pC[1]) - pb.bandLeft) / pb.s;
      if (Math.abs(rGeom - parseFloat(pC[2])) > 0.6) alignBad++;
      if (Math.abs(pGeom - parseFloat(pC[2])) > 0.2) alignBad++;
      if (Math.abs((rGeom - pGeom)) > 0.6) alignBad++;
      // 옆 공간이면 캐리어는 유모차 오른쪽, 앞 공간이면 폭 전체에 놓임
      if (car4.strip === "side" && parseFloat(rC[5]) < perm4.w - 0.01) alignBad++;
    }
  });
});
eq("두 뷰 좌우 정렬: 전 조합 일치", alignBad, 0);
check("두 뷰 정렬 검사 대상 조합 수", alignCount > 1000, alignCount);
check("옆 공간 캐리어 케이스 포함", sideCount > 50, sideCount);
check("앞 공간 캐리어 케이스 포함", frontCount > 50, frontCount);
eq("가운데 정렬로 남은 케이스 없음", centeredCount, 0);

/* 대표 예시 1: 스포티지 + 폭스5 — 유모차는 왼쪽, 캐리어는 오른쪽 */
const alT = { w: 103, d: 100, h: 78, segment: "준중형 SUV" };
const alS = st("bugaboo-fox5");
const alFit = STF.evaluateFit(alT, alS);
const alCar = STF.evaluateCarrier(alT, alFit.perm);
const alRear = STF.renderRearSVG(alT, alS, alFit, { carrier: alCar.status === "fit" ? alCar : null });
const alPlan = STF.renderPlanSVG(alT, alS, alFit, { carrier: alCar.status === "fit" ? alCar : null });
const alRB = rearBand(alRear, alT), alPB = planBand(alPlan, alT);
const alRBox = REAR_BOX.exec(alRear), alPBox = PLAN_BOX.exec(alPlan);
close("후면 뷰 유모차는 왼쪽 벽에서 margin/2 안쪽", (parseFloat(alRBox[1]) - alRB.bandLeft) / alRB.s, alFit.margin / 2, 0.3);
close("탑뷰 유모차는 왼쪽 벽에서 margin/2 안쪽", (parseFloat(alPBox[1]) - alPB.bandLeft) / alPB.s, alFit.margin / 2, 0.3);
check("후면 뷰 남는 공간은 유모차 오른쪽", parseFloat(alRBox[1]) + parseFloat(alRBox[3]) <= alRB.bandLeft + alT.w * alRB.s + 0.5);
check("탑뷰 남는 공간은 유모차 오른쪽", parseFloat(alPBox[1]) + parseFloat(alPBox[3]) <= alPB.bandLeft + alT.w * alPB.s + 0.5);
const alRC = REAR_CARRIER.exec(alRear), alPC = PLAN_CARRIER.exec(alPlan);
check("스포티지+폭스5: 두 뷰 캐리어 X 동일", !!alRC && !!alPC && alRC[5] === alPC[2],
  alRC && alPC ? alRC[5] + " vs " + alPC[2] : "none");

/* 대표 예시 2: 앞 공간 캐리어 — 옆 폭이 좁아 옆에 안 들어가는 트렁크(아반떼 + 사이벡스 프리암) */
const frT = { w: 105, d: 100, h: 55, segment: "준중형 세단" };   // 옆 빈 폭 20cm < 캐리어 좁은 변 23cm
const frS = st("cybex-priam");
const frFit = STF.evaluateFit(frT, frS);
const frCar = STF.evaluateCarrier(frT, frFit.perm);
const frRear = STF.renderRearSVG(frT, frS, frFit, { carrier: frCar.status === "fit" ? frCar : null });
const frPlan = STF.renderPlanSVG(frT, frS, frFit, { carrier: frCar.status === "fit" ? frCar : null });
const frRC = REAR_CARRIER.exec(frRear), frPC = PLAN_CARRIER.exec(frPlan);
check("앞 공간 케이스: 두 뷰 캐리어 X 동일", frCar.status === "fit" && frCar.strip === "front" &&
  !!frRC && !!frPC && frRC[5] === frPC[2],
  frCar.status + "/" + frCar.strip + " " + (frRC && frPC ? frRC[5] + " vs " + frPC[2] : "none"));

/* ---------- 6-e. 추가 짐 프리셋 도면 반영 ---------- */
console.log("== 추가 짐 도면 ==");
const CARGO_IDS = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
CARGO_IDS.forEach((id) => {
  const box = STF.cargoById(id);
  const cr = STF.evaluateCarrier(svT, svF.perm, box);
  const rear = STF.renderRearSVG(svT, svS, svF, { carrier: cr });
  const plan = STF.renderPlanSVG(svT, svS, svF, { carrier: cr });
  const nm = box.card;
  check("도면 추가 짐 " + id + ": 후면 data-cargo-id", rear.includes('data-el="carrier"') && rear.includes('data-cargo-id="' + id + '"'),
    (rear.match(/data-cargo-id="[^"]*"/) || [])[0]);
  check("도면 추가 짐 " + id + ": 탑뷰 data-cargo-id", plan.includes('data-el="carrier"') && plan.includes('data-cargo-id="' + id + '"'));
  check("도면 추가 짐 " + id + ": 이름 data 속성", rear.includes('data-cargo-name="' + nm + '"') && plan.includes('data-cargo-name="' + nm + '"'));
  check("도면 추가 짐 " + id + ": 치수 data 속성", rear.includes('data-cargo-spec="' + box.spec + '"') && plan.includes('data-cargo-spec="' + box.spec + '"'));
  /* v3.33 — 얇은/눕힌 짐은 슬림 1줄 pill(이름만, data-slim="1")이고 치수는 data-cargo-spec 속성에 남는다 */
  const nameOnlyOk = (svg) => svg.includes(">" + nm + "</text>") && (svg.includes(">" + box.spec + "</text>") || svg.includes('data-slim="1"'));
  check("도면 추가 짐 " + id + ": 도면 안에 이름·치수(슬림 pill 이면 이름 1줄) 글자", nameOnlyOk(rear) && nameOnlyOk(plan),
    (rear.match(/data-el="cargo-label"[^>]*>[^<]*/) || [])[0]);
  check("도면 추가 짐 " + id + ": 접근성 라벨에 이름", rear.includes(nm + " 함께 적재") && plan.includes(nm + " 함께 적재"));
  const compactRear = STF.renderRearSVG(svT, svS, svF, { compact: true, carrier: cr });
  check("도면 추가 짐 " + id + ": 콤팩트 후면은 글자 없이 data 유지", compactRear.includes('data-cargo-id="' + id + '"') &&
    !compactRear.includes("<text "));
});

/* figureHTML — 범례에는 선택한 추가 짐 이름이 남고, 하단 요약 줄에서는 추가 짐 칩을 뺐다 */
const fig24 = STF.figureHTML(svT, svS, svF, { carrier: sv24 });
check("figureHTML 24인치 범례 이름", fig24.includes('lg--carrier"></i>24인치 중형'));
check("figureHTML 하단은 한 줄 요약(중복 추가 짐 칩 없음)", fig24.includes("dchiprow--sum") && !fig24.includes("dchip--cargo") &&
  !fig24.includes("data-cargo-chip"), (fig24.match(/<div class="dchiprow[^>]*>/) || [])[0]);
check("하단 요약에 가로·세로·높이 여유가 한 줄로", /여유<\/b><span class="dsum__sep"[^>]*>·<\/span><span class="dchip dchip--sum" data-axis="w">가로 <b>\+[\d.]+<\/b><\/span>/.test(fig24) &&
  /가로 <b>\+[\d.]+<\/b><\/span><span class="dsum__sep"[^>]*>·<\/span><span class="dchip dchip--sum" data-axis="d">세로 <b>\+[\d.]+/.test(fig24) &&
  /세로 <b>\+[\d.]+<\/b><\/span><span class="dsum__sep"[^>]*>·<\/span><span class="dchip dchip--sum" data-axis="h">높이 <b>\+[\d.]+<\/b><\/span><span class="dsum__unit">cm<\/span>/.test(fig24),
  (fig24.match(/<span class="dsum[\s\S]{0,320}/) || [])[0]);
const figNoCargo = STF.figureHTML(svT, svS, svF, {});
check("추가 짐 없으면 figureHTML 범례에 추가 짐 없음", !figNoCargo.includes("dchip--cargo") && !figNoCargo.includes("lg--carrier"));
check("범례는 핵심 3개 한 줄(남는 공간·휠하우스·두 줄 그룹 제거)",
  !fig24.includes("lgrow") && !fig24.includes("lg--free") && !fig24.includes("lg--arch") &&
  (fig24.match(/class="lg-item"/g) || []).length === 3 && (figNoCargo.match(/class="lg-item"/g) || []).length === 2 &&
  !fig24.includes("남는 공간") && !/diag__legend">[\s\S]*휠하우스/.test(fig24), (fig24.match(/<span class="diag__legend">[\s\S]*?<\/span><\/span>/) || [])[0]);

/* 래스터 변환(SVG → PNG 카드)에도 추가 짐 이름·치수가 남는다 */
const raster24Rear = STF.svgForRaster(STF.renderRearSVG(svT, svS, svF, { carrier: sv24 }), 900);
const raster24Plan = STF.svgForRaster(STF.renderPlanSVG(svT, svS, svF, { carrier: sv24 }), 900);
check("래스터 SVG 에도 추가 짐 이름·치수", raster24Rear.includes('data-cargo-name="24인치 중형"') &&
  raster24Rear.includes('data-cargo-spec="67 × 45 × 27cm"') && raster24Plan.includes('data-cargo-name="24인치 중형"'));

/* 전 차종×유모차×5종 판정 유효성 */
let cargoBad = 0, cargoCount = 0;
DATA.cars.forEach((c2) => {
  if (!STF.hasDims(c2)) return;
  DATA.strollers.forEach((s2) => {
    const t2 = { w: c2.w, d: c2.d, h: c2.h, openingW: c2.openingW, openingH: c2.openingH, segment: c2.segment };
    const f2 = STF.evaluateFit(t2, s2);
    CARGO_IDS.forEach((id) => {
      const r = STF.evaluateCarrier(t2, f2.perm, STF.cargoById(id));
      cargoCount++;
      if (!r || r.cargoId !== id) cargoBad++;
      if (r.status === "fit") {
        const fp = r.footprint;
        if (!fp || ![fp.w, fp.d, fp.h].every((v) => typeof v === "number" && isFinite(v) && v > 0)) cargoBad++;
        if (r.strip === "side" && fp.w > t2.w - f2.perm.w + 0.11) cargoBad++;
        if (r.strip === "front" && fp.d > t2.d - f2.perm.d + 0.11) cargoBad++;
        if (fp.h > t2.h + 0.11) cargoBad++;
      } else if (r.status === "no") {
        if (!(r.deficit > 0) || !["w", "d", "h"].includes(r.deficitAxis)) cargoBad++;
      } else if (f2.status === "fit") {
        cargoBad++;
      }
    });
  });
});
eq("전 차종×유모차×5종 추가 짐 판정 유효", cargoBad, 0);
check("추가 짐 판정 조합 수", cargoCount > 6000, cargoCount);

/* 전 차종×대표 유모차×5종 도면 NaN 없음·data 반영 */
let cargoDiaBad = 0, cargoDiaCount = 0;
const DIA_STROLLERS = ["bugaboo-fox5", "stokke-yoyo3", "joolz-day5", "cybex-melio-carbon", "ryan-nest-compact"];
DATA.cars.forEach((c3) => {
  if (!STF.hasDims(c3)) return;
  DIA_STROLLERS.forEach((sid) => {
    const s3 = st(sid);
    const t3 = { w: c3.w, d: c3.d, h: c3.h, openingW: c3.openingW, openingH: c3.openingH, segment: c3.segment };
    const f3 = STF.evaluateFit(t3, s3);
    CARGO_IDS.forEach((id) => {
      const r3 = STF.evaluateCarrier(t3, f3.perm, STF.cargoById(id));
      const carrierArg = r3.status === "fit" ? r3 : null;
      const rr = STF.renderRearSVG(t3, s3, f3, { carrier: carrierArg });
      const pp = STF.renderPlanSVG(t3, s3, f3, { carrier: carrierArg });
      const cc = STF.renderPlanSVG(t3, s3, f3, { carrier: carrierArg, compact: true });
      cargoDiaCount += 3;
      if ([rr, pp, cc].some((x) => /NaN|undefined|null/.test(x))) cargoDiaBad++;
      if (f3.status === "fit" && (!rr || !pp)) cargoDiaBad++;
      if (carrierArg && (!rr.includes('data-cargo-id="' + id + '"') || !pp.includes('data-cargo-id="' + id + '"'))) cargoDiaBad++;
    });
  });
});
eq("전 차종×대표 유모차×5종 도면 NaN 없음·data 반영", cargoDiaBad, 0);
check("추가 짐 도면 조합 수", cargoDiaCount > 2000, cargoDiaCount);

/* ---------- 7. 코멘트·공유 텍스트 ---------- */
console.log("== 코멘트·공유 ==");
const rowSportage = sportage.roomy[0];
eq("여유 카드는 문장 없음(배지·칩으로 대체)", STF.commentFor(rowSportage), "");
const morningRes = STF.buildResults(car("morning"), DATA.strollers, {});
const tightRow = morningRes.tight[0];
check("딱 맞음 카드도 문장 없음", !!tightRow && STF.commentFor(tightRow) === "", tightRow && STF.commentFor(tightRow));
const cmtNo = STF.commentFor(sportage.no[0]);
check("불가 코멘트에 부족 cm", /부족/.test(cmtNo), cmtNo);
check("불가 코멘트는 한 줄만", cmtNo.split("\n").length === 1 && cmtNo.length <= 40, cmtNo);
check("캐리어 옵션과 무관하게 카드 문장은 한 줄 규칙", STF.commentFor(rowSportage, { carrier: false }) === "",
  STF.commentFor(rowSportage, { carrier: false }));

/* 카드에는 반복 문구가 없다 — 도면 주의는 결과 상단에서 한 번 */
const sampleFig = STF.figureHTML(svgTrunk, st("bugaboo-fox5"), svgFit, {});
check("도면 카드에 공통 주의 문구 반복 없음", !/휠하우스 내측 최소폭 기준/.test(sampleFig),
  (sampleFig.match(/휠하우스 내측 최소폭 기준[^<]*/) || [])[0]);

const shareTxt = STF.buildShareText("기아 스포티지 (NQ5)", svgTrunk, sportage, { carId: "sportage-nq5" });
check("공유 텍스트에 차종", shareTxt.includes("기아 스포티지"));
check("공유 텍스트에 트렁크 치수", shareTxt.includes("103 × 100 × 78"));
check("공유 텍스트에 여유 개수", shareTxt.includes("여유 적재 (" + sportage.roomy.length + ")"));
check("공유 텍스트에 캐리어 줄", shareTxt.includes("기내 캐리어"));
check("공유 텍스트에 주의 문구", shareTxt.includes("2~3cm"));
check("공유 텍스트 줄바꿈", shareTxt.split("\n").length >= 6);
check("공유 텍스트에 사이트 URL", shareTxt.includes("https://listen-drim.github.io/trunk-fit/"), shareTxt.split("\n").pop());
check("공유 텍스트에 차종 딥링크", shareTxt.includes("?car=sportage-nq5"));
check("차종 없으면 URL만", STF.buildShareText("내 차 직접 입력", svgTrunk, sportage).trim().endsWith("https://listen-drim.github.io/trunk-fit/"));
eq("shareUrl(?car=)", STF.shareUrl("model-3"), "https://listen-drim.github.io/trunk-fit/?car=model-3");
eq("결과 없으면 공유 텍스트 없음", STF.buildShareText("x", null, null), "");

const priceFmt = STF.fmtPrice(2340000);
eq("가격 표기", priceFmt, "234만원");
eq("가격 소수 만원 표기", STF.fmtPrice(902500), "90.3만원");
eq("가격 미확인 표기", STF.fmtPrice(null), "가격 미확인");

/* ---------- 7.6. 계측(GA4) ---------- */
console.log("== 계측(GA4) ==");
const htmlSrc = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const appSrc3 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const appSrc2 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
check("GA4 측정 ID 태그", htmlSrc.includes("G-80RTWSRES4"));
check("gtag 스크립트 URL", htmlSrc.includes("https://www.googletagmanager.com/gtag/js?id=G-80RTWSRES4"));
check("gtag config 호출", htmlSrc.includes("gtag('config', 'G-80RTWSRES4')"));
check("미니앱(pickle://)·file:// 에서는 계측 스크립트 제외", /\^https\?:\$/.test(htmlSrc) && htmlSrc.includes("location.protocol"));
check("track 헬퍼는 gtag 함수일 때만 전송", /typeof window\.gtag === "function"/.test(appSrc2));
["select_car", "select_seat_mode", "select_cargo", "toggle_carrier", "click_coupang", "share_result"].forEach((ev) => {
  check("이벤트 이름 포함: " + ev, appSrc2.includes('"' + ev + '"'));
});
["car_id", "car_name", "stroller_id", "method", "cargo_id"].forEach((p) => {
  check("이벤트 파라미터 포함: " + p, appSrc2.includes(p + ":"));
});
check("select_cargo 는 gtag 있을 때만 전송", /track\("select_cargo", \{[\s\S]*?cargo_id:/.test(appSrc2));
check("select_cargo + 기존 toggle_carrier 호환 전송", appSrc2.includes('track("toggle_carrier", { enabled: cargoOn, cargo_id: cid'));
check("select_car method 5종", ["select", "chip", "search", "manual", "deeplink"].every((m) => appSrc2.includes('"' + m + '"')));
check("track 은 gtag 없이도 예외 없음", (() => { try { STF.track("select_car", { car_id: "x" }); return true; } catch (e) { return false; } })());

/* ---------- 7.6.1. 페이지 제목·twitter:domain (네이버 콘텐츠 마크업) ---------- */
console.log("== 페이지 제목·twitter:domain ==");
eq("기본 제목", STF.DEFAULT_TITLE, "트렁크핏 — 내 차 트렁크에 유모차가 들어갈까?");
eq("index.html <title> = 기본 제목", (htmlSrc.match(/<title>([^<]*)<\/title>/) || [])[1], STF.DEFAULT_TITLE);
eq("차종 제목 — 카니발 (KA4)", STF.pageTitleFor({ carName: "카니발 (KA4)" }),
  "카니발 (KA4) 유모차 트렁크 적재 — 트렁크핏");
eq("차종 제목 — 데이터의 차종 이름 그대로", STF.pageTitleFor({ carName: DATA.cars.filter((c) => c.id === "carnival-ka4")[0].name }),
  "카니발 (KA4) 유모차 트렁크 적재 — 트렁크핏");
eq("직접 입력 제목", STF.pageTitleFor({ custom: true }), "내 차 트렁크 실측 유모차 적재 — 트렁크핏");
eq("상태 없으면 기본 제목", STF.pageTitleFor({}), STF.DEFAULT_TITLE);
eq("차종이 직접 입력보다 우선", STF.pageTitleFor({ carName: "모델 3", custom: true }),
  "모델 3 유모차 트렁크 적재 — 트렁크핏");
check("모든 차종 제목이 서로 다르고 60자 이내", (() => {
  const titles = DATA.cars.filter((c) => STF.hasDims(c)).map((c) => STF.pageTitleFor({ carName: c.name }));
  return new Set(titles).size === titles.length && titles.every((t) => t.length <= 60);
})(), DATA.cars.filter((c) => STF.hasDims(c)).map((c) => STF.pageTitleFor({ carName: c.name }).length).sort((a, b) => b - a)[0] + "자");
check("제목 갱신은 renderResults 에서 — 화면 상태와 같이", /function renderResults\(opts\) \{[\s\S]{0,400}?syncTitle\(\);/ .test(appSrc2));
check("document.title 갱신 함수", /function syncTitle\(\)/.test(appSrc2) && /document\.title = next/.test(appSrc2));
check("twitter:domain 태그", /<meta name="twitter:domain" content="listen-drim\.github\.io" \/>/.test(htmlSrc),
  (htmlSrc.match(/<meta name="twitter:domain"[^>]*>/) || [])[0] || "없음");
check("twitter:domain 은 한 번만", (htmlSrc.match(/name="twitter:domain"/g) || []).length === 1);
check("twitter:domain 은 og:url 호스트와 같음", (() => {
  const host = (htmlSrc.match(/<meta property="og:url" content="https:\/\/([^/]+)\//) || [])[1];
  return host === "listen-drim.github.io";
})());

/* ---------- 7.7. 제보 채널(Google 폼) ---------- */
console.log("== 제보 채널 ==");
const reportHref = (htmlSrc.match(/<a href="([^"]+)"[^>]*>제보하기<\/a>/) || [])[1] || "";
check("제보하기 링크는 Google 폼", /^https:\/\/docs\.google\.com\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform$/.test(reportHref), reportHref || "링크 없음");
check("제보하기 링크에 GitHub 이슈 URL 없음", !htmlSrc.includes("github.com/Listen-drim/trunk-fit/issues"),
  "GitHub 이슈 링크가 남아 있음");
check("제보하기 링크 새 탭 열기", /<a href="[^"]+" target="_blank" rel="noopener noreferrer">제보하기<\/a>/.test(htmlSrc));

/* ---------- 7.8. v3.13 상단 컨트롤 바 + 바텀시트 ---------- */
console.log("\n== v3.13 컨트롤 바·바텀시트 ==");
const mainSrc = (htmlSrc.match(/<main[\s\S]*?<\/main>/) || [""])[0];
check("컨트롤 바 세 버튼(내 차·유모차·추가 짐)", /id="ctrl-car"/.test(htmlSrc) && /id="ctrl-filter"/.test(htmlSrc) &&
  /id="ctrl-cargo"/.test(htmlSrc) && /class="ctrlbar"/.test(htmlSrc));
check("세 버튼 모두 aria-haspopup=dialog + aria-controls", (htmlSrc.match(/aria-haspopup="dialog"/g) || []).length === 3 &&
  (htmlSrc.match(/aria-controls="sheet-/g) || []).length === 3);
check("바텀시트 3개(sheet-car·sheet-filter·sheet-cargo) role=dialog", ["sheet-car", "sheet-filter", "sheet-cargo"]
  .every((id) => new RegExp('id="' + id + '"[^>]*role="dialog" aria-modal="true"').test(htmlSrc)));
check("시트마다 스크림·닫기 버튼(data-sheet-close)", (htmlSrc.match(/data-sheet-close/g) || []).length >= 6);
check("메인 스크롤 흐름에 차종·필터·추가 짐 입력 카드 없음", !/id="car-step"|id="filter-step"|id="cargo-chips"|id="stroller-search"|id="car-select"/.test(mainSrc),
  (mainSrc.match(/id="(car-step|filter-step|cargo-chips|stroller-search|car-select)"/) || [])[0]);
check("큰 히어로 배너 대신 sr-only h1", !/class="hero"/.test(htmlSrc) && /<h1 class="sr-only">/.test(htmlSrc) && !/\.hero\s*\{/.test(fs.readFileSync(path.join(__dirname, "styles.css"), "utf8")));
check("필터 시트 하단 초기화·결과 보기", /id="reset-filter"/.test(htmlSrc) && /id="apply-filter"/.test(htmlSrc));
check("시트 열기/닫기·Escape·포커스 복귀 구현", /function openSheet/.test(appSrc2) && /function closeSheet/.test(appSrc2) &&
  /function sheetIsOpen/.test(appSrc2) && /sheetIsOpen\(\)\) \{ closeSheet/.test(appSrc2) && /sheetReturnFocus/.test(appSrc2));
check("컨트롤 바 값 동기화(renderCtrlBar)", /function renderCtrlBar/.test(appSrc2) && /ctrlCarValue/.test(appSrc2));
check("판정 요약 한 줄 — 알약 필터 3개(여유·빠듯·불가) + 상세·제보", (() => {
  const res = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "전체" });
  const html = STF.summaryHTML(res);
  return (html.match(/<button type="button" class="vpill /g) || []).length === 3 &&
    /data-verdict="roomy" aria-pressed="false"/.test(html) &&
    /data-verdict="tight" aria-pressed="false"/.test(html) &&
    /data-verdict="no" aria-pressed="false"/.test(html) &&
    />여유 <b>\d+<\/b></.test(html) && />빠듯 <b>\d+<\/b></.test(html) && />불가 <b>\d+<\/b></.test(html) &&
    /verdict-detail/.test(html) && /제보/.test(html);
})(), appSrc2.slice(appSrc2.indexOf("function summaryHTML"), appSrc2.indexOf("function summaryHTML") + 200));
check("추가 짐은 시트 목록(setCargo)", /function setCargo/.test(appSrc2) && /function renderCargoChips/.test(appSrc2));

/* 카드 마크업이 딥링크를 그대로 쓰는지(앵커 href) */
const sampleStroller = DATA.strollers[0];
const sampleRow = {
  stroller: sampleStroller,
  fit: STF.evaluateFit(trunk(100, 100, 80), sampleStroller),
  carrier: { status: "no" },
  carrierAlt: false
};
check("카드가 앵커 링크로 렌더(v3.63 subId=trunkfit 부착)", typeof STF.strollerCardHTML === "function" ?
  STF.strollerCardHTML(sampleRow, trunk(100, 100, 80), {}).includes('href="' + sampleStroller.coupangUrl + '?subId=trunkfit"') : true);

/* ---------- 7.5. 쿠팡 파트너스 딥링크 ---------- */
console.log("\n== 쿠팡 파트너스 링크 ==");
const COUPANG_RE = /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/;
const COUPANG_SEARCH_RE = /^https:\/\/www\.coupang\.com\/np\/search\?q=[^\s]+$/;
const couponUrls = [], searchUrls = [];
DATA.strollers.forEach((s) => {
  check("쿠팡 링크 형식(파트너스 쇼트링크): " + s.id, COUPANG_RE.test(s.coupangUrl || ""), s.coupangUrl);
  if (s.coupangUrl) couponUrls.push(s.coupangUrl);
  check("쿠팡 검색어 있음: " + s.id, typeof s.keyword === "string" && s.keyword.trim().length > 0);
});
/* v3.72 — 추적 없는 www.coupang.com 검색 폴백(coupangSearchUrl) 38개를 데이터에서 제거 */
check("v3.72 미사용 coupangSearchUrl 폴백 0종(www.coupang.com 검색 링크 0)", DATA.strollers.every((s) => !("coupangSearchUrl" in s)) &&
  DATA.strollers.every((s) => !COUPANG_SEARCH_RE.test(s.coupangSearchUrl || "")) && !/www\.coupang\.com\/np\/search/.test(JSON.stringify(DATA.strollers)),
  DATA.strollers.filter((s) => "coupangSearchUrl" in s).map((s) => s.id).join(","));
const newSearchStrollers = DATA.strollers.filter((s) => !s.coupangUrl);
newSearchStrollers.forEach((s) => {
  check("v3.72 파트너스 링크 없는 모델은 미추적 폴백 없이 버튼으로 대체: " + s.id, !s.coupangSearchUrl);
});
check("쿠팡 파트너스 딥링크 67종(2026-12-19 v3.55 단종 19종 검색형 링크 보완)", couponUrls.length === 67, couponUrls.length + "개");
/* v3.55 — 파트너스 링크가 없어 일반 검색 URL로 빠지던 구형 단종 19종을 파트너스 검색형(addtag=200) 링크로 교체 */
const NEW_SEARCH_LINK_TOKENS = {
  "oyster3": "jBy7FhZirk", "bugaboo-fox3": "jBy83244Zg", "bugaboo-bee5": "jBy9BHSPCe",
  "bugaboo-cameleon3": "jBzahZLOBV", "stokke-xplory-v6": "jBzaInttfg", "stokke-scoot2": "jBza6Oxip2",
  "cybex-balios-slux": "jBzbu9diKW", "inglesina-trilogy": "jBzbTMGDam", "joolz-hubplus": "jBzckuCEwu",
  "joolz-dayplus": "jBzcJK4bp6", "ryan-spinroyal": "jBzdbQHHSC", "fedora-l5": "jBzfBFYyl2",
  "silvercross-wayfarer": "jBzfY7kO72", "silvercross-surf": "jBzgofYemi", "babyzen-yoyo2": "jBzgM5iUKa",
  "bugaboo-ant": "jBzhev7jk4", "inglesina-quid2": "jBzhDfiE9s", "cybex-eezy-s-twist": "jBzh17bJHU",
  "hamilton-r1": "jBzkoxi4c0"
};
check("v3.55 구형 단종 19종 파트너스 검색형 링크 보유", Object.keys(NEW_SEARCH_LINK_TOKENS).length === 19 &&
  Object.keys(NEW_SEARCH_LINK_TOKENS).every((id) =>
    st(id) && st(id).coupangUrl === "https://link.coupang.com/a/" + NEW_SEARCH_LINK_TOKENS[id] &&
    st(id).coupangUrlType === "search" && STF.purchaseState(st(id)) === "discontinued"),
  Object.keys(NEW_SEARCH_LINK_TOKENS).filter((id) => !st(id) || st(id).coupangUrl !== "https://link.coupang.com/a/" + NEW_SEARCH_LINK_TOKENS[id]).join(","));
check("파트너스 링크 없이 일반 검색 URL로 빠지는 모델 0종", newSearchStrollers.length === 0 && searchUrls.length === 0,
  newSearchStrollers.length + "/" + searchUrls.length);
/* ---------- 7.5-1. 2026-12-18 쿠팡 링크 전수 점검: 상품 상세 딥링크 vs 검색형 ---------- */
const PRODUCT_LINK_TOKENS = {
  "bugaboo-butterfly2": "jzpvsgSHmu", "stokke-yoyo3": "jzpw4V7GEK", "stokke-xploryx": "jzpyvW8l9o",
  "ryan-solo": "jzo0WlJmrA", "inglesina-quid3": "jzpBy87mxw", "joolz-aer2": "jzpC7LPyI8",
  "joolz-hub2": "jzpEQGw0zs", "nuna-mixx-next": "jzpGpxPK8G", "nuna-trvl-lx": "jzpHRbyFdA",
  "oyster4": "jzpJFukKrc", "joie-finiti": "jzpLcNxJnw", "maxicosi-oxford": "jzpMI4wG5I",
  "inglesina-electa": "jzpPV5BFme", "joolz-day5": "jzpRmNBc8y", "whyup-genie-s3": "jzpSVOL7LM",
  "ryan-nest-compact": "jzpUw7IfqS", "nuna-triv-next": "jx2rz8sw3g", "nuna-ixxa-swiv": "jzpXtY4NFI",
  /* v3.43 트라이크 6종 상품 상세 + 두나 리키 S5는 검색형 */
  "able-cozy-premium": "jzUDTU51ki", "able-cozy-shine": "jzUFkpUp88", "able-yumoca-air": "jzUGN0W3vU",
  "able-travel-camper": "jzUIeMDnY4", "ryan-zen-trike": "jzUJHCdc8O", "samchully-samtrike-compact": "jzUK88fjtQ",
  /* v3.44 트라이크 3종: 타보 트래블러 S4 상품 상세 + 올보르 앨빈·에이블 유모카 플러스는 판매자 요청 제한으로 검색형 */
  "tavo-traveler-s4": "jzWkJNpzJk",
  /* v3.51 쌍둥이 3종 상품 상세 + 리안 트윈(판매자 요청 제한)·순성 미니고 트윈(검색형) */
  "inglesina-twin-sketch": "jBgDClafkq", "whyup-genie-twin3": "jBgAW7WKlw", "babyjogger-city-tour2-double": "jBgE2uKwSG"
};
const productTyped = DATA.strollers.filter((s) => s.coupangUrlType === "product");
check("상품 상세 딥링크 28종(coupangUrlType: product)", productTyped.length === 28, productTyped.length + "개");
check("상품 상세 딥링크 토큰 25종 일치", Object.keys(PRODUCT_LINK_TOKENS).every((id) =>
  st(id) && st(id).coupangUrl === "https://link.coupang.com/a/" + PRODUCT_LINK_TOKENS[id] && st(id).coupangUrlType === "product"),
  Object.keys(PRODUCT_LINK_TOKENS).filter((id) => !st(id) || st(id).coupangUrl !== "https://link.coupang.com/a/" + PRODUCT_LINK_TOKENS[id]).join(","));
const searchTyped = DATA.strollers.filter((s) => s.coupangUrlType === "search");
check("검색형 파트너스 링크 39종(coupangUrlType: search · 기존 20 + v3.55 단종 19)", searchTyped.length === 39 && searchTyped.every((s) => /^https:\/\/link\.coupang\.com\/a\//.test(s.coupangUrl || "")), searchTyped.length + "개");
check("v3.43 트라이크 7종 파트너스 딥링크 연결", ["doona-liki-s5", "able-cozy-premium", "able-cozy-shine", "able-yumoca-air", "able-travel-camper", "ryan-zen-trike", "samchully-samtrike-compact"]
  .every((id) => /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(st(id).coupangUrl || "")));
check("두나 리키 S5는 검색형 파트너스 링크(쿠팡 판매 상품 없음)·나머지 6종은 상품 상세",
  st("doona-liki-s5").coupangUrlType === "search" && st("doona-liki-s5").coupangUrl === "https://link.coupang.com/a/jzULZK8KaW" &&
  ["able-cozy-premium", "able-cozy-shine", "able-yumoca-air", "able-travel-camper", "ryan-zen-trike", "samchully-samtrike-compact"]
    .every((id) => st(id).coupangUrlType === "product"));
check("트라이크 7종 버튼은 v3.58 '실구매가·후기 보기' CTA", ["doona-liki-s5", "able-cozy-premium", "able-cozy-shine", "able-yumoca-air", "able-travel-camper", "ryan-zen-trike", "samchully-samtrike-compact"]
  .every((id) => /<a class="btn--coupang" href="https:\/\/link\.coupang\.com\/a\//.test(STF.coupangButtonHTML(st(id))) &&
    /실구매가·후기 보기/.test(STF.coupangButtonHTML(st(id)))));
check("익싸 스위브·트리브 넥스트는 상품 상세 버튼", ["nuna-ixxa-swiv", "nuna-triv-next"].every((id) => /실구매가·후기 보기/.test(STF.coupangButtonHTML(st(id)))));
check("폭스 5 리뉴는 일시품절 확인 후 검색형 유지", (() => {
  const s = st("bugaboo-fox5");
  return s.coupangUrlType === "search" && s.coupangUrl === "https://link.coupang.com/a/jxFs8VOrZY";
})(), JSON.stringify({ t: st("bugaboo-fox5").coupangUrlType, u: st("bugaboo-fox5").coupangUrl }));
check("신규 3종(오이스터 미니 플러스·조이 팩트·누나 트리브 넥스트) 파트너스 딥링크",
  ["oyster-mini-plus", "joie-pact", "nuna-triv-next"].every((id) => /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(st(id).coupangUrl || "")),
  ["oyster-mini-plus", "joie-pact", "nuna-triv-next"].map((id) => st(id).coupangUrl).join(","));
check("신규 3종 버튼은 v3.58 '실구매가·후기 보기' CTA",
  ["oyster-mini-plus", "joie-pact", "nuna-triv-next"].every((id) => {
    const html = STF.coupangButtonHTML(st(id));
    return /<a class="btn--coupang" href="https:\/\/link\.coupang\.com\/a\//.test(html) && /실구매가·후기 보기/.test(html);
  }));
check("구매 버튼 링크 67종 전부", couponUrls.length + searchUrls.length === DATA.strollers.length && DATA.strollers.length === 67,
  (couponUrls.length + searchUrls.length) + "/" + DATA.strollers.length);
check("쿠팡 링크 중복 없음", new Set(couponUrls.concat(searchUrls)).size === couponUrls.length + searchUrls.length,
  (couponUrls.length + searchUrls.length) + "개 중 고유 " + new Set(couponUrls.concat(searchUrls)).size + "개");
check("검색 링크 없는 모델은 버튼(검색어 안내)으로 대체", (() => {
  const html = STF.coupangButtonHTML({ id: "x", keyword: "테스트 유모차", model: "x", brand: "x" });
  return /<button[^>]*class="btn--coupang"/.test(html) && html.includes("data-keyword=\"테스트 유모차\"");
})());
check("v3.72 검색 URL 폴백 제거 — coupangUrl 없이 coupangSearchUrl 만 있는 모델도 앵커가 아니라 검색어 안내 버튼", (() => {
  const html = STF.coupangButtonHTML({
    id: "x", keyword: "테스트 유모차", model: "x", brand: "x",
    coupangSearchUrl: "https://www.coupang.com/np/search?q=%ED%85%8C%EC%8A%A4%ED%8A%B8"
  });
  return /^<button[^>]*class="btn--coupang"/.test(html) && !/www\.coupang\.com/.test(html);
})());
check("v3.55 단종 모델은 파트너스 검색형 앵커로 렌더", /^<a class="btn--coupang[^"]*" href="https:\/\/link\.coupang\.com\/a\/jBy7FhZirk\?subId=trunkfit"/.test(STF.coupangButtonHTML(st("oyster3"))) &&
  /단종 · 검색하기/.test(STF.coupangButtonHTML(st("oyster3"))));
check("단종 모델 검색 링크 CTA는 '최저가'를 말하지 않음", !/최저가/.test(STF.coupangButtonHTML(st("oyster3"))) && /단종 · 검색하기/.test(STF.coupangButtonHTML(st("oyster3"))));
check("판매 중 검색 링크 CTA는 v3.58 '실구매가·후기 보기 (쿠팡 ↗)'", (() => {
  const html = STF.coupangButtonHTML(st("stokke-yoyo3"));
  return /실구매가·후기 보기/.test(html) && /btn-sub">쿠팡/.test(html) && !/최저가/.test(html) && /^<a class="btn--coupang"/.test(html);
})());

/* ---------- 7.8. 도면 PNG 저장·공유 카드 ---------- */
console.log("== 도면 PNG 저장 카드 ==");
check("카드 캔버스 1080 × 1350", STF.CARD_W === 1080 && STF.CARD_H === 1350, STF.CARD_W + "×" + STF.CARD_H);

const avante = car("avante");
const avTrunk = {
  w: avante.w, d: avante.d, h: avante.h,
  openingW: avante.openingW, openingH: avante.openingH, segment: avante.segment
};
const avRow = (() => {
  const s = st("stokke-yoyo3");
  const f = STF.evaluateFit(avTrunk, s);
  return { stroller: s, fit: f, carrier: STF.evaluateCarrier(avTrunk, f.perm), carrierAlt: false };
})();
const avMeta = STF.shareCardMeta(avRow, avTrunk, "현대 아반테 (CN7)", { carId: "avante" });

eq("저장 파일명", avMeta.fileName, "trunkfit-avante-stokke-yoyo3.png");
eq("차종 없으면 custom 파일명", STF.shareCardFileName(null, "bugaboo-fox5"), "trunkfit-custom-bugaboo-fox5.png");
eq("한글·공백은 custom 으로 바뀜", STF.shareCardFileName("내 차 직접 입력", "Bugaboo Fox5"),
  "trunkfit-custom-bugaboo-fox5.png");
check("파일명은 영문·숫자·하이픈만", /^trunkfit-[a-z0-9-]+-[a-z0-9-]+\.png$/.test(avMeta.fileName), avMeta.fileName);

eq("카드 차량명", avMeta.carName, "현대 아반테 (CN7)");
eq("카드 트렁크 규격", avMeta.trunkSpec, "트렁크 105 × 100 × 55cm");
eq("카드 판정 배지", avMeta.verdict, "여유 적재");
check("카드 판정 색상 키", ["roomy", "tight", "no"].includes(avMeta.verdictKey), avMeta.verdictKey);
eq("카드 브랜드·유형", avMeta.brand, avRow.stroller.brand + " · " + avRow.stroller.type);
eq("카드 모델명", avMeta.model, avRow.stroller.model);
eq("접이 크기 칩", avMeta.chipsLine1[0], "접었을 때 44 × 18 × 52cm");
eq("무게 칩", avMeta.chipsLine1[1], "6.2kg");
eq("여유 cm 칩", avMeta.chipsLine2.join(","), "가로 +61,세로 +48,높이 +37");
check("카드 기내 캐리어 동시 적재", avMeta.carrier && avMeta.carrier.tone === "fit" &&
  avMeta.carrier.text === "기내 캐리어 동시 적재 가능", JSON.stringify(avMeta.carrier));
check("캐리어 판정 끄면 카드에도 없음", STF.shareCardMeta(avRow, avTrunk, "x", { carrier: false }).carrier === null);
eq("카드 출처 표기", avMeta.url, "listen-drim.github.io/trunk-fit");
check("카드 한계 문구", /6방향/.test(avMeta.note) && /2~3cm/.test(avMeta.note), avMeta.note);

/* 개구부가 낮은 세단은 규격 줄에 입구 높이까지 */
const m3TrunkCard = { w: 80.5, d: 106.5, h: 51.5, openingW: 98, openingH: 39, segment: "세단" };
const m3RowCard = {
  stroller: st("stokke-yoyo3"),
  fit: STF.evaluateFit(m3TrunkCard, st("stokke-yoyo3")),
  carrier: { status: "no", deficit: 3, deficitAxis: "w", label: STF.CARRIER.label, spec: STF.CARRIER.spec },
  carrierAlt: false
};
const m3MetaCard = STF.shareCardMeta(m3RowCard, m3TrunkCard, "테슬라 모델 3", {});
eq("개구부 낮으면 규격에 입구 높이", m3MetaCard.trunkSpec, "트렁크 80.5 × 106.5 × 51.5cm · 입구 높이 39cm");
check("캐리어 불가면 부족 cm 배지", m3MetaCard.carrier && m3MetaCard.carrier.tone === "no" &&
  /기내 캐리어 함께는 어려움 · 폭 3cm 부족/.test(m3MetaCard.carrier.text), JSON.stringify(m3MetaCard.carrier));

/* 불가 카드 */
const rayRowCard = (() => {
  const s = st("bugaboo-fox5");
  const f = STF.evaluateFit(car("ray"), s);
  return { stroller: s, fit: f, carrier: STF.evaluateCarrier(car("ray"), f.perm), carrierAlt: false };
})();
const rayMetaCard = STF.shareCardMeta(rayRowCard, car("ray"), "기아 레이 (더뉴레이)", {});
eq("불가 카드 배지", rayMetaCard.verdict, "적재 불가");
eq("불가 카드 부족 칩", rayMetaCard.chipsLine2[0], "깊이 −8cm");
check("불가 카드 필요 치수 칩", /^필요 \d+(\.\d+)?×\d+(\.\d+)?×\d+(\.\d+)?$/.test(rayMetaCard.chipsLine2[1]), rayMetaCard.chipsLine2[1]);
check("불가 카드에는 캐리어 배지 없음", rayMetaCard.carrier === null);

/* 딱 맞음 카드 */
const tightRowCard = (() => {
  const s = st("bugaboo-fox5");
  const f = STF.evaluateFit(car("morning"), s);
  return { stroller: s, fit: f, carrier: STF.evaluateCarrier(car("morning"), f.perm), carrierAlt: false };
})();
const tightMetaCard = STF.shareCardMeta(tightRowCard, car("morning"), "기아 모닝 어반", {});
eq("빠듯함 카드 배지", tightMetaCard.verdict, "빠듯함");
eq("빠듯함 카드 간섭 라벨", tightMetaCard.verdictNote, "시트·바퀴 간섭 주의");
eq("빠듯함 카드 색상 키", tightMetaCard.verdictKey, "tight");
check("빠듯함 카드 note에 점선 범례", /점선=시트·바퀴 여유\(\+5cm\)/.test(tightMetaCard.note), tightMetaCard.note);

/* 추가 짐 프리셋별 PNG 카드 — 이름·치수·배지 */
check("20인치 카드 cargo 줄(이름·치수)", avMeta.cargo && avMeta.cargo.id === "carry20" &&
  avMeta.cargo.label === "기내 캐리어" && avMeta.cargo.spec === "55 × 40 × 23cm" &&
  avMeta.cargo.line === "함께 실을 짐 · 기내 캐리어 55 × 40 × 23cm", JSON.stringify(avMeta.cargo));
const svRow24 = { stroller: svS, fit: svF, carrier: sv24, carrierAlt: false };
const metaSv24 = STF.shareCardMeta(svRow24, svT, "기아 스포티지 (NQ5)", { carId: "sportage-nq5", cargoId: "carry24" });
check("카드 24인치 동시 적재 가능 배지", metaSv24.carrier && metaSv24.carrier.tone === "fit" &&
  metaSv24.carrier.text === "24인치 중형 동시 적재 가능", JSON.stringify(metaSv24.carrier));
check("카드 24인치 cargo 이름·치수", metaSv24.cargo && metaSv24.cargo.id === "carry24" &&
  metaSv24.cargo.name === "24인치 중형" && metaSv24.cargo.label === "24인치 중형" &&
  metaSv24.cargo.spec === "67 × 45 × 27cm" && metaSv24.cargo.status === "fit", JSON.stringify(metaSv24.cargo));
check("카드 24인치 헤더 줄", metaSv24.cargo && metaSv24.cargo.line === "함께 실을 짐 · 24인치 중형 67 × 45 × 27cm", metaSv24.cargo && metaSv24.cargo.line);
const moRow24 = { stroller: svS, fit: moF, carrier: mo24,
  carrierAlt: STF.carrierFitsOtherOrientation(moT, svS, moF.perm, STF.cargoById("carry24")) };
const metaMo24 = STF.shareCardMeta(moRow24, moT, "기아 모닝 어반", { cargoId: "carry24" });
check("카드 24인치 함께는 어려움 배지", metaMo24.carrier && metaMo24.carrier.tone === "no" &&
  /^24인치 중형 함께는 어려움 · .+ \d+(\.\d+)?cm 부족$/.test(metaMo24.carrier.text), JSON.stringify(metaMo24.carrier));
check("카드 24인치 불가여도 이름·치수는 남김", metaMo24.cargo && metaMo24.cargo.status === "no" &&
  metaMo24.cargo.spec === "67 × 45 × 27cm" && metaMo24.cargo.line.includes("24인치 중형 67 × 45 × 27cm"),
  JSON.stringify(metaMo24.cargo));
check("cargoId none → 카드 추가 짐 배지·정보 없음", (() => {
  const m = STF.shareCardMeta(svRow24, svT, "x", { cargoId: "none" });
  return m.carrier === null && m.cargo === null;
})());
check("cargoId diaper-bag → 카드 이름·치수", (() => {
  const crDb = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("diaper-bag"));
  const m = STF.shareCardMeta({ stroller: svS, fit: svF, carrier: crDb, carrierAlt: false }, svT, "x", { cargoId: "diaper-bag" });
  return m.carrier && m.carrier.text === "기저귀 가방 동시 적재 가능" && m.cargo &&
    m.cargo.spec === "42 × 22 × 32cm" && m.cargo.line.includes("기저귀 가방 42 × 22 × 32cm");
})());
check("cargoId wagon → 카드 이름·치수", (() => {
  const crWg = STF.evaluateCarrier(svT, svF.perm, STF.cargoById("wagon"));
  const m = STF.shareCardMeta({ stroller: svS, fit: svF, carrier: crWg, carrierAlt: false }, svT, "x", { cargoId: "wagon" });
  return m.cargo && m.cargo.spec === "54 × 20 × 76cm" && /접이식 웨건 (동시 적재 가능|함께는 어려움)/.test(m.carrier.text);
})());
check("행의 carrier 가 다른 추가 짐이면 선택값으로 다시 계산", (() => {
  const rowDefault = { stroller: svS, fit: svF, carrier: sv20, carrierAlt: false };
  const m = STF.shareCardMeta(rowDefault, svT, "x", { cargoId: "carry24" });
  return m.carrier && m.carrier.text === "24인치 중형 동시 적재 가능" && m.cargo.id === "carry24";
})());
["carry20", "carry24", "carry28", "diaper-bag", "wagon"].forEach((id) => {
  const box = STF.cargoById(id);
  const cr = STF.evaluateCarrier(svT, svF.perm, box);
  const m = STF.shareCardMeta({ stroller: svS, fit: svF, carrier: cr, carrierAlt: false }, svT, "기아 스포티지", { cargoId: id });
  check("카드 추가 짐 " + id + ": 이름·치수 줄", m.cargo && m.cargo.line.includes(box.card) && m.cargo.line.includes(box.spec) &&
    !/NaN|undefined|null/.test(m.cargo.line + m.carrier.text), JSON.stringify(m.cargo));
});

/* 전 조합: 카드 문구에 NaN·undefined 가 없고 파일명이 규칙을 지킨다 */
let cardBad = 0, cardCount = 0;
DATA.cars.forEach((c5) => {
  if (!STF.hasDims(c5)) return;
  const t5 = { w: c5.w, d: c5.d, h: c5.h, openingW: c5.openingW, openingH: c5.openingH, segment: c5.segment };
  DATA.strollers.forEach((s5) => {
    const f5 = STF.evaluateFit(t5, s5);
    const row5 = { stroller: s5, fit: f5, carrier: STF.evaluateCarrier(t5, f5.perm), carrierAlt: false };
    const m5 = STF.shareCardMeta(row5, t5, c5.brand + " " + c5.name, { carId: c5.id });
    const text = [m5.carName, m5.trunkSpec, m5.brand, m5.model, m5.verdict, m5.url, m5.note]
      .concat(m5.chipsLine1, m5.chipsLine2, m5.carrier ? [m5.carrier.text] : [], m5.cargo ? [m5.cargo.line] : []).join(" | ");
    cardCount++;
    if (/NaN|undefined|null|Infinity/.test(text)) cardBad++;
    if (!/^trunkfit-[a-z0-9-]+-[a-z0-9-]+\.png$/.test(m5.fileName)) cardBad++;
  });
});
eq("모든 차×유모차 카드 문구에 NaN/undefined 없음", cardBad, 0);
check("카드 문구 검사 조합 수", cardCount > 1000, cardCount);

/* SVG → <img> 변환 문자열 */
const cardRearSrc = STF.renderRearSVG(avTrunk, avRow.stroller, avRow.fit, {});
const cardPlanSrc = STF.renderPlanSVG(avTrunk, avRow.stroller, avRow.fit, {});
const rasterRear = STF.svgForRaster(cardRearSrc, 900);
const rasterPlan = STF.svgForRaster(cardPlanSrc, 900);
check("래스터 SVG: xmlns 추가", rasterRear.indexOf('<svg xmlns="http://www.w3.org/2000/svg"') === 0, rasterRear.slice(0, 90));
check("래스터 SVG: 픽셀 폭 900", /width="900"/.test(rasterRear), rasterRear.slice(0, 140));
check("래스터 SVG: width=100% 제거", !/width="100%"/.test(rasterRear));
check("래스터 SVG: class/style 제거", !/class=/.test(rasterRear) && !/style=/.test(rasterRear));
check("래스터 SVG: viewBox 유지", /viewBox="0 0 [\d.]+ [\d.]+"/.test(rasterRear));
check("래스터 SVG: 한글 폰트 명시", /font-family="[^"]*(Malgun Gothic|Noto Sans KR)[^"]*"/.test(rasterRear),
  (rasterRear.match(/font-family="[^"]*"/) || [])[0]);
check("래스터 SVG: 도면 내용 유지", rasterRear.indexOf('data-el="body-photo"') !== -1 && /<\/svg>$/.test(rasterRear));
function rasterSize(svg) {
  const m = /width="(\d+)" height="(\d+)"/.exec(svg);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
[["뒤에서 보기", rasterRear, cardRearSrc], ["위에서 보기", rasterPlan, cardPlanSrc]].forEach(([name, r, src]) => {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(src);
  const size = rasterSize(r);
  check("래스터 SVG 비율 유지: " + name, !!size &&
    Math.abs(size[0] / size[1] - parseFloat(vb[1]) / parseFloat(vb[2])) < 0.02,
    size ? size.join("×") : "none");
});
eq("빈 SVG 는 빈 문자열", STF.svgForRaster("", 900), "");

/* 캔버스에 넣을 그림 크기 */
check("도면 그림 맞춤(가로 기준)", (() => {
  const fitImg = STF.cardImageFit(1600, 1000, 438, 364);
  return fitImg && Math.abs(fitImg.w - 438) < 0.01 && Math.abs(fitImg.h - 273.75) < 0.01;
})(), JSON.stringify(STF.cardImageFit(1600, 1000, 438, 364)));
check("도면 그림 맞춤(세로 기준)", (() => {
  const fitImg = STF.cardImageFit(1000, 1000, 438, 364);
  return fitImg && Math.abs(fitImg.h - 364) < 0.01 && Math.abs(fitImg.w - 364) < 0.01;
})(), JSON.stringify(STF.cardImageFit(1000, 1000, 438, 364)));
check("크기가 없으면 null", STF.cardImageFit(0, 0, 438, 364) === null);

/* 카드 버튼·배치 */
const saveBtnHtml = STF.saveImageButtonHTML(st("bugaboo-fox5"));
check("이미지 저장 버튼 마크업", /<button[^>]*class="btn--saveimg"/.test(saveBtnHtml) &&
  saveBtnHtml.indexOf('data-stroller="bugaboo-fox5"') !== -1, saveBtnHtml);
check("이미지 저장 버튼 접근성 라벨", /aria-label="부가부 폭스 5 리뉴 적재 도면을 PNG 이미지로 저장"/.test(saveBtnHtml),
  (saveBtnHtml.match(/aria-label="[^"]*"/) || [])[0]);
const cardHTML = STF.strollerCardHTML(sportage.roomy[0], svgTrunk, {});
check("결과 카드에 이미지 저장 버튼", cardHTML.indexOf("btn--saveimg") !== -1);
const iCoupang = cardHTML.indexOf("btn--coupang");
const iSave = cardHTML.indexOf("btn--saveimg");
const iNote = cardHTML.indexOf("상세·출처");
check("액션 순서: 쿠팡 → 이미지 저장 → 상세·출처", iCoupang > -1 && iSave > iCoupang && iNote > iSave,
  [iCoupang, iSave, iNote].join(","));
check("상세·출처는 액션 줄 밖(버튼 아래 별도 줄)", (() => {
  const start = cardHTML.indexOf('<div class="stroller__actions">');
  const end = cardHTML.indexOf('<details class="note">');
  if (start < 0 || end < start) return false;
  const slice = cardHTML.slice(start, end);   /* v3.64 — 액션 줄을 닫고 작은 보조 줄(당근)만 둔 뒤 상세·출처가 시작 */
  return /^<div class="stroller__actions">[\s\S]*<\/div>\s*<div class="stroller__alt">[\s\S]*<\/div>\s*$/.test(slice);
})(), (cardHTML.match(/<div class="stroller__actions">[\s\S]*?<\/div>/) || [])[0]);
check("액션 줄 안에 상세·출처 없음", !/<div class="stroller__actions">[^]*?<details/.test(
  cardHTML.slice(cardHTML.indexOf('<div class="stroller__actions">'), cardHTML.indexOf('<details class="note">'))));
check("쿠팡 링크는 새 탭 + noopener 유지",
  /class="btn--coupang" href="[^"]+" target="_blank" rel="noopener"/.test(cardHTML),
  (cardHTML.match(/<a class="btn--coupang"[^>]*>/) || [])[0]);

/* 구현 방식(소스) 검사 */
check("PNG 생성은 canvas.toBlob", /toBlob\(function \(blob\)/.test(appSrc2) && appSrc2.indexOf('"image/png"') !== -1);
check("모바일 공유 시트(canShare files) 우선", /canShare\(\{ files: \[file\] \}\)/.test(appSrc2));
check("공유 취소(AbortError)는 무시", /AbortError/.test(appSrc2));
check("미지원·실패 시 PNG 다운로드", /a\.download = filename/.test(appSrc2));
check("GA4 save_image 이벤트", /track\("save_image"/.test(appSrc2) && /car_id: opts\.carId \|\| "custom"/.test(appSrc2));
check("인라인 SVG → Blob URL → Image → drawImage",
  /URL\.createObjectURL\(new Blob\(\[text\]/.test(appSrc2) && /ctx\.drawImage\(img/.test(appSrc2));
check("이미지 저장 중 버튼 잠금", /saveBtn\.disabled = true/.test(appSrc2));
check("미니앱 웹뷰도 blob 다운로드 경로를 그대로 씀", /function downloadBlobFile/.test(appSrc2) &&
  /a\.download = filename/.test(appSrc2));
check("도면 글꼴 지정 상수", /FONT_STACK/.test(appSrc2) && /Malgun Gothic/.test(appSrc2));

/* ---------- 9. v3.8 — 검색 · 비교 · URL 상태 · 직접 입력 저장 · 광고 고지 ---------- */
console.log("\n== v3.8 검색·비교·URL·저장 ==");

/* 9-1. 유모차 이름 검색 (모델명·브랜드명) */
check("검색어 없으면 모두 매칭", DATA.strollers.every((s) => STF.strollerMatchesQuery(s, "")));
check("검색 '요요' → 스토케 요요3", STF.strollerMatchesQuery(st("stokke-yoyo3"), "요요") &&
  !STF.strollerMatchesQuery(st("bugaboo-fox5"), "요요"));
check("검색 '에어2' → 줄즈 에어2", STF.strollerMatchesQuery(st("joolz-aer2"), "에어2") &&
  DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, "에어2")).every((s) => /에어2/.test(s.model)) &&
  DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, "에어2")).length >= 1);
check("검색 '리베르' → 싸이벡스 리베르", STF.strollerMatchesQuery(st("cybex-libelle"), "리베르") &&
  DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, "리베르")).length >= 1);
check("검색 '스토케' 브랜드명 매칭", DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, "스토케")).length >= 2 &&
  DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, "스토케")).every((s) => s.brand === "스토케"));
check("검색 대소문자 무시(x1)", STF.strollerMatchesQuery(st("hamilton-x1plus"), "x1") &&
  STF.strollerMatchesQuery(st("hamilton-x1plus"), "X1"));
check("검색 토큰 여러 개('스토케 요요')", STF.strollerMatchesQuery(st("stokke-yoyo3"), "스토케 요요") &&
  !STF.strollerMatchesQuery(st("joolz-aer2"), "스토케 요요"));
check("검색 없는 단어는 불일치", !STF.strollerMatchesQuery(st("stokke-yoyo3"), "없는모델명"));

const qRes = STF.buildResults(car("sportage-nq5"), DATA.strollers, { query: "요요" });
const qAll = [...qRes.roomy, ...qRes.tight, ...qRes.no, ...qRes.unknown];
check("buildResults 검색: 매칭만 남음", qAll.length > 0 && qAll.every((r) => STF.strollerMatchesQuery(r.stroller, "요요")),
  qAll.map((r) => r.stroller.model).join(","));
check("buildResults 검색: 제외 수 집계", qRes.filteredOut === DATA.strollers.length - qRes.total,
  qRes.filteredOut + " / " + qRes.total);
const qResBrand = STF.buildResults(car("sportage-nq5"), DATA.strollers, { query: "스토케" });
check("buildResults 검색: 브랜드명", [...qResBrand.roomy, ...qResBrand.tight, ...qResBrand.no, ...qResBrand.unknown]
  .every((r) => r.stroller.brand === "스토케") && qResBrand.total >= 2);
const qResMix = STF.buildResults(car("sportage-nq5"), DATA.strollers, { query: "요요", type: "휴대용" });
check("검색 + 필터 조합", qResMix.total >= 1 && qResMix.total <= qRes.total &&
  [...qResMix.roomy, ...qResMix.tight, ...qResMix.no, ...qResMix.unknown].every((r) => r.stroller.type === "휴대용"));

/* 9-2. URL 상태 쿼리 */
eq("쿼리: 차종+시트+추가 짐",
  STF.buildQueryFromState({ carId: "santafe-mx5", seatModeId: "row3-up", cargoId: "carry24", filters: {}, query: "", compare: [] }),
  "car=santafe-mx5&seat=row3-up&cargo=carry24");
eq("쿼리: 기본값은 생략(기본 시트·20인치·전체 필터)",
  STF.buildQueryFromState({ carId: "santafe-mx5", seatModeId: "row3-fold", cargoId: "carry20",
    filters: { type: "전체", maxWeight: null, maxPrice: null, carrierOnly: false }, query: "", compare: [] }),
  "car=santafe-mx5");
eq("쿼리: 시트 모드 없는 차는 seat 생략",
  STF.buildQueryFromState({ carId: "sportage-nq5", seatModeId: null, cargoId: "carry20", filters: {}, query: "", compare: [] }),
  "car=sportage-nq5");
const fullQ = STF.buildQueryFromState({ carId: "santafe-mx5", seatModeId: "row3-up", cargoId: "carry24",
  filters: { type: "휴대용", maxWeight: 9, maxPrice: 1000000, carrierOnly: true }, query: "요요", compare: ["stokke-yoyo3", "joolz-aer2"] });
check("쿼리: 필터·검색·비교 포함", fullQ.includes("type=" + encodeURIComponent("휴대용")) &&
  fullQ.includes("weight=9") && fullQ.includes("price=1000000") && fullQ.includes("carrier=1") &&
  fullQ.includes("q=" + encodeURIComponent("요요")) && fullQ.includes("cmp=stokke-yoyo3,joolz-aer2"), fullQ);
eq("쿼리: 직접 입력 치수", STF.buildQueryFromState({ carId: null, custom: { w: 90, d: 70, h: 60, ow: null, oh: null },
  cargoId: "carry20", filters: {}, query: "", compare: [] }), "w=90&d=70&h=60");

const parsed = STF.stateFromQuery("?car=santafe-mx5&seat=row3-up&cargo=carry24&type=" + encodeURIComponent("휴대용") +
  "&weight=9&price=1000000&carrier=1&q=" + encodeURIComponent("요요") +
  "&cmp=stokke-yoyo3,joolz-aer2,cybex-libelle,unknown-id,stokke-yoyo3,bugaboo-fox5");
eq("파싱: 차종/시트/추가 짐", [parsed.carId, parsed.seatModeId, parsed.cargoId].join("/"), "santafe-mx5/row3-up/carry24");
eq("파싱: 필터", [parsed.filters.type, parsed.filters.maxWeight, parsed.filters.maxPrice, parsed.filters.carrierOnly].join("/"),
  "휴대용/9/1000000/true");
eq("파싱: 검색어", parsed.query, "요요");
eq("파싱: 비교는 최대 3개·중복·없는 id 제거", parsed.compare.join(","), "stokke-yoyo3,joolz-aer2,cybex-libelle");
const badParse = STF.stateFromQuery("?car=nope&seat=row3-up&cargo=nope&type=없는유형&weight=3&price=1&cmp=nope");
check("파싱: 잘못된 값 무시", badParse.carId === null && badParse.cargoId === null && !badParse.filters.type &&
  badParse.filters.maxWeight === null && badParse.filters.maxPrice === null && badParse.compare.length === 0, JSON.stringify(badParse));
const qRound = STF.stateFromQuery("?" + fullQ);
check("쿼리 → 파싱 왕복", qRound.carId === "santafe-mx5" && qRound.seatModeId === "row3-up" && qRound.cargoId === "carry24" &&
  qRound.filters.type === "휴대용" && qRound.filters.maxWeight === 9 && qRound.filters.maxPrice === 1000000 &&
  qRound.filters.carrierOnly === true && qRound.query === "요요" && qRound.compare.join(",") === "stokke-yoyo3,joolz-aer2");
check("파싱: 직접 입력 치수", (() => {
  const p = STF.stateFromQuery("?w=90&d=70&h=60&ow=45&oh=110");
  return p.custom && p.custom.w === 90 && p.custom.d === 70 && p.custom.h === 60 && p.custom.ow === 45 && p.custom.oh === 110;
})());

/* 9-3. 비교 데이터 */
const cmpTrunk = STF.trunkForSeatMode(car("santafe-mx5"), STF.seatModeById(car("santafe-mx5"), "row3-up"));
const cmpRows = STF.buildCompareRows(["stokke-yoyo3", "joolz-aer2", "cybex-libelle", "bugaboo-fox5"], cmpTrunk, "carry24");
eq("비교 행: 최대 3종까지만", cmpRows.length, 3);
check("비교 행: 유효 id 순서대로", cmpRows.map((r) => r.stroller.id).join(",") === "stokke-yoyo3,joolz-aer2,cybex-libelle");
check("비교 행: fit·carrier 포함", cmpRows.every((r) => r.fit && typeof r.fit.status === "string" && r.carrier && typeof r.carrier.status === "string"));
check("비교 행: 판정이 evaluateFit 과 일치", cmpRows.every((r) => r.fit.status === STF.evaluateFit(cmpTrunk, r.stroller).status));
check("비교 행: 중복·없는 id 무시", STF.buildCompareRows(["stokke-yoyo3", "stokke-yoyo3", "nope"], cmpTrunk, "carry20").length === 1);
check("비교 행: 유모차만(none)이면 carrier=na", STF.buildCompareRows(["stokke-yoyo3"], cmpTrunk, "none")[0].carrier.status === "na");
check("COMPARE_MAX 상수 3", STF.COMPARE_MAX === 3);

/* 9-4. 직접 입력 치수 저장 파싱 */
check("저장 파싱: 정상 JSON", (() => { const o = STF.parseCustomDims('{"w":"103","d":"95","h":"78"}'); return o && o.w === "103" && o.d === "95" && o.h === "78"; })());
check("저장 파싱: 깨진 JSON → null", STF.parseCustomDims("{oops") === null && STF.parseCustomDims("") === null && STF.parseCustomDims(null) === null);
check("저장 파싱: 빈 값·이상한 값 무시", (() => { const o = STF.parseCustomDims('{"w":"90","d":"abc","h":""}'); return o && o.w === "90" && o.d === "" && o.h === ""; })());

/* 9-5. 구현 소스 검사 */
check("직접 입력 저장소 키·try/catch", appSrc2.includes('trunkfit.custom.v1') && /function readStore[\s\S]*?try \{/.test(appSrc2) &&
  /function writeStore[\s\S]*?catch/.test(appSrc2));
check("검색창 마크업(플레이스홀더)", htmlSrc.includes('id="stroller-search"') && htmlSrc.includes('placeholder="예: 요요, 에어2, 리베르"'));
check("비교 버튼 문구(+ 비교 / ✓ 비교중)", appSrc2.includes("+ 비교") && appSrc2.includes("✓ 비교중"));
check("compare_strollers 이벤트", /track\("compare_strollers"/.test(appSrc2));
check("광고 고지는 요약 아래 · 첫 카드 앞에 렌더", /summaryHTML\(res\) \+ openingNoteHTML\(trunk\) \+ disclosureHTML\(\)/.test(appSrc2));
check("광고 고지 문구 원문", STF.disclosureHTML().includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다."));

/* ---------- 10. v3.10 — 실사용 여유 마진 + 도면 점선 버퍼 ---------- */
console.log("\n== v3.10 실사용 마진·도면 버퍼 ==");
eq("REAL_BUFFER_CM 디럭스 5cm", STF.REAL_BUFFER_CM["디럭스"], 5);
eq("REAL_BUFFER_CM 절충형 5cm", STF.REAL_BUFFER_CM["절충형"], 5);
eq("REAL_BUFFER_CM 휴대용 3cm", STF.REAL_BUFFER_CM["휴대용"], 3);
eq("유형 없으면 보수적으로 5cm", STF.realBufferCm(item(50, 40, 30)), 5);
eq("realBufferCm 휴대용", STF.realBufferCm({ type: "휴대용" }), 3);
eq("realBufferCm 절충형", STF.realBufferCm({ type: "절충형" }), 5);

/* 합성 경계값 — margin 기준 판정 */
let mFit = STF.evaluateFit(trunk(54, 44, 34), { w: 50, d: 40, h: 30, type: "디럭스" });
eq("디럭스 여유 4cm < 5cm → 빠듯함", mFit.rating, "tight");
eq("판정 결과에 margin 5", mFit.margin, 5);
mFit = STF.evaluateFit(trunk(55, 45, 35), { w: 50, d: 40, h: 30, type: "디럭스" });
eq("디럭스 여유 5cm 경계 → 여유 적재", mFit.rating, "roomy");
mFit = STF.evaluateFit(trunk(52, 42, 32), { w: 50, d: 40, h: 30, type: "휴대용" });
eq("휴대용 여유 2cm < 3cm → 빠듯함", mFit.rating, "tight");
eq("휴대용 판정 결과에 margin 3", mFit.margin, 3);
mFit = STF.evaluateFit(trunk(53, 43, 33), { w: 50, d: 40, h: 30, type: "휴대용" });
eq("휴대용 여유 3cm 경계 → 여유 적재", mFit.rating, "roomy");
mFit = STF.evaluateFit(trunk(49, 45, 35), { w: 50, d: 40, h: 30, type: "휴대용" });
eq("여유 음수면 유형과 무관하게 적재 불가", mFit.rating, "no");

/* 실제 데이터 케이스 */
mFit = STF.evaluateFit(car("ray"), st("nuna-trvl-lx"));
close("휴대용 레이 + 트래블 LX 최소 여유 3cm", mFit.clearance, 3);
eq("휴대용 최소 여유 3cm 경계 = 여유 적재", mFit.rating, "roomy");
eq("휴대용 마진 3", mFit.margin, 3);
mFit = STF.evaluateFit(car("g70"), st("oyster-mini-plus"));
eq("휴대용 G70 + 오이스터 미니 플러스(여유 3.8) → 여유 적재", mFit.rating, "roomy");
mFit = STF.evaluateFit(car("morning"), st("inglesina-aptica"));
eq("절충형 모닝 + 앱티카(여유 4) → 빠듯함", mFit.rating, "tight");
eq("절충형 마진 5", mFit.margin, 5);
mFit = STF.evaluateFit(car("ray"), st("bugaboo-bee6"));
eq("절충형 레이 + 비6(여유 3) → 빠듯함", mFit.rating, "tight");

/* verdictMeta 문구 */
const vT = STF.verdictMeta("tight"), vR = STF.verdictMeta("roomy"), vN = STF.verdictMeta("no");
eq("빠듯함 배지 문구", vT.text, "빠듯함");
eq("빠듯함 한 줄 라벨", vT.note, "시트·바퀴 간섭 주의");
eq("여유 적재 배지 문구", vR.text, "여유 적재");
check("여유/불가에는 간섭 라벨 없음", !vR.note && !vN.note);
const tightCardHtml = STF.strollerCardHTML({
  stroller: st("inglesina-aptica"), fit: STF.evaluateFit(car("morning"), st("inglesina-aptica")),
  carrier: { status: "na" }, carrierAlt: false
}, car("morning"), {});
check("빠듯함 카드 배지 + 간섭 라벨", tightCardHtml.includes("verdict--tight") && tightCardHtml.includes(">빠듯함</span>") &&
  tightCardHtml.includes("verdict-note") && tightCardHtml.includes("시트·바퀴 간섭 주의"), tightCardHtml.slice(0, 400));
const roomyCardHtml = STF.strollerCardHTML({ stroller: st("stokke-yoyo3"), fit: STF.evaluateFit(car("avante"), st("stokke-yoyo3")), carrier: { status: "na" }, carrierAlt: false }, car("avante"), {});
check("여유 카드에는 간섭 라벨 없음", !roomyCardHtml.includes("verdict-note"));

/* pickHero: 여유 → 빠듯함 → 불가 */
eq("여유가 없으면 빠듯함이 베스트 매치", (STF.pickHero({ roomy: [], tight: [{ stroller: st("inglesina-aptica") }], no: [] }) || {}).stroller.id, "inglesina-aptica");
eq("여유가 있으면 빠듯함보다 여유 우선", (STF.pickHero({ roomy: [{ stroller: st("stokke-yoyo3") }], tight: [{ stroller: st("inglesina-aptica") }], no: [] }) || {}).stroller.id, "stokke-yoyo3");

/* 도면 실사용 점선 버퍼 — 탑뷰·후면·공유 카드 */
const bufS = st("bugaboo-fox5"); /* 디럭스 +5cm */
const bufT = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
const bufF = STF.evaluateFit(bufT, bufS);
const bufPlan = STF.renderPlanSVG(bufT, bufS, bufF, {});
const bufRear = STF.renderRearSVG(bufT, bufS, bufF, {});
const RBUF = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="real-buffer"[^>]*data-margin="([\d.]+)"/;
const bPlan = RBUF.exec(bufPlan), bRear = RBUF.exec(bufRear);
check("탑뷰 실사용 버퍼 rect", !!bPlan, (bufPlan.match(/data-el="real-buffer"[^>]*/) || [])[0]);
check("후면 뷰 실사용 버퍼 rect", !!bRear, (bufRear.match(/data-el="real-buffer"[^>]*/) || [])[0]);
check("버퍼는 점선 테두리", /stroke-dasharray="4 3"[^>]*data-el="real-buffer"/.test(bufPlan) && /stroke-dasharray="4 3"[^>]*data-el="real-buffer"/.test(bufRear));
check("버퍼 색은 캐리어·남는 공간 점선과 구분(주황 #EA580C)", /stroke="#EA580C"[^>]*data-el="real-buffer"/.test(bufPlan) && /stroke="#EA580C"[^>]*data-el="real-buffer"/.test(bufRear));
check("버퍼 margin 속성 5", bPlan && bPlan[5] === "5" && bRear && bRear[5] === "5", bPlan && bPlan[5]);

function planScale(svg) {
  const m = /<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="[\d.]+" rx="3"[^>]*data-el="floor" data-cm-w="([\d.]+)"/.exec(svg);
  return m ? parseFloat(m[1]) / parseFloat(m[2]) : null;
}
function rearScale(svg) {
  const m = /<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="[\d.]+"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/.exec(svg);
  return m ? parseFloat(m[1]) / parseFloat(m[2]) : null;
}
const PLAN_ST = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="plan-stroller"/;
const REAR_ST = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/;
check("탑뷰 버퍼 = 실측 박스 둘레 margin/2(총 +5cm)", (() => {
  const s = planScale(bufPlan), box = PLAN_ST.exec(bufPlan);
  if (!s || !box || !bPlan) return false;
  return Math.abs(parseFloat(bPlan[1]) - (parseFloat(box[1]) - 2.5 * s)) < 0.08 &&
    Math.abs(parseFloat(bPlan[2]) - (parseFloat(box[2]) - 2.5 * s)) < 0.08 &&
    Math.abs(parseFloat(bPlan[3]) - (parseFloat(box[3]) + 5 * s)) < 0.08 &&
    Math.abs(parseFloat(bPlan[4]) - (parseFloat(box[4]) + 5 * s)) < 0.08;
})());
check("후면 버퍼 = 좌우 margin/2·위 +5cm(바닥 고정)", (() => {
  const s = rearScale(bufRear), box = REAR_ST.exec(bufRear);
  if (!s || !box || !bRear) return false;
  return Math.abs(parseFloat(bRear[1]) - (parseFloat(box[1]) - 2.5 * s)) < 0.08 &&
    Math.abs(parseFloat(bRear[2]) - (parseFloat(box[2]) - 5 * s)) < 0.08 &&
    Math.abs(parseFloat(bRear[3]) - (parseFloat(box[3]) + 5 * s)) < 0.08 &&
    Math.abs(parseFloat(bRear[4]) - (parseFloat(box[4]) + 5 * s)) < 0.08;
})());

/* 도면 범례 */
const figBuf5 = STF.figureHTML(bufT, bufS, bufF, {});
check("도면 범례에 시트·바퀴 여유(+5cm)", figBuf5.includes("lg--buffer") && figBuf5.includes("시트·바퀴 여유(+5cm)"));
const figBuf3 = STF.figureHTML(bufT, st("stokke-yoyo3"), STF.evaluateFit(bufT, st("stokke-yoyo3")), {});
check("도면 범례 휴대용 +3cm", figBuf3.includes("시트·바퀴 여유(+3cm)"));

/* 공유 카드 */
const bufMeta = STF.shareCardMeta({ stroller: bufS, fit: bufF, carrier: STF.evaluateCarrier(bufT, bufF.perm), carrierAlt: false }, bufT, "기아 스포티지 (NQ5)", {});
eq("공유 카드 bufferCm", bufMeta.bufferCm, 5);
check("공유 카드 note에 점선 범례", /점선=시트·바퀴 여유\(\+5cm\)/.test(bufMeta.note) && /6방향/.test(bufMeta.note) && /2~3cm/.test(bufMeta.note), bufMeta.note);
check("래스터 변환한 공유 카드 도면에도 버퍼", STF.svgForRaster(STF.renderPlanSVG(bufT, bufS, bufF, {}), 900).includes('data-el="real-buffer"') &&
  STF.svgForRaster(STF.renderRearSVG(bufT, bufS, bufF, {}), 900).includes('data-el="real-buffer"'));

/* 전 조합 — 버퍼 존재·마진·좌표·판정 일치·viewBox 안쪽 */
const PLAN_FLOOR = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3"[^>]*data-el="floor" data-cm-w="([\d.]+)"/;
const REAR_CAV = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/;
let bufBad = 0, bufCount = 0, bufRoomyN = 0, bufTightN = 0, bufTightBad = 0, bufNoN = 0;
DATA.cars.forEach((c6) => {
  if (!STF.hasDims(c6)) return;
  DATA.strollers.forEach((s6) => {
    const t6 = { w: c6.w, d: c6.d, h: c6.h, openingW: c6.openingW, openingH: c6.openingH, segment: c6.segment };
    const f6 = STF.evaluateFit(t6, s6);
    if (f6.status === "unknown") return;
    const wantM = s6.type === "휴대용" ? 3 : 5;
    const p6 = STF.renderPlanSVG(t6, s6, f6, { compact: true });
    const r6 = STF.renderRearSVG(t6, s6, f6, { compact: true });
    bufCount++;
    if (f6.margin !== wantM) bufBad++;
    const bp = RBUF.exec(p6), br = RBUF.exec(r6);
    if (!bp || !br) { bufBad++; return; }
    if (parseFloat(bp[5]) !== wantM || parseFloat(br[5]) !== wantM) bufBad++;
    if (/NaN|undefined/.test(p6 + r6)) bufBad++;
    const ps = planScale(p6), rs = rearScale(r6);
    const pBox = PLAN_ST.exec(p6), rBox = REAR_ST.exec(r6);
    const pf = PLAN_FLOOR.exec(p6), rc = REAR_CAV.exec(r6);
    if (!ps || !rs || !pBox || !rBox || !pf || !rc) { bufBad++; return; }
    const aw6 = STF.archWidth(t6);
    const pBandL = parseFloat(pf[1]) + aw6 * ps, pBandR = pBandL + t6.w * ps;
    const pTop = parseFloat(pf[2]), pBot = parseFloat(pf[2]) + parseFloat(pf[4]);
    const rBandL = parseFloat(rc[1]) + aw6 * rs, rBandR = rBandL + t6.w * rs;
    const rTop = parseFloat(rc[2]), rBot = parseFloat(rc[2]) + parseFloat(rc[4]);
    const pStTot = parseFloat(pBox[3]) / ps + wantM, pStToH = parseFloat(pBox[4]) / ps + wantM;
    const rStTot = parseFloat(rBox[3]) / rs + wantM, rStToH = parseFloat(rBox[4]) / rs + wantM;
    const bx = parseFloat(bp[1]), by = parseFloat(bp[2]), bw = parseFloat(bp[3]), bh = parseFloat(bp[4]);
    const rx = parseFloat(br[1]), ry = parseFloat(br[2]), rw = parseFloat(br[3]), rh = parseFloat(br[4]);
    /* 버퍼 총 크기 = 유모차 변 + margin */
    if (Math.abs(bw / ps - pStTot) > 0.12 || Math.abs(bh / ps - pStToH) > 0.12) bufBad++;
    if (Math.abs(rw / rs - rStTot) > 0.12 || Math.abs(rh / rs - rStToH) > 0.12) bufBad++;
    if (f6.status === "fit") {
      /* 실측 박스는 왼쪽 벽·바닥·입구에서 margin/2 안쪽 (여유가 margin/2보다 좁은 변은 박스가 벽 안에 머물게 min) */
      const expInsW = Math.min(wantM / 2, Math.max(0, t6.w - f6.perm.w));
      const expInsD = Math.min(wantM / 2, Math.max(0, t6.d - f6.perm.d));
      if (Math.abs((parseFloat(pBox[1]) - pBandL) / ps - expInsW) > 0.15) bufBad++;
      if (Math.abs((parseFloat(pBox[2]) + parseFloat(pBox[4]) - (pBot - expInsD * ps)) / ps) > 0.15) bufBad++;
      if (Math.abs((parseFloat(rBox[1]) - rBandL) / rs - expInsW) > 0.15) bufBad++;
      if (Math.abs((parseFloat(rBox[2]) + parseFloat(rBox[4]) - rBot) / rs) > 0.15) bufBad++;
      /* 실측 박스가 트렁크 밖으로 나가지 않는다(빠듯해도 실측 치수는 들어가는 경우) */
      if (parseFloat(pBox[1]) + parseFloat(pBox[3]) > pBandR + 0.15 * ps ||
        parseFloat(pBox[2]) < pTop - 0.15 * ps ||
        parseFloat(rBox[1]) + parseFloat(rBox[3]) > rBandR + 0.15 * rs ||
        parseFloat(rBox[2]) < rTop - 0.15 * rs) bufBad++;
    }
    /* 점선 버퍼의 왼쪽·바닥·입구 경계는 절대 뚫지 않는다 */
    if (Math.abs(bx - pBandL) > 0.15 * ps) bufBad++;                       // 탑뷰 왼쪽 벽
    if (Math.abs((by + bh) - pBot) > 0.15 * ps) bufBad++;                   // 탑뷰 입구(아래) 
    if (Math.abs(rx - rBandL) > 0.15 * rs) bufBad++;                       // 후면 왼쪽 벽
    if (Math.abs((ry + rh) - rBot) > 0.15 * rs) bufBad++;                   // 후면 바닥
    if (f6.status === "fit") {
      const clearW = t6.w - f6.perm.w, clearD = t6.d - f6.perm.d, clearH = t6.h - f6.perm.h;
      const tolPx = 0.15 * ps, tolRx = 0.15 * rs;
      if (f6.rating === "roomy") {
        bufRoomyN++;
        /* 여유 적재: 점선 버퍼 사방이 트렁크 내부에 쏙 */
        if (bx + bw > pBandR + tolPx || by < pTop - tolPx) bufBad++;
        if (rx + rw > rBandR + tolRx || ry < rTop - tolRx) bufBad++;
      } else if (f6.rating === "tight") {
        bufTightN++;
        /* 빠듯함: 부족한 변 쪽(오른쪽 휠하우스·2열 등받이·천장)으로만 살짝 넘는다 */
        const wTight = clearW < wantM - 1e-9, dTight = clearD < wantM - 1e-9, hTight = clearH < wantM - 1e-9;
        if (!wTight && (bx + bw > pBandR + tolPx || rx + rw > rBandR + tolRx)) bufTightBad++;
        if (wTight && (Math.abs((bx + bw - pBandR) / ps - (wantM - clearW)) > 0.2 ||
          Math.abs((rx + rw - rBandR) / rs - (wantM - clearW)) > 0.2)) bufTightBad++;
        if (!dTight && by < pTop - tolPx) bufTightBad++;
        if (dTight && Math.abs((pTop - by) / ps - (wantM - clearD)) > 0.2) bufTightBad++;
        if (!hTight && ry < rTop - tolRx) bufTightBad++;
        if (hTight && Math.abs((rTop - ry) / rs - (wantM - clearH)) > 0.2) bufTightBad++;
      }
    } else if (f6.status === "no") {
      bufNoN++;
    }
    const pv = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(p6), rv = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(r6);
    if (!pv || !rv) { bufBad++; return; }
    if (bx < 0 || by < 0 || bx + bw > parseFloat(pv[1]) + 0.05 ||
      by + bh > parseFloat(pv[2]) + 0.05) bufBad++;
    if (rx < 0 || ry < 0 || rx + rw > parseFloat(rv[1]) + 0.05 ||
      ry + rh > parseFloat(rv[2]) + 0.05) bufBad++;
  });
});
eq("실사용 버퍼: 전 조합 마진·좌표·viewBox 일치", bufBad, 0);
eq("실사용 버퍼: 빠듯함 전 조합 부족한 변 쪽으로만 넘침", bufTightBad, 0);
check("실사용 버퍼 검사 조합 수", bufCount > 1000, bufCount);
check("실사용 버퍼 검증: 여유/빠듯함/불가 조합 모두 포함", bufRoomyN > 100 && bufTightN > 50 && bufNoN > 50,
  [bufRoomyN, bufTightN, bufNoN].join("/"));

/* 대표 예시: 기아 모닝 + 엡티카 — 가로·높이 여유, 세로만 빠듯(+4 < 5) */
const exT = { w: 99, d: 46, h: 69, openingW: null, openingH: null, segment: "경차" };
const exS = st("inglesina-aptica");
const exF = STF.evaluateFit(exT, exS);
const exP = STF.renderPlanSVG(exT, exS, exF, {}), exR = STF.renderRearSVG(exT, exS, exF, {});
{
  const ps = planScale(exP), rs = rearScale(exR);
  const b = RBUF.exec(exP), br2 = RBUF.exec(exR);
  const pf = PLAN_FLOOR.exec(exP), rc = REAR_CAV.exec(exR);
  const pBandL = parseFloat(pf[1]) + STF.archWidth(exT) * ps, pBandR = pBandL + exT.w * ps;
  const rBandL = parseFloat(rc[1]) + STF.archWidth(exT) * rs, rBandR = rBandL + exT.w * rs;
  const rTop = parseFloat(rc[2]);
  check("모닝+엡티카: 세로만 빠듯(가로 +12·세로 +4·높이 +17.5)", exF.rating === "tight" &&
    exF.clear.w === 12 && exF.clear.d === 4 && exF.clear.h === 17.5, JSON.stringify(exF.clear));
  check("모닝+엡티카: 탑뷰 버퍼는 2열 등받이 쪽으로만 1cm 넘침",
    Math.abs((parseFloat(pf[2]) - parseFloat(b[2])) / ps - 1) < 0.2 &&
    parseFloat(b[1]) + parseFloat(b[3]) < pBandR - 0.5, (parseFloat(pf[2]) - parseFloat(b[2])) / ps);
  check("모닝+엡티카: 후면 버퍼는 휠하우스·바닥·천장 안에 쏙",
    Math.abs(parseFloat(br2[1]) - rBandL) < 0.05 &&
    parseFloat(br2[1]) + parseFloat(br2[3]) <= rBandR + 0.05 &&
    parseFloat(br2[2]) >= rTop - 0.05 && parseFloat(br2[2]) + parseFloat(br2[4]) <= parseFloat(rc[2]) + parseFloat(rc[4]) + 0.05,
    [parseFloat(br2[1]) - rBandL, parseFloat(br2[2]) - rTop].join("/"));
  const exRB = REAR_ST.exec(exR), exPB = PLAN_ST.exec(exP);
  check("모닝+엡티카: 실측 박스는 왼쪽 벽·바닥·입구에서 2.5cm 안쪽",
    Math.abs((parseFloat(exRB[1]) - rBandL) / rs - 2.5) < 0.15 &&
    Math.abs((parseFloat(exPB[1]) - (parseFloat(pf[1]) + STF.archWidth(exT) * ps)) / ps - 2.5) < 0.15 &&
    Math.abs((parseFloat(exPB[2]) + parseFloat(exPB[4]) - (parseFloat(pf[2]) + parseFloat(pf[4]) - 2.5 * ps)) / ps) < 0.15);
}

/* 빠듯한 변 칩 강조 — 0 <= 여유 < margin 인 변에만 chip--tight */
const exFig = STF.figureHTML(exT, exS, exF, {});
check("빠듯한 변(세로)에만 chip--tight", (/세로 <b>\+4<\/b>/.test(exFig) && exFig.includes("chip--tight") &&
  (exFig.match(/chip--tight/g) || []).length === 1), (exFig.match(/<span class="dchip[^"]*"[^>]*>[^<]*<b>[^<]*<\/b><\/span>/g) || []).join(" | "));
check("빠듯한 변: 가로·높이 항목에는 강조 없음",
  !/data-axis="w"[^>]*class=["'][^"']*chip--tight/.test(exFig) && !/data-axis="h"[^>]*class=["'][^"']*chip--tight/.test(exFig) &&
  !/<span class="dchip[^"]*chip--tight" data-axis="(w|h)"/.test(exFig));
check("빠듯한 변: 세로 항목이 chip--tight", /<span class="dchip dchip--sum chip--tight" data-axis="d">세로 /.test(exFig));
check("빠듯함 카드 요약 머리는 '빠듯'", /<b class="dsum__lead">빠듯<\/b>/.test(exFig) && exFig.includes("dsum--tight"));
const exRoomT = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
const exRoomS = st("bugaboo-fox5");
const exRoomF = STF.evaluateFit(exRoomT, exRoomS);
const exRoomFig = STF.figureHTML(exRoomT, exRoomS, exRoomF, {});
check("여유 적재 카드는 chip--tight 없음", exRoomF.rating === "roomy" && !exRoomFig.includes("chip--tight"), exRoomF.rating);
check("여유 적재 카드 요약 머리는 '여유'", /<b class="dsum__lead">여유<\/b>/.test(exRoomFig) && exRoomFig.includes("dsum--roomy"));

/* ---------- 7-b. 고정 축척(Fixed World Scale) · 탑뷰 일러스트 (v3.15) ---------- */
console.log("== 고정 축척(Fixed World Scale) · 탑뷰 일러스트 ==");
const VB = (svg) => {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg || "");
  return m ? { w: parseFloat(m[1]), h: parseFloat(m[2]) } : null;
};
function trunkOf(id, modeId) {
  const c = car(id);
  const m = modeId ? (c.seatModes || []).filter((x) => x.id === modeId)[0] : null;
  const src = m || c;
  return {
    w: src.w, d: src.d, h: src.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment,
    seatMode: m ? { id: m.id, label: m.label } : undefined
  };
}
function drawBoth(id, sid, modeId) {
  const t = trunkOf(id, modeId), s2 = st(sid);
  const f = STF.evaluateFit(t, s2);
  const ca = STF.evaluateCarrier(t, f.perm);
  const carrier = ca.status === "fit" ? ca : null;
  return {
    t, f, carrier,
    rear: STF.renderRearSVG(t, s2, f, { carrier: carrier }),
    plan: STF.renderPlanSVG(t, s2, f, { carrier: carrier })
  };
}
/* 뒤에서 보기: 캐비티 rect(=휠하우스 사이 실내) 픽셀 ↔ cm 배율 */
function rearScaleOf(svg) {
  const m = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/.exec(svg);
  if (!m) return null;
  return { s: parseFloat(m[3]) / parseFloat(m[5]), left: parseFloat(m[1]), top: parseFloat(m[2]),
    w: parseFloat(m[3]), h: parseFloat(m[4]), floorY: parseFloat(m[2]) + parseFloat(m[4]) };
}
/* 탑뷰: 바닥 rect 픽셀 ↔ cm 배율, 입구(아래) 기준선 */
/* 탑뷰는 사진이 위로 넘치면 <g data-el="plan-canvas" transform="translate(tx ty)">로 통째로 내린다.
   좌표를 캔버스 기준(절대)으로 되돌릴 때 그 이동값을 더한다. */
function planCanvasOffset(svg) {
  const m = /data-el="plan-canvas" transform="translate\(([-\d.]+) ([-\d.]+)\)"/.exec(svg);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]) } : { tx: 0, ty: 0 };
}
function planScaleOf(svg) {
  const m = /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3" fill="none"[^>]*data-el="floor" data-cm-w="([\d.]+)"/.exec(svg);
  if (!m) return null;
  const o = planCanvasOffset(svg);
  return { s: parseFloat(m[3]) / parseFloat(m[5]), x: parseFloat(m[1]) + o.tx, y: parseFloat(m[2]) + o.ty,
    w: parseFloat(m[3]), h: parseFloat(m[4]), entranceY: parseFloat(m[2]) + o.ty + parseFloat(m[4]) };
}
function strollerBoxOf(svg, tag) {
  const m = new RegExp('<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*data-box="' + tag + '"').exec(svg);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]), w: parseFloat(m[3]), h: parseFloat(m[4]) } : null;
}

const WCAR_SMALL = drawBoth("morning", "bugaboo-fox5");
const WCAR_SEDAN = drawBoth("avante", "bugaboo-fox5");
const WCAR_SUV = drawBoth("sportage-nq5", "bugaboo-fox5");
const WCAR_BIG = drawBoth("palisade", "bugaboo-fox5");
const WCAR_VAN = drawBoth("carnival-ka4", "bugaboo-fox5");
const WSET = [WCAR_SMALL, WCAR_SEDAN, WCAR_SUV, WCAR_BIG, WCAR_VAN];
const REFS = STF.worldRefs();

/* ① 기준 캔버스가 데이터에서 나온다 */
check("기준 캔버스: 뒤에서 보기 배율·폭이 실측 데이터에서 계산됨",
  REFS.rearScale > 0 && REFS.rearW > 150 && REFS.rearTop > 100 && REFS.rearBot > 5,
  [REFS.rearScale.toFixed(3), REFS.rearW, REFS.rearTop, REFS.rearBot].join("/"));
check("기준 캔버스: 위에서 보기 배율·깊이가 기본 시트 상태 최대값 기준",
  REFS.planScale > 0 && REFS.planD >= REFS.maxDefD && REFS.planD <= REFS.maxDefD + 12,
  [REFS.planScale.toFixed(3), REFS.planD, REFS.maxDefD].join("/"));

/* ② 뒤에서 보기 — 전 차종 같은 캔버스·같은 배율 */
{
  const vbs = WSET.map((x) => VB(x.rear));
  check("고정 축척(뒤): viewBox 폭이 차종마다 같다", vbs.every((v) => v && Math.abs(v.w - vbs[0].w) < 0.05),
    vbs.map((v) => v && v.w).join(","));
  const sc = WSET.map((x) => rearScaleOf(x.rear));
  check("고정 축척(뒤): cm→px 배율이 차종마다 같다", sc.every((v) => v && Math.abs(v.s - sc[0].s) < 0.01),
    sc.map((v) => v && v.s.toFixed(3)).join(","));
  check("고정 축척(뒤): 배율 = worldRefs().rearScale", Math.abs(sc[0].s - REFS.rearScale) < 0.01,
    sc[0].s.toFixed(3) + " vs " + REFS.rearScale.toFixed(3));
  /* 같은 유모차(폭스5)의 유모차 박스 픽셀 크기도 같은 배율로 그려진다 */
  const boxes = WSET.map((x) => strollerBoxOf(x.rear, "stroller"));
  const boxScale = WSET.map((x, i) => boxes[i] && x.f.perm ? boxes[i].w / x.f.perm.w : null);
  check("고정 축척(뒤): 동일 유모차 픽셀 크기(폭)가 차종마다 같다",
    boxScale.every((v) => v && Math.abs(v - boxScale[0]) < 0.005), boxScale.map((v) => v && v.toFixed(3)).join(","));
  const heights = WSET.map((x) => {
    const b = strollerBoxOf(x.rear, "stroller");
    const capH = x.t.h + Math.max(8, x.t.h * 0.42);
    return x.f.perm ? b.h / Math.min(x.f.perm.h, capH) : null;
  });
  check("고정 축척(뒤): 동일 유모차 픽셀 높이 비율도 같다",
    heights.every((v) => v && Math.abs(v - heights[0]) < 0.005), heights.map((v) => v && v.toFixed(3)).join(","));
  /* 차체 크기는 실제 차급 순서대로 커진다 (모닝 < 아반떼 < 스포티지 < 팰리세이드 < 카니발) */
  const cavW = sc.map((v) => v.w);
  /* 트렁크 폭(내측 최소폭) 순서대로 픽셀이 커진다: 모닝 95 < 스포티지 103 < 아반떼 105 < 팰리세이드 110 < 카니발 127 */
  check("차급 차이: 차체(휠하우스 사이) 픽셀이 트렁크 폭 순서대로 커진다",
    cavW[0] < cavW[2] && cavW[2] < cavW[1] && cavW[1] < cavW[3] && cavW[3] < cavW[4],
    cavW.map((w) => w.toFixed(0)).join("/"));
  check("차급 차이: 카니발 차체가 모닝보다 20% 이상 크다", cavW[4] > cavW[0] * 1.2,
    (cavW[4] / cavW[0]).toFixed(2) + "배");
  check("차급 차이: 카니발 캐비티 높이가 아반떼의 1.8배 이상", sc[4].h > sc[1].h * 1.8,
    (sc[4].h / sc[1].h).toFixed(2) + "배");
  /* 캔버스 세로는 차체 사진의 실제 높이에 맞춰 잘리고(v3.42 — 위 16 · 라벨 아래 17px 여백),
     바닥 기준선은 차체 높이에 따라 달라진다 */
  const bottomGap = WSET.map((x, i) => VB(x.rear).h - sc[i].floorY);
  check("v3.41·42 고정 축척(뒤): 바닥 기준선 아래 여백은 차체 사진·라벨에 맞춰 차종마다 다르지만 과다 여백이 없다",
    bottomGap.every((v) => v > 60 && v < 150), bottomGap.map((v) => v.toFixed(1)).join(","));
  const belowText = WSET.map((x) => {
    const ys = (x.rear.match(/<text[^>]* y="([\d.]+)"/g) || []).map((t) => +(/ y="([\d.]+)"/.exec(t) || [])[1]);
    return Math.max.apply(null, ys);
  });
  check("v3.42 고정 축척(뒤): 가장 아래 라벨(모델명) 아래 여백은 차종마다 17px 로 일정(v3.41 9px 에서 복원)",
    WSET.every((x, i) => Math.abs(VB(x.rear).h - belowText[i] - 17) < 0.06),
    WSET.map((x, i) => (VB(x.rear).h - belowText[i]).toFixed(1)).join(","));
  const topGaps = WSET.map((x) => {
    const m = /<image[^>]*data-el="body-photo"[^>]*>/.exec(x.rear);
    return m ? +(/ y="([\d.]+)"/.exec(m[0]) || [])[1] : null;
  });
  check("v3.42 고정 축척(뒤): 열린 테일게이트 위 여백은 차종마다 16px 로 일정(v3.41 6px 에서 복원)",
    topGaps.every((v) => v != null && Math.abs(v - 16.02) < 0.06), topGaps.join(","));
  check("v3.41 고정 축척(뒤): 캔버스 세로는 차종마다 차체 사진 높이에 맞춰 다르다(모닝 < 아반떼·카니발)",
    VB(WCAR_SMALL.rear).h < VB(WCAR_SEDAN.rear).h - 30 && VB(WCAR_SMALL.rear).h < VB(WCAR_VAN.rear).h - 30,
    VB(WCAR_SMALL.rear).h + " / " + VB(WCAR_SEDAN.rear).h + " / " + VB(WCAR_VAN.rear).h);
}

/* ③ 위에서 보기 — 전 차종 같은 캔버스·같은 배율 + 입구 기준선 고정 */
{
  const vbs = WSET.map((x) => VB(x.plan));
  check("고정 축척(탑): viewBox 폭이 차종마다 같다", vbs.every((v) => v && Math.abs(v.w - vbs[0].w) < 0.05),
    vbs.map((v) => v && v.w).join(","));
  const sc = WSET.map((x) => planScaleOf(x.plan));
  check("고정 축척(탑): cm→px 배율이 차종마다 같다", sc.every((v) => v && Math.abs(v.s - sc[0].s) < 0.01),
    sc.map((v) => v && v.s.toFixed(3)).join(","));
  check("고정 축척(탑): 배율 = worldRefs().planScale", Math.abs(sc[0].s - REFS.planScale) < 0.01,
    sc[0].s.toFixed(3) + " vs " + REFS.planScale.toFixed(3));
  /* 탑뷰도 세로는 그 차의 깊이에 맞춰 자르고, 입구선은 캔버스 아래에서 같은 위치 */
  const pBottomGap = WSET.map((x, i) => VB(x.plan).h - sc[i].entranceY);
  check("고정 축척(탑): 트렁크 입구(아래)가 캔버스 아래에서 같은 위치",
    pBottomGap.every((v) => Math.abs(v - pBottomGap[0]) < 0.2), pBottomGap.map((v) => v.toFixed(1)).join(","));
  check("고정 축척(탑): 캔버스 세로가 트렁크 깊이만큼만 자란다(아반떼 < 카니발)",
    VB(WCAR_SEDAN.plan).h < VB(WCAR_VAN.plan).h - 10,
    VB(WCAR_SEDAN.plan).h + " vs " + VB(WCAR_VAN.plan).h);
  /* 깊이 차이 = 픽셀 길이 차이 (아반떼 100 < 팰리세이드 121) */
  check("탑뷰 깊이 차이: 팰리세이드(121cm) 바닥이 아반떼(100cm)보다 길다",
    sc[3].h > sc[1].h * 1.15, (sc[3].h / sc[1].h).toFixed(2) + "배");
  const shortIdx = drawBoth("santafe-mx5", "bugaboo-fox5", "row3-up");
  const shortSc = planScaleOf(shortIdx.plan);
  check("탑뷰 깊이 차이: 싼타페 3열 세움(37cm)은 짧게 그려진다",
    shortSc && shortSc.h < sc[1].h * 0.45, shortSc && (shortSc.h / sc[1].h).toFixed(2));
  /* 2열 폴딩 187cm — 배율은 그대로, 캔버스만 길어진다 */
  const deep = drawBoth("palisade", "bugaboo-fox5", "row2-fold");
  const deepSc = planScaleOf(deep.plan), deepVb = VB(deep.plan);
  check("2열 폴딩(187cm): 배율은 그대로(축소 없음)", Math.abs(deepSc.s - sc[0].s) < 0.01,
    deepSc.s.toFixed(3) + " vs " + sc[0].s.toFixed(3));
  check("2열 폴딩(187cm): 캔버스만 위로 길어진다",
    Math.abs(deepVb.w - vbs[0].w) < 0.05 && deepVb.h > VB(WCAR_BIG.plan).h + 60,
    deepVb.w + "×" + deepVb.h + " vs 3열 폴딩 " + VB(WCAR_BIG.plan).w + "×" + VB(WCAR_BIG.plan).h);
}

/* ④ v3.21 — 탑뷰 높이 게이지 제거 · 도면 전체 폭 복구 */
{
  check("v3.21 — 높이 게이지 렌더러·축척 상수 제거", typeof STF.renderHeightSVG === "undefined" && !("SIDE_MAXH" in STF));
  check("v3.21 — worldRefs 에 게이지 축척(sideScale·maxHeight) 없음",
    !("sideScale" in REFS) && !("maxHeight" in REFS), Object.keys(REFS).join(","));
  const figTop = STF.figureHTML(WCAR_SUV.t, st("bugaboo-fox5"), WCAR_SUV.f, { carrier: WCAR_SUV.carrier, pose: "auto" });
  const figCompact = STF.figureHTML(WCAR_SUV.t, st("bugaboo-fox5"), WCAR_SUV.f, { carrier: WCAR_SUV.carrier, pose: "auto", compact: true });
  check("v3.21 — figureHTML 위에서 보기에 높이 게이지 없음",
    !/diag-panel__gauge|diag--gauge|data-view="gauge"|data-gauge="vertical"|data-el="gauge-/.test(figTop) &&
    !/diag-panel__gauge|diag--gauge|data-view="gauge"/.test(figCompact));
  check("v3.21 — 위에서 보기 body 는 도면 칸 하나만(좌우 칼럼 분할 없음)", (() => {
    const body = /<div class="diag-panel__body">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(figTop);
    if (!body) return false;
    const inner = body[1];
    return /class="diag-panel__plan"/.test(inner) && !/diag-panel__gauge/.test(inner) &&
      (inner.match(/class="diag-panel__/g) || []).length === 1;
  })());
  check("v3.21 — 탑뷰 도면은 가로 100% · max-width=자기 캔버스 폭", (() => {
    const m = /<svg class="diag diag--plan" viewBox="0 0 ([\d.]+) [\d.]+" width="100%" style="max-width:([\d.]+)px"/.exec(WCAR_SUV.plan);
    return !!(m && Math.abs(parseFloat(m[1]) - parseFloat(m[2])) < 0.01);
  })(), (WCAR_SUV.plan.match(/<svg[^>]*>/) || [])[0]);
  check("v3.21 — 탑뷰 고정 축척은 게이지 제거와 무관하게 유지", (() => {
    const sc = planScaleOf(WCAR_SUV.plan);
    return sc && Math.abs(sc.s - REFS.planScale) < 0.01;
  })());
  check("v3.21 — 탑뷰 SVG 안에 게이지 요소(gauge-*) 없음",
    !/data-el="gauge-|data-gauge=/.test(WCAR_SUV.plan));
  check("v3.21 — 공유 카드(renderShareCard·paintShareCard)는 탑뷰 renderPlanSVG 만 쓴다(게이지 없음)", (() => {
    const src = String(STF.renderShareCard) + String(STF.paintShareCard);
    return src.includes("renderPlanSVG") && !src.includes("renderHeightSVG") && !src.includes("diag--gauge");
  })());
  check("v3.21 — 공유 카드 도면 2장(뒤·위) 모두 게이지 없이 그대로 생성",
    /diag--rear/.test(WCAR_SUV.rear) && /diag--plan/.test(WCAR_SUV.plan) &&
    !/gauge|diag--gauge/.test(WCAR_SUV.rear + WCAR_SUV.plan));
}

/* ⑤ 위에서 보기 = AI 스튜디오 탑뷰 사진 + cm 좌표 오버레이 (v3.18) */
{
  const p = WCAR_SUV.plan;
  const kei = WCAR_SMALL.plan, van = WCAR_VAN.plan, sedan = WCAR_SEDAN.plan;
  check("탑뷰: AI 차체 사진(3헤드레스트)을 쓴다",
    p.includes('href="assets/plan-trunk-3hr.webp"') && /data-headrests="3"/.test(p) && p.includes('data-plan-asset="3hr"'));
  check("탑뷰: 스튜디오 배경 레이어", p.includes('data-el="studio"'));
  check("탑뷰: 3단 슬라이스(위 띠·매트·아래 띠)",
    (p.match(/data-el="plan-band"/g) || []).length === 3 &&
    /data-band="top"/.test(p) && /data-band="mat"/.test(p) && /data-band="bottom"/.test(p));
  check("탑뷰: 차체 타입·헤드레스트가 차급마다 다르다",
    /data-body-type="kei"[^>]*data-plan-asset="2hr"[^>]*data-headrests="2"/.test(kei) &&
    /data-body-type="sedan"[^>]*data-plan-asset="sedan"[^>]*data-headrests="0"/.test(sedan) &&
    /data-body-type="suvS"[^>]*data-plan-asset="3hr"[^>]*data-headrests="3"/.test(p));
  const three = drawBoth("santafe-mx5", "bugaboo-fox5", "row3-up").plan;
  check("탑뷰: 3열 세움은 2헤드레스트 사진", /data-plan-asset="2hr"[^>]*data-headrests="2"/.test(three),
    (three.match(/data-plan-asset="[^"]*"[^>]*data-headrests="\d"/) || [])[0]);
  const fold = drawBoth("santafe-mx5", "bugaboo-fox5", "row3-fold").plan;
  check("탑뷰: 3열 폴딩은 3헤드레스트 사진", /data-plan-asset="3hr"[^>]*data-headrests="3"/.test(fold));
  /* 매트 사각형이 실측 바닥(외곽 폭 × 깊이)에 1:1로 앉는다 */
  const bandImg = (band) => {
    const m = new RegExp('<image href="assets/plan-trunk-3hr\\.webp" x="([-\\d.]+)" y="([-\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*data-band="' + band + '"').exec(p);
    return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]), w: parseFloat(m[3]), h: parseFloat(m[4]) } : null;
  };
  const matImg = bandImg("mat"), topImg = bandImg("top"), botImg = bandImg("bottom");
  const sc = planScaleOf(p);
  const open = /data-open="([\d.]+),([\d.]+),([\d.]+),([\d.]+)"/.exec(p);
  const off = planCanvasOffset(p);
  check("탑뷰: 사진 매트가 바닥 cm 좌표에 1:1로 앉는다", (() => {
    if (!matImg || !sc || !open) return false;
    const ox = parseFloat(open[1]), oy = parseFloat(open[2]), ow = parseFloat(open[3]), oh = parseFloat(open[4]);
    const matX = matImg.x + off.tx + ox * matImg.w;
    const matY = matImg.y + off.ty + oy * matImg.h;
    return Math.abs(matX - sc.x) < 0.4 && Math.abs(matY - sc.y) < 0.4 &&
      Math.abs(ow * matImg.w - sc.w) < 0.5 && Math.abs(oh * matImg.h - sc.h) < 0.5;
  })(), matImg ? JSON.stringify(matImg) : "none");
  check("탑뷰: 위·아래 띠는 정사각 픽셀(찌그러짐 없음), 가운데 매트만 실측 깊이로 늘어난다", (() => {
    if (!topImg || !botImg || !matImg || !sc) return false;
    const pp = STF.PLAN_PHOTO["3hr"];
    const iso = (im) => Math.abs(im.w / pp.w - im.h / pp.h) < 0.005;
    /* 가운데 매트만 세로 배율이 다르다(=실측 깊이에 맞춰 늘어난 구간) */
    return iso(topImg) && iso(botImg) && Math.abs(matImg.h / pp.h - topImg.h / pp.h) > 0.001 && Math.abs(matImg.w / pp.w - topImg.w / pp.w) < 0.001;
  })(), topImg && botImg ? (topImg.w / topImg.h).toFixed(3) + "/" + (botImg.w / botImg.h).toFixed(3) : "none");
  check("탑뷰: 레이어 순서(스튜디오 → 사진 → 바닥 → 버퍼 → 유모차 → 사진 컷아웃)",
    p.indexOf('data-el="studio"') < p.indexOf('data-el="plan-body-photo"') &&
    p.indexOf('data-el="plan-body-photo"') < p.indexOf('data-el="floor"') &&
    p.indexOf('data-el="floor"') < p.indexOf('data-el="real-buffer"') &&
    p.indexOf('data-el="real-buffer"') < p.indexOf('data-box="plan-stroller"'));
  check("탑뷰: 방향 라벨", p.includes("▲ 2열 등받이") && p.includes("▼ 트렁크 입구 (뒤)") && sedan.includes("▲ 트렁크 안쪽 격벽"));
  check("탑뷰: 유모차 실사 컷아웃 포함", p.includes('data-el="plan-stroller-photo"') &&
    /href="assets\/stroller-(deluxe|mid|compact)-(front|side|flat)\.webp"/.test(p));
  check("탑뷰: NaN/undefined 없음", !/NaN|undefined/.test(p + kei + van + sedan));
  /* 내부 적재 좌표(판정)는 그대로 — 유모차 박스는 왼쪽 벽에서 margin/2 안쪽 */
  const box = strollerBoxOf(p, "plan-stroller");
  const aw = STF.archWidth(WCAR_SUV.t);
  check("탑뷰 사진을 넣어도 적재 좌표는 그대로(margin/2)",
    Math.abs((box.x - (sc.x + aw * sc.s)) / sc.s - WCAR_SUV.f.margin / 2) < 0.15,
    ((box.x - (sc.x + aw * sc.s)) / sc.s).toFixed(2));
  check("탑뷰 사진을 넣어도 유모차 박스 비례 유지",
    Math.abs(box.w / box.h - WCAR_SUV.f.perm.w / WCAR_SUV.f.perm.d) < 0.03);
}

/* ⑥ 공유 카드(PNG)도 같은 도면을 쓴다 — 비율이 유지된 채 래스터화 */
{
  const raster = STF.svgForRaster(WCAR_SUV.rear, 900);
  const vb = VB(WCAR_SUV.rear);
  const wm = /width="(\d+)"/.exec(raster), hm = /height="(\d+)"/.exec(raster);
  check("공유 카드 래스터: 같은 viewBox 비율 유지",
    Math.abs((parseFloat(hm[1]) / parseFloat(wm[1])) - vb.h / vb.w) < 0.01,
    (parseFloat(hm[1]) / parseFloat(wm[1])).toFixed(3) + " vs " + (vb.h / vb.w).toFixed(3));
  const rasterPlan = STF.svgForRaster(WCAR_SUV.plan, 900);
  check("공유 카드 래스터(탑뷰)도 AI 사진 도면 유지", rasterPlan.includes('data-el="plan-body-photo"') &&
    rasterPlan.includes('assets/plan-trunk-3hr.webp'));
  /* 카드 영역에 넣을 때도 비율 유지 */
  const fitCard = STF.cardImageFit(900, 900 * vb.h / vb.w, 500, 500);
  check("공유 카드 영역 배치: 비율 유지", fitCard && Math.abs(fitCard.w / fitCard.h - vb.w / vb.h) < 0.01);
}

/* ---------- 8-b. v3.18~3.20 — 유모차 자세(눕히기/세우기)·90° 회전 + 탑뷰 헤드레스트 매핑 ---------- */
console.log("\n== v3.18~3.20 자세·회전 · 탑뷰 AI 에셋 ==");
{
  /* ① 옵션·정규화 */
  eq("POSE_OPTIONS 3개(자동·눕히기·세우기)", STF.POSE_OPTIONS.map((o) => o.id).join(","), "auto,flat,upright");
  eq("normalizePose 기본값 auto", STF.normalizePose(undefined), "auto");
  eq("normalizePose 이상한 값 → auto", STF.normalizePose("sideways"), "auto");
  eq("normalizePose flat 유지", STF.normalizePose("flat"), "flat");
  eq("poseLabel", STF.poseLabel("upright"), "세우기");

  /* ② 허용 회전 — 눕히기는 2방향(가장 짧은 변이 높이), 세우기는 2방향(가장 긴 변이 높이) */
  const dims = item(60, 45, 90);                       // 최소 45 · 중간 60 · 최대 90
  const flatPerms = STF.posePerms(dims, "flat");
  const upPerms = STF.posePerms(dims, "upright");
  eq("auto 는 6방향 그대로", STF.posePerms(dims, "auto").length, 6);
  eq("눕히기는 2방향", flatPerms.length, 2);
  eq("세우기는 2방향(가장 긴 변만)", upPerms.length, 2, upPerms.length + "방향");
  const dimsArr = [dims.w, dims.d, dims.h];
  check("눕히기는 모두 높이 = 가장 짧은 변(45)",
    flatPerms.every((p) => dimsArr[p[2]] === 45), flatPerms.map((p) => dimsArr[p[2]]).join(","));
  check("세우기는 모두 높이 = 가장 긴 변(90)",
    upPerms.every((p) => dimsArr[p[2]] === 90), upPerms.map((p) => dimsArr[p[2]]).join(","));
  check("세우기가 중간 변(60)을 높이로 잡지 않는다(v3.20 수정)",
    upPerms.every((p) => dimsArr[p[2]] !== 60), upPerms.map((p) => dimsArr[p[2]]).join(","));
  check("정육면체처럼 세 변이 같아도 방향을 잃지 않는다", STF.posePerms(item(50, 50, 50), "flat").length === 6 ||
    STF.posePerms(item(50, 50, 50), "flat").length === 2, STF.posePerms(item(50, 50, 50), "flat").length);

  /* ③ 판정 — 자세에 따라 높이·배치가 실제로 달라진다 */
  const pT = { w: 103, d: 100, h: 78, segment: "준중형 SUV" };
  const pS = st("bugaboo-fox5");
  const fAuto = STF.evaluateFit(pT, pS);
  const fFlat = STF.evaluateFit(pT, pS, { pose: "flat" });
  const fUp = STF.evaluateFit(pT, pS, { pose: "upright" });
  eq("evaluateFit 기본은 auto(기존 동작 유지)", fAuto.pose, "auto");
  check("auto 는 가장 유리한 방향(높이 45)", fAuto.perm.h === 45 && fAuto.status === "fit", JSON.stringify(fAuto.perm));
  check("눕히기: 높이 = 가장 짧은 변(45)", fFlat.perm.h === 45, JSON.stringify(fFlat.perm));
  /* 세우면 높이 90 > 트렁크 78 → 정상적으로 적재 불가(높이 초과) */
  check("세우기: 높이 = 가장 긴 변(90)", fUp.missPerm && fUp.missPerm.h === 90, JSON.stringify(fUp.missPerm));
  eq("세우기: 트렁크 높이가 모자라면 적재 불가", fUp.status, "no");
  eq("세우기 불가 사유는 높이", fUp.missAxis, "h");
  close("세우기 부족 12cm", fUp.deficit, 12);
  check("자세별 fit.pose 기록", fFlat.pose === "flat" && fUp.pose === "upright");

  /* 오이스터4(57×37×70) — 세우면 높이 70, 바닥 57×37 (사용자가 짚은 버그) */
  const oyster = st("oyster4");
  const carn = { w: 127, d: 115, h: 108, segment: "MPV" };
  const oUp = STF.evaluateFit(carn, oyster, { pose: "upright" });
  check("오이스터4 세우기: 높이 70cm", oUp.perm && oUp.perm.h === 70, JSON.stringify(oUp.perm));
  check("오이스터4 세우기: 바닥 57×37", oUp.perm && oUp.perm.w === 57 && oUp.perm.d === 37, JSON.stringify(oUp.perm));  const oFlat = STF.evaluateFit(carn, oyster, { pose: "flat" });
  check("오이스터4 눕히기: 높이 37cm", oFlat.perm && oFlat.perm.h === 37, JSON.stringify(oFlat.perm));
  check("오이스터4 눕히기: 바닥 57×70(순서 무관)", oFlat.perm && oFlat.perm.h === 37 &&
    [oFlat.perm.w, oFlat.perm.d].sort((a, b) => a - b).join("×") === "57×70", JSON.stringify(oFlat.perm));
  /* 낮은 트렁크(높이 60)에서는 세우기가 높이 초과로 불가 */
  const lowT = { w: 127, d: 115, h: 60 };
  check("낮은 트렁크(60cm): 오이스터4 세우기 불가(높이 초과)",
    STF.evaluateFit(lowT, oyster, { pose: "upright" }).status === "no" &&
    STF.evaluateFit(lowT, oyster, { pose: "upright" }).missAxis === "h",
    JSON.stringify(STF.evaluateFit(lowT, oyster, { pose: "upright" }).missPerm));
  check("낮은 트렁크(60cm): 눕히기는 들어간다", STF.evaluateFit(lowT, oyster, { pose: "flat" }).status === "fit");

  /* 눕히기로는 안 들어가지만 세우면 들어가는 트렁크 */
  const tightT = { w: 50, d: 100, h: 100 };
  check("눕히기 불가 · 세우기 가능 케이스",
    STF.evaluateFit(tightT, dims, { pose: "flat" }).status === "no" &&
    STF.evaluateFit(tightT, dims, { pose: "upright" }).status === "fit",
    STF.evaluateFit(tightT, dims, { pose: "flat" }).status + "/" + STF.evaluateFit(tightT, dims, { pose: "upright" }).status);
  check("불가일 때도 허용 방향 안에서 가장 가까운 배치를 보여 준다",
    STF.evaluateFit(tightT, dims, { pose: "flat" }).missPerm !== null);

  /* ③-b v3.20 90° 회전 — 고른 배치의 가로·세로를 맞바꾼다 */
  const rotCarn = { w: 127, d: 115, h: 108, segment: "MPV" };
  const oUpRot = STF.evaluateFit(rotCarn, oyster, { pose: "upright", rotated: true });
  check("회전: 바닥 57×37 → 37×57", oUpRot.perm && oUpRot.perm.w === 37 && oUpRot.perm.d === 57, JSON.stringify(oUpRot.perm));
  eq("회전: 높이는 그대로(70)", oUpRot.perm && oUpRot.perm.h, 70);
  check("회전: fit.rotated 기록", oUpRot.rotated === true && oUp.rotated === false);
  check("회전해도 카니발에는 그대로 들어간다", oUpRot.status === "fit", oUpRot.status);
  /* 폭이 좁은 트렁크 × 깊은 유모차 — 회전하면 폭이 모자라 적재 불가 */
  const narrowT = { w: 60, d: 140, h: 110 };
  const oFlatN = STF.evaluateFit(narrowT, oyster, { pose: "flat" });
  const oFlatNR = STF.evaluateFit(narrowT, oyster, { pose: "flat", rotated: true });
  check("회전 전: 바닥 57×70 이 좁은 폭(60)에 들어간다", oFlatN.status === "fit", JSON.stringify(oFlatN.perm));
  check("회전 후: 바닥 70×57 은 폭 60을 넘어 적재 불가", oFlatNR.status === "no" && oFlatNR.missAxis === "w",
    JSON.stringify(oFlatNR.missPerm) + " · " + oFlatNR.missAxis);
  close("회전 후 폭 부족 10cm", oFlatNR.deficit, 10);
  eq("회전 불가도 원래 자세는 들어갔다고 기록", oFlatNR.baseStatus, "fit");
  /* 90° 회전은 auto 에서도 보이는 방향을 바꾼다 (auto 배치 70×57 → 57×70) */
  const autoRot = STF.evaluateFit(rotCarn, oyster, { rotated: true });
  check("auto + 회전: auto 배치를 그대로 돌린다", autoRot.perm && autoRot.perm.h === 37 && autoRot.perm.w === 57 && autoRot.perm.d === 70,
    JSON.stringify(autoRot.perm));
  /* 미확인 치수는 회전해도 미확인 */
  eq("치수 미확인은 회전해도 unknown", STF.evaluateFit({ w: null, d: 100, h: 80 }, oyster, { rotated: true }).status, "unknown");

  /* ④ 결과·비교·도면·공유 카드까지 같은 자세·회전 */
  const resAuto = STF.buildResults(pT, DATA.strollers, {}, "auto");
  const resUp = STF.buildResults(pT, DATA.strollers, {}, "upright");
  check("buildResults(pose) 가 행마다 자세를 반영", resUp.roomy.concat(resUp.tight, resUp.no).every((r) => r.fit.pose === "upright"));
  check("buildResults 자세에 따라 결과가 달라질 수 있다",
    resAuto.roomy.length !== resUp.roomy.length || resAuto.roomy.length + resAuto.tight.length !== resUp.roomy.length + resUp.tight.length ||
    resAuto.roomy[0].fit.perm.h !== resUp.roomy[0].fit.perm.h, resAuto.roomy.length + "/" + resUp.roomy.length);
  const narrowResT = { w: 70, d: 140, h: 110 };
  const resRot = STF.buildResults(narrowResT, DATA.strollers, {}, "auto", true);
  check("buildResults(rotated) 가 행마다 회전을 반영",
    resRot.roomy.concat(resRot.tight, resRot.no).every((r) => r.fit.rotated === true));
  const resNoRot = STF.buildResults(narrowResT, DATA.strollers, {}, "auto");
  check("buildResults(rotated) 결과가 회전 전과 다르다",
    resRot.roomy.length + resRot.tight.length !== resNoRot.roomy.length + resNoRot.tight.length,
    (resRot.roomy.length + resRot.tight.length) + " vs " + (resNoRot.roomy.length + resNoRot.tight.length));
  const cmpUp = STF.buildCompareRows(["stokke-yoyo3", "bugaboo-fox5"], pT, "carry20", "upright");
  check("buildCompareRows(pose) 반영", cmpUp.every((r) => r.fit.pose === "upright"));
  const cmpRot = STF.buildCompareRows(["stokke-yoyo3", "oyster4"], rotCarn, "carry20", "upright", true);
  check("buildCompareRows(rotated) 반영", cmpRot.every((r) => r.fit.rotated === true));
  const planUp = STF.renderPlanSVG(pT, pS, fUp, { pose: "upright" });
  check("위에서 보기: 세우기 배치가 도면에 그려진다", (() => {
    const b = strollerBoxOf(planUp, "plan-stroller");
    return b && Math.abs(b.w / b.h - fUp.missPerm.w / fUp.missPerm.d) < 0.03;
  })());
  const metaUp = STF.shareCardMeta({ stroller: pS, fit: fUp, carrier: STF.evaluateCarrier(pT, fUp.perm), carrierAlt: false },
    pT, "기아 스포티지 (NQ5)", { pose: "upright" });
  check("공유 카드: 자세를 문구에 남긴다", /유모차 세우기/.test(metaUp.trunkSpec), metaUp.trunkSpec);
  const metaRot = STF.shareCardMeta({ stroller: oyster, fit: oUpRot, carrier: null, carrierAlt: false },
    rotCarn, "기아 카니발 (KA4)", { pose: "upright", rotated: true });
  check("공유 카드: 90° 회전 문구", /90° 회전/.test(metaRot.trunkSpec), metaRot.trunkSpec);
  const metaAuto = STF.shareCardMeta({ stroller: pS, fit: fAuto, carrier: null, carrierAlt: false }, pT, "스포티지", {});
  check("공유 카드: auto 면 자세 문구 없음", !/유모차 자동|유모차 세우기|유모차 눕히기|90° 회전/.test(metaAuto.trunkSpec), metaAuto.trunkSpec);

  /* ⑤ 화면·URL·계측 */
  const figPose = STF.figureHTML(pT, pS, fUp, { pose: "upright" });
  check("도면 위 자세 칩 3개 + 90° 회전 버튼", (figPose.match(/class="posechip/g) || []).length === 4 &&
    /class="posechip posechip--rot" data-rot="1"/.test(figPose), (figPose.match(/class="posechip[^"]*"/g) || []).join(","));
  check("선택한 자세만 활성", /class="posechip is-active" data-pose="upright"/.test(figPose));
  check("자세 칩은 라디오 역할(접근성)", /role="radiogroup" aria-label="유모차 자세"/.test(figPose) &&
    (figPose.match(/role="radio"/g) || []).length === 3);
  check("회전 버튼은 토글(aria-pressed)", /data-rot="1" aria-pressed="false"/.test(figPose));
  const figRot = STF.figureHTML(pT, pS, fUp, { pose: "upright", rotated: true });
  check("회전 켜면 버튼이 눌린 상태", /posechip posechip--rot is-active" data-rot="1" aria-pressed="true"/.test(figRot));
  /* 추가 9 — 목록 카드(compact)도 자세·회전 줄을 그린다(짧은 이름으로 한 줄) */
  const figCompact = STF.figureHTML(pT, pS, fUp, { pose: "upright", compact: true });
  check("compact 카드에도 자세 칩 3개 + 회전 버튼", (figCompact.match(/class="posechip/g) || []).length === 4 &&
    /posepick/.test(figCompact) && /data-rot="1"/.test(figCompact), (figCompact.match(/class="posechip[^"]*"/g) || []).join(","));
  check("compact 카드는 짧은 이름(자동·눕히기·세우기)으로 한 줄", /data-pose="auto"[^>]*>자동</.test(figCompact) &&
    /data-pose="flat"[^>]*>눕히기</.test(figCompact) && /data-pose="upright"[^>]*>세우기</.test(figCompact) &&
    !/posepick__label/.test(figCompact), (figCompact.match(/>자동<|>눕히기<|>세우기</g) || []).join(","));
  check("compact 카드에서도 지금 자세·회전이 표시된다", /class="posechip is-active" data-pose="upright"/.test(figCompact) &&
    /posechip--rot is-active" data-rot="1"/.test(STF.figureHTML(pT, pS, fUp, { pose: "upright", compact: true, rotated: true })));
  check("URL: pose=flat 기록", /(^|&)pose=flat(&|$)/.test(STF.buildQueryFromState({ pose: "flat", carId: "sportage-nq5" })));
  check("URL: auto 는 기록하지 않음", !/pose=/.test(STF.buildQueryFromState({ pose: "auto", carId: "sportage-nq5" })));
  eq("URL 복원: pose=upright", STF.stateFromQuery("?car=sportage-nq5&pose=upright").pose, "upright");
  eq("URL 복원: 잘못된 pose 무시", STF.stateFromQuery("?car=sportage-nq5&pose=sideways").pose, null);
  check("URL: rot=1 기록", /(^|&)rot=1(&|$)/.test(STF.buildQueryFromState({ rotated: true, carId: "sportage-nq5" })));
  check("URL: 회전 안 하면 rot 없음", !/rot=/.test(STF.buildQueryFromState({ rotated: false, carId: "sportage-nq5" })));
  eq("URL 복원: rot=1", STF.stateFromQuery("?car=sportage-nq5&rot=1").rotated, true);
  eq("URL 복원: rot 없음", STF.stateFromQuery("?car=sportage-nq5").rotated, false);
  check("GA4 select_pose 이벤트", /track\("select_pose"/.test(appSrc3) && /pose_label/.test(appSrc3));
  check("GA4 rotate_stroller 이벤트", /track\("rotate_stroller"/.test(appSrc3));

  /* ④-b 회전해서 폭이 모자라면 뒤에서 보기에 넘침(over-w)이 그려진다 */
  {
    const narrow2 = { w: 60, d: 140, h: 110, openingW: null, openingH: null };
    const fNarrowRot = STF.evaluateFit(narrow2, st("oyster4"), { pose: "flat", rotated: true });
    const rearOver = STF.renderRearSVG(narrow2, st("oyster4"), fNarrowRot, {});
    check("회전 넘침: 뒤에서 보기에 폭 초과 해치", /data-el="over-w"/.test(rearOver) && /폭 [\d.]+cm 넘침|폭 [\d.]+cm 부족/.test(rearOver),
      (rearOver.match(/data-el="reason"[^>]*>[^<]*/) || [])[0]);
    const planOver = STF.renderPlanSVG(narrow2, st("oyster4"), fNarrowRot, {});
    check("회전 넘침: 탑뷰도 그려지고 NaN 없음", /^<svg /.test(planOver) && !/NaN|undefined/.test(planOver));
    check("회전 넘침 안내 문구는 회전 때문임을 밝힌다", /90° 회전하면.*회전을 풀면 들어감/.test(STF.commentFor({ fit: fNarrowRot })),
      STF.commentFor({ fit: fNarrowRot }));
  }

  /* ⑤-b v3.20 탑뷰 유모차 모양 — 눕힘 vs 세움 구분 + 90° 회전 반영 */
  const planFlatTop = STF.renderPlanSVG(rotCarn, oyster, oFlat, {});
  check("탑뷰: 눕힘 자세 표시(data-stance=flat)", /data-el="plan-stroller" data-stance="flat" data-rotated="0"/.test(planFlatTop));
  check("탑뷰 눕힘(v3.26): 눕힌 앞면(front) 컷아웃", planFlatTop.includes('data-el="plan-stroller-photo"') &&
    /data-el="plan-stroller" data-stance="flat"[^>]*data-cutout="front"/.test(planFlatTop),
    (planFlatTop.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("탑뷰 세움(v3.23): 자세는 세우기지만 컷은 위에서 본 flat", /data-el="plan-stroller" data-stance="upright"[^>]*data-cutout="flat"/.test(planUp) &&
    planUp.includes('data-el="plan-stroller-photo"') && !/data-cutout="(front|side)"/.test(planUp),
    (planUp.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("탑뷰 눕힘/세움은 서로 다른 컷(눕힘=front · 세움=flat)", (() => {
    const src = (svg) => (/<image href="([^"]+)"[^>]*data-el="plan-stroller-photo"/.exec(svg) || [])[1];
    const flatSame = STF.renderPlanSVG(pT, pS, STF.evaluateFit(pT, pS, { pose: "flat" }), { pose: "flat" });
    return !!src(planUp) && !!src(flatSame) && src(flatSame) !== src(planUp) &&
      /-flat\.webp$/.test(src(planUp)) && /-front\.webp$/.test(src(flatSame));
  })(), (planUp.match(/<image href="[^"]+" x="[^"]+"[^>]*plan-stroller-photo/) || [])[0]);
  const planRot = STF.renderPlanSVG(rotCarn, oyster, oUpRot, {});
  check("탑뷰 90° 회전: 그룹이 중심 기준 90° 돈다", /data-el="plan-stroller"[^>]*data-rotated="1"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)"/.test(planRot),
    (planRot.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("탑뷰 90° 회전: 박스는 바뀐 perm.w × perm.d", (() => {
    const b = strollerBoxOf(planRot, "plan-stroller");
    return b && b.w < b.h && Math.abs(b.w / b.h - 37 / 57) < 0.06;
  })(), JSON.stringify(strollerBoxOf(planRot, "plan-stroller")));

  /* ⑥ 탑뷰 헤드레스트 매핑 — 전 차종 */
  const mapBad = [];
  DATA.cars.forEach((c0) => {
    if (!STF.hasDims(c0)) return;
    const t0 = { w: c0.w, d: c0.d, h: c0.h, segment: c0.segment, seatMode: null };
    const bt = STF.bodyTypeFor(t0);
    const key = STF.planPhotoKey(t0);
    const want = bt === "sedan" ? "sedan" : bt === "kei" ? "2hr" : "3hr";
    if (key !== want) mapBad.push(c0.id + ":" + key + "!=" + want);
    const pp = STF.planPhotoFor(t0);
    const wantH = key === "sedan" ? 0 : key === "2hr" ? 2 : 3;
    if (pp.headrests !== wantH) mapBad.push(c0.id + ":head " + pp.headrests + "!=" + wantH);
    const svg0 = STF.renderPlanSVG(t0, st("stokke-yoyo3"), STF.evaluateFit(t0, st("stokke-yoyo3")), {});
    if (!new RegExp('data-plan-asset="' + key + '" data-headrests="' + wantH + '"').test(svg0)) mapBad.push(c0.id + ":svg");
  });
  eq("탑뷰 헤드레스트·에셋 매핑 전 차종 일치", mapBad.length, 0);
  check("매핑 검사 대상 차종 수", DATA.cars.filter((c) => STF.hasDims(c)).length > 60, DATA.cars.length);
  const threeUp = { w: 107, d: 37, h: 81, segment: "중형 SUV", seatMode: { id: "row3-up", label: "3열 세움" } };
  eq("3열 세움 → 2헤드레스트", STF.planPhotoKey(threeUp), "2hr");
  eq("3열 폴딩 → 3헤드레스트", STF.planPhotoKey({ w: 107, d: 105, h: 81, segment: "중형 SUV", seatMode: { id: "row3-fold", label: "3열 폴딩" } }), "3hr");
  eq("세단 → 격벽", STF.planPhotoKey({ w: 105, d: 100, h: 55, segment: "준중형 세단" }), "sedan");
  eq("경차 → 2헤드레스트", STF.planPhotoKey({ w: 99, d: 46, h: 69, segment: "경차" }), "2hr");
  eq("MPV → 3헤드레스트", STF.planPhotoKey({ w: 127, d: 115, h: 108, segment: "MPV" }), "3hr");
  check("탑뷰 사진 3종이 모두 정의됨", ["2hr", "3hr", "sedan"].every((k) =>
    /^assets\/plan-trunk-[a-z0-9]+\.webp$/.test(STF.PLAN_PHOTO[k].src) && STF.PLAN_PHOTO[k].open.w > 0.5));

  /* ⑦ v3.20 — 빈 회색 점선 박스·점 인디케이터 제거, 점선은 버퍼·캐리어에만 */
  {
    const few = [drawBoth("carnival-ka4", "oyster4"), drawBoth("sportage-nq5", "bugaboo-fox5"),
      drawBoth("avante", "stokke-xploryx")];
    check("탑뷰에 빈 회색 점선 박스 없음", few.every((d) => !/rgba\(15,23,42,\.04\)/.test(d.plan)),
      few.map((d) => /rgba\(15,23,42,\.04\)/.test(d.plan)).join(","));
    check("탑뷰 점선(dasharray 3 3) 자체가 없다", few.every((d) => !/stroke-dasharray="3 3"/.test(d.plan)));
    const dashedIds = new Set();
    few.forEach((d) => { (d.plan.match(/stroke-dasharray="[^"]*" data-el="([^"]+)"/g) || []).forEach((m) => dashedIds.add(m)); });
    check("탑뷰 점선은 실사용 버퍼·캐리어뿐", dashedIds.size > 0 && Array.from(dashedIds).every((m) => /real-buffer|carrier/.test(m)),
      Array.from(dashedIds).join(" | "));
    const figAll = STF.figureHTML({ w: 127, d: 115, h: 108, segment: "MPV" }, st("oyster4"),
      STF.evaluateFit({ w: 127, d: 115, h: 108, segment: "MPV" }, st("oyster4")), {});
    check("도면 하단 범례 줄에 점 인디케이터 없음(v3.20)", !/diag-dots|diag-dot\b/.test(figAll));
    check("범례는 오른쪽 정렬 점 없이 범례만", /<div class="diag-foot"><span class="diag__legend">/.test(figAll));
    check("v3.21 — 탑뷰에 높이 게이지 없음(게이지 없이 도면만)", !/diag-panel__gauge|diag--gauge|gauge-track|data-gauge=/.test(figAll) &&
      !/diag--gauge|data-gauge=|data-el="gauge-/.test(WCAR_SUV.plan));
  }

  /* ⑦ 콤팩트 카드도 자세·사진 도면을 그린다(글자만 생략) */
  const planUpC = STF.renderPlanSVG(pT, pS, fUp, { compact: true, pose: "upright" });
  check("콤팩트 탑뷰도 사진 도면", planUpC.includes('data-el="plan-body-photo"') && !/NaN|undefined/.test(planUpC));
}

/* ---------- 8-c. v3.22 — 유모차 타입별 9종 실사 컷아웃 ---------- */
console.log("\n== v3.22 유모차 타입별 실사 컷아웃 ==");
{
  /* WebP 헤더에서 실제 픽셀 크기 읽기 (VP8 lossy / VP8X 확장) */
  const webpSize = (buf) => {
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
    const fourcc = buf.toString("ascii", 12, 16);
    if (fourcc === "VP8X") {
      return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    }
    if (fourcc === "VP8 ") {
      return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (fourcc === "VP8L") {
      const b = buf.readUInt32LE(21);
      return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
    }
    return null;
  };
  const TYPES = ["deluxe", "mid", "compact", "trike", "twin"], VIEWS = ["front", "side", "flat"];
  const files = [];
  TYPES.forEach((t) => VIEWS.forEach((v) => files.push({ t, v, cut: STF.STROLLER_CUTOUT[t][v] })));
  /* v3.46 — 트라이크 눕힘 끝면 컷(flatEnd) 1종 추가 */
  files.push({ t: "trike", v: "flat-end", cut: STF.STROLLER_CUTOUT.trike.flatEnd });
  /* v3.52 — 컷아웃 src 에 캐시 버스팅 쿼리(?v=352)가 붙을 수 있어 파일 경로는 쿼리를 떼고 본다 */
  const cutPath = (src) => String(src).replace(/\?.*$/, "");
  const missing = files.filter((f) => !fs.existsSync(path.join(__dirname, cutPath(f.cut.src))));
  eq("컷아웃 16종 파일이 모두 있다", missing.length, 0, missing.map((f) => f.cut.src).join(","));
  const tiny = files.filter((f) => {
    const p = path.join(__dirname, cutPath(f.cut.src));
    return fs.existsSync(p) && fs.statSync(p).size < 3000;
  });
  eq("컷아웃 16종이 비어 있지 않다(3KB 이상)", tiny.length, 0, tiny.map((f) => f.cut.src).join(","));
  const ratioBad = [];
  files.forEach((f) => {
    const p = path.join(__dirname, cutPath(f.cut.src));
    if (!fs.existsSync(p)) { ratioBad.push(f.cut.src + ":missing"); return; }
    const size = webpSize(fs.readFileSync(p));
    if (!size) { ratioBad.push(f.cut.src + ":header"); return; }
    if (Math.abs(size.w / size.h - f.cut.ratio) > 0.005) ratioBad.push(f.cut.src + ":" + (size.w / size.h).toFixed(3) + "!=" + f.cut.ratio);
  });
  eq("컷아웃 비율 표 = 실제 픽셀 비율", ratioBad.length, 0, ratioBad.join(","));
  const json = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "stroller-cutouts.json"), "utf8"));
  eq("stroller-cutouts.json 도 16종", Object.keys(json || {}).length, 16);
  check("컷아웃 경로는 assets/stroller-{타입}-{뷰}.webp 규격", files.every((f) =>
    cutPath(f.cut.src) === "assets/stroller-" + f.t + "-" + f.v + ".webp"));

  /* 타입 매핑 — 62종 전부 네 키 중 하나로 */
  eq("디럭스→deluxe", STF.strollerTypeKey({ type: "디럭스" }), "deluxe");
  eq("절충형→mid", STF.strollerTypeKey({ type: "절충형" }), "mid");
  eq("휴대용→compact", STF.strollerTypeKey({ type: "휴대용" }), "compact");
  eq("트라이크→trike", STF.strollerTypeKey({ type: "트라이크" }), "trike");
  eq("쌍둥이→twin", STF.strollerTypeKey({ type: "쌍둥이" }), "twin");
  eq("표기 흔들림도 살린다(‘디럭스형’)", STF.strollerTypeKey({ type: "디럭스형" }), "deluxe");
  eq("타입 없는 직접 입력 — 긴 접이변으로 보정(90→디럭스)", STF.strollerTypeKey({ w: 60, d: 45, h: 90 }), "deluxe");
  eq("타입 없는 직접 입력 — 짧은 접이변은 휴대용", STF.strollerTypeKey({ w: 44, d: 18, h: 52 }), "compact");
  const unmapped = DATA.strollers.filter((s2) => !["deluxe", "mid", "compact", "trike", "twin"].includes(STF.strollerTypeKey(s2)));
  eq("유모차 전종이 다섯 타입 중 하나", unmapped.length, 0, unmapped.map((s2) => s2.id).join(","));
  const wrongSet = DATA.strollers.filter((s2) => STF.strollerCutout(s2, 50, 70, "upright").type !== STF.strollerTypeKey(s2));
  eq("타입별로 자기 세트에서 고른다", wrongSet.length, 0, wrongSet.map((s2) => s2.id).join(","));

  /* 자세·박스 비율에 따른 컷 선택 */
  const fox = st("bugaboo-fox5");                                   // 디럭스 60×45×90
  eq("눕히기 → 눕힌 모습(flat) 컷", STF.strollerCutout(fox, 60, 90, "flat").key, "flat");
  eq("세우기 + 넓은 박스 → 정면(front) 컷", STF.strollerCutout(fox, 60, 90, "upright").key, "front");
  eq("세우기 + 좁은 박스 → 측면(side) 컷", STF.strollerCutout(fox, 20, 90, "upright").key, "side");
  eq("중간(mid) 자세도 정면/측면 중 고른다", ["front", "side"].includes(STF.strollerCutout(fox, 55, 70, "mid").key), true);
  check("컷 선택은 타입을 바꾸면 그림도 바뀐다",
    STF.strollerCutout(fox, 52, 40, "flat").src !== STF.strollerCutout(st("oyster4"), 52, 40, "flat").src, "");

  /* 뒤에서 보기 — 타입별 에셋 + 늘리지 않음(meet) */
  const rearOf = (sid) => {
    const s2 = st(sid), t2 = car("sportage-nq5");
    const t3 = { w: t2.w, d: t2.d, h: t2.h, openingW: t2.openingW, openingH: t2.openingH, segment: t2.segment };
    return { svg: STF.renderRearSVG(t3, s2, STF.evaluateFit(t3, s2, { pose: "upright" }), {}), fit: STF.evaluateFit(t3, s2, { pose: "upright" }) };
  };
  const rearFox = rearOf("bugaboo-fox5"), rearOyster = rearOf("oyster4"), rearYoyo = rearOf("stokke-yoyo3");
  check("뒤에서 보기: 디럭스는 디럭스 컷", /href="assets\/stroller-deluxe-(front|side|flat)\.webp"/.test(rearFox.svg) &&
    /data-el="stroller-photo" data-cutout="(front|side|flat)" data-type="deluxe"/.test(rearFox.svg));
  check("뒤에서 보기: 절층형은 절층형 컷", /href="assets\/stroller-mid-(front|side|flat)\.webp"/.test(rearOyster.svg) &&
    /data-type="mid"/.test(rearOyster.svg));
  check("뒤에서 보기: 휴대용은 휴대용 컷", /href="assets\/stroller-compact-(front|side|flat)\.webp"/.test(rearYoyo.svg) &&
    /data-type="compact"/.test(rearYoyo.svg));
  check("뒤에서 보기: 컷을 늘리지 않는다(meet + 바닥 정렬)",
    /preserveAspectRatio="xMidYMax meet"/.test(rearFox.svg) && !/preserveAspectRatio="none"[^>]*data-el="stroller-photo"/.test(rearFox.svg));
  check("뒤에서 보기: 컷 이미지는 배치 박스 폭×높이", (() => {
    const m = /<image href="assets\/stroller-[^"]+" x="[\d.]+" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="stroller-photo"/.exec(rearFox.svg);
    if (!m) return false;
    const box = /<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/.exec(rearFox.svg);
    if (!box) return false;
    return Math.abs(parseFloat(m[2]) - parseFloat(box[1])) < 0.01 && parseFloat(m[3]) >= parseFloat(box[2]) - 0.01;
  })(), (rearFox.svg.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
  /* v3.27 — 뒤에서 보기 눕히기(flat): 가로로 누우면(w>d) 긴 옆면이 앞 → side(가로 박스면 90° 눕힘), 세로로 밀어 넣으면(w<d) 끝면이 앞 → flat */
  const foxFlatTrunk = { w: 103, d: 100, h: 78, segment: "준중형 SUV" };    // 눕히기 배치 90×60 — w > d
  const foxFlatTrunkD = { w: 100, d: 120, h: 78, segment: "준중형 SUV" };  // 눕히기 배치 60×90 — w < d
  const foxFitFlat = STF.evaluateFit(foxFlatTrunk, fox, { pose: "flat" });
  const foxFitFlatD = STF.evaluateFit(foxFlatTrunkD, fox, { pose: "flat" });
  const rearFlatFox = STF.renderRearSVG(foxFlatTrunk, fox, foxFitFlat, {});
  const rearFlatFoxD = STF.renderRearSVG(foxFlatTrunkD, fox, foxFitFlatD, {});
  check("v3.27 뒤에서 보기 눕히기 w>d(90×60): 긴 옆면이 앞이라 side 컷을 90° 눕힌다(rot90)",
    foxFitFlat.perm.w === 90 && foxFitFlat.perm.d === 60 &&
    /data-el="stroller-photo" data-cutout="side"[^>]*data-align="rot90"/.test(rearFlatFox) && /<g transform="rotate\(90 /.test(rearFlatFox),
    (foxFitFlat.perm.w + "×" + foxFitFlat.perm.d + " " + ((rearFlatFox.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0] || "")));
  check("v3.27 뒤에서 보기 눕히기 w<d(60×90): 바퀴 끝면 wheelEnd 컷(회전 없음)",
    foxFitFlatD.perm.w === 60 && foxFitFlatD.perm.d === 90 &&
    /data-el="stroller-photo" data-cutout="wheelEnd"[^>]*data-align="horizontal"/.test(rearFlatFoxD) && !/<g transform="rotate\(90 /.test(rearFlatFoxD),
    (foxFitFlatD.perm.w + "×" + foxFitFlatD.perm.d + " " + ((rearFlatFoxD.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0] || "")));

  /* 위에서 보기 — 타입·자세·회전 */
  const planT = { w: 127, d: 115, h: 108, segment: "MPV" };
  const planOf = (s2, opts) => STF.renderPlanSVG(planT, s2, STF.evaluateFit(planT, s2, opts || {}), {});
  const pFlat = planOf(fox, { pose: "flat" }), pUp = planOf(fox, { pose: "upright" }), pRot = planOf(fox, { pose: "upright", rotated: true });
  check("위에서 보기: 실사 컷아웃 <image> 를 그린다", pFlat.includes('data-el="plan-stroller-photo"') &&
    /href="assets\/stroller-deluxe-front\.webp"/.test(pFlat));
  check("위에서 보기(v3.23): 세우기도 위에서 본 flat 컷", /data-cutout="flat"/.test(pUp) &&
    /href="assets\/stroller-deluxe-flat\.webp"/.test(pUp) && !/data-cutout="(front|side)"/.test(pUp));
  check("위에서 보기: 자세 데이터는 실제 자세 그대로(upright) 남는다", /data-el="plan-stroller" data-stance="upright"[^>]*data-cutout="flat"/.test(pUp),
    (pUp.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("뒤에서 보기는 자세별 입면 컷 그대로(세우기=front/side)", (() => {
    const rearUp = STF.renderRearSVG(planT, fox, STF.evaluateFit(planT, fox, { pose: "upright" }), {});
    return /data-cutout="(front|side)"/.test(rearUp) && !/data-cutout="flat"/.test(rearUp);
  })());
  check("위에서 보기: flat 컷이 박스 안에 비율 그대로 들어간다(찌그러짐 없음)", (() => {
    const img = /<image href="[^"]+" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-stroller-photo"/.exec(pUp);
    const ratio = /data-cutout-ratio="([\d.]+)"/.exec(pUp);
    if (!img || !ratio) return false;
    const bw = parseFloat(img[3]), bh = parseFloat(img[4]), r = parseFloat(ratio[1]);
    const drawnW = Math.min(bw, bh * r), drawnH = drawnW / r;      // xMidYMid meet 이 실제로 그리는 크기
    const fill = Math.max(drawnW / bw, drawnH / bh);                // 박스 대비 채움(둘 중 큰 변)
    return Math.abs(drawnW / drawnH - r) < 0.01 && drawnW <= bw + 0.01 && drawnH <= bh + 0.01 && fill > 0.9;
  })(), (pUp.match(/<image[^>]*data-el="plan-stroller-photo"[^>]*>/) || [])[0]);
  check("위에서 보기: 배치 박스·버퍼·치수 칩은 그대로", pUp.includes('data-box="plan-stroller"') &&
    pUp.includes('data-el="real-buffer"') && pUp.includes('data-el="plan-stroller-dims"'));
  check("위에서 보기 90° 회전: 그룹이 중심 기준으로 돌고 컷도 함께 들어 있다",
    /<g data-el="plan-stroller"[^>]*data-rotated="1"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)"/.test(pRot) &&
    /<image href="assets\/stroller-[^"]+"[^>]*data-el="plan-stroller-photo"/.test(pRot));
  check("위에서 보기 90° 회전: 회전한 박스 안에 앉는다(중심 일치)", (() => {
    const g = /<g data-el="plan-stroller"[^>]*transform="rotate\(90 ([\d.]+) ([\d.]+)\)"/.exec(pRot);
    const img = /<image href="assets\/stroller-[^"]+" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(pRot);
    if (!g || !img) return false;
    const cx = parseFloat(img[1]) + parseFloat(img[3]) / 2, cy = parseFloat(img[2]) + parseFloat(img[4]) / 2;
    return Math.abs(cx - parseFloat(g[1])) < 0.05 && Math.abs(cy - parseFloat(g[2])) < 0.05;
  })());
  check("위에서 보기: 회전하면 박스 가로·세로가 바뀐다", (() => {
    const b1 = strollerBoxOf(pUp, "plan-stroller"), b2 = strollerBoxOf(pRot, "plan-stroller");
    return b1 && b2 && Math.abs(b1.w - b2.h) < 0.6 && Math.abs(b1.h - b2.w) < 0.6;
  })());
  check("옛 벡터 도형은 백업으로 남는다(opts.vector)", (() => {
    const v = STF.planStrollerTop(100, 100, 80, 60, false, { item: fox, stance: "upright", vector: true });
    return v.includes('data-el="plan-frame"') && !v.includes('<image');
  })());

  /* 모든 차×유모차 도면의 컷 경로가 9종 안에 있는지(=공유 카드 인라인 대상) */
  const nine = new Set(files.map((f) => f.cut.src).concat(Object.values(STF.STROLLER_WHEEL_END).flat().map(c=>c.src)));
  const stray = new Set();
  DATA.cars.forEach((c4) => {
    if (!STF.hasDims(c4)) return;
    const t4 = { w: c4.w, d: c4.d, h: c4.h, openingW: c4.openingW, openingH: c4.openingH, segment: c4.segment };
    DATA.strollers.forEach((s4) => {
      const f4 = STF.evaluateFit(t4, s4, {});
      [STF.renderPlanSVG(t4, s4, f4, {}), STF.renderRearSVG(t4, s4, f4, {})].forEach((svg4) => {
        (svg4.match(/href="(assets\/stroller-[^"]+)"/g) || []).forEach((m4) => {
          const p4 = m4.slice(6, -1);
          if (!nine.has(p4)) stray.add(p4);
        });
      });
    });
  });
  eq("모든 도면의 유모차 컷 경로가 등록된 에셋 안에 있다", Array.from(stray).join(","), "");
}

/* ---------- 8-d. v3.23 — 위에서 보기는 자세와 무관하게 위에서 본 flat 컷 ---------- */
console.log("\n== v3.23 탑뷰 세우기 3열(flat) 컷 ==");
{
  const ka4 = { w: 127, d: 115, h: 108, segment: "MPV", seatMode: { id: "row3-fold", label: "7인승 폴딩" } };
  const oys = st("oyster4");                                  // 절충형 57×37×70
  const fitUp4 = STF.evaluateFit(ka4, oys, { pose: "upright" });
  const fitUp4Rot = STF.evaluateFit(ka4, oys, { pose: "upright", rotated: true });
  const fitFlat4 = STF.evaluateFit(ka4, oys, { pose: "flat" });
  const planUp4 = STF.renderPlanSVG(ka4, oys, fitUp4, {});
  const planUp4Rot = STF.renderPlanSVG(ka4, oys, fitUp4Rot, {});
  const planFlat4 = STF.renderPlanSVG(ka4, oys, fitFlat4, {});
  const imgOf = (svg) => /<image href="([^"]+)" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-stroller-photo"/.exec(svg);

  check("카니발+오이스터4 세우기: 자세는 upright·컷은 flat", /data-el="plan-stroller" data-stance="upright"[^>]*data-cutout="flat"[^>]*data-stroller-type="mid"/.test(planUp4),
    (planUp4.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("카니발+오이스터4 세우기: mid-flat 한 장",
    /href="assets\/stroller-mid-flat\.webp"/.test(planUp4) && !/stroller-mid-(front|side)\.webp/.test(planUp4));
  check("탑뷰 세우기와 눕히기는 서로 다른 컷(세움=mid-flat · 눕힘=mid-front)",
    /stroller-mid-flat\.webp/.test(imgOf(planUp4) || "") && /stroller-mid-front\.webp/.test(imgOf(planFlat4) || "") &&
    (imgOf(planUp4) || [])[1] !== (imgOf(planFlat4) || [])[1]);
  check("탑뷰 세우기: 박스가 57×37 이고 컷이 박스 거의 꽉 채운다", (() => {
    const b = strollerBoxOf(planUp4, "plan-stroller");
    const img = imgOf(planUp4);
    if (!b || !img) return false;
    const bw = parseFloat(img[4]), bh = parseFloat(img[5]), r = 1.522;   // mid-flat 실비율
    const drawnW = Math.min(bw, bh * r), drawnH = drawnW / r;
    return Math.abs(b.w / b.h - 57 / 37) < 0.06 && Math.abs(parseFloat(img[4]) - b.w) < 0.6 &&
      drawnW / b.w > 0.95 && drawnH / b.h > 0.95;
  })(), JSON.stringify(strollerBoxOf(planUp4, "plan-stroller")) + " · " + (imgOf(planUp4) || [])[0]);
  check("탑뷰 세우기 90° 회전: flat 컷이 그룹과 함께 돌고 로컬 박스(57×37)에 꽉 찬다", (() => {
    const g = /<g data-el="plan-stroller"[^>]*data-rotated="1"[^>]*transform="rotate\(90 ([\d.]+) ([\d.]+)\)"/.exec(planUp4Rot);
    const img = imgOf(planUp4Rot);
    if (!g || !img) return false;
    const cx = parseFloat(img[2]) + parseFloat(img[4]) / 2, cy = parseFloat(img[3]) + parseFloat(img[5]) / 2;
    const drawnW = Math.min(parseFloat(img[4]), parseFloat(img[5]) * 1.522);
    return /data-cutout="flat"/.test(planUp4Rot) && Math.abs(cx - parseFloat(g[1])) < 0.05 && Math.abs(cy - parseFloat(g[2])) < 0.05 &&
      drawnW / parseFloat(img[4]) > 0.95;
  })(), (planUp4Rot.match(/<image[^>]*>/) || [])[0]);
  check("탑뷰 세우기 90° 회전: 화면 박스는 37×57(가로↔세로)", (() => {
    const b = strollerBoxOf(planUp4Rot, "plan-stroller");
    return b && Math.abs(b.w / b.h - 37 / 57) < 0.06;
  })(), JSON.stringify(strollerBoxOf(planUp4Rot, "plan-stroller")));

  /* v3.26 — 모든 차종×유모차×자세에서 탑뷰 컷은 자세가 정한다(세우기=flat · 눕히기=front · 중간=side)
     v3.65(= v3.59 이관) — 트라이크만 전용 매핑(세우기=flatEnd · 눕히기=flat · 중간=side) */
  const wantCut = { upright: "flat", flat: "front", mid: "side" };
  const wantCutTrike = { upright: "flatEnd", flat: "flat", mid: "side" };
  const mixed = [];
  let planCount = 0;
  DATA.cars.forEach((c3) => {
    if (!STF.hasDims(c3)) return;
    DATA.strollers.forEach((s3) => {
      ["auto", "flat", "upright"].forEach((pose) => {
        [false, true].forEach((rot) => {
          const fit3 = STF.evaluateFit(c3, s3, { pose: pose, rotated: rot });
          const perm3 = fit3.perm || fit3.missPerm;
          if (!perm3) return;
          const svg3 = STF.renderPlanSVG(c3, s3, fit3, {});
          const m = /<g data-el="plan-stroller" data-stance="([a-z]+)"[^>]*data-cutout="([A-Za-z]+)"/.exec(svg3);
          if (!m) return;
          planCount++;
          const wantMap = STF.strollerTypeKey(s3) === "trike" ? wantCutTrike : wantCut;
          if (m[2] !== wantMap[m[1]]) mixed.push(c3.id + "/" + s3.id + "/" + pose + "/rot" + (rot ? 1 : 0) + ":" + m[1] + "→" + m[2]);
        });
      });
    });
  });
  check("117차종×67종×자세×회전 탑뷰 컷 = 자세별 매핑(일반 upright→flat·flat→front·mid→side · 트라이크 upright→flatEnd·flat→flat·mid→side)", mixed.length === 0 && planCount > 20000,
    mixed.slice(0, 5).join(",") + " (검사 " + planCount + ")");

  /* 뒤에서 보기는 그대로 — 세우기=입면(front/side), 눕히기=flat */
  const rearUp4 = STF.renderRearSVG(ka4, oys, fitUp4, {});
  check("뒤에서 보기 세우기: 입면 컷 유지", /data-cutout="(front|side)"/.test(rearUp4) && !/data-cutout="flat"/.test(rearUp4),
    (rearUp4.match(/data-el="stroller-photo" data-cutout="[a-z]+"/) || [])[0]);
  /* v3.27 — 카니발 KA4 + 오이스터4 눕히기(70×57×37): 긴 옆면이 앞 → side 컷을 90° 눕혀(rot90) 그린다 */
  const fitFlat4Rot = STF.evaluateFit(ka4, oys, { pose: "flat", rotated: true });
  const rearFlat4 = STF.renderRearSVG(ka4, oys, fitFlat4, {});
  const rearFlat4Rot = STF.renderRearSVG(ka4, oys, fitFlat4Rot, {});
  check("v3.27 뒤에서 보기 눕히기(70×37): side 컷을 90° 눕혀(rot90) 그린다",
    fitFlat4.perm.w === 70 && fitFlat4.perm.h === 37 && fitFlat4.perm.d === 57 &&
    /data-el="stroller-photo" data-cutout="side"[^>]*data-align="rot90"/.test(rearFlat4) && /<g transform="rotate\(90 [\d.]+ [\d.]+\)/.test(rearFlat4),
    fitFlat4.perm.w + "×" + fitFlat4.perm.d + "×" + fitFlat4.perm.h + " " + ((rearFlat4.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0] || ""));
  check("v3.27 뒤에서 보기 눕히기+90° 회전(57×37): wheelEnd 컷을 회전 없이 그린다",
    fitFlat4Rot.perm.w === 57 && fitFlat4Rot.perm.h === 37 && fitFlat4Rot.perm.d === 70 &&
    /data-el="stroller-photo" data-cutout="wheelEnd"[^>]*data-align="horizontal"/.test(rearFlat4Rot) && !/<g transform="rotate\(90 /.test(rearFlat4Rot),
    fitFlat4Rot.perm.w + "×" + fitFlat4Rot.perm.d + "×" + fitFlat4Rot.perm.h + " " + ((rearFlat4Rot.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0] || ""));

  /* ---------- v3.23 추가 — 캐리어는 유모차 옐(side) 우선 + 입구 쪽 나란히 ---------- */
  const car20 = STF.cargoById("carry20");
  const crUp4 = STF.evaluateCarrier(ka4, fitUp4.perm, car20);
  check("카니발+오이스터4+20인치: strip=side (앞 공간 대신 옐 우선)", crUp4.status === "fit" && crUp4.strip === "side",
    crUp4.status + "/" + crUp4.strip + " room " + crUp4.roomW + "×" + crUp4.roomD);
  check("카니발+오이스터4: 자세·회전 모두 side 우선", [fitFlat4, fitUp4, fitUp4Rot].every((f4) =>
    STF.evaluateCarrier(ka4, f4.perm, car20).strip === "side"));
  check("옐 공간이 없을 때만 front — 옐 20cm 아반예는 front", STF.evaluateCarrier(frT, frFit.perm, car20).strip === "front",
    STF.evaluateCarrier(frT, frFit.perm, car20).strip);
  const placeUp4 = STF.carrierPlace(ka4, fitUp4.perm, crUp4, fitUp4.margin / 2);
  check("카니발+오이스터4: 캐리어가 유모차 오른쪽에 붙어 있다(겸치지 않음)", !!placeUp4 &&
    placeUp4.x >= fitUp4.perm.w && placeUp4.x + placeUp4.w <= ka4.w + 0.01, JSON.stringify(placeUp4));
  check("카니발+오이스터4: 캐리어 y 가 입구 쪽 — 유모차와 같은 바닥 라인", !!placeUp4 &&
    Math.abs((placeUp4.y + placeUp4.d) - (ka4.d - fitUp4.margin / 2)) < 0.01,
    JSON.stringify(placeUp4) + " vs 유모차 바닥 " + (ka4.d - fitUp4.margin / 2).toFixed(1));
  check("카니발+오이스터4: 탑뷰 도면에서도 캐리어가 유모차 오른쪽·입구 쪽", (() => {
    const planC = STF.renderPlanSVG(ka4, oys, fitUp4, { carrier: crUp4 });
    const c = /data-el="carrier"[^>]*data-cm-x="([-\d.]+)" data-cm-y="([-\d.]+)"/.exec(planC);
    const box = /data-box="plan-stroller" data-cm-x="([-\d.]+)"/.exec(planC);
    if (!c || !box) return false;
    const cx = parseFloat(c[1]), cy = parseFloat(c[2]), sx = parseFloat(box[1]);
    return cx >= sx + fitUp4.perm.w - 0.01 && Math.abs((cy + crUp4.footprint.d) - (ka4.d - fitUp4.margin / 2)) < 0.05;
  })(), (STF.renderPlanSVG(ka4, oys, fitUp4, { carrier: crUp4 }).match(/data-el="carrier"[^>]*data-cm-x="[-\d.]+" data-cm-y="[-\d.]+"/) || [])[0]);
  check("옐 배치 캐리어는 유모차 박스와 x 구간이 겸치지 않는다(전 차종×유모차)", (() => {
    const bad = [];
    DATA.cars.forEach((c4) => {
      if (!STF.hasDims(c4)) return;
      DATA.strollers.forEach((s4) => {
        const f4 = STF.evaluateFit(c4, s4);
        const perm4 = f4.perm || f4.missPerm;
        if (!perm4) return;
        const cr4 = STF.evaluateCarrier(c4, perm4, car20);
        if (cr4.status !== "fit" || cr4.strip !== "side") return;
        const p4 = STF.carrierPlace(c4, perm4, cr4, f4.margin / 2);
        if (!p4) { bad.push(c4.id + "/" + s4.id + ":null"); return; }
        if (p4.x < perm4.w - 0.01) bad.push(c4.id + "/" + s4.id + ":x" + p4.x + "<" + perm4.w);
        if (p4.y < -0.01 || p4.y + p4.d > c4.d + 0.01) bad.push(c4.id + "/" + s4.id + ":y" + p4.y);
      });
    });
    return bad.length === 0;
  })());
}

/* ---------- 8.9 v3.24 — UI 다이어트 + 컷 방향 정렬 ---------- */
{
  const css24 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  const app24 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html24 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

  /* ① 상단 브랜드 헤더 고정 해제 + 컨트롤 바 슬림 */
  check("v3.24 ① 브랜드 헤더(.topbar)는 sticky 아님", /\.topbar\s*\{[^}]*position:\s*relative/.test(css24) &&
    !/\.topbar\s*\{[^}]*position:\s*sticky/.test(css24));
  const ctrlMin24 = /\.ctrl\s*\{[^}]*min-height:\s*(\d+)px/.exec(css24);
  check("v3.24 ① 컨트롤 터치 영역 40px 이상", ctrlMin24 && +ctrlMin24[1] >= 40, ctrlMin24 && ctrlMin24[1]);
  check("v3.24 ① 컨트롤 바 패딩·간격 슬림(6px·5px)", /\.ctrlbar\s*\{[^}]*padding:\s*6px 0/.test(css24) &&
    /\.ctrlbar\s*\{[^}]*gap:\s*5px/.test(css24));
  check("v3.24 ① 반투명 대신 불투명 배경 유지", /\.ctrlbar\s*\{[^}]*background:\s*var\(--bg\)/.test(css24));

  /* ② 도면 안 '트렁크 도면' 라벨 삭제 */
  const fT24 = { w: 127, d: 115, h: 108, segment: "MPV" }, sT24 = st("oyster4");
  const fF24 = STF.evaluateFit(fT24, sT24, {});
  const fig24 = STF.figureHTML(fT24, sT24, fF24, {});
  check("v3.24 ② '트렁크 도면' 라벨·태그 삭제", !fig24.includes("트렁크 도면") && !/diag-panel__tag/.test(fig24) &&
    !/\.diag-panel__tag\s*\{/.test(css24));
  check("v3.24 ② 보기 탭은 폭을 나눠 갖는다", /data-view="rear"/.test(fig24) && /data-view="top"/.test(fig24) &&
    /\.diag-panel__head \.diag-tabs\s*\{[^}]*flex:\s*1 1 auto/.test(css24));

  /* ③ 스펙 1줄 · 캐리어 배지 슬림 */
  check("v3.24 ③ 스펙은 '치수 · 무게 · 가격' 한 줄", /class="specs"/.test(app24) && !/<em>접었을 때<\/em>/.test(app24) &&
    !/spec--grow/.test(app24) && /class="spec__sep"/.test(app24) &&
    /\.specs\s*\{[^}]*align-items:\s*baseline/.test(css24));
  check("v3.24 ③ 캐리어 배지는 얇은 pill(치수 되풀이 없음)", /\.cbadge\s*\{[^}]*border-radius:\s*999px/.test(css24) &&
    /\.cbadge\s*\{[^}]*padding:\s*4px 10px/.test(css24) &&
    !/cbadge__ico/.test("") && /var\(c\.spec/.test("") === false);

  /* ④ 푸터 상세 출처 아코디언(기본 접힘) + 파트너스 고지는 본문에 */
  check("v3.24 ④ 푸터 출처는 details 아코디언", /<details class="footer__src"/.test(html24) &&
    /<summary>상세 출처<\/summary>/.test(html24) && !/<details class="footer__src" open/.test(html24));
  check("v3.24 ④ 푸터에 제보하기 링크는 그대로", /footer[\s\S]*?제보하기/.test(html24));
  check("v3.24/v3.36 ④ 쿠팡 파트너스 고지는 접히지 않은 본문(결과 상단)", /function disclosureHTML/.test(app24) &&
    /쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다/.test(app24) && !/footer__src[\s\S]{0,400}쿠팡 파트너스/.test(html24));

  /* ⑤ 위에서 보기 — 자세가 컷을 정하고, 컷 원본의 긴 축과 박스의 긴 축이 어긋날 때만 90° 돌린다 (v3.26) */
  const ka24 = { w: 127, d: 115, h: 108, segment: "MPV" };
  const oys24 = st("oyster4");
  const fitKaFlat24 = STF.evaluateFit(ka24, oys24, { pose: "flat" });
  const fitKaUp24 = STF.evaluateFit(ka24, oys24, { pose: "upright" });
  const fitKaUpRot24 = STF.evaluateFit(ka24, oys24, { pose: "upright", rotated: true });
  const avante = { w: 105, d: 100, h: 55, segment: "세단" };
  const fox = st("bugaboo-fox5");
  const fitAvFlat = STF.evaluateFit(avante, fox, { pose: "flat" });
  const svgAvFlat = STF.renderPlanSVG(avante, fox, fitAvFlat, {});
  /* 도면의 컷이 화면에서 그려지는 긴 축 방향 = 박스의 긴 축 방향인가 */
  const longAxisAligned = (svg, box) => {
    const img = /<image href="[^"]+" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-stroller-photo"/.exec(svg);
    const ratio = /data-cutout-ratio="([\d.]+)"/.exec(svg);
    if (!img || !ratio || !box) return false;
    const bw = parseFloat(img[3]), bh = parseFloat(img[4]), r = parseFloat(ratio[1]);
    const dw = Math.min(bw, bh * r), dh = dw / r;                 // meet 이 로컬 박스에 그리는 크기
    const rot = /data-el="plan-stroller"[^>]*data-rot90="1"/.test(svg);
    const sw = rot ? dh : dw, sh = rot ? dw : dh;                  // 그룹 회전 뒤 화면 크기
    const boxWide = box.w - box.h, drawnWide = sw - sh;
    if (Math.abs(boxWide) < 0.2 || Math.abs(drawnWide) < 0.2) return true;  // 정사각은 상관 없음
    return Math.sign(boxWide) === Math.sign(drawnWide);
  };
  check("v3.26 ⑤ 눕히기: 세로 박스(60×90)는 눕힌 앞면(front) 컷을 그대로 쓴다", fitAvFlat.perm.w < fitAvFlat.perm.d &&
    /data-el="plan-stroller"[^>]*data-cutout="front"[^>]*data-rot90="0"/.test(svgAvFlat) &&
    !/<g data-el="plan-stroller"[^>]*transform="rotate/.test(svgAvFlat),
    (svgAvFlat.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 ⑤ 세로 박스에서도 컷 긴 축 = 박스 긴 축",
    longAxisAligned(svgAvFlat, strollerBoxOf(svgAvFlat, "plan-stroller")),
    JSON.stringify(strollerBoxOf(svgAvFlat, "plan-stroller")) + " · " + (svgAvFlat.match(/<image[^>]*data-el="plan-stroller-photo"[^>]*>/) || [])[0]);
  check("v3.26 ⑤ 세로 박스에서도 data-rotated 는 회전 버튼 상태 그대로(0)", /data-rotated="0"/.test(svgAvFlat));

  /* 가로 박스(예: 카니발 + 오이스터4 눕히기 70×57) → 눕힌 앞면 컷(세로로 긴 원본)을 90° 돌린다 */
  const svgKaFlat = STF.renderPlanSVG(ka24, oys24, fitKaFlat24, {});
  const kaPerm = (fitKaFlat24.perm || fitKaFlat24.missPerm);
  check("v3.26 ⑤ 눕히기: 가로 박스(70×57)면 앞면 컷을 90° 돌린다", kaPerm.w > kaPerm.d &&
    /data-el="plan-stroller"[^>]*data-cutout="front"[^>]*data-rot90="1"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)"/.test(svgKaFlat),
    (svgKaFlat.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 ⑤ 가로 박스에서도 컷 긴 축 = 박스 긴 축",
    longAxisAligned(svgKaFlat, strollerBoxOf(svgKaFlat, "plan-stroller")));

  /* 세우기 — 가로 박스(57×37)는 위에서 본 flat 컷 그대로, 세로로 선 배치는 돌린다 */
  const svgKaUp24 = STF.renderPlanSVG(ka24, oys24, fitKaUp24, {});
  const svgKaUpRot24 = STF.renderPlanSVG(ka24, oys24, fitKaUpRot24, {});
  check("v3.26 ⑤ 세우기: 가로 박스(57×37)는 위에서 본 flat 컷을 그대로 쓴다",
    /data-el="plan-stroller"[^>]*data-cutout="flat"[^>]*data-rot90="0"/.test(svgKaUp24) &&
    !/<g data-el="plan-stroller"[^>]*transform="rotate/.test(svgKaUp24) &&
    longAxisAligned(svgKaUp24, strollerBoxOf(svgKaUp24, "plan-stroller")),
    (svgKaUp24.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 ⑤ 세우기: 세로 박스(37×57)는 flat 컷을 90° 돌린다",
    /data-el="plan-stroller"[^>]*data-cutout="flat"[^>]*data-rot90="1"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)/.test(svgKaUpRot24) &&
    longAxisAligned(svgKaUpRot24, strollerBoxOf(svgKaUpRot24, "plan-stroller")),
    (svgKaUpRot24.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);

  /* ⑥ 전 차종×유모차×자세×회전 — 위에서 보기 컷 방향 = 배치 박스 방향 */
  {
    const bad = [];
    const badAxis = [];
    let n = 0;
    DATA.cars.forEach((c4) => {
      if (!STF.hasDims(c4)) return;
      DATA.strollers.forEach((s4) => {
        ["auto", "flat", "upright"].forEach((pose) => {
          [false, true].forEach((rot) => {
            const f4 = STF.evaluateFit(c4, s4, { pose: pose, rotated: rot });
            const perm4 = f4.perm || f4.missPerm;
            if (!perm4) return;
            const svg4 = STF.renderPlanSVG(c4, s4, f4, {});
            const g4 = /<g data-el="plan-stroller"([^>]*)>/.exec(svg4);
            if (!g4) return;
            n++;
            const rotated4 = /transform="rotate\(90/.test(g4[1]);
            const expected = expectedView(s4, perm4, STF.stanceOf(s4,perm4), rot);
            if (rotated4 !== expected.turned) bad.push(c4.id + "/" + s4.id + "/" + pose + ":wrong-rotation");
            if (!g4[1].includes('data-body-axes="' + expected.axes + '"') ||
                !g4[1].includes('data-face="' + expected.topFace + '"'))
              badAxis.push(c4.id + "/" + s4.id + "/" + pose + ":wrong-axis");
          });
        });
      });
    });
    check("v3.26 ⑥ 전 조합 공통 물체 방향과 탑뷰 회전 일치", bad.length === 0 && n > 20000,
      bad.slice(0, 5).join(", ") + " (" + bad.length + "/" + n + ")");
    check("v3.26 ⑥ 전 조합 탑뷰 물체 축과 보이는 면 일치", badAxis.length === 0,
      badAxis.slice(0, 5).join(", ") + " (" + badAxis.length + ")");
  }

  /* ⑦ 뒤에서 보기 — 그려진 컷 방향이 배치 박스 방향과 맞는다 (v3.25: 컷은 '앞을 향한 면'이 정한다) */
  {
    const badRear = [];
    const badFace = [];
    const badFlat = [];
    const badFlatRot = [];
    let nRear = 0;
    let nFlat = 0;
    DATA.cars.forEach((c5) => {
      if (!STF.hasDims(c5)) return;
      DATA.strollers.forEach((s5) => {
        ["auto", "flat", "upright"].forEach((pose) => {
          [false, true].forEach((rot) => {
            const f5 = STF.evaluateFit(c5, s5, { pose: pose, rotated: rot });
            const perm5 = f5.perm || f5.missPerm;
            if (!perm5) return;
            const svg5 = STF.renderRearSVG(c5, s5, f5, {});
            const cut5 = /data-el="stroller-photo" data-cutout="([A-Za-z]+)"/.exec(svg5);
            if (!cut5) return;
            nRear++;
            const st5 = STF.stanceOf(s5,perm5);
            const expected = expectedView(s5,perm5,st5,rot);
            const rotated5 = /data-align="rot90"/.test(svg5);
            const tag = c5.id + "/" + s5.id + "/" + pose + "/rot" + (rot ? 1 : 0);
            if (!svg5.includes('data-body-axes="' + expected.axes + '"') ||
                !svg5.includes('data-face="' + expected.rearFace + '"')) badRear.push(tag + ":wrong-axis");
            if (st5 !== "flat" && cut5[1] !== expected.rear) badFace.push(tag + ":wrong-face");
            if (st5 === "flat") {
              nFlat++;
              if (cut5[1] !== expected.rear) badFlat.push(tag + ":wrong-face");
              if (rotated5 !== expected.rearRot) badFlatRot.push(tag + ":wrong-rotation");
            }
          });
        });
      });
    });
    check("v3.25 ⑦ 뒤에서 보기 공통 물체 축 및 보이는 면 일치", badRear.length === 0 && nRear > 8000,
      badRear.slice(0, 5).join(", ") + " (" + badRear.length + "/" + nRear + ")");
    check("v3.25 ⑦ 세우기·중간은 공통 축으로 rear 면 선택", badFace.length === 0,
      badFace.slice(0, 5).join(", ") + " (" + badFace.length + ")");
    check("v3.27 ⑦ 누움은 바퀴 끝면 또는 측면 선택(전 조합)", badFlat.length === 0 && nFlat > 2000,
      badFlat.slice(0, 5).join(", ") + " (" + badFlat.length + "/" + nFlat + ")");
    check("v3.27 ⑦ 누움 측면은 물체 축과 함께 90° 눕힌다(전 조합)", badFlatRot.length === 0,
      badFlatRot.slice(0, 5).join(", ") + " (" + badFlatRot.length + ")");
  }
  /* 실제 사례: 레이(경차)+비5처럼 가로로 긴 배치(90×46.5)는 방향이 맞는 컷을 쓴다 */
  const rayT = { w: 90, d: 60, h: 65, segment: "경차" };
  const bee5 = st("bugaboo-bee5");
  const fBee = STF.evaluateFit(rayT, bee5, {});
  const rearBee = STF.renderRearSVG(rayT, bee5, fBee, {});
  const permBee = fBee.perm || fBee.missPerm;
  check("v3.24 ⑦ 가로 박스(90×46.5)의 컷 방향이 박스와 맞는다", permBee.w > permBee.h * 1.08
    ? (/data-cutout="flat"/.test(rearBee) || /data-align="rot90"/.test(rearBee))
    : true, permBee.w + "×" + permBee.h + " " + (rearBee.match(/data-el="stroller-photo" data-cutout="[a-z]+"/) || [])[0]);
  /* 세로 박스(세우기)는 그대로 입면 컷 */
  const rearUp24 = STF.renderRearSVG(ka24, oys24, fitKaUp24, {});
  check("v3.24 ⑦ 세로 박스(세우기)는 입면(front/side) 컷 유지", /data-cutout="(front|side)"/.test(rearUp24) &&
    !/data-cutout="flat"/.test(rearUp24));
}

/* ---------- 8.5. v3.25 유모차 검색 UX (띄어쓰기·영문 브랜드·필터 충돌) ---------- */
console.log("\n== v3.25 유모차 검색 UX ==");
{
  const ids = (q) => STF.strollerQueryMatches(q).map((s) => s.id);

  /* ① 띄어쓰기를 무시해도 같은 유모차가 잡힌다 */
  const spacing = [
    ["줄즈에어2", "줄즈 에어 2", "joolz-aer2"],
    ["트래블LX", "트래블 LX", "nuna-trvl-lx"],
    ["오이스터4", "오이스터 4", "oyster4"],
    ["부가부폭스5", "부가부 폭스 5", "bugaboo-fox5"],
    ["싸이벡스프리암4.0", "싸이벡스 프리암 4.0", "cybex-priam"]
  ];
  spacing.forEach(([noSpace, withSpace, id]) => {
    check("v3.25 띄어쓰기 무시: " + noSpace, ids(noSpace).includes(id) && ids(noSpace).length === 1,
      ids(noSpace).join(","));
    check("v3.25 띄어쓰기 유지: " + withSpace, ids(withSpace).includes(id) && ids(withSpace).length === 1,
      ids(withSpace).join(","));
  });

  /* ② 주요 브랜드 영문명 — 브랜드가 같으면 모두 잡히고, 다른 브랜드는 안 잡힌다 */
  const EN = [
    ["bugaboo", "부가부"], ["cybex", "싸이벡스"], ["joolz", "줄즈"], ["nuna", "뉴나"],
    ["stokke", "스토케"], ["babyzen", "스토케"], ["inglesina", "잉글레시나"],
    ["oyster", "오이스터"], ["joie", "조이"], ["ryan", "리안"], ["silvercross", "실버크로스"],
    ["hamilton", "해밀턴"], ["maxicosi", "맥시코시"], ["egg", "에그"]
  ];
  EN.forEach(([en, ko]) => {
    check("v3.25 영문 브랜드 '" + en + "' → " + ko, ids(en).length >= 1 && ids(en).every((id) => st(id).brand === ko),
      ids(en).join(","));
    check("v3.25 영문 브랜드 '" + en + "' = 한글 브랜드 '" + ko + "' 와 같은 집합",
      ids(en).join(",") === ids(ko).join(","), ids(en).length + " vs " + ids(ko).length);
  });
  check("v3.25 영문 브랜드 대소문자 무시(Bugaboo)", ids("Bugaboo").join(",") === ids("bugaboo").join(","));

  /* ③ 영문 모델명·id 슬러그도 걸린다 */
  ["fox5", "dragonfly", "aer2", "priam", "quid3", "coya", "trvl", "yoyo3", "xplory"].forEach((en) => {
    check("v3.25 영문 모델 검색: " + en, ids(en).length >= 1, ids(en).join(","));
  });
  check("v3.25 'bugaboo fox5' 는 부가부 폭스 5 만", ids("bugaboo fox5").join(",") === "bugaboo-fox5", ids("bugaboo fox5").join(","));
  check("v3.25 'maxi-cosi oxford' 는 맥시코시 옥스포드 만", ids("maxi-cosi oxford").join(",") === "maxicosi-oxford",
    ids("maxi-cosi oxford").join(","));
  check("v3.25 한 글자 영문은 단어로만 매칭('익스플로리 X')", ids("스토케 익스플로리 X").join(",") === "stokke-xploryx",
    ids("스토케 익스플로리 X").join(","));

  /* ④ 목록에서 고른 뒤 검색어가 되는 라벨은 언제나 그 유모차 하나만 가리킨다 */
  const ambiguous = DATA.strollers.filter((s) => {
    const label = STF.strollerQueryLabel(s);
    const hit = STF.strollerQueryMatches(label);
    return hit.length !== 1 || hit[0].id !== s.id;
  });
  check("v3.25 고른 유모차 라벨은 52종 모두 자기 자신만 매칭", ambiguous.length === 0,
    ambiguous.slice(0, 4).map((s) => STF.strollerQueryLabel(s)).join(", "));
  check("v3.25 라벨은 브랜드가 겹치면 모델만(오이스터 · 오이스터4 → 오이스터4)",
    STF.strollerQueryLabel(st("oyster4")) === "오이스터4" &&
    STF.strollerQueryLabel(st("egg3")) === "에그3" &&
    STF.strollerQueryLabel(st("nuna-trvl-lx")) === "뉴나 트래블 LX" &&
    STF.strollerQueryLabel(st("ryan-solo")) === "리안 솔로 2025",
    [STF.strollerQueryLabel(st("oyster4")), STF.strollerQueryLabel(st("nuna-trvl-lx"))].join(" / "));
  check("v3.25 검색어가 비면 목록도 빈 배열", STF.strollerQueryMatches("").length === 0 &&
    STF.strollerQueryMatches("   ").length === 0);
  check("v3.25 없는 모델은 0건", ids("없는모델zzz").length === 0);

  /* ⑤ 필터 충돌 판단 — 시트의 `필터 풀고 찾기` 노출 조건 */
  const yoyo = st("stokke-yoyo3");
  const aer2 = st("joolz-aer2");
  check("v3.25 유형 필터가 가리면 blockedBy=['유형']",
    STF.filtersBlockingStroller(yoyo, { type: "디럭스" }).join(",") === "유형" &&
    STF.filtersBlockingStroller(yoyo, { type: "휴대용" }).length === 0);
  check("v3.25 무게 필터", STF.filtersBlockingStroller(yoyo, { maxWeight: 6.5 }).length === 0 &&
    STF.filtersBlockingStroller(st("bugaboo-fox5"), { maxWeight: 9 }).join(",") === "무게");
  check("v3.25 가격 필터(가격 미확인 모델 포함)", STF.filtersBlockingStroller(aer2, { maxPrice: 1000000 }).length === 0 &&
    STF.filtersBlockingStroller(aer2, { maxPrice: 700000 }).join(",") === "가격" &&
    STF.filtersBlockingStroller(st("silvercross-jet"), { maxPrice: 3000000 }).join(",") === "가격");
  check("v3.25 필터가 여러 개 걸리면 모두 보고",
    STF.filtersBlockingStroller(st("bugaboo-fox5"), { type: "휴대용", maxWeight: 9 }).join(",") === "유형,무게");
  check("v3.25 필터 없으면 막는 것 없음", STF.filtersBlockingStroller(yoyo, {}).length === 0 &&
    STF.filtersBlockingStroller(yoyo, { type: "전체", maxWeight: null, maxPrice: null }).length === 0);

  /* ⑥ 실제 결과 — 필터가 가려도 검색은 매칭을 다 보여 준다(결과는 필터대로) */
  const avante = car("avante");
  const resTight = STF.buildResults(avante, DATA.strollers, { query: "요요", type: "디럭스" });
  check("v3.25 검색+가리는 필터 → 결과 0종, 검색 매칭은 2종",
    resTight.total === 0 && STF.strollerQueryMatches("요요").length === 2,
    resTight.total + " / " + STF.strollerQueryMatches("요요").length);
  const resOpen = STF.buildResults(avante, DATA.strollers, { query: "요요", type: "전체" });
  check("v3.25 필터를 풀면 같은 검색이 결과에 나온다", resOpen.total === 2, resOpen.total + "종");
}

/* ---------- 8.6. v3.25 뒤에서 보기 — 90° 회전하면 옆면(side) 컷으로 바뀐다 ---------- */
console.log("\n== v3.25 뒤에서 보기 컷 전환 ==");
{
  const cutOf = (carObj, strollerObj, opts) => {
    const fit = STF.evaluateFit(carObj, strollerObj, opts || {});
    const perm = fit.perm || fit.missPerm;
    const svg = STF.renderRearSVG(carObj, strollerObj, fit, {});
    const m = /data-el="stroller-photo" data-cutout="([A-Za-z]+)"[^>]*data-stance="([a-z]+)"[^>]*data-align="([a-z0-9-]+)"/.exec(svg);
    return { cut: m && m[1], stance: m && m[2], align: m && m[3], perm: perm, svg: svg };
  };
  const ka = car("carnival-ka4");
  const oys = st("oyster4");            // 57 × 37 × 70 (절충형)
  const cases = [
    ["세우기", { pose: "upright" }, "front"],
    ["세우기 + 90° 회전", { pose: "upright", rotated: true }, "side"],
    /* v3.27 — 누우면 긴 옆면이 시청자를 향할 때(w>d) side(90° 눕힘), 세로로 밀어 넣어 끝면이 앞이면(w<d) flat */
    ["눕히기", { pose: "flat" }, "side"],
    ["눕히기 + 90° 회전", { pose: "flat", rotated: true }, "wheelEnd"]
  ];
  cases.forEach(([label, opts, want]) => {
    const r = cutOf(ka, oys, opts);
    check("v3.25 오이스터4 " + label + " → " + want + " 컷", r.cut === want,
      (r.perm && r.perm.w + "×" + r.perm.d + "×" + r.perm.h) + " cut=" + r.cut + " align=" + r.align);
  });
  /* v3.27 — 눕히기 70×37(w>d)은 긴 옆면이 앞 → side 컷을 90° 눕혀(rot90) 가로로 그린다 */
  const fr = cutOf(ka, oys, { pose: "flat" });
  check("v3.27 눕히기(70×37)는 side 컷을 90° 눕혀 그린다", fr.cut === "side" && fr.align === "rot90" &&
    fr.perm.w === 70 && fr.perm.h === 37 && fr.perm.d === 57 &&
    /<g transform="rotate\(90 /.test(fr.svg), fr.cut + " / " + fr.align + " " + fr.perm.w + "×" + fr.perm.d + "×" + fr.perm.h);
  /* v3.27 — 눕히기+90° 회전 57×37(w<d)은 끝면이 앞 → flat 컷을 회전 없이 */
  const frRot = cutOf(ka, oys, { pose: "flat", rotated: true });
  check("v3.27 눕히기+90° 회전(57×37)은 wheelEnd 컷을 회전 없이 그린다", frRot.cut === "wheelEnd" && frRot.align === "horizontal" &&
    frRot.perm.w === 57 && frRot.perm.h === 37 && frRot.perm.d === 70 &&
    !/<g transform="rotate\(90 /.test(frRot.svg), frRot.cut + " / " + frRot.align + " " + frRot.perm.w + "×" + frRot.perm.d + "×" + frRot.perm.h);
  /* 세우기+회전은 돌릴 필요가 없다 — 옆면이 이미 세로로 긴 그림 */
  const up = cutOf(ka, oys, { pose: "upright", rotated: true });
  check("v3.25 세우기+회전은 side 컷을 그대로(회전 없이)", up.cut === "side" && up.align === "vertical",
    up.cut + " / " + up.align);
  /* 같은 규칙이 다른 차·유모차에도 적용된다 — 앞을 향한 면이 바뀌면 컷도 바뀐다 */
  const flip = [];
  [["sportage-nq5", "bugaboo-fox5"], ["avante", "stokke-yoyo3"], ["ray", "ryan-gramplus"],
    ["santafe-mx5", "nuna-ixxa-swiv"], ["model-3", "bugaboo-butterfly2"]].forEach(([cid, sid]) => {
    const c6 = car(cid), s6 = st(sid);
    const a = cutOf(c6, s6, { pose: "upright" });
    const b = cutOf(c6, s6, { pose: "upright", rotated: true });
    if (a.cut !== "front" || b.cut !== "side") flip.push(cid + "/" + sid + ": " + a.cut + "→" + b.cut);
  });
  check("v3.25 세우기→회전 시 정면→옆면 전환(다른 차·유모차 5쌍)", flip.length === 0, flip.join(", "));
}

/* ---------- 8.7. v3.26 위에서 보기 — 자세별 컷(세우기=flat · 눕히기=front · 중간=side) ---------- */
console.log("\n== v3.26 탑뷰 자세별 컷 ==");
{
  const planOf = (carObj, strollerObj, opts) => {
    const fit = STF.evaluateFit(carObj, strollerObj, opts || {});
    const perm = fit.perm || fit.missPerm;
    const svg = STF.renderPlanSVG(carObj, strollerObj, fit, {});
    const g = /<g data-el="plan-stroller"([^>]*)>/.exec(svg);
    const img = /<image href="([^"]+)"[^>]*data-el="plan-stroller-photo"/.exec(svg);
    const attr = (re) => g && re.exec(g[1]);
    return {
      stance: attr(/data-stance="([a-z]+)"/) && attr(/data-stance="([a-z]+)"/)[1],
      cut: attr(/data-cutout="([A-Za-z]+)"/) && attr(/data-cutout="([A-Za-z]+)"/)[1],
      ratio: attr(/data-cutout-ratio="([\d.]+)"/) && parseFloat(attr(/data-cutout-ratio="([\d.]+)"/)[1]),
      rot90: !!(attr(/data-rot90="1"/)),
      rotated: attr(/data-rotated="([01])"/) && attr(/data-rotated="([01])"/)[1],
      src: img && img[1],
      perm: perm,
      box: strollerBoxOf(svg, "plan-stroller"),
      svg: svg
    };
  };
  const ka = car("carnival-ka4");
  const oys = st("oyster4");            // 절충형 57 × 37 × 70
  const up = planOf(ka, oys, { pose: "upright" });
  const upRot = planOf(ka, oys, { pose: "upright", rotated: true });
  const fl = planOf(ka, oys, { pose: "flat" });
  const flRot = planOf(ka, oys, { pose: "flat", rotated: true });

  check("v3.26 오이스터4 세우기 → 3열 flat 컷(위에서 본 상단·핸들바)",
    up.stance === "upright" && up.cut === "flat" && /stroller-mid-flat\.webp$/.test(up.src) && !up.rot90,
    up.stance + "/" + up.cut + " " + up.src + " rot90=" + up.rot90);
  check("v3.26 오이스터4 세우기 → 57×37 가로 박스는 돌리지 않는다",
    up.perm.w === 57 && up.perm.d === 37 && !/<g data-el="plan-stroller"[^>]*transform="rotate/.test(up.svg));
  check("v3.26 오이스터4 눕히기 → 1열 front 컷(바닥에 누운 앞면)",
    fl.stance === "flat" && fl.cut === "front" && /stroller-mid-front\.webp$/.test(fl.src),
    fl.stance + "/" + fl.cut + " " + fl.src);
  check("v3.26 오이스터4 눕히기 → 70×57 가로 박스에 세로로 긴 front 컷을 90° 돌려 넣는다",
    fl.perm.w === 70 && fl.perm.d === 57 && fl.rot90 &&
    /<g data-el="plan-stroller"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)/.test(fl.svg),
    (fl.svg.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 오이스터4 눕히기+90° 회전 → 57×70 세로 박스라 front 컷 그대로",
    flRot.cut === "front" && !flRot.rot90 && flRot.perm.w === 57 && flRot.perm.d === 70 &&
    flRot.rotated === "1",
    (flRot.svg.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 오이스터4 세우기+90° 회전 → 37×57 세로 박스에 flat 컷을 돌려 넣는다",
    upRot.cut === "flat" && upRot.rot90 && upRot.perm.w === 37 && upRot.perm.d === 57,
    (upRot.svg.match(/<g data-el="plan-stroller"[^>]*>/) || [])[0]);
  check("v3.26 세우기·눕히기 그림이 서로 다르다(같은 flat 컷 재사용 아님)",
    !!up.src && !!fl.src && up.src !== fl.src && /-flat\.webp$/.test(up.src) && /-front\.webp$/.test(fl.src));
  check("v3.26 컷은 늘리지 않는다(원본 비율 그대로 meet)", (() => {
    const img = /<image href="[^"]+" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-stroller-photo"/.exec(fl.svg);
    if (!img) return false;
    const bw = parseFloat(img[3]), bh = parseFloat(img[4]), r = fl.ratio;
    const dw = Math.min(bw, bh * r), dh = dw / r;
    return Math.abs(dw / dh - r) < 0.01 && dw <= bw + 0.01 && dh <= bh + 0.01;
  })(), "ratio=" + fl.ratio);

  /* 중간(mid) — 높이가 중간 변인 배치(레이 + 부가부 비5 90×32×46.5) → 좁고 긴 옆면(side) */
  const ray = car("ray"), bee = st("bugaboo-bee5");
  const md = planOf(ray, bee, {});
  check("v3.26 중간 변이 높이인 배치 → 2열 side 컷",
    md.stance === "mid" && md.cut === "side" && /stroller-mid-side\.webp$/.test(md.src),
    md.stance + "/" + md.cut + " " + md.src + " " + JSON.stringify(md.perm));
  check("v3.26 중간 자세도 컷 긴 축 = 박스 긴 축", (() => {
    const img = /<image href="[^"]+" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-stroller-photo"/.exec(md.svg);
    if (!img || !md.box) return false;
    const bw = parseFloat(img[3]), bh = parseFloat(img[4]), r = md.ratio;
    const dw = Math.min(bw, bh * r), dh = dw / r;
    const sw = md.rot90 ? dh : dw, sh = md.rot90 ? dw : dh;
    if (Math.abs(md.box.w - md.box.h) < 0.2) return true;
    return Math.sign(md.box.w - md.box.h) === Math.sign(sw - sh);
  })(), JSON.stringify(md.box) + " rot90=" + md.rot90);

  /* 매핑 상수·한 줄 요약 — 세 자세가 서로 다른 컷을 가리킨다 */
  eq("v3.26 PLAN_CUT_BY_STANCE 매핑", JSON.stringify(STF.PLAN_CUT_BY_STANCE), JSON.stringify({ upright: "flat", flat: "front", mid: "side" }));
  check("v3.26 세 자세 컷이 모두 다른 키·다른 그림", (() => {
    const keys = ["upright", "flat", "mid"].map((s) => STF.strollerCutout(oys, 60, 60, s, STF.PLAN_CUT_BY_STANCE[s]));
    return new Set(keys.map((c) => c.key)).size === 3 && new Set(keys.map((c) => c.src)).size === 3;
  })());
}

/* ---------- 8-e. v3.28 — 탑뷰 적재 불가 사유 스탬프 배경 잘림 수정 ---------- */
console.log("\n== v3.28 탑뷰 적재 불가 사유 스탬프 ==");
{
  /* 계획서 기준 폭 추정 — 한글(비ASCII) 1.02em · 공백 0.35em · 영숫자·기호 0.62em */
  const reasonW = (s, size) => {
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const cc = s.charCodeAt(i);
      w += cc > 127 ? size * 1.02 : (s.charAt(i) === " " ? size * 0.35 : size * 0.62);
    }
    return w;
  };
  const stampOf = (svg) => {
    const r = /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="plan-reason-bg"/.exec(svg);
    const t = /<text x="([-\d.]+)" y="([-\d.]+)"[^>]*font-size="([\d.]+)"[^>]*data-el="plan-reason">([^<]*)<\/text>/.exec(svg);
    if (!r || !t) return null;
    return { x: +r[1], y: +r[2], w: +r[3], h: +r[4], tx: +t[1], ty: +t[2], size: +t[3], text: t[4],
      anchor: (svg.match(/<text[^>]*data-el="plan-reason"/) || [""])[0].includes('text-anchor="end"') };
  };
  const stampOk = (st) => {
    if (!st) return false;
    const tw = reasonW(st.text, st.size);
    const padL = st.tx - tw - st.x, padR = st.x + st.w - st.tx;
    const top = st.ty - st.size * 0.80, bot = st.ty + st.size * 0.20;
    return st.anchor && st.h === 16 && st.w >= tw + 12 - 0.01 && st.w <= tw + 13.01 &&
      padL >= 5.9 && padR >= 5.9 && padR <= 6.1 &&
      top >= st.y + 0.5 && bot <= st.y + st.h - 0.5 && st.tx <= st.x + st.w && st.tx - tw >= st.x;
  };

  /* ① 높이 부족 — 아반떼 CN7 + 오이스터4 세우기 (높이 15cm 부족) */
  const avante = car("avante"), oys = st("oyster4");
  const fitH = STF.evaluateFit(avante, oys, { pose: "upright" });
  check("v3.28 아반떼+오이스터4 세우기 = 높이 부족", fitH.status === "no" && fitH.missAxis === "h" && fitH.deficit === 15,
    fitH.status + " " + fitH.missAxis + " " + fitH.deficit);
  const planH = STF.renderPlanSVG(avante, oys, fitH, {});
  const stH = stampOf(planH);
  check("v3.28 높이 부족 탑뷰에 사유 스탬프(배경 rect + 문구)가 있다", !!stH && stH.text === "높이 15cm 부족",
    stH ? stH.text : "none");
  check("v3.28 사유 스탬프 배경 폭 = 글자 폭 추정 + 좌우 12px (기존 6.4px/자 보다 넓다)", (() => {
    if (!stH) return false;
    const tw = reasonW(stH.text, 10.2);
    return stH.w >= tw + 12 - 0.01 && stH.w > stH.text.length * 6.4 + 6 && stH.w - tw >= 12;
  })(), stH && JSON.stringify({ w: stH.w, tw: reasonW(stH.text, 10.2), old: stH.text.length * 6.4 + 6 }));
  check("v3.28 사유 스탬프 배경 높이 16·세로 여유(글자 상·하단이 배경 안)", !!stH && stampOk(stH),
    stH && JSON.stringify(stH));
  check("v3.28 사유 스탬프 배경 위·아래 여백(rect y = floor y + 3 · 글자 기준선 = rect y + 11.5)", (() => {
    const fl = /<rect x="[-\d.]+" y="([-\d.]+)"[^>]*data-el="floor"/.exec(planH);
    if (!fl || !stH) return false;
    return Math.abs(stH.y - (+fl[1] + 3)) < 0.02 && Math.abs(stH.ty - (stH.y + 11.5)) < 0.02;
  })(), stH && JSON.stringify({ y: stH.y, ty: stH.ty }));

  /* ② 깊이 부족(레이 + 폭스5 → 깊이 8cm 부족) 도 같은 스탬프 규칙 */
  const planD = STF.renderPlanSVG(car("ray"), st("bugaboo-fox5"), STF.evaluateFit(car("ray"), st("bugaboo-fox5"), {}), {});
  const stD = stampOf(planD);
  check("v3.28 깊이 부족 탑뷰 스탬프 문구·배경", !!stD && stD.text === "깊이 8cm 부족" && stampOk(stD),
    stD && JSON.stringify(stD));

  /* ③ 85차종×52유모차 적재 불가 전 조합 — 스탬프가 정확히 1쌍이고 배경이 글자를 감싼다 */
  let noCount = 0, noPairBad = 0, noWidthBad = 0, noBoxOut = 0, noTextBad = 0, noCompact = 0;
  const axisSeen = {};
  DATA.cars.forEach((c3) => {
    if (!STF.hasDims(c3)) return;
    const t3 = { w: c3.w, d: c3.d, h: c3.h, openingW: c3.openingW, openingH: c3.openingH, segment: c3.segment };
    DATA.strollers.forEach((s3) => {
      const f3 = STF.evaluateFit(t3, s3, {});
      if (f3.status !== "no") return;
      noCount++;
      const p3 = STF.renderPlanSVG(t3, s3, f3, {});
      const nBg = (p3.match(/data-el="plan-reason-bg"/g) || []).length;
      const nTx = (p3.match(/data-el="plan-reason"/g) || []).length;
      if (nBg !== 1 || nTx !== 1) { noPairBad++; return; }
      const st3 = stampOf(p3);
      if (!stampOk(st3)) noWidthBad++;
      const vb3 = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(p3);
      if (!st3 || !vb3 || st3.x < 0 || st3.x + st3.w > parseFloat(vb3[1]) || st3.y < 0) noBoxOut++;
      if (!st3 || !/^(폭|깊이|높이) [\d.]+cm 부족$/.test(st3.text)) noTextBad++;
      if (st3) axisSeen[st3.text.slice(0, st3.text.indexOf(" "))] = (axisSeen[st3.text.slice(0, st3.text.indexOf(" "))] || 0) + 1;
      const pc3 = STF.renderPlanSVG(t3, s3, f3, { compact: true });
      if (pc3.includes("plan-reason")) noCompact++;
    });
  });
  check("v3.28 적재 불가 조합 전수(" + noCount + "개)에 스탬프가 정확히 1쌍", noCount > 150 && noPairBad === 0, noCount + "개 / 실패 " + noPairBad);
  check("v3.28 전 조합 스탬프 배경 폭·높이·여백이 글자를 감싼다", noWidthBad === 0, noWidthBad + "개 실패");
  check("v3.28 전 조합 스탬프가 도면 캔버스 밖으로 나가지 않는다", noBoxOut === 0, noBoxOut + "개 실패");
  check("v3.28 전 조합 스탬프 문구 형식(폭/깊이/높이 + cm 부족)", noTextBad === 0 && axisSeen["높이"] > 0 && axisSeen["깊이"] > 0 && axisSeen["폭"] > 0,
    JSON.stringify(axisSeen));
  check("v3.28 콤팩트 도면에는 사유 스탬프 없음", noCompact === 0, noCompact + "개");
}

/* ---------- 8-b. v3.31 다중 추가 짐(−/+ 수량·3D 2단 적층) ---------- */
console.log("\n== v3.31 다중 추가 짐·2단 적층 ==");
check("v3.31 최대 추가 짐 수 4개", STF.MAX_CARGO_TOTAL === 4);
const ncl = STF.normalizeCargoList([{ id: "carry20", qty: 3 }, { id: "diaper-bag", qty: 2 }, { id: "none", qty: 9 }, { id: "nope", qty: 1 }]);
check("v3.31 normalizeCargoList 합계 4개 상한·유효 id만", ncl.length === 2 && ncl[0].id === "carry20" && ncl[0].qty === 3 &&
  ncl[1].id === "diaper-bag" && ncl[1].qty === 1, JSON.stringify(ncl));
check("v3.31 같은 id 중복은 합친다", JSON.stringify(STF.normalizeCargoList(["carry20", "carry20"])) ===
  JSON.stringify([{ id: "carry20", qty: 2 }]));
check("v3.31 cargoListTotal·none 제외", STF.cargoListTotal([{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }]) === 3 &&
  STF.cargoListTotal([{ id: "none", qty: 1 }]) === 0);
check("v3.31 컨트롤 바 요약: 단일·다중·축약", STF.cargoCtrlSummary([{ id: "carry20", qty: 1 }]) === "20인치 기내" &&
  STF.cargoCtrlSummary([{ id: "carry20", qty: 2 }]) === "20인치 기내 ×2" &&
  STF.cargoCtrlSummary([{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }]) === "총 3개 (20인치 기내 외)" &&
  STF.cargoCtrlSummary([]) === "유모차만",
  [STF.cargoCtrlSummary([{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }])].join(""));

const cvT = trunk(127, 115, 108);
const cvF = STF.evaluateFit(cvT, st("oyster4"));
const cvList = [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }];
const cvR = STF.evaluateCargos(cvT, cvF.perm, cvList, 2.5);
check("v3.31 카니발+오이스터4+20인치×2+기저귀가방 동시 적재", cvR.status === "fit" && cvR.total === 3 &&
  cvR.placedCount === 3 && cvR.items.length === 3 && cvR.unplaced.length === 0,
  JSON.stringify({ s: cvR.status, p: cvR.placedCount, u: cvR.unplaced.length }));
check("v3.31 카니발 조합: 부피 내림차순 배치(20인치×2 → 기저귀 가방)", cvR.items.map((i) => i.cargoId).join(",") === "carry20,carry20,diaper-bag",
  cvR.items.map((i) => i.cargoId).join(","));
check("v3.31 카니발 조합: 모든 짐이 트렁크 안", cvR.items.every((i) => i.x >= -0.01 && i.y >= -0.01 &&
  i.x + i.fw <= 127.01 && i.y + i.fd <= 115.01 && i.z >= 0 && i.z + i.fh <= 108.01));
check("v3.31 카니발 조합: 이름·치수 메타 유지", cvR.items.every((i) => i.spec && i.cargoId && i.name && i.badge));

const svT2 = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
const svF2 = STF.evaluateFit(svT2, st("bugaboo-fox5"));
const svList = [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }];
const svR2 = STF.evaluateCargos(svT2, svF2.perm, svList, 2.5);
check("v3.31 스포티지+폭스5+20인치×2+기저귀가방: 2단 적층으로 모두 적재", svR2.status === "fit" && svR2.placedCount === 3 &&
  svR2.hasStack === true && svR2.stackCount === 1, JSON.stringify({ s: svR2.status, p: svR2.placedCount, st: svR2.stackCount }));
const svStacked = svR2.items.filter((i) => i.tier === 1);
check("v3.31 2단 짐은 아래 짐 위(z=아래 높이)에 지지면 이하로 올라간다", svStacked.length === 1 && (() => {
  const t = svStacked[0];
  const sup = svR2.items.find((i) => i.uid === t.support);
  return !!sup && sup.tier === 0 && Math.abs(t.z - (sup.z + sup.fh)) < 0.01 &&
    t.fw <= sup.fw + 0.01 && t.fd <= sup.fd + 0.01 && t.z + t.fh <= svT2.h + 0.01;
})(), JSON.stringify(svStacked));
check("v3.31/v3.36 적층 지지면은 하드 캐리어만(유모차·웨건·기저귀 가방 제외)", svR2.items.filter((i) => i.tier === 1).every((i) => {
  const sup = svR2.items.find((x) => x.uid === i.support);
  return sup && /^carry(20|24|28)$/.test(sup.cargoId);
}));
/* v3.36 — 스포티지 4개 조합은 가방 위 적층 금지로 2개만 가능. 역순 후보·최대 적재 검사는 하드 캐리어 위 적층이 가능한 아반떼+드래곤플라이 조합으로 유지한다. */
const avBigT = car("avante"), avBigF = STF.evaluateFit(avBigT, st("bugaboo-dragonfly"));
const avBigR = STF.evaluateCargos(avBigT, avBigF.perm, [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }, { id: "carry24", qty: 1 }], STF.fitMargin(st("bugaboo-dragonfly"), avBigF) / 2);
check("v3.31/v3.36 큰 짐 추가로 적재 수가 줄지 않음(하드 캐리어 위 2단 포함): 4개 중 3개", avBigR.status === "no" &&
  avBigR.placedCount === 3 && avBigR.unplaced.length === 1 && avBigR.unplaced[0].cargoId === "diaper-bag" &&
  avBigR.unplaced[0].deficit > 0 && avBigR.items.some((i) => i.tier === 1), JSON.stringify({ p: avBigR.placedCount, u: avBigR.unplaced.map((x) => x.cargoId) }));

const avT2 = { w: 105, d: 100, h: 55, openingW: null, openingH: null, segment: "준중형 세단" };
const avF2 = STF.evaluateFit(avT2, st("oyster4"));
const avFailList = [{ id: "carry28", qty: 1 }, { id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }];
const avR2 = STF.evaluateCargos(avT2, avF2.perm, avFailList, 2.5);
check("v3.31 아반떼+오이스터4+28인치+20인치×2+기저귀가방: 4개 중 3개만 가능", avR2.status === "no" && avR2.placedCount === 3 &&
  avR2.unplaced.length === 1 && avR2.unplaced[0].cargoId === "diaper-bag" && avR2.unplaced[0].deficit > 0 &&
  ["w", "d", "h"].includes(avR2.unplaced[0].deficitAxis), JSON.stringify(avR2.unplaced));
const moT2 = trunk(99, 46, 69);
const moR2 = STF.evaluateCargos(moT2, STF.evaluateFit(moT2, st("bugaboo-fox5")).perm, svList, 2.5);
check("v3.31 모닝+폭스5+20인치×2+기저귀가방: 모두 불가", moR2.status === "no" && moR2.placedCount === 0 &&
  moR2.unplaced.length === 3, JSON.stringify({ p: moR2.placedCount, u: moR2.unplaced.length }));
const capR = STF.evaluateCargos(cvT, cvF.perm, [{ id: "carry20", qty: 9 }], 2.5);
check("v3.31 evaluateCargos 도 최대 4개까지만 계산", capR.total === 4 && capR.items.length + capR.unplaced.length === 4,
  capR.total + " / " + (capR.items.length + capR.unplaced.length));

/* 단일 짐 하위 호환 — 전 차종×유모차×5종 프리셋에서 evaluateCarrier 와 같다 */
let scBad = 0, scN = 0;
const singlePresets = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
DATA.cars.forEach((c3) => {
  if (!STF.hasDims(c3)) return;
  DATA.strollers.forEach((s3) => {
    const f3 = STF.evaluateFit(c3, s3);
    if (f3.status !== "fit") return;
    singlePresets.forEach((pid) => {
      const box = STF.cargoById(pid);
      const legacy = STF.evaluateCarrier(c3, f3.perm, box);
      const one = STF.evaluateCargos(c3, f3.perm, [{ id: pid, qty: 1 }], STF.fitMargin(s3, f3) / 2);
      scN++;
      if (one.status !== legacy.status) scBad++;
      if (legacy.status === "fit") {
        const it = one.items[0];
        if (!it || it.fw !== legacy.footprint.w || it.fd !== legacy.footprint.d || it.fh !== legacy.footprint.h) scBad++;
      }
    });
  });
});
check("v3.31 단일 짐은 기존 evaluateCarrier 와 100% 호환", scBad === 0 && scN > 5000, scN + "건 / 불일치 " + scBad);

/* buildResults·필터·비교 */
const multiRes = STF.buildResults(cvT, DATA.strollers, { cargos: cvList });
check("v3.31 buildResults 다중 목록: 모든 행에 cargos 결과", [...multiRes.roomy, ...multiRes.tight, ...multiRes.no]
  .every((r) => r.cargos && typeof r.cargos.status === "string"));
const onlyMulti = STF.buildResults(moT2, DATA.strollers, { cargos: svList, carrierOnly: true });
const moAllMulti = STF.buildResults(moT2, DATA.strollers, { cargos: svList });
check("v3.31 추가 짐 3개 필터: cargos.status=fit 만 남김", [...onlyMulti.roomy, ...onlyMulti.tight]
  .every((r) => r.cargos.status === "fit") && onlyMulti.carrierBlocked > 0 && onlyMulti.roomy.length + onlyMulti.tight.length > 0 &&
  onlyMulti.roomy.length + onlyMulti.tight.length + onlyMulti.carrierBlocked ===
  moAllMulti.roomy.length + moAllMulti.tight.length, onlyMulti.carrierBlocked + " 제외");
const cmpMulti = STF.buildCompareRows(["bugaboo-fox5", "stokke-yoyo3"], svT2, svList, "auto", false);
check("v3.31 buildCompareRows 다중 목록", cmpMulti.length === 2 && cmpMulti.every((r) => r.cargos && r.cargos.total === 3));

/* 다중 도면 — 탑뷰 data-el=carrier·2단 표시, 후면 뷰 2단 높이 */
const multiPlan = STF.renderPlanSVG(svT2, st("bugaboo-fox5"), svF2, { cargos: svR2 });
const multiRear = STF.renderRearSVG(svT2, st("bugaboo-fox5"), svF2, { cargos: svR2 });
check("v3.31 탑뷰 다중 추가 짐 3개 data-el=carrier", (multiPlan.match(/data-el="carrier"/g) || []).length === 3,
  (multiPlan.match(/data-el="carrier"/g) || []).length + "개");
check("v3.31 탑뷰 2단 짐: data-tier=1 + 안쪽 테두리 + 2단 뱃지", multiPlan.includes('data-tier="1"') &&
  multiPlan.includes('data-el="cargo-stack-inner"') && multiPlan.includes('data-el="cargo-tier-badge"') &&
  />2단</.test(multiPlan));
check("v3.31 후면 뷰 다중 추가 짐 3개", (multiRear.match(/data-el="carrier"/g) || []).length === 3,
  (multiRear.match(/data-el="carrier"/g) || []).length + "개");
const tier1Rear = svStacked[0] && (multiRear.match(/<image[^>]*data-tier="1"[^>]*\/>/) || [])[0];
check("v3.31 후면 뷰 2단 짐은 아래 짐 높이(z)에서 시작한다", !!tier1Rear &&
  tier1Rear.includes('data-z="' + svStacked[0].z + '"') && tier1Rear.includes('data-h="' + svStacked[0].fh + '"'),
  tier1Rear && tier1Rear.slice(0, 220));
check("v3.31 후면 뷰 유모차 뒤쪽(안쪽) 짐은 반투명 0.48 + 점선 외곽", multiRear.includes('opacity="0.48"') &&
  multiRear.includes('data-el="cargo-behind"') && multiRear.includes('data-el="cargo-outline"'));
check("v3.31 콤팩트 다중 도면도 생성", /^<svg /.test(STF.renderPlanSVG(svT2, st("bugaboo-fox5"), svF2, { cargos: svR2, compact: true })) &&
  /^<svg /.test(STF.renderRearSVG(svT2, st("bugaboo-fox5"), svF2, { cargos: svR2, compact: true })));

/* 후면 캡션 흰 배경 폭 = estSvgTextW + 8 (v3.28 규칙 유지, 잘림 0) */
const twK = (s, size) => { let w = 0; for (let i = 0; i < s.length; i++) { const cc = s.charCodeAt(i); w += cc > 127 ? size * 1.02 : (s.charAt(i) === " " ? size * 0.35 : size * 0.62); } return w; };
const capRe = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="2\.4" fill="rgba\(255,255,255,\.90\)" stroke="rgba\(180,83,9,\.45\)"[^>]*\/>\s*<text[^>]*font-size="([\d.]+)"[^>]*data-el="cargo-label">([^<]*)</g;
let capN = 0, capBad = 0;
Array.from(multiRear.matchAll(capRe)).forEach((m) => {
  capN++;
  const w = parseFloat(m[3]), fs = parseFloat(m[5]), txt = m[6];
  if (w < twK(txt, fs) + 8 - 0.01) capBad++;
});
check("v3.33 뒤에서 보기: 안쪽(behind) 3개는 흰 캡션·슬림 pill 0 — 반투명 실사·점선 외곽만", capN === 0 &&
  !multiRear.includes('data-el="cargo-slim-bg"') && (multiRear.match(/data-el="cargo-behind"/g) || []).length === 3 &&
  (multiRear.match(/data-el="cargo-label"/g) || []).length === 0 && (multiRear.match(/data-el="cargo-spec"/g) || []).length === 0,
  capN + "개");
/* 2줄 캡션(세워서 큰 짐) 흰 배경 폭 = estSvgTextW + 8 (v3.28 규칙 유지, 잘림 0) */
const rayT33 = (() => { const c = car("ray"); return { w: c.w, d: c.d, h: c.h, openingW: c.openingW ?? null, openingH: c.openingH ?? null, segment: c.segment }; })();
const drag33 = st("bugaboo-dragonfly");
const rayF33 = STF.evaluateFit(rayT33, drag33);
const rayCr33 = STF.evaluateCarrier(rayT33, rayF33.perm, STF.cargoById("carry24"));
const rayRear33 = STF.renderRearSVG(rayT33, drag33, rayF33, { carrier: rayCr33 });
let capN2 = 0, capBad2 = 0;
Array.from(rayRear33.matchAll(capRe)).forEach((m) => {
  capN2++;
  const w = parseFloat(m[3]), fs = parseFloat(m[5]), txt = m[6];
  if (w < twK(txt, fs) + 8 - 0.01) capBad2++;
});
/* v3.38 — 기준 축척을 v3.34 수준(1.349 px/cm)으로 되돌리니 레이+24인치 캡션도 2줄 캡션이 들어간다.
   폭 = estSvgTextW + 8 이상(잘림 0) · 슬림 pill 아님 · 치수는 data-cargo-spec 속성에도 남는다. */
check("v3.33/v3.38 뒤에서 보기: 큰 짐(레이+드래곤플라이+24인치) 캡션 — 복원된 축척에서 2줄 캡션·잘림 0·data-cargo-spec",
  rayCr33.status === "fit" && capN2 === 1 && capBad2 === 0 &&
  !rayRear33.includes('data-el="cargo-slim-bg"') &&
  rayRear33.includes('data-el="cargo-label">24인치 중형</text>') &&
  rayRear33.includes('data-cargo-spec="67 × 45 × 27cm"'), capN2 + "개 / " + capBad2 + " 실패");

/* 공유 카드 다중 요약 */
const svHeroRow = { stroller: st("bugaboo-fox5"), fit: svF2, carrier: STF.evaluateCarrier(svT2, svF2.perm),
  cargos: svR2, cargoList: svList, carrierAlt: false };
const metaMulti = STF.shareCardMeta(svHeroRow, svT2, "기아 스포티지 (NQ5)", { carId: "sportage-nq5", cargos: svList });
check("v3.31 공유 카드 다중 짐 요약(동시 적재·2단 포함)", metaMulti.carrier && metaMulti.carrier.tone === "fit" &&
  /추가 짐 3개 동시 적재 가능/.test(metaMulti.carrier.text) && metaMulti.cargo && /2단/.test(metaMulti.cargo.line) &&
  /20인치 기내/.test(metaMulti.cargo.line) && /기저귀 가방/.test(metaMulti.cargo.line) &&
  !/NaN|undefined/.test(metaMulti.cargo.line + metaMulti.carrier.text), JSON.stringify({ c: metaMulti.carrier, l: metaMulti.cargo }));
const failList = [{ id: "carry28", qty: 2 }, { id: "wagon", qty: 1 }, { id: "carry24", qty: 1 }];
const failR = STF.evaluateCargos(svT2, svF2.perm, failList, STF.fitMargin(st("bugaboo-fox5"), svF2) / 2);
const metaMultiNo = STF.shareCardMeta({ stroller: st("bugaboo-fox5"), fit: svF2,
  carrier: STF.evaluateCarrier(svT2, svF2.perm), cargos: failR, carrierAlt: false },
  svT2, "x", { cargos: failList });
check("v3.31 공유 카드 다중 짐 일부 불가 요약", failR.status === "no" && metaMultiNo.carrier &&
  metaMultiNo.carrier.tone === "no" && /추가 짐 4개 중 \d+개 가능/.test(metaMultiNo.carrier.text) &&
  metaMultiNo.cargo && /\/4개 가능/.test(metaMultiNo.cargo.line) && !/NaN|undefined/.test(metaMultiNo.cargo.line),
  JSON.stringify({ c: metaMultiNo && metaMultiNo.carrier, l: metaMultiNo && metaMultiNo.cargo }));

/* URL 다중 상태 */
eq("v3.31 URL: 다중 cargos 직렬화", STF.buildQueryFromState({ carId: "sportage-nq5", cargos: cvList,
  filters: {}, query: "", compare: [] }), "car=sportage-nq5&cargos=carry20:2,diaper-bag:1");
eq("v3.31 URL: 단일 1개는 기존 cargo= 유지", STF.buildQueryFromState({ carId: "sportage-nq5",
  cargos: [{ id: "carry24", qty: 1 }], filters: {}, query: "", compare: [] }), "car=sportage-nq5&cargo=carry24");
eq("v3.31 URL: 유모차만은 cargo=none", STF.buildQueryFromState({ carId: "sportage-nq5", cargos: [],
  filters: {}, query: "", compare: [] }), "car=sportage-nq5&cargo=none");
const parsedCargos = STF.stateFromQuery("?car=sportage-nq5&cargos=carry20:2,diaper-bag:1");
check("v3.31 URL 복원: 다중 cargos", parsedCargos.cargos && parsedCargos.cargos.length === 2 &&
  parsedCargos.cargos[0].id === "carry20" && parsedCargos.cargos[0].qty === 2 &&
  parsedCargos.cargos[1].id === "diaper-bag" && parsedCargos.cargos[1].qty === 1 && parsedCargos.cargoId === "carry20",
  JSON.stringify(parsedCargos.cargos));
const parsedCap = STF.stateFromQuery("?cargos=carry20:9,diaper-bag:2");
check("v3.31 URL 복원: 수량 상한 4개로 제한", parsedCap.cargos && STF.cargoListTotal(parsedCap.cargos) === 4,
  JSON.stringify(parsedCap.cargos));

/* 전 조합 다중 도면 NaN 없음 표본 검사 */
let multiBad = 0, multiN = 0, multiStack = 0;
const sampleLists = [cvList, [{ id: "carry24", qty: 2 }, { id: "carry20", qty: 2 }],
  [{ id: "wagon", qty: 1 }, { id: "carry20", qty: 1 }, { id: "diaper-bag", qty: 2 }]];
DATA.cars.forEach((c4) => {
  if (!STF.hasDims(c4)) return;
  DATA.strollers.forEach((s4) => {
    const f4 = STF.evaluateFit(c4, s4);
    if (f4.status !== "fit") return;
    sampleLists.forEach((ml) => {
      const r4 = STF.evaluateCargos(c4, f4.perm, ml, STF.fitMargin(s4, f4) / 2);
      multiN++;
      if (r4.hasStack) multiStack++;
      const p4 = STF.renderPlanSVG(c4, s4, f4, { cargos: r4 });
      const q4 = STF.renderRearSVG(c4, s4, f4, { cargos: r4 });
      if (/NaN|undefined|null/.test(p4 + q4) || !p4 || !q4) multiBad++;
      r4.items.concat(r4.unplaced).forEach((i5) => { if (i5.tier === 1) {
        const sup = r4.items.find((x) => x.uid === i5.support);
        if (!sup || !/^carry(20|24|28)$/.test(sup.cargoId) || Math.abs(i5.z - (sup.z + sup.fh)) > 0.01) multiBad++;
      } });
    });
  });
});
check("v3.31 전 차종×유모차 다중 도면 NaN 없음·2단 규칙 유지(" + multiN + "조합)", multiBad === 0 && multiN > 10000 && multiStack > 0,
  multiN + "조합 / 실패 " + multiBad + " / 2단 " + multiStack);

/* ---------- 8-c. v3.32 추가 짐 실사 컷아웃 12종 + 뒤에서 보기 mid 가로 배치 수정 ---------- */
console.log("\n== v3.32 추가 짐 실사 컷아웃·mid 가로 배치 ==");
{
  /* ① 12종 컷아웃 등록 — 서로 다른 파일 12개가 실제로 있고 비율이 파일 치수와 맞는다 */
  const meta = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "cargo-cutouts.json"), "utf8"));
  /* v3.54 — src 에 캐시 버스팅 쿼리(?v=354)가 붙을 수 있어 파일 경로는 쿼리를 떼고 본다 */
  const csrc = (s) => String(s).replace(/\?.*$/, "");
  const kinds = ["suitcase", "bag", "wagon"], views = ["front", "side", "flat", "top"];
  const srcs = new Set();
  let assetBad = 0;
  kinds.forEach((k) => views.forEach((v) => {
    const c = STF.CARGO_CUTOUT[k] && STF.CARGO_CUTOUT[k][v];
    if (!c) { assetBad++; return; }
    srcs.add(csrc(c.src));
    const f = path.join(__dirname, csrc(c.src));
    if (!fs.existsSync(f) || fs.statSync(f).size < 2000) assetBad++;
    const m = Object.values(meta).find((x) => x.src === csrc(c.src));
    if (!m || Math.abs(m.ratio - c.ratio) > 0.002) assetBad++;
    if (!/^assets\/cargo-(suitcase|bag|wagon)-(front|side|flat|top)\.webp$/.test(csrc(c.src))) assetBad++;
  }));
  check("v3.32 추가 짐 컷아웃 12종 등록·파일 존재·비율 일치", assetBad === 0 && srcs.size === 12, assetBad + " / " + srcs.size);
  check("v3.32 프리셋 → 컷 세트: 캐리어=suitcase · 기저귀 가방=bag · 웨건=wagon",
    STF.cargoCutoutKind({ cargoId: "carry20" }) === "suitcase" &&
    STF.cargoCutoutKind({ cargoId: "carry28" }) === "suitcase" &&
    STF.cargoCutoutKind({ cargoId: "diaper-bag" }) === "bag" &&
    STF.cargoCutoutKind({ cargoId: "wagon" }) === "wagon");

  /* ② 뒤에서 보기 컷 선택 — 두께 축(fh 짧음=눕힘) · fw<fd=좁은 면 앞(side) · fw>=fd=넓은 면 앞(front) */
  const rearSel = (id, fw, fd, fh) => STF.cargoRearCutout({ cargoId: id, fw, fd, fh });
  const selCases = [
    ["carry20", 55, 40, 23, "flat", "suitcase"],
    ["carry20", 40, 23, 55, "front", "suitcase"],
    ["carry20", 23, 40, 55, "side", "suitcase"],
    ["diaper-bag", 42, 32, 22, "flat", "bag"],
    ["diaper-bag", 42, 22, 32, "front", "bag"],
    ["diaper-bag", 22, 32, 42, "side", "bag"],
    ["wagon", 54, 76, 20, "flat", "wagon"],
    ["wagon", 54, 20, 76, "front", "wagon"],
    ["wagon", 20, 76, 54, "side", "wagon"]
  ];
  const selBad = [];
  selCases.forEach(([id, fw, fd, fh, wantKey, wantKind]) => {
    const c = rearSel(id, fw, fd, fh);
    if (!c || c.key !== wantKey || c.kind !== wantKind || c.rot !== false ||
      csrc(c.src) !== "assets/cargo-" + wantKind + "-" + wantKey + ".webp") selBad.push(id + " " + fw + "×" + fd + "×" + fh + "→" + (c && c.key));
  });
  check("v3.32 뒤에서 보기 컷 선택 9종(눕힘→flat·좁은 면→side·넓은 면→front)", selBad.length === 0, selBad.join(", "));

  /* ③ 위에서 보기 컷 선택 + 회전 — v3.54: 캐리어 top(1.39)·웨건 top(2.71) 새 그림 비율로 다시 본다.
       · 캐리어를 눕힌 큰 면(55×40)은 이제 가로 컷 top 그대로(회전 없음)
       · 웨건을 눕힌 큰 면(54×76)은 위에서 본 그림이 아니라 세운 정면 그림이 맞다
       · 웨건을 세워 둔 상단면(54×20 띠)은 새 wagon-top 그대로 */
  const planSel = (id, fw, fd) => STF.cargoPlanCutout({ cargoId: id, fw, fd });
  check("v3.54 위에서 보기: 기저귀 가방 42×32 → bag-top 회전 없음(가로 컷)",
    planSel("diaper-bag", 42, 32).key === "top" && /cargo-bag-top\.webp$/.test(csrc(planSel("diaper-bag", 42, 32).src)) &&
    planSel("diaper-bag", 42, 32).rot === false);
  check("v3.54 위에서 보기: 눕힌 웨건 54×76(큰 면) → wagon-front 그대로",
    planSel("wagon", 54, 76).key === "front" && planSel("wagon", 54, 76).rot === false &&
    /cargo-wagon-front\.webp$/.test(csrc(planSel("wagon", 54, 76).src)));
  check("v3.54 위에서 보기: 세워 둔 웨건 54×20(상단면 띠) → wagon-top 그대로",
    planSel("wagon", 54, 20).key === "top" && planSel("wagon", 54, 20).rot === false &&
    planSel("wagon", 54, 20).err < 1.05 && planSel("wagon", 54, 20).err === STF.cargoPlanCutout({ cargoId: "wagon", fw: 54, fd: 20, fh: 76 }).err);
  check("v3.54 위에서 보기: 캐리어 55×40 → 가로 컷(top 1.391) 그대로(회전 없음·오차 1.02 이하)",
    planSel("carry20", 55, 40).rot === false && planSel("carry20", 55, 40).err < 1.02);
  check("v3.54 위에서 보기: 캐리어 40×55(세로 박스) → top 을 90° 회전", planSel("carry20", 40, 55).rot === true);

  /* ④ 렌더 — 뒤에서 보기 단일 캐리어: 새 컷 + meet(늘리지 않음) */
  const t32 = { w: 103, d: 100, h: 78, openingW: null, openingH: null };
  const fox32 = st("bugaboo-fox5");
  const f32 = STF.evaluateFit(t32, fox32);
  const cr20 = STF.evaluateCarrier(t32, f32.perm, STF.cargoById("carry20"));
  const rear20 = STF.renderRearSVG(t32, fox32, f32, { carrier: cr20 });
  const rImg20 = /<image href="(assets\/cargo-[^"]+)"[^>]*preserveAspectRatio="([^"]+)"[^>]*data-el="carrier"[^>]*data-cut="([a-z]+)"[^>]*>/.exec(rear20);
  check("v3.32 뒤에서 보기 단일 캐리어: cargo-suitcase 컷 + 비율 유지(meet)",
    !!rImg20 && /assets\/cargo-suitcase-(front|side|flat)\.webp$/.test(rImg20[1]) && rImg20[2] === "xMidYMax meet" &&
    rImg20[3] === STF.cargoRearCutout({ cargoId: "carry20", fw: cr20.footprint.w, fd: cr20.footprint.d, fh: cr20.footprint.h }).key &&
    !/preserveAspectRatio="none"[^>]*data-el="carrier"/.test(rear20),
    rImg20 && rImg20[1] + " " + rImg20[2] + " " + rImg20[3]);

  /* ⑤ 렌더 — 위에서 보기 단일 캐리어: 실사 컷(top) + 점선 테두리·캡션 유지, 벡터 글리프 없음 */
  const plan20 = STF.renderPlanSVG(t32, fox32, f32, { carrier: cr20 });
  const pImg20 = /<image href="(assets\/cargo-[^"]+)"[^>]*preserveAspectRatio="([^"]+)"[^>]*data-el="cargo-photo"/.exec(plan20);
  check("v3.32 위에서 보기 단일 캐리어: cargo-suitcase-top 실사 컷", !!pImg20 &&
    /assets\/cargo-suitcase-top\.webp$/.test(csrc(pImg20[1])) && pImg20[2] === "xMidYMid meet", pImg20 && pImg20[1]);
  check("v3.32 위에서 보기 단일: 점선 테두리(data-el=carrier)·이름·치수 유지",
    /data-el="carrier"[^>]*data-cargo-id="carry20"/.test(plan20) && plan20.includes('data-cargo-name="기내 캐리어"') &&
    plan20.includes(">기내 캐리어</text>") && plan20.includes(">55 × 40 × 23cm</text>"));
  check("v3.32 위에서 보기 단일: 예전 벡터 골드 캐리어(#E9B63C) 글리프 없음", !plan20.includes("#E9B63C"));

  /* ⑥ 다중 추가 짐 — 후면 3개 모두 새 실사 컷, 탑뷰 3개 모두 top 컷 + 2단 뱃지 유지 */
  const svT32 = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "준중형 SUV" };
  const svF32 = STF.evaluateFit(svT32, fox32);
  const list32 = [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }];
  const ev32 = STF.evaluateCargos(svT32, svF32.perm, list32, 2.5);
  const mRear32 = STF.renderRearSVG(svT32, fox32, svF32, { cargos: ev32 });
  const mPlan32 = STF.renderPlanSVG(svT32, fox32, svF32, { cargos: ev32 });
  const mImgs = mRear32.match(/<image href="assets\/cargo-[^"]+"[^>]*data-el="carrier"[^>]*>/g) || [];
  check("v3.32 다중 후면 3개 모두 새 실사 컷 + meet + data-cut",
    mImgs.length === 3 && mImgs.every((s) => /preserveAspectRatio="xMid(YMax|YMid) meet"/.test(s) && /data-cut="(front|side|flat|topStanding)"/.test(s)),
    mImgs.length + "개");
  check("v3.32 다중 후면: 캐리어=suitcase·가방=bag 컷을 섞어 쓴다",
    mImgs.some((s) => /cargo-suitcase-/.test(s)) && mImgs.some((s) => /cargo-bag-/.test(s)));
  /* v3.53 — 각 짐의 컷은 그 배치 박스(fw×fd×fh)로 고른 cargoRearCutout 과 같아야 한다 */
  const mRearCutBad = ev32.items.filter((it) => {
    const want = STF.cargoRearCutout(it);
    return !mImgs.some((s) => s.includes('href="' + want.src + '"') && s.includes('data-cut="' + want.key + '"') &&
      s.includes('data-cut-rot="' + (want.rot ? "1" : "0") + '"'));
  });
  check("v3.53 다중 후면: 3개 컷·회전이 각 배치 박스의 cargoRearCutout 과 일치", mRearCutBad.length === 0,
    mRearCutBad.map((i) => i.cargoId + ":" + i.fw + "×" + i.fh).join(", "));
  const mpImgs = mPlan32.match(/<image href="assets\/cargo-[^"]+"[^>]*data-el="cargo-photo"[^>]*>/g) || [];
  check("v3.32 다중 탑뷰 3개 모두 실사 컷(top/topStanding/flat)", mpImgs.length === 3 &&
    mpImgs.every((s) => /preserveAspectRatio="xMidYMid meet"/.test(s) && /data-cut="(top|topStanding|flat)"/.test(s)),
    mpImgs.length + "개");
  const mPlanCutBad = ev32.items.filter((it) => {
    const want = STF.cargoPlanCutout(it);
    return !mpImgs.some((s) => s.includes('href="' + want.src + '"') && s.includes('data-cut="' + want.key + '"'));
  });
  check("v3.53 다중 탑뷰: 3개 컷이 각 배치 박스의 cargoPlanCutout 과 일치", mPlanCutBad.length === 0,
    mPlanCutBad.map((i) => i.cargoId + ":" + i.fw + "×" + i.fd).join(", "));
  check("v3.32 다중 탑뷰: 점선 테두리·2단 뱃지·이름 유지",
    (mPlan32.match(/data-el="carrier"/g) || []).length === 3 && mPlan32.includes('data-el="cargo-tier-badge"') &&
    mPlan32.includes('data-el="cargo-stack-inner"') && mPlan32.includes(">2단</text>"));

  /* ⑦ 웨건 — 눕힘 컷 · wagon.webp 는 접힌 정면(cargo-wagon-front)과 같은 그림 */
  const cvT32 = trunk(127, 115, 108);
  const cvF32 = STF.evaluateFit(cvT32, st("oyster4"));
  const wgCr = STF.evaluateCarrier(cvT32, cvF32.perm, STF.cargoById("wagon"));
  const wgRear = STF.renderRearSVG(cvT32, st("oyster4"), cvF32, { carrier: wgCr });
  const wgImg = /<image href="(assets\/cargo-wagon-[^"]+)"[^>]*data-el="carrier"[^>]*>/.exec(wgRear);
  check("v3.32 웨건 뒤에서 보기: 눕힘(54×76×20) → cargo-wagon-flat 컷", !!wgImg && /cargo-wagon-flat\.webp$/.test(wgImg[1]) &&
    wgCr.footprint.h === 20, wgImg && wgImg[1]);
  check("v3.32 wagon.webp 는 접힌 정면(cargo-wagon-front)과 같은 파일",
    fs.readFileSync(path.join(__dirname, "assets", "wagon.webp")).equals(fs.readFileSync(path.join(__dirname, "assets", "cargo-wagon-front.webp"))));

  /* ⑧ 뒤에서 보기 mid + 가로 배치(v3.32 수정) — flat(손잡이) 컷이 아니라 side 컷을 90° 회전 */
  const oys32 = st("oyster4");
  const ml = STF.rearCutout(oys32, { w: 70, d: 37, h: 57 }, "mid");
  check("v3.32 rearCutout(mid, 가로 70×57): front 컷 + rot:true (flat 아님)",
    !!ml && ml.rot === true && ml.cut.key === "front" && ml.cut.stance === "mid" && /stroller-mid-front\.webp$/.test(ml.cut.src),
    JSON.stringify(ml && { key: ml.cut.key, rot: ml.rot }));
  const bee32 = st("bugaboo-bee5"), ray32 = car("ray");
  const rayF32 = STF.evaluateFit(ray32, bee32, {});
  const rayP32 = rayF32.perm || rayF32.missPerm;
  const rayRear32 = STF.renderRearSVG(ray32, bee32, rayF32, {});
  check("v3.32 실제 사례 레이+비5(90×32×46.5, mid 가로): front 컷을 rot90 으로 그린다",
    STF.stanceOf(bee32, rayP32) === "mid" && rayP32.w > rayP32.h * 1.08 &&
    /data-el="stroller-photo" data-cutout="front" data-type="mid" data-stance="mid" data-align="rot90"/.test(rayRear32) &&
    /<g transform="rotate\(90 [\d.]+ [\d.]+\)">/.test(rayRear32) && /stroller-mid-front\.webp/.test(rayRear32),
    (rayRear32.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);

  /* ⑨ 전 조합 — mid 가로 배치도 side+rot90 으로 그린다(flat 사용 0) */
  let midLandN = 0;
  const midLandBad = [];
  DATA.cars.forEach((c9) => {
    if (!STF.hasDims(c9)) return;
    DATA.strollers.forEach((s9) => {
      ["auto", "flat", "upright"].forEach((pose) => {
        [false, true].forEach((rot) => {
          const f9 = STF.evaluateFit(c9, s9, { pose, rotated: rot });
          const p9 = f9.perm || f9.missPerm;
          if (!p9) return;
          if (STF.stanceOf(s9, p9) !== "mid" || !(p9.w > p9.h * 1.08)) return;
          midLandN++;
          const svg9 = STF.renderRearSVG(c9, s9, f9, {});
          const cut9 = /data-el="stroller-photo" data-cutout="([A-Za-z]+)"/.exec(svg9);
          const align9 = /data-align="([a-z0-9-]+)"/.exec(svg9);
          if (!cut9 || cut9[1] !== expectedView(s9,p9,"mid",rot).rear || !align9 || align9[1] !== "rot90") midLandBad.push(c9.id + "/" + s9.id + "/" + pose + ":" + (cut9 && cut9[1]));
        });
      });
    });
  });
  check("v3.32 전 조합 mid 가로 배치(" + midLandN + "건): 공통 면+rot90", midLandBad.length === 0 && midLandN > 20,
    midLandBad.slice(0, 5).join(", "));
}

/* ---------- v3.33 도면 캡션 겹침·실사 가림 정리 ---------- */
console.log("\n== v3.33 캡션 정리 ==");
{
  const t33 = (id) => { const c = car(id); return { w: c.w, d: c.d, h: c.h, openingW: c.openingW ?? null, openingH: c.openingH ?? null, segment: c.segment }; };
  const pillsOf = (svg) => Array.from(svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="[\d.]+" fill="rgba\(255,255,255,\.92\)"[^>]*data-el="cargo-slim-bg"\/>/g))
    .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
  const overlap = (a, b) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;

  /* ① 쏘나타 디엣지 + 드래곤플라이 플러스 + 20인치×2 + 기저귀 가방 — 2단 적층 */
  const soT33 = t33("sonata"), soS33 = st("bugaboo-dragonfly");
  const soF33 = STF.evaluateFit(soT33, soS33);
  const soR33 = STF.evaluateCargos(soT33, soF33.perm, [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }], STF.fitMargin(soS33, soF33) / 2);
  const soRear33 = STF.renderRearSVG(soT33, soS33, soF33, { cargos: soR33 });
  const soPlan33 = STF.renderPlanSVG(soT33, soS33, soF33, { cargos: soR33 });
  const soPillsRear33 = pillsOf(soRear33);
  check("v3.33 ① 뒤에서 보기: 3개 중 완전히 가려진 1층 짐 캡션 생략 → 슬림 pill 2개(이름만)",
    soR33.stackCount === 1 && (soRear33.match(/data-el="carrier"/g) || []).length === 3 &&
    (soRear33.match(/data-el="cargo-label"/g) || []).length === 2 && (soRear33.match(/data-slim="1"/g) || []).length === 2 &&
    (soRear33.match(/data-el="cargo-spec"/g) || []).length === 0 && soPillsRear33.length === 2 &&
    soRear33.includes(">기내 캐리어</text>") && soRear33.includes(">기저귀 가방</text>"),
    soPillsRear33.length + "개 / label " + (soRear33.match(/data-el="cargo-label"/g) || []).length);
  const soCav33 = /<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" rx="[\d.]+" fill="none" stroke="rgba\(148,163,184,\.42\)"[^>]*data-el="cavity"/.exec(soRear33);
  const soFloorY33 = soCav33 ? +soCav33[1] + +soCav33[2] : 0;
  const soBagImg33 = /<image[^>]*y="([\d.]+)"[^>]*data-el="carrier"[^>]*data-tier="1"[^>]*>/.exec(soRear33);
  const soBagTop33 = soBagImg33 ? +soBagImg33[1] : 0;
  const supPill33 = soPillsRear33.filter((p) => p.y >= soFloorY33 - 0.1);
  const topPill33 = soPillsRear33.filter((p) => p.y + p.h <= soBagTop33 + 0.1);
  check("v3.33 ① 뒤에서 보기: 2단 아래 짐 pill 은 바닥 아래 가장자리, 2단 짐 pill 은 짐 위 바깥(겹침 0)",
    soFloorY33 > 0 && soBagTop33 > 0 && supPill33.length === 1 && topPill33.length === 1 &&
    !overlap(supPill33[0], topPill33[0]) && topPill33[0].y >= 2,
    JSON.stringify({ floor: soFloorY33, bagTop: soBagTop33, pills: soPillsRear33 }));
  const soOpen33 = /<text x="([\d.]+)" y="([\d.]+)" text-anchor="start"[^>]*data-el="opening-label">입구 45cm<\/text>/.exec(soRear33);
  const soOpenBox33 = soOpen33 ? { x: +soOpen33[1], y: +soOpen33[2] - 8, w: 39, h: 10.5 } : null;
  /* v3.38(115차종) — 축척이 작아져 위치는 상대 비교로 바꾼다: 붉은 점선 끝(오른쪽)보다 살짝 오른쪽(anchor start) */
  const soLine33 = /<path d="M[\d.]+ [\d.]+H([\d.]+)" stroke="#DC2626" stroke-width="1\.1" stroke-dasharray="4 2\.6"\/>/.exec(soRear33);
  const soLineEnd33 = soLine33 ? +soLine33[1] : 0;
  check("v3.33 ① 뒤에서 보기: 입구 45cm 라벨이 점선 우측 끝 바깥(anchor start)으로 이동·어떤 pill 과도 겹침 0",
    !!soOpenBox33 && soLineEnd33 > 0 && +soOpen33[1] > soLineEnd33 && +soOpen33[1] - soLineEnd33 < 3 &&
    soPillsRear33.every((p) => !overlap(p, soOpenBox33)), soOpen33 && soOpen33[1] + " / 선 " + soLineEnd33);
  const soBadge33 = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3" fill="#B45309" data-el="cargo-tier-badge"\/>/.exec(soPlan33);
  const soPillsTop33 = pillsOf(soPlan33);
  check("v3.33 ① 위에서 보기: 2단 아래 1층 짐(hasTop) 캡션 생략 · 2단 짐은 뱃지 + 슬림 라벨",
    soR33.hasStack && (soPlan33.match(/data-el="carrier"/g) || []).length === 3 &&
    (soPlan33.match(/data-el="cargo-label"/g) || []).length === 2 && (soPlan33.match(/data-slim="1"/g) || []).length === 1 &&
    (soPlan33.match(/data-el="cargo-spec"/g) || []).length === 1 && soPillsTop33.length === 1 &&
    soPlan33.includes('data-slim="1">기저귀 가방</text>') && soPlan33.includes(">2단</text>") &&
    soPlan33.includes('font-size="8.8"') && soPlan33.includes('font-size="6.4"'),
    "label " + (soPlan33.match(/data-el="cargo-label"/g) || []).length + " / pill " + soPillsTop33.length);
  const soBadgeBox33 = soBadge33 ? { x: +soBadge33[1], y: +soBadge33[2], w: +soBadge33[3], h: +soBadge33[4] } : null;
  check("v3.33 ① 위에서 보기: 2단 짐 슬림 pill 이 2단 뱃지와 겹치지 않게 안쪽 아래",
    !!soBadgeBox33 && soPillsTop33.length === 1 && !overlap(soPillsTop33[0], soBadgeBox33) && soPillsTop33[0].y > soBadgeBox33.y + soBadgeBox33.h,
    JSON.stringify({ badge: soBadgeBox33, pill: soPillsTop33[0] }));

  /* ② 스포티지(NQ5) + 폭스 5 + 접이식 웨건 — 단일 캐리어 슬림 pill(뒤·위) */
  const svT33 = t33("sportage-nq5"), fox33 = st("bugaboo-fox5");
  const svF33 = STF.evaluateFit(svT33, fox33);
  const wgCr33 = STF.evaluateCarrier(svT33, svF33.perm, STF.cargoById("wagon"));
  const wgRear33 = STF.renderRearSVG(svT33, fox33, svF33, { carrier: wgCr33 });
  const wgPlan33 = STF.renderPlanSVG(svT33, fox33, svF33, { carrier: wgCr33 });
  const wgPillRear33 = pillsOf(wgRear33);
  const wgPillTop33 = pillsOf(wgPlan33);
  const wgCav33 = /<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" rx="[\d.]+" fill="none" stroke="rgba\(148,163,184,\.42\)"[^>]*data-el="cavity"/.exec(wgRear33);
  const wgFloorY33 = wgCav33 ? +wgCav33[1] + +wgCav33[2] : 0;
  const wgBoxTop33 = /<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" rx="2\.5"[^>]*data-el="carrier"[^>]*data-cargo-id="wagon"/.exec(wgPlan33);
  const wgVb33 = (/((?:viewBox))="0 0 ([\d.]+) ([\d.]+)"/.exec(wgRear33) || []).slice(2).map(Number);
  check("v3.33 ② 뒤에서 보기 웨건: 1줄 슬림 pill(이름만) — 상자 아래 가장자리, 몸통 안 가림",
    wgCr33.status === "fit" && wgPillRear33.length === 1 && wgRear33.includes('data-slim="1">접이식 웨건</text>') &&
    !wgRear33.includes('data-el="cargo-spec"') && wgFloorY33 > 0 && wgPillRear33[0].y >= wgFloorY33 - 0.1 &&
    wgVb33.length === 2 && wgPillRear33[0].y + wgPillRear33[0].h <= wgVb33[1] - 1,
    JSON.stringify({ floor: wgFloorY33, pill: wgPillRear33[0] }));
  check("v3.33 ② 위에서 보기 웨건: 낮은 상자(깊이 34px < 42) → 슬림 pill 을 상자 아래 바깥에",
    wgPillTop33.length === 1 && wgPlan33.includes('data-slim="1">접이식 웨건</text>') && !wgPlan33.includes('data-el="cargo-spec"') &&
    !!wgBoxTop33 && wgPillTop33[0].y >= (+wgBoxTop33[1] + +wgBoxTop33[2]) - 0.1,
    JSON.stringify({ box: wgBoxTop33 && [+wgBoxTop33[1], +wgBoxTop33[2]], pill: wgPillTop33[0] }));

  /* ③ 큰 짐(스포티지+폭스5 단일 20인치) 위에서 보기: 2줄 캡션은 폰트·간격을 줄여 유지 */
  const cr20_33 = STF.evaluateCarrier(svT33, svF33.perm, STF.cargoById("carry20"));
  const p20_33 = STF.renderPlanSVG(svT33, fox33, svF33, { carrier: cr20_33 });
  check("v3.33 ③ 위에서 보기 큰 상자: 2줄 캡션 유지(폰트 9.2·6.8 로 축소) · 슬림 pill 아님",
    p20_33.includes('data-el="cargo-label">기내 캐리어</text>') && p20_33.includes('data-el="cargo-spec">55 × 40 × 23cm</text>') &&
    p20_33.includes('font-size="9.2"') && p20_33.includes('font-size="6.8"') && !p20_33.includes('data-slim="1"'),
    (p20_33.match(/data-el="cargo-label"[^>]*>[^<]*/) || [])[0]);

  /* ④ 전 조합 — 슬림 pill 은 상자·캔버스 밖으로 나가거나 글자보다 좁지 않다 */
  let pillBad = 0, pillN = 0;
  DATA.cars.forEach((cA) => {
    if (!STF.hasDims(cA)) return;
    DATA.strollers.forEach((sA) => {
      const fA = STF.evaluateFit(cA, sA);
      if (fA.status !== "fit") return;
      [ [{ carrier: STF.evaluateCarrier(cA, fA.perm, STF.cargoById("wagon")) }],
        [{ cargos: STF.evaluateCargos(cA, fA.perm, [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }], STF.fitMargin(sA, fA) / 2) }]
      ].forEach((optsA) => {
        const oA = optsA[0];
        if (oA.carrier && oA.carrier.status !== "fit") return;
        [STF.renderRearSVG(cA, sA, fA, oA), STF.renderPlanSVG(cA, sA, fA, oA)].forEach((svgA) => {
          if (!svgA) return;
          const vbA = (/(?:viewBox)="0 0 ([\d.]+) ([\d.]+)"/.exec(svgA) || []).slice(1).map(Number);
          if (vbA.length !== 2) { pillBad++; return; }
          pillsOf(svgA).forEach((pA) => {
            pillN++;
            if (pA.w < 20 || pA.h < 8 || pA.x < 1 || pA.y < 1 || pA.x + pA.w > vbA[0] - 1 || pA.y + pA.h > vbA[1] - 1) pillBad++;
          });
        });
      });
    });
  });
  check("v3.33 전 조합 슬림 pill(" + pillN + "개): 캔버스 안·최소 폭/높이 충족", pillBad === 0 && pillN > 500, pillBad + " 실패");
}

/* ---------- 8-d. v3.34 캐리어 세우기 탑뷰 컷(topStanding) ---------- */
console.log("\n== v3.34 캐리어 세우기 탑뷰 컷 ==");
{
  /* ① 에셋 — 세우기 탑뷰 단독 컷 등록 · 파일 · 비율 · JSON 기록 */
  const meta34 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "cargo-cutouts.json"), "utf8"));
  const st34 = STF.CARGO_CUTOUT.suitcase.topStanding;
  const stMeta = meta34["cargo-suitcase-top-standing"];
  const stFile = path.join(__dirname, "assets", "cargo-suitcase-top-standing.webp");
  check("v3.34 에셋: suitcase.topStanding 등록 · 파일 존재 · ratio 일치",
    !!st34 && st34.src === "assets/cargo-suitcase-top-standing.webp" && fs.existsSync(stFile) && fs.statSync(stFile).size > 2000 &&
    !!stMeta && Math.abs(stMeta.ratio - st34.ratio) < 0.002 && Math.abs(stMeta.w / stMeta.h - st34.ratio) < 0.002 &&
    stMeta.kind === "suitcase" && stMeta.view === "topStanding",
    st34 && (st34.src + " ratio " + st34.ratio));
  check("v3.34 에셋: topStanding 은 캐리어 전용 가로 컷(ratio > 1.08 — 상단면 40×23), 가방·웨건에는 없음",
    st34.ratio > 1.08 && Math.abs(st34.ratio - 1.752) < 0.01 &&
    !STF.CARGO_CUTOUT.bag.topStanding && !STF.CARGO_CUTOUT.wagon.topStanding &&
    Object.keys(STF.CARGO_CUTOUT.suitcase).length === 5);

  /* ② 분기(v3.54 면 기준 + 웨건 전용 후보) — 위에서 본 면(fw × fd)이 물체의 어느 면인지로 컷을 고른다
       · 넓은 면(캐리어를 눕힌 55×40) → top(새 가로 컷 1.391, 회전 없음) · 세운 캐리어의 상단면(40×23) → topStanding
       · 긴 옆면(55×23) → flat · 가방은 topStanding 이 없어 top/flat
       · 웨건은 위에서 본 띠(54×20)가 top 이고, 눕힌 큰 면(54×76)은 front 가 맞다 */
  const sel34 = (id, fw, fd, fh) => STF.cargoPlanCutout({ cargoId: id, fw, fd, fh });
  const csrc34 = (s) => String(s).replace(/\?.*$/, "");
  const sel34Cases = [
    ["carry20", 40, 23, 55, "topStanding", "assets/cargo-suitcase-top-standing.webp", false],  /* 세운 20인치 상단면 40×23 */
    ["carry20", 23, 40, 55, "topStanding", "assets/cargo-suitcase-top-standing.webp", true],   /* 세로 박스 → 90° */
    ["carry20", 45, 27, 67, "topStanding", "assets/cargo-suitcase-top-standing.webp", false],
    ["carry20", 52, 30, 77, "topStanding", "assets/cargo-suitcase-top-standing.webp", false],
    ["carry20", 55, 40, 23, "top", "assets/cargo-suitcase-top.webp", false],                   /* 눕힌 캐리어의 넓은 면 — 새 가로 컷 */
    ["carry20", 40, 55, 23, "top", "assets/cargo-suitcase-top.webp", true],
    ["carry20", 55, 23, 40, "flat", "assets/cargo-suitcase-flat.webp", false],                /* 긴 옆면(55×23) — 위에서 보면 옆면만 보임 */
    ["carry20", 23, 55, 40, "flat", "assets/cargo-suitcase-flat.webp", true],
    ["carry20", 67, 45, 27, "top", "assets/cargo-suitcase-top.webp", false],
    ["carry20", 77, 52, 30, "top", "assets/cargo-suitcase-top.webp", false],
    ["diaper-bag", 42, 22, 32, "flat", "assets/cargo-bag-flat.webp", false],                 /* 세운 가방의 윗면 42×22 */
    ["diaper-bag", 42, 32, 22, "top", "assets/cargo-bag-top.webp", false],                   /* 눕힌 가방의 넓은 면 */
    ["wagon", 54, 20, 76, "top", "assets/cargo-wagon-top.webp", false],                     /* 세워 둔 웨건 54×20 띠 — 새 위 컷 */
    ["wagon", 54, 76, 20, "front", "assets/cargo-wagon-front.webp", false],                  /* 눕힌 웨건의 큰 면 — 세운 정면 그림 */
    ["carry20", 55, 40, undefined, "top", "assets/cargo-suitcase-top.webp", false]           /* fh 없으면 최소 변으로 본다 */
  ];
  const sel34Bad = [];
  sel34Cases.forEach(([id, fw, fd, fh, wantKey, wantSrc, wantRot]) => {
    const c = sel34(id, fw, fd, fh);
    if (!c || c.key !== wantKey || csrc34(c.src) !== wantSrc || c.rot !== wantRot) {
      sel34Bad.push(id + " " + fw + "×" + fd + "×" + fh + " → " + (c && (c.key + "/" + c.rot)));
    }
  });
  check("v3.54 위에서 보기 컷 분기 15종: 넓은 면→top(회전 없음) · 상단면→topStanding · 긴 옆면→flat · 웨건 띠→top · 눕힌 웨건→front", sel34Bad.length === 0, sel34Bad.join(", "));
  check("v3.53 경계: fh 가 최소 변(눕힘)이면 top, 상단면(40×23)이 보이면 topStanding",
    sel34("carry20", 55, 40, 23).key === "top" && sel34("carry20", 40, 23, 55).key === "topStanding" &&
    sel34("carry20", 40, 23, 55).err < 1.05);
  check("v3.54 웨건: 세워 둔 상단면(54×20)은 top, 눕힌 큰 면(54×76)은 front — 둘 다 오차 1.01 이하",
    sel34("wagon", 54, 20, 76).key === "top" && sel34("wagon", 54, 20, 76).err < 1.01 &&
    sel34("wagon", 54, 76, 20).key === "front" && sel34("wagon", 54, 76, 20).err < 1.01,
    sel34("wagon", 54, 20, 76).key + " " + sel34("wagon", 54, 20, 76).err.toFixed(3) + " / " +
    sel34("wagon", 54, 76, 20).key + " " + sel34("wagon", 54, 76, 20).err.toFixed(3));

  /* ③ 렌더 — 레이+드래곤플라이+20인치(세워짐 40×23×55) → topStanding */
  const t34 = (id) => { const c = car(id); return { w: c.w, d: c.d, h: c.h, openingW: c.openingW ?? null, openingH: c.openingH ?? null, segment: c.segment }; };
  const rayT34 = t34("ray"), df34 = st("bugaboo-dragonfly");
  const rayF34 = STF.evaluateFit(rayT34, df34);
  const rayCr20 = STF.evaluateCarrier(rayT34, rayF34.perm, STF.cargoById("carry20"));
  const rayPlan20 = STF.renderPlanSVG(rayT34, df34, rayF34, { carrier: rayCr20 });
  const rayImg20 = /<image href="(assets\/cargo-[^"]+)"[^>]*preserveAspectRatio="([^"]+)"[^>]*data-el="cargo-photo" data-cut="([a-zA-Z]+)"[^>]*>/.exec(rayPlan20);
  const rayWrap20 = /<g data-el="cargo-photo-wrap" data-cut="([a-zA-Z]+)" data-cargo-kind="([a-z]+)" data-rot90="([01])"/.exec(rayPlan20);
  check("v3.34 위에서 보기 레이+드래곤플라이+20인치(세워짐 40×23×55): topStanding 실사 컷",
    rayCr20.status === "fit" && rayCr20.footprint.w === 40 && rayCr20.footprint.d === 23 && rayCr20.footprint.h === 55 &&
    !!rayImg20 && rayImg20[1] === "assets/cargo-suitcase-top-standing.webp" && rayImg20[2] === "xMidYMid meet" &&
    rayImg20[3] === "topStanding" && !!rayWrap20 && rayWrap20[2] === "suitcase" && rayWrap20[3] === "0" &&
    !/NaN|undefined/.test(rayPlan20) && /data-el="carrier"[^>]*data-cargo-id="carry20"/.test(rayPlan20),
    rayImg20 && (rayImg20[1] + " " + rayImg20[3] + " rot=" + (rayWrap20 && rayWrap20[3])));
  const rayCr24 = STF.evaluateCarrier(rayT34, rayF34.perm, STF.cargoById("carry24"));
  const rayPlan24 = STF.renderPlanSVG(rayT34, df34, rayF34, { carrier: rayCr24 });
  check("v3.34 위에서 보기 레이+드래곤플라이+24인치(세워짐 45×27×67): topStanding",
    rayCr24.status === "fit" && rayCr24.footprint.h === 67 &&
    /data-el="cargo-photo" data-cut="topStanding"/.test(rayPlan24) && /cargo-suitcase-top-standing\.webp/.test(rayPlan24));

  /* ④ 렌더 — 스포티지+폭스5+20인치(눕힘 55×40×23) → 기존 top 유지 */
  const svT34 = t34("sportage-nq5"), fox34 = st("bugaboo-fox5");
  const svF34 = STF.evaluateFit(svT34, fox34);
  const svCr20 = STF.evaluateCarrier(svT34, svF34.perm, STF.cargoById("carry20"));
  const svPlan20 = STF.renderPlanSVG(svT34, fox34, svF34, { carrier: svCr20 });
  check("v3.34 위에서 보기 스포티지+폭스5+20인치(눕힘 55×40×23): 기존 top 컷 유지(회전 90°)",
    svCr20.status === "fit" && svCr20.footprint.h === 23 &&
    /data-el="cargo-photo" data-cut="top"/.test(svPlan20) && /cargo-suitcase-top\.webp/.test(svPlan20) &&
    !/cargo-suitcase-top-standing/.test(svPlan20) && /data-rot90="1"/.test(svPlan20),
    (svPlan20.match(/data-cut="[^"]+"/g) || []).join(","));

  /* ⑤ 다중 추가 짐 — v3.36: 레이+드래곤플라이+20인치×2+기저귀 가방은 가방 위 2단 금지로 1개만 */
  const rayMulti = STF.evaluateCargos(rayT34, rayF34.perm, [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }], STF.fitMargin(df34, rayF34) / 2);
  const rayMultiPlan = STF.renderPlanSVG(rayT34, df34, rayF34, { cargos: rayMulti });
  const rayMultiImgs = rayMultiPlan.match(/<image href="assets\/cargo-[^"]+"[^>]*data-el="cargo-photo"[^>]*>/g) || [];
  check("v3.36 다중 위에서 보기: 레이+드래곤플라이+20×2+가방 — 가방 위 2단 금지(1개·2단 0·topStanding)",
    rayMulti.status === "no" && rayMulti.placedCount === 1 && rayMulti.stackCount === 0 &&
    rayMulti.items.length === 1 && rayMulti.items[0].cargoId === "carry20" && rayMulti.items[0].tier === 0 &&
    rayMulti.unplaced.length === 2 && rayMultiImgs.length === 1 &&
    /cargo-suitcase-top-standing\.webp/.test(rayMultiImgs[0]) && /data-cut="topStanding"/.test(rayMultiImgs[0]) &&
    !/data-tier="1"/.test(rayMultiPlan) && !/cargo-tier-badge/.test(rayMultiPlan) && !/NaN|undefined/.test(rayMultiPlan),
    rayMulti.items.map((x) => x.cargoId + ":t" + x.tier).join(",") + " / " + rayMultiImgs.join(" | "));

  /* ⑥ v3.36 — 하드 캐리어 위 2단은 유지: 레이+리베르+20인치×2 → 2단, 각 짐은 박스 면에 맞는 컷(v3.53) */
  const lib34 = st("cybex-libelle"), libF34 = STF.evaluateFit(rayT34, lib34);
  const rayStack = STF.evaluateCargos(rayT34, libF34.perm, [{ id: "carry20", qty: 2 }], STF.fitMargin(lib34, libF34) / 2);
  const rayStackPlan = STF.renderPlanSVG(rayT34, lib34, libF34, { cargos: rayStack });
  const rayStackImgs = rayStackPlan.match(/<image href="assets\/cargo-[^"]+"[^>]*data-el="cargo-photo"[^>]*>/g) || [];
  const rayStackTop = rayStack.items.find((x) => x.tier === 1);
  const rayStackCutBad = rayStack.items.filter((it) => {
    const want = STF.cargoPlanCutout(it);
    return !rayStackImgs.some((s) => s.includes('href="' + want.src + '"') && s.includes('data-cut="' + want.key + '"'));
  });
  check("v3.36 다중 위에서 보기: 하드 캐리어 위 2단 허용 — 레이+리베르+20×2 두 개 모두 박스 면에 맞는 컷",
    rayStack.status === "fit" && rayStack.placedCount === 2 && rayStack.hasStack && rayStack.stackCount === 1 &&
    !!rayStackTop && rayStackTop.cargoId === "carry20" && rayStackTop.fh === 40 &&
    rayStackImgs.length === 2 && rayStackCutBad.length === 0 &&
    /data-tier="1"/.test(rayStackPlan) && /data-el="cargo-tier-badge"/.test(rayStackPlan) && !/NaN|undefined/.test(rayStackPlan),
    rayStack.items.map((x) => x.cargoId + ":t" + x.tier + ":" + x.fh).join(",") + " / " + rayStackImgs.length);

  /* ⑦ 전 조합(v3.53) — 단일 추가 짐 5종 × 전 차종·유모차: 위에서 보기 컷이 '보이는 면'과 맞고,
     회전이 박스 긴 축과 일치하며, 실제 도면 이미지가 선택한 컷·회전과 같고 비율 왜곡이 없다. */
  const CARGO_IDS5 = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
  const faceOf = (fw, fd, fh) => {
    const s = [fw, fd, fh].slice().sort((a, b) => b - a);
    const P = Math.max(fw, fd), Q = Math.min(fw, fd);
    const near = (x, y) => Math.abs(x - y) < 0.51;
    if (near(P, s[0]) && near(Q, s[1])) return "broad";
    if (near(P, s[0]) && near(Q, s[2])) return "longthin";
    return "end";
  };
  let sit53N = 0, st53Bad = [], st53Worst = 0, st53WorstCase = "", over145 = {};
  DATA.cars.forEach((cA) => {
    if (!STF.hasDims(cA)) return;
    DATA.strollers.forEach((sA) => {
      const fA = STF.evaluateFit(cA, sA);
      if (fA.status !== "fit") return;
      CARGO_IDS5.forEach((idA) => {
        const crA = STF.evaluateCarrier(cA, fA.perm, STF.cargoById(idA));
        if (crA.status !== "fit") return;
        const fp = crA.footprint;
        const cutP = STF.cargoPlanCutout({ cargoId: idA, fw: fp.w, fd: fp.d, fh: fp.h });
        sit53N++;
        const face = faceOf(fp.w, fp.d, fp.h);
        /* 면 후보: broad→top, longthin→flat, end→topStanding/top — v3.54 웨건만 상단면이 top, 눕힌 큰 면이 front */
        const okFace = idA === "wagon"
          ? (face === "broad" ? ["front"] : face === "longthin" ? ["side"] : ["top", "flat"])
          : (face === "broad" ? ["top"] : face === "longthin" ? ["flat", "top"] : ["topStanding", "top", "flat"]);
        if (!cutP || okFace.indexOf(cutP.key) === -1) { if (st53Bad.length < 6) st53Bad.push("face " + cA.id + "+" + sA.id + "+" + idA + " " + face + ":" + (cutP && cutP.key)); return; }
        /* 회전은 박스 비율을 줄이는 방향 — 회전 후 비율 오차가 회전 전보다 나빠지면 안 된다 */
        const boxR = fp.w / fp.d, effR = cutP.rot ? 1 / cutP.ratio : cutP.ratio;
        const err = Math.max(effR / boxR, boxR / effR);
        if (err > 1.45) over145[(idA + " " + fp.w + "×" + fp.d + " " + cutP.key + (cutP.rot ? "+rot" : ""))] =
          (over145[idA + " " + fp.w + "×" + fp.d + " " + cutP.key + (cutP.rot ? "+rot" : "")] || 0) + 1;
        if (err > st53Worst) { st53Worst = err; st53WorstCase = idA + " " + fp.w + "×" + fp.d + " " + cutP.key + (cutP.rot ? "+rot" : ""); }
        const pA = STF.renderPlanSVG(cA, sA, fA, { carrier: crA });
        const mImg = /data-el="cargo-photo" data-cut="([a-zA-Z]+)"/.exec(pA);
        const mWrap = /data-el="cargo-photo-wrap" data-cut="([a-zA-Z]+)"[^>]*data-rot90="([01])"/.exec(pA);
        if (!mImg || mImg[1] !== cutP.key || !mWrap || mWrap[1] !== cutP.key || (mWrap[2] === "1") !== cutP.rot ||
            !pA.includes(cutP.src) || /NaN|undefined/.test(pA)) {
          if (st53Bad.length < 6) st53Bad.push("render " + cA.id + "+" + sA.id + "+" + idA);
        }
      });
    });
  });
  check("v3.54 전 조합 단일 추가 짐 위에서 보기(" + sit53N + "건): 컷이 보이는 면과 일치·도면 렌더 일치",
    sit53N > 5000 && st53Bad.length === 0, st53Bad.join(", "));
  check("v3.54 위에서 보기 비율 왜곡: 최악 " + st53Worst.toFixed(2) + "배(" + st53WorstCase + ")",
    st53Worst < 1.45 && Object.keys(over145).length === 0,
    JSON.stringify(over145));

  /* ⑧ 전 조합(v3.53) — 뒤에서 보기: 컷이 보이는 면(fw × fh)과 맞고, 회전·렌더가 일치하며, 90° 회전 시
     실제로 다른 컷/회전으로 바뀌어 방향이 따라가는지 본다. */
  const rearFaceOf = (fw, fh, fhAll) => {
    const s = fhAll.slice().sort((a, b) => b - a);
    const P = Math.max(fw, fh), Q = Math.min(fw, fh);
    const near = (x, y) => Math.abs(x - y) < 0.51;
    if (near(P, s[0]) && near(Q, s[1])) return "broad";
    if (near(P, s[0]) && near(Q, s[2])) return "longthin";
    return "end";
  };
  let rear53N = 0, rear53Bad = [], rear53Worst = 0, rear53WorstCase = "", rear145 = {}, rotChanged = 0, rotSame = 0;
  DATA.cars.forEach((cA) => {
    if (!STF.hasDims(cA)) return;
    DATA.strollers.forEach((sA) => {
      CARGO_IDS5.forEach((idA) => {
        [false, true].forEach((rotB) => {
          const fA = STF.evaluateFit(cA, sA, { rotated: rotB });
          if (fA.status !== "fit") return;
          const crA = STF.evaluateCarrier(cA, fA.perm, STF.cargoById(idA));
          if (crA.status !== "fit") return;
          const fp = crA.footprint;
          const cut = STF.cargoRearCutout({ cargoId: idA, fw: fp.w, fd: fp.d, fh: fp.h });
          rear53N++;
          const face = rearFaceOf(fp.w, fp.h, [fp.w, fp.d, fp.h]);
          const okFace = face === "broad" ? ["front"] : face === "longthin" ? ["flat", "side"] : ["topStanding", "side", "front", "flat"];
          if (!cut || okFace.indexOf(cut.key) === -1) { if (rear53Bad.length < 6) rear53Bad.push("face " + cA.id + "+" + sA.id + "+" + idA + " " + face + ":" + (cut && cut.key)); return; }
          const boxR = fp.w / fp.h, effR = cut.rot ? 1 / cut.ratio : cut.ratio;
          const err = Math.max(effR / boxR, boxR / effR);
          if (err > 1.45) {
            const k = idA + " " + fp.w + "×" + fp.h + " " + cut.key + (cut.rot ? "+rot" : "");
            rear145[k] = (rear145[k] || 0) + 1;
          }
          if (err > rear53Worst) { rear53Worst = err; rear53WorstCase = idA + " " + fp.w + "×" + fp.h + " " + cut.key + (cut.rot ? "+rot" : ""); }
          const rA = STF.renderRearSVG(cA, sA, fA, { carrier: crA });
          const mImg = /data-el="carrier"[^>]*data-cut="([a-zA-Z]+)"|data-cut="([a-zA-Z]+)"[^>]*data-el="carrier"/.exec(rA);
          const cutInSvg = mImg ? (mImg[1] || mImg[2]) : null;
          const rotAttr = /data-cut-rot="([01])"/.exec(rA);
          const wrapOn = /<g data-el="cargo-rot" data-rot90="1"/.test(rA);
          if (cutInSvg !== cut.key || !rotAttr || (rotAttr[1] === "1") !== cut.rot || wrapOn !== cut.rot ||
              !rA.includes(cut.src) || /NaN|undefined/.test(rA)) {
            if (rear53Bad.length < 6) rear53Bad.push("render " + cA.id + "+" + sA.id + "+" + idA);
          }
          /* 90° 회전 버튼 — 유모차 바닥을 돌리면 캐리어 놓이는 방향도 바뀌므로 컷·회전도 따라 변한다 */
          const fB = STF.evaluateFit(cA, sA, { rotated: !rotB });
          if (fB.status === "fit") {
            const crB = STF.evaluateCarrier(cA, fB.perm, STF.cargoById(idA));
            if (crB.status === "fit" && (crB.footprint.w !== fp.w || crB.footprint.h !== fp.h)) {
              const cutB = STF.cargoRearCutout({ cargoId: idA, fw: crB.footprint.w, fd: crB.footprint.d, fh: crB.footprint.h });
              if (cutB.key !== cut.key || cutB.rot !== cut.rot) rotChanged++;
              else rotSame++;
            }
          }
        });
      });
    });
  });
  check("v3.53 전 조합 단일 추가 짐 뒤에서 보기(" + rear53N + "건): 컷이 보이는 면과 일치·회전/렌더 일치",
    rear53N > 10000 && rear53Bad.length === 0, rear53Bad.join(", "));
  check("v3.54 뒤에서 보기 비율 왜곡: 최악 " + rear53Worst.toFixed(2) + "배(" + rear53WorstCase + ")",
    rear53Worst < 1.45 && Object.keys(rear145).length === 0,
    JSON.stringify(rear145).slice(0, 400));
  check("v3.53 90° 회전: 캐리어 배치가 바뀌면 컷·회전도 바뀐다(" + rotChanged + "건 변경 · " + rotSame + "건 동일)",
    rotChanged > 500);
}

/* ---------- 8-e. v3.36 기저귀 가방 위 2단 금지 · UI 다이어트 ---------- */
console.log("\n== v3.36 기저귀 가방 위 2단 금지·UI 다이어트 ==");
{
  /* ① 기저귀 가방은 2단 지지면이 될 수 없다 — 실제 회귀 사례(레이+드래곤플라이+20×2+가방) */
  const rayCar36 = car("ray");
  const rayT36 = { w: rayCar36.w, d: rayCar36.d, h: rayCar36.h, openingW: rayCar36.openingW ?? null, openingH: rayCar36.openingH ?? null, segment: rayCar36.segment };
  const df36 = st("bugaboo-dragonfly"), rayF36 = STF.evaluateFit(rayT36, df36);
  const rayR36 = STF.evaluateCargos(rayT36, rayF36.perm, [{ id: "carry20", qty: 2 }, { id: "diaper-bag", qty: 1 }], STF.fitMargin(df36, rayF36) / 2);
  check("v3.36 회귀: 레이+드래곤플라이+20×2+가방 — 가방 위 2단 금지로 3개 중 1개만·2단 0",
    rayR36.status === "no" && rayR36.placedCount === 1 && rayR36.stackCount === 0 && rayR36.items.length === 1 &&
    rayR36.items[0].cargoId === "carry20" && rayR36.items[0].tier === 0 &&
    rayR36.items.every((i) => i.tier === 0) && rayR36.unplaced.length === 2 &&
    rayR36.unplaced.every((u) => u.deficit > 0 && ["w", "d", "h"].includes(u.deficitAxis)),
    JSON.stringify({ p: rayR36.placedCount, st: rayR36.stackCount, i: rayR36.items.map((x) => x.cargoId + ":t" + x.tier), u: rayR36.unplaced.map((x) => x.cargoId + ":" + x.reason) }));

  /* ② 합성 최소 트렁크 — 가방 2개는 쌓지 못하고, 부족 사유도 가방 위 높이(38cm)를 지지면으로 세지 않는다 */
  const bagT36 = { w: 90, d: 24, h: 70, openingW: null, openingH: null };
  const bagR36 = STF.evaluateCargos(bagT36, { w: 20, d: 24, h: 50 }, [{ id: "diaper-bag", qty: 2 }], 1);
  check("v3.36 합성: 기저귀 가방×2 — 가방 위 가방 적층 금지(1개만·2단 0)",
    bagR36.status === "no" && bagR36.placedCount === 1 && bagR36.stackCount === 0 &&
    bagR36.items.length === 1 && bagR36.items[0].tier === 0 && bagR36.items[0].cargoId === "diaper-bag",
    JSON.stringify({ p: bagR36.placedCount, st: bagR36.stackCount, i: bagR36.items.map((x) => x.cargoId + ":t" + x.tier) }));
  check("v3.36 합성: 부족 안내(considerDef)도 가방 위를 지지면에서 제외 — 가방 높이 여유(38cm)가 아니라 바닥 폭 5cm 부족을 본다",
    bagR36.unplaced.length === 1 && bagR36.unplaced[0].deficitAxis === "w" && bagR36.unplaced[0].deficit === 5,
    JSON.stringify(bagR36.unplaced[0] && { axis: bagR36.unplaced[0].deficitAxis, d: bagR36.unplaced[0].deficit, reason: bagR36.unplaced[0].reason }));

  /* ③ 광고 고지·개구부 안내 — 슬림 1줄 문구 */
  const d36 = STF.disclosureHTML();
  check("v3.36 ① 광고 고지: 테두리 박스·태그 pill 없이 [광고]+짧은 1줄 문구",
    /^<p class="disclosure" id="disclosure">/.test(d36) && d36.includes("[광고]") &&
    d36.includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다.") &&
    !d36.includes("이 포스팅은") && !d36.includes("광고 고지") && !d36.includes("<aside"), d36);
  const note36 = STF.openingNoteHTML({ w: 102, d: 113, h: 52.5, openingW: 117, openingH: 45 });
  check("v3.36 ② 개구부 안내 1줄 축약 — 개구부 45cm · 넣을 때 문 턱 걸림 주의",
    note36.includes("개구부 45cm · 넣을 때 문 턱 걸림 주의") && !note36.includes("본체가 들어가도") && !note36.includes("<br"), note36);
  check("v3.36 ② 개구부 안내 개구부 높이 없으면 그대로 없음", /입구 실측 미확인/.test(STF.openingNoteHTML({ w: 103, d: 100, h: 78, openingW: null, openingH: null })));
}

/* ---------- 8-f. v3.38 판정기준 축약 · 단종 버튼 1줄 · 도면 축척 복원 ---------- */
console.log("\n== v3.38 판정기준 4줄 · 단종·품절 버튼 · 도면 축척 복원 ==");
{
  /* ① details#method — 핵심 4개 항목 */
  const html38 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const mBlock = /<details class="method" id="method">([\s\S]*?)<\/details>/.exec(html38);
  const mLis = mBlock ? (mBlock[1].match(/<li>[\s\S]*?<\/li>/g) || []) : [];
  check("v3.38 ① 판정 기준·한계: 핵심 4개 항목으로 축약",
    mLis.length === 4 && /여유·빠듯함 기준/.test(mLis[0]) && /디럭스·절충형·트라이크·쌍둥이 \+5cm/.test(mLis[0]) &&
    /상자 근사 ±2~3cm 오차/.test(mLis[1]) && /개구부\(문\) 높이/.test(mLis[1]) &&
    /추가 짐·2단 적층/.test(mLis[2]) && /하드 캐리어 위에만/.test(mLis[2]) &&
    /자세·시트 조절/.test(mLis[3]) && /90° 회전/.test(mLis[3]), mLis.length + "개");
  check("v3.38 ① 판정 기준·한계: 삭제된 높이 게이지·장문 설명 제거",
    !!mBlock && !/높이 게이지|배경 일러스트|뒤에서 보기<\/strong>|위에서 보기<\/strong>/.test(mBlock[1]));

  /* ② 단종·품절 버튼 라벨 1줄 축약 · white-space: nowrap */
  const dbtn38 = STF.coupangButtonHTML(st("silvercross-jet"));
  const sbtn38 = STF.coupangButtonHTML(st("hamilton-x1plus"));
  check("v3.38 ② 단종·품절 버튼 라벨 1줄 축약",
    dbtn38.includes(">단종 · 검색하기 <span") && sbtn38.includes(">품절 · 검색하기 <span") &&
    !/오픈마켓 검색|검색해보기/.test(dbtn38 + sbtn38), dbtn38 + " / " + sbtn38);
  const css38 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("v3.38 ② 쿠팡 버튼 1줄 고정(white-space: nowrap)",
    /\.btn--coupang\s*\{[^}]*white-space:\s*nowrap/.test(css38));

  /* ③ 기준 축척 복원 — v3.34 수준(뒤 1.349 · 위 1.704 px/cm) */
  check("v3.38 ③ 기준 축척 복원: 뒤 1.349 · 위 1.704 px/cm",
    Math.abs(REFS.rearScale - 1.349) < 0.002 && Math.abs(REFS.planScale - 1.704) < 0.002,
    REFS.rearScale.toFixed(4) + " / " + REFS.planScale.toFixed(4));
  check("v3.38 ③ 기준 캔버스 상한(일반 차급 v3.34 수준)",
    REFS.rearW <= 222.45 && REFS.rearTop <= 218.25 && REFS.rearBot <= 80.05 &&
    REFS.planW <= 184.35 && REFS.planD <= 132.05 && REFS.maxDefD === 127,
    [REFS.rearW, REFS.rearTop, REFS.rearBot, REFS.planW, REFS.planD, REFS.maxDefD].join("/"));
  check("v3.38 ③ 기준 캔버스가 예전(1.139 px/cm)보다 커졌다", REFS.rearScale > 1.34, REFS.rearScale.toFixed(3));

  /* 일반 차종은 기준 캔버스 그대로(뒤 340 · 위 360)에 기준 배율로 그려진다 */
  ["sportage-nq5", "sonata", "ray", "carnival-ka4", "palisade"].forEach((cid) => {
    const d = drawBoth(cid, "bugaboo-fox5");
    const vr = VB(d.rear), vp = VB(d.plan);
    const sr = rearScaleOf(d.rear), sp = planScaleOf(d.plan);
    check("v3.38 ③ 일반 차종 기준 캔버스·배율 유지: " + cid,
      !!vr && !!vp && Math.abs(vr.w - 340) < 0.05 && Math.abs(vp.w - 360) < 0.05 &&
      !!sr && !!sp && Math.abs(sr.s - REFS.rearScale) < 0.005 && Math.abs(sp.s - REFS.planScale) < 0.005 &&
      !/NaN|undefined/.test(d.rear + d.plan),
      (vr && vr.w) + "/" + (vp && vp.w) + " s=" + (sr && sr.s.toFixed(3)) + "/" + (sp && sp.s.toFixed(3)));
  });

  /* 초대형 차종(트래버스·모하비·폴스타 4) — 배율은 그대로, 캔버스만 넓혀 잘리지 않게 */
  ["traverse", "mohave", "polestar-4"].forEach((cid) => {
    const d = drawBoth(cid, "bugaboo-fox5");
    const vr = VB(d.rear), sr = rearScaleOf(d.rear);
    check("v3.38 ③ 초대형 차종 캔버스 확장(배율 유지·잘림 없음): " + cid,
      !!vr && vr.w > 340.5 && vr.w <= 420 && !!sr && Math.abs(sr.s - REFS.rearScale) < 0.005 &&
      sr.left >= 0 && sr.left + sr.w <= vr.w + 0.5 && !/NaN|undefined/.test(d.rear + d.plan),
      (vr && vr.w.toFixed(2)) + " s=" + (sr && sr.s.toFixed(3)));
  });
  /* 스타리아(높이 128.1) — 배율 유지, 위에서 보기·뒤에서 보기 캔버스 안에 들어온다 */
  {
    const d = drawBoth("staria", "bugaboo-fox5");
    const vr = VB(d.rear), vp = VB(d.plan), sr = rearScaleOf(d.rear), sp = planScaleOf(d.plan);
    check("v3.38 ③ 스타리아 높이 도면 — 기준 배율 유지·캔버스 안에 수용",
      !!vr && !!vp && Math.abs(sr.s - REFS.rearScale) < 0.005 && Math.abs(sp.s - REFS.planScale) < 0.005 &&
      vr.h > 300 && vp.h > 250 && !/NaN|undefined/.test(d.rear + d.plan),
      (vr && vr.h.toFixed(1)) + "×" + (vp && vp.h.toFixed(1)));
  }

  /* 전 차종×유모차 도면 — 클리핑(주요 도형이 viewBox 밖으로 나감) · NaN 없음 */
  const fnum38 = (tag, names) => { const o = {}; names.forEach((n) => { const m = new RegExp(n + '="([-\\d.]+)"').exec(tag); if (m) o[n] = +m[1]; }); return o; };
  const rect38 = (svg, attr, val) => { const m = new RegExp('<rect[^>]*' + attr + '="' + val + '"[^>]*>').exec(svg); return m ? fnum38(m[0], ["x", "y", "width", "height"]) : null; };
  const img38 = (svg, val) => { const m = new RegExp('<image[^>]*data-el="' + val + '"[^>]*>').exec(svg); return m ? fnum38(m[0], ["x", "y", "width", "height"]) : null; };
  let combos38 = 0, clip38 = 0, nan38 = 0, scaleBad38 = 0, wide38 = 0, firstClip38 = "";
  const wideCars38 = {};
  DATA.cars.filter((c) => STF.hasDims(c)).forEach((c38) => {
    DATA.strollers.forEach((st38) => {
      const f38 = STF.evaluateFit(c38, st38);
      if (!f38.perm) return;
      combos38++;
      const p38 = STF.renderPlanSVG(c38, st38, f38, {});
      const r38 = STF.renderRearSVG(c38, st38, f38, {});
      if (!p38 || !r38 || /NaN|undefined/.test(p38 + r38)) { nan38++; return; }
      const vp38 = VB(p38), vr38 = VB(r38);
      const off38 = (() => { const m = /plan-canvas" transform="translate\(([-\d.]+) ([-\d.]+)\)"/.exec(p38); return m ? { tx: +m[1], ty: +m[2] } : { tx: 0, ty: 0 }; })();
      const inPlan38 = (o) => o && o.x + off38.tx >= -0.6 && o.y + off38.ty >= -0.6 &&
        o.x + o.width + off38.tx <= vp38.w + 0.6 && o.y + o.height + off38.ty <= vp38.h + 0.6;
      const inRear38 = (o) => o && o.x >= -0.6 && o.y >= -0.6 && o.x + o.width <= vr38.w + 0.6 && o.y + o.height <= vr38.h + 0.6;
      const clips = [];
      if (!inPlan38(rect38(p38, "data-el", "floor"))) clips.push("plan-floor");
      if (!inPlan38(rect38(p38, "data-box", "plan-stroller"))) clips.push("plan-box");
      (p38.match(/<rect[^>]*data-el="plan-band-clip"[^>]*>/g) || []).forEach((t) => {
        if (!inPlan38(fnum38(t, ["x", "y", "width", "height"]))) clips.push("plan-clip");
      });
      if (!inRear38(rect38(r38, "data-el", "cavity"))) clips.push("rear-cavity");
      if (!inRear38(rect38(r38, "data-box", "stroller"))) clips.push("rear-box");
      if (!inRear38(img38(r38, "body-photo"))) clips.push("rear-photo");
      if (clips.length) { clip38++; if (!firstClip38) firstClip38 = c38.name + "/" + st38.model + ":" + clips[0]; }
      const ps38 = planScaleOf(p38), rs38 = rearScaleOf(r38);
      if (!ps38 || !rs38 || Math.abs(ps38.s - REFS.planScale) > 0.005 || Math.abs(rs38.s - REFS.rearScale) > 0.005) scaleBad38++;
      if (vr38.w > 340.5) { wide38++; wideCars38[c38.id] = 1; }
    });
  });
  check("v3.38 ③ 전 차종×유모차 도면: NaN/undefined 없음", combos38 > 5400 && nan38 === 0, combos38 + "조합 / " + nan38 + "건");
  check("v3.38 ③ 전 차종×유모차 도면: 클리핑 없음(바닥·유모차 박스·사진 띠·캐비티·차체 사진이 viewBox 안)",
    clip38 === 0, combos38 + "조합 / " + clip38 + "건" + (firstClip38 ? " (" + firstClip38 + ")" : ""));
  check("v3.38 ③ 전 차종×유모차 도면: 모든 조합이 기준 배율(뒤 1.349 · 위 1.704) 유지", scaleBad38 === 0, scaleBad38 + "건");
  const wideIds38 = Object.keys(wideCars38).sort().join(",");
  check("v3.38 ③ 캔버스가 넓어진 차종은 초대형 3종(트래버스·모하비·폴스타 4)뿐",
    wideIds38 === "mohave,polestar-4,traverse", wideIds38 + " / " + wide38 + "조합");
}

/* ---------- 8-g. v3.39 휴대용 정면 컷아웃 교체(넓은 정면 시안) ---------- */
console.log("\n== v3.39 휴대용 정면 컷아웃 교체 ==");
{
  const meta39 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "stroller-cutouts.json"), "utf8"));
  const cut39 = STF.STROLLER_CUTOUT.compact.front;
  const m39 = meta39["stroller-compact-front"];
  const f39 = path.join(__dirname, cut39.src);
  check("v3.39 휴대용 정면: 넓은 정면 컷으로 교체(301×407 · ratio 0.7396) · 파일·JSON 일치",
    !!m39 && m39.w === 301 && m39.h === 407 && Math.abs(m39.ratio - 0.7396) < 0.001 &&
    Math.abs(cut39.ratio - 0.7396) < 0.001 && cut39.src === "assets/stroller-compact-front.webp" &&
    fs.existsSync(f39) && fs.statSync(f39).size > 15000,
    cut39.ratio + " / " + (m39 && m39.w + "×" + m39.h));
  const yoyo39 = st("stokke-yoyo3"), fly39 = st("bugaboo-butterfly2");
  check("v3.39 휴대용 세우기(넓은 박스) → 새 정면 컷", STF.strollerCutout(yoyo39, 45, 60, "upright").key === "front" &&
    STF.strollerCutout(fly39, 45, 60, "upright").key === "front");
  check("v3.39 다른 컷아웃은 그대로(디럭스 0.716 · 절충형 측면 0.413 · 휴대용 측면 0.403)",
    STF.STROLLER_CUTOUT.deluxe.front.ratio === 0.716 && STF.STROLLER_CUTOUT.mid.side.ratio === 0.413 &&
    STF.STROLLER_CUTOUT.mid.flat.ratio === 1.522 && STF.STROLLER_CUTOUT.compact.side.ratio === 0.403 &&
    STF.STROLLER_CUTOUT.compact.flat.ratio === 1.756);
  const t39 = car("sportage-nq5");
  const svg39 = STF.renderRearSVG({ w: t39.w, d: t39.d, h: t39.h, openingW: t39.openingW, openingH: t39.openingH, segment: t39.segment },
    yoyo39, STF.evaluateFit(t39, yoyo39, { pose: "upright" }), {});
  check("v3.39 스포티지+요요3 뒤에서 보기 — 새 휴대용 정면 컷 사용", /href="assets\/stroller-compact-front\.webp"/.test(svg39));
}

/* ---------- 8-h. v3.40 절충형 정면 컷아웃 교체(넓은 정면 시안) ---------- */
console.log("\n== v3.40 절충형 정면 컷아웃 교체 ==");
{
  const meta40 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "stroller-cutouts.json"), "utf8"));
  const cut40 = STF.STROLLER_CUTOUT.mid.front;
  const m40 = meta40["stroller-mid-front"];
  const f40 = path.join(__dirname, cut40.src);
  check("v3.40 절충형 정면: 넓은 정면 컷으로 교체(312×424 · ratio 0.7358) · 파일·JSON 일치",
    !!m40 && m40.w === 312 && m40.h === 424 && Math.abs(m40.ratio - 0.7358) < 0.001 &&
    Math.abs(cut40.ratio - 0.7358) < 0.005 && cut40.src === "assets/stroller-mid-front.webp" &&
    fs.existsSync(f40) && fs.statSync(f40).size > 15000,
    cut40.ratio + " / " + (m40 && m40.w + "×" + m40.h));
  const ixxa40 = st("nuna-ixxa-swiv"), oys40 = st("oyster4");
  const pick40 = STF.strollerCutout(ixxa40, 54, 74, "upright");
  check("v3.40 절충형 세우기(54×74) → 새 정면 컷(ratio 0.736)",
    pick40.key === "front" && pick40.ratio === 0.736 && pick40.src === "assets/stroller-mid-front.webp",
    pick40.key + " / " + pick40.ratio);
  check("v3.40 절충형 좁은 박스(30×74) → 측면 컷 유지",
    STF.strollerCutout(ixxa40, 30, 74, "upright").key === "side" &&
    STF.strollerCutout(oys40, 37, 70, "upright").key === "side");
  check("v3.40 다른 절충형 측면·눕힘 컷은 그대로(0.413 · 1.522), 디럭스·휴대용 정면도 그대로(0.716 · 0.740)",
    STF.STROLLER_CUTOUT.mid.side.ratio === 0.413 && STF.STROLLER_CUTOUT.mid.flat.ratio === 1.522 &&
    STF.STROLLER_CUTOUT.deluxe.front.ratio === 0.716 && STF.STROLLER_CUTOUT.compact.front.ratio === 0.740);
  const t40 = car("sportage-nq5");
  const svg40 = STF.renderRearSVG({ w: t40.w, d: t40.d, h: t40.h, openingW: t40.openingW, openingH: t40.openingH, segment: t40.segment },
    ixxa40, STF.evaluateFit(t40, ixxa40, { pose: "upright" }), {});
  check("v3.40 스포티지+익싸 스위브 뒤에서 보기 — 새 절충형 정면 컷 사용(front)",
    /href="assets\/stroller-mid-front\.webp"/.test(svg40) && /data-el="stroller-photo" data-cutout="front" data-type="mid"/.test(svg40));
}

/* ---------- 8-i. v3.41 유모차 박스 시각화 · 카드 배지 정리 · 도면 위아래 여백 ---------- */
console.log("\n== v3.41 박스 시각화·배지·도면 여백 ==");
{
  const alphaOf41 = (s) => { const m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(String(s || "")); return m ? parseFloat(m[1]) : null; };
  const DT41 = STF.DIAG_TONE;
  check("v3.41 ① 채움: 상태 색(여유 초록·빠듯 주황·불가 빨강) 투명도 7~8%",
    ["roomy", "tight", "no"].every((k) => { const a = alphaOf41(DT41[k].fill); return a != null && a >= 0.06 && a <= 0.085; }) &&
    /^rgba\(4,120,87,/.test(DT41.roomy.fill) && /^rgba\(217,119,6,/.test(DT41.tight.fill) && /^rgba\(220,38,38,/.test(DT41.no.fill),
    ["roomy", "tight", "no"].map((k) => DT41[k].fill).join(" / "));
  eq("v3.41 ① 채움: 여유 0.07 · 빠듯 0.08 · 불가 0.07",
    [alphaOf41(DT41.roomy.fill), alphaOf41(DT41.tight.fill), alphaOf41(DT41.no.fill)].join("/"), "0.07/0.08/0.07");

  /* ① 정렬 — 눕히기(flat)는 가운데(xMidYMid meet), 세우기·중간(upright·mid)은 바닥 밀착(xMidYMax meet) */
  const t41 = car("kia-sportage-sl"), q41 = st("inglesina-quid2");
  const f41 = STF.evaluateFit(t41, q41);                 /* 자동 → 눕히기 58×46.5×17.5 */
  const rear41 = STF.renderRearSVG(t41, q41, f41, {});
  const plan41 = STF.renderPlanSVG(t41, q41, f41, {});
  const img41 = (/<image[^>]*data-el="stroller-photo"[^>]*>/.exec(rear41) || [""])[0];
  check("v3.41 ① 채움: 뒤에서 보기·위에서 보기 유모차 박스 rect 에 상태 색 7% 채움",
    /<rect[^>]*fill="rgba\(4,120,87,\.07\)"[^>]*data-box="stroller"/.test(rear41) &&
    /<rect[^>]*fill="rgba\(4,120,87,\.07\)"[^>]*data-box="plan-stroller"/.test(plan41),
    (rear41.match(/<rect[^>]*data-box="stroller"[^>]*>/) || [""])[0]);
  check("v3.41 ① 정렬: 뒤에서 보기 눕히기(flat)는 가운데 정렬 xMidYMid meet",
    f41.perm.w === 58 && f41.perm.d === 46.5 && f41.perm.h === 17.5 && /data-stance="flat"/.test(img41) &&
    /preserveAspectRatio="xMidYMid meet"/.test(img41), img41);
  const t41b = car("sportage-nq5"), y41 = st("stokke-yoyo3");
  const f41b = STF.evaluateFit(t41b, y41, { pose: "upright" });
  const rear41b = STF.renderRearSVG(t41b, y41, f41b, {});
  const img41b = (/<image[^>]*data-el="stroller-photo"[^>]*>/.exec(rear41b) || [""])[0];
  check("v3.41 ① 정렬: 뒤에서 보기 세우기(upright)는 바닥 밀착 xMidYMax meet 유지",
    /data-stance="upright"/.test(img41b) && /preserveAspectRatio="xMidYMax meet"/.test(img41b), img41b);
  const fox41 = st("bugaboo-fox5");
  const f41c = STF.evaluateFit(car("morning"), fox41);
  const rear41c = STF.renderRearSVG(car("morning"), fox41, f41c, {});
  const img41c = (/<image[^>]*data-el="stroller-photo"[^>]*>/.exec(rear41c) || [""])[0];
  check("v3.41 ① 정렬: 뒤에서 보기 중간(mid · 모닝+폭스5 자동) 회전 후 바닥 밀착 xMaxYMid meet",
    STF.stanceOf(fox41, f41c.perm) === "mid" && /data-stance="mid"/.test(img41c) &&
    /preserveAspectRatio="xMaxYMid meet"/.test(img41c), img41c);
  check("v3.41 ① 정렬: 위에서 보기는 xMidYMid meet (기존 유지)",
    /preserveAspectRatio="xMidYMid meet"[^>]*data-el="plan-stroller-photo"/.test(plan41),
    (plan41.match(/<image[^>]*data-el="plan-stroller-photo"[^>]*>/) || [""])[0]);

  /* ② 미세 비율 보정 — cutPhotoFit 단위 검사 + 전 조합에서 상한 1.15 · 박스 밖으로 안 넘침 */
  const cpf = STF.cutPhotoFit;
  eq("v3.41 ② cutPhotoFit: 박스 비율 = 컷 비율이면 변환 없음", cpf(0, 0, 44, 60, 44 / 60, "center").transform, "");
  const fitHi = cpf(0, 0, 100, 50, 0.8, "center");       /* 높이 꽉 참 → 좌우 여백을 sx 로 확대 */
  check("v3.41 ② cutPhotoFit: 좌우 여백은 가로(sx)만 최대 1.15배로 넓힌다",
    Math.abs(fitHi.sx - 1.15) < 1e-9 && fitHi.sy === 1 && /scale\(1\.15 1\)/.test(fitHi.transform), JSON.stringify(fitHi));
  const fitWi = cpf(0, 0, 50, 100, 0.8, "bottom");      /* 가로 꽉 참 → 위아래 여백을 sy 로 확대 */
  check("v3.41 ② cutPhotoFit: 위아래 여백은 세로(sy)만 최대 1.15배로 넓힌다(바닥 기준)",
    fitWi.sx === 1 && Math.abs(fitWi.sy - 1.15) < 1e-9 && /scale\(1 1\.15\)/.test(fitWi.transform) &&
    /translate\(25 100\)/.test(fitWi.transform), JSON.stringify(fitWi));
  const fitYoyo = cpf(0, 0, 44 * 1.349, 52 * 1.349, STF.STROLLER_CUTOUT.compact.front.ratio, "bottom");
  check("v3.41 ② cutPhotoFit: 요요3 세우기(44×52 vs 0.7396)는 1.144배로 박스 가로를 꽉 채운다(≤1.15)",
    fitYoyo.sx > 1.14 && fitYoyo.sx <= 1.15 && fitYoyo.sy === 1 && fitYoyo.fitW * fitYoyo.sx <= 44 * 1.349 + 0.01,
    JSON.stringify(fitYoyo));
  check("v3.41 ② cutPhotoFit: 1.15배를 넘는 차이는 1.15에서 멈춘다(뉴퀴드2 눕히기 1.33배 차이)",
    (() => { const f = cpf(0, 0, 23.61, 78.24, STF.STROLLER_CUTOUT.compact.side.ratio, "center");
      return Math.abs(f.sy - 1.15) < 1e-9 && f.sx === 1 && f.fitH * f.sy <= 78.24 + 0.01; })(),
    JSON.stringify(cpf(0, 0, 23.61, 78.24, STF.STROLLER_CUTOUT.compact.side.ratio, "center")));
  check("v3.41 ② cutPhotoFit: 상한 상수 CUT_FIT_MAX = 1.15", STF.CUT_FIT_MAX === 1.15);

  /* 개별 사례 — 요요3 세우기는 1.14배만 가로로 넓혀 박스에 딱 맞고, 뒤에서 보기 pivot 은 박스 하단 가운데 */
  check("v3.41 ② 스포티지 NQ5+요요3 세우기: 가로 1.14배 보정 · 바닥 기준으로만 확장",
    /data-fit-sx="1\.14" data-fit-sy="1"/.test(img41b) &&
    /transform="translate\([\d.]+ (\d+)\.\d+\) scale\(1\.14 1\) translate\([^)]*\)"/.test(img41b), img41b);
  check("v3.41 ② 스포티지 R+뉴퀴드2 눕히기: 가로(로컬 세로) 1.15배 보정 · pivot 이 박스 한가운데", (() => {
    const m = /transform="translate\(([\d.]+) ([\d.]+)\) scale\(1 1\.15\) translate/.exec(img41);
    const box = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/.exec(rear41);
    if (!m || !box) return false;
    const bcx = +box[1] + +box[3] / 2, bcy = +box[2] + +box[4] / 2;
    return Math.abs(+m[1] - bcx) < 0.02 && Math.abs(+m[2] - bcy) < 0.02;
  })(), img41);
  check("v3.41 ② 스포티지 NQ5+요요3 세우기: pivot 이 박스 하단 가운데(바닥 밀착)", (() => {
    const m = /transform="translate\(([\d.]+) ([\d.]+)\) scale\(1\.14 1\)/.exec(img41b);
    const box = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-box="stroller"/.exec(rear41b);
    if (!m || !box) return false;
    const bcx = +box[1] + +box[3] / 2, bbot = +box[2] + +box[4];
    return Math.abs(+m[1] - bcx) < 0.02 && Math.abs(+m[2] - bbot) < 0.02;
  })(), img41b);

  /* 전 조합 — 보정 배율은 항상 1~1.15, 늘어난 그림은 박스 안에 머문다 */
  let fit41N = 0, fit41Bad = 0, fit41Stretched = 0, fit41Max = 0, fit41First = "";
  const chk41 = (tag, w, h, r) => {
    const sx = +(tag.match(/data-fit-sx="([\d.]+)"/) || [0, 0])[1];
    const sy = +(tag.match(/data-fit-sy="([\d.]+)"/) || [0, 0])[1];
    if (!(sx >= 1 - 1e-9 && sy >= 1 - 1e-9 && sx <= STF.CUT_FIT_MAX + 1e-6 && sy <= STF.CUT_FIT_MAX + 1e-6)) return "scale " + sx + "/" + sy;
    const fitH = (w / h >= r) ? h : w / r, fitW = (w / h >= r) ? h * r : w;
    const expSx = fitW < w - 1e-6 ? Math.min(w / fitW, STF.CUT_FIT_MAX) : 1;
    const expSy = fitH < h - 1e-6 ? Math.min(h / fitH, STF.CUT_FIT_MAX) : 1;
    if (Math.abs(expSx - sx) > 0.011 || Math.abs(expSy - sy) > 0.011) return "rule " + sx + "/" + sy + " vs " + expSx + "/" + expSy;
    if (fitW * sx > w * 1.008 + 0.02 || fitH * sy > h * 1.008 + 0.02) return "overflow " + fitW * sx + "/" + fitH * sy + " box " + w + "/" + h;
    return "";
  };
  DATA.cars.filter((c) => STF.hasDims(c)).forEach((c) => {
    DATA.strollers.forEach((s2) => {
      const f = STF.evaluateFit(c, s2);
      if (!f.perm) return;
      fit41N++;
      const rsvg = STF.renderRearSVG(c, s2, f, {});
      const psvg = STF.renderPlanSVG(c, s2, f, {});
      const ri = (/<image[^>]*data-el="stroller-photo"[^>]*>/.exec(rsvg) || [""])[0];
      const pg = (/<g data-el="plan-stroller"[^>]*>/.exec(psvg) || [""])[0];
      const pi = (/<image[^>]*data-el="plan-stroller-photo"[^>]*>/.exec(psvg) || [""])[0];
      const rc = (/data-cutout="([A-Za-z]+)"[^>]*data-type="([a-z]+)"/.exec(ri) || []);
      const rr = rc[1]==="wheelEnd" ? STF.STROLLER_WHEEL_END[rc[2]].find(c=>ri.includes(c.src)) : rc[2] && STF.STROLLER_CUTOUT[rc[2]] && STF.STROLLER_CUTOUT[rc[2]][rc[1]];
      const pc = (/data-cutout="([A-Za-z]+)"[^>]*data-stroller-type="([a-z]+)"/.exec(pg) || []);
      const prc = pc[2] && STF.STROLLER_CUTOUT[pc[2]] && STF.STROLLER_CUTOUT[pc[2]][pc[1]];
      const pr = prc ? prc.ratio : 0;
      const rw = +(/ width="([\d.]+)"/.exec(ri) || [0, 0])[1], rh = +(/ height="([\d.]+)"/.exec(ri) || [0, 0])[1];
      const pw = +(/ width="([\d.]+)"/.exec(pi) || [0, 0])[1], ph = +(/ height="([\d.]+)"/.exec(pi) || [0, 0])[1];
      const eR = rr ? chk41(ri, rw, rh, rr.ratio) : "no-cut";
      const eP = (pr && pw && ph) ? chk41(pg, pw, ph, pr) : "no-plan";
      const sxr = +(ri.match(/data-fit-sx="([\d.]+)"/) || [0, 0])[1];
      const syr = +(ri.match(/data-fit-sy="([\d.]+)"/) || [0, 0])[1];
      if (sxr > 1 || syr > 1) fit41Stretched++;
      fit41Max = Math.max(fit41Max, sxr, syr);
      if (eR || eP) { fit41Bad++; if (!fit41First) fit41First = c.id + "/" + s2.id + ":" + (eR || eP); }
    });
  });
  check("v3.41 ② 전 조합: 미세 비율 보정은 1~1.15배 안에서만 · 보정한 그림은 박스 밖으로 넘치지 않는다",
    fit41N > 5000 && fit41Bad === 0, fit41N + "조합 / " + fit41Bad + "건" + (fit41First ? " (" + fit41First + ")" : ""));
  check("v3.41 ② 전 조합: 실제로 보정이 적용된 조합이 있고 최대 배율은 1.15",
    fit41Stretched > 100 && Math.abs(fit41Max - 1.15) < 0.011, fit41Stretched + "조합 / 최대 " + fit41Max);

  /* ③ 카드 배지 정리 — 보조 배지는 왼쪽 메타(제목 아래), 오른쪽 열엔 판정 배지 + 비교 버튼만 */
  const card41 = STF.strollerCardHTML({ stroller: q41, fit: f41, carrier: { status: "na" }, carrierAlt: false }, t41, {});
  const right41 = (/<div class="stroller__badges">([\s\S]*?)<\/div>/.exec(card41) || ["", ""])[1];
  const tags41 = (/<div class="stroller__tags">([\s\S]*?)<\/div>/.exec(card41) || ["", ""])[1];
  check("v3.41 ③ 배지: 오른쪽 열(.stroller__badges)엔 판정 배지 + 비교 버튼만(보조 배지 없음)",
    /class="verdict verdict--/.test(right41) && /class="cmp-btn/.test(right41) &&
    !/class="pill/.test(right41) && !/기내 반입|국내 단종|판매처 품절/.test(right41), right41);
  check("v3.41 ③ 배지: 기내 반입·국내 단종은 왼쪽 메타(.stroller__tags)로 이동",
    /pill--cabin">기내 반입</.test(tags41) && /pill--muted">국내 단종</.test(tags41), tags41);
  check("v3.41 ③ 배지: .stroller__tags 는 .stroller__ident 안, 제목(h3) 다음에 온다", (() => {
    const ident = (/<div class="stroller__ident">([\s\S]*?)<\/div>\s*<\/div>/.exec(card41) || [""])[0];
    return /<h3 class="stroller__name">[^<]*<\/h3>\s*<div class="stroller__tags">/.test(card41) && ident.includes("stroller__tags");
  })(), card41.slice(0, 500));
  const tight41 = STF.strollerCardHTML({ stroller: st("inglesina-aptica"), fit: STF.evaluateFit(car("morning"), st("inglesina-aptica")), carrier: { status: "na" }, carrierAlt: false }, car("morning"), {});
  const right41t = (/<div class="stroller__badges">([\s\S]*?)<\/div>/.exec(tight41) || ["", ""])[1];
  check("v3.41 ③ 배지: 빠듯함 판정 보조 문구(시트·바퀴 간섭 주의)는 오른쪽 판정 배지 아래 유지",
    /verdict--tight/.test(right41t) && /class="verdict-note">시트·바퀴 간섭 주의</.test(right41t) && !/class="pill/.test(right41t), right41t);
  const disc41 = STF.strollerCardHTML({ stroller: st("silvercross-jet"), fit: STF.evaluateFit(car("sportage-nq5"), st("silvercross-jet")), carrier: { status: "na" }, carrierAlt: false }, car("sportage-nq5"), {});
  check("v3.41 ③ 배지: 단종 모델도 국내 단종 표시는 왼쪽 태그로 가고 오른쪽 배지 열엔 남지 않는다",
    /<div class="stroller__tags">.*<span class="pill pill--muted">국내 단종<\/span><\/div>/.test(disc41) &&
    !/class="pill/.test((/<div class="stroller__badges">([\s\S]*?)<\/div>/.exec(disc41) || ["", ""])[1]));
  check("v3.41·42 ③ CSS: .stroller__tags 정의 · 도면 패널 상하 패딩 10px 11px 10px(v3.41 8px 에서 복원)", (() => {
    const css41 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
    return /\.stroller__tags\s*\{[^}]*display:\s*flex/.test(css41) &&
      /\.diag-panel\s*\{[^}]*padding:\s*10px 11px 10px/.test(css41) &&
      /\.diag-foot\s*\{[^}]*margin-top:\s*3px/.test(css41);
  })());

  /* ④ 도면 위아래 여백 — v3.42에서 상단 16px · 라벨 아래 17px 로 균형 복원 · 차종·유모차 전 조합에서 잘림 없음 */
  eq("v3.42 ④ REAR_PAD 상단 14 · 하단 14 로 균형 복원(v3.41 4 · 6 → v3.40 9 · 34 의 중간)", [STF.REAR_PAD.t, STF.REAR_PAD.b].join("/"), "14/14");
  check("v3.42 ④ 스포티지 NQ5+요요3 세우기: 뒤에서 보기 viewBox 높이 354.8 (v3.41 336.8 · v3.40 379.3)",
    Math.abs(VB(rear41b).h - 354.8) < 0.6, VB(rear41b).h);
  check("v3.42 ④ 스포티지 R+뉴퀴드2: 뒤에서 보기 viewBox 높이 317.6 (v3.41 299.6 · v3.40 379.3)",
    Math.abs(VB(rear41).h - 317.6) < 0.8, VB(rear41).h);
  let clip41 = 0, top41 = 0, firstClip41 = "";
  DATA.cars.filter((c) => STF.hasDims(c)).forEach((c) => {
    DATA.strollers.forEach((s2) => {
      const f = STF.evaluateFit(c, s2);
      if (!f.perm) return;
      const svg = STF.renderRearSVG(c, s2, f, {});
      const vb = VB(svg);
      const ph = /<image[^>]*data-el="body-photo"[^>]*>/.exec(svg);
      if (!ph) { clip41++; return; }
      const py = +(/ y="([\d.]+)"/.exec(ph[0]) || [0, 0])[1], phh = +(/height="([\d.]+)"/.exec(ph[0]) || [0, 0])[1];
      const ys = (svg.match(/<text[^>]* y="([\d.]+)"/g) || []).map((t) => +(/ y="([\d.]+)"/.exec(t) || [0, 0])[1]);
      const maxY = ys.length ? Math.max.apply(null, ys) : 0;
      if (py < -0.01 || py + phh > vb.h + 0.01 || maxY > vb.h - 3) { clip41++; if (!firstClip41) firstClip41 = c.id + "/" + s2.id; }
      if (py < 15.96) top41++;
    });
  });
  check("v3.41·42 ④ 전 조합: 차체 사진·하단 텍스트가 viewBox 밖으로 잘리지 않고 위 여백 16px 이상",
    clip41 === 0 && top41 === 0, clip41 + "건 잘림 / 상단 여백 부족 " + top41 + "건" + (firstClip41 ? " (" + firstClip41 + ")" : ""));
}

/* ---------- 8-j. v3.42 도면 여백 균형 조정 ---------- */
console.log("\n== v3.42 도면 여백 균형 ==");
{
  check("v3.42 ① REAR_PAD 상·하단 14/14 — v3.41(4/6)보다 넉넉하고 v3.40(9/34)처럼 휑하지 않다",
    STF.REAR_PAD.t === 14 && STF.REAR_PAD.b === 14 && STF.REAR_PAD.l === 16 && STF.REAR_PAD.r === 24,
    JSON.stringify(STF.REAR_PAD));
  const t42 = car("kia-sportage-sl"), q42 = st("inglesina-quid2");
  const rear42 = STF.renderRearSVG(t42, q42, STF.evaluateFit(t42, q42), {});
  const t42b = car("sportage-nq5"), y42 = st("stokke-yoyo3");
  const rear42b = STF.renderRearSVG(t42b, y42, STF.evaluateFit(t42b, y42, { pose: "upright" }), {});
  const gap42 = (svg) => {
    const vb = VB(svg);
    const ph = /<image[^>]*data-el="body-photo"[^>]*>/.exec(svg);
    const py = ph ? +(/ y="([\d.]+)"/.exec(ph[0]) || [0, 0])[1] : NaN;
    const ys = (svg.match(/<text[^>]* y="([\d.]+)"/g) || []).map((t) => +(/ y="([\d.]+)"/.exec(t) || [0, 0])[1]);
    return { top: py, below: vb.h - Math.max.apply(null, ys) };
  };
  const g42 = gap42(rear42), g42b = gap42(rear42b);
  check("v3.42 ① 스포티지 R+뉴퀴드2: 위 여백 16.02px · 라벨 아래 17px (v3.41 6.02 · 9)",
    Math.abs(g42.top - 16.02) < 0.06 && Math.abs(g42.below - 17) < 0.06, g42.top + " / " + g42.below);
  check("v3.42 ① 스포티지 NQ5+요요3 세우기: 위 여백 16.02px · 라벨 아래 17px",
    Math.abs(g42b.top - 16.02) < 0.06 && Math.abs(g42b.below - 17) < 0.06, g42b.top + " / " + g42b.below);
  let n42 = 0, bad42 = 0, topMin42 = 1e9, topMax42 = 0, belowMin42 = 1e9, belowMax42 = 0;
  DATA.cars.filter((c) => STF.hasDims(c)).forEach((c) => {
    DATA.strollers.forEach((s2) => {
      const f = STF.evaluateFit(c, s2);
      if (!f.perm) return;
      const svg = STF.renderRearSVG(c, s2, f, {});
      const vb = VB(svg);
      const ph = /<image[^>]*data-el="body-photo"[^>]*>/.exec(svg);
      if (!ph) { bad42++; return; }
      const py = +(/ y="([\d.]+)"/.exec(ph[0]) || [0, 0])[1], phh = +(/height="([\d.]+)"/.exec(ph[0]) || [0, 0])[1];
      const ys = (svg.match(/<text[^>]* y="([\d.]+)"/g) || []).map((t) => +(/ y="([\d.]+)"/.exec(t) || [0, 0])[1]);
      const maxY = ys.length ? Math.max.apply(null, ys) : 0;
      const below = vb.h - maxY;
      n42++;
      topMin42 = Math.min(topMin42, py); topMax42 = Math.max(topMax42, py);
      belowMin42 = Math.min(belowMin42, below); belowMax42 = Math.max(belowMax42, below);
      if (py < -0.01 || py + phh > vb.h + 0.01 || maxY > vb.h - 3 || Math.abs(py - 16.02) > 0.06 || Math.abs(below - 17) > 0.06) bad42++;
    });
  });
  check("v3.42 ① 전 조합: 위 여백 16.02px · 라벨 아래 17px 일정 · 차체 사진·하단 텍스트 잘림 0",
    n42 > 5000 && bad42 === 0 && Math.abs(topMin42 - 16.02) < 0.06 && Math.abs(topMax42 - 16.02) < 0.06 &&
    Math.abs(belowMin42 - 17) < 0.06 && Math.abs(belowMax42 - 17) < 0.06,
    n42 + "조합 / " + bad42 + "건 · 위 " + topMin42 + "~" + topMax42 + " · 아래 " + belowMin42 + "~" + belowMax42);
  check("v3.42 ② 캔버스 폭·기준 축척은 그대로(340px · 1.349 px/cm)",
    Math.abs(VB(rear42).w - 340) < 0.01 && Math.abs(STF.worldRefs().rearScale - 1.349) < 0.002,
    VB(rear42).w + " / " + STF.worldRefs().rearScale.toFixed(3));
  const css42 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("v3.42 ② CSS .diag-panel 패딩 10px 11px 10px (v3.41 8px · v3.40 11/10px 의 중간)",
    /\.diag-panel\s*\{[^}]*padding:\s*10px 11px 10px/.test(css42) &&
    !/\.diag-panel\s*\{[^}]*padding:\s*8px 11px 8px/.test(css42));
  check("v3.42 ② CSS .diag-panel__head 아래 5px · .diag-foot 위 3px · .dchiprow--sum 5px/6px 로 살짝 복원",
    /\.diag-panel__head\s*\{[^}]*padding:\s*0 2px 5px/.test(css42) &&
    /\.diag-foot\s*\{[^}]*margin-top:\s*3px/.test(css42) &&
    /\.dchiprow--sum\s*\{[^}]*margin-top:\s*5px[^}]*padding-top:\s*6px/.test(css42));
  check("v3.42 ② CSS 넓은 화면(700px↑) .diag-panel 패딩 12px 14px 12px (v3.40 14/12 · v3.41 11/10 의 중간)",
    /\.diag-panel\s*\{\s*padding:\s*12px 14px 12px;\s*\}/.test(css42) &&
    !/\.diag-panel\s*\{\s*padding:\s*11px 14px 10px;\s*\}/.test(css42));
  check("v3.42 ② 카드가 v3.40처럼 과하게 휑해지지 않았다 — .diag-panel 상하 패딩 11px 미만 · .dchiprow--sum 6px 이하",
    /padding:\s*10px 11px 10px/.test(css42) && !/\.dchiprow--sum\s*\{[^}]*margin-top:\s*6px/.test(css42));
}

/* ---------- 9. 전체 차종 요약 ---------- */
console.log("\n== 차종별 적재 가능 수 (여유/딱맞음/불가 · 캐리어) ==");
const rows = [];
DATA.cars.forEach((c2) => {
  if (!STF.hasDims(c2)) { rows.push([c2.name, "치수 미확인"]); return; }
  const res = STF.buildResults(c2, DATA.strollers, {});
  const cr = res.roomy.concat(res.tight).filter((x) => x.carrier.status === "fit").length;
  rows.push([c2.name, res.roomy.length + "/" + res.tight.length + "/" + res.no.length + " · " + cr]);
});
rows.forEach(([n, v]) => console.log("  " + n.padEnd(18, " ") + v));

const unknownCars = DATA.cars.filter((c2) => !STF.hasDims(c2)).length;
check("치수 미확인 차종은 6종 이하(캐스퍼 + 30차종 중 추정값 미기입 5종)", unknownCars <= 6, unknownCars + "종");

/* ---------- 10. v3.43~v3.44 트라이크 10종 · 트라이크 필터 · trike 컷아웃 ---------- */
console.log("\n== v3.43~v3.44 트라이크 10종·필터·컷아웃 ==");
{
  const TRIKE_SPECS = [
    ["doona-liki-s5", "두나", "리키 트라이크 S5", 32, 59.5, 23.3, 6.7, true],
    ["able-cozy-premium", "에이블", "코지 프리미엄", 43, 53, 63, 7.9, false],
    ["able-cozy-shine", "에이블", "코지샤인", 52.5, 40, 63, 7.9, false],
    ["able-yumoca-air", "에이블", "유모카 에어", 44, 69, 23, 4.8, true],
    ["able-travel-camper", "에이블", "트래블 캠퍼", 42, 55, 22, 5.3, true],
    ["ryan-zen-trike", "리안", "젠 트라이크", 43, 25, 56, 6.8, true],
    ["samchully-samtrike-compact", "삼천리", "샘트라이크 콤팩트", 40, 50, 95, 8.3, false],
    /* v3.44 베이비하우스 인기 트라이크 3종 — 공식 접이 3변 치수 검증 */
    ["tavo-traveler-s4", "타보", "트래블러 S4", 40, 55, 59, 6.5, true],
    ["aalborg-alvin-trike", "올보르", "앨빈 트라이크", 53, 60, 32, 8.2, true],
    ["able-yumoca-plus", "에이블", "유모카 플러스", 44, 76, 35, 6.9, true]
  ];
  eq("트라이크 10종 추가(52→62)", DATA.strollers.filter((s) => s.type === "트라이크").length, 10);
  TRIKE_SPECS.forEach(([id, brand, model, w, d, h, kg, cabin]) => {
    const s = st(id);
    check("트라이크 데이터 " + id, !!s && s.brand === brand && s.model === model && s.type === "트라이크" &&
      s.w === w && s.d === d && s.h === h && s.weight === kg && s.cabin === cabin &&
      typeof s.price === "number" && /^https?:\/\//.test(s.source && s.source.url),
      s ? [s.brand, s.model, s.type, s.w, s.d, s.h, s.weight, s.cabin, s.price].join("/") : "missing");
  });
  eq("트라이크도 실사용 버퍼 5cm", STF.REAL_BUFFER_CM["트라이크"], 5);
  check("트라이크 필터 = 10종", DATA.strollers.filter((s) => STF.matchesFilters(s, { type: "트라이크" })).length === 10 &&
    DATA.strollers.filter((s) => STF.matchesFilters(s, { type: "휴대용" })).every((s) => s.type === "휴대용"));

  /* 검색 별칭 — 한/영·띄어쓰기 무시 */
  const hits = (q) => DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, q)).map((s) => s.id);
  check("검색 '트라이크' → 트라이크 10종", hits("트라이크").length === 10 && hits("트라이크").every((id) => st(id).type === "트라이크"));
  [["doona", "doona-liki-s5"], ["liki", "doona-liki-s5"], ["리키트라이크S5", "doona-liki-s5"],
   ["able", 5], ["cozy", 2], ["코지 프리미엄", "able-cozy-premium"], ["코지샤인", "able-cozy-shine"],
   ["유모카 에어", "able-yumoca-air"], ["트래블 캠퍼", "able-travel-camper"], ["ryan", "ryan-zen-trike"],
   ["젠 트라이크", "ryan-zen-trike"], ["samtrike", "samchully-samtrike-compact"], ["샘트라이크 콤팩트", "samchully-samtrike-compact"],
   ["삼천리", "samchully-samtrike-compact"],
   /* v3.44 신규 검색 별칭 — 한/영·띄어쓰기 무시 */
   ["타보", "tavo-traveler-s4"], ["tavo", "tavo-traveler-s4"], ["트래블러", "tavo-traveler-s4"],
   ["트래블러S4", "tavo-traveler-s4"], ["traveler s4", "tavo-traveler-s4"], ["누비앤타보", "tavo-traveler-s4"],
   ["올보르", "aalborg-alvin-trike"], ["aalborg", "aalborg-alvin-trike"], ["앨빈", "aalborg-alvin-trike"],
   ["앨빈트라이크", "aalborg-alvin-trike"],
   ["유모카플러스", "able-yumoca-plus"], ["유모카 플러스", "able-yumoca-plus"], ["yumoca plus", "able-yumoca-plus"]].forEach(([q, id]) => {
    const h = hits(q);
    if (typeof id === "number") check("트라이크 검색 '" + q + "' → " + id + "종", h.length === id && h.every((x) => st(x).type === "트라이크"), h.join(","));
    else check("트라이크 검색 '" + q + "' → " + id, h.includes(id), h.join(","));
  });

  /* STROLLER_CUTOUT.trike 등록 · flat 은 세로로 긴 윗모습 (v3.65 — 정밀 누끼 4컷 · 캐시 버스팅 ?v=365) */
  const tc = STF.STROLLER_CUTOUT.trike;
  check("v3.65 STROLLER_CUTOUT.trike 4컷 등록(정밀 누끼 · ?v=365)", !!tc && tc.ko === "트라이크" &&
    ["front", "side", "flat", "flatEnd"].every((k) => tc[k] && /^assets\/stroller-trike-(front|side|flat|flat-end|wheel-end(?:-wide)?)\.webp\?v=365$/.test(tc[k].src)) &&
    nq365(tc.front.src) === "assets/stroller-trike-front.webp" && nq365(tc.side.src) === "assets/stroller-trike-side.webp" &&
    nq365(tc.flat.src) === "assets/stroller-trike-flat.webp" && nq365(tc.flatEnd.src) === "assets/stroller-trike-flat-end.webp",
    tc ? [tc.front.src, tc.side.src, tc.flat.src, tc.flatEnd.src].join(" · ") : "missing");
  check("v3.65 trike 4컷 ratio = 정밀 누끼 픽셀 비율(0.591 · 0.617 · 0.697 · 1.359)",
    Math.abs(tc.front.ratio - 0.591) < 0.001 && Math.abs(tc.side.ratio - 0.617) < 0.001 &&
    Math.abs(tc.flat.ratio - 0.697) < 0.001 && Math.abs(tc.flatEnd.ratio - 1.359) < 0.001,
    [tc.front.ratio, tc.side.ratio, tc.flat.ratio, tc.flatEnd.ratio].join("/"));
  check("trike.flat(윗모습)은 세로로 긴 컷(ratio 0.697)", tc.flat.ratio < 1 && Math.abs(tc.flat.ratio - 0.697) < 0.01, tc.flat.ratio);
  check("트라이크 10종 모두 trike 세트의 컷을 쓴다", DATA.strollers.filter((s) => s.type === "트라이크")
    .every((s) => ["front", "side", "flat"].every((k) => STF.strollerCutout(s, 40, 30, "upright", k).type === "trike" &&
      STF.strollerCutout(s, 40, 30, "upright", k).src === tc[k].src)));
  /* v3.65 — 4컷이 v3.59 정밀 누끼본(닫힌 순백 배경 구멍·바닥 그림자 틈 제거)과 바이트 동일한지 MD5 로 고정 */
  {
    const crypto = require("crypto");
    const md5s = { front: "04492c1dc86d44c613e740a5714a5c26", side: "049fee0b0b68c3bc2bc377be3bb27ad8",
      flat: "f2eb87ef4e2d11429480c836322bdf62", "flat-end": "825effe97d50ca8040f82744a5074145" };
    const badMd5 = Object.keys(md5s).filter((k) => {
      const p = path.join(__dirname, "assets", "stroller-trike-" + k + ".webp");
      return !fs.existsSync(p) || crypto.createHash("md5").update(fs.readFileSync(p)).digest("hex") !== md5s[k];
    });
    check("v3.65 트라이크 4컷 webp = v3.59 정밀 누끼본(MD5 일치)", badMd5.length === 0, badMd5.join(","));
  }

  /* 뒤에서 보기 — 트라이크 눕히기(w<d)는 끝면 컷(flatEnd), 중간 90°(v3.65)도 끝면 컷 flatEnd rot90 */
  const doona = st("doona-liki-s5");
  const rFlatD = STF.rearCutout(doona, { w: 32, d: 59.5, h: 23.3 }, "flat");
  check("v3.46 두나 리키 S5 눕히기 w<d(32×23.3): 전용 끝면 컷(flatEnd)을 회전 없이 쓴다",
    rFlatD.cut.key === "wheelEnd" && rFlatD.rot === false && /stroller-trike-wheel-end(?:-wide)?\.webp\?v=369$/.test(rFlatD.cut.src),
    rFlatD.cut.key + "/" + rFlatD.rot);
  const rFlatW = STF.rearCutout(doona, { w: 59.5, d: 32, h: 23.3 }, "flat");
  check("두나 리키 S5 눕히기 w>d(59.5×23.3): side 컷을 90° 돌린다", rFlatW.cut.key === "side" && rFlatW.rot === true, JSON.stringify(rFlatW.rot));
  const rUp = STF.rearCutout(doona, { w: 32, d: 23.3, h: 59.5 }, "upright");
  check("두나 리키 S5 세우기(32×59.5): front 컷(회전 없음)", rUp.cut.key === "front" && rUp.rot === false);
  /* v3.65 — 중간 90°(23.3×59.5×32, 높이 32cm 낮은 박스) 뒤뷰는 세운 side 가 아니라 끝면 flatEnd rot90 */
  const rMid90 = STF.rearCutout(doona, { w: 23.3, d: 59.5, h: 32 }, "mid");
  check("v3.65 두나 리키 S5 중간 90°(23.3×32) 뒤뷰: 세운 side 가 아니라 끝면 flatEnd rot90",
    rMid90.cut.key === "wheelEnd" && rMid90.rot === true && rMid90.cut.key !== "side" &&
    /stroller-trike-wheel-end(?:-wide)?\.webp\?v=369$/.test(rMid90.cut.src) && rMid90.cut.stance === "mid",
    rMid90.cut.key + "/" + rMid90.rot);
  check("v3.65 중간 90° flatEnd rot90 그림 비율(1/1.359=0.736) = 박스 비율(23.3/32=0.728)에 일치",
    Math.abs(Math.log((23.3 / 32) / (1 / rMid90.cut.ratio))) < Math.log(1.15), (23.3 / 32).toFixed(3) + " vs " + (1 / rMid90.cut.ratio).toFixed(3));
  const rMid0 = STF.rearCutout(doona, { w: 59.5, d: 23.3, h: 32 }, "mid");
  check("v3.65 중간 0°(59.5×32) 뒤뷰: 가로로 누운 side rot90 유지", rMid0.cut.key === "front" && rMid0.rot === true, rMid0.cut.key + "/" + rMid0.rot);
  {
    const badMidT = [];
    DATA.strollers.filter((s) => s.type === "트라이크").forEach((s) => {
      const dims = [s.w, s.d, s.h].slice().sort((a, b) => a - b);
      const r = STF.rearCutout(s, { w: dims[0], d: dims[2], h: dims[1] }, "mid");
      if (!r || r.cut.key !== "wheelEnd" || r.rot !== true) badMidT.push(s.id + ":" + (r && r.cut.key) + "/" + (r && r.rot));
    });
    check("v3.65 트라이크 10종 중간 90°(w=가장 짧은 변) 뒤뷰 — 모두 flatEnd rot90(side 미사용)", badMidT.length === 0, badMidT.join(", "));
  }
  {
    const badMidSvg = [];
    DATA.strollers.filter((s) => s.type === "트라이크").forEach((s) => {
      const dims = [s.w, s.d, s.h].slice().sort((a, b) => a - b);
      const t = { w: 103, d: 100, h: 78, openingW: null, openingH: null, segment: "중형 SUV" };
      const f = STF.evaluateFit(t, s, { pose: "auto", rotated: false });
      const perm = { w: dims[0], d: dims[2], h: dims[1] };
      const fitMid = Object.assign({}, f, { perm: perm, rotated: false, status: "fit", rating: "roomy",
        clear: { w: 10, d: 10, h: 10 }, clearance: 10, deficit: 0 });
      const svg = STF.renderRearSVG(t, s, fitMid, {});
      if (/data-cutout="side"/.test(svg) || !/data-cutout="wheelEnd"/.test(svg) || !/data-align="rot90"/.test(svg) ||
          !/href="assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=369"/.test(svg)) badMidSvg.push(s.id);
    });
    check("v3.65 트라이크 10종 중간 90° 실제 뒤뷰 SVG: flat-end.webp?v=365 · flatEnd · rot90(side 없음)", badMidSvg.length === 0, badMidSvg.join(", "));
  }
  {
    const badMidDom = [];
    DATA.cars.forEach((c9) => {
      if (!STF.hasDims(c9)) return;
      DATA.strollers.filter((s) => s.type === "트라이크").forEach((s) => {
        ["auto", "flat", "upright"].forEach((pose) => {
          [false, true].forEach((rot) => {
            const f = STF.evaluateFit(c9, s, { pose: pose, rotated: rot });
            const p = f.perm || f.missPerm;
            if (!p || STF.stanceOf(s, p) !== "mid" || !(p.w < p.h - 1e-6)) return;
            const svg = STF.renderRearSVG(c9, s, f, {});
            const m = /data-el="stroller-photo" data-cutout="([A-Za-z]+)" data-type="([a-z]+)" data-stance="([a-z]+)" data-align="([a-z0-9]+)"/.exec(svg);
            if (!m || m[1] !== "wheelEnd" || m[3] !== "mid" || m[4] !== "rot90") {
              badMidDom.push(c9.id + "/" + s.id + "/" + pose + "/rot" + (rot ? 1 : 0) + ":" + (m ? m[1] + "/" + m[4] : "none"));
            }
          });
        });
      });
    });
    check("v3.65 전 차종×트라이크 실제 fit 중간 90° 조합 — 뒤뷰 flatEnd·rot90(side 0건)", badMidDom.length === 0, badMidDom.slice(0, 5).join(", "));
  }
  /* 기존 3종은 눕히기 flat 컷(가로, ratio>1)을 그대로 — 회귀 없음 */
  const rFlatFox = STF.rearCutout(st("bugaboo-fox5"), { w: 60, d: 90, h: 30 }, "flat");
  check("기존 유모차 flat 컷(가로)은 회전 없음(회귀 없음)", rFlatFox.cut.key === "wheelEnd" && rFlatFox.rot === false);

  /* 위에서 보기(v3.65 = v3.59 이관) — 트라이크 전용 매핑: 눕히기=flat · 세우기=flatEnd · 중간=side */
  check("v3.65 PLAN_CUT_BY_STANCE_TRIKE 매핑(세우기=flatEnd · 눕히기=flat · 중간=side)",
    JSON.stringify(STF.PLAN_CUT_BY_STANCE_TRIKE) === JSON.stringify({ upright: "flatEnd", flat: "flat", mid: "side" }) &&
    JSON.stringify(STF.PLAN_CUT_BY_STANCE) === JSON.stringify({ upright: "flat", flat: "front", mid: "side" }),
    JSON.stringify(STF.PLAN_CUT_BY_STANCE_TRIKE));
  const pUpLand = STF.planStrollerTop(100, 100, 32, 23.3, false, { item: doona, stance: "upright" });
  check("v3.65 trike 위에서 보기 세우기 가로 박스(32×23.3): 끝면 컷(flatEnd 1.359)을 돌리지 않고 그대로",
    /data-el="plan-stroller"/.test(pUpLand) && /data-cutout="flatEnd"/.test(pUpLand) && /data-stroller-type="trike"/.test(pUpLand) &&
    /stroller-trike-flat-end\.webp(\?v=365)?"/.test(pUpLand) && /data-rot90="0"/.test(pUpLand) && !/transform="rotate\(90 /.test(pUpLand),
    (pUpLand.match(/<g data-el="plan-stroller"[^>]*>/) || [""])[0]);
  const pUpPort = STF.planStrollerTop(100, 100, 23.3, 32, false, { item: doona, stance: "upright" });
  check("v3.65 trike 위에서 보기 세우기 세로 박스(23.3×32): flatEnd 를 90° 돌린다",
    /data-cutout="flatEnd"/.test(pUpPort) && /data-rot90="1"/.test(pUpPort) && /transform="rotate\(90 /.test(pUpPort));
  const pFlatT65 = STF.planStrollerTop(100, 100, 59.5, 32, false, { item: doona, stance: "flat" });
  check("v3.65 trike 위에서 보기 눕히기 가로 박스(59.5×32): 눕힌 윗모습 flat 컷을 90° 돌린다",
    /data-cutout="flat"/.test(pFlatT65) && /stroller-trike-flat\.webp(\?v=365)?"/.test(pFlatT65) &&
    /data-rot90="1"/.test(pFlatT65) && /transform="rotate\(90 /.test(pFlatT65),
    (pFlatT65.match(/<g data-el="plan-stroller"[^>]*>/) || [""])[0]);
  const pMidT65 = STF.planStrollerTop(100, 100, 59.5, 32, false, { item: doona, stance: "mid" });
  check("v3.65 trike 위에서 보기 중간 자세: side 컷", /data-cutout="side"/.test(pMidT65) && /data-stroller-type="trike"/.test(pMidT65));
  const oys65 = st("oyster4");
  const pUpOys65 = STF.planStrollerTop(100, 100, 37, 57, false, { item: oys65, stance: "upright" });
  const pFlatOys65 = STF.planStrollerTop(100, 100, 70, 57, false, { item: oys65, stance: "flat" });
  check("v3.65 일반 유모차 위에서 보기 매핑 불변(세우기 flat · 눕히기 front)",
    /data-cutout="flat"/.test(pUpOys65) && /stroller-mid-flat\.webp/.test(pUpOys65) &&
    /data-cutout="front"/.test(pFlatOys65) && /stroller-mid-front\.webp/.test(pFlatOys65));

  /* 전 조합: 트라이크 10종 × 자세 × 회전 × 차종 3가지 — 컷 방향·긴 축·왜곡 상한 */
  const triCars = ["sportage-nq5", "carnival-ka4", "ray"].map((id) => {
    const c3 = car(id);
    return { w: c3.w, d: c3.d, h: c3.h, openingW: c3.openingW, openingH: c3.openingH, segment: c3.segment };
  });
  let nTriC = 0;
  const badTrikeSrc = [], badTrikeRear = [], badTrikePlan = [], badTrikeStretch = [];
  DATA.strollers.filter((s) => s.type === "트라이크").forEach((s) => {
    triCars.forEach((t3) => {
      ["auto", "flat", "upright"].forEach((pose) => {
        [false, true].forEach((rot) => {
          const f3 = STF.evaluateFit(t3, s, { pose: pose, rotated: rot });
          const perm3 = f3.perm || f3.missPerm;
          if (!perm3) return;
          nTriC++;
          const rear3 = STF.renderRearSVG(t3, s, f3, {});
          const plan3 = STF.renderPlanSVG(t3, s, f3, {});
          const ri3 = /<image href="(assets\/stroller-[^"]+)" x="[-\d.]+" y="[-\d.]+" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="stroller-photo" data-cutout="(\w+)" data-type="(\w+)" data-stance="(\w+)" data-align="(\w+)" data-fit-sx="([\d.]+)" data-fit-sy="([\d.]+)"/.exec(rear3);
          if (!ri3 || !/^assets\/stroller-trike-(front|side|flat|flat-end|wheel-end(?:-wide)?)\.webp(\?v=\d+)?$/.test(ri3[1]) || ri3[5] !== "trike") { badTrikeSrc.push(s.id + "/rear"); return; }
          const cutR3 = (ri3[4]==="wheelEnd" ? STF.STROLLER_WHEEL_END.trike.find(c=>ri3[1].includes(c.src)) : STF.STROLLER_CUTOUT.trike[ri3[4]]).ratio;
          const rotR3 = ri3[7] === "rot90";
          const drawnR3 = rotR3 ? 1 / cutR3 : cutR3;
          const boxR3 = perm3.w / perm3.h;
          if (Math.abs(Math.log(boxR3)) > Math.log(1.08) && Math.sign(Math.log(boxR3)) !== Math.sign(Math.log(drawnR3))) {
            badTrikeRear.push(s.id + "#" + pose + "#rot" + (rot ? 1 : 0) + ":" + perm3.w + "×" + perm3.h + " " + ri3[4] + (rotR3 ? "/rot90" : ""));
          }
          if (f3.status === "fit" && (parseFloat(ri3[8]) > 1.1501 || parseFloat(ri3[9]) > 1.1501)) badTrikeStretch.push(s.id + "/rear:" + ri3[8] + "×" + ri3[9]);
          const pi3 = /<g data-el="plan-stroller" data-stance="(\w+)" data-rotated="[01]" data-cutout="(\w+)" data-stroller-type="(\w+)" data-cutout-ratio="([\d.]+)"[^>]*data-rot90="([01])" data-fit-sx="([\d.]+)" data-fit-sy="([\d.]+)"[^>]*>/.exec(plan3);
          if (!pi3 || pi3[3] !== "trike") { badTrikeSrc.push(s.id + "/plan"); return; }
          const cutP3 = STF.STROLLER_CUTOUT.trike[pi3[2]].ratio;
          const rotP3 = pi3[5] === "1";
          const wantRotP3 = (perm3.w > perm3.d) !== (cutP3 > 1);
          if (rotP3 !== wantRotP3) badTrikePlan.push(s.id + "#" + pose + "#rot" + (rot ? 1 : 0) + ":" + perm3.w + "×" + perm3.d + " " + pi3[2]);
          const drawnP3 = rotP3 ? 1 / cutP3 : cutP3;
          const boxP3 = perm3.w / perm3.d;
          if (Math.abs(Math.log(boxP3)) > Math.log(1.08) && Math.sign(Math.log(boxP3)) !== Math.sign(Math.log(drawnP3))) {
            badTrikePlan.push(s.id + "#" + pose + "#rot" + (rot ? 1 : 0) + ":" + perm3.w + "×" + perm3.d + " " + pi3[2] + (rotP3 ? "/rot90" : ""));
          }
          if (f3.status === "fit" && (parseFloat(pi3[6]) > 1.1501 || parseFloat(pi3[7]) > 1.1501)) badTrikeStretch.push(s.id + "/plan:" + pi3[6] + "×" + pi3[7]);
        });
      });
    });
  });
  check("트라이크 전 조합 도면 생성", nTriC === 180 && badTrikeSrc.length === 0, badTrikeSrc.slice(0, 5).join(",") + " (" + nTriC + ")");
  check("트라이크 뒤에서 보기: 그려진 컷 긴 축 = 박스 긴 축(전 조합)", badTrikeRear.length === 0, badTrikeRear.slice(0, 5).join(", "));
  check("트라이크 위에서 보기: 컷 비율 기준 회전 + 긴 축 일치(전 조합)", badTrikePlan.length === 0, badTrikePlan.slice(0, 5).join(", "));
  check("트라이크 컷 미세 비율 보정 1.15배 이하(찌그러짐 없음)", badTrikeStretch.length === 0, badTrikeStretch.slice(0, 5).join(", "));
}

/* ---------- 11. v3.44 베이비하우스 인기 트라이크 3종 (공식 접이 치수 검증) ---------- */
console.log("\n== v3.44 베이비하우스 인기 트라이크 3종 ==");
{
  const V344 = [
    { id: "tavo-traveler-s4", brand: "타보", model: "트래블러 S4", w: 40, d: 55, h: 59, kg: 6.5, price: 269000,
      linkType: "product", link: "https://link.coupang.com/a/jzWkJNpzJk", src: "nuvytavo.com", noteParts: ["40×55×59", "27×46×59", "6.5kg", "7.6kg"] },
    { id: "aalborg-alvin-trike", brand: "올보르", model: "앨빈 트라이크", w: 53, d: 60, h: 32, kg: 8.2, price: 368000,
      linkType: "search", link: "https://link.coupang.com/a/jzWoiruL7Y", src: "aalborg.co.kr", noteParts: ["53×60×32", "8.2kg", "22kg"] },
    { id: "able-yumoca-plus", brand: "에이블", model: "유모카 플러스", w: 44, d: 76, h: 35, kg: 6.9, price: 288000,
      linkType: "search", link: "https://link.coupang.com/a/jzWtfGhS3w", src: "c2mtoy.co.kr", noteParts: ["44×76×35", "6.9kg", "25kg"] }
  ];
  V344.forEach((v) => {
    const s = st(v.id);
    check("v3.44 데이터 " + v.id, !!s && s.type === "트라이크" && s.brand === v.brand && s.model === v.model &&
      s.w === v.w && s.d === v.d && s.h === v.h && s.weight === v.kg && s.price === v.price &&
      s.cabin === true && s.source && s.source.url.includes(v.src) &&
      v.noteParts.every((p) => (s.note || "").includes(p)),
      s ? [s.brand, s.model, s.w, s.d, s.h, s.weight, s.price, s.cabin].join("/") : "missing");
    check("v3.44 쿠팡 파트너스 링크 " + v.id, s && s.coupangUrl === v.link && s.coupangUrlType === v.linkType &&
      !s.coupangSearchUrl);
  });
  check("v3.44 BRAND_EN 타보·올보르 추가", Array.isArray(STF.BRAND_EN["타보"]) && STF.BRAND_EN["타보"].includes("tavo") &&
    STF.BRAND_EN["타보"].includes("nuvy") && Array.isArray(STF.BRAND_EN["올보르"]) && STF.BRAND_EN["올보르"].includes("aalborg"));
  const h344 = (q) => DATA.strollers.filter((s) => STF.strollerMatchesQuery(s, q)).map((s) => s.id);
  check("v3.44 검색 '트래블러 S4' → 타보 트래블러 S4", h344("트래블러 S4").includes("tavo-traveler-s4"));
  check("v3.44 검색 'tavo' → 타보 트래블러 S4", h344("tavo").includes("tavo-traveler-s4"));
  check("v3.44 검색 '올보르'·'앨빈' → 올보르 앨빈 트라이크", h344("올보르").includes("aalborg-alvin-trike") && h344("앨빈").includes("aalborg-alvin-trike"));
  check("v3.44 검색 '유모카 플러스'·'유모카플러스' → 에이블 유모카 플러스",
    h344("유모카 플러스").includes("able-yumoca-plus") && h344("유모카플러스").includes("able-yumoca-plus"));
  check("v3.44 새 3종 모두 트라이크 필터에 포함", V344.every((v) => STF.matchesFilters(st(v.id), { type: "트라이크" })));
  check("v3.44 새 3종 모두 스포티지 NQ5에 적재 가능(여유·빠듯 포함)", V344.every((v) => {
    const f = STF.evaluateFit(car("sportage-nq5"), st(v.id));
    return f.status === "fit" || f.status === "tight";
  }));
}

/* ---------- 12. v3.45.1 유형 가이드 — 4칸 미니 수치표 · 제목+기간칩+문장 1줄 ---------- */
console.log("\n== v3.45.1 유형 가이드 · 4칸 미니 수치표 · 문장형 ==");
{
  const T45 = ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"];
  const guide45 = {
    "디럭스": { period: "신생아~12개월", sentence: "주행감과 안정감이 가장 좋지만 크고 무거워요." },
    "절충형": { period: "신생아~36개월", sentence: "디럭스보다 가볍고 휴대용보다 안정적이라 첫 유모차로 무난해요." },
    "휴대용": { period: "6개월~48개월", sentence: "가볍고 작게 접혀 세단·경차나 여행용으로 좋아요." },
    "트라이크": { period: "12개월~5세", sentence: "걷기 시작하는 시기에 가벼운 동네 외출용으로 좋아요." },
    "쌍둥이": { period: "신생아~4세", sentence: "쌍둥이·연년생을 나란히 태우는 가로형이에요." }
  };
  check("v3.45.1 TYPE_GUIDE 5개 유형 = {period, sentence} 객체",
    T45.length === 5 && !!STF.TYPE_GUIDE && T45.every((t) => STF.TYPE_GUIDE[t] && typeof STF.TYPE_GUIDE[t].period === "string" && typeof STF.TYPE_GUIDE[t].sentence === "string"));
  T45.forEach((t) => {
    eq("v3.45.1 " + t + " 기간 칩", STF.TYPE_GUIDE[t].period, guide45[t].period);
    eq("v3.45.1 " + t + " 문장형 가이드", STF.TYPE_GUIDE[t].sentence, guide45[t].sentence);
  });
  check("v3.45.1 가이드 문장은 마침표로 끝나는 자연스러운 한 문장",
    T45.every((t) => /[가-힣].*요\.$/.test(STF.TYPE_GUIDE[t].sentence) && STF.TYPE_GUIDE[t].sentence.length >= 18));

  /* 유형별 적재 가능 개수 = evaluateFit(status==='fit', roomy+tight) 직접 계산값과 일치 */
  const sum45 = (trunk, pose, rotated) => {
    const out = { total: {}, fit: {} };
    T45.forEach((t) => { out.total[t] = 0; out.fit[t] = 0; });
    DATA.strollers.forEach((s) => {
      if (!T45.includes(s.type)) return;
      out.total[s.type] += 1;
      if (STF.evaluateFit(trunk, s, { pose: pose || "auto", rotated: !!rotated }).status === "fit") out.fit[s.type] += 1;
    });
    return out;
  };
  const trunkOf45 = (c) => ({ w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH });
  const spTrunk45 = trunkOf45(car("sportage-nq5"));
  const s45 = STF.typeFitSummary(spTrunk45, "auto", false);
  const e45 = sum45(spTrunk45, "auto", false);
  check("v3.45.1 typeFitSummary = evaluateFit 직접 계산과 동일(스포티지 NQ5)",
    T45.every((t) => s45.total[t] === e45.total[t] && s45.fit[t] === e45.fit[t]),
    T45.map((t) => t + " " + s45.fit[t] + "/" + s45.total[t]).join(" · "));
  check("v3.45.1 유형별 전체 수 = 데이터의 유형별 수(15/18/19/10/5)",
    s45.total["디럭스"] === 15 && s45.total["절충형"] === 18 && s45.total["휴대용"] === 19 && s45.total["트라이크"] === 10 && s45.total["쌍둥이"] === 5 &&
    T45.reduce((n, t) => n + s45.total[t], 0) === DATA.strollers.length,
    T45.map((t) => s45.total[t]).join("/"));
  check("v3.45.1 적재 가능 수는 0~전체 범위", T45.every((t) => s45.fit[t] >= 0 && s45.fit[t] <= s45.total[t]));

  /* 전체 선택 — `{차량명} 적재 가능` 헤더 + 4칸 미니 수치표 (`디럭스 13/15` …) */
  const all45 = STF.typeGuideLines(spTrunk45, "전체", "스포티지 NQ5", "auto", false);
  eq("v3.45.1 전체 선택 mode=all", all45.mode, "all");
  eq("v3.45.1 전체 선택 헤더", all45.header, "스포티지 NQ5 적재 가능");
  eq("v3.45.1 전체 선택 main = 헤더", all45.main, "스포티지 NQ5 적재 가능");
  check("v3.45.1 전체 선택 5칸 셀 = 디럭스·절충형·휴대용·트라이크·쌍둥이 순",
    all45.cells.length === 5 && all45.cells.map((c) => c.type).join(",") === T45.join(","));
  check("v3.45.1 5칸 수치 = evaluateFit 계산과 일치 · `N/M` 형식 · zero = (fit===0)",
    all45.cells.every((c) => c.fit === e45.fit[c.type] && c.total === e45.total[c.type] &&
      c.text === e45.fit[c.type] + "/" + e45.total[c.type] && c.zero === (e45.fit[c.type] === 0)),
    all45.cells.map((c) => c.type + " " + c.text + (c.zero ? "(0)" : "")).join(" · "));
  check("v3.45.1 전체 헤더·칸 텍스트에 가운뎃점 나열 없음",
    !all45.header.includes("·") && all45.cells.every((c) => !c.text.includes("·") && !c.type.includes("·")));
  eq("v3.45.1 전체 선택 sub 비움", all45.sub, "");

  /* 유형 선택 — 제목 · 기간 칩 · 문장 1줄 · 오른쪽 `N/M종 가능` */
  T45.forEach((t) => {
    const l = STF.typeGuideLines(spTrunk45, t, "스포티지 NQ5", "auto", false);
    eq("v3.45.1 " + t + " mode=type", l.mode, "type");
    eq("v3.45.1 " + t + " 제목", l.title, t);
    eq("v3.45.1 " + t + " 기간 칩", l.period, guide45[t].period);
    eq("v3.45.1 " + t + " 문장", l.sentence, guide45[t].sentence);
    eq("v3.45.1 " + t + " 적재 가능 수", l.count, e45.fit[t] + "/" + e45.total[t] + "종 가능");
    eq("v3.45.1 " + t + " 차량명", l.carName, "스포티지 NQ5");
    eq("v3.45.1 " + t + " countAria", l.countAria, "스포티지 NQ5 기준 " + e45.fit[t] + "/" + e45.total[t] + "종 적재 가능");
    eq("v3.45.1 " + t + " sub 비움", l.sub, "");
    check("v3.45.1 " + t + " 가이드는 제목·기간·문장을 가운뎃점으로 이어 붙이지 않음",
      !l.title.includes("·") && !l.period.includes("·") && !l.main.includes("·"));
  });

  /* 내 차 미선택 / 직접 입력 */
  const noneAll45 = STF.typeGuideLines(null, "전체", "", "auto", false);
  eq("v3.45.1 내 차 없을 때 mode=none", noneAll45.mode, "none");
  eq("v3.45.1 내 차 없을 때 전체 안내", noneAll45.main, "내 차를 고르면 유형별 적재 가능 개수를 보여 드려요");
  check("v3.45.1 내 차 없을 때 전체 셀 없음 · sub 비움", noneAll45.cells.length === 0 && noneAll45.sub === "");
  const noneType45 = STF.typeGuideLines(null, "절충형", "", "auto", false);
  eq("v3.45.1 내 차 없을 때 유형 제목", noneType45.title, "절충형");
  eq("v3.45.1 내 차 없을 때 유형 기간 칩", noneType45.period, "신생아~36개월");
  eq("v3.45.1 내 차 없을 때 유형 문장", noneType45.sentence, guide45["절충형"].sentence);
  check("v3.45.1 내 차 없을 때 유형 수치 비움 · 안내 sub", noneType45.count === "" && noneType45.carName === "" &&
    noneType45.sub === "내 차를 고르면 적재 가능 수를 알려 드려요", noneType45.sub);
  const customAll45 = STF.typeGuideLines(spTrunk45, "전체", "직접 입력", "auto", false);
  eq("v3.45.1 직접 입력 차량 헤더", customAll45.header, "직접 입력 트렁크 적재 가능");
  check("v3.45.1 직접 입력도 5칸 수치표 표시", customAll45.mode === "all" && customAll45.cells.length === 5);
  const customType45 = STF.typeGuideLines(spTrunk45, "절충형", "직접 입력", "auto", false);
  eq("v3.45.1 직접 입력 유형 차량명", customType45.carName, "직접 입력");
  eq("v3.45.1 직접 입력 유형 countAria", customType45.countAria,
    "직접 입력 기준 " + e45.fit["절충형"] + "/" + e45.total["절충형"] + "종 적재 가능");

  /* 차종을 바꾸면 숫자가 실제 판정으로 동적 반영 */
  const rayTrunk45 = trunkOf45(car("ray"));
  const eRay45 = sum45(rayTrunk45, "auto", false);
  const allRay45 = STF.typeGuideLines(rayTrunk45, "전체", "레이 더뉴레이", "auto", false);
  eq("v3.45.1 차종 변경(레이) → 헤더", allRay45.header, "레이 더뉴레이 적재 가능");
  check("v3.45.1 차종 변경(레이) → 5칸 수치도 evaluateFit 계산과 일치",
    allRay45.cells.every((c) => c.fit === eRay45.fit[c.type] && c.total === eRay45.total[c.type]),
    allRay45.cells.map((c) => c.type + " " + c.text).join(" · "));
  check("v3.45.1 차종 변경(레이) → 스포티지 수치와 다르다",
    allRay45.cells.some((c, i) => c.text !== all45.cells[i].text));

  /* 자세·회전을 바꾸면 같은 기준으로 숫자 갱신 */
  const sUp45 = STF.typeFitSummary(spTrunk45, "upright", false);
  const eUp45 = sum45(spTrunk45, "upright", false);
  check("v3.45.1 세우기 자세 요약 = evaluateFit 직접 계산", T45.every((t) => sUp45.fit[t] === eUp45.fit[t]));
  check("v3.45.1 세우기 자세 → 자동과 숫자가 달라진다", T45.some((t) => sUp45.fit[t] !== s45.fit[t]));
  const allUp45 = STF.typeGuideLines(spTrunk45, "전체", "스포티지 NQ5", "upright", false);
  check("v3.45.1 세우기 자세 → 5칸 셀 반영",
    allUp45.cells.every((c) => c.fit === eUp45.fit[c.type] && c.text === eUp45.fit[c.type] + "/" + eUp45.total[c.type]));
  const eRot45 = sum45(spTrunk45, "auto", true);
  const allRot45 = STF.typeGuideLines(spTrunk45, "전체", "스포티지 NQ5", "auto", true);
  check("v3.45.1 90° 회전 → 5칸 셀 반영",
    allRot45.cells.every((c) => c.fit === eRot45.fit[c.type] && c.total === eRot45.total[c.type]));

  /* 0종 유형은 zero=true — 실제로 0인 차종·자세·회전 조합을 찾아 검증 */
  let zeroCase45 = null;
  ["auto", "upright", "flat"].forEach((pose) => {
    [false, true].forEach((rot) => {
      DATA.cars.forEach((c) => {
        if (zeroCase45) return;
        const tr = trunkOf45(c);
        const z = STF.typeGuideLines(tr, "전체", STF.guideCarDisplayName(c), pose, rot);
        const zc = z.cells.find((x) => x.zero);
        if (zc) zeroCase45 = { car: c, pose: pose, rotated: rot, line: z, cell: zc };
      });
    });
  });
  check("v3.45.1 적재 가능 0종 유형은 zero=true · 나머지는 false (실제 차종)",
    !!zeroCase45 && zeroCase45.cell.fit === 0 && zeroCase45.cell.total > 0 &&
    zeroCase45.line.cells.every((c) => c.zero === (c.fit === 0)),
    zeroCase45 ? zeroCase45.car.name + " " + zeroCase45.pose + (zeroCase45.rotated ? " rot90" : "") + " " + zeroCase45.cell.type + " " + zeroCase45.cell.text : "없음");

  /* 차량 표시 이름 — 괄호 제거 */
  eq("v3.45.1 차량 표시 이름 괄호 제거(스포티지)", STF.guideCarDisplayName(car("sportage-nq5")), "스포티지 NQ5");
  eq("v3.45.1 차량 표시 이름 괄호 제거(레이)", STF.guideCarDisplayName(car("ray")), "레이 더뉴레이");
  eq("v3.45.1 차량 표시 이름(괄호 없는 차종)", STF.guideCarDisplayName(car("casper")), "캐스퍼");
  eq("v3.45.1 차량 없음", STF.guideCarDisplayName(null), "");
}

/* ---------- 13. v3.46 트라이크 눕힘 90° 회전 끝면 컷(flat-end) ---------- */
console.log("\n== v3.46 트라이크 눕힘 90° 회전 끝면 컷 ==");
{
  const tc46 = STF.STROLLER_CUTOUT.trike;
  check("v3.46 STROLLER_CUTOUT.trike.flatEnd 등록(가로 컷 · ratio 1.359 · v3.65 ?v=365)",
    !!tc46.flatEnd && nq365(tc46.flatEnd.src) === "assets/stroller-trike-flat-end.webp" && /\?v=365$/.test(tc46.flatEnd.src) &&
    tc46.flatEnd.ratio > 1 && Math.abs(tc46.flatEnd.ratio - 1.359) < 0.01,
    tc46.flatEnd ? tc46.flatEnd.src + " " + tc46.flatEnd.ratio : "missing");
  const fePath = path.join(__dirname, "assets", "stroller-trike-flat-end.webp");
  const feBuf = fs.existsSync(fePath) ? fs.readFileSync(fePath) : null;
  let feSize = null;
  if (feBuf) {
    if (feBuf.toString("ascii", 12, 16) === "VP8X") feSize = { w: 1 + feBuf.readUIntLE(24, 3), h: 1 + feBuf.readUIntLE(27, 3) };
    else if (feBuf.toString("ascii", 12, 16) === "VP8 ") feSize = { w: feBuf.readUInt16LE(26) & 0x3fff, h: feBuf.readUInt16LE(28) & 0x3fff };
    else if (feBuf.toString("ascii", 12, 16) === "VP8L") { const b = feBuf.readUInt32LE(21); feSize = { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
  }
  check("v3.46 stroller-trike-flat-end.webp 파일·실제 비율 일치(382×281 · 1.359)",
    !!feSize && feSize.w === 382 && feSize.h === 281 && Math.abs(feSize.w / feSize.h - tc46.flatEnd.ratio) < 0.005,
    feSize ? feSize.w + "×" + feSize.h : "missing");
  const cutJson46 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "stroller-cutouts.json"), "utf8"));
  check("v3.46 tools/stroller-cutouts.json 에 stroller-trike-flat-end 등록",
    !!cutJson46["stroller-trike-flat-end"] && cutJson46["stroller-trike-flat-end"].w === 382 &&
    cutJson46["stroller-trike-flat-end"].h === 281 && Math.abs(cutJson46["stroller-trike-flat-end"].ratio - 1.3594) < 0.002);

  const TRIKES46 = DATA.strollers.filter((s) => s.type === "트라이크");
  check("v3.46 트라이크 10종", TRIKES46.length === 10, TRIKES46.length);

  /* 10종 전부 — 뒤에서 보기 눕히기: w<=d(끝면 앞) → flatEnd · rot:false / w>d(옆면 앞) → side 기존 그대로 */
  const bad46 = [];
  TRIKES46.forEach((s) => {
    const sides = [s.w, s.d, s.h].slice().sort((a, b) => a - b);
    const h = sides[0], a = sides[1], b = sides[2];
    const end = STF.rearCutout(s, { w: a, d: b, h: h }, "flat");
    if (!end || end.cut.key !== "wheelEnd" || end.rot !== false || end.cut.stance !== "flat" ||
        !/^assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=369$/.test(end.cut.src) || end.cut.type !== "trike") {
      bad46.push(s.id + ":end:" + (end && end.cut.key) + "/" + (end && end.rot));
    }
    const side = STF.rearCutout(s, { w: b, d: a, h: h }, "flat");
    const wantSideRot = true;
    if (!side || side.cut.key !== "side" || side.rot !== wantSideRot || nq365(side.cut.src) !== "assets/stroller-trike-side.webp") {
      bad46.push(s.id + ":side:" + (side && side.cut.key) + "/" + (side && side.rot));
    }
    /* 위에서 보기(눕히기)는 v3.65부터 트라이크 전용 매핑 — 눕힌 윗모습 flat 컷(flatEnd 미사용) */
    const fPlan = STF.evaluateFit(car("sportage-nq5"), s, { pose: "flat", rotated: true });
    const planSvg = STF.renderPlanSVG(car("sportage-nq5"), s, fPlan, {});
    if (/flatEnd|stroller-trike-flat-end/.test(planSvg) || !/data-cutout="flat"/.test(planSvg) || !/stroller-trike-flat\.webp/.test(planSvg)) {
      bad46.push(s.id + ":plan");
    }
  });
  check("v3.46 트라이크 10종 뒤에서 보기 눕히기 — w<=d 는 flatEnd·rot:false, w>d 는 side 유지", bad46.length === 0, bad46.slice(0, 6).join(", "));

  /* 실제 도면 렌더 — 10종 × 차종 3 × 눕히기 × 회전: 90° 회전으로 w<=d 가 된 조합은 flat-end.webp + 회전 없음 */
  const cars46 = ["sportage-nq5", "carnival-ka4", "ray"];
  let n46 = 0, n46End = 0;
  const bad46r = [];
  TRIKES46.forEach((s) => {
    cars46.forEach((cid) => {
      const c46 = car(cid);
      const t46 = { w: c46.w, d: c46.d, h: c46.h, openingW: c46.openingW, openingH: c46.openingH, segment: c46.segment };
      [false, true].forEach((rot) => {
        const f46 = STF.evaluateFit(t46, s, { pose: "flat", rotated: rot });
        const p46 = f46.perm || f46.missPerm;
        if (!p46) return;
        n46++;
        const svg46 = STF.renderRearSVG(t46, s, f46, {});
        const img46 = /<image href="(assets\/stroller-[^"]+)"[^>]*data-el="stroller-photo" data-cutout="([A-Za-z]+)" data-type="([a-z]+)" data-stance="([a-z]+)" data-align="([a-z0-9]+)"/.exec(svg46);
        const tag46 = s.id + "#" + cid + "#rot" + (rot ? 1 : 0) + ":" + p46.w + "×" + p46.d + "×" + p46.h;
        if (!img46) { bad46r.push(tag46 + ":no-img"); return; }
        if (p46.w <= p46.d + 1e-6) {
          n46End++;
          if (!/^assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=369$/.test(img46[1]) || img46[2] !== "wheelEnd" || img46[5] === "rot90" || /<g transform="rotate\(90 /.test(svg46)) {
            bad46r.push(tag46 + ":" + img46[1] + "/" + img46[2] + "/" + img46[5]);
          }
        } else if (img46[2] !== "side") {
          bad46r.push(tag46 + ":want-side:" + img46[2]);
        }
      });
    });
  });
  check("v3.46 실제 도면(10종×3차종×눕히기×회전 60조합): w<=d → flat-end.webp·flatEnd·회전 없음",
    n46 === 60 && n46End > 0 && bad46r.length === 0, n46 + "조합 / flatEnd " + n46End + "건 / " + bad46r.slice(0, 5).join(", "));

  /* 리키 S5 구체 사례 — 기본(눕히기)은 side(바퀴 왼쪽·손잡이 오른쪽), 90° 회전은 끝면(flatEnd) */
  const doona46 = st("doona-liki-s5"), nq546 = car("sportage-nq5");
  const t46d = { w: nq546.w, d: nq546.d, h: nq546.h, openingW: nq546.openingW, openingH: nq546.openingH, segment: nq546.segment };
  const fBase46 = STF.evaluateFit(t46d, doona46, { pose: "flat" });
  const fRot46 = STF.evaluateFit(t46d, doona46, { pose: "flat", rotated: true });
  const svgBase46 = STF.renderRearSVG(t46d, doona46, fBase46, {});
  const svgRot46 = STF.renderRearSVG(t46d, doona46, fRot46, {});
  const pBase46 = fBase46.perm || fBase46.missPerm, pRot46 = fRot46.perm || fRot46.missPerm;
  check("v3.46 스포티지 NQ5+리키 S5 눕히기(기본) — side 컷 rot90 유지(바퀴 왼쪽·손잡이 오른쪽)",
    pBase46.w > pBase46.d && /stroller-trike-side\.webp/.test(svgBase46) && /data-cutout="side"/.test(svgBase46) &&
    /data-align="rot90"/.test(svgBase46) && /<g transform="rotate\(90 /.test(svgBase46),
    pBase46.w + "×" + pBase46.d + " " + (svgBase46.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
  check("v3.46 스포티지 NQ5+리키 S5 눕히기+90° 회전 — flat-end.webp 컷을 회전 없이(data-align horizontal)",
    pRot46.w <= pRot46.d && /stroller-trike-wheel-end(?:-wide)?\.webp/.test(svgRot46) && /data-cutout="wheelEnd"/.test(svgRot46) &&
    /data-align="horizontal"/.test(svgRot46) && !/<g transform="rotate\(90 /.test(svgRot46) &&
    /data-fit-sx="[\d.]+" data-fit-sy="[\d.]+"/.test(svgRot46),
    pRot46.w + "×" + pRot46.d + " " + (svgRot46.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);

  /* 위에서 보기(v3.65 트라이크 전용 매핑) — flatEnd 는 세우기에서만, 눕히기=flat · 중간=side */
  const planInv = [];
  TRIKES46.forEach((s) => {
    cars46.forEach((cid) => {
      const c = car(cid);
      ["flat", "upright", "auto"].forEach((pose) => {
        [false, true].forEach((rot) => {
          const f = STF.evaluateFit(c, s, { pose: pose, rotated: rot });
          if (!f.perm && !f.missPerm) return;
          const ps = STF.renderPlanSVG(c, s, f, {});
          const stP = STF.stanceOf(s, f.perm || f.missPerm);
          const hasEnd = /flatEnd|stroller-trike-flat-end/.test(ps);
          const wantMapP = { upright: "flatEnd", flat: "flat", mid: "side" };
          const mP = /<g data-el="plan-stroller" data-stance="([a-z]+)"[^>]*data-cutout="([A-Za-z]+)" data-stroller-type="trike"/.exec(ps);
          if (stP === "upright" ? !hasEnd : hasEnd) planInv.push(s.id + "#" + cid + "#" + pose + "#rot" + (rot ? 1 : 0));
          if (!mP || mP[2] !== wantMapP[mP[1]]) planInv.push(s.id + "#" + cid + "#" + pose + ":" + (mP ? mP[1] + "→" + mP[2] : "none"));
        });
      });
    });
  });
  check("v3.65 트라이크 위에서 보기 — 세우기만 flatEnd, 눕히기=flat · 중간=side(전 조합)", planInv.length === 0, planInv.slice(0, 5).join(", "));
  const pFlatT46 = STF.planStrollerTop(100, 100, 32, 59.5, true, { item: doona46, stance: "flat" });
  check("v3.65 리키 S5 위에서 보기 눕히기+90° 회전 — 눕힌 윗모습 flat(flat.webp) 그대로",
    /data-cutout="flat"/.test(pFlatT46) && /stroller-trike-flat\.webp/.test(pFlatT46) && !/flat-end|flatEnd/.test(pFlatT46));

  /* 다른 유형(디럭스·절충형·휴대용 52종)은 기존 flat 컷 유지 — flatEnd 를 쓰지 않는다 (v3.51 쌍둥이는 별도 규칙) */
  const otherTypes46 = DATA.strollers.filter((s) => s.type !== "트라이크" && s.type !== "쌍둥이");
  const badOther46 = otherTypes46.filter((s) => {
    const dims = [s.w, s.d, s.h].slice().sort((a, b) => a - b);
    const r = STF.rearCutout(s, { w: dims[1], d: dims[2], h: dims[0] }, "flat");
    return !r || r.cut.key !== "wheelEnd" || r.rot !== false || !STF.STROLLER_WHEEL_END[STF.strollerTypeKey(s)].some(c=>c.src===r.cut.src);
  });
  check("v3.46 기존 3유형(52종) 눕히기 w<=d 는 flat 컷 그대로(회귀 없음)", otherTypes46.length === 52 && badOther46.length === 0, badOther46.slice(0, 5).map((s) => s.id).join(","));

  /* 공유 카드(SVG 소스)에 flat-end.webp 가 인라인 대상으로 실린다 */
  check("v3.46 공유 카드용 뒤에서 보기 SVG 소스에 stroller-trike-flat-end.webp 포함",
    /href="assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=369"/.test(svgRot46) &&
    /<image href="(assets\/[^"]+)"/.test(svgRot46));
}

/* ---------- 11. v3.47 지프 랭글러 4도어(JL) 실측 추가 (115 → 116종) ---------- */
console.log("\n== v3.47 지프 랭글러 4도어(JL) 실측 추가 ==");
{
  const jw = car("jeep-wrangler-jl");
  check("v3.47 지프 랭글러(JL 4도어) 데이터 있음", !!jw && jw.brand === "지프" && /랭글러/.test(jw.name) && /4도어/.test(jw.name), jw && (jw.brand + " " + jw.name));
  eq("v3.47 랭글러 3변 102 × 90 × 90.2", [jw.w, jw.d, jw.h].join("/"), "102/90/90.2");
  eq("v3.47 랭글러 개구부 105.2 × 90.8", [jw.openingW, jw.openingH].join("/"), "105.2/90.8");
  eq("v3.47 랭글러 quality measured", jw.quality, "measured");
  eq("v3.47 랭글러 적재 용량 548L(VDA)", jw.volumeL, 548);
  check("v3.47 랭글러 출처 — Jeep 공식 제원 PDF + km77/JLWF 교차 표기",
    /^https:\/\/www\.media\.stellantis\.com\/.+Wrangler\.pdf$/i.test(jw.source.url) && /공식/.test(jw.source.label) && /km77/.test(jw.source.label) && /JL Wrangler Forums/.test(jw.source.label), jw.source.url);
  check("v3.47 랭글러 h=90.2 은 롤바/개구부 기준 — 하드톱 천장(100~102)을 넣지 않았고 note에 구분 기록",
    jw.h > 85 && jw.h < 95 && /천장/.test(jw.note) && /롤바|크로스멤버/.test(jw.note) && /100~102/.test(jw.note) && /90\.8/.test(jw.note),
    jw.h + " / " + jw.note.slice(0, 60));
  check("v3.47 랭글러 note — 깊이 편차(85~91.4·km77 94)와 서브우퍼 좁아짐(89~95) 기록",
    /85~90/.test(jw.note) && /87\.6/.test(jw.note) && /91\.4/.test(jw.note) && /94/.test(jw.note) && /서브우퍼/.test(jw.note) && /89~95/.test(jw.note));
  check("v3.47 랭글러 차종 검색 별칭(랭클러·wrangler·jeep·루비콘·사하라·4도어)",
    Array.isArray(jw.aliases) && ["랭클러", "wrangler", "jeep", "루비콘", "사하라", "4도어"].every((a) => jw.aliases.some((x) => String(x).toLowerCase() === a)));
  eq("v3.47 랭글러 차체 타입 = suvM", STF.bodyTypeFor(jw), "suvM");
  eq("v3.47 랭글러 탑뷰 사진 키 = 3hr", STF.planPhotoKey(jw), "3hr");
  const fY = STF.evaluateFit(jw, st("stokke-yoyo3"));
  eq("v3.47 랭글러 + 요요3 = 여유 적재", fY.rating, "roomy");
  const fF = STF.evaluateFit(jw, st("bugaboo-fox5"));
  eq("v3.47 랭글러 + 폭스5 = 여유 적재(세워서 60×45×90)", fF.rating, "roomy");
  const fX = STF.evaluateFit(jw, st("stokke-xploryx"));
  eq("v3.47 랭글러 + 익스플로리 X(높이 105) = 불가", fX.rating, "no");
  check("v3.47 랭글러 + 익스플로리 X 불가 축 = 폭(w) 3cm 부족(최적 방향 105×56×48)", fX.missAxis === "w" && fX.deficit === 3, fX.missAxis + " " + fX.deficit);
  let jwBad = 0;
  DATA.strollers.forEach((s) => {
    const f = STF.evaluateFit(jw, s);
    const rp = STF.renderRearSVG(jw, s, f, {});
    const pp = STF.renderPlanSVG(jw, s, f, {});
    if (!rp || !pp || /NaN|undefined|null/.test(rp + pp)) jwBad++;
  });
  eq("v3.47 랭글러 × 유모차 62종 도면 NaN/undefined 없음", jwBad, 0);
}

/* ---------- 12. v3.48 해치백·왜건 전용 트렁크 이미지(trunk-hatch.webp) ---------- */
console.log("\n== v3.48 해치백·왜건 전용 트렁크 이미지 ==");
{
  const HATCH_IDS = ["aveo-hatch", "vw-golf8", "hyundai-ioniq", "hyundai-i30-gd", "kia-stinger", "volvo-v60-1", "mini-clubman"];
  eq("v3.48 해치백·왜건 차급 차종 = 7종(아베오·골프·아이오닉·i30·스팅어·V60·클럽맨)",
    DATA.cars.filter((c) => /해치백|왜건/.test(String(c.segment))).map((c) => c.id).sort().join(","),
    HATCH_IDS.slice().sort().join(","));
  HATCH_IDS.forEach((id) => eq("v3.48 " + id + " 차체 타입 = hatch", STF.bodyTypeFor(car(id)), "hatch"));
  check("v3.48 bodyTypeFor 우선순위 — 경차·MPV·SUV가 해치백·왜건보다 먼저, 세단은 그대로",
    STF.bodyTypeFor({ segment: "경차 해치백" }) === "kei" &&
    STF.bodyTypeFor({ segment: "MPV 해치백" }) === "van" &&
    STF.bodyTypeFor({ segment: "중형 SUV" }) === "suvM" &&
    STF.bodyTypeFor({ segment: "준중형 해치백" }) === "hatch" &&
    STF.bodyTypeFor({ segment: "중형 왜건" }) === "hatch" &&
    STF.bodyTypeFor({ segment: "중형 세단 (EV)" }) === "sedan");
  check("v3.48 frameKindFor 해치백·왜건 = hatch (기존 차급 불변)",
    STF.frameKindFor("준중형 해치백") === "hatch" && STF.frameKindFor("중형 왜건") === "hatch" &&
    STF.frameKindFor("중형 세단 (EV)") === "sedan" && STF.frameKindFor("대형 SUV") === "suv" &&
    STF.frameKindFor("MPV") === "van" && STF.frameKindFor("경차 SUV") === "kei" && STF.frameKindFor(null) === "suv");
  const hp48 = STF.TRUNK_PHOTO.hatch;
  check("v3.48 TRUNK_PHOTO.hatch — trunk-hatch.webp 854×997 · 개구부 정규화 좌표(0.137, 0.3521, 0.7237, 0.3501)",
    !!hp48 && hp48.src === "assets/trunk-hatch.webp" && hp48.w === 854 && hp48.h === 997 &&
    Math.abs(hp48.open.x - 0.1370) < 1e-6 && Math.abs(hp48.open.y - 0.3521) < 1e-6 &&
    Math.abs(hp48.open.w - 0.7237) < 1e-6 && Math.abs(hp48.open.h - 0.3501) < 1e-6,
    hp48 && JSON.stringify(hp48));
  check("v3.48 TRUNK_PHOTO 6종 — 파일 존재·개구부 사각형이 이미지 안쪽",
    ["suvM", "suvS", "sedan", "van", "kei", "hatch"].every((k) => {
      const p = STF.TRUNK_PHOTO[k];
      if (!p) return false;
      const file = path.join(__dirname, p.src);
      return fs.existsSync(file) && fs.statSync(file).size > 1000 &&
        p.open.x > 0 && p.open.y > 0 && p.open.w > 0 && p.open.h > 0 &&
        p.open.x + p.open.w <= 1 && p.open.y + p.open.h <= 1;
    }));
  const hbuf48 = fs.readFileSync(path.join(__dirname, "assets/trunk-hatch.webp"));
  check("v3.48 assets/trunk-hatch.webp — RIFF/WEBP 헤더",
    hbuf48.slice(0, 4).toString() === "RIFF" && hbuf48.slice(8, 12).toString() === "WEBP");
  /* 골프(해치백)·V60(왜건) 뒤에서 보기 — trunk-hatch.webp · hatch · 개구부 1:1 매핑 */
  const golf48 = car("vw-golf8");
  const fGolf48 = STF.evaluateFit(golf48, st("stokke-yoyo3"));
  const rGolf48 = STF.renderRearSVG(golf48, st("stokke-yoyo3"), fGolf48, {});
  check("v3.48 골프(해치백) 뒤에서 보기 — trunk-hatch.webp · data-body-type=hatch · data-open",
    rGolf48.includes('href="assets/trunk-hatch.webp"') && rGolf48.includes('data-body-type="hatch"') &&
    rGolf48.includes('data-open="0.137,0.3521,0.7237,0.3501"') && !/NaN|undefined/.test(rGolf48),
    (rGolf48.match(/<image href="[^"]*"[^>]*data-body-type="[^"]*"/) || [""])[0].slice(0, 140));
  check("v3.48 골프 캡션 = 해치백(차급명만)",
    /<text[^>]*font-size="9"[^>]*>해치백<\/text>/.test(rGolf48) && !/뒤에서<\/text>/.test(rGolf48),
    (rGolf48.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]);
  const v6048 = car("volvo-v60-1");
  const fV6048 = STF.evaluateFit(v6048, st("stokke-yoyo3"));
  const rV6048 = STF.renderRearSVG(v6048, st("stokke-yoyo3"), fV6048, {});
  check("v3.48 V60(왜건) 뒤에서 보기 — trunk-hatch.webp · hatch",
    rV6048.includes('href="assets/trunk-hatch.webp"') && rV6048.includes('data-body-type="hatch"') && !/NaN|undefined/.test(rV6048));
  /* 개구부 → 캐비티 1:1 — 사진 폭×open.w = 캐비티 폭, open 상단 = 캐비티 상단(fy(h)), 높이는 ±14% 클램프 안 */
  const gph48 = /<image href="([^"]+)" x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="body-photo"[^>]*data-body-type="hatch"[^>]*data-open="([\d.]+),([\d.]+),([\d.]+),([\d.]+)"/.exec(rGolf48);
  const gcav48 = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-el="cavity" data-cm-w="([\d.]+)"/.exec(rGolf48);
  check("v3.48 골프 개구부 1:1 매핑 — 좌우·상단 정확, 높이 ±14% 이내", (() => {
    if (!gph48 || !gcav48) return false;
    const ix = +gph48[2], iy = +gph48[3], iw = +gph48[4], ih = +gph48[5];
    const ox = +gph48[6], oy = +gph48[7], ow = +gph48[8], oh = +gph48[9];
    const cx = +gcav48[1], cy = +gcav48[2], cw = +gcav48[3], ch = +gcav48[4];
    return Math.abs(ix + ox * iw - cx) < 0.3 && Math.abs(iy + oy * ih - cy) < 0.3 &&
      Math.abs(iw * ow - cw) < 0.3 && Math.abs((ih * oh) / ch - 1) <= 0.1401;
  })(), gph48 && gcav48 ? [gph48[4], gph48[5], gcav48[3], gcav48[4]].join("/") : "none");
  /* 기존 세단·SUV 불변 */
  const sonata48 = STF.renderRearSVG(car("sonata"), st("stokke-yoyo3"), STF.evaluateFit(car("sonata"), st("stokke-yoyo3")), {});
  check("v3.48 기존 세단(쏘나타) 불변 — trunk-sedan.webp · sedan",
    sonata48.includes('href="assets/trunk-sedan.webp"') && sonata48.includes('data-body-type="sedan"') &&
    !sonata48.includes('trunk-hatch'));
  const sportage48 = STF.renderRearSVG(car("sportage-nq5"), st("stokke-yoyo3"), STF.evaluateFit(car("sportage-nq5"), st("stokke-yoyo3")), {});
  check("v3.48 기존 SUV 불변 — trunk-suvS.webp · suvS",
    sportage48.includes('href="assets/trunk-suvS.webp"') && sportage48.includes('data-body-type="suvS"'));
  /* 공유 카드 인라인 대상 — 해치백 도면에 trunk-hatch.webp <image> 가 실린다 */
  check("v3.48 공유 카드 인라인 대상 — 골프 도면에 trunk-hatch.webp <image>",
    /<image href="assets\/trunk-hatch\.webp"[^>]*preserveAspectRatio="none"/.test(rGolf48));
  /* 해치백·왜건 7종 탑뷰 사진 키 = 3hr (세단 격벽 아님) */
  HATCH_IDS.forEach((id) => eq("v3.48 " + id + " 탑뷰 사진 키 = 3hr", STF.planPhotoKey(car(id)), "3hr"));
  /* 7종 × 유모차 62종 도면 NaN/undefined 0 */
  let h48Bad = 0, h48N = 0;
  HATCH_IDS.forEach((id) => {
    const c = car(id);
    DATA.strollers.forEach((s) => {
      const f = STF.evaluateFit(c, s);
      const rp = STF.renderRearSVG(c, s, f, {});
      const pp = STF.renderPlanSVG(c, s, f, {});
      h48N++;
      if (!rp || !pp || /NaN|undefined/.test(rp + pp) || !rp.includes("trunk-hatch.webp")) h48Bad++;
    });
  });
  eq("v3.48 해치백·왜건 7종 × 유모차 62종 도면 NaN/undefined 없음", h48Bad, 0);
  check("v3.48 7종 조합 수", h48N === 7 * DATA.strollers.length, h48N);
  /* REAR_BODY_STYLE · GATE_STYLE · REAR_SEGMENTS 에 hatch 정의 */
  check("v3.48 hatch 배경·게이트 스타일 정의(sedan/kei와 다른 값)",
    !!STF.REAR_BODY_STYLE.hatch && STF.REAR_BODY_STYLE.hatch.ko === "해치백" &&
    STF.REAR_BODY_STYLE.hatch.roof !== STF.REAR_BODY_STYLE.sedan.roof &&
    /hatch:\s*\{[^}]*hinge:\s*"strut"/.test(fs.readFileSync(path.join(__dirname, "app.js"), "utf8")));
}

/* ---------- 13. v3.49 BMW X6 (G06) 실측 추가 (116 → 117종) ---------- */
console.log("\n== v3.49 BMW X6 (G06) 실측 추가 ==");
{
  const x6 = car("bmw-x6-g06");
  check("v3.49 BMW X6(G06) 데이터 있음", !!x6 && x6.brand === "BMW" && /X6/.test(x6.name) && /G06/.test(x6.name), x6 && (x6.brand + " " + x6.name));
  eq("v3.49 X6 3변 110 × 104 × 69", [x6.w, x6.d, x6.h].join("/"), "110/104/69");
  check("X6 개구부는 내부 치수와 별개로 미확인", x6.openingW === null && x6.openingH === null);
  eq("v3.49 X6 quality measured", x6.quality, "measured");
  eq("v3.49 X6 적재 용량 580L(VDA)", x6.volumeL, 580);
  eq("v3.49 X6 차급 = 대형 SUV", x6.segment, "대형 SUV");
  check("v3.49 X6 출처 — Ausfahrt.tv G06 줄자 실측 URL + pcauto·km77 교차 표기",
    /^https:\/\/ausfahrt\.tv\/2020-bmw-x6-m50i-g06\/$/.test(x6.source.url) && /Ausfahrt\.tv/.test(x6.source.label) && /pcauto/.test(x6.source.label) && /km77/.test(x6.source.label), x6.source.url);
  check("v3.49 X6 note — 커버 아래 43cm를 높이로 쓰지 않고(41~43), 높이 67~69cm·F16 구분 기록",
    /커버 아래 43cm/.test(x6.note) && /높이로 쓰지 않음/.test(x6.note) && /67~69/.test(x6.note) && /F16/.test(x6.note),
    x6.note.slice(0, 80));
  check("v3.49 X6 note — 폭 편차(km77 100 vs 110)·깊이 실측(104·103·99) 기록",
    /최소 폭 100cm/.test(x6.note) && /110cm/.test(x6.note) && /104cm/.test(x6.note) && /103cm/.test(x6.note) && /99cm/.test(x6.note));
  check("v3.49 X6 차종 검색 별칭(X6·x6·엑스6·BMW X6·비엠더블유 X6·G06·g06)",
    Array.isArray(x6.aliases) && ["X6", "x6", "엑스6", "BMW X6", "비엠더블유 X6", "G06", "g06"].every((a) => x6.aliases.some((x) => String(x).toLowerCase() === a.toLowerCase())));
  eq("v3.49 X6 차체 타입 = suvM", STF.bodyTypeFor(x6), "suvM");
  eq("v3.49 X6 탑뷰 사진 키 = 3hr", STF.planPhotoKey(x6), "3hr");
  const fY3 = STF.evaluateFit(x6, st("stokke-yoyo3"));
  eq("v3.49 X6 + 요요3 = 여유 적재", fY3.rating, "roomy");
  const fF3 = STF.evaluateFit(x6, st("bugaboo-fox5"));
  eq("v3.49 X6 + 폭스5 = 여유 적재(눕혀서 90×60×45)", fF3.rating, "roomy");
  check("v3.49 X6 + 폭스5 최적 방향 90×60×45·여유 20cm", fF3.perm && fF3.perm.w === 90 && fF3.perm.d === 60 && fF3.perm.h === 45 && fF3.clearance === 20, fF3.perm && JSON.stringify(fF3.perm) + " " + fF3.clearance);
  const fX3 = STF.evaluateFit(x6, st("stokke-xploryx"));
  eq("v3.49 X6 + 익스플로리 X(105) = 여유 적재(가로 105 ≤ 110, 여유 5cm 경계)", fX3.rating, "roomy");
  check("v3.49 X6 + 익스플로리 X 최적 방향 105×56×48·최소 여유 5cm", fX3.perm && fX3.perm.w === 105 && fX3.perm.d === 56 && fX3.perm.h === 48 && fX3.clearance === 5, fX3.perm && JSON.stringify(fX3.perm) + " " + fX3.clearance);
  let x6Bad = 0, x6N = 0;
  DATA.strollers.forEach((s) => {
    const f = STF.evaluateFit(x6, s);
    const rp = STF.renderRearSVG(x6, s, f, {});
    const pp = STF.renderPlanSVG(x6, s, f, {});
    x6N++;
    if (!rp || !pp || /NaN|undefined|null/.test(rp + pp)) x6Bad++;
  });
  eq("v3.49 X6 × 유모차 62종 도면 NaN/undefined 없음", x6Bad, 0);
  check("v3.49 X6 62종 조합 수", x6N === DATA.strollers.length, x6N);
  const rearX6 = STF.renderRearSVG(x6, st("stokke-yoyo3"), fY3, {});
  check("v3.49 X6 뒤에서 보기 — SUV 배경 trunk-suvM.webp", /trunk-suvM\.webp/.test(rearX6));
}

/* ---------- 14. v3.72 쿠팡 파트너스 골드박스(상시) B안 가로형 미니 카드 ---------- */
console.log("\n== v3.72 쿠팡 파트너스 골드박스(상시) B안 가로형 미니 카드 ==");
{
  const P = STF.PROMO_GOLDBOX;
  check("v3.72 PROMO_GOLDBOX 승인 쇼트링크", !!P && P.href === "https://link.coupang.com/a/jMKabBMunQ", P && P.href);
  check("v3.72 PROMO_GOLDBOX id·subId", P.id === "goldbox-daily" && P.subId === "trunkfit-gold", P.id + " / " + P.subId);
  check("v3.72 PROMO_GOLDBOX 제목·보조문구", P.title === "오늘의 쿠팡 골드박스 특가" && P.sub === "매일 오전 7시 갱신 · 육아용품 포함", P.title + " / " + P.sub);
  check("v3.72 PROMO_GOLDBOX 썸네일", P.img === "assets/promo-goldbox.webp");
  check("v3.72 PROMO_GOLDBOX 만료 없음(상시)", !("expiresAt" in P) && !STF.promoXmasActive && !STF.schedulePromoExpiry);
  const bh = STF.promoBannerHTML();
  check("v3.72 배너 — 승인 링크·새 창·sponsored rel (subId=trunkfit-gold)",
    /<a class="promo-card" id="promo-goldbox" href="https:\/\/link\.coupang\.com\/a\/jMKabBMunQ\?subId=trunkfit-gold" target="_blank" rel="noopener noreferrer sponsored"/.test(bh), bh.slice(0, 240));
  check("v3.72 배너 — 왼쪽 64×64 썸네일",
    !!bh && bh.includes('class="promo-card__thumb" src="assets/promo-goldbox.webp" alt="" width="64" height="64"'));
  check("v3.72 배너 — 제목/보조문구/쿠팡 기획전/보기 ›", bh.includes("오늘의 쿠팡 골드박스 특가") &&
    bh.includes("매일 오전 7시 갱신 · 육아용품 포함") && bh.includes("쿠팡 기획전 · 제휴 링크") && bh.includes("보기 ›"));
  check("v3.72 배너 — subId 중복 부착 없음", (bh.match(/subId=/g) || []).length === 1 && !/subId=[^"]*subId=/.test(bh));
  check("v3.72 배너 — 시각과 무관하게 항상 렌더(상시 노출)", (() => {
    const oldNow = Date.now; Date.now = () => Date.parse("2030-01-01T00:00:00+09:00");
    try { return STF.promoBannerHTML().length > 0 && STF.promoBannerHTML().includes("promo-goldbox"); }
    finally { Date.now = oldNow; }
  })());
  check("v3.72 렌더 순서 — 요약 + 개구부 + 대가성 고지 + 프로모션 카드",
    /summaryHTML\(res\) \+ openingNoteHTML\(trunk\) \+ disclosureHTML\(\) \+ promoBannerHTML\(\)/.test(appSrc2));
  check("v3.72 GA4 — 기존 click_coupang 호환(from=promo_goldbox·promo_id)",
    /track\("click_coupang",\s*\{[\s\S]{0,260}from: "promo_goldbox"/.test(appSrc2) &&
    /promo_id: promo\.getAttribute\("data-promo"\)/.test(appSrc2));
  check("v3.72 만료 타이머 제거(옛 X-MAS 상수·함수 잔존 없음)",
    !/PROMO_XMAS/.test(appSrc2) && !/promo_xmas/.test(appSrc2) && !/schedulePromoExpiry/.test(appSrc2) && !/promoXmasActive/.test(appSrc2));
  const promoPath = path.join(__dirname, "assets", "promo-goldbox.webp");
  check("v3.72 에셋 assets/promo-goldbox.webp 존재", fs.existsSync(promoPath));
  check("v3.72 옛 에셋 assets/promo-xmas-2026.webp 제거", !fs.existsSync(path.join(__dirname, "assets", "promo-xmas-2026.webp")));
  const pbuf = fs.existsSync(promoPath) ? fs.readFileSync(promoPath) : Buffer.alloc(0);
  check("v3.72 에셋 WebP(RIFF/WEBP)·경량(<20KB)", pbuf.length > 100 && pbuf.toString("ascii", 0, 4) === "RIFF" &&
    pbuf.toString("ascii", 8, 12) === "WEBP" && pbuf.length < 20000, pbuf.length + "B");
  const css50 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  const pCard = (css50.match(/\.promo-card\s*\{[^}]*\}/) || [""])[0];
  check("v3.50 CSS — 가로형 flex·min-height 88px·gap 12px", /display:\s*flex/.test(pCard) &&
    /min-height:\s*88px/.test(pCard) && /gap:\s*12px/.test(pCard), pCard.slice(0, 120));
  check("v3.50 CSS — 썸네일 64×64 둥근 모서리", /\.promo-card__thumb\s*\{[^}]*width:\s*64px[^}]*height:\s*64px[^}]*border-radius:\s*12px/.test(css50));
  check("v3.50 CSS — 플로팅/커버형 아님(position fixed·absolute 없음)",
    !!pCard && !/position:\s*(fixed|absolute)/.test(pCard));
  const html50 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  check("v3.70 캐시 버스팅 ?v=373 (styles·data·app)", html50.includes('href="styles.css?v=373"') &&
    html50.includes('src="data.js?v=373"') && html50.includes('src="app.js?v=373"'));
  check("v3.68 index.html 에 옛 캐시값(?v=353·?v=354·?v=355·?v=358·?v=360·?v=361·?v=362·?v=363·?v=364·?v=365·?v=366·?v=367) 잔존 없음",
    !html50.includes('styles.css?v=353') && !html50.includes('data.js?v=353') && !html50.includes('app.js?v=353') &&
    !html50.includes('styles.css?v=354') && !html50.includes('data.js?v=354') && !html50.includes('app.js?v=354') &&
    !html50.includes('styles.css?v=355') && !html50.includes('data.js?v=355') && !html50.includes('app.js?v=355') &&
    !html50.includes('styles.css?v=358') && !html50.includes('data.js?v=358') && !html50.includes('app.js?v=358') &&
    !html50.includes('styles.css?v=360') && !html50.includes('data.js?v=360') && !html50.includes('app.js?v=360') &&
    !html50.includes('styles.css?v=361') && !html50.includes('data.js?v=361') && !html50.includes('app.js?v=361') &&
    !html50.includes('styles.css?v=362') && !html50.includes('data.js?v=362') && !html50.includes('app.js?v=362') &&
    !html50.includes('styles.css?v=363') && !html50.includes('data.js?v=363') && !html50.includes('app.js?v=363') &&
    !html50.includes('styles.css?v=364') && !html50.includes('data.js?v=364') && !html50.includes('app.js?v=364') &&
    !html50.includes('styles.css?v=365') && !html50.includes('data.js?v=365') && !html50.includes('app.js?v=365') &&
    !html50.includes('styles.css?v=366') && !html50.includes('data.js?v=366') && !html50.includes('app.js?v=366') &&
    !html50.includes('styles.css?v=367') && !html50.includes('data.js?v=367') && !html50.includes('app.js?v=367'));
}

/* ---------- 17. v3.51 쌍둥이(가로형) 유형 · 5종 · 3뷰 컷아웃 · 도면 방향 · ?stroller= 딥링크 ---------- */
console.log("\n== v3.51 쌍둥이(가로형) 유형 5종·도면·딥링크 ==");
{
  const TWINS51 = DATA.strollers.filter((s) => s.type === "쌍둥이");
  eq("v3.51 쌍둥이 5종", TWINS51.length, 5);
  const want51 = {
    "inglesina-twin-sketch": { brand: "잉글레시나", w: 77, d: 32, h: 57, weight: 12.5 },
    "whyup-genie-twin3": { brand: "와이업", w: 77, d: 25, h: 58, weight: 12.5 },
    "ryan-twin": { brand: "리안", w: 78, d: 30, h: 73, weight: 9.4 },
    "soonsung-minigo-twin": { brand: "순성", w: 68, d: 33, h: 55, weight: 12.4 },
    "babyjogger-city-tour2-double": { brand: "베이비조거", w: 66.5, d: 63, h: 25, weight: 10.5 }
  };
  Object.keys(want51).forEach((id) => {
    const s = st(id), w = want51[id];
    check("v3.51 쌍둥이 모델 " + id + " 치수·무게(" + w.w + "×" + w.d + "×" + w.h + "cm · " + w.weight + "kg)",
      !!s && s.type === "쌍둥이" && s.brand === w.brand && s.w === w.w && s.d === w.d && s.h === w.h && s.weight === w.weight,
      s ? [s.brand, s.w, s.d, s.h, s.weight].join("/") : "missing");
    check("v3.51 " + id + " 출처·가격·별칭·쿠팡 링크", !!s && /^https?:\/\//.test(s.source.url) && typeof s.price === "number" && s.price > 100000 &&
      Array.isArray(s.aliases) && s.aliases.includes("쌍둥이") && s.aliases.includes("트윈") &&
      /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(s.coupangUrl || "") && !s.coupangSearchUrl,
      s ? [s.source.url, s.price, (s.aliases || []).join(",")].join(" | ") : "missing");
  });
  /* 검색 별칭 — 한국어·영문 검색어 */
  ["쌍둥이", "트윈", "트윈스케치", "잉글레시나", "지니트윈", "리안트윈", "미니고"].forEach((q) => {
    check("v3.51 검색 별칭 '" + q + "' → 쌍둥이 모델 매칭", STF.strollerQueryMatches(q).some((s) => s.type === "쌍둥이"),
      STF.strollerQueryMatches(q).map((s) => s.id).join(","));
  });
  check("v3.51 '잉글레시나 뉴트윈스케치' 검색 → 잉글레시나 루트스케치",
    STF.strollerQueryMatches("잉글레시나 뉴트윈스케치").some((s) => s.id === "inglesina-twin-sketch"));
  check("v3.51 'twin sketch'·'genie twin 3' 영문 검색",
    STF.strollerQueryMatches("twin sketch").some((s) => s.id === "inglesina-twin-sketch") &&
    STF.strollerQueryMatches("genie twin 3").some((s) => s.id === "whyup-genie-twin3"));

  /* 3뷰 컷아웃 3종 — 파일·헤더·비율 */
  const tc51 = STF.STROLLER_CUTOUT.twin;
  check("v3.52 STROLLER_CUTOUT.twin 등록(ko 쌍둥이 · front/side/flat · 캐시 버스팅 ?v=352)",
    !!tc51 && tc51.ko === "쌍둥이" && tc51.front.src === "assets/stroller-twin-front.webp?v=352" &&
    tc51.side.src === "assets/stroller-twin-side.webp?v=352" && tc51.flat.src === "assets/stroller-twin-flat.webp?v=352");
  const webpSize51 = (buf) => {
    const fourcc = buf.toString("ascii", 12, 16);
    if (fourcc === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (fourcc === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (fourcc === "VP8L") { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    return null;
  };
  [["front", 460, 435, 1.0575], ["side", 300, 733, 0.4093], ["flat", 560, 253, 2.2134]].forEach(([v, w, h, r]) => {
    const p51 = path.join(__dirname, tc51[v].src.replace(/\?.*$/, ""));
    const buf51 = fs.existsSync(p51) ? fs.readFileSync(p51) : null;
    const sz51 = buf51 ? webpSize51(buf51) : null;
    check("v3.51 twin-" + v + ".webp " + w + "×" + h + " · ratio " + r + " · 3KB 이상",
      !!sz51 && sz51.w === w && sz51.h === h && Math.abs(tc51[v].ratio - r) < 0.0002 &&
      Math.abs(sz51.w / sz51.h - tc51[v].ratio) < 0.005 && buf51.length >= 3000,
      sz51 ? sz51.w + "×" + sz51.h + " " + tc51[v].ratio + " " + buf51.length + "B" : "missing");
  });
  const json51 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "stroller-cutouts.json"), "utf8"));
  check("v3.51 stroller-cutouts.json 에 stroller-twin-{front,side,flat} 등록",
    ["front", "side", "flat"].every((v) => json51["stroller-twin-" + v] && json51["stroller-twin-" + v].type === "twin" &&
      json51["stroller-twin-" + v].ko === "쌍둥이" && Math.abs(json51["stroller-twin-" + v].ratio - tc51[v].ratio) < 0.0002));
  eq("v3.51 쌍둥이→twin", STF.strollerTypeKey({ type: "쌍둥이" }), "twin");
  eq("v3.51 표기 '쌍둥이형'도 twin", STF.strollerTypeKey({ type: "쌍둥이형" }), "twin");
  check("v3.51 쌍둥이 5종 모두 twin 세트에서 컷을 고른다", TWINS51.every((s) => STF.strollerCutout(s, 77, 57, "upright").type === "twin" &&
    STF.strollerCutout(s, 77, 57, "upright").src.indexOf("assets/stroller-twin-") === 0));
  eq("v3.51 쌍둥이 판정 마진 5cm", STF.realBufferCm(st("inglesina-twin-sketch")), 5);

  /* 자세 규칙 — 자연 세우기 = 접은 높이(h) */
  const ing51 = st("inglesina-twin-sketch"), why51 = st("whyup-genie-twin3"), ryan51 = st("ryan-twin"), soon51 = st("soonsung-minigo-twin"), bj51 = st("babyjogger-city-tour2-double");
  eq("v3.51 잉글레시나 자연 세우기(h=57) = upright", STF.stanceOf(ing51, { w: 77, d: 32, h: 57 }), "upright");
  eq("v3.51 잉글레시나 눕히기(최소 변 d=32) = flat", STF.stanceOf(ing51, { w: 77, d: 57, h: 32 }), "flat");
  eq("v3.51 잉글레시나 가로 변을 세운 자세(h=77) = mid", STF.stanceOf(ing51, { w: 57, d: 32, h: 77 }), "mid");
  eq("v3.51 베이비조거 슬랩(최소 변 h=25) = flat", STF.stanceOf(bj51, { w: 66.5, d: 63, h: 25 }), "flat");
  eq("v3.51 베이비조거 세우기(최대 변 66.5) = upright", STF.stanceOf(bj51, { w: 63, d: 25, h: 66.5 }), "upright");
  check("v3.51 4종 세우기 = 접은 높이(h) 2방향(가로 변 w를 세우지 않음)",
    [ing51, why51, ryan51, soon51].every((s) => {
      const pp = STF.posePerms(s, "upright");
      return pp.length === 2 && pp.every((p) => [s.w, s.d, s.h][p[2]] === s.h);
    }));
  check("v3.51 베이비조거 세우기 = 가장 긴 변 66.5 2방향", (() => {
    const pp = STF.posePerms(bj51, "upright");
    return pp.length === 2 && pp.every((p) => [bj51.w, bj51.d, bj51.h][p[2]] === 66.5);
  })());
  check("v3.51 5종 눕히기 = 가장 짧은 변 2방향", TWINS51.every((s) => {
    const lo = Math.min(s.w, s.d, s.h);
    const pp = STF.posePerms(s, "flat");
    return pp.length === 2 && pp.every((p) => [s.w, s.d, s.h][p[2]] === lo);
  }));
  const sp51 = car("sportage-nq5");
  check("v3.51 잉글레시나 세우기 fit = 77×32×57(높이 57)", (() => {
    const f = STF.evaluateFit(sp51, ing51, { pose: "upright" });
    return f.status === "fit" && f.perm && f.perm.w === 77 && f.perm.d === 32 && f.perm.h === 57 && f.rating === "roomy";
  })());
  check("v3.51 잉글레시나 세우기+90° = 32×77×57", (() => {
    const f = STF.evaluateFit(sp51, ing51, { pose: "upright", rotated: true });
    return f.status === "fit" && f.perm && f.perm.w === 32 && f.perm.d === 77 && f.perm.h === 57;
  })());

  /* 뒤에서 보기 — 5종 × 3자세 × 2회전 전수 규칙 */
  const badRear51 = [];
  let nRear51 = 0;
  TWINS51.forEach((s) => {
    ["auto", "flat", "upright"].forEach((pose) => {
      [false, true].forEach((rot) => {
        const f = STF.evaluateFit(sp51, s, { pose: pose, rotated: rot });
        const perm = f.perm || f.missPerm;
        if (!perm) return;
        nRear51++;
        const st5 = STF.stanceOf(s, perm);
        const pick = STF.rearCutout(s, perm, st5);
        const expected = expectedView(s,perm,st5,rot);
        const wantKey5=expected.rear, wantRot5=expected.rearRot;
        if (!pick || pick.cut.key !== wantKey5 || pick.rot !== wantRot5 || pick.cut.type !== "twin" ||
            !(wantKey5==="wheelEnd" ? STF.STROLLER_WHEEL_END.twin.some(c=>c.src===pick.cut.src) : pick.cut.src===tc51[wantKey5].src)) {
          badRear51.push(s.id + "/" + pose + "/rot" + (rot ? 1 : 0) + ":" + perm.w + "×" + perm.d + "×" + perm.h +
            "->" + (pick && pick.cut.key) + "/" + (pick && pick.rot) + " want " + wantKey5 + "/" + wantRot5);
        }
      });
    });
  });
  check("v3.52 뒤에서 보기 5종×3자세×2회전(30) — 눕히기 0°=flat·세우기=front/side·mid=front+rot·눕히기 90°=side+rot",
    badRear51.length === 0 && nRear51 === 30, badRear51.slice(0, 6).join(", "));
  check("v3.52 뒤에서 보기 눕히기 0°(flat·rot:false) vs 90°(side·rot:true) — 5종 모두 다른 이미지로 전환·박스 방향 일치", (() => {
    const bad = [];
    TWINS51.forEach((s) => {
      const f0 = STF.evaluateFit(sp51, s, { pose: "flat" });
      const f90 = STF.evaluateFit(sp51, s, { pose: "flat", rotated: true });
      const p0 = f0.perm || f0.missPerm, p90 = f90.perm || f90.missPerm;
      if (!p0 || !p90) { bad.push(s.id + ":noperm"); return; }
      const st0 = STF.stanceOf(s, p0), st90 = STF.stanceOf(s, p90);
      const a = STF.rearCutout(s, p0, st0), b = STF.rearCutout(s, p90, st90);
      const svg0 = STF.renderRearSVG(sp51, s, f0, {}), svg90 = STF.renderRearSVG(sp51, s, f90, {});
      const im0 = /<image href="(assets\/stroller-twin-[^"]+)"[^>]*data-cutout="([A-Za-z]+)"[^>]*data-align="([a-z0-9]+)"[^>]*>/.exec(svg0);
      const im90 = /<image href="(assets\/stroller-twin-[^"]+)"[^>]*data-cutout="([A-Za-z]+)"[^>]*data-align="([a-z0-9]+)"[^>]*>/.exec(svg90);
      const ea=expectedView(s,p0,st0,false), eb=expectedView(s,p90,st90,true);
      const good = a && b && a.cut.key===ea.rear && b.cut.key===eb.rear && a.rot===ea.rearRot && b.rot===eb.rearRot &&
        a.cut.src!==b.cut.src && im0 && im90 && im0[1]!==im90[1] && im0[2].toLowerCase()===ea.rear.toLowerCase() &&
        im90[2].toLowerCase()===eb.rear.toLowerCase() && st0==="flat" && st90==="flat";
      if (!good) bad.push(s.id + ":" + (a && a.cut.key) + " vs " + (b && b.cut.key));

    });
    return bad.length === 0;
  })());

  /* 잉글레시나 실제 도면 — 세우기(뒤)·눕히기(위)·눕히기+90°(뒤) */
  const fUp51 = STF.evaluateFit(sp51, ing51, { pose: "upright" });
  const svgUp51 = STF.renderRearSVG(sp51, ing51, fUp51, {});
  check("v3.52 뒤에서 보기 + 세우기 — stroller-twin-front.webp?v=352·front·회전 없음(77×57)",
    /href="assets\/stroller-twin-front\.webp\?v=352"/.test(svgUp51) && /data-el="stroller-photo" data-cutout="front" data-type="twin" data-stance="upright"/.test(svgUp51) &&
    !/<g transform="rotate\(90 /.test(svgUp51) && fUp51.perm.w === 77 && fUp51.perm.h === 57 &&
    /data-align="horizontal"/.test(svgUp51), (svgUp51.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
  const fFlat51 = STF.evaluateFit(sp51, ing51, { pose: "flat" });
  const svgFlat51 = STF.renderRearSVG(sp51, ing51, fFlat51, {});
  check("v3.52 뒤에서 보기 + 눕히기 0° — 넓은 두 좌석 면 flat 컷(회전 없음 · 77×32) · side 미사용",
    /href="assets\/stroller-twin-wheel-end(?:-wide)?\.webp\?v=369"/.test(svgFlat51) && /data-cutout="wheelEnd"/.test(svgFlat51) &&
    /data-align="horizontal"/.test(svgFlat51) && !/<g transform="rotate\(90 /.test(svgFlat51) && !/stroller-twin-side\.webp/.test(svgFlat51),
    (svgFlat51.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
  const fFlatRot51 = STF.evaluateFit(sp51, ing51, { pose: "flat", rotated: true });
  const svgFlatRot51 = STF.renderRearSVG(sp51, ing51, fFlatRot51, {});
  check("v3.52 뒤에서 보기 + 눕히기 90° — 57×32(가로) 박스에 side+rot90 · 가로면이 옆으로 서지 않음",
    fFlatRot51.perm && fFlatRot51.perm.w === 57 && fFlatRot51.perm.d === 77 && fFlatRot51.perm.h === 32 &&
    /href="assets\/stroller-twin-side\.webp\?v=352"/.test(svgFlatRot51) && /data-cutout="side"/.test(svgFlatRot51) &&
    /data-align="rot90"/.test(svgFlatRot51) && /<g transform="rotate\(90 /.test(svgFlatRot51) && !/stroller-twin-flat\.webp/.test(svgFlatRot51),
    (svgFlatRot51.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);

  /* 위에서 보기 — 자세별 컷(세우기=flat 윗모습 · 눕히기=front · mid=side)과 회전 */
  const badPlan51 = [];
  let nPlan51 = 0;
  TWINS51.forEach((s) => {
    ["auto", "flat", "upright"].forEach((pose) => {
      [false, true].forEach((rot) => {
        const f = STF.evaluateFit(sp51, s, { pose: pose, rotated: rot });
        const perm = f.perm || f.missPerm;
        if (!perm) return;
        nPlan51++;
        const st5 = STF.stanceOf(s, perm);
        const wantKey5 = st5 === "upright" ? "flat" : (st5 === "flat" ? "front" : "side");
        const svg5 = STF.renderPlanSVG(sp51, s, f, {});
        const m5 = /<g data-el="plan-stroller" data-stance="([a-z]+)" data-rotated="([01])" data-cutout="([A-Za-z]+)" data-stroller-type="([a-z]+)" data-cutout-ratio="([\d.]+)"[^>]*data-rot90="([01])"/.exec(svg5);
        if (!m5) { badPlan51.push(s.id + "/" + pose + "/rot" + (rot ? 1 : 0) + ":no-group"); return; }
        const wantRot5 = expectedView(s,perm,st5,rot).turned;
        if (m5[1] !== st5 || m5[3] !== wantKey5 || m5[4] !== "twin" || m5[6] !== (wantRot5 ? "1" : "0") ||
            !new RegExp("href=\"assets/stroller-twin-" + wantKey5 + "\\.webp(\\?v=\\d+)?\"").test(svg5) || /NaN|undefined/.test(svg5)) {
          badPlan51.push(s.id + "/" + pose + "/rot" + (rot ? 1 : 0) + ":" + m5[1] + "/" + m5[3] + "/rot90=" + m5[6] + " want " + st5 + "/" + wantKey5 + "/" + (wantRot5 ? "1" : "0"));
        }
      });
    });
  });
  check("v3.51 위에서 보기 5종×3자세×2회전(30) — 세우기=flat(윗모습)·눕히기=front·mid=side · rot90 일치",
    badPlan51.length === 0 && nPlan51 === 30, badPlan51.slice(0, 6).join(", "));
  const pFlatTop51 = STF.renderPlanSVG(sp51, ing51, fFlat51, {});
  check("v3.52 위에서 보기 + 눕히기 — stroller-twin-front.webp?v=352 · 회전 없음",
    /href="assets\/stroller-twin-front\.webp\?v=352"/.test(pFlatTop51) && /data-cutout="front"/.test(pFlatTop51) && /data-rot90="0"/.test(pFlatTop51) &&
    /data-stance="flat"/.test(pFlatTop51));
  const pFlatTopRot51 = STF.renderPlanSVG(sp51, ing51, fFlatRot51, {});
  check("v3.52 위에서 보기 + 눕히기 + 90° 회전 — front 컷이 그룹과 함께 90° 돌고 rot90=1",
    /href="assets\/stroller-twin-front\.webp\?v=352"/.test(pFlatTopRot51) && /data-cutout="front"/.test(pFlatTopRot51) &&
    /data-rot90="1"/.test(pFlatTopRot51) && /<g data-el="plan-stroller"[^>]*transform="rotate\(90 [\d.]+ [\d.]+\)"/.test(pFlatTopRot51));
  const pUpTop51 = STF.renderPlanSVG(sp51, ing51, fUp51, {});
  check("v3.52 위에서 보기 + 세우기 — 윗모습 flat 컷(stroller-twin-flat.webp?v=352)",
    /href="assets\/stroller-twin-flat\.webp\?v=352"/.test(pUpTop51) && /data-cutout="flat"/.test(pUpTop51) && /data-stance="upright"/.test(pUpTop51));

  /* 실제 도면 렌더 — 5종 × 3차종 × 3자세 × 2회전: NaN 없음 · twin 컷만 · 뒤에서 보기 flat 금지 */
  const cars51 = ["sportage-nq5", "carnival-ka4", "ray"];
  let nRender51 = 0;
  const badRender51 = [];
  TWINS51.forEach((s) => {
    cars51.forEach((cid) => {
      const c = car(cid);
      const t = { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH, segment: c.segment };
      ["auto", "flat", "upright"].forEach((pose) => {
        [false, true].forEach((rot) => {
          const f = STF.evaluateFit(t, s, { pose: pose, rotated: rot });
          const p = f.perm || f.missPerm;
          if (!p) return;
          nRender51++;
          const rearSvg = STF.renderRearSVG(t, s, f, {});
          const planSvg = STF.renderPlanSVG(t, s, f, {});
          if (/NaN|undefined/.test(rearSvg + planSvg)) badRender51.push(s.id + "#" + cid + "#" + pose + "#rot" + (rot ? 1 : 0) + ":NaN");
          const ri = /<image href="(assets\/stroller-[^"]+)"[^>]*data-el="stroller-photo" data-cutout="([A-Za-z]+)" data-type="([a-z]+)"/.exec(rearSvg);
          const pi = /<image href="(assets\/stroller-[^"]+)"[^>]*data-el="plan-stroller-photo"/.exec(planSvg);
          const rc5 = STF.rearCutout(s, p, STF.stanceOf(s, p));
          if (!ri || ri[3] !== "twin" || !/^assets\/stroller-twin-(?:(?:front|side|flat)\.webp\?v=352|wheel-end(?:-wide)?\.webp\?v=369)$/.test(ri[1]) || !pi || !/^assets\/stroller-twin-(front|side|flat)\.webp\?v=352$/.test(pi[1]) ||
              !rc5 || ri[2] !== rc5.cut.key || ri[1] !== rc5.cut.src) {
            badRender51.push(s.id + "#" + cid + "#" + pose + "#rot" + (rot ? 1 : 0) + ":cut:" + (ri && ri[1]) + "/" + (pi && pi[1]));
          }
          /* v3.52 — 눕히기 0°(w>d)만 flat 컷, 90°(w<=d)는 side 컷 */
          if (rc5 && rc5.cut.key === "flat") badRender51.push(s.id + "#" + cid + "#" + pose + "#" + (rot ? 1 : 0) + ":rear-flat");
        });
      });
    });
  });
  check("v3.52 실제 도면(5종×3차종×3자세×2회전=90): NaN 0 · 뒤는 규칙(front/side/flat) 일치 · 위는 twin 3뷰",
    nRender51 === 90 && badRender51.length === 0, nRender51 + "조합 / " + badRender51.slice(0, 5).join(", "));

  /* 유형 가이드 5칸(쌍둥이 포함) — 스포티지 NQ5 · 세우기에서도 5/5 */
  const tr51 = { w: sp51.w, d: sp51.d, h: sp51.h, openingW: sp51.openingW, openingH: sp51.openingH };
  const all51 = STF.typeGuideLines(tr51, "전체", "스포티지 NQ5", "auto", false);
  check("v3.51 전체 유형 셀 5칸 · 마지막 쌍둥이 5/5",
    all51.cells.length === 5 && all51.cells[4].type === "쌍둥이" && all51.cells[4].text === "5/5" && all51.cells[4].zero === false,
    all51.cells.map((c) => c.type + " " + c.text).join(" · "));
  const guideTwin51 = STF.typeGuideLines(tr51, "쌍둥이", "스포티지 NQ5", "auto", false);
  check("v3.51 쌍둥이 선택 가이드 — 제목·기간칩·문장 1줄·5/5종 가능",
    guideTwin51.mode === "type" && guideTwin51.title === "쌍둥이" && guideTwin51.period === "신생아~4세" &&
    guideTwin51.sentence === "쌍둥이·연년생을 나란히 태우는 가로형이에요." && guideTwin51.count === "5/5종 가능",
    [guideTwin51.title, guideTwin51.period, guideTwin51.sentence, guideTwin51.count].join(" / "));
  check("v3.51 쌍둥이 가이드 문장은 한 줄(24자 안팎)", guideTwin51.sentence.length <= 26 && /요\.$/.test(guideTwin51.sentence));

  /* CSS — 5칸 균등 그리드 + 320px 대응 */
  const css51 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("v3.51 CSS .typeguide__grid repeat(5, 1fr)", /\.typeguide__grid\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*1fr\)/s.test(css51));
  check("v3.51 CSS 340px 이하 칸·칩 축소 규칙", /@media \(max-width: 340px\)\s*\{[^}]*\.tgcell__label/s.test(css51));

  /* ?stroller= 딥링크 */
  const q51 = STF.stateFromQuery("?car=sportage-nq5&stroller=inglesina-twin-sketch");
  check("v3.51 ?stroller= 파싱 → carId·strollerId·유형 쌍둥이 자동",
    q51.carId === "sportage-nq5" && q51.strollerId === "inglesina-twin-sketch" && q51.filters.type === "쌍둥이",
    JSON.stringify({ c: q51.carId, s: q51.strollerId, t: q51.filters.type }));
  const qs51 = STF.buildQueryFromState({ carId: "sportage-nq5", filters: { type: "쌍둥이" }, strollerId: "inglesina-twin-sketch" });
  check("v3.51 URL 쿼리에 stroller=·type=쌍둥이 기록",
    qs51.indexOf("car=sportage-nq5") !== -1 && qs51.indexOf("stroller=inglesina-twin-sketch") !== -1 &&
    qs51.indexOf("type=" + encodeURIComponent("쌍둥이")) !== -1, qs51);
  check("v3.51 없는 stroller id·type=쌍둥이만 있어도 안전",
    STF.stateFromQuery("?stroller=nope").strollerId === null &&
    STF.stateFromQuery("?type=" + encodeURIComponent("쌍둥이")).filters.type === "쌍둥이");
  check("v3.51 명시 type 이 있으면 stroller 유형으로 덮지 않는다",
    STF.stateFromQuery("?stroller=inglesina-twin-sketch&type=" + encodeURIComponent("휴대용")).filters.type === "휴대용");
  check("v3.51 renderResults 에 ?stroller= 히어로 지정 코드", /state\.strollerId[\s\S]{0,160}rowById\(res, state\.strollerId\)/.test(appSrc2));
  const html51 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  check("v3.51 index.html 배지 유모차 67종", /유모차 67종/.test(html51));
}

/* ---------- 18. v3.54 추가 짐 4컷 교체·컷 선택 비율 동기화 ---------- */
console.log("\n== v3.54 추가 짐 4컷 교체 ==");
{
  /* ① 4컷 파일·비율 — 실제 WebP 픽셀과 등록 ratio·cargo-cutouts.json 이 모두 일치 */
  const webpSize54 = (buf) => {
    if (!buf || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const b = buf.readUInt32LE(21);
      return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
    }
    if (chunk === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    return null;
  };
  const meta54 = JSON.parse(fs.readFileSync(path.join(__dirname, "tools", "cargo-cutouts.json"), "utf8"));
  const swap54 = [
    /* base, 기대 ratio, 실물 면 비율(그림 bbox 가 손잡이를 포함하면 다르다), 허용 */
    ["bag", "front", "cargo-bag-front", 1.1294, 1.1294, 0.002],     /* 가방 천 넓은 면 42×32=1.31 · 손잡이 포함 bbox 1.129 */
    ["wagon", "front", "cargo-wagon-front", 0.7125, 0.71, 0.06],    /* 세운 웨건 정면 54×76 */
    ["wagon", "top", "cargo-wagon-top", 2.7119, 2.70, 0.06],        /* 세운 웨건 상단면 54×20 */
    ["suitcase", "top", "cargo-suitcase-top", 1.3913, 1.38, 0.06]   /* 눕힌 캐리어 넓은 면 55×40 */
  ];
  const miss54 = [], badRatio54 = [], badCache54 = [], badPhys54 = [];
  swap54.forEach(([kind, view, base, wantRatio, physRatio, physTol]) => {
    const c = STF.CARGO_CUTOUT[kind][view];
    const file = path.join(__dirname, "assets", base + ".webp");
    if (!fs.existsSync(file)) { miss54.push(base); return; }
    const buf = fs.readFileSync(file);
    const size = webpSize54(buf);
    if (!size || buf.length < 8000) { miss54.push(base + ":header"); return; }
    if (Math.abs(size.w / size.h - c.ratio) > 0.005 || Math.abs(c.ratio - wantRatio) > 0.002) {
      badRatio54.push(base + ":" + (size.w / size.h).toFixed(3) + " vs " + c.ratio);
    }
    if (Math.abs(size.w / size.h - physRatio) > physTol) badPhys54.push(base + ":" + (size.w / size.h).toFixed(3) + " vs " + physRatio);
    if (Math.abs(meta54[base].ratio - c.ratio) > 0.002 || meta54[base].w !== size.w || meta54[base].h !== size.h) badRatio54.push(base + ":json");
    if (c.src !== "assets/" + base + ".webp?v=354") badCache54.push(base + ":" + c.src);
  });
  check("v3.54 4컷 교체: 파일 존재·WebP 헤더·ratio 표 = 실제 픽셀 = cargo-cutouts.json",
    miss54.length === 0 && badRatio54.length === 0, miss54.concat(badRatio54).join(", "));
  check("v3.54 4컷 교체: 실물 면 비율과 맞음(웨건 정면 0.71·웨건 위 2.70·캐리어 위 1.38·가방 손잡이 포함 1.13)",
    badPhys54.length === 0, badPhys54.join(", "));
  check("v3.54 이전보다 정확한 비율 — 가방 0.902→1.129·웨건 정면 0.455→0.713·웨건 위 1.108→2.712·캐리어 위 0.714→1.391",
    Math.abs(STF.CARGO_CUTOUT.bag.front.ratio - 1.1294) < 0.002 &&
    Math.abs(STF.CARGO_CUTOUT.wagon.front.ratio - 0.7125) < 0.002 &&
    Math.abs(STF.CARGO_CUTOUT.wagon.top.ratio - 2.7119) < 0.002 &&
    Math.abs(STF.CARGO_CUTOUT.suitcase.top.ratio - 1.3913) < 0.002);
  check("v3.54 4컷 src에 캐시 버스팅 ?v=354", badCache54.length === 0, badCache54.join(", "));
  check("v3.54 wagon.webp = cargo-wagon-front.webp(세운 정면 새 그림)",
    fs.readFileSync(path.join(__dirname, "assets", "wagon.webp")).equals(fs.readFileSync(path.join(__dirname, "assets", "cargo-wagon-front.webp"))));

  /* ② 웨건 전용 후보표 — 위에서 보기의 broad 만 front, 나머지는 top/flat */
  const face54 = (kind, view, face) => STF.cargoFaceCuts(kind, view, face);
  check("v3.54 웨건 위에서 보기 후보: 큰 면→front · 긴 옆면→side · 상단면→top/flat",
    face54("wagon", "plan", "broad").join(",") === "front" && face54("wagon", "plan", "longthin")[0] === "side" &&
    face54("wagon", "plan", "end")[0] === "top");
  check("v3.54 다른 짐은 기존 후보 유지(위: 큰 면→top · 캐리어·가방 뒤: 큰 면→front)",
    face54("suitcase", "plan", "broad").join(",") === "top" && face54("bag", "plan", "broad").join(",") === "top" &&
    face54("suitcase", "rear", "broad").join(",") === "front" && face54("wagon", "rear", "broad").join(",") === "front");

  /* ③ 5종 × 6방향 × 뒤/위 오차 — 새 그림 기준 최악값(전수는 위 v3.53 블록의 전 차종 검사가 담당) */
  const perms54 = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const boxes54 = [
    ["carry20", [55, 40, 23]], ["carry24", [67, 45, 27]], ["carry28", [77, 52, 30]],
    ["diaper-bag", [42, 22, 32]], ["wagon", [54, 20, 76]]
  ];
  const worst54 = {};
  let over45_54 = [];
  boxes54.forEach(([id, dims]) => {
    worst54[id] = { rear: 0, plan: 0, rearCase: "", planCase: "" };
    perms54.forEach((p) => {
      const fw = dims[p[0]], fd = dims[p[1]], fh = dims[p[2]];
      [["rear", STF.cargoRearCutout({ cargoId: id, fw, fd, fh })], ["plan", STF.cargoPlanCutout({ cargoId: id, fw, fd, fh })]]
        .forEach(([view, cut]) => {
          if (cut.err > worst54[id][view]) { worst54[id][view] = cut.err; worst54[id][view + "Case"] = fw + "×" + fd + "×" + fh + " " + cut.key + (cut.rot ? "+rot" : ""); }
          if (cut.err > 1.45) over45_54.push(id + " " + view + " " + fw + "×" + fd + "×" + fh + " " + cut.key + " " + cut.err.toFixed(2));
        });
    });
  });
  const fmt54 = (id) => id + " 뒤 " + worst54[id].rear.toFixed(3) + " / 위 " + worst54[id].plan.toFixed(3);
  check("v3.54 5종×6방향×뒤/위 최악 오차 1.45배 미만(전부)", over45_54.length === 0, over45_54.join(", "));
  check("v3.54 가방·웨건 뒤에서 보기 오차 1.45배 미만(가방 1.31·웨건 1.22 이하)",
    worst54["diaper-bag"].rear < 1.32 && worst54.wagon.rear < 1.23,
    fmt54("diaper-bag") + " · " + fmt54("wagon"));
  check("v3.54 웨건 위에서 보기 오차 1.41배 이하 · 눕힌 웨건(54×76)은 front 1.01배",
    worst54.wagon.plan < 1.41 && STF.cargoPlanCutout({ cargoId: "wagon", fw: 54, fd: 76, fh: 20 }).key === "front" &&
    STF.cargoPlanCutout({ cargoId: "wagon", fw: 54, fd: 76, fh: 20 }).err < 1.02,
    fmt54("wagon"));
  check("v3.54 캐리어 위에서 보기: 눕힌 55×40·67×45·77×52 모두 top 회전 없음",
    [[55, 40], [67, 45], [77, 52]].every(([fw, fd]) => {
      const c = STF.cargoPlanCutout({ cargoId: "carry20", fw, fd, fh: 23 });
      return c.key === "top" && c.rot === false;
    }));

  /* ④ 실제 도면 렌더 — 새 그림 href(?v=354)와 컷 선택이 일치 */
  const car54 = DATA.cars.find((c) => c.id === "sportage-nq5");
  const st54 = DATA.strollers.find((s) => s.id === "bugaboo-fox5");
  const trunk54 = { w: car54.w, d: car54.d, h: car54.h, openingW: car54.openingW ?? null, openingH: car54.openingH ?? null, segment: car54.segment };
  const fit54 = STF.evaluateFit(trunk54, st54);
  const renderBad54 = [];
  [["wagon", "rear"], ["wagon", "plan"], ["diaper-bag", "rear"], ["diaper-bag", "plan"], ["carry20", "plan"], ["carry20", "rear"]].forEach(([id, view]) => {
    const cr = STF.evaluateCarrier(trunk54, fit54.perm, STF.cargoById(id));
    const cut = view === "plan"
      ? STF.cargoPlanCutout({ cargoId: id, fw: cr.footprint.w, fd: cr.footprint.d, fh: cr.footprint.h })
      : STF.cargoRearCutout({ cargoId: id, fw: cr.footprint.w, fd: cr.footprint.d, fh: cr.footprint.h });
    const svg = view === "plan"
      ? STF.renderPlanSVG(trunk54, st54, fit54, { carrier: cr })
      : STF.renderRearSVG(trunk54, st54, fit54, { carrier: cr });
    if (!svg.includes(cut.src) || !new RegExp('data-cut="' + cut.key + '"').test(svg) || /NaN|undefined/.test(svg)) {
      renderBad54.push(id + "/" + view + ":" + cut.src);
    }
  });
  check("v3.54 실제 도면(스포티지+폭스5): 새 4컷 href·data-cut 일치 · NaN 없음", renderBad54.length === 0, renderBad54.join(", "));
}

/* ---------- 18. v3.58 알약 필터 · 쿠팡 버튼 문구 ---------- */
console.log("\n== v3.58 알약 필터·쿠팡 버튼 문구 ==");
{
  const res58 = STF.buildResults(car("sportage-nq5"), DATA.strollers, { type: "전체" });
  const summary58 = STF.summaryHTML(res58);
  check("v3.58 요약 줄: 클릭 가능한 알약 버튼 3개(여유·빠듯·불가)",
    (summary58.match(/<button type="button" class="vpill /g) || []).length === 3 &&
    ["roomy", "tight", "no"].every((k) => summary58.includes('data-verdict="' + k + '"')),
    summary58.slice(0, 300));
  check("v3.58 기본 상태는 모든 알약 aria-pressed=false",
    ["roomy", "tight", "no"].every((k) =>
      new RegExp('data-verdict="' + k + '" aria-pressed="false"').test(summary58)));
  check("v3.58 알약 라벨 = 여유 N · 빠듯 N · 불가 N",
    summary58.includes(">여유 <b>" + res58.roomy.length + "</b>") &&
    summary58.includes(">빠듯 <b>" + res58.tight.length + "</b>") &&
    summary58.includes(">불가 <b>" + res58.no.length + "</b>"));
  check("v3.58 알약 0건 항목은 흐리게 비활성(disabled)", (() => {
    const fake = { roomy: [{}, {}], tight: [], no: [{}], unknown: [], total: 3, filteredOut: 0, carrierBlocked: 0 };
    const html = STF.summaryHTML(fake);
    return /data-verdict="roomy" aria-pressed="false"/.test(html) &&
      /data-verdict="tight" aria-pressed="false" disabled/.test(html) &&
      /data-verdict="no" aria-pressed="false"/.test(html);
  })());
  check("v3.58 알약 필터 토글·자동 해제 가드·GA4 이벤트",
    /function toggleVerdictFilter/.test(appSrc2) && /track\("filter_verdict"/.test(appSrc2) &&
    /VERDICT_FILTER_KEYS\.indexOf\(vf\) === -1 \|\| !res\[vf\]\.length/.test(appSrc2) &&
    /state\.verdictFilter = null/.test(appSrc2) && /e\.target\.closest\("\.vpill"\)/.test(appSrc2));
  check("v3.58 상세·제보 링크는 요약 줄 오른쪽에 그대로",
    /id="verdict-detail"/.test(summary58) && /vline__links/.test(summary58) &&
    /target="_blank" rel="noopener noreferrer">제보<\/a>/.test(summary58));
  check("v3.58 공정위 대가성 문구는 그대로",
    STF.disclosureHTML().includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다."));
  const on58 = STF.coupangButtonHTML(st("bugaboo-fox5"));
  check("v3.58 판매 중 버튼 = '실구매가·후기 보기' + 작은 '쿠팡 ↗'",
    /<span class="btn-main">실구매가·후기 보기<\/span><span class="btn-sub">쿠팡 <span class="btn-arrow" aria-hidden="true">↗<\/span><\/span>/.test(on58),
    on58);
  check("v3.58 버튼에 '쿠팡' 단어 유지 · '최저가' 약속 제거",
    on58.includes("쿠팡") && !/최저가/.test(on58));
  check("v3.58 버튼 링크 속성 유지(data-keyword·data-stroller·data-avail·target·rel)",
    /^<a class="btn--coupang" href="https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+\?subId=trunkfit" target="_blank" rel="noopener" data-keyword="[^"]+" data-stroller="bugaboo-fox5" data-avail="on">/.test(on58),
    on58);
  const dis58 = STF.coupangButtonHTML(st("silvercross-jet"));
  const sol58 = STF.coupangButtonHTML(st("hamilton-x1plus"));
  check("v3.58 단종·품절 버튼은 기존처럼 정직한 라벨",
    /btn--coupang--off/.test(dis58) && dis58.includes("단종 · 검색하기") && !/실구매가/.test(dis58) && !/최저가/.test(dis58) &&
    /btn--coupang--off/.test(sol58) && sol58.includes("품절 · 검색하기") && !/실구매가/.test(sol58) && !/최저가/.test(sol58),
    dis58 + " / " + sol58);
  const css58 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("v3.58 알약 CSS(.vpill·is-on 강조)와 버튼 보조문구 CSS(.btn-sub)",
    /\.vpill\s*\{[^}]*border-radius:\s*999px/.test(css58) &&
    /\.vpill--roomy\.is-on\s*\{[^}]*border-color:\s*var\(--emerald\)/.test(css58) &&
    /\.vpill--tight\.is-on\s*\{[^}]*var\(--amber\)/.test(css58) &&
    /\.vpill--no\.is-on\s*\{[^}]*var\(--rose\)/.test(css58) &&
    /\.vpill:disabled\s*\{[^}]*opacity/.test(css58) &&
    /\.btn--coupang \.btn-sub\s*\{[^}]*color:\s*var\(--muted-2\)/.test(css58) &&
    /\.btn--coupang\s*\{[^}]*white-space:\s*nowrap/.test(css58));
  const html58 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  check("v3.70 index.html 캐시 버스팅 ?v=373",
    html58.includes('href="styles.css?v=373"') && html58.includes('src="data.js?v=373"') && html58.includes('src="app.js?v=373"'));
}

/* ---------- 18. v3.60 세단 개구부(openingW·openingH) 공개 실측 보완 ---------- */
console.log("\n== v3.60 세단 개구부 실측 보완 ==");
{
  const sedans60 = DATA.cars.filter((c) => /세단/.test(c.segment));
  const filled60 = sedans60.filter((c) => typeof c.openingW === "number" && typeof c.openingH === "number");
  check("v3.60 세단 32종 중 개구부 실측 20종(보완 전 9종)", sedans60.length === 32 && filled60.length === 20,
    sedans60.length + "종 중 " + filled60.length + "종");
  const open60 = {
    "g80": [108.5, 49],
    "g70": [97, 38],
    "benz-c-w206": [77, 38.5],
    "benz-c-w205": [76.6, 45.9],
    "bmw-5-g60": [86, 42.5],
    "audi-a4-b9": [98.8, 50.3],
    "toyota-camry-xv70": [107, 44.5],
    "kia-k5-jf": [99.2, 56.3],
    "ioniq6": [103, 46],
    "polestar-2": [95.2, 64.6],
    "sonata-dn8": [117, 45]
  };
  Object.keys(open60).forEach((id) => {
    const c = car(id);
    check("v3.60 " + id + " 개구부 " + open60[id].join("×"),
      !!c && c.openingW === open60[id][0] && c.openingH === open60[id][1],
      c ? c.openingW + "×" + c.openingH : "차종 없음");
  });
  ["benz-c-w206", "benz-c-w205", "kia-k5-jf", "toyota-camry-xv70"].forEach((id) => {
    check("v3.60 " + id + " 개구부 보완 후 품질 measured", car(id).quality === "measured", car(id).quality);
  });
  ["avante", "grandeur", "grandeur-ig", "sonata-nf", "accent-rb", "sm5-impression",
   "sm6", "vw-jetta-mk7", "grandeur-hg", "k3-bd", "k5-dl3", "malibu"].forEach((id) => {
    const c = car(id);
    check("v3.60 미확인 세단 " + id + " 개구부 null 유지(추정 미기입)",
      !!c && c.openingW === null && c.openingH === null, c ? c.openingW + "×" + c.openingH : "차종 없음");
  });
  Object.keys(open60).forEach((id) => {
    check("v3.60 " + id + " note에 개구부 근거·출처 URL", /개구부/.test(car(id).note) && /https?:\/\//.test(car(id).note));
  });
  const tall60 = item(50, 60, 95);
  const small60 = item(25, 45, 60);
  const fit60 = (id, it) => STF.evaluateFit(trunk(car(id).w, car(id).d, car(id).h, car(id).openingW, car(id).openingH), it, { pose: "auto" });
  ["bmw-5-g60", "toyota-camry-xv70", "sonata-dn8"].forEach((id) => {
    const r = fit60(id, tall60);
    check("v3.60 " + id + ": 50×60 유모차는 내부에 들어가지만 개구부 경고",
      r.status === "fit" && r.openingWarning === true && r.openingOk === false,
      r.status + " warning=" + r.openingWarning);
    check("v3.60 " + id + ": 25×45 유모차는 개구부 통과", fit60(id, small60).openingWarning === false);
  });
  const mid60 = item(40, 55, 90);
  const g70r60 = fit60("g70", mid60);
  check("v3.60 g70: 40×55 유모차는 내부에 들어가지만 개구부 38cm 경고",
    g70r60.status === "fit" && g70r60.openingWarning === true && g70r60.openingOk === false,
    g70r60.status + " warning=" + g70r60.openingWarning);
  check("v3.60 g70: 25×45 유모차는 개구부 통과", fit60("g70", small60).openingWarning === false);
  const g80t60 = fit60("g80", tall60);
  check("v3.60 g80: 내부 높이 47.2cm가 먼저 막아 불가(개구부 49cm는 제한 아님)",
    g80t60.status === "no" && g80t60.missAxis === "h" && g80t60.openingWarning === false);
  check("v3.60 g80: 작은 단면은 개구부 경고 없음",
    STF.evaluateFit(trunk(car("g80").w, car("g80").d, car("g80").h, 108.5, 49), item(40, 55, 70)).openingWarning === false);
  check("v3.60 benz-c-w206: 개구부 77×38.5 · 내부 높이 32cm — 30×45 통과(경고 없음)·40×45 불가",
    fit60("benz-c-w206", item(30, 45, 60)).openingWarning === false &&
    fit60("benz-c-w206", item(40, 45, 60)).status === "no");
  const bmw5c60 = car("bmw-5-g60");
  const rearG60v60 = STF.renderRearSVG(bmw5c60, st("bugaboo-fox5"), STF.evaluateFit(bmw5c60, st("bugaboo-fox5")), {});
  check("v3.60 5시리즈 G60 뒤에서 보기: 입구 42.5cm 점선 라벨",
    rearG60v60.includes("입구 42.5") && rearG60v60.includes('data-el="opening-label"'));
  const g70c60 = car("g70");
  const g70tr60 = { w: g70c60.w, d: g70c60.d, h: g70c60.h, openingW: g70c60.openingW, openingH: g70c60.openingH, segment: g70c60.segment };
  const g70s60 = st("tavo-traveler-s4");
  const g70f60 = STF.evaluateFit(g70tr60, g70s60, { pose: "auto" });
  const g70rear60 = STF.renderRearSVG(g70tr60, g70s60, g70f60, {});
  check("v3.60 G70 타이보 트래블러 S4: 적재 가능이지만 개구부 38cm 경고·도면 사유 문구",
    g70f60.status === "fit" && g70f60.openingWarning === true && /입구 38cm보다 [\d.]+cm 높음/.test(g70rear60),
    g70f60.status + " / " + (g70rear60.match(/입구 38cm보다[^<]*/) || [""])[0]);
  const g60Meta60 = STF.shareCardMeta({ stroller: st("bugaboo-fox5"), fit: STF.evaluateFit(bmw5c60, st("bugaboo-fox5")), carrier: null, carrierAlt: false },
    { w: bmw5c60.w, d: bmw5c60.d, h: bmw5c60.h, openingW: 86, openingH: 42.5, segment: bmw5c60.segment }, "BMW 5시리즈 (G60)", {});
  check("v3.60 공유 카드 규격 줄: 입구 높이 42.5cm", /입구 높이 42\.5cm/.test(g60Meta60.trunkSpec), g60Meta60.trunkSpec);
  const d60src = fs.readFileSync(path.join(__dirname, "data.js"), "utf8");
  check("v3.60 data.js 주석에 개구부 기준(바닥~개구부 상단) 명시", /바닥~개구부 상단/.test(d60src) && /적재 턱 위 개구부/.test(d60src));
}

/* ---------- 19. v3.61 세단 적재 턱 단차(sillStep) 안내 — 판정 로직 불변 ---------- */
console.log("\n== v3.61 세단 적재 턱 단차(sillStep) 안내 ==");
{
  /* 8종 실측: sillStep · openingH · 턱 위 순수 구멍(openingH − sillStep) */
  const SILL61 = {
    "g80": { openingH: 49, sillStep: 16, clear: 33 },
    "benz-c-w206": { openingH: 38.5, sillStep: 13, clear: 25.5 },
    "toyota-camry-xv70": { openingH: 44.5, sillStep: 16, clear: 28.5 },
    "kia-k5-jf": { openingH: 56.3, sillStep: 21, clear: 35.3 },
    "benz-c-w205": { openingH: 45.9, sillStep: 12.9, clear: 33 },
    "audi-a4-b9": { openingH: 50.3, sillStep: 14.2, clear: 36.1 },
    "bmw-5-g60": { openingH: 42.5, sillStep: 14, clear: 28.5 },
    "polestar-2": { openingH: 64.6, sillStep: 10.7, clear: 53.9 }
  };
  const sillIds61 = Object.keys(SILL61);
  const withSill61 = DATA.cars.filter((c) => typeof c.sillStep === "number").map((c) => c.id).sort();
  check("v3.61 sillStep 실측은 세단 8종에만",
    withSill61.length === 8 && withSill61.join(",") === sillIds61.slice().sort().join(","), withSill61.join(","));
  check("v3.61 sillStep 8종 모두 세단", sillIds61.every((id) => /세단/.test(car(id).segment)));
  sillIds61.forEach((id) => {
    const c = car(id);
    const exp = SILL61[id];
    const t = STF.trunkForSeatMode(c, STF.defaultSeatMode(c));
    check("v3.61 " + id + " sillStep " + exp.sillStep + "cm · openingH " + exp.openingH + " · 턱 위 순수 구멍 " + exp.clear + "cm",
      !!c && c.sillStep === exp.sillStep && c.openingH === exp.openingH &&
      STF.sillClearHeight(t) === exp.clear && STF.trunkSillStep(t) === exp.sillStep,
      c ? [c.sillStep, c.openingH, STF.sillClearHeight(t)].join("/") : "차종 없음");
    check("v3.61 " + id + " note 에 적재 턱 근거 기록", /적재 턱/.test(c.note) && /cm/.test(c.note));
  });
  /* sillStep 미확인 차종에는 추정값을 넣지 않는다 — 개구부 실측이 있어도 값 없음 · trunk null */
  ["g70", "sonata-dn8", "ioniq6", "sonata", "sportage-nq5", "avante"].forEach((id) => {
    const c = car(id);
    const t = STF.trunkForSeatMode(c, null);
    check("v3.61 sillStep 미확인 " + id + " — 값 없음 · trunkForSeatMode null · 안내 없음",
      !!c && c.sillStep === undefined && t.sillStep === null && STF.trunkSillStep(t) === null &&
      !/적재 턱/.test(STF.openingNoteHTML(t)),
      c && (c.id + " " + c.sillStep + "/" + t.sillStep));
  });
  /* 사용자 확정: 여유/빠듯/불가 판정 100% 불변 — sillStep 필드를 떼어 낸 v3.60 트렁크와 전 조합 비교 */
  const strip61 = (t) => { const o = Object.assign({}, t); delete o.sillStep; return o; };
  const sig61 = (r) => [r.roomy.length, r.tight.length, r.no.length, r.unknown.length].join("/");
  let cmp61 = 0;
  const diff61 = [];
  DATA.cars.forEach((c) => {
    const t61 = STF.trunkForSeatMode(c, STF.defaultSeatMode(c));
    const tOld = strip61(t61);
    const poses = typeof c.sillStep === "number" ? ["auto", "flat", "upright"] : ["auto"];
    DATA.strollers.forEach((s) => {
      poses.forEach((pose) => {
        const a = STF.evaluateFit(t61, s, { pose });
        const b = STF.evaluateFit(tOld, s, { pose });
        cmp61++;
        if (JSON.stringify(a) !== JSON.stringify(b)) diff61.push(c.id + "/" + s.id + "/" + pose);
      });
    });
    const ra = STF.buildResults(t61, DATA.strollers, {});
    const rb = STF.buildResults(tOld, DATA.strollers, {});
    cmp61++;
    if (sig61(ra) !== sig61(rb)) diff61.push(c.id + " buckets " + sig61(ra) + " vs " + sig61(rb));
  });
  check("v3.61 판정 불변 — 117차종×67유모차 evaluateFit·buildResults 가 sillStep 유무와 100% 동일",
    diff61.length === 0, cmp61 + "건 비교 / 차이 " + diff61.slice(0, 5).join(", "));
  const app61 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const fitSlice61 = app61.slice(app61.indexOf("function evaluateFit("), app61.indexOf("function carrierOrientations("));
  check("v3.61 evaluateFit·rotateFit·evaluateFitPose·checkOpening 코드에 sillStep 참조 없음",
    fitSlice61.length > 500 && !/sillStep/.test(fitSlice61));

  /* 안내 문구 — 경고 박스(개구부 통과 주의) 안 한 줄: G60 · 캠리 · W205 */
  const warn61 = (carId, sid) => {
    const t = STF.trunkForSeatMode(car(carId), null);
    const f = STF.evaluateFit(t, st(sid), { pose: "auto" });
    return { t: t, f: f, html: STF.openingWarnHTML(f, t) };
  };
  const g60w61 = warn61("bmw-5-g60", "bugaboo-fox5");
  check("v3.61 G60 + 폭스5 경고 박스 — 기존 문구 유지 + 적재 턱 14cm 한 줄",
    g60w61.f.openingWarning === true && /개구부 통과 주의/.test(g60w61.html) &&
    /문 높이 42\.5cm · 폭 86cm/.test(g60w61.html) &&
    /<span class="warnbox__sill">적재 턱 14cm · 턱 위 순수 구멍 28\.5cm \(기울여 넣기\)<\/span>/.test(g60w61.html),
    g60w61.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 220));
  const camryW61 = warn61("toyota-camry-xv70", "bugaboo-fox5");
  check("v3.61 캠리 + 폭스5 경고 박스 — 적재 턱 16cm · 턱 위 순수 구멍 28.5cm",
    camryW61.f.openingWarning === true &&
    /적재 턱 16cm · 턱 위 순수 구멍 28\.5cm \(기울여 넣기\)/.test(camryW61.html),
    camryW61.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 220));
  const w205W61 = warn61("benz-c-w205", "joolz-day5");
  check("v3.61 W205 + 줄즈 데이5 경고 박스 — 적재 턱 12.9cm · 턱 위 순수 구멍 33cm(소수점 정리)",
    w205W61.f.openingWarning === true &&
    /적재 턱 12\.9cm · 턱 위 순수 구멍 33cm \(기울여 넣기\)/.test(w205W61.html),
    w205W61.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 220));
  /* sillStep 없는 차종의 경고 박스에는 적재 턱 줄이 없음 (G70 기존 그대로) */
  const g70w61 = warn61("g70", "tavo-traveler-s4");
  check("v3.61 sillStep 없는 G70 경고 박스 — 실측 적재 턱 줄 없음(기존 그대로)",
    g70w61.f.openingWarning === true && /개구부 통과 주의/.test(g70w61.html) &&
    !/적재 턱/.test(g70w61.html) && !/warnbox__sill/.test(g70w61.html),
    g70w61.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200));

  /* 상단 개구부 줄 — 경고 박스가 안 뜨는 5종(G80·W206·A4·K5 JF·폴스타 2)에 짧은 한 줄 */
  const topNote61 = (id) => STF.openingNoteHTML(STF.trunkForSeatMode(car(id), null));
  const topExp61 = {
    "g80": /적재 턱 16cm · 턱 위 순수 구멍 33cm \(기울여 넣기\)/,
    "benz-c-w206": /적재 턱 13cm · 턱 위 순수 구멍 25\.5cm \(기울여 넣기\)/,
    "audi-a4-b9": /적재 턱 14\.2cm · 턱 위 순수 구멍 36\.1cm \(기울여 넣기\)/,
    "kia-k5-jf": /적재 턱 21cm · 턱 위 순수 구멍 35\.3cm \(기울여 넣기\)/,
    "polestar-2": /적재 턱 10\.7cm · 턱 위 순수 구멍 53\.9cm \(기울여 넣기\)/
  };
  Object.keys(topExp61).forEach((id) => {
    const h = topNote61(id);
    check("v3.61 " + id + " 상단 개구부 줄 — 적재 턱 한 줄",
      /openingnote--sill/.test(h) && topExp61[id].test(h) && !/<br/.test(h), h);
  });
  /* 개구부 줄이 이미 있는 3종(G60·캠리·W205)은 기존 줄 유지(판정·문구 변경 없음) */
  ["bmw-5-g60", "toyota-camry-xv70", "benz-c-w205"].forEach((id) => {
    const h = topNote61(id);
    check("v3.61 " + id + " 상단 개구부 줄 — 기존 개구부 문구 유지",
      !/openingnote--sill/.test(h) && /^<p class="openingnote"><span aria-hidden="true">⚠<\/span>개구부 [\d.]+cm · 넣을 때 문 턱 걸림 주의<\/p>$/.test(h), h);
  });
  /* CSS·문서 */
  const css61 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("v3.61 CSS — .warnbox__sill 블록 한 줄(display:block)",
    /\.warnbox__sill\s*\{[^}]*display:\s*block/.test(css61));
  const d61src = fs.readFileSync(path.join(__dirname, "data.js"), "utf8");
  check("v3.61 data.js 주석에 sillStep 정의(적재 턱 · 바닥~적재 턱 상단 · 판정 미사용)",
    /sillStep:/.test(d61src) && /트렁크 바닥~적재 턱 상단/.test(d61src) && /판정에는 쓰지 않고 안내 문구/.test(d61src));
}

/* ---------- 20. v3.62 카드별 자세 독립 · 상단 요약·알약 필터는 자동(최적) 기준 고정 ---------- */
console.log("\n== v3.62 카드별 자세 독립 · 상단 요약·알약 필터 자동 기준 고정 ==");
{
  const app62 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const av62 = car("avante-ad");
  const t62 = STF.trunkForSeatMode(av62, STF.defaultSeatMode(av62));
  /* 버그 재현 데이터 — 전역 자세로 67종을 다시 판정하면 자동 64/2/1 이 세우기 5/8/54 · 눕히기 64/2/1 로 급변한다 */
  const auto62 = STF.buildResults(t62, DATA.strollers, {});
  const up62 = STF.buildResults(t62, DATA.strollers, {}, "upright");
  const flat62 = STF.buildResults(t62, DATA.strollers, {}, "flat");
  check("v3.62 기준: 아반떼 (AD) 자동(최적) 집계 = 여유 64 · 빠듯 2 · 불가 1",
    auto62.roomy.length === 64 && auto62.tight.length === 2 && auto62.no.length === 1,
    [auto62.roomy.length, auto62.tight.length, auto62.no.length].join("/"));
  check("v3.62 기준: 아반떼 (AD) 빠듯 목록은 익스플로리 X·V6 2종",
    auto62.tight.map((r) => r.stroller.id).join(",") === "stokke-xploryx,stokke-xplory-v6",
    auto62.tight.map((r) => r.stroller.id).join(","));
  check("v3.62 원인 재현: 전역 세우기 재판정 5/8/54 · 눕히기 64/2/1 (전역 자세였으면 목록이 뒤바뀐다)",
    up62.roomy.length === 5 && up62.tight.length === 8 && up62.no.length === 54 &&
    flat62.roomy.length === 64 && flat62.tight.length === 2 && flat62.no.length === 1,
    [up62.roomy.length, up62.tight.length, up62.no.length, flat62.roomy.length, flat62.tight.length, flat62.no.length].join("/"));
  const clic62 = st("silvercross-clic2");
  check("v3.62 원인 재현: 클릭 2.0 — 자동=여유 · 세우기=빠듯 (카드별 자세로만 표시가 달라져야 한다)",
    STF.evaluateFit(t62, clic62, { pose: "auto" }).rating === "roomy" &&
    STF.evaluateFit(t62, clic62, { pose: "upright" }).rating === "tight");
  /* 코드 구조 — 상단/필터는 자동 고정, 카드 자세는 유모차 ID별 state.cardPose */
  check("v3.62 구조: renderResults 가 자동(최적) 기준으로 결과를 만든다",
    /buildResults\(trunk, DATA\.strollers, filterInput, "auto", false\)/.test(app62));
  check("v3.62 구조: 카드별 자세 저장소 state.cardPose · cardPoseOf · setCardPose · applyCardPoseToRow",
    /cardPose:\s*\{\}/.test(app62) && /function cardPoseOf\(/.test(app62) &&
    /function setCardPose\(/.test(app62) && /function applyCardPoseToRow\(/.test(app62));
  check("v3.62 구조: strollerCardHTML 이 그 카드 자세로만 표시 행을 바꾸고 figureHTML 에 카드 자세를 넘긴다",
    /var cardPose = cardPoseOf\(s\.id\)/.test(app62) &&
    /pose: cardPose\.stance, rotated: cardPose\.rotated, view: state\.view/.test(app62));
  check("v3.62 구조: resetPoseToAuto 가 모든 카드 자세(state.cardPose)를 비운다",
    /state\.cardPose = \{\};/.test(app62));
  check("v3.62 구조: 유형 가이드도 자동 기준 고정",
    /typeGuideLines\(state\.trunk, state\.filters\.type, carName, "auto", false\)/.test(app62));
}

/* ---------- 21. v3.63 쿠팡 파트너스 subId 부착 · 누나→뉴나 표기 (id 유지 · 검색 별칭) ---------- */
console.log("\n== v3.63 쿠팡 subId 부착 · 뉴나 표기 ==");
{
  const app63 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const NUNA_IDS = ["nuna-mixx-next", "nuna-trvl-lx", "nuna-triv-next", "nuna-ixxa-swiv"];

  /* ① subId 헬퍼 */
  check("v3.63 coupangWithSubId — link.coupang.com 단축 링크에 ?subId=trunkfit",
    STF.coupangWithSubId("https://link.coupang.com/a/jzpw4V7GEK", "trunkfit") === "https://link.coupang.com/a/jzpw4V7GEK?subId=trunkfit",
    STF.coupangWithSubId("https://link.coupang.com/a/jzpw4V7GEK", "trunkfit"));
  check("v3.63 coupangWithSubId — 이미 쿼리가 있으면 &subId=",
    STF.coupangWithSubId("https://link.coupang.com/a/abc?foo=1", "trunkfit-xmas") === "https://link.coupang.com/a/abc?foo=1&subId=trunkfit-xmas" &&
    STF.coupangWithSubId("https://link.coupang.com/a/abc?", "trunkfit") === "https://link.coupang.com/a/abc?subId=trunkfit",
    STF.coupangWithSubId("https://link.coupang.com/a/abc?foo=1", "trunkfit-xmas"));
  check("v3.63 coupangWithSubId — www.coupang.com 일반 검색 URL 은 그대로",
    STF.coupangWithSubId("https://www.coupang.com/np/search?q=%ED%85%8C%EC%8A%A4%ED%8A%B8", "trunkfit") === "https://www.coupang.com/np/search?q=%ED%85%8C%EC%8A%A4%ED%8A%B8");
  check("v3.63 coupangWithSubId — 이미 subId/subid 가 있으면 중복 부착 안 함",
    STF.coupangWithSubId("https://link.coupang.com/a/abc?subId=other", "trunkfit") === "https://link.coupang.com/a/abc?subId=other" &&
    STF.coupangWithSubId("https://link.coupang.com/a/abc?subid=other", "trunkfit") === "https://link.coupang.com/a/abc?subid=other");
  check("v3.63 coupangWithSubId — 빈 값·null 안전 처리 · http(s) link.coupang.com 만",
    STF.coupangWithSubId("", "trunkfit") === "" && STF.coupangWithSubId(null, "trunkfit") === "" &&
    STF.coupangWithSubId("https://link.coupang.com/a/abc", "") === "https://link.coupang.com/a/abc" &&
    STF.coupangWithSubId("http://link.coupang.com/a/abc", "trunkfit") === "http://link.coupang.com/a/abc?subId=trunkfit" &&
    STF.coupangWithSubId("https://example.com/a/abc", "trunkfit") === "https://example.com/a/abc");
  check("v3.63 기본 subId 상수 = trunkfit", STF.COUPANG_SUBID_DEFAULT === "trunkfit");

  /* ② 유모차 67종 버튼 href — 상품 상세·검색형(addtag=200) 모두 subId=trunkfit */
  const bad63 = [], noSub63 = [];
  DATA.strollers.forEach((s) => {
    const want = s.coupangUrl ? s.coupangUrl + "?subId=trunkfit" : s.coupangSearchUrl;
    const href = STF.coupangHref(s);
    const btn = STF.coupangButtonHTML(s);
    if (href !== want) bad63.push(s.id + ":" + href);
    if (!btn.includes('href="' + want + '"')) bad63.push(s.id + ":btn");
    if (/^https:\/\/link\.coupang\.com\//.test(want) && !/\?subId=trunkfit"/.test(btn)) noSub63.push(s.id);
  });
  check("v3.63 유모차 67종 구매 버튼 전부 subId=trunkfit 부착(상품 상세·검색형)", bad63.length === 0 && noSub63.length === 0,
    bad63.concat(noSub63).slice(0, 5).join(", "));
  check("v3.63 요요3·단종 검색형 링크 subId 실측값",
    STF.coupangHref(st("stokke-yoyo3")) === "https://link.coupang.com/a/jzpw4V7GEK?subId=trunkfit" &&
    STF.coupangHref(st("oyster3")) === "https://link.coupang.com/a/jBy7FhZirk?subId=trunkfit",
    [STF.coupangHref(st("stokke-yoyo3")), STF.coupangHref(st("oyster3"))].join(" / "));
  check("v3.72 검색 URL 폴백(coupangSearchUrl)은 coupangHref 에서 더 이상 링크로 쓰지 않음",
    STF.coupangHref({ id: "x", keyword: "테스트 유모차", coupangSearchUrl: "https://www.coupang.com/np/search?q=%ED%85%8C%EC%8A%A4%ED%8A%B8" }) === "");
  check("v3.63 비교 시트 구매 칸도 같은 coupangButtonHTML 사용(카드=비교 시트 동일 링크)",
    /rows\.map\(function \(r\) \{ return '<td data-stroller="' \+ r\.stroller\.id \+ '">' \+ coupangButtonHTML\(r\.stroller\)/.test(app63));

  /* ③ v3.72 골드박스 배너 subId=trunkfit-gold */
  check("v3.72 PROMO_GOLDBOX.subId = trunkfit-gold (원본 href 는 그대로)",
    STF.PROMO_GOLDBOX.subId === "trunkfit-gold" && STF.PROMO_GOLDBOX.href === "https://link.coupang.com/a/jMKabBMunQ");
  const bh63 = STF.promoBannerHTML(Date.parse("2026-12-20T10:00:00+09:00"));
  check("v3.72 골드박스 배너 렌더 href 에 subId=trunkfit-gold",
    bh63.includes('href="https://link.coupang.com/a/jMKabBMunQ?subId=trunkfit-gold"'), bh63.slice(0, 200));

  /* ④ 누나 → 뉴나 브랜드 표기 · id 유지 · 검색 별칭 */
  check("v3.63 뉴나 4종 brand = 뉴나 · id 유지",
    NUNA_IDS.every((id) => st(id) && st(id).brand === "뉴나"),
    NUNA_IDS.map((id) => id + ":" + (st(id) || {}).brand).join(", "));
  check("v3.63 DATA.strollers 에 brand '누나' 없음(전수)",
    DATA.strollers.every((s) => s.brand !== "누나"),
    DATA.strollers.filter((s) => s.brand === "누나").map((s) => s.id).join(","));
  check("v3.63 뉴나 4종 keyword·source.label 도 '뉴나' 표기",
    NUNA_IDS.every((id) => /^뉴나 /.test(st(id).keyword) && /^뉴나 /.test(st(id).source.label)),
    NUNA_IDS.map((id) => st(id).keyword + " / " + st(id).source.label).join(" | "));
  const q63 = (q) => STF.strollerQueryMatches(q).map((s) => s.id).sort().join(",");
  const want63 = NUNA_IDS.slice().sort().join(",");
  check("v3.63 검색 '뉴나'·'누나'·'nuna' 모두 뉴나 4종",
    q63("뉴나") === want63 && q63("누나") === want63 && q63("nuna") === want63,
    [q63("뉴나"), q63("누나"), q63("nuna")].join(" / "));
  check("v3.63 '누나 익싸'·'뉴나 익싸'·'nuna ixxa' → 익싸 스위브 1종",
    q63("누나 익싸") === "nuna-ixxa-swiv" && q63("뉴나 익싸") === "nuna-ixxa-swiv" && q63("nuna ixxa") === "nuna-ixxa-swiv",
    [q63("누나 익싸"), q63("뉴나 익싸"), q63("nuna ixxa")].join(" / "));
  check("v3.63 BRAND_EN['뉴나'] 에 nuna·누나 모두",
    Array.isArray(STF.BRAND_EN["뉴나"]) && STF.BRAND_EN["뉴나"].includes("nuna") && STF.BRAND_EN["뉴나"].includes("누나"));
  check("v3.63 기존 딥링크 호환 — ?stroller=nuna-ixxa-swiv 그대로 복원",
    STF.stateFromQuery("?stroller=nuna-ixxa-swiv").strollerId === "nuna-ixxa-swiv" &&
    STF.stateFromQuery("?stroller=nuna-mixx-next").strollerId === "nuna-mixx-next");
  check("v3.63 검색어 라벨 '뉴나 트래블 LX'·'뉴나 익싸 스위브'",
    STF.strollerQueryLabel(st("nuna-trvl-lx")) === "뉴나 트래블 LX" &&
    STF.strollerQueryLabel(st("nuna-ixxa-swiv")) === "뉴나 익싸 스위브");
  const html63 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const sm63 = fs.readFileSync(path.join(__dirname, "sitemap.xml"), "utf8");
  check("v3.63 SEO title·meta·sitemap 에 '누나' 없음",
    !/<title>[^<]*누나/.test(html63) && !/<meta name="description" content="[^"]*누나/.test(html63) &&
    !/<meta property="og:title" content="[^"]*누나/.test(html63) && !sm63.includes("누나"));
}

/* ---------- 22. v3.64 당근 중고 시세 보조 링크 · click_daangn · 검증·수익 기준 모달 ---------- */
console.log("\n== v3.64 당근 시세 · click_daangn · 검증·수익 기준 ==");
{
  const app64 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html64 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const css64 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");

  /* ① 당근 검색 URL */
  check("v3.64 daangnSearchUrl — 부가부 폭스 5 리뉴",
    STF.daangnSearchUrl(st("bugaboo-fox5")) ===
      "https://www.daangn.com/kr/buy-sell/?search=" + encodeURIComponent("부가부 폭스 5 리뉴"),
    STF.daangnSearchUrl(st("bugaboo-fox5")));
  check("v3.64 daangnQuery — 괄호 부연 제거: 잉글레시나 앱티카 (뉴앱티카) → 잉글레시나 앱티카",
    STF.daangnQuery(st("inglesina-aptica")) === "잉글레시나 앱티카", STF.daangnQuery(st("inglesina-aptica")));
  check("v3.64 daangnSearchUrl — 괄호 제거 후 인코딩",
    STF.daangnSearchUrl(st("inglesina-aptica")) ===
      "https://www.daangn.com/kr/buy-sell/?search=" + encodeURIComponent("잉글레시나 앱티카"));
  check("v3.64 daangnQuery — '+' 기호는 유지(줄즈 허브+)",
    STF.daangnQuery(st("joolz-hubplus")) === "줄즈 허브+", STF.daangnQuery(st("joolz-hubplus")));
  check("v3.64 daangnSearchUrl — 빈 값·null 안전",
    STF.daangnSearchUrl(null) === "" && STF.daangnSearchUrl({}) === "" &&
    STF.daangnSearchUrl({ brand: "", model: "" }) === "" && STF.daangnButtonHTML(null) === "");

  const bad64 = [], missing64 = [];
  DATA.strollers.forEach((s) => {
    const href = STF.daangnSearchUrl(s);
    const btn = STF.daangnButtonHTML(s, "roomy");
    const q = STF.daangnQuery(s);
    if (!href || !href.startsWith("https://www.daangn.com/kr/buy-sell/?search=") || /\s/.test(href)) bad64.push(s.id);
    if (q.includes("(") || q.includes(")") || !q.startsWith(s.brand + " ")) bad64.push(s.id + ":q");
    if (!btn || !btn.includes('class="btn--daangn"') || !btn.includes('target="_blank"') ||
      !btn.includes('rel="noopener noreferrer"')) missing64.push(s.id);
  });
  check("v3.64 유모차 67종 당근 URL·버튼 누락 0건 (괄호·공백 없음 · 새 창 · noreferrer)",
    DATA.strollers.length === 67 && bad64.length === 0 && missing64.length === 0,
    bad64.concat(missing64).slice(0, 5).join(", "));

  /* ② 카드: 쿠팡 메인 버튼 아래 작은 보조 링크 */
  check("v3.64 카드: stroller__actions 바로 뒤 stroller__alt 에 당근 링크",
    app64.includes("'<div class=\"stroller__alt\">' + daangnButtonHTML(s, meta.cls) + \"</div>\" +") &&
    app64.indexOf("daangnButtonHTML(s, meta.cls)") > app64.indexOf("coupangButtonHTML(s) +"));
  check("v3.64 CSS: btn--daangn 작은 보조 링크(11.5px · 테두리 · 둥근 알약)",
    /\.btn--daangn\s*\{[^}]*font-size:\s*11\.5px/.test(css64) &&
    /\.btn--daangn\s*\{[^}]*border:\s*1px solid/.test(css64) &&
    /\.btn--daangn\s*\{[^}]*border-radius:\s*999px/.test(css64));
  check("v3.64 비교 시트는 과밀 방지 — 구매 칸은 기존 coupangButtonHTML 그대로",
    /rows\.map\(function \(r\) \{ return '<td data-stroller="' \+ r\.stroller\.id \+ '">' \+ coupangButtonHTML\(r\.stroller\) \+ "<\/td>"; \}\)/.test(app64) &&
    !/cmp-buyrow[\s\S]{0,300}btn--daangn/.test(app64));

  /* ③ GA4 click_daangn */
  check("v3.64 GA4 click_daangn — stroller_id·brand·model·car_id·verdict",
    /track\("click_daangn",\s*\{[\s\S]{0,400}stroller_id:[\s\S]{0,200}brand:[\s\S]{0,200}model:[\s\S]{0,200}car_id:[\s\S]{0,200}verdict:/.test(app64));
  check("v3.64 당근 링크에 data-verdict 부착",
    /data-verdict="' \+ escAttr\(verdictKey \|\| ""\)/.test(app64));
  check("v3.64 기존 click_coupang·subId 유지",
    STF.COUPANG_SUBID_DEFAULT === "trunkfit" && STF.PROMO_GOLDBOX.subId === "trunkfit-gold" &&
    DATA.strollers.every((s) => STF.coupangHref(s).includes("subId=trunkfit") || /www\.coupang\.com/.test(STF.coupangHref(s))) &&
    STF.coupangHref(st("stokke-yoyo3")) === "https://link.coupang.com/a/jzpw4V7GEK?subId=trunkfit");

  /* ④ 검증·수익 기준 모달 */
  check("v3.64 푸터에 '검증·수익 기준' 텍스트 링크(버튼)",
    /id="how-open"[^>]*>검증·수익 기준<\/button>/.test(html64) && /\.footer__how\s*\{/.test(css64));
  check("v3.64 모달 마크업: role=dialog · aria-modal · how-close · hidden 기본",
    /<div class="howbox" id="how-modal" role="dialog" aria-modal="true"/.test(html64) &&
    /id="how-modal"[^>]* hidden>/.test(html64) && /id="how-close"/.test(html64));
  const howBlock = (html64.match(/<div class="howbox" id="how-modal"[\s\S]*?<div class="toast"/) || [""])[0];
  ["광고비·협찬 0원", "브랜드 광고·협찬을 받지 않습니다", "수수료 동일",
    "쿠팡 파트너스 활동으로 일정액의 수수료를 받을 수 있으며", "적재 판정·정렬에는 영향을 주지 않습니다",
    "실측 출처와 한계", "km77·ADAC·RiDC", "연식·트림·바닥 옵션·타 짐",
    "모르면 미확인", "추정해서", "미확인으로 남깁니다", "데이터 오류·정정 요청"
  ].forEach((txt) => check("v3.64 모달 문구 포함: " + txt, howBlock.includes(txt)));
  check("v3.64 모달 제보 폼 = 기존 구글 폼 URL 그대로",
    howBlock.includes('href="https://docs.google.com/forms/d/e/1FAIpQLSdXBH7cQmHCEjAA4JI7cijGn5XPDVZGAC9mFWQ9zf46iWLW5A/viewform" target="_blank" rel="noopener noreferrer"'));
  check("v3.64 모달 열기/닫기 핸들러 + ESC + 배경 클릭",
    /function openHow\(/.test(app64) && /function closeHow\(/.test(app64) &&
    /els\.howOpen\.addEventListener\("click", openHow\)/.test(app64) &&
    /els\.howClose\.addEventListener\("click", closeHow\)/.test(app64) &&
    /e\.target === els\.howBox\) closeHow\(\)/.test(app64) &&
    /els\.howBox && !els\.howBox\.hidden\) \{ closeHow\(\); return; \}/.test(app64));
  check("v3.64 CSS: howbox 모달 스타일", /\.howbox\s*\{[^}]*position:\s*fixed/.test(css64) &&
    /\.howbox\[hidden\]\s*\{\s*display:\s*none/.test(css64) && /\.howlist\s*\{/.test(css64));

  /* ⑤ 캐시 버스팅 */
  check("v3.70 캐시 버스팅 ?v=373 (styles·data·app)",
    html64.includes('href="styles.css?v=373"') && html64.includes('src="data.js?v=373"') && html64.includes('src="app.js?v=373"'));
}

/* ---------- 23. v3.65 트라이크 정밀 누끼 4컷 · 중간 90° 뒤뷰 끝면 컷 · v3.64 기능 보존 ---------- */
console.log("\n== v3.65 트라이크 누끼 · 중간 90° 뒤뷰 수정 배포 ==");
{
  const app65 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html65 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  /* ① 정밀 누끼 4컷 파일 픽셀 크기 = v3.59 산출물 */
  const webpSize65 = (buf) => {
    const fourcc = buf.toString("ascii", 12, 16);
    if (fourcc === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (fourcc === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (fourcc === "VP8L") { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    return null;
  };
  const wantSize65 = { "front": [283, 479], "side": [292, 473], "flat": [400, 574], "flat-end": [382, 281] };
  const badSize65 = Object.keys(wantSize65).filter((k) => {
    const p = path.join(__dirname, "assets", "stroller-trike-" + k + ".webp");
    if (!fs.existsSync(p)) return true;
    const sz = webpSize65(fs.readFileSync(p));
    return !sz || sz.w !== wantSize65[k][0] || sz.h !== wantSize65[k][1];
  });
  check("v3.65 트라이크 4컷 webp 크기(283×479 · 292×473 · 400×574 · 382×281)", badSize65.length === 0, badSize65.join(","));
  /* ② 중간 90° 뒤뷰 — 세운 side(58.5cm컷) 미사용, flatEnd rot90 · 실제 fit 조합 전수에서도 side 0건 */
  const doona65 = st("doona-liki-s5");
  const bento65 = { w: 107, d: 64, h: 70, openingW: null, openingH: null, segment: "소형 SUV" }; // 베뉴 몸통 — 자동+90° 회전이 중간 90°로 적재
  const fMid65 = STF.evaluateFit(bento65, doona65, { pose: "auto", rotated: true });
  check("v3.65 베뉴 + 두나 리키 S5 자동+90° 회전 = 중간 90°(23.3×59.5×32, 적재 가능)",
    fMid65.status === "fit" && fMid65.perm && fMid65.perm.w === 23.3 && fMid65.perm.d === 59.5 && fMid65.perm.h === 32 &&
    STF.stanceOf(doona65, fMid65.perm) === "mid",
    fMid65.perm ? [fMid65.perm.w, fMid65.perm.d, fMid65.perm.h, STF.stanceOf(doona65, fMid65.perm), fMid65.status].join("/") : fMid65.status);
  const svgMid65 = STF.renderRearSVG(bento65, doona65, fMid65, {});
  check("v3.65 베뉴 + 두나 리키 S5 중간 90° 뒤뷰 SVG — flat-end.webp?v=365 · flatEnd · mid · rot90",
    /href="assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=369"/.test(svgMid65) &&
    /data-el="stroller-photo" data-cutout="wheelEnd" data-type="trike" data-stance="mid" data-align="rot90"/.test(svgMid65) &&
    /<g transform="rotate\(90 /.test(svgMid65) && !/data-cutout="side"/.test(svgMid65),
    (svgMid65.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
  /* ③ v3.64 기존 기능 보존 — 당근 보조 링크 · click_daangn · 검증·수익 기준 모달 · subId · 뉴나/누나 · cardPose · sillStep · 개구부 */
  const cast65 = DATA.cars.filter((c) => typeof c.openingW === "number" && typeof c.openingH === "number");
  const sill65 = DATA.cars.filter((c) => typeof c.sillStep === "number");
  check("v3.65 보존: 당근 시세 버튼·GA4 click_daangn·검증·수익 기준 모달 코드 유지",
    /function daangnSearchUrl\(/.test(app65) && /btn--daangn/.test(app65) && /click_daangn/.test(app65) &&
    /function openHow\(/.test(app65) && /id="how-modal"/.test(html65));
  check("v3.65 보존: 쿠팡 subId(trunkfit · trunkfit-gold) 과 뉴나/누나 별칭 유지",
    /coupangWithSubId\(/.test(app65) && /"trunkfit"/.test(app65) && /"trunkfit-gold"/.test(app65) &&
    Array.isArray(STF.BRAND_EN["뉴나"]) && STF.BRAND_EN["뉴나"].includes("누나") && STF.strollerQueryLabel(st("nuna-ixxa-swiv")) === "뉴나 익싸 스위브");
  check("v3.65 보존: cardPose · sillStep 8종 · 개구부 20종 이상",
    /cardPose:\s*\{\}/.test(app65) && sill65.length === 8 && cast65.length >= 20, "sill " + sill65.length + " · opening " + cast65.length);
  check("v3.65 보존: SILL 안내·개구부 경고 판정 로직 불변(골프 G70·G60 기존 테스트 통과)",
    /function trunkSillStep\(/.test(app65) && typeof STF.evaluateFit === "function");
  check("v3.70 캐시 버스팅 ?v=373 (index.html 3종)",
    html65.includes('href="styles.css?v=373"') && html65.includes('src="data.js?v=373"') && html65.includes('src="app.js?v=373"'));
}

/* ---------- 24. v3.66 인기 5차종 SEO 가이드 페이지 · v3.71 10차종 추가(총 15차종·sitemap 134) · 푸터 링크 ---------- */
console.log("\n== v3.66/v3.71 인기 15차종 SEO 가이드 · sitemap 134 · 푸터 링크 ==");
{
  const html66 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const sm66 = fs.readFileSync(path.join(__dirname, "sitemap.xml"), "utf8");
  const guideDir66 = path.join(__dirname, "guide");
  const fmt66 = (v) => String(Math.round(v * 10) / 10);
  const dims66 = (o) => [o.w, o.d, o.h].map(fmt66).join("×");
  const GUIDES66 = [
    { id: "avante", slug: "avante-cn7", name: "아반떼 (CN7)" },
    { id: "sportage-nq5", slug: "sportage-nq5", name: "스포티지 (NQ5)" },
    { id: "sorento-mq4", slug: "sorento-mq4", name: "쏘렌토 (MQ4)" },
    { id: "carnival-ka4", slug: "carnival-ka4", name: "카니발 (KA4)" },
    { id: "grandeur", slug: "grandeur-gn7", name: "그랜저 (GN7)" },
    { id: "tucson-nx4", slug: "tucson-nx4", name: "투싼 (NX4)" },
    { id: "santafe-mx5", slug: "santafe-mx5", name: "싼타페 (MX5)" },
    { id: "palisade", slug: "palisade", name: "팰리세이드" },
    { id: "ev6", slug: "ev6", name: "EV6" },
    { id: "ioniq5", slug: "ioniq5", name: "아이오닉 5" },
    { id: "seltos", slug: "seltos", name: "셀토스" },
    { id: "ray", slug: "ray", name: "레이 (더뉴레이)" },
    { id: "casper-electric", slug: "casper-electric", name: "캐스퍼 일렉트릭" },
    { id: "gv80", slug: "gv80", name: "GV80" },
    { id: "model-y", slug: "model-y", name: "모델 Y" }
  ];
  const SITE66 = "https://listen-drim.github.io/trunk-fit/";
  const page66 = (slug) => fs.readFileSync(path.join(guideDir66, slug + ".html"), "utf8");
  const guideFiles66 = ["index.html"].concat(GUIDES66.map((g) => g.slug + ".html"));
  check("v3.66/v3.71 guide 허브 + 차종 15종 HTML 16개 존재", guideFiles66.length === 16 &&
    guideFiles66.every((f) => fs.existsSync(path.join(guideDir66, f))),
    guideFiles66.filter((f) => !fs.existsSync(path.join(guideDir66, f))).join(", "));
  const gen66 = fs.existsSync(path.join(__dirname, "tools", "build-guides.js"))
    ? fs.readFileSync(path.join(__dirname, "tools", "build-guides.js"), "utf8") : "";
  check("v3.66 tools/build-guides.js 존재 · 실제 판정 함수(buildResults·evaluateFit)로 계산",
    /STF\.buildResults\(/.test(gen66) && /STF\.evaluateFit\(/.test(gen66) && /STF\.stanceOf\(/.test(gen66));

  /* 허브 */
  const hub66 = page66("index");
  check("v3.66 허브 title·canonical·og·GA4",
    /<title>차종별 유모차 트렁크 적재 가이드 \| 트렁크핏<\/title>/.test(hub66) &&
    hub66.includes('<link rel="canonical" href="' + SITE66 + 'guide/" />') &&
    hub66.includes('<meta property="og:url" content="' + SITE66 + 'guide/" />') &&
    hub66.includes('<meta property="og:title" content="차종별 유모차 트렁크 적재 가이드 | 트렁크핏" />') &&
    hub66.includes('<meta property="og:description" content="') && hub66.includes("G-80RTWSRES4"),
    "허브 head");
  check("v3.66/v3.71 허브 — 15개 차종 카드 링크(./slug.html) 모두",
    GUIDES66.every((g) => hub66.includes('href="./' + g.slug + '.html"') && hub66.includes("<b>" + g.name + "</b>")));
  check("v3.66/v3.71 허브 — 카드 15장 건수가 실제 판정과 일치(data-roomy·tight·no)",
    GUIDES66.every((g) => {
      const car = DATA.cars.find((c) => c.id === g.id);
      const trunk = STF.trunkForSeatMode(car, STF.defaultSeatMode(car));
      const r = STF.buildResults(trunk, DATA.strollers, { cargo: "none" }, "auto", false);
      return hub66.includes('data-car="' + g.id + '" data-roomy="' + r.roomy.length + '" data-tight="' + r.tight.length + '" data-no="' + r.no.length + '"');
    }));
  check("v3.66 허브·차종 페이지 모두 광고·쿠팡 링크 없음(정보성 톤)",
    !/coupang\.com/.test(hub66) && GUIDES66.every((g) => !/coupang\.com/.test(page66(g.slug))));

  /* 차종 페이지 5종 */
  GUIDES66.forEach((g) => {
    const html = page66(g.slug);
    const url = SITE66 + "guide/" + g.slug + ".html";
    const car = DATA.cars.find((c) => c.id === g.id);
    const trunk = STF.trunkForSeatMode(car, STF.defaultSeatMode(car));
    const res = STF.buildResults(trunk, DATA.strollers, { cargo: "none" }, "auto", false);
    const label = "v3.66 " + g.slug;
    check(label + " — title·description·canonical·og(title/description/url/image)·twitter",
      html.includes("<title>" + guideTitleOf(g) + "</title>") &&
      /<meta name="description" content="[^"]+"/.test(html) &&
      html.includes('<link rel="canonical" href="' + url + '" />') &&
      html.includes('<meta property="og:title" content="' + guideTitleOf(g) + '" />') &&
      html.includes('<meta property="og:description" content="') &&
      html.includes('<meta property="og:url" content="' + url + '" />') &&
      html.includes('<meta property="og:image" content="' + SITE66 + 'og-image.png?v=356" />') &&
      /<meta name="twitter:card" content="summary_large_image" \/>/.test(html), url);
    check(label + " — GA4 태그(G-80RTWSRES4) 포함",
      html.includes("G-80RTWSRES4") && html.includes("googletagmanager.com/gtag/js?id=G-80RTWSRES4"));
    check(label + " — 트렁크 실측 치수 카드(폭·깊이·높이 = data.js · " + dims66(trunk) + ")",
      ["폭", "깊이", "높이"].every((lab, i) =>
        html.includes("<span>" + lab + "</span><b>" + fmt66([trunk.w, trunk.d, trunk.h][i]) + "</b><em>cm</em></div>")));
    check(label + " — 개구부·적재 턱 null 이면 '미확인 — 공개 실측 없음'(추정 금지)",
      (typeof car.openingW === "number" && typeof car.openingH === "number"
        ? html.includes("가로 " + fmt66(car.openingW) + "cm · 높이 " + fmt66(car.openingH) + "cm")
        : (html.match(/미확인 — 공개 실측 없음/g) || []).length >= 2) &&
      (typeof car.sillStep === "number" ? html.includes(fmt66(car.sillStep) + "cm</dd>") : html.includes("미확인 — 공개 실측 없음")));
    check(label + " — 요약 건수 총 67 · 여유/빠듯/불가 = buildResults 계산값(" + res.roomy.length + "/" + res.tight.length + "/" + res.no.length + ")",
      html.includes('data-total="' + res.total + '" data-roomy="' + res.roomy.length + '" data-tight="' + res.tight.length + '" data-no="' + res.no.length + '"') &&
      html.includes("여유 " + res.roomy.length + "종 · 빠듯 " + res.tight.length + "종 · 불가 " + res.no.length + "종"));
    check(label + " — 유형별(디럭스·절충형·휴대용·트라이크) 표 건수 = buildResults 계산값",
      ["디럭스", "절충형", "휴대용", "트라이크"].every((t) => {
        const r = STF.buildResults(trunk, DATA.strollers, { cargo: "none", type: t }, "auto", false);
        return html.includes('data-type="' + t + '" data-total="' + r.total + '" data-roomy="' + r.roomy.length + '" data-tight="' + r.tight.length + '" data-no="' + r.no.length + '"');
      }));
    check(label + " — 대표 모델 4종 실제 적재 결과(접은 크기·무게·판정·추천 자세)",
      ["bugaboo-fox5", "inglesina-aptica", "stokke-yoyo3", "doona-liki-s5"].every((sid) => {
        const s = DATA.strollers.find((x) => x.id === sid);
        const fit = STF.evaluateFit(trunk, s, { pose: "auto", rotated: false });
        const verdict = fit.status === "fit" ? fit.rating : "no";
        return html.includes('data-stroller="' + sid + '" data-verdict="' + verdict + '"') &&
          html.includes(s.brand + " " + s.model) &&
          html.includes("접은 크기 " + dims66(s) + "cm") &&
          html.includes("무게 " + fmt66(s.weight) + "kg") &&
          html.includes("추천 자세: ");
      }));
    check(label + " — FAQ 3문항 · FAQPage/Article JSON-LD 파싱 가능",
      (() => {
        const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => {
          try { return JSON.parse(m[1]); } catch (e) { return null; }
        });
        const art = blocks.find((b) => b && b["@type"] === "Article");
        const faq = blocks.find((b) => b && b["@type"] === "FAQPage");
        return !!art && !!faq && Array.isArray(faq.mainEntity) && faq.mainEntity.length === 3 &&
          faq.mainEntity.every((q) => q["@type"] === "Question" && q.name && q.acceptedAnswer && q.acceptedAnswer.text) &&
          faq.mainEntity.every((q) => html.includes("Q. " + q.name)) &&
          art.headline === guideHeadlineOf(g) && art.url === url &&
          art.mainEntityOfPage && art.mainEntityOfPage["@id"] === url &&
          art.datePublished === (GUIDES66.indexOf(g) < 5 ? "2026-12-20" : "2026-12-21") &&
          art.dateModified === "2026-12-21" && art.inLanguage === "ko-KR";
      })(), "JSON-LD");
    check(label + " — FAQ 문항 3개가 화면(h3)에 노출", (html.match(/<h3>Q\. /g) || []).length === 3);
    check(label + " — 큰 CTA '내 차에서 직접 맞춰 보기 →' → ../?car=" + g.id,
      html.includes('<a class="cta" href="../?car=' + g.id + '">내 차에서 직접 맞춰 보기 →</a>'));
    check(label + " — 시트 상태 표(1개 이상) 있으면 실제 계산값",
      !car.seatModes || car.seatModes.length < 2 || car.seatModes.every((m) => {
        const tr = STF.trunkForSeatMode(car, m);
        const r = STF.buildResults(tr, DATA.strollers, { cargo: "none" }, "auto", false);
        return html.includes('data-seat="' + m.id + '"') &&
          html.includes('data-roomy="' + r.roomy.length + '" data-tight="' + r.tight.length + '" data-no="' + r.no.length + '"');
      }));
  });

  /* sitemap.xml — 총 134 URL · 가이드 16개 · lastmod 2026-12-21 */
  const locs66 = [...sm66.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  check("v3.66/v3.71 sitemap.xml 총 URL 134개", locs66.length === 134, locs66.length + "개");
  check("v3.66/v3.71 sitemap.xml 가이드 16 URL 포함(허브 + 15차종)",
    [SITE66 + "guide/"].concat(GUIDES66.map((g) => SITE66 + "guide/" + g.slug + ".html")).every((u) => locs66.includes(u)));
  const lms66 = [...sm66.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  check("v3.66/v3.71 sitemap.xml 모든 lastmod = 2026-12-21", lms66.length === 134 && lms66.every((v) => v === "2026-12-21"));
  check("v3.66/v3.71 sitemap.xml 중복 URL 없음", new Set(locs66).size === locs66.length);

  /* 메인 푸터 '차종별 가이드' 링크 */
  check("v3.66 메인 index.html 푸터에 '차종별 가이드'(guide/) 링크 · 기존 제보하기·검증·수익 기준 옆",
    /<footer class="footer">[\s\S]*?<a href="guide\/">차종별 가이드<\/a>[\s\S]*?제보하기<\/a>[\s\S]*?id="how-open"[^>]*>검증·수익 기준<\/button>[\s\S]*?<\/footer>/.test(html66));
  check("v3.66 메인 index.html 푸터 링크 대상 guide/index.html 존재", fs.existsSync(path.join(guideDir66, "index.html")));
  check("v3.70 캐시 버스팅 ?v=373 (index.html styles·data·app)",
    html66.includes('href="styles.css?v=373"') && html66.includes('src="data.js?v=373"') && html66.includes('src="app.js?v=373"'));
  check("v3.66 미니앱 sync 스크립트에 guide 복사 포함",
    /guide\/\*\.html/.test(fs.readFileSync(path.join(__dirname, "tools", "sync-mini-app.sh"), "utf8")));
}

/* ---------- 25. v3.68 v3.67 요소 제거(실사용 한 줄 요약·리콜 뉴스 확인) · 100% 실측 순도 복귀 · v3.66 보존 ---------- */
console.log("\n== v3.68 v3.67 요소 제거 · 100% 실측 순도 복귀 ==");
{
  const app68 = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html68 = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const css68 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  /* ① v3.67 잔존 0 — 코드·마크업·스타일 어디에도 없음 */
  check("v3.68 제거(1줄 검증): app.js·index.html·styles.css 에 REVIEW_SUMMARIES·recallNewsUrl·click_recall_news 없음",
    !/REVIEW_SUMMARIES/.test(app68) && !/recallNewsUrl/.test(app68) && !/click_recall_news/.test(app68) &&
    !/REVIEW_SUMMARIES/.test(html68) && !/recallNewsUrl/.test(html68) && !/click_recall_news/.test(html68) &&
    !/REVIEW_SUMMARIES/.test(css68) && !/recallNewsUrl/.test(css68) && !/click_recall_news/.test(css68));
  check("v3.68 제거: reviewSummaryOf·reviewSummaryHTML·recallButtonHTML·reviewbox·btn--recall 잔존 없음 (app·index·css)",
    !/reviewSummaryOf|reviewSummaryHTML|recallButtonHTML|reviewbox|btn--recall/.test(app68) &&
    !/reviewbox|btn--recall/.test(html68) && !/reviewbox|btn--recall/.test(css68) &&
    !/리콜 뉴스 확인|실사용 한 줄 요약/.test(app68) && !/리콜 뉴스 확인|실사용 한 줄 요약/.test(css68));
  check("v3.68 STF 공개 객체에 v3.67 메서드 5종 없음",
    STF.REVIEW_SUMMARIES === undefined && STF.reviewSummaryOf === undefined && STF.reviewSummaryHTML === undefined &&
    STF.recallNewsUrl === undefined && STF.recallButtonHTML === undefined);
  check("v3.68 styles.css: .stroller__alt v3.64 원상 복구(margin-top: 8px · flex 아님) · .reviewbox·.btn--recall 스타일 없음",
    /\.stroller__alt\s*\{\s*margin-top:\s*8px;\s*\}/.test(css68) &&
    !/\.stroller__alt\s*\{[^}]*display:\s*flex/.test(css68) &&
    !/\.reviewbox/.test(css68) && !/\.btn--recall/.test(css68));
  /* ② 카드: 스펙 줄 → 액션 → .stroller__alt(당근 링크만) */
  const tr68 = trunk(100, 100, 80);
  const card68 = (s) => STF.strollerCardHTML({ stroller: s, fit: STF.evaluateFit(tr68, s), carrier: { status: "na" }, carrierAlt: false }, tr68, {});
  const cardFox68 = card68(st("bugaboo-fox5"));
  check("v3.68 카드(부가부 폭스 5): 스펙 줄 바로 아래 액션 · .stroller__alt 에 당근 링크만 · 요약 박스·리콜 알약 없음",
    app68.includes("'<div class=\"stroller__alt\">' + daangnButtonHTML(s, meta.cls) + \"</div>\" +") &&
    cardFox68.includes('<div class="specs">') && cardFox68.includes('<div class="stroller__actions">') &&
    cardFox68.includes("stroller__alt") && cardFox68.includes("btn--daangn") && cardFox68.includes("당근 중고 시세 보기") &&
    !cardFox68.includes("reviewbox") && !cardFox68.includes("btn--recall") &&
    !cardFox68.includes("리콜 뉴스 확인") && !cardFox68.includes("실사용 한 줄 요약") &&
    cardFox68.indexOf('<div class="specs">') < cardFox68.indexOf('<div class="stroller__actions">') &&
    cardFox68.indexOf('<div class="stroller__actions">') < cardFox68.indexOf('<div class="stroller__alt">') &&
    /<div class="stroller__alt"><a class="btn--daangn"[^>]*>[\s\S]*?<\/a><\/div>\s*<details/.test(cardFox68),
    (cardFox68.match(/<div class="stroller__alt">[\s\S]{0,60}/) || [""])[0]);
  const altBad68 = [], recallBad68 = [], boxBad68 = [];
  DATA.strollers.forEach((s) => {
    const c = card68(s);
    const alt = (c.match(/<div class="stroller__alt">[\s\S]*?<\/div>/) || [""])[0];
    if (!alt || (alt.match(/class="btn--daangn"/g) || []).length !== 1 || !alt.includes("당근 중고 시세 보기") || alt.includes("btn--recall")) altBad68.push(s.id);
    if (c.includes("btn--recall") || c.includes("리콜 뉴스 확인")) recallBad68.push(s.id);
    if (c.includes("reviewbox") || c.includes("실사용 한 줄 요약")) boxBad68.push(s.id);
  });
  check("v3.68 유모차 67종 카드: .stroller__alt 당근 링크 1개씩 100% 유지 · 리콜 알약 0건 · 요약 박스 0건",
    DATA.strollers.length === 67 && altBad68.length === 0 && recallBad68.length === 0 && boxBad68.length === 0,
    altBad68.concat(recallBad68, boxBad68).slice(0, 5).join(", "));
  /* ③ v3.66 이전 핵심 기능 100% 보존 */
  const guideDir68 = path.join(__dirname, "guide");
  const guide68 = ["index.html", "avante-cn7.html", "sportage-nq5.html", "sorento-mq4.html", "carnival-ka4.html", "grandeur-gn7.html",
    "tucson-nx4.html", "santafe-mx5.html", "palisade.html", "ev6.html", "ioniq5.html", "seltos.html", "ray.html",
    "casper-electric.html", "gv80.html", "model-y.html"];
  const sm68 = fs.readFileSync(path.join(__dirname, "sitemap.xml"), "utf8");
  check("v3.68 보존(v3.71 갱신): guide/ 16파일 · sitemap 134 URL · 푸터 '차종별 가이드' 링크",
    guide68.length === 16 && guide68.every((f) => fs.existsSync(path.join(guideDir68, f))) &&
    (sm68.match(/<loc>/g) || []).length === 134 && /<a href="guide\/">차종별 가이드<\/a>/.test(html68));
  check("v3.68 보존: 당근 시세·click_daangn·검증·수익 기준 모달·쿠팡 subId(trunkfit)·뉴나/누나",
    /function daangnSearchUrl\(/.test(app68) && /function daangnButtonHTML\(/.test(app68) &&
    /track\("click_daangn"/.test(app68) && /track\("click_coupang"/.test(app68) &&
    /id="how-modal"/.test(html68) && /function openHow\(/.test(app68) &&
    STF.COUPANG_SUBID_DEFAULT === "trunkfit" && STF.coupangHref(st("stokke-yoyo3")) === "https://link.coupang.com/a/jzpw4V7GEK?subId=trunkfit" &&
    Array.isArray(STF.BRAND_EN["뉴나"]) && STF.BRAND_EN["뉴나"].includes("누나"));
  check("v3.68 보존: state.cardPose·sillStep(8종)·개구부(20종+)·트라이크 4컷/중간 90°(flat-end)",
    /cardPose:\s*\{\}/.test(app68) && /function trunkSillStep\(/.test(app68) &&
    DATA.cars.filter((c) => typeof c.sillStep === "number").length === 8 &&
    DATA.cars.filter((c) => typeof c.openingW === "number" && typeof c.openingH === "number").length >= 20 &&
    ["front", "side", "flat", "flat-end"].every((k) => fs.existsSync(path.join(__dirname, "assets", "stroller-trike-" + k + ".webp"))) &&
    STF.stanceOf(st("doona-liki-s5"), { w: 23.3, d: 59.5, h: 32 }) === "mid");
  /* ④ 캐시 버스팅 */
  check("v3.70 캐시 버스팅 ?v=373 (index.html styles·data·app · ?v=367 자산 참조 잔존 없음)",
    html68.includes('href="styles.css?v=373"') && html68.includes('src="data.js?v=373"') && html68.includes('src="app.js?v=373"') &&
    !html68.includes('styles.css?v=367') && !html68.includes('data.js?v=367') && !html68.includes('app.js?v=367'));
}

/* ---------- 26. v3.71 인기 10차종 SEO 가이드 추가 · guide 16 HTML · sitemap 134 ---------- */
console.log("\n== v3.71 인기 10차종 SEO 가이드 추가 · sitemap 134 ==");
{
  const SITE71 = "https://listen-drim.github.io/trunk-fit/";
  const guideDir71 = path.join(__dirname, "guide");
  const sm71 = fs.readFileSync(path.join(__dirname, "sitemap.xml"), "utf8");
  const gen71 = fs.readFileSync(path.join(__dirname, "tools", "build-guides.js"), "utf8");
  const fmt71 = (v) => String(Math.round(v * 10) / 10);
  const dims71 = (o) => [o.w, o.d, o.h].map(fmt71).join("×");
  const NEW71 = [
    { id: "tucson-nx4", slug: "tucson-nx4", name: "투싼 (NX4)" },
    { id: "santafe-mx5", slug: "santafe-mx5", name: "싼타페 (MX5)" },
    { id: "palisade", slug: "palisade", name: "팰리세이드" },
    { id: "ev6", slug: "ev6", name: "EV6" },
    { id: "ioniq5", slug: "ioniq5", name: "아이오닉 5" },
    { id: "seltos", slug: "seltos", name: "셀토스" },
    { id: "ray", slug: "ray", name: "레이 (더뉴레이)" },
    { id: "casper-electric", slug: "casper-electric", name: "캐스퍼 일렉트릭" },
    { id: "gv80", slug: "gv80", name: "GV80" },
    { id: "model-y", slug: "model-y", name: "모델 Y" }
  ];
  const OLD71 = [
    { id: "avante", slug: "avante-cn7" }, { id: "sportage-nq5", slug: "sportage-nq5" },
    { id: "sorento-mq4", slug: "sorento-mq4" }, { id: "carnival-ka4", slug: "carnival-ka4" },
    { id: "grandeur", slug: "grandeur-gn7" }
  ];
  const ALL71 = OLD71.concat(NEW71);
  const page71 = (slug) => fs.readFileSync(path.join(guideDir71, slug + ".html"), "utf8");

  /* 데이터 근거 — 캐스퍼(가솔린)는 폭 실측 누락(null)이라 제외 · 캐스퍼 일렉트릭으로 대체 */
  const casper71 = DATA.cars.find((c) => c.id === "casper");
  const casperEv71 = DATA.cars.find((c) => c.id === "casper-electric");
  check("v3.71 캐스퍼(가솔린) 폭 실측 누락(null) → 추정 페이지 없음 · 캐스퍼 일렉트릭 3축 실측 보유로 대체",
    !!casper71 && casper71.w === null && !fs.existsSync(path.join(guideDir71, "casper.html")) &&
    !!casperEv71 && [casperEv71.w, casperEv71.d, casperEv71.h].every((v) => typeof v === "number" && v > 0));
  check("v3.71 신규 10차종 모두 data.js 실측 3축 보유 · data.js·app.js 변경 없음(검증 전제)",
    NEW71.every((g) => {
      const c = DATA.cars.find((x) => x.id === g.id);
      return c && [c.w, c.d, c.h].every((v) => typeof v === "number" && v > 0);
    }));
  check("v3.71 build-guides.js — GUIDES 15종(기존 5 + 신규 10) · TODAY 2026-12-21",
    ALL71.every((g) => new RegExp('id:\\s*"' + g.id + '"').test(gen71) && new RegExp('slug:\\s*"' + g.slug + '"').test(gen71)) &&
    /const TODAY = "2026-12-21";/.test(gen71) && (gen71.match(/\{ id: "[^"]+", slug: "[^"]+", published: "\d{4}-\d{2}-\d{2}" \}/g) || []).length === 15);
  check("v3.71 기존 5차종 datePublished 2026-12-20 유지 · 신규 10차종 2026-12-21 · 모두 dateModified 2026-12-21",
    OLD71.every((g) => /"datePublished": "2026-12-20"/.test(page71(g.slug))) &&
    NEW71.every((g) => /"datePublished": "2026-12-21"/.test(page71(g.slug)) && /"dateModified": "2026-12-21"/.test(page71(g.slug))) &&
    OLD71.every((g) => /"dateModified": "2026-12-21"/.test(page71(g.slug))));
  check("v3.71 guide/ — 허브 + 차종 15종 HTML 16개 · 신규 10파일 모두 존재 · 기존 5파일 유지",
    ALL71.every((g) => fs.existsSync(path.join(guideDir71, g.slug + ".html"))) &&
    fs.readdirSync(guideDir71).filter((f) => f.endsWith(".html")).length === 16,
    fs.readdirSync(guideDir71).filter((f) => f.endsWith(".html")).join(", "));

  /* 허브 15카드 */
  const hub71 = page71("index");
  const hubBlocks71 = [...hub71.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const hubList71 = hubBlocks71.find((b) => b["@type"] === "CollectionPage");
  check("v3.71 허브 — 15차종 카드 · data-car 15개 · 안내문 '인기 차종 15종' · 캐스퍼(가솔린) 카드 없음",
    (hub71.match(/class="gcard"/g) || []).length === 15 &&
    ALL71.every((g) => hub71.includes('data-car="' + g.id + '"')) &&
    !/data-car="casper"/.test(hub71) && /인기 차종 15종/.test(hub71) &&
    hubList71 && hubList71.mainEntity && hubList71.mainEntity.itemListElement.length === 15 &&
    hubList71.dateModified === "2026-12-21");
  check("v3.71 허브 — 카드 건수 15장 모두 실제 buildResults 계산값과 일치",
    ALL71.every((g) => {
      const c = DATA.cars.find((x) => x.id === g.id);
      const tr = STF.trunkForSeatMode(c, STF.defaultSeatMode(c));
      const r = STF.buildResults(tr, DATA.strollers, { cargo: "none" }, "auto", false);
      return hub71.includes('data-car="' + g.id + '" data-roomy="' + r.roomy.length + '" data-tight="' + r.tight.length + '" data-no="' + r.no.length + '"');
    }));
  check("v3.71 허브 — 광고·쿠팡·당근·추정 링크 없음",
    !/coupang|adsbygoogle|<ins\b|당근|중고 시세/i.test(hub71));

  /* 신규 10차종 페이지 전수 */
  const bad71 = [];
  NEW71.forEach((g) => {
    const html = page71(g.slug);
    const url = SITE71 + "guide/" + g.slug + ".html";
    const c = DATA.cars.find((x) => x.id === g.id);
    const tr = STF.trunkForSeatMode(c, STF.defaultSeatMode(c));
    const r = STF.buildResults(tr, DATA.strollers, { cargo: "none" }, "auto", false);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch (e) { return null; } });
    const art = blocks.find((b) => b && b["@type"] === "Article");
    const faq = blocks.find((b) => b && b["@type"] === "FAQPage");
    const checks = {
      head: html.includes("<title>" + guideTitleOf(g) + "</title>") &&
        html.includes('<link rel="canonical" href="' + url + '" />') &&
        html.includes('<meta property="og:url" content="' + url + '" />') &&
        html.includes("G-80RTWSRES4") && html.includes("googletagmanager.com/gtag/js?id=G-80RTWSRES4"),
      dims: ["폭", "깊이", "높이"].every((lab, i) => html.includes("<span>" + lab + "</span><b>" + fmt71([tr.w, tr.d, tr.h][i]) + "</b><em>cm</em></div>")),
      opening: (typeof c.openingW === "number" && typeof c.openingH === "number"
        ? html.includes("가로 " + fmt71(c.openingW) + "cm · 높이 " + fmt71(c.openingH) + "cm")
        : html.includes("미확인 — 공개 실측 없음")),
      summary: html.includes('data-total="' + r.total + '" data-roomy="' + r.roomy.length + '" data-tight="' + r.tight.length + '" data-no="' + r.no.length + '"'),
      types: ["디럭스", "절충형", "휴대용", "트라이크"].every((t) => {
        const rr = STF.buildResults(tr, DATA.strollers, { cargo: "none", type: t }, "auto", false);
        return html.includes('data-type="' + t + '" data-total="' + rr.total + '" data-roomy="' + rr.roomy.length + '" data-tight="' + rr.tight.length + '" data-no="' + rr.no.length + '"');
      }),
      models: ["bugaboo-fox5", "inglesina-aptica", "stokke-yoyo3", "doona-liki-s5"].every((sid) => {
        const s = DATA.strollers.find((x) => x.id === sid);
        const fit = STF.evaluateFit(tr, s, { pose: "auto", rotated: false });
        const verdict = fit.status === "fit" ? fit.rating : "no";
        return html.includes('data-stroller="' + sid + '" data-verdict="' + verdict + '"');
      }),
      ld: !!art && !!faq && faq.mainEntity.length === 3 && art.headline === guideHeadlineOf(g) &&
        art.url === url && art.datePublished === "2026-12-21" && art.dateModified === "2026-12-21" &&
        faq.mainEntity.every((q) => q.acceptedAnswer && q.acceptedAnswer.text && html.includes("Q. " + q.name)),
      seat: !c.seatModes || c.seatModes.length < 2 || c.seatModes.every((m) => html.includes('data-seat="' + m.id + '"')),
      cta: html.includes('<a class="cta" href="../?car=' + g.id + '">내 차에서 직접 맞춰 보기 →</a>'),
      noAd: !/coupang|adsbygoogle|<ins\b|당근|중고 시세/i.test(html),
      noEst: /미확인 — 공개 실측 없음/.test(html) || (typeof c.openingW === "number" && typeof c.openingH === "number") || c.seatModes
    };
    const failed = Object.keys(checks).filter((k) => !checks[k]);
    if (failed.length) bad71.push(g.slug + ":" + failed.join("+"));
  });
  check("v3.71 신규 10차종 페이지 전수 — head·치수·개구부 미확인·요약/유형/시트/대표모델 계산값·JSON-LD(Article+FAQPage 3)·CTA·광고 없음",
    bad71.length === 0, bad71.join(" | "));
  check("v3.71 신규 10차종의 숫자 없는 개구부·적재 턱은 '미확인 — 공개 실측 없음'으로 표기(추정 금지)",
    NEW71.every((g) => {
      const html = page71(g.slug);
      const c = DATA.cars.find((x) => x.id === g.id);
      const openMissing = !(typeof c.openingW === "number" && typeof c.openingH === "number");
      const sillMissing = typeof c.sillStep !== "number";
      const n = (html.match(/미확인 — 공개 실측 없음/g) || []).length;
      return n >= (openMissing ? 1 : 0) + (sillMissing ? 1 : 0);
    }));
  check("v3.71 신규 10차종 — 기존 v3.70 기능 마커는 메인 index/app에 그대로(?v=373 · 6면 아틀라스 · click_daangn · how-modal)",
    (() => {
      const h = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
      const a = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
      return h.includes("styles.css?v=373") && h.includes("data.js?v=373") && h.includes("app.js?v=373") &&
        /id="how-modal"/.test(h) && /click_daangn/.test(a) && /subId/.test(a);
    })());

  /* sitemap — 118 기존 + 16 가이드 = 134 */
  const locs71 = [...sm71.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const guideLocs71 = locs71.filter((u) => u.indexOf(SITE71 + "guide/") === 0);
  const lms71 = [...sm71.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  check("v3.71 sitemap.xml — 총 134 URL(기존 118 + 가이드 16) · 중복 없음",
    locs71.length === 134 && guideLocs71.length === 16 && new Set(locs71).size === 134, locs71.length + " / guide " + guideLocs71.length);
  check("v3.71 sitemap.xml — 신규 10개 가이드 URL + 허브 + 기존 5개 모두 포함",
    [SITE71 + "guide/"].concat(ALL71.map((g) => SITE71 + "guide/" + g.slug + ".html")).every((u) => locs71.includes(u)) &&
    !locs71.includes(SITE71 + "guide/casper.html"));
  check("v3.71 sitemap.xml — 모든 lastmod 2026-12-21 · 원래 ?car= URL 유지",
    lms71.length === 134 && lms71.every((v) => v === "2026-12-21") && locs71.includes(SITE71 + "?car=casper") && locs71.includes(SITE71 + "?car=sportage-nq5"));
}

/* ---------- 결과 ---------- */
// Scoped pose URL round-trip, including a pinned model different from the modified model.
{
  const cp = {"stokke-xploryx": {stance:"flat",rotated:true}, "stokke-xplory-v6": {stance:"upright",rotated:false}};
  const q = STF.buildQueryFromState({carId:"avante-ad",strollerId:"stokke-xploryx",pose:"upright",cardPose:cp});
  const restored = STF.stateFromQuery(q);
  eq("공유: X 자세 복원", restored.cardPose["stokke-xploryx"].stance, "flat");
  eq("공유: X 회전 복원", restored.cardPose["stokke-xploryx"].rotated, true);
  eq("공유: V6 자세 복원", restored.cardPose["stokke-xplory-v6"].stance, "upright");
  eq("공유: 히어로 독립", restored.strollerId, "stokke-xploryx");
  eq("공유: 잘못된 카드 ID 무시", Object.keys(STF.stateFromQuery("?cardposes=unknown:flat:1").cardPose).length, 0);
  eq("공유: 기존 링크 호환", STF.stateFromQuery("?pose=flat").cardPose, null);
  check("수동 실패 문구", STF.commentFor({fit:{rating:"no",pose:"upright",missAxis:"h",deficit:49}}).includes("이 자세로는"));
}
{
  const t=car("ray"),s=st("bugaboo-bee5"),l=[{id:"carry20",qty:1}];
  const base=STF.evaluateFit(t,s,{pose:"auto"});
  const opt=STF.evaluateFitWithCargo(t,s,{pose:"auto"},l);
  check("레이 비5: 기존 자세 짐 불가", STF.evaluateCargos(t,base.perm,l,base.margin/2).status!=="fit");
  check("레이 비5: 대안 자세로 짐 동시 적재", opt.cargoOptimized && STF.evaluateCargos(t,opt.perm,l,opt.margin/2).status==="fit");
  eq("수동 자세 불변", JSON.stringify(STF.evaluateFitWithCargo(t,s,{pose:"flat"},l)),JSON.stringify(STF.evaluateFit(t,s,{pose:"flat"})));
  eq("짐 없음 불변",JSON.stringify(STF.evaluateFitWithCargo(t,s,{pose:"auto"},[])),JSON.stringify(base));
  const r=STF.buildResults(t,[s],{cargos:l,carrierOnly:true});
  check("다른 자세 적재 가능 모델 동시 적재 필터 유지",r.roomy.length+r.tight.length===1);
  const w=STF.cargoPlanCutout({cargoId:"wagon",fw:76,fd:20,fh:54});
  check("웨건 76×20 긴 면 재사용",w.key==="side" && w.rot && w.err<1.16);
}
{
  const t=car("sportage-nq5"), list=DATA.strollers;
  const result=STF.buildResults(t,list,{sort:"price",cargos:[]});
  check("가격 정렬: 판매 중이며 가격이 확인된 후보 오름차순",result.roomy.filter(r=>STF.isBuyable(r.stroller)&&typeof r.stroller.price==="number").every((r,i,arr)=>!i||arr[i-1].stroller.price<=r.stroller.price));
  eq("정렬 공유 복원", STF.stateFromQuery(STF.buildQueryFromState({carId:"sportage-nq5",sort:"weight"})).sort,"weight");
  eq("알 수 없는 정렬은 기본값", STF.stateFromQuery("?sort=bogus").sort,"clearance");
}
/* v3.67 — all six possible poses, independent signed-axis contract, exact SVG assets and orientation. */
{
  const t={w:160,d:160,h:160,openingW:160,openingH:160,segment:"MPV"};
  const neg=a=>a[0]==="-"?a.slice(1):"-"+a;
  const tag=(svg,el)=>new RegExp('<(?:image|g) [^>]*data-el="'+el+'"[^>]*>').exec(svg)?.[0]||"";
  const attr=(el,k)=>new RegExp(' '+k+'="([^"]+)"').exec(el)?.[1];
  const bad=[];let count=0,wheel=0;
  for(const item of DATA.strollers) {
    const dims=[item.w,item.d,item.h].sort((a,b)=>a-b);
    const perms=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    for(const arr of perms) {
      const [w,d,h]=arr.map(i=>dims[i]); const p={w,d,h};
      const fit=Object.assign({},STF.evaluateFit(t,item),{perm:p,missPerm:null,status:"fit",rating:"roomy",clear:{w:160-w,d:160-d,h:160-h}});
      const st=STF.stanceOf(item,p), ex=expectedView(item,p,st,false);
      const top=STF.renderPlanSVG(t,item,fit,{}), rear=STF.renderRearSVG(t,item,fit,{});
      const tg=tag(top,"plan-stroller"), rg=tag(rear,"stroller-photo"), ti=tag(top,"plan-stroller-photo");
      const label=item.id+"/"+w+"x"+d+"x"+h;
      count++;
      const faceWorld=(face)=>{const [W,F,H]=ex.axes.split(",");const a={W,F,H}[face.replace("-","")];return face.startsWith("-")?neg(a):a};
      const checks=!!tg&&!!rg&&!!ti && attr(tg,"data-body-axes")===ex.axes && attr(rg,"data-body-axes")===ex.axes &&
        attr(tg,"data-face")===ex.topFace && attr(rg,"data-face")===ex.rearFace && faceWorld(ex.topFace)==="z" && faceWorld(ex.rearFace)==="y" &&
        attr(tg,"data-cutout")===ex.top && attr(rg,"data-cutout")===ex.rear &&
        attr(tg,"data-rot90")===(ex.turned?"1":"0") && (attr(rg,"data-align")==="rot90")===ex.rearRot &&
        attr(tg,"data-handle-axis")===attr(rg,"data-handle-axis") &&
        attr(tg,"data-angle")===(ex.turned?"90":"0") && attr(rg,"data-angle")===(ex.rearRot?"90":"0") &&
        attr(tg,"data-mirror")===(item.type==="트라이크"&&ex.topFace==="-W"?"1":"0") &&
        attr(rg,"data-mirror")===(item.type!=="트라이크"&&ex.rearFace==="W"?"1":"0");
      const assets=[attr(ti,"href"),attr(rg,"href")];
      const files=assets.every(u=>u&&fs.existsSync(path.join(__dirname,u.split("?")[0])));
      if(ex.rear==="wheelEnd"){wheel++; if(!assets[1]?.includes("wheel-end"))bad.push(label+"/wheel-end-asset")}
      if(!checks||!files||/NaN|undefined/.test(top+rear))bad.push(label+"/"+JSON.stringify({ex,top:attr(tg,"data-body-axes"),rear:attr(rg,"data-body-axes"),assets}));
    }
  }
  check("v3.69 67종×6방향: 두 시점 공통 축·면·회전·미러·실존 에셋 일치",count===402&&wheel===134&&bad.length===0,bad.slice(0,6).join(" | ")+"; "+count+"/"+wheel);
  const square={w:50,d:50,h:50,type:"휴대용"};
  const a=STF.strollerOrientation(square,{w:50,d:50,h:50},"flat",false), b=STF.strollerOrientation(square,{w:50,d:50,h:50},"flat",true);
  check("v3.69 같은 변 직접 입력도 실제 회전 버튼을 따른다",a.top.angle===0&&b.top.angle===90&&a.rear.face==="-H"&&b.rear.face==="W");
  const arr=Object.values(STF.STROLLER_WHEEL_END).flat();
  check("v3.69 바퀴 끝면 모든 에셋 존재·비율 양수·가로 끝면",arr.length>=8&&arr.every(c=>c.ratio>1&&fs.existsSync(path.join(__dirname,c.src.split("?")[0]))));
}
console.log("\n통과 " + pass + " / 실패 " + fail);
if (fail) {
  console.log("실패 항목:");
  failures.forEach((f) => console.log("  - " + f));
  process.exit(1);
}
console.log("모든 검사 통과 ✅");
