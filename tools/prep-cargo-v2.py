#!/usr/bin/env python3
"""v3.54 추가 짐 4컷 교체 — 승인된 v2 원본 4장에서 누끼 → assets/cargo-*.webp 덮어쓰기.

사용: python3 tools/prep-cargo-v2.py
  원본(downloads/, 승인 완료):
   · cargo-bag-front-v2.png      (1152×864)  기저귀 가방 정면  → cargo-bag-front.webp
   · cargo-wagon-front-v2.png    (832×1170)  접이식 웨건 세운 정면 → cargo-wagon-front.webp
   · cargo-wagon-top-v2.png      (1641×608)  접이식 웨건 세운 위(54×20 띠) → cargo-wagon-top.webp
   · cargo-suitcase-top-v2.png   (1248×832)  눕힌 캐리어 위(넓은 면 55×40) → cargo-suitcase-top.webp
  출력: assets/cargo-{bag-front,wagon-front,wagon-top,suitcase-top}.webp
        assets/wagon.webp ← cargo-wagon-front.webp 복사본(같은 파일 유지)
        tools/cargo-cutouts.json 의 4개 항목 갱신

  prep-stroller-twin.py 와 같은 기준:
   · 테두리와 이어진 '순백 + 옅은 회색 그림자'만 지운다(안쪽 하이라이트 보존)
   · 테두리와 끊긴 '닫힌 순백 배경 구멍'도 지운다(interior_holes):
       · bag-front      : 손잡이 아치 아래 · 좌우 스트랩 고리 안쪽 · 금속 후크(스냅훅) 틈
       · wagon-front    : 상단 손잡이 루프 · 프레임 X자 틈 · 휠 브래킷·포켓 안쪽
       · wagon-top      : 상단 손잡이 아치 아래 · 접힌 프레임 관 사이 · 하단 봉 틈
       · suitcase-top   : 오른쪽 손잡이와 몸통 사이 · 하단 손잡이와 몸통 사이
     v3.52 쌍둥이 기준(pure≥0.80 · mean≥249)은 금속 반사광이 많은 유모차용이라,
     이번 순백 배경 제품 컷은 Anti-aliased 얇은 틈까지 잡도록
     '면적 ≥ 80px · 순백(≥250) 비율 ≥ 0.20 · min(R,G,B) 평균 ≥ 230' 로 완화한다
     (4장 모두 육안 대조 — 걸러진 덩어리는 전부 배경이 비치는 구멍, 하이라이트 없음).
   · 1px 침식(MinFilter 3) + 알파 블러 0.6
   · 반투명 가장자리는 흰 배경 합성 되돌리기(unpremultiply over white)
   · 커진 마스크 bbox 로 크롭, 가장 긴 변이 MAX_DIM(480) 을 넘을 때만 축소
   · 어두운 청록 배경((18,40,46)) 점검 이미지 browser/v354-check-4cuts.png 생성
"""
import json
import os
import shutil
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
DL = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "downloads")
BROWSER = os.path.join(ROOT, "browser")

# key, 원본 파일, kind, view
SPECS = [
    ("cargo-bag-front", "cargo-bag-front-v2.png", "bag", "front"),
    ("cargo-wagon-front", "cargo-wagon-front-v2.png", "wagon", "front"),
    ("cargo-wagon-top", "cargo-wagon-top-v2.png", "wagon", "top"),
    ("cargo-suitcase-top", "cargo-suitcase-top-v2.png", "suitcase", "top"),
]
MAX_DIM = 480

# 닫힌 순백 배경 구멍 판정 기준(v3.54) — 얇은 틈은 가장자리 안티앨리어싱으로 순백 비율이 낮다.
HOLE_MIN_AREA = 80       # px
HOLE_MIN_PURE = 0.20     # min(R,G,B) >= 250 인 픽셀 비율
HOLE_MIN_MEAN = 230.0    # min(R,G,B) 평균


