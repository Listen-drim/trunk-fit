#!/usr/bin/env python3
"""v3.51 쌍둥이 유모차(가로형) 전용 컷아웃 3종 — 승인된 3뷰에서 누끼.

사용: python3 tools/prep-stroller-twin.py
  원본(downloads/, 승인 완료):
   · stroller-twin-front.png    — 정면(세우기) 1152×864
   · stroller-twin-side.png     — 측면(90° 회전) 329×798
   · stroller-twin-flat-v2.png  — 윗모습(눕히기) 1478×672 (상단 중복 바 제거 최종본)
  출력: assets/stroller-twin-{front|side|flat}.webp
        tools/stroller-cutouts.json 의 stroller-twin-* 항목 갱신

  prep-stroller-trike.py 와 같은 기준:
   · 테두리와 이어진 '순백 + 옅은 회색 그림자'만 지운다(안쪽 하이라이트 보존)
   · 1px 침식(MinFilter 3) + 알파 블러 0.6
   · 반투명 가장자리는 흰 배경 합성 되돌리기(unpremultiply over white)
   · 커진 마스크 bbox 로 크롭, 정해진 MAX_W 초과 시에만 축소
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
DL = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "downloads")

# name, view, 원본 파일, 최대 가로 px
SPECS = [
    ("stroller-twin-front", "front", "stroller-twin-front.png", 460),
    ("stroller-twin-side", "side", "stroller-twin-side.png", 300),
    ("stroller-twin-flat", "flat", "stroller-twin-flat-v2.png", 560),
]


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def cutout(src_path):
    im = Image.open(src_path).convert("RGB")
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 200) & ((mx - mn) <= 14)         # 순백 + 옅은 회색 바닥 그림자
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
        raise SystemExit("empty cutout %s" % src_path)
    out = Image.fromarray(out_rgb, "RGB").convert("RGBA")
    out.putalpha(am_soft)
    out = out.crop(bbox)
    return out


def main():
    meta_path = os.path.join(ROOT, "tools", "stroller-cutouts.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    for name, view, fn, max_w in SPECS:
        out = cutout(os.path.join(DL, fn))
        if out.width > max_w:
            out = out.resize((max_w, round(out.height * max_w / out.width)), Image.LANCZOS)
        dst = os.path.join(ASSETS, name + ".webp")
        out.save(dst, "WEBP", quality=92, method=6)
        meta[name] = {"src": "assets/" + name + ".webp", "w": out.width, "h": out.height,
                      "ratio": round(out.width / out.height, 4), "ko": "쌍둥이",
                      "view": view, "type": "twin"}
        print("%-24s %4d×%-4d ratio %.4f  %5.1f KB" % (name, out.width, out.height,
                                                       out.width / out.height,
                                                       os.path.getsize(dst) / 1024))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated tools/stroller-cutouts.json → %d종" % len(meta))


if __name__ == "__main__":
    main()
