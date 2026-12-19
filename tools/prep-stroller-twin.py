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
   · v3.52 — 테두리와 끊긴 '닫힌 순백 배경 구멍'도 지운다(interior_holes):
       · front: 핸들바 아치 아래·캐노피 양옆의 큰 흰 덩어리 2곳
       · side : 뒷바퀴 살 안쪽의 흰 삼각형 2곳
       · flat : 해당 없음(반사광만 있어 그대로)
     은색 프레임 반사광(밝지만 순백 비율이 낮고 회색조)은 건드리지 않도록
     '순백 비율 ≥ 0.80 · 평균 밝기 ≥ 249 · 넓이 ≥ 100px' 덩어리만 고른다.
   · 1px 침식(MinFilter 3) + 알파 블러 0.6
   · 반투명 가장자리는 흰 배경 합성 되돌리기(unpremultiply over white)
   · 커진 마스크 bbox 로 크롭, 정해진 MAX_W 초과 시에만 축소
"""
import json
import os
from collections import deque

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


# 닫힌 순백 배경 구멍 판정 기준(v3.52) — 은색 프레임 반사광(순백 비율 0.0~0.62 · 평균 202~247)과 분리된다.
HOLE_MIN_AREA = 100       # px
HOLE_MIN_PURE = 0.80      # min(R,G,B) >= 250 인 픽셀 비율
HOLE_MIN_MEAN = 249.0     # min(R,G,B) 평균


def interior_holes(a, light):
    """테두리와 이어지지 않은(닫힌) light 덩어리 중 순백 배경만 골라 True 로 표시."""
    h, w = light.shape
    seen = ~light.copy()
    holes = np.zeros((h, w), dtype=bool)
    for sy in range(h):
        for sx in np.where(light[sy] & ~seen[sy])[0]:
            if seen[sy, sx]:
                continue
            q = deque([(sy, int(sx))])
            seen[sy, sx] = True
            comp = []
            while q:
                y, x = q.popleft()
                comp.append((y, x))
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and light[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) < HOLE_MIN_AREA:
                continue
            ys = np.array([c[0] for c in comp])
            xs = np.array([c[1] for c in comp])
            mn = a[ys, xs].min(axis=1)
            if float((mn >= 250).mean()) >= HOLE_MIN_PURE and float(mn.mean()) >= HOLE_MIN_MEAN:
                holes[ys, xs] = True
    return holes


def cutout(src_path):
    im = Image.open(src_path).convert("RGB")
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 200) & ((mx - mn) <= 14)         # 순백 + 옅은 회색 바닥 그림자
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)                      # 테두리와 이어진 배경
    holes = interior_holes(a, light & ~removed)       # v3.52 — 닫힌 순백 배경 구멍
    removed = removed | holes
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
    return out, int(holes.sum())


def main():
    meta_path = os.path.join(ROOT, "tools", "stroller-cutouts.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    for name, view, fn, max_w in SPECS:
        out, n_holes = cutout(os.path.join(DL, fn))
        if out.width > max_w:
            out = out.resize((max_w, round(out.height * max_w / out.width)), Image.LANCZOS)
        dst = os.path.join(ASSETS, name + ".webp")
        out.save(dst, "WEBP", quality=92, method=6)
        print("  %-22s 닫힌 순백 배경 구멍 %d px 제거" % (fn, n_holes) if n_holes else "  %-22s 닫힌 순백 구멍 없음(그대로)" % fn)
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