def flood_edges(mask_img):
    w, h = mask_img.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask_img.getpixel(seed) == 255:
            ImageDraw.floodfill(mask_img, seed, 128, thresh=0)
    return np.asarray(mask_img) == 128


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
    light = (mn >= 200) & ((mx - mn) <= 14)         # 순백 + 옅은 회색 그림자
    mask = Image.frombytes("L", (im.width, im.height), (light.astype(np.uint8) * 255).tobytes())
    removed = flood_edges(mask)                      # 테두리와 이어진 배경
    holes = interior_holes(a, light & ~removed)       # 닫힌 순백 배경 구멍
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


def check_sheet(placements):
    """어두운 청록 배경((18,40,46)) 합성 점검 이미지 — 2×2 큰 컷 + 원본 크기 비율 표기."""
    W, H = 1500, 1520
    sheet = Image.new("RGB", (W, H), (18, 40, 46))
    d = ImageDraw.Draw(sheet)
    cw, ch = W // 2, 500
    for i, (name, im) in enumerate(placements):
        cx = (i % 2) * cw
        cy = (i // 2) * ch
        r = min((cw - 60) / im.width, (ch - 90) / im.height, 1.0)
        w2, h2 = max(1, round(im.width * r)), max(1, round(im.height * r))
        t = im.resize((w2, h2), Image.LANCZOS)
        sheet.paste(t, (cx + (cw - w2) // 2, cy + 40 + (ch - 70 - h2) // 2), t)
        d.text((cx + 18, cy + 12), "%s  %dx%d  ratio %.3f" % (name, im.width, im.height,
                                                              im.width / im.height), fill=(230, 245, 245))
    # 100% 크롭(틈·손잡이 안쪽 확인): 각 컷 상단·하단 핵심 영역을 잘라 3행으로
    y0 = 2 * ch + 6
    d.text((18, y0), "detail crops (1:1) — handles / hooks / frame gaps / wheel pockets", fill=(230, 245, 245))
    x = 18
    smalls = []
    for name, im in placements:
        for label, frac_y in (("top", 0.0), ("mid", 0.38), ("bot", 0.62)):
            box = (0, int(im.height * frac_y), im.width, min(im.height, int(im.height * frac_y) + 105))
            smalls.append((name + ":" + label, im.crop(box)))
    y = y0 + 18
    for label, c in smalls:
        if x + c.width > W - 10:
            x = 18
            y += 118
        if y + c.height > H - 4:
            break
        sheet.paste(c, (x, y), c)
        x += c.width + 8
    os.makedirs(BROWSER, exist_ok=True)
    dst = os.path.join(BROWSER, "v354-check-4cuts.png")
    sheet.save(dst)
    return dst


def main():
    meta_path = os.path.join(ROOT, "tools", "cargo-cutouts.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    placements = []
    for name, fn, kind, view in SPECS:
        out, n_holes = cutout(os.path.join(DL, fn))
        if max(out.width, out.height) > MAX_DIM:
            r = MAX_DIM / max(out.width, out.height)
            out = out.resize((max(1, round(out.width * r)), max(1, round(out.height * r))), Image.LANCZOS)
        dst = os.path.join(ASSETS, name + ".webp")
        out.save(dst, "WEBP", quality=92, method=6)
        print("  %-26s 닫힌 순백 배경 구멍 %6d px 제거" % (fn, n_holes) if n_holes
              else "  %-26s 닫힌 순백 구멍 없음(그대로)" % fn)
        meta[name] = {"src": "assets/" + name + ".webp", "w": out.width, "h": out.height,
                      "ratio": round(out.width / out.height, 4), "kind": kind, "view": view}
        print("%-24s %4d×%-4d ratio %.4f  %5.1f KB" % (name, out.width, out.height,
                                                       out.width / out.height,
                                                       os.path.getsize(dst) / 1024))
        placements.append((name, out))
        if name == "cargo-wagon-front":
            shutil.copyfile(dst, os.path.join(ASSETS, "wagon.webp"))
            print("  ↳ assets/wagon.webp ← cargo-wagon-front.webp 복사")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated tools/cargo-cutouts.json → %d종" % len(meta))
    print("check image →", check_sheet(placements))


if __name__ == "__main__":
    main()
