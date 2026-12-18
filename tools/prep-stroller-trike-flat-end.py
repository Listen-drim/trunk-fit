#!/usr/bin/env python3
"""v3.46 트라이크 눕힘 90° 회전 끝면 컷아웃 — downloads/stroller-trike-flat-end-v2.png 누끼.

사용: python3 tools/prep-stroller-trike-flat-end.py
  원본: downloads/stroller-trike-flat-end-v2.png (429×613, 순백 배경 + 바닥 그림자)
  출력: assets/stroller-trike-flat-end.webp
        tools/stroller-cutouts.json 의 stroller-trike-flat-end 항목 갱신

  기존 prep-stroller-trike.py 와 같은 기준이되, 이 원본은 바닥 그림자가 더 짙어
  (가운데 최저 밝기 ~122, 채널차 ≤5) 흰 배경(최소채널 200↑)만으로는 그림자 띠가 남는다.
  그래서 배경 판정을 '밝고 무채색(평균 밝기 ≥122 · 채널차 ≤12)'으로 넓혀 테두리 flood-fill 로
  그림자까지 지운다. 트라이크 부품(검정 프레임·패브릭 밝기 <100, 샴페인골드 손잡이 채널차 32↑)은
  이 조건에 걸리지 않아 안쪽 재질은 보존된다.
  이후 기존 파이프라인과 동일: 1px 침식(MinFilter 3) + 알파 블러 0.6 +
  반투명 가장자리 흰 배경 되돌리기(unpremultiply over white) + bbox 크롭.
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
DL = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "downloads")
SRC = os.path.join(DL, "stroller-trike-flat-end-v2.png")
NAME = "stroller-trike-flat-end"
MAX_W = 420


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def cutout(src_path):
    im = Image.open(src_path).convert("RGB")
    a = np.asarray(im).astype(int)
    lum = a.mean(axis=2)
    sat = a.max(axis=2) - a.min(axis=2)
    light = (lum >= 122) & (sat <= 12)               # 순백 + 짙은 바닥 그림자(무채색 밝은 회색)
    mask = Image.frombytes("L", im.size, (light.astype(np.uint8) * 255).tobytes())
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
        raise SystemExit("empty cutout %s" % src_path)
    out = Image.fromarray(out_rgb, "RGB").convert("RGBA")
    out.putalpha(am_soft)
    out = out.crop(bbox)
    return out


def main():
    meta_path = os.path.join(ROOT, "tools", "stroller-cutouts.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    out = cutout(SRC)
    if out.width > MAX_W:
        out = out.resize((MAX_W, round(out.height * MAX_W / out.width)), Image.LANCZOS)
    dst = os.path.join(ASSETS, NAME + ".webp")
    out.save(dst, "WEBP", quality=92, method=6)
    meta[NAME] = {"src": "assets/" + NAME + ".webp", "w": out.width, "h": out.height,
                  "ratio": round(out.width / out.height, 4), "ko": "트라이크",
                  "view": "flatEnd", "type": "trike"}
    print("%-24s %4d×%-4d ratio %.4f  %5.1f KB" % (NAME, out.width, out.height,
                                                   out.width / out.height,
                                                   os.path.getsize(dst) / 1024))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated tools/stroller-cutouts.json → %d종" % len(meta))


if __name__ == "__main__":
    main()
