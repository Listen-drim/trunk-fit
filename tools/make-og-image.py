#!/usr/bin/env python3
"""
og-image.png (1200×630) 생성기 — 카톡·슬랙·X 미리보기 카드.
다이어그램 SVG는 app.js 렌더러가 만들고(tools/og-diagrams.js), 이 스크립트가
카드 전체를 하나의 SVG로 조립해 resvg 로 PNG로 굽습니다.

  export PATH=/workspace/.testdeps/node/bin:$PATH
  node  tools/og-diagrams.js /workspace/tmp/og        # rear.svg / plan.svg
  python3 tools/make-og-image.py /workspace/tmp/og og-image.png
"""
import sys
import os
import json
import re

import resvg_py

FONT_DIR = "/workspace/.fonts"
FONT_FILES = [
    os.path.join(FONT_DIR, "Pretendard-Regular.ttf"),
    os.path.join(FONT_DIR, "Pretendard-Bold.ttf"),
]

W, H = 1200, 630


def load_diagram(path, x, y, width, height):
    svg = open(path, encoding="utf-8").read()
    inner = re.sub(r"^<svg[^>]*>", "", svg).rsplit("</svg>", 1)[0]
    view = re.search(r'viewBox="([^"]+)"', svg).group(1)
    return (
        '<svg x="%s" y="%s" width="%s" height="%s" viewBox="%s" '
        'preserveAspectRatio="xMidYMid meet">%s</svg>' % (x, y, width, height, view, inner)
    )


def card(rear_svg, plan_svg, d):
    clear = d.get("clear") or {}
    clearance = d.get("clearance", 0)
    carrier_chip = (
        '<rect x="302" y="376" width="216" height="40" rx="20" fill="#93c5fd" fill-opacity="0.14" '
        'stroke="#93c5fd" stroke-opacity="0.45"/>\n'
        '  <text x="320" y="402" font-family="Pretendard" font-size="16" font-weight="700" '
        'fill="#bfdbfe">기내 캐리어까지 동시 적재</text>'
    ) if d.get("carrierFit") else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#0f2e46"/><stop offset="0.55" stop-color="#0b2338"/><stop offset="1" stop-color="#061520"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.88" cy="0.06" r="0.85">
    <stop offset="0" stop-color="#14b8a6" stop-opacity="0.22"/><stop offset="1" stop-color="#14b8a6" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="glow2" cx="0.06" cy="1" r="0.8">
    <stop offset="0" stop-color="#14b8a6" stop-opacity="0.12"/><stop offset="1" stop-color="#14b8a6" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0b2338"/><stop offset="1" stop-color="#071a29"/>
  </linearGradient>
</defs>
<rect width="{W}" height="{H}" fill="url(#bg)"/>
<rect width="{W}" height="{H}" fill="url(#glow)"/>
<rect width="{W}" height="{H}" fill="url(#glow2)"/>

<!-- 브랜드 -->
<g>
  <rect x="56" y="52" width="54" height="54" rx="17" fill="#ffffff" fill-opacity="0.09" stroke="#ffffff" stroke-opacity="0.16"/>
  <g transform="translate(69,65) scale(1.17)" fill="none" stroke="#14b8a6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 14h18"/><path d="M21 14v-3.2a2 2 0 0 0-1.4-1.9l-3.1-1-1.9-2.4a2 2 0 0 0-1.6-.8H8.6a2 2 0 0 0-1.7 1l-1.2 2-1.4.7A2 2 0 0 0 3 9.9V14"/>
    <circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/>
  </g>
  <text x="126" y="80" font-family="Pretendard" font-size="28" font-weight="800" letter-spacing="-0.6" fill="#ffffff">트렁크핏</text>
  <text x="126" y="103" font-family="Pretendard" font-size="15" font-weight="500" fill="#ffffff" fill-opacity="0.55">유모차 적재 도면</text>
</g>

<!-- 헤드라인 -->
<text x="54" y="200" font-family="Pretendard" font-size="58" font-weight="800" letter-spacing="-2.4" fill="#ffffff">이 차 트렁크에</text>
<text x="54" y="268" font-family="Pretendard" font-size="58" font-weight="800" letter-spacing="-2.4" fill="#ffffff">이 유모차, <tspan fill="#34d399">들어갈까?</tspan></text>

<!-- 설명 -->
<text x="56" y="318" font-family="Pretendard" font-size="20" font-weight="500" fill="#eaf2f6" fill-opacity="0.78">차종을 고르면 트렁크 도면 위에 접은 유모차를 그려</text>
<text x="56" y="346" font-family="Pretendard" font-size="20" font-weight="500" fill="#eaf2f6" fill-opacity="0.78">적재 여부와 남는 공간을 cm 단위로 판정합니다</text>

