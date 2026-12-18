#!/usr/bin/env python3
"""2×2 추가 짐 시트(캐리어·기저귀 가방·접이식 웨건) → 12종 컷아웃(v3.32)
+ 세워진 캐리어 탑뷰 단독 컷(v3.34).

사용: python3 tools/prep-cargo.py                # 시트 3장 + 세우기 탑뷰
      python3 tools/prep-cargo.py --standing-only # 세우기 탑뷰 1종만(기존 12종은 그대로)
  원본: downloads/cargo-sheet-{suitcase|bag|wagon}.png (1024×1024, 순백 배경)
    좌상 front(세운 정면) · 우상 side(세운 측면) · 좌하 flat(눕힘) · 우하 top(위에서 본 모습)
  세우기 탑뷰 원본: downloads/cargo-suitcase-top-standing.png (1152×864, 순백 배경)
    캐리어를 세웠을 때 위에서 내려다본 상단면(폭×깊이 = 40×23 비율) → topStanding

  prep-stroller-types.py 와 같은 방식(테두리와 이어진 '순백'만 지워 내부 하이라이트 보존 →
  1px 침식 + 알파 블러 → 흰 배경 합성 되돌리기(unpremultiply over white))으로 누끼를 따고,
  침식 마스크로 bbox 를 잡아 타이트 크롭한다.
  셀 경계는 시트의 빈 행·열(gap) 한가운데 — 이웃 그림과 겹치지 않는다.
  출력: assets/cargo-{suitcase|bag|wagon}-{front|side|flat|top}.webp (+ tools/cargo-cutouts.json)
        기존 assets/wagon.webp 도 접힌 정면(cargo-wagon-front)으로 갱신한다.
"""
import json
import os
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(os.path.dirname(ROOT))
ASSETS = os.path.join(ROOT, "assets")
DOWNLOADS = os.path.join(WORKSPACE, "downloads")

# 시트별 셀 경계 — 빈 행·열 gap 한가운데 (2026-12-18 실측)
SHEETS = [
    # key, 파일, X 경계(왼|오), Y 경계(위|아래)
    ("suitcase", "cargo-sheet-suitcase.png", [0, 545, 1024], [0, 520, 1024]),
    ("bag", "cargo-sheet-bag.png", [0, 516, 1024], [0, 558, 1024]),
    ("wagon", "cargo-sheet-wagon.png", [0, 563, 1024], [0, 631, 1024]),
]
# 셀 위치 → 뷰 이름: (행, 열) = (위/아래, 왼/오)
CELLS = [(0, 0, "front"), (0, 1, "side"), (1, 0, "flat"), (1, 1, "top")]
MAX_W = 480
# v3.34 — 세워진 캐리어를 위에서 본 단독 원본(시트 아님) — (출력 키, downloads 파일, kind, view)
STANDING = [
    ("cargo-suitcase-top-standing", "cargo-suitcase-top-standing.png", "suitcase", "topStanding"),
]


def flood_edges(mask_img, hole_min=30):
    """테두리와 이어진 순백 + 손잡이 구멍처럼 '둘러싸인' 큰 순백 성분도 배경으로 지운다.
    (가방 손잡이·끈 사이, 웨건 프레임 틈으로 비치는 흰 배경 — 하이라이트는 이보다 작거나 순백이 아니다)"""
    from collections import deque
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    arr = np.asarray(mask_img).copy()
    seen = np.zeros((h, w), dtype=bool)
    for y in range(h):
        for x in range(w):
            if arr[y, x] == 255 and not seen[y, x]:
                q = deque([(y, x)])
                seen[y, x] = True
                pix = []
                while q:
                    cy, cx = q.popleft()
                    pix.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and arr[ny, nx] == 255 and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
                if len(pix) >= hole_min:
                    for cy, cx in pix:
                        arr[cy, cx] = 128
    return arr == 128


