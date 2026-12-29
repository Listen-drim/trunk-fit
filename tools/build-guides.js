#!/usr/bin/env node
/**
 * v3.71 — 트렁크핏 인기 15차종 SEO 가이드 페이지 생성기 (재실행 가능)
 *
 * 사용: node tools/build-guides.js
 * 입력: data.js (차종·유모차 실측 데이터) + app.js (실제 판정 함수 buildResults / evaluateFit / stanceOf)
 * 출력:
 *   guide/index.html                 — 차종별 가이드 허브 (15개 카드)
 *   guide/{slug}.html × 15           — 차종별 유모차 적재 가이드
 *   sitemap.xml                      — 가이드 16 URL 추가 · lastmod 2026-12-21 (기존 118 + 16 = 134)
 *
 * 절대 규칙: 모든 치수·판정·건수는 data.js + app.js 의 실제 판정 함수로 계산한 값만 씁니다.
 *            개구부(openingW/openingH)·적재 턱(sillStep)이 null 이면 '미확인 — 공개 실측 없음'으로 표기하고
 *            추정값을 넣지 않습니다.
 */
const fs = require("fs");
const path = require("path");
const DATA = require("../data.js");
const STF = require("../app.js");

const ROOT = path.resolve(__dirname, "..");
const GUIDE_DIR = path.join(ROOT, "guide");
const SITE = "https://listen-drim.github.io/trunk-fit/";
const SITE_NAME = "트렁크핏";
const TODAY = "2026-12-21";
const OG_IMAGE = SITE + "og-image.png?v=356";
const GA_ID = "G-80RTWSRES4";

/* 대상 15차종 — data.js 의 정확한 차종 id 와 URL 슬러그
 * v3.66 인기 5차종 유지 + v3.71 인기 10차종 추가.
 * 캐스퍼(가솔린, id casper)는 data.js 에서 폭(w) 실측이 누락(null)이라 추정하지 않고 제외하고,
 * 실측 3축이 모두 있는 캐스퍼 일렉트릭(id casper-electric)으로 대체했습니다. */
const GUIDES = [
  { id: "avante", slug: "avante-cn7", published: "2026-12-20" },
  { id: "sportage-nq5", slug: "sportage-nq5", published: "2026-12-20" },
  { id: "sorento-mq4", slug: "sorento-mq4", published: "2026-12-20" },
  { id: "carnival-ka4", slug: "carnival-ka4", published: "2026-12-20" },
  { id: "grandeur", slug: "grandeur-gn7", published: "2026-12-20" },
  { id: "tucson-nx4", slug: "tucson-nx4", published: "2026-12-21" },
  { id: "santafe-mx5", slug: "santafe-mx5", published: "2026-12-21" },
  { id: "palisade", slug: "palisade", published: "2026-12-21" },
  { id: "ev6", slug: "ev6", published: "2026-12-21" },
  { id: "ioniq5", slug: "ioniq5", published: "2026-12-21" },
  { id: "seltos", slug: "seltos", published: "2026-12-21" },
  { id: "ray", slug: "ray", published: "2026-12-21" },
  { id: "casper-electric", slug: "casper-electric", published: "2026-12-21" },
  { id: "gv80", slug: "gv80", published: "2026-12-21" },
  { id: "model-y", slug: "model-y", published: "2026-12-21" }
];

/* 유형별 표 — 짧은 정의에 적힌 4유형 (쌍둥이 5종은 표 아래 별도 한 줄) */
const TYPES = ["디럭스", "절충형", "휴대용", "트라이크"];
const TWIN_TYPE = "쌍둥이";

/* 대표 인기 모델 4종 — 유형별 대표 1종씩 (모든 수치는 data.js 공식 제원) */
const REP_MODELS = ["bugaboo-fox5", "inglesina-aptica", "stokke-yoyo3", "doona-liki-s5"];

/* v3.73 — GSC 노출 상위 4차종 + 신규 검색어 대응 2차종 title·description 튜닝(2026-12-29).
 * 수치는 모두 각 페이지 본문(data.js 실측 + 판정 계산값)에 이미 있는 값만 사용한다. */
