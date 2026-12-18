#!/usr/bin/env python3
"""AI 에셋 후처리 — 바깥 흰 배경 누끼(내부 흰색 보존) + 경량 WebP.

사용: python3 tools/prep-assets.py
  AI 원본(PNG, 순백 배경) → assets/*.webp (투명 배경, 920px 이하)
  · 트렁크 차체: 테두리와 이어진 '순백'만 지운다(차체의 흰 도장은 남는다) + 1px 침식
  · 적재물: 테두리와 이어진 '중성 밝은 회색'(배경+바닥 그림자)까지 지운다
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SRC = os.path.join(os.path.dirname(ROOT), "trunk-fit-ai-src")  # AI 원본 PNG(미니앱 폴더 밖)

TRUNKS = ["trunk-suvM", "trunk-suvS", "trunk-sedan", "trunk-van", "trunk-kei", "trunk-hatch"]
ITEMS = {
    "stroller-rear": "stroller-rear",
    "stroller": "stroller-front",
    "suitcase": "suitcase",
    "bag": "bag",
    "wagon": "wagon",
}


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def cut(name, out_name, pure_white, max_w=920, erode=True):
    src = os.path.join(SRC, name + ".png")
    im = Image.open(src).convert("RGB")
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    if pure_white:
        light = (mn >= 246) & ((mx - mn) <= 6)
    else:
        light = (mn >= 168) & ((mx - mn) <= 26)
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)
    alpha = np.where(removed, 0, 255).astype(np.uint8)
    am = Image.fromarray(alpha, "L")
    if erode:
        am = am.filter(ImageFilter.MinFilter(3))
        am = am.filter(ImageFilter.GaussianBlur(0.6))
    out = im.convert("RGBA")
    out.putalpha(am)
    bbox = am.getbbox()
    if bbox:
        out = out.crop(bbox)
    if out.width > max_w:
        out = out.resize((max_w, round(out.height * max_w / out.width)), Image.LANCZOS)
    dst = os.path.join(ASSETS, out_name + ".webp")
    out.save(dst, "WEBP", quality=92, method=6)
    print(out_name, out.size, round(os.path.getsize(dst) / 1024, 1), "KB")
    return out


if __name__ == "__main__":
    # 인자로 이름을 주면 그 항목만 다시 만든다 — 예: python3 tools/prep-assets.py trunk-hatch
    only = set(sys.argv[1:])
    for t in TRUNKS:
        if not only or t in only:
            cut(t, t, pure_white=True, max_w=920)
    for src, dst in ITEMS.items():
        if not only or src in only or dst in only:
            cut(src, dst, pure_white=False, max_w=600)