def cutout_layers(im):
    """순백 배경 누끼 — (am_soft 알파, 흰 합성 되돌린 rgb, bbox 복원 마스크). prep-stroller-types 와 같은 방식."""
    a = np.asarray(im).astype(int)
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 246) & ((mx - mn) <= 6)          # 순백 + 거의 흰색(링잉)
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)                      # 테두리와 이어진 배경만 제거
    alpha = np.where(removed, 0, 255).astype(np.uint8)
    am_full = Image.fromarray(alpha, "L")
    am_er = am_full.filter(ImageFilter.MinFilter(3))  # 1px 침식 — 흰 프린지 제거
    am_soft = am_er.filter(ImageFilter.GaussianBlur(0.6))
    a_soft = np.asarray(am_soft).astype(float) / 255.0

    # 흰 배경 합성 되돌리기 — 반투명 가장자리의 흰 테두리 제거
    rgb = np.asarray(im).astype(float)
    safe = np.clip(a_soft, 0.12, 1.0)[:, :, None]
    fg = np.clip((rgb - 255.0 * (1.0 - safe)) / safe, 0, 255)
    edge = (a_soft > 0) & (a_soft < 0.995)
    out_rgb = np.where(edge[:, :, None], fg, rgb).round().astype(np.uint8)
    bbox_pad = am_er.filter(ImageFilter.MaxFilter(3))  # 침식으로 줄어든 bbox 복원
    return am_soft, out_rgb, bbox_pad


def save_cutout(am_soft, out_rgb, cell, bbox, name, kind, view):
    out = Image.fromarray(out_rgb, "RGB").convert("RGBA")
    out.putalpha(am_soft)
    out = out.crop((cell[0] + bbox[0], cell[1] + bbox[1], cell[0] + bbox[2], cell[1] + bbox[3]))
    if out.width > MAX_W:
        out = out.resize((MAX_W, round(out.height * MAX_W / out.width)), Image.LANCZOS)
    dst = os.path.join(ASSETS, name + ".webp")
    out.save(dst, "WEBP", quality=92, method=6)
    print("%-30s %4d×%-4d ratio %.3f  %5.1f KB" % (name, out.width, out.height,
                                                  out.width / out.height,
                                                  os.path.getsize(dst) / 1024))
    return {"src": "assets/" + name + ".webp", "w": out.width, "h": out.height,
            "ratio": round(out.width / out.height, 4), "kind": kind, "view": view}, dst


def process_sheet(key, fname, xb, yb):
    im = Image.open(os.path.join(DOWNLOADS, fname)).convert("RGB")
    am_soft, out_rgb, bbox_pad = cutout_layers(im)

    meta = {}
    for r, c, view in CELLS:
        cell = (xb[c], yb[r], xb[c + 1], yb[r + 1])
        bbox = bbox_pad.crop(cell).getbbox()
        if not bbox:
            raise SystemExit("empty cell %s/%s" % (key, view))
        name = "cargo-%s-%s" % (key, view)
        entry, dst = save_cutout(am_soft, out_rgb, cell, bbox, name, key, view)
        meta[name] = entry
        if key == "wagon" and view == "front":
            shutil.copyfile(dst, os.path.join(ASSETS, "wagon.webp"))
            print("  ↳ assets/wagon.webp 갱신")
    return meta


def process_standing(name, fname, kind, view):
    """v3.34 — 시트가 아닌 단독 원본 1장 → 컷아웃 1종."""
    im = Image.open(os.path.join(DOWNLOADS, fname)).convert("RGB")
    am_soft, out_rgb, bbox_pad = cutout_layers(im)
    bbox = bbox_pad.getbbox()
    if not bbox:
        raise SystemExit("empty standing image %s" % fname)
    entry, _ = save_cutout(am_soft, out_rgb, (0, 0), bbox, name, kind, view)
    return {name: entry}


def main():
    only_standing = "--standing-only" in os.sys.argv[1:]
    meta_path = os.path.join(ROOT, "tools", "cargo-cutouts.json")
    meta = {}
    if only_standing and os.path.exists(meta_path):
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
    else:
        for key, fname, xb, yb in SHEETS:
            meta.update(process_sheet(key, fname, xb, yb))
    for name, fname, kind, view in STANDING:
        meta.update(process_standing(name, fname, kind, view))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