const META_OVERRIDES = {
  "tucson-nx4": {
    title: "투싼 NX4 트렁크 실측 103×95×74cm · 유모차 적재 결과",
    description: "투싼 NX4 트렁크 실측 103×95×74cm(개구부 104×66cm). 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 여유 64종·빠듯 1종·불가 2종, 세우기 자세로는 여유 37종, 부가부 폭스 5 최소 여유 +13cm."
  },
  "sportage-nq5": {
    title: "스포티지 NQ5 트렁크 실측 103×100×78cm · 유모차 적재 결과",
    description: "스포티지 NQ5 트렁크 실측 103×100×78cm(637L). 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 여유 64종·빠듯 1종·불가 2종, 세우기 자세로는 여유 43종, 부가부 폭스 5 최소 여유 +13cm."
  },
  "ioniq5": {
    title: "아이오닉 5 트렁크 실측 100×97.3×73.8cm · 유모차 적재 결과",
    description: "아이오닉 5 트렁크 실측 100×97.3×73.8cm. 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 여유 63종·빠듯 2종·불가 2종, 세우기 자세로는 여유 34종, 부가부 폭스 5 최소 여유 +10cm."
  },
  "ev6": {
    title: "기아 EV6 트렁크 실측 102×95×68cm · 유모차 적재 결과",
    description: "기아 EV6 트렁크 실측 102×95×68cm(490L). 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 여유 63종·빠듯 2종·불가 2종, 세우기 자세로는 여유 30종, 부가부 폭스 5 최소 여유 +12cm."
  },
  "carnival-ka4": {
    title: "4세대 카니발(KA4) 7인승 트렁크 실측 127×115×108cm · 유모차 적재",
    description: "4세대 카니발(KA4) 7인승 3열 폴딩 트렁크 실측 127×115×108cm. 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 9인승 세움 127×67×108cm도 67종 모두 여유, 불가 0종."
  },
  "casper-electric": {
    title: "캐스퍼 일렉트릭 트렁크 실측 88×61.5×92cm · 유모차 적재",
    description: "캐스퍼 일렉트릭(전기) 트렁크 실측 88×61.5×92cm·280L. 위에서 보기·뒤에서 보기 도면으로 유모차 67종 적재 여부를 확인하세요. 여유 55종·빠듯 6종·불가 6종."
  }
};

const STANCE_KO = { flat: "눕히기", upright: "세우기", mid: "중간 높이" };
const AXIS_KO = { w: "폭", d: "깊이", h: "높이" };

/* ---------- 유틸 ---------- */
function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escAttr(s) { return escHtml(s); }
function jsonSafe(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, "\\u003c");
}
function fmtCm(v) {
  if (typeof v !== "number" || !isFinite(v)) return null;
  return (Math.round(v * 10) / 10).toString();
}
function dims3(o) {
  return [o.w, o.d, o.h].map(fmtCm).join("×");
}
function modelName(s) { return s.brand + " " + s.model; }

/* ---------- 판정 계산 (app.js 실제 함수) ---------- */
function counts(trunk, extra, pose) {
  const filters = Object.assign({ cargo: "none" }, extra || {});
  const res = STF.buildResults(trunk, DATA.strollers, filters, pose || "auto", false);
  return {
    roomy: res.roomy.length, tight: res.tight.length, no: res.no.length,
    unknown: res.unknown.length, total: res.total, res: res
  };
}

function buildGuide(meta) {
  const car = DATA.cars.find((c) => c.id === meta.id);
  if (!car) throw new Error("data.js 에 차종 id 없음: " + meta.id);
  if (![car.w, car.d, car.h].every((v) => typeof v === "number" && isFinite(v) && v > 0)) {
    throw new Error("차종 치수 미확인 — 가이드 생성 불가: " + meta.id);
  }

  const defMode = STF.defaultSeatMode(car);
  const trunk = STF.trunkForSeatMode(car, defMode);
  const all = counts(trunk, {}, "auto");
  const types = TYPES.map((t) => Object.assign({ type: t }, counts(trunk, { type: t }, "auto")));
  const twins = counts(trunk, { type: TWIN_TYPE }, "auto");
  const upright = counts(trunk, {}, "upright");
  const flat = counts(trunk, {}, "flat");

  const carrierRes = STF.buildResults(trunk, DATA.strollers, { cargo: "carry20", carrierOnly: true }, "auto", false);
  const co = {
    roomy: carrierRes.roomy.length,
    tight: carrierRes.tight.length,
    blocked: carrierRes.carrierBlocked,
    fit: carrierRes.roomy.length + carrierRes.tight.length
  };

  const modes = STF.seatModesOf(car).map((m) => {
    const tr = STF.trunkForSeatMode(car, m);
    return { id: m.id, label: m.label, w: m.w, d: m.d, h: m.h, note: m.note || "", counts: counts(tr, {}, "auto") };
  });

  const models = REP_MODELS.map((sid) => {
    const s = DATA.strollers.find((x) => x.id === sid);
    if (!s) throw new Error("data.js 에 유모차 id 없음: " + sid);
    const fit = STF.evaluateFit(trunk, s, { pose: "auto", rotated: false });
    return { s: s, fit: fit, stance: fit.perm ? STF.stanceOf(s, fit.perm) : null };
  });

  const d = {
    id: car.id, slug: meta.slug, published: meta.published || TODAY, car: car, trunk: trunk, defMode: defMode,
    all: all, types: types, twins: twins, upright: upright, flat: flat, co: co, modes: modes, models: models
  };
  d.faqs = buildFaqs(d);
  return d;
}

