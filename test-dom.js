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
  check("광고 고지는 처음부터 노출", $("disclosure").textContent.includes("쿠팡 파트너스 활동의 일환으로"));

  /* ---------- 차종 선택 ---------- */
  const sel = $("car-select");
  sel.value = "sportage-nq5";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));

  check("차량 정보 표시", !$("car-info").hidden);
  check("결과 제목에 차종", $("result-title").textContent.includes("스포티지"), $("result-title").textContent);
  const cards = qsa(".stroller");
  check("결과 카드 렌더", cards.length > 0, cards.length + "개");
  check("판정 배지 존재", qsa(".verdict").length === cards.length);
  check("쿠팡 버튼 존재", qsa(".btn--coupang").length === cards.length);
  check("가격 표기 중복 없음", !$("results").innerHTML.includes("가격 미확인 · 가격 미확인"));
  check("하단 액션바 표시", !$("actionbar").hidden);
  check("요약 문구", $("actionbar-summary").textContent.includes("여유"));

  /* ---------- 도면 ---------- */
  check("카드마다 도면 패널", qsa(".diag-panel").length === cards.length, qsa(".diag-panel").length + "/" + cards.length);
  check("카드마다 평면 도면", qsa(".diag-panel__plan svg").length === cards.length);
  check("카드마다 높이 단면", qsa(".diag-panel__side svg").length === cards.length);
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
  check("후면 뷰에 휠하우스 돌출", qsa('.diag-slide[data-slide="rear"] [data-el="arch"]').length === cards.length * 2,
    qsa('.diag-slide[data-slide="rear"] [data-el="arch"]').length);
  check("탑뷰에 휠하우스 음영", qsa('[data-el="plan-arch"]').length === cards.length * 2, qsa('[data-el="plan-arch"]').length);
  check("탑뷰에 2열 등받이/입구 라벨", $("results").innerHTML.includes("2열 등받이") &&
    $("results").innerHTML.includes("트렁크 입구 (뒤)"));
  check("도면 하단 주의 문구", qsa(".diag__note").length === cards.length &&
    qsa(".diag__note")[0].textContent.includes("휠하우스 내측 최소폭 기준"), qsa(".diag__note")[0]?.textContent);
  check("점 인디케이터 2개씩", qsa(".diag-dot").length === cards.length * 2);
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
  check("후면 뷰 유모차는 왼쪽 벽에 붙음(cx=0)",
    rearBoxes.every((el) => el.getAttribute("data-cm-x") === "0"),
    rearBoxes.map((el) => el.getAttribute("data-cm-x")).filter((v) => v !== "0").join(","));
  check("탑뷰 유모차는 왼쪽 벽에 붙음(cx=0)",
    planBoxes.every((el) => el.getAttribute("data-cm-x") === "0"),
    planBoxes.map((el) => el.getAttribute("data-cm-x")).filter((v) => v !== "0").join(","));

  /* 실제 그려진 픽셀을 cm 로 환산해 두 뷰의 왼쪽 여백이 같이 0 인지 확인 (카드 전부 같은 차종) */
  const domTrunk = DATA.cars.find((c) => c.id === "sportage-nq5");
  const bandOf = (svg, innerSel, tag) => {
    const inner = svg.querySelector(innerSel);
    const box = svg.querySelector(tag);
    if (!inner || !box) return null;
    const s = parseFloat(inner.getAttribute("width")) / parseFloat(inner.getAttribute("data-cm-w"));
    const aw = win.STF.archWidth(domTrunk);
    return {
      gap: (parseFloat(box.getAttribute("x")) - (parseFloat(inner.getAttribute("x")) + aw * s)) / s,
      right: parseFloat(box.getAttribute("x")) + parseFloat(box.getAttribute("width"))
    };
  };
  const rearGaps = qsa('.diag-slide[data-slide="rear"] svg').map((svg) => bandOf(svg, '[data-el="cavity"]', '[data-box="stroller"]'));
  const planGaps = qsa('.diag-slide[data-slide="top"] .diag-panel__plan svg').map((svg) => bandOf(svg, '[data-el="floor"]', '[data-box="plan-stroller"]'));
  check("후면 뷰 그려진 위치도 왼쪽 벽", rearGaps.every((g) => g && Math.abs(g.gap) < 0.4),
    rearGaps.map((g) => g && g.gap.toFixed(2)).join(","));
  check("탑뷰 그려진 위치도 왼쪽 벽", planGaps.every((g) => g && Math.abs(g.gap) < 0.4),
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
  check("탭 클릭 → 다른 카드는 그대로", qsa(".diag-panel")[1].querySelector(".diag-slides").getAttribute("data-view") === "rear");
  click(qsa(".diag-tab")[0]);
  check("탭 다시 클릭 → 뒤에서 보기 복귀", firstPanel.querySelector(".diag-slides").getAttribute("data-view") === "rear" &&
    qsa(".diag-tab")[0].getAttribute("aria-selected") === "true");

  /* 점 인디케이터 클릭 → 슬라이드 전환 */
  click(firstPanel.querySelectorAll(".diag-dot")[1]);
  check("점 클릭 → 위에서 보기", firstPanel.querySelector(".diag-slides").getAttribute("data-view") === "top" &&
    firstPanel.querySelectorAll(".diag-dot")[1].classList.contains("is-active"));
  click(firstPanel.querySelectorAll(".diag-dot")[0]);
  check("점 클릭 → 뒤에서 보기", firstPanel.querySelector(".diag-slides").getAttribute("data-view") === "rear" &&
    firstPanel.querySelectorAll(".diag-dot")[0].classList.contains("is-active"));

  /* ---------- 캐리어 토글 ---------- */
  const toggle = $("carrier-toggle");
  check("캐리어 토글 기본 켜짐", toggle && toggle.getAttribute("aria-checked") === "true");
  const badgeCount = qsa(".cbadge").length;
  check("캐리어 배지 표시", badgeCount > 0, badgeCount + "개");
  check("도면 범례에 캐리어", $("results").innerHTML.includes("기내 캐리어"));

  click($("carrier-toggle"));
  const toggle2 = $("carrier-toggle");
  check("토글 끄면 aria-checked=false", toggle2.getAttribute("aria-checked") === "false");
  check("토글 끄면 캐리어 배지 사라짐", qsa(".cbadge").length === 0);
  check("토글 끄면 코멘트에서 캐리어 제외", !qsa(".comment")[0].textContent.includes("기내"));
  check("토글 끄면 카드·도면에 캐리어 없음", !qsa(".stroller").some((c) => c.textContent.includes("기내 캐리어")));
  check("토글 끄면 후면 뷰에서도 캐리어 없음", qsa('.diag-slide[data-slide="rear"] [data-el="carrier"]').length === 0,
    qsa('.diag-slide[data-slide="rear"] [data-el="carrier"]').length);

  click($("carrier-toggle"));
  check("다시 켜면 배지 복귀", qsa(".cbadge").length === badgeCount);

  /* ---------- 캐리어 필터 ---------- */
  const carrierChip = qsa("#filter-carrier .chip")[0];
  const before = qsa(".stroller").length;
  click(carrierChip);
  check("캐리어 필터 aria-pressed", qsa("#filter-carrier .chip")[0].getAttribute("aria-pressed") === "true");
  check("캐리어 필터: 결과 수 감소 또는 유지", qsa(".stroller").length <= before,
    qsa(".stroller").length + "/" + before);
  check("캐리어 필터: 모두 캐리어 적재 가능", qsa(".cbadge--no").length === 0);
  click(qsa("#filter-carrier .chip")[0]);
  check("캐리어 필터 해제", qsa("#filter-carrier .chip")[0].getAttribute("aria-pressed") === "false");

  /* ---------- 유형 필터 ---------- */
  const compactChip = qsa("#filter-type .chip").find((c) => c.dataset.type === "휴대용");
  click(compactChip);
  const afterFilter = qsa(".stroller");
  check("휴대용 필터 적용", afterFilter.length > 0 && afterFilter.length < cards.length,
    afterFilter.length + "/" + cards.length);
  check("필터 후에도 판정 문구", afterFilter.every((c) => c.querySelector(".verdict")));
  check("필터 후에도 도면 유지", afterFilter.every((c) => c.querySelector(".diag-panel svg")));
  click(qsa("#filter-type .chip").find((c) => c.dataset.type === "전체"));
  check("유형 필터 해제", qsa(".stroller").length === cards.length);

  /* ---------- 쿠팡 파트너스 딥링크 ---------- */
  const coupangBtns = qsa(".btn--coupang");
  const byId = new Map(DATA.strollers.map((s) => [s.id, s]));
  check("쿠팡 버튼이 앵커(href)", coupangBtns.every((b) => b.tagName === "A" && !!b.getAttribute("href")));
  check("쿠팡 버튼 href = 딥링크", coupangBtns.every((b) => {
    const s = byId.get(b.dataset.stroller);
    return s && b.getAttribute("href") === s.coupangUrl;
  }), coupangBtns[0] && coupangBtns[0].getAttribute("href"));
  check("쿠팡 버튼 새 탭 + noopener", coupangBtns.every((b) =>
    b.getAttribute("target") === "_blank" && /noopener/.test(b.getAttribute("rel") || "")));
  check("렌더된 카드마다 딥링크", coupangBtns.length === qsa(".stroller").length, coupangBtns.length + "개");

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
  check("캐스퍼 안내 토스트", $("toast").textContent.includes("폭"), $("toast").textContent);

  /* ---------- 개구부 경고 ---------- */
  click($("mode-list"));
  sel.value = "model-3";
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
  const warnBox = qsa(".warnbox")[0];
  check("개구부 경고 박스 표시", !!warnBox, qsa(".warnbox").length + "개");
  check("경고에 개구부 수치", warnBox && /문 높이 39cm/.test(warnBox.textContent), warnBox && warnBox.textContent.slice(0, 60));
  check("단면에 입구 높이선", $("results").innerHTML.includes("입구 39"));

  /* ---------- 공유 (선택 가능한 텍스트 박스) ---------- */
  check("클립보드 API 미사용", !/navigator\.clipboard/.test(fs.readFileSync(path.join(__dirname, "app.js"), "utf8")));
  click($("share-btn"));
  setTimeout(() => {
    check("공유하면 선택 박스 열림", !$("share-fallback").hidden);
    check("복사 실패 시 길게 눌러 복사 안내", $("share-status").textContent.includes("길게"), $("share-status").textContent);
    check("공유 텍스트는 선택 가능", !/user-select:\s*none/.test(fs.readFileSync(path.join(__dirname, "styles.css"), "utf8").split(".sharebox")[1] || ""));
    const shareValue = $("share-text").value;
    check("공유 텍스트에 차종", shareValue.includes("테슬라") || shareValue.includes("모델 3"), shareValue.slice(0, 40));
    check("공유 텍스트에 캐리어 안내", shareValue.includes("기내 캐리어"));
    check("공유 텍스트 줄바꿈", shareValue.split("\n").length >= 5);
    click($("share-close"));
    check("공유 박스 닫기", $("share-fallback").hidden);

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
    check("검색 '캐스퍼' → 드롭다운에 캐스퍼 동기화", sel.value === "casper", sel.value);
    check("검색 '캐스퍼' → 입력 중 직접 입력 탭으로 강제 전환되지 않음", !$("car-picker").hidden && $("custom-panel").hidden);
    typeSearch("");
    sel.value = "sportage-nq5";
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));

    /* ---------- 스타일/마크업 기본 검사 ---------- */
    const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
    const open = (css.match(/{/g) || []).length;
    const close = (css.match(/}/g) || []).length;
    check("CSS 중괄호 균형", open === close, open + "/" + close);
    check("슬라이드 CSS: 좌우 스와이프 스냅", css.includes("scroll-snap-type: x mandatory"));
    check("슬라이드 CSS: 가로 스크롤 영역", /\.diag-slides\s*\{[^}]*overflow-x:\s*auto/.test(css));
    check("모바일 뷰포트 메타", html.includes('name="viewport"'));
    check("safe-area 패딩", css.includes("env(safe-area-inset-bottom"));
    check("Pretendard 지정", css.includes("Pretendard"));
    check("data-wide 유지", html.includes("data-wide"));
    check("브랜드가 링크가 아님(링크 경고 방지)", !/<a[^>]*class="brand"/.test(html));
    check("쿠팡 버튼은 새 탭 앵커", qsa(".btn--coupang").every((b) => b.tagName === "A" && /^https:\/\/link\.coupang\.com\/a\//.test(b.getAttribute("href") || "")));
    check("대가성 문구 확정본", $("disclosure").textContent.includes("이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."));

    console.log("DOM 테스트: 통과 " + pass + " / 실패 " + fail);
    if (fail) {
      failures.forEach((f) => console.log("  - " + f));
      process.exit(1);
    }
    console.log("DOM 동작 검증 통과 ✅");
  }, 80);
}, 150);