<!-- 배지 -->
<g>
  <rect x="56" y="376" width="238" height="40" rx="20" fill="#10b981" fill-opacity="0.16" stroke="#34d399" stroke-opacity="0.45"/>
  <text x="74" y="402" font-family="Pretendard" font-size="16" font-weight="700" fill="#a7f3d0">여유 적재 · 최소 +{clearance}cm</text>
  {carrier_chip}
</g>

<!-- 숫자 -->
<g font-family="Pretendard" fill="#eaf2f6" fill-opacity="0.55">
  <text x="56" y="490" font-size="15" font-weight="500"><tspan font-size="19" font-weight="800" fill="#ffffff" fill-opacity="1">{d.get("carCount", 45)}</tspan> 차종 실측</text>
  <text x="204" y="490" font-size="15" font-weight="500"><tspan font-size="19" font-weight="800" fill="#ffffff" fill-opacity="1">{d.get("strollerCount", 29)}</tspan> 유모차 공식 치수</text>
  <text x="400" y="490" font-size="15" font-weight="500"><tspan font-size="19" font-weight="800" fill="#ffffff" fill-opacity="1">6</tspan> 방향 회전</text>
</g>
<text x="56" y="556" font-family="Pretendard" font-size="15" font-weight="600" fill="#14b8a6" fill-opacity="0.9">listen-drim.github.io/trunk-fit</text>

<!-- 도면 패널 -->
<rect x="560" y="56" width="584" height="518" rx="28" fill="url(#panel)" stroke="#7fbed2" stroke-opacity="0.22"/>
<rect x="561" y="57" width="582" height="516" rx="27" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>
<text x="588" y="98" font-family="Pretendard" font-size="14" font-weight="700" letter-spacing="1.4" fill="#93c5fd" fill-opacity="0.9">트렁크 도면</text>
<text x="1116" y="98" text-anchor="end" font-family="Pretendard" font-size="14" font-weight="700" fill="#ffffff" fill-opacity="0.62">{d.get("car", "")} · {d.get("stroller", "")}</text>
{rear_svg}
<text x="852" y="560" text-anchor="middle" font-family="Pretendard" font-size="13" font-weight="600" fill="#d8e6ee" fill-opacity="0.62">트렁크 뒤에서 본 모습 · 접은 유모차와 기내 캐리어</text>
<g>
  <rect x="588" y="486" width="150" height="34" rx="9" fill="#ffffff" fill-opacity="0.07"/>
  <text x="602" y="508" font-family="Pretendard" font-size="14" font-weight="600" fill="#d8e6ee" fill-opacity="0.85">가로 여유 <tspan font-weight="800" fill="#a7f3d0">+{clear.get("w", 0)}</tspan></text>
  <rect x="748" y="486" width="150" height="34" rx="9" fill="#ffffff" fill-opacity="0.07"/>
  <text x="762" y="508" font-family="Pretendard" font-size="14" font-weight="600" fill="#d8e6ee" fill-opacity="0.85">세로 여유 <tspan font-weight="800" fill="#a7f3d0">+{clear.get("d", 0)}</tspan></text>
  <rect x="908" y="486" width="150" height="34" rx="9" fill="#ffffff" fill-opacity="0.07"/>
  <text x="922" y="508" font-family="Pretendard" font-size="14" font-weight="600" fill="#d8e6ee" fill-opacity="0.85">높이 여유 <tspan font-weight="800" fill="#a7f3d0">+{clear.get("h", 0)}</tspan></text>
</g>
</svg>'''


def main():
    src_dir = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/og"
    out = sys.argv[2] if len(sys.argv) > 2 else "og-image.png"
    rear = load_diagram(os.path.join(src_dir, "rear.svg"), 604, 108, 496, 356)
    data = json.load(open(os.path.join(src_dir, "og-data.json"), encoding="utf-8")) \
        if os.path.exists(os.path.join(src_dir, "og-data.json")) else {}
    svg = card(rear, "", data)
    open(os.path.join(src_dir, "og-card.svg"), "w", encoding="utf-8").write(svg)
    png = resvg_py.svg_to_bytes(
        svg_string=svg,
        font_files=FONT_FILES,
        font_dirs=[FONT_DIR],
        sans_serif_family="Pretendard",
        width=W,
        height=H,
    )
    open(out, "wb").write(bytes(png))
    print("saved", out, round(len(bytes(png)) / 1024), "KB")


if __name__ == "__main__":
    main()