/* ---------- FAQ 3문항 — 전부 실제 계산 결과에 근거 ---------- */
function buildFaqs(d) {
  const car = d.car, all = d.all, co = d.co;
  const typeRow = d.types.find((t) => t.type === "디럭스");
  const faqs = [];

  /* 1. 디럭스 유모차 들어가나요? */
  {
    let a = "디럭스 유모차 " + typeRow.total + "종을 트렁크 " + dims3(d.trunk) + "cm 기준으로 판정하면 " +
      "여유 " + typeRow.roomy + "종 · 빠듯 " + typeRow.tight + "종 · 불가 " + typeRow.no + "종입니다.";
    if (typeRow.tight > 0) {
      const names = typeRow.res.tight.map((r) => modelName(r.stroller)).join(", ");
      a += " 빠듯으로 나온 모델은 " + names + "입니다.";
    }
    if (typeRow.no > 0) {
      const names = typeRow.res.no.map((r) => modelName(r.stroller) +
        (r.fit.deficit != null ? "(" + (AXIS_KO[r.fit.missAxis] || r.fit.missAxis) + " " + fmtCm(r.fit.deficit) + "cm 부족)" : "")).join(", ");
      a += " 불가로 나온 모델은 " + names + "입니다.";
    } else {
      a += " 불가로 나오는 모델은 없습니다.";
    }
    a += " 판정에는 유형별 실사용 여유(디럭스 +" + STF.REAL_BUFFER_CM["디럭스"] + "cm)를 반영했습니다.";
    faqs.push({ q: car.name + "에 디럭스 유모차가 들어가나요?", a: a });
  }

  /* 2. 기내 캐리어랑 같이 실리나요? */
  {
    const c = STF.CARRIER;
    let a = "20인치 기내 캐리어(" + c.w + "×" + c.d + "×" + c.h + "cm)를 유모차와 함께 실었을 때, " +
      "유모차 " + d.all.total + "종 중 " + co.fit + "종이 적재 가능(여유 " + co.roomy + "종 · 빠듯 " + co.tight + "종)입니다.";
    if (co.blocked > 0) {
      a += " 유모차만은 들어가지만 캐리어 자리 때문에 함께 싣지 못하는 모델이 " + co.blocked + "종 있습니다.";
    } else {
      a += " 유모차가 들어가는 모델은 캐리어를 함께 넣어도 막히는 경우가 없었습니다.";
    }
    if (all.no > 0) a += " 유모차 자체가 들어가지 않는 " + all.no + "종은 계산에서 제외했습니다.";
    faqs.push({ q: "기내 캐리어(20인치)랑 같이 실리나요?", a: a });
  }

  /* 3. 차종별 — 세단 입구 · SUV 세우기 · 3열 시트 상태 */
  {
    const isSedan = /세단/.test(car.segment || "");
    if (d.modes.length >= 2) {
      const m = d.modes[1];
      const last = d.modes[d.modes.length - 1];
      const baseC = d.all;
      const q = car.name + " " + m.label + " 상태에서 유모차가 들어가나요?";
      let a = m.label + "(" + dims3(m) + "cm) 기준으로 유모차 " + all.total + "종 중 여유 " + m.counts.roomy + "종 · 빠듯 " +
        m.counts.tight + "종 · 불가 " + m.counts.no + "종입니다.";
      a += " 기본인 " + (d.defMode ? d.defMode.label : "기본") + "(" + fmtCm(d.trunk.d) + "cm 깊이)은 여유 " +
        baseC.roomy + "종 · 빠듯 " + baseC.tight + "종 · 불가 " + baseC.no + "종";
      if (last.id !== m.id && last.id !== (d.defMode && d.defMode.id)) {
        a += ", " + last.label + "(" + fmtCm(last.d) + "cm 깊이)은 여유 " + last.counts.roomy + "종 · 빠듯 " +
          last.counts.tight + "종 · 불가 " + last.counts.no + "종";
      }
      a += "입니다.";
      faqs.push({ q: q, a: a });
    } else if (isSedan) {
      const q = car.name + " 같은 세단은 트렁크 입구(개구부) 높이를 봐야 하나요?";
      let a;
      if (typeof car.openingW === "number" && typeof car.openingH === "number") {
        a = "공개 실측 개구부는 가로 " + fmtCm(car.openingW) + "cm · 높이 " + fmtCm(car.openingH) + "cm입니다. ";
      } else {
        a = "이 차종은 개구부(입구) 폭·높이의 공개 실측 수치가 확인되지 않아 판정에는 반영하지 않았습니다. ";
      }
      a += "트렁크 높이 " + fmtCm(d.trunk.h) + "cm 기준으로는 유모차 " + all.total + "종 중 여유 " + all.roomy +
        "종 · 빠듯 " + all.tight + "종 · 불가 " + all.no + "종이 들어갑니다. 실제로는 문을 통해 통과해야 하므로 접은 유모차의 가장 작은 단면이 입구보다 작은지 확인하세요. " +
        "높이를 가장 긴 변으로 세우는 '세우기' 자세로 고정하면 여유 " + d.upright.roomy + "종 · 빠듯 " +
        d.upright.tight + "종 · 불가 " + d.upright.no + "종으로 줄어듭니다.";
      faqs.push({ q: q, a: a });
    } else {
      const q = car.name + " 트렁크 높이 " + fmtCm(d.trunk.h) + "cm, 유모차를 세워 넣기(세우기)도 되나요?";
      const a = "자동(최적) 자세 기준으로는 유모차 " + all.total + "종 중 여유 " + all.roomy + "종 · 빠듯 " +
        all.tight + "종 · 불가 " + all.no + "종입니다. 높이를 가장 긴 변으로 두는 세우기 자세로 고정하면 여유 " +
        d.upright.roomy + "종 · 빠듯 " + d.upright.tight + "종 · 불가 " + d.upright.no + "종으로 줄어듭니다. " +
        "눕히기 자세는 여유 " + d.flat.roomy + "종 · 빠듯 " + d.flat.tight + "종 · 불가 " + d.flat.no + "종입니다.";
      faqs.push({ q: q, a: a });
    }
  }
  return faqs;
}

