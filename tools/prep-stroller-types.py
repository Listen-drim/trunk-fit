#!/usr/bin/env python3
"""3×3 유모차 원본(JPG) → 타입(디럭스/절충형/휴대용) × 뷰(정면/측면/눕힘) 9종 컷아웃.

사용: python3 tools/prep-stroller-types.py
  원본: attachments/2026-12-18/1000043712-...jpg (1254×1254, 순백 배경)
    1행 세이지 그린 = 디럭스(deluxe) · 2행 샌드 베이지 = 절충형(mid) · 3행 스틸 블루 = 휴대용(compact)
    1열 세운 정면(front) · 2열 세운 측면(side) · 3열 눕힌 모습(flat)

  prep-assets.py 와 같은 방식(테두리와 이어진 '순백'만 지운다 → 안쪽 하이라이트 보존,
  1px 침식 + 알파 블러)으로 누끼를 따고, 침식 마스크로 bbox 를 잡아 회색 잔여물·JPEG 잡티를 잘라낸다.
  출력: assets/stroller-{deluxe|mid|compact}-{front|side|flat}.webp  (+ tools/stroller-cutouts.json 에 실제 비율 기록)
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SRC = os.path.join(os.path.dirname(os.path.dirname(ROOT)),
                   "attachments", "2026-12-18", "1000043712-1bd2dacc496e4e7e91344e062019d953.jpg")

ROWS = [("deluxe", "디럭스"), ("mid", "절충형"), ("compact", "휴대용")]
COLS = ["front", "side", "flat"]
# 셀 경계 — 원본에서 이웃 유모차와 겹치지 않는 지점(내용 bbox 사이 중간값)
XB = [0, 441, 770, 1254]
YB = [0, 496, 915, 1254]
MAX_W = {"front": 420, "side": 300, "flat": 560}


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
    light = (mn >= 246) & ((mx - mn) <= 6)          # 순백 + 거의 흰색(JPEG 링잉)
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)                      # 테두리와 이어진 배경만 제거
    alpha = np.where(removed, 0, 255).astype(np.uint8)
    am_full = Image.fromarray(alpha, "L")
    am_er = am_full.filter(ImageFilter.MinFilter(3))  # 1px 침식 — 흰 테두리·잡티 제거
    am_soft = am_er.filter(ImageFilter.GaussianBlur(0.6))
    a_soft = np.asarray(am_soft).astype(float) / 255.0

    # 흰 배경 합성 되돌리기(unpremultiply over white) — 반투명 가장자리에 남은 흰 테두리를 지운다.
    #  원본 = 전경*a + 255*(1-a)  →  전경 = (원본 - 255*(1-a)) / a
    rgb = np.asarray(im).astype(float)
    safe = np.clip(a_soft, 0.12, 1.0)[:, :, None]
    fg = np.clip((rgb - 255.0 * (1.0 - safe)) / safe, 0, 255)
    edge = (a_soft > 0) & (a_soft < 0.995)
    out_rgb = np.where(edge[:, :, None], fg, rgb).round().astype(np.uint8)

    bbox_pad = am_er.filter(ImageFilter.MaxFilter(3))  # 1px 침식으로 줄어든 bbox 를 되돌린다(잘림 방지)

    meta = {}
    for r, (tkey, tko) in enumerate(ROWS):
        for c, view in enumerate(COLS):
            cell = (XB[c], YB[r], XB[c + 1], YB[r + 1])
            er = bbox_pad.crop(cell)
            bbox = er.getbbox()
            if not bbox:
                raise SystemExit("empty cell " + tkey + "/" + view)
            out = Image.fromarray(out_rgb, "RGB").convert("RGBA")
            out.putalpha(am_soft)
            out = out.crop((cell[0] + bbox[0], cell[1] + bbox[1], cell[0] + bbox[2], cell[1] + bbox[3]))
            if out.width > MAX_W[view]:
                out = out.resize((MAX_W[view], round(out.height * MAX_W[view] / out.width)), Image.LANCZOS)
            name = "stroller-%s-%s" % (tkey, view)
            dst = os.path.join(ASSETS, name + ".webp")
            out.save(dst, "WEBP", quality=92, method=6)
            meta[name] = {"src": "assets/" + name + ".webp", "w": out.width, "h": out.height,
                          "ratio": round(out.width / out.height, 4), "ko": tko, "view": view, "type": tkey}
            print("%-24s %4d×%-4d ratio %.3f  %5.1f KB" % (name, out.width, out.height,
                                                         out.width / out.height,
                                                         os.path.getsize(dst) / 1024))
    with open(os.path.join(ROOT, "tools", "stroller-cutouts.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
