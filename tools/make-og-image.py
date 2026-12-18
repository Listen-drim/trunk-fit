#!/usr/bin/env python3
"""
og-image.png (1200×630) 생성기 — 카톡·슬랙·X 미리보기 카드.
v3.25 — 다크 블루프린트 카드에서 **지금 서비스와 같은 라이트 스튜디오 톤**으로 다시 만들었습니다.
흰 카드 + `#F4F6F8` 배경 + 실사풍 트렁크·유모차 컷아웃 도면(app.js 렌더러) + `85 차종 실측 · 52 유모차`.

  export PATH=/workspace/.testdeps/node/bin:$PATH
  node  tools/og-diagrams.js /workspace/tmp/og        # rear.svg / plan.svg / og-data.json
  python3 tools/make-og-image.py /workspace/tmp/og og-image.png
"""
import sys
import os
import io
import re
import json
import base64

from PIL import Image
import resvg_py

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_DIR = "/workspace/.fonts"
FONT_FILES = [
    os.path.join(FONT_DIR, "Pretendard-Regular.ttf"),
    os.path.join(FONT_DIR, "Pretendard-Bold.ttf"),
]

W, H = 1200, 630

INK = "#191F28"
INK_2 = "#333D4B"
MUTED = "#6B7684"
LINE = "#E5E8EB"
TEAL = "#0F766E"
TEAL_SOFT = "#E8F4F1"
EMERALD = "#0D7A5F"
EMERALD_SOFT = "#E6F5EF"
BLUE = "#2F5BD3"
BLUE_SOFT = "#EDF1FD"


def inline_images(svg, base_dir):
    """<image href="assets/…webp"> 를 resvg 가 읽을 수 있는 PNG data URI 로 바꾼다(긴 변 720px 로 줄여 경량화)."""
    def repl(m):
        rel = m.group(1)
        path = os.path.join(base_dir, rel)
        im = Image.open(path).convert("RGBA")
        long_side = max(im.size)
        if long_side > 720:
            k = 720 / long_side
            im = im.resize((max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k))), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "PNG", optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode()
        return 'href="data:image/png;base64,%s"' % b64
    return re.sub(r'href="(assets/[^"]+)"', repl, svg)


def load_diagram(path, x, y, width, height, base_dir):
    svg = open(path, encoding="utf-8").read()
    inner = re.sub(r"^<svg[^>]*>", "", svg).rsplit("</svg>", 1)[0]
    inner = inline_images(inner, base_dir)
    view = re.search(r'viewBox="([^"]+)"', svg).group(1)
    return (
        '<svg x="%s" y="%s" width="%s" height="%s" viewBox="%s" '
        'preserveAspectRatio="xMidYMid meet">%s</svg>' % (x, y, width, height, view, inner)
    )


def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def card(rear_svg, d):
    clear = d.get("clear") or {}
    clearance = d.get("clearance", 0)
    car = esc(d.get("car", ""))
    stroller = esc(d.get("stroller", ""))
    car_count = d.get("carCount", 85)
    stroller_count = d.get("strollerCount", 52)
    carrier_chip = (
        '<rect x="912" y="492" width="216" height="40" rx="20" fill="%s"/>'
        '<text x="1020" y="518" text-anchor="middle" font-family="Pretendard" font-size="14.5" '
        'font-weight="700" fill="%s">기내 캐리어까지 동시 적재</text>' % (BLUE_SOFT, BLUE)
    ) if d.get("carrierFit") else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1">
    <stop offset="0" stop-color="#F7F9FA"/><stop offset="0.55" stop-color="#F4F6F8"/><stop offset="1" stop-color="#EEF2F5"/>
  </linearGradient>
  <linearGradient id="studio" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FAFBFC"/><stop offset="1" stop-color="#F1F4F7"/>
  </linearGradient>
</defs>
<rect width="{W}" height="{H}" fill="url(#bg)"/>