/* ---------- 공통 조각 ---------- */
function ga4Snippet() {
  return `  <!-- Google tag (gtag.js) — GA4. 미니앱(pickle://)·file:// 에서는 외부 스크립트가 막히므로 http(s)에서만 붙입니다. -->
  <script>
    (function () {
      if (!/^https?:$/.test(location.protocol)) return;
      window.dataLayer = window.dataLayer || [];
      function gtag() { window.dataLayer.push(arguments); }
      window.gtag = gtag;
      gtag('js', new Date());
      gtag('config', '${GA_ID}');
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=${GA_ID}';
      document.head.appendChild(s);
    })();
  </script>`;
}

function guideCss() {
  return `:root{color-scheme:light;--bg:#f4f6f8;--surface:#fff;--ink:#191f28;--ink2:#333d4b;--muted:#6b7684;--line:#e5e8eb;--teal:#0f766e;--teal-soft:#e8f4f1;--ok:#046c4e;--ok-bg:#e6f5ef;--warn:#8a4b06;--warn-bg:#fff3e3;--ng:#b42342;--ng-bg:#fdedf1;--font:"Pretendard","Pretendard Variable",-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);line-height:1.55;word-break:keep-all}
a{color:var(--teal)}
.topbar{background:var(--surface);border-bottom:1px solid var(--line)}
.topbar__in{max-width:720px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:7px;font-weight:800;letter-spacing:-.03em;color:var(--ink);text-decoration:none;font-size:16px}
.brand small{font-size:11.5px;font-weight:600;color:var(--muted);letter-spacing:0}
.topnav{font-size:12.5px;font-weight:600;color:var(--muted);text-decoration:none}
.wrap{max-width:720px;margin:0 auto;padding:16px 16px 40px}
.crumb{font-size:12px;color:var(--muted);margin:2px 0 10px}
.crumb a{color:var(--muted);text-decoration:none}
h1{font-size:24px;line-height:1.3;letter-spacing:-.03em;margin:0 0 8px}
.lead{font-size:14.5px;color:var(--ink2);margin:0 0 14px}
.lead b{color:var(--ink)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:16px;margin:0 0 12px;box-shadow:0 1px 2px rgba(25,31,40,.03)}
.card h2{font-size:16px;letter-spacing:-.02em;margin:0 0 10px}
.card__note{font-size:12px;color:var(--muted);margin:8px 0 0}
.note-src{font-size:12px;color:var(--muted);margin:10px 0 0;padding-top:10px;border-top:1px solid var(--line)}
.dims{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 10px}
.dim{background:var(--bg);border-radius:12px;padding:10px 8px;text-align:center}
.dim span{display:block;font-size:11.5px;color:var(--muted);margin-bottom:2px}
.dim b{font-size:22px;letter-spacing:-.02em;line-height:1.1}
.dim em{font-style:normal;font-size:12px;color:var(--muted);margin-left:2px}
.specs{display:grid;gap:4px;margin:0;font-size:13px}
.specs div{display:flex;justify-content:space-between;gap:10px;border-top:1px solid var(--line);padding-top:5px}
.specs dt{color:var(--muted);flex:none}
.specs dd{margin:0;text-align:right;font-weight:600}
.specs dd.muted-val{color:var(--muted);font-weight:500}
.t{width:100%;border-collapse:collapse;font-size:13px}
.t th,.t td{padding:7px 4px;text-align:right;border-bottom:1px solid var(--line)}
.t thead th{font-size:11.5px;color:var(--muted);font-weight:600}
.t th:first-child,.t td:first-child{text-align:left}
.t tbody th{font-weight:700}
.t tr:last-child th,.t tr:last-child td{border-bottom:0}
.t .lbl small{display:block;font-size:11px;font-weight:500;color:var(--muted)}
.ok{color:var(--ok);font-weight:700}
.warn{color:var(--warn);font-weight:700}
.ng{color:var(--ng);font-weight:700}
.pill{display:inline-block;font-size:11.5px;font-weight:700;border-radius:999px;padding:2px 8px;line-height:1.5;white-space:nowrap}
.pill--ok{background:var(--ok-bg);color:var(--ok)}
.pill--warn{background:var(--warn-bg);color:var(--warn)}
.pill--ng{background:var(--ng-bg);color:var(--ng)}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.modes-note{font-size:12px;color:var(--muted);margin:8px 0 0;padding-left:16px}
.modes-note li{margin:2px 0}
.models{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.model{border:1px solid var(--line);border-radius:14px;padding:12px}
.model__top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.model__top b{font-size:14.5px;letter-spacing:-.02em}
.model__meta{font-size:12.5px;color:var(--muted);margin:4px 0 6px}
.model__pose{font-size:12.5px;color:var(--ink2);background:var(--bg);border-radius:10px;padding:6px 9px}
.qa{padding:12px 0;border-top:1px solid var(--line)}
.qa:first-of-type{border-top:0;padding-top:2px}
.qa h3{font-size:14px;margin:0 0 5px;letter-spacing:-.02em}
.qa p{font-size:13px;color:var(--ink2);margin:0}
.cta{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:54px;margin:14px 0 4px;border-radius:16px;background:linear-gradient(135deg,#0f766e,#0b4f4a);color:#fff;font-weight:800;font-size:16px;text-decoration:none;letter-spacing:-.02em;box-shadow:0 8px 18px -10px rgba(15,118,110,.7)}
.subcta{display:block;text-align:center;font-size:13px;color:var(--muted);text-decoration:none;padding:8px 0}
.foot{font-size:11.5px;color:var(--muted);margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
.foot p{margin:0 0 6px}
.foot a{color:var(--muted)}
.gcards{display:grid;gap:10px}
.gcard{display:block;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:14px 16px;text-decoration:none;color:var(--ink);box-shadow:0 1px 2px rgba(25,31,40,.03)}
.gcard__head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.gcard__head b{font-size:16px;letter-spacing:-.02em}
.gcard__head span{font-size:12px;color:var(--muted)}
.gcard__dims{font-size:12.5px;color:var(--muted);margin:3px 0 8px}
.gcard__more{display:block;text-align:right;font-size:12.5px;font-weight:700;color:var(--teal);margin-top:8px}`;
}

