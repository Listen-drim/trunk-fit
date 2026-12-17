#!/usr/bin/env python3
"""v3.18 위에서 보기(AI 스튜디오 탑뷰) 에셋 후처리.

사용: python3 tools/prep-plan-assets.py
  원본(순백 배경 사진) → assets/plan-trunk-*.webp (외곽 순백만 투명화, 800px 이하)
  · 트렁크 바닥 매트 사각형(open)을 원본 픽셀 기준으로 재서 정규화 좌표로 출력한다.
    앱은 이 open 사각형을 '차체 실측 폭 × 깊이'에 1:1로 맞추므로, 매트가 cm 좌표에 정확히 앉는다.

원본은 미니앱 폴더 밖(../trunk-fit-ai-src/plan/)에 둔다.
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SRC = os.path.join(os.path.dirname(ROOT), "trunk-fit-ai-src", "plan")

# key: (원본 파일, 바닥 매트 사각형(원본 픽셀, 좌상단·우하단), 최대 폭)
JOBS = {
    "plan-trunk-2hr": ("plan-trunk-2hr-src.png", (110, 225, 1145, 1085), 800),
    "plan-trunk-3hr": ("plan-trunk-3hr-src.png", (145, 150, 1006, 729), 800),
    "plan-trunk-sedan": ("plan-trunk-sedan-src.png", (105, 185, 915, 838), 800),
}


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


def prep(key, src_name, mat, max_w):
    src = os.path.join(SRC, src_name)
    im = Image.open(src).convert("RGB")
    sw, sh = im.size
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 246) & ((mx - mn) <= 6)          # 순백 배경만(차체 흰 도장은 남긴다)
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)
    alpha = np.where(removed, 0, 255).astype(np.uint8)
    am = Image.fromarray(alpha, "L").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    out = im.convert("RGBA")
    out.putalpha(am)

    bbox = am.getbbox() or (0, 0, sw, sh)
    out = out.crop(bbox)
    cw, ch = out.size
    scale = min(1.0, max_w / cw)
    if scale < 1.0:
        out = out.resize((round(cw * scale), round(ch * scale)), Image.LANCZOS)
    dst = os.path.join(ASSETS, key + ".webp")
    out.save(dst, "WEBP", quality=90, method=6)

    # 원본 픽셀 → 잘라낸·줄인 이미지 정규화 좌표
    x0, y0, x1, y1 = mat
    nx = [(x0 - bbox[0]) / cw, (y0 - bbox[1]) / ch, (x1 - x0) / cw, (y1 - y0) / ch]
    nx = [round(min(1.0, max(0.0, v)), 4) for v in nx]
    rec = {
        "src": "assets/" + key + ".webp",
        "w": out.size[0], "h": out.size[1],
        "open": {"x": nx[0], "y": nx[1], "w": nx[2], "h": nx[3]},
        "_kb": round(os.path.getsize(dst) / 1024, 1),
    }
    print(key, out.size, rec["open"], rec["_kb"], "KB")
    return rec


if __name__ == "__main__":
    res = {}
    for key, (src_name, mat, max_w) in JOBS.items():
        res[key] = prep(key, src_name, mat, max_w)
    print(json.dumps(res, ensure_ascii=False, indent=2))
