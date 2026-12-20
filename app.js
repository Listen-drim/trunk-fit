/*
 * 트렁크핏 v3 — 판정 로직 + 트렁크 도면(SVG: 뒤에서 보기·위에서 보기) + 화면
 * ------------------------------------------------------------
 * 순수 로직(evaluateFit / evaluateCarrier / buildResults)과 도면 생성기
 * (renderRearSVG / renderPlanSVG)는 Node 테스트에서 그대로 씁니다.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.STF = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var DATA = root.STF_DATA || (typeof require !== "undefined" ? require("./data.js") : null);
  /* Catalog photos are dimension-matched illustrations, not manufacturer photos/CAD.
     The legacy cutouts remain only for unregistered/custom items or a failed manifest load. */
  var STROLLER_3D = root.STF_STROLLER_3D ||
    (typeof require !== "undefined" ? require("./stroller-3d.js") : null);
  var EPS = 0.05;
  /*
   * 실사용 팽창 마진(cm) — 공식 접이 치수에 드러나지 않는 시트 쿠션·캐노피·안전바·바퀴 돌출.
   * 실사용자 피드백 "시트 등으로 인해 공식 치수보다 실제 부피가 더 커서 공간을 더 차지한다" 반영.
   *  - 디럭스·절충형·트라이크 5cm / 휴대용 3cm (유형이 없으면 보수적으로 5cm)
   *  - 모든 여유 ≥ margin → roomy(여유 적재), 0 이상이지만 margin 미만 → tight(빠듯함), 하나라도 < 0 → no
   */
  var REAL_BUFFER_CM = { "디럭스": 5, "절충형": 5, "휴대용": 3, "트라이크": 5, "쌍둥이": 5 };
  var REAL_BUFFER_DEFAULT_CM = 5;
  var TIGHT_NOTE = "시트·바퀴 간섭 주의";

  /* 20인치 기내 캐리어 표준 규격 (IATA 기내 반입 기준으로 널리 쓰이는 55×40×23cm) — 기본 추가 짐 */
  var CARRIER = {
    id: "carry20",
    name: "20인치 기내",
    w: 55, d: 40, h: 23,
    label: "20인치 기내 캐리어",
    badge: "20인치 기내 캐리어",
    card: "기내 캐리어",
    short: "기내 캐리어",
    spec: "55 × 40 × 23cm"
  };

  var DEFAULT_CARGO_ID = "carry20";
  var COMPARE_MAX = 3;               // 나란히 비교할 수 있는 유모차 수
  var CUSTOM_STORE_KEY = "trunkfit.custom.v1"; // 직접 입력 치수 자동 저장 키

  /*
   * 추가 짐 프리셋 — 유모차와 함께 트렁크에 실을 수 있는지 판정합니다.
   * 치수 단위 cm. none 은 "유모차만"(추가 짐 없음).
   * w × d × h 를 그대로 상자로 보고 6방향(바닥면 3가지 × 가로/세로 교차)으로 회전해 계산합니다.
   */
  var CARGO_PRESETS = [
    {
      id: "none", name: "유모차만", label: "유모차만", badge: "유모차만", card: "유모차만", short: "유모차만",
      spec: "", w: null, d: null, h: null
    },
    CARRIER,
    {
      id: "carry24", name: "24인치 중형", label: "24인치 중형 캐리어", badge: "24인치 중형", card: "24인치 중형", short: "24인치 중형",
      spec: "67 × 45 × 27cm", w: 67, d: 45, h: 27
    },
    {
      id: "carry28", name: "28인치 대형", label: "28인치 대형 캐리어", badge: "28인치 대형", card: "28인치 대형", short: "28인치 대형",
      spec: "77 × 52 × 30cm", w: 77, d: 52, h: 30
    },
    {
      id: "diaper-bag", name: "기저귀 가방", label: "기저귀 가방", badge: "기저귀 가방", card: "기저귀 가방", short: "기저귀 가방",
      spec: "42 × 22 × 32cm", w: 42, d: 22, h: 32
    },
    {
      id: "wagon", name: "접이식 웨건", label: "접이식 웨건", badge: "접이식 웨건", card: "접이식 웨건", short: "접이식 웨건",
      spec: "54 × 20 × 76cm", w: 54, d: 20, h: 76
    }
  ];

  function cargoById(id) {
    if (!id) return null;
    for (var i = 0; i < CARGO_PRESETS.length; i++) {
      if (CARGO_PRESETS[i].id === id) return CARGO_PRESETS[i];
    }
    return null;
  }

  /** 추가 짐을 선택했을 때(유모차만이 아닐 때) 프리셋. 없으면 null */
  function activeCargoById(id) {
    var p = cargoById(id || DEFAULT_CARGO_ID);
    return p && p.id !== "none" ? p : null;
  }

  /** opts({ cargoId | cargo | carrier })에서 추가 짐 프리셋을 해석한다(없으면 null = 유모차만) */
  function resolveCargoOpt(opts) {
    opts = opts || {};
    if (opts.cargoId !== undefined) return activeCargoById(opts.cargoId);
    if (opts.cargo !== undefined) {
      if (!opts.cargo) return null;
      if (typeof opts.cargo === "string") return activeCargoById(opts.cargo);
      return opts.cargo.id === "none" ? null : opts.cargo;
    }
    if (opts.carrier === false) return null;
    return CARRIER;
  }

  /** opts({ cargos | cargoId | cargo | carrier }) → 정규화된 다중 추가 짐 목록 */
  function resolveCargoListOpt(opts) {
    opts = opts || {};
    if (Array.isArray(opts.cargos)) return normalizeCargoList(opts.cargos);
    if (opts.cargoId !== undefined || opts.cargo !== undefined || opts.carrier !== undefined) {
      var c = resolveCargoOpt(opts);
      if (!c || !c.id || c.id === "none") return [];
      return normalizeCargoList([{ id: c.id, qty: 1 }]);
    }
    return normalizeCargoList([{ id: DEFAULT_CARGO_ID, qty: 1 }]);
  }

  /** 도면·배지에 쓰는 짧은 이름 */
  function cargoCardName(box) {
    if (!box) return "";
    return box.card || box.short || box.label || "추가 짐";
  }

  /** UI 배지에 쓰는 이름 (20인치는 기존 문구 유지) */
  function cargoBadgeName(box) {
    if (!box) return "";
    return box.badge || box.short || box.label || "추가 짐";
  }

  /* ---------------- 다중 추가 짐(수량 스테퍼, v3.31) ---------------- */

  var MAX_CARGO_TOTAL = 4;   // 유모차와 함께 실을 수 있는 추가 짐 총 수량 상한

  /**
   * 다중 추가 짐 목록을 검증·정규화한다.
   *  - [{ id:"carry20", qty:2 }, ...] / ["carry20", ...] 모두 받는다.
   *  - none·알 수 없는 id 제거, qty 는 정수 1 이상, 합계 MAX_CARGO_TOTAL(4)개로 제한.
   *  - 같은 id 가 여러 번 나오면 한 줄로 합친다.
   */
  function normalizeCargoList(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e) continue;
      var id = typeof e === "string" ? e : (e.id || e.cargoId || "");
      var box = cargoById(id);
      if (!box || box.id === "none") continue;
      var qty = Math.floor(Number(e && typeof e === "object" ? (e.qty != null ? e.qty : 1) : 1));
      if (!(qty > 0)) continue;
      var existing = null;
      for (var j = 0; j < out.length; j++) if (out[j].id === box.id) existing = out[j];
      var room = MAX_CARGO_TOTAL - total;
      if (room <= 0) break;
      var add = Math.min(qty, room);
      if (existing) existing.qty += add;
      else out.push({ id: box.id, qty: add });
      total += add;
    }
    return out;
  }

  function cargoListTotal(list) {
    var l = normalizeCargoList(list);
    var n = 0;
    for (var i = 0; i < l.length; i++) n += l[i].qty;
    return n;
  }

  function sameCargoList(a, b) {
    var x = normalizeCargoList(a), y = normalizeCargoList(b);
    if (x.length !== y.length) return false;
    for (var i = 0; i < x.length; i++) {
      if (x[i].id !== y[i].id || x[i].qty !== y[i].qty) return false;
    }
    return true;
  }

  /** [{id,qty}...] → "20인치 기내 ×2 + 기저귀 가방" (배지·카드·요약) */
  function cargoListLabel(list, joiner) {
    var l = normalizeCargoList(list);
    if (!l.length) return "유모차만";
    return l.map(function (e) {
      var box = cargoById(e.id);
      var nm = box ? cargoBadgeName(box) : e.id;
      return nm + (e.qty > 1 ? " ×" + e.qty : "");
    }).join(joiner || " + ");
  }

  /** 컨트롤 바 1줄 요약 — 길면 "총 3개 (20인치 기내 외)"로 축약 */
  function cargoCtrlSummary(list) {
    var l = normalizeCargoList(list);
    if (!l.length) return "유모차만";
    var total = cargoListTotal(l);
    if (l.length === 1 && l[0].qty === 1) return cargoById(l[0].id).name;
    var full = l.map(function (e) {
      var box = cargoById(e.id);
      return box.name + (e.qty > 1 ? " ×" + e.qty : "");
    }).join(" · ");
    if (full.length <= 16) return full;
    return "총 " + total + "개 (" + cargoById(l[0].id).name + " 외)";
  }

  function cargoBadgeSummary(list) {
    return cargoListLabel(list, " + ");
  }

  var PERM_INDEX = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0]
  ];
  var AXIS_KO = { w: "폭", d: "깊이", h: "높이" };
  var TYPE_ORDER = ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"];

  /* ---------------- 순수 로직 ---------------- */

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function hasDims(o) {
    return !!o && [o.w, o.d, o.h].every(function (v) {
      return typeof v === "number" && isFinite(v) && v > 0;
    });
  }

  /** 유모차 유형별 실사용 팽창 마진(cm) */
  function realBufferCm(item) {
    if (item && typeof item.type === "string" && REAL_BUFFER_CM[item.type] != null) {
      return REAL_BUFFER_CM[item.type];
    }
    return REAL_BUFFER_DEFAULT_CM;
  }

  /** 판정 결과에 실린 마진 → 없으면 유모차 유형으로 계산 */
  function fitMargin(item, fit) {
    if (fit && typeof fit.margin === "number" && isFinite(fit.margin)) return fit.margin;
    return realBufferCm(item);
  }

  function samePerm(a, b) {
    return !!a && !!b &&
      Math.abs(a.w - b.w) < 1e-9 && Math.abs(a.d - b.d) < 1e-9 && Math.abs(a.h - b.h) < 1e-9;
  }

  /* ---------- 시트 상태(3열 세움 / 폴딩) ---------- */

  /** 차량의 시트 모드 — w·d·h 가 실측으로 채워진 모드만 씁니다 */
  function seatModesOf(car) {
    if (!car || !Array.isArray(car.seatModes)) return [];
    return car.seatModes.filter(function (m) { return !!m && !!m.id && hasDims(m); });
  }

  /**
   * 기본 시트 모드 — 한국 부모들이 유모차를 실제로 싣는 3열 폴딩(2열 기준) 상태.
   * data.js 의 seatModes 첫 번째가 기본이며, seatModeDefault 로 다른 모드를 지목할 수도 있습니다.
   */
  function defaultSeatMode(car) {
    var modes = seatModesOf(car);
    if (!modes.length) return null;
    if (car.seatModeDefault) {
      for (var i = 0; i < modes.length; i++) {
        if (modes[i].id === car.seatModeDefault) return modes[i];
      }
    }
    return modes[0];
  }

  function seatModeById(car, id) {
    var modes = seatModesOf(car);
    for (var i = 0; i < modes.length; i++) {
      if (modes[i].id === id) return modes[i];
    }
    return null;
  }

  /** 차종 + 시트 모드 → 판정에 쓰는 트렁크 상자 (모드가 없으면 차량 기본값) */
  function trunkForSeatMode(car, mode) {
    return {
      w: mode && typeof mode.w === "number" ? mode.w : car.w,
      d: mode && typeof mode.d === "number" ? mode.d : car.d,
      h: mode && typeof mode.h === "number" ? mode.h : car.h,
      segment: car.segment,
      openingW: typeof car.openingW === "number" ? car.openingW : null,
      openingH: typeof car.openingH === "number" ? car.openingH : null,
      /* v3.61 — 세단 적재 턱 단차 실측(안내 전용, 판정에는 쓰지 않음) */
      sillStep: typeof car.sillStep === "number" ? car.sillStep : null,
      seatMode: mode ? { id: mode.id, label: mode.label } : null
    };
  }

  /**
   * 유모차 자세 옵션 — 접은 유모차를 트렁크에 어떤 방향으로 놓을지 고른다.
   *   auto    : 기존처럼 6방향 모두 돌려 가장 유리한 배치를 찾는다.
   *   flat    : 눕히기 — 세 변 중 가장 짧은 변이 높이가 되는 두 방향만.
   *   upright : 세우기 — 가장 긴 변이 높이가 되는 두 방향만(가장 긴 변을 세운 자세).
   *             v3.20 수정: 예전에는 '가장 짧은 변을 뺀 4방향'이라 중간 변이 높이로 잡혀
   *             오이스터4(57×37×70)의 세우기가 높이 57cm·바닥 70×37 로 눕혀지는 버그가 있었다.
   */
  var POSE_OPTIONS = [
    { id: "auto", label: "자동(최적)", short: "자동", hint: "6방향 중 가장 유리한 배치" },
    { id: "flat", label: "눕히기", short: "눕히기", hint: "가장 짧은 변을 높이로 — 납작하게" },
    { id: "upright", label: "세우기", short: "세우기", hint: "긴 변을 세워 높이를 줄이고 폭·깊이로" }
  ];

  function normalizePose(p) {
    var v = String(p == null ? "" : p).toLowerCase();
    return v === "flat" || v === "upright" ? v : "auto";
  }

  function poseLabel(p) {
    var id = normalizePose(p);
    for (var i = 0; i < POSE_OPTIONS.length; i++) {
      if (POSE_OPTIONS[i].id === id) return POSE_OPTIONS[i].label;
    }
    return POSE_OPTIONS[0].label;
  }

  /**
   * 자세 옵션에 맞는 바닥 회전(치수 순열)만 남긴다 — auto 는 기존 6방향 그대로.
   *  flat    = 가장 짧은 변이 높이(눕힌 자세) → 2방향
   *  upright = 가장 긴 변이 높이(세운 자세)   → 2방향
   * 세 변이 같은 정육면체형은 어느 쪽이든 6방향이 남아 방향을 잃지 않는다.
   */
  /** v3.51 쌍둥이(가로형)의 자연 세우기 높이 — 접은 높이(h)가 가장 짧은 변이 아니면 h 그대로,
   *  아니면(낮은 슬랩형: 베이비조거 시티투어 2 더블) 가장 긴 변. 가장 긴 가로 변(w)을 세우지 않는다. */
  function twinUprightH(item) {
    var dims = [item.w, item.d, item.h];
    var lo = Math.min(dims[0], dims[1], dims[2]);
    var hi = Math.max(dims[0], dims[1], dims[2]);
    return item.h > lo + 1e-6 ? item.h : hi;
  }

  function posePerms(item, pose) {
    pose = normalizePose(pose);
    if (pose === "auto") return PERM_INDEX;
    var dims = [item.w, item.d, item.h];
    var sorted = dims.slice().sort(function (a, b) { return a - b; });
    var lowest = sorted[0];
    var highest = sorted[2];
    /* v3.51 쌍둥이(가로형) 세우기 = 접은 높이(h)를 세로로 — 두 좌석을 나란히 세운 자연 자세 */
    if (pose === "upright" && strollerTypeKey(item) === "twin") {
      var upH = twinUprightH(item);
      var keepTwin = PERM_INDEX.filter(function (p) { return Math.abs(dims[p[2]] - upH) < 1e-9; });
      if (keepTwin.length) return keepTwin;
    }
    var keep = PERM_INDEX.filter(function (p) {
      var ph = dims[p[2]];
      return pose === "flat" ? Math.abs(ph - lowest) < 1e-9 : Math.abs(ph - highest) < 1e-9;
    });
    return keep.length ? keep : PERM_INDEX;
  }

  /**
   * 접은 유모차를 6방향(또는 opts.pose 가 허용하는 방향)으로 돌려 트렁크에 들어가는지 본다.
   * 반환: { status:'fit'|'no'|'unknown', rating:'roomy'|'tight'|'no'|null,
   *         clearance, clear:{w,d,h}, perm:{w,d,h}, margin, deficit, missPerm, missAxis, pose,
   *         openingWarning, openingOk, opening:{w,h}, need:[a,b] }
   *
   * rating 은 유모차 유형별 실사용 마진(margin) 기준:
   *   모든 여유 ≥ margin → roomy / 0 이상이지만 margin 미만 → tight / 하나라도 < 0 → no
   */
  function evaluateFit(trunk, item, opts) {
    opts = opts || {};
    var res = evaluateFitPose(trunk, item, opts);
    return opts.rotated ? rotateFit(res, trunk, item) : res;
  }

  /**
   * 90° 회전 — 고른 자세로 이미 정해진 바닥 가로(perm.w) ↔ 세로(perm.d)를 맞바꿔 다시 판정한다.
   * 바닥을 돌렸을 때 폭·깊이가 모자라면 정상적으로 적재 불가(넘침)가 되고,
   * 높이는 그대로라 높이 판정·게이지는 변하지 않는다.
   */
  function rotateFit(fit, trunk, item) {
    if (!fit || fit.status === "unknown" || !hasDims(trunk) || !hasDims(item)) return fit;
    var base = fit.perm || fit.missPerm;
    if (!base) return fit;
    var perm = { w: base.d, d: base.w, h: base.h };
    var margin = fit.margin;
    var openingCheck = checkOpening(trunk, item);
    var overW = perm.w - trunk.w;
    var overD = perm.d - trunk.d;
    var overH = perm.h - trunk.h;
    var over = Math.max(overW, overD, overH);
    var common = {
      margin: margin, perm: null, missPerm: null, pose: fit.pose, rotated: true,
      baseStatus: fit.status,
      openingWarning: false, openingOk: openingCheck.ok,
      opening: openingCheck.opening, need: openingCheck.need
    };

    if (over <= EPS) {
      var clear = {
        w: Math.max(0, round1(trunk.w - perm.w)),
        d: Math.max(0, round1(trunk.d - perm.d)),
        h: Math.max(0, round1(trunk.h - perm.h))
      };
      var clearance = Math.min(clear.w, clear.d, clear.h);
      return Object.assign(common, {
        status: "fit",
        rating: clearance >= margin - 1e-9 ? "roomy" : "tight",
        clearance: round1(clearance),
        clear: clear,
        perm: perm,
        deficit: 0,
        openingWarning: !openingCheck.ok
      });
    }

    var axis = overH >= Math.max(overW, overD) - 1e-9 ? "h" : (overW >= overD ? "w" : "d");
    return Object.assign(common, {
      status: "no",
      rating: "no",
      clearance: null,
      clear: null,
      deficit: round1(over),
      missPerm: perm,
      missAxis: axis,
      rotated: true
    });
  }

  function evaluateFitPose(trunk, item, opts) {
    opts = opts || {};
    var pose = normalizePose(opts.pose);
    var margin = realBufferCm(item);
    if (!hasDims(trunk) || !hasDims(item)) {
      return {
        status: "unknown", rating: null, clearance: null, clear: null, perm: null, margin: margin,
        deficit: null, missPerm: null, missAxis: null, pose: pose, rotated: false,
        openingWarning: false, openingOk: null, opening: null, need: null
      };
    }

    var dims = [item.w, item.d, item.h];
    var best = null;
    var miss = null;
    var perms = posePerms(item, pose);

    for (var i = 0; i < perms.length; i++) {
      var p = perms[i];
      var pw = dims[p[0]], pd = dims[p[1]], ph = dims[p[2]];
      var overW = pw - trunk.w;
      var overD = pd - trunk.d;
      var overH = ph - trunk.h;
      var over = Math.max(overW, overD, overH);

      if (over <= EPS) {
        var clear = {
          w: Math.max(0, round1(trunk.w - pw)),
          d: Math.max(0, round1(trunk.d - pd)),
          h: Math.max(0, round1(trunk.h - ph))
        };
        var clearance = Math.min(clear.w, clear.d, clear.h);
        var slack = clear.w + clear.d + clear.h;
        if (!best ||
            clearance > best.clearance + 1e-9 ||
            (Math.abs(clearance - best.clearance) < 1e-9 && slack > best.slack)) {
          best = { clearance: clearance, slack: slack, perm: { w: pw, d: pd, h: ph }, clear: clear };
        }
      } else if (!miss || over < miss.over - 1e-9) {
        miss = {
          over: over,
          perm: { w: pw, d: pd, h: ph },
          axis: overH >= Math.max(overW, overD) - 1e-9 ? "h" : (overW >= overD ? "w" : "d")
        };
      }
    }

    var openingCheck = checkOpening(trunk, item);

    if (!best) {
      return {
        status: "no", rating: "no", clearance: null, clear: null, perm: null, margin: margin,
        deficit: miss ? round1(miss.over) : null,
        missPerm: miss ? miss.perm : null,
        missAxis: miss ? miss.axis : null, pose: pose, rotated: false,
        openingWarning: false, openingOk: openingCheck.ok,
        opening: openingCheck.opening, need: openingCheck.need
      };
    }

    return {
      status: "fit",
      rating: best.clearance >= margin - 1e-9 ? "roomy" : "tight",
      clearance: round1(best.clearance),
      clear: best.clear,
      perm: best.perm,
      margin: margin,
      deficit: 0,
      missPerm: null,
      missAxis: null, pose: pose, rotated: false,
      openingWarning: !openingCheck.ok,
      openingOk: openingCheck.ok,
      opening: openingCheck.opening,
      need: openingCheck.need
    };
  }

  /**
   * 개구부(트렁크 문) 통과 여부를 보수적으로 본다.
   * 접은 유모차의 가장 작은 단면(가장 작은 두 변)이 개구부 사각형에 들어가야 통과 가능.
   */
  function checkOpening(trunk, item) {
    if (typeof trunk.openingW !== "number" || typeof trunk.openingH !== "number") {
      return { ok: true, known: false, opening: null, need: null };
    }
    var sides = [item.w, item.d, item.h].sort(function (a, b) { return a - b; });
    var opening = [trunk.openingW, trunk.openingH].sort(function (a, b) { return a - b; });
    var ok = sides[0] <= opening[0] + EPS && sides[1] <= opening[1] + EPS;
    return {
      ok: ok,
      known: true,
      opening: { w: trunk.openingW, h: trunk.openingH },
      need: [sides[0], sides[1]]
    };
  }

  /* ---------- 20인치 기내 캐리어 추가 적재 판정 ---------- */

  /**
   * 캐리어를 눕히는 방법별 바닥 단면 (55×40×23 → 3가지)
   * 각: { fw: 트렁크 폭축, fd: 트렁크 깊이축, h: 높이 }
   */
  function carrierOrientations(box) {
    if (typeof box === "string") box = cargoById(box);
    box = box || CARRIER;
    var faces = [
      { fw: box.w, fd: box.d, h: box.h },
      { fw: box.w, fd: box.h, h: box.d },
      { fw: box.d, fd: box.h, h: box.w }
    ];
    var out = [], seen = {};
    faces.forEach(function (face) {
      var a = Math.min(face.fw, face.fd), b = Math.max(face.fw, face.fd);
      var key = a + "x" + b + "@" + face.h;
      if (seen[key]) return;
      seen[key] = true;
      out.push(face);
    });
    return out;
  }

  /**
   * 유모차를 perm 방향으로 놓았을 때 남는 "직사각형" 공간만으로 캐리어 적재를 보수적으로 판정.
   *  - 옆 공간(side): (트렁크 폭 − 유모차 폭) × 트렁크 깊이  ← 유모차 옆 통로 전체
   *  - 앞 공간(front): 트렁크 폭 × (트렁크 깊이 − 유모차 깊이) ← 유모차 앞쪽 전체
   * 두 사각형 중 하나에 캐리어 바닥면이 (돌려서) 들어가고 높이도 남으면 적재 가능.
   * v3.23: 옆에 들어가면 **항상 side 를 먼저** 고릅니다 — 깊은 차에서 옆자리가 남는데도
   *        앞(2열 쪽 구석)으로 보내면 "유모차 옆에 나란히" 보이지 않아 자리가 남는 게 눈에 안 보였기 때문.
   *        side 에 안 들어갈 때만 front 를 쓰고, 같은 공간 안에서는 낮게 놓는 배치를 선호합니다.
   */
  function evaluateCarrier(trunk, perm, box) {
    if (typeof box === "string") box = cargoById(box);
    box = box || CARRIER;
    var boxMeta = {
      cargoId: box.id || DEFAULT_CARGO_ID,
      name: box.name || box.label || "추가 짐",
      label: box.label || box.name || "추가 짐",
      short: box.short || box.label || box.name || "추가 짐",
      badge: cargoBadgeName(box),
      card: cargoCardName(box),
      spec: box.spec || (hasDims(box) ? fmtSpec(box) : "")
    };
    if (!box.w || box.id === "none") {
      return Object.assign({ status: "na" }, boxMeta);
    }
    if (!perm) return Object.assign({ status: "na" }, boxMeta);
    if (!hasDims(trunk)) return Object.assign({ status: "unknown" }, boxMeta);

    var strips = [
      { key: "side", w: round1(trunk.w - perm.w), d: round1(trunk.d) },
      { key: "front", w: round1(trunk.w), d: round1(trunk.d - perm.d) }
    ];
    var heightRoom = round1(trunk.h - perm.h);
    var orients = carrierOrientations(box);
    /* 공간별 최적 배치를 따로 기억해 꼭지(항상 side 우선)를 나중에 고른다 */
    var bestByStrip = { side: null, front: null };
    var tightest = null;

    strips.forEach(function (strip) {
      orients.forEach(function (o) {
        [[o.fw, o.fd], [o.fd, o.fw]].forEach(function (pair) {
          var sw = Math.max(0, pair[0] - strip.w);
          var sd = Math.max(0, pair[1] - strip.d);
          var sh = Math.max(0, o.h - trunk.h);
          var short = Math.max(sw, sd, sh);

          if (short <= EPS) {
            var cand = {
              strip: strip.key,
              fw: pair[0],
              fd: pair[1],
              h: o.h,
              roomW: round1(strip.w - pair[0]),
              roomD: round1(strip.d - pair[1])
            };
            // 높이가 낮게 눕는 배치 → 여유가 큰 배치 순으로 선호
            var cur = bestByStrip[strip.key];
            if (!cur ||
                cand.h < cur.h - 1e-9 ||
                (Math.abs(cand.h - cur.h) < 1e-9 &&
                 Math.min(cand.roomW, cand.roomD) > Math.min(cur.roomW, cur.roomD))) {
              bestByStrip[strip.key] = cand;
            }
          } else if (!tightest || short < tightest.short - 1e-9) {
            tightest = {
              short: short,
              axis: sh >= Math.max(sw, sd) - 1e-9 ? "h" : (sw >= sd ? "w" : "d"),
              strip: strip.key,
              fw: pair[0],
              fd: pair[1],
              h: o.h
            };
          }
        });
      });
    });

    /* 유모차 옆(side)이 되면 무조건 그쪽 — 안 될 때만 앞(front) 공간을 쓴다 */
    var best = bestByStrip.side || bestByStrip.front;

    var base = Object.assign({
      heightRoom: heightRoom,
      strollerWidthRoom: round1(trunk.w - perm.w),
      strollerDepthRoom: round1(trunk.d - perm.d)
    }, boxMeta);

    if (best) {
      return Object.assign(base, {
        status: "fit",
        strip: best.strip,
        footprint: { w: best.fw, d: best.fd, h: best.h },
        roomW: best.roomW,
        roomD: best.roomD,
        deficit: 0,
        deficitAxis: null
      });
    }

    return Object.assign(base, {
      status: "no",
      strip: tightest.strip,
      footprint: { w: tightest.fw, d: tightest.fd, h: tightest.h },
      roomW: null,
      roomD: null,
      deficit: round1(tightest.short),
      deficitAxis: tightest.axis
    });
  }

  /** 표시 중인 방향 말고 다른 방향으로 놓으면 캐리어가 들어가는지 */
  function carrierFitsOtherOrientation(trunk, item, excludePerm, box) {
    if (!hasDims(trunk) || !hasDims(item)) return false;
    var dims = [item.w, item.d, item.h];
    for (var i = 0; i < PERM_INDEX.length; i++) {
      var p = PERM_INDEX[i];
      var perm = { w: dims[p[0]], d: dims[p[1]], h: dims[p[2]] };
      if (perm.w > trunk.w + EPS || perm.d > trunk.d + EPS || perm.h > trunk.h + EPS) continue;
      if (samePerm(perm, excludePerm)) continue;
      if (evaluateCarrier(trunk, perm, box).status === "fit") return true;
    }
    return false;
  }

  function fmtSpec(box) {
    return fmtNum(box.w) + " × " + fmtNum(box.d) + " × " + fmtNum(box.h) + "cm";
  }

  /**
   * 캐리어가 실제로 놓이는 위치(cm, 트렁크 좌상단 기준)
   *  - 유모차는 탑뷰·후면 뷰 모두 왼쪽 벽에서 inset(실사용 margin/2) 만큼 안쪽에 두므로,
   *    캐리어는 유모차 오른쪽 빈 폭 쪽에 놓는다.
   *    (두 뷰가 같은 함수를 쓰기 때문에 좌우가 어긋나지 않는다)
   *  - inset 을 주면 유모차 실측 박스와 겹치지 않는 빈 공간 가운데에 놓는다.
   *  v3.23 side: 유모차 오른쪽에 **바로 붙여** 나란히(남는 폭이 넘으면 inset 만큼만 띄움) 두고,
   *              깊이(y)는 트렁크 입구 쪽으로 내려 유모차와 같은 바닥 라인에 맞춥니다.
   */
  function carrierPlace(trunk, perm, carrier, inset) {
    if (!carrier || carrier.status !== "fit" || !perm) return null;
    var i = typeof inset === "number" && isFinite(inset) && inset > 0 ? inset : 0;
    var fp = carrier.footprint;
    var freeW = trunk.w - perm.w;                 // 유모차 오른쪽 빈 폭
    if (carrier.strip === "side") {
      var roomW = Math.max(0, freeW - i);         // 유모차 오른쪽에서 쓸 수 있는 폭
      /* 왼쪽(유모차 쪽)에 붙이고, 남는 폭이 inset 보다 넓으면 inset 만큼만 띄운다 */
      var gap = Math.min(i, Math.max(0, roomW - fp.w) / 2);
      var x = perm.w + i + gap;
      x = Math.max(0, Math.min(x, trunk.w - fp.w));
      /* 입구 쪽 바닥 라인 — 유모차 박스 아래면과 같은 높이(트렁크 깊이 − inset) */
      var y = Math.max(0, Math.min(trunk.d - i - fp.d, trunk.d - fp.d));
      return { x: x, y: y, w: fp.w, d: fp.d };
    }
    /* 앞(2열 등받이 쪽) 공간 — 탑뷰에서는 유모차 위쪽 띠, 가로로는 오른쪽 빈 폭에 둔다 */
    var sd = trunk.d - perm.d;
    var x2 = perm.w + Math.max(0, (freeW - fp.w) / 2);
    x2 = Math.min(x2, Math.max(0, trunk.w - fp.w));   // 오른쪽 벽을 넘지 않게
    var roomD = Math.max(0, sd - i);
    var y2 = Math.max(0, (roomD - fp.d) / 2);
    return { x: x2, y: y2, w: fp.w, d: fp.d };
  }

  /* ---------------- v3.31 — 다중 추가 짐 3D(2단 적층) 배치 엔진 ---------------- */

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  /** 추가 짐 박스 정보(이름·치수 문구)를 아이템 메타로 */
  function cargoBoxMeta(box) {
    return {
      cargoId: box.id || DEFAULT_CARGO_ID,
      name: box.name || box.label || "추가 짐",
      label: box.label || box.name || "추가 짐",
      short: box.short || box.label || box.name || "추가 짐",
      badge: cargoBadgeName(box),
      card: cargoCardName(box),
      spec: box.spec || (hasDims(box) ? fmtSpec(box) : "")
    };
  }

  /**
   * [{id, qty}] 목록을 개별 짐 인스턴스로 펼친다(합계 최대 4개).
   * 직접 box 객체({w,d,h,cargoId})가 들어 있어도 한 개의 짐으로 받는다.
   */
  function expandCargoInstances(cargoList) {
    var out = [];
    if (!Array.isArray(cargoList)) return out;
    function pushBox(box, total) {
      if (out.length >= MAX_CARGO_TOTAL) return total;
      if (!box || !hasDims(box)) return total;
      var meta = cargoBoxMeta(box);
      out.push({ box: { w: box.w, d: box.d, h: box.h, id: box.id }, meta: meta, origin: total });
      return total + 1;
    }
    var total = 0;
    for (var i = 0; i < cargoList.length && out.length < MAX_CARGO_TOTAL; i++) {
      var e = cargoList[i];
      if (!e) continue;
      if (typeof e === "object" && !e.qty && typeof e.w === "number") {
        var boxObj = Object.assign({}, e, { id: e.cargoId || e.id || "custom" });
        if (!boxObj.badge) boxObj.badge = boxObj.short || boxObj.name || "추가 짐";
        total = pushBox(boxObj, total);
        continue;
      }
      var id = typeof e === "string" ? e : (e.id || e.cargoId || "");
      var box = cargoById(id);
      if (!box || box.id === "none" || !hasDims(box)) continue;
      var qty = Math.floor(Number(e && typeof e === "object" ? (e.qty != null ? e.qty : 1) : 1));
      if (!(qty > 0)) continue;
      for (var k = 0; k < qty && out.length < MAX_CARGO_TOTAL; k++) {
        total = pushBox(box, total);
      }
    }
    return out;
  }

  /** 개구부(트렁크 문) 통과 — 추가 짐의 가장 작은 단면이 개구부 사각형에 들어가야 통과 */
  function cargoPassesOpening(trunk, fw, fd, fh) {
    if (typeof trunk.openingW !== "number" || typeof trunk.openingH !== "number") return true;
    var s = [fw, fd, fh].sort(function (a, b) { return a - b; });
    var o = [trunk.openingW, trunk.openingH].sort(function (a, b) { return a - b; });
    return s[0] <= o[0] + EPS && s[1] <= o[1] + EPS;
  }

  /** 직사각형 목록에서 used 영역을 빼고 남은 직사각형으로 쪼갠다(MaxRects) */
  function subtractUsedRect(rects, used) {
    var out = [];
    var ux2 = used.x + used.w, uy2 = used.y + used.d;
    for (var i = 0; i < rects.length; i++) {
      var R = rects[i];
      var rx2 = R.x + R.w, ry2 = R.y + R.d;
      if (used.x >= rx2 - EPS || ux2 <= R.x + EPS || used.y >= ry2 - EPS || uy2 <= R.y + EPS) {
        out.push(R);
        continue;
      }
      if (used.x > R.x + EPS) out.push({ x: R.x, y: R.y, w: used.x - R.x, d: R.d, zone: R.zone });
      if (ux2 < rx2 - EPS) out.push({ x: ux2, y: R.y, w: rx2 - ux2, d: R.d, zone: R.zone });
      if (used.y > R.y + EPS) out.push({ x: R.x, y: R.y, w: R.w, d: used.y - R.y, zone: R.zone });
      if (uy2 < ry2 - EPS) out.push({ x: R.x, y: uy2, w: R.w, d: ry2 - uy2, zone: R.zone });
    }
    var pruned = [];
    for (var j = 0; j < out.length; j++) {
      var A = out[j];
      if (A.w <= EPS || A.d <= EPS) continue;
      var skip = false;
      for (var k = 0; k < pruned.length; k++) {
        var B = pruned[k];
        if (B.zone === A.zone && A.x >= B.x - EPS && A.y >= B.y - EPS &&
            A.x + A.w <= B.x + B.w + EPS && A.y + A.d <= B.y + B.d + EPS) { skip = true; break; }
      }
      if (skip) continue;
      var keep = [];
      for (var m = 0; m < pruned.length; m++) {
        var P = pruned[m];
        if (P.zone === A.zone && P.x >= A.x - EPS && P.y >= A.y - EPS &&
            P.x + P.w <= A.x + A.w + EPS && P.y + P.d <= A.y + A.d + EPS) continue;
        keep.push(P);
      }
      keep.push(A);
      pruned = keep;
    }
    return pruned;
  }

  /** 2단 적층 지지면은 딱딱한 하드 캐리어(20·24·28인치)만 허용 — 웨건·기저귀 가방 위에는 쌓지 않는다(v3.36). */
  function canSupportStack(cargoId) {
    return cargoId === "carry20" || cargoId === "carry24" || cargoId === "carry28";
  }

  /**
   * v3.31 — 추가 짐 여러 개(최대 4개)를 트렁크 바닥(z=0)에 먼저 배치하고,
   * 바닥에 안 들어가면 이미 놓인 하드 캐리어 위(2단, z = 아래 짐 높이)에 올려 본다.
   *
   * @param {object} trunk  {w,d,h,openingW?,openingH?}
   * @param {object} perm   유모차 배치 {w,d,h}
   * @param {Array}  cargoList  [{id:"carry20", qty:2}, ...] (또는 box 객체 배열)
   * @param {number} halfMargin  유모차 실사용 여유의 절반(cm) — 유모차와 짐 사이 간격
   * @returns {{status:"fit"|"no"|"na"|"unknown", items:Array, unplaced:Array,
   *            total:number, placedCount:number, stackCount:number, hasStack:boolean, maxTier:number}}
   *
   * items[]: { cargoId,name,label,short,badge,card,spec, x,y,z, fw,fd,fh, tier, support }
   *   x·y = 트렁크 내부(휠하우스 내측) 좌상단 기준 cm, y=0 이 2열 쪽(안쪽)
   *   z = 바닥에서 아래면까지 높이(cm), tier 0 = 바닥 / 1 = 2단
   * unplaced[]: 위 메타 + { deficit, deficitAxis }
   *
   * 단일 아이템(총 1개)은 기존 evaluateCarrier/carrierPlace 결과를 그대로 옮겨 와 하위 호환한다.
   */
  function evaluateCargos(trunk, perm, cargoList, halfMargin) {
    var instances = expandCargoInstances(cargoList);
    var totalN = instances.length;
    var empty = { items: [], unplaced: [], total: 0, placedCount: 0, stackCount: 0, hasStack: false, maxTier: 0 };
    if (!totalN) return Object.assign({ status: "na" }, empty);
    if (!perm) {
      return Object.assign({ status: "na" }, empty, {
        total: totalN,
        unplaced: instances.map(function (inst) {
          return Object.assign({}, inst.meta, { deficit: null, deficitAxis: null });
        })
      });
    }
    if (!hasDims(trunk)) {
      return Object.assign({ status: "unknown" }, empty, {
        total: totalN,
        unplaced: instances.map(function (inst) {
          return Object.assign({}, inst.meta, { deficit: null, deficitAxis: null });
        })
      });
    }

    /* ---- 단일 아이템: 기존 evaluateCarrier + carrierPlace 로 100% 하위 호환 ---- */
    if (totalN === 1) {
      var only = instances[0];
      var legacy = evaluateCarrier(trunk, perm, only.box);
      var res1 = Object.assign({ status: legacy.status, items: [], unplaced: [], total: 1, placedCount: 0,
        stackCount: 0, hasStack: false, maxTier: 0 }, empty, { total: 1 });
      res1.status = legacy.status;
      if (legacy.status === "fit") {
        var spot = carrierPlace(trunk, perm, legacy, typeof halfMargin === "number" ? halfMargin : 0) ||
          { x: 0, y: 0, w: legacy.footprint.w, d: legacy.footprint.d };
        res1.items.push(Object.assign({}, only.meta, {
          uid: "c0", x: spot.x, y: spot.y, z: 0,
          fw: legacy.footprint.w, fd: legacy.footprint.d, fh: legacy.footprint.h,
          tier: 0, support: null
        }));
        res1.placedCount = 1;
      } else if (legacy.status === "no") {
        res1.unplaced.push(Object.assign({}, only.meta, {
          deficit: legacy.deficit, deficitAxis: legacy.deficitAxis
        }));
      }
      return res1;
    }

    /* ---- 다중 아이템: 부피(큰/무거운/바닥 면적이 넓은) 내림차순 ---- */
    var ordered = instances.slice().sort(function (a, b) {
      var va = a.box.w * a.box.d * a.box.h, vb = b.box.w * b.box.d * b.box.h;
      if (Math.abs(vb - va) > 1e-6) return vb - va;
      var aa = a.box.w * a.box.d, ab = b.box.w * b.box.d;
      if (Math.abs(ab - aa) > 1e-6) return ab - aa;
      return a.origin - b.origin;
    });

    /* 자유 바닥 2개 — 유모차 오른쪽(side, 우선) / 유모차 앞쪽(front, 트렁크 전체 폭) */
    var gap = (typeof halfMargin === "number" && isFinite(halfMargin) && halfMargin > 0) ? halfMargin : 0;
    var freeRects = [];
    var sideW = round2(trunk.w - perm.w - gap);
    if (sideW > EPS) {
      freeRects.push({ x: round2(perm.w + gap), y: 0, w: sideW, d: round2(trunk.d), zone: "side" });
    }
    var frontD = round2(trunk.d - perm.d - gap);
    if (frontD > EPS) {
      freeRects.push({ x: 0, y: 0, w: round2(trunk.w), d: frontD, zone: "front" });
    }

    function betterFloor(a, b) {
      if (!b) return true;
      if (a.zoneRank !== b.zoneRank) return a.zoneRank < b.zoneRank;      // 유모차 옆(side) 우선
      if (Math.abs(a.bssf - b.bssf) > 1e-6) return a.bssf < b.bssf;        // 가장 꽉 맞게
      if (Math.abs(a.bssf2 - b.bssf2) > 1e-6) return a.bssf2 < b.bssf2;
      if (Math.abs(a.fh - b.fh) > 1e-6) return a.fh < b.fh;                // 낮게 눕는 배치 선호
      if (Math.abs(a.waste - b.waste) > 1e-6) return a.waste < b.waste;
      return false;
    }
    function betterStack(a, b) {
      if (!b) return true;
      if (Math.abs(a.bssf - b.bssf) > 1e-6) return a.bssf < b.bssf;
      if (Math.abs(a.bssf2 - b.bssf2) > 1e-6) return a.bssf2 < b.bssf2;
      if (Math.abs(a.fh - b.fh) > 1e-6) return a.fh < b.fh;
      if (Math.abs(a.z - b.z) > 1e-6) return a.z < b.z;
      return a.supportIdx < b.supportIdx;
    }

    /** 한 순서(order)로 탐색·적재한 결과 — freeRects 를 새로 복사해 독립적으로 계산한다 */
    function packOrder(order) {
      var rects = freeRects.map(function (r) { return { x: r.x, y: r.y, w: r.w, d: r.d, zone: r.zone }; });
      var placed = [];
      var unplaced = [];
      var stackCount = 0;

      order.forEach(function (inst, idx) {
      var box = inst.box;
      var dims = [box.w, box.d, box.h];
      var meta = inst.meta;
      var uid = "c" + idx;
      var best = null;
      var bestRectIdx = -1;

      /* (A) 바닥(z=0) 우선 탐색 */
      for (var ri = 0; ri < rects.length; ri++) {
        var R = rects[ri];
        for (var pi = 0; pi < PERM_INDEX.length; pi++) {
          var p = PERM_INDEX[pi];
          var fw = dims[p[0]], fd = dims[p[1]], fh = dims[p[2]];
          if (fh > trunk.h + EPS) continue;
          if (fw > R.w + EPS || fd > R.d + EPS) continue;
          if (!cargoPassesOpening(trunk, fw, fd, fh)) continue;
          var cx = R.x;
          var cy = R.zone === "side" ? (R.y + R.d - fd) : R.y;
          if (cx < R.x) cx = R.x;
          if (cy < R.y) cy = R.y;
          if (cx + fw > R.x + R.w + EPS) cx = R.x + R.w - fw;
          if (cy + fd > R.y + R.d + EPS) cy = R.y + R.d - fd;
          var cand = {
            x: cx, y: cy, fw: fw, fd: fd, fh: fh, z: 0, tier: 0,
            zoneRank: R.zone === "side" ? 0 : 1,
            bssf: Math.min(R.w - fw, R.d - fd),
            bssf2: Math.max(R.w - fw, R.d - fd),
            waste: R.w * R.d - fw * fd
          };
          if (betterFloor(cand, best)) { best = cand; bestRectIdx = ri; }
        }
      }

      if (best) {
        var item0 = Object.assign({}, meta, {
          uid: uid, x: round2(best.x), y: round2(best.y), z: 0,
          fw: best.fw, fd: best.fd, fh: best.fh,
          tier: 0, support: null, hasTop: false
        });
        placed.push(item0);
        rects = subtractUsedRect(rects, { x: item0.x, y: item0.y, w: best.fw, d: best.fd });
        return;
      }

      /* (B) 2단 적층 — 바닥에 놓인 하드 캐리어 위만(유모차·웨건·기저귀 가방 제외). 한 지지면 위에는 1개만 */
      var bestS = null;
      for (var si = 0; si < placed.length; si++) {
        var S = placed[si];
        if (S.tier !== 0 || S.hasTop) continue;
        if (!canSupportStack(S.cargoId)) continue;
        for (var pj = 0; pj < PERM_INDEX.length; pj++) {
          var q = PERM_INDEX[pj];
          var sfw = dims[q[0]], sfd = dims[q[1]], sfh = dims[q[2]];
          if (sfw > S.fw + EPS || sfd > S.fd + EPS) continue;
          var z0 = S.z + S.fh;
          if (z0 + sfh > trunk.h + EPS) continue;
          if (!cargoPassesOpening(trunk, sfw, sfd, sfh)) continue;
          var sc = {
            x: S.x + (S.fw - sfw) / 2, y: S.y + (S.fd - sfd) / 2, z: z0,
            fw: sfw, fd: sfd, fh: sfh, tier: 1, support: S.uid, supportIdx: si,
            bssf: Math.min(S.fw - sfw, S.fd - sfd),
            bssf2: Math.max(S.fw - sfw, S.fd - sfd),
            waste: S.fw * S.fd - sfw * sfd,
            supportZ: S.z
          };
          if (betterStack(sc, bestS)) bestS = sc;
        }
      }

      if (bestS) {
        var item1 = Object.assign({}, meta, {
          uid: uid, x: round2(bestS.x), y: round2(bestS.y), z: round2(bestS.z),
          fw: bestS.fw, fd: bestS.fd, fh: bestS.fh,
          tier: 1, support: bestS.support, hasTop: false
        });
        placed[bestS.supportIdx].hasTop = true;
        placed.push(item1);
        stackCount++;
        return;
      }

      /* 어느 곳에도 못 들어감 — 부족 사유(가장 가까운 부족분) 계산 */
      var bestDef = null;
      function considerDef(RW, RD, AH) {
        for (var di = 0; di < PERM_INDEX.length; di++) {
          var dp = PERM_INDEX[di];
          var dfw = dims[dp[0]], dfd = dims[dp[1]], dfh = dims[dp[2]];
          var oW = Math.max(0, dfw - RW), oD = Math.max(0, dfd - RD), oH = Math.max(0, dfh - AH);
          var sh = Math.max(oW, oD, oH);
          if (sh <= EPS) continue;
          var axis = oH >= Math.max(oW, oD) - 1e-9 ? "h" : (oW >= oD ? "w" : "d");
          if (!bestDef || sh < bestDef.raw - 1e-9) bestDef = { raw: sh, deficit: round1(sh), axis: axis };
        }
      }
      for (var fi = 0; fi < rects.length; fi++) {
        considerDef(rects[fi].w, rects[fi].d, trunk.h);
      }
      for (var sj = 0; sj < placed.length; sj++) {
        var SP = placed[sj];
        if (SP.tier !== 0 || SP.hasTop || !canSupportStack(SP.cargoId)) continue;
        considerDef(SP.fw, SP.fd, Math.max(0, trunk.h - (SP.z + SP.fh)));
      }
      var deficit = bestDef ? bestDef.deficit : null;
      var deficitAxis = bestDef ? bestDef.axis : null;
      if (!bestDef && (typeof trunk.openingW === "number" && typeof trunk.openingH === "number")) {
        /* 자유 공간은 있으나 개구부를 통과할 방향이 없는 경우 */
        var opSorted = [trunk.openingW, trunk.openingH].sort(function (a, b) { return a - b; });
        var dimSorted = dims.slice().sort(function (a, b) { return a - b; });
        var opShort = Math.max(0, dimSorted[0] - opSorted[0], dimSorted[1] - opSorted[1]);
        if (opShort > EPS) { deficit = round1(opShort); deficitAxis = "h"; }
      }
      unplaced.push(Object.assign({}, meta, {
        uid: uid, deficit: deficit, deficitAxis: deficitAxis,
        reason: deficit != null && deficitAxis ? (AXIS_KO[deficitAxis] + " " + fmtNum(deficit) + "cm 부족") : "공간 부족"
      }));
      });

      return {
        items: placed,
        unplaced: unplaced,
        total: totalN,
        placedCount: placed.length,
        stackCount: stackCount
      };
    }

    /* 기본은 부피 내림차순. 일부가 못 들어가면 작은 것부터의 역순도 한 번 시도해
       더 많이 들어가는 쪽을 고른다 — 큰 짐 하나가 앞 공간을 차지해 작은 짐 2개가 밀리는
       비단조(3개 적재 → 큰 짐 추가 시 2개 적재)를 막기 위해서다. */
    var packed = packOrder(ordered);
    if (packed.unplaced.length && totalN > 1) {
      var alt = packOrder(ordered.slice().reverse());
      if (alt.placedCount > packed.placedCount) packed = alt;
    }
    return {
      status: packed.unplaced.length ? "no" : "fit",
      items: packed.items,
      unplaced: packed.unplaced,
      total: totalN,
      placedCount: packed.placedCount,
      stackCount: packed.stackCount,
      hasStack: packed.stackCount > 0,
      maxTier: packed.stackCount > 0 ? 1 : 0
    };
  }

  /**
   * v3.25 — 브랜드 영문 표기. `bugaboo`·`joolz`·`nuna` 처럼 영문으로 쳐도 같은 유모차가 걸리게
   * app.js 안에서만 매핑합니다(data.js 는 건드리지 않음). 한 브랜드에 여러 표기가 있으면 모두 넣습니다
   * (뉴나 ↔ 누나 ↔ nuna, 스토케 요요 ↔ babyzen yoyo).
   */
  var BRAND_EN = {
    "부가부": ["bugaboo"],
    "스토케": ["stokke", "babyzen", "yoyo"],
    "리안": ["ryan", "rhean"],
    "잉글레시나": ["inglesina"],
    "에그": ["egg"],
    "줄즈": ["joolz"],
    "싸이벡스": ["cybex"],
    "뉴나": ["nuna", "누나"],
    "실버크로스": ["silvercross"],
    "오이스터": ["oyster"],
    "조이": ["joie"],
    "맥시코시": ["maxi cosi", "maxicosi"],
    "해밀턴": ["hamilton"],
    "와이업": ["whyup", "why up"],
    "페도라": ["fedora"],
    "업패베이비": ["uppababy"],
    "두나": ["doona"],
    "에이블": ["able"],
    "삼천리": ["samchully", "samtrike"],
    "타보": ["tavo", "nuvy", "nuvytavo"],
    "올보르": ["aalborg"],
    "순성": ["soonsung"],
    "베이비조거": ["baby jogger", "babyjogger"]
  };

  /**
   * 검색용 문자열 — 브랜드·모델·별칭 + 영문 브랜드 + id 영문 슬러그(bugaboo-fox5 → "bugaboo fox5").
   * 슬러그를 같이 넣어 두면 `fox5`·`dragonfly`·`aer2` 같은 영문 모델명도 모델마다 따로 적지 않아도 걸립니다.
   */
  function strollerHaystack(stroller) {
    if (!stroller) return "";
    var brand = String(stroller.brand || "");
    var en = BRAND_EN[brand] || [];
    var slug = String(stroller.id || "").replace(/-/g, " ");
    var aliases = Array.isArray(stroller.aliases) ? stroller.aliases.join(" ") : "";
    return (brand + " " + (stroller.model || "") + " " + aliases + " " + slug + " " + en.join(" "))
      .toLowerCase();
  }

  /** 검색어를 공백·하이픈 없이 붙인 한 덩어리 — "줄즈에어2" ↔ "줄즈 에어 2", "maxi-cosi" ↔ "maxi cosi" */
  function compactSearch(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/[\s\-]+/g, "");
  }

  /**
   * 유모차 이름 검색 — ① 모델명·브랜드명에 검색어 토큰이 모두 들어 있거나
   * ② 띄어쓰기를 지운 문자열이 통째로 들어 있으면 매칭(v3.25).
   * ② 덕분에 "줄즈에어2", "오이스터 4", "트래블LX" 처럼 띄어쓰기가 달라도 같은 유모차가 잡힙니다.
   */
  function strollerMatchesQuery(stroller, q) {
    q = String(q == null ? "" : q).trim().toLowerCase();
    if (!q) return true;
    if (!stroller) return false;
    /* aliases: 브랜드/모델의 다른 표기(예: 누나 ↔ 뉴나, 영문명)도 같은 결과로 잇습니다. */
    var hay = strollerHaystack(stroller);
    var words = null;
    var tokens = q.split(/\s+/).filter(Boolean);
    var all = true;
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      var hit;
      if (/^[a-z0-9]$/.test(tok)) {
        /* 한 글자 영문·숫자는 단어 단위로만 — '익스플로리 X' 가 'xplory' 의 x 에 걸리지 않게 */
        if (!words) words = hay.split(" ");
        hit = words.indexOf(tok) !== -1;
      } else {
        hit = hay.indexOf(tok) !== -1;
      }
      if (!hit) { all = false; break; }
    }
    if (all) return true;
    var cq = compactSearch(q);
    if (!cq) return false;
    return compactSearch(hay).indexOf(cq) !== -1;
  }

  /** 검색어만으로 매칭되는 유모차(다른 필터는 무시) — 시트 목록과 안내가 함께 씁니다 */
  function strollerQueryMatches(q) {
    var s = String(q == null ? "" : q).trim();
    if (!s) return [];
    return DATA.strollers.filter(function (x) { return strollerMatchesQuery(x, s); });
  }

  /**
   * 목록에서 고른 유모차의 검색어 — 보통 "브랜드 모델"이지만, 모델명이 이미 브랜드로 시작하면
   * 모델만 쓴다(오이스터 · "오이스터 오이스터4" 같은 겹침을 만들지 않음).
   */
  function strollerQueryLabel(stroller) {
    if (!stroller) return "";
    var brand = String(stroller.brand || "").trim();
    var model = String(stroller.model || "").trim();
    if (!brand) return model;
    if (!model) return brand;
    if (compactSearch(model).indexOf(compactSearch(brand)) === 0) return model;
    return brand + " " + model;
  }

  /**
   * 이 유모차를 결과에서 가리는 필터 이름들 — 시트 목록의 `필터 풀고 찾기` 판단에 씁니다.
   * 캐리어(추가 짐) 필터는 트렁크 판정이 필요해서 여기서는 다루지 않고, 실제 결과 집합으로 따로 봅니다.
   */
  function filtersBlockingStroller(stroller, filters) {
    var f = filters || {};
    var out = [];
    if (!stroller) return out;
    if (f.type && f.type !== "전체" && stroller.type !== f.type) out.push("유형");
    if (typeof f.maxWeight === "number" && stroller.weight > f.maxWeight) out.push("무게");
    if (typeof f.maxPrice === "number" &&
        (typeof stroller.price !== "number" || stroller.price > f.maxPrice)) out.push("가격");
    return out;
  }

  function matchesFilters(stroller, filters) {
    filters = filters || {};
    if (filters.query && !strollerMatchesQuery(stroller, filters.query)) return false;
    if (filters.type && filters.type !== "전체" && stroller.type !== filters.type) return false;
    if (typeof filters.maxWeight === "number" && stroller.weight > filters.maxWeight) return false;
    if (typeof filters.maxPrice === "number") {
      if (typeof stroller.price !== "number" || stroller.price > filters.maxPrice) return false;
    }
    return true;
  }

  /* ---------- 판매 상태 (구매 가능한 모델을 먼저 보여 주기 위한 기준) ---------- */

  /**
   * 판매 상태: "on"(판매 중) | "soldout"(판매처 품절) | "discontinued"(국내 단종).
   * 데이터에 availability 가 없으면 가격 라벨로 판단합니다.
   */
  function purchaseState(s) {
    if (!s) return "on";
    if (s.availability === "discontinued" || s.availability === "soldout") return s.availability;
    var label = String(s.priceLabel || "");
    if (label.indexOf("단종") !== -1) return "discontinued";
    if (label.indexOf("품절") !== -1) return "soldout";
    return "on";
  }

  function isBuyable(s) {
    return purchaseState(s) === "on";
  }

  function availabilityLabel(s) {
    var st = purchaseState(s);
    if (st === "discontinued") return "국내 단종";
    if (st === "soldout") return "판매처 품절";
    return "";
  }

  /**
   * 정렬: 판매 중인 모델 → 최소 여유 큰 순 → 가벼운 순 → 싼 순.
   * 가장 작고 가벼운 단종 모델이 늘 1등이 되던 문제를 막습니다(구매할 수 없는 모델은 뒤로).
   */
  function sortByFit(a, b) {
    var ab = isBuyable(a.stroller) ? 0 : 1;
    var bb = isBuyable(b.stroller) ? 0 : 1;
    if (ab !== bb) return ab - bb;
    if (b.fit.clearance !== a.fit.clearance) return (b.fit.clearance || 0) - (a.fit.clearance || 0);
    if (a.stroller.weight !== b.stroller.weight) return a.stroller.weight - b.stroller.weight;
    var ap = typeof a.stroller.price === "number" ? a.stroller.price : Infinity;
    var bp = typeof b.stroller.price === "number" ? b.stroller.price : Infinity;
    return ap - bp;
  }

  function normalizeSort(value) {
    return ["clearance", "weight", "price"].indexOf(value) >= 0 ? value : "clearance";
  }
  function sortByPreference(a, b, preference) {
    var ab = isBuyable(a.stroller) ? 0 : 1, bb = isBuyable(b.stroller) ? 0 : 1;
    if (ab !== bb) return ab - bb;
    var key = normalizeSort(preference);
    if (key !== "clearance") {
      var av = typeof a.stroller[key] === "number" && isFinite(a.stroller[key]) ? a.stroller[key] : Infinity;
      var bv = typeof b.stroller[key] === "number" && isFinite(b.stroller[key]) ? b.stroller[key] : Infinity;
      if (av !== bv) return av - bv;
    }
    return sortByFit(a, b);
  }

  /**
   * 베스트 매치 = "이 트렁크에서 살 수 있는 것 중 가장 여유".
   * 판매 중인 모델이 하나도 없을 때만 단종·품절 모델을 올리고, 배지로 구매 불가를 밝힙니다.
   */
  function pickHero(res) {
    if (!res) return null;
    var fits = (res.roomy || []).concat(res.tight || []);
    var i;
    for (i = 0; i < fits.length; i++) {
      if (isBuyable(fits[i].stroller)) return fits[i];
    }
    return fits[0] || null;
  }

  /**
   * 트렁크 + 필터 → { roomy, tight, no, unknown, total, filteredOut, carrierBlocked }
   * 각 row: { stroller, fit, carrier, carrierAlt }
   */
  /** filters/cargoId/cargos → 정규화된 다중 추가 짐 목록 */
  function cargoListForFilters(filters) {
    filters = filters || {};
    if (Array.isArray(filters.cargos)) return normalizeCargoList(filters.cargos);
    if (filters.cargo !== undefined) {
      if (!filters.cargo) return [];
      var cid0 = typeof filters.cargo === "string" ? filters.cargo : (filters.cargo.id || "");
      if (!cid0 || cid0 === "none") return [];
      return normalizeCargoList([{ id: cid0, qty: 1 }]);
    }
    if (filters.cargoId !== undefined) {
      if (!filters.cargoId || filters.cargoId === "none") return [];
      return normalizeCargoList([{ id: filters.cargoId, qty: 1 }]);
    }
    return normalizeCargoList([{ id: DEFAULT_CARGO_ID, qty: 1 }]);
  }

  // Keep the established automatic placement when it fits every selected item.
  // Otherwise try each valid stroller orientation using the same cargo evaluator.
  // Never turn an interior failure into a fit or claim that a doorway is verified.
  function evaluateFitWithCargo(trunk, stroller, opts, cargoList) {
    opts = opts || {};
    var base = evaluateFit(trunk, stroller, opts);
    if (normalizePose(opts.pose) !== "auto" || opts.rotated ||
        base.status !== "fit" || !cargoList || !cargoList.length) return base;
    var margin = fitMargin(stroller, base);
    if (evaluateCargos(trunk, base.perm, cargoList, margin / 2).status === "fit") return base;
    var dims = [stroller.w, stroller.d, stroller.h], best = null;
    PERM_INDEX.forEach(function (p) {
      var perm = { w: dims[p[0]], d: dims[p[1]], h: dims[p[2]] };
      if (samePerm(perm, base.perm) || perm.w > trunk.w + EPS ||
          perm.d > trunk.d + EPS || perm.h > trunk.h + EPS) return;
      if (evaluateCargos(trunk, perm, cargoList, margin / 2).status !== "fit") return;
      var clear = { w: Math.max(0, round1(trunk.w - perm.w)),
        d: Math.max(0, round1(trunk.d - perm.d)), h: Math.max(0, round1(trunk.h - perm.h)) };
      var clearance = Math.min(clear.w, clear.d, clear.h);
      var slack = clear.w + clear.d + clear.h;
      if (!best || clearance > best.clearance + EPS ||
          (Math.abs(clearance - best.clearance) <= EPS && slack > best.slack + EPS)) {
        best = { perm: perm, clear: clear, clearance: clearance, slack: slack };
      }
    });
    if (!best) return base;
    return Object.assign({}, base, { perm: best.perm, clear: best.clear,
      clearance: best.clearance, rating: best.clearance >= margin - EPS ? "roomy" : "tight",
      cargoOptimized: true });
  }

  function buildResults(trunk, strollers, filters, pose, rotated) {
    filters = filters || {};
    var poseId = normalizePose(pose);
    var rot = !!rotated;
    var cargoList = cargoListForFilters(filters);
    var cargo = cargoList.length ? activeCargoById(cargoList[0].id) : null;
    var cargoEmpty = evaluateCargos(trunk, null, [], 0);
    var pool = strollers.filter(function (s) { return matchesFilters(s, filters); });
    var roomy = [], tight = [], no = [], unknown = [];
    var carrierBlocked = 0;

    pool.forEach(function (s) {
      var fit = evaluateFitWithCargo(trunk, s, { pose: poseId, rotated: rot }, cargoList);
      var carrier = cargo ? evaluateCarrier(trunk, fit.perm, cargo) : evaluateCarrier(trunk, null, cargoById("none"));
      var cargos = cargoList.length
        ? evaluateCargos(trunk, fit.perm, cargoList, fitMargin(s, fit) / 2)
        : cargoEmpty;
      var row = {
        stroller: s,
        fit: fit,
        cargo: cargo,
        cargoList: cargoList,
        carrier: carrier,
        cargos: cargos,
        carrierAlt: cargo && carrier.status === "no" ? carrierFitsOtherOrientation(trunk, s, fit.perm, cargo) : false
      };

      if (fit.status === "unknown") { unknown.push(row); return; }
      if (filters.carrierOnly && cargoList.length && cargos.status !== "fit") {
        if (fit.status === "fit") carrierBlocked++;
        return;
      }

      if (fit.status === "fit" && fit.rating === "roomy") roomy.push(row);
      else if (fit.status === "fit") tight.push(row);
      else no.push(row);
    });

    roomy.sort(function (a,b) { return sortByPreference(a,b,filters.sort); });
    tight.sort(function (a,b) { return sortByPreference(a,b,filters.sort); });
    no.sort(function (a, b) {
      var ad = a.fit.deficit === null ? 999 : a.fit.deficit;
      var bd = b.fit.deficit === null ? 999 : b.fit.deficit;
      return ad - bd;
    });

    return {
      roomy: roomy,
      tight: tight,
      no: no,
      unknown: unknown,
      total: pool.length,
      filteredOut: strollers.length - pool.length,
      carrierBlocked: carrierBlocked
    };
  }

  /**
   * 나란히 비교(최대 3종)용 행 데이터 — 현재 필터·검색과 무관하게
   * 지금 트렁크·추가 짐으로 다시 판정합니다. 없는 id·중복은 건너뜁니다.
   */
  function strollerById(id) {
    if (!id) return null;
    for (var i = 0; i < DATA.strollers.length; i++) {
      if (DATA.strollers[i].id === id) return DATA.strollers[i];
    }
    return null;
  }

  /**
   * 나란히 비교용 행 — cargoId 문자열(기존) 또는 다중 목록 [{id,qty}] 을 받는다.
   */
  function buildCompareRows(ids, trunk, cargoId, pose, rotated) {
    var out = [];
    var seen = {};
    var poseId = normalizePose(pose);
    var rot = !!rotated;
    var list = Array.isArray(ids) ? ids : [];
    var cargoList;
    if (Array.isArray(cargoId)) cargoList = normalizeCargoList(cargoId);
    else if (cargoId === "none" || cargoId === null) cargoList = [];
    else cargoList = normalizeCargoList([{ id: cargoId || DEFAULT_CARGO_ID, qty: 1 }]);
    var cargo = cargoList.length ? activeCargoById(cargoList[0].id) : null;
    var cargoEmpty = evaluateCargos(trunk, null, [], 0);
    for (var i = 0; i < list.length && out.length < COMPARE_MAX; i++) {
      var id = list[i];
      if (!id || seen[id]) continue;
      var s = strollerById(id);
      if (!s) continue;
      seen[id] = true;
      var fit = evaluateFitWithCargo(trunk, s, { pose: poseId, rotated: rot }, cargoList);
      var carrier = cargo ? evaluateCarrier(trunk, fit.perm, cargo)
        : evaluateCarrier(trunk, null, cargoById("none"));
      var cargos = cargoList.length
        ? evaluateCargos(trunk, fit.perm, cargoList, fitMargin(s, fit) / 2)
        : cargoEmpty;
      out.push({
        stroller: s,
        fit: fit,
        cargo: cargo,
        cargoList: cargoList,
        carrier: carrier,
        cargos: cargos,
        carrierAlt: cargo && carrier.status === "no" ? carrierFitsOtherOrientation(trunk, s, fit.perm, cargo) : false
      });
    }
    return out;
  }

  /* ---------------- 문구 ---------------- */

  function fmtNum(n) {
    if (typeof n !== "number" || !isFinite(n)) return "–";
    return Number.isInteger(n) ? String(n) : String(round1(n));
  }

  function fmtPrice(n) {
    if (typeof n !== "number") return "가격 미확인";
    if (n >= 10000) {
      var man = round1(n / 10000);
      return man.toLocaleString("ko-KR") + "만원";
    }
    return n.toLocaleString("ko-KR") + "원";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /**
   * 카드에 남기는 문장은 "주의 1줄"뿐입니다.
   * 판정은 배지가, 수치는 칩이, 캐리어는 배지가 이미 말하므로 여유/빠듯함 카드는 문장을 쓰지 않습니다.
   * (빠듯함은 배지 옆 한 줄 라벨 "시트·바퀴 간섭 주의"가 대신합니다.)
   */
  function commentFor(row, opts) {
    var fit = row.fit;
    opts = opts || {};
    if (fit.status === "unknown") return "내부 치수 미확인 — 직접 입력하면 바로 판정";
    if (fit.rating === "no") {
      if (fit.rotated && fit.baseStatus === "fit") {
        return "90° 회전하면 " + AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족 — 회전을 풀면 들어감";
      }
      var prefix = AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
      if (normalizePose(fit.pose) !== "auto" || fit.rotated) {
        return prefix + " — 이 자세로는 적재 불가 · 자동 자세로 확인";
      }
      return prefix + " — 어떤 방향으로도 들어가지 않음";
    }
    return "";
  }

  /* ---------------- 도면(SVG) ---------------- */

  /*
   * v3.16 — 스튜디오 라이트(Studio Light) 팔레트
   * 도면 박스를 딥 네이비 블루프린트에서 밝은 스튜디오 배경(#F8FAFC~#F1F5F9)으로 바꾸고,
   * 차체·유모차·캐리어를 실사 참고 이미지처럼 컬러 입체 일러스트로 그립니다.
   * 바닥 매트는 참고 사진처럼 다크 차콜(#0A2030)을 유지해 적재 공간이 또렷하게 보입니다.
   * 글자·치수선은 밝은 배경용 고대비 잉크(#191F28 / #4E5968), 판정색은
   * 여유 #047857 · 빠듯 #D97706 · 불가 #DC2626 으로 바꿉니다.
   */
  var DIAG = {
    studioTop: "#F8FAFC",
    studioBot: "#EEF2F6",
    floor: "#0A2030",
    floorHi: "#16324A",
    grid: "rgba(203,213,225,.20)",
    wall: "#171E28",
    frame: "#CBD5E1",
    dim: "#4E5968",
    ink: "#191F28",
    carrier: "#B45309",
    carrierLine: "#92400E",
    opening: "#DC2626",
    buffer: "#EA580C"
  };

  /* v3.41 — 유모차 박스 안쪽은 상태 색의 아주 옅은 반투명 채움(7~8%) — 남는 여백이 '빈 공간'이 아니라
     '이 유모차가 차지하는 부피'로 읽히게 한다. 예전 10~12%보다 한 단계 은은하게 내렸다. */
  var CUT_FILL_ALPHA = { roomy: 0.07, tight: 0.08, no: 0.07 };
  var DIAG_TONE = {
    roomy: { fill: "rgba(4,120,87,.07)", stroke: "#047857", ink: "#065F46" },
    tight: { fill: "rgba(217,119,6,.08)", stroke: "#D97706", ink: "#92400E" },
    no: { fill: "rgba(220,38,38,.07)", stroke: "#DC2626", ink: "#991B1B" }
  };

  /*
   * 컬러 일러스트 재료 — 참고 이미지(펄화이트 SUV + 올리브 유모차 + 머스타드 캐리어)의
   * 색을 그대로 옮긴 벡터 팔레트. 판정·치수 계산에는 쓰이지 않는 배경 레이어 전용입니다.
   */
  var CARC = {
    bodyHi: "#FFFFFF", bodyMid: "#F4F7FA", bodyLo: "#DCE4EC", bodyEdge: "#B9C6D4",
    bodyShade: "#C7D3E0", bodyDeep: "#AFC0D0",
    glassHi: "#E6EEF6", glassMid: "#AEC2D4", glassLo: "#7C93A9",
    charcoal: "#2B333D", charcoalHi: "#3E4854", charcoalLo: "#171D24",
    rubber: "#12181F", sealHi: "#39424D",
    lampHi: "#F87171", lampMid: "#DC2626", lampLo: "#7F1D1D",
    bumpHi: "#4B5563", bumpMid: "#333B45", bumpLo: "#1F262E",
    skid: "#CBD3DB", skidLo: "#9AA6B2",
    tire: "#242A31", tireLo: "#141A1F", tireHi: "#39414A",
    silver: "#C8D2DC", silverHi: "#E8EEF3",
    sage: "#93A97C", sageHi: "#B7C89E", sageLo: "#6C8055",
    gold: "#E9B63C", goldHi: "#F7D97E", goldLo: "#B9820F",
    frame: "#39413C", steel: "#D7DEE4",
    navy: "#31445C", coral: "#E8795E", olive: "#6E7A4B"
  };

  /* ---------------- 고정 축척 기준 캔버스(Fixed World Scale) ----------------
   * v3.15 — 차급에 따른 실제 크기 차이가 도면 크기로 바로 보이도록, 모든 차종을 같은
   * cm→px 배율로 그리고 캔버스(vw·vh)도 하나로 고정합니다.
   *   · planW/planD : 위에서 보기 — 차체 외곽 최대 폭, 기본(첫) 시트 상태 기준 최대 깊이
   *   · rearW       : 뒤에서 보기 — 차체 외곽(좌우 측면 라인 포함) 최대 폭
   *   · rearTop/Bot : 뒤에서 보기 — 바닥 기준선 위(루프)·아래(범퍼) 최대 높이
   * 기준값은 data.js 전 차종·전 유모차의 실측 범위에서 뽑습니다(데이터가 늘면 자동 반영).
   * 차체는 가로 중앙 + 바닥(입구) 기준선에 맞춰 놓고, 기준을 넘는 입력(2열 폴딩 175~187cm
   * 같은 깊은 시트 모드, 직접 입력한 특대 차량)만 배율을 유지한 채 도면을 그 방향으로 더
   * 길게 그립니다 — 큰 차가 작게 그려지던 문제를 없애기 위한 선택입니다.
   */
  /* 위에서 보기 여백 — 아래(b)는 AI 사진의 범퍼 띠 + 치수·방향 라벨 자리로 넉넉히 두고,
     위쪽은 사진의 시트 띠가 필요하면 캔버스가 그만큼 위로 자란다(입구 기준선은 b 로 고정). */
  var PLAN_PAD = { l: 30, r: 16, t: 16, b: 78, bCompact: 48 };
  var PLAN_MAXW = 360, PLAN_MAXH = 360;
  /* v3.42 — 뒤에서 보기 캔버스 여백 균형: v3.41의 4 / 6 은 열린 테일게이트 위·모델명 라벨 아래가
     너무 바짝 붙어 답답했고, v3.40의 9 / 34 는 아래가 휑했다. 그 중간의 숨통 트이는 정도로
     위(t)는 열린 테일게이트 위, 아래(b)는 모델명 라인 아래 여백을 14 / 14 로 맞춘다.
     기준 축척은 폭 제약(1.349 px/cm)으로 정해지므로 높이 여백을 늘려도 배율·캔버스 폭은 그대로다. */
  var REAR_PAD = { l: 16, r: 24, t: 14, b: 14 };
  var REAR_MAXW = 340, REAR_MAXH = 560;

  /* v3.38 — 기준 캔버스(v3.34 수준) 상한.
   * v3.35 에서 스타리아(122.4×128.1)·트래버스(폭 134)·모하비·폴스타 4 처럼 기준 캔버스를 넘는
   * 차종이 들어오면서 전 차종 고정 배율이 1.349 → 1.139 px/cm 로 15% 작아졌다.
   * 2열 폴딩 깊이(187cm)를 worldRefs 밖에서 개별 캔버스로 처리하던 것과 같은 방식으로,
   * 기준 캔버스는 일반 차급(카니발 KA4 폭·깊이, 레이 높이, XC90 폭·SM5 범퍼)의 v3.34 값에서
   * 멈추고, 이를 넘는 차종은 renderPlanSVG / renderRearSVG 가 배율을 유지한 채
   * 자기 SVG 캔버스(vw·vh·viewBox)만 넓혀서 잘리지 않게 그린다. */
  var REF_CAP = {
    planW: 184.3, planD: 132, maxDefD: 127,
    rearW: 222.4, rearTop: 218.2, rearBot: 80
  };

  var WORLD = null;
  function worldRefs() {
    if (WORLD) return WORLD;
    var cars = (DATA && DATA.cars) || [];
    var strollers = (DATA && DATA.strollers) || [];
    var wallT = 5.4, topRim = 4.6;
    var maxOuterW = 0, maxTop = 0, maxBot = 0, maxDefD = 0, maxAnyD = 0, maxDrawW = 0;
    var maxStrollerW = 0, maxStrollerD = 0, maxStrollerH = 0;
    var maxPhotoW = 0, maxPhotoTop = 0, maxPhotoBot = 0;
    /* 위에서 보기 — AI 탑뷰 사진의 '차체 전체 폭'(= outerW / 매트 비율)이 가장 넓은 차종 */
    var maxPlanPhotoW = 0;
    cars.forEach(function (c) {
      if (typeof c.w !== "number" || typeof c.h !== "number") return;
      var bt = bodyTypeFor({ segment: c.segment, w: c.w, h: c.h, d: c.d });
      var st = REAR_BODY_STYLE[bt] || REAR_BODY_STYLE.suvM;
      var aw = archWidth(c);
      var drawW = round1(c.w + aw * 2) + wallT * 2;
      maxOuterW = Math.max(maxOuterW, round1(c.w + aw * 2));
      maxTop = Math.max(maxTop, round1(c.h + topRim + st.roof));
      maxBot = Math.max(maxBot, round1(lipCm() + st.bumper));
      var d0 = c.seatModes && c.seatModes.length ? c.seatModes[0].d : c.d;
      if (typeof d0 === "number") { maxDefD = Math.max(maxDefD, d0); maxAnyD = Math.max(maxAnyD, d0); }
      (c.seatModes || []).forEach(function (m) { if (typeof m.d === "number") maxAnyD = Math.max(maxAnyD, m.d); });
      if (typeof c.d === "number") maxAnyD = Math.max(maxAnyD, c.d);
      /* 위에서 보기 AI 사진 — 매트 사각형이 outerW 폭이 되므로 사진 전체 폭은 outerW / open.w */
      var ppk = (typeof planPhotoKey === "function" ? planPhotoKey({ segment: c.segment, w: c.w, h: c.h, d: c.d }) : "3hr");
      var ppp = PLAN_PHOTO[ppk] || PLAN_PHOTO["3hr"];
      if (ppp && ppp.open && ppp.open.w > 0) maxPlanPhotoW = Math.max(maxPlanPhotoW, round1(round1(c.w + aw * 2) / ppp.open.w));
      maxDrawW = Math.max(maxDrawW, round1(drawW + st.side * 2));
      /* AI 차체 사진이 차지하는 폭·높이 — 개구부 폭이 실제 (w + 휠하우스 ×2) 가 되도록
         놓이므로 사진 전체는 그 / open.w 비율만금 커진다(정사각에 가까운 프레임). */
      var ph = TRUNK_PHOTO[bt];
      if (ph && ph.open && ph.open.w > 0) {
        var phW = round1(c.w + aw * 2) / ph.open.w;
        var phH = phW * (ph.h / ph.w) * 1.15;
        maxPhotoW = Math.max(maxPhotoW, phW + 2);
        maxPhotoTop = Math.max(maxPhotoTop, phH * (ph.open.y + ph.open.h) + 2);
        maxPhotoBot = Math.max(maxPhotoBot, phH * (1 - ph.open.y - ph.open.h));
      }
    });
    strollers.forEach(function (x) {
      maxStrollerW = Math.max(maxStrollerW, x.w || 0);
      maxStrollerD = Math.max(maxStrollerD, x.d || 0);
      maxStrollerH = Math.max(maxStrollerH, x.h || 0);
    });
    /* 차종 데이터가 비어 있는 경우의 안전 기본값 */
    if (!(maxOuterW > 0)) maxOuterW = 130;
    if (!(maxTop > 0)) maxTop = 100;
    if (!(maxBot > 0)) maxBot = 12;
    if (!(maxDefD > 0)) maxDefD = 110;
    if (!(maxStrollerW > 0)) maxStrollerW = 60;
    if (!(maxStrollerD > 0)) maxStrollerD = 105;
    if (!(maxStrollerH > 0)) maxStrollerH = 100;

    /* v3.38 — 기준 캔버스 상한(REF_CAP)을 넘는 초대형 차종은 기준 계산에서 제외하고 개별 렌더에서 캔버스를 넓힌다 */
    if (maxDefD > REF_CAP.maxDefD) maxDefD = REF_CAP.maxDefD;
    /* 위에서 보기 — 차체 외곽 폭(또는 AI 사진 전체 폭)과 기본 시트 상태 최대 깊이(+실사용 여유) */
    var planW = Math.min(Math.max(round1(maxOuterW + 5), round1(11 + maxStrollerW + 5 + 3), round1(maxPlanPhotoW + 2)), REF_CAP.planW);
    var planD = Math.min(Math.max(round1(maxDefD + 5), round1(maxStrollerD + 5)), REF_CAP.planD);
    var planScale = Math.min(
      (PLAN_MAXW - PLAN_PAD.l - PLAN_PAD.r) / planW,
      (PLAN_MAXH - PLAN_PAD.t - PLAN_PAD.b) / planD
    );
    /* 뒤에서 보기 — 측면 라인까지 포함한 차체 폭, 루프·범퍼 높이 (AI 차체 사진 크기 포함) */
    var rearW = Math.min(Math.max(maxDrawW || round1(maxOuterW + wallT * 2 + 24), round1(wallT + 11 + maxStrollerW + 5 + 2), maxPhotoW), REF_CAP.rearW);
    var rearTop = Math.min(Math.max(maxTop, round1(maxStrollerH + 5 + 1.8), maxPhotoTop), REF_CAP.rearTop);
    var rearBot = Math.min(Math.max(maxBot, maxPhotoBot), REF_CAP.rearBot);
    var rearScale = Math.min(
      (REAR_MAXW - REAR_PAD.l - REAR_PAD.r) / rearW,
      (REAR_MAXH - REAR_PAD.t - REAR_PAD.b) / round1(rearTop + rearBot)
    );
    WORLD = {
      planW: planW, planD: planD, planScale: planScale,
      rearW: rearW, rearTop: rearTop, rearBot: rearBot, rearScale: rearScale,
      maxDefD: maxDefD, maxAnyD: maxAnyD
    };
    return WORLD;
  }
  function lipCm() { return 3.2; }

  var diagSeq = 0;
  function nextId(prefix) {
    diagSeq += 1;
    return prefix + "-" + diagSeq;
  }
  function f(n) { return Math.round(n * 100) / 100; }
  /* SVG 라벨 폭 추정(v3.28) — 한글(비ASCII) 1.02em · 공백 0.35em · 영숫자·기호 0.62em(bold 기준 여유값).
     흰 배경 칩이 글자보다 짧아 문구가 잘리지 않도록 배경 폭 산출에 쓴다. */
  function estSvgTextW(str, size) {
    var w = 0;
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code > 127) w += size * 1.02;
      else if (str.charAt(i) === " ") w += size * 0.35;
      else w += size * 0.62;
    }
    return w;
  }

  /* ---------- v3.33 추가 짐 캡션 정리 — 슬림 1줄 pill ----------
     얇게 눕힌·낮은 짐 위에서 2줄 큰 캡션(이름+치수)이 실사 몸통을 가리지 않도록
     이름만 담는 작은 1줄 흰 알약(pill)을 그린다. 치수는 data-cargo-spec 속성으로 남는다. */
  var SLIM_PILL = { fs: 7, h: 11, padX: 4 };
  function cargoSlimPillSize(name, opts) {
    opts = opts || {};
    var fs = opts.fs || SLIM_PILL.fs;
    var h = opts.h || SLIM_PILL.h;
    var padX = opts.padX != null ? opts.padX : SLIM_PILL.padX;
    return { fs: fs, h: h, padX: padX, w: Math.round((estSvgTextW(name, fs) + padX * 2) * 10) / 10 };
  }
  function cargoSlimPillSVG(x, y, size, name) {
    var cx = x + size.w / 2;
    return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(size.w) + '" height="' + f(size.h) +
      '" rx="' + f(size.h / 2) + '" fill="rgba(255,255,255,.92)" stroke="rgba(180,83,9,.45)" stroke-width="0.6" data-el="cargo-slim-bg"/>' +
      '<text x="' + f(cx) + '" y="' + f(y + size.h / 2 + size.fs * 0.36) + '" text-anchor="middle" font-size="' + f(size.fs) +
      '" font-weight="700" fill="#1F2937" data-el="cargo-label" data-slim="1">' + escAttr(name) + '</text>';
  }
  function escAttr(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /** 접힌 유모차 아이콘 (24×24 좌표계) */
  function strollerGlyph(cx, cy, size, color, opacity) {
    var k = size / 24;
    return '<g transform="translate(' + f(cx) + " " + f(cy) + ') scale(' + f(k) + ') translate(-12 -12)"' +
      ' fill="none" stroke="' + color + '" stroke-width="' + f(1.6 / (k || 1)) + '"' +
      ' stroke-linecap="round" stroke-linejoin="round" opacity="' + (opacity == null ? 1 : opacity) + '">' +
      '<path d="M4.8 12.6h9.8" />' +
      '<path d="M4.8 12.6V8.6h4.4" />' +
      '<path d="M14.6 12.6 17.8 6.6h2.4" />' +
      '<circle cx="8" cy="16.6" r="2.2" />' +
      '<circle cx="14.4" cy="16.6" r="2.2" />' +
      "</g>";
  }

  /** 캐리어 아이콘 (24×24 좌표계) */
  function carrierGlyph(cx, cy, size, color, opacity) {
    var k = size / 24;
    return '<g transform="translate(' + f(cx) + " " + f(cy) + ') scale(' + f(k) + ') translate(-12 -12)"' +
      ' fill="none" stroke="' + color + '" stroke-width="' + f(1.5 / (k || 1)) + '"' +
      ' stroke-linecap="round" stroke-linejoin="round" opacity="' + (opacity == null ? 1 : opacity) + '">' +
      '<rect x="5.4" y="7.4" width="13.2" height="11" rx="2.2" />' +
      '<path d="M9.6 7.4V5.6h4.8v1.8" />' +
      '<path d="M5.4 12.2h13.2" />' +
      "</g>";
  }

  /** 유모차 자세 — 배치 높이가 가장 짧은 변이면 눕힘, 가장 긴 변이면 세움, 그 사이는 중간 */
  function stanceOf(item, perm) {
    if (!item || !perm) return "flat";
    var dims = [item.w, item.d, item.h];
    var lo = Math.min(dims[0], dims[1], dims[2]);
    var hi = Math.max(dims[0], dims[1], dims[2]);
    /* v3.51 쌍둥이(가로형): 접은 높이(h)가 세로인 자세가 '세우기'(가로 변 w를 세우는 자세가 아니다) */
    if (strollerTypeKey(item) === "twin") {
      if (Math.abs(perm.h - lo) < 1e-6) return "flat";
      if (Math.abs(perm.h - twinUprightH(item)) < 1e-6) return "upright";
      return "mid";
    }
    /* 세 변이 같은 정육면체형은 눕힌 모습(flat)으로 그린다 */
    if (Math.abs(perm.h - lo) < 1e-6) return "flat";
    if (Math.abs(perm.h - hi) < 1e-6) return "upright";
    return "mid";
  }

  /* v3.69 — 위쪽 법선의 자산 이름. 실제 면·회전·좌우 반전은 strollerOrientation에서 결정한다. */
  var PLAN_CUT_BY_STANCE = { upright: "flat", flat: "front", mid: "side" };
  var PLAN_CUT_BY_STANCE_TRIKE = { upright: "flatEnd", flat: "flat", mid: "side" };

  /* v3.41 — 유모차 컷아웃 미세 비율 보정 상한(±15%).
     박스 비율과 그림 비율이 어긋나면 meet 배치가 한 축에 빈 띠를 남긴다.
     그 축 방향으로만 이미지 영역을 최대 1.15배까지 늘려(stretch) 여백을 줄이고,
     1.15배를 넘는 왜곡은 금지한다 — 남는 띠는 정렬(가운데/바닥) 기준으로 남긴다. */
  var CUT_FIT_MAX = 1.15;
  /**
   * 박스(로컬 좌표 x0,y0,bw,bh) 안에 비율 r(가로/세로)인 실사 컷을 meet 로 앉힌 뒤,
   * 남는 축을 최대 CUT_FIT_MAX 배까지 늘리는 변환을 계산한다.
   * align: "center" = 가로·세로 정중앙(xMidYMid) · "bottom" = 가로 중앙·바닥 밀착(xMidYMax)
   * 반환 { sx, sy, transform, fitW, fitH } — 변환이 필요 없으면 transform 은 "".
   */
  function cutPhotoFit(x0, y0, bw, bh, r, align) {
    var fitW, fitH;
    if (!(bw > 0 && bh > 0 && r > 0)) return { sx: 1, sy: 1, transform: "", fitW: bw, fitH: bh };
    if (bw / bh >= r) { fitH = bh; fitW = bh * r; }      /* 높이가 꽉 참 → 좌우에 여백 */
    else { fitW = bw; fitH = bw / r; }                    /* 가로가 꽉 참 → 위아래에 여백 */
    var sx = 1, sy = 1;
    if (fitW < bw - 1e-6) sx = Math.min(bw / fitW, CUT_FIT_MAX);
    if (fitH < bh - 1e-6) sy = Math.min(bh / fitH, CUT_FIT_MAX);
    var cx = align === "left" ? x0 : align === "right" ? x0 + bw : x0 + bw / 2;
    var ay = align === "bottom" ? y0 + bh : y0 + bh / 2;
    var transform = (sx === 1 && sy === 1) ? "" :
      "translate(" + f(cx) + " " + f(ay) + ") scale(" + f(sx) + " " + f(sy) + ") translate(" + f(-cx) + " " + f(-ay) + ")";
    return { sx: sx, sy: sy, transform: transform, fitW: fitW, fitH: fitH };
  }

  function planStrollerTop(cx, cy, cw, ch, compact, opts) {
    opts = opts || {};
    if (opts.item && !opts.vector) {
      var rotated0 = !!opts.rotated;
      var stance0 = opts.stance === "upright" ? "upright" : (opts.stance === "mid" ? "mid" : "flat");
      var p3 = stroller3dProjection(opts.item, opts.perm, stance0, rotated0, "top");
      if (p3) return stroller3dSVG(p3, cx, cy, cw, ch, "top", 1);
      var orientation = strollerOrientation(opts.item, opts.perm || { w: cw, d: ch }, stance0, rotated0);
      var projection = orientation.top;
      var rot90 = projection.angle % 180 !== 0;
      var lw0 = rot90 ? ch : cw, lh0 = rot90 ? cw : ch;
      var cut0 = strollerCutout(opts.item, lw0, lh0, stance0, projection.key);
      var fitTop = cutPhotoFit(cx - lw0 / 2, cy - lh0 / 2, lw0, lh0, cut0.ratio, "center");
      var transform = strollerProjectionTransform(projection, cx, cy);
      var b = [];
      b.push('<g data-el="plan-stroller" data-stance="' + stance0 + '" data-rotated="' + (rotated0 ? "1" : "0") +
        '" data-cutout="' + cut0.key + '" data-stroller-type="' + cut0.type + '" data-cutout-ratio="' + f(cut0.ratio) + '"' +
        ' data-align="' + (cw < ch ? "vertical" : "horizontal") + '" data-rot90="' + (rot90 ? "1" : "0") + '"' +
        ' data-fit-sx="' + f(fitTop.sx) + '" data-fit-sy="' + f(fitTop.sy) + '"' +
        strollerProjectionAttrs(orientation, projection) +
        (transform ? ' transform="' + transform + '"' : "") + ">");
      b.push('<image href="' + cut0.src + '" x="' + f(cx - lw0 / 2) + '" y="' + f(cy - lh0 / 2) + '" width="' + f(lw0) +
        '" height="' + f(lh0) + '" preserveAspectRatio="xMidYMid meet" data-el="plan-stroller-photo"' +
        (fitTop.transform ? ' transform="' + fitTop.transform + '"' : "") + "/>");
      b.push("</g>");
      return b.join("");
    }
    return planStrollerTopVector(cx, cy, cw, ch, compact, opts);
  }

  /**
   * 위에서 본 접힌 유모차 — 벡터 도형(백업, v3.20). 실사 컷아웃이 없을 때만 쓴다.
   *  - flat   : 눕혔을 때 — 캐노피·시트가 넓게 누운 윗면 + 네 바퀴가 네 모서리에 퍼진 모습
   *  - upright : 세웠을 때 — 접힌 프레임 두 줄 + 위에서 본 U자 손잡이 아치 + 모인 바퀴 네 짝
   *  - mid   : 그 사이(중간 변을 높이로) — 눕힘보다 좁은 캐노피·덜 퍼진 바퀴
   * opts.rotated 면 박스 중심으로 90° 돌려 그려서 손잡이·프레임·바퀴 방향이 함께 돌아간다.
   */
  function planStrollerTopVector(cx, cy, cw, ch, compact, opts) {
    opts = opts || {};
    var C = CARC;
    var stance = opts.stance === "upright" ? "upright" : (opts.stance === "mid" ? "mid" : "flat");
    var rotated = !!opts.rotated;
    /* 회전은 박스 중심 기준 90° — 그리기 좌표계는 '회전 전' 박스(lw × lh)로 바꾼다 */
    var lw = rotated ? ch : cw;
    var lh = rotated ? cw : ch;
    var a = [];
    a.push('<g data-el="plan-stroller" data-stance="' + stance + '" data-rotated="' + (rotated ? "1" : "0") + '"' +
      (rotated ? ' transform="rotate(90 ' + f(cx) + " " + f(cy) + ')"' : "") + ">");

    var w0 = Math.max(1.2, Math.min(lw, lh) * 0.07);
    var rx0 = Math.max(1, Math.min(3, Math.min(lw, lh) * 0.06));
    var L = function (u) { return cx + lw * u; };      // -0.5 ~ 0.5 (가로)
    var Dd = function (v) { return cy + lh * v; };     // -0.5 ~ 0.5 (세로: -앞, +입구)

    if (stance === "upright") {
      /* ---- 세우기: 접힌 프레임 상단 단면 ---- */
      var frameW = lw * 0.34;
      var railX = frameW / 2;
      /* 접힌 프레임 두 줄 (세로로 길게) */
      a.push('<path d="M' + f(cx - railX) + " " + f(Dd(-0.37)) + "V" + f(Dd(0.30)) +
        "M" + f(cx + railX) + " " + f(Dd(-0.37)) + "V" + f(Dd(0.30)) +
        '" stroke="' + C.frame + '" stroke-width="' + f(Math.max(1.1, lw * 0.045)) +
        '" stroke-linecap="round" fill="none" data-el="plan-frame"/>');
      /* U자 손잡이 아치 — 입구(뒤) 쪽에서 앞으로 벌어지는 아치 */
      a.push('<path d="M' + f(cx - lw * 0.31) + " " + f(Dd(-0.12)) +
        " Q" + f(cx - lw * 0.30) + " " + f(Dd(0.34)) + " " + f(cx) + " " + f(Dd(0.36)) +
        " Q" + f(cx + lw * 0.30) + " " + f(Dd(0.34)) + " " + f(cx + lw * 0.31) + " " + f(Dd(-0.12)) +
        '" fill="none" stroke="' + C.charcoal + '" stroke-width="' + f(Math.max(1.2, lw * 0.045)) +
        '" stroke-linecap="round" data-el="plan-stroller-handle"/>');
      /* 손잡이 그립 */
      a.push('<rect x="' + f(cx - lw * 0.045) + '" y="' + f(Dd(0.28)) + '" width="' + f(lw * 0.09) + '" height="' + f(Math.max(2, lh * 0.07)) +
        '" rx="' + f(Math.max(1, lw * 0.02)) + '" fill="' + C.charcoalHi + '" data-el="plan-grip"/>');
      /* 접힌 캐노피 롤 — 앞쪽 가로 띠 (라벨 자리를 비워 두고 조금 아래에) */
      a.push('<rect x="' + f(cx - lw * 0.26) + '" y="' + f(Dd(-0.29)) + '" width="' + f(lw * 0.52) + '" height="' + f(lh * 0.15) +
        '" rx="' + f(Math.min(rx0 * 1.5, lh * 0.08)) + '" fill="' + C.sage + '" stroke="' + C.sageLo + '" stroke-width="0.7" data-el="plan-stroller-canopy"/>');
      a.push('<path d="M' + f(cx - lw * 0.22) + " " + f(Dd(-0.215)) + "H" + f(cx + lw * 0.22) +
        '" stroke="' + C.sageHi + '" stroke-width="' + f(Math.max(0.7, lw * 0.02)) + '" stroke-linecap="round" opacity=".85"/>');
      /* 시트 상단 단면 */
      a.push('<rect x="' + f(cx - lw * 0.19) + '" y="' + f(Dd(-0.08)) + '" width="' + f(lw * 0.38) + '" height="' + f(lh * 0.26) +
        '" rx="' + f(Math.min(rx0, lw * 0.07)) + '" fill="' + C.sageHi + '" opacity=".55" stroke="' + C.sageLo + '" stroke-width="0.6" data-el="plan-seat"/>');
      /* 바퀴 4짝 — 프레임 양쪽에 모여 있음 */
      [[-0.42, -0.30], [0.42, -0.30], [-0.42, 0.22], [0.42, 0.22]].forEach(function (pt) {
        a.push('<circle cx="' + f(L(pt[0])) + '" cy="' + f(Dd(pt[1])) + '" r="' + f(Math.max(1.1, w0 * 0.82)) +
          '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.6" data-el="plan-wheel"/>');
      });
      /* 바퀴 축 */
      a.push('<path d="M' + f(L(-0.42)) + " " + f(Dd(-0.30)) + "H" + f(L(0.42)) +
        "M" + f(L(-0.42)) + " " + f(Dd(0.22)) + "H" + f(L(0.42)) +
        '" stroke="' + C.steel + '" stroke-width="0.7" opacity=".9" data-el="plan-axle"/>');
    } else {
      /* ---- 눕히기(flat) / 중간(mid): 누운 윗면 ---- */
      var spread = stance === "mid" ? 0.36 : 0.43;          // 바퀴가 퍼진 정도
      var canopyW = stance === "mid" ? 0.54 : 0.66;
      var canopyH = stance === "mid" ? 0.50 : 0.60;
      /* 유모차 바퀴 4짝 — 네 모서리 */
      [[-spread, -0.38], [spread, -0.38], [-spread, 0.36], [spread, 0.36]].forEach(function (pt) {
        a.push('<circle cx="' + f(L(pt[0])) + '" cy="' + f(Dd(pt[1])) + '" r="' + f(w0) +
          '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.6" data-el="plan-wheel"/>');
      });
      /* 접힌 차체 — 세이지 캐노피(위) + 시트(아래) */
      var bw = lw * canopyW, bh = lh * canopyH;
      var bx0 = cx - bw / 2, by0 = cy - bh / 2 - lh * 0.04;
      a.push('<rect x="' + f(bx0) + '" y="' + f(by0) + '" width="' + f(bw) + '" height="' + f(bh) +
        '" rx="' + f(Math.min(rx0 * 1.6, bw * 0.16)) + '" fill="' + C.sage + '" stroke="' + C.sageLo + '" stroke-width="0.7" data-el="plan-stroller-canopy"/>');
      a.push('<path d="M' + f(bx0 + bw * 0.06) + " " + f(by0 + bh * 0.52) + "H" + f(bx0 + bw * 0.94) +
        '" stroke="' + C.sageLo + '" stroke-width="0.6" opacity=".7"/>');
      a.push('<rect x="' + f(bx0 + bw * 0.1) + '" y="' + f(by0 + bh * 0.62) + '" width="' + f(bw * 0.8) + '" height="' + f(bh * 0.28) +
        '" rx="' + f(Math.min(rx0, bw * 0.1)) + '" fill="' + C.sageHi + '" opacity=".75"/>');
      /* 손잡이 — 입구(뒤) 쪽 가로 바 */
      a.push('<path d="M' + f(L(-0.30)) + " " + f(Dd(0.30)) + "H" + f(L(0.30)) +
        '" stroke="' + C.frame + '" stroke-width="' + f(Math.max(1.6, Math.min(lw, lh) * 0.05)) +
        '" stroke-linecap="round" data-el="plan-stroller-handle"/>');
      /* 프레임 연결 */
      a.push('<path d="M' + f(L(-0.28)) + " " + f(Dd(0.28)) + "L" + f(bx0 + bw * 0.18) + " " + f(by0 + bh * 0.86) +
        "M" + f(L(0.28)) + " " + f(Dd(0.28)) + "L" + f(bx0 + bw * 0.82) + " " + f(by0 + bh * 0.86) +
        '" stroke="' + C.frame + '" stroke-width="' + f(Math.max(0.7, Math.min(lw, lh) * 0.022)) + '" stroke-linecap="round" opacity=".9"/>');
      if (!compact && lw > 40) {
        a.push('<path d="M' + f(bx0 + bw * 0.12) + " " + f(by0 + bh * 0.16) + "H" + f(bx0 + bw * 0.88) +
          '" stroke="rgba(255,255,255,.35)" stroke-width="0.9" stroke-linecap="round"/>');
      }
    }
    a.push("</g>");
    return a.join("");
  }

  /**
   * 위에서 보기 추가 짐 실사 컷아웃(v3.32) — fw × fd 박스 안에 비율 그대로(xMidYMid meet) 앉히고,
   * 컷의 긴 축이 박스와 어긋나면(rot) 박스 중심으로 90° 돌려 그린다.
   */
  function planCargoPhoto(x, y, w, h, cut) {
    if (!cut || w < 5 || h < 5) return "";
    var cx = x + w / 2, cy = y + h / 2;
    var lw = cut.rot ? h : w, lh = cut.rot ? w : h;
    return '<g data-el="cargo-photo-wrap" data-cut="' + cut.key + '" data-cargo-kind="' + cut.kind +
      '" data-rot90="' + (cut.rot ? "1" : "0") + '"' +
      (cut.rot ? ' transform="rotate(90 ' + f(cx) + " " + f(cy) + ')"' : "") + '>' +
      '<image href="' + cut.src + '" x="' + f(cx - lw / 2) + '" y="' + f(cy - lh / 2) + '" width="' + f(lw) +
      '" height="' + f(lh) + '" preserveAspectRatio="xMidYMid meet" data-el="cargo-photo" data-cut="' + cut.key +
      '" data-cargo-kind="' + cut.kind + '"/>' +
      "</g>";
  }

  /** 위에서 본 추가 짐(벡터 백업) — 골드 하드캐리어(리브) · 네이비 기저귀 가방 · 올리브 웨건 */
  function planCarrierTop(cx, cy, cw, ch, cargo, compact) {
    var C = CARC;
    var id = cargo ? cargo.cargoId : "";
    var a = [];
    var rr = Math.min(3.4, Math.min(cw, ch) * 0.12);
    if (id === "wagon") {
      a.push('<rect x="' + f(cx - cw / 2 + 1) + '" y="' + f(cy - ch / 2 + 1) + '" width="' + f(cw - 2) + '" height="' + f(ch - 2) +
        '" rx="' + f(rr) + '" fill="' + C.olive + '" stroke="#4C5636" stroke-width="0.8"/>');
      a.push('<rect x="' + f(cx - cw / 2 + cw * 0.16) + '" y="' + f(cy - ch / 2 + ch * 0.1) + '" width="' + f(cw * 0.68) + '" height="' + f(ch * 0.8) +
        '" rx="' + f(rr * 0.8) + '" fill="' + C.charcoal + '" opacity=".85"/>');
      a.push('<path d="M' + f(cx) + " " + f(cy - ch / 2 + ch * 0.1) + "V" + f(cy + ch / 2 - ch * 0.1) +
        '" stroke="rgba(255,255,255,.25)" stroke-width="0.7"/>');
    } else if (id === "diaper-bag") {
      a.push('<rect x="' + f(cx - cw / 2 + 1) + '" y="' + f(cy - ch / 2 + 1) + '" width="' + f(cw - 2) + '" height="' + f(ch - 2) +
        '" rx="' + f(rr * 1.4) + '" fill="' + C.navy + '" stroke="#243348" stroke-width="0.8"/>');
      a.push('<rect x="' + f(cx - cw / 2 + 1) + '" y="' + f(cy - ch / 2 + 1) + '" width="' + f(cw - 2) + '" height="' + f(ch * 0.3) +
        '" rx="' + f(rr * 1.4) + '" fill="' + C.coral + '" opacity=".9"/>');
      a.push('<rect x="' + f(cx - cw * 0.09) + '" y="' + f(cy - ch * 0.03) + '" width="' + f(cw * 0.18) + '" height="' + f(ch * 0.08) +
        '" rx="' + f(ch * 0.03) + '" fill="' + C.goldHi + '"/>');
    } else {
      a.push('<rect x="' + f(cx - cw / 2 + 1) + '" y="' + f(cy - ch / 2 + 1) + '" width="' + f(cw - 2) + '" height="' + f(ch - 2) +
        '" rx="' + f(rr) + '" fill="' + C.gold + '" stroke="' + C.goldLo + '" stroke-width="0.8"/>');
      for (var rb = 1; rb <= 3; rb++) {
        var xr = cx - cw / 2 + 1 + (cw - 2) * (rb / 4);
        a.push('<path d="M' + f(xr) + " " + f(cy - ch / 2 + ch * 0.16) + "V" + f(cy + ch / 2 - ch * 0.16) +
          '" stroke="rgba(255,255,255,.4)" stroke-width="0.8"/>');
      }
      a.push('<rect x="' + f(cx - cw * 0.14) + '" y="' + f(cy - ch / 2 + ch * 0.06) + '" width="' + f(cw * 0.28) + '" height="' + f(ch * 0.08) +
        '" rx="' + f(ch * 0.04) + '" fill="' + C.charcoalLo + '" opacity=".8"/>');
      a.push('<path d="M' + f(cx - cw / 2 + 2) + " " + f(cy - ch / 2 + ch * 0.24) + "H" + f(cx + cw / 2 - 2) +
        '" stroke="rgba(255,255,255,.22)" stroke-width="0.6"/>');
    }
    return a.join("");
  }

  /*
   * AI 스튜디오 탑뷰(assets/plan-trunk-*.webp) — 빈 트렁크를 위에서 본 사진 3종.
   * open 은 이미지 안에서 '짐을 싣는 바닥 매트'가 차지하는 정규화 사각형(0~1)이며,
   * 이 사각형이 (차체 외곽 폭 outerW × 실측 깊이 d) cm 에 1:1로 앉도록 배치한다.
   * headrests = 사진에 보이는 헤드레스트 개수(세단은 격벽뿐이라 0).
   * 측정: tools/prep-plan-assets.py 가 누끼와 매트 사각형을 함께 산출한다(2026-12-18).
   */
  var PLAN_PHOTO = {
    "3hr": { src: "assets/plan-trunk-3hr.webp", w: 800, h: 627,
      open: { x: 0.0948, y: 0.1557, w: 0.8085, h: 0.6934 }, headrests: 3, ko: "3헤드레스트", far: "▲ 2열 등받이" },
    "2hr": { src: "assets/plan-trunk-2hr.webp", w: 800, h: 789,
      open: { x: 0.0844, y: 0.1720, w: 0.8320, h: 0.7009 }, headrests: 2, ko: "2헤드레스트", far: "▲ 2열 등받이" },
    "sedan": { src: "assets/plan-trunk-sedan.webp", w: 800, h: 790,
      open: { x: 0.0994, y: 0.1735, w: 0.7972, h: 0.6510 }, headrests: 0, ko: "세단 격벽", far: "▲ 트렁크 안쪽 격벽" }
  };

  /**
   * 차종·시트 상태 → 탑뷰 사진 키
   *   세단            → 격벽(sedan)
   *   경차 · 3열 세움  → 2헤드레스트
   *   그 외 SUV·MPV   → 3헤드레스트 (3열 폴딩·2열 폴딩 포함)
   */
  function planPhotoKey(trunk, opts) {
    trunk = trunk || {};
    opts = opts || {};
    var bt = bodyTypeFor({ segment: trunk.segment || opts.segment, w: trunk.w, h: trunk.h, d: trunk.d });
    if (bt === "sedan") return "sedan";
    if (bt === "kei") return "2hr";
    if (trunk.seatMode && /세움/.test(String(trunk.seatMode.label || ""))) return "2hr";
    return "3hr";
  }

  /** 차종·시트 상태 → 탑뷰 사진 스펙(키·경로·매트 사각형·헤드레스트 수) */
  function planPhotoFor(trunk, opts) {
    var key = planPhotoKey(trunk, opts);
    var p = PLAN_PHOTO[key] || PLAN_PHOTO["3hr"];
    return { key: key, src: p.src, w: p.w, h: p.h, open: p.open, headrests: p.headrests, ko: p.ko, far: p.far };
  }

  /**
   * 트렁크 바닥 평면 도면 (위에서 보기) — AI 스튜디오 탑뷰 하이브리드
   *  - 고정 축척: 모든 차종 같은 cm→px 배율 · 같은 캔버스 → 큰 차는 크게, 짧은 트렁크는 짧게
   *  - 트렁크 입구(뒤)를 캔버스 하단 기준선에 고정하고 깊이는 위(2열 등받이)로 뻗는다
   *  - 차체·시트·매트는 AI 사진(assets/plan-trunk-*.webp)을 **3단 슬라이스**로 깐다:
   *      위 띠(시트·헤드레스트) — 가로 배율 그대로 / 가운데(바닥 매트) — 실측 깊이로만 세로 스케일 /
   *      아래 띠(범퍼·스커프) — 가로 배율 그대로 → 깊이 37~187cm 어느 차종이든 헤드레스트·범퍼가 찌그러지지 않는다
   *  - 적재 cm 비례 좌표(data-box·data-el="real-buffer"·data-el="floor")는 v3.17과 100% 동일
   * opts: { compact, tone, carrier(적재 성공 시에만 그림), segment }
   */
  function renderPlanSVG(trunk, item, fit, opts) {
    opts = opts || {};
    if (!hasDims(trunk) || !fit) return "";
    var perm = fit.perm || fit.missPerm;
    if (!perm) return "";

    var compact = !!opts.compact;
    var toneKey = opts.tone || (fit.status === "no" ? "no" : fit.rating);
    var tone = DIAG_TONE[toneKey] || DIAG_TONE.roomy;
    var cargoRes = opts.cargos && opts.cargos.items ? opts.cargos : null;
    var multiCargo = !!(cargoRes && (cargoRes.total > 1 || (!opts.carrier && cargoRes.items.length > 0)));
    var carrier = !multiCargo && opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;
    var hasCargoShown = !!carrier || (multiCargo && cargoRes.items.length > 0);
    var multiAria = multiCargo ? (cargoRes.status === "no"
      ? "추가 짐 " + cargoRes.placedCount + "/" + cargoRes.total + "개 배치"
      : "추가 짐 " + cargoRes.total + "개 함께 적재") : "";

    var W = worldRefs();
    var aw = archWidth(trunk);
    var marginCm = round1(fitMargin(item, fit));
    var outerW = round1(trunk.w + aw * 2);
    /* 실사용 점선 버퍼(+margin)까지 잘리지 않게 도면 범위를 margin 만큼 더 잡는다 */
    var innerW = Math.max(outerW, round1(aw + perm.w + marginCm + (fit.status === "no" ? 3 : 0)));
    var innerD = Math.max(trunk.d, round1(perm.d + marginCm));

    /* 고정 캔버스 — 위에서 보기·뒤에서 보기 모두 전 차종 같은 크기.
       위 여백은 AI 사진의 시트 띠가, 아래 여백(padB)은 범퍼 띠 + 치수·방향 라벨이 쓴다. */
    var PAD = PLAN_PAD;
    var padB = compact ? PAD.bCompact : PAD.b;
    var vw = PAD.l + PAD.r + W.planW * W.planScale;
    var s = W.planScale;
    var availW = vw - PAD.l - PAD.r;
    /* v3.38 — 기준 캔버스(planW)를 넘는 입력(초대형 차종·직접 입력한 특대 차량)은
       배율 s 를 유지한 채 캔버스 폭만 그만큼 넓혀 잘리지 않게 담는다(2열 폴딩 깊이와 같은 예외 방식). */
    if (innerW * s > availW) {
      vw = PAD.l + PAD.r + innerW * s;
      availW = vw - PAD.l - PAD.r;
    }

    var farD = innerD;
    var vh = PAD.t + farD * s + padB;
    var entranceY = vh - padB;

    var fw = outerW * s, fd = trunk.d * s;
    var mpx = marginCm * s;
    var pw = perm.w * s, pd = perm.d * s;
    var px = function (v) { return v * s; };
    var bx = PAD.l + Math.max(0, (availW - fw) / 2);
    var by = entranceY - fd;
    /* 유모차가 차체 폭 밖으로 나가는 경우(직접 입력) 도면 오른쪽으로 밀리지 않게 왼쪽으로 당긴다 */
    var overR = Math.max(0, bx + aw * s + pw + mpx - (bx + fw));
    if (overR > 0) bx = Math.max(PAD.l, bx - overR);
    var ux = bx + aw * s;           // 휠하우스 사이 유효 적재 폭 시작
    var bandW = trunk.w * s;        // 휠하우스 내측 최소폭
    var bandR = ux + bandW;

    var bodyType = bodyTypeFor({ segment: trunk.segment || opts.segment, w: trunk.w, h: trunk.h, d: trunk.d });
    var bst = REAR_BODY_STYLE[bodyType] || REAR_BODY_STYLE.suvM;
    var sp = bst.side * s;          // 차체 측면(펜더) 두께 px — 라벨을 차체 밖에 두는 기준
    var pp = planPhotoFor(trunk, opts);

    /* ---- AI 사진 3단 슬라이스 좌표 ----------------------------------------
       kx : 사진 1px → 화면 px. 매트 폭(open.w·ph.w)이 차체 외곽 폭(fw)이 되도록 맞춘다.
       사진 한 장을 그대로 늘리면 깊이 37~187cm 차이만큼 헤드레스트·범퍼가 찌그러지므로,
       세로로 세 구간으로 나눠 **구간마다 다른 세로 배율**로 세 번 그린다:
         위(시트·헤드레스트)  — 가로 배율 그대로(정사각 픽셀)
         가운데(바닥 매트)     — 실측 깊이 fd 에 정확히 맞춤 (여기만 늘어난다)
         아래(범퍼·스커프)     — 가로 배율 그대로
       각 구간은 원본 y구간(sy0~sy1)을 화면 y구간(dy0~dy1)으로 옮기도록 image 의 y·height 를 역산한다. */
    var kx = fw / (pp.open.w * pp.w);
    var bandTop = pp.open.y * pp.h * kx;
    var bandBot = (1 - pp.open.y - pp.open.h) * pp.h * kx;
    var imgW = pp.w * kx;
    var imgX = bx - pp.open.x * pp.w * kx;
    var imgY = by - bandTop;
    var imgBot = entranceY + bandBot;
    var bands = [
      { key: "top", sy0: 0, sy1: pp.open.y * pp.h, dy0: imgY, dy1: by },
      { key: "mat", sy0: pp.open.y * pp.h, sy1: (pp.open.y + pp.open.h) * pp.h, dy0: by, dy1: entranceY },
      { key: "bottom", sy0: (pp.open.y + pp.open.h) * pp.h, sy1: pp.h, dy0: entranceY, dy1: imgBot }
    ];
    bands.forEach(function (b) {
      var kyi = (b.dy1 - b.dy0) / Math.max(0.5, b.sy1 - b.sy0);   // 세로: 사진 1px → 화면 px
      b.y = b.dy0 - b.sy0 * kyi;
      b.h = pp.h * kyi;
      b.hi = b.dy1 - b.dy0;
    });

    /* 사진·라벨이 기준 캔버스 밖으로 나가면 캔버스만 넓힌다(배율 s 는 불변).
       아래(입구 기준선)는 padB 로 고정이므로 캔버스는 위·좌우로만 자란다. */
    var topGap = compact ? 6 : 13;
    var x0 = Math.min(0, Math.min(imgX, bx - sp - 6) - 2);
    var x1 = Math.max(vw, Math.max(imgX + imgW, bx + fw + sp + 2) + 2);
    var y0 = Math.min(0, imgY - topGap);
    var vbx = f(x1 - x0), vby = f(Math.max(vh, imgBot + 2) - y0);

    var gridId = nextId("pf");
    var studioId = nextId("ps");
    var clipIds = [nextId("pc"), nextId("pc"), nextId("pc")];
    var out = [];
    out.push('<svg class="diag diag--plan" viewBox="0 0 ' + f(vbx) + " " + f(vby) + '" width="100%" style="max-width:' + f(vbx) +
      'px" preserveAspectRatio="xMidYMid meet" role="img" data-view="plan" aria-label="' +
      escAttr(planLabel(trunk, perm, fit, carrier, pp, multiAria)) + '">');

    out.push("<defs>");
    out.push('<linearGradient id="' + studioId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + DIAG.studioTop + '"/><stop offset="1" stop-color="' + DIAG.studioBot + '"/></linearGradient>');
    out.push('<pattern id="' + gridId + '" width="' + (compact ? 9 : 11) + '" height="' + (compact ? 9 : 11) +
      '" patternUnits="userSpaceOnUse"><path d="M11 0H0V11" fill="none" stroke="' + DIAG.grid +
      '" stroke-width="0.6" /></pattern>');
    /* 3단 슬라이스 클립 — 위 띠 / 가운데 매트 / 아래 띠 */
    bands.forEach(function (b, i) {
      if (b.hi <= 0.01) return;
      out.push('<clipPath id="' + clipIds[i] + '"><rect x="' + f(imgX) + '" y="' + f(b.dy0) + '" width="' + f(imgW) +
        '" height="' + f(b.hi) + '" data-el="plan-band-clip" data-band="' + b.key + '"/></clipPath>');
    });
    out.push("</defs>");

    out.push('<g data-el="plan-canvas" transform="translate(' + f(-x0) + " " + f(-y0) + ')">');
    /* 스튜디오 라이트 배경 — 패널 CSS 그라디언트에 맡긴다(사각형을 칠하면 도면 경계에 이음선) */
    out.push('<rect x="' + f(x0) + '" y="' + f(y0) + '" width="' + f(vbx) + '" height="' + f(vby) +
      '" fill="none" data-el="studio"/>');

    /* AI 탑뷰 차체 사진 — 3단 슬라이스 */
    out.push('<g data-el="plan-body-photo" data-body-type="' + bodyType + '" data-plan-asset="' + pp.key +
      '" data-headrests="' + pp.headrests + '" data-open="' +
      escAttr(pp.open.x + "," + pp.open.y + "," + pp.open.w + "," + pp.open.h) + '">');
    bands.forEach(function (b, i) {
      if (b.hi <= 0.01) return;
      out.push('<g clip-path="url(#' + clipIds[i] + ')"><image href="' + pp.src + '" x="' + f(imgX) + '" y="' + f(b.y) +
        '" width="' + f(imgW) + '" height="' + f(b.h) + '" preserveAspectRatio="none" data-el="plan-band" data-band="' +
        b.key + '" data-cm-h="' + f(round1(b.key === "mat" ? trunk.d : 0)) + '"/></g>');
    });
    out.push("</g>");

    /* 바닥 기준 rect — 눈에는 보이지 않고 cm 좌표·배율의 기준점 역할을 한다(도면 검사용) */
    out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(fw) + '" height="' + f(fd) +
      '" rx="3" fill="none" stroke="rgba(148,163,184,.30)" stroke-width="0.8" data-el="floor" data-cm-w="' + f(outerW) + '" />');

    /* 남는 공간 (옆 / 앞) — 유모차 실측 박스 바깥.
     * v3.20: AI 탑뷰 사진 위에 빈 회색 점선 사각형을 그리면 "빠진 짐 슬롯"처럼 보여서
     * 남는 공간은 더 이상 상자로 칠하지 않는다. 여유 수치는 아래 칩과 치수 라벨이 말한다. */
    var rightW = Math.max(0, trunk.w - perm.w) * s;
    var frontD = Math.max(0, trunk.d - perm.d) * s;

    /* 유모차 실측 박스 — 왼쪽 휠하우스 내측(ux)·트렁크 입구(아래)에서 margin/2 안쪽으로.
       여유가 margin/2 보다 좁은 빠듯한 변에서는 실측 박스가 벽 밖으로 나가지 않게 안쪽에 붙인다 */
    var boxX = ux + mpx / 2;
    if (bandR - pw < boxX) boxX = Math.max(ux, bandR - pw);
    var boxY = entranceY - mpx / 2 - pd;
    /* 들어가는(여유·빠듯) 경우에는 실측 박스가 2열 등받이를 넘지 않게 안쪽에 붙이고,
       불가(깊이 부족)일 때만 2열 등받이 쪽으로 넘쳐 나오는 모습을 그대로 보여 준다 */
    if (fit.status !== "no" && boxY < by) boxY = by;
    var bufX = ux;
    var bufY = by + fd - pd - mpx;
    var bufW = pw + mpx;
    var bufH = pd + mpx;
    var bufRight = bufX + bufW;

    /* 실사용 체감 부피 점선 버퍼 — 총 크기 (실측 변 + margin), 판정 기준과 같은 크기 */
    out.push('<rect x="' + f(bufX) + '" y="' + f(bufY) + '" width="' + f(bufW) + '" height="' + f(bufH) +
      '" rx="' + f(Math.min(6, mpx * 1.4)) + '" fill="rgba(251,146,60,.08)" stroke="' + DIAG.buffer +
      '" stroke-width="1.3" stroke-dasharray="4 3" data-el="real-buffer" data-margin="' + f(marginCm) + '" />');

    /* 추가 짐(캐리어·기저귀 가방·웨건) — 선택한 프리셋의 이름·치수를 그대로 반영 */
    if (carrier) {
      var place = carrierPlace(trunk, perm, carrier, marginCm / 2);
      if (place) {
        var cx = ux + px(place.x), cy = by + px(place.y);
        var cw = px(place.w), ch = px(place.d);
        var cargoName = cargoCardName(carrier);
        /* v3.32 — 벡터 그림 대신 실사 컷아웃(top)을 박스 안에 비율 그대로 앉힌다
           v3.34 — 캐리어가 세워졌는지(footprint.h > 최소 변) 알 수 있게 fh 도 넘긴다 */
        var planCut = cargoPlanCutout({ cargoId: carrier.cargoId, name: cargoName, fw: place.w, fd: place.d,
          fh: carrier.footprint ? carrier.footprint.h : undefined });
        var planPhoto = planCargoPhoto(cx, cy, cw, ch, planCut);
        if (planPhoto) out.push(planPhoto);
        out.push('<rect x="' + f(cx) + '" y="' + f(cy) + '" width="' + f(cw) + '" height="' + f(ch) +
          '" rx="2.5" fill="none" stroke="' + DIAG.carrier + '" stroke-width="1.1" stroke-dasharray="4 2.5" opacity=".75"' +
          ' data-el="carrier" data-cm-x="' + f(round1(place.x)) + '" data-cm-y="' + f(round1(place.y)) +
          '" data-cargo-id="' + escAttr(carrier.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
          '" data-cargo-spec="' + escAttr(carrier.spec || "") + '" />');
        if (!compact && cw > 30 && ch > 20) {
          /* v3.33 — 깊이(세로)가 좁은 상자(pph<42px: 웨건 20cm 등)는 1줄 슬림 pill 로 실사 몸통을 덜 가리고,
             큰 상자도 폰트·간격을 줄여 사진을 덜 덮는다 */
          if (ch < 42) {
            var psC = cargoSlimPillSize(cargoName, { fs: 6.8, h: 10.5, padX: 4 });
            var pillXC = Math.min(Math.max(cx + cw / 2 - psC.w / 2, 2), Math.max(2, vbx - 2 - psC.w));
            var pillYC = cy + ch + 1.6;                    /* 상자 아래 바깥 가장자리 */
            if (pillYC + psC.h > vby - 2) pillYC = Math.max(2, cy - psC.h - 1.6);
            out.push(cargoSlimPillSVG(pillXC, pillYC, psC, cargoName));
          } else {
            out.push('<text x="' + f(cx + cw / 2) + '" y="' + f(cy + ch / 2 + (ch > 30 ? -0.8 : 3.2)) + '" text-anchor="middle" font-size="9.2" font-weight="800" fill="#FFFFFF" stroke="' +
              DIAG.carrierLine + '" stroke-width="2" paint-order="stroke" data-el="cargo-label">' + escAttr(cargoName) + '</text>');
            if (ch > 26) {
              out.push('<text x="' + f(cx + cw / 2) + '" y="' + f(cy + ch / 2 + 7.2) + '" text-anchor="middle" font-size="6.8" font-weight="700" fill="#FFFFFF" stroke="' +
                DIAG.carrierLine + '" stroke-width="1.6" paint-order="stroke" data-el="cargo-spec">' + escAttr(carrier.spec || "") + '</text>');
            }
          }
        } else if (!planPhoto && cw > 10 && ch > 8) {
          out.push(carrierGlyph(cx + cw / 2, cy + ch / 2, Math.min(cw, ch) * 0.5, DIAG.carrier, 0.9));
        }
      }
    } else if (multiCargo) {
      /* v3.31 — 다중 추가 짐: z 낮은 순(1층 → 2층)으로 그리고, 2단 짐은 안쪽 테두리 + `2단` 뱃지 */
      var planItems = cargoRes.items.slice().sort(function (a, b) {
        return (a.z - b.z) || (a.y - b.y) || (a.x - b.x);
      });
      /* v3.33 — 2단 짐이 올라간 바닥 짐(hasTop)은 중앙 캡션을 생략해 2단 짐 뱃지·라벨과 겹치지 않게 */
      var planHasTop = {};
      cargoRes.items.forEach(function (it) { if (it.support) planHasTop[it.support] = true; });
      function planPillBlocked(it, x, y, sz) {
        var x0 = x, x1 = x + sz.w, y0 = y, y1 = y + sz.h;
        for (var pk = 0; pk < planItems.length; pk++) {
          var pb = planItems[pk];
          if (pb === it) continue;
          var bx0 = ux + px(pb.x), bx1 = bx0 + px(pb.fw);
          var by0 = by + px(pb.y), by1 = by0 + px(pb.fd);
          if (x0 < bx1 - 0.5 && x1 > bx0 + 0.5 && y0 < by1 - 0.5 && y1 > by0 + 0.5) return true;
        }
        return false;
      }
      planItems.forEach(function (it) {
        var ppx = ux + px(it.x), ppy = by + px(it.y);
        var ppw = px(it.fw), pph = px(it.fd);
        var pname = cargoCardName(it);
        /* v3.32 — 다중 추가 짐도 벡터 대신 실사 컷아웃(top)을 fw × fd 박스에 맞춰 그린다 */
        var planPhotoM = planCargoPhoto(ppx, ppy, ppw, pph, cargoPlanCutout(it));
        if (planPhotoM) out.push(planPhotoM);
        out.push('<rect x="' + f(ppx) + '" y="' + f(ppy) + '" width="' + f(ppw) + '" height="' + f(pph) +
          '" rx="2.5" fill="none" stroke="' + DIAG.carrier + '" stroke-width="1.1" stroke-dasharray="4 2.5" opacity=".75"' +
          ' data-el="carrier" data-cm-x="' + f(round1(it.x)) + '" data-cm-y="' + f(round1(it.y)) +
          '" data-cargo-id="' + escAttr(it.cargoId || "") + '" data-cargo-name="' + escAttr(pname) +
          '" data-cargo-spec="' + escAttr(it.spec || "") + '" data-tier="' + it.tier + '" data-z="' + f(round1(it.z)) +
          '" data-w="' + f(it.fw) + '" data-d="' + f(it.fd) + '" data-h="' + f(it.fh) + '" />');
        if (it.tier > 0) {
          var inX = ppx + 2.4, inY = ppy + 2.4, inW = Math.max(0, ppw - 4.8), inH = Math.max(0, pph - 4.8);
          if (inW > 3 && inH > 3) {
            out.push('<rect x="' + f(inX) + '" y="' + f(inY) + '" width="' + f(inW) + '" height="' + f(inH) +
              '" rx="2" fill="none" stroke="#7C2D12" stroke-width="0.9" stroke-dasharray="3 2" opacity=".85" data-el="cargo-stack-inner"/>');
          }
          var tierTxt = "2단";
          var tierSize = 7.2;
          var tierW = Math.ceil(estSvgTextW(tierTxt, tierSize) + 7);
          var tierH = 10.5;
          var tierX = Math.max(ppx + 1.5, ppx + ppw - tierW - 1.5);
          var tierY = ppy + 1.5;
          out.push('<rect x="' + f(tierX) + '" y="' + f(tierY) + '" width="' + f(tierW) + '" height="' + f(tierH) +
            '" rx="3" fill="#B45309" data-el="cargo-tier-badge"/>');
          out.push('<text x="' + f(tierX + tierW / 2) + '" y="' + f(tierY + 7.7) + '" text-anchor="middle" font-size="' + tierSize +
            '" font-weight="800" fill="#FFFFFF" data-el="cargo-tier-text">' + tierTxt + '</text>');
        }
        if (!compact && !planHasTop[it.uid] && ppw > 30 && pph > 20) {
          /* v3.33 — 2단 짐(tier>0)·낮은 상자(pph<42px)는 슬림 1줄 라벨, 나머지는 폰트·간격을 줄인 2줄 캡션 */
          if (it.tier > 0 || pph < 42 || ppw < 42) {
            var psM = cargoSlimPillSize(pname, { fs: 6.8, h: 10.5, padX: 4 });
            var pillXM = Math.min(Math.max(ppx + ppw / 2 - psM.w / 2, 2), Math.max(2, vbx - 2 - psM.w));
            var pillYM;
            if (it.tier > 0) {
              pillYM = ppy + pph - psM.h - 1.6;            /* `2단` 뱃지(오른쪽 위)와 겹치지 않게 안쪽 아래 */
            } else {
              pillYM = ppy + pph + 1.6;                    /* 낮은 상자: 상자 아래 바깥 */
              if (pillYM + psM.h > vby - 2 || planPillBlocked(it, pillXM, pillYM, psM)) pillYM = ppy + pph - psM.h - 1.6;
            }
            out.push(cargoSlimPillSVG(pillXM, pillYM, psM, pname));
          } else {
            var lblY = ppy + pph / 2 + (pph > 30 ? -0.8 : 3.2);
            out.push('<text x="' + f(ppx + ppw / 2) + '" y="' + f(lblY) + '" text-anchor="middle" font-size="8.8" font-weight="800" fill="#FFFFFF" stroke="' +
              DIAG.carrierLine + '" stroke-width="1.9" paint-order="stroke" data-el="cargo-label">' + escAttr(pname) + '</text>');
            if (pph > 28 && it.spec) {
              out.push('<text x="' + f(ppx + ppw / 2) + '" y="' + f(lblY + 7.4) + '" text-anchor="middle" font-size="6.4" font-weight="700" fill="#FFFFFF" stroke="' +
                DIAG.carrierLine + '" stroke-width="1.5" paint-order="stroke" data-el="cargo-spec">' + escAttr(it.spec || "") + '</text>');
            }
          }
        } else if (!planPhotoM && ppw > 10 && pph > 8) {
          out.push(carrierGlyph(ppx + ppw / 2, ppy + pph / 2, Math.min(ppw, pph) * 0.5, DIAG.carrier, 0.9));
        }
      });
    }

    /* 유모차 */
    out.push('<rect x="' + f(boxX) + '" y="' + f(boxY) + '" width="' + f(pw) + '" height="' + f(pd) +
      '" rx="3" fill="' + tone.fill + '" stroke="' + tone.stroke + '" stroke-width="1.2" data-box="plan-stroller" data-cm-x="' + f(round1((boxX - ux) / s)) + '" />');
    /* 실사 컷아웃 — 후면과 동일한 물체 축(perm)에서 위쪽 법선을 투영한다. */
    if (pw > 10 && pd > 10) {
      out.push(planStrollerTop(boxX + pw / 2, boxY + pd / 2, pw, pd, compact, {
        item: item,
        stance: stanceOf(item, perm),
        perm: perm,
        rotated: !!fit.rotated
      }));
    }
    if (!compact && pw > 30 && pd > 20) {
      /* 치수는 박스 아래(입구 쪽) 가운데의 작은 흰 칩 — 박스·바퀴·캐노피를 가리지 않고
         밝은 배경·어두운 매트 어디에 놓여도 읽힌다 */
      var dimTxt = fmtNum(perm.w) + " × " + fmtNum(perm.d);
      var dimW = dimTxt.length * 5.6 + 9, dimH = 12.6;
      var dimX = boxX + pw / 2 - dimW / 2, dimY = boxY + pd + 3.2;
      out.push('<rect x="' + f(dimX) + '" y="' + f(dimY) + '" width="' + f(dimW) + '" height="' + f(dimH) +
        '" rx="3.2" fill="rgba(255,255,255,.94)" stroke="' + tone.stroke + '" stroke-width="0.7" data-el="plan-stroller-dims-bg"/>');
      out.push('<text x="' + f(boxX + pw / 2) + '" y="' + f(dimY + 9.3) + '" text-anchor="middle" font-size="9.4" fill="' + tone.ink +
        '" font-weight="800" data-el="plan-stroller-dims">' + dimTxt + '</text>');
    }

    /* 치수 표기 */
    if (!compact) {
      // 남는 공간 숫자 (캐리어가 그려진 경우 칩으로 대신 표시)
      if (!hasCargoShown && rightW >= 20) {
        var rTxt = "+" + fmtNum(trunk.w - perm.w);
        var zoneR = bandR - bufRight;
        if (zoneR >= rTxt.length * 5.9 + 1.5) {
          out.push('<text x="' + f((bufRight + bandR) / 2) + '" y="' + f(boxY + pd / 2 + 3) +
            '" text-anchor="middle" font-size="10.2" fill="' + DIAG.dim + '" data-el="free-w">' + rTxt + "</text>");
        } else if (fit.status !== "no") {
          out.push('<text x="' + f(Math.min(bx + fw + sp + 3, vw - rTxt.length * 5 - 3)) + '" y="' + f(boxY + pd / 2 + 3) +
            '" font-size="10.2" fill="' + DIAG.dim + '" data-el="free-w">' + rTxt + "</text>");
        }
      }
      if (!hasCargoShown && frontD >= 18) {
        var dTxt = "+" + fmtNum(trunk.d - perm.d);
        var zoneD = bufY - by;
        if (zoneD >= 11) {
          out.push('<text x="' + f(ux + bandW / 2) + '" y="' + f((by + bufY) / 2 + 3) +
            '" text-anchor="middle" font-size="10.2" fill="' + DIAG.dim + '" data-el="free-d">' + dTxt + "</text>");
        } else if (fit.status !== "no") {
          out.push('<text x="' + f(bx + fw / 2 + 34) + '" y="' + f(Math.min(by, bufY) - 8) +
            '" font-size="10.2" fill="' + DIAG.dim + '" data-el="free-d">' + dTxt + "</text>");
        }
      }
      // 바닥 폭 (휠하우스 사이, 아래) — 사진 범퍼 띠 아래로 내려 차체와 겹치지 않게
      var footY = entranceY + bandBot + 5;
      out.push('<path d="M' + f(ux) + " " + f(footY) + "H" + f(ux + bandW) + '" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<path d="M' + f(ux) + " " + f(footY - 3) + "v5M" + f(ux + bandW) + " " + f(footY - 3) +
        'v5" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<text x="' + f(ux + bandW / 2) + '" y="' + f(footY + 10) + '" text-anchor="middle" font-size="10.2" fill="' +
        DIAG.dim + '">바닥 폭 ' + fmtNum(trunk.w) + "cm · 휠하우스 사이</text>");
      // 깊이 (왼쪽) — 차체 사진 바깥에 세워 바닥·차체와 겹치지 않게
      var dX = imgX - 7;
      out.push('<path d="M' + f(dX) + " " + f(by) + "V" + f(by + fd) + '" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<path d="M' + f(dX + 3) + " " + f(by) + "h5M" + f(dX + 3) + " " + f(by + fd) +
        'h5" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<text x="' + f(dX - 5) + '" y="' + f(by + fd / 2) + '" text-anchor="middle" font-size="10.2" fill="' + DIAG.dim +
        '" transform="rotate(-90 ' + f(dX - 5) + " " + f(by + fd / 2) + ')">깊이 ' + fmtNum(trunk.d) + "cm</text>");

      // 앞(2열 등받이·격벽) / 뒤(트렁크 입구) 방향 라벨 — 사진 위로 겹치지 않게 그 위·아래에
      out.push('<text x="' + f(bx + fw / 2) + '" y="' + f(imgY - 5) + '" text-anchor="middle" font-size="10.2" font-weight="700" fill="' + DIAG.ink + '">' +
        escAttr(pp.far) + '</text>');
      out.push('<text x="' + f(bx + fw / 2) + '" y="' + f(footY + 20) + '" text-anchor="middle" font-size="10.2" font-weight="700" fill="' + DIAG.ink + '">▼ 트렁크 입구 (뒤)</text>');
      // 안 들어갈 때 사유 (모서리 스탬프)
      if (fit.status === "no") {
        var rsn = AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
        var rsnSize = 10.2, rsnPadX = 6;
        /* v3.28 — 한글 폭을 글자 수 × 6.4px 로 잡던 탓에 흰 배경이 짧아 문구가 잘렸다.
           실제 글자 폭 추정 + 좌우 여백 12px 로 배경을 잡고, 높이도 16으로 키워 위아래 여유를 둔다. */
        var rw = Math.ceil(estSvgTextW(rsn, rsnSize) + rsnPadX * 2);
        var rRight = bx + fw - 2;
        out.push('<rect x="' + f(rRight - rw) + '" y="' + f(by + 3) + '" width="' + f(rw) + '" height="16" rx="3" fill="#FFFFFF" stroke="' + tone.stroke + '" stroke-width="0.8" data-el="plan-reason-bg"/>');
        out.push('<text x="' + f(rRight - rsnPadX) + '" y="' + f(by + 14.5) + '" text-anchor="end" font-size="' + rsnSize + '" fill="' +
          tone.stroke + '" font-weight="700" data-el="plan-reason">' + rsn + '</text>');
      }
    }

    out.push("</g>");
    out.push("</svg>");
    return out.join("");
  }

  function planLabel(trunk, perm, fit, carrier, pp, multiAria) {
    var base = "트렁크 바닥 " + fmtNum(trunk.w) + "×" + fmtNum(trunk.d) + "cm 도면, 접은 유모차 " +
      fmtNum(perm.w) + "×" + fmtNum(perm.d) + "cm 배치";
    if (pp) base += ", " + pp.ko;
    if (fit.status === "no") return base + ", " + AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
    if (multiAria) return base + ", " + multiAria;
    if (carrier) return base + ", " + cargoCardName(carrier) + " 함께 적재";
    return base;
  }

  /* ---------------- 후면 뷰(Rear View — 트렁크 뒤에서 본 실제 모습) ---------------- */

  var REAR_SEGMENTS = {
    sedan: { ko: "세단", label: "트렁크 리드", radius: 2.4 },
    suv: { ko: "SUV", label: "테일게이트", radius: 3.2 },
    van: { ko: "MPV", label: "테일게이트", radius: 3.6 },
    kei: { ko: "경차", label: "해치", radius: 2.6 },
    hatch: { ko: "해치백", label: "해치 게이트", radius: 3.0 }
  };

  /*
   * 차체 타입 6종 — 실제 차의 뒷모습은 차급마다 다릅니다.
   *   세단 / 해치백·왜건(hatch, v3.48) / 소형 SUV / 중형·대형 SUV / MPV / 경차
   * data.js 의 차급(segment)을 먼저 쓰고, 차급이 없는 직접 입력 차량은 트렁크 높이(h)로 추정합니다.
   * 여기 값들은 모두 배경 일러스트용 비율·cm 이며, 실측 적재 좌표(캐비티·유모차 박스·점선 버퍼)와는
   * 무관합니다. 적재 판정·치수는 data.js 실측값만 씁니다.
   */
  var REAR_BODY_STYLE = {
    /* 세단 — 낮은 트렁크 리드, 완만한 리어 글래스, 가로로 긴 테일램프, 크롬 범퍼 라인 */
    sedan: {
      ko: "세단", label: "트렁크 리드",
      side: 12, roof: 9, bumper: 7,
      roofInset: 8, topR: 11, botR: 4, shoulderY: 0.54,
      glass: { inset: 3, topInset: 15 },
      lamp: { kind: "wide", h: 9.5, y: 0.24 },
      seat: { rows: 3, top: 0.76, head: 0.10, split: 0.6, matFar: 0.40 },
      bumperKind: "chrome"
    },
    /* 소형 SUV — 볼륨감 있는 테일게이트, 세로형 램프, 검은 클래딩 범퍼 */
    suvS: {
      ko: "소형 SUV", label: "테일게이트",
      side: 11, roof: 9.5, bumper: 8,
      roofInset: 5, topR: 7.5, botR: 5, shoulderY: 0.5,
      glass: { inset: 1, topInset: 8 },
      lamp: { kind: "tall", h: 0.30, y: 0.34 },
      seat: { rows: 3, top: 0.78, head: 0.11, split: 0.6, matFar: 0.36 },
      bumperKind: "clad"
    },
    /* 중형·대형 SUV — 넓고 각진 테일게이트, 큰 세로 램프, 높은 범퍼 */
    suvM: {
      ko: "중형 SUV", label: "테일게이트",
      side: 12, roof: 10, bumper: 9,
      roofInset: 4, topR: 6, botR: 6, shoulderY: 0.48,
      glass: { inset: 1, topInset: 6 },
      lamp: { kind: "tall", h: 0.34, y: 0.30 },
      seat: { rows: 3, top: 0.80, head: 0.11, split: 0.6, matFar: 0.34 },
      bumperKind: "clad"
    },
    /* MPV — 박스형 차체, 거의 수직인 리어 글래스, 세로 바로 긴 램프, 낮은 적재 턱 */
    van: {
      ko: "MPV", label: "테일게이트",
      side: 10, roof: 11, bumper: 7,
      roofInset: 2.5, topR: 4, botR: 4.5, shoulderY: 0.46,
      glass: { inset: 0.5, topInset: 3 },
      lamp: { kind: "bar", h: 0.46, y: 0.26 },
      seat: { rows: 3, top: 0.82, head: 0.11, split: 0.6, matFar: 0.30 },
      bumperKind: "low"
    },
    /* 경차 — 짧고 둥근 해치, 작고 둥근 램프, 짧은 범퍼 */
    kei: {
      ko: "경차", label: "해치",
      side: 9, roof: 8, bumper: 6.5,
      roofInset: 3, topR: 6.5, botR: 5, shoulderY: 0.52,
      glass: { inset: 0.5, topInset: 5 },
      lamp: { kind: "round", h: 0.26, y: 0.36 },
      seat: { rows: 2, top: 0.76, head: 0.11, split: 0.5, matFar: 0.40 },
      bumperKind: "round"
    },
    /* 해치백·왜건(v3.48) — 열린 해치게이트 뒤로 개구부가 크게 트인 차체.
       실루엣 값은 세단에 가깝게 두되 루프·범퍼 여유를 조금 더 잡는다(사진 배치·캔버스 여백용). */
    hatch: {
      ko: "해치백", label: "해치 게이트",
      side: 11, roof: 9.5, bumper: 7.5,
      roofInset: 7, topR: 10, botR: 4.5, shoulderY: 0.50,
      glass: { inset: 1.5, topInset: 9 },
      lamp: { kind: "wide", h: 9.5, y: 0.30 },
      seat: { rows: 3, top: 0.80, head: 0.11, split: 0.6, matFar: 0.36 },
      bumperKind: "chrome"
    }
  };

  /*
   * 열린 테일게이트(트렁크 문) — 참고 이미지처럼 위로 활짝 열린 문을 차체 위에 그립니다.
   * 값은 모두 배경 일러스트용 cm(문 높이·벌어짐·모서리)이며, 적재 판정·개구부 좌표와는
   * 무관합니다. 5타입이 서로 다른 문 모양(세단 리드 / SUV·MPV 테일게이트 / 경차 해치)을 갖고,
   * 세단만 리어 글래스가 차체에 남고 나머지는 문에 붙어 함께 올라갑니다.
   */
  var GATE_STYLE = {
    sedan: { h: 18, flare: 2.2, topInset: 5.5, r: 2.0, glass: false, hinge: "goose" },
    suvS: { h: 28, flare: 3.4, topInset: 7.5, r: 3.0, glass: true, hinge: "strut" },
    suvM: { h: 31, flare: 3.8, topInset: 8.5, r: 3.2, glass: true, hinge: "strut" },
    van: { h: 35, flare: 2.6, topInset: 5.5, r: 2.6, glass: true, hinge: "strut" },
    kei: { h: 17, flare: 2.6, topInset: 5, r: 3.4, glass: true, hinge: "strut" },
    /* 해치백·왜건(v3.48) — 해치 리프트게이트: SUV보다 낮고 각지며, 유리창은 문과 함께 올라간다 */
    hatch: { h: 24, flare: 3.0, topInset: 6.0, r: 3.2, glass: true, hinge: "strut" }
  };
  var GATE_MAX_H = 35;   // 캔버스 위쪽에 미리 비워 두는 최대 문 높이(cm)

  /*
   * AI 스튜디오 일러스트(assets/trunk-*.webp) — 뒤에서 본 빈 트렁크 6종.
   * open 은 이미지 안에서 '실제 적재 개구부'가 차지하는 정규화 사각형(0~1, 좌상단 기준)이며,
   * 개구부가 (cavL, fy(h), bodyW·s, h·s) cm 좌표와 1:1 로 겹치도록 이미지를 역산 배치한다.
   * 측정: tools/prep-assets.py(누끼·크롭) → tools/trunk-openings(Grid 육안 확인) 2026−12−18.
   * v3.48 — 해치백·왜건 전용 hatch 추가(downloads/trunk-hatch.png → assets/trunk-hatch.webp 854×997,
   *   열린 해치게이트 뒤에서 본 개구부 Grid 실측: 픽셀 [117, 351]–[735, 700] → x .1370 y .3521 w .7237 h .3501).
   */
  var TRUNK_PHOTO = {
    suvM: { src: "assets/trunk-suvM.webp", w: 882, h: 999, open: { x: 0.2039, y: 0.2904, w: 0.5944, h: 0.4459 } },
    suvS: { src: "assets/trunk-suvS.webp", w: 856, h: 999, open: { x: 0.1710, y: 0.3426, w: 0.6699, h: 0.3588 } },
    sedan: { src: "assets/trunk-sedan.webp", w: 881, h: 937, open: { x: 0.1658, y: 0.4532, w: 0.6579, h: 0.2273 } },
    van: { src: "assets/trunk-van.webp", w: 866, h: 997, open: { x: 0.1595, y: 0.2899, w: 0.6882, h: 0.4725 } },
    kei: { src: "assets/trunk-kei.webp", w: 731, h: 986, open: { x: 0.1155, y: 0.3048, w: 0.7424, h: 0.4081 } },
    hatch: { src: "assets/trunk-hatch.webp", w: 854, h: 997, open: { x: 0.1370, y: 0.3521, w: 0.7237, h: 0.3501 } }
  };
  /* 적재물 컷아웃 — 하드캐리어 · 기저귀 가방 · 접이식 웨건.
     유모차는 v3.22부터 STROLLER_CUTOUT(타입별 9종)을 쓰므로 stroller/strollerFront 는 옛 경로(미사용)입니다. */
  var ITEM_PHOTO = {
    stroller: "assets/stroller-rear.webp",
    strollerFront: "assets/stroller-front.webp",
    suitcase: "assets/suitcase.webp",
    bag: "assets/bag.webp",
    wagon: "assets/wagon.webp"
  };

  /*
   * 추가 짐 실사 컷아웃 12종(v3.32) — 2×2 시트 3장(캐리어·기저귀 가방·접이식 웨건)을 4등분해
   * 누끼를 딴 것 — tools/prep-cargo.py.
   *   front = 세운 정면 · side = 세운 측면(좁고 김) · flat = 눕힌 모습(가로로 넓음) · top = 위에서 본 모습
   *   ratio : 실제 픽셀 비율(가로/세로). 도면에서는 preserveAspectRatio="…meet" 로 그려 늘어나지 않는다.
   * v3.34 — suitcase.topStanding 추가: 캐리어를 세웠을 때 위에서 내려다본 상단면(40×23 비율, 가로 컷).
   *   눕힌 캐리어는 위에서 보면 넓은 면(top · 세로 컷)이 보이므로 cargoPlanCutout 이 자세로 갈라 쓴다.
   * v3.54 — v3.53 감사에서 '그림 자체 비율이 실물과 다르다'로 남긴 4컷을 승인된 새 원본으로 교체
   *   (tools/prep-cargo-v2.py · 닫힌 순백 구멍까지 제거 · 캐시 버스팅 ?v=354):
   *     bag.front   413×458 (0.902) → 480×425 (1.129)  가방 손잡이 포함 정면 — 넓은 면 42×32(1.31)에 맞춤
   *     wagon.front 225×495 (0.455) → 342×480 (0.713)  세운 웨건 정면 54×76(0.71)
   *     wagon.top   236×213 (1.108) → 480×177 (2.712)  세워 둔 웨건의 상단면 54×20(2.70) 띠
   *     suitcase.top 300×420 (0.714) → 480×345 (1.391) 눕힌 캐리어를 위에서 본 넓은 면 55×40(1.38)
   *   → 눕힌 캐리어(top)·세운 웨건 정면(front)·세운 웨건 상단면(top)이 처음으로 제 비율을 갖는다.
   */
  var CARGO_CUTOUT = {
    suitcase: {
      front: { src: "assets/cargo-suitcase-front.webp", ratio: 0.721 },
      side: { src: "assets/cargo-suitcase-side.webp", ratio: 0.429 },
      flat: { src: "assets/cargo-suitcase-flat.webp", ratio: 1.995 },
      /* v3.54 — 눕힌 캐리어를 위에서 본 넓은 면(55×40 = 1.38) 전용 컷으로 교체(480×345, 1.3913) */
      top: { src: "assets/cargo-suitcase-top.webp?v=354", ratio: 1.3913 },
      topStanding: { src: "assets/cargo-suitcase-top-standing.webp", ratio: 1.752 }
    },
    bag: {
      /* v3.54 — 정면 컷을 실물 넓은 면 비율(42×32 = 1.31)에 맞춰 교체(480×425, 1.1294) */
      front: { src: "assets/cargo-bag-front.webp?v=354", ratio: 1.1294 },
      side: { src: "assets/cargo-bag-side.webp", ratio: 0.526 },
      flat: { src: "assets/cargo-bag-flat.webp", ratio: 1.963 },
      top: { src: "assets/cargo-bag-top.webp", ratio: 1.161 }
    },
    wagon: {
      /* v3.54 — 세운 웨건 정면(54×76 = 0.71) 컷 교체(342×480, 0.7125) · 위에서 본 띠(54×20 = 2.70) 컷 교체(480×177, 2.7119) */
      front: { src: "assets/cargo-wagon-front.webp?v=354", ratio: 0.7125 },
      side: { src: "assets/cargo-wagon-side.webp", ratio: 0.304 },
      flat: { src: "assets/cargo-wagon-flat.webp", ratio: 2.591 },
      top: { src: "assets/cargo-wagon-top.webp?v=354", ratio: 2.7119 }
    }
  };

  /** 추가 짐 프리셋 → 컷아웃 세트 키(suitcase | bag | wagon) */
  function cargoCutoutKind(cargo) {
    if (!cargo) return "suitcase";
    var id = String(cargo.cargoId || cargo.id || "");
    if (id === "diaper-bag") return "bag";
    if (id === "wagon") return "wagon";
    if (cargo.cutoutKind && CARGO_CUTOUT[cargo.cutoutKind]) return cargo.cutoutKind;
    var nm = String(cargo.name || cargo.card || cargo.label || "");
    if (/가방/.test(nm)) return "bag";
    if (/웨건/.test(nm)) return "wagon";
    return "suitcase";
  }

  /*
   * v3.53 — 추가 짐 컷아웃은 '보이는 면'이 정한다.
   * 배치 박스 fw(가로) × fd(깊이) × fh(높이)는 물체 세 변(예 20인치 55·40·23)을 그대로 돌려놓은 것이라,
   * 시청자를 향한 면(뒤에서 보기 = 가로×높이, 위에서 보기 = 가로×깊이)이 물체의 어느 면인지 알 수 있다.
   *   broad    = 가장 큰 두 변(55×40, 앞·뒷면)   → 뒤: front / 위: top
   *   longthin = 가장 긴 변 + 가장 짧은 변(55×23, 옆면) → flat(눕힌 옆모습) · side
   *   end      = 중간 변 + 가장 짧은 변(40×23, 끝면)  → topStanding(세운 캐리어 상단면)
   * v3.52까지는 fh(높이)만 보고 골라서, 77×52 처럼 넓은 면이 앞을 향한 박스에 세로 컷(front 0.72)을
   * 앉혀 좌우에 큰 여백이 생기고(front 2.05~3.09배 오차) 시작 방향(예: 55×23 박스에 front)도 틀렸다.
   * 이제 면에 맞는 컷 후보 중 **박스 비율과 가장 가까운 것**을 고르고, 컷의 긴 축이 박스와 어긋나면
   * 90° 돌려(rot) 그린다 — 돌려 그리는 편이 0.15배 이상 비율이 좋아질 때만.
   * v3.54 — 웨건은 그림이 가리키는 면이 달라 CARGO_KIND_FACE_CUTS 로 위에서 보기 후보를 바꾼다.
   */
  var CARGO_FACE_CUTS = {
    rear: { broad: ["front"], longthin: ["flat", "side"], end: ["topStanding", "side", "front", "flat"] },
    plan: { broad: ["top"], longthin: ["flat", "top"], end: ["topStanding", "top", "flat"] }
  };
  /*
   * v3.54 — 웨건은 그림이 그리는 면이 다른 두 종류와 다르다.
   *   · 새 접이식 웨건 정면(front 342×480, 0.713) = 세운 웨건의 큰 면 54×76
   *   · 새 위에서 본 띠(top 480×177, 2.712) = 세워 둔 웨건의 상단면 54×20 → 위에서 보기 'end'(중간 변+짧은 변)
   *   · 눕혀 놓은 웨건의 위에서 본 큰 면(54×76 = 0.71)은 위 컷이 아니라 front 그림이 맞다.
   * 그래서 웨건의 위에서 보기만 후보를 바꿔 쓴다 — v3.53처럼 눕힌 웨건에 1.108짜리 top 을 넣어 1.93배로 벌어지지 않게.
   */
  var CARGO_KIND_FACE_CUTS = {
    wagon: {
      plan: { broad: ["front"], longthin: ["side"], end: ["top", "flat"] }
    }
  };

  /** 추가 짐 세트·뷰·면 → 그 면을 그린 컷 후보 */
  function cargoFaceCuts(kind, view, face) {
    var byKind = (CARGO_KIND_FACE_CUTS[kind] || {})[view];
    var list = byKind && byKind[face];
    if (!list) list = ((CARGO_FACE_CUTS[view] || {})[face]) || ["front"];
    return list;
  }
  var CARGO_VIEW_KEYS = {
    rear: ["front", "side", "flat", "topStanding"],
    plan: ["top", "topStanding", "flat"]
  };

  /** 보이는 면(두 변)이 물체의 어느 면인지 — broad(큰 면) · longthin(긴 옆면) · end(끝면) */
  function cargoFaceKind(fw, fd, fh, view) {
    var s = [fw, fd, fh].slice().sort(function (a, b) { return b - a; });
    var b = view === "plan" ? fd : fh;
    var P = Math.max(fw, b), Q = Math.min(fw, b);
    var near = function (x, y) { return Math.abs(x - y) < 0.51; };
    if (near(P, s[0]) && near(Q, s[1])) return "broad";
    if (near(P, s[0]) && near(Q, s[2])) return "longthin";
    if (near(P, s[1]) && near(Q, s[2])) return "end";
    return "broad";
  }

  /**
   * 90° 회전 비용 — 회전해 그리는 것이 "방향"을 틀리게 보이면 크게, 단순히 긴 축만 돌리는 것이면 작게.
   *  · 위에서 보기에서 위에서 본 컷(top·topStanding)을 돌리는 것은 제자리에서 방향만 바꾸는 것 → 0.02
   *  · 세운 자세(fh=가장 긴 변)를 front/side 그대로 두고 돌리면 눕힌 것처럼 보임 → 0.6
   *  · 눕힌 자세(fh=가장 짧은 변)의 flat 을 돌리면 세워진 것처럼 보임 → 0.6
   *  · 그 밖(뒤에서 보기에서 상단면 컷을 돌리는 등) 0.2
   */
  function cargoRotCost(key, view, fh, maxD, minD, standH) {
    if (view === "plan" && (key === "top" || key === "topStanding")) return 0.02;
    var near = function (x, y) { return Math.abs(x - y) < 0.51; };
    if ((key === "front" || key === "side") && near(fh, standH)) return 0.6;
    if (key === "flat" && near(fh, minD)) return 0.6;
    return 0.2;
  }

  /**
   * 추가 짐 컷아웃 선택(뒤에서 보기·위에서 보기 공용) — 면 후보 중 박스 비율 오차가 가장 작은 컷 + 회전.
   * @param {string} view "rear" | "plan"
   * @param {string} [cargoId] 프리셋 id — 세운 자세 판단에 프리셋의 높이(h)를 쓴다.
   * @returns {{key:string,kind:string,src:string,ratio:number,rot:boolean,face:string,err:number}|null}
   */
  function cargoCutFor(kind, fw, fd, fh, view, cargoId) {
    var set = CARGO_CUTOUT[kind] || CARGO_CUTOUT.suitcase;
    var face = cargoFaceKind(fw, fd, fh, view);
    var maxD = Math.max(fw, fd, fh), minD = Math.min(fw, fd, fh);
    var preset = cargoById(cargoId);
    var standH = preset && typeof preset.h === "number" ? preset.h : maxD;   /* 물체를 세웠을 때의 높이 */
    var boxR = view === "plan" ? fw / fd : fw / fh;
    var keys = cargoFaceCuts(kind, view, face).filter(function (k) { return !!set[k]; });
    var pool = keys.length ? keys : ["front"];
    var best = null;
    function consider(k, idx) {
      var c = set[k];
      if (!c) return;
      [false, true].forEach(function (rot) {
        var eff = rot ? 1 / c.ratio : c.ratio;
        var err = Math.max(eff / boxR, boxR / eff);
        var score = err + (rot ? cargoRotCost(k, view, fh, maxD, minD, standH) : 0) + idx * 0.03;
        if (!best || score < best.score - 1e-9) best = { key: k, cut: c, rot: rot, err: err, score: score };
      });
    }
    pool.forEach(consider);
    /* 정답 면 후보가 모두 1.45배 넘게 어긋나면(그림이 그 면 비율과 다른 경우) 같은 뷰에서 쓸 수 있는
       다른 컷도 본다 — 0.15배 이상 좋아질 때만 (예: 웨건 위에서 보기 54×20 → flat) */
    if (best.err > 1.45) {
      (CARGO_VIEW_KEYS[view] || []).forEach(function (k) {
        if (pool.indexOf(k) !== -1) return;
        consider(k, pool.length);
      });
    }
    return { key: best.key, kind: kind, src: best.cut.src, ratio: best.cut.ratio, rot: !!best.rot, face: face, err: best.err };
  }

  /**
   * 뒤에서 보기 추가 짐 실사 컷아웃(v3.53) — fw × fh 박스 안에 비율 그대로(xMidYMax meet) 바닥에 앉히고,
   * 컷의 긴 축이 박스와 어긋나면(rot) 박스 중심으로 90° 돌려 그린다(돌린 컷은 가운데 정렬).
   */
  function rearCargoPhoto(x, y, w, h, cut, attrs) {
    if (!cut) return "";
    var cx = x + w / 2, cy = y + h / 2;
    var lw = cut.rot ? h : w, lh = cut.rot ? w : h;
    var par = cut.rot ? "xMidYMid meet" : "xMidYMax meet";
    var img = '<image href="' + cut.src + '" x="' + f(cx - lw / 2) + '" y="' + f(cy - lh / 2) +
      '" width="' + f(lw) + '" height="' + f(lh) + '" preserveAspectRatio="' + par + '" data-el="carrier"' +
      ' data-cut="' + cut.key + '" data-cargo-kind="' + cut.kind + '" data-cut-ratio="' + f(cut.ratio) +
      '" data-cut-rot="' + (cut.rot ? "1" : "0") + '"' + (attrs || "") + '/>';
    if (!cut.rot) return img;
    return '<g data-el="cargo-rot" data-rot90="1" transform="rotate(90 ' + f(cx) + " " + f(cy) + ')">' + img + "</g>";
  }

  /**
   * 뒤에서 보기 추가 짐 컷아웃(v3.32 → v3.53 면 기준) — 시청자를 향한 면(fw × fh)에 맞는 컷.
   *  · 큰 면(예 77×52)  → front (세운 정면) · 박스가 가로로 넓으면 90° 돌려 눕힌 모습
   *  · 긴 옆면(77×30)   → flat (눕힌 옆모습) / side (세운 옆면·가로 박스면 90°)
   *  · 끝면(52×30)      → topStanding (캐리어 상단면)
   * @returns {{key:string, kind:string, src:string, ratio:number, rot:boolean}|null}
   */
  function cargoRearCutout(it) {
    if (!it) return null;
    var fw = Number(it.fw), fd = Number(it.fd), fh = Number(it.fh);
    if (!(fw > 0) || !(fd > 0) || !(fh > 0)) return null;
    return cargoCutFor(cargoCutoutKind(it), fw, fd, fh, "rear", it.cargoId);
  }

  /**
   * 위에서 보기 추가 짐 컷아웃(v3.32 → v3.34 topStanding → v3.53 면 기준) — 위에서 본 면(fw × fd)에 맞는 컷.
   *  · 큰 면(캐리어를 눕힌 55×40) → top · 세운 캐리어의 상단면(40×23) → topStanding
   *  · 긴 옆면(55×23) → flat (세운 캐리어를 위에서 보면 긴 옆면만 보임)
   * 컷 원본의 긴 축과 박스 긴 축이 어긋나면 90° 돌려(rot) 그린다.
   * @returns {{key:string, kind:string, src:string, ratio:number, rot:boolean}|null}
   */
  function cargoPlanCutout(it) {
    if (!it) return null;
    var fw = Number(it.fw), fd = Number(it.fd), fh = Number(it.fh);
    if (!(fw > 0) || !(fd > 0)) return null;
    if (!(fh > 0)) fh = Math.min(fw, fd);
    return cargoCutFor(cargoCutoutKind(it), fw, fd, fh, "plan", it.cargoId);
  }

  /*
   * 유모차 타입(디럭스/절충형/휴대용) × 뷰(정면/측면/눕힘) 실사 컷아웃 9종 (v3.22)
   * + 트라이크 3종 (v3.43) — 확정 3뷰 시트에서 누끼를 딴 것 — tools/prep-stroller-types.py · prep-stroller-trike.py.
   *   ratio: 실제 픽셀 비율(가로/세로). 배치 박스 비율과 비교해 가장 덜 찌그러지는 컷을 고른다.
   *   front = 세운 정면, side = 세운 측면(좁고 김), flat = 눕힌 모습(가로로 넓음)
   *   ※ 트라이크의 flat 은 다른 3종과 달리 '위에서 본 윗모습'이며 세로로 길다(ratio 0.697).
   *     위에서 보기(눕히기)와 뒤에서 보기 중간 90°에 쓰이고, 뒤에서 보기·위에서 보기의 회전(rot)은 컷 비율로 판단한다.
   *   + 트라이크 눕힘 끝면 컷 flatEnd (v3.46) — downloads/stroller-trike-flat-end-v2.png 누끼
   *     (tools/prep-stroller-trike-flat-end.py). 눕힌 트라이크를 끝면 쪽에서 본 모습(가로 1.359).
   *     뒤에서 보기 눕히기에서 끝면이 앞을 향할 때(w <= d), 위에서 보기 세우기(v3.65부터),
   *     그리고 뒤에서 보기 중간 90°(v3.65)에 쓴다.
   *   v3.65 (= v3.59 이관) — 트라이크 4컷 닫힌 순백 배경 구멍·바닥 그림자 틈 전수 제거(tools/prep-stroller-trike-fix.py),
   *     크롭 경계가 1~2px 달라져 ratio 갱신 · 캐시 버스팅 ?v=365.
   */
  var STROLLER_CUTOUT = {
    deluxe: {
      ko: "디럭스",
      front: { src: "assets/stroller-deluxe-front.webp", ratio: 0.716 },
      side: { src: "assets/stroller-deluxe-side.webp", ratio: 0.473 },
      flat: { src: "assets/stroller-deluxe-flat.webp", ratio: 1.553 }
    },
    mid: {
      ko: "절충형",
      front: { src: "assets/stroller-mid-front.webp", ratio: 0.736 },
      side: { src: "assets/stroller-mid-side.webp", ratio: 0.413 },
      flat: { src: "assets/stroller-mid-flat.webp", ratio: 1.522 }
    },
    compact: {
      ko: "휴대용",
      front: { src: "assets/stroller-compact-front.webp", ratio: 0.740 },
      side: { src: "assets/stroller-compact-side.webp", ratio: 0.403 },
      flat: { src: "assets/stroller-compact-flat.webp", ratio: 1.756 }
    },
    trike: {
      ko: "트라이크",
      front: { src: "assets/stroller-trike-front.webp?v=365", ratio: 0.591 },
      side: { src: "assets/stroller-trike-side.webp?v=365", ratio: 0.617 },
      flat: { src: "assets/stroller-trike-flat.webp?v=365", ratio: 0.697 },
      flatEnd: { src: "assets/stroller-trike-flat-end.webp?v=365", ratio: 1.359 }
    },
    /* v3.51 쌍둥이(가로형) — 가로로 넓은 3뷰: 정면(세우기, 460×435) · 측면(90° 회전, 300×733) · 윗모습(눕히기, 560×253).
       tools/prep-stroller-twin.py — downloads/stroller-twin-{front,side,flat-v2}.png 누끼.
       v3.52 — 닫힌 순백 배경 구멍(핸들바 아치 아래·바퀴 살 안쪽) 제거본으로 교체, 캐시 버스팅 ?v=352. */
    twin: {
      ko: "쌍둥이",
      front: { src: "assets/stroller-twin-front.webp?v=352", ratio: 1.0575 },
      side: { src: "assets/stroller-twin-side.webp?v=352", ratio: 0.4093 },
      flat: { src: "assets/stroller-twin-flat.webp?v=352", ratio: 2.2134 }
    }
  };
  /* v3.69 — 같은 바퀴 끝면의 후보만 비율에 따라 선택한다. 방향이나 다른 면으로 대체하지 않는다. */
  var STROLLER_WHEEL_END = {
    deluxe: [{src: "assets/stroller-deluxe-wheel-end.webp?v=369", ratio: 1.7021}, {src: "assets/stroller-deluxe-wheel-end-narrow.webp?v=369", ratio: 1.206}, {src: "assets/stroller-deluxe-wheel-end-medium.webp?v=369", ratio: 1.3833}, {src: "assets/stroller-deluxe-wheel-end-wide.webp?v=369", ratio: 2.1525}],
    mid: [{src: "assets/stroller-mid-wheel-end.webp?v=369", ratio: 1.6382}, {src: "assets/stroller-mid-wheel-end-narrow.webp?v=369", ratio: 1.3296}, {src: "assets/stroller-mid-wheel-end-square.webp?v=369", ratio: 1.0714}],
    compact: [{src: "assets/stroller-compact-wheel-end.webp?v=369", ratio: 1.8113}, {src: "assets/stroller-compact-wheel-end-wide.webp?v=369", ratio: 2.5668}, {src: "assets/stroller-compact-wheel-end-narrow.webp?v=369", ratio: 1.4286}, {src: "assets/stroller-compact-wheel-end-medium.webp?v=369", ratio: 2.1622}],
    twin: [{src: "assets/stroller-twin-wheel-end.webp?v=369", ratio: 2.3645}, {src: "assets/stroller-twin-wheel-end-wide.webp?v=369", ratio: 3.1579}],
    trike: [{src: "assets/stroller-trike-wheel-end.webp?v=369", ratio: 1.3559}, {src: "assets/stroller-trike-wheel-end-wide.webp?v=369", ratio: 1.92}]
  };
  var STROLLER_TYPE_KEYS = { "디럭스": "deluxe", "절충형": "mid", "휴대용": "compact", "트라이크": "trike", "쌍둥이": "twin" };

  /** 유모차 item.type("디럭스"/"절충형"/"휴대용"/"트라이크") → 컷아웃 세트 키. 표기 흔들림·미지정은 크기로 보정 */
  function strollerTypeKey(item) {
    var t = String((item && item.type) || "").trim();
    if (STROLLER_TYPE_KEYS[t]) return STROLLER_TYPE_KEYS[t];
    if (t.indexOf("트라이크") !== -1) return "trike";
    if (t.indexOf("쌍둥이") !== -1 || t.indexOf("트윈") !== -1) return "twin";
    if (t.indexOf("디럭스") !== -1) return "deluxe";
    if (t.indexOf("절충") !== -1) return "mid";
    if (t.indexOf("휴대") !== -1) return "compact";
    /* 타입 표기가 없는 직접 입력 — 가장 긴 접이 변으로 대략 판정(90cm↑ 디럭스, 60cm↓ 휴대용) */
    var dim = function (v) { v = typeof v === "number" ? v : parseFloat(v); return isFinite(v) ? v : 0; };
    var longest = Math.max(dim(item && item.w), dim(item && item.d), dim(item && item.h));
    if (longest >= 85) return "deluxe";
    if (longest <= 60) return "compact";
    return "mid";
  }

  /**
   * 배치 박스(가로×세로)에 가장 잘 맞는 컷아웃 — 같은 자세의 후보 중 비율 차이가 가장 작은 것.
   * stance 'flat' → 눕힌 컷 / 'upright'·'mid' → 세운 정면·측면 중 박스 비율에 가까운 쪽.
   * 이미지는 항상 비율 그대로(meet) 그리므로 늘어나지 않고, 이 선택이 여백만 줄인다.
   * forceKey(v3.25) — 'front'/'side'/'flat' 을 주면 비율 비교 없이 그 컷을 쓴다(보는 면이 정해진 경우).
   *   · 위에서 보기(planStrollerTop)는 v3.26부터 자세가 보는 면을 정해 forceKey로 넘긴다
   *     (세우기=flat · 눕히기=front · 중간=side). 비율 비교보다 먼저 적용된다.
   */
  function strollerCutout(item, boxW, boxH, stance, forceKey) {
    var tkey = strollerTypeKey(item);
    var set = STROLLER_CUTOUT[tkey] || STROLLER_CUTOUT.mid;
    var st = stance === "flat" ? "flat" : (stance === "upright" ? "upright" : "mid");
    var want = (boxW > 0 && boxH > 0) ? boxW / boxH : 1;
    if (forceKey === "wheelEnd") {
      var candidates = STROLLER_WHEEL_END[tkey];
      var wheel = candidates.reduce(function (best, c) {
        return Math.abs(Math.log(want / c.ratio)) < Math.abs(Math.log(want / best.ratio)) ? c : best;
      }, candidates[0]);
      return { key: "wheelEnd", src: wheel.src, ratio: wheel.ratio, type: tkey, typeKo: set.ko,
        stance: st, fit: Math.abs(Math.log(want / wheel.ratio)) };
    }
    if (forceKey && set[forceKey]) {
      var forced = set[forceKey];
      return { key: forceKey, src: forced.src, ratio: forced.ratio, type: tkey, typeKo: set.ko, stance: st, fit: 0 };
    }
    var keys = st === "flat" ? ["flat"] : ["front", "side"];
    var best = keys[0], bestErr = Infinity;
    keys.forEach(function (k) {
      var c = set[k];
      if (!c) return;
      var err = Math.abs(Math.log(want) - Math.log(c.ratio));
      if (err < bestErr) { bestErr = err; best = k; }
    });
    var cut = set[best];
    return { key: best, src: cut.src, ratio: cut.ratio, type: tkey, typeKo: set.ko, stance: st, fit: bestErr };
  }

  /**
   * v3.69 — 하나의 방향에서 두 시점을 투영한다.
   * local W(폭), F(시트 앞면/접이 두께), H(바퀴→손잡이) / world x(우), y(입구), z(위).
   * 6개 배치 치수는 그대로. 길이/부호/회전은 물리 배치의 대표 방향만 정하며 판정에는 관여하지 않는다.
   * 회전은 세계 z축 기준 시계 방향 90°. 정면과 측면, 손잡이와 바퀴 끝면은 서로 다른 법선이다.
   */
  function oppositeAxis(axis) { return axis.charAt(0) === "-" ? axis.slice(1) : "-" + axis; }
  function turnStrollerAxis(axis) {
    return ({ x: "y", y: "-x", "-x": "-y", "-y": "x", z: "z", "-z": "-z" })[axis];
  }
  /* Photo atlas assets are matched to dimensioned catalog models.
     Check id AND current dimensions so edited/custom specs never silently reuse a different model. */
  function stroller3dModel(item) {
    var model = item && STROLLER_3D && STROLLER_3D.models && STROLLER_3D.models[item.id];
    if (!model) return null;
    var a = model.axes.slice().sort(function (x, y) { return x-y; });
    var b = [Number(item.w), Number(item.d), Number(item.h)].sort(function (x, y) { return x-y; });
    return a.every(function (x, i) { return isFinite(b[i]) && Math.abs(x-b[i]) < 1e-6; }) ? model : null;
  }
  function strollerBodyAxes(item) {
    var model = stroller3dModel(item);
    if (model) return { W: model.axes[0], F: model.axes[1], H: model.axes[2] };
    var dims = [Number(item.w), Number(item.d), Number(item.h)].sort(function (a, b) { return a - b; });
    var h = strollerTypeKey(item) === "twin" ? twinUprightH(item) : dims[2];
    var rest = dims.slice();
    rest.splice(rest.indexOf(h), 1);
    return { W: rest[1], F: rest[0], H: h };
  }
  function strollerOrientation(item, perm, stance, rotated) {
    var st = stance === "upright" ? "upright" : stance === "mid" ? "mid" : "flat";
    var dim = strollerBodyAxes(item);
    var axes, nativeW, nativeD;
    if (st === "upright") {
      axes = { W: "x", F: "y", H: "z" };
      nativeW = dim.W; nativeD = dim.F;
    } else if (st === "flat") {
      axes = { W: "x", F: "z", H: "-y" };
      nativeW = dim.W; nativeD = dim.H;
    } else {
      axes = { W: "-z", F: "x", H: "-y" };
      nativeW = dim.F; nativeD = dim.H;
    }
    /* 유효 치수는 순열이므로 정확한 일치. 같은 변(직접 입력)에서는 실제 회전 버튼을 따른다.
       cw/ch로 직접 호출하는 과거 테스트·미리보기에도 같은 축 비율 계산만 사용한다. */
    var ratio = Number(perm.w) / Number(perm.d || perm.w);
    var natural = nativeW / nativeD;
    var e0 = Math.abs(Math.log(ratio / natural)), e90 = Math.abs(Math.log(ratio * natural));
    var turned = Math.abs(e0 - e90) < 1e-7 ? !!rotated : e90 < e0;
    if (turned) Object.keys(axes).forEach(function (k) { axes[k] = turnStrollerAxis(axes[k]); });
    var type = strollerTypeKey(item);
    function world(local) {
      return local.charAt(0) === "-" ? oppositeAxis(axes[local.slice(1)]) : axes[local];
    }
    function project(normal, down, view) {
      var local = ["W", "-W", "F", "-F", "H", "-H"].filter(function (a) { return world(a) === normal; })[0];
      var key, right, sourceDown, mirror = false;
      if (local === "H") { key = (type === "trike" ? PLAN_CUT_BY_STANCE_TRIKE : PLAN_CUT_BY_STANCE).upright; right = "W"; sourceDown = "F"; }
      else if (local === "-H") { key = "wheelEnd"; right = "W"; sourceDown = "-F"; }
      else if (local === "F") {
        key = view === "top" ? (type === "trike" ? PLAN_CUT_BY_STANCE_TRIKE : PLAN_CUT_BY_STANCE).flat : "front"; right = "W"; sourceDown = "-H";
      } else {
        /* 대표 측면은 좌우 대칭 도식. 트라이크 원본만 앞바퀴가 왼쪽을 향한다. */
        key = "side"; right = local === "W" ? "-F" : "F"; sourceDown = "-H";
        mirror = type === "trike" ? local === "-W" : local === "W";
      }
      var worldRight = world(right);
      var angle = worldRight === "x" ? 0 : worldRight === down ? 90 : worldRight === "-x" ? 180 : 270;
      return { key: key, angle: angle, mirror: mirror, face: local, right: worldRight, down: world(sourceDown) };
    }
    return { stance: st, turned: turned, axes: axes, top: project("z", "y", "top"),
      rear: project("y", "-z", "rear") };
  }
  /** v3.70 — Project the signed face of the same measured folded envelope.
      Screen axes are right=x, down=y for top; right=x, down=-z for rear.
      The source camera's signed basis is stored with the atlas — no heuristic
      image choice or independent stretching/rotation of a different face. */
  function stroller3dProjection(item, perm, stance, rotated, view) {
    var model = stroller3dModel(item);
    if (!model || !perm || ![perm.w, perm.d, perm.h].every(function (x) { return x > 0 && isFinite(x); })) return null;
    var o = strollerOrientation(item, perm, stance, rotated);
    var down = view === "top" ? "y" : "-z", normal = view === "top" ? "z" : "y";
    function world(local) {
      return local.charAt(0) === "-" ? oppositeAxis(o.axes[local.slice(1)]) : o.axes[local];
    }
    var face = ["W","-W","F","-F","H","-H"].filter(function (a) { return world(a) === normal; })[0];
    var src = model.faces[face], atlas = STROLLER_3D.atlases[model.type];
    if (!src || !atlas) return null;
    function basis(a) {
      if (a === "x") return [1,0];
      if (a === "-x") return [-1,0];
      if (a === down) return [0,1];
      if (a === oppositeAxis(down)) return [0,-1];
      return null;
    }
    var r = basis(world(src.r)), d = basis(world(src.d));
    if (!r || !d) return null;
    var expectedW = r[0] ? src.w : src.h, expectedH = r[1] ? src.w : src.h;
    /* Protect against mismatched input/stance contracts (the measured box remains authoritative). */
    if (Math.abs(expectedW - perm.w) > 1e-6 || Math.abs(expectedH - (view === "top" ? perm.d : perm.h)) > 1e-6) return null;
    return { face:face, source:src, atlas:atlas, matrix:[r[0],r[1],d[0],d[1]], orientation:o,
      model:item.id, type:model.type, rotated:!!rotated, profile:model.profile, evidence:model.source, screenW:expectedW, screenH:expectedH };
  }
  function stroller3dSVG(p, cx, cy, worldPxW, worldPxH, view, opacity) {
    var mat=p.matrix, src=p.source, atlas=p.atlas;
    var localW=mat[0] ? worldPxW : worldPxH, localH=mat[1] ? worldPxW : worldPxH;
    var faceKey=p.face === "H" ? "flat" : p.face === "-H" ? "wheelEnd" : p.face === "F" ? "front" : p.face === "-F" ? "back" : "side";
    var angle=mat[0] === 1 ? 0 : mat[1] === 1 ? 90 : mat[0] === -1 ? 180 : 270;
    var el=view === "top" ? "plan-stroller-photo" : "stroller-photo";
    var attrs=' data-3d-model="' + escAttr(p.model) + '" data-profile="' + escAttr(p.profile) +
      '" data-face="' + p.face + '" data-cutout="' + faceKey + '" data-stroller-type="' + p.type +
      '" data-body-axes="' + [p.orientation.axes.W,p.orientation.axes.F,p.orientation.axes.H].join(",") +
      '" data-handle-axis="' + p.orientation.axes.H + '" data-source-right="' + src.r + '" data-source-down="' + src.d +
      '" data-angle="' + angle + '" data-mirror="' + ((mat[0]*mat[3]-mat[1]*mat[2]) < 0 ? "1" : "0") +
      '" data-fit-sx="1" data-fit-sy="1" data-cutout-ratio="' + src.ratio + '"';
    return '<g data-el="' + (view==="top" ? "plan-stroller" : "rear-stroller-3d") + '"' + attrs +
      ' style="filter:drop-shadow(0 0 0.9px rgba(242,249,247,.82))" data-stance="' + p.orientation.stance + '" data-rotated="' + (p.rotated ? "1" : "0") + '" transform="matrix(' + mat.join(" ") + " " + f(cx) + " " + f(cy) + ')" opacity="' +
      (opacity == null ? "1" : opacity) + '">' +
      '<svg x="' + f(-localW/2) + '" y="' + f(-localH/2) + '" width="' + f(localW) + '" height="' + f(localH) +
      '" viewBox="' + src.p.join(" ") + '" preserveAspectRatio="xMidYMid meet" overflow="hidden" data-3d-tile="' + src.p.join(",") + '">' +
      '<image href="' + atlas.src + '" x="0" y="0" width="' + atlas.w + '" height="' + atlas.h +
      '" preserveAspectRatio="xMidYMid meet" data-el="' + el + '"/></svg></g>';
  }
  function strollerProjectionTransform(p, cx, cy) {
    var t = p.angle ? "rotate(" + p.angle + " " + f(cx) + " " + f(cy) + ")" : "";
    if (p.mirror) t += (t ? " " : "") + "translate(" + f(2 * cx) + " 0) scale(-1 1)";
    return t;
  }
  function strollerProjectionAttrs(o, p) {
    return ' data-face="' + p.face + '" data-angle="' + p.angle + '" data-mirror="' + (p.mirror ? "1" : "0") +
      '" data-handle-axis="' + o.axes.H + '" data-body-axes="' + [o.axes.W, o.axes.F, o.axes.H].join(",") + '"';
  }
  function rearCutout(item, perm, stance, rotated) {
    if (!item || !perm) return null;
    var o = strollerOrientation(item, perm, stance, rotated), p = o.rear;
    var rot = p.angle % 180 !== 0;
    return { cut: strollerCutout(item, rot ? perm.h : perm.w, rot ? perm.w : perm.h, o.stance, p.key),
      rot: rot, projection: p, orientation: o };
  }

  function trunkPhoto(bodyType) {
    return TRUNK_PHOTO[bodyType] || TRUNK_PHOTO.suvM;
  }

  /** 추가 짐 프리셋 → AI 컷아웃 키 */
  function cargoPhotoKey(cargo) {
    var id = String((cargo && cargo.cargoId) || "");
    if (id === "diaper-bag") return "bag";
    if (id === "wagon") return "wagon";
    return "suitcase";
  }

  /** 차급(segment) → 차체 타입 6종 */
  function bodyTypeFor(trunk) {
    trunk = trunk || {};
    var seg = String(trunk.segment == null ? "" : trunk.segment);
    if (seg.indexOf("경차") !== -1) return "kei";
    if (seg.indexOf("MPV") !== -1 || seg.indexOf("미니밴") !== -1 || seg.indexOf("밴") !== -1) return "van";
    if (seg.indexOf("SUV") !== -1 || seg.indexOf("RV") !== -1) {
      return (seg.indexOf("소형") !== -1 || seg.indexOf("준중형") !== -1) ? "suvS" : "suvM";
    }
    /* v3.48 — 해치백·왜건은 세단과 다른 전용 뒤모습(trunk-hatch.webp)을 쓴다 */
    if (seg.indexOf("해치백") !== -1 || seg.indexOf("왜건") !== -1) return "hatch";
    if (seg) return "sedan";
    /* 차급이 없는 직접 입력 차량 — 트렁크 높이로 추정 (세단 55cm 안팎 / SUV 70cm 이상) */
    var h = trunk.h;
    if (typeof h === "number" && isFinite(h) && h > 0) {
      if (h >= 88) return "van";
      if (h >= 64) return "suvM";
      return "sedan";
    }
    return "suvM";
  }

  /** 차종 구분(segment) → 후면 프레임 종류 */
  function frameKindFor(segment) {
    var s = String(segment == null ? "" : segment);
    if (s.indexOf("경차") !== -1) return "kei";
    if (s.indexOf("세단") !== -1) return "sedan";
    if (s.indexOf("MPV") !== -1 || s.indexOf("미니밴") !== -1) return "van";
    if (s.indexOf("해치백") !== -1 || s.indexOf("왜건") !== -1) return "hatch";
    return "suv";
  }

  /** 휠하우스 돌출 폭(cm) — 트렁크 폭(내측 최소폭)에 비례해 결정 */
  function archWidth(trunk) {
    var w = trunk && trunk.w;
    if (typeof w !== "number" || !isFinite(w) || w <= 0) return 0;
    return Math.round(Math.min(11, Math.max(4.5, w * 0.08)) * 10) / 10;
  }

  /** 후면 뷰 치수 계산 (테스트·도면 공용) */
  function rearGeometry(trunk, perm) {
    trunk = trunk || {};
    var w = trunk.w, h = trunk.h;
    var aw = archWidth(trunk);
    var archTop = typeof h === "number" && isFinite(h)
      ? Math.round(Math.min(40, Math.max(8, h * 0.45)) * 10) / 10
      : 20;
    var bodyW = typeof w === "number" && isFinite(w) ? round1(w + aw * 2) : null;
    var apertureH = null;
    if (typeof trunk.openingH === "number" && isFinite(trunk.openingH) && typeof h === "number") {
      apertureH = Math.min(trunk.openingH, h);
    }
    var overW = perm && typeof perm.w === "number" && typeof w === "number" ? Math.max(0, round1(perm.w - w)) : 0;
    var overH = perm && typeof perm.h === "number" && typeof h === "number" ? Math.max(0, round1(perm.h - h)) : 0;
    return {
      archW: aw,
      archTop: archTop,
      bodyW: bodyW,
      apertureH: apertureH,
      overW: overW,
      overH: overH,
      frameKind: frameKindFor(trunk.segment)
    };
  }

  /** 접힌 유모차 컬러 일러스트 (참고 이미지의 세이지/올리브 캐노피 + 다크 프레임 + 더블 바퀴) */
  function foldedStrollerSVG(bx0, bx1, bTop, bBot, tone, compact) {
    var wpx = bx1 - bx0, hpx = bBot - bTop;
    if (wpx < 8 || hpx < 10) return "";
    var P = function (fx) { return bx0 + wpx * fx; };
    var U = function (fu) { return bBot - hpx * fu; };   // 바닥에서 위로
    var C = CARC;
    var a = [];
    var r = Math.max(1.9, Math.min(wpx * 0.1, hpx * 0.085));
    var hub = bBot - r * 0.95;
    var tube = Math.max(1.2, Math.min(2.6, wpx * 0.045));

    /* 바닥 접지 그림자 */
    a.push('<ellipse cx="' + f((bx0 + bx1) / 2) + '" cy="' + f(bBot - 0.4) + '" rx="' + f(wpx * 0.46) +
      '" ry="' + f(Math.max(1.1, hpx * 0.017)) + '" fill="rgba(15,23,42,.16)"/>');

    /* 접힌 프레임 — 위에서 아래로 이어지는 다크 튜브 루프 */
    a.push('<path d="M' + f(P(0.26)) + " " + f(hub - r * 0.4) + "L" + f(P(0.3)) + " " + f(U(0.46)) +
      "Q" + f(P(0.5)) + " " + f(U(0.56)) + " " + f(P(0.7)) + " " + f(U(0.46)) +
      "L" + f(P(0.74)) + " " + f(hub - r * 0.4) +
      '" fill="' + C.sageLo + '" fill-opacity=".16" stroke="' + C.frame + '" stroke-width="' + f(tube) +
      '" stroke-linecap="round" stroke-linejoin="round" data-el="stroller-frame"/>');
    /* 실버 서스펜션 기둥 */
    a.push('<path d="M' + f(P(0.26)) + " " + f(hub - r * 0.9) + "L" + f(P(0.26)) + " " + f(U(0.3)) +
      "M" + f(P(0.74)) + " " + f(hub - r * 0.9) + "L" + f(P(0.74)) + " " + f(U(0.3)) +
      '" fill="none" stroke="' + C.steel + '" stroke-width="' + f(Math.max(0.8, tube * 0.55)) + '" stroke-linecap="round"/>');

    /* 언더 바구니 — 다크 메시 */
    if (wpx > 24 && hpx > 24) {
      a.push('<path d="M' + f(P(0.29)) + " " + f(hub - r * 1.35) + "Q" + f(P(0.5)) + " " + f(hub - r * 1.95) + " " +
        f(P(0.71)) + " " + f(hub - r * 1.35) + "L" + f(P(0.68)) + " " + f(hub - r * 0.45) +
        "H" + f(P(0.32)) + "Z" +
        '" fill="' + C.charcoal + '" stroke="' + C.charcoalLo + '" stroke-width="0.6" data-el="stroller-basket"/>');
    }

    /* 접힌 시트 패브릭 — 세이지 그린 (캐노피 아래 한 단) */
    var seatTop = U(0.48), seatBot = U(0.17);
    if (!compact || wpx > 40) {
      a.push('<path d="M' + f(P(0.3)) + " " + f(seatBot) + "L" + f(P(0.31)) + " " + f(seatTop) +
        "H" + f(P(0.69)) + "L" + f(P(0.7)) + " " + f(seatBot) + "Z" +
        '" fill="' + C.sage + '" stroke="' + C.sageLo + '" stroke-width="0.8" data-el="stroller-fabric"/>');
      a.push('<path d="M' + f(P(0.32)) + " " + f(seatTop + (seatBot - seatTop) * 0.28) + "H" + f(P(0.68)) +
        '" stroke="' + C.sageLo + '" stroke-width="0.7" opacity=".55"/>');
    }

    /* 캐노피 — 사진의 세이지 후드 3겹 */
    if (!compact && hpx > 44) {
      var cTop = U(0.88), cBot = U(0.48);
      a.push('<path d="M' + f(P(0.28)) + " " + f(cBot) +
        "Q" + f(P(0.27)) + " " + f(cTop + hpx * 0.03) + " " + f(P(0.5)) + " " + f(cTop) +
        "Q" + f(P(0.73)) + " " + f(cTop + hpx * 0.03) + " " + f(P(0.72)) + " " + f(cBot) +
        "Q" + f(P(0.5)) + " " + f(cBot + hpx * 0.05) + " " + f(P(0.28)) + " " + f(cBot) + "Z" +
        '" fill="' + C.sage + '" stroke="' + C.sageLo + '" stroke-width="0.9" data-el="stroller-canopy"/>');
      /* 후드 주름 3겹 */
      a.push('<path d="M' + f(P(0.32)) + " " + f(U(0.56)) + "Q" + f(P(0.5)) + " " + f(cTop + hpx * 0.06) + " " +
        f(P(0.68)) + " " + f(U(0.56)) +
        '" fill="none" stroke="' + C.sageLo + '" stroke-width="0.8" opacity=".75"/>');
      a.push('<path d="M' + f(P(0.36)) + " " + f(U(0.62)) + "Q" + f(P(0.5)) + " " + f(cTop + hpx * 0.1) + " " +
        f(P(0.64)) + " " + f(U(0.62)) +
        '" fill="none" stroke="' + C.sageLo + '" stroke-width="0.7" opacity=".55"/>');
      a.push('<path d="M' + f(P(0.4)) + " " + f(U(0.74)) + "Q" + f(P(0.47)) + " " + f(cTop + hpx * 0.08) + " " +
        f(P(0.5)) + " " + f(U(0.66)) +
        '" fill="none" stroke="' + C.sageHi + '" stroke-width="' + f(Math.max(1, tube * 0.5)) + '" opacity=".85"/>');
    }

    /* 핸들 — 실버 기둥 + 다크 그립 */
    a.push('<path d="M' + f(P(0.42)) + " " + f(seatTop) + "L" + f(P(0.455)) + " " + f(U(0.9)) +
      "M" + f(P(0.58)) + " " + f(seatTop) + "L" + f(P(0.545)) + " " + f(U(0.9)) +
      '" fill="none" stroke="' + C.steel + '" stroke-width="' + f(Math.max(0.9, tube * 0.5)) + '" stroke-linecap="round"/>');
    a.push('<path d="M' + f(P(0.34)) + " " + f(U(0.9)) + "H" + f(P(0.66)) +
      '" fill="none" stroke="' + C.frame + '" stroke-width="2.6" stroke-linecap="round" data-el="stroller-handle"/>');
    if (!compact && hpx > 52) {
      a.push('<path d="M' + f(P(0.37)) + " " + f(U(0.9) + 0.9) + "H" + f(P(0.63)) +
        '" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="0.8" stroke-linecap="round"/>');
    }

    /* 더블 바퀴 — 한 축에 두 짝 (검정 타이어 + 실버 허브) */
    [[0.26, 0.06], [0.74, 0.06]].forEach(function (ax) {
      var xc = P(ax[0]);
      a.push('<circle cx="' + f(xc - wpx * ax[1]) + '" cy="' + f(hub) + '" r="' + f(r * 0.8) +
        '" fill="' + C.tireHi + '" stroke="' + C.tireLo + '" stroke-width="0.7"/>');
      a.push('<circle cx="' + f(xc + wpx * ax[1]) + '" cy="' + f(hub) + '" r="' + f(r * 0.8) +
        '" fill="' + C.tireHi + '" stroke="' + C.tireLo + '" stroke-width="0.7"/>');
      a.push('<circle cx="' + f(xc) + '" cy="' + f(hub) + '" r="' + f(r) +
        '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.9" data-el="stroller-wheel"/>');
      a.push('<circle cx="' + f(xc) + '" cy="' + f(hub) + '" r="' + f(r * 0.46) + '" fill="' + C.silver +
        '" stroke="' + C.tireLo + '" stroke-width="0.5"/>');
      a.push('<circle cx="' + f(xc) + '" cy="' + f(hub) + '" r="' + f(r * 0.18) + '" fill="' + C.charcoalLo + '"/>');
    });
    return a.join("");
  }


  function rearLabel(trunk, perm, fit, carrier, g, multiAria) {
    var base = "트렁크 뒤에서 본 모습, 휠하우스 사이 폭 " + fmtNum(trunk.w) + "cm · 높이 " + fmtNum(trunk.h) +
      "cm, 접은 유모차 " + fmtNum(perm.w) + " × " + fmtNum(perm.h) + "cm";
    if (fit.status === "no") {
      var parts = [];
      if (g.overW > 0.05) parts.push("폭 " + fmtNum(g.overW) + "cm 넘침");
      if (g.overH > 0.05) parts.push("높이 " + fmtNum(g.overH) + "cm 초과");
      return base + ", " + (parts.join(" · ") || "적재 불가");
    }
    if (g.apertureH != null && g.apertureH < trunk.h - 0.05) base += ", 트렁크 입구 높이 " + fmtNum(g.apertureH) + "cm";
    if (multiAria) base += ", " + multiAria;
    if (carrier) base += ", " + cargoCardName(carrier) + " 함께 적재";
    return base;
  }

  /**
   * 트렁크 뒤에서 본 실제 적재 모습(SVG)
   *  - 세단: 리드 패널 + 낮은 범퍼 턱 / SUV·MPV: 높은 테일게이트 개구부 / 경차: 박스형 해치
   *  - 좌우 벽면 하단 휠하우스 돌출(arch hump)로 유효 적재 폭을 만든다
   *  - 접힌 유모차(바퀴·프레임·손잡이 실루엣)를 배치 폭 × 배치 높이 비례로 배치
   *  - 개구부 높이가 내부 높이보다 낮으면 점선 + "입구 45cm" 표시
   *  - 넘칠 때는 휠하우스·천장을 붉게 넘어가는 모습 + 부족/초과 cm
   */
  /**
   * 뒤에서 본 차체 일러스트 레이어 — 배경 전용 (적재 공간·유모차·버퍼 좌표는 건드리지 않음)
   *   back     : 차체 외곽 실루엣 · 루프 · 리어 글래스  (기존 차체 rect 뒤에 깔린다)
   *   over     : 테일램프 · 범퍼 · 트렁크 래치        (기존 차체 rect 위, 캐비티 밖)
   *   interior : 2열(3열 세움 시 그 시트) 등받이 · 헤드레스트 · 러기지 매트 리브 · 내장재
   *              (캐비티 위, 개구부 클립 안)
   * cx 의 X·fy·s 는 renderRearSVG 가 만든 cm→px 매핑을 그대로 받아 쓰기만 합니다.
   */
  function rearIllustration(trunk, cx) {
    var X = cx.X, fy = cx.fy, s = cx.s, st = cx.st;
    var cavL = cx.cavL, cavR = cx.cavR, bodyW = cx.bodyW, drawW = cx.drawW;
    var w = cx.w, h = cx.h, hEff = cx.hEff, topRim = cx.topRim, lip = cx.lip;
    var aw = cx.aw, archTop = cx.archTop, compact = !!cx.compact;
    var L = -st.side, R = round1(drawW + st.side);
    var T = cx.yTop, B = cx.yBot;
    var shoulderY = h * st.shoulderY;
    var wallT = cavL;
    var out = { back: "", over: "", interior: "", gate: "" };
    var C = CARC;
    var lerp = function (a, b, t) { return a + (b - a) * t; };

    /* ---------- ① 차체 외곽 실루엣 — 펄화이트 차체 + 루프 ---------- */
    var rB = st.botR, rT = st.topR, ins = st.roofInset;
    var shell = "M" + f(X(L)) + " " + f(fy(B + rB)) +
      "Q" + f(X(L)) + " " + f(fy(B)) + " " + f(X(L + rB)) + " " + f(fy(B)) +
      "H" + f(X(R - rB)) +
      "Q" + f(X(R)) + " " + f(fy(B)) + " " + f(X(R)) + " " + f(fy(B + rB)) +
      "V" + f(fy(shoulderY)) +
      "C" + f(X(R)) + " " + f(fy(shoulderY + (T - shoulderY) * 0.55)) + " " +
        f(X(R - ins * 0.3)) + " " + f(fy(T - rT * 0.95)) + " " +
        f(X(R - ins)) + " " + f(fy(T - rT * 0.45)) +
      "Q" + f(X(R - ins - rT * 0.5)) + " " + f(fy(T)) + " " + f(X(R - ins - rT)) + " " + f(fy(T)) +
      "H" + f(X(L + ins + rT)) +
      "Q" + f(X(L + ins + rT * 0.5)) + " " + f(fy(T)) + " " + f(X(L + ins)) + " " + f(fy(T - rT * 0.45)) +
      "C" + f(X(L + ins * 0.3)) + " " + f(fy(T - rT * 0.95)) + " " +
        f(X(L)) + " " + f(fy(shoulderY + (T - shoulderY) * 0.55)) + " " +
        f(X(L)) + " " + f(fy(shoulderY)) +
      "Z";

    var gTopInset = Math.min(st.glass.topInset, Math.max(1.5, wallT + st.side - ins - 1.5));
    var gBot = h + topRim * 0.5;
    var gTop = T - rT * 0.4;
    var glass = "M" + f(X(cavL + st.glass.inset)) + " " + f(fy(gBot)) +
      "H" + f(X(cavR - st.glass.inset)) +
      "L" + f(X(cavR - gTopInset)) + " " + f(fy(gTop)) +
      "H" + f(X(cavL + gTopInset)) + "Z";
    /* 유리 반사 하이라이트 */
    var refl = "M" + f(X(cavL + gTopInset + (cavR - cavL - gTopInset * 2) * 0.16)) + " " + f(fy(gTop + (gBot - gTop) * 0.12)) +
      "L" + f(X(cavL + gTopInset + (cavR - cavL - gTopInset * 2) * 0.34)) + " " + f(fy(gBot - (gBot - gTop) * 0.1)) +
      "L" + f(X(cavL + gTopInset + (cavR - cavL - gTopInset * 2) * 0.44)) + " " + f(fy(gBot - (gBot - gTop) * 0.1)) +
      "L" + f(X(cavL + gTopInset + (cavR - cavL - gTopInset * 2) * 0.26)) + " " + f(fy(gTop + (gBot - gTop) * 0.12)) + "Z";

    var a0 = [];
    a0.push('<path d="' + shell + '" fill="url(#' + cx.idBody + ')" stroke="' + C.bodyEdge + '" stroke-width="1"/>');
    /* 오른쪽면 음영 — 차체 곡면 */
    a0.push('<path d="' + shell + '" fill="url(#' + cx.idShade + ')" opacity=".75"/>');
    /* 루프 상판 — 뒤에서 올려다본 지붕 띠 */
    a0.push('<path d="M' + f(X(L + ins + rT * 0.7)) + " " + f(fy(T - 0.4)) + "H" + f(X(R - ins - rT * 0.7)) +
      "L" + f(X(R - ins - rT * 1.3)) + " " + f(fy(T - st.roof * 0.34)) + "H" + f(X(L + ins + rT * 1.3)) + "Z" +
      '" fill="' + C.silverHi + '" stroke="' + C.bodyEdge + '" stroke-width="0.5" data-el="roof-band"/>');
    /* 리어 글래스 — 세단은 차체에, SUV·MPV·경차는 열린 문에 붙어 올라간다 */
    if (cx.bodyType === "sedan") {
      a0.push('<path d="' + glass + '" fill="url(#' + cx.idGlass + ')" stroke="' + C.bodyEdge + '" stroke-width="0.8" data-el="rear-glass"/>');
      a0.push('<path d="' + refl + '" fill="rgba(255,255,255,.55)" data-el="glass-gloss"/>');
      /* 열선 */
      for (var gl = 1; gl <= 5; gl++) {
        var gt = gl / 6;
        a0.push('<path d="M' + f(X(lerp(cavL + st.glass.inset, cavL + gTopInset, gt))) + " " + f(fy(lerp(gBot, gTop, gt))) +
          "H" + f(X(lerp(cavR - st.glass.inset, cavR - gTopInset, gt))) +
          '" stroke="rgba(90,116,140,.35)" stroke-width="0.45" data-el="heater-line"/>');
      }
    }
    /* D 필러 — 루프에서 어깨선까지 옆 기둥 */
    a0.push('<path d="M' + f(X(L + ins + rT * 0.5)) + " " + f(fy(T - 1)) + "L" + f(X(L + 1.6)) + " " + f(fy(shoulderY + 0.6)) +
      "M" + f(X(R - ins - rT * 0.5)) + " " + f(fy(T - 1)) + "L" + f(X(R - 1.6)) + " " + f(fy(shoulderY + 0.6)) +
      '" stroke="' + C.bodyShade + '" stroke-width="1.1" stroke-linecap="round" data-el="pillar"/>');
    /* 루프 엣지 하이라이트 */
    a0.push('<path d="M' + f(X(L + ins + rT)) + " " + f(fy(T)) + "H" + f(X(R - ins - rT)) +
      '" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" data-el="roof-line"/>');
    /* 어깨선(허리 라인) */
    a0.push('<path d="M' + f(X(L)) + " " + f(fy(shoulderY)) + "H" + f(X(L + rB * 0.6)) +
      "M" + f(X(R - rB * 0.6)) + " " + f(fy(shoulderY)) + "H" + f(X(R)) +
      '" stroke="' + C.bodyShade + '" stroke-width="1.1" stroke-linecap="round" data-el="shoulder"/>');
    /* 차체 모서리 하이라이트 — 옆면 곡면 반사 */
    a0.push('<path d="M' + f(X(L + 1.1)) + " " + f(fy(B + rB * 1.6)) + "V" + f(fy(shoulderY + 1)) +
      "M" + f(X(R - 1.1)) + " " + f(fy(B + rB * 1.6)) + "V" + f(fy(shoulderY + 1)) +
      '" stroke="rgba(255,255,255,.85)" stroke-width="2.4" stroke-linecap="round" data-el="body-edge"/>');
    if (st.label !== "트렁크 리드") {
      /* SUV·MPV·경차 — 루프 스포일러 */
      a0.push('<path d="M' + f(X(cavL + (cavR - cavL) * 0.18)) + " " + f(fy(T - 0.2)) +
        "Q" + f(X((cavL + cavR) / 2)) + " " + f(fy(T - st.roof * 0.22)) + " " +
        f(X(cavR - (cavR - cavL) * 0.18)) + " " + f(fy(T - 0.2)) +
        "L" + f(X(cavR - (cavR - cavL) * 0.2)) + " " + f(fy(T - st.roof * 0.5)) +
        "H" + f(X(cavL + (cavR - cavL) * 0.2)) + "Z" +
        '" fill="' + C.charcoalLo + '" stroke="' + C.charcoalHi + '" stroke-width="0.6" data-el="spoiler"/>');
    }
    out.back = '<g data-el="body-shell" data-body-type="' + cx.bodyType + '" opacity="1">' + a0.join("") + "</g>";

    /* ---------- ② 테일램프 · 범퍼 · 래치 (차체 위에 얹는 트림) ---------- */
    var lampY = h * st.lamp.y;
    var lampH = st.lamp.h > 1 ? st.lamp.h : h * st.lamp.h;
    var lampGap = 1.6;
    var lampWide = Math.max(4, Math.min(Math.abs(cavL - L) - lampGap - 1.2, st.lamp.kind === "bar" ? 5.5 : 16));
    function lampSVG(side) {
      var wid = Math.max(5, Math.min(Math.abs(cavL - L) - 4.2, lampWide));
      var x0 = side < 0 ? cavL - lampGap - wid : cavR + lampGap;
      var cx0 = X(x0), cy0 = fy(lampY + lampH), cw = wid * s, ch = lampH * s;
      if (cw < 2 || ch < 2) return "";
      var ro = Math.min(cw, ch) * (st.lamp.kind === "round" ? 0.45 : st.lamp.kind === "bar" ? 0.3 : 0.3);
      var ri = Math.min(cw, ch) * 0.12;
      /* 바깥쪽(차 모서리)은 크게, 개구부 쪽은 살짝 둥근 테일램프 */
      var d;
      if (side < 0) {
        d = "M" + f(cx0) + " " + f(cy0 + ro) + "Q" + f(cx0) + " " + f(cy0) + " " + f(cx0 + ro) + " " + f(cy0) +
          "H" + f(cx0 + cw - ri) + "Q" + f(cx0 + cw) + " " + f(cy0) + " " + f(cx0 + cw) + " " + f(cy0 + ri) +
          "V" + f(cy0 + ch - ri) + "Q" + f(cx0 + cw) + " " + f(cy0 + ch) + " " + f(cx0 + cw - ri) + " " + f(cy0 + ch) +
          "H" + f(cx0 + ro) + "Q" + f(cx0) + " " + f(cy0 + ch) + " " + f(cx0) + " " + f(cy0 + ch - ro) + "Z";
      } else {
        d = "M" + f(cx0 + cw) + " " + f(cy0 + ro) + "Q" + f(cx0 + cw) + " " + f(cy0) + " " + f(cx0 + cw - ro) + " " + f(cy0) +
          "H" + f(cx0 + ri) + "Q" + f(cx0) + " " + f(cy0) + " " + f(cx0) + " " + f(cy0 + ri) +
          "V" + f(cy0 + ch - ri) + "Q" + f(cx0) + " " + f(cy0 + ch) + " " + f(cx0 + ri) + " " + f(cy0 + ch) +
          "H" + f(cx0 + cw - ro) + "Q" + f(cx0 + cw) + " " + f(cy0 + ch) + " " + f(cx0 + cw) + " " + f(cy0 + ch - ro) + "Z";
      }
      var a = [];
      /* 고무 개스킷 → 렌즈(그라데이션) → 반사판 → 글로스 */
      a.push('<path d="' + d + '" fill="' + CARC.charcoalLo + '" opacity=".75"/>');
      a.push('<path d="' + d + '" fill="rgba(186,64,86,.92)" stroke="rgba(255,196,206,.8)" stroke-width="0.9" data-el="tail-lamp"/>');
      a.push('<path d="' + d + '" fill="url(#' + cx.idLamp + ')" opacity=".92" transform="translate(' + f(0.5 * s) + ' ' + f(-0.5 * s) + ') scale(0.94)"/>');
      if (st.lamp.kind === "wide") {
        a.push('<rect x="' + f(cx0 + cw * 0.1) + '" y="' + f(cy0 + ch * 0.2) + '" width="' + f(cw * 0.8) +
          '" height="' + f(ch * 0.2) + '" rx="' + f(ch * 0.09) + '" fill="rgba(255,236,238,.88)"/>');
        a.push('<rect x="' + f(cx0 + cw * 0.1) + '" y="' + f(cy0 + ch * 0.56) + '" width="' + f(cw * 0.52) +
          '" height="' + f(ch * 0.4) + '" rx="' + f(ch * 0.08) + '" fill="rgba(255,255,255,.42)"/>');
      } else if (st.lamp.kind === "tall") {
        a.push('<rect x="' + f(cx0 + cw * 0.2) + '" y="' + f(cy0 + ch * 0.08) + '" width="' + f(cw * 0.22) +
          '" height="' + f(ch * 0.7) + '" rx="' + f(cw * 0.1) + '" fill="rgba(255,236,238,.8)"/>');
        a.push('<rect x="' + f(cx0 + cw * 0.54) + '" y="' + f(cy0 + ch * 0.66) + '" width="' + f(cw * 0.3) +
          '" height="' + f(ch * 0.24) + '" rx="' + f(cw * 0.08) + '" fill="rgba(255,255,255,.45)"/>');
      } else if (st.lamp.kind === "bar") {
        a.push('<rect x="' + f(cx0 + cw * 0.3) + '" y="' + f(cy0 + ch * 0.05) + '" width="' + f(cw * 0.4) +
          '" height="' + f(ch * 0.9) + '" rx="' + f(cw * 0.14) + '" fill="rgba(255,238,240,.6)"/>');
      } else {
        a.push('<circle cx="' + f(cx0 + cw / 2) + '" cy="' + f(cy0 + ch / 2) + '" r="' + f(Math.min(cw, ch) * 0.26) +
          '" fill="rgba(255,236,238,.8)"/>');
      }
      a.push('<path d="' + d + '" fill="none" stroke="rgba(255,255,255,.42)" stroke-width="0.7"/>');
      return a.join("");
    }

    var bump = "M" + f(X(L)) + " " + f(fy(-lip)) + "H" + f(X(R)) +
      "V" + f(fy(B + rB * 0.8)) +
      "Q" + f(X(R)) + " " + f(fy(B)) + " " + f(X(R - rB * 0.8)) + " " + f(fy(B)) +
      "H" + f(X(L + rB * 0.8)) +
      "Q" + f(X(L)) + " " + f(fy(B)) + " " + f(X(L)) + " " + f(fy(B + rB * 0.8)) + "Z";
    var bumpInner = "";
    if (st.bumperKind === "chrome") {
      bumpInner = '<path d="M' + f(X(L + 1.4)) + " " + f(fy(-lip - st.bumper * 0.52)) + "H" + f(X(R - 1.4)) +
        '" stroke="' + C.skid + '" stroke-linecap="round" stroke-width="' + f(Math.max(0.8, 1.2 * s)) + '"/>';
    } else if (st.bumperKind === "clad") {
      bumpInner = '<rect x="' + f(X(L + 2)) + '" y="' + f(fy(-lip - st.bumper * 0.28)) + '" width="' + f((R - L - 4) * s) +
        '" height="' + f(st.bumper * 0.16 * s) + '" rx="' + f(st.bumper * 0.08 * s) + '" fill="rgba(148,163,184,.4)"/>' +
        '<rect x="' + f(X((L + R) / 2 - (R - L) * 0.16)) + '" y="' + f(fy(-lip - st.bumper * 0.72)) + '" width="' + f((R - L) * 0.32 * s) +
        '" height="' + f(st.bumper * 0.24 * s) + '" rx="' + f(1.2 * s) + '" fill="none" stroke="rgba(203,213,225,.55)" stroke-width="0.8"/>';
    } else if (st.bumperKind === "low") {
      bumpInner = '<path d="M' + f(X(L + 1.6)) + " " + f(fy(-lip - 0.6)) + "H" + f(X(R - 1.6)) +
        '" stroke="' + C.skid + '" stroke-width="' + f(Math.max(0.9, 1.5 * s)) + '" stroke-linecap="round"/>';
    } else {
      bumpInner = '<path d="M' + f(X(L + 1.6)) + " " + f(fy(-lip - st.bumper * 0.4)) + "H" + f(X(R - 1.6)) +
        '" stroke="rgba(203,213,225,.55)" stroke-width="1" stroke-linecap="round"/>';
    }
    /* 하단 실버 스키드플레이트 + 리플렉터 + 주차 센서 */
    var skidW = (R - L) * 0.34, skidH = Math.max(1.6, st.bumper * 0.3);
    var skid = '<path d="M' + f(X((L + R) / 2 - skidW / 2)) + " " + f(fy(-lip - st.bumper * 0.92)) +
      "H" + f(X((L + R) / 2 + skidW / 2)) +
      "L" + f(X((L + R) / 2 + skidW / 2 - 1.4)) + " " + f(fy(-lip - st.bumper * 0.92 + skidH)) +
      "H" + f(X((L + R) / 2 - skidW / 2 + 1.4)) + "Z" +
      '" fill="url(#' + cx.idSkid + ')" stroke="' + C.skidLo + '" stroke-width="0.6" data-el="skid-plate"/>';
    var reflW = (R - L) * 0.09, reflH = Math.max(1.1, st.bumper * 0.16);
    var reflectors = "";
    [-1, 1].forEach(function (sd) {
      var xc = sd < 0 ? L + (R - L) * 0.2 : R - (R - L) * 0.2;
      reflectors += '<rect x="' + f(X(xc - reflW / 2)) + '" y="' + f(fy(-lip - st.bumper * 0.46)) +
        '" width="' + f(reflW * s) + '" height="' + f(reflH * s) + '" rx="' + f(reflH * 0.4 * s) +
        '" fill="#B91C1C" stroke="rgba(255,205,214,.6)" stroke-width="0.5" data-el="reflector"/>';
    });
    var sensors = "";
    for (var sn = 0; sn < 4; sn++) {
      var sx = (L + R) / 2 + (sn - 1.5) * (R - L) * 0.17;
      sensors += '<circle cx="' + f(X(sx)) + '" cy="' + f(fy(-lip - st.bumper * 0.2)) + '" r="' + f(Math.max(0.6, 0.5 * s)) +
        '" fill="' + C.charcoalLo + '" stroke="rgba(203,213,225,.5)" stroke-width="0.4"/>';
    }
    /* 트렁크 래치(잠금장치) — 범퍼 위 가운데 */
    var latchW = Math.min(11, (R - L) * 0.1), latchH = Math.min(2.6, st.bumper * 0.42);
    var latch = '<rect x="' + f(X((L + R) / 2 - latchW / 2)) + '" y="' + f(fy(-lip - 0.3)) + '" width="' + f(latchW * s) +
      '" height="' + f(latchH * s) + '" rx="' + f(latchH * 0.3 * s) + '" fill="' + C.charcoalLo + '" stroke="rgba(203,213,225,.5)" stroke-width="0.8" data-el="latch"/>' +
      '<path d="M' + f(X((L + R) / 2 - latchW * 0.28)) + " " + f(fy(-lip - 0.3 - latchH * 0.5)) + "H" + f(X((L + R) / 2 + latchW * 0.28)) +
      '" stroke="' + C.silver + '" stroke-width="1" stroke-linecap="round"/>';

    out.over = '<g data-el="body-trim" opacity="1">' +
      '<path d="' + bump + '" fill="url(#' + cx.idBump + ')" stroke="' + C.bumpLo + '" stroke-width="0.9" data-el="bumper"/>' +
      bumpInner + skid + reflectors + sensors + latch + lampSVG(-1) + lampSVG(1) +
      "</g>";

    /* ---------- ③ 실내: 매트 리브 · 내장재 · 2열(3열) 시트 ---------- */
    var a = [];
    var far = hEff * st.seat.matFar;
    var bIn = 1.2, tIn = w * 0.14;
    a.push('<path d="M' + f(X(cavL + bIn)) + " " + f(fy(0.4)) + "H" + f(X(cavR - bIn)) +
      "L" + f(X(cavR - tIn)) + " " + f(fy(far)) + "H" + f(X(cavL + tIn)) + "Z" +
      '" fill="#0E2233" stroke="rgba(148,163,184,.35)" stroke-width="0.7" data-el="cargo-mat"/>');
    var ribs = compact ? 4 : 7;
    for (var i = 1; i < ribs; i++) {
      var t = i / ribs;
      a.push('<path d="M' + f(X(cavL + bIn + (w - bIn * 2) * t)) + " " + f(fy(0.9)) + "L" +
        f(X(cavL + tIn + (w - tIn * 2) * t)) + " " + f(fy(far - 0.6)) +
        '" stroke="rgba(148,163,184,.34)" stroke-width="0.8" data-el="mat-rib"/>');
    }
    /* 좌우 내장재(휠하우스 안쪽) — 벽에서 안쪽으로 사라지는 그라데이션 */
    a.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(hEff)) + '" width="' + f((aw + 3) * s) + '" height="' + f(hEff * s) +
      '" fill="url(#' + cx.idPanel + ')" data-el="trim-left"/>');
    a.push('<rect x="' + f(X(cavR - aw - 3)) + '" y="' + f(fy(hEff)) + '" width="' + f((aw + 3) * s) + '" height="' + f(hEff * s) +
      '" fill="url(#' + cx.idPanel + ')" data-el="trim-right"/>');
    /* 아치 위쪽 내장재 곡선 */
    [-1, 1].forEach(function (side) {
      var xo = side < 0 ? cavL : cavR;
      var xi = side < 0 ? cavL + aw : cavR - aw;
      a.push('<path d="M' + f(X(xo)) + " " + f(fy(archTop * 1.08)) + "Q" + f(X(xi)) + " " + f(fy(archTop * 1.02)) + " " +
        f(X(xi)) + " " + f(fy(archTop * 0.55)) + '" fill="none" stroke="rgba(148,163,184,.5)" stroke-width="1" data-el="arch-trim"/>');
    });

    /* 시트 등받이 — 3열 세움 상태면 그 시트(더 가깝고 큼)를, 아니면 2열을 그린다 */
    var rows = st.seat.rows;
    var seatTop = hEff * st.seat.top, seatBot = hEff * st.seat.matFar * 0.92;
    var headH = hEff * st.seat.head;
    if (cx.three) {
      rows = 2;
      seatTop = hEff * 0.46;
      seatBot = hEff * 0.02;
      headH = hEff * 0.13;
    }
    var topIn = 2.2 + bodyW * 0.035;
    a.push('<path d="M' + f(X(cavL + 2.2)) + " " + f(fy(seatBot)) + "H" + f(X(cavR - 2.2)) +
      "L" + f(X(cavR - topIn)) + " " + f(fy(seatTop)) + "H" + f(X(cavL + topIn)) + "Z" +
      '" fill="url(#' + cx.idSeat + ')" stroke="' + C.charcoalHi + '" stroke-width="0.8" data-el="seat-row" data-seat-rows="' + rows + '"/>');
    /* 등받이 위쪽 모서리 하이라이트 + 아래 그늘 */
    a.push('<path d="M' + f(X(cavL + topIn)) + " " + f(fy(seatTop)) + "H" + f(X(cavR - topIn)) +
      '" stroke="rgba(203,213,225,.55)" stroke-width="1.2" stroke-linecap="round" data-el="seat-edge"/>');
    /* 등받이 안쪽 패널 — 시트로 읽히도록 한 단 밝게 */
    a.push('<path d="M' + f(X(cavL + topIn + 1.6)) + " " + f(fy(seatBot + (seatTop - seatBot) * 0.08)) + "H" + f(X(cavR - topIn - 1.6)) +
      "L" + f(X(cavR - topIn - 3.4)) + " " + f(fy(seatTop - (seatTop - seatBot) * 0.12)) + "H" + f(X(cavL + topIn + 3.4)) + "Z" +
      '" fill="rgba(88,102,118,.32)" stroke="rgba(148,163,184,.28)" stroke-width="0.6"/>');
    a.push('<path d="M' + f(X(cavL + 2.6)) + " " + f(fy(seatBot + (seatTop - seatBot) * 0.16)) + "H" + f(X(cavR - 2.6)) +
      '" stroke="rgba(9,15,21,.45)" stroke-width="1.1" data-el="seat-shadow"/>');
    /* 6:4 분할선 + 등판 이음선 */
    var splitX = cavL + 2.2 + (bodyW - 4.4) * st.seat.split;
    a.push('<path d="M' + f(X(splitX)) + " " + f(fy(seatBot + (seatTop - seatBot) * 0.06)) + "V" + f(fy(seatTop - (seatTop - seatBot) * 0.04)) +
      '" stroke="rgba(148,163,184,.55)" stroke-width="1" stroke-dasharray="3 2.4" data-el="seat-split"/>');
    a.push('<path d="M' + f(X(cavL + topIn * 0.6)) + " " + f(fy(seatBot + (seatTop - seatBot) * 0.42)) + "H" + f(X(cavR - topIn * 0.6)) +
      '" stroke="rgba(148,163,184,.3)" stroke-width="0.8" data-el="seat-seam"/>');
    /* 헤드레스트 — 등받이 위 모서리에 기둥으로 이어 붙인다 */
    var headSeg = (bodyW - topIn * 2) / rows;
    var headW = Math.min(headSeg * 0.6, 20);
    for (var r = 0; r < rows; r++) {
      var cxh = cavL + topIn + headSeg * (r + 0.5);
      var hy = seatTop + headH * 0.46;
      a.push('<path d="M' + f(X(cxh - headW * 0.3)) + " " + f(fy(seatTop)) + "V" + f(fy(hy)) +
        "M" + f(X(cxh + headW * 0.3)) + " " + f(fy(seatTop)) + "V" + f(fy(hy)) +
        '" stroke="' + C.steel + '" stroke-width="1.2" stroke-linecap="round" data-el="headrest-post"/>');
      a.push('<rect x="' + f(X(cxh - headW / 2)) + '" y="' + f(fy(hy + headH * 0.86)) + '" width="' + f(headW * s) +
        '" height="' + f(headH * 0.86 * s) + '" rx="' + f(headH * 0.3 * s) + '" fill="' + C.charcoalHi +
        '" stroke="#55616E" stroke-width="0.7" data-el="headrest"/>');
      a.push('<path d="M' + f(X(cxh - headW * 0.34)) + " " + f(fy(hy + headH * 0.66)) + "H" + f(X(cxh + headW * 0.34)) +
        '" stroke="rgba(203,213,225,.28)" stroke-width="0.7"/>');
    }
    out.interior = '<g data-el="interior" opacity="1" clip-path="url(#' + cx.idClipOpen + ')">' + a.join("") + "</g>";

    /* ---------- ④ 열린 테일게이트 — 위로 활짝 젖혀진 문 ---------- */
    var gs = GATE_STYLE[cx.bodyType] || GATE_STYLE.suvM;
    var gH = gs.h, gBot = T - 0.6, gTop = T + gH;
    var gL = L + gs.flare, gR = R - gs.flare;
    var gLt = L + gs.topInset, gRt = R - gs.topInset;
    var gr = Math.min(gs.r, gH * 0.28);
    var gatePath = "M" + f(X(gL)) + " " + f(fy(gBot)) +
      "L" + f(X(gLt)) + " " + f(fy(gTop - gr)) +
      "Q" + f(X(gLt)) + " " + f(fy(gTop)) + " " + f(X(gLt + gr)) + " " + f(fy(gTop)) +
      "H" + f(X(gRt - gr)) +
      "Q" + f(X(gRt)) + " " + f(fy(gTop)) + " " + f(X(gRt)) + " " + f(fy(gTop - gr)) +
      "L" + f(X(gR)) + " " + f(fy(gBot)) + "Z";
    /* 문 안쪽 패널 */
    var pB = gBot + 2.4, pT = gTop - 3.4;
    var pLb = gL + 6.8, pRb = gR - 6.8, pLt = gLt + 5.6, pRt = gRt - 5.6;
    var pr = Math.max(0.8, gr - 0.8);
    var panelPath = "M" + f(X(pLb)) + " " + f(fy(pB)) +
      "L" + f(X(pLt)) + " " + f(fy(pT - pr)) +
      "Q" + f(X(pLt)) + " " + f(fy(pT)) + " " + f(X(pLt + pr)) + " " + f(fy(pT)) +
      "H" + f(X(pRt - pr)) +
      "Q" + f(X(pRt)) + " " + f(fy(pT)) + " " + f(X(pRt)) + " " + f(fy(pT - pr)) +
      "L" + f(X(pRb)) + " " + f(fy(pB)) + "Z";

    var b = [];
    /* 문 아래 그림자 — 루프 위에 떠 있는 느낌 */
    b.push('<rect x="' + f(X(gL - 0.8)) + '" y="' + f(fy(gBot - 0.2)) + '" width="' + f((gR - gL + 1.6) * s) + '" height="' + f(Math.max(2, 2.6 * s)) +
      '" rx="' + f(1.4 * s) + '" fill="rgba(15,23,42,.20)"/>');
    b.push('<path d="' + gatePath + '" fill="url(#' + cx.idBody + ')" stroke="' + C.bodyEdge + '" stroke-width="1"/>');
    b.push('<path d="' + gatePath + '" fill="none" stroke="#FFFFFF" stroke-width="1.4" opacity=".9"/>');
    b.push('<path d="' + gatePath + '" fill="url(#' + cx.idGateShade + ')" opacity=".7"/>');
    b.push('<path d="' + panelPath + '" fill="url(#' + cx.idGateInner + ')" stroke="' + C.charcoalHi + '" stroke-width="0.7" data-el="gate-panel"/>');
    if (gs.glass) {
      var glB = pB + 2.4, glT = pT - 1.6;
      var glLb = pLb + 2.0, glRb = pRb - 2.0, glLt2 = pLt + 2.0, glRt2 = pRt - 2.0;
      var glr = Math.max(0.7, pr - 0.4);
      var glassPath = "M" + f(X(glLb)) + " " + f(fy(glB)) +
        "L" + f(X(glLt2)) + " " + f(fy(glT - glr)) +
        "Q" + f(X(glLt2)) + " " + f(fy(glT)) + " " + f(X(glLt2 + glr)) + " " + f(fy(glT)) +
        "H" + f(X(glRt2 - glr)) +
        "Q" + f(X(glRt2)) + " " + f(fy(glT)) + " " + f(X(glRt2)) + " " + f(fy(glT - glr)) +
        "L" + f(X(glRb)) + " " + f(fy(glB)) + "Z";
      b.push('<path d="' + glassPath + '" fill="url(#' + cx.idGlass + ')" stroke="' + C.bodyEdge + '" stroke-width="0.7" data-el="rear-glass"/>');
      /* 열선 */
      for (var q = 1; q <= 5; q++) {
        var qt = q / 6;
        b.push('<path d="M' + f(X(lerp(glLb, glLt2, qt))) + " " + f(fy(lerp(glB, glT, qt))) +
          "H" + f(X(lerp(glRb, glRt2, qt))) +
          '" stroke="rgba(84,108,132,.4)" stroke-width="0.45" data-el="heater-line"/>');
      }
      /* 유리 반사 — 비스듬한 글로스 */
      b.push('<path d="M' + f(X(lerp(glLb, glLt2, 0.16))) + " " + f(fy(glB - 0.6)) +
        "L" + f(X(lerp(glLb, glLt2, 0.4))) + " " + f(fy(glT - 0.4)) +
        "L" + f(X(lerp(glLb, glLt2, 0.52))) + " " + f(fy(glT - 0.4)) +
        "L" + f(X(lerp(glLb, glLt2, 0.3))) + " " + f(fy(glB - 0.6)) + "Z" +
        '" fill="rgba(255,255,255,.4)" data-el="glass-gloss"/>');
    }
    /* 래치(잠금 후크) — 문 안쪽 위 가운데 */
    var lw = 7.4, lh = 2.9;
    b.push('<rect x="' + f(X((pLt + pRt) / 2 - lw / 2)) + '" y="' + f(fy(pT - 0.7)) + '" width="' + f(lw * s) +
      '" height="' + f(lh * s) + '" rx="' + f(lh * 0.32 * s) + '" fill="' + C.charcoalLo + '" stroke="' + C.charcoalHi + '" stroke-width="0.7" data-el="gate-latch"/>');
    b.push('<path d="M' + f(X((pLt + pRt) / 2 - lw * 0.3)) + " " + f(fy(pT - 0.7 - lh * 0.62)) + "H" + f(X((pLt + pRt) / 2 + lw * 0.3)) +
      '" stroke="' + C.silver + '" stroke-width="' + f(Math.max(0.8, 0.7 * s)) + '" stroke-linecap="round"/>');
    /* 좌우 고무 스토퍼 */
    [-1, 1].forEach(function (sd) {
      var sx2 = sd < 0 ? pLt + 2.6 : pRt - 2.6;
      b.push('<ellipse cx="' + f(X(sx2)) + '" cy="' + f(fy(pT - 1.1)) + '" rx="' + f(1.1 * s) + '" ry="' + f(0.6 * s) +
        '" fill="' + C.charcoal + '" stroke="' + C.charcoalHi + '" stroke-width="0.4"/>');
    });
    /* 힌지 + 가스 쇼바 */
    if (gs.hinge === "goose") {
      [-1, 1].forEach(function (sd) {
        var x0 = sd < 0 ? gL + 3.4 : gR - 3.4;
        var dir = sd < 0 ? 1 : -1;
        b.push('<path d="M' + f(X(x0)) + " " + f(fy(gBot - 0.2)) +
          "Q" + f(X(x0 + dir * 1.4)) + " " + f(fy(T - 2.6)) + " " + f(X(x0 + dir * 5.2)) + " " + f(fy(T - 2.2)) +
          '" fill="none" stroke="' + C.silver + '" stroke-width="' + f(Math.max(0.9, 1.1 * s)) + '" stroke-linecap="round" data-el="hinge"/>');
        b.push('<path d="M' + f(X(x0 + dir * 1.1)) + " " + f(fy(T - 1.4)) + "L" + f(X(x0 + dir * 2.8)) + " " + f(fy(T - 2.2)) +
          '" fill="none" stroke="' + C.charcoalLo + '" stroke-width="' + f(Math.max(0.8, 0.7 * s)) + '"/>');
      });
    } else {
      [-1, 1].forEach(function (sd) {
        var xb = sd < 0 ? cavL - 1.2 : cavR + 1.2;    // 개구부 위 모서리(차체) 쪽
        var xa = sd < 0 ? gL + 6.4 : gR - 6.4;        // 문 안쪽
        var yb2 = h + topRim * 0.2, ya = T + gH * 0.34;
        var mx = xb + (xa - xb) * 0.55, my = yb2 + (ya - yb2) * 0.5;
        /* 실린더(아래) */
        b.push('<path d="M' + f(X(xb)) + " " + f(fy(yb2)) + "L" + f(X(mx)) + " " + f(fy(my)) +
          '" stroke="' + C.charcoalLo + '" stroke-width="' + f(Math.max(1.6, 2.3 * s)) + '" stroke-linecap="round" data-el="gas-strut"/>');
        b.push('<path d="M' + f(X(xb + (mx - xb) * 0.12)) + " " + f(fy(yb2 + (my - yb2) * 0.16)) +
          "L" + f(X(xb + (mx - xb) * 0.72)) + " " + f(fy(yb2 + (my - yb2) * 0.74)) +
          '" stroke="rgba(148,163,184,.6)" stroke-width="0.5" stroke-linecap="round"/>');
        /* 로드(위) */
        b.push('<path d="M' + f(X(mx)) + " " + f(fy(my)) + "L" + f(X(xa)) + " " + f(fy(ya)) +
          '" stroke="' + C.silver + '" stroke-width="' + f(Math.max(1, 1.15 * s)) + '" stroke-linecap="round"/>');
        b.push('<path d="M' + f(X(mx - (mx - xa) * 0.12)) + " " + f(fy(my + (ya - my) * 0.12)) + "L" + f(X(xa)) + " " + f(fy(ya)) +
          '" stroke="#FFFFFF" stroke-width="0.6" opacity=".8" stroke-linecap="round"/>');
        b.push('<circle cx="' + f(X(xb)) + '" cy="' + f(fy(yb2)) + '" r="' + f(Math.max(0.9, 0.85 * s)) +
          '" fill="' + C.charcoal + '" stroke="' + C.silver + '" stroke-width="0.5"/>');
        b.push('<circle cx="' + f(X(xa)) + '" cy="' + f(fy(ya)) + '" r="' + f(Math.max(0.8, 0.7 * s)) +
          '" fill="' + C.silver + '" stroke="' + C.charcoalHi + '" stroke-width="0.4"/>');
      });
    }
    /* 문 아래 모서리 힌지 브래킷 */
    [-1, 1].forEach(function (sd) {
      var xh = sd < 0 ? gL + 1.2 : gR - 5.2;
      b.push('<rect x="' + f(X(xh)) + '" y="' + f(fy(gBot + 0.1)) + '" width="' + f(4 * s) + '" height="' + f(1.3 * s) +
        '" rx="' + f(0.4 * s) + '" fill="' + C.charcoal + '" stroke="' + C.charcoalHi + '" stroke-width="0.5" data-el="hinge"/>');
    });
    out.gate = '<g data-el="tailgate" data-gate="open" data-gate-h="' + gH + '">' + b.join("") + "</g>";

    return out;
  }

  function renderRearSVG(trunk, item, fit, opts) {
    opts = opts || {};
    if (!hasDims(trunk) || !fit) return "";
    var perm = fit.perm || fit.missPerm;
    if (!perm) return "";

    var compact = !!opts.compact;
    var toneKey = opts.tone || (fit.status === "no" ? "no" : fit.rating);
    var tone = DIAG_TONE[toneKey] || DIAG_TONE.roomy;
    var cargoRes = opts.cargos && opts.cargos.items ? opts.cargos : null;
    var multiCargo = !!(cargoRes && (cargoRes.total > 1 || (!opts.carrier && cargoRes.items.length > 0)));
    var carrier = !multiCargo && opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;
    var multiAria = multiCargo ? (cargoRes.status === "no"
      ? "추가 짐 " + cargoRes.placedCount + "/" + cargoRes.total + "개 배치"
      : "추가 짐 " + cargoRes.total + "개 함께 적재") : "";
    var g = rearGeometry({
      w: trunk.w, d: trunk.d, h: trunk.h,
      openingW: trunk.openingW, openingH: trunk.openingH,
      segment: trunk.segment || opts.segment
    }, perm);
    var seg = REAR_SEGMENTS[g.frameKind] || REAR_SEGMENTS.suv;
    /* 차체 타입 5종 — 배경 일러스트 전용(판정·실측 좌표는그대로) */
    var bodyType = bodyTypeFor({
      segment: trunk.segment || opts.segment, w: trunk.w, h: trunk.h, d: trunk.d
    });
    var bst = REAR_BODY_STYLE[bodyType] || REAR_BODY_STYLE.suvM;
    /* 해치백·왜건은 세단 실루엣을 그대로 쓰되 글래스가 더 서 있다 */
    var hatch = bodyType === "hatch" || (bodyType === "sedan" && /해치|왜건/.test(String(trunk.segment || opts.segment || "")));

    var w = trunk.w, h = trunk.h;
    var aw = g.archW, archTop = g.archTop;
    var marginCm = round1(fitMargin(item, fit));
    var wallT = 5.4, lip = 3.2, topRim = 4.6;
    var bodyW = g.bodyW, drawW = round1(bodyW + wallT * 2);
    var overW = g.overW, overH = g.overH;
    var capH = h + Math.max(8, h * 0.42);
    var shownH = Math.min(perm.h, capH);
    var topExt = Math.max(h + topRim, shownH + marginCm + 1.8);
    var rightPad = compact ? 2 : 9;
    /* 차체 일러스트가 들어갈 자리 — 캔버스만 넓히고 cm→px 비율(s)은 그대로 계산합니다.
       좌표는 X(cm)=padL+cm·s · fy(v)=padT+(topExt−v)·s 의 순수 평행이동이라
       적재 공간·유모차 박스·점선 버퍼·휠하우스·추가 짐의 비례는 변하지 않습니다. */
    var yTop = Math.max(topExt, h + topRim + bst.roof);
    var yBot = -(lip + bst.bumper);
    /* AI 차체 사진이 차지하는 cm 범위 — 캔버스·여백도 사진 크기까지 포함해 잡는다.
       (사진은 개구부가 (bodyW × h) 가 되도록 놓이므로, 그 비율로 전체 폭·높이를 환산) */
    var ph = trunkPhoto(bodyType);
    var cavL = wallT, cavR = wallT + bodyW;
    var phWcm = bodyW / ph.open.w;
    var phLeftCm = cavL - ph.open.x * phWcm;
    var phRightCm = cavL + bodyW + (1 - ph.open.x - ph.open.w) * phWcm;
    /* 차체 일러스트가 들어갈 자리 — 고정 축척(Fixed World Scale)
       v3.15: 차종마다 배율을 맞추지 않고, data.js 전 차종 범위로 뽑은 하나의 cm→px 배율
       (worldRefs().rearScale)과 고정 캔버스를 씁니다. 차체는 가로 중앙 + 바닥 기준선에
       맞춰 놓이므로 아반떼(높이 55)·스파크는 아담하게, 팰리세이드·카니발(높이 80~108)은
       높고 크게 그려집니다. 기준을 넘는 입력(직접 입력한 특대 차)만 배율을 줄입니다. */
    var WF = worldRefs();
    var contentL = Math.min(-bst.side, phLeftCm - 1);
    var contentR = Math.max(drawW + bst.side, wallT + aw + perm.w + marginCm + 2, phRightCm + 1);
    var contentW = round1(contentR - contentL);
    var PADR = REAR_PAD;
    var padTpx = compact ? 2 : PADR.t;
    var padBpx = compact ? 5 : PADR.b;
    var vw = PADR.l + PADR.r + WF.rearW * WF.rearScale;
    var s = WF.rearScale;
    var availW = vw - PADR.l - PADR.r;
    /* v3.38 — 기준 캔버스(rearW)를 넘는 초대형 차종은 배율 s 를 유지한 채 캔버스 폭만 넓힌다 */
    if (contentW * s > availW) {
      vw = PADR.l + PADR.r + contentW * s;
      availW = vw - PADR.l - PADR.r;
    }
    /* v3.41 — 세로 배율 클램프(±14%)를 먼저 적용해 차체 사진의 '실제' 위·아래 끝을 구한 뒤
       캔버스 높이를 거기에 맞춘다. 예전에는 1.15 가정값(phTopCm)을 써서, 실제 ky 가 더 작은
       차종은 열린 테일게이트 위로 빈 띠가 30px 가깝게 남았다(도면 위아래 여백 축소). */
    var kx = (bodyW * s) / (ph.open.w * ph.w);
    var kyExact = (h * s) / (ph.open.h * ph.h);
    /* 세로 배율은 가로 대비 ±14%까지만 허용 — 사진 원근과 실측 비율 차이로 차체가
       찌그러져 보이지 않게 하면서, 개구부 천장·바닥은 cm 좌표에 최대한 붙인다. */
    var ky = Math.min(kx * 1.14, Math.max(kx * 0.86, kyExact));
    var phTopPx = (ph.open.y + ph.open.h) * ph.h * ky;   /* 지면(fy(0)) 위로 솟는 사진 높이 px */
    var phBotPx = ph.h * ky - phTopPx;                   /* 지면 아래 사진 높이 px */
    yTop = Math.max(yTop, phTopPx / s + 1.5);
    /* 열린 테일게이트와 차체 사진이 올라갈 자리 — 배율은 그대로 두고 캔버스 위·아래만 비운다 */
    var yBase = padTpx + yTop * s;
    var originX = PADR.l + (availW - contentW * s) / 2 - contentL * s;
    var padB = 0;
    var bottomPx = padBpx;

    var X = function (cm) { return originX + cm * s; };
    var fy = function (v) { return yBase - v * s; };

    var bandL = cavL + aw, bandR = bandL + w;
    /* 탑뷰(renderPlanSVG)와 같은 기준: 유모차는 왼쪽 휠하우스 내측(bandL)에서 margin/2 안쪽에 둔다.
       여유가 margin/2 보다 좁으면 실측 박스가 오른쪽 휠하우스 밖으로 나가지 않게 안쪽에 붙인다 */
    var boxL = bandL + marginCm / 2;
    if (bandR - perm.w < boxL) boxL = Math.max(bandL, bandR - perm.w);
    var boxR = boxL + perm.w;

    /* 뒤에서 보기 — AI 차체 일러스트(assets/trunk-*.webp)를 개구부 1:1 매핑으로 깔고,
       실제 cm 축척의 오버레이(유모차·추가 짐·버퍼·치수선)만 SVG 로 얹는다.
       좌표는 X(cm)=originX+cm·s · fy(v)=yBase−v·s 그대로이고(고정 축척 유지),
       이미지는 '개구부 → (cavL, fy(h), bodyW·s, h·s)'가 되도록 x·y·width·height 를 역산한다. */
    var imgX = X(cavL) - ph.open.x * ph.w * kx;
    var imgY = fy(0) - phTopPx;
    var imgW = ph.w * kx;
    var imgH = ph.h * ky;
    var photoBot0 = imgY + imgH;
    /* v3.41 — 아래도 라벨(휠하우스 사이·모델명) 기준선까지만 잡고 바깥 여백을 줄인다.
       (compact 는 라벨이 없으니 사진 아래 끝까지만) */
    var dLineY = Math.max(fy(yBot) + 8, photoBot0 + 10);
    var dTextY = dLineY + 8.5;
    var footY = dTextY + 10;
    var vh = compact ? (photoBot0 + padBpx) : (footY + 3 + padBpx);
    /* 차체 사진이 캔버스 밖으로 나가면 캔버스만 넓혀 담는다(cm→px 배율 s 는 불변) */
    var dxL = Math.max(0, PADR.l - imgX);
    var dxR = Math.max(0, imgX + imgW - (vw - PADR.r));
    var dyT = Math.max(0, padTpx - imgY);
    var dyB = Math.max(0, imgY + imgH - (vh - padBpx));
    if (dxL || dxR || dyT || dyB) {
      originX += dxL;
      yBase += dyT;
      vw += dxL + dxR;
      vh += dyT + dyB;
      imgX += dxL;
      imgY += dyT;
    }
    var photoTop = imgY;
    var photoBot = imgY + imgH;

    var idRose = nextId("ro");
    var idClipBox = nextId("rx");
    var idStudio = nextId("st");
    var hEff = g.apertureH != null ? Math.min(h, g.apertureH) : h;

    var out = [];
    out.push('<svg class="diag diag--rear" viewBox="0 0 ' + f(vw) + " " + f(vh) + '" width="100%" style="max-width:' + f(vw) +
      'px" preserveAspectRatio="xMidYMid meet" role="img" data-view="rear" aria-label="' +
      escAttr(rearLabel(trunk, perm, fit, carrier, g, multiAria)) + '">');

    out.push("<defs>");
    /* 스튜디오 라이트 배경 — 누끼 딴 차체 이미지가 떠 보이도록 아주 옅은 그라데이션 */
    out.push('<linearGradient id="' + idStudio + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + DIAG.studioTop + '"/><stop offset="1" stop-color="' + DIAG.studioBot + '"/></linearGradient>');
    out.push('<pattern id="' + idRose + '" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<path d="M0 0V5" stroke="rgba(220,38,38,.55)" stroke-width="1.2"/></pattern>');
    out.push('<clipPath id="' + idClipBox + '"><rect x="' + f(X(boxL)) + '" y="' + f(fy(shownH)) + '" width="' + f(perm.w * s) +
      '" height="' + f(shownH * s) + '" rx="' + f(2.2 * s) + '"/></clipPath>');
    out.push("</defs>");

    /* 스튜디오 배경 + 차체 아래 부드러운 그림자 */
    out.push('<rect x="0" y="0" width="' + f(vw) + '" height="' + f(vh) + '" fill="url(#' + idStudio + ')" data-el="studio"/>');
    out.push('<ellipse cx="' + f(imgX + imgW / 2) + '" cy="' + f(photoBot - 2) + '" rx="' + f(imgW * 0.40) +
      '" ry="' + f(Math.max(3, imgH * 0.016)) + '" fill="rgba(15,23,42,.10)" data-el="ground-shadow"/>');

    /* AI 차체 — 개구부가 cm 좌표와 1:1 로 겹치도록 배치 */
    out.push('<image href="' + ph.src + '" x="' + f(imgX) + '" y="' + f(imgY) + '" width="' + f(imgW) + '" height="' + f(imgH) +
      '" preserveAspectRatio="none" data-el="body-photo" data-body-type="' + bodyType + '" data-open="' +
      escAttr(ph.open.x + "," + ph.open.y + "," + ph.open.w + "," + ph.open.h) + '"/>');

    /* 측정 개구부 기준선 — 실제로 재는 입구(폭 × 높이)를 얇은 점선으로 표시 */
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="none" stroke="rgba(148,163,184,.42)" stroke-width="0.9" stroke-dasharray="3 3" data-el="cavity" data-cm-w="' + f(bodyW) + '"/>');

    /* 입구(개구부) 높이선 — 세단처럼 트렁크 문턱이 내부 천장보다 낮을 때 */
    if (g.apertureH != null && g.apertureH < h - 0.05) {
      var lidBot = fy(g.apertureH);
      out.push('<path d="M' + f(X(cavL - 1.4)) + " " + f(lidBot) + "H" + f(X(cavR + 1.4)) +
        '" stroke="' + DIAG.opening + '" stroke-width="1.1" stroke-dasharray="4 2.6"/>');
      if (!compact) {
        /* v3.33 — 점선 오른쪽 끝 바깥에 붙여 2단 짐 캡션·높이 치수선과 겹치지 않게 한다 */
        var openTxt = "입구 " + fmtNum(g.apertureH) + "cm";
        var openX = X(cavR) + 3;
        var openW = estSvgTextW(openTxt, 8);
        var openLimit = (imgX + imgW + 6) - 1.5;        /* 높이 치수선(hxPx) 앞에서 멈춤 */
        if (openX + openW > openLimit) openX = Math.max(X(cavR) + 2, openLimit - openW);
        out.push('<text x="' + f(openX) + '" y="' + f(lidBot - 3.2) + '" text-anchor="start" font-size="8" font-weight="700" fill="' +
          DIAG.opening + '" stroke="rgba(255,255,255,.88)" stroke-width="2.2" paint-order="stroke" data-el="opening-label">' + openTxt + '</text>');
      }
    }

    /* 실사용 체감 부피 점선 버퍼 — 총 크기 (실측 변 + margin). 왼쪽 벽·바닥에서 시작해 오른쪽·천장 쪽으로만 뻗는다 */
    out.push('<rect x="' + f(X(bandL)) + '" y="' + f(fy(shownH + marginCm)) + '" width="' + f((perm.w + marginCm) * s) +
      '" height="' + f((shownH + marginCm) * s) + '" rx="' + f(Math.min(9, 2.6 * s)) + '" fill="rgba(251,146,60,.07)" stroke="' + DIAG.buffer +
      '" stroke-width="1.3" stroke-dasharray="4 3" data-el="real-buffer" data-margin="' + f(marginCm) + '" />');

    /* v3.31 — 다중 추가 짐(2단 적층 포함) 뒤에서 보기. z 오름차순(1층→2층)·깊이(y) 순.
       유모차보다 안쪽(2열 쪽)에 깔린 짐은 반투명 + 점선 외곽으로 구분한다. */
    var multiItems = [];
    var multiBehind = {};
    var multiHasTop = {};
    var multiOccluded = {};
    if (multiCargo) {
      multiItems = cargoRes.items.slice().sort(function (a, b) {
        return (a.z - b.z) || (a.y - b.y) || (a.x - b.x);
      });
      cargoRes.items.forEach(function (it) { if (it.support) multiHasTop[it.support] = true; });
      var strollerFarY = trunk.d - perm.d;
      cargoRes.items.forEach(function (it) {
        multiBehind[it.uid] = (it.y + it.fd / 2) < strollerFarY - 0.5;
      });
      /* v3.33 — 앞(입구 쪽)에 같은 단면으로 완전히 가려지는 1층 짐은 캡션을 그리지 않는다 */
      multiItems.forEach(function (a) {
        if (a.tier !== 0) return;
        multiOccluded[a.uid] = multiItems.some(function (b) {
          if (b === a || b.tier !== 0) return false;
          if (!(b.y > a.y + 0.01)) return false;
          return b.x <= a.x + 0.01 && b.x + b.fw >= a.x + a.fw - 0.01 &&
            b.z <= a.z + 0.01 && b.z + b.fh >= a.z + a.fh - 0.01;
        });
      });
    }
    /* 뒤에서 보기 — 나중에 그려지는(더 가깝거나 2층) 짐의 사각형과 겹치면 pill 을 그 자리에 놓지 않는다 */
    function rearItemAfter(a, b) {
      if (b.tier !== a.tier) return b.tier > a.tier;
      return multiItems.indexOf(b) > multiItems.indexOf(a);
    }
    function rearPillBlocked(a, x, y, sz) {
      var x0 = x, x1 = x + sz.w, y0 = y, y1 = y + sz.h;
      for (var k = 0; k < multiItems.length; k++) {
        var b = multiItems[k];
        if (b === a || multiBehind[b.uid]) continue;
        if (!rearItemAfter(a, b)) continue;
        var bx0 = X(round1(bandL + b.x)), bx1 = bx0 + b.fw * s;
        var by0 = fy(b.z + b.fh), by1 = fy(b.z);
        if (x0 < bx1 - 0.5 && x1 > bx0 + 0.5 && y0 < by1 - 0.5 && y1 > by0 + 0.5) return true;
      }
      return false;
    }
    function rearMultiItemSVG(it) {
      var behind = !!multiBehind[it.uid];
      var cx0 = round1(bandL + it.x);
      var cW = it.fw, cH = it.fh;
      var pxX = X(cx0);
      var pxTop = fy(it.z + cH);
      var pxBot = fy(it.z);
      /* v3.32 — 눕힘/세움·앞면 방향에 맞는 실사 컷(front/side/flat)을 비율 그대로 앉힌다.
         v3.53 — 보이는 면 기준으로 고르고, 컷 긴 축이 박스와 어긋나면 90° 돌려(rot) 그린다. */
      var cutM = cargoRearCutout(it) || { key: "front", kind: cargoCutoutKind(it), src: ITEM_PHOTO[cargoPhotoKey({ cargoId: it.cargoId })], ratio: 1 };
      var img = rearCargoPhoto(pxX, pxTop, cW * s, cH * s, cutM,
        ' data-w="' + f(cW) + '" data-h="' + f(cH) + '" data-cm-x="' + f(round1(it.x)) + '" data-cm-y="' + f(round1(it.y)) +
        '" data-z="' + f(round1(it.z)) + '" data-tier="' + it.tier + '" data-cargo-id="' + escAttr(it.cargoId || "") +
        '" data-cargo-name="' + escAttr(cargoCardName(it)) + '" data-cargo-spec="' + escAttr(it.spec || "") + '"');
      var gg = [];
      if (behind) {
        gg.push('<g opacity="0.48" data-el="cargo-behind" data-behind="1">' + img +
          '<rect x="' + f(pxX) + '" y="' + f(pxTop) + '" width="' + f(cW * s) + '" height="' + f(cH * s) +
          '" fill="none" stroke="' + DIAG.carrier + '" stroke-width="1.1" stroke-dasharray="3 2" data-el="cargo-outline"/></g>');
      } else {
        gg.push(img);
      }
      if (it.tier > 0) {
        gg.push('<rect x="' + f(pxX + 1.2) + '" y="' + f(pxTop + 1.2) + '" width="' + f(Math.max(0, cW * s - 2.4)) +
          '" height="' + f(Math.max(0, cH * s - 2.4)) + '" fill="none" stroke="#7C2D12" stroke-width="0.8" stroke-dasharray="3 2" opacity=".7" data-el="cargo-stack-inner"/>');
      }
      if (!compact && cW * s > 18 && !behind && !multiOccluded[it.uid]) {
        var nm = cargoCardName(it);
        var sp = String(it.spec || "");
        var nmSize = Math.min(7.6, Math.max(5.6, cH * s * 0.28));
        var specSize = Math.max(5.2, nmSize * 0.82);
        var nmW = estSvgTextW(nm, nmSize) + 8;
        var spW = sp ? estSvgTextW(sp, specSize) + 8 : 0;
        var capW = Math.max(nmW, spW);
        var capH = nmSize + (sp ? specSize : 0) + 4.4;
        var drawnW = Math.min(cW * s, cH * s * (cutM.ratio || 1));   /* meet 로 앉힌 실사 몸통의 가로 폭 */
        /* v3.33 — 얇은 짐(cH*s<42px)·눕힌 짐(cH<=32cm)·몸통보다 넓은 캡션은 1줄 슬림 pill */
        var slim = (cH * s < 42) || (cH <= 32) || (capW > drawnW);
        if (slim) {
          var ps = cargoSlimPillSize(nm);
          var pillX = Math.min(Math.max(X(cx0 + cW / 2) - ps.w / 2, 2), Math.max(2, vw - 2 - ps.w));
          var aboveTop = pxTop - ps.h - 1.5;
          var belowTop = pxBot + 1.5;
          var pillY;
          if (it.tier > 0) {
            pillY = (aboveTop >= 2 && !rearPillBlocked(it, pillX, aboveTop, ps)) ? aboveTop : pxTop + 1.6;
          } else if (multiHasTop[it.uid]) {
            pillY = (belowTop + ps.h <= vh - 2) ? belowTop : pxBot - ps.h - 1.6;   /* 위가 2단 짐 → 아래 가장자리 */
          } else if (aboveTop >= 2 && !rearPillBlocked(it, pillX, aboveTop, ps)) {
            pillY = aboveTop;
          } else if (belowTop + ps.h <= vh - 2 && !rearPillBlocked(it, pillX, belowTop, ps)) {
            pillY = belowTop;
          } else {
            pillY = pxTop + 1.6;
          }
          gg.push(cargoSlimPillSVG(pillX, pillY, ps, nm));
        } else {
          var capX = X(cx0 + cW / 2) - capW / 2;
          var capY;
          if (it.tier === 0 && multiHasTop[it.uid]) {
            capY = pxBot - capH - 2.2;            /* 위에 2단 짐이 있으면 아래 짐 안쪽 아래에 */
          } else {
            capY = pxTop - capH - 1.6;            /* 기본: 짐 위쪽에 */
            if (capY < 2) capY = pxTop + 2.2;     /* 천장에 붙었으면 박스 안쪽 위에 */
          }
          if (capX < 2) capX = 2;
          if (capX + capW > vw - 2) capX = Math.max(2, vw - 2 - capW);
          gg.push('<rect x="' + f(capX) + '" y="' + f(capY) + '" width="' + f(capW) + '" height="' + f(capH) +
            '" rx="2.4" fill="rgba(255,255,255,.90)" stroke="rgba(180,83,9,.45)" stroke-width="0.6"/>');
          gg.push('<text x="' + f(capX + capW / 2) + '" y="' + f(capY + nmSize + 1.4) + '" text-anchor="middle" font-size="' + f(nmSize) +
            '" font-weight="700" fill="#1F2937" data-el="cargo-label">' + escAttr(nm) + '</text>');
          if (sp) {
            gg.push('<text x="' + f(capX + capW / 2) + '" y="' + f(capY + nmSize + specSize + 3) + '" text-anchor="middle" font-size="' +
              f(specSize) + '" fill="#4B5563" data-el="cargo-spec">' + escAttr(sp) + '</text>');
          }
        }
      }
      return gg.join("");
    }
    if (multiCargo) {
      out.push('<g data-el="cargo-multi" data-tier="0" data-depth="far">');
      multiItems.forEach(function (it) {
        if (it.tier === 0 && multiBehind[it.uid]) out.push(rearMultiItemSVG(it));
      });
      out.push("</g>");
    }

    /* 유모차 — 실측 배치 폭 × 높이 그대로, 왼쪽 벽에서 margin/2 안쪽.
       AI 일러스트는 박스 안에 '바닥 붙임·가운데'로 맞춰 넣고, 실측 박스가 치수를 보여 준다.
       v3.53 — 추가 짐이 유모차보다 안쪽(앞 공간)에 놓이면 뒤에서 보기에서 유모차에 가려야 하므로,
       그릴 자리(아래 인덱스)를 기억해 두고 캐리어를 이 앞에 끼워 넣는다. */
    var strollerIdx = out.length;
    out.push('<rect x="' + f(X(boxL)) + '" y="' + f(fy(shownH)) + '" width="' + f(perm.w * s) + '" height="' + f(shownH * s) +
      '" rx="' + f(2.2 * s) + '" fill="' + tone.fill + '" stroke="' + tone.stroke + '" stroke-width="1.7"' +
      (toneKey === "no" ? ' stroke-dasharray="5 3"' : "") + ' data-box="stroller" data-cm-x="' + f(round1(boxL - bandL)) + '"/>');
    /* v3.69: 탑뷰와 같은 signed orientation을 후면 카메라로 투영한다.
       실사 컷은 실제 박스 내부에만 그리며 같은 면의 비율 후보만 선택한다. */
    var stanceR = stanceOf(item, perm);
    var p3 = stroller3dProjection(item, perm, stanceR, !!fit.rotated, "rear");
    if (p3) {
      /* For overheight cases, keep the actual height and clip the off-canvas portion,
         rather than shrinking the object to the visible cap. Floor contact remains fixed. */
      out.push('<g clip-path="url(#' + idClipBox + ')">' +
        stroller3dSVG(p3, X(boxL + perm.w/2), fy(shownH) + shownH*s - perm.h*s/2,
          perm.w*s, perm.h*s, "rear", toneKey === "no" ? "0.72" : "1") + '</g>');
    } else {
    var pick = rearCutout(item, perm, stanceR, !!fit.rotated);
    var cut = pick.cut;
    var boxLandR = perm.w > perm.h * 1.08;
    var rotR = !!pick.rot;
    /* v3.69: 회전한 로컬 좌표에서 세계 바닥 쪽으로 앉힌다.
       눕힘은 기존 중앙 정렬, 모든 미세 보정 상한 1.15배 유지. */
    var flatR = stanceR === "flat";
    var alignR = flatR ? "center" : (rotR ? (pick.projection.angle === 90 ? (pick.projection.mirror ? "left" : "right") : (pick.projection.mirror ? "right" : "left")) : "bottom");
    var parR = ({ center: "xMidYMid meet", bottom: "xMidYMax meet", left: "xMinYMid meet", right: "xMaxYMid meet" })[alignR];
    var boxCx = X(boxL + perm.w / 2), boxCy = fy(shownH) + (shownH * s) / 2;
    var cutGroupOpen = pick.projection.angle
      ? '<g transform="rotate(' + pick.projection.angle + " " + f(boxCx) + " " + f(boxCy) + ')">' : "";
    var cutGroupClose = pick.projection.angle ? "</g>" : "";
    if (pick.projection.mirror) {
      cutGroupOpen += '<g transform="translate(' + f(2 * boxCx) + ' 0) scale(-1 1)">';
      cutGroupClose = "</g>" + cutGroupClose;
    }
    var cutLocalW = (rotR ? shownH : perm.w) * s;   /* 회전한 로컬 좌표계에서의 이미지 영역 폭·높이 */
    var cutLocalH = (rotR ? perm.w : shownH) * s;
    var cutX = boxCx - cutLocalW / 2;
    var cutY = boxCy - cutLocalH / 2;
    var fitR = cutPhotoFit(cutX, cutY, cutLocalW, cutLocalH, cut.ratio, alignR);
    out.push('<g clip-path="url(#' + idClipBox + ')">' + cutGroupOpen +
      '<image href="' + cut.src + '" x="' + f(cutX) + '" y="' + f(cutY) + '" width="' + f(cutLocalW) +
      '" height="' + f(cutLocalH) + '" preserveAspectRatio="' + parR + '" opacity="' + (toneKey === "no" ? "0.72" : "1") +
      '" data-el="stroller-photo" data-cutout="' + cut.key + '" data-type="' + cut.type + '" data-stance="' + cut.stance +
      '" data-align="' + (rotR ? "rot90" : (boxLandR ? "horizontal" : "vertical")) +
      '" data-fit-sx="' + f(fitR.sx) + '" data-fit-sy="' + f(fitR.sy) + '"' +
      strollerProjectionAttrs(pick.orientation, pick.projection) +
      (fitR.transform ? ' transform="' + fitR.transform + '"' : "") + '/>' + cutGroupClose + "</g>");
    }
    if (!compact && perm.w * s > 44 && shownH * s > 30) {
      /* 흰 캡션 칩 위에 치수를 적어 사진 위에서도 읽히게 */
      var stTxt = fmtNum(perm.w) + " × " + fmtNum(perm.h);
      var stW = stTxt.length * 4.6 + 7, stH = 10.4;
      out.push('<rect x="' + f(X(boxL) + 2.2) + '" y="' + f(fy(shownH) + 2.2) + '" width="' + f(stW) + '" height="' + f(stH) +
        '" rx="' + f(2.6) + '" fill="rgba(255,255,255,.90)" stroke="rgba(148,163,184,.45)" stroke-width="0.6"/>');
      out.push('<text x="' + f(X(boxL) + 5.6) + '" y="' + f(fy(shownH) + 10) + '" font-size="7.5" font-weight="700" fill="' +
        tone.ink + '" data-el="stroller-label">' + stTxt + "</text>");
    }

    /* 추가 짐(캐리어·기저귀 가방·웨건) — 탑뷰와 같은 carrierPlace() 좌표에 실측 폭 × 높이로 앉힌다.
       v3.53 — 뒤에서 보기에서 이 짐이 유모차보다 안쪽(앞 공간)이면 유모차 뒤에 깔리도록 그리는 순서를
       앞당기고 반투명·점선 외곽으로 '가려진 짐'임을 보인다(다중 추가 짐의 behind 규칙과 같다). */
    var singleCarrierParts = [];
    var singleCarrierBehind = false;
    if (carrier) {
      var fp = carrier.footprint || { w: 0, h: 0 };
      var carrierSpot = carrierPlace(trunk, perm, carrier, marginCm / 2);
      if (carrierSpot) {
        singleCarrierBehind = carrier.strip === "front";
        var cW = fp.w, cH = Math.min(fp.h, h);
        var cx0 = round1(bandL + carrierSpot.x);
        var cargoName = cargoCardName(carrier);
        /* v3.32 — 눕힘/세움·앞면 방향에 맞는 실사 컷(front/side/flat)을 비율 그대로(xMidYMax meet) 앉힌다 */
        var cutS = cargoRearCutout({ cargoId: carrier.cargoId, name: cargoName, fw: fp.w, fd: fp.d, fh: fp.h }) ||
          { key: "front", kind: cargoCutoutKind(carrier), src: ITEM_PHOTO[cargoPhotoKey(carrier)], ratio: 1 };
        var singleImg = rearCargoPhoto(X(cx0), fy(cH), cW * s, cH * s, cutS,
          ' data-w="' + f(cW) + '" data-h="' + f(cH) + '" data-cm-x="' + f(round1(carrierSpot.x)) +
          '" data-depth="' + (singleCarrierBehind ? "far" : "near") +
          '" data-cargo-id="' + escAttr(carrier.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
          '" data-cargo-spec="' + escAttr(carrier.spec || "") + '"');
        if (singleCarrierBehind) {
          singleCarrierParts.push('<g data-el="cargo-behind" data-behind="1" opacity="0.55">' + singleImg +
            '<rect x="' + f(X(cx0)) + '" y="' + f(fy(cH)) + '" width="' + f(cW * s) + '" height="' + f(cH * s) +
            '" fill="none" stroke="' + DIAG.carrier + '" stroke-width="1.1" stroke-dasharray="3 2" data-el="cargo-outline"/></g>');
        } else {
          singleCarrierParts.push(singleImg);
        }
        if (!compact && cW * s > 18) {
          var nmSize = Math.min(7.6, Math.max(6, cH * s * 0.28));
          var specSize = Math.max(5.4, nmSize * 0.82);
          var spS = String(carrier.spec || "");
          /* v3.28 — 배경을 캐리어 박스 폭(cW*s-2)으로 자르면 좁게 선 캐리어(20인치 기내 등)에서
             이름·치수 글자가 흰 캡션 밖으로 넘쳤다. 실제 글자 폭(estSvgTextW) 기준으로 배경을 잡는다. */
          var nmW = estSvgTextW(cargoName, nmSize) + 8;
          var spW = estSvgTextW(spS, specSize) + 8;
          var capW = Math.max(nmW, spW);
          var capH = nmSize + specSize + 4.4;
          var drawnWS = Math.min(cW * s, cH * s * (cutS.ratio || 1));   /* meet 로 앉힌 실사 몸통의 가로 폭 */
          /* v3.33 — 얇은 짐·눕힌 짐·몸통보다 넓은 캡션은 1줄 슬림 pill(짐 아래 가장자리) */
          var slimS = (cH * s < 42) || (cH <= 32) || (capW > drawnWS);
          if (slimS) {
            var psS = cargoSlimPillSize(cargoName);
            var pillXS = Math.min(Math.max(X(cx0 + cW / 2) - psS.w / 2, 2), Math.max(2, vw - 2 - psS.w));
            var pillYS = (fy(0) + 1.5 + psS.h <= vh - 2) ? fy(0) + 1.5 : fy(0) - psS.h - 1.6;
            singleCarrierParts.push(cargoSlimPillSVG(pillXS, pillYS, psS, cargoName));
          } else {
            var capX = X(cx0 + cW / 2) - capW / 2;
            var capY = fy(0) - capH - 1.6;
            singleCarrierParts.push('<rect x="' + f(capX) + '" y="' + f(capY) + '" width="' + f(capW) + '" height="' + f(capH) +
              '" rx="' + f(2.4) + '" fill="rgba(255,255,255,.90)" stroke="rgba(180,83,9,.45)" stroke-width="0.6"/>');
            singleCarrierParts.push('<text x="' + f(X(cx0 + cW / 2)) + '" y="' + f(capY + nmSize + 1.6) + '" text-anchor="middle" font-size="' + f(nmSize) +
              '" font-weight="700" fill="#1F2937" data-el="cargo-label">' + escAttr(cargoName) + '</text>');
            singleCarrierParts.push('<text x="' + f(X(cx0 + cW / 2)) + '" y="' + f(capY + nmSize + specSize + 3) + '" text-anchor="middle" font-size="' +
              f(specSize) + '" fill="#4B5563" data-el="cargo-spec">' + escAttr(spS) + '</text>');
          }
        }
      }
    }
    if (singleCarrierParts.length) {
      if (singleCarrierBehind) Array.prototype.splice.apply(out, [strollerIdx, 0].concat(singleCarrierParts));
      else Array.prototype.push.apply(out, singleCarrierParts);
    }

    if (multiCargo) {
      out.push('<g data-el="cargo-multi" data-tier="0" data-depth="near">');
      multiItems.forEach(function (it) {
        if (it.tier === 0 && !multiBehind[it.uid]) out.push(rearMultiItemSVG(it));
      });
      out.push("</g>");
      out.push('<g data-el="cargo-multi" data-tier="1">');
      multiItems.forEach(function (it) {
        if (it.tier > 0) out.push(rearMultiItemSVG(it));
      });
      out.push("</g>");
    }

    /* 넘칠 때 — 휠하우스·천장·입구를 붉게 넘어가는 부분 */
    var reasonTxt = "";
    var apOver = (g.apertureH != null && fit.status !== "no" && perm.h > g.apertureH + 0.05)
      ? round1(perm.h - g.apertureH) : 0;
    if (overH > 0.05) {
      var capTop = Math.min(perm.h, capH);
      out.push('<rect x="' + f(X(boxL)) + '" y="' + f(fy(capTop)) + '" width="' + f(perm.w * s) + '" height="' + f((capTop - h) * s) +
        '" fill="url(#' + idRose + ')" stroke="rgba(251,113,133,.8)" stroke-width="1" stroke-dasharray="3 2" data-el="over-h"/>');
      reasonTxt = "높이 " + fmtNum(overH) + "cm 초과";
    }
    if (overW > 0.05) {
      var wTop = Math.min(perm.h, h);
      if (boxL < bandL - 0.01) {
        out.push('<rect x="' + f(X(boxL)) + '" y="' + f(fy(wTop)) + '" width="' + f((bandL - boxL) * s) + '" height="' + f(wTop * s) +
          '" fill="url(#' + idRose + ')" stroke="rgba(251,113,133,.8)" stroke-width="1" stroke-dasharray="3 2" data-el="over-w"/>');
      }
      if (boxR > bandR + 0.01) {
        out.push('<rect x="' + f(X(bandR)) + '" y="' + f(fy(wTop)) + '" width="' + f((boxR - bandR) * s) + '" height="' + f(wTop * s) +
          '" fill="url(#' + idRose + ')" stroke="rgba(251,113,133,.8)" stroke-width="1" stroke-dasharray="3 2" data-el="over-w"/>');
      }
      reasonTxt = (reasonTxt ? reasonTxt + " · " : "") + "폭 " + fmtNum(overW) + "cm 넘침";
    }
    if (apOver > 0.05) {
      var apTop = Math.min(perm.h, h);
      out.push('<rect x="' + f(X(boxL)) + '" y="' + f(fy(apTop)) + '" width="' + f(perm.w * s) + '" height="' + f((apTop - g.apertureH) * s) +
        '" fill="url(#' + idRose + ')" stroke="rgba(251,113,133,.85)" stroke-width="1" stroke-dasharray="3 2" data-el="over-opening"/>');
    }
    if (!reasonTxt && apOver > 0.05) {
      reasonTxt = "입구 " + fmtNum(g.apertureH) + "cm보다 " + fmtNum(apOver) + "cm 높음";
    }
    if (!reasonTxt && fit.status === "no") {
      reasonTxt = AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
    }

    /* 치수·캡션 */
    if (!compact) {
      /* 폭 치수선은 차체 사진 아래로 내려서 차체와 겹치지 않게 한다 (dLineY·dTextY·footY 는 캔버스 높이 계산 때 이미 구했다) */
      out.push('<path d="M' + f(X(bandL)) + " " + f(dLineY) + "H" + f(X(bandR)) +
        '" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<path d="M' + f(X(bandL)) + " " + f(dLineY - 2) + "v4M" + f(X(bandR)) + " " + f(dLineY - 2) +
        'v4" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<text x="' + f(X((bandL + bandR) / 2)) + '" y="' + f(dTextY) + '" text-anchor="middle" font-size="8" fill="' +
        DIAG.dim + '">휠하우스 사이 ' + fmtNum(w) + 'cm</text>');
      var hxPx = imgX + imgW + 6;
      out.push('<path d="M' + f(hxPx) + " " + f(fy(0)) + "V" + f(fy(h)) + '" stroke="' + DIAG.dim +
        '" stroke-width="0.7"/>');
      out.push('<path d="M' + f(hxPx - 2) + " " + f(fy(0)) + "h4M" + f(hxPx - 2) + " " + f(fy(h)) +
        'h4" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<text x="' + f(hxPx + 10) + '" y="' + f(fy(h / 2)) + '" text-anchor="middle" font-size="7.5" fill="' + DIAG.dim +
        '" transform="rotate(-90 ' + f(hxPx + 10) + " " + f(fy(h / 2)) + ')">높이 ' + fmtNum(h) + "cm</text>");
      /* v3.42 — 하단 왼쪽 캡션은 차급명만(예: 소형 SUV · 세단 · MPV · 경차, 해치백·왜건은 '해치백')
         — '· 테일게이트 뒤에서' 중복 문구를 빼고 글씨를 7.5 → 9 로 키워 읽기 쉽게 */
      out.push('<text x="' + f(imgX) + '" y="' + f(footY) + '" font-size="9" fill="' + DIAG.dim + '">' +
        escAttr(hatch ? "해치백" : bst.ko) + "</text>");
      if (reasonTxt) {
        out.push('<text x="' + f(imgX + imgW) + '" y="' + f(footY) + '" text-anchor="end" font-size="7.5" font-weight="700" fill="' + DIAG.opening + '" data-el="reason">' +
          escAttr(reasonTxt) + '</text>');
      }
    }

    out.push("</svg>");
    return out.join("");
  }

  /**
   * 도면 패널 (뒤에서 보기 ↔ 위에서 보기 슬라이드 + 수치 칩)
   * v3.20 — 보기 탭은 전역 state.view 를 따르므로 자세·회전·추가 짐으로 다시 그려도 보던 탭이 유지된다.
   * v3.21 — 위에서 보기 오른쪽 세로 높이 게이지를 없애고, 도면이 카드 가로폭을 그대로 채운다.
   */

  function figureHTML(trunk, item, fit, opts) {
    opts = opts || {};
    var compact = !!opts.compact;
    var cargoRes = opts.cargos && opts.cargos.items ? opts.cargos : null;
    var multiCargo = !!(cargoRes && (cargoRes.total > 1 || (!opts.carrier && cargoRes.items.length > 0)));
    var carrier = !multiCargo && opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;
    var drawCargos = multiCargo ? cargoRes : null;
    var toneKey = fit.status === "no" ? "no" : fit.rating;
    var pose = normalizePose(opts.pose);
    var view = opts.view === "top" ? "top" : "rear";

    var rear = renderRearSVG(trunk, item, fit, { compact: compact, carrier: carrier, cargos: drawCargos, tone: toneKey });
    var plan = renderPlanSVG(trunk, item, fit, { compact: compact, carrier: carrier, cargos: drawCargos, tone: toneKey });
    if (!plan) return "";

    /* 도면 아래 한 줄 요약 — 예전의 알약 칩 3개를 한 줄로 합칩니다.
       빠듯한 변(0 ≤ 여유 < margin)은 주황, 불가는 빨강으로 강조합니다.
       추가 짐 정보는 바로 아래 동시 적재 배지가 이미 보여 주므로 여기서는 뺍니다. */
    var sumLead, sumItems = [], sumNote = "";
    if (fit.status === "no") {
      sumLead = { text: "부족", cls: "no" };
      sumItems.push({ axis: fit.missAxis, cls: "no",
        text: AXIS_KO[fit.missAxis] + " <b>−" + fmtNum(fit.deficit) + "</b>" });
      sumNote = "필요 " + fmtNum(fit.missPerm ? fit.missPerm.w : 0) + "×" +
        fmtNum(fit.missPerm ? fit.missPerm.d : 0) + "×" + fmtNum(fit.missPerm ? fit.missPerm.h : 0) + "cm";
    } else {
      var mClear = fitMargin(item, fit);
      sumLead = { text: fit.rating === "tight" ? "빠듯" : "여유", cls: fit.rating === "tight" ? "tight" : "roomy" };
      [["w", "가로"], ["d", "세로"], ["h", "높이"]].forEach(function (ax) {
        var v = fit.clear[ax[0]];
        sumItems.push({ axis: ax[0], cls: v < mClear - 1e-9 ? "tight" : "",
          text: ax[1] + " <b>+" + fmtNum(v) + "</b>" });
      });
    }
    var sumHTML = '<span class="dsum dsum--' + sumLead.cls + '" data-sum="' + sumLead.text + '">' +
      '<b class="dsum__lead">' + sumLead.text + "</b>" +
      sumItems.map(function (it) {
        return '<span class="dsum__sep" aria-hidden="true">·</span>' +
          '<span class="dchip dchip--sum' + (it.cls ? " chip--" + it.cls : "") + '" data-axis="' + it.axis + '">' + it.text + "</span>";
      }).join("") +
      '<span class="dsum__unit">cm</span>' +
      (sumNote ? '<span class="dsum__sep" aria-hidden="true">·</span><span class="dsum__note">' + sumNote + "</span>" : "") +
      "</span>";

    /* 범례 — 핵심 3개만 한 줄로 */
    var legend = '<span class="diag__legend">' +
      ('<span class="lg-item"><i class="lg lg--stroller"></i>' + (stroller3dModel(item) ? "유모차(이미지 예시)" : "유모차") + '</span>') +
      '<span class="lg-item"><i class="lg lg--buffer"></i>시트·바퀴 여유(+' + fmtNum(round1(fitMargin(item, fit))) + 'cm)</span>' +
      (carrier ? '<span class="lg-item"><i class="lg lg--carrier"></i>' + escapeHtml(cargoCardName(carrier)) + "</span>" :
        drawCargos ? '<span class="lg-item"><i class="lg lg--carrier"></i>' + escapeHtml("추가 짐 " + drawCargos.total + "개" + (drawCargos.hasStack ? " · 2단" : "")) + "</span>" : "") +
      "</span>";

    var tabCls = compact ? " diag-tab--sm" : "";
    var tabs = '<div class="diag-tabs" role="tablist" aria-label="도면 보기 전환">' +
      '<button type="button" class="diag-tab' + (view === "rear" ? " is-active" : "") + tabCls + '" role="tab" aria-selected="' +
        (view === "rear" ? "true" : "false") + '" data-view="rear">🚗 뒤에서 보기</button>' +
      '<button type="button" class="diag-tab' + (view === "top" ? " is-active" : "") + tabCls + '" role="tab" aria-selected="' +
        (view === "top" ? "true" : "false") + '" data-view="top">📐 위에서 보기</button>' +
      "</div>";

    /* 유모차 자세 — 눕히기/세우기로 배치가 달라지면 판정·도면·공유 카드가 모두 그 자세로 다시 계산된다.
       v3.20 추가 9: 목록의 모든 카드(compact 포함)에서 바로 누를 수 있게 한다.
       compact 카드는 폭이 좁아 라벨을 빼고 짧은 이름(자동·눕히기·세우기)으로 한 줄을 지킨다. */    var poseChips = '<div class="posepick" role="radiogroup" aria-label="유모차 자세">' +
      (compact ? "" : '<span class="posepick__label">유모차 자세</span>') +
      POSE_OPTIONS.map(function (o) {
        var on = pose === o.id;
        return '<button type="button" class="posechip' + (on ? " is-active" : "") + '" data-pose="' + o.id + '"' +
          ' role="radio" aria-checked="' + (on ? "true" : "false") + '" title="' + escAttr(o.hint) + '">' +
          escapeHtml(compact ? o.short : o.label) + "</button>";
      }).join("") +
      '<button type="button" class="posechip posechip--rot' + (opts.rotated ? " is-active" : "") + '" data-rot="1"' +
        ' aria-pressed="' + (opts.rotated ? "true" : "false") + '" title="바닥의 가로·세로를 90° 맞바꿔 놓기">🔄 90° 회전</button>' +
      "</div>";

    var slides = '<div class="diag-slides" data-view="' + view + '">' +
      '<div class="diag-slide" data-slide="rear" role="tabpanel" aria-label="뒤에서 보기">' +
        '<div class="diag-panel__rear">' + rear + "</div>" +
      "</div>" +
      '<div class="diag-slide" data-slide="top" role="tabpanel" aria-label="위에서 보기">' +
        '<div class="diag-panel__body">' +
          '<div class="diag-panel__plan">' + plan + "</div>" +
        "</div>" +
      "</div>" +
      "</div>";

    return '<figure class="diag-panel' + (compact ? " diag-panel--compact" : "") + '">' +
      /* v3.24 — 도면 안 '트렁크 도면' 라벨 삭제: 그림 자체가 도면이라 탭만 남긴다 */
      '<div class="diag-panel__head">' + tabs + "</div>" +
      poseChips +
      slides +
      '<div class="diag-foot">' + legend + "</div>" +
      '<div class="dchiprow dchiprow--sum">' + sumHTML + "</div>" +
      "</figure>";
  }

  /* ---------------- 도면 PNG 저장·공유 카드 ---------------- */

  /*
   * 외부 라이브러리 없이 Canvas 로 만드는 공유 카드(1080 × 1350).
   * 글자는 Canvas 2D 로 또렷하게 그리고, 도면은 화면과 똑같은 renderRearSVG()/renderPlanSVG()
   * 결과 SVG 를 Blob URL → Image → drawImage 로 넣는다(외부 이미지가 없어 canvas 가 오염되지 않는다).
   * <img> 로 그린 SVG 는 페이지 웹폰트를 쓰지 못하므로, 루트 <svg> 에 font-family 를 박아
   * 시스템 한글 폰트로 확실히 그려지게 한다(svgForRaster).
   */

  var FONT_STACK = "'Pretendard','Pretendard Variable',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR','Noto Sans CJK KR',sans-serif";
  var CARD_W = 1080;
  var CARD_H = 1350;

  var CARD_C = {
    bg: "#F2F4F1",
    card: "#FFFFFF",
    navy: "#0B2338",
    navy2: "#12384F",
    ink: "#0A1F2C",
    ink2: "#2C4049",
    muted: "#5D6D76",
    muted2: "#8494A0",
    line: "#E0E6DF",
    teal: "#14B8A6",
    panel: "#F4F7FA",
    panelLine: "#E2E8F0",
    roomy: { bg: "#E6F6EF", ink: "#046C4E", ring: "#9BD9C1" },
    tight: { bg: "#FDF2E2", ink: "#8A4B06", ring: "#F0C68B" },
    no: { bg: "#FDE8ED", ink: "#AF1338", ring: "#F0AFC0" }
  };

  /** 파일명: trunkfit-{carId}-{strollerId}.png (영문·숫자·하이픈만 남김) */
  function shareCardFileName(carId, strollerId) {
    function clean(v, fallback) {
      var s = String(v == null ? "" : v).toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
      return s || fallback;
    }
    return "trunkfit-" + clean(carId, "custom") + "-" + clean(strollerId, "stroller") + ".png";
  }

  /** 카드에 들어갈 문구 — DOM 없이도 검사할 수 있게 순수 함수로 둔다 */
  function shareCardMeta(row, trunk, trunkLabel, opts) {
    opts = opts || {};
    var s = row.stroller;
    var fit = row.fit;
    var meta = verdictMeta(fit.rating);
    var shareCargoList = resolveCargoListOpt(opts);
    var shareCargoTotal = cargoListTotal(shareCargoList);
    var cargoSel = shareCargoTotal === 1 ? activeCargoById(shareCargoList[0].id) : null;
    var carrierOn = shareCargoTotal > 0;
    var c = row.carrier;
    var carrier = null;
    var cargoInfo = null;
    if (shareCargoTotal > 1) {
      /* v3.31 — 다중 추가 짐: 요약을 헤더 줄에, 배지는 짧게 */
      if (fit.status === "fit") {
        var multiRes = evaluateCargos(trunk, fit.perm, shareCargoList, fitMargin(s, fit) / 2);
        var multiLbl = cargoListLabel(shareCargoList, " + ");
        if (multiRes.status === "fit") {
          carrier = { tone: "fit", text: "추가 짐 " + shareCargoTotal + "개 동시 적재 가능" + (multiRes.hasStack ? " · 2단" : "") };
          cargoInfo = { id: "multi", name: multiLbl, label: multiLbl, spec: "", status: "fit",
            line: "함께 실을 짐 · " + multiLbl + (multiRes.hasStack ? " (2단 적재)" : "") };
        } else {
          carrier = { tone: "no", text: "추가 짐 " + shareCargoTotal + "개 중 " + multiRes.placedCount + "개 가능" };
          cargoInfo = { id: "multi", name: multiLbl, label: multiLbl, spec: "", status: "no",
            line: "함께 실을 짐 · " + multiLbl + " (" + multiRes.placedCount + "/" + shareCargoTotal + "개 가능)" };
        }
      }
    } else if (cargoSel) {
      if (c && c.cargoId && c.cargoId !== cargoSel.id && fit.status === "fit") {
        c = evaluateCarrier(trunk, fit.perm, cargoSel);
      }
      if (carrierOn && fit.status === "fit" && c) {
        var cname = c.card || cargoSel.card || CARRIER.card;
        var cspec = c.spec || cargoSel.spec || "";
        var cid = c.cargoId || cargoSel.id;
        if (c.status === "fit") {
          carrier = { tone: "fit", text: cname + " 동시 적재 가능" };
          cargoInfo = { id: cid, name: cargoSel.name, label: cname, spec: cspec, status: "fit",
            line: "함께 실을 짐 · " + cname + " " + cspec };
        } else if (c.status === "no") {
          carrier = {
            tone: "no",
            text: cname + " 함께는 어려움 · " + AXIS_KO[c.deficitAxis] + " " + fmtNum(c.deficit) + "cm 부족"
          };
          cargoInfo = { id: cid, name: cargoSel.name, label: cname, spec: cspec, status: "no",
            line: "함께 실을 짐 · " + cname + " " + cspec + " (함께는 어려움)" };
        }
      }
    }

    var line1 = [
      "접었을 때 " + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "cm",
      fmtNum(s.weight) + "kg"
    ];
    var line2 = fit.status === "no"
      ? [AXIS_KO[fit.missAxis] + " −" + fmtNum(fit.deficit) + "cm",
         "필요 " + fmtNum(fit.missPerm ? fit.missPerm.w : 0) + "×" +
         fmtNum(fit.missPerm ? fit.missPerm.d : 0) + "×" + fmtNum(fit.missPerm ? fit.missPerm.h : 0)]
      : ["가로 +" + fmtNum(fit.clear.w), "세로 +" + fmtNum(fit.clear.d), "높이 +" + fmtNum(fit.clear.h)];

    var spec = "트렁크 " + fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm";
    /* 유모차 자세(눕히기·세우기)를 골랐으면 카드에도 그 자세로 판정했음을 남긴다 */
    if (opts.pose && normalizePose(opts.pose) !== "auto") spec += " · 유모차 " + poseLabel(opts.pose).replace("(최적)", "");
    if (opts.rotated) spec += " · 90° 회전";
    if (typeof trunk.openingH === "number" && trunk.openingH < trunk.h - 0.05) {
      spec += " · 입구 높이 " + fmtNum(trunk.openingH) + "cm";
    }
    /* 3열·다인승 차량은 어느 시트 상태로 판정했는지 카드에 남깁니다 */
    if (trunk.seatMode && trunk.seatMode.label) {
      spec += " · " + trunk.seatMode.label;
    }

    var bufferCm = round1(fitMargin(s, fit));
    return {
      carName: trunkLabel,
      trunkSpec: spec,
      seatMode: trunk.seatMode || null,
      brand: s.brand + " · " + s.type,
      model: s.model,
      verdict: meta.text,
      verdictKey: meta.cls,
      verdictNote: meta.note || "",
      bufferCm: bufferCm,
      carrier: carrier,
      cargo: cargoInfo,
      chipsLine1: line1,
      chipsLine2: line2,
      url: SITE_URL.replace(/^https?:\/\//, "").replace(/\/$/, ""),
      note: "접은 유모차를 6방향으로 돌려 계산 · 점선=시트·바퀴 여유(+" + fmtNum(bufferCm) + "cm) · 실제 트렁크와 2~3cm 차이",
      fileName: shareCardFileName(opts.carId, s.id)
    };
  }

  /**
   * 화면용 SVG 를 <img> 로 그릴 수 있는 형태로 바꾼다.
   *  - width="100%"(픽셀 없음)는 이미지로 만들 때 0 이 될 수 있어 viewBox 비율로 픽셀 크기를 박는다
   *  - class/style 은 문서 밖에서 의미가 없으니 지운다
   *  - 한글 깨짐 방지: 루트 <svg> 에 font-family 를 명시
   */
  function svgForRaster(svg, targetW) {
    if (!svg) return "";
    var m = /^<svg([^>]*)>/.exec(svg);
    if (!m) return svg;
    var attrs = m[1];
    var vb = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(attrs);
    var vw = vb ? parseFloat(vb[3]) : 0;
    var vh = vb ? parseFloat(vb[4]) : 0;
    if (!(vw > 0 && vh > 0)) return svg;
    var w = Math.round(targetW && targetW > 0 ? targetW : vw * 2);
    var h = Math.max(1, Math.round(w * vh / vw));
    var keep = attrs
      .replace(/\s(?:class|style|width|height|role)="[^"]*"/g, "")
      .replace(/\s+/g, " ")
      .replace(/\s+$/, "");
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"' + keep +
      ' font-family="' + escAttr(FONT_STACK) + '">' + svg.slice(m[0].length);
  }

  /** 카드 도면 비율 — 뒤에서 보기/위에서 보기 패널에 맞춰 그릴 크기 계산 */
  function cardImageFit(imgW, imgH, areaW, areaH) {
    if (!(imgW > 0 && imgH > 0) || !(areaW > 0 && areaH > 0)) return null;
    var s = Math.min(areaW / imgW, areaH / imgH);
    return { w: imgW * s, h: imgH * s };
  }

  function cardFont(weight, size) {
    return weight + " " + size + "px " + FONT_STACK;
  }

  /** 넘치지 않게 글자 크기를 줄여 그린다(제목·모델명이 길 때 잘림 방지) */
  function cardFitFont(ctx, text, maxW, weight, size, minSize) {
    var s = size;
    var min = minSize || 18;
    ctx.font = cardFont(weight, s);
    while (s > min && ctx.measureText(text).width > maxW) {
      s -= 2;
      ctx.font = cardFont(weight, s);
    }
    return s;
  }

  function cardRoundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  /** 알약 모양 칩 한 줄(넘치면 다음 줄) — 그린 뒤 마지막 아래 y 반환 */
  function drawCardChips(ctx, texts, x, y, maxW, opts) {
    opts = opts || {};
    var size = opts.size || 23;
    var h = opts.h || 46;
    var gap = opts.gap || 12;
    var padX = opts.padX || 20;
    var cx = x;
    var cy = y;
    ctx.textAlign = "left";
    for (var i = 0; i < texts.length; i++) {
      var label = texts[i];
      ctx.font = cardFont(600, size);
      var w = Math.ceil(ctx.measureText(label).width) + padX * 2;
      if (cx > x && cx + w > x + maxW) { cx = x; cy += h + gap; }
      cardRoundRect(ctx, cx, cy, w, h, h / 2);
      ctx.fillStyle = opts.bg || "rgba(10,31,44,.05)";
      ctx.fill();
      ctx.strokeStyle = opts.line || "rgba(10,31,44,.10)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = opts.ink || CARD_C.ink2;
      ctx.textBaseline = "middle";
      ctx.font = cardFont(600, size);
      ctx.fillText(label, cx + padX, cy + h / 2 + 1);
      cx += w + gap;
    }
    ctx.textBaseline = "alphabetic";
    return cy + h;
  }

  /** 브랜드 마크 — 앱 아이콘(네이비 사각형 + 틸 유모차)을 카드 헤더용으로 */
  function drawCardLogo(ctx, x, y, s) {
    var k = s / 24;
    cardRoundRect(ctx, x, y, s, s, s * 0.26);
    ctx.fillStyle = "rgba(20,184,166,.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(20,184,166,.55)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = "#7DE3D4";
    ctx.fillStyle = "#7DE3D4";
    ctx.lineWidth = Math.max(1.6, 1.9 * k);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + 4.6 * k, y + 13.4 * k);
    ctx.lineTo(x + 19.4 * k, y + 13.4 * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 19.4 * k, y + 13.4 * k);
    ctx.lineTo(x + 19.4 * k, y + 9.2 * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 4.6 * k, y + 13.4 * k);
    ctx.lineTo(x + 4.6 * k, y + 8.4 * k);
    ctx.lineTo(x + 9 * k, y + 8.4 * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 8.4 * k, y + 17.2 * k, 2.3 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 16.4 * k, y + 17.2 * k, 2.3 * k, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 유모차 종류 아이콘을 큰 원형 마크로 — 카드 오른쪽 빈 공간을 채우는 시각 중심 */
  function drawCardMark(ctx, cx, cy, r, img, tone) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = tone.bg;
    ctx.fill();
    ctx.strokeStyle = tone.ring;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (img && img.width && img.height) {
      var box = r * 1.05;
      ctx.drawImage(img, cx - box / 2, cy - box / 2, box, box);
    }
  }

  /** 도면 패널 한 장(제목 + SVG 이미지) */  function drawCardDiagPanel(ctx, x, y, w, h, title, tag, img) {
    cardRoundRect(ctx, x, y, w, h, 26);
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#FBFDFE");
    g.addColorStop(1, CARD_C.panel);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = CARD_C.panelLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#4E5968";
    ctx.font = cardFont(700, 23);
    ctx.fillText(title, x + 26, y + 41);

    ctx.textAlign = "right";
    ctx.fillStyle = "#94A3B8";
    ctx.font = cardFont(600, 18);
    ctx.fillText(tag, x + w - 26, y + 41);

    var areaX = x + 20, areaY = y + 60, areaW = w - 40, areaH = h - 84;
    var fitted = img && img.width && img.height ? cardImageFit(img.width, img.height, areaW, areaH) : null;
    if (fitted) {
      ctx.drawImage(img, areaX + (areaW - fitted.w) / 2, areaY + (areaH - fitted.h) / 2, fitted.w, fitted.h);
    }
    ctx.textAlign = "left";
  }

  /** 카드 전체를 그린다 (이미지 2장은 이미 로드된 상태) */
  function paintShareCard(ctx, meta, rearImg, planImg, markImg) {
    var W = CARD_W, H = CARD_H;

    ctx.fillStyle = CARD_C.bg;
    ctx.fillRect(0, 0, W, H);

    /* 헤더 */
    var hg = ctx.createLinearGradient(0, 0, W * 0.75, 330);
    hg.addColorStop(0, CARD_C.navy);
    hg.addColorStop(1, CARD_C.navy2);
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, 330);

    drawCardLogo(ctx, 58, 54, 60);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = cardFont(800, 44);
    ctx.fillText("트렁크핏", 136, 98);
    ctx.fillStyle = "rgba(216,230,238,.6)";
    ctx.font = cardFont(600, 21);
    ctx.fillText("유모차 적재 도면", 138, 128);

    ctx.fillStyle = "#FFFFFF";
    cardFitFont(ctx, meta.carName, W - 116, 800, 58, 32);
    ctx.fillText(meta.carName, 58, 226);

    ctx.fillStyle = "#9FB6C4";
    cardFitFont(ctx, meta.trunkSpec, W - 116, 600, 28, 20);
    ctx.fillText(meta.trunkSpec, 60, 276);

    /* 선택한 추가 짐 이름·치수 — 카드 헤더 마지막 줄 */
    if (meta.cargo) {
      ctx.fillStyle = "rgba(125,227,212,.9)";
      cardFitFont(ctx, meta.cargo.line, W - 116, 600, 21, 15);
      ctx.fillText(meta.cargo.line, 60, 311);
    }

    /* 유모차 정보 카드 */
    var px = 50, py = 358, pw = W - 100, ph = 354;
    cardRoundRect(ctx, px, py, pw, ph, 30);
    ctx.fillStyle = CARD_C.card;
    ctx.fill();
    ctx.strokeStyle = CARD_C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var ix = px + 36;
    var tone = CARD_C[meta.verdictKey] || CARD_C.roomy;

    /* 판정 배지 */
    ctx.font = cardFont(800, 27);
    var vw = Math.ceil(ctx.measureText(meta.verdict).width) + 52;
    cardRoundRect(ctx, ix, py + 34, vw, 58, 29);
    ctx.fillStyle = tone.bg;
    ctx.fill();
    ctx.strokeStyle = tone.ring;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = tone.ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = cardFont(800, 27);
    ctx.fillText(meta.verdict, ix + 26, py + 34 + 31);

    /* 빠듯함 한 줄 라벨 — 시트·바퀴 간섭 주의 */
    if (meta.verdictNote) {
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#B45309";
      ctx.font = cardFont(700, 20);
      ctx.fillText(meta.verdictNote, ix, py + 122);
    }

    /* 기내 캐리어 배지 — 켜 둔 경우에만 */
    if (meta.carrier) {
      var cx2 = ix + vw + 14;
      var maxCW = px + pw - 36 - cx2;
      var cSize = 22;
      ctx.font = cardFont(700, cSize);
      while (cSize > 16 && ctx.measureText(meta.carrier.text).width + 44 > maxCW) {
        cSize -= 1;
        ctx.font = cardFont(700, cSize);
      }
      var cw = Math.ceil(ctx.measureText(meta.carrier.text).width) + 44;
      if (cw <= maxCW) {
        cardRoundRect(ctx, cx2, py + 36, cw, 54, 27);
        ctx.fillStyle = meta.carrier.tone === "fit" ? "#EAF3FB" : "#F1F3F4";
        ctx.fill();
        ctx.strokeStyle = meta.carrier.tone === "fit" ? "#B9D3EC" : "#DDE2E5";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = meta.carrier.tone === "fit" ? "#1F5C8B" : CARD_C.muted;
        ctx.font = cardFont(700, cSize);
        ctx.fillText(meta.carrier.text, cx2 + 22, py + 36 + 28);
      }
    }

    /* 브랜드·모델 */
    var markR = 86;
    var markCx = px + pw - 44 - markR;
    var markCy = py + 196;
    drawCardMark(ctx, markCx, markCy, markR, markImg, tone);

    var textMaxW = pw - 72 - (markR * 2 + 40);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = CARD_C.muted2;
    ctx.font = cardFont(600, 24);
    cardFitFont(ctx, meta.brand, textMaxW, 600, 24, 18);
    ctx.fillText(meta.brand, ix, py + 154);

    ctx.fillStyle = CARD_C.ink;
    cardFitFont(ctx, meta.model, textMaxW, 800, 50, 28);
    ctx.fillText(meta.model, ix, py + 212);

    /* 접이 크기·무게 / 여유 cm */
    var chipsBottom = drawCardChips(ctx, meta.chipsLine1, ix, py + 238, textMaxW, {});
    drawCardChips(ctx, meta.chipsLine2, ix, chipsBottom + 12, textMaxW, {});

    /* 도면 2장 */
    var dy = 740, dh = 440, gapP = 24;
    var dpw = Math.floor((W - 100 - gapP) / 2);
    drawCardDiagPanel(ctx, 50, dy, dpw, dh, "뒤에서 보기", "트렁크 뒤에서", rearImg);
    drawCardDiagPanel(ctx, 50 + dpw + gapP, dy, dpw, dh, "위에서 보기", "바닥 배치", planImg);

    /* 출처 */
    ctx.strokeStyle = "rgba(10,31,44,.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(50, 1212);
    ctx.lineTo(W - 50, 1212);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = CARD_C.ink2;
    ctx.font = cardFont(800, 30);
    ctx.fillText(meta.url, W / 2, 1268);
    ctx.fillStyle = CARD_C.muted2;
    cardFitFont(ctx, meta.note, W - 100, 600, 21, 14);
    ctx.fillText(meta.note, W / 2, 1308);
    ctx.textAlign = "left";
  }

  /* 공유 카드(PNG) — SVG 안의 assets/ 이미지를 data URI 로 인라인한다.
     Blob URL 로 만든 <img> 안에서는 외부 리소스가 막혀 사진이 빈칸으로 나오기 때문. */
  var ASSET_DATA_URI = {};
  function assetDataURI(path) {
    if (ASSET_DATA_URI[path]) return Promise.resolve(ASSET_DATA_URI[path]);
    if (typeof fetch !== "function" || typeof FileReader !== "function") return Promise.resolve("");
    return fetch(path)
      .then(function (r) { return r && r.ok !== false ? r.blob() : null; })
      .then(function (blob) {
        if (!blob) return "";
        return new Promise(function (resolve) {
          var fr = new FileReader();
          fr.onload = function () { ASSET_DATA_URI[path] = String(fr.result || ""); resolve(ASSET_DATA_URI[path]); };
          fr.onerror = function () { resolve(""); };
          fr.readAsDataURL(blob);
        });
      })
      .catch(function () { return ""; });
  }

  function svgWithInlineAssets(svg) {
    if (!svg) return Promise.resolve(svg);
    var paths = [];
    /* href="assets/…" 를 가진 모든 <image> 를 치환한다 — v3.32 추가 짐 컷아웃 cargo-*.webp 12종도
       별도 목록 없이 여기서 함께 data URI 로 인라인된다(공유 카드용). */
    String(svg).replace(/href="(assets\/[^"]+)"/g, function (m, p) {
      if (paths.indexOf(p) < 0) paths.push(p);
      return m;
    });
    if (!paths.length) return Promise.resolve(svg);
    return Promise.all(paths.map(assetDataURI)).then(function (uris) {
      var out = svg;
      paths.forEach(function (p, i) {
        if (uris[i]) out = out.split('href="' + p + '"').join('href="' + uris[i] + '"');
      });
      return out;
    });
  }

  /** SVG 문자열 → 로드된 Image (Blob URL: CORS 오염 없음) */
  function svgToImage(svg, targetW) {    return new Promise(function (resolve, reject) {
      var text = svgForRaster(svg, targetW);
      if (!text || typeof Image === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
        reject(new Error("svg-image-unsupported"));
        return;
      }
      var url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml;charset=utf-8" }));
      var img = new Image();
      img.onload = function () {
        try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ }
        resolve(img);
      };
      img.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ }
        reject(new Error("svg-image-load"));
      };
      img.src = url;
    });
  }

  /** 카드 PNG 캔버스 만들기 (Promise<HTMLCanvasElement>) */
  function renderShareCard(row, opts) {
    opts = opts || {};
    if (!row || !row.fit || !opts.trunk || !hasDims(opts.trunk)) {
      return Promise.reject(new Error("no-fit"));
    }
    var trunk = opts.trunk;
    var meta = shareCardMeta(row, trunk, opts.trunkLabel || "", opts);
    var shareList = resolveCargoListOpt(opts);
    var shareTotal = cargoListTotal(shareList);
    var carrier = null;
    var cargosEval = null;
    if (shareTotal > 1) {
      if (row.fit.status === "fit") {
        cargosEval = evaluateCargos(trunk, row.fit.perm, shareList, fitMargin(row.stroller, row.fit) / 2);
      }
    } else if (shareTotal === 1) {
      var cargoSel = activeCargoById(shareList[0].id);
      if (cargoSel && row.carrier && row.fit.status === "fit") {
        var cr = row.carrier;
        if (cr.cargoId && cr.cargoId !== cargoSel.id) cr = evaluateCarrier(trunk, row.fit.perm, cargoSel);
        if (cr.status === "fit") carrier = cr;
      }
    }
    var drawOpts = shareTotal > 1 ? { cargos: cargosEval } : { carrier: carrier };
    var rearSvg = renderRearSVG(trunk, row.stroller, row.fit, drawOpts);
    var planSvg = renderPlanSVG(trunk, row.stroller, row.fit, drawOpts);

    var canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext("2d");
    if (!ctx) return Promise.reject(new Error("no-2d"));

    var fonts = (typeof document !== "undefined" && document.fonts && document.fonts.ready)
      ? document.fonts.ready : null;

    return Promise.resolve(fonts).catch(function () { return null; }).then(function () {
      return Promise.all([svgWithInlineAssets(rearSvg), svgWithInlineAssets(planSvg)]).then(function (inlined) {
        return Promise.all([
          svgToImage(inlined[0], 900),
          svgToImage(inlined[1], 900),
          svgToImage(typeIcon(row.stroller.type).replace(/currentColor/g, "#0E7C74"), 240).catch(function () { return null; })
        ]);
      });
    }).then(function (imgs) {
      paintShareCard(ctx, meta, imgs[0], imgs[1], imgs[2]);
      return canvas;
    });
  }

  function cardBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (!canvas || typeof canvas.toBlob !== "function") { reject(new Error("no-toBlob")); return; }
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error("empty-blob"));
        }, "image/png");
      } catch (e) { reject(e); }
    });
  }

  function downloadBlobFile(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    try { a.click(); } catch (e) { /* 무시 */ }
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) { /* 무시 */ }
      try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ }
    }, 5000);
  }

  /** 공유 시트(모바일) 우선 → 미지원·실패면 다운로드. 사용자가 취소하면 아무것도 하지 않는다 */
  function shareOrDownloadCard(blob, filename, meta) {
    var nav = typeof navigator !== "undefined" ? navigator : null;
    var file = null;
    try {
      if (typeof File === "function") file = new File([blob], filename, { type: "image/png" });
    } catch (e) { file = null; }

    var canFiles = false;
    if (file && nav && typeof nav.share === "function" && typeof nav.canShare === "function") {
      try { canFiles = !!nav.canShare({ files: [file] }); } catch (e) { canFiles = false; }
    }
    if (!canFiles) {
      downloadBlobFile(blob, filename);
      return Promise.resolve("download");
    }

    var payload = { files: [file] };
    if (meta && meta.carName) payload.title = "트렁크핏 · " + meta.carName;
    if (meta && meta.model) payload.text = meta.model + " 적재 도면";

    return Promise.resolve()
      .then(function () { return nav.share(payload); })
      .then(function () { return "share"; })
      .catch(function (err) {
        if (err && (err.name === "AbortError" || /abort|cancel/i.test(String(err.name || "") + " " + String(err.message || "")))) {
          return "cancel";
        }
        downloadBlobFile(blob, filename);
        return "download";
      });
  }

  /** 카드 한 장을 PNG 로 만들어 저장/공유한다 */
  function saveShareImage(row, opts) {
    opts = opts || {};
    if (!row || !row.fit || row.fit.status === "unknown") {
      showToast("이 모델은 판정할 수 없어 이미지를 만들 수 없습니다.");
      return Promise.resolve(false);
    }
    var meta = shareCardMeta(row, opts.trunk, opts.trunkLabel || "", opts);
    track("save_image", {
      car_id: opts.carId || "custom",
      stroller_id: row.stroller.id,
      pose: normalizePose(opts.pose)
    });

    return renderShareCard(row, opts)
      .then(cardBlob)
      .then(function (blob) {
        return shareOrDownloadCard(blob, meta.fileName, meta).then(function (method) {
          if (method === "download") showToast("이미지를 저장했습니다 · " + meta.fileName);
          else if (method === "share") showToast("이미지를 공유했습니다.");
          return method !== "cancel";
        });
      })
      .catch(function () {
        showToast("이미지를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      });
  }

  /** 카드 액션 줄의 이미지 저장 버튼 */
  function saveImageButtonHTML(s) {
    return '<button type="button" class="btn--saveimg" data-saveimg="' + s.id + '" data-stroller="' + s.id +
      '" aria-label="' + escAttr(s.brand + " " + s.model + " 적재 도면을 PNG 이미지로 저장") + '">' +
      '<span class="btn--saveimg__ico" aria-hidden="true">' + imageIcon() + '</span>이미지 저장</button>';
  }

  /* ---------------- 공유 텍스트 ---------------- */

  var SITE_URL = "https://listen-drim.github.io/trunk-fit/";

  /** 공유 URL — 차종을 골랐으면 ?car= 딥링크로 들어가게 */
  function shareUrl(carId) {
    return SITE_URL + (carId ? "?car=" + encodeURIComponent(carId) : "");
  }

  function buildShareText(trunkLabel, trunk, results, opts) {
    if (!trunk || !results) return "";
    opts = opts || {};
    var names = function (rows, n) {
      return rows.slice(0, n).map(function (r) { return r.stroller.brand + " " + r.stroller.model; }).join(", ") || "없음";
    };
    var carrierRows = results.roomy.concat(results.tight).filter(function (r) {
      return r.carrier && r.carrier.status === "fit";
    });

    var lines = [
      "[트렁크핏] " + trunkLabel + " 트렁크에 유모차가 들어갈까?",
      "🚗 트렁크 " + fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm"
    ];
    if (trunk.seatMode && trunk.seatMode.label) {
      lines.push("🪑 시트 상태: " + trunk.seatMode.label);
    }
    lines.push("✅ 여유 적재 (" + results.roomy.length + "): " + names(results.roomy, 5));
    lines.push("⚠️ 빠듯함 (" + results.tight.length + "): " + names(results.tight, 5));
    lines.push("❌ 적재 불가: " + results.no.length + "종");
    var shareList = resolveCargoListOpt(opts);
    if (cargoListTotal(shareList) > 1) {
      var multiRows = results.roomy.concat(results.tight).filter(function (r) {
        return r.cargos && r.cargos.status === "fit";
      });
      if (multiRows.length) {
        lines.push("🧳 " + cargoListLabel(shareList, " + ") + "까지 같이: " + multiRows.length + "종 — " + names(multiRows, 3));
      }
    } else {
      var cargo = resolveCargoOpt(opts);
      if (carrierRows.length && cargo) {
        var cargoDims = fmtNum(cargo.w) + "×" + fmtNum(cargo.d) + "×" + fmtNum(cargo.h);
        lines.push("🧳 " + cargo.label + "(" + cargoDims + ")까지 같이: " + carrierRows.length + "종 — " + names(carrierRows, 3));
      }
    }
    lines.push("접은 유모차를 6방향으로 돌려 계산 · 실제 트렁크와 2~3cm 차이가 날 수 있어요.");
    lines.push("👉 " + (opts.url || shareUrl(opts.carId)));
    return lines.join("\n");
  }

  /* ---------------- 아이콘 ---------------- */

  function typeIcon(type) {
    var head = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    if (type === "쌍둥이") {
      /* 두 좌석을 나란히 — 가로형 쌍둥이 */
      return head +
        '<path d="M3.8 6.2h16.4" />' +
        '<path d="M6.8 6.2v8.2h4.4V6.2M12.8 6.2v8.2h4.4V6.2" />' +
        '<circle cx="7.4" cy="17.4" r="1.7" />' +
        '<circle cx="10.6" cy="17.4" r="1.7" />' +
        '<circle cx="13.4" cy="17.4" r="1.7" />' +
        '<circle cx="16.6" cy="17.4" r="1.7" />' +
        "</svg>";
    }
    if (type === "트라이크") {
      return head +
        '<path d="M12 3.4v4.4" />' +
        '<path d="M7.8 7.8h8.4" />' +
        '<path d="M12 7.8v5.2" />' +
        '<path d="M12 13l-3.4 4.2M12 13l3.4 4.2" />' +
        '<circle cx="7.4" cy="18.4" r="2" />' +
        '<circle cx="16.6" cy="18.4" r="2" />' +
        '<circle cx="12" cy="14.6" r="1.7" />' +
        "</svg>";
    }
    if (type === "휴대용") {
      return head +
        '<rect x="8.6" y="3.4" width="6.8" height="13.2" rx="2.4" />' +
        '<path d="M8.6 7.6h6.8M12 3.4v13.2" />' +
        '<circle cx="9.2" cy="19.6" r="1.5" />' +
        '<circle cx="14.8" cy="19.6" r="1.5" />' +
        "</svg>";
    }
    if (type === "절충형") {
      return head +
        '<path d="M4.6 14.4h10.2" />' +
        '<path d="M14.8 14.4V8.8" />' +
        '<path d="M14.8 6.2h3.2" />' +
        '<path d="M4.6 14.4v-4h4a4.6 4.6 0 0 1 4.6 4.6" />' +
        '<circle cx="8" cy="17.6" r="2" />' +
        '<circle cx="14.2" cy="17.6" r="2" />' +
        "</svg>";
    }
    /* 디럭스 */
    return head +
      '<path d="M3.6 15.2h11.6" />' +
      '<path d="M15.2 15.2V8.6" />' +
      '<path d="M15.2 5.8h3.6M15.2 5.8v2.8" />' +
      '<path d="M3.6 15.2v-5h5.2a5.6 5.6 0 0 1 5.6 5" />' +
      '<circle cx="7.4" cy="18.4" r="2.5" />' +
      '<circle cx="14.2" cy="18.4" r="2.5" />' +
      "</svg>";
  }

  function imageIcon() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="3.2" y="4.8" width="17.6" height="14.4" rx="2.8" />' +
      '<circle cx="8.6" cy="9.9" r="1.7" />' +
      '<path d="M4.2 16.6l4.6-4.2 3.4 3 3.1-2.6 4.7 4.1" />' +
      "</svg>";
  }

  function suitcaseIcon(cls) {
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="4.4" y="7.4" width="15.2" height="12" rx="2.6" />' +
      '<path d="M9.4 7.4V5.4h5.2v2" />' +
      '<path d="M4.4 12.4h15.2M9.6 16.4v1.2M14.4 16.4v1.2" />' +
      "</svg>";
  }

  /** 추가 짐 프리셋별 아이콘 — 유모차만(휴대용 유모차), 가방, 웨건, 캐리어 */
  function cargoIcon(cargo, cls) {
    var id = cargo && cargo.id;
    var ca = cls ? ' class="' + cls + '"' : "";
    var head = '<svg' + ca + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    if (id === "none") {
      return head + '<rect x="8.6" y="3.4" width="6.8" height="13.2" rx="2.4" />' +
        '<path d="M8.6 7.6h6.8M12 3.4v13.2" />' +
        '<circle cx="9.2" cy="19.6" r="1.5" /><circle cx="14.8" cy="19.6" r="1.5" /></svg>';
    }
    if (id === "diaper-bag") {
      return head + '<path d="M5.2 9h13.6l-1.1 10.2a1.5 1.5 0 0 1-1.5 1.3H7.8a1.5 1.5 0 0 1-1.5-1.3Z" />' +
        '<path d="M8.8 9V7a3.2 3.2 0 0 1 6.4 0v2" /></svg>';
    }
    if (id === "wagon") {
      return head + '<path d="M3.6 8.6h12.8l-1.5 6.2H6.4a2.8 2.8 0 0 1-2.8-2.8Z" />' +
        '<path d="M16.4 8.6 20.4 5.2" />' +
        '<circle cx="7.6" cy="18" r="1.8" /><circle cx="13.8" cy="18" r="1.8" /></svg>';
    }
    return suitcaseIcon(cls);
  }

  /* ---------------- UI ---------------- */

  var state = {
    mode: "list",
    carId: null,
    trunk: null,          // {w,d,h,openingW,openingH,seatMode}
    trunkLabel: "",
    trunkSource: null,
    seatModeId: null,     // 3열·다인승 차량의 선택된 시트 상태
    filters: { type: "전체", maxWeight: null, maxPrice: null, carrierOnly: false },
    query: "",            // 유모차 이름 검색어
    compare: [],          // 비교 선택 유모차 id (최대 3)
    cargoId: DEFAULT_CARGO_ID,
    cargos: [{ id: DEFAULT_CARGO_ID, qty: 1 }],  // v3.31 — 다중 추가 짐 [{id, qty}] (합계 최대 4개)
    pose: "auto",         // v3.62 — 공유 URL에 남기는 마지막으로 누른 카드의 자세(렌더 판정은 카드별 state.cardPose 기준, 상단 집계는 항상 auto)
    rotated: false,       // v3.62 — 공유 URL에 남기는 마지막 카드의 90° 회전 상태
    sort: "clearance",
    cardPose: {},         // v3.62 — 유모차 ID별 카드 자세 { stance: "auto"|"flat"|"upright", rotated: boolean }. 상단 요약·알약 필터는 항상 자동(최적) 기준
    urlPosePending: null, // v3.62 — 링크(?pose=·?rot=)로 들어온 자세를 첫 렌더에서 대상 카드(히어로/?stroller=)에만 적용
    strollerId: null,     // v3.51 ?stroller= 딥링크 — 이 유모차를 히어로 카드로
    view: "rear",         // 도면 보기: rear(뒤에서 보기) · top(위에서 보기) — 렌더 후에도 유지
    expanded: false,      // "나머지 N개 더 보기" 상태
    verdictFilter: null,  // v3.58 — 상단 알약 필터: null(전체) · "roomy" · "tight" · "no"
    results: null,
    /* v3.24 — 자세·90° 회전을 바꿀 때 카드가 자리를 지키도록 지금 그린 순서(ids)를 기억해 둔다 */
    pinIds: null,
    lastTouchedId: null  // 마지막으로 자세·회전을 누른 카드 — 순서 고정 렌더에서 사라지지 않게
  };

  /** 지금 선택한 추가 짐 프리셋 (유모차만이면 null) — 단일 호환용 */
  function currentCargo() {
    var l = currentCargoList();
    return l.length ? activeCargoById(l[0].id) : null;
  }

  /** v3.31 — 지금 선택한 다중 추가 짐 목록 [{id, qty}] (유모차만이면 []) */
  function currentCargoList() {
    if (Array.isArray(state.cargos)) return normalizeCargoList(state.cargos);
    return state.cargoId && state.cargoId !== "none"
      ? normalizeCargoList([{ id: state.cargoId, qty: 1 }]) : [];
  }

  /** state.cargos·state.cargoId 를 함께 맞춘다(cargoId 는 첫 번째 짐, 없으면 none) */
  function setStateCargoList(list) {
    var norm = normalizeCargoList(list);
    state.cargos = norm;
    state.cargoId = norm.length ? norm[0].id : "none";
    return norm;
  }

  var els = {};
  var BRAND_ORDER = [];

  /* ---------------- 계측 (GA4) ---------------- */

  /**
   * GA4 이벤트 전송 — gtag 스크립트가 없거나(미니앱·file://) 차단되면 조용히 무시합니다.
   * select_car · toggle_carrier · click_coupang · click_daangn · share_result
   */
  function track(name, params) {
    try {
      if (typeof window !== "undefined" && typeof window.gtag === "function") {
        window.gtag("event", name, params || {});
      }
    } catch (e) { /* 계측 실패가 화면을 막지 않게 */ }
  }

  function strollerName(id) {
    var s = DATA.strollers.filter(function (x) { return x.id === id; })[0];
    return s ? s.brand + " " + s.model : "";
  }

  function $(id) { return document.getElementById(id); }

  function buildBrandList() {
    var seen = {};
    BRAND_ORDER = [];
    DATA.cars.forEach(function (c) {
      if (!seen[c.brand]) { seen[c.brand] = true; BRAND_ORDER.push(c.brand); }
    });
  }

  function currentQuery() {
    return (els.carSearch.value || "").trim().toLowerCase();
  }

  function currentBrand() {
    var active = els.brandChips.querySelector(".chip.is-active");
    return (active && active.dataset.brand) || "전체";
  }

  function renderCarOptions(opts) {
    opts = opts || {};
    var q = currentQuery();
    var brand = currentBrand();

    var groups = {};
    var matches = [];
    DATA.cars.forEach(function (c) {
      if (brand !== "전체" && c.brand !== brand) return;
      if (q) {
        var hay = (c.brand + " " + c.name + " " + c.segment + " " + (Array.isArray(c.aliases) ? c.aliases.join(" ") : "")).toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }
      (groups[c.brand] = groups[c.brand] || []).push(c);
      matches.push(c);
    });

    var placeholder = matches.length ? "— 차종을 선택하세요 —" : "— 검색 결과 없음 —";
    var html = '<option value="">' + placeholder + "</option>";
    Object.keys(groups).forEach(function (b) {
      html += '<optgroup label="' + escapeHtml(b) + '">';
      groups[b].forEach(function (c) {
        html += '<option value="' + c.id + '">' + escapeHtml(c.name) +
          (c.quality === "partial" ? " (일부 치수 미확인)" : "") + "</option>";
      });
      html += "</optgroup>";
    });
    els.carSelect.innerHTML = html;

    /* v3.24 — 탭 가능한 차종 목록. 검색 결과를 한 줄씩 보여 주고, 한 번 탭하면 선택 + 시트 닫힘.
       (기존 <select>는 이미 선택된 값을 다시 탭하면 change 가 안 나와 시트가 안 닫히는 문제가 있었다) */
    if (els.carList) {
      els.carList.innerHTML = matches.length
        ? matches.map(function (c) {
          var cur = state.carId === c.id;
          var meta = (c.quality === "partial" && !hasDims(c))
            ? "일부 치수 미확인 · 직접 입력"
            : [c.segment || "", hasDims(c) ? fmtNum(c.w) + "×" + fmtNum(c.d) + "×" + fmtNum(c.h) : ""]
              .filter(Boolean).join(" · ");
          return '<button type="button" class="carlist__row' + (cur ? " is-current" : "") + '"' +
            ' data-car-id="' + escAttr(c.id) + '" role="option" aria-selected="' + (cur ? "true" : "false") + '">' +
            '<span class="carlist__name">' + escapeHtml(c.brand + " " + c.name) + "</span>" +
            '<span class="carlist__meta">' + escapeHtml(meta) + "</span>" +
            (cur ? '<span class="carlist__check" aria-hidden="true">✓</span>' : "") +
            "</button>";
        }).join("")
        : '<p class="carlist__empty">검색 결과가 없어요. 브랜드 칩을 바꾸거나 「직접 입력」을 써 주세요.</p>';
    }

    if (opts.initial) {
      markCarListCurrent(state.carId);
      return;
    }

    /* 현재 선택한 차종이 검색 결과에 남아 있으면 그 선택을 유지 */
    var stillThere = state.carId && matches.some(function (c) { return c.id === state.carId; });
    if (stillThere) {
      els.carSelect.value = state.carId;
      markCarListCurrent(state.carId);
      return;
    }

    /* 첫 매칭 차종 자동 선택 — 검색창·드롭다운·차량 정보·결과가 항상 같은 차종을 가리킨다 */
    if (matches.length) {
      var full = matches.filter(function (c) { return !(c.quality === "partial" && !hasDims(c)); });
      var first = full[0] || matches[0];
      els.carSelect.value = first.id;
      selectCar(first.id, { scroll: false, auto: true, method: opts.source || "search" });
      markCarListCurrent(first.id);
      return;
    }

    /* 매칭 없음 → 선택 해제 */
    els.carSelect.value = "";
    markCarListCurrent(null);
    clearCarSelection();
  }

  /** 차종 목록에서 지금 선택된 줄만 표시 — 검색 후 자동 선택 때도 체크가 따라가게 */
  function markCarListCurrent(id) {
    if (!els.carList) return;
    Array.prototype.forEach.call(els.carList.querySelectorAll("[data-car-id]"), function (row) {
      var cur = !!id && row.getAttribute("data-car-id") === id;
      row.classList.toggle("is-current", cur);
      row.setAttribute("aria-selected", cur ? "true" : "false");
      var mark = row.querySelector(".carlist__check");
      if (cur && !mark) {
        mark = document.createElement("span");
        mark.className = "carlist__check";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = "✓";
        row.appendChild(mark);
      } else if (!cur && mark) {
        mark.parentNode.removeChild(mark);
      }
    });
  }

  function clearCarSelection() {
    if (!state.carId && !state.trunk) return;
    /* v3.30 — 차량 선택을 비우면 다음 차량은 새 자세로 보도록 자동(최적)으로 */
    resetPoseToAuto();
    state.carId = null;
    state.trunk = null;
    state.trunkLabel = "";
    state.trunkSource = null;
    state.expanded = false;
    syncUrl();
    renderCarInfo(null);
    renderResults();
  }

  function renderBrandChips() {
    var html = ['<button type="button" class="chip is-active" data-brand="전체">전체</button>'];
    BRAND_ORDER.forEach(function (b) {
      html.push('<button type="button" class="chip" data-brand="' + escapeHtml(b) + '">' + escapeHtml(b) + "</button>");
    });
    els.brandChips.innerHTML = html.join("");
  }

  function setActive(chipContainer, btn) {
    Array.prototype.forEach.call(chipContainer.querySelectorAll(".chip"), function (c) {
      c.classList.toggle("is-active", c === btn);
    });
  }

  function carById(id) {
    return DATA.cars.filter(function (c) { return c.id === id; })[0] || null;
  }

  function scrollToResults() {
    var el = $("results");
    if (!el || typeof el.scrollIntoView !== "function") return;
    var reduce = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    } catch (e) { /* 무시 */ }
  }

  /* ---------- URL 상태 (?car= · seat= · cargo= · 필터 · 검색 · 비교) ---------- */

  var FILTER_TYPES = ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"];
  var WEIGHT_VALUES = [7, 9, 12];
  var PRICE_VALUES = [500000, 1000000, 2000000];

  function carIdFromUrl() {
    try {
      if (typeof location === "undefined") return null;
      return stateFromQuery(location.search || "").carId;
    } catch (e) {
      return null;
    }
  }

  /**
   * 현재 상태 → URL 쿼리 문자열. 기본값(기본 시트 상태·20인치 기내·전체 필터·빈 검색)은 생략합니다.
   * 예: car=santafe-mx5&seat=row3-up&cargo=carry24
   */
  function buildQueryFromState(st) {
    st = st || {};
    var f = st.filters || {};
    var parts = [];
    function add(k, v) { parts.push(k + "=" + encodeURIComponent(String(v))); }

    if (st.carId) {
      add("car", st.carId);
      var car = carById(st.carId);
      if (car && st.seatModeId) {
        var def = defaultSeatMode(car);
        if (!def || def.id !== st.seatModeId) add("seat", st.seatModeId);
      }
    } else if (st.custom) {
      var c = st.custom;
      if (typeof c.w === "number" && isFinite(c.w) && typeof c.d === "number" && isFinite(c.d) &&
          typeof c.h === "number" && isFinite(c.h)) {
        add("w", c.w); add("d", c.d); add("h", c.h);
        if (typeof c.ow === "number" && isFinite(c.ow)) add("ow", c.ow);
        if (typeof c.oh === "number" && isFinite(c.oh)) add("oh", c.oh);
      }
    }

    if (Array.isArray(st.cargos)) {
      var cl = normalizeCargoList(st.cargos);
      if (!cl.length) {
        add("cargo", "none");
      } else if (cl.length === 1 && cl[0].qty === 1) {
        /* 단일 1개는 기존 ?cargo= 규칙 유지(기본 20인치×1은 생략) */
        if (cl[0].id !== DEFAULT_CARGO_ID) add("cargo", cl[0].id);
      } else {
        /* 다중·수량은 ?cargos=carry20:2,diaper-bag:1 */
        parts.push("cargos=" + cl.map(function (e) {
          return encodeURIComponent(e.id) + ":" + e.qty;
        }).join(","));
      }
    } else if (st.cargoId && st.cargoId !== DEFAULT_CARGO_ID) {
      add("cargo", st.cargoId);
    }
    if (st.pose && normalizePose(st.pose) !== "auto") add("pose", normalizePose(st.pose));
    if (st.rotated) add("rot", "1");
    // Model-scoped overrides take precedence over legacy pose/rot on restore.
    var cardPoses = Object.keys(st.cardPose || {}).sort().filter(function (id) {
      var cp = st.cardPose[id];
      return strollerById(id) && cp && (normalizePose(cp.stance) !== "auto" || cp.rotated);
    }).map(function (id) {
      var cp = st.cardPose[id];
      return id + ":" + normalizePose(cp.stance) + ":" + (cp.rotated ? "1" : "0");
    });
    if (cardPoses.length) add("cardposes", cardPoses.join(","));
    if (st.strollerId && strollerById(st.strollerId)) add("stroller", st.strollerId);
    if (f.type && f.type !== "전체") add("type", f.type);
    if (typeof f.maxWeight === "number" && isFinite(f.maxWeight)) add("weight", f.maxWeight);
    if (typeof f.maxPrice === "number" && isFinite(f.maxPrice)) add("price", f.maxPrice);
    if (f.carrierOnly) add("carrier", "1");
    if (normalizeSort(st.sort) !== "clearance") add("sort", normalizeSort(st.sort));
    var q = String(st.query == null ? "" : st.query).trim();
    if (q) add("q", q);
    if (st.compare && st.compare.length) {
      parts.push("cmp=" + st.compare.slice(0, COMPARE_MAX).map(function (id) {
        return encodeURIComponent(String(id));
      }).join(","));
    }
    return parts.join("&");
  }

  function parseQuery(search) {
    var out = {};
    var s = String(search || "");
    var i = s.indexOf("?");
    if (i !== -1) s = s.slice(i + 1);
    if (!s) return out;
    var pairs = s.split("&");
    for (var j = 0; j < pairs.length; j++) {
      var pair = pairs[j];
      if (!pair) continue;
      var eq = pair.indexOf("=");
      var k = eq === -1 ? pair : pair.slice(0, eq);
      var v = eq === -1 ? "" : pair.slice(eq + 1);
      try { k = decodeURIComponent(k.replace(/\+/g, " ")); } catch (e) { /* 무시 */ }
      try { v = decodeURIComponent(v.replace(/\+/g, " ")); } catch (e) { /* 무시 */ }
      if (k) out[k] = v;
    }
    return out;
  }

  /** 쿼리 문자열을 검증해 상태 조각으로 — 잘못된 값은 조용히 무시합니다 */
  function stateFromQuery(search) {
    var p = parseQuery(search);
    var out = {
      carId: null, seatModeId: null, cargoId: null, cargos: null, pose: null,
      filters: { type: null, maxWeight: null, maxPrice: null, carrierOnly: false },
      query: "", compare: [], custom: null, strollerId: null
    };
    out.sort = normalizeSort(p.sort);
    if (p.car && carById(p.car)) out.carId = p.car;
    /* v3.51 ?stroller= — 해당 유모차를 히어로로 여는 딥링크(유형 필터가 없으면 그 유형으로 좁혀 보여 준다) */
    if (p.stroller && strollerById(p.stroller)) out.strollerId = p.stroller;
    if (p.seat) out.seatModeId = String(p.seat);
    if (p.cargo && cargoById(p.cargo)) {
      out.cargoId = p.cargo;
      out.cargos = p.cargo === "none" ? [] : normalizeCargoList([{ id: p.cargo, qty: 1 }]);
    }
    if (p.cargos) {
      var clIn = [];
      String(p.cargos).split(",").forEach(function (tok) {
        var bits = String(tok || "").split(":");
        var cid = String(bits[0] || "").trim();
        var box = cargoById(cid);
        if (!box || box.id === "none") return;
        var q = parseInt(bits[1], 10);
        clIn.push({ id: box.id, qty: isFinite(q) && q > 0 ? q : 1 });
      });
      var clOut = normalizeCargoList(clIn);
      if (clOut.length) {
        out.cargos = clOut;
        out.cargoId = clOut[0].id;
      }
    }
    if (p.pose && normalizePose(p.pose) !== "auto") out.pose = normalizePose(p.pose);
    out.rotated = (p.rot === "1" || p.rot === "true");
    out.cardPose = null;
    if (Object.prototype.hasOwnProperty.call(p, "cardposes")) {
      out.cardPose = {};
      String(p.cardposes).split(",").forEach(function (entry) {
        var v = entry.split(":");
        if (v.length !== 3 || !strollerById(v[0]) ||
            ["auto", "flat", "upright"].indexOf(v[1]) < 0 ||
            ["0", "1"].indexOf(v[2]) < 0) return;
        if (v[1] !== "auto" || v[2] === "1") out.cardPose[v[0]] = { stance: v[1], rotated: v[2] === "1" };
      });
    }
    if (p.type && FILTER_TYPES.indexOf(p.type) !== -1) out.filters.type = p.type;
    if (out.strollerId && !out.filters.type) {
      var fsSt = strollerById(out.strollerId);
      if (fsSt && TYPE_ORDER.indexOf(fsSt.type) !== -1) out.filters.type = fsSt.type;
    }
    var wv = parseFloat(p.weight);
    if (WEIGHT_VALUES.indexOf(wv) !== -1) out.filters.maxWeight = wv;
    var pv = parseFloat(p.price);
    if (PRICE_VALUES.indexOf(pv) !== -1) out.filters.maxPrice = pv;
    if (p.carrier === "1" || p.carrier === "true") out.filters.carrierOnly = true;
    if (p.q) out.query = String(p.q).trim().slice(0, 60);
    if (p.cmp) {
      var seen = {};
      p.cmp.split(",").forEach(function (raw) {
        var id = String(raw || "").trim();
        if (!id || seen[id] || out.compare.length >= COMPARE_MAX) return;
        if (!strollerById(id)) return;
        seen[id] = true;
        out.compare.push(id);
      });
    }
    if (!out.carId) {
      var cw = parseFloat(p.w), cd = parseFloat(p.d), ch = parseFloat(p.h);
      if (cw >= 30 && cw <= 250 && cd >= 20 && cd <= 250 && ch >= 20 && ch <= 200) {
        var ow = parseFloat(p.ow), oh = parseFloat(p.oh);
        out.custom = {
          w: cw, d: cd, h: ch,
          ow: (ow >= 20 && ow <= 200) ? ow : null,
          oh: (oh >= 20 && oh <= 250) ? oh : null
        };
      }
    }
    return out;
  }

  /** 지금 화면에 그려진 직접 입력 치수(차종 미선택 상태) — 없으면 null */
  function currentCustomDims() {
    if (state.carId || !state.trunk || state.trunk.seatMode) return null;
    var t = state.trunk;
    if (typeof t.w !== "number" || !isFinite(t.w) || typeof t.d !== "number" || !isFinite(t.d) ||
        typeof t.h !== "number" || !isFinite(t.h)) return null;
    return {
      w: t.w, d: t.d, h: t.h,
      ow: typeof t.openingW === "number" ? t.openingW : null,
      oh: typeof t.openingH === "number" ? t.openingH : null
    };
  }

  function currentQueryString() {
    return buildQueryFromState({
      carId: state.carId,
      seatModeId: state.seatModeId,
      cargoId: state.cargoId,
      cargos: currentCargoList(),
      pose: state.pose,
      rotated: state.rotated,
      cardPose: state.cardPose,
      sort: state.sort,
      filters: state.filters,
      query: state.query,
      compare: state.compare,
      strollerId: state.strollerId,
      custom: currentCustomDims()
    });
  }

  /* ---------------- 페이지 제목 (검색 결과 제목) ---------------- */

  var DEFAULT_TITLE = "트렁크핏 — 내 차 트렁크에 유모차가 들어갈까?";

  /**
   * 페이지 제목 — 차종을 골랐으면 그 차종으로, 직접 입력이면 실측 입력으로.
   * 네이버 콘텐츠 마크업 가이드의 "페이지마다 다른 제목" 항목 대응(차종별 ?car= 링크가 모두 같은 제목을 쓰지 않게).
   */
  function pageTitleFor(opts) {
    opts = opts || {};
    if (opts.carName) return opts.carName + " 유모차 트렁크 적재 — 트렁크핏";
    if (opts.custom) return "내 차 트렁크 실측 유모차 적재 — 트렁크핏";
    return DEFAULT_TITLE;
  }

  /** 지금 화면 상태에 맞춰 document.title 갱신 — mini-app·file:// 에서도 동작(주소창 동기화와 무관) */
  function syncTitle() {
    try {
      if (typeof document === "undefined" || !document) return;
      var car = state.carId ? carById(state.carId) : null;
      var next = pageTitleFor({
        carName: (state.trunk && car) ? car.name : "",
        custom: !!(state.trunk && !car)
      });
      if (document.title !== next) document.title = next;
    } catch (e) { /* 제목 갱신 실패가 화면을 막지 않게 */ }
  }

  /* 주소창도 현재 상태와 맞춘다 (mini-app·file:// 에서는 건너뜀) */
  function syncUrl() {
    try {
      if (typeof history === "undefined" || typeof history.replaceState !== "function") return;
      if (typeof location === "undefined" || !/^https?:$/.test(location.protocol || "")) return;
      var qs = currentQueryString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
    } catch (e) { /* 무시 */ }
  }

  /* ---------- 직접 입력 치수 자동 저장 (localStorage) ---------- */

  function readStore(key) {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return null;
      return localStorage.getItem(key);
    } catch (e) { return null; }
  }

  function writeStore(key, val) {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return;
      localStorage.setItem(key, val);
    } catch (e) { /* 저장소가 막힌 환경 — 저장만 건너뜀 */ }
  }

  function removeStore(key) {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return;
      localStorage.removeItem(key);
    } catch (e) { /* 무시 */ }
  }

  /** 저장된 JSON → {w,d,h} 입력 문자열. 깨졌거나 빈 값이면 null */
  function parseCustomDims(raw) {
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (!o || typeof o !== "object") return null;
      var out = { w: "", d: "", h: "" };
      var any = false;
      ["w", "d", "h"].forEach(function (k) {
        var v = o[k];
        if (v === undefined || v === null || v === "") return;
        if (!/^\d{1,3}(\.\d+)?$/.test(String(v))) return;
        out[k] = String(v);
        any = true;
      });
      return any ? out : null;
    } catch (e) { return null; }
  }

  function loadCustomDims() {
    return parseCustomDims(readStore(CUSTOM_STORE_KEY));
  }

  function saveCustomDims() {
    if (!els.customW) return;
    var o = { w: els.customW.value, d: els.customD.value, h: els.customH.value };
    if (!o.w && !o.d && !o.h) { removeStore(CUSTOM_STORE_KEY); return; }
    writeStore(CUSTOM_STORE_KEY, JSON.stringify(o));
  }

  function selectCar(id, opts) {
    opts = opts || {};
    var car = carById(id);
    if (!car) return;
    var sameCar = state.carId === car.id;
    /* v3.30 — 다른 차량으로 바꾸면 앞 차에 맞춰 둔 자세(세우기·눕히기)·90° 회전을 자동(최적)으로 되돌린다.
       같은 차를 다시 고르거나 링크 복원(opts.keepPose)일 때는 보던 자세를 유지한다.
       보기 탭(state.view)과 같은 차 안의 시트 상태(state.seatModeId)는 건드리지 않는다. */
    var poseReset = !sameCar && !opts.keepPose && resetPoseToAuto();
    state.carId = car.id;
    state.trunkLabel = car.brand + " " + car.name;
    state.trunkSource = car;
    state.expanded = false;
    track("select_car", {
      car_id: car.id,
      car_name: car.brand + " " + car.name,
      method: opts.method || "select"
    });
    /* 같은 차종을 다시 고르면 보던 시트 상태를 유지, 다른 차종이면 기본(3열 폴딩)으로.
       딥링크·복원(opts.seat)은 유효한 시트 상태를 그대로 받아 옵니다. */
    var seat = null;
    if (seatModesOf(car).length) {
      if (opts.seat && seatModeById(car, opts.seat)) seat = seatModeById(car, opts.seat);
      else seat = sameCar ? (seatModeById(car, state.seatModeId) || defaultSeatMode(car)) : defaultSeatMode(car);
    }
    state.seatModeId = seat ? seat.id : null;
    state.trunk = trunkForSeatMode(car, seat);
    syncUrl();
    renderCarInfo(car);
    if (car.quality === "partial" && !hasDims(car)) {
      if (opts.auto) {
        /* 검색 중 자동 선택된 경우: 입력창을 뺏지 않고 안내만 갱신 */
        state.trunk = null;
        renderResults();
        return;
      }
      switchMode("custom");
      els.customW.value = car.w != null ? car.w : "";
      els.customD.value = car.d != null ? car.d : "";
      els.customH.value = car.h != null ? car.h : "";
      els.customOw.value = car.openingW != null ? car.openingW : "";
      els.customOh.value = car.openingH != null ? car.openingH : "";
      state.trunk = null;
      renderResults();
      els.customW.focus();
      showToast("이 차종은 일부 내부 치수가 확인되지 않아 직접 입력이 필요합니다.");
      return;
    }
    renderResults();
    if (opts.scroll !== false) scrollToResults();
    if (poseReset) notePoseReset("car");
  }

  function renderCarInfo(car) {
    if (!car) { els.carInfo.hidden = true; return; }
    var qualityPill = car.quality === "partial"
      ? '<span class="pill pill--warn">일부 치수 미확인</span>'
      : '<span class="pill pill--calm">실측 확인</span>';
    /* 세단은 입구 높이가 낮다는 사실이 판정에 직접 영향을 주므로 한 줄만 남깁니다 */
    var sedanNote = (String(car.segment).indexOf("세단") !== -1 && typeof car.openingH !== "number")
      ? '<p class="info__warn">세단은 개구부가 낮아 문으로 넣을 때 걸릴 수 있어요.</p>'
      : "";
    var modes = seatModesOf(car);
    var mode = modes.length ? (seatModeById(car, state.seatModeId) || defaultSeatMode(car)) : null;
    var dims = mode || car;
    /* 시트 상태를 바꿔 다시 그려도 펼쳐 둔 `상세`는 그대로 펼쳐 둡니다 */
    var openDetail = els.carInfo.querySelector(".info__more");
    var detailOpen = !!(openDetail && openDetail.open);

    els.carInfo.innerHTML =
      '<div class="info__title"><span>' + escapeHtml(car.brand + " " + car.name) + "</span>" + qualityPill + "</div>" +
      '<div class="info__dims">트렁크 <b>' + dimText(dims.w) + "</b> × <b>" + dimText(dims.d) + "</b> × <b>" +
        dimText(dims.h) + "</b> cm</div>" +
      seatModeHTML(car, mode) +
      sedanNote +
      '<div class="info__src"><span>출처: <a href="' + car.source.url + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(car.source.label) + "</a></span>" +
        carDetailHTML(car, mode, detailOpen) + "</div>";
    els.carInfo.hidden = false;
  }

  /**
   * 출처 옆 `상세 ▾` 토글 — 차량·시트 상태 실측 설명과 적재 용량을 접어 둡니다.
   * 기본 화면에서는 치수·시트 칩·출처 한 줄만 보이게 하고, 장황한 note 는 여기로 모읍니다.
   */
  function carDetailHTML(car, mode, open) {
    var rows = [];
    if (mode && mode.note) rows.push(escapeHtml(mode.note));
    if (car.note) rows.push(escapeHtml(car.note));
    if (car.volumeL) rows.push("공식 적재 용량 " + car.volumeL + "L");
    if (!rows.length) return "";
    return '<details class="info__more"' + (open ? " open" : "") + ">" +
      '<summary>상세 <span class="info__caret" aria-hidden="true">▾</span></summary>' +
      '<div class="info__morebody">' + rows.map(function (t) { return "<p>" + t + "</p>"; }).join("") + "</div>" +
      "</details>";
  }

  /**
   * 시트 상태 칩 — 3열·다인승 차량만. 누르면 트렁크 치수·판정·도면·공유 카드가 모두 그 상태로 갱신됩니다.
   * 활성 칩이 색으로 강조되므로 `기본` 꼬리표는 두지 않고, 깊이는 접근성 라벨에 담습니다.
   */
  function seatModeHTML(car, current) {
    var modes = seatModesOf(car);
    if (modes.length < 2) return "";
    var chips = modes.map(function (m) {
      var on = !!current && m.id === current.id;
      return '<button type="button" class="chip chip--seat' + (on ? " is-active" : "") + '"' +
        ' role="radio" aria-checked="' + (on ? "true" : "false") + '" data-seat-mode="' + escAttr(m.id) + '"' +
        ' aria-label="' + escAttr(m.label + ": 트렁크 깊이 " + fmtNum(m.d) + "cm") + '">' +
        escapeHtml(m.label) + "</button>";
    }).join("");
    return '<div class="seatmode">' +
      '<span class="seatmode__label" id="seatmode-label">시트 상태</span>' +
      '<div class="seatmode__chips" role="radiogroup" aria-labelledby="seatmode-label">' + chips + "</div>" +
      "</div>";
  }

  /** 시트 상태 전환 — 트렁크 치수부터 도면·판정·공유 카드까지 같은 상태로 다시 그립니다 */
  function setSeatMode(id) {
    var car = carById(state.carId);
    if (!car) return;
    var mode = seatModeById(car, id);
    if (!mode || state.seatModeId === mode.id) return;
    state.seatModeId = mode.id;
    state.trunk = trunkForSeatMode(car, mode);
    state.expanded = false;
    syncUrl();
    track("select_seat_mode", {
      car_id: car.id,
      seat_mode: mode.id,
      seat_mode_label: mode.label
    });
    renderCarInfo(car);
    renderResults();
  }

  function dimText(v) {
    return typeof v === "number" ? fmtNum(v) : "미확인";
  }

  /* ---------- v3.45.1 유모차 유형 가이드: 4칸 미니 수치표 · 제목+기간칩+문장 ---------- */

  /* 유형별 초보자 가이드 — 작은 기간 칩(period) + 자연스러운 문장 1줄(sentence) */
  var TYPE_GUIDE = {
    "디럭스": {
      period: "신생아~12개월",
      sentence: "주행감과 안정감이 가장 좋지만 크고 무거워요."
    },
    "절충형": {
      period: "신생아~36개월",
      sentence: "디럭스보다 가볍고 휴대용보다 안정적이라 첫 유모차로 무난해요."
    },
    "휴대용": {
      period: "6개월~48개월",
      sentence: "가볍고 작게 접혀 세단·경차나 여행용으로 좋아요."
    },
    "트라이크": {
      period: "12개월~5세",
      sentence: "걷기 시작하는 시기에 가벼운 동네 외출용으로 좋아요."
    },
    "쌍둥이": {
      period: "신생아~4세",
      sentence: "쌍둥이·연년생을 나란히 태우는 가로형이에요."
    }
  };

  /** 내 차 표시 이름 — '스포티지 (NQ5)' → '스포티지 NQ5' */
  function guideCarDisplayName(car) {
    if (!car) return "";
    return String(car.name || "").replace(/\s*\(/g, " ").replace(/\)/g, "").replace(/\s+/g, " ").trim();
  }

  /**
   * v3.45 — 유형별 '내 차 적재 가능' 개수(현재 차·시트·자세·회전 기준).
   * fit 상태(여유 roomy + 빠듯 tight) 합산. 세부 필터·검색어·유형 필터와 무관한 순수 적재 판정입니다.
   */
  function typeFitSummary(trunk, pose, rotated) {
    var total = {}, fit = {};
    TYPE_ORDER.forEach(function (t) { total[t] = 0; fit[t] = 0; });
    if (!hasDims(trunk)) return { total: total, fit: fit };
    var poseId = normalizePose(pose);
    var rot = !!rotated;
    DATA.strollers.forEach(function (s) {
      if (!total.hasOwnProperty(s.type)) return;
      total[s.type] += 1;
      var r = evaluateFit(trunk, s, { pose: poseId, rotated: rot });
      if (r && r.status === "fit") fit[s.type] += 1;
    });
    return { total: total, fit: fit };
  }

  /**
   * v3.45.1 — 유형 칩 아래 가이드 데이터.
   *  - 전체: `{차량명} 적재 가능` 헤더 + 4칸 미니 수치표(`디럭스 13/15` …), 내 차 미선택이면 안내 문구만
   *  - 유형 선택: 제목(`절충형`) + 기간 칩(`신생아~36개월`) + 자연스러운 문장 1줄 + 오른쪽 `18/18종 가능`
   */
  function typeGuideLines(trunk, type, carName, pose, rotated) {
    type = type || "전체";
    var hasTrunk = hasDims(trunk);
    var sum = typeFitSummary(trunk, pose, rotated);
    if (type !== "전체" && TYPE_GUIDE[type]) {
      var guide = TYPE_GUIDE[type];
      var fit = hasTrunk ? sum.fit[type] : null;
      var total = hasTrunk ? sum.total[type] : null;
      var name = hasTrunk ? (carName || "내 차") : "";
      return {
        mode: "type",
        type: type,
        title: type,
        period: guide.period,
        sentence: guide.sentence,
        fit: fit,
        total: total,
        count: hasTrunk ? fit + "/" + total + "종 가능" : "",
        carName: name,
        countAria: hasTrunk ? (name ? name + " 기준 " : "") + fit + "/" + total + "종 적재 가능" : "",
        header: "",
        main: "",
        sub: hasTrunk ? "" : "내 차를 고르면 적재 가능 수를 알려 드려요",
        cells: []
      };
    }
    if (!hasTrunk) {
      var msg = "내 차를 고르면 유형별 적재 가능 개수를 보여 드려요";
      return { mode: "none", header: msg, main: msg, sub: "", cells: [] };
    }
    var header = carName === "직접 입력"
      ? "직접 입력 트렁크 적재 가능"
      : (carName || "내 차") + " 적재 가능";
    var cells = TYPE_ORDER.map(function (t) {
      var f = sum.fit[t], tot = sum.total[t];
      return { type: t, fit: f, total: tot, text: f + "/" + tot, zero: f === 0 };
    });
    return { mode: "all", header: header, main: header, sub: "", cells: cells };
  }

  /* 상세 필터(무게·가격·기내캐리어) 중 기본값이 아닌 조건 개수 */
  function detailFilterCount() {
    var f = state.filters;
    var n = 0;
    if (typeof f.maxWeight === "number") n++;
    if (typeof f.maxPrice === "number") n++;
    if (f.carrierOnly && currentCargo()) n++;
    return n;
  }

  /** 적용 중인 세부 필터 요약 — '무게 ~9kg · 가격 ~100만 · 기내 캐리어' */
  function detailFilterSummary() {
    var f = state.filters;
    var parts = [];
    if (typeof f.maxWeight === "number") parts.push("무게 ~" + fmtNum(f.maxWeight) + "kg");
    if (typeof f.maxPrice === "number") parts.push("가격 ~" + fmtNum(f.maxPrice / 10000) + "만");
    if (f.carrierOnly && currentCargo()) {
      var c = currentCargo();
      parts.push(c.id === "carry20" ? "기내 캐리어" : c.short);
    }
    return parts.join(" · ");
  }

  /* v3.45 — 세부 필터 아코디언 라벨: 적용 중이면 '세부 필터 · N개 적용 중', 아니면 '세부 필터 (무게 · 가격 · 기내 캐리어)' */
  function updateFilterMore() {
    if (!els || !els.filterMore) return;
    var n = detailFilterCount();
    els.filterMore.classList.toggle("is-on", n > 0);
    if (els.filterMoreLabel) {
      els.filterMoreLabel.textContent = n > 0 ? "세부 필터 · " + n + "개 적용 중" : "세부 필터";
    }
    if (els.filterMoreMeta) els.filterMoreMeta.hidden = n > 0;
    var sum = els.filterMore.querySelector("summary");
    if (sum) {
      var detail = detailFilterSummary();
      sum.setAttribute("aria-label", "세부 필터(무게·가격·기내캐리어)" +
        (n > 0 ? " — " + n + "개 적용 중" + (detail ? ": " + detail : "") : " — 펼치기"));
    }
  }

  /** v3.45.1 — 유형 칩 바로 아래 가이드 박스: 전체=4칸 미니 수치표 · 유형 선택=제목+기간 칩+문장 1줄 */
  function renderTypeGuide() {
    if (!els || !els.typeGuide) return;
    var car = state.carId ? carById(state.carId) : null;
    var hasTrunk = !!state.trunk && hasDims(state.trunk);
    var carName = car ? guideCarDisplayName(car) : (hasTrunk ? "직접 입력" : "");
    /* v3.62 — 유형별 적재 가능 개수도 상단 요약·알약 필터와 같은 자동(최적) 기준으로 고정 */
    var g = typeGuideLines(state.trunk, state.filters.type, carName, "auto", false);
    var isAll = g.mode === "all";
    var isType = g.mode === "type";
    if (els.typeGuideMain) {
      els.typeGuideMain.textContent = g.header || "";
      els.typeGuideMain.hidden = !g.header;
    }
    if (els.typeGuideGrid) {
      els.typeGuideGrid.hidden = !(isAll && g.cells && g.cells.length);
      if (isAll && g.cells && g.cells.length) {
        els.typeGuideGrid.innerHTML = g.cells.map(function (c) {
          return '<div class="tgcell' + (c.zero ? " is-zero" : "") + '" data-type="' + escAttr(c.type) + '">' +
            '<span class="tgcell__label">' + escapeHtml(c.type) + '</span>' +
            '<b class="tgcell__num">' + escapeHtml(c.text) + '</b></div>';
        }).join("");
      }
    }
    if (els.typeGuideType) {
      els.typeGuideType.hidden = !isType;
      if (isType) {
        if (els.typeGuideTitle) els.typeGuideTitle.textContent = g.title || "";
        if (els.typeGuidePeriod) els.typeGuidePeriod.textContent = g.period || "";
        if (els.typeGuideCar) {
          els.typeGuideCar.textContent = g.carName || "";
          els.typeGuideCar.hidden = !g.carName;
        }
        if (els.typeGuideCountNum) els.typeGuideCountNum.textContent = g.count || "";
        if (els.typeGuideCount) {
          els.typeGuideCount.hidden = !g.count;
          els.typeGuideCount.setAttribute("aria-label", g.countAria || "");
          els.typeGuideCount.setAttribute("title", g.countAria || "");
        }
        if (els.typeGuideSentence) els.typeGuideSentence.textContent = g.sentence || "";
      }
    }
    if (els.typeGuideSub) {
      els.typeGuideSub.textContent = g.sub || "";
      els.typeGuideSub.hidden = !g.sub;
    }
    els.typeGuide.hidden = !g.header && !isType && !g.sub;
  }

  function renderFilterChips() {
    var typeDefs = ["전체"].concat(TYPE_ORDER);
    els.filterType.innerHTML = typeDefs.map(function (t) {
      var icon = t === "전체" ? "" : '<span class="chip__ico">' + typeIcon(t) + "</span>";
      return '<button type="button" class="chip chip--type' + (t === state.filters.type ? " is-active" : "") +
        '" data-type="' + t + '">' + icon + t + "</button>";
    }).join("");

    var weightDefs = [
      { label: "전체", v: null },
      { label: "~7kg", v: 7 },
      { label: "~9kg", v: 9 },
      { label: "~12kg", v: 12 }
    ];
    els.filterWeight.innerHTML = weightDefs.map(function (d) {
      return '<button type="button" class="chip' + (d.v === state.filters.maxWeight ? " is-active" : "") +
        '" data-weight="' + (d.v === null ? "" : d.v) + '">' + d.label + "</button>";
    }).join("");

    var priceDefs = [
      { label: "전체", v: null },
      { label: "~50만", v: 500000 },
      { label: "~100만", v: 1000000 },
      { label: "~200만", v: 2000000 }
    ];
    els.filterPrice.innerHTML = priceDefs.map(function (d) {
      return '<button type="button" class="chip' + (d.v === state.filters.maxPrice ? " is-active" : "") +
        '" data-price="' + (d.v === null ? "" : d.v) + '">' + d.label + "</button>";
    }).join("");

    if (els.filterSort) els.filterSort.value = normalizeSort(state.sort);
    if (els.filterCarrier) {
      var cargoListF = currentCargoList();
      var cargoTotalF = cargoListTotal(cargoListF);
      var cargo = cargoListF.length ? cargoById(cargoListF[0].id) : null;
      var filterRow = els.filterCarrier.closest ? els.filterCarrier.closest(".filter") : null;
      if (!cargoTotalF || !cargo) {
        els.filterCarrier.innerHTML = "";
        if (filterRow) filterRow.hidden = true;
      } else {
        if (filterRow) filterRow.hidden = false;
        var filterLabel = cargoTotalF > 1
          ? "추가 짐 " + cargoTotalF + "개까지 되는 모델만"
          : (cargo.id === "carry20" ? "기내 캐리어까지 되는 모델만" : escapeHtml(cargo.short) + "까지 되는 모델만");
        els.filterCarrier.innerHTML = '<button type="button" class="chip chip--toggle' +
          (state.filters.carrierOnly ? " is-active" : "") + '" data-carrier="1" aria-pressed="' +
          (state.filters.carrierOnly ? "true" : "false") + '">' +
          '<span class="chip__ico">' + cargoIcon(cargo) + "</span>" + filterLabel + "</button>";
      }
    }
    if (els.filterHint) {
      els.filterHint.textContent = "";
    }
    updateFilterMore();
    updateFilterFoot();
  }

  function verdictMeta(rating) {
    if (rating === "roomy") return { cls: "roomy", text: "여유 적재" };
    if (rating === "tight") return { cls: "tight", text: "빠듯함", note: TIGHT_NOTE };
    return { cls: "no", text: "적재 불가" };
  }

  /* ---------- 요약 패널 ---------- */

  /* ---------- 상단 판정 요약(한 줄) ---------- */

  var REPORT_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdXBH7cQmHCEjAA4JI7cijGn5XPDVZGAC9mFWQ9zf46iWLW5A/viewform";

  /** 유형·무게·가격·추가 짐·검색 중 켜진 조건 개수 */
  function filterActiveCount() {
    var f = state.filters;
    var n = 0;
    if (f.type && f.type !== "전체") n++;
    if (typeof f.maxWeight === "number") n++;
    if (typeof f.maxPrice === "number") n++;
    if (f.carrierOnly && currentCargo()) n++;
    if (state.query) n++;
    return n;
  }

  /** 컨트롤 바의 유모차 버튼 글씨 — 전체 / 휴대용 / 휴대용 +1 / 조건 2개 */
  function filterSummaryText() {
    var f = state.filters;
    var main = [];
    if (f.type && f.type !== "전체") main.push(f.type);
    if (state.query) main.push("‘" + state.query + "’");
    var total = filterActiveCount();
    if (!main.length) return total ? "조건 " + total + "개" : "전체";
    var extra = total - main.length;
    return main[0] + (extra > 0 ? " +" + extra : "");
  }

  /** 필터 결과로 남는 유모차 수 — 차종을 고르기 전에는 필터 매칭 수 */
  function filterResultCount() {
    var res = state.results;
    if (state.trunk && res) {
      return res.roomy.length + res.tight.length + res.no.length + res.unknown.length;
    }
    var f = Object.assign({}, state.filters, { query: state.query });
    return DATA.strollers.filter(function (s) { return matchesFilters(s, f); }).length;
  }

  /** 유모차 필터 시트 하단의 `N종 결과 보기` 버튼 + 유형 가이드 갱신 */
  function updateFilterFoot() {
    if (els.applyFilter) {
      var n = filterResultCount();
      els.applyFilter.textContent = n + "종 결과 보기";
    }
    renderTypeGuide();
  }

  /* v3.58 — 상단 여유·빠듯·불가 알약(pill) 토글 필터 */
  var VERDICT_FILTER_KEYS = ["roomy", "tight", "no"];

  function verdictFilterLabel(key) {
    return key === "roomy" ? "여유" : key === "tight" ? "빠듯" : key === "no" ? "불가" : "";
  }

  /** 필터로 모아 볼 때의 묶음 제목 — 기본 화면 묶음 제목과 같은 말을 쓴다 */
  function verdictBlockTitle(key) {
    return key === "roomy" ? "여유 있게 적재" : key === "tight" ? "빠듯하게 적재" : "적재 불가";
  }

  /** 알약 필터 토글 — 같은 알약을 다시 누르면 해제(전체 보기), 0건 알약은 무시 */
  function toggleVerdictFilter(key) {
    if (VERDICT_FILTER_KEYS.indexOf(key) === -1) return;
    var res = state.results;
    if (!res || !res[key] || !res[key].length) return;
    var next = state.verdictFilter === key ? null : key;
    state.verdictFilter = next;
    track("filter_verdict", {
      verdict: next || "all",
      count: next ? res[key].length : 0,
      car_id: state.carId || "custom"
    });
    renderResults();
  }

  /**
   * 판정 요약 한 줄 — 클릭 가능한 알약 토글 `여유 48` `빠듯 1` `불가 2` + `상세·제보`.
   * 공정위 고지(disclosureHTML)와 베스트 매치 카드가 이 줄 바로 아래에 이어집니다.
   */
  function summaryHTML(res) {
    var sumList = currentCargoList();
    var sumTotal = cargoListTotal(sumList);
    var cargo = sumTotal === 1 ? cargoById(sumList[0].id) : null;
    var extra = [];
    if (res.filteredOut) extra.push("필터 제외 " + res.filteredOut);
    if (res.carrierBlocked) extra.push((sumTotal > 1 ? "추가 짐" : (cargo ? cargo.short : "추가 짐")) + " 제외 " + res.carrierBlocked);
    var aria = "여유 적재 " + res.roomy.length + "종 · 빠듯함 " + res.tight.length +
      "종 · 적재 불가 " + res.no.length + "종";
    var vf = state.verdictFilter;
    var pills = VERDICT_FILTER_KEYS.map(function (key) {
      var n = res[key].length;
      var on = vf === key;
      var label = verdictFilterLabel(key);
      return '<button type="button" class="vpill vpill--' + key + (on ? " is-on" : "") + '"' +
        ' data-verdict="' + key + '" aria-pressed="' + (on ? "true" : "false") + '"' +
        (n === 0 ? " disabled" : "") +
        ' aria-label="' + escAttr(label + " " + n + "종" +
          (n === 0 ? " · 없음" : (on ? " · 누르면 전체 보기" : " · 이 항목만 보기"))) + '">' +
        label + ' <b>' + n + "</b></button>";
    }).join("");
    return '<section class="vline" id="summaryBar">' +
      '<div class="vline__counts" role="group" aria-label="' + escAttr(aria) + '">' +
        pills +
        (extra.length ? '<span class="vitem vitem--muted">' + escapeHtml(extra.join(" · ")) + "</span>" : "") +
      "</div>" +
      '<div class="vline__links">' +
        '<button type="button" class="vline__link" id="verdict-detail" aria-controls="method">상세</button>' +
        '<span class="vline__dot" aria-hidden="true">·</span>' +
        '<a class="vline__link" href="' + REPORT_URL + '" target="_blank" rel="noopener noreferrer">제보</a>' +
      "</div>" +
      "</section>";
  }

  /* ---------- 상단 컨트롤 바 · 바텀시트 ---------- */

  /** 트렁크 치수 한 줄 (예: `103 × 100 × 78`) */
  function trunkDimsText(t) {
    if (!t || !hasDims(t)) return "";
    return fmtNum(t.w) + " × " + fmtNum(t.d) + " × " + fmtNum(t.h);
  }

  /** 컨트롤 바 세 버튼의 값·배지·시트 상태 칩을 지금 상태로 맞춘다 */
  function renderCtrlBar() {
    if (!els.ctrlCarValue) return;
    var car = state.carId ? carById(state.carId) : null;
    var trunk = state.trunk;
    var dims = trunkDimsText(trunk);
    var seat = trunk && trunk.seatMode && trunk.seatMode.label ? trunk.seatMode.label : "";
    var set = !!(car || (trunk && hasDims(trunk)));

    els.ctrlCar.classList.toggle("is-set", set);
    if (car) {
      els.ctrlCarValue.textContent = car.name;
      els.ctrlCarDims.textContent = [dims, seat].filter(Boolean).join(" · ");
      els.ctrlCarAction.textContent = "변경 ▾";
    } else if (trunk && hasDims(trunk)) {
      els.ctrlCarValue.textContent = "직접 입력";
      els.ctrlCarDims.textContent = [dims, typeof trunk.openingH === "number" ? "입구 " + fmtNum(trunk.openingH) + "cm" : ""]
        .filter(Boolean).join(" · ");
      els.ctrlCarAction.textContent = "변경 ▾";
    } else {
      els.ctrlCarValue.textContent = state.carId ? "치수 직접 입력" : "차종을 선택하세요";
      els.ctrlCarDims.textContent = state.carId ? "일부 내부 치수가 확인되지 않았어요" : "내 차 트렁크 실측";
      els.ctrlCarAction.textContent = "선택 ▾";
    }
    els.ctrlCar.setAttribute("aria-label", "내 차: " + els.ctrlCarValue.textContent +
      (els.ctrlCarDims.textContent ? " " + els.ctrlCarDims.textContent : "") + " — 눌러서 바꾸기");

    var n = filterActiveCount();
    els.ctrlFilterValue.textContent = filterSummaryText();
    if (els.ctrlFilterCount) {
      els.ctrlFilterCount.textContent = String(n);
      els.ctrlFilterCount.hidden = n === 0;
    }
    els.ctrlFilter.setAttribute("aria-label", "유모차 필터: " + filterSummaryText() +
      (n ? " — " + n + "개 조건 적용 중" : "") + " — 눌러서 바꾸기");

    var cl = currentCargoList();
    els.ctrlCargoValue.textContent = cargoCtrlSummary(cl);
    var clAria = cl.length
      ? cargoListLabel(cl, " + ") + " (" + cargoListTotal(cl) + "/" + MAX_CARGO_TOTAL + "개)"
      : "유모차만";
    els.ctrlCargo.setAttribute("aria-label", "추가 짐: " + clAria + " — 눌러서 바꾸기");

    if (els.seatQuick) {
      var modes = car ? seatModesOf(car) : [];
      els.seatQuick.innerHTML = (car && modes.length > 1)
        ? seatModeHTML(car, seatModeById(car, state.seatModeId) || defaultSeatMode(car))
        : "";
    }
  }

  /** 추가 짐 시트의 선택 목록 — 이름 + 치수 + 수량 스테퍼(− 수량 +) (v3.31) */
  function renderCargoChips() {
    var list = currentCargoList();
    var total = cargoListTotal(list);
    var byId = {};
    list.forEach(function (e) { byId[e.id] = e.qty; });
    if (els.cargoChips) {
      els.cargoChips.innerHTML = CARGO_PRESETS.map(function (p) {
        var isNone = p.id === "none";
        var qty = isNone ? (total === 0 ? 1 : 0) : (byId[p.id] || 0);
        var on = isNone ? total === 0 : qty > 0;
        var main = '<button type="button" class="cargo-chip' + (on ? " is-active" : "") + '" role="radio" aria-checked="' +
          (on ? "true" : "false") + '" data-cargo-id="' + p.id + '" aria-label="' +
          escAttr(p.label + (p.spec ? " · " + p.spec : "") + (isNone ? "" : " · " + qty + "개")) + '">' +
          '<span class="cargo-chip__ico" aria-hidden="true">' + cargoIcon(p.id === "none" ? null : p) + "</span>" +
          '<span class="cargo-chip__name">' + escapeHtml(p.name) + "</span>" +
          '<span class="cargo-chip__spec">' + escapeHtml(p.spec || "추가 짐 없이") + "</span>" +
          '<span class="cargo-chip__check" aria-hidden="true">✓</span>' +
          "</button>";
        if (isNone) return '<div class="cargo-row cargo-row--none" data-cargo-row="none">' + main + "</div>";
        var canDec = qty > 0;
        var canInc = total < MAX_CARGO_TOTAL;
        var step = '<div class="cargo-step" role="group" aria-label="' + escAttr(p.name + " 수량") + '">' +
          '<button type="button" class="cargo-step__btn cargo-step__btn--minus" data-cargo-step="-1" data-cargo-id="' + p.id +
          '" aria-label="' + escAttr(p.name + " 수량 줄이기") + '"' + (canDec ? "" : " disabled") + ">−</button>" +
          '<span class="cargo-step__qty" data-cargo-qty="' + p.id + '" aria-live="polite">' + qty + "</span>" +
          '<button type="button" class="cargo-step__btn cargo-step__btn--plus" data-cargo-step="1" data-cargo-id="' + p.id +
          '" aria-label="' + escAttr(p.name + (canInc ? " 수량 늘리기" : " 최대 4개 — 수량 늘리기 불가")) + '"' +
          (canInc ? "" : ' disabled aria-disabled="true"') + ">+</button>" +
          "</div>";
        return '<div class="cargo-row' + (on ? " is-on" : "") + '" data-cargo-row="' + p.id + '">' + main + step + "</div>";
      }).join("");
    }
    if (els.cargoTotal) {
      els.cargoTotal.textContent = total + "/" + MAX_CARGO_TOTAL + "개 선택됨" +
        (total >= MAX_CARGO_TOTAL ? " · 최대 4개" : "");
      els.cargoTotal.setAttribute("data-total", String(total));
    }
    if (els.cargoReset) {
      els.cargoReset.disabled = total === 0;
      els.cargoReset.setAttribute("aria-disabled", total === 0 ? "true" : "false");
    }
    if (els.cargoBox) {
      els.cargoBox.setAttribute("data-cargo-id", state.cargoId);
      els.cargoBox.classList.toggle("is-on", list.length > 0);
    }
    if (els.cargoBoxIcon) els.cargoBoxIcon.innerHTML = cargoIcon(list.length ? cargoById(list[0].id) : cargoById("none"));
  }

  var sheetName = null;
  var sheetReturnFocus = null;
  var SHEET_TRIGGER = { car: "ctrlCar", filter: "ctrlFilter", cargo: "ctrlCargo" };

  /** 컨트롤 바 버튼의 aria-expanded 를 시트 상태와 맞춘다 */
  function setSheetExpanded(name, open) {
    var key = SHEET_TRIGGER[name];
    var btn = key ? els[key] : null;
    if (btn && btn.setAttribute) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  /** 바텀시트를 연다 (열기 전 포커스는 닫을 때 돌려준다) */
  function openSheet(name) {
    var el = $("sheet-" + name);
    if (!el || sheetName === name) return;
    if (sheetName) closeSheet({ restoreFocus: false });
    sheetReturnFocus = (typeof document !== "undefined" && document.activeElement) || null;
    el.hidden = false;
    sheetName = name;
    setSheetExpanded(name, true);
    if (typeof document !== "undefined" && document.body) document.body.classList.add("sheet-open");
    if (name === "car") {
      if (els.carSearch) els.carSearch.value = "";
      setActive(els.brandChips, els.brandChips.querySelector(".chip"));
      renderCarOptions({ initial: true });
      els.carSelect.value = state.carId || "";
      renderCarInfo(state.carId ? carById(state.carId) : null);
      setModeUI(state.mode);
    } else if (name === "filter") {
      renderFilterChips();
      renderSearchHint();
      renderStrollerList();
      updateFilterFoot();
      /* v3.45 — 세부 필터는 기본 접힘. 하나라도 적용 중이면 숨겨진 필터 때문에 목록이 줄어든 걸로 안 보이게 펼쳐 둔다 */
      if (els.filterMore) els.filterMore.open = detailFilterCount() > 0;
    } else if (name === "cargo") {
      renderCargoChips();
    }
    var panel = el.querySelector(".sheet__panel");
    if (panel && typeof panel.focus === "function") {
      panel.setAttribute("tabindex", "-1");
      try { panel.focus({ preventScroll: true }); } catch (e) { try { panel.focus(); } catch (e2) { /* 무시 */ } }
    }
  }

  function closeSheet(opts) {
    opts = opts || {};
    if (!sheetName) return;
    var el = $("sheet-" + sheetName);
    if (el) el.hidden = true;
    setSheetExpanded(sheetName, false);
    sheetName = null;
    if (typeof document !== "undefined" && document.body) document.body.classList.remove("sheet-open");
    var back = sheetReturnFocus;
    sheetReturnFocus = null;
    if (opts.restoreFocus !== false && back && typeof back.focus === "function") {
      try { back.focus({ preventScroll: true }); } catch (e) { try { back.focus(); } catch (e2) { /* 무시 */ } }
    }
  }

  function sheetIsOpen() { return !!sheetName; }

  /** 필터 시트의 `N종 결과 보기` — 결과가 보이도록 닫고 스크롤 */
  function applyFilterSheet() {
    closeSheet();
    scrollToResults();
  }

  function resetFilters() {
    state.sort = "clearance";
    state.filters = { type: "전체", maxWeight: null, maxPrice: null, carrierOnly: false };
    state.query = "";
    state.expanded = false;
    /* v3.25 — 필터를 초기화해 다른 유모차 무리로 가므로 자세도 자동(최적)·회전 해제로 */
    resetPoseToAuto();
    if (els.strollerSearch) els.strollerSearch.value = "";
    renderFilterChips();
    if (els.filterMore) els.filterMore.open = false;
    renderSearchHint();
    renderStrollerList();
    updateFilterFoot();
    syncUrl();
    renderResults();
    showToast("필터를 초기화했습니다.");
  }

  /** 첫 화면(차종 선택 전)의 짧은 안내 — 큰 히어로 대신 한 카드 */
  function startHTML() {
    var partial = !!state.carId;
    return '<section class="startcard" id="startcard">' +
      '<p class="startcard__kicker">내 차 트렁크 · 유모차 ' + DATA.meta.strollerCount + "종</p>" +
      '<h2 class="startcard__title">' +
        (partial ? "이 차종은 일부 내부 치수가 확인되지 않았어요" : "내 차를 고르면 트렁크 도면에<br />유모차를 바로 그려 드려요") +
      "</h2>" +
      '<button type="button" class="btn btn--primary" id="start-car-btn">' +
        (partial ? "치수 직접 입력하기" : "내 차 선택하기") + "</button>" +
      '<p class="startcard__hint">6방향으로 돌려 계산 · 20·24·28인치 캐리어까지 동시 적재 판정</p>' +
      "</section>";
  }

  /**
   * v3.31 — 다중 추가 짐 목록 적용: 판정·도면·필터·URL·GA4(select_cargo + toggle_carrier)를 한 번에.
   * v3.30 규칙 유지 — 추가 짐이 바뀌면 자세(자동)·90° 회전(해제)을 초기화한다.
   */
  function applyCargoList(nextList, opts) {
    opts = opts || {};
    var norm = normalizeCargoList(nextList);
    if (sameCargoList(currentCargoList(), norm)) return false;
    setStateCargoList(norm);
    var poseReset = resetPoseToAuto();
    var cargoOn = norm.length > 0;
    if (!cargoOn) state.filters.carrierOnly = false;
    syncUrl();
    var total = cargoListTotal(norm);
    var label = cargoOn ? cargoListLabel(norm, " + ") : "유모차만";
    var cid = state.cargoId;
    track("select_cargo", {
      cargo_id: cid,
      cargo_name: label,
      cargo_count: total,
      car_id: state.carId || "custom"
    });
    track("toggle_carrier", { enabled: cargoOn, cargo_id: cid, car_id: state.carId || "custom" });
    renderFilterChips();
    renderCargoChips();
    renderResults();
    if (!opts.silent) {
      if (poseReset) notePoseReset("cargo");
      else {
        var dispLabel = (norm.length === 1 && norm[0].qty === 1) ? cargoById(norm[0].id).label : label;
        showToast(cargoOn ? dispLabel + " 동시 적재로 다시 판정합니다." : "유모차만 적재로 판정합니다.");
      }
    }
    return true;
  }

  /** 추가 짐 프리셋 하나 선택(기존 단일 선택 UI 호환) — 유모차만이면 [] */
  function setCargo(id, opts) {
    opts = opts || {};
    var cargoSel = cargoById(id);
    if (!cargoSel) return false;
    if (cargoSel.id === "none") {
      if (!currentCargoList().length) return false;
      return applyCargoList([], opts);
    }
    return applyCargoList([{ id: cargoSel.id, qty: 1 }], opts);
  }

  /** 수량 스테퍼(+ / −) — 총합 MAX_CARGO_TOTAL(4)개 상한 */
  function stepCargo(id, delta) {
    var box = cargoById(id);
    if (!box || box.id === "none") return false;
    var list = currentCargoList().map(function (e) { return { id: e.id, qty: e.qty }; });
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === box.id) idx = i;
    var total = cargoListTotal(list);
    if (delta > 0) {
      if (total >= MAX_CARGO_TOTAL) {
        showToast("추가 짐은 최대 " + MAX_CARGO_TOTAL + "개까지 담을 수 있어요.");
        return false;
      }
      if (idx >= 0) list[idx].qty += 1;
      else list.push({ id: box.id, qty: 1 });
    } else {
      if (idx < 0) return false;
      list[idx].qty -= 1;
      if (list[idx].qty <= 0) list.splice(idx, 1);
    }
    return applyCargoList(list, { source: "step" });
  }

  /* ---------- 광고 고지 (첫 쿠팡 링크 바로 위) ---------- */

  /** v3.62 — 카드(유모차 ID)별 자세 상태 조회. 없으면 자동(최적)·회전 없음 */
  function cardPoseOf(strollerId) {
    var cp = state.cardPose && state.cardPose[strollerId];
    if (!cp) return { stance: "auto", rotated: false };
    return { stance: normalizePose(cp.stance), rotated: !!cp.rotated };
  }

  /** v3.62 — 카드 자세 저장. 기본값(자동·회전 없음)은 항목을 지워 상태를 단순하게 유지 */
  function setCardPose(strollerId, stance, rotated) {
    if (!strollerId) return;
    if (!state.cardPose) state.cardPose = {};
    var cp = { stance: normalizePose(stance), rotated: !!rotated };
    if (cp.stance === "auto" && !cp.rotated) delete state.cardPose[strollerId];
    else state.cardPose[strollerId] = cp;
  }

  /**
   * v3.62 — 자동 기준 행에 그 카드의 자세(눕히기·세우기·90° 회전)를 적용한 표시용 행.
   * 카드의 도면·여유 수치·배지·개구부 경고 박스·추가 짐 판정만 이 행으로 바뀌고,
   * 상단 여유/빠듯/불가 집계와 알약 필터 목록은 자동(최적) 기준 결과(state.results)를 그대로 쓴다.
   */
  function applyCardPoseToRow(row, trunk, cp) {
    if (!row || !row.stroller || !trunk) return row;
    var poseState = cp || cardPoseOf(row.stroller.id);
    if (poseState.stance === "auto" && !poseState.rotated) return row;
    var s = row.stroller;
    var fit = poseState.stance === "auto" && poseState.rotated
      ? rotateFit(row.fit, trunk, s)
      : evaluateFit(trunk, s, { pose: poseState.stance, rotated: poseState.rotated });
    var cargoList = row.cargoList || [];
    var cargo = row.cargo;
    var cargoEmpty = evaluateCargos(trunk, null, [], 0);
    var carrier = cargo ? evaluateCarrier(trunk, fit.perm, cargo) : evaluateCarrier(trunk, null, cargoById("none"));
    var cargos = cargoList.length
      ? evaluateCargos(trunk, fit.perm, cargoList, fitMargin(s, fit) / 2)
      : cargoEmpty;
    return Object.assign({}, row, {
      fit: fit,
      carrier: carrier,
      cargos: cargos,
      carrierAlt: cargo && carrier.status === "no" ? carrierFitsOtherOrientation(trunk, s, fit.perm, cargo) : false
    });
  }

  /** v3.62 — 나란히 비교도 카드별 자세를 각 유모차에 적용해 자동 기준 행을 변환한다 */
  function buildCompareRowsWithCardPose(ids, trunk, cargoList) {
    return buildCompareRows(ids, trunk, cargoList, "auto", false).map(function (r) {
      var cp = cardPoseOf(r.stroller.id);
      return (cp.stance !== "auto" || cp.rotated) ? applyCardPoseToRow(r, trunk, cp) : r;
    });
  }

  /**
   * v3.62 — 유모차 자세 전환은 **누른 카드(유모차 ID) 하나만** 바꾼다.
   * 상단 요약·알약 필터는 자동(최적) 기준으로 고정이므로 보고 있던 카드가 필터에서 사라지지 않는다.
   * state.pose·state.rotated 는 공유 URL에 남길 마지막 카드 자세로만 동기화한다.
   */
  function setPose(id, strollerId) {
    var next = normalizePose(id);
    var sid = strollerId || state.lastTouchedId;
    if (!sid) return false;
    var cp = cardPoseOf(sid);
    if (next === cp.stance) return false;
    setCardPose(sid, next, cp.rotated);
    state.pose = next;
    state.rotated = cp.rotated;
    state.expanded = false;
    syncUrl();
    track("select_pose", {
      pose: next,
      pose_label: poseLabel(next),
      car_id: state.carId || "custom",
      stroller_id: sid
    });
    renderResults({ pin: true });
    showToast(next === "auto"
      ? "이 유모차를 자동(최적)으로 다시 판정합니다."
      : "이 유모차를 " + poseLabel(next) + " 자세로 다시 판정합니다.");
    return true;
  }

  /**
   * v3.62 — 90° 회전 토글은 누른 카드 하나만 바꾼다.
   * 그 카드의 판정·도면(위·뒤)·추가 짐 배치·공유 카드가 회전한 방향으로 다시 계산된다.
   */
  function setRotated(on, strollerId) {
    var sid = strollerId || state.lastTouchedId;
    if (!sid) return false;
    var cp = cardPoseOf(sid);
    var next = !!on;
    if (next === cp.rotated) return false;
    setCardPose(sid, cp.stance, next);
    state.pose = cp.stance;
    state.rotated = next;
    state.expanded = false;
    syncUrl();
    track("rotate_stroller", { rotated: next ? 1 : 0, car_id: state.carId || "custom", stroller_id: sid });
    renderResults({ pin: true });
    showToast(next ? "이 유모차를 90° 돌려 다시 판정합니다." : "이 유모차의 90° 회전을 풀고 원래 방향으로 판정합니다.");
    return true;
  }

  function toggleRotated(strollerId) {
    var sid = strollerId || state.lastTouchedId;
    var cp = cardPoseOf(sid);
    return setRotated(!cp.rotated, sid);
  }

  /**
   * v3.25 — 유모차를 바꾸면(검색어 변경 · 목록에서 고르기 · 유형/무게/가격/추가 필터 · 필터 초기화)
   * 자세를 `자동(최적)`으로, 90° 회전을 풀어 놓는다. 처음 보는 유모차라면 가장 유리한 배치부터 보는 게 맞고,
   * 앞 유모차에 맞춰 둔 세우기·회전이 다음 유모차에 그대로 남으면 헷갈리기 때문입니다.
   * v3.30 — 차량(selectCar · 직접 입력)과 추가 짐(setCargo)을 바꿀 때도 같은 초기화를 한다.
   * (카니발에서 고른 `세우기`가 아반떼 세단에 남아 전 모델이 `적재 불가`로 보이던 문제)
   * v3.62 — 카드별 자세(state.cardPose)가 생겨 초기화도 모든 카드 자세를 함께 비운다.
   * 같은 차 안의 시트 상태(state.seatModeId)와 보기 탭(state.view)만 바꿀 때는 부르지 않는다(자세 유지).
   * @returns {boolean} 실제로 자세·회전을 되돌렸는지
   */
  function resetPoseToAuto() {
    var changed = normalizePose(state.pose) !== "auto" || !!state.rotated;
    if (state.cardPose) {
      Object.keys(state.cardPose).forEach(function (id) {
        var cp = state.cardPose[id];
        if (cp && (normalizePose(cp.stance) !== "auto" || !!cp.rotated)) changed = true;
      });
    }
    state.pose = "auto";
    state.rotated = false;
    state.cardPose = {};
    state.urlPosePending = null;
    return changed;
  }

  function disclosureHTML() {
    return '<p class="disclosure" id="disclosure">' +
      '<span class="disclosure__tag">[광고]</span> ' +
      '쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다.</p>';
  }

  /* ---------- v3.50 — 쿠팡 파트너스 X-MAS 홀리데이 특가 프로모션 미니 카드 (B안 · 가로형) ----------
   * 대가성 문구 바로 아래에만 놓는다(플로팅·커버 금지 — 유모차 선택 흐름을 가리지 않음).
   * 만료 시각(2026-12-25 23:59:59 KST)이 지나면 promoXmasActive() 가 false 를 돌려 숨긴다. */
  var PROMO_XMAS = {
    id: "xmas-2026",
    href: "https://link.coupang.com/a/jA4ixvB1oW",
    /* v3.63 — 쿠팡 리포트에서 이 배너 클릭을 따로 집계하도록 subId 부착 */
    subId: "trunkfit-xmas",
    img: "assets/promo-xmas-2026.webp",
    title: "출산/유아동 X-MAS 홀리데이 특가",
    sub: "최대 50% OFF · ~12/25",
    note: "쿠팡 기획전 · 제휴 링크",
    cta: "보기",
    expiresAt: "2026-12-25T23:59:59+09:00"
  };
  var PROMO_XMAS_EXPIRES_MS = Date.parse(PROMO_XMAS.expiresAt);

  /** 프로모션 카드 노출 여부 — 만료 시각 이후에는 false (자동 숨김) */
  function promoXmasActive(now) {
    var t = typeof now === "number" ? now : Date.now();
    return t <= PROMO_XMAS_EXPIRES_MS;
  }

  /** v3.50 — B안 가로형 미니 카드: 왼쪽 64×64 썸네일 · 가운데 제목/보조문구 · 오른쪽 '보기 ›' */
  function promoBannerHTML(now) {
    if (!promoXmasActive(now)) return "";
    return '<a class="promo-card" id="promo-xmas" href="' + coupangWithSubId(PROMO_XMAS.href, PROMO_XMAS.subId) + '"' +
      ' target="_blank" rel="noopener noreferrer sponsored"' +
      ' data-promo="' + PROMO_XMAS.id + '"' +
      ' aria-label="' + PROMO_XMAS.title + ' — ' + PROMO_XMAS.sub + ', 쿠팡에서 보기 (새 창)">' +
      '<img class="promo-card__thumb" src="' + PROMO_XMAS.img + '" alt="" width="64" height="64" loading="lazy" />' +
      '<span class="promo-card__body">' +
        '<strong class="promo-card__title">' + PROMO_XMAS.title + '</strong>' +
        '<span class="promo-card__sub">' + PROMO_XMAS.sub + '</span>' +
        '<span class="promo-card__note">' + PROMO_XMAS.note + '</span>' +
      '</span>' +
      '<span class="promo-card__cta" aria-hidden="true">' + PROMO_XMAS.cta + ' ›</span>' +
      '</a>';
  }

  /** 만료 시각이 오면 화면을 다시 그려 카드를 자동으로 숨긴다 (setTimeout 한도 이내일 때만) */
  function schedulePromoExpiry(now) {
    if (typeof setTimeout !== "function") return;
    var t = typeof now === "number" ? now : Date.now();
    var left = PROMO_XMAS_EXPIRES_MS - t;
    if (left <= 0 || left > 2147483647) return;
    setTimeout(function () {
      if (!promoXmasActive()) renderResults();
    }, left + 50);
  }

  /* ---------- 카드 ---------- */

  /* ---------- v3.61 — 세단 적재 턱 단차(sillStep) 안내 ----------
   * 턱 단차는 안내 문구에만 쓰고, 여유/빠듯/불가 판정과 개구부 통과 경고 로직은 v3.60 그대로 둡니다. */
  function trunkSillStep(trunk) {
    if (!trunk || typeof trunk.sillStep !== "number" || !(trunk.sillStep > 0)) return null;
    if (typeof trunk.openingH !== "number") return null;
    return trunk.sillStep;
  }

  /** 턱 위 순수 구멍 높이 = 개구부 높이(바닥 기준) − 적재 턱 단차 */
  function sillClearHeight(trunk) {
    var s = trunkSillStep(trunk);
    return s == null ? null : round1(trunk.openingH - s);
  }

  function openingWarnHTML(fit, trunk) {
    if (!fit.openingWarning || !fit.opening) return "";
    var sill = trunkSillStep(trunk);
    return '<div class="warnbox">' +
      '<span class="warnbox__ico" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
        '<path d="M5 19V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v13"/><path d="M5 19h14"/><path d="M9 19v-6h6v6"/></svg>' +
      "</span>" +
      '<span><b>개구부 통과 주의</b> 문 높이 ' + fmtNum(fit.opening.h) + "cm · 폭 " + fmtNum(fit.opening.w) +
        "cm <br />본체 최소 단면 " + fmtNum(fit.need[0]) + " × " + fmtNum(fit.need[1]) +
        "cm — 들어가도 실을 때 걸릴 수 있어요" +
        (sill != null
          ? '<span class="warnbox__sill">적재 턱 ' + fmtNum(sill) + "cm · 턱 위 순수 구멍 " +
            fmtNum(sillClearHeight(trunk)) + "cm (기울여 넣기)</span>"
          : "") +
        "</span></div>";
  }

  function carrierBadgeHTML(row) {
    var list = currentCargoList();
    if (!list.length) return "";
    var total = cargoListTotal(list);
    if (total > 1) {
      /* v3.31 — 다중 추가 짐 배지: 모두 들어가면 요약 + (2단 포함), 일부만 들어가면 "총 N개 중 M개만 가능" */
      var cr = row.cargos;
      if (!cr || cr.status === "na" || cr.status === "unknown") return "";
      var icon0 = cargoIcon(cargoById(list[0].id), "cbadge__ico");
      var idsAttr = list.map(function (e) { return e.id + ":" + e.qty; }).join(",");
      if (cr.status === "fit") {
        return '<div class="cbadge cbadge--fit" data-cargo-id="multi" data-cargo-ids="' + escAttr(idsAttr) + '">' + icon0 +
          "<span>" + escapeHtml(cargoBadgeSummary(list)) + " <b>동시 적재 가능</b>" +
          (cr.hasStack ? " · 2단 적재 포함" : "") + "</span></div>";
      }
      var unTxt = cr.unplaced.map(function (u) {
        return cargoCardName(u) + (u.deficit != null && u.deficitAxis
          ? " " + AXIS_KO[u.deficitAxis] + " " + fmtNum(u.deficit) + "cm 부족"
          : " 공간 부족");
      }).join(" · ");
      return '<div class="cbadge cbadge--no" data-cargo-id="multi" data-cargo-ids="' + escAttr(idsAttr) + '">' + icon0 +
        "<span>총 " + cr.total + "개 중 " + cr.placedCount + "개만 가능 · " + escapeHtml(unTxt) + "</span></div>";
    }
    var cargo = cargoById(list[0].id);
    if (!cargo) return "";
    var c = row.carrier;
    if (!c || c.status === "na" || c.status === "unknown") return "";
    var icon = cargoIcon(cargo, "cbadge__ico");
    var badgeName = escapeHtml(c.badge || cargoBadgeName(cargo));
    if (c.status === "fit") {
      /* v3.24 — 치수(55 × 40 × 23cm)는 도면 안에 이미 있으니 배지에서는 빼고 한 줄 pill 로 */
      return '<div class="cbadge cbadge--fit" data-cargo-id="' + escAttr(c.cargoId || cargo.id) + '">' + icon +
        "<span>" + badgeName + " <b>동시 적재 가능</b></span></div>";
    }
    return '<div class="cbadge cbadge--no" data-cargo-id="' + escAttr(c.cargoId || cargo.id) + '">' + icon +
      "<span>" + badgeName + " <b>함께는 어려움</b> · " +
      "<small>" + AXIS_KO[c.deficitAxis] + " " + fmtNum(c.deficit) + "cm 부족" +
      (row.carrierAlt ? " · 다른 방향으로 놓으면 가능" : "") + "</small></span></div>";
  }

  /**
   * 쿠팡 버튼 — 파트너스 딥링크(coupangUrl)가 있으면 새 탭 링크, 없으면 검색어만 알려 주는 버튼.
   * 단종·품절 모델은 "최저가"라고 말하지 않습니다(존재하지 않는 가격을 약속하지 않기 위해).
   * rel 은 noopener 만 둡니다 — noreferrer 로 리퍼러까지 지우면 데스크탑 첫 접속이 봇 요청처럼 보입니다.
   */
  /**
   * v3.63 — 쿠팡 파트너스 subId 부착.
   * 쿠팡 리포트 CSV 의 subId 칸이 비어 있으면 addtag/ctag 로만 섞여 타 채널과 구분되지 않습니다.
   * 2026-12-20 리다이렉트 실측: link.coupang.com/a/<token>?subId=trunkfit → 302 Location 에 subid=trunkfit 전달 확인.
   * link.coupang.com/ 링크일 때만 붙이고(일반 www.coupang.com 검색 URL 은 그대로), 이미 subId 가 있으면 중복으로 붙이지 않습니다.
   */
  var COUPANG_SUBID_DEFAULT = "trunkfit";
  function coupangWithSubId(url, subId) {
    if (typeof url !== "string" || !url) return "";
    if (!/^https?:\/\/link\.coupang\.com\//i.test(url)) return url;
    if (!subId) return url;
    if (/[?&]subid=/i.test(url)) return url;
    var sep = url.indexOf("?") === -1 ? "?" : (/[?&]$/.test(url) ? "" : "&");
    return url + sep + "subId=" + encodeURIComponent(subId);
  }

  /** 구매 버튼 링크 — 파트너스 딥링크(coupangUrl)가 없으면 검색 링크(coupangSearchUrl)로 대체합니다. */
  function coupangHref(s) {
    if (s && typeof s.coupangUrl === "string" && s.coupangUrl) return coupangWithSubId(s.coupangUrl, COUPANG_SUBID_DEFAULT);
    if (s && typeof s.coupangSearchUrl === "string" && s.coupangSearchUrl) return coupangWithSubId(s.coupangSearchUrl, COUPANG_SUBID_DEFAULT);
    return "";
  }

  function coupangButtonHTML(s) {
    var st = purchaseState(s);
    /* v3.38 — 긴 라벨이 390px 폰에서 [이미지 저장] 옆에서 2줄로 넘어가 버튼이 커지던 것을 1줄 높이로 통일 */
    /* v3.58 — 판매 중 버튼은 "실구매가·후기 보기" + 작은 회색 "쿠팡 ↗"으로. '쿠팡' 단어는 지우지 않는다 */
    var label = st === "discontinued" ? "단종 · 검색하기"
      : st === "soldout" ? "품절 · 검색하기"
      : "";
    var inner = st === "on"
      ? '<span class="btn-main">실구매가·후기 보기</span><span class="btn-sub">쿠팡 <span class="btn-arrow" aria-hidden="true">↗</span></span>'
      : label + ' <span class="btn-arrow" aria-hidden="true">↗</span>';
    var cls = "btn--coupang" + (st === "on" ? "" : " btn--coupang--off");
    var href = coupangHref(s);
    if (href) {
      return '<a class="' + cls + '" href="' + escapeHtml(href) +
        '" target="_blank" rel="noopener" data-keyword="' + escapeHtml(s.keyword) +
        '" data-stroller="' + s.id + '" data-avail="' + st + '">' + inner + "</a>";
    }
    return '<button type="button" class="' + cls + '" data-keyword="' + escapeHtml(s.keyword) +
      '" data-stroller="' + s.id + '" data-avail="' + st + '">' + inner + "</button>";
  }

  /* ---------- v3.64 — 당근 중고 시세 보조 링크 ----------
   * 신품 전환(쿠팡)은 메인 버튼으로 두고, 그 아래 작은 보조 링크로만 붙입니다.
   * 검색어는 당근에서 잘 걸리는 "브랜드 + 모델명". 괄호 부연(예: 앱티카 (뉴앱티카))만 빼고 정리합니다.
   * ('허브+' 같은 '+' 기호는 실제 검색어에 쓰이므로 그대로 둡니다.) */
  function daangnQuery(s) {
    if (!s) return "";
    var brand = String(s.brand || "").trim();
    var model = String(s.model || "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return (brand + " " + model).trim();
  }

  function daangnSearchUrl(s) {
    var q = daangnQuery(s);
    if (!q) return "";
    return "https://www.daangn.com/kr/buy-sell/?search=" + encodeURIComponent(q);
  }

  function daangnButtonHTML(s, verdictKey) {
    var href = daangnSearchUrl(s);
    if (!href) return "";
    var label = (s.brand + " " + s.model + " 당근 중고 시세 보기 (새 창)");
    return '<a class="btn--daangn" href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer"' +
      ' data-stroller="' + s.id + '" data-verdict="' + escAttr(verdictKey || "") + '"' +
      ' data-avail="' + purchaseState(s) + '"' +
      ' aria-label="' + escAttr(label) + '">' +
      '당근 중고 시세 보기 <span class="btn-arrow" aria-hidden="true">↗</span></a>';
  }

  /** 단종·품절 배지 — 목록에서 구매 가능 여부가 한 눈에 보이게 */
  function availabilityBadgeHTML(s) {
    var label = availabilityLabel(s);
    return label ? '<span class="pill pill--muted">' + label + "</span>" : "";
  }

  function heroFlagText(row) {
    if (!isBuyable(row.stroller)) return "베스트 매치 · " + availabilityLabel(row.stroller) + " 모델";
    /* v3.24 — 자세·회전을 바꿔 불가가 돼도 카드는 제자리에 남긴다. 그때는 문구도 사실대로 */
    if (row.fit.rating === "no") return "지금 자세로는 적재 불가 · 눕히기나 회전을 풀어 보세요";
    if (state.sort === "weight") return "추천 · 같은 적재 등급에서 가벼운 순";
    if (state.sort === "price") return "추천 · 같은 적재 등급에서 낮은 가격순";
    return row.fit.rating === "roomy"
      ? "베스트 매치 · 살 수 있는 모델 중 가장 여유"
      : "베스트 매치 · 빠듯하지만 가장 여유";
  }

  /** 카드 헤더의 비교 선택 버튼 — 최대 3종까지 나란히 비교 */
  function compareButtonHTML(s) {
    var on = state.compare.indexOf(s.id) !== -1;
    return '<button type="button" class="cmp-btn' + (on ? " is-on" : "") + '" data-cmp="' + s.id + '"' +
      ' aria-pressed="' + (on ? "true" : "false") + '"' +
      ' aria-label="' + escAttr(s.brand + " " + s.model + (on ? " 비교에서 빼기" : " 비교에 추가")) + '">' +
      (on ? "✓ 비교중" : "+ 비교") + "</button>";
  }

  function strollerCardHTML(row, trunk, opts) {
    opts = opts || {};
    var s = row.stroller;
    /* v3.62 — 카드별 자세(눕히기·세우기·90° 회전)가 있으면 이 카드만 그 자세로 다시 판정한 표시용 행을 쓴다.
       자동 기준 묶음·순서(row)는 그대로라서 카드가 다른 묶음/다른 유모차로 바뀌지 않는다. */
    var cardPose = cardPoseOf(s.id);
    var viewRow = (cardPose.stance !== "auto" || cardPose.rotated)
      ? applyCardPoseToRow(row, trunk, cardPose) : row;
    var fit = viewRow.fit;
    var hero = !!opts.hero;
    var meta = verdictMeta(fit.rating);
    var cargoList = currentCargoList();
    var cargoTotal = cargoListTotal(cargoList);
    var showCarrier = cargoTotal === 1 && !!cargoList.length && viewRow.carrier && viewRow.carrier.status === "fit";
    var showCargos = cargoTotal > 1 && viewRow.cargos && (viewRow.cargos.status === "fit" || viewRow.cargos.status === "no")
      ? viewRow.cargos : null;
    var comment = commentFor(viewRow, { carrier: cargoList.length > 0 });

    var badges = "";
    if (s.cabin) badges += '<span class="pill pill--cabin">기내 반입</span>';
    badges += availabilityBadgeHTML(s);

    var priceLine = (typeof s.price === "number")
      ? fmtPrice(s.price)
      : (s.priceLabel || "가격 미확인");
    /* v3.24 — 스펙은 한 줄. 괄호 안 날짜는 빼고(푸터·상세에 남는다) 짧은 말만 남긴다 */
    var priceNoteFull = (s.priceNote && s.priceNote.indexOf("미확인") === -1) ? s.priceNote : "";
    var priceNote = priceNoteFull.replace(/\s*\([^)]*\)\s*$/, "");

    return '<article class="stroller stroller--' + meta.cls + (hero ? " stroller--hero" : "") +
      '" data-id="' + s.id + '" data-avail="' + purchaseState(s) + '">' +
      (hero && !opts.hideFlag ? '<div class="flag"><span class="flag__dot"></span><span class="flag__text">' + escapeHtml(heroFlagText(viewRow)) +
        "</span>" + compareButtonHTML(s) + "</div>" : "") +
      '<div class="stroller__top">' +
        '<div class="stroller__ident">' +
          '<span class="stroller__mark stroller__mark--' + meta.cls + '">' + typeIcon(s.type) + "</span>" +
          '<div class="stroller__identtext"><span class="stroller__brand">' + escapeHtml(s.brand) + " · " + escapeHtml(s.type) + "</span>" +
            '<h3 class="stroller__name">' + escapeHtml(s.model) + "</h3>" +
            /* v3.41 — 보조 배지(기내 반입·국내 단종·판매처 품절)는 왼쪽 메타(제목 아래)로 옮겼다.
               오른쪽 열에는 적재 판정 배지(+ 판정 보조 문구)와 + 비교 버튼만 남긴다. */
            (badges ? '<div class="stroller__tags">' + badges + "</div>" : "") +
          "</div>" +
        "</div>" +
        '<div class="stroller__badges"><span class="verdict verdict--' + meta.cls + '"' +
          (meta.note ? ' title="' + escAttr(meta.note) + '"' : "") + '>' + meta.text + "</span>" +
          (meta.note ? '<span class="verdict-note">' + escAttr(meta.note) + "</span>" : "") +
          ((hero && !opts.hideFlag) ? "" : compareButtonHTML(s)) + "</div>" +
      "</div>" +
      (comment ? '<p class="comment">' + escapeHtml(comment) + "</p>" : "") +
      figureHTML(trunk, s, fit, { compact: !hero, carrier: showCarrier ? viewRow.carrier : null, cargos: showCargos, pose: cardPose.stance, rotated: cardPose.rotated, view: state.view }) +
      carrierBadgeHTML(viewRow) +
      openingWarnHTML(fit, trunk) +
      '<div class="specs">' +
        '<span class="spec"><b>' + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "</b>cm</span>" +
        '<i class="spec__sep" aria-hidden="true">·</i>' +
        '<span class="spec"><b>' + fmtNum(s.weight) + "</b>kg</span>" +
        '<i class="spec__sep" aria-hidden="true">·</i>' +
        '<span class="spec spec--price"><b>' + priceLine + "</b>" +
          (priceNote ? "<small>(" + escapeHtml(priceNote) + ")</small>" : "") + "</span>" +
      "</div>" +
      '<div class="stroller__actions">' +
        coupangButtonHTML(s) +
        saveImageButtonHTML(s) +
      "</div>" +
      /* v3.64 — 쿠팡(신품) 아래 작은 보조 링크. 비교 시트는 열이 좁아 넣지 않습니다. */
      '<div class="stroller__alt">' + daangnButtonHTML(s, meta.cls) + "</div>" +
      /* 상세·출처는 메인 버튼 줄에서 떼어 아래 줄에 담백하게 — 펼쳐도 버튼 폭이 흔들리지 않습니다. */
      '<details class="note"><summary>상세·출처</summary>' +
        "<p>" + escapeHtml(s.note) + "</p>" +
        (priceNoteFull ? "<p>가격 기준: " + escapeHtml(priceNoteFull) + "</p>" : "") +
        '<p>출처: <a href="' + s.source.url + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(s.source.label) + "</a></p>" +
        (s.priceSource ? '<p>가격 출처: <a href="' + s.priceSource.url + '" target="_blank" rel="noopener noreferrer">' +
          escapeHtml(s.priceSource.label) + "</a></p>" : "") +
        "</details>" +
      "</article>";
  }

  function blockHTML(title, rows, kind) {
    if (!rows.length) return "";
    return '<section class="block block--' + kind + '">' +
      '<header class="block__head"><h2><i class="dot dot--' + kind + '"></i>' + title +
        " <em>" + rows.length + "</em></h2></header>" +
      '<div class="block__list">' + rows.map(function (r) {
        return strollerCardHTML(r, state.trunk, {});
      }).join("") + "</div></section>";
  }

  /** 결과 묶음(여유·빠듯·불가·보류)에서 유모차 id 로 행을 찾는다 — 순서 고정 렌더용 */
  function rowById(res, id) {
    if (!res || !id) return null;
    var all = res.roomy.concat(res.tight, res.no, res.unknown);
    for (var i = 0; i < all.length; i++) {
      if (all[i].stroller && all[i].stroller.id === id) return all[i];
    }
    return null;
  }

  /* 개구부(문) 높이가 내부 높이보다 낮은 차종 — 카드마다 반복하지 않고 상단에 한 번.
     v3.61 — 개구부 안내가 없어도 적재 턱 단차 실측이 있는 세단(예: G80·W206)은 같은 자리에 한 줄로 알립니다. */
  function openingNoteHTML(trunk) {
    if (!trunk) return "";
    var sill = trunkSillStep(trunk);
    var unknown = typeof trunk.openingW !== "number" || typeof trunk.openingH !== "number";
    var qualifier = unknown ? " · 입구 실측 미확인" : "";
    if (typeof trunk.openingH === "number" && trunk.openingH < trunk.h - 0.05) {
      return '<p class="openingnote"><span aria-hidden="true">⚠</span>' +
        "개구부 " + fmtNum(trunk.openingH) + "cm · 넣을 때 문 턱 걸림 주의" + qualifier + "</p>";
    }
    if (sill != null) {
      return '<p class="openingnote openingnote--sill"><span aria-hidden="true">⚠</span>' +
        "적재 턱 " + fmtNum(sill) + "cm · 턱 위 순수 구멍 " + fmtNum(sillClearHeight(trunk)) + "cm (기울여 넣기)</p>";
    }
    return unknown ? '<p class="openingnote">트렁크 내부 기준 · 입구 실측 미확인</p>' : "";
  }

  /* 처음에는 상위 추천만 보여 주고, 나머지는 "더 보기"로 펼칩니다 */
  var PICK_COUNT = 5;

  function filtersActive() {
    var f = state.filters;
    return (!!f.type && f.type !== "전체") ||
      typeof f.maxWeight === "number" ||
      typeof f.maxPrice === "number" ||
      !!f.carrierOnly ||
      !!state.query;
  }

  function renderResults(opts) {
    opts = opts || {};
    var trunk = state.trunk;
    /* 화면에 그리는 상태와 브라우저 제목을 같이 맞춘다 */
    syncTitle();
    renderCtrlBar();

    if (!trunk || !hasDims(trunk)) {
      state.results = null;
      state.verdictFilter = null; /* v3.58 — 차종이 없으면 알약 필터도 해제 */
      state.urlPosePending = null;
      els.results.innerHTML = startHTML();
      els.resultTitle.textContent = "차종을 선택하면 결과가 나옵니다";
      els.resultSub.textContent = state.carId
        ? "선택한 차종의 치수가 일부 비어 있습니다. 직접 입력으로 누락된 치수를 채워 주세요."
        : "차종을 고르면 트렁크 도면 위에 유모차가 어디에 어떻게 들어가는지 그려 드립니다.";
      els.actionbar.hidden = true;
      updateFilterFoot();
      renderCompareBar();
      return;
    }

    var filterInput = Object.assign({}, state.filters, {
      cargoId: state.cargoId, cargos: currentCargoList(), query: state.query, sort: state.sort
    });
    /* v3.62 — 상단 요약(여유·빠듯·불가)과 알약 필터 목록은 항상 자동(최적) 판정 기준으로 고정한다.
       카드별 자세(눕히기·세우기·90° 회전)는 strollerCardHTML 에서 그 카드 행에만 적용한다. */
    var res = buildResults(trunk, DATA.strollers, filterInput, "auto", false);
    state.results = res;

    els.resultTitle.textContent = state.trunkLabel +
      (trunk.seatMode ? " · " + trunk.seatMode.label : "") + " · 트렁크 " +
      fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm";
    els.resultSub.textContent = "여유 " + res.roomy.length + "종 · 빠듯함 " + res.tight.length +
      "종 · 불가 " + res.no.length + "종" + (res.filteredOut ? " (필터로 " + res.filteredOut + "종 제외)" : "");

    var best = pickHero(res);

    /* v3.62 — 공유 링크(?pose=·?rot=)로 들어온 자세는 첫 화면에 한해 카드별 자세의 초기값으로만 적용한다.
       ?stroller= 딥링크가 있으면 그 유모차 하나에, 아니면 지금 결과에 보이는 유모차에만 적용(legacy 링크 호환).
       이후 카드 버튼 클릭은 누른 카드 하나만 바꾼다. */
    if (state.urlPosePending) {
      var urlPose = state.urlPosePending;
      state.urlPosePending = null;
      if (urlPose && (urlPose.stance !== "auto" || urlPose.rotated)) {
        if (state.strollerId && rowById(res, state.strollerId)) {
          setCardPose(state.strollerId, urlPose.stance, urlPose.rotated);
        } else {
          res.roomy.concat(res.tight, res.no, res.unknown).forEach(function (r) {
            if (r && r.stroller) setCardPose(r.stroller.id, urlPose.stance, urlPose.rotated);
          });
        }
      }
      syncUrl();
    }

    /* v3.58 — 상단 알약 필터: 고른 판정만 모아 보기.
       그사이 차종·유모차 필터·추가 짐이 바뀌어 0건이 되면 자동 해제해 빈 화면에 갇히지 않게 한다.
       (요약 줄을 그리기 전에 먼저 해제해야 알약 상태도 같이 풀린다) */
    var vf = state.verdictFilter;
    if (vf && (VERDICT_FILTER_KEYS.indexOf(vf) === -1 || !res[vf].length)) {
      vf = null;
      state.verdictFilter = null;
    }

    /* 광고 고지는 요약 박스 아래 · 첫 유모차 카드(첫 쿠팡 링크) 바로 위 */
    /* v3.50 — 대가성 문구 바로 아래 B안 가로형 미니 카드(만료 시 promoBannerHTML 이 빈 문자열) */
    var html = summaryHTML(res) + openingNoteHTML(trunk) + disclosureHTML() + promoBannerHTML();

    if (vf) {
      html += blockHTML(verdictBlockTitle(vf), res[vf], vf);
      els.results.innerHTML = html;
      els.actionbar.hidden = false;
      els.actionbarSummary.innerHTML = "<b>" + escapeHtml(state.trunkLabel +
        (trunk.seatMode ? " · " + trunk.seatMode.label : "")) + "</b>";
      els.shareBtn.dataset.ready = res[vf].length ? "1" : "0";
      state.pinIds = {
        ready: true,
        hero: null,
        picks: vf === "no" ? [] : res[vf].map(function (r) { return r.stroller.id; }),
        no: vf === "no" ? res[vf].map(function (r) { return r.stroller.id; }) : [],
        unknown: [],
        exhausted: true
      };
      bindSlideScrolls();
      setView(state.view, {});
      updateFilterFoot();
      renderCompareBar();
      return;
    }

    /* v3.51 ?stroller= 딥링크 — 현재 결과에 보이면 그 유모차를 히어로로 */
    if (state.strollerId) {
      var focusRow51 = rowById(res, state.strollerId);
      if (focusRow51) best = focusRow51;
    }

    /* v3.24 — 자세·90° 회전만 바꿀 때는 카드 순서를 고정한다(적재 불가가 돼도 자리를 지킴).
       차종·시트·검색·필터가 바뀌면 opts.pin 없이 들어와 새로 정렬한다. */
    var pin = !!opts.pin && state.pinIds && state.pinIds.ready;
    var picksShown = [];
    var noShown = [];
    var unknownShown = [];
    var exhausted = false; /* 순서 고정 렌더에서 지금 보이던 카드가 다 보였는지 */

    if (pin) {
      best = rowById(res, state.pinIds.hero) || best;
      var shownIds = {};
      if (best) shownIds[best.stroller.id] = true;
      state.pinIds.picks.forEach(function (id) {
        var r = rowById(res, id);
        if (r && r !== best) { picksShown.push(r); shownIds[r.stroller.id] = true; }
      });
      /* 지금 만진 카드가 (불가 목록에 있다가) 다시 들어가게 됐으면 맨 앞에 끌어올린다 — 사라지지 않게 */
      var touchedId = state.lastTouchedId;
      if (touchedId && !shownIds[touchedId]) {
        var tr = rowById(res, touchedId);
        if (tr && (tr.fit.rating === "roomy" || tr.fit.rating === "tight")) {
          picksShown.unshift(tr);
          shownIds[touchedId] = true;
        }
      }
      /* 불가·보류는 최신 판정으로만 그리되, 위에서 이미 보여 준 카드는 빼서 중복을 막는다 */
      noShown = res.no.filter(function (r) { return !shownIds[r.stroller.id]; });
      unknownShown = res.unknown.filter(function (r) { return !shownIds[r.stroller.id]; });
      exhausted = state.pinIds.exhausted;
    } else {
      var restRoomy = res.roomy.filter(function (r) { return r !== best; });
      var restTight = res.tight.filter(function (r) { return r !== best; });
      var fitRows = restRoomy.concat(restTight);

      /* 필터·검색을 조작했거나 더 보기를 누르면 전체, 아니면 상위 추천만 — 검색 중에는 접지 않음 */
      var showAll = !!opts.all || state.expanded || filtersActive();
      picksShown = showAll ? fitRows : fitRows.slice(0, PICK_COUNT);
      noShown = res.no;
      unknownShown = res.unknown;
      exhausted = showAll;
    }
    /* 순서 고정 렌더에서도 "나머지 N개 더 보기"는 그대로 남긴다(지금 보이는 카드만 빼고 센다) */
    var fitTotal = res.roomy.length + res.tight.length - (best ? 1 : 0);
    var hiddenCount = Math.max(0, fitTotal - picksShown.length);

    if (best) {
      /* v3.36 — 검색·필터로 유모차가 1종만 남으면 베스트 매치 배지 줄을 숨긴다(2종 이상일 때만 표시). */
      var shownTotal = res.roomy.length + res.tight.length + res.no.length + res.unknown.length;
      html += '<section class="herofit">' + strollerCardHTML(best, trunk, { hero: true, hideFlag: shownTotal <= 1 }) + "</section>";
    }

    if (picksShown.length) {
      if (exhausted && !pin) {
        html += blockHTML("여유 있게 적재", picksShown.filter(function (r) { return r.fit.rating !== "tight"; }), "roomy");
        html += blockHTML("빠듯하게 적재", picksShown.filter(function (r) { return r.fit.rating === "tight"; }), "tight");
      } else {
        html += '<section class="block block--picks">' +
          '<header class="block__head"><h2><i class="dot dot--roomy"></i>추천 유모차 <em>' + picksShown.length +
            "</em></h2><span>여유 " + res.roomy.length + " · 빠듯함 " + res.tight.length + "</span></header>" +
          '<div class="block__list">' + picksShown.map(function (r) {
            return strollerCardHTML(r, trunk, {});
          }).join("") + "</div></section>";
      }
    }

    if (hiddenCount > 0) {
      html += '<button type="button" class="btn btn--more" data-more="1">나머지 ' + hiddenCount +
        "개 더 보기 <span aria-hidden=\"true\">▾</span></button>";
    }

    if (noShown.length) {
      html += '<section class="block block--no"><header class="block__head"><h2>' +
        '<i class="dot dot--no"></i>적재 불가 <em>' + noShown.length + "</em></h2></header>" +
        '<details class="fold"' + (pin ? " open" : "") + '><summary>불가 ' + noShown.length + "종 도면까지 보기</summary>" +
        '<div class="block__list">' + noShown.map(function (r) {
          return strollerCardHTML(r, trunk, {});
        }).join("") + "</div></details></section>";
    }

    if (unknownShown.length) {
      html += '<section class="block block--unknown"><header class="block__head"><h2>' +
        '<i class="dot dot--unknown"></i>판정 보류 <em>' + unknownShown.length + "</em></h2></header>" +
        '<div class="block__list">' + unknownShown.map(function (r) {
          return strollerCardHTML(r, trunk, {});
        }).join("") + "</div></section>";
    }

    if (!res.roomy.length && !res.tight.length && !pin) {
      var emptyTitle = "이 트렁크에 들어가는 유모차가 없습니다.";
      var emptyMsg;
      if (state.query && res.no.length) {
        emptyTitle = "‘" + state.query + "’ 중 들어가는 모델이 없습니다.";
        emptyMsg = "가장 가까운 모델도 " + fmtNum(res.no[0].fit.deficit) + "cm 부족합니다. 검색어나 필터를 바꿔 보세요.";
      } else if (res.no.length) {
        emptyMsg = "가장 가까운 모델도 " + fmtNum(res.no[0].fit.deficit) + "cm 부족합니다. 유형이나 무게 필터를 바꿔 보세요.";
      } else if (state.query) {
        emptyTitle = "‘" + state.query + "’와 일치하는 유모차가 없습니다.";
        emptyMsg = "철자를 확인하거나 검색어를 지우고 필터를 풀어 보세요.";
      } else {
        emptyMsg = "필터 조건에 맞는 유모차가 없습니다. 유형·무게·가격 필터를 풀어 보세요.";
      }
      html += "<div class=\"empty\"><strong>" + escapeHtml(emptyTitle) + "</strong>" +
        "<p>" + escapeHtml(emptyMsg) + "</p></div>";
    }

    els.results.innerHTML = html;
    els.actionbar.hidden = false;
    els.actionbarSummary.innerHTML = "<b>" + escapeHtml(state.trunkLabel +
      (trunk.seatMode ? " · " + trunk.seatMode.label : "")) + "</b>";

    els.shareBtn.dataset.ready = best ? "1" : "0";
    /* 다음번 자세·회전 변경 때 같은 자리를 지키도록 지금 그린 순서를 기억해 둔다 */
    state.pinIds = {
      ready: true,
      hero: best ? best.stroller.id : null,
      picks: picksShown.map(function (r) { return r.stroller.id; }),
      no: noShown.map(function (r) { return r.stroller.id; }),
      unknown: unknownShown.map(function (r) { return r.stroller.id; }),
      exhausted: exhausted
    };
    bindSlideScrolls();
    /* 다시 그렸어도 보고 있던 도면 탭을 그대로 되살린다 (v3.20) */
    setView(state.view, {});
    updateFilterFoot();
    renderCompareBar();
  }

  /* ---------- 나란히 비교 (최대 3종) ---------- */

  /** 하단 비교 바 — 1종부터 표시, 2종 이상이면 버튼 활성 */
  function renderCompareBar() {
    var bar = els.compareBar;
    if (!bar) return;
    var usable = !!state.trunk && hasDims(state.trunk) && state.compare.length > 0;
    bar.hidden = !usable;
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("has-compare", usable);
    }
    if (!usable) return;
    var n = state.compare.length;
    if (els.compareCount) els.compareCount.textContent = n + "/" + COMPARE_MAX;
    if (els.compareBtn) {
      els.compareBtn.textContent = "비교하기 (" + n + "/" + COMPARE_MAX + ")";
      els.compareBtn.disabled = n < 2;
      els.compareBtn.setAttribute("aria-disabled", n < 2 ? "true" : "false");
    }
  }

  /** 카드의 + 비교 / ✓ 비교중 토글 — 최대 3종 */
  function toggleCompare(id) {
    var s = strollerById(id);
    if (!s) return;
    var idx = state.compare.indexOf(id);
    if (idx !== -1) {
      state.compare.splice(idx, 1);
    } else if (state.compare.length >= COMPARE_MAX) {
      showToast("최대 " + COMPARE_MAX + "종까지 비교할 수 있어요.");
      return;
    } else {
      state.compare.push(id);
    }
    syncUrl();
    renderResults();
  }

  function clearCompare() {
    if (els.compareBox && !els.compareBox.hidden) closeCompare();
    if (!state.compare.length) return;
    state.compare = [];
    syncUrl();
    renderResults();
  }

  function comparePriceText(s) {
    if (typeof s.price === "number") return fmtPrice(s.price);
    return s.priceLabel || "가격 미확인";
  }

  function compareCellVerdict(row) {
    var fit = row.fit;
    if (fit.status === "unknown") return '<span class="cmp-muted">치수 미확인</span>';
    var m = verdictMeta(fit.rating);
    return '<span class="verdict verdict--' + m.cls + '"' +
      (m.note ? ' title="' + escAttr(m.note) + '"' : "") + '>' + m.text + "</span>";
  }

  function compareCellCarrier(row, cargo, cargoTotal) {
    if (!cargo) return '<span class="cmp-muted">–</span>';
    if (cargoTotal > 1) {
      var cr = row.cargos;
      if (!cr || cr.status === "na" || cr.status === "unknown") return '<span class="cmp-muted">–</span>';
      if (cr.status === "fit") return '<span class="cmp-yes">가능' + (cr.hasStack ? " · 2단" : "") + '</span>';
      var u = cr.unplaced[0];
      return '<span class="cmp-no">어려움</span>' +
        '<small class="cmp-sub">' + cr.placedCount + "/" + cr.total + "개만 가능" +
        (u && u.deficit != null && u.deficitAxis ? " · " + AXIS_KO[u.deficitAxis] + " " + fmtNum(u.deficit) + "cm 부족" : "") + '</small>';
    }
    var c = row.carrier;
    if (!c || c.status === "na" || c.status === "unknown") return '<span class="cmp-muted">–</span>';
    if (c.status === "fit") return '<span class="cmp-yes">가능</span>';
    return '<span class="cmp-no">어려움</span>' +
      '<small class="cmp-sub">' + AXIS_KO[c.deficitAxis] + " " + fmtNum(c.deficit) + "cm 부족</small>";
  }

  function compareCellClear(row) {
    var fit = row.fit;
    if (fit.status === "unknown") return '<span class="cmp-muted">–</span>';
    if (fit.status === "no") {
      return '<span class="cmp-no">' + AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + 'cm 부족</span>';
    }
    return '<span class="cmp-kv">가로 <b>+' + fmtNum(fit.clear.w) + "</b></span>" +
      '<span class="cmp-kv">세로 <b>+' + fmtNum(fit.clear.d) + "</b></span>" +
      '<span class="cmp-kv">높이 <b>+' + fmtNum(fit.clear.h) + "</b></span>";
  }

  /** 비교 시트 본문 — 현재 트렁크·추가 짐 기준으로 다시 판정한 2~3종을 나란히 */
  function renderCompareSheet() {
    if (!els.compareBody) return;
    var trunk = state.trunk;
    var cmpCargoList = currentCargoList();
    var cmpCargoTotal = cargoListTotal(cmpCargoList);
    var rows = buildCompareRowsWithCardPose(state.compare, trunk, cmpCargoList);
    var cargo = cmpCargoList.length ? cargoById(cmpCargoList[0].id) : null;

    var subBits = [state.trunkLabel];
    if (trunk && trunk.seatMode && trunk.seatMode.label) subBits.push(trunk.seatMode.label);
    if (trunk) subBits.push(fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm");
    subBits.push(cmpCargoTotal > 1 ? "추가 짐 " + cmpCargoTotal + "개" : (cargo ? "추가 짐 " + cargo.short : "유모차만"));
    if (els.compareSub) els.compareSub.textContent = subBits.join(" · ");

    if (!rows.length) {
      els.compareBody.innerHTML = '<p class="cmp-empty">비교할 유모차를 골라 주세요.</p>';
      return;
    }

    var head = "<tr>" +
      '<th class="cmp-corner" scope="col"><span class="sr-only">항목</span></th>' +
      rows.map(function (r) {
        var s = r.stroller;
        return '<th scope="col" class="cmp-col" data-stroller="' + s.id + '">' +
          '<span class="cmp-brand">' + escapeHtml(s.brand) + "</span>" +
          '<strong class="cmp-name">' + escapeHtml(s.model) + "</strong>" +
          '<span class="cmp-type">' + escapeHtml(s.type) + "</span>" +
          "</th>";
      }).join("") + "</tr>";

    function row(label, cell) {
      return '<tr><th scope="row">' + label + "</th>" +
        rows.map(function (r) { return "<td>" + cell(r) + "</td>"; }).join("") + "</tr>";
    }

    function betterValue(r, key) {
      var v = r.stroller[key];
      var known = rows.filter(function (x) { return typeof x.stroller[key] === "number" && isFinite(x.stroller[key]); });
      if (known.length < 2 || typeof v !== "number" || !isFinite(v)) return false;
      return known.every(function (x) { return x === r || v < x.stroller[key]; });
    }
    var body =
      row("적재 판정", function (r) { return compareCellVerdict(r); }) +
      row("입구", function (r) {
        if (!trunk || typeof trunk.openingW !== "number" || typeof trunk.openingH !== "number") return '<span class="cmp-muted">실측 미확인</span>';
        if (r.fit.openingWarning) return '<span class="cmp-no">통과 주의</span>';
        return '<span class="cmp-muted">치수 기준 참고</span>';
      }) +
      row("추가 짐", function (r) { return compareCellCarrier(r, cargo, cmpCargoTotal); }) +
      row("여유 cm", function (r) { return compareCellClear(r); }) +
      row("접은 크기", function (r) {
        var s = r.stroller;
        return '<span class="cmp-spec">' + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "cm</span>";
      }) +
      row("무게", function (r) { return '<span class="cmp-spec' + (betterValue(r, "weight") ? ' cmp-yes' : '') + '">' + fmtNum(r.stroller.weight) + "kg</span>"; }) +
      row("가격", function (r) { return '<span class="cmp-spec' + (betterValue(r, "price") ? ' cmp-yes' : '') + '">' + escapeHtml(comparePriceText(r.stroller)) + "</span>"; }) +
      '<tr class="cmp-buyrow"><th scope="row"><span class="sr-only">구매</span></th>' +
        rows.map(function (r) { return '<td data-stroller="' + r.stroller.id + '">' + coupangButtonHTML(r.stroller) + "</td>"; }).join("") +
      "</tr>";

    els.compareBody.innerHTML = '<table class="cmp-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>";
  }

  function openCompare() {
    if (!state.trunk || !hasDims(state.trunk)) return;
    var ids = buildCompareRowsWithCardPose(state.compare, state.trunk, currentCargoList()).map(function (r) { return r.stroller.id; });
    if (ids.length < 2) { showToast("2종 이상 선택하면 비교할 수 있어요."); return; }
    renderCompareSheet();
    if (els.compareBox) els.compareBox.hidden = false;
    if (typeof document !== "undefined" && document.body) document.body.classList.add("modal-open");
    track("compare_strollers", {
      car_id: state.carId || "custom",
      stroller_ids: ids.join(","),
      stroller_names: ids.map(strollerName).join(", "),
      count: ids.length,
      cargo_id: state.cargoId
    });
    if (els.compareClose && typeof els.compareClose.focus === "function") {
      try { els.compareClose.focus(); } catch (e) { /* 무시 */ }
    }
  }

  function closeCompare() {
    if (els.compareBox) els.compareBox.hidden = true;
    if (typeof document !== "undefined" && document.body) document.body.classList.remove("modal-open");
  }

  /** v3.64 — 푸터 '검증·수익 기준' 모달 (X·배경·ESC 로 닫기) */
  function openHow() {
    if (!els.howBox) return;
    els.howBox.hidden = false;
    if (typeof document !== "undefined" && document.body) document.body.classList.add("modal-open");
    if (els.howClose && typeof els.howClose.focus === "function") {
      try { els.howClose.focus(); } catch (e) { /* 무시 */ }
    }
  }

  function closeHow() {
    if (els.howBox) els.howBox.hidden = true;
    if (typeof document !== "undefined" && document.body) document.body.classList.remove("modal-open");
  }

  /** 탭 모양만 바꾼다(부수 효과 없음) — 시트를 열 때도 그대로 쓴다 */
  function setModeUI(mode) {
    var list = mode !== "custom";
    els.modeList.classList.toggle("is-active", list);
    els.modeCustom.classList.toggle("is-active", !list);
    els.modeList.setAttribute("aria-selected", String(list));
    els.modeCustom.setAttribute("aria-selected", String(!list));
    els.carPicker.hidden = !list;
    els.customPanel.hidden = list;
  }

  function switchMode(mode) {
    state.mode = mode;
    var list = mode === "list";
    setModeUI(mode);
    if (list) {
      state.trunk = null;
      var car = carById(els.carSelect.value);
      if (car && hasDims(car)) {
        selectCar(car.id, { scroll: false });
      } else {
        els.carSelect.value = "";
        renderCarInfo(null);
        syncUrl();
        renderResults();
      }
    }
  }

  function applyCustom(opts) {
    opts = opts || {};
    var w = parseFloat(els.customW.value);
    var d = parseFloat(els.customD.value);
    var h = parseFloat(els.customH.value);
    var ow = els.customOw.value === "" ? null : parseFloat(els.customOw.value);
    var oh = els.customOh.value === "" ? null : parseFloat(els.customOh.value);

    var bad = [];
    if (!(w >= 30 && w <= 250)) bad.push("폭(30~250cm)");
    if (!(d >= 20 && d <= 250)) bad.push("깊이(20~250cm)");
    if (!(h >= 20 && h <= 200)) bad.push("높이(20~200cm)");
    if (bad.length) {
      showToast("값을 확인해 주세요: " + bad.join(", "));
      return false;
    }

    /* v3.30 — 직접 입력 차종을 적용해도 차량을 바꾼 것과 같다: 자세·회전을 자동(최적)으로.
       링크 복원(opts.keepPose)은 링크에 실린 자세를 그대로 둔다. */
    var poseReset = !opts.keepPose && resetPoseToAuto();
    state.trunk = {
      w: w, d: d, h: h,
      segment: null,
      openingW: (ow && ow > 0) ? ow : null,
      openingH: (oh && oh > 0) ? oh : null
    };
    state.carId = null;
    state.trunkLabel = "내 차 직접 입력";
    state.trunkSource = null;
    state.seatModeId = null;
    state.expanded = false;
    saveCustomDims();
    syncUrl();
    track("select_car", { car_id: "custom", car_name: "내 차 직접 입력", method: opts.method || "manual" });
    els.carInfo.hidden = true;
    renderResults();
    if (opts.scroll !== false) scrollToResults();
    if (poseReset) notePoseReset("car");
    return true;
  }

  /** 화면에 그려진 결과에서 유모차 id 로 행을 찾는다(베스트 매치 포함) */
  function findRow(strollerId) {
    var res = state.results;
    if (!res || !strollerId) return null;
    var all = res.roomy.concat(res.tight, res.no, res.unknown);
    for (var i = 0; i < all.length; i++) {
      if (all[i].stroller && all[i].stroller.id === strollerId) return all[i];
    }
    return null;
  }

  /** 현재 상태(차종·시트·추가 짐·필터·검색·비교)를 담은 공유 URL */
  function stateShareUrl() {
    var qs = currentQueryString();
    return SITE_URL + (qs ? "?" + qs : "");
  }

  function shareText() {
    if (!state.results || !state.trunk) return "";
    return buildShareText(state.trunkLabel, state.trunk, state.results, {
      carId: state.carId, cargoId: state.cargoId, cargos: currentCargoList(), url: stateShareUrl()
    });
  }

  /** 이 기기에서 공유할 수 있는 URL (현재 상태 쿼리 포함) */
  function currentShareUrl() {
    return stateShareUrl();
  }

  /* 브라우저에서만 동작하는 레거시 복사(되면 알려만 준다). 실패해도 아래 박스에서 직접 복사 가능 */
  function tryLegacyCopy(text) {
    try {
      if (typeof document.execCommand !== "function") return false;
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  /* 공유는 항상 "선택 가능한 텍스트"로 연다 — 인앱 웹뷰에는 클립보드가 없다 */
  function openShareBox(text) {
    if (!els.shareBox) return;
    track("share_result", { method: "manual", car_id: state.carId || "custom" });
    var copied = tryLegacyCopy(text);
    els.shareText.value = text;
    els.shareBox.hidden = false;
    if (els.shareStatus) {
      els.shareStatus.textContent = copied
        ? "복사됐습니다. 바로 붙여넣어도 되고, 아래 글을 길게 눌러 다시 복사할 수도 있어요."
        : "아래 글을 길게 눌러 전체 선택한 뒤 복사해 주세요.";
      els.shareStatus.dataset.copied = copied ? "1" : "0";
    }
    if (!copied) {
      try {
        els.shareText.focus();
        els.shareText.select();
        els.shareText.setSelectionRange(0, text.length);
      } catch (e) { /* 무시 */ }
    }
  }

  function closeShareBox() {
    if (els.shareBox) els.shareBox.hidden = true;
  }

  /* 클립보드 복사 — 없거나 거부되면 reject */
  function copyToClipboard(text) {
    if (typeof navigator === "undefined" || !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function") {
      return Promise.reject(new Error("no clipboard"));
    }
    try {
      return navigator.clipboard.writeText(text);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /** 클립보드가 안 되면 선택 박스(인앱 웹뷰 대비) */
  function fallbackShare(text) {
    copyToClipboard(text).then(function () {
      track("share_result", { method: "clipboard", car_id: state.carId || "custom" });
      showToast("결과 링크를 복사했습니다. 붙여넣기 해 주세요.");
    }).catch(function () {
      openShareBox(text);
    });
  }

  /**
   * 공유: 모바일은 OS 공유 시트(navigator.share · 카카오톡 등) →
   * 안 되면 클립보드 복사 → 그것도 안 되면 선택 가능한 텍스트 박스.
   * 공유 텍스트에는 항상 사이트 URL(?car= 딥링크)이 들어간다.
   */
  function shareNow() {
    var text = shareText();
    if (!text) { showToast("먼저 차종을 선택해 주세요."); return; }

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      var payload = {
        title: "트렁크핏 — " + state.trunkLabel + " 트렁크에 유모차가 들어갈까?",
        text: text
      };
      var done = false;
      try {
        navigator.share(payload).then(function () {
          done = true;
          track("share_result", { method: "native", car_id: state.carId || "custom" });
        }).catch(function (err) {
          if (err && (err.name === "AbortError" || /abort/i.test(String(err.name || "")))) return;
          fallbackShare(text);
        });
      } catch (e) {
        fallbackShare(text);
      }
      return done;
    }

    fallbackShare(text);
    return true;
  }

  var toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2800);
  }

  /* ---------- 도면 슬라이드 (뒤에서 보기 ↔ 위에서 보기) ---------- */

  /**
   * 패널 하나를 보기 모드로 칠한다 — 슬라이드 위치·탭 활성·카드 높이를 함께 맞춘다.
   * (v3.20 — 도면 아래 점 인디케이터는 없어졌다. 위 탭이 그 일을 한다)
   */
  function paintPanelView(panel, view) {
    if (!panel) return;
    var slides = panel.querySelector(".diag-slides");
    if (slides) slides.setAttribute("data-view", view);
    syncPanelHeight(panel);
    Array.prototype.forEach.call(panel.querySelectorAll(".diag-tab"), function (b) {
      var on = b.getAttribute("data-view") === view;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  /**
   * 보기 모드를 상태(state.view)에 남기고 모든 카드 패널에 적용한다.
   * 자세·회전·시트 상태·추가 짐을 바꿔 renderResults() 가 다시 그려도
   * 사용자가 보고 있던 도면 탭이 '뒤에서 보기'로 돌아가지 않는다.
   * opts: { smooth(부드럽게 이동), panel(그 패널만 smooth), skipPanel(스와이프 중인 패널은 건드리지 않음) }
   */
  function setView(view, opts) {
    opts = opts || {};
    var v = view === "top" ? "top" : "rear";
    state.view = v;
    if (!els.results) return v;
    Array.prototype.forEach.call(els.results.querySelectorAll(".diag-panel"), function (panel) {
      paintPanelView(panel, v);
      if (opts.skipPanel && opts.skipPanel === panel) return;
      var slides = panel.querySelector(".diag-slides");
      if (!slides) return;
      var left = Math.max(0, slides.clientWidth || 0) * (v === "top" ? 1 : 0);
      var smooth = !!opts.smooth && (!opts.panel || opts.panel === panel);
      if (smooth && typeof slides.scrollTo === "function") {
        try { slides.scrollTo({ left: left, behavior: "smooth" }); return; } catch (e) { /* 무시 */ }
      }
      slides.scrollLeft = left;
    });
    return v;
  }

  function setPanelView(panel, view, smooth) {
    if (!panel) return;
    setView(view, { smooth: !!smooth, panel: panel });
  }

  /* 손가락 스와이프 → 탭 상태 동기화 (이 카드도 state.view 를 따라 바뀐다) */
  function bindSlideScrolls() {
    if (!els.results) return;
    Array.prototype.forEach.call(els.results.querySelectorAll(".diag-slides"), function (slides) {
      syncPanelHeight(slides.closest(".diag-panel"));
      if (slides.dataset.bound === "1") return;
      slides.dataset.bound = "1";
      slides.addEventListener("scroll", function () {
        var wdt = slides.clientWidth || 0;
        if (!wdt) return;
        var idx = Math.round(slides.scrollLeft / wdt);
        var view = idx >= 1 ? "top" : "rear";
        if (slides.getAttribute("data-view") === view) return;
        setView(view, { skipPanel: slides.closest(".diag-panel") });
      }, { passive: true });
    });
  }

  /**
   * 슬라이드 컨테이너 높이 = **두 슬라이드 중 더 큰 높이**로 고정한다.
   * 뒤에서 보기 ↔ 위에서 보기를 오갈 때 카드 높이가 1px도 흔들리지 않게(제로 레이아웃 시프트)
   * 두 도면을 모두 재서 최댓값을 쓰고, 작은 쪽은 수직 가운데 정렬한다(.diag-slide align-items:center).
   */
  function panelSlideHeight(panel) {
    if (!panel) return 0;
    var slides = panel.querySelector(".diag-slides");
    if (!slides) return 0;
    var h = 0;
    Array.prototype.forEach.call(slides.children, function (slide) {
      var inner = slide && slide.firstElementChild;
      if (!inner || typeof inner.getBoundingClientRect !== "function") return;
      var v = inner.getBoundingClientRect().height;
      if (v > h) h = v;
    });
    return Math.ceil(h);
  }

  function syncPanelHeight(panel) {
    if (!panel) return;
    var slides = panel.querySelector(".diag-slides");
    if (!slides) return;
    var h = panelSlideHeight(panel);
    if (h > 0) slides.style.height = h + "px";
  }

  function syncAllPanelHeights() {
    if (!els.results) return;
    Array.prototype.forEach.call(els.results.querySelectorAll(".diag-panel"), syncPanelHeight);
  }

  function bindEvents() {
    /* 상단 컨트롤 바 → 바텀시트 */
    els.ctrlCar.addEventListener("click", function () { openSheet("car"); });
    els.ctrlFilter.addEventListener("click", function () { openSheet("filter"); });
    els.ctrlCargo.addEventListener("click", function () { openSheet("cargo"); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-sheet-close]"), function (btn) {
      btn.addEventListener("click", function () { closeSheet(); });
    });
    if (els.seatQuick) {
      els.seatQuick.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-seat-mode]");
        if (btn) setSeatMode(btn.getAttribute("data-seat-mode"));
      });
    }
    if (els.applyFilter) els.applyFilter.addEventListener("click", applyFilterSheet);
    if (els.resetFilter) els.resetFilter.addEventListener("click", resetFilters);
    /* 추가 짐 시트 — −/+ 스테퍼는 시트를 연 채 바로 반영, 프리셋 이름을 누르면 그 1개로 바꾸고 닫는다 */
    if (els.cargoChips) {
      els.cargoChips.addEventListener("click", function (e) {
        var stepBtn = e.target.closest("[data-cargo-step]");
        if (stepBtn) {
          var delta = parseInt(stepBtn.getAttribute("data-cargo-step"), 10) || 0;
          if (stepBtn.disabled) {
            if (delta > 0) showToast("추가 짐은 최대 " + MAX_CARGO_TOTAL + "개까지 담을 수 있어요.");
            return;
          }
          stepCargo(stepBtn.getAttribute("data-cargo-id"), delta);
          return;
        }
        var btn = e.target.closest(".cargo-chip");
        if (!btn) return;
        if (setCargo(btn.getAttribute("data-cargo-id"))) closeSheet();
      });
    }
    if (els.cargoReset) {
      els.cargoReset.addEventListener("click", function () {
        if (currentCargoList().length) applyCargoList([], { source: "reset" });
      });
    }

    els.modeList.addEventListener("click", function () { switchMode("list"); });
    els.modeCustom.addEventListener("click", function () { switchMode("custom"); });
    $("to-custom").addEventListener("click", function () {
      switchMode("custom");
      var car = carById(state.carId);
      if (car) {
        els.customW.value = car.w != null ? car.w : "";
        els.customD.value = car.d != null ? car.d : "";
        els.customH.value = car.h != null ? car.h : "";
        els.customOw.value = car.openingW != null ? car.openingW : "";
        els.customOh.value = car.openingH != null ? car.openingH : "";
      }
      els.customW.focus();
    });

    els.carSearch.addEventListener("input", function () { renderCarOptions(); });
    els.carSearch.addEventListener("search", function () { renderCarOptions(); });
    if (els.carList) {
      els.carList.addEventListener("click", function (e) {
        var row = e.target.closest("[data-car-id]");
        if (!row) return;
        var car = carById(row.getAttribute("data-car-id"));
        if (!car) return;
        els.carSelect.value = car.id;
        selectCar(car.id, { scroll: false, method: "list" });
        /* 폭 치수가 없어 직접 입력이 필요한 차종만 시트를 열어 두고 입력칸으로 */
        if (car.quality === "partial" && !hasDims(car)) return;
        closeSheet();
      });
    }
    els.brandChips.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.brandChips, btn);
      renderCarOptions({ source: "chip" });
    });
    els.carSelect.addEventListener("change", function () {
      if (els.carSelect.value) {
        var car = carById(els.carSelect.value);
        selectCar(els.carSelect.value, { scroll: false });
        /* 폭 치수가 없어 직접 입력이 필요한 차종은 시트를 열어 둔 채 입력칸으로 */
        if (car && car.quality === "partial" && !hasDims(car)) return;
      } else {
        clearCarSelection();
      }
      closeSheet();
    });

    /* 시트 상태 칩 (3열·다인승) — 차량 정보 박스 안에서 바로 전환 */
    els.carInfo.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-seat-mode]");
      if (!btn) return;
      setSeatMode(btn.getAttribute("data-seat-mode"));
    });

    els.filterType.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.filterType, btn);
      state.filters.type = btn.dataset.type;
      /* v3.25 — 유형을 바꾸면 다른 유모차 무리로 간다: 자세도 자동(최적)으로 */
      if (resetPoseToAuto()) notePoseReset();
      syncUrl();
      renderResults();
      renderStrollerList();
    });
    els.filterWeight.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.filterWeight, btn);
      state.filters.maxWeight = btn.dataset.weight ? parseFloat(btn.dataset.weight) : null;
      if (resetPoseToAuto()) notePoseReset();
      updateFilterMore();
      syncUrl();
      renderResults();
      renderStrollerList();
    });
    if (els.filterSort) els.filterSort.addEventListener("change", function () {
      state.sort = normalizeSort(els.filterSort.value);
      syncUrl();
      renderResults();
    });
    els.filterPrice.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.filterPrice, btn);
      state.filters.maxPrice = btn.dataset.price ? parseFloat(btn.dataset.price) : null;
      if (resetPoseToAuto()) notePoseReset();
      updateFilterMore();
      syncUrl();
      renderResults();
      renderStrollerList();
    });
    if (els.filterCarrier) {
      els.filterCarrier.addEventListener("click", function (e) {
        var btn = e.target.closest(".chip");
        if (!btn) return;
        state.filters.carrierOnly = !state.filters.carrierOnly;
        if (resetPoseToAuto()) notePoseReset();
        syncUrl();
        renderFilterChips();
        renderResults();
        renderStrollerList();
      });
    }

    /*
     * 유모차 이름 검색 — 29종 중 모델명·브랜드명으로 즉시 필터 (검색 중에는 접지 않음)
     * v3.25 — 검색어를 치는 순간 시트 안 목록이 같이 갱신되고, 유모차가 바뀌면 자세는 자동(최적)으로.
     * Enter 는 매칭이 있을 때 결과로 바로 닫는다(applyFilterSheet = closeSheet + 결과로 스크롤).
     */
    if (els.strollerSearch) {
      var onStrollerSearch = function () {
        applyStrollerQuery(els.strollerSearch.value);
      };
      els.strollerSearch.addEventListener("input", onStrollerSearch);
      els.strollerSearch.addEventListener("search", onStrollerSearch);
      els.strollerSearch.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" && e.keyCode !== 13) return;
        e.preventDefault();
        applyStrollerQuery(els.strollerSearch.value);
        var info = strollerSearchInfo();
        /* 매칭이 있고 필터에 하나도 가려지지 않았으면 바로 결과로 — 가려져 있으면 남은
           `필터 풀고 찾기`를 누를 수 있게 시트를 열어 둔다(닫아 봐야 빈 화면) */
        if (!info.q || info.visible.length) applyFilterSheet();
      });
    }
    /* 시트 안 목록의 한 줄 탭 — 그 유모차로 맞추고 바로 닫힌다 */
    if (els.strollerList) {
      els.strollerList.addEventListener("click", function (e) {
        var row = e.target.closest("[data-stroller-id]");
        if (!row) return;
        pickStroller(row.getAttribute("data-stroller-id"));
      });
    }
    if (els.strollerClearFilters) {
      els.strollerClearFilters.addEventListener("click", clearStrollerFilters);
    }

    $("apply-custom").addEventListener("click", function () {
      if (applyCustom({ scroll: false })) closeSheet();
    });
    [els.customW, els.customD, els.customH].forEach(function (inp) {
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") applyCustom();
      });
      inp.addEventListener("input", saveCustomDims);
      inp.addEventListener("change", saveCustomDims);
    });

    els.results.addEventListener("click", function (e) {
      var startBtn = e.target.closest("#start-car-btn");
      if (startBtn) {
        openSheet("car");
        if (state.carId && !hasDims(carById(state.carId) || {})) switchMode("custom");
        return;
      }
      var verdictBtn = e.target.closest(".vpill");
      if (verdictBtn) {
        if (!verdictBtn.disabled) toggleVerdictFilter(verdictBtn.getAttribute("data-verdict"));
        return;
      }
      var detailBtn = e.target.closest("#verdict-detail");
      if (detailBtn) {
        var method = $("method");
        if (method) {
          method.open = true;
          if (typeof method.scrollIntoView === "function") {
            try { method.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (err) { /* 무시 */ }
          }
        }
        return;
      }
      var cmpBtn = e.target.closest("[data-cmp]");
      if (cmpBtn) {
        toggleCompare(cmpBtn.getAttribute("data-cmp"));
        return;
      }
      var saveBtn = e.target.closest(".btn--saveimg");
      if (saveBtn) {
        var saveId = saveBtn.getAttribute("data-stroller");
        var saveRow = findRow(saveId);
        if (!saveRow) {
          showToast("결과를 다시 불러온 뒤 시도해 주세요.");
          return;
        }
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        /* v3.62 — 이미지 저장도 그 카드의 자세(눕히기·세우기·90° 회전) 기준 도면·수치로 만든다 */
        var savePose = cardPoseOf(saveId);
        if (savePose.stance !== "auto" || savePose.rotated) saveRow = applyCardPoseToRow(saveRow, state.trunk, savePose);
        saveShareImage(saveRow, {
          trunk: state.trunk,
          trunkLabel: state.trunkLabel,
          carId: state.carId,
          cargoId: state.cargoId,
          cargos: currentCargoList(),
          pose: savePose.stance,
          rotated: savePose.rotated
        }).then(function () { saveBtn.disabled = false; });
        return;
      }
      var moreBtn = e.target.closest(".btn--more");
      if (moreBtn) {
        state.expanded = true;
        renderResults();
        return;
      }
      var viewBtn = e.target.closest(".diag-tab");
      if (viewBtn) {
        setPanelView(viewBtn.closest(".diag-panel"), viewBtn.getAttribute("data-view"), true);
        return;
      }
      var rotBtn = e.target.closest("[data-rot]");
      if (rotBtn) {
        var rotCard = rotBtn.closest(".stroller");
        var rotCardId = rotCard ? rotCard.getAttribute("data-id") : null;
        state.lastTouchedId = rotCardId;
        toggleRotated(rotCardId);
        return;
      }
      var poseBtn = e.target.closest("[data-pose]");
      if (poseBtn) {
        var poseCard = poseBtn.closest(".stroller");
        var poseCardId = poseCard ? poseCard.getAttribute("data-id") : null;
        state.lastTouchedId = poseCardId;
        setPose(poseBtn.getAttribute("data-pose"), poseCardId);
        return;
      }
      var buy = e.target.closest(".btn--coupang");
      if (buy) {
        track("click_coupang", {
          stroller_id: buy.dataset.stroller || "",
          stroller_name: strollerName(buy.dataset.stroller),
          car_id: state.carId || "custom",
          availability: buy.dataset.avail || "on"
        });
      }
      var placeholder = e.target.closest("button.btn--coupang");
      if (placeholder) {
        showToast("이 모델은 쿠팡 링크가 아직 없습니다. 검색어: " + placeholder.dataset.keyword);
        return;
      }
      var daangn = e.target.closest(".btn--daangn");
      if (daangn) {
        var dId = daangn.dataset.stroller || "";
        var dS = strollerById(dId);
        track("click_daangn", {
          stroller_id: dId,
          stroller_name: dS ? dS.brand + " " + dS.model : strollerName(dId),
          brand: dS ? dS.brand : "",
          model: dS ? dS.model : "",
          car_id: state.carId || "custom",
          verdict: daangn.dataset.verdict || "",
          availability: daangn.dataset.avail || "on",
          from: "card"
        });
      }
      var promo = e.target.closest(".promo-card");
      if (promo) {
        track("click_coupang", {
          stroller_id: "",
          stroller_name: "",
          car_id: state.carId || "custom",
          availability: "on",
          from: "promo_xmas",
          promo_id: promo.getAttribute("data-promo") || PROMO_XMAS.id
        });
      }
    });

    els.shareBtn.addEventListener("click", function () {
      shareNow();
    });

    /* 비교 바 · 비교 시트 */
    if (els.compareBtn) els.compareBtn.addEventListener("click", openCompare);
    if (els.compareClear) els.compareClear.addEventListener("click", clearCompare);
    if (els.compareClose) els.compareClose.addEventListener("click", closeCompare);
    if (els.compareBox) {
      els.compareBox.addEventListener("click", function (e) {
        if (e.target === els.compareBox) closeCompare();
      });
    }
    if (els.compareBody) {
      els.compareBody.addEventListener("click", function (e) {
        var buy = e.target.closest(".btn--coupang");
        if (buy) {
          track("click_coupang", {
            stroller_id: buy.dataset.stroller || "",
            stroller_name: strollerName(buy.dataset.stroller),
            car_id: state.carId || "custom",
            availability: buy.dataset.avail || "on",
            from: "compare"
          });
          if (buy.tagName === "BUTTON") {
            showToast("이 모델은 쿠팡 링크가 아직 없습니다. 검색어: " + buy.dataset.keyword);
          }
        }
      });
    }
    /* v3.64 — 푸터 '검증·수익 기준' 모달 */
    if (els.howOpen) els.howOpen.addEventListener("click", openHow);
    if (els.howClose) els.howClose.addEventListener("click", closeHow);
    if (els.howBox) {
      els.howBox.addEventListener("click", function (e) {
        if (e.target === els.howBox) closeHow();
      });
    }
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" && e.key !== "Esc") return;
        if (sheetIsOpen()) { closeSheet(); return; }
        if (els.howBox && !els.howBox.hidden) { closeHow(); return; }
        if (els.compareBox && !els.compareBox.hidden) closeCompare();
      });
    }

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      var resizeTimer = null;
      window.addEventListener("resize", function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(syncAllPanelHeights, 120);
      });
    }

    if ($("share-close")) $("share-close").addEventListener("click", closeShareBox);
    if (els.shareBox) {
      els.shareBox.addEventListener("click", function (e) {
        if (e.target === els.shareBox) closeShareBox();
      });
    }
  }

  function renderSearchHint() {
    if (!els.strollerSearchHint) return;
    var q = (state.query || "").trim();
    if (!q) { els.strollerSearchHint.textContent = ""; return; }
    var n = 0;
    DATA.strollers.forEach(function (s) { if (strollerMatchesQuery(s, q)) n++; });
    els.strollerSearchHint.textContent = n ? n + "종" : "없음";
  }

  /* ---------- v3.25 유모차 검색 UX (시트 안 목록 · 필터 충돌 안내 · 0건 제보) ---------- */

  /**
   * 지금 검색어로 매칭되는 유모차와, 그중 필터를 통과해 결과에 실제로 남는 유모차.
   * - matches: 검색어만 본 매칭(필터 무관)
   * - visible: 그중 유형/무게/가격·추가 쩸 필터를 통과한 것
   * - blockedBy: 가리고 있는 필터 이름
   */
  function strollerSearchInfo() {
    var q = (state.query || "").trim();
    var info = { q: q, matches: [], visible: [], hidden: [], blockedBy: [] };
    if (!q) return info;
    info.matches = strollerQueryMatches(q);
    /* 캐리어 필터는 트렁크 판정이 필요해서, 이미 그려 둔 결과 집합으로 확인한다 */
    var inResults = null;
    if (state.trunk && state.results) {
      inResults = {};
      ["roomy", "tight", "no", "unknown"].forEach(function (k) {
        (state.results[k] || []).forEach(function (row) { inResults[row.stroller.id] = true; });
      });
    }
    info.matches.forEach(function (s) {
      var blocked = filtersBlockingStroller(s, state.filters);
      if (!blocked.length && state.filters.carrierOnly && inResults && !inResults[s.id]) blocked = ["추가 짐"];
      if (blocked.length) {
        info.hidden.push(s);
        blocked.forEach(function (b) { if (info.blockedBy.indexOf(b) === -1) info.blockedBy.push(b); });
      } else {
        info.visible.push(s);
      }
    });
    return info;
  }

  /**
   * 검색어를 입력하면 바로 아래에 매칭 유모차 목록을 그린다 — 브랜드·모델명·유형·치수
   * 한 줄 탭 → 그 유모차로 검색어를 맞추고 시트를 닫는다. 필터 때문에 가려진 종이 있으면
   * `필터 풀고 찾기` 버튼을, 필터를 풀어도 0건이면 `유모차 제보하기` 를 띄운다.
   */
  function renderStrollerList() {
    var list = els.strollerList;
    if (!list) return;
    var info = strollerSearchInfo();
    var hint = els.strollerFilterHint;
    var report = els.strollerReport;

    function hideAll() {
      list.hidden = true;
      list.innerHTML = "";
      if (hint) hint.hidden = true;
      if (report) report.hidden = true;
    }

    if (!info.q || !info.matches.length) {
      hideAll();
      /* 필터를 풀어도 매칭이 0건이면 제보로 바로 이어진다 */
      if (info.q && report) {
        if (els.strollerReportQ) els.strollerReportQ.textContent = info.q;
        report.hidden = false;
      }
      return;
    }

    var single = info.matches.length === 1 ? info.matches[0].id : null;
    list.innerHTML = info.matches.map(function (s) {
      var blocked = filtersBlockingStroller(s, state.filters);
      var cur = single === s.id;
      var meta = s.type + " · " + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "cm · " +
        fmtNum(s.weight) + "kg";
      return '<button type="button" class="slist__row' + (cur ? " is-current" : "") +
        (blocked.length ? " is-blocked" : "") + '" data-stroller-id="' + escAttr(s.id) + '"' +
        ' role="option" aria-selected="' + (cur ? "true" : "false") + '">' +
        '<span class="slist__ico" aria-hidden="true">' + typeIcon(s.type) + "</span>" +
        '<span class="slist__text">' +
          '<span class="slist__name">' + escapeHtml(s.brand + " " + s.model) + "</span>" +
          '<span class="slist__meta">' + escapeHtml(meta) +
            (blocked.length ? ' · <em>' + escapeHtml(blocked.join("·")) + " 필터 제외</em>" : "") +
          "</span>" +
        "</span>" +
        (cur ? '<span class="slist__check" aria-hidden="true">✓</span>' : "") +
        "</button>";
    }).join("");
    list.hidden = false;

    var hiddenCount = info.matches.length - info.visible.length;
    if (hint) {
      hint.hidden = hiddenCount <= 0;
      if (hiddenCount > 0) {
        if (els.strollerFilterHintText) {
          els.strollerFilterHintText.textContent = "적용된 필터(" + info.blockedBy.join("·") +
            ") 때문에 " + hiddenCount + "종이 가려져 있어요";
        }
        if (els.strollerClearFilters) els.strollerClearFilters.textContent = "필터 풀고 찾기";
      }
    }
    if (report) report.hidden = true;
  }

  /** 검색어를 상태·URL·목록·결과에 반영 (입력할 때마다) — 유모차가 바뀌면 자세도 자동(최적)으로 */
  function applyStrollerQuery(raw) {
    var next = String(raw == null ? "" : raw).trim();
    if (next === state.query) return false;
    state.query = next;
    state.expanded = false;
    var poseReset = resetPoseToAuto();
    syncUrl();
    renderSearchHint();
    renderResults();
    renderStrollerList();
    updateFilterFoot();
    if (poseReset) notePoseReset();
    return true;
  }

  /** 자세·회전을 되돌렸을 때만 짧게 알린다(사용자가 고른 자세가 사라진 이유) — 바뀐 대상에 맞춰 문구를 바꾼다(v3.30) */
  function notePoseReset(kind) {
    var what = kind === "car" ? "차량" : kind === "cargo" ? "추가 짐" : "유모차";
    showToast(what + "을 바꿔 자세를 자동(최적)으로 되돌렸어요.");
  }

  /**
   * 시트 목록의 한 줄 탭 — 그 유모차로 검색어를 맞추고, 그 유모차를 가리던 필터만 풀고, 시트를 닫는다.
   * (결과가 0건이 되는 필터를 남겨 두면 "골랐는데 안 보이는" 일이 생긴다)
   */
  function pickStroller(id) {
    var s = strollerById(id);
    if (!s) return false;
    var label = strollerQueryLabel(s);
    var blocked = filtersBlockingStroller(s, state.filters);
    state.query = label;
    if (els.strollerSearch) els.strollerSearch.value = label;
    if (blocked.indexOf("유형") !== -1) state.filters.type = "전체";
    if (blocked.indexOf("무게") !== -1) state.filters.maxWeight = null;
    if (blocked.indexOf("가격") !== -1) state.filters.maxPrice = null;
    state.expanded = false;
    resetPoseToAuto();
    syncUrl();
    renderFilterChips();
    renderSearchHint();
    renderResults();
    /* 추가 짐(캐리어) 필터가 이 유모차를 결과에서 빼 버렸으면 그것도 풀고 다시 그린다 */
    if (state.filters.carrierOnly && state.trunk) {
      var shown = false;
      ["roomy", "tight", "no", "unknown"].forEach(function (k) {
        (state.results && state.results[k] || []).forEach(function (row) {
          if (row.stroller.id === s.id) shown = true;
        });
      });
      if (!shown) {
        state.filters.carrierOnly = false;
        blocked = blocked.concat(["추가 짐"]);
        syncUrl();
        renderFilterChips();
        renderResults();
      }
    }
    renderStrollerList();
    updateFilterFoot();
    track("select_stroller", { stroller_id: s.id, stroller_name: label, car_id: state.carId || "custom" });
    closeSheet();
    scrollToResults();
    showToast((blocked.length ? "필터(" + blocked.join("·") + ")를 풀고 " : "") + label + " 결과를 보여 드립니다.");
    return true;
  }

  /** `필터 풀고 찾기` — 유형/무게/가격/추가 필터만 초기화하고 검색어는 그대로 둔다 */
  function clearStrollerFilters() {
    var had = filterActiveCount();
    state.filters = { type: "전체", maxWeight: null, maxPrice: null, carrierOnly: false };
    state.expanded = false;
    resetPoseToAuto();
    syncUrl();
    renderFilterChips();
    renderSearchHint();
    renderResults();
    renderStrollerList();
    updateFilterFoot();
    track("clear_stroller_filters", { query: state.query, removed: had });
    showToast("필터를 풀고 ‘" + state.query + "’ 검색 결과를 보여 드립니다.");
    return true;
  }

  function restoreCustomDims() {
    var saved = loadCustomDims();
    if (!saved) return;
    if (saved.w) els.customW.value = saved.w;
    if (saved.d) els.customD.value = saved.d;
    if (saved.h) els.customH.value = saved.h;
  }

  /** URL 쿼리 → 화면 상태 복원 (차종·시트·추가 짐·필터·검색·비교) */
  function applyStateFromUrl() {
    var q;
    try {
      if (typeof location === "undefined") return false;
      q = stateFromQuery(location.search || "");
    } catch (e) { return false; }

    state.sort = q.sort;
    if (q.filters.type) state.filters.type = q.filters.type;
    if (q.strollerId) state.strollerId = q.strollerId;
    if (q.filters.maxWeight != null) state.filters.maxWeight = q.filters.maxWeight;
    if (q.filters.maxPrice != null) state.filters.maxPrice = q.filters.maxPrice;
    if (q.filters.carrierOnly) state.filters.carrierOnly = true;
    if (q.cargos !== null && q.cargos !== undefined) {
      setStateCargoList(q.cargos);
    } else if (q.cargoId) {
      setStateCargoList(q.cargoId === "none" ? [] : [{ id: q.cargoId, qty: 1 }]);
    }
    if (q.pose) state.pose = q.pose;
    if (q.rotated) state.rotated = true;
    /* v3.62 — 링크의 pose·rot 은 첫 렌더에서 ?stroller= 또는 히어로 카드 하나에만 적용한다 */
    if (q.cardPose !== null) {
      state.cardPose = q.cardPose;
      // Invalid scoped entries must never fall back to a global pose.
      if (!Object.keys(state.cardPose).length) { state.pose = "auto"; state.rotated = false; }
    } else if (q.pose || q.rotated) state.urlPosePending = { stance: q.pose || "auto", rotated: !!q.rotated };
    if (!currentCargoList().length) state.filters.carrierOnly = false;
    renderCargoChips();
    if (q.query) {
      state.query = q.query;
      if (els.strollerSearch) els.strollerSearch.value = q.query;
    }
    if (q.compare.length) state.compare = q.compare.slice(0, COMPARE_MAX);
    renderFilterChips();
    renderSearchHint();
    renderStrollerList();
    /* 링크로 들어온 화면에 상세 필터가 걸려 있으면 왜 결과가 좁은지 보이도록 펼쳐 둔다 */
    if (els.filterMore && detailFilterCount() > 0) els.filterMore.open = true;

    if (q.carId) {
      els.carSelect.value = q.carId;
      /* v3.30 — 링크에 실린 자세(pose·rot)는 공유한 화면 그대로 열어야 하므로 초기화하지 않는다 */
      selectCar(q.carId, { scroll: false, method: "deeplink", seat: q.seatModeId || null, keepPose: true });
      return true;
    }
    if (q.custom) {
      els.customW.value = String(q.custom.w);
      els.customD.value = String(q.custom.d);
      els.customH.value = String(q.custom.h);
      els.customOw.value = q.custom.ow != null ? String(q.custom.ow) : "";
      els.customOh.value = q.custom.oh != null ? String(q.custom.oh) : "";
      switchMode("custom");
      applyCustom({ scroll: false, method: "deeplink", keepPose: true });
      return true;
    }
    state.urlPosePending = null;
    renderCompareBar();
    return false;
  }

  function initUI() {
    if (els && els.results) return; // 중복 초기화 방지 (DOMContentLoaded + 스크립트 재주입)
    els = {
      ctrlCar: $("ctrl-car"),
      ctrlCarValue: $("ctrl-car-value"),
      ctrlCarDims: $("ctrl-car-dims"),
      ctrlCarAction: $("ctrl-car-action"),
      ctrlFilter: $("ctrl-filter"),
      ctrlFilterValue: $("ctrl-filter-value"),
      ctrlFilterCount: $("ctrl-filter-count"),
      ctrlCargo: $("ctrl-cargo"),
      ctrlCargoValue: $("ctrl-cargo-value"),
      seatQuick: $("seat-quick"),
      cargoChips: $("cargo-chips"),
      cargoBox: $("cargo-box"),
      cargoBoxIcon: $("cargo-box-icon"),
      cargoTotal: $("cargo-total"),
      cargoReset: $("cargo-reset"),
      applyFilter: $("apply-filter"),
      resetFilter: $("reset-filter"),
      method: $("method"),
      carSearch: $("car-search"),
      carSelect: $("car-select"),
      carList: $("car-list"),
      brandChips: $("brand-chips"),
      carInfo: $("car-info"),
      carPicker: $("car-picker"),
      customPanel: $("custom-panel"),
      modeList: $("mode-list"),
      modeCustom: $("mode-custom"),
      customW: $("custom-w"),
      customD: $("custom-d"),
      customH: $("custom-h"),
      customOw: $("custom-ow"),
      customOh: $("custom-oh"),
      strollerSearch: $("stroller-search"),
      strollerSearchHint: $("stroller-search-hint"),
      strollerList: $("stroller-list"),
      strollerFilterHint: $("stroller-filter-hint"),
      strollerFilterHintText: $("stroller-filter-hint-text"),
      strollerClearFilters: $("stroller-clear-filters"),
      strollerReport: $("stroller-report"),
      strollerReportQ: $("stroller-report-q"),
      filterType: $("filter-type"),
      filterWeight: $("filter-weight"),
      filterPrice: $("filter-price"),
      filterSort: $("filter-sort"),
      filterCarrier: $("filter-carrier"),
      filterMore: $("filter-more"),
      filterMoreLabel: $("filter-more-label"),
      filterMoreMeta: $("filter-more-meta"),
      typeGuide: $("type-guide"),
      typeGuideMain: $("type-guide-main"),
      typeGuideGrid: $("type-guide-grid"),
      typeGuideType: $("type-guide-type"),
      typeGuideTitle: $("type-guide-title"),
      typeGuidePeriod: $("type-guide-period"),
      typeGuideCount: $("type-guide-count"),
      typeGuideCar: $("type-guide-car"),
      typeGuideCountNum: $("type-guide-countnum"),
      typeGuideSentence: $("type-guide-sentence"),
      typeGuideSub: $("type-guide-sub"),
      filterHint: $("filter-hint"),
      results: $("results"),
      resultTitle: $("result-title"),
      resultSub: $("result-sub"),
      actionbar: $("actionbar"),
      actionbarSummary: $("actionbar-summary"),
      shareBtn: $("share-btn"),
      shareBox: $("share-fallback"),
      shareText: $("share-text"),
      shareStatus: $("share-status"),
      compareBar: $("comparebar"),
      compareCount: $("comparebar-count"),
      compareBtn: $("compare-btn"),
      compareClear: $("compare-clear"),
      compareBox: $("compare-modal"),
      compareSub: $("compare-sub"),
      compareBody: $("compare-body"),
      compareClose: $("compare-close"),
      howOpen: $("how-open"),
      howBox: $("how-modal"),
      howClose: $("how-close"),
      toast: $("toast"),
      dataBadge: $("data-badge"),
      statCars: $("stat-cars"),
      statStrollers: $("stat-strollers")
    };

    buildBrandList();
    renderBrandChips();
    renderCarOptions({ initial: true });
    renderFilterChips();
    renderCargoChips();
    restoreCustomDims();
    bindEvents();
    renderCtrlBar();

    /* URL 쿼리(?car= · seat= · cargo= · 필터 · 검색 · 비교)로 들어오면 그 상태를 그대로 복원 */
    var restored = applyStateFromUrl();
    if (!restored) renderResults();
    schedulePromoExpiry();

    if (els.dataBadge) {
      els.dataBadge.textContent = "차 " + DATA.meta.carCount + "종 · 유모차 " + DATA.meta.strollerCount + "종";
    }
    /* 히어로 카운터도 데이터 수에 맞춰 (차종·유모차 추가 시 자동 반영) */
    if (els.statCars) els.statCars.textContent = String(DATA.meta.carCount);
    if (els.statStrollers) els.statStrollers.textContent = String(DATA.meta.strollerCount);
  }

  if (typeof document !== "undefined" && typeof window !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initUI);
    } else {
      initUI();
    }
  }

  return {
    CARRIER: CARRIER,
    CARGO_PRESETS: CARGO_PRESETS,
    DEFAULT_CARGO_ID: DEFAULT_CARGO_ID,
    MAX_CARGO_TOTAL: MAX_CARGO_TOTAL,
    normalizeCargoList: normalizeCargoList,
    cargoListTotal: cargoListTotal,
    sameCargoList: sameCargoList,
    cargoListLabel: cargoListLabel,
    cargoCtrlSummary: cargoCtrlSummary,
    cargoBadgeSummary: cargoBadgeSummary,
    resolveCargoListOpt: resolveCargoListOpt,
    expandCargoInstances: expandCargoInstances,
    evaluateCargos: evaluateCargos,
    COMPARE_MAX: COMPARE_MAX,
    CUSTOM_STORE_KEY: CUSTOM_STORE_KEY,
    strollerById: strollerById,
    strollerMatchesQuery: strollerMatchesQuery,
    strollerHaystack: strollerHaystack,
    strollerQueryMatches: strollerQueryMatches,
    strollerQueryLabel: strollerQueryLabel,
    filtersBlockingStroller: filtersBlockingStroller,
    TYPE_GUIDE: TYPE_GUIDE,
    guideCarDisplayName: guideCarDisplayName,
    typeFitSummary: typeFitSummary,
    typeGuideLines: typeGuideLines,
    BRAND_EN: BRAND_EN,
    compactSearch: compactSearch,
    buildCompareRows: buildCompareRows,
    buildQueryFromState: buildQueryFromState,
    parseQuery: parseQuery,
    stateFromQuery: stateFromQuery,
    parseCustomDims: parseCustomDims,
    disclosureHTML: disclosureHTML,
    PROMO_XMAS: PROMO_XMAS,
    promoXmasActive: promoXmasActive,
    promoBannerHTML: promoBannerHTML,
    schedulePromoExpiry: schedulePromoExpiry,
    compareButtonHTML: compareButtonHTML,
    cargoById: cargoById,
    activeCargoById: activeCargoById,
    resolveCargoOpt: resolveCargoOpt,
    cargoCardName: cargoCardName,
    cargoBadgeName: cargoBadgeName,
    TIGHT_NOTE: TIGHT_NOTE,
    REAL_BUFFER_CM: REAL_BUFFER_CM,
    REAL_BUFFER_DEFAULT_CM: REAL_BUFFER_DEFAULT_CM,
    realBufferCm: realBufferCm,
    fitMargin: fitMargin,
    verdictMeta: verdictMeta,
    hasDims: hasDims,
    seatModesOf: seatModesOf,
    defaultSeatMode: defaultSeatMode,
    seatModeById: seatModeById,
    trunkForSeatMode: trunkForSeatMode,
    seatModeHTML: seatModeHTML,
    evaluateFit: evaluateFit,
    evaluateFitWithCargo: evaluateFitWithCargo,
    POSE_OPTIONS: POSE_OPTIONS,
    normalizePose: normalizePose,
    poseLabel: poseLabel,
    posePerms: posePerms,
    stanceOf: stanceOf,
    rotateFit: rotateFit,
    checkOpening: checkOpening,
    carrierOrientations: carrierOrientations,
    evaluateCarrier: evaluateCarrier,
    carrierPlace: carrierPlace,
    carrierFitsOtherOrientation: carrierFitsOtherOrientation,
    matchesFilters: matchesFilters,
    purchaseState: purchaseState,
    isBuyable: isBuyable,
    availabilityLabel: availabilityLabel,
    pickHero: pickHero,
    sortByFit: sortByFit,
    sortByPreference: sortByPreference,
    buildResults: buildResults,
    buildShareText: buildShareText,
    shareUrl: shareUrl,
    SITE_URL: SITE_URL,
    DEFAULT_TITLE: DEFAULT_TITLE,
    pageTitleFor: pageTitleFor,
    syncTitle: syncTitle,
    commentFor: commentFor,
    renderPlanSVG: renderPlanSVG,
    PLAN_PHOTO: PLAN_PHOTO,
    planPhotoKey: planPhotoKey,
    planPhotoFor: planPhotoFor,
    panelSlideHeight: panelSlideHeight,
    syncPanelHeight: syncPanelHeight,
    setPose: setPose,
    setRotated: setRotated,
    setView: setView,
    renderRearSVG: renderRearSVG,
    worldRefs: worldRefs,
    PLAN_PAD: PLAN_PAD,
    REAR_PAD: REAR_PAD,
    rearGeometry: rearGeometry,
    archWidth: archWidth,
    frameKindFor: frameKindFor,
    bodyTypeFor: bodyTypeFor,
    REAR_BODY_STYLE: REAR_BODY_STYLE,
    figureHTML: figureHTML,
    openingNoteHTML: openingNoteHTML,
    openingWarnHTML: openingWarnHTML,
    trunkSillStep: trunkSillStep,
    sillClearHeight: sillClearHeight,
    summaryHTML: summaryHTML,
    verdictFilterLabel: verdictFilterLabel,
    VERDICT_FILTER_KEYS: VERDICT_FILTER_KEYS,
    fmtNum: fmtNum,
    fmtPrice: fmtPrice,
    track: track,
    /* PNG 저장·공유 카드 */
    CARD_W: CARD_W,
    CARD_H: CARD_H,
    FONT_STACK: FONT_STACK,
    shareCardMeta: shareCardMeta,
    shareCardFileName: shareCardFileName,
    svgForRaster: svgForRaster,
    svgWithInlineAssets: svgWithInlineAssets,
    TRUNK_PHOTO: TRUNK_PHOTO,
    ITEM_PHOTO: ITEM_PHOTO,
    CARGO_CUTOUT: CARGO_CUTOUT,
    cargoCutoutKind: cargoCutoutKind,
    cargoFaceCuts: cargoFaceCuts,
    CARGO_FACE_CUTS: CARGO_FACE_CUTS,
    CARGO_KIND_FACE_CUTS: CARGO_KIND_FACE_CUTS,
    cargoRearCutout: cargoRearCutout,
    cargoPlanCutout: cargoPlanCutout,
    planCargoPhoto: planCargoPhoto,
    rearCutout: rearCutout,
    strollerOrientation: strollerOrientation,
    stroller3dProjection: stroller3dProjection,
    stroller3dModel: stroller3dModel,
    stroller3dSVG: stroller3dSVG,
    strollerBodyAxes: strollerBodyAxes,
    STROLLER_WHEEL_END: STROLLER_WHEEL_END,
    STROLLER_CUTOUT: STROLLER_CUTOUT,
    STROLLER_TYPE_KEYS: STROLLER_TYPE_KEYS,
    strollerTypeKey: strollerTypeKey,
    strollerCutout: strollerCutout,
    stanceOf: stanceOf,
    CUT_FIT_MAX: CUT_FIT_MAX,
    CUT_FILL_ALPHA: CUT_FILL_ALPHA,
    DIAG_TONE: DIAG_TONE,
    cutPhotoFit: cutPhotoFit,
    PLAN_CUT_BY_STANCE: PLAN_CUT_BY_STANCE,
    PLAN_CUT_BY_STANCE_TRIKE: PLAN_CUT_BY_STANCE_TRIKE,
    planStrollerTop: planStrollerTop,
    planStrollerTopVector: planStrollerTopVector,
    cardImageFit: cardImageFit,
    renderShareCard: renderShareCard,
    paintShareCard: paintShareCard,
    drawShareCard: paintShareCard,
    saveShareImage: saveShareImage,
    saveImageButtonHTML: saveImageButtonHTML,
    shareOrDownloadCard: shareOrDownloadCard,
    COUPANG_SUBID_DEFAULT: COUPANG_SUBID_DEFAULT,
    coupangWithSubId: coupangWithSubId,
    coupangHref: coupangHref,
    coupangButtonHTML: coupangButtonHTML,
    daangnQuery: daangnQuery,
    daangnSearchUrl: daangnSearchUrl,
    daangnButtonHTML: daangnButtonHTML,
    REPORT_URL: REPORT_URL,
    availabilityBadgeHTML: availabilityBadgeHTML,
    strollerCardHTML: strollerCardHTML
  };
});
