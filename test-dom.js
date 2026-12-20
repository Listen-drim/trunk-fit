/*
 * 트렁크핏 v2 — 화면(DOM) 동작 검증
 * 실행: NODE_PATH=<jsdom 설치 경로> node test-dom.js
 * (jsdom 이 없으면 이 파일은 건너뜁니다: node test.js 만으로도 로직 검증은 됩니다)
 */
const path = require("path");
const fs = require("fs");

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch (e) {
  console.log("jsdom 이 없어 DOM 테스트를 건너뜁니다.");
  process.exit(0);
}

/* 이 환경(메모리 ~2GB)에서는 jsdom 페이지 수십 개를 만드는 동안 RSS 가 한도에 붙어
   간헐적으로 OOM 이 납니다. --expose-gc 로 한 번 더 실행해 window.close() 뒤 full GC 를 돌립니다. */
if (typeof global.gc !== "function" && !process.env.TRUNKFIT_TEST_NO_REEXEC) {
  const { spawnSync } = require("child_process");
  const child = spawnSync(process.execPath, ["--expose-gc", __filename], {
    stdio: "inherit",
    env: Object.assign({}, process.env, { TRUNKFIT_TEST_NO_REEXEC: "1" })
  });
  process.exit(child.status == null ? 1 : child.status);
}
const RealJSDOM = JSDOM;
JSDOM = function () {
  const inst = new RealJSDOM(...arguments);
  const realClose = inst.window.close.bind(inst.window);
  inst.window.close = function () {
    realClose();
    if (typeof global.gc === "function") {
      try { global.gc(); global.gc(); } catch (e) { /* 무시 */ }
    }
  };
  return inst;
};

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; return; }
  fail++;
  failures.push(name + (extra ? " → " + extra : ""));
}

const file = path.join(__dirname, "index.html");
const html = fs.readFileSync(file, "utf8");

const errors = [];
const dom = new JSDOM(html, {
  url: "https://example.com/",
  runScripts: "dangerously",
  resources: undefined,
  pretendToBeVisual: true,
  beforeParse(window) {
    window.addEventListener("error", (e) => errors.push(e.message));
  }
});

// 로컬 스크립트를 순서대로 주입 (jsdom 은 file:// 리소스를 로드하지 않도록 설정)
const win = dom.window;
const doc = win.document;
const inject = (src) => {
  const el = doc.createElement("script");
  el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8");
  doc.body.appendChild(el);
};

const DATA = require("./data.js");
inject("data.js");
inject("app.js");
doc.dispatchEvent(new win.Event("DOMContentLoaded", { bubbles: true }));

const $ = (id) => doc.getElementById(id);
const qsa = (sel, root = doc) => Array.from(root.querySelectorAll(sel));
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

setTimeout(() => {
  check("스크립트 오류 없음", errors.length === 0, errors.join(" | "));
  check("data.js 로드", !!win.STF_DATA && win.STF_DATA.cars.length === DATA.cars.length);
  check("app.js 로드", !!win.STF && typeof win.STF.evaluateFit === "function");

  /* ---------- 기본 화면 ---------- */
  check("차종 옵션 수 = 데이터 수", qsa("#car-select option").filter((o) => o.value).length === DATA.cars.length);
  check("브랜드 optgroup 존재", qsa("#car-select optgroup").length >= 5);
  check("브랜드 칩 렌더", qsa("#brand-chips .chip").length >= 6);
  check("유형 칩에 아이콘", qsa("#filter-type .chip__ico svg").length >= 3);
  check("캐리어 필터 칩 존재", qsa("#filter-carrier .chip").length === 1);

  /* ---------- v3.12 선택 칩 대비 · 필터 다이어트 · 보조 링크 · 라이트 리디자인 ---------- */
  const cssSrc = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  const cssDom = cssSrc;
  check("라이트 배경·카드·보더 토큰", /--bg:\s*#f4f6f8/i.test(cssSrc) && /--surface:\s*#ffffff/i.test(cssSrc) &&
    /--line:\s*#e5e8eb/i.test(cssSrc), (cssSrc.match(/--bg:[^;]*/) || [])[0]);
  check("본문·보조 텍스트 토큰(#191F28·#6B7684)", /--ink:\s*#191f28/i.test(cssSrc) && /--muted:\s*#6b7684/i.test(cssSrc));
  check("다크 모드 자동 전환 제거(라이트 고정)", !/prefers-color-scheme:\s*dark/.test(cssSrc));
  check("선택 칩 토큰 = 짙은 차콜 채우기 #191F28", /:root\s*\{[^}]*--chip-on:\s*#191f28/i.test(cssSrc),
    (cssSrc.match(/--chip-on:[^;]*/) || [])[0]);
  check("선택 칩 글씨 = 흰색 + 굵게(800)", /--chip-on-ink:\s*#ffffff/i.test(cssSrc) &&
    /\.chip\.is-active\s*\{[^}]*background:\s*var\(--chip-on\)[^}]*color:\s*var\(--chip-on-ink\)[^}]*font-weight:\s*800/i.test(cssSrc),
    (cssSrc.match(/\.chip\.is-active\s*\{[^}]*\}/) || [])[0]);
  check("미선택 칩 = 연회색 바탕 + 차분한 회색 글씨", /--chip-idle-bg:\s*#f2f4f6/i.test(cssSrc) &&
    /--chip-idle-ink:\s*#4e5968/i.test(cssSrc) &&
    /\.chip\s*\{[^}]*border:\s*1px solid var\(--chip-idle-line\)[^}]*color:\s*var\(--chip-idle-ink\)/.test(cssSrc),
    (cssSrc.match(/\.chip\s*\{[^}]*\}/) || [])[0]);
  check("미선택 칩 테두리 최소화(바탕과 같은 색)", /--chip-idle-line:\s*#f2f4f6/i.test(cssSrc));
  check("브랜드 칩에서 민트 강조(chip--ghost) 제거",
    qsa("#brand-chips .chip").length >= 6 && qsa("#brand-chips .chip").every((c) => !c.classList.contains("chip--ghost")) &&
    !/\.chip--ghost\s*\{/.test(cssSrc), qsa("#brand-chips .chip").map((c) => c.className).slice(0, 3).join(" | "));
  check("브랜드 칩도 공통 .chip 스타일(미선택 회색)", qsa("#brand-chips .chip").every((c) => c.classList.contains("chip")));
  check("브랜드 '전체'만 선택(차콜) 상태", qsa("#brand-chips .chip.is-active").length === 1 &&
    qsa("#brand-chips .chip.is-active")[0].dataset.brand === "전체");
  check("유형 칩 선택 상태도 같은 규칙", qsa("#filter-type .chip.is-active").length === 1 &&
    qsa("#filter-type .chip.is-active")[0].dataset.type === "전체");

  /* AI 장식 제거 — 숫자 원 배지 · 3칸 치수 박스 · 헤더 pill */
  check("섹션 제목 앞 숫자 원 배지 제거", !doc.querySelector(".stepnum") && !/\.stepnum\s*\{/.test(cssSrc));
  check("차량 치수는 3칸 박스 대신 한 줄", !doc.querySelector(".info__dim") && !/\.info__dim\s*\{/.test(cssSrc) &&
    !/\.info__dims\s*\{[^}]*display:\s*flex/.test(cssSrc));
  check("헤더 pill 대신 잔잔한 부제 텍스트", !!$("data-badge") && /topbar__meta/.test($("data-badge").className) &&
    !doc.querySelector(".topbar__badge") && !/\.topbar__badge\s*\{/.test(cssSrc),
    $("data-badge").className + " / " + $("data-badge").textContent);
  check("박스 안 박스 줄이기 — 차량 정보는 구분선만", /\.info\s*\{[^}]*border-top:\s*1px solid var\(--line\)/.test(cssSrc) &&
    !/\.info\s*\{[^}]*background:\s*var\(--surface-2\)/.test(cssSrc),
    (cssSrc.match(/\.info\s*\{[^}]*\}/) || [])[0]);
  check("도면은 스튜디오 라이트 배경(#F8FAFC~#F1F5F9)", /--studio-1:\s*#f8fafc/i.test(cssSrc) &&
    /--studio-2:\s*#f1f5f9/i.test(cssSrc) && /\.diag-panel\s*\{[^}]*var\(--studio-1\)/.test(cssSrc),
    (cssSrc.match(/\.diag-panel\s*\{[^}]*\}/) || [])[0]);
  check("PNG 요약 카드도 스튜디오 라이트 팔레트", /bg:\s*"#F2F4F1"/.test(fs.readFileSync(path.join(__dirname, "app.js"), "utf8")) &&
    /panel:\s*"#F4F7FA"/.test(fs.readFileSync(path.join(__dirname, "app.js"), "utf8")));

  /* v3.13 — 필터는 상단 컨트롤 바 → 유모차 바텀시트 안에서 한 번에 보인다 */
  check("필터 입력은 유모차 시트(#sheet-filter) 안", ["stroller-search", "filter-type", "filter-weight", "filter-price", "filter-carrier"]
    .every((id) => $(id) && !!$(id).closest("#sheet-filter")), ["stroller-search", "filter-type", "filter-weight", "filter-price", "filter-carrier"]
    .map((id) => id + ":" + !!($(id) && $(id).closest("#sheet-filter"))).join(","));
  /* v3.45 — 세부 필터는 아코디언(details)으로 접힌다 · 유형 칩 아래 가이드 박스 */
  check("세부 필터 아코디언 details 존재(무게·가격·추가 3행 포함)", !!$("filter-more") &&
    $("filter-more").tagName === "DETAILS" &&
    ["filter-weight", "filter-price", "filter-carrier"].every((id) => !!$(id) && !!$(id).closest("#filter-more")),
    $("filter-more") && $("filter-more").tagName);
  check("세부 필터 아코디언 기본 접힘(open=false)", !!$("filter-more") && $("filter-more").open === false);
  check("세부 필터 아코디언 라벨 = '세부 필터' + '(무게 · 가격 · 기내 캐리어)'", (() => {
    if (!$("filter-more") || !$("filter-more-label") || !$("filter-more-meta")) return false;
    return $("filter-more-label").textContent === "세부 필터" &&
      /무게\s*·\s*가격\s*·\s*기내 캐리어/.test($("filter-more-meta").textContent) && $("filter-more-meta").hidden === false;
  })(), $("filter-more") && $("filter-more").querySelector("summary") && $("filter-more").querySelector("summary").textContent);
  check("세부 필터 아코디언 CSS 정의(요약 행·캐럿 회전·적용 중 강조)",
    /\.filter-more\s*>\s*summary\s*\{/.test(cssSrc) && /\.filter-more\[open\]\s+\.filter-more__caret\s*\{[^}]*rotate\(180deg\)/.test(cssSrc) &&
    /\.filter-more\.is-on\s*>\s*summary\s*\{[^}]*var\(--teal-soft\)/.test(cssSrc));
  check("유형 가이드 박스는 유형 칩 바로 아래 · 세부 필터 아코디언 바로 위", (() => {
    const guide = $("type-guide");
    if (!guide || !guide.closest("#sheet-filter")) return false;
    const typeRow = $("filter-type") && $("filter-type").closest(".filter");
    return guide.previousElementSibling === typeRow && guide.nextElementSibling === $("filter-more");
  })(), $("type-guide") && $("type-guide").previousElementSibling && $("type-guide").previousElementSibling.className);
  check("유형 가이드 박스는 차종 선택 전 안내 문구", /내 차를 고르면 유형별 적재 가능 개수/.test($("type-guide-main").textContent) &&
    $("type-guide-sub").hidden === true, $("type-guide-main") && $("type-guide-main").textContent);
  check("유형 칩 줄은 2줄 자연 줄바꿈(nowrap 강제 없음)", /\.chiprow\s*\{[^}]*flex-wrap:\s*wrap/.test(cssSrc) &&
    !/#filter-type\s*\{[^}]*nowrap/.test(cssSrc));
  check("유모차 시트 하단에 초기화·결과 보기 버튼", !!$("reset-filter") && !!$("apply-filter") &&
    !!$("reset-filter").closest("#sheet-filter") && !!$("apply-filter").closest("#sheet-filter"));
  check("유모차 시트는 dialog(aria-modal) · 기본 숨김", (() => {
    const el = $("sheet-filter");
    return !!el && el.getAttribute("role") === "dialog" && el.getAttribute("aria-modal") === "true" && el.hidden === true;
  })(), $("sheet-filter") && [$("sheet-filter").getAttribute("role"), $("sheet-filter").hidden].join("|"));

  /* 1 내 차 트렁크 — '내 차가 없어요'는 카드 헤더의 조용한 텍스트 링크 */
  const toCustom = $("to-custom");
  check("'내 차가 없어요'가 1번 카드 헤더 안", !!toCustom && !!toCustom.closest("#car-step .card__head"),
    toCustom && toCustom.parentElement && toCustom.parentElement.className);
  check("'내 차가 없어요'는 칩이 아닌 보조 링크", !!toCustom && toCustom.classList.contains("link-sub") &&
    !toCustom.classList.contains("chip"), toCustom && toCustom.className);
  check("보조 링크 스타일(배경·테두리 없음, 12px 이하)", /\.link-sub\s*\{[^}]*background:\s*none/.test(cssSrc) &&
    /\.link-sub\s*\{[^}]*border:\s*0/.test(cssSrc) &&
    /\.link-sub\s*\{[^}]*font-size:\s*(1[01]|12|1[01]\.5)px/.test(cssSrc),
    (cssSrc.match(/\.link-sub\s*\{[^}]*\}/) || [])[0]);
  check("브랜드 칩 줄에서 보조 칩 제거(한 줄 정돈)", !doc.querySelector(".brandrow") &&
    !doc.querySelector(".chip--aside") && !/\.brandrow\s*\{/.test(cssSrc) && !/\.chip--aside\s*\{/.test(cssSrc));
  check("광고 고지는 첫 결과 전(쿠팡 링크 없을 때)에는 없음", !$("disclosure"));

  /* ---------- 첫 화면 (차종 선택 전) ---------- */
  check("처음에는 하단 공유 바 숨김(hidden)", $("actionbar").hidden === true);
  check("처음에는 안내 카드만(쿠팡 링크·광고 고지 없음)", !!$("startcard") && !$("disclosure") && qsa(".stroller").length === 0);
  check("안내 카드에서 바로 내 차 선택", !!$("start-car-btn") && /내 차 선택/.test($("start-car-btn").textContent),
    $("start-car-btn") && $("start-car-btn").textContent);
  check("큰 히어로 배너 제거 → sr-only h1 유지", !doc.querySelector(".hero") && !!doc.querySelector("h1.sr-only") &&
    /들어갈까/.test(doc.querySelector("h1").textContent));
  check("'내 차가 없어요' 칩", !!$("to-custom") && $("to-custom").textContent.includes("내 차가 없어요"),
    $("to-custom") && $("to-custom").textContent);
  check("직접 입력 안내 줄글 삭제", !/줄자 실측값/.test($("car-picker").textContent));
  check("필터 힌트 문구 삭제", !$("filter-hint"));
  check("필터 라벨은 '≤' 표기", $("label-weight").textContent.includes("≤") && $("label-price").textContent.includes("≤"),
    $("label-weight").textContent + " / " + $("label-price").textContent);
  check("판정 기준은 접힌 details", !!doc.querySelector("details.method") && doc.querySelector("details.method").open === false);
  check("판정 기준 요약 문구", doc.querySelector("details.method summary").textContent.includes("상자 근사"),
    doc.querySelector("details.method summary").textContent);
  /* v3.38 — 판정 기준·한계 본문을 핵심 4개 항목으로 축약 */
  const methodLis38 = qsa("details.method ul li");
  check("v3.38 판정 기준·한계 핵심 4개 항목",
    methodLis38.length === 4 && /여유·빠듯함 기준/.test(methodLis38[0].textContent) &&
    /상자 근사 ±2~3cm/.test(methodLis38[1].textContent) && /추가 짐·2단 적층/.test(methodLis38[2].textContent) &&
    /자세·시트 조절/.test(methodLis38[3].textContent) &&
    !/높이 게이지/.test(doc.querySelector("details.method").textContent), methodLis38.length + "개");
  const reportLink = doc.querySelector("footer a[href*=\"docs.google.com/forms\"]");
  check("푸터 제보하기 링크는 Google 폼", /제보하기/.test(doc.querySelector("footer").textContent) &&
    !!reportLink && /\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform/.test(reportLink.getAttribute("href")),
    reportLink ? reportLink.getAttribute("href") : "링크 없음");
  check("푸터에 GitHub 이슈 링크 없음", !doc.querySelector('footer a[href*="github.com/Listen-drim/trunk-fit/issues"]'));

  /* ---------- 차종 선택 ---------- */
  const sel = $("car-select");
  sel.value = "sportage-nq5";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));

  check("차량 정보 표시", !$("car-info").hidden);
  check("결과 제목에 차종", $("result-title").textContent.includes("스포티지"), $("result-title").textContent);
  const cards = qsa(".stroller");
  check("결과 카드 렌더", cards.length > 0, cards.length + "개");

  /* ---------- 광고 고지 위치(v3.8): 요약 박스 아래 · 첫 유모차 카드 바로 위 ---------- */
  const disc = $("disclosure");
  check("광고 고지가 결과 안에 있음", !!disc && !!disc.closest("#results"));
  check("광고 고지 문구 원문 유지", !!disc &&
    disc.textContent.includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다."));
  /* v3.50 — 대가성 문구 바로 아래에 X-MAS 프로모션 미니 카드가 들어가고, 그 아래가 첫 유모차 카드 */
  check("광고 고지는 요약(#summaryBar) 아래 · 프로모션 카드 아래 첫 유모차 카드", (() => {
    if (!disc) return false;
    let prev = disc.previousElementSibling;
    if (prev && prev.classList.contains("openingnote")) prev = prev.previousElementSibling;
    const next = disc.nextElementSibling;
    const after = next && next.nextElementSibling;
    return !!prev && prev.id === "summaryBar" && !!next && /promo-card/.test(next.className) &&
      next.id === "promo-xmas" && !!after && /herofit/.test(after.className) &&
      !!after.querySelector(".stroller .btn--coupang");
  })(), disc && [(disc.previousElementSibling || {}).id, (disc.nextElementSibling || {}).className, (disc.nextElementSibling && disc.nextElementSibling.nextElementSibling || {}).className].join(" | "));
  check("첫 쿠팡 링크보다 광고 고지가 문서 앞에", (() => {
    const firstBuy = doc.querySelector(".btn--coupang");
    return !!disc && !!firstBuy &&
      (disc.compareDocumentPosition(firstBuy) & win.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  })());
  check("광고 고지 아래에 첫 카드의 쿠팡 버튼", !!disc && !!disc.nextElementSibling &&
    !!disc.nextElementSibling.nextElementSibling &&
    !!disc.nextElementSibling.nextElementSibling.querySelector(".btn--coupang"));
  check("첫 화면은 상위 추천만(베스트 매치 1 + 추천 5)", qsa(".stroller--hero").length === 1 &&
    qsa(".block--picks .stroller").length === 5 &&
    cards.length === 6 + qsa(".block--no .stroller").length, cards.length + "개");
  check("여유/딱맞음 카드는 문장을 쓰지 않음", qsa(".stroller--roomy .comment").length === 0,
    qsa(".stroller--roomy .comment").length + "개");
  check("불가 카드에만 주의 1줄", qsa(".stroller--no .comment").length === qsa(".stroller--no").length);
  check("판정 배지 존재", qsa(".verdict").length === cards.length);
  check("쿠팡 버튼 존재", qsa(".btn--coupang").length === cards.length);
  check("가격 표기 중복 없음", !$("results").innerHTML.includes("가격 미확인 · 가격 미확인"));
  check("하단 액션바 표시", !$("actionbar").hidden);
  check("요약 문구는 차종 한 줄(중복 숫자 없음)", $("actionbar-summary").textContent.includes("스포티지") &&
    !/여유\s*\d/.test($("actionbar-summary").textContent), $("actionbar-summary").textContent);

  /* ---------- 나머지 더 보기 ---------- */
  const moreBtn = qsa(".btn--more")[0];
  check("나머지 더 보기 버튼", !!moreBtn && /나머지 \d+개 더 보기/.test(moreBtn.textContent), moreBtn && moreBtn.textContent);
  click(moreBtn);
  check("더 보기 → 전체 결과", qsa(".stroller").length === DATA.strollers.length, qsa(".stroller").length + "개");
  check("더 보기 후 버튼 사라짐", !qsa(".btn--more").length);

  /* ---------- v3.10 실사용 여유 점선 버퍼 ---------- */
  const allCards = qsa(".stroller");
  check("전체 카드 후면 뷰에 실사용 버퍼 점선", qsa('.diag-slide[data-slide="rear"] [data-el="real-buffer"]').length === allCards.length,
    qsa('.diag-slide[data-slide="rear"] [data-el="real-buffer"]').length + "/" + allCards.length);
  check("전체 카드 탑뷰에 실사용 버퍼 점선", qsa('.diag-slide[data-slide="top"] .diag-panel__plan [data-el="real-buffer"]').length === allCards.length,
    qsa('.diag-slide[data-slide="top"] .diag-panel__plan [data-el="real-buffer"]').length + "/" + allCards.length);
  check("버퍼는 점선 테두리 + margin 속성(3 또는 5)", qsa('[data-el="real-buffer"]').every((r) =>
    r.getAttribute("stroke-dasharray") === "4 3" && ["3", "5"].includes(r.getAttribute("data-margin")) &&
    (r.getAttribute("stroke") || "").toUpperCase() === "#EA580C"));
  check("버퍼 마진이 카드 유형과 일치(휴대용 3·그 외 5)", allCards.every((c) => {
    const sd = DATA.strollers.find((x) => x.id === c.dataset.id);
    const want = sd.type === "휴대용" ? "3" : "5";
    const els = c.querySelectorAll('[data-el="real-buffer"]');
    return !!sd && els.length === 2 && Array.from(els).every((e) => e.getAttribute("data-margin") === want);
  }));
  check("도면 범례에 시트·바퀴 여유 항목", qsa(".lg--buffer").length === qsa(".diag-panel").length &&
    qsa(".diag__legend").every((l) => /시트·바퀴 여유\(\+(3|5)cm\)/.test(l.textContent)),
    qsa(".diag__legend")[0] && qsa(".diag__legend")[0].textContent.slice(0, 120));
  const tightCards = qsa(".stroller--tight");
  check("빠듯함 카드 존재(스포티지: 페도라 L5)", tightCards.length > 0 && tightCards.some((c) => c.dataset.id === "fedora-l5"),
    tightCards.map((c) => c.dataset.id).join(","));
  check("빠듯함 배지 문구 + 한 줄 간섭 라벨", tightCards.every((c) => {
    const v = c.querySelector(".verdict"), n = c.querySelector(".verdict-note");
    return v && v.textContent.trim() === "빠듯함" && n && n.textContent.trim() === "시트·바퀴 간섭 주의";
  }));
  check("여유 적재 배지 문구", qsa(".stroller--roomy .verdict").length > 0 &&
    qsa(".stroller--roomy .verdict").every((v) => v.textContent.trim() === "여유 적재"));
  check("빠듯함이 아닌 카드에는 간섭 라벨 없음", allCards.filter((c) => !c.classList.contains("stroller--tight"))
    .every((c) => !c.querySelector(".verdict-note")));
  check("빠듯함 카드에도 도면 버퍼 2장", tightCards.every((c) => c.querySelectorAll('[data-el="real-buffer"]').length === 2));

  /* 하단 한 줄 요약 — 0 <= 여유 < margin 인 변에만 강조 */
  let tightChipBad = 0, tightChipN = 0, tightChipHit = 0;
  allCards.forEach((c) => {
    const sd = DATA.strollers.find((x) => x.id === c.dataset.id);
    const mm = sd.type === "휴대용" ? 3 : 5;
    c.querySelectorAll(".dchip--sum").forEach((el) => {
      const mt = /(가로|세로|높이) \+([\d.]+)/.exec(el.textContent);
      if (!mt) return;
      tightChipN++;
      const isTight = parseFloat(mt[2]) < mm - 1e-9;
      if (isTight) tightChipHit++;
      if (el.classList.contains("chip--tight") !== isTight) tightChipBad++;
    });
  });
  check("빠듯한 변 강조 = 여유 < margin 인 변에만", tightChipBad === 0 && tightChipN > 0 && tightChipHit > 0,
    tightChipBad + "건 불일치 / 칩 " + tightChipN + "개 · 강조 " + tightChipHit);
  check("빠듯함 카드는 최소 한 변 chip--tight", tightCards.length > 0 &&
    tightCards.every((c) => c.querySelectorAll(".dchip.chip--tight").length >= 1));
  check("여유 적재 카드에는 chip--tight 없음",
    qsa(".stroller--roomy").length > 0 && qsa(".stroller--roomy").every((c) => !c.querySelector(".chip--tight")));
  check("새 칩 테두리 스타일(.dchip.chip--tight) 정의", /\.dchip\.chip--tight\s*\{[^}]*#b45309/.test(
    fs.readFileSync(path.join(__dirname, "styles.css"), "utf8")));

  /* ---------- v3.14 도면 하단 다이어트 + 차체 일러스트 ---------- */
  const cssNow = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  check("카드마다 하단 한 줄 요약 1개", qsa(".dchiprow--sum").length === allCards.length &&
    qsa(".dsum").length === allCards.length, qsa(".dchiprow--sum").length + "/" + allCards.length);
  check("요약 = 머리(여유/빠듯/부족) + 가로·세로·높이 항목", qsa(".dsum").every((el) => {
    const lead = el.querySelector(".dsum__lead");
    const axes = Array.from(el.querySelectorAll(".dchip--sum")).map((c) => c.getAttribute("data-axis"));
    return lead && /여유|빠듯|부족/.test(lead.textContent) &&
      (lead.textContent === "부족" ? axes.length === 1 : axes.join(",") === "w,d,h");
  }), qsa(".dsum")[0] && qsa(".dsum")[0].textContent);
  check("요약 항목은 알약 배경 없이 한 줄", /\.dchip--sum\s*\{[^}]*background:\s*none/.test(cssNow) &&
    /\.dchiprow--sum\s*\{[^}]*flex-wrap:\s*nowrap/.test(cssNow) &&
    /\.dsum\s*\{[^}]*white-space:\s*nowrap/.test(cssNow));
  check("카드마다 범례는 한 줄(두 줄 그룹 없음)", qsa(".diag__legend").length === allCards.length &&
    !doc.querySelector(".lgrow") && !/\.lgrow\s*\{/.test(cssNow) &&
    qsa(".diag__legend").every((l) => l.querySelectorAll(".lg-item").length >= 2),
    qsa(".diag__legend")[0] && qsa(".diag__legend")[0].textContent);
  check("범례에서 남는 공간·휠하우스 항목 제거", !qsa(".lg--free").length && !qsa(".lg--arch").length &&
    !/\.lg--free\s*\{/.test(cssNow) && !/\.lg--arch\s*\{/.test(cssNow));
  check("후면 뷰마다 AI 차체·유모차 사진",
    qsa('.diag-slide[data-slide="rear"] [data-el="body-photo"]').length === allCards.length &&
    qsa('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]').length === allCards.length &&
    qsa('.diag-slide[data-slide="rear"] [data-el="cavity"]').length === allCards.length,
    qsa('.diag-slide[data-slide="rear"] [data-el="body-photo"]').length + "/" + allCards.length);
  const curCar0 = DATA.cars.find((x) => x.id === doc.getElementById("car-select").value);
  const wantType0 = curCar0 ? win.STF.bodyTypeFor({ segment: curCar0.segment, w: curCar0.w, h: curCar0.h }) : null;
  check("차체 타입이 차급에 따라 정해진다", !!wantType0 && allCards.every((c) => {
    const types = Array.from(c.querySelectorAll('.diag-slide[data-slide="rear"] [data-body-type]')).map((el) => el.getAttribute("data-body-type"));
    return types.length === 1 && types[0] === wantType0;
  }), (curCar0 && curCar0.name) + " → " + wantType0 + " / " + allCards.slice(0, 2).map((c) =>
    Array.from(c.querySelectorAll("[data-body-type]")).map((el) => el.getAttribute("data-body-type")).join(",")).join(" "));
  check("차체 사진은 개구부 정규화 좌표를 갖는다", (() => {
    const nodes = qsa('.diag-slide[data-slide="rear"] [data-el="body-photo"]');
    return nodes.length > 0 && nodes.every((n) => {
      const v = (n.getAttribute("data-open") || "").split(",").map(parseFloat);
      return v.length === 4 && v.every((x) => x > 0 && x < 1.01);
    });
  })());

  sel.value = "sportage-nq5";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  check("차종을 다시 고르면 추천 5개로 복귀", qsa(".block--picks .stroller").length === 5,
    qsa(".block--picks .stroller").length + "개");

  /* 판매 중 모델이 먼저 — 단종·품절은 뒤 */
  const availOrder = qsa(".stroller").map((c) => c.dataset.avail);
  check("베스트 매치는 판매 중 모델", qsa(".stroller--hero")[0].dataset.avail === "on",
    qsa(".stroller--hero")[0].dataset.id + " / " + qsa(".stroller--hero")[0].dataset.avail);

  /* ---------- 도면 ---------- */
  check("카드마다 도면 패널", qsa(".diag-panel").length === cards.length, qsa(".diag-panel").length + "/" + cards.length);
  check("카드마다 평면 도면", qsa(".diag-panel__plan svg").length === cards.length);
  /* v3.21 — 탑뷰 오른쪽 세로 높이 게이지를 없애고 도면이 카드 가로폭을 그대로 쓴다 */
  check("v3.21 — 탑뷰에 높이 게이지 없음(카드 전체에 gauge 요소 0)",
    qsa(".diag-panel__gauge, .diag--gauge, [data-view='gauge'], [data-gauge]").length === 0,
    qsa(".diag-panel__gauge").length + "개");
  check("v3.21 — 위에서 보기 body 는 도면 칸 하나만(좌우 칼럼 분할 없음)", qsa(".diag-panel__body").length === cards.length &&
    qsa(".diag-panel__body").every((b) => b.children.length === 1 &&
      b.firstElementChild.classList.contains("diag-panel__plan") &&
      !!b.querySelector("svg.diag--plan") && !b.querySelector(".diag-panel__gauge")),
    qsa(".diag-panel__body")[0] && qsa(".diag-panel__body")[0].children.length);
  check("v3.21 — 탑뷰 도면은 가로 100% 로 카드 가로폭을 따른다",
    qsa('.diag-slide[data-slide="top"] .diag-panel__plan svg').length === cards.length &&
    qsa('.diag-slide[data-slide="top"] .diag-panel__plan svg').every((s) => s.getAttribute("width") === "100%" &&
      /max-width:[\d.]+px/.test(s.getAttribute("style") || "")));
  check("도면에 유모차 아이콘", qsa(".diag-panel__plan svg g path").length > 0);
  check("도면 수치 칩(여유/부족)", qsa(".dchip").length >= cards.length * 2, qsa(".dchip").length);
  check("도면에 치수 라벨", $("results").innerHTML.includes("바닥 폭 "));
  check("베스트 매치는 큰 도면", qsa(".stroller--hero .diag-panel--compact").length === 0);

  /* SVG 문법 검증 (jsdom 파서) */
  const svgEl = qsa(".diag-panel__plan svg")[0];
  const parsed = new win.DOMParser().parseFromString(svgEl.outerHTML, "image/svg+xml");
  check("도면 SVG 문법 오류 없음", !parsed.querySelector("parsererror"), parsed.querySelector("parsererror")?.textContent);
  check("도면에 NaN/undefined 없음", !/NaN|undefined/.test($("results").innerHTML));

  /* ---------- 뒤에서 보기 ↔ 위에서 보기 슬라이드 ---------- */
  check("카드마다 보기 전환 탭 2개", qsa(".diag-tabs").length === cards.length &&
    qsa(".diag-tab").length === cards.length * 2, qsa(".diag-tab").length + "/" + cards.length * 2);
  check("탭 라벨: 뒤에서 보기 / 위에서 보기", qsa(".diag-tab")[0].textContent.includes("뒤에서 보기") &&
    qsa(".diag-tab")[1].textContent.includes("위에서 보기"), qsa(".diag-tab")[0].textContent);
  check("카드마다 슬라이드 2장", qsa(".diag-slide").length === cards.length * 2, qsa(".diag-slide").length);
  check("기본 슬라이드는 뒤에서 보기", qsa(".diag-slides").every((s) => s.getAttribute("data-view") === "rear") &&
    qsa(".diag-slide")[0].getAttribute("data-slide") === "rear");
  check("카드마다 후면 뷰 SVG", qsa('.diag-slide[data-slide="rear"] svg').length === cards.length,
    qsa('.diag-slide[data-slide="rear"] svg').length + "/" + cards.length);
  check("카드마다 탑뷰 도면", qsa('.diag-slide[data-slide="top"] .diag-panel__plan svg').length === cards.length);
  check("후면 뷰에 측정 개구부 기준선", qsa('.diag-slide[data-slide="rear"] [data-el="cavity"]').length === cards.length,
    qsa('.diag-slide[data-slide="rear"] [data-el="cavity"]').length);
  /* v3.18 — 탑뷰는 AI 스튜디오 사진(3단 슬라이스) + cm 오버레이 */
  check("카드마다 탑뷰 AI 차체 사진", qsa('[data-el="plan-body-photo"]').length === cards.length,
    qsa('[data-el="plan-body-photo"]').length + "/" + cards.length);
  check("카드마다 사진 3단 슬라이스", qsa('[data-el="plan-band"]').length === cards.length * 3,
    qsa('[data-el="plan-band"]').length + "/" + cards.length * 3);
  check("탑뷰 사진은 assets/plan-trunk-*.webp", qsa('[data-el="plan-band"]').every((el) =>
    /^assets\/plan-trunk-[a-z0-9]+\.webp$/.test(el.getAttribute("href"))),
    (qsa('[data-el="plan-band"]')[0] || {}).getAttribute ? qsa('[data-el="plan-band"]')[0].getAttribute("href") : "none");
  const rearVbW = qsa('.diag-slide[data-slide="rear"] svg').map((s) => parseFloat((s.getAttribute("viewBox") || "").split(" ")[2]));
  check("고정 축척(화면): 후면 도면 viewBox 폭이 카드마다 같다",
    rearVbW.length > 0 && rearVbW.every((w) => Math.abs(w - rearVbW[0]) < 0.05), rearVbW.join(","));
  check("탑뷰에 2열 등받이/입구 라벨", $("results").innerHTML.includes("2열 등받이") &&
    $("results").innerHTML.includes("트렁크 입구 (뒤)"));
  check("도면 위 2줄 안내 문구 제거(v3.7)", qsa(".fitnote").length === 0 &&
    !/휠하우스 내측 최소폭 기준/.test($("results").textContent), qsa(".fitnote").length + "개");
  check("카드마다 반복하던 도면 주석 제거", qsa(".diag__note").length === 0);
  check("v3.20 — 도면 아래 점 인디케이터 제거", qsa(".diag-dot").length === 0 && qsa(".diag-dots").length === 0);
  check("기본 활성 탭은 뒤에서", qsa(".diag-tab.is-active").length === cards.length &&
    qsa(".diag-tab.is-active")[0].getAttribute("data-view") === "rear" &&
    qsa(".diag-tab")[0].getAttribute("aria-selected") === "true" &&
    qsa(".diag-tab")[1].getAttribute("aria-selected") === "false");

  const rearSvgEl = qsa('.diag-slide[data-slide="rear"] svg')[0];
  const rearParsed = new win.DOMParser().parseFromString(rearSvgEl.outerHTML, "image/svg+xml");
  check("후면 뷰 SVG 문법 오류 없음", !rearParsed.querySelector("parsererror"),
    rearParsed.querySelector("parsererror")?.textContent);

  /* ---------- 두 뷰 좌우 정렬 일관성 ---------- */
  const rearBoxes = qsa('.diag-slide[data-slide="rear"] [data-box="stroller"]');
  const planBoxes = qsa('.diag-slide[data-slide="top"] [data-box="plan-stroller"]');
  check("후면 뷰 유모차 박스 수", rearBoxes.length === cards.length, rearBoxes.length + "/" + cards.length);
  check("탑뷰 유모차 박스 수", planBoxes.length === cards.length, planBoxes.length + "/" + cards.length);
  const marginOfCard = (el) => {
    const c = el.closest(".stroller");
    const sd = DATA.strollers.find((x) => x.id === c.dataset.id);
    return sd.type === "휴대용" ? 3 : 5;
  };
  /* 왼쪽 벽에서 안쪽 여백 = margin/2, 여유가 그보다 좁은 빠듯한 변은 벽 안쪽에 붙인 최대치(여유) */
  const insetOfCard = (el) => {
    const c = el.closest(".stroller");
    const sd = DATA.strollers.find((x) => x.id === c.dataset.id);
    const tr = DATA.cars.find((x) => x.id === "sportage-nq5");
    const fit = win.STF.evaluateFit({ w: tr.w, d: tr.d, h: tr.h, openingW: tr.openingW, openingH: tr.openingH, segment: tr.segment }, sd);
    const perm = fit.perm || fit.missPerm;
    return Math.min(marginOfCard(el) / 2, Math.max(0, tr.w - perm.w));
  };
  check("후면 뷰 유모차는 왼쪽 벽에서 margin/2 안쪽",
    rearBoxes.every((el) => parseFloat(el.getAttribute("data-cm-x")) === insetOfCard(el)),
    rearBoxes.map((el) => el.getAttribute("data-cm-x")).join(","));
  check("탑뷰 유모차는 왼쪽 벽에서 margin/2 안쪽",
    planBoxes.every((el) => parseFloat(el.getAttribute("data-cm-x")) === insetOfCard(el)),
    planBoxes.map((el) => el.getAttribute("data-cm-x")).join(","));

  /* 실제 그려진 픽셀을 cm 로 환산해 두 뷰의 왼쪽 여백이 같이 margin/2 인지 확인 (카드 전부 같은 차종) */
  const domTrunk = DATA.cars.find((c) => c.id === "sportage-nq5");
  const bandOf = (svg, innerSel, tag) => {
    const inner = svg.querySelector(innerSel);
    const box = svg.querySelector(tag);
    if (!inner || !box) return null;
    const s = parseFloat(inner.getAttribute("width")) / parseFloat(inner.getAttribute("data-cm-w"));
    const aw = win.STF.archWidth(domTrunk);
    return {
      gap: (parseFloat(box.getAttribute("x")) - (parseFloat(inner.getAttribute("x")) + aw * s)) / s,
      right: parseFloat(box.getAttribute("x")) + parseFloat(box.getAttribute("width")),
      margin: marginOfCard(svg)
    };
  };
  const rearGaps = qsa('.diag-slide[data-slide="rear"] svg').map((svg) => bandOf(svg, '[data-el="cavity"]', '[data-box="stroller"]'));
  const planGaps = qsa('.diag-slide[data-slide="top"] .diag-panel__plan svg').map((svg) => bandOf(svg, '[data-el="floor"]', '[data-box="plan-stroller"]'));
  check("후면 뷰 그려진 위치도 왼쪽 벽에서 margin/2 안쪽", rearGaps.every((g, i) => g && Math.abs(g.gap - insetOfCard(rearBoxes[i])) < 0.4),
    rearGaps.map((g) => g && g.gap.toFixed(2)).join(","));
  check("탑뷰 그려진 위치도 왼쪽 벽에서 margin/2 안쪽", planGaps.every((g, i) => g && Math.abs(g.gap - insetOfCard(planBoxes[i])) < 0.4),
    planGaps.map((g) => g && g.gap.toFixed(2)).join(","));

  /* 같은 카드의 후면/탑뷰 캐리어 가로 좌표가 같은지 */
  let carrierPairs = 0, carrierMismatch = 0;
  qsa(".diag-panel").forEach((panel) => {
    const rc = panel.querySelector('.diag-slide[data-slide="rear"] [data-el="carrier"]');
    const pc = panel.querySelector('.diag-slide[data-slide="top"] [data-el="carrier"]');
    if (!rc || !pc) return;
    carrierPairs++;
    if (rc.getAttribute("data-cm-x") !== pc.getAttribute("data-cm-x")) carrierMismatch++;
  });
  check("두 뷰 캐리어 X 좌표 일치", carrierMismatch === 0, carrierMismatch + "건 불일치");
  check("카드에 캐리어가 함께 그려진 경우", carrierPairs > 0, carrierPairs + "카드");

  /* 탭 클릭 → 위에서 보기 */
  const firstPanel = qsa(".diag-panel")[0];
  click(qsa(".diag-tab")[1]);
  check("탭 클릭 → 슬라이드 data-view=top", firstPanel.querySelector(".diag-slides").getAttribute("data-view") === "top");
  check("탭 클릭 → aria-selected 전환", qsa(".diag-tab")[0].getAttribute("aria-selected") === "false" &&
    qsa(".diag-tab")[1].getAttribute("aria-selected") === "true");
  check("탭 클릭 → 모든 카드가 같은 보기를 따른다(v3.20)", qsa(".diag-slides").every((s) => s.getAttribute("data-view") === "top"));
  click(qsa(".diag-tab")[0]);
  check("탭 다시 클릭 → 뒤에서 보기 복귀", firstPanel.querySelector(".diag-slides").getAttribute("data-view") === "rear" &&
    qsa(".diag-tab")[0].getAttribute("aria-selected") === "true");
  check("점 인디케이터 대신 탭만 남았다", firstPanel.querySelectorAll(".diag-dot").length === 0);

  /* ---------- v3.18 ① 탭을 오가도 카드 높이가 흔들리지 않는다(제로 레이아웃 시프트) ---------- */
  {
    const slides = firstPanel.querySelector(".diag-slides");
    const innerOf = (view) => firstPanel.querySelector('.diag-slide[data-slide="' + view + '"]').firstElementChild;
    const rect = (h) => ({ height: h, width: 300, top: 0, left: 0, right: 300, bottom: h, x: 0, y: 0 });
    /* jsdom 은 레이아웃이 없어 높이가 0 — 실제 브라우저의 두 도면 높이를 흉내 낸다 */
    innerOf("rear").getBoundingClientRect = () => rect(300);
    innerOf("top").getBoundingClientRect = () => rect(420);
    win.STF.syncPanelHeight(firstPanel);
    const h0 = slides.style.height;
    check("슬라이드 높이 = 두 도면 중 큰 값", h0 === "420px", h0);
    click(qsa(".diag-tab")[1]);
    const h1 = slides.style.height;
    check("위에서 보기로 전환해도 카드 높이 불변", h1 === h0, h0 + " → " + h1);
    click(qsa(".diag-tab")[0]);
    const h2 = slides.style.height;
    check("뒤에서 보기로 돌아와도 카드 높이 불변", h2 === h0, h0 + " → " + h2);
    check("작은 도면은 세로 가운데 정렬(빈 공간이 아래로 몰리지 않음)",
      /\.diag-slide\s*\{[^}]*align-items:\s*center/.test(cssDom));
    /* 반대 순서(위가 더 작은 경우)도 큰 쪽으로 고정 */
    innerOf("rear").getBoundingClientRect = () => rect(500);
    innerOf("top").getBoundingClientRect = () => rect(240);
    win.STF.syncPanelHeight(firstPanel);
    check("위에서 보기가 더 작아도 큰 쪽(500px)으로 고정", slides.style.height === "500px", slides.style.height);
    click(qsa(".diag-tab")[1]);
    check("그 상태로 전환해도 높이 불변", slides.style.height === "500px", slides.style.height);
    click(qsa(".diag-tab")[0]);
    /* 원래대로 (jsdom 기본값 0) 되돌린다 */
    delete innerOf("rear").getBoundingClientRect;
    delete innerOf("top").getBoundingClientRect;
  }

  /* ---------- v3.18 ② 유모차 자세 칩(자동·눕히기·세우기) ---------- */
  {
    const chipRow = firstPanel.querySelector(".posepick");
    check("도면 위에 유모차 자세 칩", !!chipRow);
    const chips = chipRow ? Array.from(chipRow.querySelectorAll("[data-pose]")) : [];
    check("자세 칩 3개(자동·눕히기·세우기)", chips.map((c) => c.getAttribute("data-pose")).join(",") === "auto,flat,upright",
      chips.map((c) => c.getAttribute("data-pose")).join(","));
    check("기본은 자동이 선택됨", chips[0] && chips[0].classList.contains("is-active") && chips[0].getAttribute("aria-checked") === "true");
    const hero = qsa(".stroller--hero")[0];
    const heroPermH0 = (() => {
      const b = hero.querySelector('[data-box="plan-stroller"]');
      return b ? parseFloat(b.getAttribute("height")) : null;
    })();
    click(chips[2]);
    const heroPanel = qsa(".diag-panel")[0];
    const chipsAfter = Array.from(heroPanel.querySelectorAll("[data-pose]"));
    check("칩 클릭 → 세우기 활성", chipsAfter[2].classList.contains("is-active") &&
      chipsAfter[2].getAttribute("aria-checked") === "true" && !chipsAfter[0].classList.contains("is-active"));
    check("칩 클릭 → 목록이 그 자세로 다시 그려진다", (() => {
      const b = qsa(".stroller--hero")[0].querySelector('[data-box="plan-stroller"]');
      return b && parseFloat(b.getAttribute("height")) !== heroPermH0;
    })(), heroPermH0);
    check("칩 클릭 → 주소에 pose=upright", /pose=upright/.test(win.location.search), win.location.search);
    click(chipsAfter[0]);
    check("자동으로 되돌리면 pose 파라미터 제거", !/pose=/.test(win.location.search), win.location.search);
  }

  /* ---------- v3.20 ③ 90° 회전 버튼 ---------- */
  {
    const panel0 = qsa(".diag-panel")[0];
    const rotBtn = panel0.querySelector("[data-rot]");
    check("자세 줄에 🔄 90° 회전 토글", !!rotBtn && /90° 회전/.test(rotBtn.textContent) && rotBtn.getAttribute("aria-pressed") === "false");
    const boxBefore = qsa('.diag-slide[data-slide="top"] [data-box="plan-stroller"]')[0];
    const ratioBefore = boxBefore ? parseFloat(boxBefore.getAttribute("width")) / parseFloat(boxBefore.getAttribute("height")) : null;
    const rotBefore = qsa('.diag-slide[data-slide="top"] [data-el="plan-stroller"]')[0];
    click(rotBtn);
    const panel1 = qsa(".diag-panel")[0];
    const rotAfter = panel1.querySelector("[data-rot]");
    check("회전 클릭 → 버튼이 눌린 상태", rotAfter.classList.contains("is-active") && rotAfter.getAttribute("aria-pressed") === "true");
    check("회전 클릭 → 주소에 rot=1", /rot=1/.test(win.location.search), win.location.search);
    check("회전 클릭 → 도면 유모차가 90° 돈다", (() => {
      const g = qsa('.diag-slide[data-slide="top"] [data-el="plan-stroller"]')[0];
      if (!g || g.getAttribute("data-rotated") !== "1") return false;
      const rot90 = g.getAttribute("data-rot90") === "1";
      const hasTr = /rotate\(90 [\d.]+ [\d.]+\)/.test(g.getAttribute("transform") || "");
      if (rot90 !== hasTr) return false;                 // 회전 속성 = 실제 transform
      /* v3.26 — 컷 긴 축이 화면 박스 긴 축에 그대로 맞을 때만 회전한다 */
      const b = qsa('.diag-slide[data-slide="top"] [data-box="plan-stroller"]')[0];
      const img = g.querySelector('[data-el="plan-stroller-photo"]');
      if (!b || !img) return false;
      const bw = +b.getAttribute("width"), bh = +b.getAttribute("height");
      const iw = +img.getAttribute("width"), ih = +img.getAttribute("height");
      const r = +g.getAttribute("data-cutout-ratio");
      const dw = Math.min(iw, ih * r), dh = dw / r;
      const sw = rot90 ? dh : dw, sh = rot90 ? dw : dh;
      return Math.abs(bw - bh) < 0.2 || Math.sign(bw - bh) === Math.sign(sw - sh);
    })(), (qsa('.diag-slide[data-slide="top"] [data-el="plan-stroller"]')[0] || {}).outerHTML);
    check("회전 클릭 → 바닥 박스 가로·세로가 맞바뀐다", (() => {
      const b = qsa('.diag-slide[data-slide="top"] [data-box="plan-stroller"]')[0];
      return b && ratioBefore && Math.abs(parseFloat(b.getAttribute("width")) / parseFloat(b.getAttribute("height")) - 1 / ratioBefore) < 0.06;
    })(), ratioBefore);
    check("회전 클릭 → 판정·칩이 다시 계산된다", !!qsa(".stroller--hero .dchip").length);
    const heroH0 = qsa('.diag-slide[data-slide="top"] [data-box="plan-stroller"]')[0].closest(".diag-panel").querySelector(".diag-slides").style.height;
    click(qsa(".diag-panel")[0].querySelector("[data-pose]"));
    check("회전을 켜 둔 채 자세를 바꿔도 회전 유지", (() => {
      const g = qsa('.diag-slide[data-slide="top"] [data-el="plan-stroller"]')[0];
      return !!g && g.getAttribute("data-rotated") === "1";
    })());
    const panel2 = qsa(".diag-panel")[0];
    click(panel2.querySelector("[data-pose]"));
    click(panel2.querySelector("[data-pose]"));
    click(panel2.querySelector("[data-rot]"));
    check("회전을 다시 끄면 원래 방향", (() => {
      const g = qsa('.diag-slide[data-slide="top"] [data-el="plan-stroller"]')[0];
      return !!g && g.getAttribute("data-rotated") === "0" && !/rot=/.test(win.location.search);
    })(), win.location.search);
  }

  /* ---------- v3.20 추가 9 — 목록의 모든 카드에 자세·90° 회전 줄 ---------- */
  {
    const allPanels = qsa(".diag-panel");
    check("모든 카드에 유모차 자세 줄", allPanels.length > 1 &&
      allPanels.every((p) => { const row = p.querySelector(".posepick"); return !!row && row.querySelectorAll("[data-pose]").length === 3 && !!row.querySelector("[data-rot]"); }),
      allPanels.map((p) => (p.querySelector(".posepick") ? "o" : "x")).join(""));
    check("목록 카드(compact)도 자세 줄을 숨기지 않는다", qsa(".diag-panel--compact .posepick").length > 0 &&
      qsa(".diag-panel--compact [data-rot]").length > 0);
    check("목록 카드 자세 칩은 짧은 이름", Array.from(qsa(".diag-panel--compact [data-pose]")).every((b) =>
      ["자동", "눕히기", "세우기"].includes(b.textContent.trim())), qsa(".diag-panel--compact [data-pose]").map((b) => b.textContent.trim()).join(","));
    /* 2번째 카드에서 세우기 → 전체가 그 자세로 다시 그려지고, 그 카드도 그 자리에 남는다 */
    const second = qsa(".diag-panel")[1];
    click(second.querySelector('[data-pose="upright"]'));
    const secondAfter = qsa(".diag-panel")[1];
    check("2번째 카드에서 세우기 클릭 → 활성 표시", secondAfter.querySelector('[data-pose="upright"]').classList.contains("is-active") &&
      secondAfter.querySelector('[data-pose="upright"]').getAttribute("aria-checked") === "true");
    check("2번째 카드 세우기 → 주소에 pose=upright", /pose=upright/.test(win.location.search), win.location.search);
    /* v3.62 — 카드별 자세 독립: 2번째 카드만 세우기로 바뀌고 첫 카드는 자동 그대로 */
    check("v3.62 2번째 카드 세우기 → 그 카드만 바뀌고 다른 카드는 자동 유지",
      secondAfter.querySelector('[data-pose="upright"]').classList.contains("is-active") &&
      qsa(".diag-panel")[0].querySelector('[data-pose="auto"]').classList.contains("is-active") &&
      !qsa(".diag-panel")[0].querySelector('[data-pose="upright"]').classList.contains("is-active"),
      qsa(".diag-panel").map((p) => (p.querySelector(".posechip.is-active[data-pose]") || {}).dataset && p.querySelector(".posechip.is-active[data-pose]").dataset.pose).join(","));
    /* 2번째 카드에서 90° 회전 */
    click(qsa(".diag-panel")[1].querySelector("[data-rot]"));
    check("2번째 카드에서 90° 회전 → 눌린 상태", qsa(".diag-panel")[1].querySelector("[data-rot]").classList.contains("is-active"));
    check("2번째 카드에서 90° 회전 → 도면이 돈다", (() => {
      const g = qsa(".diag-panel")[1].querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
      return !!g && g.getAttribute("data-rotated") === "1" && /rotate\(90/.test(g.getAttribute("transform") || "");
    })());
    click(qsa(".diag-panel")[1].querySelector("[data-rot]"));
    click(qsa(".diag-panel")[1].querySelector('[data-pose="auto"]'));
    check("목록 카드에서 회전·자세를 원래대로", !/rot=/.test(win.location.search) && !/pose=/.test(win.location.search), win.location.search);
    check("자세 줄은 한 줄(칩 4개가 같은 높이)", (() => {
      const row = qsa(".diag-panel")[1].querySelector(".posepick");
      const labels = Array.from(row.querySelectorAll(".posechip"));
      return labels.length === 4;
    })());
  }

  /* ---------- v3.20 ④ 보던 도면 탭이 다시 그려도 유지된다 ---------- */
  {
    click(qsa(".diag-tab")[1]);
    check("위에서 보기 탭 활성", qsa(".diag-panel")[0].querySelector(".diag-slides").getAttribute("data-view") === "top");
    /* 자세 바꾸기 → renderResults() 재실행 */
    click(qsa(".diag-panel")[0].querySelector('[data-pose="upright"]'));
    check("자세를 바꿔 다시 그려도 위에서 보기 유지", qsa(".diag-slides").every((s) => s.getAttribute("data-view") === "top") &&
      qsa(".diag-tab")[1].classList.contains("is-active"), qsa(".diag-slides")[0].getAttribute("data-view"));
    /* 추가 짐 바꾸기 → 재실행 */
    click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "none"));
    check("추가 짐을 바꿔도 위에서 보기 유지", qsa(".diag-panel")[0].querySelector(".diag-slides").getAttribute("data-view") === "top");
    /* 필터(검색)로 재실행 */
    const sb = $("stroller-search");
    sb.value = "요요";
    sb.dispatchEvent(new win.Event("input", { bubbles: true }));
    check("검색으로 다시 그려도 위에서 보기 유지", qsa(".diag-panel")[0].querySelector(".diag-slides").getAttribute("data-view") === "top");
    sb.value = "";
    sb.dispatchEvent(new win.Event("input", { bubbles: true }));
    click(qsa(".diag-tab")[0]);
    click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry20"));
    click(qsa(".diag-panel")[0].querySelector('[data-pose="auto"]'));
    check("뒤에서 보기로 돌아오면 재렌더 후에도 뒤에서 보기", qsa(".diag-panel")[0].querySelector(".diag-slides").getAttribute("data-view") === "rear");
  }

  /* ---------- v3.20 ⑤ AI 탑뷰 위 빈 회색 점선 박스 제거 ---------- */
  {
    check("탑뷰에 빈 회색 점선 박스 없음", !/fill="rgba\(15,23,42,\.04\)"/.test($("results").innerHTML));
    check("탑뷰 점선은 실사용 버퍼·캐리어에만", qsa('.diag-slide[data-slide="top"] [stroke-dasharray]').every((el) => {
      const id = el.getAttribute("data-el") || "";
      return id === "real-buffer" || id === "carrier";
    }), qsa('.diag-slide[data-slide="top"] [stroke-dasharray]').map((el) => el.getAttribute("data-el")).join(","));
    check("탑뷰 유모차 모양에 자세 표시", qsa('[data-el="plan-stroller"]').every((g) => /^(flat|mid|upright)$/.test(g.getAttribute("data-stance") || "")),
      qsa('[data-el="plan-stroller"]')[0] && qsa('[data-el="plan-stroller"]')[0].getAttribute("data-stance"));
  }


  /* ---------- 추가 짐 칩 선택(유모차만 · 20·24·28인치 · 기저귀 가방 · 접이식 웨건) ---------- */
  const cargoChips0 = qsa("#cargo-chips .cargo-chip");
  check("추가 짐 칩 6개(유모차만 + 5종)", cargoChips0.length === 6, cargoChips0.length + "개");
  check("추가 짐 칩 라벨(이름)", cargoChips0.map((c) => c.querySelector(".cargo-chip__name").textContent).join(",") ===
    "유모차만,20인치 기내,24인치 중형,28인치 대형,기저귀 가방,접이식 웨건",
    cargoChips0.map((c) => c.textContent.trim()).join(","));
  check("추가 짐 칩에 실측 치수(유모차만은 '추가 짐 없이')", cargoChips0.slice(1).every((c) => /\d+ × \d+ × \d+cm/.test(c.textContent)) &&
    /추가 짐 없이/.test(cargoChips0[0].textContent), cargoChips0[1] && cargoChips0[1].textContent);
  check("추가 짐 칩은 추가 짐 시트 안", cargoChips0.every((c) => !!c.closest("#sheet-cargo")));
  check("추가 짐 칩은 radiogroup/radio", $("cargo-chips").getAttribute("role") === "radiogroup" &&
    cargoChips0.every((c) => c.getAttribute("role") === "radio"));
  const activeChip0 = qsa("#cargo-chips .cargo-chip.is-active");
  check("기본 선택은 20인치 기내", activeChip0.length === 1 && activeChip0[0].dataset.cargoId === "carry20" &&
    activeChip0[0].getAttribute("aria-checked") === "true", activeChip0.map((c) => c.dataset.cargoId).join(","));
  check("추가 짐 컨테이너 is-on", $("cargo-box").classList.contains("is-on"));
  const badgeCount = qsa(".cbadge").length;
  check("캐리어 배지 표시", badgeCount > 0, badgeCount + "개");
  check("기본 배지 문구(20인치 기내 캐리어)", qsa(".cbadge").every((b) =>
    /20인치 기내 캐리어/.test(b.textContent) && /동시 적재 가능|함께는 어려움/.test(b.textContent)),
    qsa(".cbadge")[0] && qsa(".cbadge")[0].textContent);
  check("도면 범례에 기내 캐리어", $("results").innerHTML.includes("기내 캐리어"));
  const carriers20 = qsa('[data-el="carrier"]');
  check("기본 도면 박스 data-cargo-id=carry20", carriers20.length > 0 &&
    carriers20.every((el) => el.getAttribute("data-cargo-id") === "carry20"), carriers20.length + "개");

  /* 24인치 중형으로 바꾸면 판정·배지·도면·PNG 카드 데이터가 모두 따라온다 */
  const gaBefore24 = Array.from(win.dataLayer || []).filter((a) => a[0] === "event").length;
  click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry24"));
  check("24인치 칩 활성", qsa("#cargo-chips .cargo-chip.is-active")[0].dataset.cargoId === "carry24" &&
    qsa("#cargo-chips .cargo-chip.is-active")[0].getAttribute("aria-checked") === "true");
  check("24인치 배지 문구", qsa(".cbadge").length > 0 && qsa(".cbadge").every((b) =>
    /24인치 중형/.test(b.textContent)), qsa(".cbadge")[0] && qsa(".cbadge")[0].textContent);
  check("24인치 동시 적재 가능 배지 존재", qsa(".cbadge--fit").some((b) =>
    /24인치 중형\s*동시 적재 가능/.test(b.textContent)) || qsa(".cbadge--fit").length === 0,
    qsa(".cbadge--fit")[0] && qsa(".cbadge--fit")[0].textContent);
  const carriers24 = qsa('[data-el="carrier"]');
  check("24인치 도면 박스 data-cargo-id/name/spec", carriers24.length > 0 &&
    carriers24.every((el) => el.getAttribute("data-cargo-id") === "carry24" &&
      el.getAttribute("data-cargo-name") === "24인치 중형" &&
      el.getAttribute("data-cargo-spec") === "67 × 45 × 27cm"), carriers24.length + "개");
  const html24 = $("results").innerHTML;
  check("24인치 도면에 이름·치수 라벨", html24.includes("24인치 중형") && html24.includes("67 × 45 × 27cm"));
  /* 하단은 한 줄 요약이라 추가 짐 칩을 뺐다 — 이름·치수는 범례와 배지·도면이 보여 준다 */
  check("도면 하단에 추가 짐 칩 없음(중복 제거)", qsa(".dchip--cargo").length === 0 && qsa("[data-cargo-chip]").length === 0,
    qsa(".dchip--cargo").length + "개");
  check("범례에 추가 짐 이름(실을 수 있는 카드)", qsa(".diag__legend").some((l) => /24인치 중형/.test(l.textContent)) &&
    qsa(".diag__legend").every((l) => [2, 3].includes(l.querySelectorAll(".lg-item").length)),
    qsa(".diag__legend")[0] && qsa(".diag__legend")[0].textContent);
  /* v3.24 — 배지는 결론만 남긴 얇은 pill. 치수는 도면 안 라벨이 보여 준다(중복 제거) */
  check("동시 적재 배지는 치수를 되풀이하지 않는다(도면 라벨로)", qsa(".cbadge").length > 0 &&
    qsa(".cbadge").every((b) => !/\d+\s*×\s*\d+\s*×\s*\d+\s*cm/.test(b.textContent)) &&
    $("results").innerHTML.includes("67 × 45 × 27cm"),
    qsa(".cbadge")[0] && qsa(".cbadge")[0].textContent);
  const gaAfter24 = Array.from(win.dataLayer || []).slice();
  const selCargoEv = gaAfter24.filter((a) => a[0] === "event" && a[1] === "select_cargo");
  check("select_cargo 이벤트(cargo_id=carry24)", selCargoEv.length > 0 &&
    selCargoEv[selCargoEv.length - 1][2].cargo_id === "carry24",
    JSON.stringify(selCargoEv[selCargoEv.length - 1] && selCargoEv[selCargoEv.length - 1][2]));
  check("24인치 선택 시 toggle_carrier 호환 이벤트", gaAfter24.some((a) => a[0] === "event" &&
    a[1] === "toggle_carrier" && a[2] && a[2].enabled === true && a[2].cargo_id === "carry24"));
  check("24인치 선택 토스트", /24인치 중형 캐리어 동시 적재/.test($("toast").textContent), $("toast").textContent);

  /* 기저귀 가방 — 필터 문구도 선택한 추가 짐을 따라간다 */
  click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "diaper-bag"));
  check("기저귀 가방 배지", qsa(".cbadge").length > 0 && qsa(".cbadge").every((b) => /기저귀 가방/.test(b.textContent)));
  check("기저귀 가방 필터 문구", (qsa("#filter-carrier .chip")[0] || {}).textContent?.includes("기저귀 가방까지 되는 모델만"),
    qsa("#filter-carrier .chip")[0] && qsa("#filter-carrier .chip")[0].textContent);
  check("기저귀 가방 도면 data", qsa('[data-el="carrier"]').every((el) =>
    el.getAttribute("data-cargo-id") === "diaper-bag" && el.getAttribute("data-cargo-name") === "기저귀 가방"));

  /* 유모차만 — 추가 짐 판정·도면·필터를 모두 끈다 */
  click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "none"));
  check("유모차만 칩 활성", qsa("#cargo-chips .cargo-chip.is-active")[0].dataset.cargoId === "none" &&
    qsa("#cargo-chips .cargo-chip.is-active")[0].getAttribute("aria-checked") === "true");
  check("유모차만이면 컨테이너 is-on 해제", !$("cargo-box").classList.contains("is-on"));
  check("유모차만이면 추가 짐 배지 사라짐", qsa(".cbadge").length === 0);
  check("유모차만이면 카드·도면에 추가 짐 없음", !qsa(".stroller").some((c) =>
    /기내 캐리어|24인치 중형|기저귀 가방|접이식 웨건/.test(c.textContent)) && qsa('[data-el="carrier"]').length === 0,
    qsa('[data-el="carrier"]').length + "개");
  check("유모차만이면 후면 뷰에도 없음", qsa('.diag-slide[data-slide="rear"] [data-el="carrier"]').length === 0,
    qsa('.diag-slide[data-slide="rear"] [data-el="carrier"]').length);
  check("유모차만이면 추가 짐 필터 숨김", !qsa("#filter-carrier .chip").length &&
    !!doc.querySelector(".filter--carrier") && doc.querySelector(".filter--carrier").hidden === true);
  check("유모차만 선택 토스트", /유모차만 적재/.test($("toast").textContent), $("toast").textContent);

  /* 20인치 기본값으로 되돌리기 */
  click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry20"));
  check("20인치로 되돌리면 배지 복귀", qsa(".cbadge").length === badgeCount &&
    qsa(".cbadge").every((b) => /20인치 기내 캐리어/.test(b.textContent)),
    badgeCount + " → " + qsa(".cbadge").length);
  check("20인치로 되돌리면 필터 복귀", qsa("#filter-carrier .chip").length === 1 &&
    qsa("#filter-carrier .chip")[0].textContent.includes("기내 캐리어까지 되는 모델만"));

  /* ---------- 캐리어 필터 ---------- */
  const carrierChip = qsa("#filter-carrier .chip")[0];
  click(carrierChip);
  check("캐리어 필터 aria-pressed", qsa("#filter-carrier .chip")[0].getAttribute("aria-pressed") === "true");
  check("캐리어 필터 적용 → 컨트롤 바 조건 배지 1", !$("ctrl-filter-count").hidden &&
    $("ctrl-filter-count").textContent === "1" && /1개 조건/.test($("ctrl-filter").getAttribute("aria-label")),
    $("ctrl-filter-count").textContent + " / " + $("ctrl-filter-count").hidden);
  check("캐리어 필터: 모두 캐리어 적재 가능", qsa(".cbadge--no").length === 0);
  check("캐리어 필터: 결과가 전부 캐리어 동시 적재", qsa(".cbadge--fit").length === qsa(".stroller--roomy, .stroller--tight").length &&
    qsa(".cbadge--fit").length > 0, qsa(".cbadge--fit").length + "개");
  click(qsa("#filter-carrier .chip")[0]);
  check("캐리어 필터 해제", qsa("#filter-carrier .chip")[0].getAttribute("aria-pressed") === "false");
  check("캐리어 필터 해제 → 배지 숨김", $("ctrl-filter-count").hidden === true &&
    $("ctrl-filter-value").textContent === "전체");

  /* ---------- v3.12 상세 필터 적용 표시(접힌 채로도 개수 배지) ---------- */
  const weightChip = (v) => qsa("#filter-weight .chip").find((c) => c.dataset.weight === String(v));
  const priceChip = (v) => qsa("#filter-price .chip").find((c) => c.dataset.price === String(v));
  check("무게·가격 칩에도 '전체' 기본값", !!weightChip("") && !!priceChip("") &&
    weightChip("").classList.contains("is-active") && priceChip("").classList.contains("is-active"));
  click(weightChip(9));
  check("무게 ~9kg 선택 → 컨트롤 바 조건 배지 1", $("ctrl-filter-count").textContent === "1" &&
    !$("ctrl-filter-count").hidden, $("ctrl-filter-count").textContent);
  check("무게 ~9kg 선택 → 결과도 9kg 이하", qsa(".stroller").length > 0 && qsa(".stroller").every((c) => {
    const s = DATA.strollers.find((x) => x.id === c.dataset.id);
    return !s || s.weight <= 9;
  }), qsa(".stroller").length + "개");
  click(priceChip(1000000));
  check("가격 ~100만까지 선택 → 배지 2", $("ctrl-filter-count").textContent === "2" &&
    !$("ctrl-filter-count").hidden);
  click(weightChip(""));
  check("무게 해제 → 배지 1", $("ctrl-filter-count").textContent === "1" &&
    !$("ctrl-filter-count").hidden);
  click(priceChip(""));
  check("모두 해제 → 배지 숨김", $("ctrl-filter-count").hidden === true);
  check("해제 후 추천 5개 복귀", qsa(".block--picks .stroller").length === 5, qsa(".stroller").length + "개");

  /* ---------- 유형 필터 ---------- */
  const compactChip = qsa("#filter-type .chip").find((c) => c.dataset.type === "휴대용");
  click(compactChip);
  const afterFilter = qsa(".stroller");
  check("휴대용 필터 적용", afterFilter.length > 0 &&
    afterFilter.every((c) => c.querySelector(".stroller__brand").textContent.includes("휴대용")),
    afterFilter.length + "개");
  check("필터 조작 시에는 전체 결과 반영(더 보기 없음)", qsa(".btn--more").length === 0);
  check("필터 후에도 판정 문구", afterFilter.every((c) => c.querySelector(".verdict")));
  check("필터 후에도 도면 유지", afterFilter.every((c) => c.querySelector(".diag-panel svg")));
  click(qsa("#filter-type .chip").find((c) => c.dataset.type === "전체"));
  check("유형 필터 해제", qsa(".block--picks .stroller").length === 5, qsa(".stroller").length + "개");

  /* ---------- 쿠팡 파트너스 딥링크 ---------- */
  const coupangBtns = qsa(".btn--coupang");
  const byId = new Map(DATA.strollers.map((s) => [s.id, s]));
  check("쿠팡 버튼이 앵커(href)", coupangBtns.every((b) => b.tagName === "A" && !!b.getAttribute("href")));
  check("쿠팡 버튼 href = 딥링크 또는 검색 링크(v3.63 subId=trunkfit)", coupangBtns.every((b) => {
    const s = byId.get(b.dataset.stroller);
    const raw = s && (s.coupangUrl || s.coupangSearchUrl);
    const want = raw && (/^https:\/\/link\.coupang\.com\//.test(raw) ? raw + "?subId=trunkfit" : raw);
    return !!want && b.getAttribute("href") === want;
  }), coupangBtns[0] && coupangBtns[0].getAttribute("href"));
  check("쿠팡 버튼 새 탭 + noopener", coupangBtns.every((b) =>
    b.getAttribute("target") === "_blank" && /noopener/.test(b.getAttribute("rel") || "")));
  check("쿠팡 버튼 rel 은 noopener 만(리퍼러 유지)", coupangBtns.every((b) =>
    (b.getAttribute("rel") || "").trim() === "noopener"), coupangBtns[0] && coupangBtns[0].getAttribute("rel"));
  check("렌더된 카드마다 구매 링크", coupangBtns.length === qsa(".stroller").length, coupangBtns.length + "개");

  /* ---------- 직접 입력 ---------- */
  click($("mode-custom"));
  check("직접 입력 패널 열림", !$("custom-panel").hidden && $("car-picker").hidden);
  $("custom-w").value = "90";
  $("custom-d").value = "70";
  $("custom-h").value = "60";
  click($("apply-custom"));
  check("직접 입력 판정 실행", $("result-title").textContent.includes("직접 입력"), $("result-title").textContent);
  check("직접 입력 결과 카드", qsa(".stroller").length > 0);
  check("직접 입력도 도면 렌더", qsa(".diag-panel__plan svg").length >= 1);

  /* ---------- 잘못된 입력 ---------- */
  $("custom-w").value = "10";
  click($("apply-custom"));
  check("범위 밖 입력은 안내", $("toast").textContent.includes("값을 확인"), $("toast").textContent);

  /* ---------- 일부 치수 미확인 차종 ---------- */
  click($("mode-list"));
  sel.value = "casper";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  check("캐스퍼 선택 시 직접 입력으로 전환", !$("custom-panel").hidden && $("custom-w").value === "");
  check("캐스퍼 안내 토스트", $("toast").textContent.includes("일부 내부 치수"), $("toast").textContent);

  /* ---------- 개구부 경고 (차종 단위 1회 + 카드 단위) ---------- */
  click($("mode-list"));
  sel.value = "model-3";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  const opNote = qsa(".openingnote")[0];
  check("개구부 안내는 결과 상단 1회", qsa(".openingnote").length === 1 && !!opNote);
  check("개구부 안내에 문 높이", opNote && /39cm/.test(opNote.textContent), opNote && opNote.textContent);
  click(qsa(".btn--more")[0]);
  const warnBox = qsa(".warnbox")[0];
  check("개구부 경고 박스 표시(펼쳤을 때)", !!warnBox, qsa(".warnbox").length + "개");
  check("경고에 개구부 수치", warnBox && /문 높이 39cm/.test(warnBox.textContent), warnBox && warnBox.textContent.slice(0, 60));
  check("단면에 입구 높이선", $("results").innerHTML.includes("입구 39"));
  sel.value = "sportage-nq5";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  check("스포티지 NQ5 입구 실측 미확인 표시", qsa(".openingnote").length === 1 && /입구 실측 미확인/.test(qsa(".openingnote")[0].textContent));
  sel.value = "model-3";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));

  /* ---------- 세단 경고는 차량 정보 박스에 한 줄만 (v3.7) ---------- */
  sel.value = "sm6";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  const sedanWarn = qsa("#car-info .info__warn");
  check("세단은 개구부 경고 한 줄", sedanWarn.length === 1 && sedanWarn[0].textContent.trim().length <= 40,
    sedanWarn[0] && sedanWarn[0].textContent);
  check("세단 경고 외 장문 note 는 '상세' 안에만", !!doc.querySelector("#car-info .info__more") &&
    qsa("#car-info p").every((p) => p.closest(".info__morebody") || p.classList.contains("info__warn")));
  sel.value = "model-3";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));

  /* ---------- 공유 (navigator.share → 클립보드 → 선택 박스) ---------- */
  const appSrc = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  check("공유는 navigator.share 를 지원하면 먼저 사용", /typeof navigator\.share === "function"/.test(appSrc) &&
    /navigator\.share\(payload\)/.test(appSrc));
  check("navigator.share 실패·미지원이면 클립보드 복사 경로", /navigator\.clipboard\.writeText/.test(appSrc) &&
    /function fallbackShare/.test(appSrc));
  click($("share-btn"));
  setTimeout(() => {
    check("공유하면 선택 박스 열림", !$("share-fallback").hidden);
    check("복사 실패 시 길게 눌러 복사 안내", $("share-status").textContent.includes("길게"), $("share-status").textContent);
    check("공유 텍스트는 선택 가능", !/user-select:\s*none/.test(fs.readFileSync(path.join(__dirname, "styles.css"), "utf8").split(".sharebox")[1] || ""));
    const shareValue = $("share-text").value;
    check("공유 텍스트에 차종", shareValue.includes("테슬라") || shareValue.includes("모델 3"), shareValue.slice(0, 40));
    check("공유 텍스트에 캐리어 안내", shareValue.includes("기내 캐리어"));
    check("공유 텍스트 줄바꿈", shareValue.split("\n").length >= 6);
    check("공유 텍스트에 사이트 URL", shareValue.includes("https://listen-drim.github.io/trunk-fit/"),
      shareValue.split("\n").pop());
    check("공유 텍스트에 차종 딥링크", shareValue.includes("?car=model-3"), shareValue.split("\n").pop());
    click($("share-close"));
    check("공유 박스 닫기", $("share-fallback").hidden);

    /* ---------- GA4 이벤트 ---------- */
    const dl = Array.from(win.dataLayer || []);
    const gaEvents = dl.filter((a) => a[0] === "event").map((a) => ({ name: a[1], params: a[2] || {} }));
    const names = gaEvents.map((e) => e.name);
    check("gtag 초기화(js·config)", dl.some((a) => a[0] === "js") &&
      dl.some((a) => a[0] === "config" && a[1] === "G-80RTWSRES4"), JSON.stringify(dl[1]));
    check("select_car 이벤트 전송", names.includes("select_car"), names.join(","));
    const selEv = gaEvents.filter((e) => e.name === "select_car");
    check("select_car 파라미터(car_id·car_name·method)", selEv.length > 0 &&
      selEv.every((e) => !!e.params.car_id && !!e.params.car_name && !!e.params.method),
      JSON.stringify(selEv[0] && selEv[0].params));
    check("select_car method 구분(select·search 등)", new Set(selEv.map((e) => e.params.method)).size >= 2,
      selEv.map((e) => e.params.method).join(","));
    check("toggle_carrier 이벤트 + enabled", gaEvents.some((e) => e.name === "toggle_carrier" &&
      typeof e.params.enabled === "boolean"));
    check("share_result 이벤트(method)", gaEvents.some((e) => e.name === "share_result" &&
      ["native", "clipboard", "manual"].includes(e.params.method)),
      JSON.stringify(gaEvents.filter((e) => e.name === "share_result").map((e) => e.params)));

    const buyLink = qsa(".btn--coupang")[0];
    click(buyLink);
    const clickEv = Array.from(win.dataLayer || [])
      .filter((a) => a[0] === "event" && a[1] === "click_coupang")
      .map((a) => ({ name: a[1], params: a[2] || {} }));
    check("click_coupang 이벤트(stroller_id·car_id)", clickEv.length > 0 &&
      !!clickEv[0].params.stroller_id && !!clickEv[0].params.stroller_name && !!clickEv[0].params.car_id,
      JSON.stringify(clickEv[0] && clickEv[0].params));

    /* ---------- 시트 상태(3열 폴딩↔세움) UI ---------- */
    sel.value = "santafe-mx5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));
    const dimVals = () => qsa("#car-info .info__dims b").map((e) => e.textContent).join("/");
    const subTxt = () => (doc.querySelector("#ctrl-car-dims") || {}).textContent || "";
    const seatChips = qsa("#car-info .chip--seat");
    check("싼타페 MX5 시트 상태 칩 3개", seatChips.length === 3, seatChips.length + "개");
    check("기본 칩은 3열 폴딩(짧은 라벨, 꼬리표 없음)", !!seatChips[0] &&
      seatChips[0].textContent.trim() === "3열 폴딩" && !seatChips[0].querySelector(".chip__tag") &&
      seatChips[0].getAttribute("aria-checked") === "true", seatChips[0] && seatChips[0].textContent);
    check("칩 3개 라벨이 짧은 이름", seatChips.map((c) => c.textContent.trim()).join("|") ===
      "3열 폴딩|3열 세움|2열 폴딩", seatChips.map((c) => c.textContent.trim()).join("|"));
    check("'기본' 글자가 칩에 없음", !qsa("#car-info .chip--seat").some((c) => /기본/.test(c.textContent)));
    check("칩 접근성 라벨에 깊이", !!seatChips[0] && /깊이 105cm/.test(seatChips[0].getAttribute("aria-label")),
      seatChips[0] && seatChips[0].getAttribute("aria-label"));
    check("칩은 radiogroup 안에", qsa('#car-info [role="radiogroup"] .chip--seat').length === 3);
    check("기본 상태 치수 107/105/81", dimVals() === "107/105/81", dimVals());
    check("결과 제목에 시트 상태", $("result-title").textContent.includes("3열 폴딩"), $("result-title").textContent);
    check("컨트롤 바에 시트 상태", subTxt().includes("3열 폴딩"), subTxt());

    /* v3.7 문구 다이어트 — 장문 note 는 출처 옆 `상세 ▾` 로 접힘 */
    const infoBox = $("car-info");
    const moreEl = () => doc.querySelector("#car-info .info__more");
    check("출처 옆 '상세' 토글(details) 있고 기본은 접힘", !!moreEl() && moreEl().tagName === "DETAILS" &&
      moreEl().open === false && /상세/.test(moreEl().querySelector("summary").textContent),
      moreEl() && moreEl().querySelector("summary").textContent);
    check("'상세' 토글이 출처 줄 안에", !!moreEl() && !!moreEl().closest(".info__src"));
    check("기본 화면에 note 문단이 펼쳐지지 않음",
      qsa("#car-info p").filter((p) => !p.closest(".info__morebody")).length === 0,
      qsa("#car-info p").filter((p) => !p.closest(".info__morebody")).map((p) => p.textContent).join(" | "));
    check("차량 정보 박스는 제목·치수·시트·출처 4줄", infoBox.children.length === 4, infoBox.children.length + "줄");
    check("'상세' 안에 차량 실측 설명", /7인승 실측/.test(moreEl().textContent), moreEl().textContent.slice(0, 50));
    check("'상세' 안에 선택한 시트 상태 설명", /2열 등받이까지 105cm/.test(moreEl().textContent),
      moreEl().textContent.slice(0, 80));
    moreEl().open = true;

    check("두 번째 칩은 3열 세움", seatChips[1] && seatChips[1].textContent.includes("3열 세움"),
      seatChips[1] && seatChips[1].textContent);
    click(seatChips[1]);
    check("시트 상태를 바꿔도 '상세' 펼친 상태 유지", moreEl() && moreEl().open === true);
    moreEl().open = false;
    check("칩 클릭 → 치수 갱신 107/37/81", dimVals() === "107/37/81", dimVals());
    check("칩 클릭 → 선택 상태 이동", qsa("#car-info .chip--seat")[1].classList.contains("is-active") &&
      qsa("#car-info .chip--seat")[1].getAttribute("aria-checked") === "true" &&
      qsa("#car-info .chip--seat")[0].getAttribute("aria-checked") === "false");
    check("칩 클릭 → 결과 제목 갱신", $("result-title").textContent.includes("3열 세움") &&
      $("result-title").textContent.includes("37"), $("result-title").textContent);
    check("칩 클릭 → 컨트롤 바 갱신", subTxt().includes("3열 세움"), subTxt());
    check("칩 클릭 → 도면도 37cm 로 다시 그림", /37/.test($("results").innerHTML));
    check("칩 클릭 → 다른 시트 상태 안내가 '상세' 안에", (doc.querySelector("#car-info .info__morebody") || {}).textContent &&
      /37cm/.test(doc.querySelector("#car-info .info__morebody").textContent),
      (doc.querySelector("#car-info .info__morebody") || {}).textContent);
    const seatEvents = Array.from(win.dataLayer || []).filter((a) => a[0] === "event" && a[1] === "select_seat_mode");
    check("select_seat_mode 이벤트(car_id·seat_mode)", seatEvents.length === 1 &&
      seatEvents[0][2].car_id === "santafe-mx5" && seatEvents[0][2].seat_mode === "row3-up" &&
      !!seatEvents[0][2].seat_mode_label, JSON.stringify(seatEvents[0] && seatEvents[0][2]));

    sel.value = "santafe-mx5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));
    check("같은 차종 재선택 시 시트 상태 유지", dimVals() === "107/37/81", dimVals());
    click(qsa("#car-info .chip--seat")[2]);
    check("2열 폴딩 → 치수 107/179/81", dimVals() === "107/179/81", dimVals());

    sel.value = "sorento-mq4";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));
    check("쏘렌토도 시트 칩 3개", qsa("#car-info .chip--seat").length === 3, qsa("#car-info .chip--seat").length);
    check("쏘렌토 기본은 3열 폴딩 108/107/76", dimVals() === "108/107/76", dimVals());
    sel.value = "avante";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));
    check("시트 모드 없는 차종은 칩 없음", qsa("#car-info .chip--seat").length === 0 && !doc.querySelector("#car-info .seatmode"));

    /* ---------- v3.29 커버 아래 높이 → 개구부·천장 높이 교정 ---------- */
    const pick = (id) => { sel.value = id; sel.dispatchEvent(new win.Event("change", { bubbles: true })); };
    pick("hyundai-santafe-dm");
    check("v3.29 싼타페 DM 카드 높이 74.3cm(커버 아래 41 아님)", dimVals() === "112/100/74.3", dimVals());
    check("v3.29 싼타페 DM 요약 줄도 74.3cm", /112 × 100 × 74\.3/.test(subTxt()), subTxt());
    pick("vw-tiguan-mk2");
    check("v3.29 티구안 2세대 천장까지 76cm", dimVals() === "101/79/76", dimVals());
    pick("audi-q2");
    check("v3.29 Q2 내측 최대 75cm", dimVals() === "100/74/75", dimVals());
    pick("volvo-xc90-2");
    check("v3.29 XC90 3열 폴딩 113/127/80.1", dimVals() === "113/127/80.1", dimVals());
    click(qsa("#car-info .chip--seat")[1]);
    check("v3.29 XC90 3열 세움도 높이 80.1cm", dimVals() === "113/58/80.1", dimVals());
    pick("honda-crv-4");
    check("v3.29 CR-V 4세대 개구부 실효 83.8cm", dimVals() === "97/91/83.8", dimVals());
    pick("kia-sportage-sl");
    check("v3.29 스포티지 R 세우기 판정이 살아남(높이 68.1cm)", /68\.1/.test(dimVals()) &&
      !/높이 [\d.]+cm 부족/.test((qsa(".card")[0] || {}).textContent || ""), dimVals());

    /* ---------- 차종 검색 ↔ 선택칸 동기화 ---------- */
    const search = $("car-search");
    const typeSearch = (v) => {
      search.value = v;
      search.dispatchEvent(new win.Event("input", { bubbles: true }));
    };

    click($("mode-list"));
    typeSearch("아반");
    check("검색 '아반' → 드롭다운에 아반떼 동기화", sel.value === "avante", sel.value);
    check("검색 '아반' → 선택된 옵션도 아반떼", !!sel.selectedOptions[0] && sel.selectedOptions[0].textContent.includes("아반떼"),
      sel.selectedOptions[0] && sel.selectedOptions[0].textContent);
    check("검색 '아반' → 차량 정보 표시", !$("car-info").hidden && $("car-info").textContent.includes("아반떼"));
    check("검색 '아반' → 결과 제목도 아반떼", $("result-title").textContent.includes("아반떼"), $("result-title").textContent);

    typeSearch("아반떼");
    check("검색어가 바뀌어도 현재 선택 유지", sel.value === "avante", sel.value);

    typeSearch("");
    check("검색어 지워도 선택 유지", sel.value === "avante", sel.value);
    check("검색어 지우면 옵션 전체 복원", qsa("#car-select option").filter((o) => o.value).length === DATA.cars.length);

    typeSearch("존재하지않는차종");
    check("매칭 없는 검색 → 선택 해제", sel.value === "", sel.value);
    check("매칭 없는 검색 → 결과 초기화", $("result-title").textContent.includes("차종을 선택하면"), $("result-title").textContent);
    check("매칭 없는 검색 → 차량 정보 숨김", $("car-info").hidden);

    typeSearch("스포티지");
    check("검색 '스포티지' → 첫 매칭 자동 선택", sel.value === "sportage-nq5", sel.value);
    check("검색 '스포티지' → 선택 옵션 텍스트 일치", sel.selectedOptions[0].textContent.includes("스포티지 (NQ5)"),
      sel.selectedOptions[0].textContent);

    typeSearch("캐스퍼");
    /* 115차종 — '캐스퍼'는 캐스퍼(내연, 폭 미확인)와 캐스퍼 일렉트릭 둘 다 걸리고, 치수 있는 캐스퍼 일렉트릭이 자동 선택된다 */
    check("검색 '캐스퍼' → 치수 있는 캐스퍼 일렉트릭 자동 선택", sel.value === "casper-electric", sel.value);
    check("검색 '캐스퍼' → 입력 중 직접 입력 탭으로 강제 전환되지 않음", !$("car-picker").hidden && $("custom-panel").hidden);
    typeSearch("");
    sel.value = "sportage-nq5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));

    /* v3.47 — 제보 표기 '지프 랭클러'·영문 'jeep'·'wrangler' 검색 별칭 */
    typeSearch("랭클러");
    check("v3.47 검색 '랭클러'(제보 표기) → 지프 랭글러 자동 선택", sel.value === "jeep-wrangler-jl", sel.value);
    typeSearch("jeep");
    check("v3.47 검색 'jeep' → 지프 랭글러 자동 선택", sel.value === "jeep-wrangler-jl", sel.value);
    typeSearch("wrangler");
    check("v3.47 검색 'wrangler' → 지프 랭글러 자동 선택", sel.value === "jeep-wrangler-jl", sel.value);
    typeSearch("루비콘");
    check("v3.47 검색 '루비콘'(트림 별칭) → 지프 랭글러 자동 선택", sel.value === "jeep-wrangler-jl", sel.value);
    check("v3.47 랭글러 선택 시 차량 정보·결과 제목 반영",
      !$("car-info").hidden && /지프/.test($("car-info").textContent) && /랭글러/.test($("car-info").textContent) &&
      /랭글러/.test($("result-title").textContent), $("result-title").textContent);

    /* v3.49 — BMW X6 검색 별칭(영문·한글·세대 코드) */
    typeSearch("X6");
    check("v3.49 검색 'X6' → BMW X6 (G06) 자동 선택", sel.value === "bmw-x6-g06", sel.value);
    typeSearch("엑스6");
    check("v3.49 검색 '엑스6' → BMW X6 (G06) 자동 선택", sel.value === "bmw-x6-g06", sel.value);
    typeSearch("g06");
    check("v3.49 검색 'g06'(세대 코드) → BMW X6 (G06) 자동 선택", sel.value === "bmw-x6-g06", sel.value);
    typeSearch("비엠더블유 X6");
    check("v3.49 검색 '비엠더블유 X6' → BMW X6 (G06) 자동 선택", sel.value === "bmw-x6-g06", sel.value);
    check("v3.49 X6 선택 시 차량 정보·결과 제목 반영",
      !$("car-info").hidden && /BMW/.test($("car-info").textContent) && /X6/.test($("car-info").textContent) &&
      /X6/.test($("result-title").textContent), $("result-title").textContent);
    typeSearch("");
    sel.value = "sportage-nq5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));

    /* ---------- v3.8: 유모차 이름 검색 ---------- */
    const stSearch = $("stroller-search");
    check("유모차 검색창 존재·플레이스홀더", !!stSearch && stSearch.placeholder === "예: 요요, 에어2, 리베르", stSearch && stSearch.placeholder);
    check("검색창은 2 원하는 유모차 섹션 안", !!stSearch && !!stSearch.closest("#filter-step"));
    const typeStroller = (v) => {
      stSearch.value = v;
      stSearch.dispatchEvent(new win.Event("input", { bubbles: true }));
    };
    typeStroller("요요");
    check("검색어 입력 → 일치 수 힌트", /\d종/.test($("stroller-search-hint").textContent), $("stroller-search-hint").textContent);
    check("검색 결과만 남음", qsa(".stroller").length > 0 &&
      qsa(".stroller .stroller__name").every((n) => /요요/.test(n.textContent)),
      qsa(".stroller .stroller__name").map((n) => n.textContent).join(","));
    check("검색 중에는 더 보기 접기 없음", !doc.querySelector(".btn--more"));
    check("검색어가 URL 에 반영(q=)", decodeURIComponent(win.location.search).includes("q=요요"), win.location.search);
    typeStroller("스토케");
    check("브랜드명 검색", qsa(".stroller .stroller__brand").length > 0 &&
      qsa(".stroller .stroller__brand").every((n) => /스토케/.test(n.textContent)),
      qsa(".stroller .stroller__brand").map((n) => n.textContent).join(","));
    /* v3.19 제보 모델(누나 익싸 스위브) — 모델명·별칭 검색과 쿠팡 버튼(2026-12-18 상품 상세 딥링크로 교체) */
    typeStroller("익싸");
    check("검색 '익싸' → 익싸 스위브 카드", qsa(".stroller").length === 1 &&
      /익싸 스위브/.test(qsa(".stroller .stroller__name")[0].textContent),
      qsa(".stroller .stroller__name").map((n) => n.textContent).join(","));
    check("익싸 스위브 카드는 판매 중으로 표시", qsa(".stroller[data-avail=\"on\"]").length === 1,
      qsa(".stroller").map((c) => c.dataset.id + ":" + c.dataset.avail).join(","));
    check("익싸 스위브 쿠팡 버튼은 파트너스 상품 딥링크(+subId=trunkfit)", (() => {
      const a = doc.querySelector(".stroller .btn--coupang");
      return !!a && a.tagName === "A" && /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+\?subId=trunkfit$/.test(a.getAttribute("href") || "") &&
        /실구매가·후기 보기/.test(a.textContent) && /쿠팡/.test(a.textContent) && a.getAttribute("target") === "_blank";
    })(), (doc.querySelector(".stroller .btn--coupang") || {}).outerHTML);
    typeStroller("뉴나");
    check("별칭 '뉴나' 검색 → 뉴나 4종", qsa(".stroller").length === 4 &&
      qsa(".stroller .stroller__brand").every((n) => /^뉴나 · /.test(n.textContent)),
      qsa(".stroller .stroller__name").map((n) => n.textContent).join(","));
    typeStroller("누나");
    check("v3.63 별칭 '누나' 검색 → 뉴나 4종(표시는 뉴나)", qsa(".stroller").length === 4 &&
      qsa(".stroller .stroller__brand").every((n) => /^뉴나 · /.test(n.textContent)),
      qsa(".stroller .stroller__brand").map((n) => n.textContent).join(","));
    typeStroller("nuna");
    check("v3.63 영문 'nuna' 검색 → 뉴나 4종", qsa(".stroller").length === 4,
      qsa(".stroller .stroller__name").map((n) => n.textContent).join(","));
    typeStroller("");
    check("검색어 지우면 추천 5개 복귀(제보 모델 추가 후에도)", qsa(".block--picks .stroller").length === 5,
      qsa(".block--picks .stroller").length + "개");
    typeStroller("없는모델zzz");
    check("검색 결과 없음 안내", $("results").textContent.includes("일치하는 유모차가 없습니다") &&
      qsa(".stroller").length === 0, $("results").textContent.slice(0, 120));
    typeStroller("");
    check("검색어 지우면 추천 5개 복귀", qsa(".block--picks .stroller").length === 5 && !$("stroller-search-hint").textContent);
    check("URL 검색어 제거", !win.location.search.includes("q="), win.location.search);

    /* ---------- v3.8: 2~3종 나란히 비교 ---------- */
    check("카드마다 + 비교 버튼", qsa(".stroller .cmp-btn").length === qsa(".stroller").length &&
      qsa(".stroller .cmp-btn").every((b) => b.textContent.trim() === "+ 비교" && b.getAttribute("aria-pressed") === "false"));
    check("비교 전에는 하단 비교 바 숨김", $("comparebar").hidden === true);
    const cmpClick = () => {
      const btn = qsa(".stroller .cmp-btn").filter((b) => !b.classList.contains("is-on"))[0];
      click(btn);
    };
    cmpClick();
    check("+ 비교 클릭 → ✓ 비교중", qsa(".stroller .cmp-btn.is-on").length === 1 &&
      qsa(".stroller .cmp-btn.is-on")[0].textContent.trim() === "✓ 비교중" &&
      qsa(".stroller .cmp-btn.is-on")[0].getAttribute("aria-pressed") === "true");
    check("1종 선택 → 비교 바 표시 · 버튼 비활성", $("comparebar").hidden === false &&
      $("compare-btn").textContent.trim() === "비교하기 (1/3)" && $("compare-btn").disabled === true,
      $("compare-btn").textContent);
    check("비교 바 카운트 1/3", $("comparebar-count").textContent === "1/3");
    cmpClick();
    check("2종 선택 → 비교하기 (2/3) 활성", $("compare-btn").textContent.trim() === "비교하기 (2/3)" &&
      $("compare-btn").disabled === false);
    const selectedIds2 = qsa(".stroller .cmp-btn.is-on").map((b) => b.dataset.cmp);
    check("비교 선택이 URL 에 반영(cmp=)", win.location.search.includes("cmp=") &&
      decodeURIComponent(win.location.search).includes(selectedIds2[0]), win.location.search);
    const cmpEvBefore = Array.from(win.dataLayer || []).filter((a) => a[0] === "event" && a[1] === "compare_strollers").length;
    click($("compare-btn"));
    check("비교하기 → 비교 시트 열림", $("compare-modal").hidden === false);
    check("비교 시트 제목·기준", $("compare-title").textContent.includes("유모차 비교") &&
      /스포티지/.test($("compare-sub").textContent), $("compare-sub").textContent);
    const cmpCols = qsa("#compare-body .cmp-col");
    check("비교 시트 열 2개 = 선택한 2종", cmpCols.length === 2 &&
      cmpCols.map((c) => c.dataset.stroller).join(",") === selectedIds2.join(","));
    const cmpText = $("compare-body").textContent;
    check("비교 항목 라벨 6개", ["적재 판정", "추가 짐", "여유 cm", "접은 크기", "무게", "가격"].every((t) => cmpText.includes(t)),
      cmpText.slice(0, 120));
    check("비교 시트 쿠팡 버튼 = 선택한 모델", qsa("#compare-body .btn--coupang").length === 2 &&
      qsa("#compare-body .btn--coupang").every((a) => {
        const s = DATA.strollers.find((x) => x.id === a.dataset.stroller);
        return a.tagName === "A" && s && a.getAttribute("href") === (s.coupangUrl || s.coupangSearchUrl) + (/^https:\/\/link\.coupang\.com\//.test(s.coupangUrl || "") ? "?subId=trunkfit" : "");
      }), qsa("#compare-body .btn--coupang").map((a) => a.getAttribute("href")).join(","));
    check("비교 시트에 선택 모델 이름·크기·무게", cmpCols.every((c) => {
      const s = DATA.strollers.find((x) => x.id === c.dataset.stroller);
      return s && c.textContent.includes(s.model) && cmpText.includes(s.weight + "kg");
    }));
    const cmpEvs = Array.from(win.dataLayer || []).filter((a) => a[0] === "event" && a[1] === "compare_strollers");
    check("GA4 compare_strollers 이벤트", cmpEvs.length === cmpEvBefore + 1 &&
      cmpEvs[cmpEvs.length - 1][2].count === 2 &&
      cmpEvs[cmpEvs.length - 1][2].stroller_ids === selectedIds2.join(",") &&
      cmpEvs[cmpEvs.length - 1][2].car_id === "sportage-nq5",
      JSON.stringify(cmpEvs[cmpEvs.length - 1] && cmpEvs[cmpEvs.length - 1][2]));
    click($("compare-close"));
    check("비교 시트 닫기 버튼", $("compare-modal").hidden === true);
    cmpClick();
    check("3종 선택 → 비교하기 (3/3)", $("compare-btn").textContent.trim() === "비교하기 (3/3)" &&
      qsa(".stroller .cmp-btn.is-on").length === 3);
    cmpClick();
    check("최대 3종 제한 토스트", /최대 3종/.test($("toast").textContent), $("toast").textContent);
    check("3종에서 더 늘지 않음", qsa(".stroller .cmp-btn.is-on").length === 3 &&
      $("compare-btn").textContent.trim() === "비교하기 (3/3)");
    click($("compare-btn"));
    check("3종 비교 시트 열 3개", qsa("#compare-body .cmp-col").length === 3);
    doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    check("Esc 로 비교 시트 닫기", $("compare-modal").hidden === true);
    click($("compare-clear"));
    check("비우기 → 비교 선택 초기화·바 숨김", $("comparebar").hidden === true &&
      qsa(".stroller .cmp-btn.is-on").length === 0 && !win.location.search.includes("cmp="), win.location.search);

    /* ---------- v3.8: URL 상태 복원 (새 JSDOM) ---------- */
    {
      const qUrl = "https://example.com/?car=santafe-mx5&seat=row3-up&cargo=carry24&type=" + encodeURIComponent("휴대용") +
        "&weight=9&price=1000000&carrier=1&q=" + encodeURIComponent("요요") + "&cmp=stokke-yoyo3,joolz-aer2";
      const dom3 = new JSDOM(html, { url: qUrl, runScripts: "dangerously", pretendToBeVisual: true });
      const w3 = dom3.window, d3 = w3.document;
      const click3 = (el) => el.dispatchEvent(new w3.MouseEvent("click", { bubbles: true, cancelable: true }));
      const inject3 = (src) => { const el = d3.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d3.body.appendChild(el); };
      inject3("data.js"); inject3("app.js");
      d3.dispatchEvent(new w3.Event("DOMContentLoaded", { bubbles: true }));
      check("URL 복원: 차종", d3.getElementById("car-select").value === "santafe-mx5", d3.getElementById("car-select").value);
      const seatAct = d3.querySelectorAll("#car-info .chip--seat.is-active");
      check("URL 복원: 시트 상태(3열 세움)", seatAct.length === 1 && seatAct[0].dataset.seatMode === "row3-up",
        seatAct[0] && seatAct[0].textContent);
      check("URL 복원: 차량 치수 107/37/81", Array.from(d3.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/") === "107/37/81",
        Array.from(d3.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/"));
      const cargoAct = d3.querySelectorAll("#cargo-chips .cargo-chip.is-active");
      check("URL 복원: 추가 짐 24인치", cargoAct.length === 1 && cargoAct[0].dataset.cargoId === "carry24");
      check("URL 복원: 유형 필터", (d3.querySelector("#filter-type .chip.is-active") || {}).dataset?.type === "휴대용");
      check("URL 복원: 무게 필터", (d3.querySelector("#filter-weight .chip.is-active") || {}).dataset?.weight === "9");
      check("URL 복원: 가격 필터", (d3.querySelector("#filter-price .chip.is-active") || {}).dataset?.price === "1000000");
      check("URL 복원: 캐리어 필터", (d3.querySelector("#filter-carrier .chip") || {}).getAttribute("aria-pressed") === "true");
      check("URL 복원: 검색창 값", d3.getElementById("stroller-search").value === "요요");
      check("URL 복원: 비교 선택 2/3", d3.getElementById("comparebar").hidden === false &&
        d3.getElementById("comparebar-count").textContent === "2/3" && d3.getElementById("compare-btn").disabled === false);
      check("URL 복원: 결과 카드가 검색·필터와 일치", (() => {
        const names = Array.from(d3.querySelectorAll(".stroller .stroller__name")).map((n) => n.textContent);
        return names.length > 0 && names.every((t) => /요요/.test(t));
      })(), Array.from(d3.querySelectorAll(".stroller .stroller__name")).map((n) => n.textContent).join(","));
      check("URL 복원: 비교 버튼 체크 상태", d3.querySelectorAll(".stroller .cmp-btn.is-on").length >= 1);
      click3(d3.querySelectorAll("#car-info .chip--seat")[0]);
      check("시트 기본값으로 바꾸면 URL seat 제거", !d3.location.search.includes("seat="), d3.location.search);
      click3(Array.from(d3.querySelectorAll("#cargo-chips .cargo-chip")).find((c) => c.dataset.cargoId === "carry20"));
      check("기본 추가 짐이면 URL cargo 제거", !d3.location.search.includes("cargo="), d3.location.search);
      click3(d3.querySelector("#filter-type .chip[data-type='전체']"));
      check("필터 해제 → URL type 제거", !d3.location.search.includes("type="), d3.location.search);
      dom3.window.close();
    }

    /* ---------- v3.8: 직접 입력 치수 localStorage 자동 저장·복원 ---------- */
    const dimFire = (id, v) => {
      const el = $(id);
      el.value = v;
      el.dispatchEvent(new win.Event("input", { bubbles: true }));
    };
    click($("mode-custom"));
    dimFire("custom-w", "103");
    dimFire("custom-d", "95");
    dimFire("custom-h", "78");
    let rawDims = null;
    try { rawDims = win.localStorage.getItem("trunkfit.custom.v1"); } catch (e) { /* 무시 */ }
    check("직접 입력 치수 localStorage 자동 저장", !!rawDims &&
      rawDims.includes('"103"') && rawDims.includes('"95"') && rawDims.includes('"78"'), rawDims);
    click($("apply-custom"));
    check("직접 입력 적용", $("result-title").textContent.includes("직접 입력") &&
      $("result-title").textContent.includes("103"), $("result-title").textContent);
    check("직접 입력 상태가 URL 에 반영(w/d/h)", /[?&]w=103/.test(win.location.search) &&
      /[?&]d=95/.test(win.location.search) && /[?&]h=78/.test(win.location.search), win.location.search);
    {
      const dom4 = new JSDOM(html, { url: "https://example.com/", runScripts: "dangerously", pretendToBeVisual: true });
      const w4 = dom4.window, d4 = w4.document;
      const inject4 = (src) => { const el = d4.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d4.body.appendChild(el); };
      w4.localStorage.setItem("trunkfit.custom.v1", rawDims);
      inject4("data.js"); inject4("app.js");
      d4.dispatchEvent(new w4.Event("DOMContentLoaded", { bubbles: true }));
      check("새로 열면 직접 입력 치수 복원", d4.getElementById("custom-w").value === "103" &&
        d4.getElementById("custom-d").value === "95" && d4.getElementById("custom-h").value === "78",
        [d4.getElementById("custom-w").value, d4.getElementById("custom-d").value, d4.getElementById("custom-h").value].join("/"));
      dom4.window.close();

      const dom5 = new JSDOM(html, {
        url: "https://example.com/", runScripts: "dangerously", pretendToBeVisual: true,
        beforeParse(w5) {
          Object.defineProperty(w5, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
        }
      });
      const w5 = dom5.window, d5 = w5.document;
      const errs5 = [];
      w5.addEventListener("error", (e) => errs5.push(e.message));
      const inject5 = (src) => { const el = d5.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d5.body.appendChild(el); };
      inject5("data.js"); inject5("app.js");
      d5.dispatchEvent(new w5.Event("DOMContentLoaded", { bubbles: true }));
      const click5 = (el) => el.dispatchEvent(new w5.MouseEvent("click", { bubbles: true, cancelable: true }));
      click5(d5.getElementById("mode-custom"));
      const fire5 = (id, v) => { const el = d5.getElementById(id); el.value = v; el.dispatchEvent(new w5.Event("input", { bubbles: true })); };
      fire5("custom-w", "90"); fire5("custom-d", "70"); fire5("custom-h", "60");
      click5(d5.getElementById("apply-custom"));
      check("저장소가 막혀도 오류 없이 직접 입력 동작", errs5.length === 0 &&
        d5.getElementById("result-title").textContent.includes("직접 입력"), errs5.join(" | "));
      dom5.window.close();
    }

    /* 원래 상태로 복귀(이후 테스트 이어서) */
    click($("mode-list"));
    sel.value = "sportage-nq5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));

    /* ---------- v3.13: 상단 컴팩트 컨트롤 바 ---------- */
    check("컨트롤 바에 세 버튼(내 차·유모차·추가 짐)", !!$("ctrl-car") && !!$("ctrl-filter") && !!$("ctrl-cargo") &&
      qsa("#ctrlbar .ctrl").length === 3, qsa("#ctrlbar .ctrl").length + "개");
    check("세 버튼 모두 안내 아이콘 + 라벨", qsa("#ctrlbar .ctrl").every((b) =>
      !!b.querySelector(".ctrl__ico") && !!b.querySelector(".ctrl__label") && b.querySelector(".ctrl__label").textContent.trim().length > 0),
      qsa("#ctrlbar .ctrl__label").map((l) => l.textContent).join(","));
    check("컨트롤 바 버튼은 시트를 연다(aria-haspopup=dialog · aria-controls)", ["ctrl-car", "ctrl-filter", "ctrl-cargo"].every((id) => {
      const b = $(id);
      const target = $(b.getAttribute("aria-controls") || "");
      return b.getAttribute("aria-haspopup") === "dialog" && !!target && target.getAttribute("role") === "dialog";
    }), ["ctrl-car", "ctrl-filter", "ctrl-cargo"].map((id) => $(id).getAttribute("aria-controls")).join(","));
    check("내 차 버튼 = 차종 + 치수(103×100×78) + 변경", $("ctrl-car-value").textContent === "스포티지 (NQ5)" &&
      /103 × 100 × 78/.test($("ctrl-car-dims").textContent) && /변경/.test($("ctrl-car-action").textContent),
      [$("ctrl-car-value").textContent, $("ctrl-car-dims").textContent, $("ctrl-car-action").textContent].join(" | "));
    check("유모차 버튼 = 전체 · 추가 짐 버튼 = 20인치 기내", $("ctrl-filter-value").textContent === "전체" &&
      $("ctrl-cargo-value").textContent === "20인치 기내" &&
      $("ctrl-filter-count").hidden === true);
    check("내 차 입력 카드가 메인 흐름에 없음(시트 안에만)", !!$("car-step").closest(".sheet") &&
      !doc.querySelector("main #car-select") && !doc.querySelector("main #car-search") &&
      !doc.querySelector("main #brand-chips") && !doc.querySelector("main #custom-w"));
    check("유모차 필터·추가 짐도 메인 흐름에 없음", !doc.querySelector("main #stroller-search") &&
      !doc.querySelector("main #filter-type") && !doc.querySelector("main #cargo-chips"));
    check("컨트롤 바는 sticky 로 상단에 붙는다", /#ctrlbar\s*\{[^}]*position:\s*sticky|[^#]\.ctrlbar\s*\{[^}]*position:\s*sticky/.test(cssSrc),
      (cssSrc.match(/\.ctrlbar\s*\{[^}]*\}/) || [])[0]);
    check("컨트롤 바 버튼 터치 영역 44px 이상", /\.ctrl\s*\{[^}]*min-height:\s*4[4-9]px/.test(cssSrc),
      (cssSrc.match(/\.ctrl\s*\{[^}]*\}/) || [])[0]);

    /* ---------- v3.13: 바텀시트 열기/닫기 ---------- */
    $("ctrl-car").focus();
    click($("ctrl-car"));
    check("내 차 버튼 → 내 차 시트 열림", $("sheet-car").hidden === false &&
      doc.body.classList.contains("sheet-open"), $("sheet-car").hidden + " / " + doc.body.className);
    check("시트가 열리면 버튼 aria-expanded=true", $("ctrl-car").getAttribute("aria-expanded") === "true");
    check("닫히면 aria-expanded=false", (() => {
      click(doc.querySelector("#sheet-car .sheet__scrim"));
      return $("ctrl-car").getAttribute("aria-expanded") === "false" && $("sheet-car").hidden === true;
    })());
    click($("ctrl-car"));
    check("시트는 role=dialog · aria-modal=true · labelledby", $("sheet-car").getAttribute("role") === "dialog" &&
      $("sheet-car").getAttribute("aria-modal") === "true" &&
      !!$(($("sheet-car").getAttribute("aria-labelledby") || "")));
    check("시트는 스크림·닫기(✕) 버튼을 갖는다", !!doc.querySelector("#sheet-car .sheet__scrim[data-sheet-close]") &&
      !!doc.querySelector("#sheet-car .sheet__close[data-sheet-close]") &&
      $("sheet-car").querySelector(".sheet__close").getAttribute("aria-label") !== null);
    check("시트를 열면 시트 안으로 포커스", $("sheet-car").querySelector(".sheet__panel").contains(doc.activeElement),
      doc.activeElement && doc.activeElement.className);
    check("시트 안에 차종 검색·선택·직접 입력·시트 상태가 모두 있다", !!$("car-search").closest("#sheet-car") &&
      !!$("car-select").closest("#sheet-car") && !!$("mode-list").closest("#sheet-car") &&
      !!$("custom-panel").closest("#sheet-car") && !!$("to-custom").closest("#sheet-car"));
    check("시트는 열 때 검색어를 비우고 현재 차종을 보여 준다", $("car-search").value === "" && $("car-select").value === "sportage-nq5",
      [$("car-search").value, $("car-select").value].join(" / "));
    click(doc.querySelector("#sheet-car .sheet__close"));
    check("✕ 로 닫힌다 · 배경 스크롤 잠금 해제 · 포커스 복귀", $("sheet-car").hidden === true &&
      !doc.body.classList.contains("sheet-open") && doc.activeElement === $("ctrl-car"),
      doc.activeElement && doc.activeElement.id);
    click($("ctrl-car"));
    click(doc.querySelector("#sheet-car .sheet__scrim"));
    check("배경(스크림) 클릭으로 닫힌다", $("sheet-car").hidden === true);
    click($("ctrl-car"));
    doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    check("Escape 로 닫힌다", $("sheet-car").hidden === true && !doc.body.classList.contains("sheet-open"));

    /* 시트에서 차종 선택 → 즉시 반영 + 닫힘 */
    click($("ctrl-car"));
    $("car-select").value = "avante";
    $("car-select").dispatchEvent(new win.Event("change", { bubbles: true }));
    check("시트에서 고르면 바로 반영되고 시트가 닫힌다", $("sheet-car").hidden === true &&
      $("ctrl-car-value").textContent === "아반떼 (CN7)" && $("result-title").textContent.includes("아반떼"),
      $("ctrl-car-value").textContent);
    click($("ctrl-car"));
    const sheetSearch = $("car-search");
    sheetSearch.value = "스포티지";
    sheetSearch.dispatchEvent(new win.Event("input", { bubbles: true }));
    check("시트에서 검색해도 입력 중에는 닫히지 않는다", $("sheet-car").hidden === false &&
      $("car-select").value === "sportage-nq5", $("sheet-car").hidden + " / " + $("car-select").value);
    sheetSearch.value = "";
    sheetSearch.dispatchEvent(new win.Event("input", { bubbles: true }));
    doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    check("검색으로 스포티지 복귀", $("ctrl-car-value").textContent === "스포티지 (NQ5)");

    /* ---------- v3.13: 유모차 필터 시트 ---------- */
    click($("ctrl-filter"));
    check("유모차 버튼 → 필터 시트 열림", $("sheet-filter").hidden === false);
    check("시트 하단 `N종 결과 보기` = 지금 결과 수", /^\d+종 결과 보기$/.test($("apply-filter").textContent),
      $("apply-filter").textContent);
    check("필터를 바꾸면 결과·버튼 개수가 즉시 따라온다", (() => {
      const before = $("apply-filter").textContent;
      click(qsa("#filter-type .chip").find((c) => c.dataset.type === "휴대용"));
      return $("apply-filter").textContent !== before && /^\d+종 결과 보기$/.test($("apply-filter").textContent) &&
        qsa(".stroller").length > 0 &&
        qsa(".stroller .stroller__brand").every((b) => b.textContent.includes("휴대용"));
    })(), $("apply-filter").textContent);
    check("필터 변경이 컨트롤 바 값·배지에 반영", $("ctrl-filter-value").textContent === "휴대용" &&
      $("ctrl-filter-count").textContent === "1" && $("ctrl-filter-count").hidden === false);
    click($("apply-filter"));
    check("`결과 보기` → 시트 닫힘", $("sheet-filter").hidden === true);
    click($("ctrl-filter"));
    click($("reset-filter"));
    check("초기화 → 유형 전체·검색 비움·결과 복귀", doc.querySelector("#filter-type .chip.is-active").dataset.type === "전체" &&
      $("stroller-search").value === "" && qsa(".block--picks .stroller").length === 5 &&
      $("ctrl-filter-count").hidden === true, [$("ctrl-filter-value").textContent, qsa(".stroller").length].join(" / "));
    check("초기화는 시트를 닫지 않는다", $("sheet-filter").hidden === false);
    click($("apply-filter"));

    /* ---------- v3.13: 추가 짐 시트 ---------- */
    click($("ctrl-cargo"));
    check("추가 짐 버튼 → 추가 짐 시트 열림(6종)", $("sheet-cargo").hidden === false &&
      qsa("#sheet-cargo .cargo-chip").length === 6);
    click(qsa("#sheet-cargo .cargo-chip").find((c) => c.dataset.cargoId === "carry28"));
    check("추가 짐을 고르면 바로 반영되고 시트가 닫힌다", $("sheet-cargo").hidden === true &&
      $("ctrl-cargo-value").textContent === "28인치 대형" &&
      qsa('[data-el="carrier"]').every((el) => el.getAttribute("data-cargo-id") === "carry28"),
      $("ctrl-cargo-value").textContent);
    click($("ctrl-cargo"));
    click(qsa("#sheet-cargo .cargo-chip").find((c) => c.dataset.cargoId === "carry20"));
    check("20인치로 되돌리기", $("ctrl-cargo-value").textContent === "20인치 기내" &&
      qsa('[data-el="carrier"]').every((el) => el.getAttribute("data-cargo-id") === "carry20"));

    /* ---------- v3.13: 3열 차량은 컨트롤 바에서 시트 상태 전환 ---------- */
    $("car-select").value = "santafe-mx5";
    $("car-select").dispatchEvent(new win.Event("change", { bubbles: true }));
    check("3열 차량이면 컨트롤 바에 시트 칩 3개", qsa("#seat-quick .chip--seat").length === 3 &&
      /3열 폴딩/.test($("ctrl-car-dims").textContent), $("ctrl-car-dims").textContent);
    check("컨트롤 바 시트 칩은 radiogroup", !!doc.querySelector('#seat-quick [role="radiogroup"]'));
    click(qsa("#seat-quick .chip--seat")[1]);
    check("컨트롤 바에서 시트 전환 → 치수·제목·도면 갱신", /37/.test($("ctrl-car-dims").textContent) &&
      $("result-title").textContent.includes("3열 세움") && /37/.test($("results").innerHTML),
      $("ctrl-car-dims").textContent);
    $("car-select").value = "sportage-nq5";
    $("car-select").dispatchEvent(new win.Event("change", { bubbles: true }));
    check("2열 차량이면 시트 칩이 사라진다", qsa("#seat-quick .chip--seat").length === 0 && $("seat-quick").innerHTML === "");

    /* 스타일/마크업 기본 검사 */
    const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
    const open = (css.match(/{/g) || []).length;
    const close = (css.match(/}/g) || []).length;
    check("CSS 중괄호 균형", open === close, open + "/" + close);
    check("슬라이드 CSS: 좌우 스와이프 스냅", css.includes("scroll-snap-type: x mandatory"));
    check("슬라이드 CSS: 가로 스크롤 영역", /\.diag-slides\s*\{[^}]*overflow-x:\s*auto/.test(css));
    check("카드 액션 줄은 두 버튼을 한 줄에(줄바꿈 없이)", /\.stroller__actions\s*\{[^}]*display:\s*flex/.test(css) &&
      !/\.stroller__actions\s*\{[^}]*flex-wrap:\s*wrap/.test(css),
      (css.match(/\.stroller__actions\s*\{[^}]*\}/) || [])[0]);
    check("쿠팡 버튼은 남는 폭을 채워 두 버튼이 나란히", /\.btn--coupang\s*\{[^}]*flex:\s*1/.test(css),
      (css.match(/\.btn--coupang\s*\{[^}]*\}/) || [])[0]);
    check("시트 상태 칩 CSS", /\.seatmode\s*\{/.test(css) && /\.chip--seat\s*\{/.test(css) &&
      /\.chip--seat\.is-active\s*\{/.test(css));
    check("상세·출처는 블록으로 버튼 아래 줄", /\.note\s*\{[^}]*display:\s*block/.test(css) &&
      /\.note\s*\{[^}]*margin-top/.test(css),
      (css.match(/\.note\s*\{[^}]*\}/) || [])[0]);
    check("상세·출처 글씨는 11~12px 은은하게", (() => {
      const m = css.match(/\.note summary\s*\{[^}]*font-size:\s*([\d.]+)px/);
      return !!m && Number(m[1]) >= 11 && Number(m[1]) <= 12;
    })(), (css.match(/\.note summary\s*\{[^}]*\}/) || [])[0]);
    check("펠친 상세·출처는 위쪽 점선 구분선", /\.note\[open\]\s*\{[^}]*border-top:\s*1px dashed/.test(css),
      (css.match(/\.note\[open\]\s*\{[^}]*\}/) || [])[0]);
    check("펠친 상세·출처는 액션 줄을 밀지 않음(flex·order 없음)", !/\.note\[open\]\s*\{[^}]*order:/.test(css));
    check("[hidden] 은 항상 숨김", /\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css));
    check("자동 스크롤이 헤더에 안 가리도록 scroll-margin-top", /#results\s*\{[^}]*scroll-margin-top/.test(css),
      (css.match(/#results\s*\{[^}]*\}/) || [])[0]);
    check("v3.20 — 점 인디케이터 CSS 제거", !/\.diag-dot\s*\{[^}]*height/.test(css) && /\.diag-dots\s*\{\s*display:\s*none/.test(css),
      (css.match(/\.diag-dots\s*\{[^}]*\}/) || [])[0]);
    check("v3.21 — 탑뷰 높이 게이지 CSS 제거 · 도면이 가로폭 전체", !/diag-panel__gauge/.test(css) && !/diag--gauge/.test(css) &&
      /\.diag-panel__body\s*\{[^}]*display:\s*block[^}]*\.?[^}]*width:\s*100%/.test(css) &&
      !/\.diag-panel__body\s*\{[^}]*flex-direction:\s*row/.test(css) &&
      /\.diag-panel__plan\s*\{[^}]*width:\s*100%/.test(css) &&
      /\.diag-panel__plan svg\s*\{[^}]*width:\s*100%/.test(css),
      (css.match(/\.diag-panel__body\s*\{[^}]*\}/) || [])[0]);
    check("v3.20 — 상단 고정 바는 불투명 배경(비침 없음)", (() => {
      const m = css.match(/\.ctrlbar\s*\{[^}]*\}/);
      return !!m && /background:\s*var\(--bg\)/.test(m[0]) && !/rgba\(/.test(m[0]) && !/linear-gradient/.test(m[0]);
    })(), (css.match(/\.ctrlbar\s*\{[^}]*\}/) || [])[0]);
    check("v3.20 — 하단 공유 바도 불투명 흰색", (() => {
      const m = css.match(/\.actionbar\s*\{[^}]*\}/);
      return !!m && /background:\s*#ffffff/i.test(m[0]) && !/rgba\(255,\s*255,\s*255,\s*\.9/.test(m[0]);
    })(), (css.match(/\.actionbar\s*\{[^}]*\}/) || [])[0]);
    check("탭 터치 영역 28px 이상", /\.diag-tab\s*\{[^}]*min-height:\s*(2[89]|3\d|4\d)px/.test(css),
      (css.match(/\.diag-tab\s*\{[^}]*\}/) || [])[0]);
    check("작은 도면 글씨 대비 상향(밝은 배경 고대비 잉크)", /\.diag__legend\s*\{[^}]*color:\s*var\(--ink-2\)/.test(css),
      (css.match(/\.diag__legend\s*\{[^}]*\}/) || [])[0]);
    check("실사용 버퍼 범례 스타일(주황 점선)", /\.lg--buffer\s*\{[^}]*dashed\s+#ea580c/i.test(css),
      (css.match(/\.lg--buffer\s*\{[^}]*\}/) || [])[0]);
    check("캐리어 범례는 골드 필+갈색 점선(주황 버퍼와 구분)",
      /\.lg--carrier\s*\{[^}]*rgba\(233,\s*182,\s*60/i.test(css) && /\.lg--carrier\s*\{[^}]*dashed\s+#b45309/i.test(css),
      (css.match(/\.lg--carrier\s*\{[^}]*\}/) || [])[0]);
    check("한 줄 요약 축 라벨이 밝은 배경에서 선명(다크 테마 회색 아님)",
      /\.dchip--sum\s*\{[^}]*color:\s*var\(--ink-2\)/.test(css) &&
      !/\.dchip--sum\s*\{[^}]*rgba\(219,\s*232,\s*240/.test(css),
      (css.match(/\.dchip--sum\s*\{[^}]*\}/) || [])[0]);
    check("빠듯함 간섭 라벨 스타일", /\.verdict-note\s*\{[^}]*font-size:\s*9\.5px/.test(css),
      (css.match(/\.verdict-note\s*\{[^}]*\}/) || [])[0]);
    check("바텀시트 CSS — 모바일 하단 정렬·둥근 상단", /\.sheet\s*\{[^}]*align-items:\s*flex-end/.test(css) &&
      /\.sheet__panel\s*\{[^}]*border-radius:\s*22px 22px 0 0/.test(css),
      (css.match(/\.sheet\s*\{[^}]*\}/) || [])[0]);
    check("데스크탑에서는 시트가 중앙 모달", /@media \(min-width: 700px\)[\s\S]*?\.sheet\s*\{[^}]*align-items:\s*center/.test(css));
    check("시트 열림 중 배경 스크롤 잠금", /body\.sheet-open\s*\{[^}]*overflow:\s*hidden/.test(css));
    check("판정 요약 한 줄 스타일(.vline)", /\.vline\s*\{[^}]*display:\s*flex/.test(css) && /\.vline__link\s*\{/.test(css));
    check("히어로·요약 카드 스타일 제거", !/\.hero\s*\{/.test(css) && !/\.summary\s*\{/.test(css) && !/\.score\s*\{/.test(css));
    check("모바일 뷰포트 메타", html.includes('name="viewport"'));
    check("safe-area 패딩", css.includes("env(safe-area-inset-bottom"));
    check("Pretendard 지정", css.includes("Pretendard"));
    check("data-wide 유지", html.includes("data-wide"));
    check("브랜드가 링크가 아님(링크 경고 방지)", !/<a[^>]*class="brand"/.test(html));
    check("쿠팡 버튼은 새 탭 앵커", qsa(".btn--coupang").every((b) => b.tagName === "A" && /^https:\/\/(link\.coupang\.com\/a\/|www\.coupang\.com\/np\/search\?q=)/.test(b.getAttribute("href") || "")));
    check("대가성 문구 확정본", $("disclosure").textContent.includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다."));

    /* ---------- OG·공유 메타 ---------- */
    const meta = (prop) => {
      const el = doc.querySelector('meta[property="' + prop + '"]') || doc.querySelector('meta[name="' + prop + '"]');
      return el && el.getAttribute("content");
    };
    /* v3.25 — og-image.png 를 새로 구우며 캐시 무효화 ?v=325 를 붙인다(경로·파일명은 그대로) */
    check("og:image 절대 URL", /^https:\/\/listen-drim\.github\.io\/trunk-fit\/og-image\.png(\?v=\d+)?$/.test(meta("og:image") || ""),
      meta("og:image"));
    check("og:image·twitter:image 가 같은 파일을 가리킨다", meta("og:image") === meta("twitter:image") &&
      meta("og:image:secure_url") === meta("og:image"), meta("og:image") + " / " + meta("twitter:image"));
    check("og:image 크기 메타", meta("og:image:width") === "1200" && meta("og:image:height") === "630");
    check("og:url", meta("og:url") === "https://listen-drim.github.io/trunk-fit/", meta("og:url"));
    check("og:site_name", meta("og:site_name") === "트렁크핏");
    check("twitter:card 큰 이미지", meta("twitter:card") === "summary_large_image", meta("twitter:card"));
    check("twitter:image", !!meta("twitter:image"));
    check("twitter:domain", meta("twitter:domain") === "listen-drim.github.io", meta("twitter:domain"));

    const ogPath = path.join(__dirname, "og-image.png");
    if (fs.existsSync(ogPath)) {
      const buf = fs.readFileSync(ogPath);
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const w = isPng ? buf.readUInt32BE(16) : 0;
      const h = isPng ? buf.readUInt32BE(20) : 0;
      check("og-image.png 는 1200×630 PNG", isPng && w === 1200 && h === 630, w + "×" + h);
      check("og-image.png 용량 500KB 이하", buf.length < 500 * 1024, Math.round(buf.length / 1024) + "KB");
    } else {
      check("og-image.png 존재", false, ogPath);
    }

    /* ---------- ?car= 딥링크 ---------- */
    {
      const dom2 = new JSDOM(html, {
        url: "https://example.com/?car=model-3",
        runScripts: "dangerously",
        pretendToBeVisual: true
      });
      const w2 = dom2.window;
      const d2 = w2.document;
      const inject2 = (src) => {
        const el = d2.createElement("script");
        el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8");
        d2.body.appendChild(el);
      };
      inject2("data.js");
      inject2("app.js");
      d2.dispatchEvent(new w2.Event("DOMContentLoaded", { bubbles: true }));
      const d2sel = d2.getElementById("car-select");
      check("?car= 딥링크로 차종 자동 선택", d2sel.value === "model-3", d2sel.value);
      check("?car= 딥링크 결과 제목", d2.getElementById("result-title").textContent.includes("모델 3"),
        d2.getElementById("result-title").textContent);
      check("?car= 딥링크도 결과 카드", d2.querySelectorAll(".stroller").length > 0);
      dom2.window.close();
    }

    /* ---------- 페이지 제목 동적 갱신 (차종 선택·?car= 딥링크·직접 입력) ---------- */
    {
      const DEFAULT_TITLE = "트렁크핏 — 내 차 트렁크에 유모차가 들어갈까?";
      const mk = (url) => {
        const dm = new JSDOM(html, { url, runScripts: "dangerously", pretendToBeVisual: true });
        const w = dm.window;
        const d = w.document;
        const put = (src) => {
          const el = d.createElement("script");
          el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8");
          d.body.appendChild(el);
        };
        put("data.js");
        put("app.js");
        d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
        return { w, d, click: (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true })),
          choose: (id) => {
            const s = d.getElementById("car-select");
            s.value = id;
            s.dispatchEvent(new w.Event("change", { bubbles: true }));
          } };
      };

      /* 차종을 고르기 전에는 기본 제목 그대로 */
      const plain = mk("https://example.com/");
      check("차종 선택 전 제목 = 기본 제목", plain.d.title === DEFAULT_TITLE, plain.d.title);

      /* 차종을 고르면 그 차종 제목 */
      plain.choose("carnival-ka4");
      check("차종 선택 시 제목 동적 변경",
        plain.d.title === "카니발 (KA4) 유모차 트렁크 적재 — 트렁크핏", plain.d.title);

      /* 다른 차종으로 바꾸면 제목도 따라온다 */
      plain.choose("model-3");
      check("다른 차종으로 바꾸면 제목도 바뀜", plain.d.title === "모델 3 유모차 트렁크 적재 — 트렁크핏", plain.d.title);

      /* 직접 입력으로 바꾸면 실측 입력 제목 */
      plain.click(plain.d.getElementById("mode-custom"));
      plain.d.getElementById("custom-w").value = "90";
      plain.d.getElementById("custom-d").value = "70";
      plain.d.getElementById("custom-h").value = "60";
      plain.click(plain.d.getElementById("apply-custom"));
      check("직접 입력 시 제목", plain.d.title === "내 차 트렁크 실측 유모차 적재 — 트렁크핏", plain.d.title);

      /* 차종 선택을 비우면 기본 제목으로 돌아온다 */
      plain.click(plain.d.getElementById("mode-list"));
      plain.choose("");
      check("선택 해제 시 기본 제목 복귀", plain.d.title === DEFAULT_TITLE, plain.d.title);
      plain.w.close();

      /* ?car= 딥링크로 바로 들어와도 그 차종 제목 */
      const linked = mk("https://example.com/?car=carnival-ka4");
      check("?car= 딥링크 제목", linked.d.title === "카니발 (KA4) 유모차 트렁크 적재 — 트렁크핏", linked.d.title);
      linked.w.close();
    }

    /* ---------- 도면 PNG 저장 (Canvas 스텁으로 실제 경로 실행) ---------- */
    (async () => {
      /* v3.64 — jsdom 페이지 메모리 회수: 큰 블록이 끝날 때마다 이벤트 루프에 양보하고 GC 를 돌린다 */
      const gcTick = async () => {
        await new Promise((r) => setTimeout(r, 0));
        if (typeof global.gc === "function") { try { global.gc(); global.gc(); } catch (e) { /* 무시 */ } }
      };
      const saveButtons = qsa(".btn--saveimg");
      check("카드마다 이미지 저장 버튼", saveButtons.length === qsa(".stroller").length,
        saveButtons.length + "/" + qsa(".stroller").length);
      check("이미지 저장 버튼 접근성 라벨", saveButtons.every((b) => /PNG 이미지로 저장/.test(b.getAttribute("aria-label") || "")));
      check("이미지 저장 버튼 data-stroller", saveButtons.every((b) => !!b.dataset.stroller));
      check("액션 줄 순서: 쿠팡 → 이미지 저장 (버튼 2개)", (() => {
        const acts = qsa(".stroller__actions")[0];
        if (!acts || acts.children.length !== 2) return false;
        return /btn--coupang/.test(acts.children[0].className) &&
          /btn--saveimg/.test(acts.children[1].className);
      })(), qsa(".stroller__actions")[0] &&
        Array.from(qsa(".stroller__actions")[0].children).map((c) => c.className).join(" | "));
      check("상세·출처는 액션 줄 다음 형제", (() => {
        const acts = qsa(".stroller__actions")[0];
        let sib = acts && acts.nextElementSibling;
        /* v3.64 — 액션 줄 바로 아래 작은 당근 보조 줄(.stroller__alt)을 지나면 상세·출처 */
        if (sib && /stroller__alt/.test(sib.className)) sib = sib.nextElementSibling;
        return !!sib && /note/.test(sib.className) && sib.tagName === "DETAILS" &&
          /상세·출처/.test(sib.textContent || "");
      })(), qsa(".stroller__actions")[0] && qsa(".stroller__actions")[0].nextElementSibling &&
        qsa(".stroller__actions")[0].nextElementSibling.className);
      check("카드마다 상세·출처가 액션 줄 밖에 있음", qsa(".stroller").every((card) => {
        const acts = card.querySelector(".stroller__actions");
        return !!acts && !acts.querySelector("details.note") && !!card.querySelector("details.note");
      }));

      /* jsdom 에는 canvas 구현이 없어 2D 컨텍스트·toBlob·Image·URL 을 스텁한다 */
      let drawCount = 0;
      const fillTexts = [];
      const fakeCtx = new Proxy({}, {
        get(_t, key) {
          if (key === "measureText") return (text) => ({ width: String(text).length * 9 });
          if (key === "createLinearGradient") return () => ({ addColorStop() {} });
          if (key === "drawImage") return () => { drawCount++; };
          if (key === "fillText") return (text) => { fillTexts.push(String(text)); };
          return () => {};
        },
        set() { return true; }
      });
      const downloads = [];
      win.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx; };
      win.HTMLCanvasElement.prototype.toBlob = function (cb) {
        cb(new win.Blob(["png"], { type: "image/png" }));
      };
      win.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
      win.URL.createObjectURL = () => "blob:mock";
      win.URL.revokeObjectURL = () => {};
      win.Image = class {
        constructor() { this.width = 900; this.height = 520; }
        set src(_v) { setTimeout(() => { if (this.onload) this.onload(); }, 0); }
      };

      const hero = doc.querySelector(".stroller--hero .btn--saveimg");
      check("베스트 매치 카드에도 이미지 저장 버튼", !!hero);
      const heroId = hero.dataset.stroller;
      const gtagBefore = Array.from(win.dataLayer || [])
        .filter((a) => a[0] === "event" && a[1] === "save_image").length;

      click(hero);
      check("저장 중에는 버튼이 잠긴다", hero.disabled === true);

      await new Promise((r) => setTimeout(r, 500));

      const saveEv = Array.from(win.dataLayer || [])
        .filter((a) => a[0] === "event" && a[1] === "save_image")
        .map((a) => a[2] || {});
      check("save_image 이벤트 1회", saveEv.length === gtagBefore + 1, saveEv.length + "회");
      check("save_image 파라미터(car_id·stroller_id)", saveEv.length > 0 &&
        saveEv[saveEv.length - 1].car_id === "sportage-nq5" && saveEv[saveEv.length - 1].stroller_id === heroId,
        JSON.stringify(saveEv[saveEv.length - 1]));
      check("도면 2장을 캔버스에 그림", drawCount >= 2, drawCount + "장");
      check("PNG 다운로드 파일명", /^trunkfit-sportage-nq5-[a-z0-9-]+\.png$/.test(downloads[0] || ""), downloads[0]);
      check("저장 토스트", /이미지를 저장했습니다/.test($("toast").textContent), $("toast").textContent);
      check("저장 후 버튼 다시 활성", hero.disabled === false);
      check("오류 토스트 없음", !/만들지 못했습니다/.test($("toast").textContent), $("toast").textContent);

      /* 공유 시트가 파일 공유를 지원하는 기기: 다운로드 대신 navigator.share */
      let sharedPayload = null;
      Object.defineProperty(win.navigator, "canShare", { value: () => true, configurable: true });
      Object.defineProperty(win.navigator, "share", {
        value: (payload) => { sharedPayload = payload; return Promise.resolve(); },
        configurable: true
      });
      const dlBefore = downloads.length;
      click(doc.querySelector(".stroller--hero .btn--saveimg"));
      await new Promise((r) => setTimeout(r, 500));
      check("공유 시트로 PNG 파일 전달", !!sharedPayload && Array.isArray(sharedPayload.files) &&
        sharedPayload.files.length === 1 && /^trunkfit-sportage-nq5-/.test(sharedPayload.files[0].name) &&
        sharedPayload.files[0].type === "image/png",
        sharedPayload && sharedPayload.files ? sharedPayload.files[0].name : "none");
      check("공유 성공 시 다운로드는 하지 않음", downloads.length === dlBefore, downloads.length + "회");
      check("공유 성공 토스트", /이미지를 공유했습니다/.test($("toast").textContent), $("toast").textContent);

      /* 공유 취소(AbortError)는 조용히 무시 — 다운로드도 오류 토스트도 없음 */
      Object.defineProperty(win.navigator, "share", {
        value: () => Promise.reject(Object.assign(new Error("cancelled"), { name: "AbortError" })),
        configurable: true
      });
      const dlCancel = downloads.length;
      $("toast").textContent = "";
      click(doc.querySelector(".stroller--hero .btn--saveimg"));
      await new Promise((r) => setTimeout(r, 500));
      check("공유 취소는 다운로드도 하지 않음", downloads.length === dlCancel);
      check("공유 취소는 오류 토스트도 없음", !/만들지 못했습니다/.test($("toast").textContent), $("toast").textContent);

      /* 선택한 추가 짐(24인치 중형)이 PNG 요약 카드에도 이름·치수로 그려진다 */
      Object.defineProperty(win.navigator, "canShare", { value: () => false, configurable: true });
      delete win.navigator.share;
      click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry24"));
      fillTexts.length = 0;
      const dl24Before = downloads.length;
      click(doc.querySelector(".stroller--hero .btn--saveimg"));
      await new Promise((r) => setTimeout(r, 500));
      const cardText = fillTexts.join(" | ");
      check("24인치 카드 PNG 생성", downloads.length === dl24Before + 1, downloads.length + "회");
      check("PNG 카드에 24인치 중형 이름", /24인치 중형 동시 적재 가능|24인치 중형 함께는 어려움/.test(cardText),
        cardText.slice(0, 240));
      check("PNG 카드에 24인치 치수(67 × 45 × 27cm)", cardText.includes("67 × 45 × 27cm"), cardText.slice(0, 240));
      check("PNG 카드 헤더에 추가 짐 줄", /함께 실을 짐 · 24인치 중형 67 × 45 × 27cm/.test(cardText), cardText.slice(0, 240));
      check("PNG 카드 하단에 점선 범례(시트·바퀴 여유)", /점선=시트·바퀴 여유\(\+(3|5)cm\)/.test(cardText), cardText.slice(-240));
      click(qsa("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry20"));

      await gcTick();
      /* ---------- v3.22 유모차 타입별 실사 컷아웃 (화면) ---------- */
      await (async () => {
        const nine = /assets\/stroller-(deluxe|mid|compact)-(front|side|flat)\.webp/;
        const planImg = doc.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
        const planGroup = doc.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
        check("위에서 보기: 실사 컷아웃 <image> 가 있다", !!planImg && nine.test(planImg.getAttribute("href") || ""),
          planImg && planImg.getAttribute("href"));
        check("위에서 보기: 컷 종류·타입·자세를 데이터로 남긴다", !!planGroup &&
          /^(flat|front|side)$/.test(planGroup.getAttribute("data-cutout") || "") &&
          /^(deluxe|mid|compact)$/.test(planGroup.getAttribute("data-stroller-type") || "") &&
          /^(flat|mid|upright)$/.test(planGroup.getAttribute("data-stance") || ""),
          planGroup && [planGroup.getAttribute("data-cutout"), planGroup.getAttribute("data-stroller-type"),
            planGroup.getAttribute("data-stance")].join("/"));
        check("위에서 보기: 컷 경로 타입 = 그룹 타입", !!planImg && !!planGroup &&
          (planImg.getAttribute("href") || "").includes("-" + planGroup.getAttribute("data-stroller-type") + "-"));
        check("위에서 보기: 배치 박스·버퍼·치수 칩 그대로", !!doc.querySelector('.diag-slide[data-slide="top"] [data-box="plan-stroller"]') &&
          !!doc.querySelector('.diag-slide[data-slide="top"] [data-el="real-buffer"]') &&
          !!doc.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-dims"]'));

        /* ---------- v3.23 탑뷰 세우기 flat 컷 + 캐리어 옆(side) 나란히 (별도 화면) ---------- */
        {
          const dm3 = new JSDOM(html, { url: "https://example.com/?car=carnival-ka4&cargo=carry20&pose=upright&q=" + encodeURIComponent("오이스터"), runScripts: "dangerously", pretendToBeVisual: true });
          const w3 = dm3.window, d3 = w3.document;
          const put3 = (src) => { const el = d3.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d3.body.appendChild(el); };
          put3("data.js"); put3("app.js");
          d3.dispatchEvent(new w3.Event("DOMContentLoaded", { bubbles: true }));
          /* v3.25 — 검색어는 링크(q=)로 들어온다. 유모차를 바꾸는 조작이 아니므로 링크로 받은 자세(세우기)는 유지된다. */
          const s3 = d3.getElementById("stroller-search");
          check("v3.23 링크로 들어온 검색어가 검색창에 복원", !!s3 && s3.value === "오이스터", s3 && s3.value);
          const hero3 = d3.querySelector('.stroller[data-id="oyster4"]');
          const top3 = hero3 && hero3.querySelector('.diag-slide[data-slide="top"]');
          check("v3.23 카니발+오이스터4 세우기: 카드가 오이스터4", !!hero3 && hero3.dataset.id === "oyster4",
            hero3 && hero3.dataset.id);
          const g3 = top3 && top3.querySelector('[data-el="plan-stroller"]');
          const img3 = top3 && top3.querySelector('[data-el="plan-stroller-photo"]');
          check("v3.23 탑뷰 세우기: 화면도 위에서 본 flat 컷", !!g3 && !!img3 &&
            g3.getAttribute("data-stance") === "upright" && g3.getAttribute("data-cutout") === "flat" &&
            /-flat\.webp$/.test(img3.getAttribute("href") || ""),
            g3 && [g3.getAttribute("data-stance"), g3.getAttribute("data-cutout"), img3.getAttribute("href")].join("/"));
          const cr3 = top3 && top3.querySelector('[data-el="carrier"]');
          const box3 = top3 && top3.querySelector('[data-box="plan-stroller"]');
          check("v3.23 카니발+오이스터4+20인치: 탑뷰에 캐리어가 그려진다", !!cr3 && !!box3);
          if (cr3 && box3) {
            const r3 = (r) => ({ x: +r.getAttribute("x"), y: +r.getAttribute("y"), w: +r.getAttribute("width"), h: +r.getAttribute("height") });
            const c3 = r3(cr3), b3 = r3(box3);
            check("v3.23 캐리어가 유모차 오른쪽에 붙어 있다", c3.x >= b3.x + b3.w - 0.5 && c3.x - (b3.x + b3.w) < 30,
              [c3.x, b3.x + b3.w].join(" vs "));
            check("v3.23 캐리어 y 가 유모차와 같은 입구 라인", Math.abs((c3.y + c3.h) - (b3.y + b3.h)) < 1.2,
              [(c3.y + c3.h).toFixed(1), (b3.y + b3.h).toFixed(1)].join(" vs "));
            check("v3.23 캐리어가 트렁크 바닥 안에 있다", c3.y >= 0 && c3.x + c3.w <= b3.x + b3.w + 400);
          }
          const car3 = w3.STF_DATA.cars.find((c4) => c4.id === "carnival-ka4");
          const oys3 = w3.STF_DATA.strollers.find((s4) => s4.id === "oyster4");
          const fit3 = w3.STF.evaluateFit(car3, oys3, { pose: "upright" });
          const ev3 = w3.STF.evaluateCarrier(car3, fit3.perm, "carry20");
          check("v3.23 판정도 strip=side", ev3.status === "fit" && ev3.strip === "side", ev3.status + "/" + ev3.strip);
          w3.close();
        }
        /* ---------- v3.26 탑뷰 자세별 컷 — 눕히기 = 바닥에 누운 앞면(front) (별도 화면) ---------- */
        {
          const dm6 = new JSDOM(html, { url: "https://example.com/?car=carnival-ka4&pose=flat&q=" + encodeURIComponent("오이스터"), runScripts: "dangerously", pretendToBeVisual: true });
          const w6 = dm6.window, d6 = w6.document;
          const put6 = (src) => { const el = d6.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d6.body.appendChild(el); };
          put6("data.js"); put6("app.js");
          d6.dispatchEvent(new w6.Event("DOMContentLoaded", { bubbles: true }));
          const click6 = (el) => el.dispatchEvent(new w6.MouseEvent("click", { bubbles: true, cancelable: true }));
          const hero6 = d6.querySelector('.stroller[data-id="oyster4"]');
          const top6 = hero6 && hero6.querySelector('.diag-slide[data-slide="top"]');
          const g6 = top6 && top6.querySelector('[data-el="plan-stroller"]');
          const img6 = top6 && top6.querySelector('[data-el="plan-stroller-photo"]');
          const box6 = top6 && top6.querySelector('[data-box="plan-stroller"]');
          check("v3.26 화면: 눕히기 → 자세는 flat·컷은 front(누운 앞면)", !!g6 && !!img6 &&
            g6.getAttribute("data-stance") === "flat" && g6.getAttribute("data-cutout") === "front" &&
            /stroller-mid-front\.webp$/.test(img6.getAttribute("href") || ""),
            g6 && [g6.getAttribute("data-stance"), g6.getAttribute("data-cutout"), img6 && img6.getAttribute("href")].join("/"));
          check("v3.26 화면: 눕히기 70×57 가로 박스에 front 컷을 90° 돌려 넣는다", !!g6 && !!box6 &&
            +box6.getAttribute("width") > +box6.getAttribute("height") && g6.getAttribute("data-rot90") === "1" &&
            /rotate\(90 [\d.]+ [\d.]+\)/.test(g6.getAttribute("transform") || ""),
            g6 && g6.getAttribute("transform"));
          const rot6 = top6 && top6.closest(".diag-panel").querySelector("[data-rot]");
          if (rot6) click6(rot6);
          /* 카드가 다시 그려지므로 컨테이너부터 새로 찾는다 */
          const top6b = d6.querySelector('.stroller[data-id="oyster4"] .diag-slide[data-slide="top"]');
          const g6b = top6b && top6b.querySelector('[data-el="plan-stroller"]');
          const box6b = top6b && top6b.querySelector('[data-box="plan-stroller"]');
          check("v3.26 화면: 눕히기+90° 회전 → 57×70 세로 박스라 front 컷을 그대로 쓴다", !!g6b && !!box6b &&
            +box6b.getAttribute("width") < +box6b.getAttribute("height") &&
            g6b.getAttribute("data-cutout") === "front" && g6b.getAttribute("data-rot90") === "0" &&
            !/rotate\(90/.test(g6b.getAttribute("transform") || "") && g6b.getAttribute("data-rotated") === "1",
            g6b && g6b.outerHTML.slice(0, 200));
          check("v3.26 화면: 세우기와 눕히기는 서로 다른 그림", (() => {
            const hero6b = d6.querySelector('.stroller[data-id="oyster4"]');
            const up6 = hero6b && hero6b.querySelector('[data-pose="upright"]');
            if (!up6) return false;
            click6(up6);
            const top6c = d6.querySelector('.stroller[data-id="oyster4"] .diag-slide[data-slide="top"]');
            const g6c = top6c && top6c.querySelector('[data-el="plan-stroller"]');
            const img6c = top6c && top6c.querySelector('[data-el="plan-stroller-photo"]');
            return !!g6c && !!img6c && g6c.getAttribute("data-cutout") === "flat" &&
              /stroller-mid-flat\.webp$/.test(img6c.getAttribute("href") || "") &&
              img6c.getAttribute("href") !== (img6 && img6.getAttribute("href"));
          })());
          w6.close();
        }
        const rearImg = doc.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        /* v3.41 — 눕히기(flat)는 가운데 정렬(xMidYMid meet), 세우기·중간은 바닥 밀착(xMidYMax meet) */
        check("뒤에서 보기: 타입별 실사 컷 + 늘리지 않음(meet) · 정렬은 자세에 따라", !!rearImg && nine.test(rearImg.getAttribute("href") || "") &&
          rearImg.getAttribute("preserveAspectRatio") === (rearImg.getAttribute("data-stance") === "flat" ? "xMidYMid meet" : "xMidYMax meet") &&
          /^(deluxe|mid|compact)$/.test(rearImg.getAttribute("data-type") || ""),
          rearImg && [rearImg.getAttribute("href"), rearImg.getAttribute("preserveAspectRatio"), rearImg.getAttribute("data-stance")].join(" / "));

        /* 공유 카드용 인라인 — fetch 를 흉내 내 모든 assets/stroller-* 가 data URI 로 바뀐다 */
        const planSvg = doc.querySelector('.diag-slide[data-slide="top"] .diag-panel__plan svg');
        const rearSvg = doc.querySelector('.diag-slide[data-slide="rear"] svg[data-view="rear"]');
        if (planSvg && rearSvg && typeof win.STF.svgWithInlineAssets === "function") {
          const origFetch = win.fetch;
          win.fetch = () => Promise.resolve({
            ok: true,
            blob: () => Promise.resolve(new win.Blob([new Uint8Array([82, 73, 70, 70])], { type: "image/webp" }))
          });
          try {
            const before = (planSvg.outerHTML.match(/href="assets\/stroller-/g) || []).length +
              (rearSvg.outerHTML.match(/href="assets\/stroller-/g) || []).length;
            const inlinedPlan = await win.STF.svgWithInlineAssets(planSvg.outerHTML);
            const inlinedRear = await win.STF.svgWithInlineAssets(rearSvg.outerHTML);
            const left = (inlinedPlan.match(/href="assets\//g) || []).length + (inlinedRear.match(/href="assets\//g) || []).length;
            const dataUris = (inlinedPlan.match(/href="data:/g) || []).length + (inlinedRear.match(/href="data:/g) || []).length;
            check("공유 카드: 새 컷아웃이 모두 data URI 로 인라인된다", before >= 2 && left === 0 && dataUris >= before,
              before + "개 중 남은 외부 " + left + " · data URI " + dataUris);
          } catch (e) {
            check("공유 카드: 새 컷아웃이 모두 data URI 로 인라인된다", false, String(e && e.message || e));
          } finally {
            if (origFetch === undefined) delete win.fetch; else win.fetch = origFetch;
          }
        } else {
          check("공유 카드: 새 컷아웃이 모두 data URI 로 인라인된다", false, "도면 SVG 또는 인라인 함수 없음");
        }
      })();

      await gcTick();
      /* ---------- v3.24 — UI 다이어트 4종 · 컷 방향 · 차종 목록 · 카드 자리 고정 ---------- */
      await (async () => {
        const css24 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");

        /* ① 상단 브랜드 헤더 고정 해제 + 컨트롤 바 슬림 */
        check("v3.24 ① 브랜드 헤더(.topbar)는 sticky 아님", /\.topbar\s*\{[^}]*position:\s*relative/.test(css24) &&
          !/\.topbar\s*\{[^}]*position:\s*sticky/.test(css24));
        const ctrlMin24 = /\.ctrl\s*\{[^}]*min-height:\s*(\d+)px/.exec(css24);
        check("v3.24 ① 컨트롤 터치 영역 40px 이상 유지 + 바 슬림", ctrlMin24 && +ctrlMin24[1] >= 40 &&
          /\.ctrlbar\s*\{[^}]*padding:\s*6px 0/.test(css24) && /\.ctrlbar\s*\{[^}]*gap:\s*5px/.test(css24),
          ctrlMin24 && ctrlMin24[1]);

        /* ② 도면 안 '트렁크 도면' 라벨 삭제 */
        check("v3.24 ② '트렁크 도면' 라벨 삭제", qsa(".diag-panel__tag").length === 0 &&
          !$("results").innerHTML.includes("트렁크 도면") && qsa(".diag-tab").length >= 2);

        /* ③ 스펙 1줄 · 캐리어 배지 슬림 */
        const specs24 = qsa(".stroller--hero .specs")[0];
        check("v3.24 ③ 스펙은 한 줄(치수 · 무게 · 가격)", !!specs24 && specs24.querySelectorAll(".spec").length === 3 &&
          specs24.querySelectorAll(".spec__sep").length === 2 && !specs24.querySelector("em") &&
          /^\d+ × \d+ × \d+cm/.test(specs24.textContent.replace(/\s+/g, " ").trim()),
          specs24 && specs24.textContent.replace(/\s+/g, " ").trim());
        const badge24 = qsa(".stroller--hero .cbadge")[0];
        check("v3.24 ③ 캐리어 배지는 얇은 pill — 치수 되풀이 없음", !!badge24 && !badge24.querySelector("small") &&
          !/\d+ × \d+ × \d+cm/.test(badge24.textContent) && /동시 적재 가능|함께는 어려움/.test(badge24.textContent),
          badge24 && badge24.textContent.replace(/\s+/g, " ").trim());

        /* ④ 푸터 출처 아코디언 + 파트너스 고지는 그대로 노출 */
        const fsrc24 = doc.getElementById("footer-src");
        check("v3.24 ④ 푸터 상세 출처는 기본 접힌 아코디언", !!fsrc24 && fsrc24.tagName.toLowerCase() === "details" &&
          fsrc24.open === false && /상세 출처/.test(fsrc24.querySelector("summary").textContent) &&
          /트렁크 치수:/.test(fsrc24.textContent));
        check("v3.24 ④ 푸터 제보하기 링크 유지", !!doc.querySelector('footer a[href*="docs.google.com/forms"]'));
        const disc24 = doc.getElementById("disclosure");
        check("v3.24/v3.36 ④ 쿠팡 파트너스 고지는 접히지 않고 본문에 보인다", !!disc24 && !disc24.closest("details") &&
          /쿠팡 파트너스 활동으로/.test(disc24.textContent) && !!disc24.closest("#results"));

        /* Bug B — 검색 후 차종을 탭하면 선택 + 시트가 닫힌다 */
        click($("ctrl-car"));
        check("v3.24 B 내 차 시트에 탭 가능한 차종 목록", $("sheet-car").hidden === false &&
          qsa("#car-list [data-car-id]").length === DATA.cars.length, qsa("#car-list [data-car-id]").length + "개");
        check("v3.24 B select 는 화면에서 숨기고 값·옵션만 유지", $("car-select").hidden === true &&
          qsa("#car-select option").filter((o) => o.value).length === DATA.cars.length);
        const srch24 = $("car-search");
        srch24.value = "카니발";
        srch24.dispatchEvent(new win.Event("input", { bubbles: true }));
        const rowCarnival = doc.querySelector('#car-list [data-car-id="carnival-ka4"]');
        /* 115차종 — '카니발'은 카니발(KA4)과 카니발(YP) 2종이 걸리고 현재 선택(KA4)은 그대로 */
        check("v3.24 B 검색하면 목록이 그 차종만 남는다(카니발 2종)", qsa("#car-list [data-car-id]").length === 2 &&
          !!rowCarnival && rowCarnival.getAttribute("aria-selected") === "true" &&
          !!doc.querySelector('#car-list [data-car-id="carnival-yp"]'),
          qsa("#car-list [data-car-id]").map((r) => r.getAttribute("data-car-id")).join(","));
        click(rowCarnival);
        check("v3.24 B 이미 선택된 차종을 다시 탭해도 시트가 닫힌다", $("sheet-car").hidden === true &&
          $("car-select").value === "carnival-ka4" && /카니발/.test($("ctrl-car-value").textContent),
          $("sheet-car").hidden + " / " + $("car-select").value);
        check("v3.24 B 시트가 닫히면 aria-expanded=false", $("ctrl-car").getAttribute("aria-expanded") === "false");

        click($("ctrl-car"));
        srch24.value = "캐스퍼";
        srch24.dispatchEvent(new win.Event("input", { bubbles: true }));
        const rowCasper = doc.querySelector('#car-list [data-car-id="casper"]');
        click(rowCasper);
        check("v3.24 B 치수 미확인 차종은 시트를 열어 둔 채 직접 입력으로", $("sheet-car").hidden === false &&
          $("custom-panel").hidden === false && $("custom-d").value === "50",
          [$("sheet-car").hidden, $("custom-panel").hidden, $("custom-d").value].join(" / "));
        click(doc.querySelector("#sheet-car .sheet__close"));

        /* Bug C — 자세·회전을 바꿔도 카드가 제자리를 지킨다 */
        const sel24 = $("car-select");
        click($("ctrl-car"));
        click($("mode-list"));
        srch24.value = "";
        srch24.dispatchEvent(new win.Event("input", { bubbles: true }));
        const rowGrandeur = doc.querySelector('#car-list [data-car-id="grandeur"]');
        check("v3.24 B 목록에서 다른 차종도 한 탭에 선택·닫힘", !!rowGrandeur);
        click(rowGrandeur);
        check("v3.24 B 그랜저 선택 후 시트 닫힘", $("sheet-car").hidden === true && sel24.value === "grandeur", sel24.value);
        const hero0 = qsa(".stroller")[0];
        check("v3.24 C 기준: 첫 카드가 그랜저의 베스트 매치(요요3)", !!hero0 &&
          hero0.classList.contains("stroller--hero") && hero0.dataset.id === "stokke-yoyo3", hero0 && hero0.dataset.id);
        const firstIdx0 = qsa(".stroller").findIndex((c) => c.dataset.id === "stokke-yoyo3");
        click(hero0.querySelector('[data-pose="upright"]'));
        const hero1 = qsa(".stroller")[0];
        check("v3.24 C 세우기로 불가가 돼도 첫 카드가 그대로 있다", !!hero1 && hero1.dataset.id === "stokke-yoyo3" &&
          hero1.classList.contains("stroller--no") && qsa(".stroller").findIndex((c) => c.dataset.id === "stokke-yoyo3") === firstIdx0,
          hero1 && [hero1.dataset.id, hero1.className].join(" / "));
        check("v3.24 C 불가가 된 카드가 '적재 불가' 목록으로 쫓겨나지 않는다", !qsa(".block--no .stroller").some((c) => c.dataset.id === "stokke-yoyo3") &&
          !!hero1.closest(".herofit"));
        check("v3.24 C 불가 카드 문구도 사실대로", /적재 불가/.test(hero1.textContent) &&
          /지금 자세로는 적재 불가/.test(hero1.querySelector(".flag__text") ? hero1.querySelector(".flag__text").textContent : ""));
        click(hero1.querySelector('[data-pose="flat"]'));
        const hero2 = qsa(".stroller")[0];
        check("v3.24 C 바로 눕히기로 제자리에서 복구", !!hero2 && hero2.dataset.id === "stokke-yoyo3" &&
          !hero2.classList.contains("stroller--no") && qsa(".stroller").findIndex((c) => c.dataset.id === "stokke-yoyo3") === firstIdx0,
          hero2 && hero2.className);
        /* 판정 요약 숫자는 최신으로 갱신된다 */
        check("v3.24 C 상단 요약 숫자는 최신 판정", /여유 \d+종/.test($("result-sub").textContent), $("result-sub").textContent);
        /* 차종을 바꾸면 다시 여유 → 빠듯 → 불가 순으로 정렬 */
        click($("ctrl-car"));
        const rowAvante = doc.querySelector('#car-list [data-car-id="avante"]');
        click(rowAvante);
        check("v3.24 C 차종을 바꾸면 다시 정렬(추천 5 + 불가 목록)", qsa(".block--picks .stroller").length <= 5 &&
          qsa(".block--no").length === 1);
      })();

      await gcTick();
      /* ---------- v3.25 — 유모차 검색 목록 · 1탭 닫힘 · 엔터 닫기 · 필터 충돌 · 자세 자동 초기화 ---------- */
      await (async () => {
        const css25 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
        const search25 = $("stroller-search");
        const type25 = (v) => {
          search25.value = v;
          search25.dispatchEvent(new win.Event("input", { bubbles: true }));
        };
        const filterOpen = () => $("sheet-filter").hidden === false;
        const url25 = () => decodeURIComponent(win.location.search || "");
        const activePose = () => {
          const b = doc.querySelector(".stroller .posechip.is-active[data-pose]");
          return b && b.getAttribute("data-pose");
        };
        const rotOn = () => !!doc.querySelector(".stroller .posechip--rot.is-active");
        const setPose25 = (p) => { const b = doc.querySelector('.stroller [data-pose="' + p + '"]'); if (b) click(b); };
        const toggleRot25 = () => { const b = doc.querySelector(".stroller [data-rot]"); if (b) click(b); };
        const chip25 = (rowSel, attr, val) => qsa(rowSel + " .chip").find((c) => c.dataset[attr] === val);

        /* 자세를 먼저 세워 두고, 유모차를 바꿀 때만 자동으로 돌아오는지 본다 */
        type25("");
        setPose25("auto");
        setPose25("upright");
        toggleRot25();
        check("v3.25 기준: 세우기+90° 회전 상태가 URL 에 남는다",
          url25().includes("pose=upright") && url25().includes("rot=1"), url25());

        /* ① 검색어를 치면 시트 안 목록이 바로 나온다 */
        click($("ctrl-filter"));
        check("v3.25 시트가 열리면 검색어 없을 때 목록은 숨김", filterOpen() && $("stroller-list").hidden === true &&
          $("stroller-filter-hint").hidden === true && $("stroller-report").hidden === true);
        type25("줄즈에어2");
        let rows25 = qsa("#stroller-list [data-stroller-id]");
        check("v3.25 띄어쓰기 없이 쳐도 매칭 목록이 즉시 뜬다", $("stroller-list").hidden === false && rows25.length === 1 &&
          rows25[0].getAttribute("data-stroller-id") === "joolz-aer2", rows25.length + "개");
        check("v3.25 목록 한 줄에 브랜드·모델명·유형·치수", /줄즈 에어2/.test(rows25[0].textContent) &&
          /휴대용/.test(rows25[0].textContent) && /44 × 23.5 × 53cm/.test(rows25[0].textContent),
          rows25[0].textContent.replace(/\s+/g, " ").trim());
        check("v3.25 목록은 listbox/option 역할 + 44px 터치 영역", $("stroller-list").getAttribute("role") === "listbox" &&
          rows25[0].getAttribute("role") === "option" && /\.slist__row\s*\{[^}]*min-height:\s*44px/.test(css25));
        check("v3.25 검색어를 바꿔도 시트는 열린 채로 목록을 보여 준다", filterOpen());
        check("v3.25 유모차를 바꾸면 자세는 자동·회전 해제", activePose() === "auto" && rotOn() === false &&
          !url25().includes("pose=") && !url25().includes("rot="), url25() + " / " + activePose());

        /* ② 목록 한 줄 탭 → 그 유모차로 맞추고 즉시 닫힘 */
        click(rows25[0]);
        check("v3.25 목록 탭 → 시트가 바로 닫힌다", filterOpen() === false &&
          $("ctrl-filter").getAttribute("aria-expanded") === "false");
        check("v3.25 탭한 유모차만 결과에 남는다", qsa(".stroller").length === 1 &&
          qsa(".stroller")[0].dataset.id === "joolz-aer2",
          qsa(".stroller").map((c) => c.dataset.id).join(","));
        check("v3.25 탭한 유모차의 브랜드+모델이 검색어·URL 에 남는다", search25.value === "줄즈 에어2" &&
          url25().includes("q=줄즈 에어2"), search25.value + " / " + url25());

        /* ③ 엔터 → 매칭이 있으면 결과로 닫힌다 */
        click($("ctrl-filter"));
        type25("요요");
        search25.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
        check("v3.25 엔터 → 시트 닫고 결과로", filterOpen() === false && qsa(".stroller").length === 2 &&
          qsa(".stroller").every((c) => /요요/.test(c.textContent)),
          filterOpen() + " / " + qsa(".stroller").map((c) => c.dataset.id).join(","));
        check("v3.25 엔터 뒤에도 필터 시트 버튼 상태 정리", $("ctrl-filter").getAttribute("aria-expanded") === "false" &&
          doc.body.classList.contains("sheet-open") === false);

        /* ④ 필터 때문에 가려지면 '필터 풀고 찾기' 1탭 */
        click($("ctrl-filter"));
        type25("요요");
        click(chip25("#filter-type", "type", "디럭스"));
        rows25 = qsa("#stroller-list [data-stroller-id]");
        check("v3.25 필터 때문에 0건이어도 검색 매칭 2종을 목록에 보여 준다", rows25.length === 2 &&
          rows25.every((r) => r.classList.contains("is-blocked")), rows25.length + "개");
        check("v3.25 가려졌을 때 '필터 풀고 찾기' 안내", $("stroller-filter-hint").hidden === false &&
          /적용된 필터/.test($("stroller-filter-hint-text").textContent) &&
          /필터 풀고 찾기/.test($("stroller-clear-filters").textContent) &&
          /유형/.test($("stroller-filter-hint-text").textContent), $("stroller-filter-hint-text").textContent);
        check("v3.25 필터 때문에 가려진 결과는 실제로 0종", qsa(".stroller").length === 0, qsa(".stroller").length + "개");
        search25.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
        check("v3.25 다 가려졌을 때 엔터는 빈 화면으로 닫지 않고 시트에 머문다", filterOpen() &&
          $("stroller-filter-hint").hidden === false);
        click($("stroller-clear-filters"));
        check("v3.25 '필터 풀고 찾기' → 유형 필터만 초기화·매칭은 그대로",
          chip25("#filter-type", "type", "전체").classList.contains("is-active") && search25.value === "요요" &&
          qsa(".stroller").length === 2, qsa(".stroller").length + "개");
        check("v3.25 필터를 풀면 안내가 사라지고 목록도 정상", $("stroller-filter-hint").hidden === true &&
          qsa("#stroller-list .is-blocked").length === 0 && filterOpen());

        /* ⑤ 필터를 풀어도 0건이면 제보 */
        type25("없는모델zzz");
        check("v3.25 0건이면 '유모차 제보하기' 안내", $("stroller-report").hidden === false &&
          $("stroller-list").hidden === true && /없는모델zzz/.test($("stroller-report-q").textContent) &&
          /유모차 제보하기/.test($("stroller-report-link").textContent) &&
          /^https:\/\/docs\.google\.com\/forms\//.test($("stroller-report-link").getAttribute("href") || "") &&
          $("stroller-report-link").getAttribute("target") === "_blank", $("stroller-report-link").getAttribute("href"));
        search25.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
        check("v3.25 0건에서 엔터를 쳐도 시트는 열린 채 제보를 보여 준다", filterOpen() && $("stroller-report").hidden === false);
        type25("");
        check("v3.25 검색어를 지우면 목록·안내가 모두 정리", $("stroller-list").hidden === true &&
          $("stroller-report").hidden === true && $("stroller-filter-hint").hidden === true);
        click(doc.querySelector("#sheet-filter .sheet__close"));

        /* ⑥ 같은 유모차를 보는 동안(보기 탭·같은 차의 시트 상태)은 자세 유지
           (v3.30부터 추가 짐·차량 변경은 자동 초기화 — v3.30 블록에서 자세히 검사한다) */
        setPose25("upright");
        toggleRot25();
        check("v3.25 기준: 세우기+회전", activePose() === "upright" && rotOn() && url25().includes("pose=upright"));
        const tabTop25 = doc.querySelector('.stroller .diag-tab[data-view="top"]');
        if (tabTop25) click(tabTop25);
        check("v3.25 보기 탭만 바꿔도 자세·회전 유지", activePose() === "upright" && rotOn() &&
          url25().includes("pose=upright"), url25());
        click($("ctrl-car"));
        click(doc.querySelector('#car-list [data-car-id="carnival-ka4"]'));
        check("v3.30 차종을 바꾸면 자세는 자동·회전은 해제", activePose() === "auto" && rotOn() === false &&
          !url25().includes("pose=") && !url25().includes("rot="), url25() + " / " + activePose());
        setPose25("upright");
        toggleRot25();
        const seatCardId25 = (qsa(".stroller")[0] || { dataset: {} }).dataset.id;
        const seat25 = doc.querySelector('#seat-quick [data-seat-mode="row4-up"]');
        if (seat25) click(seat25);
        /* v3.62 — 자세는 카드(유모차 ID)별 상태라, 시트 상태로 히어로가 바뀌어도 그 카드의 자세·회전이 유지된다 */
        const seatCard25 = seatCardId25 ? doc.querySelector('.stroller[data-id="' + seatCardId25 + '"]') : null;
        const seatActive25 = seatCard25 ? seatCard25.querySelector(".posechip.is-active[data-pose]") : null;
        const seatRot25 = seatCard25 ? seatCard25.querySelector(".posechip--rot.is-active") : null;
        check("v3.25 시트 상태를 바꿔도 그 카드의 자세·회전 유지", !!seat25 && !!seatCard25 && !!seatActive25 &&
          seatActive25.getAttribute("data-pose") === "upright" && !!seatRot25 &&
          url25().includes("pose=upright") && url25().includes("seat=row4-up"),
          (seatCardId25 || "?") + " / " + url25());
        const chip100 = chip25("#filter-price", "price", "1000000");
        click(chip100);
        check("v3.25 가격 필터를 바꾸면 자세 자동·회전 해제", activePose() === "auto" && rotOn() === false &&
          !url25().includes("pose=") && !url25().includes("rot="), url25() + " / " + activePose());
        click($("reset-filter"));
        check("v3.25 필터 초기화도 자세 자동", activePose() === "auto" && !url25().includes("pose=") &&
          search25.value === "", url25());

        /* ⑦ 뒤에서 보기 — 90° 회전하면 2열 옆면(side) 컷으로 바뀐다 */
        type25("오이스터4");
        const rearCut25 = () => {
          const img = doc.querySelector('.stroller--hero .diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
          const g = img && img.closest("g[transform]");
          return img && {
            cut: img.getAttribute("data-cutout"),
            align: img.getAttribute("data-align"),
            rot: Number(img.getAttribute("data-angle")) % 180 !== 0
          };
        };
        const poseClick25 = (p) => { const b = doc.querySelector('.stroller--hero [data-pose="' + p + '"]'); if (b) click(b); };
        const rotClick25 = () => { const b = doc.querySelector(".stroller--hero [data-rot]"); if (b) click(b); };
        check("v3.25 뒤에서 보기 기준: 오이스터4 자동(세우기 배치 57×37×70)은 정면 컷", !!rearCut25() &&
          rearCut25().cut === "front" && qsa(".stroller").length === 1, JSON.stringify(rearCut25()));
        poseClick25("upright");
        const rUp = rearCut25();
        check("v3.25 오이스터4 세우기 → 정면(front) 컷", !!rUp && rUp.cut === "front" && rUp.rot === false, JSON.stringify(rUp));
        rotClick25();
        const rUpRot = rearCut25();
        check("v3.25 오이스터4 세우기+90° 회전 → 옆면(side) 컷", !!rUpRot && rUpRot.cut === "side" && rUpRot.rot === false,
          JSON.stringify(rUpRot));
        rotClick25();
        poseClick25("flat");
        const rFlat = rearCut25();
        check("v3.27 오이스터4 눕히기(70×37) → 긴 옆면이 앞이라 side 컷을 90° 눕혀(rot90)", !!rFlat && rFlat.cut === "side" &&
          rFlat.rot === true && rFlat.align === "rot90", JSON.stringify(rFlat));
        rotClick25();
        const rFlatRot = rearCut25();
        check("v3.27 오이스터4 눕히기+90° 회전(57×37) → 바퀴 끝면 wheelEnd 컷(회전 없음)", !!rFlatRot && rFlatRot.cut === "wheelEnd" &&
          rFlatRot.rot === false && rFlatRot.align === "horizontal", JSON.stringify(rFlatRot));
        check("v3.25 회전을 바꿔도 결과 카드는 오이스터4 하나", qsa(".stroller").length === 1 &&
          qsa(".stroller")[0].dataset.id === "oyster4", qsa(".stroller").map((c) => c.dataset.id).join(","));
        rotClick25();
        poseClick25("auto");
        check("v3.25 오이스터4 자동으로 복귀(정면·회전 없음)", rearCut25() && rearCut25().cut === "front" &&
          rearCut25().rot === false, JSON.stringify(rearCut25()));
        type25("");
      })();

      await gcTick();
      /* ---------- v3.28 — 탑뷰 적재 불가 사유 스탬프 배경 잘림 수정 ---------- */
      await (async () => {
        const dm28 = new JSDOM(html, { url: "https://example.com/?car=avante&q=" + encodeURIComponent("오이스터4"), runScripts: "dangerously", pretendToBeVisual: true });
        const w28 = dm28.window, d28 = w28.document;
        const put28 = (src) => { const el = d28.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d28.body.appendChild(el); };
        put28("data.js"); put28("app.js");
        d28.dispatchEvent(new w28.Event("DOMContentLoaded", { bubbles: true }));
        const heroAuto = d28.querySelector('.stroller--hero[data-id="oyster4"]');
        check("v3.28 기준: 아반떼 CN7+오이스터4 자동 자세는 적재 가능(히어로 카드)", !!heroAuto &&
          !heroAuto.classList.contains("stroller--no"), heroAuto && heroAuto.className);
        const poseUp28 = heroAuto && heroAuto.querySelector('[data-pose="upright"]');
        if (poseUp28) poseUp28.dispatchEvent(new w28.MouseEvent("click", { bubbles: true }));
        const hero28 = d28.querySelector('.stroller--hero[data-id="oyster4"]');
        check("v3.28 아반떼 CN7+오이스터4 세우기 → 히어로 카드가 적재 불가로 남는다", !!hero28 && hero28.classList.contains("stroller--no"),
          hero28 && hero28.className);
        const top28 = hero28 && hero28.querySelector('.diag-slide[data-slide="top"]');
        const bg28 = top28 && top28.querySelector('[data-el="plan-reason-bg"]');
        const tx28 = top28 && top28.querySelector('[data-el="plan-reason"]');
        check("v3.28 탑뷰 사유 스탬프 배경+문구가 화면에 있다", !!bg28 && !!tx28 && tx28.textContent === "높이 15cm 부족",
          tx28 && tx28.textContent);
        const tw28 = (s, size) => { let w = 0; for (let i = 0; i < s.length; i++) { const cc = s.charCodeAt(i); w += cc > 127 ? size * 1.02 : (s.charAt(i) === " " ? size * 0.35 : size * 0.62); } return w; };
        const n28 = (el, k) => el ? parseFloat(el.getAttribute(k)) : NaN;
        const wBg28 = n28(bg28, "width"), hBg28 = n28(bg28, "height"), xBg28 = n28(bg28, "x"), yBg28 = n28(bg28, "y");
        const tW28 = tw28(tx28 ? tx28.textContent : "", 10.2), txX28 = n28(tx28, "x"), txY28 = n28(tx28, "y");
        check("v3.28 스탬프 배경 높이 16", hBg28 === 16, hBg28);
        check("v3.28 스탬프 배경 폭 ≥ 글자 폭 추정 + 12px (기존 6.4px/자 보다 넓다)", !!bg28 && wBg28 >= tW28 + 12 - 0.01 &&
          wBg28 > tx28.textContent.length * 6.4 + 6, [wBg28, tW28.toFixed(1), tx28.textContent.length * 6.4 + 6].join(" / "));
        check("v3.28 문구가 배경 안에 들어간다(text-anchor=end·좌우 6px·세로 중앙)", !!bg28 && !!tx28 &&
          tx28.getAttribute("text-anchor") === "end" && txX28 <= xBg28 + wBg28 - 6 + 0.01 && txX28 - tW28 >= xBg28 + 6 - 0.01 &&
          txY28 > yBg28 && txY28 < yBg28 + hBg28, [xBg28, wBg28, txX28, txY28, yBg28, hBg28].join(" / "));
        const dbg28 = top28 && top28.querySelector('[data-el="plan-stroller-dims-bg"]');
        const dt28 = top28 && top28.querySelector('[data-el="plan-stroller-dims"]');
        check("v3.28 탑뷰 치수 칩(plan-stroller-dims-bg)도 글자를 감싼다", !!dbg28 && !!dt28 &&
          n28(dbg28, "width") >= tw28(dt28.textContent, 9.4) + 6, [dbg28 && n28(dbg28, "width"), dt28 && tw28(dt28.textContent, 9.4).toFixed(1)].join(" / "));
        w28.close();
      })();

      await gcTick();
      /* ---------- v3.30 — 차량·추가 짐 변경 시 자세·회전 자동 초기화 ---------- */
      await (async () => {
        const dm30 = new JSDOM(html, { url: "https://example.com/?car=carnival-ka4&q=" + encodeURIComponent("오이스터4"), runScripts: "dangerously", pretendToBeVisual: true });
        const w30 = dm30.window, d30 = w30.document;
        const put30 = (src) => { const el = d30.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d30.body.appendChild(el); };
        put30("data.js"); put30("app.js");
        d30.dispatchEvent(new w30.Event("DOMContentLoaded", { bubbles: true }));
        const $30 = (id) => d30.getElementById(id);
        const click30 = (el) => el && el.dispatchEvent(new w30.MouseEvent("click", { bubbles: true, cancelable: true }));
        const url30 = () => decodeURIComponent(w30.location.search || "");
        const hero30 = () => d30.querySelector(".stroller--hero");
        const activePose30 = () => {
          const b = d30.querySelector(".stroller .posechip.is-active[data-pose]");
          return b && b.getAttribute("data-pose");
        };
        const rotOn30 = () => !!d30.querySelector(".stroller .posechip--rot.is-active");
        const setPose30 = (p) => { const b = d30.querySelector('.stroller [data-pose="' + p + '"]'); if (b) click30(b); };
        const toggleRot30 = () => { const b = d30.querySelector(".stroller [data-rot]"); if (b) click30(b); };
        const verdict30 = () => {
          const sum = d30.querySelector(".stroller--hero .dsum");
          return sum ? sum.getAttribute("data-sum") : null;
        };
        const view30 = () => {
          const t = d30.querySelector(".stroller .diag-tab.is-active[data-view]");
          return t && t.getAttribute("data-view");
        };

        check("v3.30 기준: 카니발+오이스터4 자동 → 여유", hero30() && hero30().dataset.id === "oyster4" &&
          activePose30() === "auto" && verdict30() === "여유", activePose30() + " / " + verdict30());

        /* 카니발 + 오이스터4에서 세우기 + 90° 회전 */
        setPose30("upright");
        toggleRot30();
        check("v3.30 기준: 카니발+오이스터4 세우기+90° 회전", activePose30() === "upright" && rotOn30() &&
          url30().includes("pose=upright") && url30().includes("rot=1"), url30());

        /* ① 차량을 아반떼(CN7)로 변경 → 자세 자동·회전 해제, 여유 판정 복귀 */
        click30($30("ctrl-car"));
        click30(d30.querySelector('#car-list [data-car-id="avante"]'));
        check("v3.30 ① 차량을 아반떼로 바꾸면 자세 자동·회전 해제", activePose30() === "auto" && rotOn30() === false &&
          !url30().includes("pose=") && !url30().includes("rot="), url30() + " / " + activePose30());
        check("v3.30 ① 아반떼+오이스터4가 여유로 정상 판정(적재 불가 아님)", !!hero30() &&
          hero30().dataset.id === "oyster4" && !hero30().classList.contains("stroller--no") &&
          verdict30() === "여유", hero30() && hero30().className + " / " + verdict30());
        check("v3.30 ① 차량 변경 안내 토스트", /차량을 바꿔 자세를 자동\(최적\)으로 되돌렸어요/.test($30("toast").textContent),
          $30("toast").textContent);

        /* ② 다시 세우기(+90° 회전) 선택 후 추가 짐을 24인치·28인치로 변경 → 자세 자동·회전 해제 */
        setPose30("upright");
        toggleRot30();
        check("v3.30 ② 기준: 아반떼+오이스터4 세우기+회전은 적재 불가", activePose30() === "upright" && rotOn30() &&
          hero30().classList.contains("stroller--no"), hero30().className);
        click30($30("ctrl-cargo"));
        click30(qsa("#cargo-chips .cargo-chip", d30).find((c) => c.dataset.cargoId === "carry24"));
        check("v3.30 ② 24인치로 바꾸면 자세 자동·회전 해제", activePose30() === "auto" && rotOn30() === false &&
          !url30().includes("pose=") && !url30().includes("rot=") && url30().includes("cargo=carry24"),
          url30() + " / " + activePose30());
        check("v3.30 ② 추가 짐 변경 뒤 여유 판정 복귀", !hero30().classList.contains("stroller--no") &&
          verdict30() === "여유", verdict30());
        check("v3.30 ② 추가 짐 변경 안내 토스트", /추가 짐을 바꿔 자세를 자동\(최적\)으로 되돌렸어요/.test($30("toast").textContent),
          $30("toast").textContent);

        setPose30("upright");
        toggleRot30();
        click30($30("ctrl-cargo"));
        click30(qsa("#cargo-chips .cargo-chip", d30).find((c) => c.dataset.cargoId === "carry28"));
        check("v3.30 ② 28인치로 바꿔도 자세 자동·회전 해제", activePose30() === "auto" && rotOn30() === false &&
          url30().includes("cargo=carry28"), url30() + " / " + activePose30());

        /* ③ 보기 탭 유지 + 같은 차 안의 시트 상태 변경은 자세 유지 */
        click30(d30.querySelector('.stroller .diag-tab[data-view="top"]'));
        setPose30("upright");
        toggleRot30();
        check("v3.30 ③ 기준: 위에서 보기 + 세우기+회전", view30() === "top" && activePose30() === "upright" && rotOn30(),
          view30() + " / " + activePose30());
        click30($30("ctrl-car"));
        click30(d30.querySelector('#car-list [data-car-id="carnival-ka4"]'));
        check("v3.30 ③ 차량을 바꿔도 위에서 보기 탭 유지 + 자세 자동", view30() === "top" && activePose30() === "auto" &&
          rotOn30() === false, view30() + " / " + activePose30());
        setPose30("upright");
        toggleRot30();
        const seat30 = d30.querySelector('#seat-quick [data-seat-mode="row4-up"]');
        click30(seat30);
        check("v3.30 ③ 같은 차의 시트 상태를 바꾸면 자세·회전 유지", !!seat30 && activePose30() === "upright" && rotOn30() &&
          url30().includes("seat=row4-up") && url30().includes("pose=upright") && url30().includes("rot=1"),
          url30() + " / " + activePose30());
        check("v3.30 ③ 시트 상태를 바꿔도 위에서 보기 탭 유지", view30() === "top", view30());

        /* ④ 직접 입력 차종을 적용해도 자세·회전 초기화 */
        click30($30("ctrl-car"));
        click30($30("mode-custom"));
        $30("custom-w").value = "100"; $30("custom-d").value = "90"; $30("custom-h").value = "70";
        click30($30("apply-custom"));
        check("v3.30 ④ 직접 입력 차종 적용 시 자세 자동·회전 해제", activePose30() === "auto" && rotOn30() === false &&
          !url30().includes("pose=") && !url30().includes("rot=") && /직접 입력/.test($30("ctrl-car-value").textContent),
          url30() + " / " + activePose30() + " / " + $30("ctrl-car-value").textContent);
        w30.close();
      })();

      await gcTick();
      /* ---------- v3.31 — 다중 추가 짐(−/+ 수량·최대 4개·2단 적재 도면) ---------- */
      await (async () => {
        const dm31 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("폭스5"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w31 = dm31.window, d31 = w31.document;
        const put31 = (src) => { const el = d31.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d31.body.appendChild(el); };
        put31("data.js"); put31("app.js");
        d31.dispatchEvent(new w31.Event("DOMContentLoaded", { bubbles: true }));
        const $31 = (id) => d31.getElementById(id);
        const qsa31 = (sel, root = d31) => Array.from(root.querySelectorAll(sel));
        const click31 = (el) => el && el.dispatchEvent(new w31.MouseEvent("click", { bubbles: true, cancelable: true }));
        const url31 = () => decodeURIComponent(w31.location.search || "");
        const hero31 = () => d31.querySelector('.stroller[data-id="bugaboo-fox5"]') || d31.querySelector(".stroller--hero");
        const plus31 = (id) => qsa31('#cargo-chips [data-cargo-step="1"]').find((b) => b.dataset.cargoId === id);
        const minus31 = (id) => qsa31('#cargo-chips [data-cargo-step="-1"]').find((b) => b.dataset.cargoId === id);
        const qty31 = (id) => (d31.querySelector('#cargo-chips [data-cargo-qty="' + id + '"]') || {}).textContent;
        const total31 = () => $31("cargo-total").textContent;
        const activePose31 = () => { const b = d31.querySelector(".stroller .posechip.is-active[data-pose]"); return b && b.getAttribute("data-pose"); };

        check("v3.31 기준: 스포티지+폭스5 1종", !!hero31() && hero31().dataset.id === "bugaboo-fox5");
        check("v3.31 추가 짐 시트에 총 수량·전체 초기화 버튼", !!$31("cargo-total") && total31() === "1/4개 선택됨" &&
          !!$31("cargo-reset") && $31("cargo-reset").textContent.trim() === "유모차만(초기화)", total31());
        check("v3.31 프리셋 5종 스테퍼(−/수량/+) + 유모차만 한 줄", qsa31("#cargo-chips .cargo-row").length === 6 &&
          qsa31("#cargo-chips .cargo-step").length === 5 && qsa31("#cargo-chips [data-cargo-step]").length === 10 &&
          qty31("carry20") === "1" && qty31("diaper-bag") === "0");
        check("v3.31 선택 안 된 칩은 − 비활성·+ 활성", minus31("diaper-bag").disabled === true &&
          minus31("carry20").disabled === false && plus31("carry20").disabled === false);
        check("v3.31 스테퍼는 시트 안·aria-label·문자 −/+ ",
          qsa31("#cargo-chips [data-cargo-step]").every((b) => !!b.closest("#sheet-cargo") && /수량/.test(b.getAttribute("aria-label") || "")) &&
          plus31("carry20").textContent === "+" && minus31("carry20").textContent === "−");

        /* 스테퍼로 추가 짐을 바꿔도 v3.30 자세·회전 자동 초기화 */
        click31(d31.querySelector('.stroller [data-pose="upright"]'));
        check("v3.31 기준: 유모차 세우기 선택", activePose31() === "upright", activePose31());
        click31($31("ctrl-cargo"));
        check("v3.31 추가 짐 버튼 → 시트 열림", $31("sheet-cargo").hidden === false);
        click31(plus31("carry20"));
        check("v3.31 + 로 20인치 2개 → 총 2/4개·시트 유지", total31() === "2/4개 선택됨" && qty31("carry20") === "2" &&
          $31("sheet-cargo").hidden === false && $31("ctrl-cargo-value").textContent === "20인치 기내 ×2",
          total31() + " / " + $31("ctrl-cargo-value").textContent);
        check("v3.31 + 로 수량 변경 시에도 자세 자동 초기화(v3.30 규칙)", activePose31() === "auto" &&
          /추가 짐을 바꿔 자세를 자동\(최적\)으로 되돌렸어요/.test($31("toast").textContent),
          activePose31() + " / " + $31("toast").textContent);
        check("v3.31 URL 다중 cargos=carry20:2", url31().includes("cargos=carry20:2") && !/(^|&)cargo=carry20/.test(url31()), url31());

        click31(plus31("diaper-bag"));
        check("v3.31 + 기저귀 가방 → 총 3/4개·URL cargos", total31() === "3/4개 선택됨" && qty31("diaper-bag") === "1" &&
          url31().includes("cargos=carry20:2,diaper-bag:1"), total31() + " / " + url31());
        check("v3.31 상단 컨트롤 바 1줄 축약", $31("ctrl-cargo-value").textContent === "총 3개 (20인치 기내 외)",
          $31("ctrl-cargo-value").textContent);
        const card31 = hero31();
        const badge31 = card31 && card31.querySelector(".cbadge");
        check("v3.31 다중 배지: 요약 + 2단 적재 포함", !!badge31 && badge31.classList.contains("cbadge--fit") &&
          badge31.getAttribute("data-cargo-id") === "multi" && /20인치 기내.*×2/.test(badge31.textContent) &&
          /기저귀 가방/.test(badge31.textContent) && /동시 적재 가능/.test(badge31.textContent) &&
          /2단 적재 포함/.test(badge31.textContent), badge31 && badge31.textContent);

        const planC31 = qsa31('.diag-slide[data-slide="top"] [data-el="carrier"]', card31);
        const rearC31 = qsa31('.diag-slide[data-slide="rear"] [data-el="carrier"]', card31);
        check("v3.31 위에서 보기: 다중 짐 3개 data-el=carrier", planC31.length === 3 &&
          planC31.map((e) => e.getAttribute("data-cargo-id")).sort().join(",") === "carry20,carry20,diaper-bag" &&
          planC31.every((e) => e.getAttribute("data-cm-x") !== null && e.getAttribute("data-cm-y") !== null),
          planC31.length + "개");
        check("v3.31 위에서 보기: 2단 짐 data-tier=1 + 2단 뱃지 + 안쪽 테두리", planC31.some((e) => e.getAttribute("data-tier") === "1") &&
          !!card31.querySelector('.diag-slide[data-slide="top"] [data-el="cargo-tier-badge"]') &&
          (card31.querySelector('.diag-slide[data-slide="top"] [data-el="cargo-tier-text"]') || {}).textContent === "2단" &&
          !!card31.querySelector('.diag-slide[data-slide="top"] [data-el="cargo-stack-inner"]'));
        check("v3.31 뒤에서 보기: 다중 짐 3개·2단은 아래 짐 높이에서 시작", rearC31.length === 3 &&
          rearC31.some((e) => e.getAttribute("data-tier") === "1" && Number(e.getAttribute("data-z")) > 0 &&
            Number(e.getAttribute("data-z")) + Number(e.getAttribute("data-h")) <= 78.01),
          rearC31.map((e) => e.getAttribute("data-cargo-id") + ":" + e.getAttribute("data-tier") + ":" + e.getAttribute("data-z")).join(" | "));
        check("v3.31 뒤에서 보기: 안쪽 짐 반투명(0.48) + 점선 외곽",
          qsa31('.diag-slide[data-slide="rear"] [data-el="cargo-behind"]', card31).length === 3 &&
          qsa31('.diag-slide[data-slide="rear"] [data-el="cargo-outline"]', card31).length === 3 &&
          (card31.querySelector('.diag-slide[data-slide="rear"] [data-el="cargo-behind"]') || {}).getAttribute("opacity") === "0.48");
        /* v3.33 — 이 조합은 3개 모두 유모차보다 안쪽(반투명)이라 뒤에서 보기 흰 캡션을 그리지 않는다 */
        check("v3.31 다중 도면: 안쪽 3개는 반투명만 — v3.33 뒤에서 보기 캡션 0(data 속성은 유지)",
          qsa31('.diag-slide[data-slide="rear"] [data-el="cargo-label"]', card31).length === 0 &&
          qsa31('.diag-slide[data-slide="rear"] [data-el="cargo-spec"]', card31).length === 0 &&
          qsa31('.diag-slide[data-slide="rear"] [data-el="cargo-slim-bg"]', card31).length === 0 &&
          rearC31.every((e) => e.getAttribute("data-cargo-name") && e.getAttribute("data-cargo-spec")));

        /* 최대 4개 상한 */
        click31(plus31("carry24"));
        check("v3.31 + 로 4/4개 도달·최대 안내", total31() === "4/4개 선택됨 · 최대 4개" && qty31("carry24") === "1" &&
          url31().includes("cargos=carry20:2,diaper-bag:1,carry24:1"), total31() + " / " + url31());
        check("v3.31 4개 도달 시 모든 + 버튼 비활성(aria-disabled)",
          qsa31('#cargo-chips [data-cargo-step="1"]').every((b) => b.disabled === true && b.getAttribute("aria-disabled") === "true"));
        click31(plus31("carry24"));
        check("v3.31 최대에서 + 눌러도 4개 유지·안내 토스트", total31().startsWith("4/4개 선택됨") &&
          /최대 4개까지/.test($31("toast").textContent), $31("toast").textContent);
        click31(minus31("carry24"));
        check("v3.31 − 로 빼면 3/4개·+ 다시 활성", total31() === "3/4개 선택됨" && qty31("carry24") === "0" &&
          qsa31('#cargo-chips [data-cargo-step="1"]').every((b) => !b.disabled), total31());

        /* 유모차만(초기화) */
        click31($31("cargo-reset"));
        check("v3.31 유모차만(초기화) → 0/4·none 활성·컨트롤 바", total31() === "0/4개 선택됨" &&
          $31("ctrl-cargo-value").textContent === "유모차만" && url31().includes("cargo=none") &&
          !!d31.querySelector('#cargo-chips .cargo-chip.is-active[data-cargo-id="none"]') &&
          qsa31("#cargo-chips .cargo-chip.is-active").length === 1 && $31("cargo-reset").disabled === true,
          total31() + " / " + $31("ctrl-cargo-value").textContent + " / " + url31());
        check("v3.31 유모차만이면 배지·도면 추가 짐 사라짐", qsa31(".cbadge", hero31()).length === 0 &&
          qsa31('[data-el="carrier"]', hero31()).length === 0);

        /* 프리셋 이름을 누르면 그 1개로 바꾸고 시트를 닫는다(기존 동작) */
        click31(qsa31("#cargo-chips .cargo-chip").find((c) => c.dataset.cargoId === "carry28"));
        check("v3.31 프리셋 클릭 → 그 1개로 바꾸고 시트 닫힘", $31("sheet-cargo").hidden === true &&
          total31() === "1/4개 선택됨" && $31("ctrl-cargo-value").textContent === "28인치 대형" &&
          url31().includes("cargo=carry28") && qty31("carry28") === "1",
          $31("ctrl-cargo-value").textContent + " / " + url31());
        click31($31("ctrl-cargo"));
        check("v3.31 시트 다시 열면 28인치 1·나머지 0", qty31("carry28") === "1" && qty31("carry20") === "0" &&
          qty31("diaper-bag") === "0");
        w31.close();

        /* URL cargos= 다중 상태 복원 */
        const dm31b = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("폭스5"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w31b = dm31b.window, d31b = w31b.document;
        const put31b = (src) => { const el = d31b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d31b.body.appendChild(el); };
        put31b("data.js"); put31b("app.js");
        d31b.dispatchEvent(new w31b.Event("DOMContentLoaded", { bubbles: true }));
        const qsa31b = (sel, root = d31b) => Array.from(root.querySelectorAll(sel));
        check("v3.31 URL cargos= 복원: 3/4개·수량·활성 칩 2개", d31b.getElementById("cargo-total").textContent === "3/4개 선택됨" &&
          (d31b.querySelector('#cargo-chips [data-cargo-qty="carry20"]') || {}).textContent === "2" &&
          (d31b.querySelector('#cargo-chips [data-cargo-qty="diaper-bag"]') || {}).textContent === "1" &&
          qsa31b("#cargo-chips .cargo-chip.is-active").map((c) => c.dataset.cargoId).sort().join(",") === "carry20,diaper-bag" &&
          d31b.getElementById("ctrl-cargo-value").textContent === "총 3개 (20인치 기내 외)",
          d31b.getElementById("cargo-total").textContent + " / " + d31b.getElementById("ctrl-cargo-value").textContent);
        const hero31b = d31b.querySelector('.stroller[data-id="bugaboo-fox5"]') || d31b.querySelector(".stroller--hero");
        check("v3.31 URL 복원 화면: 다중 배지 + 도면 3개", !!hero31b && /2단 적재 포함/.test((hero31b.querySelector(".cbadge") || {}).textContent || "") &&
          qsa31b('[data-el="carrier"]', hero31b).length === 6, hero31b && qsa31b('[data-el="carrier"]', hero31b).length + "개");
        w31b.close();
      })();

      await gcTick();
      /* ---------- v3.32 추가 짐 실사 컷아웃 12종 ---------- */
      await (async () => {
        const dm32 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("폭스5"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w32 = dm32.window, d32 = w32.document;
        const put32 = (src) => { const el = d32.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d32.body.appendChild(el); };
        put32("data.js"); put32("app.js");
        d32.dispatchEvent(new w32.Event("DOMContentLoaded", { bubbles: true }));
        const qsa32 = (sel, root = d32) => Array.from(root.querySelectorAll(sel));
        const hero32 = d32.querySelector('.stroller[data-id="bugaboo-fox5"]') || d32.querySelector(".stroller--hero");
        const rearImg32 = qsa32('.diag-slide[data-slide="rear"] [data-el="carrier"]', hero32);
        const planImg32 = qsa32('.diag-slide[data-slide="top"] [data-el="cargo-photo"]', hero32);
        /* v3.54 — 컷아웃 src 에 캐시 버스팅 쿼리(?v=354)가 붙는다. 파일 경로는 쿼리를 떼고 본다 */
        const hrefPath32 = (s) => String(s || "").replace(/\?.*$/, "");
        check("v3.32 화면: 뒤에서 보기 추가 짐 3개 모두 cargo-*.webp 실사 컷(v3.53 회전 컷 포함)",
          rearImg32.length === 3 && rearImg32.every((e) =>
            /^assets\/cargo-(suitcase|bag|wagon)-(front|side|flat|top-standing)\.webp$/.test(hrefPath32(e.getAttribute("href"))) &&
            /^(front|side|flat|topStanding)$/.test(e.getAttribute("data-cut") || "") &&
            (e.getAttribute("data-cut-rot") === "1" ?
              e.getAttribute("preserveAspectRatio") === "xMidYMid meet" && !!e.closest('g[data-el="cargo-rot"]') :
              e.getAttribute("preserveAspectRatio") === "xMidYMax meet")),
          rearImg32.map((e) => e.getAttribute("href")).join(", "));
        check("v3.32/v3.34 화면: 위에서 보기 추가 짐 3개 모두 실사 컷(top/topStanding/flat — v3.53 면 기준) + 점선 박스·2단 뱃지 유지",
          planImg32.length === 3 && planImg32.every((e) =>
            /^assets\/cargo-(suitcase|bag|wagon)-(top|top-standing|flat)\.webp$/.test(hrefPath32(e.getAttribute("href"))) &&
            /^(top|topStanding|flat)$/.test(e.getAttribute("data-cut") || "") &&
            (e.getAttribute("data-cut") === "topStanding") === /top-standing\.webp$/.test(hrefPath32(e.getAttribute("href"))) &&
            e.getAttribute("preserveAspectRatio") === "xMidYMid meet") &&
          qsa32('.diag-slide[data-slide="top"] [data-el="carrier"]', hero32).length === 3 &&
          !!hero32.querySelector('.diag-slide[data-slide="top"] [data-el="cargo-tier-badge"]'),
          planImg32.map((e) => e.getAttribute("href") + ":" + e.getAttribute("data-cut")).join(", "));

        /* svgWithInlineAssets — cargo-*.webp 12종이 모두 data URI 로 인라인 */
        const origFetch32 = w32.fetch;
        w32.fetch = () => Promise.resolve({ ok: true,
          blob: () => Promise.resolve(new w32.Blob([new Uint8Array([82, 73, 70, 70])], { type: "image/webp" })) });
        try {
          const allCuts = [];
          Object.keys(w32.STF.CARGO_CUTOUT).forEach((k) => Object.keys(w32.STF.CARGO_CUTOUT[k]).forEach((v) => allCuts.push(w32.STF.CARGO_CUTOUT[k][v].src)));
          const svg32 = '<svg xmlns="http://www.w3.org/2000/svg">' +
            allCuts.map((s) => '<image href="' + s + '" width="10" height="10"/>').join("") + "</svg>";
          const inl32 = await w32.STF.svgWithInlineAssets(svg32);
          const left32 = (inl32.match(/href="assets\//g) || []).length;
          const data32 = (inl32.match(/href="data:/g) || []).length;
          check("v3.32/v3.34 공유 카드 인라인: cargo-*.webp 13종(12종+세우기 탑뷰) 모두 data URI 로 치환", allCuts.length === 13 && left32 === 0 && data32 === 13,
            "남은 외부 " + left32 + " · data URI " + data32);
        } catch (e) {
          check("v3.32/v3.34 공유 카드 인라인: cargo-*.webp 13종 모두 data URI 로 치환", false, String(e && e.message || e));
        } finally {
          if (origFetch32 === undefined) delete w32.fetch; else w32.fetch = origFetch32;
        }
        w32.close();
      })();

      await gcTick();
      /* ---------- v3.33 도면 캡션 겹침·실사 가림 정리 ---------- */
      await (async () => {
        const dm33 = new JSDOM(html, { url: "https://example.com/?car=sonata&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("드래곤플라이 플러스"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w33 = dm33.window, d33 = w33.document;
        const put33 = (src) => { const el = d33.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d33.body.appendChild(el); };
        put33("data.js"); put33("app.js");
        d33.dispatchEvent(new w33.Event("DOMContentLoaded", { bubbles: true }));
        const qsa33 = (sel, root = d33) => Array.from(root.querySelectorAll(sel));
        const hero33 = d33.querySelector(".stroller--hero") || d33.querySelector(".stroller");
        check("v3.33 실화면: 쏘나타+드래곤플라이+20×2+가방 2단 적재 카드", !!hero33 && hero33.dataset.id === "bugaboo-dragonfly" &&
          !!hero33.querySelector('[data-el="cargo-tier-badge"]'), hero33 && hero33.dataset.id);
        const rear33 = hero33 && hero33.querySelector('.diag-slide[data-slide="rear"]');
        const top33 = hero33 && hero33.querySelector('.diag-slide[data-slide="top"]');
        check("v3.33 실화면 뒤에서 보기: 슬림 pill 2개(가려진 짐 생략)·치수 글자 0·입구 라벨 점선 우측 바깥",
          !!rear33 && qsa33('[data-el="cargo-label"]', rear33).length === 2 && qsa33('[data-el="cargo-label"][data-slim="1"]', rear33).length === 2 &&
          qsa33('[data-el="cargo-spec"]', rear33).length === 0 && qsa33('[data-el="cargo-slim-bg"]', rear33).length === 2 &&
          qsa33('[data-el="carrier"]', rear33).length === 3 && qsa33('[data-el="cargo-behind"]', rear33).length === 0 &&
          (() => { const o = rear33 && rear33.querySelector('[data-el="opening-label"]');
            return !!o && o.getAttribute("text-anchor") === "start" && +o.getAttribute("x") > 225 && /입구 45cm/.test(o.textContent); })(),
          rear33 && qsa33('[data-el="cargo-label"]', rear33).map((e) => e.textContent).join(","));
        check("v3.33 실화면 위에서 보기: 2단 아래 캡션 생략(라벨 2개) · 2단 짐 뱃지+슬림 pill · 치수 캡션 1개",
          !!top33 && qsa33('[data-el="carrier"]', top33).length === 3 && qsa33('[data-el="cargo-label"]', top33).length === 2 &&
          qsa33('[data-el="cargo-label"][data-slim="1"]', top33).length === 1 && qsa33('[data-el="cargo-spec"]', top33).length === 1 &&
          (top33.querySelector('[data-el="cargo-tier-text"]') || {}).textContent === "2단" && qsa33('[data-el="cargo-slim-bg"]', top33).length === 1);
        w33.close();

        const dm33b = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&cargo=wagon&q=" + encodeURIComponent("폭스 5 리뉴"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w33b = dm33b.window, d33b = w33b.document;
        const put33b = (src) => { const el = d33b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d33b.body.appendChild(el); };
        put33b("data.js"); put33b("app.js");
        d33b.dispatchEvent(new w33b.Event("DOMContentLoaded", { bubbles: true }));
        const hero33b = d33b.querySelector(".stroller--hero") || d33b.querySelector(".stroller");
        const rear33b = hero33b && hero33b.querySelector('.diag-slide[data-slide="rear"]');
        const top33b = hero33b && hero33b.querySelector('.diag-slide[data-slide="top"]');
        check("v3.33 실화면 스포티지+폭스5+웨건: 뒤·위 모두 접이식 웨건 슬림 pill 1줄(치수 글자 없음)",
          !!hero33b && (rear33b.querySelector('[data-el="cargo-label"]') || {}).textContent === "접이식 웨건" &&
          rear33b.querySelector('[data-el="cargo-label"]').getAttribute("data-slim") === "1" &&
          !rear33b.querySelector('[data-el="cargo-spec"]') && !!rear33b.querySelector('[data-el="cargo-slim-bg"]') &&
          (top33b.querySelector('[data-el="cargo-label"]') || {}).textContent === "접이식 웨건" &&
          top33b.querySelector('[data-el="cargo-label"]').getAttribute("data-slim") === "1" &&
          !top33b.querySelector('[data-el="cargo-spec"]') && !!top33b.querySelector('[data-el="cargo-slim-bg"]'));
        w33b.close();
      })();

      await gcTick();
      /* ---------- v3.34 캐리어 세우기 탑뷰 컷(topStanding) ---------- */
      await (async () => {
        /* ① 레이 + 드래곤플라이 + 20인치 세워짐(40×23×55) → topStanding */
        const dm34 = new JSDOM(html, { url: "https://example.com/?car=ray&cargo=carry20&q=" + encodeURIComponent("드래곤플라이"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w34 = dm34.window, d34 = w34.document;
        const put34 = (src) => { const el = d34.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d34.body.appendChild(el); };
        put34("data.js"); put34("app.js");
        d34.dispatchEvent(new w34.Event("DOMContentLoaded", { bubbles: true }));
        const qsa34 = (sel, root = d34) => Array.from(root.querySelectorAll(sel));
        const hero34 = d34.querySelector(".stroller--hero") || d34.querySelector(".stroller");
        const top34 = hero34 && hero34.querySelector('.diag-slide[data-slide="top"]');
        const img34 = top34 && top34.querySelector('[data-el="cargo-photo"]');
        check("v3.34 실화면 레이+드래곤플라이+20인치: 위에서 보기 cargo-suitcase-top-standing 실사 컷(topStanding)",
          !!hero34 && hero34.dataset.id === "bugaboo-dragonfly" && !!img34 &&
          img34.getAttribute("href") === "assets/cargo-suitcase-top-standing.webp" && img34.getAttribute("data-cut") === "topStanding" &&
          img34.getAttribute("preserveAspectRatio") === "xMidYMid meet" &&
          qsa34('[data-el="cargo-photo-wrap"][data-cut="topStanding"][data-cargo-kind="suitcase"][data-rot90="0"]', top34).length === 1 &&
          qsa34('[data-el="carrier"]', top34).length === 1 && qsa34('[data-el="cargo-photo"]', top34).length === 1,
          img34 && (img34.getAttribute("href") + " / " + img34.getAttribute("data-cut")));
        w34.close();

        /* ② v3.36 레이 + 드래곤플라이 + 20인치×2 + 기저귀 가방 → 가방 위 2단 금지(1개만·2단 0) + 단일 검색 베스트 매치 숨김 */
        const dm34b = new JSDOM(html, { url: "https://example.com/?car=ray&cargos=carry20:2,diaper-bag:1&q=" + encodeURIComponent("드래곤플라이"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w34b = dm34b.window, d34b = w34b.document;
        const put34b = (src) => { const el = d34b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d34b.body.appendChild(el); };
        put34b("data.js"); put34b("app.js");
        d34b.dispatchEvent(new w34b.Event("DOMContentLoaded", { bubbles: true }));
        const qsa34b = (sel, root = d34b) => Array.from(root.querySelectorAll(sel));
        const hero34b = d34b.querySelector(".stroller--hero") || d34b.querySelector(".stroller");
        const top34b = hero34b && hero34b.querySelector('.diag-slide[data-slide="top"]');
        const imgs34b = qsa34b('[data-el="cargo-photo"]', top34b);
        check("v3.36 실화면 레이+드래곤플라이+20×2+가방: 가방 위 2단 금지 — 1개(topStanding)·2단 뱃지 0",
          imgs34b.length === 1 &&
          imgs34b[0].getAttribute("data-cut") === "topStanding" && imgs34b[0].getAttribute("href") === "assets/cargo-suitcase-top-standing.webp" &&
          qsa34b('[data-el="carrier"]', top34b).length === 1 &&
          !top34b.querySelector('[data-el="cargo-tier-badge"]') &&
          !imgs34b.some((e) => /cargo-bag/.test(e.getAttribute("href") || "")),
          imgs34b.map((e) => e.getAttribute("href") + ":" + e.getAttribute("data-cut")).join(","));
        check("v3.36 실화면 단일 검색: 베스트 매치 배지 줄은 숨기고 비교 버튼은 배지 영역에 남긴다",
          d34b.querySelectorAll(".stroller").length === 1 && !!hero34b && hero34b.classList.contains("stroller--hero") &&
          !hero34b.querySelector(".flag") && !/베스트 매치/.test(hero34b.textContent) &&
          !!hero34b.querySelector(".stroller__badges .cmp-btn"),
          hero34b && [hero34b.querySelectorAll(".stroller").length, !!hero34b.querySelector(".flag")]);
        w34b.close();

        /* ②-b v3.36 하드 캐리어 위 2단은 유지 — 레이 + 리베르 + 20인치×2 */
        const dm36s = new JSDOM(html, { url: "https://example.com/?car=ray&cargos=carry20:2&q=" + encodeURIComponent("리베르"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w36s = dm36s.window, d36s = w36s.document;
        const put36s = (src) => { const el = d36s.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d36s.body.appendChild(el); };
        put36s("data.js"); put36s("app.js");
        d36s.dispatchEvent(new w36s.Event("DOMContentLoaded", { bubbles: true }));
        const hero36s = d36s.querySelector(".stroller--hero") || d36s.querySelector(".stroller");
        const top36s = hero36s && hero36s.querySelector('.diag-slide[data-slide="top"]');
        const imgs36s = Array.from(top36s ? top36s.querySelectorAll('[data-el="cargo-photo"]') : []);
        /* v3.53 — 세운 캐리어(55×23 바닥)는 위에서 보면 긴 옆면만 보이므로 flat 이 맞다 */
        check("v3.36 실화면 하드 캐리어 위 2단 허용: 레이+리베르+20×2 → 컷 2개·2단 뱃지",
          !!hero36s && hero36s.dataset.id === "cybex-libelle" && imgs36s.length === 2 &&
          imgs36s.every((e) => /^(flat|top|topStanding)$/.test(e.getAttribute("data-cut") || "")) &&
          !!top36s.querySelector('[data-el="cargo-tier-badge"]'),
          imgs36s.map((e) => e.getAttribute("data-cut")).join(","));
        w36s.close();

        /* ③ 스포티지+폭스5+20인치 눕힘(55×40×23) → 기존 top 유지 */
        const dm34c = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&cargo=carry20&q=" + encodeURIComponent("폭스5"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w34c = dm34c.window, d34c = w34c.document;
        const put34c = (src) => { const el = d34c.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d34c.body.appendChild(el); };
        put34c("data.js"); put34c("app.js");
        d34c.dispatchEvent(new w34c.Event("DOMContentLoaded", { bubbles: true }));
        const qsa34c = (sel, root = d34c) => Array.from(root.querySelectorAll(sel));
        const hero34c = d34c.querySelector(".stroller--hero") || d34c.querySelector(".stroller");
        const top34c = hero34c && hero34c.querySelector('.diag-slide[data-slide="top"]');
        const img34c = top34c && top34c.querySelector('[data-el="cargo-photo"]');
        check("v3.54 실화면 스포티지+폭스5+20인치(눕힘): 위에서 보기 새 가로 컷 cargo-suitcase-top(회전 없음)",
          !!hero34c && img34c && img34c.getAttribute("href").replace(/\?.*$/, "") === "assets/cargo-suitcase-top.webp" &&
          img34c.getAttribute("data-cut") === "top" &&
          qsa34c('[data-el="cargo-photo-wrap"][data-rot90="0"]', top34c).length === 1 &&
          qsa34c('[data-el="cargo-photo-wrap"][data-rot90="1"]', top34c).length === 0 &&
          !top34c.innerHTML.includes("top-standing"),
          img34c && (img34c.getAttribute("href") + " / " + img34c.getAttribute("data-cut")));
        w34c.close();
      })();

      await gcTick();
      /* ---------- v3.36 기저귀 가방 위 2단 금지 · UI 3가지 다이어트 ---------- */
      await (async () => {
        /* ① 검색 2종 — 베스트 매치 배지 줄 유지 · 광고 고지·개구부 안내 슬림 */
        const dm36 = new JSDOM(html, { url: "https://example.com/?car=sonata&q=" + encodeURIComponent("요요"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w36 = dm36.window, d36 = w36.document;
        const put36 = (src) => { const el = d36.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d36.body.appendChild(el); };
        put36("data.js"); put36("app.js");
        d36.dispatchEvent(new w36.Event("DOMContentLoaded", { bubbles: true }));
        const qsa36 = (sel, root = d36) => Array.from(root.querySelectorAll(sel));
        const cards36 = qsa36(".stroller");
        const hero36 = d36.querySelector(".stroller--hero");
        check("v3.36 ③ 검색 2종일 때는 첫 카드에 베스트 매치 배지 줄 표시",
          cards36.length === 2 && !!hero36 && !!hero36.querySelector(".flag") &&
          /베스트 매치/.test((hero36.querySelector(".flag__text") || {}).textContent || "") &&
          !!hero36.querySelector(".flag .cmp-btn"),
          cards36.length + " / " + (hero36 && hero36.querySelector(".flag__text") && hero36.querySelector(".flag__text").textContent));

        const disc36 = d36.getElementById("disclosure");
        check("v3.36 ① 광고 고지: 테두리/배경 박스 없이 [광고] 작은 회색 텍스트 마크업",
          !!disc36 && disc36.tagName === "P" && disc36.classList.contains("disclosure") &&
          /^\s*\[광고\]\s/.test(disc36.textContent) &&
          disc36.textContent.includes("쿠팡 파트너스 활동으로 일정액의 수수료를 제공받을 수 있습니다.") &&
          disc36.children.length === 1 && !disc36.querySelector("p") &&
          !!disc36.closest("#results") && disc36.nextElementSibling && /promo-card/.test(disc36.nextElementSibling.className) &&
          disc36.nextElementSibling.nextElementSibling && /herofit/.test(disc36.nextElementSibling.nextElementSibling.className),
          disc36 && disc36.textContent.replace(/\s+/g, " ").trim());

        const note36 = d36.querySelector(".openingnote");
        check("v3.36 ② 개구부 안내 1줄 축약 문구(45cm · 넣을 때 문 턱 걸림 주의)",
          !!note36 && /^⚠?\s*개구부 45cm · 넣을 때 문 턱 걸림 주의$/.test(note36.textContent.replace(/\s+/g, " ").trim()) &&
          !/본체가 들어가도/.test(note36.textContent) && note36.children.length === 1 && !note36.querySelector("br"),
          note36 && note36.textContent.replace(/\s+/g, " ").trim());

        const css36 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
        const dblock36 = (css36.match(/\.disclosure\s*\{[^}]*\}/) || [""])[0];
        check("v3.36 ① 광고 고지 CSS: 테두리·배경 없음·11px·납작한 줄간격",
          !!dblock36 && !/border/.test(dblock36) && !/background/.test(dblock36) &&
          /font-size:\s*11px/.test(dblock36) && /line-height:\s*1\.35/.test(dblock36) &&
          !/\.disclosure p\s*\{/.test(css36), dblock36);
        const oblock36 = (css36.match(/\.openingnote\s*\{[^}]*\}/) || [""])[0];
        check("v3.36 ② 개구부 안내 CSS: 한 줄 가운데 정렬·납작한 줄간격",
          !!oblock36 && /align-items:\s*center/.test(oblock36) && /line-height:\s*1\.35/.test(oblock36), oblock36);
        w36.close();

        /* ② 필터+검색으로 1종만 남았을 때 — 베스트 매치 줄 숨김, 비교 버튼은 배지 영역에 유지 */
        const dm36b = new JSDOM(html, { url: "https://example.com/?car=sonata&q=" + encodeURIComponent("요요") + "&type=" + encodeURIComponent("휴대용") + "&weight=9&price=1000000",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w36b = dm36b.window, d36b = w36b.document;
        const put36b = (src) => { const el = d36b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d36b.body.appendChild(el); };
        put36b("data.js"); put36b("app.js");
        d36b.dispatchEvent(new w36b.Event("DOMContentLoaded", { bubbles: true }));
        const cards36b = Array.from(d36b.querySelectorAll(".stroller"));
        const hero36b = d36b.querySelector(".stroller--hero");
        check("v3.36 ③ 검색·필터 1종일 때 베스트 매치 배지 줄 숨김(큰 도면·비교 버튼은 유지)",
          cards36b.length === 1 && cards36b[0].dataset.id === "stokke-yoyo3" && !!hero36b &&
          hero36b.classList.contains("stroller--hero") && !hero36b.querySelector(".flag") &&
          !/베스트 매치/.test(hero36b.textContent) &&
          !!hero36b.querySelector(".stroller__badges .cmp-btn") &&
          !hero36b.querySelector(".diag-panel--compact"),
          cards36b.length + " / flag=" + !!(hero36b && hero36b.querySelector(".flag")) + " / cmp=" + !!(hero36b && hero36b.querySelector(".cmp-btn")));
        w36b.close();
      })();

      await gcTick();
      /* ---------- v3.40 추가 짐 바텀시트 문구 다이어트 · 절충형 새 정면 컷 ---------- */
      await (async () => {
        const dm40 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("익싸 스위브") + "&pose=upright",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w40 = dm40.window, d40 = w40.document;
        const put40 = (src) => { const el = d40.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d40.body.appendChild(el); };
        put40("data.js"); put40("app.js");
        d40.dispatchEvent(new w40.Event("DOMContentLoaded", { bubbles: true }));
        const $40 = (id) => d40.getElementById(id);
        const qsa40 = (sel, root = d40) => Array.from(root.querySelectorAll(sel));
        const click40 = (el) => el && el.dispatchEvent(new w40.MouseEvent("click", { bubbles: true, cancelable: true }));
        const sheet40 = $40("sheet-cargo"), chips40 = $40("cargo-chips");
        check("v3.40 #sheet-cargo 2줄 안내문 삭제(hint 없음)", !!sheet40 && !sheet40.querySelector("p.hint") &&
          !/유모차와 함께 실을 짐을/.test(d40.body.textContent) && !/2단 적층까지 같이 판정/.test(d40.body.textContent),
          sheet40 && sheet40.textContent.replace(/\s+/g, " ").trim().slice(0, 100));
        check("v3.40 중복 라벨 #cargo-label 삭제 · #cargo-chips aria-labelledby=cargo-title",
          $40("cargo-label") === null && !sheet40.querySelector(".cargopick__label") &&
          !!chips40 && chips40.getAttribute("aria-labelledby") === "cargo-title" &&
          !!$40("cargo-title") && $40("cargo-title").textContent.trim() === "추가 짐",
          chips40 && chips40.getAttribute("aria-labelledby"));
        const css40 = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
        check("v3.40 삭제한 라벨 CSS(.cargopick__label)도 제거", !/cargopick__label/.test(css40));
        click40($40("ctrl-cargo"));
        check("v3.40 추가 짐 버튼 → 시트 열림 · 칩 6개·총 수량 그대로", $40("sheet-cargo").hidden === false &&
          qsa40("#cargo-chips .cargo-chip").length === 6 && !!$40("cargo-total") &&
          $40("cargo-total").textContent.trim() === "1/4개 선택됨",
          $40("cargo-total") && $40("cargo-total").textContent.trim());
        const hero40 = d40.querySelector(".stroller--hero");
        const img40 = hero40 && hero40.querySelector('[data-el="stroller-photo"]');
        check("v3.40 스포티지+익싸 스위브 세우기 — 새 절충형 정면 컷(ratio 0.736)",
          !!hero40 && hero40.dataset.id === "nuna-ixxa-swiv" && !!img40 &&
          /assets\/stroller-mid-front\.webp$/.test(img40.getAttribute("href") || "") &&
          img40.getAttribute("data-cutout") === "front" && img40.getAttribute("data-type") === "mid",
          img40 && (img40.getAttribute("href") + " / " + img40.getAttribute("data-cutout")));
        w40.close();
      })();

      await gcTick();
      /* ---------- v3.41 유모차 박스 시각화 · 배지 정리 · 도면 위아래 여백 ---------- */
      await (async () => {
        const dm41 = new JSDOM(html, { url: "https://example.com/?car=kia-sportage-sl&q=" + encodeURIComponent("뉴퀴드2"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w41 = dm41.window, d41 = w41.document;
        const put41 = (src) => { const el = d41.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d41.body.appendChild(el); };
        put41("data.js"); put41("app.js");
        d41.dispatchEvent(new w41.Event("DOMContentLoaded", { bubbles: true }));
        const hero41 = d41.querySelector(".stroller--hero");
        const right41 = hero41 ? Array.from(hero41.querySelector(".stroller__badges").children).map((e) => e.className) : [];
        check("v3.41 ① 화면: 스포티지 R+뉴퀴드2 히어로 — 오른쪽 열은 판정 배지 + 비교 버튼 2개만",
          !!hero41 && hero41.dataset.id === "inglesina-quid2" && right41.length === 2 &&
          /^verdict /.test(right41[0]) && /^cmp-btn/.test(right41[1]) &&
          !/pill|기내 반입|국내 단종/.test(hero41.querySelector(".stroller__badges").textContent),
          right41.join(" | "));
        const tags41 = hero41 && hero41.querySelector(".stroller__ident .stroller__tags");
        check("v3.41 ① 화면: 기내 반입·국내 단종은 왼쪽 메타(제목 아래)로 이동",
          !!tags41 && Array.from(tags41.children).map((e) => e.textContent.trim()).join(",") === "기내 반입,국내 단종" &&
          !!tags41.previousElementSibling && tags41.previousElementSibling.tagName === "H3",
          tags41 && tags41.textContent);
        const rimg41 = hero41 && hero41.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const rbox41 = hero41 && hero41.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
        check("v3.41 ① 화면: 뒤에서 보기 눕히기는 가운데 정렬(xMidYMid meet) · 1.15배 보정 · 초록 7% 채움",
          !!rimg41 && rimg41.getAttribute("preserveAspectRatio") === "xMidYMid meet" &&
          rimg41.getAttribute("data-stance") === "flat" && rimg41.getAttribute("data-fit-sx") === "1" &&
          rimg41.getAttribute("data-fit-sy") === "1.15" && /scale\(1 1\.15\)/.test(rimg41.getAttribute("transform") || "") &&
          !!rbox41 && rbox41.getAttribute("fill") === "rgba(4,120,87,.07)",
          rimg41 && [rimg41.getAttribute("preserveAspectRatio"), rimg41.getAttribute("data-fit-sx"), rimg41.getAttribute("data-fit-sy"), rbox41 && rbox41.getAttribute("fill")].join(" / "));
        const rsvg41 = hero41 && hero41.querySelector('.diag-slide[data-slide="rear"] svg.diag--rear');
        const vb41 = rsvg41 ? (rsvg41.getAttribute("viewBox") || "").split(" ").map(Number) : [];
        check("v3.42 ① 화면: 뒤에서 보기 viewBox 높이 317.55(v3.41 299.55 · v3.40 379.26) — 위아래 여백 균형 복원",
          vb41.length === 4 && Math.abs(vb41[3] - 317.55) < 0.8, vb41.join(" "));
        const bimg41 = rsvg41 && rsvg41.querySelector('[data-el="body-photo"]');
        const topGap41 = bimg41 ? parseFloat(bimg41.getAttribute("y")) : NaN;
        const maxTy41 = rsvg41 ? Array.from(rsvg41.querySelectorAll("text")).reduce((m, t) => Math.max(m, parseFloat(t.getAttribute("y")) || 0), 0) : NaN;
        const below41 = rsvg41 ? vb41[3] - maxTy41 : NaN;
        check("v3.42 ① 화면: 스포티지 R+뉴퀴드2 — 열린 테일게이트 위 16.02px · 모델명 아래 17px",
          Math.abs(topGap41 - 16.02) < 0.06 && Math.abs(below41 - 17) < 0.06, topGap41 + " / " + below41);
        const pimg41 = hero41 && hero41.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
        check("v3.41 ① 화면: 위에서 보기 눕히기 침 — 가운데 정렬 + 1.08배 미세 보정(≤1.15)",
          !!pimg41 && pimg41.getAttribute("preserveAspectRatio") === "xMidYMid meet" &&
          /transform="translate\([\d.]+ [\d.]+\) scale\(1\.0[89] 1\)/.test(pimg41.outerHTML),
          pimg41 && pimg41.outerHTML.slice(0, 220));
        /* 시트 높이 동기화(syncPanelHeight)는 그대로 동작 */
        const panel41 = hero41 && hero41.querySelector(".diag-panel");
        const slides41 = panel41.querySelector(".diag-slides");
        const rect41 = (h) => ({ height: h, width: 300, top: 0, left: 0, right: 300, bottom: h, x: 0, y: 0 });
        const innerRear41 = panel41.querySelector('.diag-slide[data-slide="rear"]').firstElementChild;
        const innerTop41 = panel41.querySelector('.diag-slide[data-slide="top"]').firstElementChild;
        innerRear41.getBoundingClientRect = () => rect41(306);
        innerTop41.getBoundingClientRect = () => rect41(250);
        w41.STF.syncPanelHeight(panel41);
        check("v3.41 ① 화면: syncPanelHeight 정상 동작(두 도면 중 큰 값 306px)", slides41.style.height === "306px", slides41.style.height);
        w41.close();

        /* ② 스포티지 NQ5 + 요요3 세우기 — 바닥 밀착 유지 + 1.14배 보정 */
        const dm41b = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("요요3") + "&pose=upright",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w41b = dm41b.window, d41b = w41b.document;
        const put41b = (src) => { const el = d41b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d41b.body.appendChild(el); };
        put41b("data.js"); put41b("app.js");
        d41b.dispatchEvent(new w41b.Event("DOMContentLoaded", { bubbles: true }));
        const hero41b = d41b.querySelector(".stroller--hero");
        const rimg41b = hero41b && hero41b.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        check("v3.41 ② 화면: 스포티지 NQ5+요요3 세우기 — xMidYMax meet 유지 · 가로 1.14배 미세 보정",
          !!hero41b && hero41b.dataset.id === "stokke-yoyo3" && !!rimg41b &&
          rimg41b.getAttribute("preserveAspectRatio") === "xMidYMax meet" &&
          rimg41b.getAttribute("data-stance") === "upright" &&
          rimg41b.getAttribute("data-fit-sx") === "1.14" && rimg41b.getAttribute("data-fit-sy") === "1" &&
          /scale\(1\.14 1\)/.test(rimg41b.getAttribute("transform") || ""),
          rimg41b && [rimg41b.getAttribute("preserveAspectRatio"), rimg41b.getAttribute("data-fit-sx"), rimg41b.getAttribute("data-fit-sy")].join(" / "));
        const rsvg41b = hero41b && hero41b.querySelector('.diag-slide[data-slide="rear"] svg.diag--rear');
        const vb41b = rsvg41b ? (rsvg41b.getAttribute("viewBox") || "").split(" ").map(Number) : [];
        check("v3.42 ② 화면: 뒤에서 보기 viewBox 높이 354.77(v3.41 336.77 · v3.40 379.26)",
          vb41b.length === 4 && Math.abs(vb41b[3] - 354.77) < 0.6, vb41b.join(" "));
        const bimg41b = rsvg41b && rsvg41b.querySelector('[data-el="body-photo"]');
        const topGap41b = bimg41b ? parseFloat(bimg41b.getAttribute("y")) : NaN;
        const maxTy41b = rsvg41b ? Array.from(rsvg41b.querySelectorAll("text")).reduce((m, t) => Math.max(m, parseFloat(t.getAttribute("y")) || 0), 0) : NaN;
        const below41b = rsvg41b ? vb41b[3] - maxTy41b : NaN;
        check("v3.42 ② 화면: 스포티지 NQ5+요요3 세우기 — 위 16.02px · 모델명 아래 17px",
          Math.abs(topGap41b - 16.02) < 0.06 && Math.abs(below41b - 17) < 0.06, topGap41b + " / " + below41b);
        const right41b = hero41b ? Array.from(hero41b.querySelector(".stroller__badges").children).map((e) => e.className) : [];
        check("v3.41 ② 화면: 오른쪽 열은 여유 적재 + 비교 버튼 2개만(기내 반입은 왼쪽 태그)",
          right41b.length === 2 && /^verdict /.test(right41b[0]) && /^cmp-btn/.test(right41b[1]) &&
          !!hero41b.querySelector(".stroller__tags .pill--cabin"),
          right41b.join(" | "));
        w41b.close();

        const css41d = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
        check("v3.41·42 CSS: 도면 패널 상하 패딩 10px 11px 10px 로 균형 복원 · .stroller__tags 스타일 정의",
          /\.diag-panel\s*\{[^}]*padding:\s*10px 11px 10px/.test(css41d) && !/\.diag-panel\s*\{[^}]*padding:\s*8px 11px 8px/.test(css41d) &&
          /\.stroller__tags\s*\{[^}]*display:\s*flex/.test(css41d));
        check("v3.42 CSS: head 5px · posepick 2px 2px 5px · diag-foot 3px · dchiprow--sum 5px/6px · 넓은 화면 패널 12px 14px 12px",
          /\.diag-panel__head\s*\{[^}]*padding:\s*0 2px 5px/.test(css41d) &&
          /\.posepick\s*\{[^}]*margin:\s*2px 2px 5px/.test(css41d) &&
          /\.diag-foot\s*\{[^}]*margin-top:\s*3px/.test(css41d) &&
          /\.dchiprow--sum\s*\{[^}]*margin-top:\s*5px[^}]*padding-top:\s*6px/.test(css41d) &&
          /\.diag-panel\s*\{\s*padding:\s*12px 14px 12px;\s*\}/.test(css41d));
        /* v3.42: 두 도면의 높이가 바뀐 뒤에도 syncPanelHeight 는 둘 중 큰 값으로 동기화 */
        innerRear41.getBoundingClientRect = () => rect41(325);
        innerTop41.getBoundingClientRect = () => rect41(268);
        w41.STF.syncPanelHeight(panel41);
        check("v3.42 ① 화면: syncPanelHeight 정상 동작(두 도면 중 큰 값 325px)", slides41.style.height === "325px", slides41.style.height);
      })();

      await gcTick();
      /* ---------- v3.43 트라이크 7종 · 트라이크 필터 · trike 컷아웃 ---------- */
      await (async () => {
        const dm43 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w43 = dm43.window, d43 = w43.document;
        const put43 = (src) => { const el = d43.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d43.body.appendChild(el); };
        put43("data.js"); put43("app.js");
        d43.dispatchEvent(new w43.Event("DOMContentLoaded", { bubbles: true }));
        const q43 = (sel, root = d43) => Array.from(root.querySelectorAll(sel));
        const click43 = (el) => el.dispatchEvent(new w43.MouseEvent("click", { bubbles: true, cancelable: true }));
        check("v3.51 화면: 상단 배지 '차 117종 · 유모차 67종'", d43.getElementById("data-badge").textContent === "차 117종 · 유모차 67종",
          d43.getElementById("data-badge").textContent);
        const chips43 = q43("#filter-type .chip");
        check("v3.51 화면: 유형 칩 6개(전체+5)에 '트라이크'·'쌍둥이' + 아이콘", chips43.length === 6 &&
          chips43.map((c) => c.dataset.type).join(",") === "전체,디럭스,절충형,휴대용,트라이크,쌍둥이" &&
          chips43.filter((c) => c.querySelector(".chip__ico svg")).length === 5,
          chips43.map((c) => c.dataset.type).join(","));
        click43(d43.getElementById("ctrl-filter"));
        check("v3.43 화면: 필터 시트 열림", d43.getElementById("sheet-filter").hidden === false);
        const chips43b = q43("#filter-type .chip");
        const trikeChip43 = chips43b.find((c) => c.dataset.type === "트라이크");
        click43(trikeChip43);
        const trikeCards43 = q43(".stroller");
        check("v3.44 화면: '트라이크' 필터 → 10종 카드", trikeCards43.length === 10 &&
          trikeCards43.every((c) => /트라이크/.test(c.querySelector(".stroller__brand").textContent)) &&
          trikeCards43.map((c) => c.dataset.id).sort().join(",") ===
            ["aalborg-alvin-trike", "able-cozy-premium", "able-cozy-shine", "able-travel-camper", "able-yumoca-air", "able-yumoca-plus", "doona-liki-s5", "ryan-zen-trike", "samchully-samtrike-compact", "tavo-traveler-s4"].join(","),
          trikeCards43.map((c) => c.dataset.id).join(","));
        check("v3.44 화면: 필터 시트 하단 '10종 결과 보기'", d43.getElementById("apply-filter").textContent === "10종 결과 보기",
          d43.getElementById("apply-filter").textContent);
        click43(d43.getElementById("apply-filter"));
        const cards43 = q43(".stroller");
        const cutBad43 = [];
        cards43.forEach((c) => {
          const rimg = c.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
          const pimg = c.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
          const pg = c.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
          const box = c.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
          if (!rimg || !pimg || !pg || !box ||
              !/assets\/stroller-trike-(front|side|flat|flat-end|wheel-end(?:-wide)?)\.webp(\?v=\d+)?$/.test(rimg.getAttribute("href") || "") ||
              rimg.getAttribute("data-type") !== "trike" || !/assets\/stroller-trike-/.test(pimg.getAttribute("href") || "") ||
              pg.getAttribute("data-stroller-type") !== "trike") { cutBad43.push(c.dataset.id + ":src"); return; }
          const key43 = rimg.getAttribute("data-cutout");
          const ratio43 = (key43==="wheelEnd" ? w43.STF.STROLLER_WHEEL_END.trike.find(c=>c.src===rimg.getAttribute("href")) : w43.STF.STROLLER_CUTOUT.trike[key43]).ratio;
          const rotR43 = rimg.getAttribute("data-align") === "rot90";
          const drawnLand43 = (ratio43 > 1) !== rotR43;
          const bw43 = parseFloat(box.getAttribute("width")), bh43 = parseFloat(box.getAttribute("height"));
          const bl = bw43 / bh43;
          if (bl < 0.92 || bl > 1.08) {
            if (drawnLand43 !== (bl > 1)) cutBad43.push(c.dataset.id + ":rear-dir:" + key43 + (rotR43 ? "/rot90" : ""));
          }
          const sx43 = parseFloat(rimg.getAttribute("data-fit-sx") || "1"), sy43 = parseFloat(rimg.getAttribute("data-fit-sy") || "1");
          if (sx43 > 1.1501 || sy43 > 1.1501) cutBad43.push(c.dataset.id + ":stretch:" + sx43 + "×" + sy43);
        });
        check("v3.44 화면: 10종 카드 모두 trike 컷아웃·방향 일치·1.15배 이하 보정", cards43.length === 10 && cutBad43.length === 0,
          cutBad43.slice(0, 5).join(", "));
        check("v3.44 화면: 트라이크 10종 카드 쿠팡 버튼 = 파트너스 딥링크", cards43.every((c) => {
          const a = c.querySelector(".btn--coupang");
          return a && /^https:\/\/link\.coupang\.com\/a\//.test(a.getAttribute("href") || "") &&
            a.getAttribute("href") === ((DATA.strollers.find((x) => x.id === c.dataset.id) || {}).coupangUrl || "") + "?subId=trunkfit";
        }), cards43.map((c) => (c.querySelector(".btn--coupang") || {}).getAttribute && c.querySelector(".btn--coupang").getAttribute("href")).join(","));
        const new344 = cards43.filter((c) => ["tavo-traveler-s4", "aalborg-alvin-trike", "able-yumoca-plus"].includes(c.dataset.id));
        check("v3.44 화면: 신규 3종 카드(타보 트래블러 S4 · 올보르 앨빈 트라이크 · 에이블 유모카 플러스) 표시",
          new344.length === 3 && new344.every((c) => {
            const txt = c.textContent;
            const d = DATA.strollers.find((x) => x.id === c.dataset.id);
            return d && txt.includes(d.brand) && txt.includes(d.model) &&
              (c.querySelector(".btn--coupang") || {}).getAttribute("href") === d.coupangUrl + "?subId=trunkfit";
          }), new344.map((c) => c.dataset.id).join(","));
        w43.close();

        /* 두나 리키 S5 두나 포즈 화면 — 세우기(가로 박스라 90° 회전) · 눕히기(flat/side 컷 방향) */
        const mk43 = (pose) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("리키") + "&pose=" + pose,
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          return { w, d };
        };
        const up43 = mk43("upright");
        const heroUp43 = up43.d.querySelector(".stroller--hero");
        const planUp43 = heroUp43 && heroUp43.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
        const pimgUp43 = heroUp43 && heroUp43.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
        const rimgUp43 = heroUp43 && heroUp43.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        check("v3.65 화면: 두나 리키 S5 세우기 — 위에서 보기 끝면(flatEnd) 컷 + 데이터 trike",
          !!heroUp43 && heroUp43.dataset.id === "doona-liki-s5" && !!planUp43 && !!pimgUp43 &&
          planUp43.getAttribute("data-cutout") === "flatEnd" && planUp43.getAttribute("data-stroller-type") === "trike" &&
          /assets\/stroller-trike-flat-end\.webp\?v=365$/.test(pimgUp43.getAttribute("href") || ""),
          heroUp43 && [heroUp43.dataset.id, planUp43 && planUp43.getAttribute("data-cutout"), pimgUp43 && pimgUp43.getAttribute("href")].join(" / "));
        check("v3.65 화면: 두나 리키 S5 세우기 — 위에서 보기 flatEnd(가로 1.359)는 32×23.3 가로 박스에 회전 없이",
          !!planUp43 && (() => {
            const rot = planUp43.getAttribute("data-rot90") === "1";
            const box = heroUp43.querySelector('.diag-slide[data-slide="top"] [data-box="plan-stroller"]');
            if (!box) return false;
            const bw = parseFloat(box.getAttribute("width")), bh = parseFloat(box.getAttribute("height"));
            const ratio = up43.w.STF.STROLLER_CUTOUT.trike.flatEnd.ratio;
            const drawnLand = (ratio > 1) !== rot;
            return Math.abs(bw - bh) < 2 || (drawnLand === (bw > bh) && rot === ((bw > bh) !== (ratio > 1)));
          })(), planUp43 && planUp43.outerHTML.slice(0, 200));
        check("v3.43 화면: 두나 리키 S5 세우기 — 뒤에서 보기 trike 입면 컷(front/side, 회전 없음)",
          !!rimgUp43 && ["front", "side"].includes(rimgUp43.getAttribute("data-cutout")) &&
          rimgUp43.getAttribute("data-type") === "trike" && rimgUp43.getAttribute("data-align") !== "rot90",
          rimgUp43 && (rimgUp43.getAttribute("data-cutout") + "/" + rimgUp43.getAttribute("data-align")));
        up43.w.close();

        const fl43 = mk43("flat");
        const heroFl43 = fl43.d.querySelector(".stroller--hero");
        const rimgFl43 = heroFl43 && heroFl43.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const boxFl43 = heroFl43 && heroFl43.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
        check("v3.43 화면: 두나 리키 S5 눕히기 — 뒤에서 보기 trike 컷이 가로 박스에 맞게 그려짐(찌그러짐 없음)",
          !!heroFl43 && heroFl43.dataset.id === "doona-liki-s5" && !!rimgFl43 && !!boxFl43 &&
          rimgFl43.getAttribute("data-type") === "trike" && (() => {
            const key = rimgFl43.getAttribute("data-cutout");
            const ratio = (key==="wheelEnd" ? fl43.w.STF.STROLLER_WHEEL_END.trike.find(c=>c.src===rimgFl43.getAttribute("href")) : fl43.w.STF.STROLLER_CUTOUT.trike[key]).ratio;
            const rot = rimgFl43.getAttribute("data-align") === "rot90";
            const drawnLand = (ratio > 1) !== rot;
            const bw = parseFloat(boxFl43.getAttribute("width")), bh = parseFloat(boxFl43.getAttribute("height"));
            const bl = bw / bh;
            const sx = parseFloat(rimgFl43.getAttribute("data-fit-sx") || "1"), sy = parseFloat(rimgFl43.getAttribute("data-fit-sy") || "1");
            return sx <= 1.1501 && sy <= 1.1501 && (bl < 0.92 || bl > 1.08 ? drawnLand === (bl > 1) : true);
          })(),
          heroFl43 && [rimgFl43 && rimgFl43.getAttribute("data-cutout"), rimgFl43 && rimgFl43.getAttribute("data-align"),
            boxFl43 && boxFl43.getAttribute("width"), boxFl43 && boxFl43.getAttribute("height")].join(" / "));
        fl43.w.close();

        /* v3.44 타보 트래블러 S4 추천 화면 — 새 트라이크 3종 데이터로 도면·쿠팡 버튼 확인 */
        const dm344 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("트래블러 S4"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w344 = dm344.window, d344 = w344.document;
        const put344 = (src) => { const el = d344.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d344.body.appendChild(el); };
        put344("data.js"); put344("app.js");
        d344.dispatchEvent(new w344.Event("DOMContentLoaded", { bubbles: true }));
        const hero344 = d344.querySelector(".stroller--hero");
        const rearImg344 = hero344 && hero344.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const planImg344 = hero344 && hero344.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
        check("v3.44 화면: '트래블러 S4' 검색 → 타보 트래블러 S4 히어로 + trike 컷아웃 도면",
          !!hero344 && hero344.dataset.id === "tavo-traveler-s4" && !!rearImg344 && !!planImg344 &&
          rearImg344.getAttribute("data-type") === "trike" && /assets\/stroller-trike-/.test(rearImg344.getAttribute("href") || "") &&
          /assets\/stroller-trike-/.test(planImg344.getAttribute("href") || ""),
          hero344 && [hero344.dataset.id, rearImg344 && rearImg344.getAttribute("href")].join(" / "));
        check("v3.44 화면: 타보 트래블러 S4 카드 스펙(40 × 55 × 59cm · 6.5kg) + 파트너스 딥링크",
          !!hero344 && /40\s*×\s*55\s*×\s*59cm/.test(hero344.textContent) &&
          /6\.5kg/.test(hero344.textContent) &&
          (hero344.querySelector(".btn--coupang") || {}).getAttribute("href") === "https://link.coupang.com/a/jzWkJNpzJk?subId=trunkfit",
          hero344 && hero344.textContent.slice(0, 200));
        w344.close();
      })();

      await gcTick();
      /* ---------- v3.45.1 유형 가이드 — 4칸 미니 수치표 · 제목+기간칩+문장 1줄 (+ v3.45 세부 필터 아코디언) ---------- */
      await (async () => {
        const dm45 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w45 = dm45.window, d45 = w45.document;
        const put45 = (src) => { const el = d45.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d45.body.appendChild(el); };
        put45("data.js"); put45("app.js");
        d45.dispatchEvent(new w45.Event("DOMContentLoaded", { bubbles: true }));
        const $45 = (id) => d45.getElementById(id);
        const q45 = (sel, root = d45) => Array.from(root.querySelectorAll(sel));
        const click45 = (el) => el.dispatchEvent(new w45.MouseEvent("click", { bubbles: true, cancelable: true }));

        /* 기대값은 실제 evaluateFit 으로 직접 계산한 값과 대조 (동적 반영) */
        const trunkOf45 = (id) => { const c = DATA.cars.find((x) => x.id === id); return { w: c.w, d: c.d, h: c.h, openingW: c.openingW, openingH: c.openingH }; };
        const expect45 = (trunk, pose) => {
          const out = {};
          ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"].forEach((t) => {
            const list = DATA.strollers.filter((s) => s.type === t);
            out[t] = { total: list.length, fit: list.filter((s) => w45.STF.evaluateFit(trunk, s, { pose: pose || "auto", rotated: false }).status === "fit").length };
          });
          return out;
        };
        const ex45 = expect45(trunkOf45("sportage-nq5"), "auto");
        const TYPES45 = ["디럭스", "절충형", "휴대용", "트라이크", "쌍둥이"];
        const wantHeader45 = "스포티지 NQ5 적재 가능";
        const wantCells45 = TYPES45.map((t) => ({ type: t, text: ex45[t].fit + "/" + ex45[t].total, zero: ex45[t].fit === 0 }));
        const cells45 = () => q45("#type-guide-grid .tgcell");
        const cellTexts45 = (cells) => cells.map((c) => (c.querySelector(".tgcell__num") || {}).textContent).join(",");

        check("v3.51 화면: 전체 선택 → 헤더 1줄 + 5칸 미니 수치표(내 차 기준 동적 계산)",
          $45("type-guide-main").textContent === wantHeader45 && $45("type-guide-main").hidden === false &&
          $45("type-guide-grid").hidden === false && $45("type-guide-type").hidden === true && $45("type-guide-sub").hidden === true &&
          cells45().length === 5 &&
          cells45().every((c, i) => c.dataset.type === wantCells45[i].type &&
            (c.querySelector(".tgcell__label") || {}).textContent === wantCells45[i].type &&
            (c.querySelector(".tgcell__num") || {}).textContent === wantCells45[i].text &&
            c.classList.contains("is-zero") === wantCells45[i].zero),
          cells45().map((c) => c.dataset.type + " " + cellTexts45([c])).join(" | ") + " / " + $45("type-guide-main").textContent);
        check("v3.45.1 화면: 4칸 수치표·헤더에 가운뎃점 나열 없음",
          cells45().every((c) => !/·/.test(c.textContent)) && !/·/.test($45("type-guide-main").textContent));
        check("v3.51 CSS: 5칸 가로 균등 그리드(repeat(5, 1fr)) · 숫자 강조(teal) · 0종 muted",
          /\.typeguide__grid\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*repeat\(5,\s*1fr\)/s.test(cssSrc) &&
          /\.tgcell__num\s*\{[^}]*color:\s*var\(--teal\)/.test(cssSrc) &&
          /\.tgcell\.is-zero\s+\.tgcell__num\s*\{[^}]*color:\s*var\(--muted-2\)/.test(cssSrc) &&
          /\.tgcell\.is-zero\s+\.tgcell__num\s*\{[^}]*font-weight:\s*700/.test(cssSrc));

        click45($45("ctrl-filter"));
        check("v3.45 화면: 필터 시트 열림 · 세부 필터는 기본 접힘",
          $45("sheet-filter").hidden === false && $45("filter-more").open === false);

        click45(q45("#filter-type .chip").find((c) => c.dataset.type === "절충형"));
        check("v3.45.1 화면: '절충형' 선택 → 제목 + 기간 칩 + 문장 1줄",
          $45("type-guide-main").hidden === true && $45("type-guide-grid").hidden === true &&
          $45("type-guide-type").hidden === false &&
          $45("type-guide-title").textContent === "절충형" &&
          $45("type-guide-period").textContent === "신생아~36개월" &&
          $45("type-guide-sentence").textContent === "디럭스보다 가볍고 휴대용보다 안정적이라 첫 유모차로 무난해요." &&
          $45("type-guide-sub").hidden === true,
          [$45("type-guide-title").textContent, $45("type-guide-period").textContent, $45("type-guide-sentence").textContent].join(" / "));
        const wantCount45 = ex45["절충형"].fit + "/" + ex45["절충형"].total + "종 가능";
        check("v3.45.1 화면: '절충형' 오른쪽 `{차량명} N/M종 가능` + 기준 aria-label",
          $45("type-guide-count").hidden === false &&
          $45("type-guide-car").textContent === "스포티지 NQ5" && $45("type-guide-car").hidden === false &&
          $45("type-guide-countnum").textContent === wantCount45 &&
          $45("type-guide-count").getAttribute("aria-label") === "스포티지 NQ5 기준 " + ex45["절충형"].fit + "/" + ex45["절충형"].total + "종 적재 가능" &&
          $45("type-guide-count").getAttribute("title") === $45("type-guide-count").getAttribute("aria-label"),
          [$45("type-guide-car").textContent, $45("type-guide-countnum").textContent, $45("type-guide-count").getAttribute("aria-label")].join(" / "));
        check("v3.45 화면: 하단 버튼 'N종 결과 보기'는 유형 총수와 별개 문구",
          $45("apply-filter").textContent === ex45["절충형"].total + "종 결과 보기" &&
          !/적재 가능/.test($45("apply-filter").textContent), $45("apply-filter").textContent);

        const guides45 = {
          "디럭스": { period: "신생아~12개월", sentence: "주행감과 안정감이 가장 좋지만 크고 무거워요." },
          "휴대용": { period: "6개월~48개월", sentence: "가볍고 작게 접혀 세단·경차나 여행용으로 좋아요." },
          "트라이크": { period: "12개월~5세", sentence: "걷기 시작하는 시기에 가벼운 동네 외출용으로 좋아요." },
          "쌍둥이": { period: "신생아~4세", sentence: "쌍둥이·연년생을 나란히 태우는 가로형이에요." }
        };
        Object.keys(guides45).forEach((t) => {
          click45(q45("#filter-type .chip").find((c) => c.dataset.type === t));
          check("v3.45.1 화면: '" + t + "' 제목 + 기간 칩 + 문장 + 적재 가능 수",
            $45("type-guide-type").hidden === false &&
            $45("type-guide-title").textContent === t &&
            $45("type-guide-period").textContent === guides45[t].period &&
            $45("type-guide-sentence").textContent === guides45[t].sentence &&
            $45("type-guide-countnum").textContent === ex45[t].fit + "/" + ex45[t].total + "종 가능" &&
            $45("type-guide-count").hidden === false,
            [$45("type-guide-title").textContent, $45("type-guide-period").textContent, $45("type-guide-countnum").textContent].join(" / "));
        });
        click45(q45("#filter-type .chip").find((c) => c.dataset.type === "전체"));
        check("v3.51 화면: '전체'로 돌아오면 5칸 미니 수치표 복귀",
          $45("type-guide-main").hidden === false && $45("type-guide-grid").hidden === false &&
          $45("type-guide-type").hidden === true && cells45().length === 5 &&
          $45("type-guide-main").textContent === wantHeader45 &&
          cellTexts45(cells45()) === wantCells45.map((c) => c.text).join(","));

        /* 세부 필터 아코디언 접기/펼치기 */
        const fm45 = $45("filter-more");
        const sum45 = fm45.querySelector("summary");
        click45(sum45);
        check("v3.45 화면: 세부 필터 요약 탭 → 펼침", fm45.open === true);
        click45(sum45);
        check("v3.45 화면: 다시 탭 → 접힘", fm45.open === false);

        /* 적용 중 라벨 · 자동 펼침 */
        click45(q45("#filter-weight .chip").find((c) => c.dataset.weight === "9"));
        check("v3.45 화면: 무게 필터 적용 → 라벨 '세부 필터 · 1개 적용 중' · 메타 숨김 · 강조",
          $45("filter-more-label").textContent === "세부 필터 · 1개 적용 중" && $45("filter-more-meta").hidden === true &&
          fm45.classList.contains("is-on") &&
          /1개 적용 중/.test(sum45.getAttribute("aria-label") || "") && /무게 ~9kg/.test(sum45.getAttribute("aria-label") || ""),
          $45("filter-more-label").textContent + " / " + sum45.getAttribute("aria-label"));
        check("v3.45.1 화면: 세부 필터를 걸어도 유형 가이드 수치표는 그대로",
          $45("type-guide-main").textContent === wantHeader45 && cells45().length === 5 &&
          cellTexts45(cells45()) === wantCells45.map((c) => c.text).join(","),
          cellTexts45(cells45()));
        click45($45("apply-filter"));
        check("v3.45 화면: 결과 보기 → 시트 닫힘", $45("sheet-filter").hidden === true);
        click45($45("ctrl-filter"));
        check("v3.45 화면: 세부 필터 적용 중 시트를 다시 열면 자동 펼침",
          $45("sheet-filter").hidden === false && $45("filter-more").open === true);
        click45(q45("#filter-price .chip").find((c) => c.dataset.price === "1000000"));
        check("v3.45 화면: 2개 적용 중 라벨",
          $45("filter-more-label").textContent === "세부 필터 · 2개 적용 중", $45("filter-more-label").textContent);

        /* 초기화 — 유형 · 세부 필터 · 검색어 모두 비우고 아코디언도 접는다 */
        $45("stroller-search").value = "요요";
        $45("stroller-search").dispatchEvent(new w45.Event("input", { bubbles: true }));
        click45(q45("#filter-type .chip").find((c) => c.dataset.type === "휴대용"));
        click45($45("reset-filter"));
        check("v3.45 화면: 초기화 → 유형 전체 · 세부 필터 해제 · 검색어 비움 · 아코디언 접힘 · 라벨 원복",
          q45("#filter-type .chip.is-active")[0].dataset.type === "전체" &&
          $45("filter-more-label").textContent === "세부 필터" && $45("filter-more-meta").hidden === false &&
          !fm45.classList.contains("is-on") && fm45.open === false &&
          $45("stroller-search").value === "" &&
          (q45("#filter-weight .chip.is-active")[0] || {}).dataset.weight === "" &&
          (q45("#filter-price .chip.is-active")[0] || {}).dataset.price === "" &&
          (q45("#filter-carrier .chip")[0] || { getAttribute: () => "false" }).getAttribute("aria-pressed") === "false",
          [$45("filter-more-label").textContent, fm45.open, $45("stroller-search").value].join(" / "));
        check("v3.51 화면: 초기화 후 유형 가이드는 5칸 미니 수치표",
          $45("type-guide-main").textContent === wantHeader45 && $45("type-guide-grid").hidden === false &&
          $45("type-guide-type").hidden === true && cells45().length === 5);
        /* 시트 높이 축소 구조 — 바로 보이는 필터 행은 유형 1줄뿐, 무게·가격·추가는 접힌 아코디언 안 */
        check("v3.45 화면: 시트에 바로 보이는 필터 행은 유형 1줄뿐 · 무게·가격·추가는 접힌 아코디언 안",
          q45("#filter-step > .filter").length === 1 &&
          !!$45("filter-step").querySelector(".typeguide") &&
          ["filter-weight", "filter-price", "filter-carrier"].every((id) => !!$45(id).closest("#filter-more")) &&
          $45("filter-more").open === false,
          q45("#filter-step > .filter").length + "행");
        check("v3.51 화면: 유형 칩 6개(전체·디럭스·절충형·휴대용·트라이크·쌍둥이) 유지",
          q45("#filter-type .chip").map((c) => c.dataset.type).join(",") === "전체,디럭스,절충형,휴대용,트라이크,쌍둥이");
        w45.close();

        /* 다른 차종(레이) — 헤더·4칸 수치가 그 차의 실제 판정으로 바뀜 */
        const dm45b = new JSDOM(html, { url: "https://example.com/?car=ray",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w45b = dm45b.window, d45b = w45b.document;
        const put45b = (src) => { const el = d45b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d45b.body.appendChild(el); };
        put45b("data.js"); put45b("app.js");
        d45b.dispatchEvent(new w45b.Event("DOMContentLoaded", { bubbles: true }));
        const ex45b = expect45(trunkOf45("ray"), "auto");
        const cellsB45 = Array.from(d45b.querySelectorAll("#type-guide-grid .tgcell"));
        check("v3.51 화면: 차종을 레이로 바꾸면 헤더·5칸 수치도 실제 판정으로 바뀜",
          d45b.getElementById("type-guide-main").textContent === "레이 더뉴레이 적재 가능" &&
          cellsB45.length === 5 &&
          cellsB45.every((c, i) => c.dataset.type === TYPES45[i] &&
            c.querySelector(".tgcell__num").textContent === ex45b[TYPES45[i]].fit + "/" + ex45b[TYPES45[i]].total) &&
          cellsB45.some((c, i) => c.querySelector(".tgcell__num").textContent !== wantCells45[i].text),
          d45b.getElementById("type-guide-main").textContent + " / " + cellsB45.map((c) => c.querySelector(".tgcell__num").textContent).join(","));
        w45b.close();

        /* v3.62 — 자세가 바뀌어도 상단 요약·알약 필터와 같은 자동(최적) 기준으로 5칸 수치 고정 */
        const dm45c = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&pose=upright",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w45c = dm45c.window, d45c = w45c.document;
        const put45c = (src) => { const el = d45c.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d45c.body.appendChild(el); };
        put45c("data.js"); put45c("app.js");
        d45c.dispatchEvent(new w45c.Event("DOMContentLoaded", { bubbles: true }));
        const ex45c = expect45(trunkOf45("sportage-nq5"), "auto");
        const cellsC45 = Array.from(d45c.querySelectorAll("#type-guide-grid .tgcell"));
        check("v3.62 화면: 카드 자세·링크 pose 와 무관하게 유형 가이드 5칸 수치는 자동 기준 고정",
          cellsC45.length === 5 &&
          cellsC45.every((c) => c.querySelector(".tgcell__num").textContent === ex45c[c.dataset.type].fit + "/" + ex45c[c.dataset.type].total),
          cellsC45.map((c) => c.dataset.type + " " + c.querySelector(".tgcell__num").textContent).join(" · "));
        w45c.close();

        /* 내 차 미선택 — 전체는 기존 안내 유지 · 유형 선택은 제목+기간칩+문장 + 수치 숨김 + 안내 */
        const dm45d = new JSDOM(html, { url: "https://example.com/",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w45d = dm45d.window, d45d = w45d.document;
        const put45d = (src) => { const el = d45d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d45d.body.appendChild(el); };
        put45d("data.js"); put45d("app.js");
        d45d.dispatchEvent(new w45d.Event("DOMContentLoaded", { bubbles: true }));
        const $45d = (id) => d45d.getElementById(id);
        check("v3.45.1 화면: 내 차 미선택 전체 → 기존 안내 유지 · 4칸 수치표 숨김",
          $45d("type-guide-main").textContent === "내 차를 고르면 유형별 적재 가능 개수를 보여 드려요" &&
          $45d("type-guide-main").hidden === false && $45d("type-guide-grid").hidden === true && $45d("type-guide-type").hidden === true);
        {
          const chipMid = Array.from(d45d.querySelectorAll("#filter-type .chip")).find((c) => c.dataset.type === "절충형");
          if (chipMid) chipMid.dispatchEvent(new w45d.MouseEvent("click", { bubbles: true, cancelable: true }));
        }
        check("v3.45.1 화면: 내 차 미선택 + 절충형 → 제목·기간칩·문장 · 수치 숨김 · 안내 문구",
          $45d("type-guide-type").hidden === false &&
          $45d("type-guide-title").textContent === "절충형" &&
          $45d("type-guide-period").textContent === "신생아~36개월" &&
          $45d("type-guide-sentence").textContent === "디럭스보다 가볍고 휴대용보다 안정적이라 첫 유모차로 무난해요." &&
          $45d("type-guide-count").hidden === true &&
          $45d("type-guide-sub").hidden === false &&
          $45d("type-guide-sub").textContent === "내 차를 고르면 적재 가능 수를 알려 드려요",
          [$45d("type-guide-title").textContent, $45d("type-guide-count").hidden, $45d("type-guide-sub").textContent].join(" / "));
        w45d.close();

        /* HTML 기본 상태 — 아코디언 열린 속성 없음 · 가이드 박스가 유형 줄 바로 아래 */
        const fmTag45 = (html.match(/<details[^>]*id="filter-more"[^>]*>/) || [""])[0];
        const moreIdx45 = html.indexOf('id="filter-more"');
        const moreEnd45 = html.indexOf("</details>", moreIdx45);
        check("v3.45 마크업: 세부 필터 아코디언은 HTML 기본 닫힘(open 속성 없음) · 3행 모두 그 안",
          fmTag45 !== "" && !/\sopen[\s>=]/.test(fmTag45) &&
          html.indexOf('id="filter-weight"') > moreIdx45 && html.indexOf('id="filter-price"') > moreIdx45 &&
          html.indexOf('id="filter-carrier"') > moreIdx45 && html.indexOf('id="filter-carrier"') < moreEnd45 &&
          html.indexOf('id="type-guide"') > html.indexOf('id="filter-type"') && html.indexOf('id="type-guide"') < moreIdx45,
          fmTag45);
        check("v3.45.1 마크업: 가이드 박스에 헤더·4칸 그리드·유형 블록(제목·기간칩·수치·문장) 골격",
          ['type-guide-main', 'type-guide-grid', 'type-guide-type', 'type-guide-title', 'type-guide-period',
            'type-guide-count', 'type-guide-car', 'type-guide-countnum', 'type-guide-sentence', 'type-guide-sub']
            .every((id) => html.indexOf('id="' + id + '"') >= 0) &&
          /<div class="typeguide__grid" id="type-guide-grid" hidden>/.test(html) &&
          /<div class="typeguide__type" id="type-guide-type" hidden>/.test(html));
        check("v3.45 CSS: 가이드 박스·아코디언 스타일 정의(유형 줄 아래 간격·요약 행 42px 터치 하한)",
          /\.typeguide\s*\{[^}]*border-radius:\s*12px/.test(cssSrc) &&
          /\.filter-more\s*>\s*summary\s*\{[^}]*min-height:\s*42px/.test(cssSrc) &&
          /\.typeguide__sub\s*\{[^}]*font-size:\s*11px/.test(cssSrc) &&
          /\.typeguide__period\s*\{[^}]*border-radius:\s*999px/.test(cssSrc) &&
          /\.typeguide__sentence\s*\{[^}]*font-size:\s*11px/.test(cssSrc));
      })();

      await gcTick();
      /* ---------- v3.46 트라이크 눕힘 90° 회전 끝면 컷(flat-end) ---------- */
      await (async () => {
        const mk46 = (query) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("리키") + query,
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          return { w, d };
        };
        /* ① 뒤에서 보기 + 눕히기 + 90° 회전 → flat-end.webp · flatEnd · 회전 없음 */
        const end46 = mk46("&pose=flat&rot=1");
        const heroEnd46 = end46.d.querySelector(".stroller--hero");
        const rimgEnd46 = heroEnd46 && heroEnd46.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const boxEnd46 = heroEnd46 && heroEnd46.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
        const slideEnd46 = heroEnd46 && heroEnd46.querySelector('.diag-slide[data-slide="rear"]');
        check("v3.46 화면 ①: 리키 S5 뒤에서 보기+눕히기+90° 회전 → stroller-trike-wheel-end.webp?v=368 · data-cutout=wheelEnd · 회전 없음",
          !!heroEnd46 && heroEnd46.dataset.id === "doona-liki-s5" && !!rimgEnd46 && !!boxEnd46 &&
          /assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=368$/.test(rimgEnd46.getAttribute("href") || "") &&
          rimgEnd46.getAttribute("data-cutout") === "wheelEnd" &&
          rimgEnd46.getAttribute("data-type") === "trike" &&
          rimgEnd46.getAttribute("data-stance") === "flat" &&
          rimgEnd46.getAttribute("data-align") !== "rot90" &&
          rimgEnd46.getAttribute("data-align") === "horizontal" &&
          !/<g transform="rotate\(90 /.test(slideEnd46 ? slideEnd46.innerHTML : "") &&
          rimgEnd46.getAttribute("preserveAspectRatio") === "xMidYMid meet",
          heroEnd46 && rimgEnd46 && [rimgEnd46.getAttribute("href"), rimgEnd46.getAttribute("data-cutout"),
            rimgEnd46.getAttribute("data-align")].join(" / "));
        check("v3.46 화면 ①: 박스는 32×23.3(가로) · 미세 비율 보정 1.15배 이하", (() => {
          if (!boxEnd46 || !rimgEnd46) return false;
          const bw = parseFloat(boxEnd46.getAttribute("width")), bh = parseFloat(boxEnd46.getAttribute("height"));
          const sx = parseFloat(rimgEnd46.getAttribute("data-fit-sx") || "0"), sy = parseFloat(rimgEnd46.getAttribute("data-fit-sy") || "0");
          return Math.abs(bw / bh - 32 / 23.3) < 0.03 && sx >= 1 && sy >= 1 && sx <= 1.1501 && sy <= 1.1501;
        })(), boxEnd46 && [boxEnd46.getAttribute("width"), boxEnd46.getAttribute("height")].join("×"));

        /* ② 뒤에서 보기 + 눕히기(기본) → 기존 side.webp · rot90 유지 */
        const base46 = mk46("&pose=flat");
        const heroBase46 = base46.d.querySelector(".stroller--hero");
        const rimgBase46 = heroBase46 && heroBase46.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const slideBase46 = heroBase46 && heroBase46.querySelector('.diag-slide[data-slide="rear"]');
        check("v3.46 화면 ②: 리키 S5 뒤에서 보기+눕히기(기본) → 기존 side.webp?v=365 · rot90 유지",
          !!heroBase46 && !!rimgBase46 &&
          /assets\/stroller-trike-side\.webp\?v=365$/.test(rimgBase46.getAttribute("href") || "") &&
          rimgBase46.getAttribute("data-cutout") === "side" && rimgBase46.getAttribute("data-align") === "rot90" &&
          !!slideBase46 && /<g transform="rotate\(90 /.test(slideBase46.innerHTML) &&
          !/stroller-trike-flat-end/.test(slideBase46.innerHTML),
          heroBase46 && rimgBase46 && [rimgBase46.getAttribute("href"), rimgBase46.getAttribute("data-cutout"),
            rimgBase46.getAttribute("data-align")].join(" / "));

        /* ③ 위에서 보기 + 눕히기 + 90° 회전 → v3.65 트라이크 전용 매핑: 눕힌 윗모습 flat.webp (flat-end 미사용) */
        const planTop46 = heroEnd46 && heroEnd46.querySelector('.diag-slide[data-slide="top"]');
        const pg46 = planTop46 && planTop46.querySelector('[data-el="plan-stroller"]');
        const pimg46 = planTop46 && planTop46.querySelector('[data-el="plan-stroller-photo"]');
        check("v3.65 화면 ③: 리키 S5 위에서 보기+눕히기+90° 회전 → 눕힌 윗모습 flat.webp?v=365 · data-cutout=flat · 회전 없음",
          !!pg46 && !!pimg46 &&
          pg46.getAttribute("data-cutout") === "flat" &&
          pg46.getAttribute("data-stroller-type") === "trike" &&
          /assets\/stroller-trike-flat\.webp\?v=365$/.test(pimg46.getAttribute("href") || "") &&
          pg46.getAttribute("data-rot90") === "0" &&
          !/flat-end|flatEnd/.test(planTop46.innerHTML),
          pg46 && pimg46 && [pg46.getAttribute("data-cutout"), pg46.getAttribute("data-rot90"),
            pimg46.getAttribute("href")].join(" / "));
        /* 위에서 보기 + 눕히기(기본)도 flat 컷(가로 박스라 90° 회전) */
        const planBase46 = heroBase46 && heroBase46.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]');
        const planBaseImg46 = heroBase46 && heroBase46.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller-photo"]');
        check("v3.65 화면 ③-2: 위에서 보기+눕히기(기본)도 flat 컷(가로 박스 59.5×32 → rot90)",
          !!planBase46 && planBase46.getAttribute("data-cutout") === "flat" &&
          planBase46.getAttribute("data-rot90") === "1" &&
          /stroller-trike-flat\.webp\?v=365/.test((planBaseImg46 || { getAttribute: () => "" }).getAttribute("href") || ""),
          planBase46 && [planBase46.getAttribute("data-cutout"), planBase46.getAttribute("data-rot90")].join(" / "));

        /* v3.65 — 베뉴 + 두나 리키 S5 자동+90° 회전 = 중간 90°(23.3×59.5×32) 화면: 뒤뷰가 세운 side 가 아니라 끝면 flatEnd rot90 */
        const dm65 = new JSDOM(html, { url: "https://example.com/?car=venue&stroller=doona-liki-s5&rot=1",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w65 = dm65.window, d65 = w65.document;
        const put65 = (src) => { const el = d65.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d65.body.appendChild(el); };
        put65("data.js"); put65("app.js");
        d65.dispatchEvent(new w65.Event("DOMContentLoaded", { bubbles: true }));
        const hero65 = d65.querySelector(".stroller--hero");
        const rimg65 = hero65 && hero65.querySelector('.diag-slide[data-slide="rear"] [data-el="stroller-photo"]');
        const box65 = hero65 && hero65.querySelector('.diag-slide[data-slide="rear"] [data-box="stroller"]');
        const slide65 = hero65 && hero65.querySelector('.diag-slide[data-slide="rear"]');
        check("v3.65 화면: 베뉴+리키 S5 자동+90° 회전(중간 90°) 뒤뷰 → wheel-end.webp?v=368 · wheelEnd · mid · rot90(side 없음)",
          !!hero65 && hero65.dataset.id === "doona-liki-s5" && !!rimg65 && !!box65 &&
          /assets\/stroller-trike-wheel-end(?:-wide)?\.webp\?v=368$/.test(rimg65.getAttribute("href") || "") &&
          rimg65.getAttribute("data-cutout") === "wheelEnd" && rimg65.getAttribute("data-type") === "trike" &&
          rimg65.getAttribute("data-stance") === "mid" && rimg65.getAttribute("data-align") === "rot90" &&
          !!slide65 && /<g transform="rotate\(90 /.test(slide65.innerHTML) && !/data-cutout="side"/.test(slide65.innerHTML),
          hero65 && rimg65 && [hero65.dataset.id, rimg65.getAttribute("href"), rimg65.getAttribute("data-cutout"),
            rimg65.getAttribute("data-stance"), rimg65.getAttribute("data-align")].join(" / "));
        check("v3.65 화면: 베뉴+리키 S5 중간 90° 뒤뷰 박스 23.3×32(세로) · 미세 비율 보정 1.15배 이하", (() => {
          if (!box65 || !rimg65) return false;
          const bw = parseFloat(box65.getAttribute("width")), bh = parseFloat(box65.getAttribute("height"));
          const sx = parseFloat(rimg65.getAttribute("data-fit-sx") || "0"), sy = parseFloat(rimg65.getAttribute("data-fit-sy") || "0");
          return Math.abs(bw / bh - 23.3 / 32) < 0.03 && sx >= 1 && sy >= 1 && sx <= 1.1501 && sy <= 1.1501;
        })(), box65 && [box65.getAttribute("width"), box65.getAttribute("height")].join("×"));
        w65.close();

        /* 공유 카드 인라인 — flat-end.webp 가 data URI 로 치환된다 */
        const origFetch46 = end46.w.fetch;
        end46.w.fetch = () => Promise.resolve({ ok: true,
          blob: () => Promise.resolve(new end46.w.Blob([new Uint8Array([82, 73, 70, 70])], { type: "image/webp" })) });
        try {
          const rearSvg46 = slideEnd46 ? slideEnd46.innerHTML : "";
          const inl46 = await end46.w.STF.svgWithInlineAssets("<svg xmlns=\"http://www.w3.org/2000/svg\">" + rearSvg46 + "</svg>");
          check("v3.46 공유 카드 인라인: stroller-trike-wheel-end.webp 가 data URI 로 치환",
            /stroller-trike-wheel-end(?:-wide)?\.webp/.test(rearSvg46) && !/href="assets\//.test(inl46) && /href="data:/.test(inl46),
            "남은 외부 " + ((inl46.match(/href="assets\//g) || []).length) + " · data URI " + ((inl46.match(/href="data:/g) || []).length));
        } catch (e) {
          check("v3.46 공유 카드 인라인: stroller-trike-wheel-end.webp 가 data URI 로 치환", false, String(e && e.message || e));
        } finally {
          if (origFetch46 === undefined) delete end46.w.fetch; else end46.w.fetch = origFetch46;
        }
        end46.w.close(); base46.w.close();
      })();

      await gcTick();
      /* ---------- v3.47 지프 랭글러 4도어(JL) 실측 카드(실화면) ---------- */
      await (async () => {
        const dm47 = new JSDOM(html, { url: "https://example.com/?car=jeep-wrangler-jl&q=" + encodeURIComponent("요요3"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w47 = dm47.window, d47 = w47.document;
        const put47 = (src) => { const el = d47.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d47.body.appendChild(el); };
        put47("data.js"); put47("app.js");
        d47.dispatchEvent(new w47.Event("DOMContentLoaded", { bubbles: true }));
        const q47 = (sel, root = d47) => Array.from(root.querySelectorAll(sel));
        check("v3.47 화면: 딥링크 ?car=jeep-wrangler-jl → 차량 정보 102/90/90.2",
          q47("#car-info .info__dims b").map((e) => e.textContent).join("/") === "102/90/90.2" &&
          /지프/.test(d47.getElementById("result-title").textContent) && /랭글러/.test(d47.getElementById("result-title").textContent),
          q47("#car-info .info__dims b").map((e) => e.textContent).join("/") + " / " + d47.getElementById("result-title").textContent);
        check("v3.47 화면: 지프 랭글러 + 요요3 히어로 카드 렌더(여유 적재)·도면 NaN 없음",
          (() => {
            const hero = d47.querySelector(".stroller--hero");
            if (!hero || hero.dataset.id !== "stokke-yoyo3") return false;
            const rear = hero.querySelector('.diag-slide[data-slide="rear"]');
            const top = hero.querySelector('.diag-slide[data-slide="top"]');
            const svg = hero.querySelector("svg");
            return !!rear && !!top && !!svg && !/NaN|undefined/.test(hero.innerHTML) &&
              /여유|적재 가능/.test(hero.textContent);
          })(), (d47.querySelector(".stroller--hero") || {}).dataset && d47.querySelector(".stroller--hero").dataset.id);
        check("v3.47 화면: 차량 정보에 지프 공식 제원 출처 링크 표기",
          (() => {
            const src = d47.querySelector("#car-info .info__src a");
            return !!src && /Jeep 공식 제원/.test(src.textContent) && /stellantis\.com.*Wrangler\.pdf$/i.test(src.getAttribute("href") || "");
          })(), (d47.querySelector("#car-info .info__src") || {}).textContent);
        check("v3.47 화면: 차종 목록에 지프 랭글러 행 + 검색어 '랭클러' 1건",
          !!d47.querySelector('#car-list [data-car-id="jeep-wrangler-jl"]') &&
          /지프 랭글러/.test(d47.querySelector('#car-list [data-car-id="jeep-wrangler-jl"]').textContent),
          (d47.querySelector('#car-list [data-car-id="jeep-wrangler-jl"]') || {}).textContent);
        check("v3.47 화면: 상단 배지 차 117종", d47.getElementById("data-badge").textContent === "차 117종 · 유모차 67종",
          d47.getElementById("data-badge").textContent);
        w47.close();
      })();

      await gcTick();
      /* ---------- v3.48 해치백·왜건 전용 트렁크 이미지(trunk-hatch.webp) ---------- */
      await (async () => {
        const mk48 = (carId) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=" + carId + "&q=" + encodeURIComponent("요요3"),
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          return { w, d };
        };
        /* ① 폭스바겐 골프 8세대(해치백) — 뒤에서 보기 trunk-hatch.webp */
        const golf48 = mk48("vw-golf8");
        const heroG48 = golf48.d.querySelector(".stroller--hero");
        const rearG48 = heroG48 && heroG48.querySelector('.diag-slide[data-slide="rear"]');
        const imgG48 = rearG48 && rearG48.querySelector('[data-el="body-photo"]');
        check("v3.48 화면 ①: 골프(해치백) 딥링크 ?car=vw-golf8 → 차량 정보 103/75/68",
          (() => {
            const dims = Array.from(golf48.d.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/");
            return dims === "103/75/68" && /골프/.test(golf48.d.getElementById("result-title").textContent);
          })(), Array.from(golf48.d.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/"));
        check("v3.48 화면 ①: 골프 뒤에서 보기 → assets/trunk-hatch.webp · data-body-type=hatch · data-open",
          !!heroG48 && heroG48.dataset.id === "stokke-yoyo3" && !!rearG48 && !!imgG48 &&
          /assets\/trunk-hatch\.webp$/.test(imgG48.getAttribute("href") || "") &&
          imgG48.getAttribute("data-body-type") === "hatch" &&
          imgG48.getAttribute("data-open") === "0.137,0.3521,0.7237,0.3501" &&
          !/NaN|undefined/.test(heroG48.innerHTML),
          imgG48 && [imgG48.getAttribute("href"), imgG48.getAttribute("data-body-type"), imgG48.getAttribute("data-open")].join(" / "));
        check("v3.48 화면 ①: 골프 캡션 해치백 · 히어로 카드 렌더",
          !!rearG48 && /<text[^>]*font-size="9"[^>]*>해치백<\/text>/.test(rearG48.innerHTML) &&
          /여유|적재 가능/.test(heroG48.textContent),
          (rearG48 && (rearG48.innerHTML.match(/<text[^>]*font-size="9"[^>]*>[^<]*/) || [""])[0]));
        /* ② 볼보 V60 1세대(왜건) — 뒤에서 보기 trunk-hatch.webp */
        const v6048 = mk48("volvo-v60-1");
        const heroV48 = v6048.d.querySelector(".stroller--hero");
        const rearV48 = heroV48 && heroV48.querySelector('.diag-slide[data-slide="rear"]');
        const imgV48 = rearV48 && rearV48.querySelector('[data-el="body-photo"]');
        check("v3.48 화면 ②: V60(왜건) 딥링크 ?car=volvo-v60-1 → 뒤에서 보기 trunk-hatch.webp · hatch",
          !!heroV48 && heroV48.dataset.id === "stokke-yoyo3" && !!rearV48 && !!imgV48 &&
          /assets\/trunk-hatch\.webp$/.test(imgV48.getAttribute("href") || "") &&
          imgV48.getAttribute("data-body-type") === "hatch" &&
          !/NaN|undefined/.test(heroV48.innerHTML),
          imgV48 && [imgV48.getAttribute("href"), imgV48.getAttribute("data-body-type")].join(" / "));
        /* ③ 기존 세단(쏘나타) 불변 — trunk-sedan.webp */
        const sonata48 = mk48("sonata");
        const heroS48 = sonata48.d.querySelector(".stroller--hero");
        const rearS48 = heroS48 && heroS48.querySelector('.diag-slide[data-slide="rear"]');
        const imgS48 = rearS48 && rearS48.querySelector('[data-el="body-photo"]');
        check("v3.48 화면 ③: 기존 세단(쏘나타) 뒤에서 보기 불변 — trunk-sedan.webp · sedan",
          !!imgS48 && /assets\/trunk-sedan\.webp$/.test(imgS48.getAttribute("href") || "") &&
          imgS48.getAttribute("data-body-type") === "sedan" && !/trunk-hatch/.test(heroS48.innerHTML),
          imgS48 && [imgS48.getAttribute("href"), imgS48.getAttribute("data-body-type")].join(" / "));
        /* ④ 공유 카드 인라인 — trunk-hatch.webp 가 data URI 로 치환된다 */
        const origFetch48 = golf48.w.fetch;
        golf48.w.fetch = () => Promise.resolve({ ok: true,
          blob: () => Promise.resolve(new golf48.w.Blob([new Uint8Array([82, 73, 70, 70])], { type: "image/webp" })) });
        try {
          const svgSrc48 = heroG48 ? heroG48.querySelector(".diag-slide[data-slide=\"rear\"]").innerHTML : "";
          const inl48 = await golf48.w.STF.svgWithInlineAssets("<svg xmlns=\"http://www.w3.org/2000/svg\">" + svgSrc48 + "</svg>");
          check("v3.48 공유 카드 인라인: trunk-hatch.webp 가 data URI 로 치환",
            /trunk-hatch\.webp/.test(svgSrc48) && !/href="assets\//.test(inl48) && /href="data:/.test(inl48),
            "남은 외부 " + ((inl48.match(/href="assets\//g) || []).length) + " · data URI " + ((inl48.match(/href="data:/g) || []).length));
        } catch (e) {
          check("v3.48 공유 카드 인라인: trunk-hatch.webp 가 data URI 로 치환", false, String(e && e.message || e));
        } finally {
          if (origFetch48 === undefined) delete golf48.w.fetch; else golf48.w.fetch = origFetch48;
        }
        /* ⑤ 차종 목록 — 해치백·왜건 7종의 차체 타입 매핑(화면 상태) */
        check("v3.48 화면: hatch 타입 7종 매핑",
          ["aveo-hatch", "vw-golf8", "hyundai-ioniq", "hyundai-i30-gd", "kia-stinger", "volvo-v60-1", "mini-clubman"]
            .every((id) => golf48.w.STF.bodyTypeFor(golf48.w.STF_DATA.cars.filter((c) => c.id === id)[0]) === "hatch"));
        golf48.w.close(); v6048.w.close(); sonata48.w.close();
      })();

      await gcTick();
      /* ---------- v3.49 BMW X6 (G06) 실측 카드(실화면) ---------- */
      await (async () => {
        const dm49 = new JSDOM(html, { url: "https://example.com/?car=bmw-x6-g06&q=" + encodeURIComponent("요요3"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w49 = dm49.window, d49 = w49.document;
        const put49 = (src) => { const el = d49.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d49.body.appendChild(el); };
        put49("data.js"); put49("app.js");
        d49.dispatchEvent(new w49.Event("DOMContentLoaded", { bubbles: true }));
        check("v3.49 화면: 딥링크 ?car=bmw-x6-g06 → 차량 정보 110/104/69",
          Array.from(d49.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/") === "110/104/69" &&
          /BMW/.test(d49.getElementById("result-title").textContent) && /X6/.test(d49.getElementById("result-title").textContent),
          Array.from(d49.querySelectorAll("#car-info .info__dims b")).map((e) => e.textContent).join("/") + " / " + d49.getElementById("result-title").textContent);
        check("v3.49 화면: BMW X6 + 요요3 히어로 카드 렌더(여유 적재)·도면 NaN 없음",
          (() => {
            const hero = d49.querySelector(".stroller--hero");
            if (!hero || hero.dataset.id !== "stokke-yoyo3") return false;
            const rear = hero.querySelector('.diag-slide[data-slide="rear"]');
            const top = hero.querySelector('.diag-slide[data-slide="top"]');
            const svg = hero.querySelector("svg");
            return !!rear && !!top && !!svg && !/NaN|undefined/.test(hero.innerHTML) &&
              /여유|적재 가능/.test(hero.textContent);
          })(), (d49.querySelector(".stroller--hero") || { dataset: {} }).dataset.id);
        check("v3.49 화면: 차량 정보에 Ausfahrt.tv 실측 출처 링크 표기",
          (() => {
            const src = d49.querySelector("#car-info .info__src a");
            return !!src && /Ausfahrt\.tv/.test(src.textContent) && /ausfahrt\.tv\/2020-bmw-x6-m50i-g06\/$/.test(src.getAttribute("href") || "");
          })(), (d49.querySelector("#car-info .info__src") || {}).textContent);
        check("v3.49 화면: 차종 목록에 BMW X6 (G06) 행 + 배지 117종",
          !!d49.querySelector('#car-list [data-car-id="bmw-x6-g06"]') &&
          /BMW X6/.test(d49.querySelector('#car-list [data-car-id="bmw-x6-g06"]').textContent) &&
          d49.getElementById("data-badge").textContent === "차 117종 · 유모차 67종",
          (d49.querySelector('#car-list [data-car-id="bmw-x6-g06"]') || {}).textContent + " / " + d49.getElementById("data-badge").textContent);
        w49.close();
      })();

      await gcTick();
      /* ---------- v3.50 쿠팡 X-MAS 프로모션 B안 가로형 미니 카드(실화면) ---------- */
      await (async () => {
        const dm50 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("요요3"),
          runScripts: "dangerously", pretendToBeVisual: true });
        const w50 = dm50.window, d50 = w50.document;
        const put50 = (src) => { const el = d50.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d50.body.appendChild(el); };
        const ev50 = [];
        w50.gtag = (t, n, p) => { if (t === "event") ev50.push([n, p]); };
        put50("data.js"); put50("app.js");
        d50.dispatchEvent(new w50.Event("DOMContentLoaded", { bubbles: true }));
        const promo50 = d50.getElementById("promo-xmas");
        check("v3.50 화면: 대가성 문구 바로 아래에 프로모션 카드 렌더",
          !!promo50 && !!d50.getElementById("disclosure") && d50.getElementById("disclosure").nextElementSibling === promo50 &&
          /promo-card/.test(promo50.className) && promo50.tagName === "A" &&
          promo50.nextElementSibling && /herofit/.test(promo50.nextElementSibling.className),
          (d50.getElementById("disclosure") || {}).nextElementSibling && d50.getElementById("disclosure").nextElementSibling.className);
        check("v3.50 화면: 링크·target·rel (v3.63 subId=trunkfit-xmas)", !!promo50 && promo50.getAttribute("href") === "https://link.coupang.com/a/jA4ixvB1oW?subId=trunkfit-xmas" &&
          promo50.getAttribute("target") === "_blank" && promo50.getAttribute("rel") === "noopener noreferrer sponsored",
          promo50 && [promo50.getAttribute("href"), promo50.getAttribute("target"), promo50.getAttribute("rel")].join(" / "));
        const pImg50 = promo50 && promo50.querySelector(".promo-card__thumb");
        check("v3.50 화면: 64×64 썸네일 webp", !!pImg50 && pImg50.getAttribute("src") === "assets/promo-xmas-2026.webp" &&
          pImg50.getAttribute("width") === "64" && pImg50.getAttribute("height") === "64");
        check("v3.50 화면: 제목/보조문구/보기 › 텍스트", !!promo50 &&
          promo50.querySelector(".promo-card__title").textContent === "출산/유아동 X-MAS 홀리데이 특가" &&
          promo50.querySelector(".promo-card__sub").textContent === "최대 50% OFF · ~12/25" &&
          /^보기\s›$/.test(promo50.querySelector(".promo-card__cta").textContent.trim()),
          promo50 && promo50.textContent.replace(/\s+/g, " ").trim());
        if (promo50) click(promo50);
        const promoEv50 = ev50.filter((x) => x[0] === "click_coupang" && x[1] && x[1].from === "promo_xmas");
        check("v3.50 화면: 클릭 시 click_coupang(기존 이름·from=promo_xmas·promo_id)",
          promoEv50.length === 1 && promoEv50[0][1].promo_id === "xmas-2026" && promoEv50[0][1].car_id === "sportage-nq5" &&
          promoEv50[0][1].availability === "on", JSON.stringify(promoEv50));
        check("v3.50 화면: 프로모션 카드는 결과 카드 수를 늘리지 않음(유모차 카드 안에 없음)",
          !!promo50 && !promo50.closest(".stroller") && qsa("#promo-xmas", d50).length === 1);
        w50.close();

        /* 만료 후(2026-12-26 00:00 KST)에는 자동으로 숨김 */
        const EXP50 = Date.parse("2026-12-26T00:00:00+09:00");
        const dm50b = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&q=" + encodeURIComponent("요요3"),
          runScripts: "dangerously", pretendToBeVisual: true,
          beforeParse(window) { window.Date.now = () => EXP50; } });
        const w50b = dm50b.window, d50b = w50b.document;
        const put50b = (src) => { const el = d50b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d50b.body.appendChild(el); };
        put50b("data.js"); put50b("app.js");
        d50b.dispatchEvent(new w50b.Event("DOMContentLoaded", { bubbles: true }));
        const disc50b = d50b.getElementById("disclosure");
        check("v3.50 화면: 만료 후 프로모션 카드 사라짐 · 고지 아래 바로 첫 카드",
          !d50b.getElementById("promo-xmas") && !!disc50b && disc50b.nextElementSibling &&
          /herofit/.test(disc50b.nextElementSibling.className) &&
          !/promo-xmas/.test(d50b.getElementById("results").innerHTML));
        w50b.close();
      })();

      await gcTick();
      /* ---------- v3.51 쌍둥이(가로형) — 유형 필터·5칸 가이드·?stroller= 딥링크·도면(실화면) ---------- */
      await (async () => {
        const dm51 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&stroller=inglesina-twin-sketch",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w51 = dm51.window, d51 = w51.document;
        const put51 = (src) => { const el = d51.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d51.body.appendChild(el); };
        put51("data.js"); put51("app.js");
        d51.dispatchEvent(new w51.Event("DOMContentLoaded", { bubbles: true }));
        const q51 = (sel, root = d51) => Array.from(root.querySelectorAll(sel));
        const click51 = (el) => el && el.dispatchEvent(new w51.MouseEvent("click", { bubbles: true, cancelable: true }));
        const hero51 = () => d51.querySelector(".herofit .stroller");
        check("v3.51 화면: ?stroller= 딥링크 → 잉글레시나 뉴트윈스케치가 히어로",
          !!hero51() && hero51().dataset.id === "inglesina-twin-sketch" && /뉴트윈스케치/.test(hero51().textContent),
          hero51() && hero51().dataset.id);
        check("v3.51 화면: ?stroller= 딥링크 → 유형 필터 '쌍둥이' 자동 적용 · 컨트롤 바 표기",
          (q51("#filter-type .chip.is-active")[0] || { dataset: {} }).dataset.type === "쌍둥이" &&
          d51.getElementById("ctrl-filter-value").textContent === "쌍둥이",
          [((q51("#filter-type .chip.is-active")[0] || { dataset: {} }).dataset.type), d51.getElementById("ctrl-filter-value").textContent].join(" / "));
        check("v3.51 화면: 히어로 카드 스펙 77×32×57cm·12.5kg · twin 컷아웃",
          /77 × 32 × 57<\/b>cm/.test(hero51().innerHTML) && /12\.5<\/b>kg/.test(hero51().innerHTML) &&
          /assets\/stroller-twin-(front|side)\.webp/.test(hero51().innerHTML) && /data-type="twin"/.test(hero51().innerHTML),
          (hero51().querySelector(".stroller__spec, .stroller__meta") || {}).textContent);
        check("v3.51 화면: 쌍둥이 유형 가이드 — 제목·기간칩·문장 1줄·5/5종 가능",
          d51.getElementById("type-guide-type").hidden === false && d51.getElementById("type-guide-grid").hidden === true &&
          d51.getElementById("type-guide-title").textContent === "쌍둥이" &&
          d51.getElementById("type-guide-period").textContent === "신생아~4세" &&
          d51.getElementById("type-guide-sentence").textContent === "쌍둥이·연년생을 나란히 태우는 가로형이에요." &&
          d51.getElementById("type-guide-countnum").textContent === "5/5종 가능",
          [d51.getElementById("type-guide-title").textContent, d51.getElementById("type-guide-period").textContent,
            d51.getElementById("type-guide-sentence").textContent, d51.getElementById("type-guide-countnum").textContent].join(" / "));
        const ids51 = q51(".stroller").map((x) => x.dataset.id);
        check("v3.51 화면: 쌍둥이 5종 카드 모두 렌더",
          ["inglesina-twin-sketch", "whyup-genie-twin3", "ryan-twin", "soonsung-minigo-twin", "babyjogger-city-tour2-double"]
            .every((id) => ids51.includes(id)) && ids51.length === 5, ids51.join(","));
        check("v3.52 화면: 초기 자동(눕히기 0° 77×57×32) — 히어로 뒤에서 보기 wheelEnd 컷·회전 없음",
          /data-cutout="wheelEnd"/.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          /data-align="horizontal"/.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          /stroller-twin-wheel-end(?:-wide)?\.webp\?v=368/.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          !/<g transform="rotate\(90 /.test(hero51().querySelector(".diag-panel__rear").innerHTML));

        /* 세우기 → 뒤에서 보기 front(twin-front) · 위에서 보기 flat(윗모습) */
        click51(hero51().querySelector('[data-pose="upright"]'));
        check("v3.52 화면: 세우기 — 뒤에서 보기 stroller-twin-front.webp?v=352·회전 없음",
          /data-cutout="front"/.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          /stroller-twin-front\.webp\?v=352/.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          !/<g transform="rotate\(90 /.test(hero51().querySelector(".diag-panel__rear").innerHTML) &&
          /data-align="horizontal"/.test(hero51().querySelector(".diag-panel__rear").innerHTML));
        click51(hero51().querySelector('.diag-tab[data-view="top"]'));
        check("v3.52 화면: 세우기 + 위에서 보기 — 윗모습 flat 컷(stroller-twin-flat.webp?v=352)",
          /data-cutout="flat"/.test(hero51().querySelector(".diag-panel__plan").innerHTML) &&
          /stroller-twin-flat\.webp\?v=352/.test(hero51().querySelector(".diag-panel__plan").innerHTML) &&
          /data-stance="upright"/.test(hero51().querySelector(".diag-panel__plan").innerHTML));

        /* 눕히기 0° → 뒤에서 보기 flat(회전 없음) · 눕히기 + 90° 회전 → 뒤에서 보기 side+rot90(가로면이 옆으로 서지 않음) */
        click51(hero51().querySelector('[data-pose="flat"]'));
        click51(hero51().querySelector('.diag-tab[data-view="rear"]'));
        const rearFlat051 = hero51().querySelector(".diag-panel__rear").innerHTML;
        check("v3.52 화면: 눕히기 0° — 뒤에서 보기 wheelEnd 컷(회전 없음 · 바퀴 끝면 · side 미사용)",
          /data-cutout="wheelEnd"/.test(rearFlat051) && /data-align="horizontal"/.test(rearFlat051) &&
          /stroller-twin-wheel-end(?:-wide)?\.webp\?v=368/.test(rearFlat051) && !/<g transform="rotate\(90 /.test(rearFlat051) &&
          !/stroller-twin-side\.webp/.test(rearFlat051), (rearFlat051.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
        click51(hero51().querySelector('[data-rot="1"]'));
        const rearRot51 = hero51().querySelector(".diag-panel__rear").innerHTML;
        check("v3.52 화면: 눕히기+90° 회전 — 뒤에서 보기 side+rot90 (stroller-twin-side.webp?v=352 · rotate(90) · flat 미사용)",
          /data-cutout="side"/.test(rearRot51) && /data-align="rot90"/.test(rearRot51) &&
          /stroller-twin-side\.webp\?v=352/.test(rearRot51) && /<g transform="rotate\(90 /.test(rearRot51) &&
          !/stroller-twin-flat\.webp/.test(rearRot51), (rearRot51.match(/<image[^>]*data-el="stroller-photo"[^>]*>/) || [])[0]);
        check("v3.52 화면: 눕히기 0° → 90° 회전 시 뒤에서 보기 이미지가 실제로 바뀐다(wheelEnd → side)",
          rearFlat051 !== rearRot51 && /stroller-twin-wheel-end(?:-wide)?\.webp/.test(rearFlat051) && /stroller-twin-side\.webp/.test(rearRot51));
        check("v3.52 화면: 눕히기+90° 회전 — 뒤에서 보기 박스 57×32(data-box cm)",
          /data-box="stroller" data-cm-x="0"[^>]*/.test(rearRot51) || /data-box="stroller"/.test(rearRot51) && /57 × 32/.test(hero51().querySelector(".diag-panel__rear").textContent),
          hero51().querySelector(".diag-panel__rear").textContent.replace(/\s+/g, " ").slice(0, 120));
        click51(hero51().querySelector('.diag-tab[data-view="top"]'));
        const planRot51 = hero51().querySelector(".diag-panel__plan").innerHTML;
        check("v3.52 화면: 눕히기+90° 회전 — 위에서 보기 front 컷이 90° 돌아 rot90=1",
          /data-cutout="front"/.test(planRot51) && /data-rot90="1"/.test(planRot51) &&
          /stroller-twin-front\.webp/.test(planRot51) && /rotate\(90 /.test(planRot51) && /data-stance="flat"/.test(planRot51));
        w51.close();

        /* 유형 시트: 쌍둥이 칩 선택 → 5종 결과 보기 버튼 · 전체 복귀 시 5칸 수치표 */
        const dm51b = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w51b = dm51b.window, d51b = w51b.document;
        const put51b = (src) => { const el = d51b.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d51b.body.appendChild(el); };
        put51b("data.js"); put51b("app.js");
        d51b.dispatchEvent(new w51b.Event("DOMContentLoaded", { bubbles: true }));
        const q51b = (sel, root = d51b) => Array.from(root.querySelectorAll(sel));
        const click51b = (el) => el && el.dispatchEvent(new w51b.MouseEvent("click", { bubbles: true, cancelable: true }));
        click51b(d51b.getElementById("ctrl-filter"));
        check("v3.51 화면: 필터 칩 6개(전체+5)에 '쌍둥이' + 아이콘",
          q51b("#filter-type .chip").map((c) => c.dataset.type).join(",") === "전체,디럭스,절충형,휴대용,트라이크,쌍둥이" &&
          q51b("#filter-type .chip").every((c) => c.dataset.type === "전체" || !!c.querySelector(".chip__ico svg")));
        check("v3.51 화면: 전체 5칸 미니 수치표 — 마지막 셀 쌍둥이 5/5",
          q51b("#type-guide-grid .tgcell").length === 5 &&
          q51b("#type-guide-grid .tgcell")[4].dataset.type === "쌍둥이" &&
          q51b("#type-guide-grid .tgcell")[4].querySelector(".tgcell__num").textContent === "5/5");
        click51b(q51b("#filter-type .chip").find((c) => c.dataset.type === "쌍둥이"));
        check("v3.51 화면: 쌍둥이 칩 선택 → 1줄 가이드(제목·기간칩·문장) + 결과 보기 5종",
          d51b.getElementById("type-guide-type").hidden === false &&
          d51b.getElementById("type-guide-title").textContent === "쌍둥이" &&
          d51b.getElementById("type-guide-sentence").textContent === "쌍둥이·연년생을 나란히 태우는 가로형이에요." &&
          d51b.getElementById("apply-filter").textContent === "5종 결과 보기",
          [d51b.getElementById("type-guide-title").textContent, d51b.getElementById("apply-filter").textContent].join(" / "));
        click51b(d51b.getElementById("apply-filter"));
        check("v3.51 화면: 쌍둥이 결과 5종 카드 · 히어로는 twin 컷아웃",
          q51b(".stroller").length === 5 && /data-type="twin"/.test(q51b(".stroller")[0].innerHTML) &&
          /stroller-twin-/.test(q51b(".stroller")[0].innerHTML));
        w51b.close();
      })();

      await gcTick();
      /* ---------- v3.53 화면: 추가 짐 방향 전수(뒤/위 × 0°/90°) ---------- */
      await (async () => {
        const dm53 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5&stroller=bugaboo-fox5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w53 = dm53.window, d53 = w53.document;
        const put53 = (src) => { const el = d53.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d53.body.appendChild(el); };
        put53("data.js"); put53("app.js");
        d53.dispatchEvent(new w53.Event("DOMContentLoaded", { bubbles: true }));
        const click53 = (el) => el && el.dispatchEvent(new w53.MouseEvent("click", { bubbles: true, cancelable: true }));
        const hero53 = () => d53.querySelector(".herofit .stroller");
        const rearOf53 = () => hero53().querySelector(".diag-panel__rear").innerHTML;
        const planOf53 = () => hero53().querySelector(".diag-panel__plan").innerHTML;
        const rearCut53 = () => {
          const m = /<image[^>]*data-el="carrier"[^>]*data-cut="([a-zA-Z]+)"[^>]*data-cut-rot="([01])"/.exec(rearOf53());
          return m ? { key: m[1], rot: m[2] === "1" } : null;
        };
        const planCut53 = () => {
          const m = /<g data-el="cargo-photo-wrap" data-cut="([a-zA-Z]+)" data-cargo-kind="([a-z]+)" data-rot90="([01])"/.exec(planOf53());
          return m ? { key: m[1], kind: m[2], rot: m[3] === "1" } : null;
        };
        const pickCargo53 = (id) => click53(d53.querySelector('#cargo-chips .cargo-chip[data-cargo-id="' + id + '"]'));
        const pickRot53 = (on) => {
          const b = hero53().querySelector('[data-rot="1"]');
          const active = b.classList.contains("is-active");
          if (active !== on) click53(b);
        };
        const CARGO53 = ["carry20", "carry24", "carry28", "diaper-bag", "wagon"];
        const seen53 = [], bad53 = [];
        CARGO53.forEach((id) => {
          pickCargo53(id);
          pickRot53(false);
          const r0 = rearCut53(), p0 = planCut53();
          const rearHtml0 = rearOf53(), planHtml0 = planOf53();
          pickRot53(true);
          const r9 = rearCut53(), p9 = planCut53();
          const rearHtml9 = rearOf53(), planHtml9 = planOf53();
          seen53.push(id + ":" + (r0 && r0.key) + "/" + (r9 && r9.key) + " · " + (p0 && p0.key) + "/" + (p9 && p9.key));
          /* 뒤에서 보기: 컷·회전 표시가 맞물리고 회전 표시가 있으면 실제로 돌려 그린다 */
          const rotWrapper0 = /<g data-el="cargo-rot" data-rot90="1"[^>]*transform="rotate\(90 /.test(rearHtml0);
          const rotTab0 = /data-cut-rot="1"/.test(rearHtml0);
          if (!r0 || !p0 || !r9 || !p9) bad53.push(id + " 이미지 없음");
          if (rotWrapper0 !== rotTab0) bad53.push(id + " 회전 표시/래퍼 불일치");
          if (/NaN|undefined/.test(rearHtml0 + planHtml0 + rearHtml9 + planHtml9)) bad53.push(id + " NaN");
          /* 위에서 보기: top/topStanding/flat 중 하나 + 박스 비율에 맞는 컷 */
          [p0, p9].forEach((p) => { if (p && (id === "wagon" ? ["side", "top", "flat", "front"] : ["top", "topStanding", "flat"]).indexOf(p.key) === -1) bad53.push(id + " plan " + p.key); });
          /* 90° 회전을 누르면 캐리어 방향 표시가 실제로 바뀐다(모든 짐은 45° 회전에서 다른 면이 보인다) */
          const changed = (r0.key !== r9.key) || (r0.rot !== r9.rot) || (p0.key !== p9.key) || (p0.rot !== p9.rot);
          if (!changed) bad53.push(id + " 90° 회전 무변화");
        });
        check("v3.53 화면: 추가 짐 5종 — 뒤/위 × 0°/90° 컷이 모두 있고 90° 회전 시 방향이 바뀐다",
          bad53.length === 0, bad53.join(", ") + " · " + seen53.join(" | "));
        check("v3.53 화면: 28인치 0°는 눕힌 넓은 면(front+rot90), 90°는 세운 상단면(topStanding)으로 바뀐다",
          /^carry28:front\/topStanding/.test(seen53.find((s) => s.indexOf("carry28") === 0) || ""),
          seen53.join(" | "));
        pickCargo53("carry20");
        pickRot53(false);
        w53.close();
      })();

      await gcTick();
      /* ---------- v3.58 화면: 상단 알약 필터 토글 · 쿠팡 버튼 문구 ---------- */
      await (async () => {
        const dm58 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w58 = dm58.window, d58 = w58.document;
        const put58 = (src) => { const el = d58.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d58.body.appendChild(el); };
        put58("data.js"); put58("app.js");
        d58.dispatchEvent(new w58.Event("DOMContentLoaded", { bubbles: true }));
        const q58 = (sel, root = d58) => Array.from(root.querySelectorAll(sel));
        const click58 = (el) => el && el.dispatchEvent(new w58.MouseEvent("click", { bubbles: true, cancelable: true }));
        const pill58 = (k) => d58.querySelector('.vpill[data-verdict="' + k + '"]');

        const pills58 = q58("#summaryBar .vpill");
        check("v3.58 화면: 요약 줄에 알약 버튼 3개(여유·빠듯·불가)",
          pills58.length === 3 && pills58.map((b) => b.getAttribute("data-verdict")).join(",") === "roomy,tight,no" &&
          pills58.every((b) => b.tagName === "BUTTON" && b.getAttribute("type") === "button"),
          pills58.map((b) => b.outerHTML).join(" | ").slice(0, 300));
        check("v3.58 화면: 기본 상태 aria-pressed=false · 활성 강조 없음",
          pills58.every((b) => b.getAttribute("aria-pressed") === "false" && !b.classList.contains("is-on")));
        const counts58 = pills58.map((b) => +b.querySelector("b").textContent);
        check("v3.58 화면: 알약 숫자 = 판정별 개수(여유·빠듯·불가 > 0)",
          counts58[0] > 0 && counts58[1] > 0 && counts58[2] > 0, counts58.join("/"));
        check("v3.58 화면: 상세·제보 링크는 요약 줄 오른쪽에 유지",
          !!d58.querySelector(".vline__links #verdict-detail") &&
          q58(".vline__links .vline__link").length === 2 &&
          /제보/.test(q58(".vline__links .vline__link")[1].textContent));
        check("v3.58 화면: 기본 화면 첫 카드 버튼 = '실구매가·후기 보기' + '쿠팡 ↗'", (() => {
          const b = d58.querySelector(".stroller .btn--coupang");
          if (!b) return false;
          const main = b.querySelector(".btn-main"), sub = b.querySelector(".btn-sub");
          return b.dataset.avail === "on" && !!main && main.textContent.trim() === "실구매가·후기 보기" &&
            !!sub && /쿠팡/.test(sub.textContent) && /↗/.test(sub.textContent) &&
            !/쿠팡 최저가 보기/.test(b.textContent);
        })(), (d58.querySelector(".stroller .btn--coupang") || {}).outerHTML);

        /* 빠듯 필터 탭 → 빠듯 카드만 */
        const gtagCalls58 = [];
        w58.gtag = function (cmd, name, params) { gtagCalls58.push({ cmd: cmd, name: name, params: params }); };
        click58(pill58("tight"));
        check("v3.58 화면: '빠듯' 탭 → aria-pressed=true · is-on 강조 · 다른 알약은 false",
          pill58("tight").getAttribute("aria-pressed") === "true" && pill58("tight").classList.contains("is-on") &&
          pill58("roomy").getAttribute("aria-pressed") === "false" &&
          pill58("no").getAttribute("aria-pressed") === "false");
        check("v3.58 화면: '빠듯' 탭 결과는 빠듯 카드만(개수 일치)", (() => {
          const cs = q58(".stroller");
          return cs.length === counts58[1] && cs.every((c) => c.classList.contains("stroller--tight")) &&
            !!d58.querySelector(".block--tight");
        })(), q58(".stroller").map((c) => c.dataset.id + ":" + c.className).join(" | "));
        check("v3.58 화면: 필터 탭해도 요약 줄(알약·상세·제보) 그대로",
          q58("#summaryBar .vpill").length === 3 && !!d58.querySelector("#verdict-detail"));
        check("v3.58 GA4: 알약 선택 시 filter_verdict 이벤트(verdict=tight)",
          gtagCalls58.some((c) => c.cmd === "event" && c.name === "filter_verdict" && c.params.verdict === "tight" && c.params.count === counts58[1]),
          JSON.stringify(gtagCalls58));

        /* 같은 알약 다시 탭 → 해제(전체 보기) */
        click58(pill58("tight"));
        check("v3.58 화면: '빠듯' 다시 탭 → 해제 · 전체 보기 복귀",
          pill58("tight").getAttribute("aria-pressed") === "false" && !pill58("tight").classList.contains("is-on") &&
          !!d58.querySelector(".herofit") && !!d58.querySelector(".block--picks") &&
          q58(".stroller--roomy").length > 0 && q58(".block--no .stroller--no").length === counts58[2]);

        /* 불가 필터 탭 → 불가 카드만 */
        click58(pill58("no"));
        check("v3.58 화면: '불가' 탭 → 불가 카드만(접힌 details 없이 바로 표시)", (() => {
          const cs = q58(".stroller");
          return cs.length === counts58[2] && cs.every((c) => c.classList.contains("stroller--no")) &&
            !!d58.querySelector(".block--no") && !d58.querySelector(".block--no details.fold") &&
            pill58("no").getAttribute("aria-pressed") === "true";
        })(), q58(".stroller").map((c) => c.dataset.id).join(","));
        click58(pill58("no"));
        check("v3.58 화면: '불가' 다시 탭 → 해제", pill58("no").getAttribute("aria-pressed") === "false" &&
          !!d58.querySelector(".herofit"));

        /* 여유 필터 탭 → 여유 카드 전부(더 보기 없이) */
        click58(pill58("roomy"));
        check("v3.58 화면: '여유' 탭 → 여유 카드만 모아 표시(접기 없음)", (() => {
          const cs = q58(".stroller");
          return cs.length === counts58[0] && cs.every((c) => c.classList.contains("stroller--roomy")) &&
            pill58("roomy").getAttribute("aria-pressed") === "true" && !d58.querySelector(".btn--more");
        })(), q58(".stroller").length + " / " + counts58[0]);

        /* 선택된 판정이 0건이 되는 변경 → 자동 해제 가드 */
        const stSearch58 = d58.getElementById("stroller-search");
        stSearch58.value = "페도라";
        stSearch58.dispatchEvent(new w58.Event("input", { bubbles: true }));
        check("v3.58 화면: '여유' 선택 중 0건이 되는 검색 → 자동 해제(빈 화면에 갇히지 않음)",
          pill58("roomy").getAttribute("aria-pressed") === "false" && pill58("roomy").disabled === true &&
          q58(".stroller").length > 0 && q58(".stroller").every((c) => c.dataset.id === "fedora-l5"),
          q58(".stroller").map((c) => c.dataset.id).join(","));
        check("v3.58 화면: 0건 알약은 흐리게 비활성(roomy disabled)", pill58("roomy").disabled === true && pill58("tight").disabled === false);
        stSearch58.value = "";
        stSearch58.dispatchEvent(new w58.Event("input", { bubbles: true }));
        check("v3.58 화면: 검색 지우면 알약 다시 활성·전체 보기", q58(".vpill").every((b) => !b.disabled) &&
          !!d58.querySelector(".herofit"));
        w58.close();
      })();


      await gcTick();
      /* ---------- v3.60 화면: 세단 개구부 실측 보완(입구 안내·경고·상세 근거) ---------- */
      await (async () => {
        const openPage60 = (carId) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=" + carId,
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          const click = (el) => el && el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
          return { w, d, click };
        };
        const expandAll60 = (p) => {
          let more = p.d.querySelector(".btn--more"), n = 0;
          while (more && n < 8) { p.click(more); n++; more = p.d.querySelector(".btn--more"); }
        };
        const p60g60 = openPage60("bmw-5-g60");
        const n60g60 = p60g60.d.querySelector(".openingnote");
        check("v3.60 화면: 5시리즈 G60 — 개구부 42.5cm 안내 줄",
          !!n60g60 && /개구부 42\.5cm/.test(n60g60.textContent) && /문 턱/.test(n60g60.textContent),
          n60g60 && n60g60.textContent);
        expandAll60(p60g60);
        const warn60 = [...p60g60.d.querySelectorAll(".warnbox")];
        const fox60 = p60g60.d.querySelector('.stroller[data-id="bugaboo-fox5"] .warnbox');
        check("v3.60 화면: 5시리즈 G60 — 개구부 경고 8장 · 폭스5 카드에 '문 높이 42.5cm · 폭 86cm'",
          warn60.length === 8 && !!fox60 && /문 높이 42\.5cm · 폭 86cm/.test(fox60.textContent) &&
          /본체 최소 단면 45 × 60cm/.test(fox60.textContent),
          warn60.length + " / " + (fox60 && fox60.textContent.replace(/\s+/g, " ").slice(0, 120)));
        check("v3.60 화면: 5시리즈 G60 — 출처 라벨에 ADAC 실측 · 상세에 개구부 근거",
          /ADAC 실측/.test(p60g60.d.querySelector("#car-info .info__src").textContent) &&
          /ADAC Autotest\(520d Steptronic/.test(p60g60.d.querySelector("#car-info .info__morebody").textContent));
        p60g60.w.close();

        const p60dn8 = openPage60("sonata-dn8");
        const n60dn8 = p60dn8.d.querySelector(".openingnote");
        const dn8warn = (() => { expandAll60(p60dn8); return p60dn8.d.querySelectorAll(".warnbox").length; })();
        check("v3.60 화면: 쏘나타 DN8 — 개구부 45cm 안내 · 경고 4장",
          !!n60dn8 && /개구부 45cm/.test(n60dn8.textContent) && dn8warn === 4,
          (n60dn8 && n60dn8.textContent) + " / " + dn8warn);
        p60dn8.w.close();

        const p60g80 = openPage60("g80");
        check("v3.60 화면: G80 — 개구부 49cm가 내부 47.2cm보다 높아 '개구부 49cm' 안내 줄은 없음(대신 v3.61 적재 턱 줄) · 상세에 RiDC 근거",
          !/개구부 49cm/.test((p60g80.d.querySelector(".openingnote") || {}).textContent || "") &&
          /RiDC 실측/.test(p60g80.d.querySelector("#car-info .info__morebody").textContent) &&
          /실측 확인/.test(p60g80.d.querySelector("#car-info .info__title").textContent));
        p60g80.w.close();

        const p60w206 = openPage60("benz-c-w206");
        check("v3.60 화면: C클래스 W206 — 개구부 보완 후 '실측 확인' 배지 · 상세에 ADAC 근거",
          /실측 확인/.test(p60w206.d.querySelector("#car-info .info__title").textContent) &&
          !/일부 치수 미확인/.test(p60w206.d.querySelector("#car-info .info__title").textContent) &&
          /ADAC Autotest/.test(p60w206.d.querySelector("#car-info .info__morebody").textContent));
        p60w206.w.close();

        const p60g70 = openPage60("g70");
        const n60g70 = p60g70.d.querySelector(".openingnote");
        const g70warn = (() => { expandAll60(p60g70); return p60g70.d.querySelectorAll(".warnbox").length; })();
        check("v3.60 화면: G70 — 개구부 38cm 안내 · 경고 7장",
          !!n60g70 && /개구부 38cm/.test(n60g70.textContent) && g70warn === 7,
          (n60g70 && n60g70.textContent) + " / " + g70warn);
        p60g70.w.close();
      })();


      await gcTick();
      /* ---------- v3.61 화면: 세단 적재 턱 단차(sillStep) 안내 — 판정 불변 ---------- */
      await (async () => {
        const openPage61 = (carId) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=" + carId,
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          const click = (el) => el && el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
          return { w, d, click };
        };
        const expandAll61 = (p) => {
          let more = p.d.querySelector(".btn--more"), n = 0;
          while (more && n < 8) { p.click(more); n++; more = p.d.querySelector(".btn--more"); }
        };
        const topProbe61 = (carId) => {
          const dm = new JSDOM(html, { url: "https://example.com/?car=" + carId,
            runScripts: "dangerously", pretendToBeVisual: true });
          const w = dm.window, d = w.document;
          const put = (src) => { const el = d.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d.body.appendChild(el); };
          put("data.js"); put("app.js");
          d.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
          const bar = d.getElementById("summaryBar");
          const note = d.querySelector(".openingnote");
          const res = { hasBar: !!bar, note: note ? note.textContent.replace(/\s+/g, " ").trim() : null,
            noteClass: note ? note.className : null,
            noteBeforeDisclosure: !!(note && d.getElementById("disclosure") &&
              (note.compareDocumentPosition(d.getElementById("disclosure")) & w.Node.DOCUMENT_POSITION_FOLLOWING)) };
          w.close();
          return res;
        };

        /* ① 경고 박스 안 한 줄 — G60 · 캠리 · W205 */
        const p61g60 = openPage61("bmw-5-g60");
        const top61g60 = p61g60.d.querySelector(".openingnote");
        check("v3.61 화면: G60 상단 개구부 줄은 기존 그대로(개구부 42.5cm · 넣을 때 문 턱 걸림 주의)",
          !!top61g60 && top61g60.textContent.replace(/\s+/g, " ").trim() === "⚠개구부 42.5cm · 넣을 때 문 턱 걸림 주의" &&
          !/openingnote--sill/.test(top61g60.className),
          top61g60 && top61g60.textContent);
        expandAll61(p61g60);
        const warn61g60 = [...p61g60.d.querySelectorAll(".warnbox")];
        const sill61g60 = [...p61g60.d.querySelectorAll(".warnbox__sill")];
        const fox61g60 = p61g60.d.querySelector('.stroller[data-id="bugaboo-fox5"] .warnbox');
        const foxSill61 = fox61g60 ? fox61g60.querySelector(".warnbox__sill") : null;
        check("v3.61 화면: G60 — 경고 박스 8장 모두 하단에 적재 턱 14cm 한 줄 · 기존 문구 유지",
          warn61g60.length === 8 && sill61g60.length === 8 &&
          sill61g60.every((el) => el.textContent.trim() === "적재 턱 14cm · 턱 위 순수 구멍 28.5cm (기울여 넣기)") &&
          !!fox61g60 && /문 높이 42\.5cm · 폭 86cm/.test(fox61g60.textContent) &&
          /본체 최소 단면 45 × 60cm/.test(fox61g60.textContent) && !!foxSill61 &&
          foxSill61.textContent.trim() === "적재 턱 14cm · 턱 위 순수 구멍 28.5cm (기울여 넣기)",
          warn61g60.length + " / " + sill61g60.length + " / " + (foxSill61 && foxSill61.textContent));
        p61g60.w.close();

        const p61cam = openPage61("toyota-camry-xv70");
        expandAll61(p61cam);
        const camSill61 = [...p61cam.d.querySelectorAll(".warnbox .warnbox__sill")];
        check("v3.61 화면: 캠리 XV70 — 경고 6장의 적재 턱 16cm · 턱 위 순수 구멍 28.5cm 줄",
          camSill61.length === 6 &&
          camSill61.every((el) => el.textContent.trim() === "적재 턱 16cm · 턱 위 순수 구멍 28.5cm (기울여 넣기)"),
          camSill61.length + " / " + (camSill61[0] && camSill61[0].textContent));
        p61cam.w.close();

        const p61w205 = openPage61("benz-c-w205");
        expandAll61(p61w205);
        const w205Sill61 = [...p61w205.d.querySelectorAll(".warnbox .warnbox__sill")];
        check("v3.61 화면: C클래스 W205 — 경고 2장의 적재 턱 12.9cm · 턱 위 순수 구멍 33cm 줄",
          w205Sill61.length === 2 &&
          w205Sill61.every((el) => el.textContent.trim() === "적재 턱 12.9cm · 턱 위 순수 구멍 33cm (기울여 넣기)"),
          w205Sill61.length + " / " + (w205Sill61[0] && w205Sill61[0].textContent));
        p61w205.w.close();

        /* ② 경고 박스가 안 뜨는 5종 — 상단 개구부 줄 자리에 짧은 한 줄 */
        const topExp61 = {
          "g80": ["적재 턱 16cm · 턱 위 순수 구멍 33cm (기울여 넣기)", 16, 33],
          "benz-c-w206": ["적재 턱 13cm · 턱 위 순수 구멍 25.5cm (기울여 넣기)", 13, 25.5],
          "audi-a4-b9": ["적재 턱 14.2cm · 턱 위 순수 구멍 36.1cm (기울여 넣기)", 14.2, 36.1],
          "kia-k5-jf": ["적재 턱 21cm · 턱 위 순수 구멍 35.3cm (기울여 넣기)", 21, 35.3],
          "polestar-2": ["적재 턱 10.7cm · 턱 위 순수 구멍 53.9cm (기울여 넣기)", 10.7, 53.9]
        };
        Object.keys(topExp61).forEach((carId) => {
          const p = openPage61(carId);
          const n = p.d.querySelector(".openingnote");
          const hasWarnBefore = p.d.querySelectorAll(".warnbox").length;
          expandAll61(p);
          const warnCount = p.d.querySelectorAll(".warnbox").length;
          const sillCount = p.d.querySelectorAll(".warnbox__sill").length;
          check("v3.61 화면: " + carId + " — 상단 적재 턱 한 줄(개구부 경고 박스 없음)",
            !!n && n.className.indexOf("openingnote--sill") !== -1 &&
            n.textContent.replace(/\s+/g, " ").trim() === "⚠" + topExp61[carId][0] &&
            n.children.length === 1 && !n.querySelector("br") &&
            warnCount === 0 && sillCount === 0,
            (n && n.textContent) + " / warn " + warnCount + " / sill " + sillCount);
          p.w.close();
        });

        /* ③ sillStep 없는 차종에는 안내가 새로 생기지 않는다 */
        const p61g70 = openPage61("g70");
        expandAll61(p61g70);
        check("v3.61 화면: G70(sillStep 없음) — 상단 개구부 줄 유지 · warnbox__sill 없음",
          !p61g70.d.querySelector(".openingnote--sill") &&
          /개구부 38cm · 넣을 때 문 턱 걸림 주의/.test(p61g70.d.querySelector(".openingnote").textContent) &&
          p61g70.d.querySelectorAll(".warnbox__sill").length === 0 &&
          !/적재 턱/.test(p61g70.d.getElementById("results").textContent));
        p61g70.w.close();
        const p61dn8 = openPage61("sonata-dn8");
        check("v3.61 화면: 쏘나타 DN8(sillStep 없음) — openingnote--sill 없음",
          !p61dn8.d.querySelector(".openingnote--sill") &&
          /개구부 45cm · 넣을 때 문 턱 걸림 주의/.test(p61dn8.d.querySelector(".openingnote").textContent));
        p61dn8.w.close();

        /* ④ 안내 줄 위치 — 요약 바 바로 아래 · 광고 고지 위 */
        const pos61 = topProbe61("g80");
        check("v3.61 화면: G80 적재 턱 줄은 요약 바 아래 · [광고] 고지 위에 렌더",
          pos61.hasBar && pos61.note === "⚠적재 턱 16cm · 턱 위 순수 구멍 33cm (기울여 넣기)" &&
          pos61.noteBeforeDisclosure, JSON.stringify(pos61));
      })();


      await gcTick();
      /* ---------- v3.62 회귀: 아반떼 (AD) + 빠듯 필터 — 카드 자세 변경 시 상단 숫자·카드 ID 불변 ---------- */
      await (async () => {
        const dm62 = new JSDOM(html, { url: "https://example.com/?car=avante-ad",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w62 = dm62.window, d62 = w62.document;
        const put62 = (src) => { const el = d62.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d62.body.appendChild(el); };
        put62("data.js"); put62("app.js");
        d62.dispatchEvent(new w62.Event("DOMContentLoaded", { bubbles: true }));
        const q62 = (sel, root = d62) => Array.from(root.querySelectorAll(sel));
        const click62 = (el) => el && el.dispatchEvent(new w62.MouseEvent("click", { bubbles: true, cancelable: true }));
        const pill62 = (k) => d62.querySelector('.vpill[data-verdict="' + k + '"]');
        const counts62 = () => q62("#summaryBar .vpill b").map((b) => b.textContent).join("/");
        const sub62 = () => d62.getElementById("result-sub").textContent;
        const cardIds62 = () => q62(".stroller").map((c) => c.dataset.id).join(",");
        const first62 = () => d62.querySelector(".stroller");
        const other62 = () => d62.querySelectorAll(".stroller")[1];
        const verdict62 = (c) => (c.querySelector(".verdict") || {}).textContent;
        const dsum62 = (c) => (c.querySelector(".dsum") || {}).getAttribute ? c.querySelector(".dsum").getAttribute("data-sum") : null;
        const planStance62 = (c) => (c.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]') || {}).getAttribute("data-stance");
        const planRot62 = (c) => (c.querySelector('.diag-slide[data-slide="top"] [data-el="plan-stroller"]') || {}).getAttribute("data-rotated");
        const activePose62 = (c) => (c.querySelector(".posechip.is-active[data-pose]") || {}).getAttribute("data-pose");
        const rotOn62 = (c) => !!c.querySelector(".posechip--rot.is-active");

        check("v3.62 화면 기준: 아반떼 (AD) 기본 자동 집계 64/2/1", counts62() === "64/2/1", counts62());
        click62(pill62("tight"));
        check("v3.62 화면: 빠듯 필터 ON — 빠듯 2종(익스플로리 X·V6)만 표시",
          pill62("tight").getAttribute("aria-pressed") === "true" &&
          cardIds62() === "stokke-xploryx,stokke-xplory-v6" && q62(".stroller").length === 2,
          cardIds62());
        check("v3.62 화면 기준: 보고 있는 첫 카드 = 익스플로리 X · 빠듯함 · 자동",
          first62().dataset.id === "stokke-xploryx" && /익스플로리 X/.test(first62().querySelector(".stroller__name").textContent) &&
          verdict62(first62()) === "빠듯함" && activePose62(first62()) === "auto" && !rotOn62(first62()),
          [first62().dataset.id, verdict62(first62()), activePose62(first62())].join(" / "));

        const tightIds0 = cardIds62(), tightName0 = first62().querySelector(".stroller__name").textContent;
        const counts0 = counts62(), sub0 = sub62();
        const otherPose0 = activePose62(other62()), otherVerdict0 = verdict62(other62());
        const dsum0 = dsum62(first62());

        /* ① 세우기 — 그 카드만 바뀌고 상단 숫자·필터 목록·다른 카드는 불변 */
        click62(first62().querySelector('[data-pose="upright"]'));
        const cUp62 = first62();
        check("v3.62 화면: 세우기 클릭 → 상단 여유/빠듯/불가 숫자·summary 불변(64/2/1)",
          counts62() === counts0 && counts62() === "64/2/1" && sub62() === sub0, counts62() + " / " + sub62());
        check("v3.62 화면: 세우기 클릭 → 보고 있던 익스플로리 X 카드가 증발·다른 유모차로 교체되지 않는다",
          cardIds62() === tightIds0 && cUp62.dataset.id === "stokke-xploryx" &&
          cUp62.querySelector(".stroller__name").textContent === tightName0 &&
          !/익스플로리 V6/.test(cUp62.querySelector(".stroller__name").textContent), cardIds62());
        check("v3.62 화면: 세우기 클릭 → 그 카드의 배지·여유 수치·도면이 실제로 바뀐다(빠듯함→적재 불가 · data-stance=upright)",
          verdict62(cUp62) === "적재 불가" && cUp62.classList.contains("stroller--no") &&
          dsum62(cUp62) !== dsum0 && dsum62(cUp62) === "부족" &&
          activePose62(cUp62) === "upright" && planStance62(cUp62) === "upright",
          [verdict62(cUp62), dsum0, dsum62(cUp62), planStance62(cUp62)].join(" / "));
        check("v3.62 화면: 세우기 클릭 → 다른 카드(익스플로리 V6) 자세·배지는 그대로",
          other62().dataset.id === "stokke-xplory-v6" && activePose62(other62()) === otherPose0 &&
          verdict62(other62()) === otherVerdict0, activePose62(other62()) + " / " + verdict62(other62()));

        /* ② 눕히기 — 자동과 같은 배치로 돌아오고 여전히 같은 카드·같은 상단 숫자 */
        click62(first62().querySelector('[data-pose="flat"]'));
        const cFlat62 = first62();
        check("v3.62 화면: 눕히기 클릭 → 상단 숫자·빠듯 필터 유지(64/2/1 · 같은 2종)",
          counts62() === counts0 && cardIds62() === tightIds0 && sub62() === sub0, counts62() + " / " + cardIds62());
        check("v3.62 화면: 눕히기 클릭 → 같은 카드에서 배지·여유 수치·도면 복귀(빠듯함 · data-stance=flat)",
          cFlat62.dataset.id === "stokke-xploryx" && verdict62(cFlat62) === "빠듯함" &&
          cFlat62.classList.contains("stroller--tight") && dsum62(cFlat62) === "빠듯" &&
          activePose62(cFlat62) === "flat" && planStance62(cFlat62) === "flat",
          [verdict62(cFlat62), dsum62(cFlat62), planStance62(cFlat62)].join(" / "));

        /* ③ 90° 회전 — 그 카드만 회전, 상단 숫자·목록 불변 */
        click62(first62().querySelector('[data-rot="1"]'));
        const cRot62 = first62();
        check("v3.62 화면: 90° 회전 클릭 → 상단 숫자·빠듯 필터·카드 순서 불변",
          counts62() === counts0 && counts62() === "64/2/1" && cardIds62() === tightIds0 && sub62() === sub0,
          counts62() + " / " + cardIds62());
        check("v3.62 화면: 90° 회전 클릭 → 그 카드 도면만 회전(data-rotated=1)·배지 적재 불가",
          cRot62.dataset.id === "stokke-xploryx" && rotOn62(cRot62) && planRot62(cRot62) === "1" &&
          verdict62(cRot62) === "적재 불가" && activePose62(cRot62) === "flat",
          [planRot62(cRot62), verdict62(cRot62), activePose62(cRot62)].join(" / "));
        check("v3.62 화면: 90° 회전 클릭 → 다른 카드(익스플로리 V6)는 회전·자세 영향 없음",
          other62().dataset.id === "stokke-xplory-v6" && !rotOn62(other62()) && activePose62(other62()) === "auto" &&
          verdict62(other62()) === "빠듯함", [activePose62(other62()), rotOn62(other62()), verdict62(other62())].join(" / "));

        /* ④ 필터를 껐다 켜도 카드 자세는 유지되고 상단 집계·목록은 자동 기준 */
        click62(pill62("tight"));
        check("v3.62 화면: 빠듯 필터 해제 → 상단 집계 64/2/1 유지(전체 보기)",
          counts62() === "64/2/1" && !pill62("tight").classList.contains("is-on") &&
          !!d62.querySelector(".herofit"), counts62());
        click62(pill62("tight"));
        const xplory62 = d62.querySelector('.stroller[data-id="stokke-xploryx"]');
        check("v3.62 화면: 필터를 다시 켜도 익스플로리 X 카드의 90° 회전 상태 유지",
          cardIds62() === tightIds0 && !!xplory62 && rotOn62(xplory62) && activePose62(xplory62) === "flat" &&
          counts62() === "64/2/1", cardIds62() + " / " + counts62());
        w62.close();
      })();


      await gcTick();
      /* ---------- v3.63 화면: 뉴나 표기·검색 별칭 · 카드/배너 subId ---------- */
      await (async () => {
        const dm63 = new JSDOM(html, { url: "https://example.com/?car=sportage-nq5",
          runScripts: "dangerously", pretendToBeVisual: true });
        const w63 = dm63.window, d63 = w63.document;
        const put63 = (src) => { const el = d63.createElement("script"); el.textContent = fs.readFileSync(path.join(__dirname, src), "utf8"); d63.body.appendChild(el); };
        put63("data.js"); put63("app.js");
        d63.dispatchEvent(new w63.Event("DOMContentLoaded", { bubbles: true }));
        const inp63 = d63.getElementById("stroller-search");
        const type63 = (v) => { inp63.value = v; inp63.dispatchEvent(new w63.Event("input", { bubbles: true })); };
        ["뉴나", "누나", "nuna"].forEach((q) => {
          type63(q);
          const cards = Array.from(d63.querySelectorAll(".stroller"));
          check("v3.63 화면: '" + q + "' 검색 → 뉴나 4종 카드 · 브랜드 '뉴나 · …'",
            cards.length === 4 && cards.every((c) => /^뉴나 · /.test((c.querySelector(".stroller__brand") || {}).textContent || "")),
            cards.map((c) => (c.querySelector(".stroller__brand") || {}).textContent + ":" + c.dataset.id).join(", "));
        });
        type63("뉴나");
        const btns63 = Array.from(d63.querySelectorAll(".stroller .btn--coupang"));
        check("v3.63 화면: 뉴나 카드 쿠팡 버튼 href 전부 ?subId=trunkfit",
          btns63.length === 4 && btns63.every((a) => /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+\?subId=trunkfit$/.test(a.getAttribute("href") || "")),
          btns63.map((a) => a.getAttribute("href")).join(","));
        const promo63 = d63.getElementById("promo-xmas");
        check("v3.63 화면: X-MAS 배너 href 에 ?subId=trunkfit-xmas",
          !!promo63 && promo63.getAttribute("href") === "https://link.coupang.com/a/jA4ixvB1oW?subId=trunkfit-xmas",
          promo63 && promo63.getAttribute("href"));

        /* ---------- v3.64 화면: 당근 보조 링크 · click_daangn · 검증·수익 기준 모달 ----------
         * 메모리 절약을 위해 새 JSDOM 을 만들지 않고 바로 위 v3.63 JSDOM 을 재사용합니다. */
        {
          const w64 = w63, d64 = d63;
          const ev64 = [];
          w64.gtag = (t, n, p) => { if (t === "event") ev64.push([n, p]); };
          const click64 = (el) => el.dispatchEvent(new w64.MouseEvent("click", { bubbles: true, cancelable: true }));

        /* v3.63 에서 '뉴나'로 검색해 둔 4장 카드를 그대로 쓴다 — 전체 목록을 다시 그리면 jsdom 메모리가 넘침 */
        const cards64 = Array.from(d64.querySelectorAll(".stroller"));
        const links64 = cards64.map((c) => c.querySelector(".btn--daangn"));
        check("v3.64 화면: 렌더된 모든 유모차 카드에 당근 보조 링크 1개씩", cards64.length > 0 &&
          links64.every(Boolean) && cards64.every((c) => c.querySelectorAll(".btn--daangn").length === 1),
          cards64.length + "장 / " + links64.filter(Boolean).length);
        check("v3.64 화면: 당근 링크 문구 '당근 중고 시세 보기 ↗' · target=_blank · rel=noopener noreferrer",
          links64.every((a) => a && /당근 중고 시세 보기/.test(a.textContent) &&
            a.getAttribute("target") === "_blank" && a.getAttribute("rel") === "noopener noreferrer"),
          links64[0] && links64[0].outerHTML);
        check("v3.64 화면: 당근 링크는 쿠팡 버튼이 있는 액션 줄 바로 다음(같은 카드 안)",
          cards64.every((c) => {
            const actions = c.querySelector(".stroller__actions");
            const alt = c.querySelector(".stroller__alt");
            return !!actions && !!alt && actions.nextElementSibling === alt &&
              !!alt.querySelector(".btn--daangn") && !!actions.querySelector(".btn--coupang");
          }));
        check("v3.64 화면: 당근 href = 브랜드+모델명 검색 URL",
          links64.every((a) => {
            const s = DATA.strollers.find((x) => x.id === a.dataset.stroller);
            return a.getAttribute("href") === w64.STF.daangnSearchUrl(s) &&
              /^https:\/\/www\.daangn\.com\/kr\/buy-sell\/\?search=/.test(a.getAttribute("href") || "");
          }), links64[0] && links64[0].getAttribute("href"));
        check("v3.64 화면: 당근 링크에 현재 카드 판정 key(data-verdict: roomy|tight|no)",
          links64.every((a) => ["roomy", "tight", "no"].includes(a.dataset.verdict)),
          links64.slice(0, 3).map((a) => a.dataset.verdict).join(","));
        check("v3.64 화면: 기존 쿠팡 버튼 ?subId=trunkfit · X-MAS 배너 ?subId=trunkfit-xmas 유지",
          cards64.every((c) => /\?subId=trunkfit$/.test((c.querySelector(".btn--coupang") || {}).getAttribute ? c.querySelector(".btn--coupang").getAttribute("href") : "")) &&
          (d64.getElementById("promo-xmas") || {}).getAttribute("href") === "https://link.coupang.com/a/jA4ixvB1oW?subId=trunkfit-xmas");

        /* click_daangn 계측 — 당근 클릭은 click_daangn만, 쿠팡 클릭은 기존 click_coupang만 */
        const firstLink64 = links64[0];
        const firstId64 = firstLink64.dataset.stroller;
        const firstS64 = DATA.strollers.find((x) => x.id === firstId64);
        ev64.length = 0;
        click64(firstLink64);
        const evD64 = ev64.filter((x) => x[0] === "click_daangn");
        check("v3.64 화면: 당근 클릭 → click_daangn 1회 (stroller_id·brand·model·car_id·verdict·stroller_name)",
          evD64.length === 1 && evD64[0][1].stroller_id === firstId64 &&
          evD64[0][1].brand === firstS64.brand && evD64[0][1].model === firstS64.model &&
          evD64[0][1].stroller_name === firstS64.brand + " " + firstS64.model &&
          evD64[0][1].car_id === "sportage-nq5" &&
          evD64[0][1].verdict === firstLink64.dataset.verdict &&
          evD64[0][1].availability === firstLink64.dataset.avail,
          JSON.stringify(evD64[0] && evD64[0][1]));
        check("v3.64 화면: 당근 클릭은 click_coupang 을 보내지 않는다", !ev64.some((x) => x[0] === "click_coupang"));

        ev64.length = 0;
        click64(cards64[0].querySelector(".btn--coupang"));
        const evC64 = ev64.filter((x) => x[0] === "click_coupang");
        check("v3.64 화면: 쿠팡 클릭 → 기존 click_coupang 그대로(stroller_id·stroller_name·car_id·availability) · click_daangn 없음",
          evC64.length === 1 && evC64[0][1].stroller_id === firstId64 &&
          !!evC64[0][1].stroller_name && evC64[0][1].car_id === "sportage-nq5" &&
          evC64[0][1].availability === firstLink64.dataset.avail &&
          !ev64.some((x) => x[0] === "click_daangn"), JSON.stringify(evC64[0] && evC64[0][1]));

        /* 검색해서 괄호 있는 모델도 확인 — 잉글레시나 앱티카 (뉴앱티카) → '잉글레시나 앱티카' */
        const inp64 = d64.getElementById("stroller-search");
        inp64.value = "잉글레시나";
        inp64.dispatchEvent(new w64.Event("input", { bubbles: true }));
        const apt64 = d64.querySelector('.stroller[data-id="inglesina-aptica"] .btn--daangn');
        check("v3.64 화면: 앱티카 당근 href 에서 괄호 부연 제거(잉글레시나 앱티카)",
          !!apt64 && apt64.getAttribute("href") ===
            "https://www.daangn.com/kr/buy-sell/?search=" + encodeURIComponent("잉글레시나 앱티카") &&
          !/\(|\)|%28|%29/.test(apt64.getAttribute("href")),
          apt64 && apt64.getAttribute("href"));

        /* 검증·수익 기준 모달 */
        const howOpen64 = d64.getElementById("how-open");
        const howModal64 = d64.getElementById("how-modal");
        const howClose64 = d64.getElementById("how-close");
        check("v3.64 화면: 푸터에 '검증·수익 기준' 버튼 · 모달은 기본 hidden",
          !!howOpen64 && howOpen64.textContent.trim() === "검증·수익 기준" &&
          !!howModal64 && howModal64.hidden === true && !d64.body.classList.contains("modal-open"));
        click64(howOpen64);
        check("v3.64 화면: '검증·수익 기준' 클릭 → 모달 열림 + body.modal-open",
          howModal64.hidden === false && d64.body.classList.contains("modal-open"));
        const howTxt64 = howModal64.textContent.replace(/\s+/g, " ");
        ["검증·수익 기준", "광고비·협찬 0원", "브랜드 광고·협찬을 받지 않습니다",
          "수수료 동일", "쿠팡 파트너스 활동으로 일정액의 수수료를 받을 수 있으며", "적재 판정·정렬에는 영향을 주지 않습니다",
          "실측 출처와 한계", "km77·ADAC·RiDC", "연식·트림·바닥 옵션·타 짐",
          "모르면 미확인", "추정해서", "미확인으로 남깁니다", "데이터 오류·정정 요청"
        ].forEach((txt) => check("v3.64 화면 모달 문구: " + txt, howTxt64.includes(txt), howTxt64.slice(0, 60)));
        const howLink64 = howModal64.querySelector("a[href*='docs.google.com/forms']");
        check("v3.64 화면: 모달 제보 링크 = 기존 구글 폼 · 새 창",
          !!howLink64 && howLink64.getAttribute("href") === w64.STF.REPORT_URL &&
          howLink64.getAttribute("target") === "_blank");
        click64(howModal64.querySelector(".howbox__card"));
        check("v3.64 화면: 모달 안쪽 클릭으로는 닫히지 않음", howModal64.hidden === false);
        click64(howClose64);
        check("v3.64 화면: X 닫기 → hidden + modal-open 해제",
          howModal64.hidden === true && !d64.body.classList.contains("modal-open"));
        click64(howOpen64);
        click64(howModal64);
        check("v3.64 화면: 배경 클릭 → 닫힘", howModal64.hidden === true && !d64.body.classList.contains("modal-open"));
        click64(howOpen64);
        d64.dispatchEvent(new w64.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        check("v3.64 화면: ESC → 닫힘", howModal64.hidden === true && !d64.body.classList.contains("modal-open"));

        /* ---------- v3.67 화면: 실사용 한 줄 요약 박스(검증 모델만) · 리콜 뉴스 확인 알약 · click_recall_news ----------
         * 바로 위에서 '잉글레시나'로 검색된 카드를 그대로 쓴다:
         *   요약 있음 — 앱티카 · 퀴드3 · 일렉타 / 요약 없음 — 트릴로지 · 뉴퀴드2 · 뉴트윈스케치 */
        const cards67 = Array.from(d64.querySelectorAll(".stroller"));
        const rs67 = w64.STF.REVIEW_SUMMARIES || {};
        const withBox67 = cards67.filter((c) => !!c.querySelector(".reviewbox"));
        const withoutBox67 = cards67.filter((c) => !c.querySelector(".reviewbox"));
        check("v3.67 화면: 검증 모델 카드에만 reviewbox 표시 · 미검증 모델은 박스 미렌더",
          cards67.length >= 4 &&
          cards67.every((c) => (rs67[c.dataset.id] ? c.querySelectorAll(".reviewbox").length === 1 : c.querySelectorAll(".reviewbox").length === 0)) &&
          withBox67.length > 0 && withoutBox67.length > 0,
          "카드 " + cards67.length + " · 박스 " + withBox67.length + " · 숨김 " + withoutBox67.length);
        const fox67 = d64.querySelector('.stroller[data-id="inglesina-aptica"] .reviewbox');
        check("v3.67 화면: reviewbox 문구 — 실사용 한 줄 요약 · 공개 후기 참고 · 좋은 점 · 아쉬운 점 + 요약 문구",
          !!fox67 && /실사용 한 줄 요약/.test(fox67.textContent) && /공개 후기 참고/.test(fox67.textContent) &&
          /좋은 점/.test(fox67.textContent) && /아쉬운 점/.test(fox67.textContent) &&
          fox67.textContent.includes(rs67["inglesina-aptica"].good) && fox67.textContent.includes(rs67["inglesina-aptica"].bad),
          fox67 && fox67.textContent.replace(/\s+/g, " ").trim());
        check("v3.67 화면: reviewbox 위치 — 스펙 줄 바로 아래 · 쿠팡 액션 바로 위", cards67.every((c) => {
          const specs = c.querySelector(".specs");
          const act = c.querySelector(".stroller__actions");
          if (!specs || !act) return false;
          if (rs67[c.dataset.id]) {
            const box = c.querySelector(".reviewbox");
            return specs.nextElementSibling === box && box.nextElementSibling === act;
          }
          return specs.nextElementSibling === act;
        }));
        const recallLinks67 = cards67.map((c) => c.querySelector(".btn--recall"));
        check("v3.67 화면: 모든 카드에 리콜 뉴스 확인 알약 1개 · 당근 링크와 같은 .stroller__alt 안에 나란히",
          cards67.length > 0 && recallLinks67.every((a) => !!a) &&
          cards67.every((c) => {
            const alt = c.querySelector(".stroller__alt");
            return !!alt && c.querySelectorAll(".btn--recall").length === 1 &&
              !!alt.querySelector(".btn--daangn") && alt.querySelector(".btn--daangn").nextElementSibling === alt.querySelector(".btn--recall");
          }), recallLinks67[0] && recallLinks67[0].outerHTML);
        check("v3.67 화면: 리콜 뉴스 링크 문구·새 창·noreferrer·href=네이버 뉴스 검색(브랜드+모델 리콜)",
          recallLinks67.every((a) => {
            const s = DATA.strollers.find((x) => x.id === a.dataset.stroller);
            return a && /리콜 뉴스 확인/.test(a.textContent) && a.getAttribute("target") === "_blank" &&
              a.getAttribute("rel") === "noopener noreferrer" &&
              a.getAttribute("href") === w64.STF.recallNewsUrl(s) &&
              (a.getAttribute("href") || "").startsWith("https://search.naver.com/search.naver?where=news&query=") &&
              ["roomy", "tight", "no"].includes(a.dataset.verdict) && !!a.dataset.avail;
          }), recallLinks67[0] && recallLinks67[0].getAttribute("href"));
        /* click_recall_news 계측 */
        const rLink67 = recallLinks67[0];
        const rId67 = rLink67.dataset.stroller;
        const rS67 = DATA.strollers.find((x) => x.id === rId67);
        ev64.length = 0;
        click64(rLink67);
        const evR67 = ev64.filter((x) => x[0] === "click_recall_news");
        check("v3.67 화면: 리콜 뉴스 클릭 → click_recall_news 1회 (stroller_id·brand·model·car_id·verdict·from=card)",
          evR67.length === 1 && evR67[0][1].stroller_id === rId67 &&
          evR67[0][1].brand === rS67.brand && evR67[0][1].model === rS67.model &&
          evR67[0][1].stroller_name === rS67.brand + " " + rS67.model &&
          evR67[0][1].car_id === "sportage-nq5" && evR67[0][1].verdict === rLink67.dataset.verdict &&
          evR67[0][1].availability === rLink67.dataset.avail && evR67[0][1].from === "card",
          JSON.stringify(evR67[0] && evR67[0][1]));
        check("v3.67 화면: 리콜 클릭은 click_daangn·click_coupang 을 보내지 않는다",
          !ev64.some((x) => x[0] === "click_daangn" || x[0] === "click_coupang"));
        ev64.length = 0;
        click64(cards67[0].querySelector(".btn--daangn"));
        const evD67 = ev64.filter((x) => x[0] === "click_daangn");
        check("v3.67 화면: 당근 클릭은 기존 click_daangn 1회만 · click_recall_news 없음",
          evD67.length === 1 && !ev64.some((x) => x[0] === "click_recall_news"), JSON.stringify(ev64));
        }
        w63.close();
      })();


      await gcTick();
      /* ---------- v3.66 메인 푸터 '차종별 가이드' 링크 ---------- */
      {
        const guideLink66 = doc.querySelector('footer a[href="guide/"]');
        const fl66 = doc.querySelector("footer .footer__line");
        check("v3.66 화면: 메인 푸터에 '차종별 가이드'(guide/) 텍스트 링크",
          !!guideLink66 && guideLink66.textContent.trim() === "차종별 가이드",
          guideLink66 && guideLink66.outerHTML);
        check("v3.66 화면: guide 링크가 제보하기·검증·수익 기준과 같은 푸터 줄에 나란히",
          !!guideLink66 && !!fl66 && fl66.contains(guideLink66) &&
          !!fl66.querySelector('a[href*="docs.google.com/forms"]') && !!doc.getElementById("how-open") &&
          fl66.contains(doc.getElementById("how-open")));
        check("v3.66 화면: guide 링크 대상 guide/index.html 파일 존재",
          fs.existsSync(path.join(__dirname, "guide", "index.html")));
      }
      console.log("DOM 테스트: 통과 " + pass + " / 실패 " + fail);
      if (fail) {
        failures.forEach((f) => console.log("  - " + f));
        process.exit(1);
      }
      console.log("DOM 동작 검증 통과 ✅");
      process.exit(0);
    })();
  }, 80);
}, 150);
