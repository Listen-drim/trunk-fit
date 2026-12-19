#!/usr/bin/env python3
"""v3.57 — E안(SUV 측면 + 민트 적재) 브랜드 마크로 파비콘 파일을 굽는다:
favicon.ico(16·32·48 멀티) · favicon-48x48.png · apple-touch-icon.png(180).

- favicon.ico / favicon-48x48.png: 둥근 배경(rx=116) 그대로
- apple-touch-icon.png: iOS 모서리 마스킹에 맞춰 배경 <rect>만 rx=0(꽉 찬 사각)

사용: python3 tools/make-favicon.py
"""
from io import BytesIO
from pathlib import Path

import resvg_py
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

# E안 — SUV 측면 + 민트 적재 (사용자 승인 시안, index.html 인라인 SVG·downloads/icon-concept-e.png 원본과 동일)
SVG_E = (
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"512\" height=\"512\" viewBox=\"0 0 512 512\">"
    "  <defs>"
    "    <linearGradient id=\"bgE\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\">"
    "      <stop offset=\"0\" stop-color=\"#0F766E\"/>"
    "      <stop offset=\"1\" stop-color=\"#0B2338\"/>"
    "    </linearGradient>"
    "  </defs>"
    "  <rect width=\"512\" height=\"512\" rx=\"116\" fill=\"url(#bgE)\"/>"
    "  <path d=\"M74 334 L74 242 C74 214 96 196 124 196 L284 196 L334 252 L422 262 C438 264 448 276 448 292 L448 334 C448 346 438 354 426 354 L96 354 C84 354 74 346 74 334 Z\" fill=\"#FFFFFF\"/>"
    "  <rect x=\"98\" y=\"220\" width=\"114\" height=\"106\" rx=\"20\" fill=\"#0B2338\"/>"
    "  <rect x=\"114\" y=\"248\" width=\"82\" height=\"62\" rx=\"12\" fill=\"#34D399\"/>"
    "  <path d=\"M242 220 L278 220 L314 258 L242 258 Z\" fill=\"#0F766E\" opacity=\"0.22\"/>"
    "  <circle cx=\"152\" cy=\"360\" r=\"42\" fill=\"#0B2338\"/>"
    "  <circle cx=\"152\" cy=\"360\" r=\"18\" fill=\"#34D399\"/>"
    "  <circle cx=\"364\" cy=\"360\" r=\"42\" fill=\"#0B2338\"/>"
    "  <circle cx=\"364\" cy=\"360\" r=\"18\" fill=\"#34D399\"/>"
    "</svg>"
)

# apple-touch-icon 은 iOS 가 모서리를 마스킹하므로 꽉 찬 사각 배경(배경 rect만 rx=0)
SVG_APPLE = SVG_E.replace('rx="116"', 'rx="0"')


def render(svg: str, size: int) -> Image.Image:
    png = resvg_py.svg_to_bytes(svg_string=svg, width=size, height=size)
    return Image.open(BytesIO(png)).convert("RGBA")


def main() -> None:
    imgs = {s: render(SVG_E, s) for s in (16, 32, 48)}
    imgs[48].save(ROOT / "favicon-48x48.png", format="PNG", optimize=True)

    ico_path = ROOT / "favicon.ico"
    imgs[48].save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
        append_images=[imgs[32], imgs[16]],
    )

    apple = render(SVG_APPLE, 180)
    apple.save(ROOT / "apple-touch-icon.png", format="PNG", optimize=True)

    for name in ("favicon.ico", "favicon-48x48.png", "apple-touch-icon.png"):
        p = ROOT / name
        print(name, p.stat().st_size, "bytes")
    with Image.open(ico_path) as ico:
        print("favicon.ico sizes:", sorted(ico.info.get("sizes", [])))
    for name, expect in (("favicon-48x48.png", (48, 48)), ("apple-touch-icon.png", (180, 180))):
        with Image.open(ROOT / name) as im:
            assert im.size == expect, (name, im.size)
            print(name, im.size, im.mode)


if __name__ == "__main__":
    main()
