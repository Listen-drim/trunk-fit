#!/usr/bin/env python3
"""v3.39 휴대용 유모차 정면 컷아웃 교체 — 넓은 정면 시안에서 누끼.

사용: python3 tools/prep-stroller-compact-front.py
  원본: downloads/stroller-compact-front-wide.png (512×512, 순백 배경, 사용자 승인 시안)
  출력: assets/stroller-compact-front.webp (기존 9종과 같은 방식의 누끼·크롭)
        tools/stroller-cutouts.json 의 stroller-compact-front 항목 갱신

  prep-stroller-types.py 와 같은 기준:
   · 테두리와 이어진 '순백'만 지운다(안쪽 하이라이트 보존)
   · 1px 침식(MinFilter 3) + 알파 블러 0.6
   · 반투명 가장자리는 흰 배경 합성 되돌리기(unpremultiply over white)로 흰 테두리 제거
   · 침식 마스크를 1px 되돌린 bbox 로 크롭, 가로 420px 초과 시에만 축소
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SRC = os.path.join(os.path.dirname(os.path.dirname(ROOT)),
                   "downloads", "stroller-compact-front-wide.png")
NAME = "stroller-compact-front"
MAX_W = 420


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def main():
    im = Image.open(SRC).convert("RGB")
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 246) & ((mx - mn) <= 6)          # 순백 + 거의 흰색
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)                      # 테두리와 이어진 배경만 제거
    alpha = np.where(removed, 0, 255).astype(np.uint8)
    am_full = Image.fromarray(alpha, "L")
    am_er = am_full.filter(ImageFilter.MinFilter(3))  # 1px 침식 — 흰 테두리·잡티 제거
    am_soft = am_er.filter(ImageFilter.GaussianBlur(0.6))
    a_soft = np.asarray(am_soft).astype(float) / 255.0

    # 흰 배경 합성 되돌리기(unpremultiply over white)
    rgb = np.asarray(im).astype(float)
    safe = np.clip(a_soft, 0.12, 1.0)[:, :, None]
    fg = np.clip((rgb - 255.0 * (1.0 - safe)) / safe, 0, 255)
    edge = (a_soft > 0) & (a_soft < 0.995)
    out_rgb = np.where(edge[:, :, None], fg, rgb).round().astype(np.uint8)

    bbox_pad = am_er.filter(ImageFilter.MaxFilter(3))
    bbox = bbox_pad.getbbox()
    if not bbox:
        raise SystemExit("empty cutout")
    out = Image.fromarray(out_rgb, "RGB").convert("RGBA")
    out.putalpha(am_soft)
    out = out.crop(bbox)
    if out.width > MAX_W:
        out = out.resize((MAX_W, round(out.height * MAX_W / out.width)), Image.LANCZOS)
    dst = os.path.join(ASSETS, NAME + ".webp")
    out.save(dst, "WEBP", quality=92, method=6)
    print("%-24s %4d×%-4d ratio %.4f  %5.1f KB" % (NAME, out.width, out.height,
                                                   out.width / out.height,
                                                   os.path.getsize(dst) / 1024))

    meta_path = os.path.join(ROOT, "tools", "stroller-cutouts.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    meta[NAME] = {"src": "assets/" + NAME + ".webp", "w": out.width, "h": out.height,
                  "ratio": round(out.width / out.height, 4), "ko": "휴대용",
                  "view": "front", "type": "compact"}
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated tools/stroller-cutouts.json → ratio", meta[NAME]["ratio"])


if __name__ == "__main__":
    main()