<!-- 브랜드 -->
<g>
  <rect x="64" y="52" width="56" height="56" rx="18" fill="#FFFFFF" stroke="{LINE}"/>
  <g transform="translate(78,66) scale(1.2)" fill="none" stroke="{TEAL}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 14h18"/><path d="M21 14v-3.2a2 2 0 0 0-1.4-1.9l-3.1-1-1.9-2.4a2 2 0 0 0-1.6-.8H8.6a2 2 0 0 0-1.7 1l-1.2 2-1.4.7A2 2 0 0 0 3 9.9V14"/>
    <circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/>
  </g>
  <text x="138" y="80" font-family="Pretendard" font-size="30" font-weight="800" letter-spacing="-0.8" fill="{INK}">트렁크핏</text>
  <text x="139" y="104" font-family="Pretendard" font-size="15" font-weight="500" fill="{MUTED}">유모차 적재 도면</text>
</g>

<!-- 헤드라인 -->
<text x="62" y="218" font-family="Pretendard" font-size="58" font-weight="800" letter-spacing="-2.6" fill="{INK}">이 차 트렁크에</text>
<text x="62" y="288" font-family="Pretendard" font-size="58" font-weight="800" letter-spacing="-2.6" fill="{INK}">이 유모차, <tspan fill="{TEAL}">들어갈까?</tspan></text>

<!-- 설명 -->
<text x="64" y="344" font-family="Pretendard" font-size="19" font-weight="500" fill="{MUTED}">차종을 고르면 트렁크 도면 위에 접은 유모차를 그려</text>
<text x="64" y="372" font-family="Pretendard" font-size="19" font-weight="500" fill="{MUTED}">적재 여부와 남는 공간을 cm 단위로 판정합니다</text>

<!-- 숫자 -->
<g font-family="Pretendard" fill="{MUTED}">
  <text x="64" y="458" font-size="16" font-weight="500"><tspan font-size="26" font-weight="800" fill="{INK}">{car_count}</tspan> 차종 실측</text>
  <text x="228" y="458" font-size="16" font-weight="500"><tspan font-size="26" font-weight="800" fill="{INK}">{stroller_count}</tspan> 유모차 공식 치수</text>
  <text x="468" y="458" font-size="16" font-weight="500"><tspan font-size="26" font-weight="800" fill="{INK}">6</tspan> 방향 회전</text>
</g>
<text x="64" y="542" font-family="Pretendard" font-size="16" font-weight="700" fill="{TEAL}">listen-drim.github.io/trunk-fit</text>

<!-- 도면 카드 -->
<rect x="628" y="56" width="514" height="530" rx="28" fill="#E9EDF1" opacity="0.55"/>
<rect x="624" y="50" width="514" height="530" rx="28" fill="#FFFFFF" stroke="{LINE}"/>
<rect x="652" y="70" width="86" height="30" rx="15" fill="{INK}"/>
<text x="695" y="98" text-anchor="middle" font-family="Pretendard" font-size="13" font-weight="700" fill="#FFFFFF">뒤에서 보기</text>
<text x="1102" y="98" text-anchor="end" font-family="Pretendard" font-size="13" font-weight="600" fill="{MUTED}">{car} · {stroller}</text>
{rear_svg}
<text x="881" y="472" text-anchor="middle" font-family="Pretendard" font-size="13" font-weight="500" fill="{MUTED}">트렁크 뒤에서 본 모습 · 접은 유모차 실측 cm</text>

<!-- 판정 -->
<rect x="646" y="492" width="94" height="40" rx="20" fill="{EMERALD_SOFT}"/>
<text x="693" y="518" text-anchor="middle" font-family="Pretendard" font-size="15" font-weight="700" fill="{EMERALD}">여유 적재</text>
<rect x="750" y="492" width="146" height="40" rx="20" fill="{TEAL_SOFT}"/>
<text x="823" y="518" text-anchor="middle" font-family="Pretendard" font-size="15" font-weight="700" fill="{TEAL}">최소 +{clearance}cm</text>
{carrier_chip}
<text x="881" y="558" text-anchor="middle" font-family="Pretendard" font-size="12.5" font-weight="500" fill="{MUTED}">가로 +{clear.get("w", 0)} · 세로 +{clear.get("d", 0)} · 높이 +{clear.get("h", 0)}cm</text>
</svg>'''


def main():
    src_dir = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/og"
    out = sys.argv[2] if len(sys.argv) > 2 else "og-image.png"
    data = json.load(open(os.path.join(src_dir, "og-data.json"), encoding="utf-8")) \
        if os.path.exists(os.path.join(src_dir, "og-data.json")) else {}
    rear = load_diagram(os.path.join(src_dir, "rear.svg"), 656, 104, 450, 340, ROOT)
    svg = card(rear, data)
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
