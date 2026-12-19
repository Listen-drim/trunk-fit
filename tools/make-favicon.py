#!/usr/bin/env python3
"""v3.56 — index.html 인라인 SVG 브랜드 마크(#0B2338 라운드 배경 + #34D399 트렁크·바퀴)로
실제 파비콘 파일을 굽는다: favicon.ico(16·32·48 멀티) · favicon-48x48.png · apple-touch-icon.png(180).

사용: python3 tools/make-favicon.py
"""
from io import BytesIO
from pathlib import Path

import resvg_py
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

# index.html <link rel="icon"> 인라인 SVG 와 동일한 도형·색
SVG_FAVICON = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>"
    "<rect width='100' height='100' rx='22' fill='#0B2338'/>"
    "<path d='M22 58h56M78 58V40' stroke='#34D399' stroke-width='6' fill='none' stroke-linecap='round'/>"
    "<circle cx='36' cy='68' r='7' fill='#34D399'/>"
    "<circle cx='64' cy='68' r='7' fill='#34D399'/>"
    "</svg>"
)

# apple-touch-icon 은 iOS 가 모서리를 마스킹하므로 꽉 찬 사각 배경(투명 모서리 없음)
SVG_APPLE = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>"
    "<rect width='100' height='100' fill='#0B2338'/>"
    "<path d='M22 58h56M78 58V40' stroke='#34D399' stroke-width='6' fill='none' stroke-linecap='round'/>"
    "<circle cx='36' cy='68' r='7' fill='#34D399'/>"
    "<circle cx='64' cy='68' r='7' fill='#34D399'/>"
    "</svg>"
)


def render(svg: str, size: int) -> Image.Image:
    png = resvg_py.svg_to_bytes(svg_string=svg, width=size, height=size)
    return Image.open(BytesIO(png)).convert("RGBA")


def main() -> None:
    imgs = {s: render(SVG_FAVICON, s) for s in (16, 32, 48)}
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
