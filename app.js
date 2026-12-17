/*
 * 트렁크핏 v3 — 판정 로직 + 트렁크 도면(SVG: 뒤에서 보기·위에서 보기) + 화면
 * ------------------------------------------------------------
 * 순수 로직(evaluateFit / evaluateCarrier / buildResults)과 도면 생성기
 * (renderRearSVG / renderPlanSVG / renderHeightSVG)는 Node 테스트에서 그대로 씁니다.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.STF = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var DATA = root.STF_DATA || (typeof require !== "undefined" ? require("./data.js") : null);
  var EPS = 0.05;
  /*
   * 실사용 팽창 마진(cm) — 공식 접이 치수에 드러나지 않는 시트 쿠션·캐노피·안전바·바퀴 돌출.
   * 실사용자 피드백 "시트 등으로 인해 공식 치수보다 실제 부피가 더 커서 공간을 더 차지한다" 반영.
   *  - 디럭스·절충형 5cm / 휴대용 3cm (유형이 없으면 보수적으로 5cm)
   *  - 모든 여유 ≥ margin → roomy(여유 적재), 0 이상이지만 margin 미만 → tight(빠듯함), 하나라도 < 0 → no
   */
  var REAL_BUFFER_CM = { "디럭스": 5, "절충형": 5, "휴대용": 3 };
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

  var PERM_INDEX = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0]
  ];
  var AXIS_KO = { w: "폭", d: "깊이", h: "높이" };
  var TYPE_ORDER = ["디럭스", "절충형", "휴대용"];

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
      seatMode: mode ? { id: mode.id, label: mode.label } : null
    };
  }

  /**
   * 접은 유모차를 6방향으로 돌려 트렁크에 들어가는지 본다.
   * 반환: { status:'fit'|'no'|'unknown', rating:'roomy'|'tight'|'no'|null,
   *         clearance, clear:{w,d,h}, perm:{w,d,h}, margin, deficit, missPerm, missAxis,
   *         openingWarning, openingOk, opening:{w,h}, need:[a,b] }
   *
   * rating 은 유모차 유형별 실사용 마진(margin) 기준:
   *   모든 여유 ≥ margin → roomy / 0 이상이지만 margin 미만 → tight / 하나라도 < 0 → no
   */
  function evaluateFit(trunk, item) {
    var margin = realBufferCm(item);
    if (!hasDims(trunk) || !hasDims(item)) {
      return {
        status: "unknown", rating: null, clearance: null, clear: null, perm: null, margin: margin,
        deficit: null, missPerm: null, missAxis: null,
        openingWarning: false, openingOk: null, opening: null, need: null
      };
    }

    var dims = [item.w, item.d, item.h];
    var best = null;
    var miss = null;

    for (var i = 0; i < PERM_INDEX.length; i++) {
      var p = PERM_INDEX[i];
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
        missAxis: miss ? miss.axis : null,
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
      missAxis: null,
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
   *  - 옆 공간: (트렁크 폭 − 유모차 폭) × 트렁크 깊이  ← 유모차 옆 통로 전체
   *  - 앞 공간: 트렁크 폭 × (트렁크 깊이 − 유모차 깊이) ← 유모차 앞쪽 전체
   * 두 사각형 중 하나에 캐리어 바닥면이 (돌려서) 들어가고 높이도 남으면 적재 가능.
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
    var best = null;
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
            if (!best ||
                cand.h < best.h - 1e-9 ||
                (Math.abs(cand.h - best.h) < 1e-9 &&
                 Math.min(cand.roomW, cand.roomD) > Math.min(best.roomW, best.roomD))) {
              best = cand;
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
   */
  function carrierPlace(trunk, perm, carrier, inset) {
    if (!carrier || carrier.status !== "fit" || !perm) return null;
    var i = typeof inset === "number" && isFinite(inset) && inset > 0 ? inset : 0;
    var fp = carrier.footprint;
    var freeW = trunk.w - perm.w;                 // 유모차 오른쪽 빈 폭
    if (carrier.strip === "side") {
      var roomW = freeW - i;
      var x = i + perm.w + (roomW - fp.w) / 2;
      x = Math.max(i + perm.w, Math.min(x, trunk.w - fp.w));
      return { x: x, y: (trunk.d - fp.d) / 2, w: fp.w, d: fp.d };
    }
    /* 앞(2열 등받이 쪽) 공간 — 탑뷰에서는 유모차 위쪽 띠, 가로로는 오른쪽 빈 폭에 둔다 */
    var sd = trunk.d - perm.d;
    var x2 = perm.w + Math.max(0, (freeW - fp.w) / 2);
    x2 = Math.min(x2, Math.max(0, trunk.w - fp.w));   // 오른쪽 벽을 넘지 않게
    var roomD = Math.max(0, sd - i);
    var y2 = Math.max(0, (roomD - fp.d) / 2);
    return { x: x2, y: y2, w: fp.w, d: fp.d };
  }

  /** 유모차 이름 검색 — 모델명·브랜드명에 검색어(띄어쓰기 토큰 모두)가 들어 있으면 매칭 */
  function strollerMatchesQuery(stroller, q) {
    q = String(q == null ? "" : q).trim().toLowerCase();
    if (!q) return true;
    if (!stroller) return false;
    var hay = (stroller.brand + " " + stroller.model).toLowerCase();
    var tokens = q.split(/\s+/);
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] && hay.indexOf(tokens[i]) === -1) return false;
    }
    return true;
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
  function buildResults(trunk, strollers, filters) {
    filters = filters || {};
    var cargo;
    if (filters.cargo !== undefined) {
      cargo = filters.cargo && filters.cargo.id !== "none" ? filters.cargo : null;
    } else {
      cargo = activeCargoById(filters.cargoId || DEFAULT_CARGO_ID);
    }
    var pool = strollers.filter(function (s) { return matchesFilters(s, filters); });
    var roomy = [], tight = [], no = [], unknown = [];
    var carrierBlocked = 0;

    pool.forEach(function (s) {
      var fit = evaluateFit(trunk, s);
      var carrier = cargo ? evaluateCarrier(trunk, fit.perm, cargo) : evaluateCarrier(trunk, null, cargoById("none"));
      var row = {
        stroller: s,
        fit: fit,
        cargo: cargo,
        carrier: carrier,
        carrierAlt: cargo && carrier.status === "no" ? carrierFitsOtherOrientation(trunk, s, fit.perm, cargo) : false
      };

      if (fit.status === "unknown") { unknown.push(row); return; }
      if (filters.carrierOnly && cargo && carrier.status !== "fit") {
        if (fit.status === "fit") carrierBlocked++;
        return;
      }

      if (fit.status === "fit" && fit.rating === "roomy") roomy.push(row);
      else if (fit.status === "fit") tight.push(row);
      else no.push(row);
    });

    roomy.sort(sortByFit);
    tight.sort(sortByFit);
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

  function buildCompareRows(ids, trunk, cargoId) {
    var out = [];
    var seen = {};
    var list = Array.isArray(ids) ? ids : [];
    var cargo = activeCargoById(cargoId || DEFAULT_CARGO_ID);
    for (var i = 0; i < list.length && out.length < COMPARE_MAX; i++) {
      var id = list[i];
      if (!id || seen[id]) continue;
      var s = strollerById(id);
      if (!s) continue;
      seen[id] = true;
      var fit = evaluateFit(trunk, s);
      var carrier = cargo ? evaluateCarrier(trunk, fit.perm, cargo)
        : evaluateCarrier(trunk, null, cargoById("none"));
      out.push({
        stroller: s,
        fit: fit,
        cargo: cargo,
        carrier: carrier,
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
    if (fit.status === "unknown") return "폭 치수 미확인 — 직접 입력하면 바로 판정";
    if (fit.rating === "no") {
      return AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족 — 어떤 방향으로도 들어가지 않음";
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

  var DIAG_TONE = {
    roomy: { fill: "rgba(4,120,87,.10)", stroke: "#047857", ink: "#065F46" },
    tight: { fill: "rgba(217,119,6,.12)", stroke: "#D97706", ink: "#92400E" },
    no: { fill: "rgba(220,38,38,.10)", stroke: "#DC2626", ink: "#991B1B" }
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
  var PLAN_PAD = { l: 34, r: 24, t: 16, b: 58 };
  var PLAN_MAXW = 312, PLAN_MAXH = 286;
  var REAR_PAD = { l: 16, r: 24, t: 9, b: 34 };
  var REAR_MAXW = 328, REAR_MAXH = 262;
  var SIDE_PAD = { l: 4, r: 40, t: 14, b: 12 };
  var SIDE_MAXH = 118;

  var WORLD = null;
  function worldRefs() {
    if (WORLD) return WORLD;
    var cars = (DATA && DATA.cars) || [];
    var strollers = (DATA && DATA.strollers) || [];
    var wallT = 5.4, topRim = 4.6;
    var maxOuterW = 0, maxTop = 0, maxBot = 0, maxDefD = 0, maxAnyD = 0, maxDrawW = 0;
    var maxStrollerW = 0, maxStrollerD = 0, maxStrollerH = 0;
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
      maxDrawW = Math.max(maxDrawW, round1(drawW + st.side * 2));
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

    /* 위에서 보기 — 차체 외곽 폭과 기본 시트 상태 최대 깊이(+실사용 여유) */
    var planW = Math.max(round1(maxOuterW + 5), round1(11 + maxStrollerW + 5 + 3));
    var planD = Math.max(round1(maxDefD + 5), round1(maxStrollerD + 5));
    var planScale = Math.min(
      (PLAN_MAXW - PLAN_PAD.l - PLAN_PAD.r) / planW,
      (PLAN_MAXH - PLAN_PAD.t - PLAN_PAD.b) / planD
    );
    /* 뒤에서 보기 — 측면 라인까지 포함한 차체 폭, 루프·범퍼 높이 */
    var rearW = Math.max(maxDrawW || round1(maxOuterW + wallT * 2 + 24), round1(wallT + 11 + maxStrollerW + 5 + 2));
    var rearTop = Math.max(maxTop, round1(maxStrollerH + 5 + 1.8));
    var rearBot = maxBot;
    var rearScale = Math.min(
      (REAR_MAXW - REAR_PAD.l - REAR_PAD.r) / rearW,
      (REAR_MAXH - REAR_PAD.t - REAR_PAD.b) / round1(rearTop + rearBot)
    );
    var sideScale = SIDE_MAXH / Math.max(maxTop, round1(maxStrollerH));
    WORLD = {
      planW: planW, planD: planD, planScale: planScale,
      rearW: rearW, rearTop: rearTop, rearBot: rearBot, rearScale: rearScale,
      maxHeight: Math.max(maxTop, round1(maxStrollerH)), sideScale: sideScale,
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

  /** 위에서 본 접힌 유모차 — 세이지 캐노피 + 다크 프레임 + 바퀴 네 짝 */
  function planStrollerTop(cx, cy, cw, ch, compact, box) {
    var C = CARC;
    var a = [];
    var w0 = Math.max(1.4, Math.min(cw, ch) * 0.075);
    var rx0 = Math.max(1, Math.min(3, Math.min(cw, ch) * 0.06));
    /* 유모차 바퀴 4짝 */
    [[0.14, 0.16], [0.86, 0.16], [0.14, 0.88], [0.86, 0.88]].forEach(function (pt) {
      a.push('<circle cx="' + f(cx + cw * (pt[0] - 0.5)) + '" cy="' + f(cy + ch * (pt[1] - 0.5)) + '" r="' + f(w0) +
        '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.6" data-el="plan-wheel"/>');
    });
    /* 접힌 차체 — 세이지 캐노피(위) + 시트(아래) */
    var bw = cw * 0.66, bh = ch * 0.62;
    var bx0 = cx - bw / 2, by0 = cy - bh / 2 - ch * 0.04;
    a.push('<rect x="' + f(bx0) + '" y="' + f(by0) + '" width="' + f(bw) + '" height="' + f(bh) +
      '" rx="' + f(Math.min(rx0 * 1.6, bw * 0.16)) + '" fill="' + C.sage + '" stroke="' + C.sageLo + '" stroke-width="0.7" data-el="plan-stroller-canopy"/>');
    a.push('<path d="M' + f(bx0 + bw * 0.06) + " " + f(by0 + bh * 0.52) + "H" + f(bx0 + bw * 0.94) +
      '" stroke="' + C.sageLo + '" stroke-width="0.6" opacity=".7"/>');
    a.push('<rect x="' + f(bx0 + bw * 0.1) + '" y="' + f(by0 + bh * 0.62) + '" width="' + f(bw * 0.8) + '" height="' + f(bh * 0.28) +
      '" rx="' + f(Math.min(rx0, bw * 0.1)) + '" fill="' + C.sageHi + '" opacity=".75"/>');
    /* 손잡이 — 입구 쪽 가로 바 */
    a.push('<path d="M' + f(cx - cw * 0.3) + " " + f(cy + ch * 0.3) + "H" + f(cx + cw * 0.3) +
      '" stroke="' + C.frame + '" stroke-width="' + f(Math.max(1.6, Math.min(cw, ch) * 0.05)) + '" stroke-linecap="round" data-el="plan-stroller-handle"/>');
    /* 프레임 연결 */
    a.push('<path d="M' + f(cx - cw * 0.28) + " " + f(cy + ch * 0.28) + "L" + f(bx0 + bw * 0.18) + " " + f(by0 + bh * 0.86) +
      "M" + f(cx + cw * 0.28) + " " + f(cy + ch * 0.28) + "L" + f(bx0 + bw * 0.82) + " " + f(by0 + bh * 0.86) +
      '" stroke="' + C.frame + '" stroke-width="' + f(Math.max(0.7, Math.min(cw, ch) * 0.022)) + '" stroke-linecap="round" opacity=".9"/>');
    if (!compact && cw > 40) {
      a.push('<path d="M' + f(bx0 + bw * 0.12) + " " + f(by0 + bh * 0.16) + "H" + f(bx0 + bw * 0.88) +
        '" stroke="rgba(255,255,255,.35)" stroke-width="0.9" stroke-linecap="round"/>');
    }
    return a.join("");
  }

  /** 위에서 본 추가 짐 — 골드 하드캐리어(리브) · 네이비 기저귀 가방 · 올리브 웨건 */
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

  /**
   * 트렁크 바닥 평면 도면 (위에서 보기)
   *  - 고정 축척: 모든 차종 같은 cm→px 배율 · 같은 캔버스 → 큰 차는 크게, 짧은 트렁크는 짧게
   *  - 트렁크 입구(뒤)를 캔버스 하단 기준선에 고정하고 깊이는 위(2열 등받이)로 뻗는다
   *  - 뒤에서 보기와 같은 디자인 언어의 저대비(0.14~0.28) 배경 일러스트:
   *      차체 외곽·펜더 라인·뒷범퍼 곡선·테일램프 코너(plan-body/plan-trim),
   *      2열(3열) 시트 등받이 두께·6:4 분할·헤드레스트 윗면·바닥 매트 리브(plan-interior)
   *  - 적재 cm 비례 좌표(data-box·data-el="real-buffer" 등)는 v3.14와 100% 동일
   * opts: { compact, tone, carrier(적재 성공 시에만 그림) }
   */
  function renderPlanSVG(trunk, item, fit, opts) {
    opts = opts || {};
    if (!hasDims(trunk) || !fit) return "";
    var perm = fit.perm || fit.missPerm;
    if (!perm) return "";

    var compact = !!opts.compact;
    var toneKey = opts.tone || (fit.status === "no" ? "no" : fit.rating);
    var tone = DIAG_TONE[toneKey] || DIAG_TONE.roomy;
    var carrier = opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;

    var W = worldRefs();
    var aw = archWidth(trunk);
    var marginCm = round1(fitMargin(item, fit));
    var outerW = round1(trunk.w + aw * 2);
    /* 실사용 점선 버퍼(+margin)까지 잘리지 않게 도면 범위를 margin 만큼 더 잡는다 */
    var innerW = Math.max(outerW, round1(aw + perm.w + marginCm + (fit.status === "no" ? 3 : 0)));
    var innerD = Math.max(trunk.d, round1(perm.d + marginCm));

    /* 고정 캔버스 — 위에서 보기·뒤에서 보기 모두 전 차종 같은 크기
       (콤팩트 카드는 수치 글자가 없어 위·아래 여백만 줄인다 — 배율은 그대로) */
    var PAD = PLAN_PAD;
    var padT = compact ? 10 : PAD.t;
    var padB = compact ? 12 : PAD.b;
    var vw = PAD.l + PAD.r + W.planW * W.planScale;
    var s = W.planScale;
    var availW = vw - PAD.l - PAD.r;
    /* 기준 캔버스를 넘는 입력(직접 입력한 특대 차량)만 배율을 줄여 안전하게 담는다 */
    if (innerW * s > availW) s = availW / innerW;

    /* 트렁크 입구(뒤)가 캔버스 하단 기준선 — 깊은 차는 위로 길게, 짧은 차는 짧게.
       캔버스 세로는 그 차의 실제 깊이에 맞춰 자르고(빈 공간 없음), 배율은 전 차종 공통이라
       깊이 차이가 곧 그려지는 길이 차이가 된다 */
    var farD = innerD;
    var vh = padT + farD * s + padB;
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

    var gridId = nextId("pf");
    var hatchId = nextId("ph");
    var shellId = nextId("pb");
    var studioId = nextId("ps");
    var seatId = nextId("pe");
    var bumpId = nextId("pp");
    var out = [];
    out.push('<svg class="diag" viewBox="0 0 ' + f(vw) + " " + f(vh) + '" width="100%" style="max-width:' + f(vw) +
      'px" preserveAspectRatio="xMidYMid meet" role="img" data-view="plan" aria-label="' +
      escAttr(planLabel(trunk, perm, fit, carrier)) + '">');

    out.push("<defs>");
    out.push('<pattern id="' + gridId + '" width="' + (compact ? 9 : 11) + '" height="' + (compact ? 9 : 11) +
      '" patternUnits="userSpaceOnUse"><path d="M11 0H0V11" fill="none" stroke="' + DIAG.grid +
      '" stroke-width="0.6" /></pattern>');
    out.push('<pattern id="' + hatchId + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">' +
      '<path d="M0 0V6" stroke="rgba(203,213,225,.3)" stroke-width="1.1" /></pattern>');
    out.push('<linearGradient id="' + shellId + '" x1="0.1" y1="0" x2="0.6" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.bodyHi + '"/><stop offset="0.5" stop-color="' + CARC.bodyMid + '"/>' +
      '<stop offset="1" stop-color="' + CARC.bodyLo + '"/></linearGradient>');
    /* 패널 CSS 그라디언트(--studio-1→--studio-2, 세로)와 같은 방향·같은 색으로 맞춰
       도면 사각형 경계가 이음선처럼 보이지 않게 한다 (v3.16 마무리) */
    out.push('<linearGradient id="' + studioId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + DIAG.studioTop + '"/><stop offset="1" stop-color="' + DIAG.studioBot + '"/></linearGradient>');
    out.push('<linearGradient id="' + seatId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.charcoalHi + '"/><stop offset="0.6" stop-color="' + CARC.charcoal + '"/>' +
      '<stop offset="1" stop-color="' + CARC.charcoalLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + bumpId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.bumpHi + '"/><stop offset="1" stop-color="' + CARC.bumpLo + '"/></linearGradient>');
    out.push("</defs>");

    /* 스튜디오 라이트 배경 — 흰 카드 위에 놓이는 밝은 도면 */
    /* 배경은 패널 CSS 그라디언트에 맡긴다 — 사각형을 칠하면 도면 경계에 이음선이 생긴다 */
    out.push('<rect x="0" y="0" width="' + f(vw) + '" height="' + f(vh) + '" fill="none" data-el="studio"/>');

    /* 차체 외곽(펜더·측면 라인·뒷범퍼) — 바닥 rect 보다 뒤에 깔리는 배경 레이어 */
    var ill = planIllustration(trunk, {
      bx: bx, by: by, fw: fw, fd: fd, entranceY: entranceY, s: s,
      aw: aw, bandW: bandW, ux: ux, bandR: bandR, compact: compact,
      st: bst, bodyType: bodyType, shellId: shellId, seatId: seatId, bumpId: bumpId,
      three: !!(trunk.seatMode && /세움/.test(String(trunk.seatMode.label || "")))
    });
    out.push(ill.body);

    /* 트렁크 바닥 */
    out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(fw) + '" height="' + f(fd) +
      '" rx="3" fill="' + DIAG.floor + '" data-el="floor" data-cm-w="' + f(outerW) + '" />');
    out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(fw) + '" height="' + f(fd) +
      '" rx="3" fill="url(#' + gridId + ')" />');

    /* 실내 일러스트 — 2열(3열) 시트 등받이·헤드레스트·매트 리브 (바닥 위, 박스보다 뒤) */
    out.push(ill.interior);

    /* 트렁크 입구 실(문턱) 트림 + 래치 힌트 — 뒤에서 보기와 같은 톤의 일러스트 디테일 */
    var sillH = Math.min(5.5, fd * 0.1);
    out.push('<rect x="' + f(bx) + '" y="' + f(by + fd - sillH) + '" width="' + f(fw) + '" height="' + f(sillH) +
      '" rx="2" fill="' + CARC.rubber + '" stroke="' + CARC.charcoalHi + '" stroke-width="0.7" data-el="plan-sill"/>');
    out.push('<rect x="' + f(bx + fw / 2 - 5) + '" y="' + f(by + fd - sillH * 0.62) + '" width="10" height="' + f(Math.max(2, sillH * 0.34)) +
      '" rx="1.2" fill="' + CARC.charcoalHi + '" data-el="plan-latch"/>');

    /* 차체 트림 — 뒷범퍼 곡선·테일램프 코너 (바닥 밖) */
    out.push(ill.trim);

    /* 휠하우스 돌출 음영 — 바닥 좌우 가장자리를 따라 */
    if (aw > 0) {
      [true, false].forEach(function (isLeft) {
        var xOut = isLeft ? bx : bx + fw;
        var xIn = isLeft ? bx + aw * s : bx + fw - aw * s;
        var dir = isLeft ? 1 : -1;
        var y0 = by + Math.min(2.5, fd * 0.05) * 0.5;
        var y1 = by + fd - Math.min(2.5, fd * 0.05) * 0.5;
        var r = Math.min(aw * s * 0.75, 9);
        var d = "M" + f(xOut) + " " + f(y0) + "H" + f(xIn - dir * r) +
          "Q" + f(xIn) + " " + f(y0) + " " + f(xIn) + " " + f(y0 + r) +
          "V" + f(y1 - r) +
          "Q" + f(xIn) + " " + f(y1) + " " + f(xIn - dir * r) + " " + f(y1) +
          "H" + f(xOut) + "Z";
        out.push('<path d="' + d + '" fill="url(#' + seatId + ')"/>');
        out.push('<path d="' + d + '" fill="url(#' + hatchId + ')" stroke="rgba(203,213,225,.35)" stroke-width="0.8" data-el="plan-arch"/>');
        // 내측 돌출면 강조
        out.push('<path d="M' + f(xIn) + " " + f(y0 + r) + "V" + f(y1 - r) + '" stroke="rgba(203,213,225,.45)" stroke-width="1"/>');
      });
    }

    /* 유모차 실측 박스 — 왼쪽 휠하우스 내측(ux)·트렁크 입구(아래)에서 margin/2 안쪽으로.
       여유가 margin/2 보다 좁은 빠듯한 변에서는 실측 박스가 벽 밖으로 나가지 않게 안쪽에 붙인다 */
    var boxX = ux + mpx / 2;
    if (bandR - pw < boxX) boxX = Math.max(ux, bandR - pw);
    var boxY = entranceY - mpx / 2 - pd;
    /* 들어가는(여유·빠듯) 경우에는 실측 박스가 2열 등받이를 넘지 않게 안쪽에 붙이고,
       불가(깊이 부족)일 때만 2열 등받이 쪽으로 넘쳐 나오는 모습을 그대로 보여 준다 */
    if (fit.status !== "no" && boxY < by) boxY = by;
    var boxR = boxX + pw;
    /* 실사용 체감 부피 점선 버퍼 — 총 크기 (실측 변 + margin), 왼쪽 벽·입구에서 시작해 오른쪽·2열 등받이 쪽으로만 뻗는다 */
    var bufX = ux;
    var bufY = by + fd - pd - mpx;
    var bufW = pw + mpx;
    var bufH = pd + mpx;
    var bufRight = bufX + bufW;

    /* 남는 공간 (옆 / 앞) — 유모차 실측 박스 바깥 */
    var rightW = Math.max(0, trunk.w - perm.w) * s;
    var frontD = Math.max(0, trunk.d - perm.d) * s;
    var bandStroke = toneKey === "no" ? "rgba(251,113,133,.45)" : "rgba(126,157,173,.45)";
    var carrierStrip = carrier ? carrier.strip : null;
    if (fit.status !== "no" && rightW > 0.5 && carrierStrip !== "side") {
      out.push('<rect x="' + f(boxR) + '" y="' + f(boxY) + '" width="' + f(Math.max(0, bandR - boxR)) + '" height="' + f(pd) +
        '" fill="rgba(15,23,42,.04)" stroke="' + bandStroke + '" stroke-width="0.8" stroke-dasharray="3 3" />');
    }
    if (fit.status !== "no" && frontD > 0.5 && carrierStrip !== "front") {
      out.push('<rect x="' + f(ux) + '" y="' + f(by) + '" width="' + f(bandW) + '" height="' + f(Math.max(0, boxY - by)) +
        '" fill="rgba(15,23,42,.04)" stroke="' + bandStroke + '" stroke-width="0.8" stroke-dasharray="3 3" />');
    }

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
        /* 컬러 추가 짐 일러스트 — 골드 캐리어 / 네이비 가방 / 올리브 웨건 */
        out.push(planCarrierTop(cx + cw / 2, cy + ch / 2, cw, ch, carrier, compact));
        out.push('<rect x="' + f(cx) + '" y="' + f(cy) + '" width="' + f(cw) + '" height="' + f(ch) +
          '" rx="2.5" fill="none" stroke="' + DIAG.carrier + '" stroke-width="1.1" stroke-dasharray="4 2.5" opacity=".75"' +
          ' data-el="carrier" data-cm-x="' + f(round1(place.x)) + '" data-cm-y="' + f(round1(place.y)) +
          '" data-cargo-id="' + escAttr(carrier.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
          '" data-cargo-spec="' + escAttr(carrier.spec || "") + '" />');
        if (!compact && cw > 30 && ch > 20) {
          out.push('<text x="' + f(cx + cw / 2) + '" y="' + f(cy + ch / 2 + (ch > 30 ? -1 : 3.2)) + '" text-anchor="middle" font-size="8.5" fill="' +
            DIAG.carrier + '" data-el="cargo-label">' + escAttr(cargoName) + '</text>');
          if (ch > 26) {
            out.push('<text x="' + f(cx + cw / 2) + '" y="' + f(cy + ch / 2 + 8.4) + '" text-anchor="middle" font-size="6.8" fill="' +
              DIAG.dim + '" data-el="cargo-spec">' + escAttr(carrier.spec || "") + '</text>');
          }
        } else if (cw > 10 && ch > 8) {
          out.push(carrierGlyph(cx + cw / 2, cy + ch / 2, Math.min(cw, ch) * 0.5, DIAG.carrier, 0.9));
        }
      }
    }

    /* 유모차 */
    out.push('<rect x="' + f(boxX) + '" y="' + f(boxY) + '" width="' + f(pw) + '" height="' + f(pd) +
      '" rx="3" fill="' + tone.fill + '" stroke="' + tone.stroke + '" stroke-width="1.2" data-box="plan-stroller" data-cm-x="' + f(round1((boxX - ux) / s)) + '" />');
    /* 컬러 유모차 윗면 — 세이지 캐노피 + 다크 프레임 + 바퀴 */
    if (pw > 10 && pd > 10) {
      out.push(planStrollerTop(boxX + pw / 2, boxY + pd / 2, pw, pd, compact));
    }
    if (!compact && pw > 42 && pd > 26) {
      out.push('<text x="' + f(boxX + 5) + '" y="' + f(boxY + 12) + '" font-size="9" fill="#FFFFFF" stroke="' + tone.stroke +
        '" stroke-width="2.4" paint-order="stroke" font-weight="700">' + fmtNum(perm.w) + " × " + fmtNum(perm.d) + '</text>');
    }

    /* 트렁크 외곽(벽) */
    out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(fw) + '" height="' + f(fd) +
      '" rx="3" fill="none" stroke="' + DIAG.wall + '" stroke-width="3" />');
    out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(fw) + '" height="' + f(fd) +
      '" rx="3" fill="none" stroke="' + (toneKey === "no" ? tone.stroke : DIAG.frame) + '" stroke-width="1" />');

    /* 치수 표기 */
    if (!compact) {
      // 남는 공간 숫자 (캐리어가 그려진 경우 칩으로 대신 표시)
      // 주황 점선 버퍼 바깥에 글자가 들어갈 자리가 있으면 그 안 가운데에, 없으면 점선과 겹치지 않게 외벽 오른쪽에 둔다
      if (!carrier && rightW >= 20) {
        var rTxt = "+" + fmtNum(trunk.w - perm.w);
        var zoneR = bandR - bufRight;
        if (zoneR >= rTxt.length * 4.9 + 1.5) {
          out.push('<text x="' + f((bufRight + bandR) / 2) + '" y="' + f(boxY + pd / 2 + 3) +
            '" text-anchor="middle" font-size="8.5" fill="' + DIAG.dim + '" data-el="free-w">' + rTxt + "</text>");
        } else if (fit.status !== "no") {
          out.push('<text x="' + f(Math.min(bx + fw + sp + 3, vw - rTxt.length * 5 - 3)) + '" y="' + f(boxY + pd / 2 + 3) +
            '" font-size="8.5" fill="' + DIAG.dim + '" data-el="free-w">' + rTxt + "</text>");
        }
      }
      if (!carrier && frontD >= 18) {
        var dTxt = "+" + fmtNum(trunk.d - perm.d);
        var zoneD = bufY - by;
        if (zoneD >= 11) {
          out.push('<text x="' + f(ux + bandW / 2) + '" y="' + f((by + bufY) / 2 + 3) +
            '" text-anchor="middle" font-size="8.5" fill="' + DIAG.dim + '" data-el="free-d">' + dTxt + "</text>");
        } else if (fit.status !== "no") {
          // 세로가 빠듯해 버퍼 위에 자리가 없으면 2열 등받이 라벨 오른쪽에 붙여 점선과 겹치지 않게 한다
          out.push('<text x="' + f(bx + fw / 2 + 34) + '" y="' + f(Math.min(by, bufY) - 8) +
            '" font-size="8.5" fill="' + DIAG.dim + '" data-el="free-d">' + dTxt + "</text>");
        }
      }
      // 바닥 폭 (휠하우스 사이, 아래) — 범퍼 띠 아래로 내려 차체와 겹치지 않게
      var footY = entranceY + (ill.bumperPx || 0) + 2;
      out.push('<path d="M' + f(ux) + " " + f(footY + 7) + "H" + f(ux + bandW) + '" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<path d="M' + f(ux) + " " + f(footY + 4) + "v5M" + f(ux + bandW) + " " + f(footY + 4) +
        'v5" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<text x="' + f(ux + bandW / 2) + '" y="' + f(footY + 17) + '" text-anchor="middle" font-size="8.5" fill="' +
        DIAG.dim + '">바닥 폭 ' + fmtNum(trunk.w) + "cm · 휠하우스 사이</text>");
      // 깊이 (왼쪽) — 차체 펜더 바깥에 세워 바닥·차체와 겹치지 않게
      var dX = bx - sp - 7;
      out.push('<path d="M' + f(dX) + " " + f(by) + "V" + f(by + fd) + '" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<path d="M' + f(dX + 3) + " " + f(by) + "h5M" + f(dX + 3) + " " + f(by + fd) +
        'h5" stroke="' + DIAG.dim + '" stroke-width="0.7" />');
      out.push('<text x="' + f(dX - 5) + '" y="' + f(by + fd / 2) + '" text-anchor="middle" font-size="8.5" fill="' + DIAG.dim +
        '" transform="rotate(-90 ' + f(dX - 5) + " " + f(by + fd / 2) + ')">깊이 ' + fmtNum(trunk.d) + "cm</text>");

      // 앞(2열 등받이) / 뒤(트렁크 입구) 방향 라벨 — 점선 버퍼 위로 겹치지 않게 그 위에
      var farY = Math.min(by, bufY);
      out.push('<text x="' + f(bx + fw / 2) + '" y="' + f(farY - 8) + '" text-anchor="middle" font-size="8.5" font-weight="700" fill="' + DIAG.ink + '">▲ 2열 등받이</text>');
      out.push('<text x="' + f(bx + fw / 2) + '" y="' + f(footY + 29) + '" text-anchor="middle" font-size="8.5" font-weight="700" fill="' + DIAG.ink + '">▼ 트렁크 입구 (뒤)</text>');
      // 안 들어갈 때 사유 (모서리 스탬프)
      if (fit.status === "no") {
        var rsn = AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
        var rw = rsn.length * 5.4 + 6;
        out.push('<rect x="' + f(bx + fw - rw - 2) + '" y="' + f(by + 3) + '" width="' + f(rw) + '" height="13" rx="3" fill="#FFFFFF" stroke="' + tone.stroke + '" stroke-width="0.8"/>');
        out.push('<text x="' + f(bx + fw - 5) + '" y="' + f(by + 12) + '" text-anchor="end" font-size="8.5" fill="' +
          tone.stroke + '" font-weight="700">' + rsn + '</text>');
      }
    }

    out.push("</svg>");
    return out.join("");
  }

  /**
   * 위에서 보기 배경 일러스트 — 뒤에서 보기(rearIllustration)와 같은 디자인 언어
   *   body     : 좌우 펜더·측면 라인 · 트렁크 상단(2열 등받이 뒤판) 실루엣
   *   trim     : 뒷범퍼 곡선 · 테일램프 코너
   *   interior : 2열(3열) 시트 등받이 두께 · 6:4 분할 · 헤드레스트 윗면 · 카고 매트 리브 · 내장재 곡선
   * cx 의 좌표는 renderPlanSVG 가 만든 픽셀값을 그대로 받아 쓰기만 한다(적재 좌표와 무관).
   */
  function planIllustration(trunk, cx) {
    var bx = cx.bx, by = cx.by, fw = cx.fw, fd = cx.fd, entranceY = cx.entranceY;
    var s = cx.s, aw = cx.aw, bandW = cx.bandW, compact = !!cx.compact, st = cx.st;
    var out = { body: "", trim: "", interior: "" };
    var sp = st.side * s;          // 측면(펜더) 두께 px
    var topY = by, botY = entranceY;
    var C = CARC;

    /* ---------- ① 차체 외곽 — 펄화이트 바디 + 좌우 펜더·측면 라인 ---------- */
    var bh = Math.max(4, st.bumper * s * 0.85);   // 범퍼 띠 두께 px
    var bt = botY + bh * 0.75;                    // 차체(범퍼) 아래 끝
    var lx = bx - sp, rx = bx + fw + sp;          // 뒤쪽 최대 폭(펜더)
    var w0 = sp * 0.16;                           // 상단은 살짝 좁게(2열 등받이 쪽으로)
    var cr = Math.min(sp * 1.2, 11);              // 뒤 모서리 곡률
    var shell = "M" + f(bx - w0) + " " + f(topY) +
      "C" + f(bx - sp * 0.5) + " " + f(topY + fd * 0.18) + " " + f(lx) + " " + f(topY + fd * 0.44) + " " + f(lx) + " " + f(botY - fd * 0.12) +
      "Q" + f(lx) + " " + f(bt) + " " + f(lx + cr) + " " + f(bt) +
      "H" + f(rx - cr) +
      "Q" + f(rx) + " " + f(bt) + " " + f(rx) + " " + f(botY - fd * 0.12) +
      "C" + f(rx) + " " + f(topY + fd * 0.44) + " " + f(bx + fw + sp * 0.5) + " " + f(topY + fd * 0.18) + " " + f(bx + fw + w0) + " " + f(topY) +
      "Z";
    var bodyFill = cx.shellId ? 'url(#' + cx.shellId + ')' : C.bodyMid;
    out.body = '<g data-el="plan-body" data-body-type="' + cx.bodyType + '" opacity="1">' +
      '<path d="' + shell + '" fill="' + bodyFill + '" stroke="' + C.bodyEdge + '" stroke-width="1"/>' +
      /* 옆면 곡면 하이라이트 — 뒤 모서리에서 펜더를 따라 */
      '<path d="M' + f(bx - sp * 0.82) + " " + f(botY - fd * 0.34) + "Q" + f(bx - sp * 0.55) + " " + f(botY - fd * 0.1) + " " + f(bx - sp * 0.2) + " " + f(botY - 1) +
        "M" + f(bx + fw + sp * 0.82) + " " + f(botY - fd * 0.34) + "Q" + f(bx + fw + sp * 0.55) + " " + f(botY - fd * 0.1) + " " + f(bx + fw + sp * 0.2) + " " + f(botY - 1) +
        '" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" data-el="plan-fender"/>' +
      /* 상단 어깨선(2열 등받이 뒤 차체) */
      '<path d="M' + f(bx - w0) + " " + f(topY) + "H" + f(bx + fw + w0) +
        '" stroke="' + C.bodyDeep + '" stroke-width="1" stroke-linecap="round"/>' +
      /* 펜더 볼륨 — 좌우 바깥 띠 */
      '<path d="M' + f(lx + sp * 0.12) + " " + f(topY + fd * 0.14) + "V" + f(botY - fd * 0.16) +
        "M" + f(rx - sp * 0.12) + " " + f(topY + fd * 0.14) + "V" + f(botY - fd * 0.16) +
        '" stroke="rgba(148,163,184,.35)" stroke-width="' + f(Math.max(0.8, sp * 0.18)) + '" stroke-linecap="round"/>' +
      "</g>";

    /* ---------- ② 범퍼 띠 · 테일램프 코너 · 래치 노치 ---------- */
    var bL = lx + cr * 0.55, bR = rx - cr * 0.55;
    var bump = "M" + f(bL) + " " + f(botY) + "H" + f(bR) +
      "V" + f(bt - cr * 0.5) + "Q" + f(bR) + " " + f(bt) + " " + f(bR - cr * 0.5) + " " + f(bt) +
      "H" + f(bL + cr * 0.5) + "Q" + f(bL) + " " + f(bt) + " " + f(bL) + " " + f(bt - cr * 0.5) + "Z";
    var lampH2 = Math.min(fd * 0.16, 11 * s);
    var lampW2 = Math.max(2.6, sp * 0.6);
    var lamp = function (dir) {
      var x0 = dir < 0 ? bx - sp * 0.8 : bx + fw + sp * 0.2;
      return '<rect x="' + f(x0) + '" y="' + f(botY - lampH2 - bh * 0.35) + '" width="' + f(lampW2) + '" height="' + f(lampH2) +
        '" rx="' + f(lampW2 * 0.34) + '" fill="' + C.lampMid + '" stroke="' + C.lampLo + '" stroke-width="0.7" data-el="plan-tail-lamp"/>' +
        '<rect x="' + f(x0 + lampW2 * 0.22) + '" y="' + f(botY - lampH2 - bh * 0.35 + lampH2 * 0.16) + '" width="' + f(lampW2 * 0.56) + '" height="' + f(lampH2 * 0.24) +
        '" rx="' + f(lampW2 * 0.16) + '" fill="rgba(255,236,238,.75)"/>';
    };
    out.trim = '<g data-el="plan-trim" opacity="1">' +
      '<path d="' + bump + '" fill="url(#' + cx.bumpId + ')" stroke="' + C.bumpLo + '" stroke-width="0.8" data-el="plan-bumper"/>' +
      /* 실버 스키드플레이트 */
      '<rect x="' + f((bL + bR) / 2 - (bR - bL) * 0.17) + '" y="' + f(bt - bh * 0.86) + '" width="' + f((bR - bL) * 0.34) + '" height="' + f(bh * 0.5) +
        '" rx="' + f(bh * 0.16) + '" fill="' + C.skid + '" stroke="' + C.skidLo + '" stroke-width="0.5"/>' +
      /* 리플렉터 */
      '<rect x="' + f(bL + (bR - bL) * 0.08) + '" y="' + f(bt - bh * 0.66) + '" width="' + f((bR - bL) * 0.09) + '" height="' + f(bh * 0.26) +
        '" rx="' + f(bh * 0.1) + '" fill="#B91C1C"/>' +
      '<rect x="' + f(bR - (bR - bL) * 0.17) + '" y="' + f(bt - bh * 0.66) + '" width="' + f((bR - bL) * 0.09) + '" height="' + f(bh * 0.26) +
        '" rx="' + f(bh * 0.1) + '" fill="#B91C1C"/>' +
      '<path d="M' + f(bL + 2) + " " + f(botY + bh * 0.34) + "H" + f(bR - 2) +
        '" stroke="rgba(255,255,255,.28)" stroke-width="0.9" stroke-linecap="round"/>' +
      lamp(-1) + lamp(1) +
      "</g>";

    /* ---------- ③ 실내 — 시트 등받이·헤드레스트·매트 리브 (다크 차콜) ---------- */
    var a = [];
    /* 시트 등받이 두께 — 트렁크 안쪽(상단)에 깊이 방향으로 */
    var seatD = cx.three ? Math.min(26, Math.max(12, trunk.d * 0.36)) : Math.min(18, Math.max(9, trunk.d * 0.18));
    var seatPx = seatD * s;
    var inset = Math.min(2.4, trunk.w * 0.03) * s;
    var topIn = Math.min((2.2 + trunk.w * 0.035) * s, fw * 0.1);
    a.push('<path d="M' + f(bx + inset) + " " + f(by + seatPx + topIn * 0.25) +
      "L" + f(bx + topIn + inset * 0.4) + " " + f(by + topIn * 0.1) +
      "H" + f(bx + fw - topIn - inset * 0.4) +
      "L" + f(bx + fw - inset) + " " + f(by + seatPx + topIn * 0.25) + "Z" +
      '" fill="url(#' + cx.seatId + ')" stroke="' + C.charcoalHi + '" stroke-width="0.8" data-el="plan-seat" data-seat-rows="' + (cx.three ? 3 : 2) + '"/>');
    /* 등받이 이음선 — 뒤에서 보기 seat-seam 과 같은 언어 */
    a.push('<path d="M' + f(bx + inset + 1) + " " + f(by + seatPx * 0.62) + "H" + f(bx + fw - inset - 1) +
      '" stroke="rgba(148,163,184,.4)" stroke-width="0.7" data-el="plan-seat-seam"/>');
    /* 등받이 앞 모서리 하이라이트 */
    a.push('<path d="M' + f(bx + inset) + " " + f(by + seatPx) + "H" + f(bx + fw - inset) +
      '" stroke="rgba(203,213,225,.65)" stroke-width="1.2" stroke-linecap="round" data-el="plan-seat-edge"/>');
    /* 6:4 분할선 */
    var splitX2 = bx + inset + (fw - inset * 2) * 0.58;
    a.push('<path d="M' + f(splitX2) + " " + f(by + seatPx * 0.16) + "V" + f(by + seatPx * 0.92) +
      '" stroke="rgba(148,163,184,.55)" stroke-width="0.9" stroke-dasharray="2.6 2.2" data-el="plan-seat-split"/>');
    /* 헤드레스트 윗면 — 시트 등받이 밴드 안쪽에 2~3개 */
    var rows2 = cx.three ? 2 : (cx.bodyType === "kei" ? 2 : 3);
    var seg2 = (fw - inset * 2) / rows2;
    var hw2 = Math.min(seg2 * 0.56, 22 * s);
    var hh2 = Math.max(3, seatPx * 0.52);
    for (var r2 = 0; r2 < rows2; r2++) {
      var hx2 = bx + inset + seg2 * (r2 + 0.5);
      a.push('<rect x="' + f(hx2 - hw2 / 2) + '" y="' + f(by + seatPx * 0.2) + '" width="' + f(hw2) + '" height="' + f(hh2) +
        '" rx="' + f(hh2 * 0.42) + '" fill="' + C.charcoalHi + '" stroke="#55616E" stroke-width="0.7" data-el="plan-headrest"/>');
    }
    /* 카고 매트 리브 — 입구에서 시트 등받이까지 세로줄 */
    var ribs2 = compact ? 4 : 7;
    var ribTop = by + seatPx + 1.5 * s;
    for (var i2 = 1; i2 < ribs2; i2++) {
      var t2 = i2 / ribs2;
      var xb2 = bx + inset * 0.6 + (fw - inset * 1.2) * t2;
      var xt2 = bx + topIn * 0.7 + (fw - topIn * 1.4) * t2;
      a.push('<path d="M' + f(xb2) + " " + f(entranceY - 2.5 * s) + "L" + f(xt2) + " " + f(ribTop) +
        '" stroke="rgba(148,163,184,.32)" stroke-width="0.8" data-el="plan-mat-rib"/>');
    }
    /* 휠하우스 내장재 곡선 — 벽 안쪽으로 사라지는 곡선 (뒤에서 보기 arch-trim 과 같은 언어) */
    [-1, 1].forEach(function (side2) {
      var xo = side2 < 0 ? bx : bx + fw;
      var xi = side2 < 0 ? bx + aw * s : bx + fw - aw * s;
      var k1 = side2 < 0 ? 1 : -1;
      a.push('<path d="M' + f(xo) + " " + f(entranceY - fd * 0.14) +
        "Q" + f(xo + k1 * aw * s * 0.55) + " " + f(topY + fd * 0.46) + " " + f(xi) + " " + f(topY + fd * 0.24) +
        '" fill="none" stroke="rgba(203,213,225,.4)" stroke-width="1" data-el="plan-arch-trim"/>');
    });
    out.interior = '<g data-el="plan-interior" opacity="1">' + a.join("") + "</g>";
    out.bumperPx = bt - botY;
    return out;
  }

  function planLabel(trunk, perm, fit, carrier) {
    var base = "트렁크 바닥 " + fmtNum(trunk.w) + "×" + fmtNum(trunk.d) + "cm 도면, 접은 유모차 " +
      fmtNum(perm.w) + "×" + fmtNum(perm.d) + "cm 배치";
    if (fit.status === "no") return base + ", " + AXIS_KO[fit.missAxis] + " " + fmtNum(fit.deficit) + "cm 부족";
    if (carrier) return base + ", " + cargoCardName(carrier) + " 함께 적재";
    return base;
  }

  /** 높이 단면(정면) 도면 */
  function renderHeightSVG(trunk, item, fit, opts) {
    opts = opts || {};
    if (!hasDims(trunk) || !fit) return "";
    var perm = fit.perm || fit.missPerm;
    if (!perm) return "";

    var compact = !!opts.compact;
    var toneKey = opts.tone || (fit.status === "no" ? "no" : fit.rating);
    var tone = DIAG_TONE[toneKey] || DIAG_TONE.roomy;

    var colW = compact ? 26 : 32;
    /* 고정 축척 — 뒤에서 보기·위에서 보기와 같은 원칙. 바닥선을 캔버스 하단 기준선에
       맞추고 높이는 data.js 전 차종 최대 높이(worldRefs().maxHeight)로 잡아,
       낮은 트렁크(아반떼 55cm)는 짧게, 높은 트렁크(카니발 108cm)는 길게 그립니다. */
    var WF = worldRefs();
    var extH = Math.max(trunk.h, perm.h);
    var s = Math.min(WF.sideScale, (SIDE_MAXH - 2) / extH);
    var vw = SIDE_PAD.l + colW + SIDE_PAD.r;
    var vh = SIDE_PAD.t + WF.maxHeight * WF.sideScale + SIDE_PAD.b;
    var baseY = vh - SIDE_PAD.b;
    var padT = SIDE_PAD.t;
    var hPx = trunk.h * s;
    var phPx = perm.h * s;
    var x = SIDE_PAD.l;
    var gridId = nextId("hg");

    var out = [];
    out.push('<svg class="diag diag--side" viewBox="0 0 ' + f(vw) + " " + f(vh) + '" width="100%" style="max-width:' + f(vw) +
      'px" preserveAspectRatio="xMidYMid meet" role="img" aria-label="트렁크 높이 ' + fmtNum(trunk.h) +
      'cm 단면, 유모차 높이 ' + fmtNum(perm.h) + 'cm">');
    out.push("<defs>");
    out.push('<pattern id="' + gridId + '" width="9" height="9" patternUnits="userSpaceOnUse">' +
      '<path d="M9 0H0V9" fill="none" stroke="' + DIAG.grid + '" stroke-width="0.6" /></pattern>');
    out.push("</defs>");

    /* 트렁크 단면 */
    out.push('<rect x="' + f(x) + '" y="' + f(baseY - hPx) + '" width="' + f(colW) + '" height="' + f(hPx) +
      '" rx="2" fill="' + DIAG.floor + '" />');
    out.push('<rect x="' + f(x) + '" y="' + f(baseY - hPx) + '" width="' + f(colW) + '" height="' + f(hPx) +
      '" rx="2" fill="url(#' + gridId + ')" />');

    /* 유모차 높이 */
    var blockTop = baseY - phPx;
    out.push('<rect x="' + f(x) + '" y="' + f(blockTop) + '" width="' + f(colW) + '" height="' + f(phPx) +
      '" rx="2" fill="' + tone.fill + '" stroke="' + tone.stroke + '" stroke-width="1.5" />');

    /* 트렁크 벽 */
    out.push('<rect x="' + f(x) + '" y="' + f(baseY - hPx) + '" width="' + f(colW) + '" height="' + f(hPx) +
      '" rx="2" fill="none" stroke="' + DIAG.wall + '" stroke-width="2.6" />');

    /* 바닥선 */
    out.push('<path d="M' + f(x - 4) + " " + f(baseY) + "H" + f(x + colW + 4) + '" stroke="' + DIAG.dim +
      '" stroke-width="1" />');

    var room = round1(trunk.h - perm.h);
    var labelX = x + colW + 4;

    /* 높이 여유 */
    if (room > 0.05) {
      out.push('<path d="M' + f(x) + " " + f(blockTop) + "H" + f(x + colW) + '" stroke="' + tone.stroke +
        '" stroke-width="0.9" stroke-dasharray="3 2.5" />');
      if (!compact) {
        out.push('<text x="' + f(labelX) + '" y="' + f(Math.max(blockTop - 2, padT + 6)) + '" font-size="8.5" fill="' +
          tone.ink + '" font-weight="700">+' + fmtNum(room) + "</text>");
      }
    }

    /* 개구부 높이 경고선 — 내부 높이보다 낮아 실제로 걸리는 차만 */
    if (typeof trunk.openingH === "number" && trunk.openingH < trunk.h - 0.05) {
      var oy = baseY - trunk.openingH * s;
      out.push('<path d="M' + f(x - 5) + " " + f(oy) + "H" + f(x + colW + 3) + '" stroke="' + DIAG.opening +
        '" stroke-width="1" stroke-dasharray="4 2.5" />');
      if (!compact) {
        var ty = oy + 3;
        if (room > 0.05 && Math.abs(oy - blockTop) < 11) ty = oy + 12;
        out.push('<text x="' + f(labelX) + '" y="' + f(ty) + '" font-size="8" fill="' + DIAG.opening + '">입구 ' +
          fmtNum(trunk.openingH) + "</text>");
      }
    }

    if (!compact) {
      out.push('<text x="' + f(x + colW / 2) + '" y="' + f(Math.max(padT - 3, baseY - hPx - 4)) + '" text-anchor="middle" font-size="8.5" fill="' +
        DIAG.dim + '">' + fmtNum(trunk.h) + "</text>");
      out.push('<text x="' + f(x + colW / 2) + '" y="' + f(baseY + 10) + '" text-anchor="middle" font-size="8" fill="' +
        DIAG.dim + '">높이</text>');
    }

    out.push("</svg>");
    return out.join("");
  }

  /* ---------------- 후면 뷰(Rear View — 트렁크 뒤에서 본 실제 모습) ---------------- */

  var REAR_SEGMENTS = {
    sedan: { ko: "세단", label: "트렁크 리드", radius: 2.4 },
    suv: { ko: "SUV", label: "테일게이트", radius: 3.2 },
    van: { ko: "MPV", label: "테일게이트", radius: 3.6 },
    kei: { ko: "경차", label: "해치", radius: 2.6 }
  };

  /*
   * 차체 타입 5종 — 실제 차의 뒷모습은 차급마다 다릅니다.
   *   세단(해치백·왜건 포함) / 소형 SUV / 중형·대형 SUV / MPV / 경차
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
    kei: { h: 17, flare: 2.6, topInset: 5, r: 3.4, glass: true, hinge: "strut" }
  };
  var GATE_MAX_H = 35;   // 캔버스 위쪽에 미리 비워 두는 최대 문 높이(cm)

  /** 차급(segment) → 차체 타입 5종 */
  function bodyTypeFor(trunk) {
    trunk = trunk || {};
    var seg = String(trunk.segment == null ? "" : trunk.segment);
    if (seg.indexOf("경차") !== -1) return "kei";
    if (seg.indexOf("MPV") !== -1 || seg.indexOf("미니밴") !== -1 || seg.indexOf("밴") !== -1) return "van";
    if (seg.indexOf("SUV") !== -1 || seg.indexOf("RV") !== -1) {
      return (seg.indexOf("소형") !== -1 || seg.indexOf("준중형") !== -1) ? "suvS" : "suvM";
    }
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


  function rearLabel(trunk, perm, fit, carrier, g) {
    var base = "트렁크 뒤에서 본 모습, 휠하우스 사이 폭 " + fmtNum(trunk.w) + "cm · 높이 " + fmtNum(trunk.h) +
      "cm, 접은 유모차 " + fmtNum(perm.w) + " × " + fmtNum(perm.h) + "cm";
    if (fit.status === "no") {
      var parts = [];
      if (g.overW > 0.05) parts.push("폭 " + fmtNum(g.overW) + "cm 넘침");
      if (g.overH > 0.05) parts.push("높이 " + fmtNum(g.overH) + "cm 초과");
      return base + ", " + (parts.join(" · ") || "적재 불가");
    }
    if (g.apertureH != null && g.apertureH < trunk.h - 0.05) base += ", 트렁크 입구 높이 " + fmtNum(g.apertureH) + "cm";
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
    var carrier = opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;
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
    var hatch = bodyType === "sedan" && /해치|왜건/.test(String(trunk.segment || opts.segment || ""));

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
    /* 차체 일러스트가 들어갈 자리 — 고정 축척(Fixed World Scale)
       v3.15: 차종마다 배율을 맞추지 않고, data.js 전 차종 범위로 뽑은 하나의 cm→px 배율
       (worldRefs().rearScale)과 고정 캔버스를 씁니다. 차체는 가로 중앙 + 바닥 기준선에
       맞춰 놓이므로 아반떼(높이 55)·스파크는 아담하게, 팰리세이드·카니발(높이 80~108)은
       높고 크게 그려집니다. 기준을 넘는 입력(직접 입력한 특대 차)만 배율을 줄입니다. */
    var WF = worldRefs();
    var contentL = -bst.side;
    var contentR = Math.max(drawW + bst.side, wallT + aw + perm.w + marginCm + 2);
    var contentW = round1(contentR - contentL);
    var PADR = REAR_PAD;
    var padTpx = compact ? 4 : PADR.t;
    var padBpx = compact ? 8 : PADR.b;
    var vw = PADR.l + PADR.r + WF.rearW * WF.rearScale;
    var s = WF.rearScale;
    var availW = vw - PADR.l - PADR.r;
    if (contentW * s > availW) s = availW / contentW;
    /* 열린 테일게이트가 올라갈 자리 — 배율은 그대로 두고 캔버스 위쪽만 비운다 */
    var lidPx = GATE_MAX_H * s;
    var yBase = padTpx + lidPx + yTop * s;
    var vh = yBase + WF.rearBot * s + padBpx;
    var originX = PADR.l + (availW - contentW * s) / 2 - contentL * s;
    var padB = 0;
    var bottomPx = padBpx;

    var X = function (cm) { return originX + cm * s; };
    var fy = function (v) { return yBase - v * s; };

    var cavL = wallT, cavR = wallT + bodyW;
    var bandL = cavL + aw, bandR = bandL + w;
    /* 탑뷰(renderPlanSVG)와 같은 기준: 유모차는 왼쪽 휠하우스 내측(bandL)에서 margin/2 안쪽에 둔다.
       여유가 margin/2 보다 좁으면 실측 박스가 오른쪽 휠하우스 밖으로 나가지 않게 안쪽에 붙인다 */
    var boxL = bandL + marginCm / 2;
    if (bandR - perm.w < boxL) boxL = Math.max(bandL, bandR - perm.w);
    var boxR = boxL + perm.w;

    var idBody = nextId("rb");
    var idArch = nextId("ra");
    var idHatch = nextId("rh");
    var idRose = nextId("ro");
    var idGrid = nextId("rg");
    var idDepth = nextId("rd");
    var idClipBox = nextId("rx");
    var idShell = nextId("rs");
    var idGlass = nextId("rl");
    var idBump = nextId("rp");
    var idPanel = nextId("rn");
    var idClipOpen = nextId("rc");
    var idStudio = nextId("st");
    var idShade = nextId("sd");
    var idGateShade = nextId("gs");
    var idGateInner = nextId("gi");
    var idSeat = nextId("se");
    var idLamp = nextId("lp");
    var idSkid = nextId("sk");
    var idTire = nextId("ti");
    var idGold = nextId("gd");
    var hEff = g.apertureH != null ? Math.min(h, g.apertureH) : h;

    var out = [];
    out.push('<svg class="diag diag--rear" viewBox="0 0 ' + f(vw) + " " + f(vh) + '" width="100%" style="max-width:' + f(vw) +
      'px" preserveAspectRatio="xMidYMid meet" role="img" data-view="rear" aria-label="' +
      escAttr(rearLabel(trunk, perm, fit, carrier, g)) + '">');

    out.push("<defs>");
    /* 스튜디오 라이트 배경 — 흰 카드 위에 놓이는 밝은 도면 */
    out.push('<linearGradient id="' + idStudio + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + DIAG.studioTop + '"/><stop offset="1" stop-color="' + DIAG.studioBot + '"/></linearGradient>');
    /* 펄화이트 차체 */
    out.push('<linearGradient id="' + idBody + '" x1="0.05" y1="0" x2="0.55" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.bodyHi + '"/><stop offset="0.55" stop-color="' + CARC.bodyMid + '"/>' +
      '<stop offset="1" stop-color="' + CARC.bodyLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idShade + '" x1="0" y1="0" x2="1" y2="0.2">' +
      '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.62" stop-color="#94A3B8" stop-opacity="0.04"/>' +
      '<stop offset="1" stop-color="#64748B" stop-opacity="0.26"/></linearGradient>');
    out.push('<linearGradient id="' + idGateShade + '" x1="0" y1="0" x2="1" y2="0.4">' +
      '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="1" stop-color="#8496A8" stop-opacity="0.22"/></linearGradient>');
    out.push('<linearGradient id="' + idArch + '" x1="0" y1="0" x2="1" y2="0.3">' +
      '<stop offset="0" stop-color="#39434E"/><stop offset="1" stop-color="#20262E"/></linearGradient>');
    out.push('<pattern id="' + idHatch + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">' +
      '<path d="M0 0V6" stroke="rgba(203,213,225,.22)" stroke-width="1.1"/></pattern>');
    out.push('<pattern id="' + idRose + '" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<path d="M0 0V5" stroke="rgba(220,38,38,.55)" stroke-width="1.2"/></pattern>');
    out.push('<pattern id="' + idGrid + '" width="9" height="9" patternUnits="userSpaceOnUse">' +
      '<path d="M9 0H0V9" fill="none" stroke="' + DIAG.grid + '" stroke-width="0.6"/></pattern>');
    out.push('<linearGradient id="' + idDepth + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#02090f" stop-opacity="0.55"/><stop offset="0.5" stop-color="#02090f" stop-opacity="0"/></linearGradient>');
    /* 컬러 일러스트용 그라데이션 */
    out.push('<linearGradient id="' + idShell + '" x1="0.1" y1="0" x2="0.5" y2="1">' +
      '<stop offset="0" stop-color="#FFFFFF"/><stop offset="0.55" stop-color="#EEF3F8"/><stop offset="1" stop-color="#D6DFE9"/></linearGradient>');
    out.push('<linearGradient id="' + idGlass + '" x1="0" y1="0" x2="0.25" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.glassHi + '"/><stop offset="0.5" stop-color="' + CARC.glassMid + '"/>' +
      '<stop offset="1" stop-color="' + CARC.glassLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idBump + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.bumpHi + '"/><stop offset="0.45" stop-color="' + CARC.bumpMid + '"/>' +
      '<stop offset="1" stop-color="' + CARC.bumpLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idPanel + '" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#040F17" stop-opacity="0.7"/><stop offset="1" stop-color="#040F17" stop-opacity="0"/></linearGradient>');
    out.push('<linearGradient id="' + idSeat + '" x1="0" y1="0" x2="0.15" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.charcoalHi + '"/><stop offset="0.55" stop-color="' + CARC.charcoal + '"/>' +
      '<stop offset="1" stop-color="' + CARC.charcoalLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idGateInner + '" x1="0" y1="0" x2="0.2" y2="1">' +
      '<stop offset="0" stop-color="#333C47"/><stop offset="0.6" stop-color="#232A33"/>' +
      '<stop offset="1" stop-color="#161B21"/></linearGradient>');
    out.push('<linearGradient id="' + idLamp + '" x1="0" y1="0" x2="0.3" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.lampHi + '"/><stop offset="0.45" stop-color="' + CARC.lampMid + '"/>' +
      '<stop offset="1" stop-color="' + CARC.lampLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idSkid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.silverHi + '"/><stop offset="1" stop-color="' + CARC.skidLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idTire + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.tireHi + '"/><stop offset="0.4" stop-color="' + CARC.tire + '"/>' +
      '<stop offset="1" stop-color="' + CARC.tireLo + '"/></linearGradient>');
    out.push('<linearGradient id="' + idGold + '" x1="0" y1="0" x2="0.7" y2="1">' +
      '<stop offset="0" stop-color="' + CARC.goldHi + '"/><stop offset="0.45" stop-color="' + CARC.gold + '"/>' +
      '<stop offset="1" stop-color="' + CARC.goldLo + '"/></linearGradient>');
    out.push('<clipPath id="' + idClipOpen + '"><rect x="' + f(X(cavL)) + '" y="' + f(fy(hEff)) + '" width="' + f(bodyW * s) +
      '" height="' + f(Math.max(0, hEff) * s) + '"/></clipPath>');
    out.push('<clipPath id="' + idClipBox + '"><rect x="' + f(X(boxL)) + '" y="' + f(fy(shownH)) + '" width="' + f(perm.w * s) +
      '" height="' + f(shownH * s) + '" rx="' + f(2.2 * s) + '"/></clipPath>');
    out.push("</defs>");

    /* 스튜디오 바닥 — 밝은 배경 + 차체 아래 부드러운 그림자 */
    out.push('<rect x="0" y="0" width="' + f(vw) + '" height="' + f(vh) + '" fill="none" data-el="studio"/>');
    var bodyL = -bst.side, bodyR = round1(drawW + bst.side);
    out.push('<ellipse cx="' + f(X((bodyL + bodyR) / 2)) + '" cy="' + f(fy(yBot) + 4) + '" rx="' + f((bodyR - bodyL) * 0.52 * s) +
      '" ry="' + f(Math.max(3, 5 * s)) + '" fill="rgba(15,23,42,.10)" data-el="ground-shadow"/>');

    /* 양쪽 뒷바퀴 — 범퍼 아래로 살짝 보이는 타이어 */
    var tireW = Math.min(17, Math.max(11, (bodyR - bodyL) * 0.12));
    var tireTop = -(lip + bst.bumper) + 8;
    var tireBot = -(lip + bst.bumper) - 7;
    [-1, 1].forEach(function (sd) {
      var xc = sd < 0 ? bodyL + tireW * 0.55 : bodyR - tireW * 0.55;
      var xa = X(xc - tireW / 2), xb2 = X(xc + tireW / 2);
      var ya = fy(tireTop), yb2 = fy(tireBot);
      out.push('<rect x="' + f(Math.min(xa, xb2)) + '" y="' + f(Math.min(ya, yb2)) + '" width="' + f(Math.abs(xb2 - xa)) +
        '" height="' + f(Math.abs(yb2 - ya)) + '" rx="' + f(tireW * 0.42 * s) + '" fill="url(#' + idTire + ')" stroke="' + CARC.tireLo +
        '" stroke-width="0.8" data-el="wheel"/>');
      for (var tr = 1; tr <= 4; tr++) {
        var tx = Math.min(xa, xb2) + Math.abs(xb2 - xa) * (tr / 5);
        out.push('<path d="M' + f(tx) + " " + f(fy(-(lip + bst.bumper) + 1)) + "V" + f(yb2 + 1.4) +
          '" stroke="rgba(148,163,184,.30)" stroke-width="1" data-el="tread"/>');
      }
      out.push('<circle cx="' + f(X(xc)) + '" cy="' + f(fy((tireTop + tireBot) / 2)) + '" r="' + f(Math.max(1.6, 2.2 * s)) +
        '" fill="' + CARC.tireHi + '" stroke="' + CARC.tireLo + '" stroke-width="0.6"/>');
    });

    /* 차체 배경 일러스트 — 뒤에서 본 실제 트렁크 모습 (루프·리어 글래스·차체 실루엣) */
    var ill = rearIllustration(trunk, {
      X: X, fy: fy, s: s, f: f,
      cavL: cavL, cavR: cavR, bodyW: bodyW, drawW: drawW,
      w: w, h: h, hEff: hEff, topRim: topRim, lip: lip,
      aw: aw, archTop: archTop, compact: compact, st: bst, bodyType: bodyType,
      three: !!(trunk.seatMode && /세움/.test(String(trunk.seatMode.label || ""))),
      yTop: yTop, yBot: yBot,
      idShell: idShell, idGlass: idGlass, idBump: idBump, idPanel: idPanel, idClipOpen: idClipOpen,
      idBody: idBody, idShade: idShade, idGateShade: idGateShade, idGateInner: idGateInner,
      idSeat: idSeat, idLamp: idLamp, idSkid: idSkid
    });
    out.push(ill.back);

    /* 차체(뒤에서 본 패널 + 범퍼 턱) */
    out.push('<rect x="' + f(X(0)) + '" y="' + f(fy(h + topRim)) + '" width="' + f(drawW * s) + '" height="' + f((h + topRim + lip) * s) +
      '" rx="' + f(3.6 * s) + '" fill="url(#' + idBody + ')" stroke="' + CARC.bodyEdge + '" stroke-width="1"/>');
    out.push('<rect x="' + f(X(0.9)) + '" y="' + f(fy(h + topRim - 0.9)) + '" width="' + f((drawW - 1.8) * s) +
      '" height="' + f((h + topRim - 0.9 + lip - 0.9) * s) + '" rx="' + f(2.8 * s) + '" fill="none" stroke="rgba(148,163,184,.35)" stroke-width="0.9"/>');
    /* 범퍼 턱 */
    out.push('<rect x="' + f(X(0.4)) + '" y="' + f(fy(0)) + '" width="' + f((drawW - 0.8) * s) + '" height="' + f(lip * s) +
      '" rx="' + f(1.8 * s) + '" fill="' + CARC.bumpMid + '" stroke="' + CARC.bumpLo + '" stroke-width="0.8"/>');
    out.push('<path d="M' + f(X(cavL - 1.4)) + " " + f(fy(0)) + "H" + f(X(cavR + 1.4)) +
      '" stroke="' + CARC.skid + '" stroke-width="1.1" stroke-linecap="round"/>');
    /* 차체 옆면(펜더)까지 이어지는 후면 패널 — 테일램프가 개구부 옆 흰 차체에 앉는다 */
    out.push('<rect x="' + f(X(bodyL + 0.4)) + '" y="' + f(fy(h + topRim - 0.6)) + '" width="' + f((bodyR - bodyL - 0.8) * s) +
      '" height="' + f((h + topRim + lip - 0.6) * s) + '" rx="' + f(3.4 * s) + '" fill="url(#' + idBody + ')" stroke="' + CARC.bodyEdge +
      '" stroke-width="0.9" data-el="rear-panel"/>');
    /* 테일램프 · 범퍼 · 트렁크 래치 — 차체 패널 위에 얹는 일러스트 레이어 */
    out.push(ill.over);
    /* 열린 테일게이트 — 루프 위로 젖혀진 문(가스 쇼바 포함) */
    out.push(ill.gate);

    /* 트렁크 내부(바닥 + 천장) */
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="' + DIAG.floor + '" data-el="cavity" data-cm-w="' + f(bodyW) + '"/>');
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="url(#' + idGrid + ')"/>');
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="url(#' + idDepth + ')"/>');
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(Math.min(4, h * 0.12))) + '" width="' + f(bodyW * s) +
      '" height="' + f(Math.min(4, h * 0.12) * s) + '" fill="rgba(255,255,255,.035)"/>');
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="none" stroke="rgba(148,163,184,.35)" stroke-width="1"/>');
    /* 개구부 다크 차콜 고무 실링 — 트렁크 입구를 따라 도는 테두리 */
    out.push('<rect x="' + f(X(cavL - 0.9)) + '" y="' + f(fy(h + 0.9)) + '" width="' + f((bodyW + 1.8) * s) +
      '" height="' + f((h + 1.8) * s) + '" rx="' + f((seg.radius + 0.9) * s * 0.7) + '" fill="none" stroke="' + CARC.rubber +
      '" stroke-width="' + f(Math.max(1.6, 1.9 * s)) + '" data-el="opening-seal"/>');
    out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(h * s) +
      '" rx="' + f(seg.radius * s * 0.7) + '" fill="none" stroke="' + CARC.sealHi + '" stroke-width="0.7" opacity=".7"/>');

    /* 입구(개구부) 높이선 — 세단처럼 내부 높이보다 낮을 때 */
    if (g.apertureH != null && g.apertureH < h - 0.05) {
      var lidBot = fy(g.apertureH);
      var lidTop = fy(h);
      if (g.frameKind === "sedan") {
        var inset = Math.min(4.4, bodyW * 0.06);
        out.push('<path d="M' + f(X(cavL)) + " " + f(lidTop) + "H" + f(X(cavR)) + "V" + f(lidBot - 2.2 * s) +
          "Q" + f(X(cavR)) + " " + f(lidBot) + " " + f(X(cavR - inset)) + " " + f(lidBot) +
          "H" + f(X(cavL + inset)) + "Q" + f(X(cavL)) + " " + f(lidBot) + " " + f(X(cavL)) + " " + f(lidBot - 2.2 * s) +
          'Z" fill="url(#' + idBody + ')" stroke="rgba(127,190,210,.3)" stroke-width="0.9"/>');
      } else {
        out.push('<rect x="' + f(X(cavL)) + '" y="' + f(lidTop) + '" width="' + f(bodyW * s) +
          '" height="' + f((h - g.apertureH) * s) + '" fill="url(#' + idBody + ')" stroke="rgba(127,190,210,.28)" stroke-width="0.9"/>');
      }
      out.push('<path d="M' + f(X(cavL - 1.4)) + " " + f(lidBot) + "H" + f(X(cavR + 1.4)) +
        '" stroke="' + DIAG.opening + '" stroke-width="1.1" stroke-dasharray="4 2.6"/>');
      if (!compact) {
        out.push('<text x="' + f(X(cavR) - 2) + '" y="' + f(lidBot - 3.2) + '" text-anchor="end" font-size="8" font-weight="700" fill="' +
          DIAG.opening + '">입구 ' + fmtNum(g.apertureH) + 'cm</text>');
      }
    } else {
      out.push('<rect x="' + f(X(cavL)) + '" y="' + f(fy(h)) + '" width="' + f(bodyW * s) + '" height="' + f(Math.min(2, h * 0.06) * s) +
        '" fill="' + CARC.sealHi + '" stroke="' + CARC.rubber + '" stroke-width="0.7"/>');
    }

    /* 휠하우스 돌출 — 좌우 벽면 하단 */
    function archPath(side) {
      var xOut = side < 0 ? cavL : cavR;
      var xIn = side < 0 ? cavL + aw : cavR - aw;
      var dir = side < 0 ? 1 : -1;
      var yt = fy(archTop), yb = fy(0);
      var r = Math.min(2.4, aw * 0.42) * s;
      return "M" + f(X(xOut)) + " " + f(yb) + "V" + f(yt + r) +
        "Q" + f(X(xOut)) + " " + f(yt) + " " + f(X(xOut) + dir * r) + " " + f(yt) +
        "H" + f(X(xIn) - dir * r) +
        "Q" + f(X(xIn)) + " " + f(yt) + " " + f(X(xIn)) + " " + f(yt + r) +
        "V" + f(yb) + "Z";
    }
    [-1, 1].forEach(function (side) {
      var d = archPath(side);
      out.push('<path d="' + d + '" fill="url(#' + idArch + ')"/>');
      out.push('<path d="' + d + '" fill="url(#' + idHatch + ')" stroke="rgba(203,213,225,.45)" stroke-width="0.9" data-el="arch"/>');
    });
    if (!compact && archTop * s > 24) {
      var ax = X(cavL + aw / 2), ay = fy(archTop / 2);
      out.push('<text x="' + f(ax) + '" y="' + f(ay) + '" text-anchor="middle" font-size="7" fill="rgba(203,213,225,.7)" transform="rotate(-90 ' +
        f(ax) + " " + f(ay) + ')">휠하우스</text>');
    }

    /* 실내 일러스트 — 러기지 매트 리브 · 내장재 · 2열(3열) 시트 (유모차·버퍼보다 뒤) */
    out.push(ill.interior);

    /* 추가 짐(캐리어·기저귀 가방·웨건) — 선택한 프리셋의 실측 폭 × 높이로 그린다.
       20/24/28인치 = 머스타드 골드 하드캐리어(세로 리브·손잡이·바퀴),
       기저귀 가방 = 네이비/코랄 소프트 백, 접이식 웨건 = 올리브/차콜 프레임. */
    function suitcase(x, hgt, wd, halo, cmX, cargo) {
      var x0 = X(x), x1 = X(x + wd);
      var y0 = fy(hgt), y1 = fy(0);
      var wpx = x1 - x0, hpx = y1 - y0;
      if (wpx < 5 || hpx < 5) return "";
      var C = CARC;
      var cargoId = cargo ? cargo.cargoId : "";
      var col = DIAG.carrier;
      var cargoName = cargoCardName(cargo);
      var a = [];
      var isHard = !cargoId || cargoId === "carry20" || cargoId === "carry24" || cargoId === "carry28";
      var isBag = cargoId === "diaper-bag";
      var isWagon = cargoId === "wagon";
      var bodyTop = y0 + hpx * (isBag ? 0.16 : 0.13);
      var bodyH = y1 - bodyTop - hpx * (isHard ? 0.055 : 0.04);
      var rr = Math.min(isBag ? 5 * s : 2.8 * s, Math.min(wpx, bodyH) * 0.2);
      if (halo) {
        a.push('<rect x="' + f(x0 + wpx * 0.02) + '" y="' + f(bodyTop - hpx * 0.02) + '" width="' + f(wpx * 0.96) + '" height="' + f(bodyH + hpx * 0.03) +
          '" rx="' + f(rr + 1.2) + '" fill="none" stroke="rgba(248,250,252,.95)" stroke-width="5"/>');
      }

      if (isWagon) {
        /* 접이식 웨건 — 올리브 패브릭 + 차콜 프레임 */
        var fb = y0 + hpx * 0.34, fh = y1 - fb - hpx * 0.1;
        a.push('<path d="M' + f(x0 + wpx * 0.06) + " " + f(fb + fh * 0.2) + "L" + f(x0 + wpx * 0.94) + " " + f(fb + fh * 0.2) +
          "L" + f(x1 - wpx * 0.14) + " " + f(fb) + "H" + f(x0 + wpx * 0.14) + "Z" +
          '" fill="' + C.olive + '" stroke="#4C5636" stroke-width="0.7"/>');
        a.push('<rect x="' + f(x0 + wpx * 0.06) + '" y="' + f(fb + fh * 0.2) + '" width="' + f(wpx * 0.88) + '" height="' + f(fh * 0.8) +
          '" rx="' + f(Math.min(2.4 * s, wpx * 0.06)) + '" fill="' + C.olive + '" stroke="#4C5636" stroke-width="0.8" data-el="carrier" data-w="' + f(wd) +
          '" data-h="' + f(hgt) + '" data-cm-x="' + f(round1(cmX)) +
          (cargo ? '" data-cargo-id="' + escAttr(cargo.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
            '" data-cargo-spec="' + escAttr(cargo.spec || "") : "") + '"/>');
        a.push('<path d="M' + f(x0 + wpx * 0.06) + " " + f(fb + fh * 0.52) + "H" + f(x1 - wpx * 0.06) +
          '" stroke="rgba(255,255,255,.28)" stroke-width="0.7"/>');
        /* 차콜 프레임 · 핸들 · 바퀴 */
        a.push('<path d="M' + f(x0 + wpx * 0.16) + " " + f(fb + fh * 0.2) + "L" + f(x0 + wpx * 0.3) + " " + f(y0 + hpx * 0.12) +
          "M" + f(x1 - wpx * 0.16) + " " + f(fb + fh * 0.2) + "L" + f(x1 - wpx * 0.3) + " " + f(y0 + hpx * 0.12) +
          '" fill="none" stroke="' + C.charcoalLo + '" stroke-width="' + f(Math.max(1, 1.1 * s)) + '" stroke-linecap="round"/>');
        a.push('<path d="M' + f(x0 + wpx * 0.3) + " " + f(y0 + hpx * 0.12) + "H" + f(x1 - wpx * 0.3) +
          '" fill="none" stroke="' + C.charcoalLo + '" stroke-width="' + f(Math.max(1.1, 1.4 * s)) + '" stroke-linecap="round"/>');
        var wr0 = Math.max(1.2, Math.min(3.2, hpx * 0.05));
        [0.18, 0.82].forEach(function (fx) {
          a.push('<circle cx="' + f(x0 + wpx * fx) + '" cy="' + f(y1 - wr0 * 0.6) + '" r="' + f(wr0) +
            '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.6"/>');
        });
      } else if (isBag) {
        /* 기저귀 가방 — 네이비 몸체 + 코랄 플랩 */
        a.push('<path d="M' + f(x0 + wpx * 0.35) + " " + f(bodyTop) + "Q" + f(x0 + wpx * 0.5) + " " + f(bodyTop - hpx * 0.14) + " " +
          f(x1 - wpx * 0.35) + " " + f(bodyTop) + '" fill="none" stroke="' + C.navy + '" stroke-width="' + f(Math.max(1.2, 1.6 * s)) + '" stroke-linecap="round"/>');
        a.push('<rect x="' + f(x0 + wpx * 0.03) + '" y="' + f(bodyTop) + '" width="' + f(wpx * 0.94) + '" height="' + f(bodyH) +
          '" rx="' + f(rr) + '" fill="' + C.navy + '" stroke="#243348" stroke-width="0.9" data-el="carrier" data-w="' + f(wd) +
          '" data-h="' + f(hgt) + '" data-cm-x="' + f(round1(cmX)) +
          (cargo ? '" data-cargo-id="' + escAttr(cargo.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
            '" data-cargo-spec="' + escAttr(cargo.spec || "") : "") + '"/>');
        a.push('<path d="M' + f(x0 + wpx * 0.03) + " " + f(bodyTop + bodyH * 0.34) + "Q" + f(x0 + wpx * 0.5) + " " + f(bodyTop + bodyH * 0.46) + " " +
          f(x1 - wpx * 0.03) + " " + f(bodyTop + bodyH * 0.34) + "V" + f(bodyTop + rr) +
          "Q" + f(x1 - wpx * 0.03) + " " + f(bodyTop) + " " + f(x1 - wpx * 0.03 - rr) + " " + f(bodyTop) +
          "H" + f(x0 + wpx * 0.03 + rr) + "Q" + f(x0 + wpx * 0.03) + " " + f(bodyTop) + " " + f(x0 + wpx * 0.03) + " " + f(bodyTop + rr) + "Z" +
          '" fill="' + C.coral + '" opacity=".92"/>');
        a.push('<rect x="' + f(x0 + wpx * 0.42) + '" y="' + f(bodyTop + bodyH * 0.42) + '" width="' + f(wpx * 0.16) + '" height="' + f(bodyH * 0.1) +
          '" rx="' + f(bodyH * 0.04) + '" fill="' + C.goldHi + '" opacity=".9"/>');
      } else {
        /* 하드캐리어 — 머스타드 골드 + 세로 리브 */
        if (wpx > 16 && hpx > 22) {
          a.push('<path d="M' + f(x0 + wpx * 0.38) + " " + f(bodyTop + 1) + "V" + f(y0 + hpx * 0.055) + "H" + f(x1 - wpx * 0.38) +
            "V" + f(bodyTop + 1) + '" fill="none" stroke="' + C.charcoalLo + '" stroke-width="' + f(Math.max(1.1, 1.2 * s)) + '" stroke-linecap="round"/>');
          a.push('<path d="M' + f(x0 + wpx * 0.34) + " " + f(y0 + hpx * 0.075) + "H" + f(x1 - wpx * 0.34) +
            '" stroke="' + C.goldHi + '" stroke-width="' + f(Math.max(0.8, 0.7 * s)) + '" stroke-linecap="round"/>');
        }
        a.push('<rect x="' + f(x0 + wpx * 0.03) + '" y="' + f(bodyTop) + '" width="' + f(wpx * 0.94) + '" height="' + f(bodyH) +
          '" rx="' + f(rr) + '" fill="url(#' + idGold + ')" stroke="' + C.goldLo + '" stroke-width="0.9" data-el="carrier" data-w="' + f(wd) +
          '" data-h="' + f(hgt) + '" data-cm-x="' + f(round1(cmX)) +
          (cargo ? '" data-cargo-id="' + escAttr(cargo.cargoId || "") + '" data-cargo-name="' + escAttr(cargoName) +
            '" data-cargo-spec="' + escAttr(cargo.spec || "") : "") + '"/>');
        /* 세로 리브 4줄 + 상단 손잡이 홈 */
        if (wpx > 16) {
          for (var rb = 1; rb <= 4; rb++) {
            var rxp = x0 + wpx * (0.03 + 0.94 * (rb / 5));
            a.push('<path d="M' + f(rxp) + " " + f(bodyTop + bodyH * 0.12) + "V" + f(bodyTop + bodyH * 0.88) +
              '" stroke="rgba(255,255,255,.42)" stroke-width="' + f(Math.max(0.8, 1.1 * s)) + '" stroke-linecap="round"/>');
            a.push('<path d="M' + f(rxp + Math.max(0.7, 0.9 * s)) + " " + f(bodyTop + bodyH * 0.12) + "V" + f(bodyTop + bodyH * 0.88) +
              '" stroke="rgba(146,92,10,.35)" stroke-width="0.6"/>');
          }
          a.push('<rect x="' + f(x0 + wpx * 0.36) + '" y="' + f(bodyTop + bodyH * 0.055) + '" width="' + f(wpx * 0.28) + '" height="' + f(bodyH * 0.05) +
            '" rx="' + f(bodyH * 0.02) + '" fill="' + C.charcoalLo + '" opacity=".85"/>');
        }
        a.push('<path d="M' + f(x0 + wpx * 0.06) + " " + f(bodyTop + bodyH * 0.9) + "H" + f(x1 - wpx * 0.06) +
          '" stroke="' + C.goldLo + '" stroke-width="0.7" opacity=".7"/>');
      }

      /* 이름·치수 라벨 (콤팩트 도면은 글자를 뺀다) */
      if (!compact && cargo && wpx > 26 && bodyH > 18) {
        var nmSize = Math.min(8, Math.max(6.2, bodyH * 0.24));
        var inkCol = isHard ? "#5B3A05" : "#FFFFFF";
        var specCol = isHard ? "#7A5208" : "rgba(255,255,255,.82)";
        var labelY = isHard ? bodyTop + bodyH * (bodyH > 30 ? 0.46 : 0.6) : bodyTop + bodyH * 0.72;
        var specY = isHard ? bodyTop + bodyH * 0.74 : bodyTop + bodyH * 0.88;
        a.push('<text x="' + f(x0 + wpx * 0.5) + '" y="' + f(labelY) +
          '" text-anchor="middle" font-size="' + f(nmSize) + '" font-weight="700" fill="' + inkCol +
          '" data-el="cargo-label">' + escAttr(cargoName) + '</text>');
        if (bodyH > 26) {
          a.push('<text x="' + f(x0 + wpx * 0.5) + '" y="' + f(specY) +
            '" text-anchor="middle" font-size="' + f(Math.max(5.6, nmSize * 0.82)) + '" fill="' + specCol +
            '" data-el="cargo-spec">' + escAttr(cargo.spec || "") + '</text>');
        }
      }
      /* 바퀴 */
      var wr = Math.max(1.2, Math.min(3, hpx * 0.055));
      if (isHard) {
        a.push('<circle cx="' + f(x0 + wpx * 0.19) + '" cy="' + f(y1 - wr * 0.5) + '" r="' + f(wr) + '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.5"/>');
        a.push('<circle cx="' + f(x1 - wpx * 0.19) + '" cy="' + f(y1 - wr * 0.5) + '" r="' + f(wr) + '" fill="' + C.tire + '" stroke="' + C.tireLo + '" stroke-width="0.5"/>');
        a.push('<circle cx="' + f(x0 + wpx * 0.19) + '" cy="' + f(y1 - wr * 0.5) + '" r="' + f(wr * 0.4) + '" fill="' + C.silver + '"/>');
        a.push('<circle cx="' + f(x1 - wpx * 0.19) + '" cy="' + f(y1 - wr * 0.5) + '" r="' + f(wr * 0.4) + '" fill="' + C.silver + '"/>');
      } else if (isBag) {
        a.push('<circle cx="' + f(x0 + wpx * 0.22) + '" cy="' + f(y1 - wr * 0.4) + '" r="' + f(wr * 0.7) + '" fill="' + C.charcoalLo + '"/>');
        a.push('<circle cx="' + f(x1 - wpx * 0.22) + '" cy="' + f(y1 - wr * 0.4) + '" r="' + f(wr * 0.7) + '" fill="' + C.charcoalLo + '"/>');
      }
      return a.join("");
    }

    /* 캐리어 가로 위치는 탑뷰와 같은 carrierPlace() 값을 쓴다 — 두 뷰의 좌우가 어긋나지 않게 */
    var sideCarrier = "";
    var frontCarrier = "";
    var carrierSpot = carrier ? carrierPlace(trunk, perm, carrier, marginCm / 2) : null;
    if (carrierSpot) {
      var fp = carrier.footprint || { w: 0, h: 0 };
      var spotX = round1(bandL + carrierSpot.x);
      if (carrier.strip === "side") {
        sideCarrier = suitcase(spotX, Math.min(fp.h, h), fp.w, false, carrierSpot.x, carrier);
      } else {
        /* 앞(트렁크 입구 쪽) 공간 — 뒤에서 보면 유모차보다 앞에 서 있음 */
        frontCarrier = suitcase(spotX, Math.min(fp.h, h), fp.w, true, carrierSpot.x, carrier);
      }
    }
    if (sideCarrier) out.push(sideCarrier);

    /* 실사용 체감 부피 점선 버퍼 — 총 크기 (실측 변 + margin). 왼쪽 벽·바닥에서 시작해 오른쪽·천장 쪽으로만 뻗는다 */
    out.push('<rect x="' + f(X(bandL)) + '" y="' + f(fy(shownH + marginCm)) + '" width="' + f((perm.w + marginCm) * s) +
      '" height="' + f((shownH + marginCm) * s) + '" rx="' + f(Math.min(9, 2.6 * s)) + '" fill="rgba(251,146,60,.07)" stroke="' + DIAG.buffer +
      '" stroke-width="1.3" stroke-dasharray="4 3" data-el="real-buffer" data-margin="' + f(marginCm) + '" />');

    /* 유모차 — 실측 배치 폭 × 배치 높이 그대로, 왼쪽 벽에서 margin/2 안쪽 */
    out.push('<rect x="' + f(X(boxL)) + '" y="' + f(fy(shownH)) + '" width="' + f(perm.w * s) + '" height="' + f(shownH * s) +
      '" rx="' + f(2.2 * s) + '" fill="' + tone.fill + '" stroke="' + tone.stroke + '" stroke-width="1.7"' +
      (toneKey === "no" ? ' stroke-dasharray="5 3"' : "") + ' data-box="stroller" data-cm-x="' + f(round1(boxL - bandL)) + '"/>');
    out.push('<g clip-path="url(#' + idClipBox + ')">' +
      foldedStrollerSVG(X(boxL), X(boxR), fy(shownH), fy(0), tone, compact) + "</g>");
    if (frontCarrier) out.push(frontCarrier);
    if (!compact && perm.w * s > 44 && shownH * s > 30) {
      out.push('<text x="' + f(X(boxL) + 2.5) + '" y="' + f(fy(shownH) + 9) + '" font-size="7.5" font-weight="700" fill="' +
        tone.ink + '" opacity=".9" data-el="stroller-label">' + fmtNum(perm.w) + " × " + fmtNum(perm.h) + "</text>");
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
      /* 폭 치수선은 범퍼 일러스트 아래로 내려서 차체와 겹치지 않게 한다 */
      var dLineY = fy(yBot) + 8;
      var dTextY = dLineY + 8.5;
      var footY = dTextY + 10;
      out.push('<path d="M' + f(X(bandL)) + " " + f(dLineY) + "H" + f(X(bandR)) +
        '" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<path d="M' + f(X(bandL)) + " " + f(dLineY - 2) + "v4M" + f(X(bandR)) + " " + f(dLineY - 2) +
        'v4" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<text x="' + f(X((bandL + bandR) / 2)) + '" y="' + f(dTextY) + '" text-anchor="middle" font-size="8" fill="' +
        DIAG.dim + '">휠하우스 사이 ' + fmtNum(w) + 'cm</text>');
      var hxPx = X(bodyR) + 6;
      out.push('<path d="M' + f(hxPx) + " " + f(fy(0)) + "V" + f(fy(h)) + '" stroke="' + DIAG.dim +
        '" stroke-width="0.7"/>');
      out.push('<path d="M' + f(hxPx - 2) + " " + f(fy(0)) + "h4M" + f(hxPx - 2) + " " + f(fy(h)) +
        'h4" stroke="' + DIAG.dim + '" stroke-width="0.7"/>');
      out.push('<text x="' + f(hxPx + 10) + '" y="' + f(fy(h / 2)) + '" text-anchor="middle" font-size="7.5" fill="' + DIAG.dim +
        '" transform="rotate(-90 ' + f(hxPx + 10) + " " + f(fy(h / 2)) + ')">높이 ' + fmtNum(h) + "cm</text>");
      out.push('<text x="' + f(X(0)) + '" y="' + f(footY) + '" font-size="7.5" fill="' + DIAG.dim + '">' +
        escAttr(hatch ? "해치백" : bst.ko) + " · " + escAttr(hatch ? "해치" : bst.label) + " 뒤에서</text>");
      if (reasonTxt) {
        out.push('<text x="' + f(X(drawW)) + '" y="' + f(footY) + '" text-anchor="end" font-size="7.5" font-weight="700" fill="' + DIAG.opening + '" data-el="reason">' +
          escAttr(reasonTxt) + '</text>');
      }
    }

    out.push("</svg>");
    return out.join("");
  }

  /**
   * 도면 패널 (뒤에서 보기 ↔ 위에서 보기 슬라이드 + 수치 칩)
   */
  function figureHTML(trunk, item, fit, opts) {
    opts = opts || {};
    var compact = !!opts.compact;
    var carrier = opts.carrier && opts.carrier.status === "fit" ? opts.carrier : null;
    var toneKey = fit.status === "no" ? "no" : fit.rating;

    var rear = renderRearSVG(trunk, item, fit, { compact: compact, carrier: carrier, tone: toneKey });
    var plan = renderPlanSVG(trunk, item, fit, { compact: compact, carrier: carrier, tone: toneKey });
    var side = renderHeightSVG(trunk, item, fit, { compact: compact, tone: toneKey });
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
      '<span class="lg-item"><i class="lg lg--stroller"></i>유모차</span>' +
      '<span class="lg-item"><i class="lg lg--buffer"></i>시트·바퀴 여유(+' + fmtNum(round1(fitMargin(item, fit))) + 'cm)</span>' +
      (carrier ? '<span class="lg-item"><i class="lg lg--carrier"></i>' + escapeHtml(cargoCardName(carrier)) + "</span>" : "") +
      "</span>";

    var tabCls = compact ? " diag-tab--sm" : "";
    var tabs = '<div class="diag-tabs" role="tablist" aria-label="도면 보기 전환">' +
      '<button type="button" class="diag-tab is-active' + tabCls + '" role="tab" aria-selected="true" data-view="rear">🚗 뒤에서 보기</button>' +
      '<button type="button" class="diag-tab' + tabCls + '" role="tab" aria-selected="false" data-view="top">📐 위에서 보기</button>' +
      "</div>";

    var slides = '<div class="diag-slides" data-view="rear">' +
      '<div class="diag-slide" data-slide="rear" role="tabpanel" aria-label="뒤에서 보기">' +
        '<div class="diag-panel__rear">' + rear + "</div>" +
      "</div>" +
      '<div class="diag-slide" data-slide="top" role="tabpanel" aria-label="위에서 보기">' +
        '<div class="diag-panel__body">' +
          '<div class="diag-panel__plan">' + plan + "</div>" +
          '<div class="diag-panel__side">' + side + "</div>" +
        "</div>" +
      "</div>" +
      "</div>";

    var dots = '<div class="diag-dots">' +
      '<button type="button" class="diag-dot is-active" data-view="rear" aria-label="1번째 보기: 뒤에서 보기"></button>' +
      '<button type="button" class="diag-dot" data-view="top" aria-label="2번째 보기: 위에서 보기"></button>' +
      "</div>";

    return '<figure class="diag-panel' + (compact ? " diag-panel--compact" : "") + '">' +
      '<div class="diag-panel__head"><span class="diag-panel__tag">' +
        '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M2 2h12v12H2z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6h12M6 2v12" stroke="currentColor" stroke-width="0.9" opacity=".6"/></svg>' +
        "트렁크 도면</span>" + tabs + "</div>" +
      slides +
      '<div class="diag-foot">' + legend + dots + "</div>" +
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
    var cargoSel = resolveCargoOpt(opts);
    var carrierOn = !!cargoSel;
    var c = row.carrier;
    if (cargoSel && c && c.cargoId && c.cargoId !== cargoSel.id && fit.status === "fit") {
      c = evaluateCarrier(trunk, fit.perm, cargoSel);
    }
    var carrier = null;
    var cargoInfo = null;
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

  /** SVG 문자열 → 로드된 Image (Blob URL: CORS 오염 없음) */
  function svgToImage(svg, targetW) {
    return new Promise(function (resolve, reject) {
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
    var cargoSel = resolveCargoOpt(opts);
    var carrier = null;
    if (cargoSel && row.carrier && row.fit.status === "fit") {
      var cr = row.carrier;
      if (cr.cargoId && cr.cargoId !== cargoSel.id) cr = evaluateCarrier(trunk, row.fit.perm, cargoSel);
      if (cr.status === "fit") carrier = cr;
    }
    var rearSvg = renderRearSVG(trunk, row.stroller, row.fit, { carrier: carrier });
    var planSvg = renderPlanSVG(trunk, row.stroller, row.fit, { carrier: carrier });

    var canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext("2d");
    if (!ctx) return Promise.reject(new Error("no-2d"));

    var fonts = (typeof document !== "undefined" && document.fonts && document.fonts.ready)
      ? document.fonts.ready : null;

    return Promise.resolve(fonts).catch(function () { return null; }).then(function () {
      return Promise.all([
        svgToImage(rearSvg, 900),
        svgToImage(planSvg, 900),
        svgToImage(typeIcon(row.stroller.type).replace(/currentColor/g, "#0E7C74"), 240).catch(function () { return null; })
      ]);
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
      stroller_id: row.stroller.id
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
    var cargo = resolveCargoOpt(opts);
    if (carrierRows.length && cargo) {
      var cargoDims = fmtNum(cargo.w) + "×" + fmtNum(cargo.d) + "×" + fmtNum(cargo.h);
      lines.push("🧳 " + cargo.label + "(" + cargoDims + ")까지 같이: " + carrierRows.length + "종 — " + names(carrierRows, 3));
    }
    lines.push("접은 유모차를 6방향으로 돌려 계산 · 실제 트렁크와 2~3cm 차이가 날 수 있어요.");
    lines.push("👉 " + (opts.url || shareUrl(opts.carId)));
    return lines.join("\n");
  }

  /* ---------------- 아이콘 ---------------- */

  function typeIcon(type) {
    var head = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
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
    expanded: false,      // "나머지 N개 더 보기" 상태
    results: null
  };

  /** 지금 선택한 추가 짐 프리셋 (유모차만이면 null) */
  function currentCargo() {
    return activeCargoById(state.cargoId);
  }

  var els = {};
  var BRAND_ORDER = [];

  /* ---------------- 계측 (GA4) ---------------- */

  /**
   * GA4 이벤트 전송 — gtag 스크립트가 없거나(미니앱·file://) 차단되면 조용히 무시합니다.
   * select_car · toggle_carrier · click_coupang · share_result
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
        var hay = (c.brand + " " + c.name + " " + c.segment).toLowerCase();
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

    if (opts.initial) return;

    /* 현재 선택한 차종이 검색 결과에 남아 있으면 그 선택을 유지 */
    var stillThere = state.carId && matches.some(function (c) { return c.id === state.carId; });
    if (stillThere) {
      els.carSelect.value = state.carId;
      return;
    }

    /* 첫 매칭 차종 자동 선택 — 검색창·드롭다운·차량 정보·결과가 항상 같은 차종을 가리킨다 */
    if (matches.length) {
      var full = matches.filter(function (c) { return !(c.quality === "partial" && !hasDims(c)); });
      var first = full[0] || matches[0];
      els.carSelect.value = first.id;
      selectCar(first.id, { scroll: false, auto: true, method: opts.source || "search" });
      return;
    }

    /* 매칭 없음 → 선택 해제 */
    els.carSelect.value = "";
    clearCarSelection();
  }

  function clearCarSelection() {
    if (!state.carId && !state.trunk) return;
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

  var FILTER_TYPES = ["디럭스", "절충형", "휴대용"];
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

    if (st.cargoId && st.cargoId !== DEFAULT_CARGO_ID) add("cargo", st.cargoId);
    if (f.type && f.type !== "전체") add("type", f.type);
    if (typeof f.maxWeight === "number" && isFinite(f.maxWeight)) add("weight", f.maxWeight);
    if (typeof f.maxPrice === "number" && isFinite(f.maxPrice)) add("price", f.maxPrice);
    if (f.carrierOnly) add("carrier", "1");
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
      carId: null, seatModeId: null, cargoId: null,
      filters: { type: null, maxWeight: null, maxPrice: null, carrierOnly: false },
      query: "", compare: [], custom: null
    };
    if (p.car && carById(p.car)) out.carId = p.car;
    if (p.seat) out.seatModeId = String(p.seat);
    if (p.cargo && cargoById(p.cargo)) out.cargoId = p.cargo;
    if (p.type && FILTER_TYPES.indexOf(p.type) !== -1) out.filters.type = p.type;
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
      filters: state.filters,
      query: state.query,
      compare: state.compare,
      custom: currentCustomDims()
    });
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
      showToast("이 차종은 폭 치수가 확인되지 않아 직접 입력이 필요합니다.");
      return;
    }
    renderResults();
    if (opts.scroll !== false) scrollToResults();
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

  /* 상세 필터(무게·가격·기내캐리어) 중 기본값이 아닌 조건 개수 */
  function detailFilterCount() {
    var f = state.filters;
    var n = 0;
    if (typeof f.maxWeight === "number") n++;
    if (typeof f.maxPrice === "number") n++;
    if (f.carrierOnly && currentCargo()) n++;
    return n;
  }

  /* 접힌 상세 필터가 적용 중이면 요약줄에 개수 배지를 남긴다 */
  function updateFilterMore() {
    if (!els || !els.filterMore) return;
    var n = detailFilterCount();
    if (els.filterMoreBadge) {
      els.filterMoreBadge.textContent = String(n);
      els.filterMoreBadge.hidden = n === 0;
    }
    els.filterMore.classList.toggle("is-on", n > 0);
    var sum = els.filterMore.querySelector("summary");
    if (sum) {
      sum.setAttribute("aria-label", "상세 필터(무게·가격·기내캐리어)" +
        (n > 0 ? " — " + n + "개 적용 중" : " — 펼치기"));
    }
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

    if (els.filterCarrier) {
      var cargo = currentCargo();
      var filterRow = els.filterCarrier.closest ? els.filterCarrier.closest(".filter") : null;
      if (!cargo) {
        els.filterCarrier.innerHTML = "";
        if (filterRow) filterRow.hidden = true;
      } else {
        if (filterRow) filterRow.hidden = false;
        var filterLabel = cargo.id === "carry20" ? "기내 캐리어까지 되는 모델만" : escapeHtml(cargo.short) + "까지 되는 모델만";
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

  /** 유모차 필터 시트 하단의 `N종 결과 보기` 버튼 */
  function updateFilterFoot() {
    if (!els.applyFilter) return;
    var n = filterResultCount();
    els.applyFilter.textContent = n + "종 결과 보기";
  }

  /**
   * 판정 요약 한 줄 — `여유 48 · 빠듯 1 · 불가 2` + `상세·제보`.
   * 공정위 고지(disclosureHTML)와 베스트 매치 카드가 이 줄 바로 아래에 이어집니다.
   */
  function summaryHTML(res) {
    var cargo = currentCargo();
    var extra = [];
    if (res.filteredOut) extra.push("필터 제외 " + res.filteredOut);
    if (res.carrierBlocked) extra.push((cargo ? cargo.short : "추가 짐") + " 제외 " + res.carrierBlocked);
    var aria = "여유 적재 " + res.roomy.length + "종 · 빠듯함 " + res.tight.length +
      "종 · 적재 불가 " + res.no.length + "종";
    return '<section class="vline" id="summaryBar">' +
      '<p class="vline__counts" aria-label="' + escAttr(aria) + '">' +
        '<span class="vitem vitem--roomy">여유 <b>' + res.roomy.length + "</b></span>" +
        '<span class="vitem vitem--tight">빠듯 <b>' + res.tight.length + "</b></span>" +
        '<span class="vitem vitem--no">불가 <b>' + res.no.length + "</b></span>" +
        (extra.length ? '<span class="vitem vitem--muted">' + escapeHtml(extra.join(" · ")) + "</span>" : "") +
      "</p>" +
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
      els.ctrlCarDims.textContent = state.carId ? "폭 치수가 확인되지 않았어요" : "내 차 트렁크 실측";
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

    var cargo = cargoById(state.cargoId) || cargoById("none");
    els.ctrlCargoValue.textContent = cargo ? cargo.name : "유모차만";
    els.ctrlCargo.setAttribute("aria-label", "추가 짐: " + (cargo ? cargo.label : "유모차만") + " — 눌러서 바꾸기");

    if (els.seatQuick) {
      var modes = car ? seatModesOf(car) : [];
      els.seatQuick.innerHTML = (car && modes.length > 1)
        ? seatModeHTML(car, seatModeById(car, state.seatModeId) || defaultSeatMode(car))
        : "";
    }
  }

  /** 추가 짐 시트의 선택 목록 — 이름 + 치수 (radiogroup) */
  function renderCargoChips() {
    if (els.cargoChips) {
      els.cargoChips.innerHTML = CARGO_PRESETS.map(function (p) {
        var on = p.id === state.cargoId;
        return '<button type="button" class="cargo-chip' + (on ? " is-active" : "") + '" role="radio" aria-checked="' +
          (on ? "true" : "false") + '" data-cargo-id="' + p.id + '" aria-label="' +
          escAttr(p.label + (p.spec ? " · " + p.spec : "")) + '">' +
          '<span class="cargo-chip__ico" aria-hidden="true">' + cargoIcon(p.id === "none" ? null : p) + "</span>" +
          '<span class="cargo-chip__name">' + escapeHtml(p.name) + "</span>" +
          '<span class="cargo-chip__spec">' + escapeHtml(p.spec || "추가 짐 없이") + "</span>" +
          '<span class="cargo-chip__check" aria-hidden="true">✓</span>' +
          "</button>";
      }).join("");
    }
    if (els.cargoBox) {
      els.cargoBox.setAttribute("data-cargo-id", state.cargoId);
      els.cargoBox.classList.toggle("is-on", !!currentCargo());
    }
    if (els.cargoBoxIcon) els.cargoBoxIcon.innerHTML = cargoIcon(cargoById(state.cargoId));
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
      updateFilterFoot();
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
    state.filters = { type: "전체", maxWeight: null, maxPrice: null, carrierOnly: false };
    state.query = "";
    state.expanded = false;
    if (els.strollerSearch) els.strollerSearch.value = "";
    renderFilterChips();
    renderSearchHint();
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
        (partial ? "이 차종은 폭 치수가 확인되지 않았어요" : "내 차를 고르면 트렁크 도면에<br />유모차를 바로 그려 드려요") +
      "</h2>" +
      '<button type="button" class="btn btn--primary" id="start-car-btn">' +
        (partial ? "치수 직접 입력하기" : "내 차 선택하기") + "</button>" +
      '<p class="startcard__hint">6방향으로 돌려 계산 · 20·24·28인치 캐리어까지 동시 적재 판정</p>' +
      "</section>";
  }

  /** 추가 짐 선택 — 판정·도면·필터·URL·GA4(select_cargo + toggle_carrier)를 한 번에 */
  function setCargo(id, opts) {
    opts = opts || {};
    var cid = id;
    var cargoSel = cargoById(cid);
    if (!cargoSel || cid === state.cargoId) return false;
    state.cargoId = cid;
    var cargoOn = cargoSel.id !== "none";
    if (!cargoOn) state.filters.carrierOnly = false;
    syncUrl();
    track("select_cargo", { cargo_id: cid, cargo_name: cargoSel.label, car_id: state.carId || "custom" });
    track("toggle_carrier", { enabled: cargoOn, cargo_id: cid, car_id: state.carId || "custom" });
    renderFilterChips();
    renderCargoChips();
    renderResults();
    if (!opts.silent) {
      showToast(cargoOn ? cargoSel.label + " 동시 적재로 다시 판정합니다." : "유모차만 적재로 판정합니다.");
    }
    return true;
  }

  /* ---------- 광고 고지 (첫 쿠팡 링크 바로 위) ---------- */

  function disclosureHTML() {
    return '<aside class="disclosure" id="disclosure">' +
      '<span class="disclosure__tag">광고 고지</span>' +
      '<p>이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.</p>' +
      '</aside>';
  }

  /* ---------- 카드 ---------- */

  function openingWarnHTML(fit, trunk) {
    if (!fit.openingWarning || !fit.opening) return "";
    return '<div class="warnbox">' +
      '<span class="warnbox__ico" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
        '<path d="M5 19V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v13"/><path d="M5 19h14"/><path d="M9 19v-6h6v6"/></svg>' +
      "</span>" +
      '<span><b>개구부 통과 주의</b> 문 높이 ' + fmtNum(fit.opening.h) + "cm · 폭 " + fmtNum(fit.opening.w) +
        "cm <br />본체 최소 단면 " + fmtNum(fit.need[0]) + " × " + fmtNum(fit.need[1]) +
        "cm — 들어가도 실을 때 걸릴 수 있어요</span></div>";
  }

  function carrierBadgeHTML(row) {
    var cargo = currentCargo();
    if (!cargo) return "";
    var c = row.carrier;
    if (!c || c.status === "na" || c.status === "unknown") return "";
    var icon = cargoIcon(cargo, "cbadge__ico");
    var badgeName = escapeHtml(c.badge || cargoBadgeName(cargo));
    var spec = escapeHtml(c.spec || cargo.spec || "");
    if (c.status === "fit") {
      return '<div class="cbadge cbadge--fit" data-cargo-id="' + escAttr(c.cargoId || cargo.id) + '">' + icon +
        "<span>" + badgeName + " <b>동시 적재 가능</b>" +
        "<small>" + spec + "</small></span></div>";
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
  /** 구매 버튼 링크 — 파트너스 딥링크(coupangUrl)가 없으면 검색 링크(coupangSearchUrl)로 대체합니다. */
  function coupangHref(s) {
    if (s && typeof s.coupangUrl === "string" && s.coupangUrl) return s.coupangUrl;
    if (s && typeof s.coupangSearchUrl === "string" && s.coupangSearchUrl) return s.coupangSearchUrl;
    return "";
  }

  function coupangButtonHTML(s) {
    var st = purchaseState(s);
    var label = st === "discontinued" ? "국내 단종 · 오픈마켓 검색"
      : st === "soldout" ? "판매처 품절 · 검색해보기"
      : (s.coupangUrl ? "쿠팡 최저가 보기" : "쿠팡에서 검색하기");
    var cls = "btn--coupang" + (st === "on" ? "" : " btn--coupang--off");
    var href = coupangHref(s);
    if (href) {
      return '<a class="' + cls + '" href="' + escapeHtml(href) +
        '" target="_blank" rel="noopener" data-keyword="' + escapeHtml(s.keyword) +
        '" data-stroller="' + s.id + '" data-avail="' + st + '">' + label + ' <span aria-hidden="true">↗</span></a>';
    }
    return '<button type="button" class="' + cls + '" data-keyword="' + escapeHtml(s.keyword) +
      '" data-stroller="' + s.id + '" data-avail="' + st + '">' + label + ' <span aria-hidden="true">↗</span></button>';
  }

  /** 단종·품절 배지 — 목록에서 구매 가능 여부가 한 눈에 보이게 */
  function availabilityBadgeHTML(s) {
    var label = availabilityLabel(s);
    return label ? '<span class="pill pill--muted">' + label + "</span>" : "";
  }

  function heroFlagText(row) {
    if (!isBuyable(row.stroller)) return "베스트 매치 · " + availabilityLabel(row.stroller) + " 모델";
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
    var s = row.stroller, fit = row.fit;
    var hero = !!opts.hero;
    var meta = verdictMeta(fit.rating);
    var cargo = currentCargo();
    var showCarrier = !!cargo && row.carrier && row.carrier.status === "fit";
    var comment = commentFor(row, { carrier: !!cargo });

    var badges = "";
    if (s.cabin) badges += '<span class="pill pill--cabin">기내 반입</span>';
    badges += availabilityBadgeHTML(s);

    var priceLine = (typeof s.price === "number")
      ? fmtPrice(s.price)
      : (s.priceLabel || "가격 미확인");
    var priceNote = "";
    if (s.priceNote && s.priceNote.indexOf("미확인") === -1) priceNote = s.priceNote;

    return '<article class="stroller stroller--' + meta.cls + (hero ? " stroller--hero" : "") +
      '" data-id="' + s.id + '" data-avail="' + purchaseState(s) + '">' +
      (hero ? '<div class="flag"><span class="flag__dot"></span><span class="flag__text">' + escapeHtml(heroFlagText(row)) +
        "</span>" + compareButtonHTML(s) + "</div>" : "") +
      '<div class="stroller__top">' +
        '<div class="stroller__ident">' +
          '<span class="stroller__mark stroller__mark--' + meta.cls + '">' + typeIcon(s.type) + "</span>" +
          '<div><span class="stroller__brand">' + escapeHtml(s.brand) + " · " + escapeHtml(s.type) + "</span>" +
            '<h3 class="stroller__name">' + escapeHtml(s.model) + "</h3></div>" +
        "</div>" +
        '<div class="stroller__badges"><span class="verdict verdict--' + meta.cls + '"' +
          (meta.note ? ' title="' + escAttr(meta.note) + '"' : "") + '>' + meta.text + "</span>" +
          (meta.note ? '<span class="verdict-note">' + escAttr(meta.note) + "</span>" : "") +
          badges + (hero ? "" : compareButtonHTML(s)) + "</div>" +
      "</div>" +
      (comment ? '<p class="comment">' + escapeHtml(comment) + "</p>" : "") +
      figureHTML(trunk, s, fit, { compact: !hero, carrier: showCarrier ? row.carrier : null }) +
      carrierBadgeHTML(row) +
      openingWarnHTML(fit, trunk) +
      '<div class="specs">' +
        '<span class="spec"><em>접었을 때</em><b>' + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "</b>cm</span>" +
        '<span class="spec"><em>무게</em><b>' + fmtNum(s.weight) + "</b>kg</span>" +
        '<span class="spec spec--grow"><em>가격</em><b>' + priceLine + "</b>" +
          (priceNote ? "<small>" + escapeHtml(priceNote) + "</small>" : "") + "</span>" +
      "</div>" +
      '<div class="stroller__actions">' +
        coupangButtonHTML(s) +
        saveImageButtonHTML(s) +
      "</div>" +
      /* 상세·출처는 메인 버튼 줄에서 떼어 아래 줄에 담백하게 — 펼쳐도 버튼 폭이 흔들리지 않습니다. */
      '<details class="note"><summary>상세·출처</summary>' +
        "<p>" + escapeHtml(s.note) + "</p>" +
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

  /* 개구부(문) 높이가 내부 높이보다 낮은 차종 — 카드마다 반복하지 않고 상단에 한 번 */
  function openingNoteHTML(trunk) {
    if (!trunk || typeof trunk.openingH !== "number" || trunk.openingH >= trunk.h - 0.05) return "";
    return '<p class="openingnote"><span aria-hidden="true">⚠</span>' +
      "개구부 높이 " + fmtNum(trunk.openingH) + "cm · 본체가 들어가도 문으로 넣을 때 걸릴 수 있어요</p>";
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
    renderCtrlBar();

    if (!trunk || !hasDims(trunk)) {
      state.results = null;
      els.results.innerHTML = startHTML();
      els.resultTitle.textContent = "차종을 선택하면 결과가 나옵니다";
      els.resultSub.textContent = state.carId
        ? "선택한 차종의 치수가 일부 비어 있습니다. 직접 입력으로 폭을 채워 주세요."
        : "차종을 고르면 트렁크 도면 위에 유모차가 어디에 어떻게 들어가는지 그려 드립니다.";
      els.actionbar.hidden = true;
      updateFilterFoot();
      renderCompareBar();
      return;
    }

    var filterInput = Object.assign({}, state.filters, { cargoId: state.cargoId, query: state.query });
    var res = buildResults(trunk, DATA.strollers, filterInput);
    state.results = res;

    els.resultTitle.textContent = state.trunkLabel +
      (trunk.seatMode ? " · " + trunk.seatMode.label : "") + " · 트렁크 " +
      fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm";
    els.resultSub.textContent = "여유 " + res.roomy.length + "종 · 빠듯함 " + res.tight.length +
      "종 · 불가 " + res.no.length + "종" + (res.filteredOut ? " (필터로 " + res.filteredOut + "종 제외)" : "");

    var best = pickHero(res);
    /* 광고 고지는 요약 박스 아래 · 첫 유모차 카드(첫 쿠팡 링크) 바로 위 */
    var html = summaryHTML(res) + openingNoteHTML(trunk) + disclosureHTML();

    if (best) {
      html += '<section class="herofit">' + strollerCardHTML(best, trunk, { hero: true }) + "</section>";
    }

    var restRoomy = res.roomy.filter(function (r) { return r !== best; });
    var restTight = res.tight.filter(function (r) { return r !== best; });
    var fitRows = restRoomy.concat(restTight);

    /* 필터·검색을 조작했거나 더 보기를 누르면 전체, 아니면 상위 추천만 — 검색 중에는 접지 않음 */
    var showAll = !!opts.all || state.expanded || filtersActive();
    var shown = showAll ? fitRows : fitRows.slice(0, PICK_COUNT);
    var hiddenCount = fitRows.length - shown.length;

    if (shown.length) {
      if (showAll) {
        html += blockHTML("여유 있게 적재", restRoomy, "roomy");
        html += blockHTML("빠듯하게 적재", restTight, "tight");
      } else {
        html += '<section class="block block--picks">' +
          '<header class="block__head"><h2><i class="dot dot--roomy"></i>추천 유모차 <em>' + shown.length +
            "</em></h2><span>여유 " + res.roomy.length + " · 빠듯함 " + res.tight.length + "</span></header>" +
          '<div class="block__list">' + shown.map(function (r) {
            return strollerCardHTML(r, trunk, {});
          }).join("") + "</div></section>";
      }
    }

    if (hiddenCount > 0) {
      html += '<button type="button" class="btn btn--more" data-more="1">나머지 ' + hiddenCount +
        "개 더 보기 <span aria-hidden=\"true\">▾</span></button>";
    }

    if (res.no.length) {
      html += '<section class="block block--no"><header class="block__head"><h2>' +
        '<i class="dot dot--no"></i>적재 불가 <em>' + res.no.length + "</em></h2></header>" +
        '<details class="fold"><summary>불가 ' + res.no.length + "종 도면까지 보기</summary>" +
        '<div class="block__list">' + res.no.map(function (r) {
          return strollerCardHTML(r, trunk, {});
        }).join("") + "</div></details></section>";
    }

    if (res.unknown.length) {
      html += '<section class="block block--unknown"><header class="block__head"><h2>' +
        '<i class="dot dot--unknown"></i>판정 보류 <em>' + res.unknown.length + "</em></h2></header>" +
        '<div class="block__list">' + res.unknown.map(function (r) {
          return strollerCardHTML(r, trunk, {});
        }).join("") + "</div></section>";
    }

    if (!res.roomy.length && !res.tight.length) {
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
    bindSlideScrolls();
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

  function compareCellCarrier(row, cargo) {
    if (!cargo) return '<span class="cmp-muted">–</span>';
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
    var rows = buildCompareRows(state.compare, trunk, state.cargoId);
    var cargo = currentCargo();

    var subBits = [state.trunkLabel];
    if (trunk && trunk.seatMode && trunk.seatMode.label) subBits.push(trunk.seatMode.label);
    if (trunk) subBits.push(fmtNum(trunk.w) + " × " + fmtNum(trunk.d) + " × " + fmtNum(trunk.h) + "cm");
    subBits.push(cargo ? "추가 짐 " + cargo.short : "유모차만");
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

    var body =
      row("적재 판정", function (r) { return compareCellVerdict(r); }) +
      row("추가 짐", function (r) { return compareCellCarrier(r, cargo); }) +
      row("여유 cm", function (r) { return compareCellClear(r); }) +
      row("접은 크기", function (r) {
        var s = r.stroller;
        return '<span class="cmp-spec">' + fmtNum(s.w) + " × " + fmtNum(s.d) + " × " + fmtNum(s.h) + "cm</span>";
      }) +
      row("무게", function (r) { return '<span class="cmp-spec">' + fmtNum(r.stroller.weight) + "kg</span>"; }) +
      row("가격", function (r) { return '<span class="cmp-spec">' + escapeHtml(comparePriceText(r.stroller)) + "</span>"; }) +
      '<tr class="cmp-buyrow"><th scope="row"><span class="sr-only">구매</span></th>' +
        rows.map(function (r) { return '<td data-stroller="' + r.stroller.id + '">' + coupangButtonHTML(r.stroller) + "</td>"; }).join("") +
      "</tr>";

    els.compareBody.innerHTML = '<table class="cmp-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>";
  }

  function openCompare() {
    if (!state.trunk || !hasDims(state.trunk)) return;
    var ids = buildCompareRows(state.compare, state.trunk, state.cargoId).map(function (r) { return r.stroller.id; });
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
      carId: state.carId, cargoId: state.cargoId, url: stateShareUrl()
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

  function paintPanelView(panel, view) {
    if (!panel) return;
    var slides = panel.querySelector(".diag-slides");
    if (slides) slides.setAttribute("data-view", view);
    syncPanelHeight(panel);
    var idx = view === "top" ? 1 : 0;
    Array.prototype.forEach.call(panel.querySelectorAll(".diag-tab"), function (b) {
      var on = b.getAttribute("data-view") === view;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    Array.prototype.forEach.call(panel.querySelectorAll(".diag-dot"), function (b, i) {
      var on = i === idx;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  function setPanelView(panel, view, smooth) {
    if (!panel) return;
    var target = view === "top" ? 1 : 0;
    var slides = panel.querySelector(".diag-slides");
    paintPanelView(panel, view);
    if (!slides) return;
    var left = Math.max(0, slides.clientWidth || 0) * target;
    syncPanelHeight(panel);
    if (smooth && typeof slides.scrollTo === "function") {
      try { slides.scrollTo({ left: left, behavior: "smooth" }); return; } catch (e) { /* 무시 */ }
    }
    slides.scrollLeft = left;
  }

  /* 손가락 스와이프 → 탭·점 인디케이터 동기화 */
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
        paintPanelView(slides.closest(".diag-panel"), view);
      }, { passive: true });
    });
  }

  /**
   * 슬라이드 컨테이너 높이를 지금 보이는 도면 높이에 맞춘다.
   * (전에는 위에서 보기가 더 커서 뒤에서 보기 아래에 빈 어둠이 남았음)
   */
  function syncPanelHeight(panel) {
    if (!panel) return;
    var slides = panel.querySelector(".diag-slides");
    if (!slides) return;
    var idx = slides.getAttribute("data-view") === "top" ? 1 : 0;
    var slide = slides.children[idx];
    var inner = slide && slide.firstElementChild;
    if (!inner || typeof inner.getBoundingClientRect !== "function") return;
    var h = Math.ceil(inner.getBoundingClientRect().height);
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
    /* 추가 짐 시트 — 고르면 바로 반영하고 시트를 닫는다 */
    if (els.cargoChips) {
      els.cargoChips.addEventListener("click", function (e) {
        var btn = e.target.closest(".cargo-chip");
        if (!btn) return;
        if (setCargo(btn.getAttribute("data-cargo-id"))) closeSheet();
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
      syncUrl();
      renderResults();
    });
    els.filterWeight.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.filterWeight, btn);
      state.filters.maxWeight = btn.dataset.weight ? parseFloat(btn.dataset.weight) : null;
      updateFilterMore();
      syncUrl();
      renderResults();
    });
    els.filterPrice.addEventListener("click", function (e) {
      var btn = e.target.closest(".chip");
      if (!btn) return;
      setActive(els.filterPrice, btn);
      state.filters.maxPrice = btn.dataset.price ? parseFloat(btn.dataset.price) : null;
      updateFilterMore();
      syncUrl();
      renderResults();
    });
    if (els.filterCarrier) {
      els.filterCarrier.addEventListener("click", function (e) {
        var btn = e.target.closest(".chip");
        if (!btn) return;
        state.filters.carrierOnly = !state.filters.carrierOnly;
        syncUrl();
        renderFilterChips();
        renderResults();
      });
    }

    /* 유모차 이름 검색 — 29종 중 모델명·브랜드명으로 즉시 필터 (검색 중에는 접지 않음) */
    if (els.strollerSearch) {
      var onStrollerSearch = function () {
        state.query = (els.strollerSearch.value || "").trim();
        state.expanded = false;
        renderSearchHint();
        syncUrl();
        renderResults();
      };
      els.strollerSearch.addEventListener("input", onStrollerSearch);
      els.strollerSearch.addEventListener("search", onStrollerSearch);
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
        var saveRow = findRow(saveBtn.getAttribute("data-stroller"));
        if (!saveRow) {
          showToast("결과를 다시 불러온 뒤 시도해 주세요.");
          return;
        }
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        saveShareImage(saveRow, {
          trunk: state.trunk,
          trunkLabel: state.trunkLabel,
          carId: state.carId,
          cargoId: state.cargoId
        }).then(function () { saveBtn.disabled = false; });
        return;
      }
      var moreBtn = e.target.closest(".btn--more");
      if (moreBtn) {
        state.expanded = true;
        renderResults();
        return;
      }
      var viewBtn = e.target.closest(".diag-tab, .diag-dot");
      if (viewBtn) {
        setPanelView(viewBtn.closest(".diag-panel"), viewBtn.getAttribute("data-view"), true);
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
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" && e.key !== "Esc") return;
        if (sheetIsOpen()) { closeSheet(); return; }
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

    if (q.filters.type) state.filters.type = q.filters.type;
    if (q.filters.maxWeight != null) state.filters.maxWeight = q.filters.maxWeight;
    if (q.filters.maxPrice != null) state.filters.maxPrice = q.filters.maxPrice;
    if (q.filters.carrierOnly) state.filters.carrierOnly = true;
    if (q.cargoId) state.cargoId = q.cargoId;
    if (state.cargoId === "none") state.filters.carrierOnly = false;
    renderCargoChips();
    if (q.query) {
      state.query = q.query;
      if (els.strollerSearch) els.strollerSearch.value = q.query;
    }
    if (q.compare.length) state.compare = q.compare.slice(0, COMPARE_MAX);
    renderFilterChips();
    renderSearchHint();
    /* 링크로 들어온 화면에 상세 필터가 걸려 있으면 왜 결과가 좁은지 보이도록 펼쳐 둔다 */
    if (els.filterMore && detailFilterCount() > 0) els.filterMore.open = true;

    if (q.carId) {
      els.carSelect.value = q.carId;
      selectCar(q.carId, { scroll: false, method: "deeplink", seat: q.seatModeId || null });
      return true;
    }
    if (q.custom) {
      els.customW.value = String(q.custom.w);
      els.customD.value = String(q.custom.d);
      els.customH.value = String(q.custom.h);
      els.customOw.value = q.custom.ow != null ? String(q.custom.ow) : "";
      els.customOh.value = q.custom.oh != null ? String(q.custom.oh) : "";
      switchMode("custom");
      applyCustom({ scroll: false, method: "deeplink" });
      return true;
    }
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
      applyFilter: $("apply-filter"),
      resetFilter: $("reset-filter"),
      method: $("method"),
      carSearch: $("car-search"),
      carSelect: $("car-select"),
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
      filterType: $("filter-type"),
      filterWeight: $("filter-weight"),
      filterPrice: $("filter-price"),
      filterCarrier: $("filter-carrier"),
      filterMore: $("filter-more"),
      filterMoreBadge: $("filter-more-badge"),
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
    COMPARE_MAX: COMPARE_MAX,
    CUSTOM_STORE_KEY: CUSTOM_STORE_KEY,
    strollerById: strollerById,
    strollerMatchesQuery: strollerMatchesQuery,
    buildCompareRows: buildCompareRows,
    buildQueryFromState: buildQueryFromState,
    parseQuery: parseQuery,
    stateFromQuery: stateFromQuery,
    parseCustomDims: parseCustomDims,
    disclosureHTML: disclosureHTML,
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
    buildResults: buildResults,
    buildShareText: buildShareText,
    shareUrl: shareUrl,
    SITE_URL: SITE_URL,
    commentFor: commentFor,
    renderPlanSVG: renderPlanSVG,
    renderHeightSVG: renderHeightSVG,
    renderRearSVG: renderRearSVG,
    worldRefs: worldRefs,
    PLAN_PAD: PLAN_PAD,
    REAR_PAD: REAR_PAD,
    SIDE_MAXH: SIDE_MAXH,
    rearGeometry: rearGeometry,
    archWidth: archWidth,
    frameKindFor: frameKindFor,
    bodyTypeFor: bodyTypeFor,
    REAR_BODY_STYLE: REAR_BODY_STYLE,
    figureHTML: figureHTML,
    openingNoteHTML: openingNoteHTML,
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
    cardImageFit: cardImageFit,
    renderShareCard: renderShareCard,
    paintShareCard: paintShareCard,
    drawShareCard: paintShareCard,
    saveShareImage: saveShareImage,
    saveImageButtonHTML: saveImageButtonHTML,
    shareOrDownloadCard: shareOrDownloadCard,
    coupangHref: coupangHref,
    coupangButtonHTML: coupangButtonHTML,
    availabilityBadgeHTML: availabilityBadgeHTML,
    strollerCardHTML: strollerCardHTML
  };
});