function pageHead(opts) {
  const title = escHtml(opts.title);
  const desc = escAttr(opts.description);
  const url = escAttr(opts.canonical);
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <meta name="theme-color" content="#FFFFFF" />
  <link rel="canonical" href="${url}" />
  <link rel="icon" href="../favicon.ico?v=366" sizes="any" />
  <link rel="icon" type="image/png" sizes="48x48" href="../favicon-48x48.png?v=366" />
  <link rel="apple-touch-icon" sizes="180x180" href="../apple-touch-icon.png?v=366" />
  <meta property="og:type" content="${opts.ogType || "article"}" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:locale" content="ko_KR" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${OG_IMAGE}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${desc}" />
  <meta name="twitter:image" content="${OG_IMAGE}" />
  <!-- 트렁크핏 v3.71 — 차종별 유모차 적재 가이드 (tools/build-guides.js 생성 · 수치는 data.js + app.js 판정 함수 계산값) -->
${ga4Snippet()}
  <style>
${guideCss()}
  </style>
</head>`;
}

function topbar(navHtml) {
  return `  <header class="topbar">
    <div class="topbar__in">
      <a class="brand" href="../">트렁크핏 <small>차종별 가이드</small></a>
      ${navHtml || '<a class="topnav" href="./">가이드 전체</a>'}
    </div>
  </header>`;
}

function footerHtml() {
  return `    <footer class="foot">
      <p>트렁크핏은 차량 트렁크와 유모차 접은 치수를 공개 실측·공식 제원만으로 비교하며 추정값을 넣지 않습니다. 공개 실측이 없는 값은 ‘미확인’으로 둡니다.</p>
      <p><a href="../">트렁크핏 메인</a> · <a href="./">차종별 가이드 전체</a></p>
    </footer>`;
}

/* ---------- 차종별 가이드 페이지 ---------- */
function renderGuide(d) {
  const car = d.car;
  const tuned = META_OVERRIDES[d.slug];
  const headline = tuned ? tuned.title : car.name + " 유모차 트렁크 적재 실측 정리";
  const pageTitle = headline + " | " + SITE_NAME;
  const canonical = SITE + "guide/" + d.slug + ".html";
  const description = tuned ? tuned.description : car.name + " 트렁크 실측 " + dims3(d.trunk) + "cm에 유모차 " + d.all.total + "종을 넣어본 결과 " +
    "여유 " + d.all.roomy + "종 · 빠듯 " + d.all.tight + "종 · 불가 " + d.all.no + "종. 유형별 건수와 대표 모델 적재 결과, FAQ를 정리했습니다.";

  /* 치수 카드 */
  const openTxt = (typeof car.openingW === "number" && typeof car.openingH === "number")
    ? "가로 " + fmtCm(car.openingW) + "cm · 높이 " + fmtCm(car.openingH) + "cm"
    : "미확인 — 공개 실측 없음";
  const sillTxt = typeof car.sillStep === "number"
    ? fmtCm(car.sillStep) + "cm" + (typeof car.openingH === "number" ? " (턱 위 순수 구멍 " + fmtCm(car.openingH - car.sillStep) + "cm)" : "")
    : "미확인 — 공개 실측 없음";
  const specsRows = [
    '<div><dt>개구부(입구)</dt><dd' + (openTxt.indexOf("미확인") === 0 ? ' class="muted-val"' : "") + ">" + escHtml(openTxt) + "</dd></div>",
    '<div><dt>적재 턱</dt><dd' + (sillTxt.indexOf("미확인") === 0 ? ' class="muted-val"' : "") + ">" + escHtml(sillTxt) + "</dd></div>"
  ];
  if (typeof car.volumeL === "number") {
    specsRows.push("<div><dt>트렁크 용량</dt><dd>" + escHtml(String(car.volumeL)) + "L</dd></div>");
  }
  if (car.segment) specsRows.push("<div><dt>차종 구분</dt><dd>" + escHtml(car.segment) + "</dd></div>");
  specsRows.push('<div><dt>실측 출처</dt><dd><a href="' + escAttr(car.source.url) + '" target="_blank" rel="noopener noreferrer">' +
    escHtml(car.source.label) + " ↗</a></dd></div>");

  const dimsCard = `      <section class="card" aria-labelledby="h-dims">
        <h2 id="h-dims">트렁크 실측 치수</h2>
        <div class="dims">
          <div class="dim"><span>폭</span><b>${fmtCm(d.trunk.w)}</b><em>cm</em></div>
          <div class="dim"><span>깊이</span><b>${fmtCm(d.trunk.d)}</b><em>cm</em></div>
          <div class="dim"><span>높이</span><b>${fmtCm(d.trunk.h)}</b><em>cm</em></div>
        </div>
        <dl class="specs">
${specsRows.map((r) => "          " + r).join("\n")}
        </dl>
        ${car.note ? '<p class="note-src"><b>실측 메모</b> · ' + escHtml(car.note) + "</p>" : ""}
      </section>`;

  /* 요약 */
  const summaryCard = `      <section class="card" aria-labelledby="h-sum">
        <h2 id="h-sum">유모차 ${d.all.total}종 판정 요약</h2>
        <p class="lead" data-total="${d.all.total}" data-roomy="${d.all.roomy}" data-tight="${d.all.tight}" data-no="${d.all.no}" style="margin-bottom:10px">
          <b>여유 ${d.all.roomy}종 · 빠듯 ${d.all.tight}종 · 불가 ${d.all.no}종</b> — 자동(최적) 자세 기준, 유모차만 실었을 때
        </p>
        <div class="chips">
          <span class="pill pill--ok">여유 ${d.all.roomy}종</span>
          <span class="pill pill--warn">빠듯 ${d.all.tight}종</span>
          <span class="pill pill--ng">불가 ${d.all.no}종</span>
        </div>
      </section>`;

  /* 유형별 표 */
  const typeRows = d.types.map((t) =>
    `          <tr data-type="${escAttr(t.type)}" data-total="${t.total}" data-roomy="${t.roomy}" data-tight="${t.tight}" data-no="${t.no}">` +
    `<th>${escHtml(t.type)}</th><td>${t.total}</td><td class="ok">${t.roomy}</td><td class="warn">${t.tight}</td><td class="ng">${t.no}</td></tr>`
  ).join("\n");
  const typeCard = `      <section class="card" aria-labelledby="h-type">
        <h2 id="h-type">유형별 적재 가능 건수</h2>
        <table class="t">
          <thead><tr><th scope="col">유모차 유형</th><th scope="col">전체</th><th scope="col">여유</th><th scope="col">빠듯</th><th scope="col">불가</th></tr></thead>
          <tbody>
${typeRows}
          </tbody>
        </table>
        <p class="card__note">쌍둥이(가로형) ${d.twins.total}종: 여유 ${d.twins.roomy}종 · 빠듯 ${d.twins.tight}종 · 불가 ${d.twins.no}종 · 여유·빠듯 기준은 디럭스·절충형·트라이크·쌍둥이 +${STF.REAL_BUFFER_CM["디럭스"]}cm, 휴대용 +${STF.REAL_BUFFER_CM["휴대용"]}cm 실사용 여유를 반영합니다.</p>
      </section>`;

  /* 시트 상태별 표 (3열·다인승) */
  let modeCard = "";
  if (d.modes.length >= 2) {
    const rows = d.modes.map((m) =>
      `          <tr data-seat="${escAttr(m.id)}" data-w="${fmtCm(m.w)}" data-d="${fmtCm(m.d)}" data-h="${fmtCm(m.h)}" data-roomy="${m.counts.roomy}" data-tight="${m.counts.tight}" data-no="${m.counts.no}">` +
      `<th class="lbl">${escHtml(m.label)}<small>${dims3(m)}cm</small></th><td class="ok">${m.counts.roomy}</td><td class="warn">${m.counts.tight}</td><td class="ng">${m.counts.no}</td></tr>`
    ).join("\n");
    modeCard = `      <section class="card" aria-labelledby="h-seat">
        <h2 id="h-seat">시트 상태별 적재 (유모차 ${d.all.total}종)</h2>
        <table class="t">
          <thead><tr><th scope="col">시트 상태</th><th scope="col">여유</th><th scope="col">빠듯</th><th scope="col">불가</th></tr></thead>
          <tbody>
${rows}
          </tbody>
        </table>
        <ul class="modes-note">
${d.modes.filter((m) => m.note).map((m) => "          <li><b>" + escHtml(m.label) + "</b> · " + escHtml(m.note) + "</li>").join("\n")}
        </ul>
      </section>`;
  }

  /* 대표 인기 모델 */
  const modelItems = d.models.map((row) => {
    const s = row.s, fit = row.fit;
    let verdictPill, poseTxt;
    if (fit.status === "fit" && fit.rating === "roomy") verdictPill = '<span class="pill pill--ok">여유</span>';
    else if (fit.status === "fit") verdictPill = '<span class="pill pill--warn">빠듯</span>';
    else verdictPill = '<span class="pill pill--ng">불가</span>';
    if (fit.status === "fit") {
      const clear = fit.clearance != null ? " · 최소 여유 +" + fmtCm(fit.clearance) + "cm" : "";
      poseTxt = "추천 자세: " + (STANCE_KO[row.stance] || row.stance) + " · 높이 " + fmtCm(fit.perm.h) + "cm, 바닥 " +
        fmtCm(fit.perm.w) + "×" + fmtCm(fit.perm.d) + "cm" + clear;
    } else {
      poseTxt = "불가" + (fit.deficit != null ? " · " + (AXIS_KO[fit.missAxis] || fit.missAxis) + " " + fmtCm(fit.deficit) + "cm 부족" : "");
    }
    return `        <li class="model" data-stroller="${escAttr(s.id)}" data-verdict="${fit.status === "fit" ? fit.rating : "no"}">
          <div class="model__top"><b>${escHtml(modelName(s))}</b>${verdictPill}</div>
          <div class="model__meta">${escHtml(s.type)} · 접은 크기 ${dims3(s)}cm · 무게 ${fmtCm(s.weight)}kg</div>
          <div class="model__pose">${escHtml(poseTxt)}</div>
        </li>`;
  }).join("\n");
  const modelCard = `      <section class="card" aria-labelledby="h-models">
        <h2 id="h-models">대표 인기 모델 적재 결과</h2>
        <ul class="models">
${modelItems}
        </ul>
        <p class="card__note">접은 크기·무게는 각 브랜드 공식 사양·판매처 고시값입니다. 자세는 자동(최적) 판정에서 나온 배치입니다.</p>
      </section>`;

  /* FAQ */
  const faqHtml = d.faqs.map((f) =>
    `        <div class="qa">
          <h3>Q. ${escHtml(f.q)}</h3>
          <p>${escHtml(f.a)}</p>
        </div>`
  ).join("\n");
  const faqCard = `      <section class="card" aria-labelledby="h-faq">
        <h2 id="h-faq">자주 묻는 질문</h2>
${faqHtml}
      </section>`;

  /* JSON-LD */
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      "headline": headline,
      "description": description,
      "url": canonical,
      "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
      "inLanguage": "ko-KR",
      "datePublished": d.published,
      "dateModified": TODAY,
      "author": { "@type": "Organization", "name": SITE_NAME, "url": SITE },
      "publisher": { "@type": "Organization", "name": SITE_NAME, "url": SITE },
      "image": OG_IMAGE,
      "about": { "@type": "Car", "name": car.name, "brand": { "@type": "Brand", "name": car.brand } }
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": d.faqs.map((f) => ({
        "@type": "Question",
        "name": f.q,
        "acceptedAnswer": { "@type": "Answer", "text": f.a }
      }))
    }
  ].map((o) => '  <script type="application/ld+json">\n' + jsonSafe(o).split("\n").map((l) => "  " + l).join("\n") + "\n  </script>").join("\n");

  return `${pageHead({ title: pageTitle, description: description, canonical: canonical, ogType: "article" })}
<body>
${topbar("")}
  <main class="wrap">
    <nav class="crumb" aria-label="위치"><a href="../">트렁크핏</a> › <a href="./">차종별 가이드</a> › ${escHtml(car.name)}</nav>
    <h1>${escHtml(car.name)} 유모차 트렁크 적재 실측 정리</h1>
    <p class="lead">${escHtml(car.brand)} ${escHtml(car.name)} 트렁크 <b>${dims3(d.trunk)}cm</b> 실측 기준으로 유모차 ${d.all.total}종을 판정했습니다.</p>

${summaryCard}

${dimsCard}

${typeCard}

${modeCard ? modeCard + "\n\n" : ""}${modelCard}

${faqCard}

    <a class="cta" href="../?car=${escAttr(car.id)}">내 차에서 직접 맞춰 보기 →</a>
    <a class="subcta" href="./">다른 차종 가이드 보기</a>

${footerHtml()}
  </main>
${jsonLd}
</body>
</html>
`;
}

/* ---------- 허브 페이지 ---------- */
function renderHub(guides) {
  const hubTitle = "차종별 유모차 트렁크 적재 가이드 | " + SITE_NAME;
  const canonical = SITE + "guide/";
  const shortNames = guides.map((d) => d.car.name.replace(/\s*\(([^)]+)\)/, " $1")).join("·");
  const description = "인기 차종 " + guides.length + "종(" + shortNames + ")의 트렁크 실측 치수로 유모차 " +
    guides[0].all.total + "종을 판정한 유형별 여유·빠듯·불가 건수와 대표 모델 적재 결과를 정리했습니다.";

  const cards = guides.map((d) =>
    `      <a class="gcard" href="./${d.slug}.html" data-car="${escAttr(d.id)}" data-roomy="${d.all.roomy}" data-tight="${d.all.tight}" data-no="${d.all.no}">
        <div class="gcard__head"><b>${escHtml(d.car.name)}</b><span>${escHtml(d.car.segment || "")}</span></div>
        <div class="gcard__dims">트렁크 ${dims3(d.trunk)}cm · 유모차 ${d.all.total}종 판정</div>
        <div class="chips">
          <span class="pill pill--ok">여유 ${d.all.roomy}</span>
          <span class="pill pill--warn">빠듯 ${d.all.tight}</span>
          <span class="pill pill--ng">불가 ${d.all.no}</span>
        </div>
        <span class="gcard__more">가이드 보기 →</span>
      </a>`
  ).join("\n");

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "name": hubTitle,
      "description": description,
      "url": canonical,
      "inLanguage": "ko-KR",
      "dateModified": TODAY,
      "publisher": { "@type": "Organization", "name": SITE_NAME, "url": SITE },
      "mainEntity": {
        "@type": "ItemList",
        "itemListElement": guides.map((d, i) => ({
          "@type": "ListItem",
          "position": i + 1,
          "name": d.car.name + " 유모차 트렁크 적재 실측 정리",
          "url": SITE + "guide/" + d.slug + ".html"
        }))
      }
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": SITE_NAME, "item": SITE },
        { "@type": "ListItem", "position": 2, "name": "차종별 가이드", "item": canonical }
      ]
    }
  ].map((o) => '  <script type="application/ld+json">\n' + jsonSafe(o).split("\n").map((l) => "  " + l).join("\n") + "\n  </script>").join("\n");

  return `${pageHead({ title: hubTitle, description: description, canonical: canonical, ogType: "website" })}
<body>
${topbar('<a class="topnav" href="../">트렁크핏 메인</a>')}
  <main class="wrap">
    <nav class="crumb" aria-label="위치"><a href="../">트렁크핏</a> › 차종별 가이드</nav>
    <h1>차종별 유모차 트렁크 적재 가이드</h1>
    <p class="lead">트렁크 실측 치수로 유모차 ${guides[0].all.total}종을 판정한 결과를 인기 차종 ${guides.length}종별로 정리했습니다. 유형별 <b>여유 · 빠듯 · 불가</b> 건수와 대표 모델 적재 결과를 한눈에 확인하세요.</p>

    <div class="gcards">
${cards}
    </div>

${footerHtml()}
  </main>
${jsonLd}
</body>
</html>
`;
}

/* ---------- sitemap.xml 갱신 (가이드 허브 + 차종 URL · lastmod 2026-12-21) ---------- */
function updateSitemap() {
  const file = path.join(ROOT, "sitemap.xml");
  const xml = fs.readFileSync(file, "utf8");
  const re = /<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>\s*<changefreq>([^<]*)<\/changefreq>\s*<priority>([^<]*)<\/priority>\s*<\/url>/g;
  const entries = [];
  let m;
  while ((m = re.exec(xml))) {
    const loc = m[1];
    if (loc.indexOf(SITE + "guide/") === 0) continue; /* 기존 가이드 URL 은 다시 아래에서 붙인다 */
    entries.push({ loc: loc, changefreq: m[3] || "weekly", priority: m[4] || "0.8" });
  }
  const guideEntries = [{ loc: SITE + "guide/", changefreq: "weekly", priority: "0.8" }]
    .concat(GUIDES.map((g) => ({ loc: SITE + "guide/" + g.slug + ".html", changefreq: "weekly", priority: "0.7" })));
  const all = entries.concat(guideEntries);
  const body = all.map((e) =>
    "  <url>\n    <loc>" + escHtml(e.loc) + "</loc>\n    <lastmod>" + TODAY + "</lastmod>\n    <changefreq>" +
    escHtml(e.changefreq) + "</changefreq>\n    <priority>" + escHtml(e.priority) + "</priority>\n  </url>"
  ).join("\n");
  const out = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "\n</urlset>\n";
  fs.writeFileSync(file, out);
  return { total: all.length, guides: guideEntries.length };
}

/* ---------- 실행 ---------- */
function main() {
  fs.mkdirSync(GUIDE_DIR, { recursive: true });
  const guides = GUIDES.map(buildGuide);

  fs.writeFileSync(path.join(GUIDE_DIR, "index.html"), renderHub(guides));
  guides.forEach((d) => {
    fs.writeFileSync(path.join(GUIDE_DIR, d.slug + ".html"), renderGuide(d));
  });

  const sm = updateSitemap();

  guides.forEach((d) => {
    console.log("[guide] " + d.id + " → guide/" + d.slug + ".html · " + dims3(d.trunk) + "cm · 여유 " +
      d.all.roomy + " / 빠듯 " + d.all.tight + " / 불가 " + d.all.no + " (총 " + d.all.total + ")");
  });
  console.log("[guide] 허브 → guide/index.html (" + guides.length + "카드)");
  console.log("[sitemap] 총 " + sm.total + " URL (가이드 " + sm.guides + "개 추가 · lastmod " + TODAY + ")");
}

main();
