#!/usr/bin/env python3
"""v3.43 트라이크 전용 컷아웃 3종 — 확정 3뷰 시트에서 누끼.

사용: python3 tools/prep-stroller-trike.py
  원본:
   · downloads/stroller-trike-sheet-v2.png (1728×576, 3분할 시트)
       왼쪽 1/3 = 세운 정면(front) · 가운데 1/3 = 세운 측면(side)
   · downloads/stroller-trike-top.png (1024×1024, 순백 배경)
       윗모습(위에서 본 상단) = flat
  출력: assets/stroller-trike-{front|side|flat}.webp
        tools/stroller-cutouts.json 의 stroller-trike-* 항목 갱신

  기존 prep-stroller-*.py 와 같은 기준:
   · 테두리와 이어진 '순백 + 옅은 회색 바닥 그림자'만 지운다(안쪽 하이라이트 보존)
     — 트라이크 시트는 바퀴 아래 연한 회색 그림자가 깔려 있어 순백(246)만 지우면
       그림자 띠가 컷에 남는다. 채도 낮은 밝은 회색(최소채널 200↑·채널차 14↓)까지
       테두리 flood-fill 로 지운다(샴페인골드·검정 부품은 채도/밝기 조건에 걸리지 않는다).
   · 1px 침식(MinFilter 3) + 알파 블러 0.6
   · 반투명 가장자리는 흰 배경 합성 되돌리기(unpremultiply over white)로 흰 테두리 제거
   · 침식 마스크를 1px 되돌린 bbox 로 크롭, 정해진 MAX_W 초과 시에만 축소
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
DL = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "downloads")
SHEET = os.path.join(DL, "stroller-trike-sheet-v2.png")
TOP = os.path.join(DL, "stroller-trike-top.png")

# name, view, 원본, 자를 영역(비율 0~1, None 이면 전체), 최대 가로 px
SPECS = [
    ("stroller-trike-front", "front", SHEET, (0.0, 0.0, 1 / 3, 1.0), 420),
    ("stroller-trike-side", "side", SHEET, (1 / 3, 0.0, 2 / 3, 1.0), 300),
    ("stroller-trike-flat", "flat", TOP, None, 420),
]


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def cutout(src_path, box):
    im = Image.open(src_path).convert("RGB")
    if box is not None:
        W, H = im.size
        im = im.crop((round(box[0] * W), round(box[1] * H), round(box[2] * W), round(box[3] * H)))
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
    for name, view, src, box, max_w in SPECS:
        out = cutout(src, box)
        if out.width > max_w:
            out = out.resize((max_w, round(out.height * max_w / out.width)), Image.LANCZOS)
        dst = os.path.join(ASSETS, name + ".webp")
        out.save(dst, "WEBP", quality=92, method=6)
        meta[name] = {"src": "assets/" + name + ".webp", "w": out.width, "h": out.height,
                      "ratio": round(out.width / out.height, 4), "ko": "트라이크",
                      "view": view, "type": "trike"}
        print("%-24s %4d×%-4d ratio %.4f  %5.1f KB" % (name, out.width, out.height,
                                                       out.width / out.height,
                                                       os.path.getsize(dst) / 1024))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated tools/stroller-cutouts.json → %d종" % len(meta))


if __name__ == "__main__":
    main()
