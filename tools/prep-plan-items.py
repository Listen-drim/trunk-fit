#!/usr/bin/env python3
"""v3.18 위에서 보기 — 적재물 윗면 컷아웃(유모차·캐리어).

원본 참고 사진(1000043701, 유모차+캐리어가 실린 트렁크 탑뷰)과
같은 구도로 AI 가 비운 빈 트렁크(plan-trunk-3hr-src)의 **차이**를 실루엣으로 써서
적재물만 오려 낸다(색이 아니라 차이 → 어두운 프레임도 남는다).

사용: python3 tools/prep-plan-items.py
  → assets/plan-stroller.webp, assets/plan-suitcase.webp (투명 배경)
"""
import os
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SRC = os.path.join(os.path.dirname(ROOT), "trunk-fit-ai-src", "plan")
REF = os.path.join(SRC, "plan-items-ref-src.png")     # 유모차 + 캐리어가 실린 참고 사진
EMPTY = os.path.join(SRC, "plan-trunk-3hr-src.png")   # 같은 구도의 빈 트렁크

THRESH = 26
# key: (ROI 좌상단, ROI 우하단, 씨앗점(오려 낼 물체 위), 최대 폭)
JOBS = {
    "plan-stroller": ((230, 390, 745, 965), (470, 800), 420),
    "plan-suitcase": ((690, 150, 1240, 545), (950, 330), 420),
}


def largest_component(mask, seed):
    """mask(bool HxW) → 씨앗과 이어진 덩어리만 True (1/4 축소 라벨링 후 복원)."""
    h, w = mask.shape
    k = 4
    small = mask[: h // k * k, : w // k * k].reshape(h // k, k, w // k, k).any(axis=(1, 3))
    lab = np.zeros(small.shape, np.int32)
    sx, sy = seed[0] // k, seed[1] // k
    if not small[sy, sx]:
        ys, xs = np.nonzero(small)
        if not len(ys):
            return mask
        d = (ys - sy) ** 2 + (xs - sx) ** 2
        sy, sx = ys[d.argmin()], xs[d.argmin()]
    q = deque([(sy, sx)])
    lab[sy, sx] = 1
    hh, ww = small.shape
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < hh and 0 <= nx < ww and small[ny, nx] and not lab[ny, nx]:
                lab[ny, nx] = 1
                q.append((ny, nx))
    big = np.repeat(np.repeat(lab.astype(bool), k, axis=0), k, axis=1)
    out = np.zeros((h, w), bool)
    out[: big.shape[0], : big.shape[1]] = big
    # 축소 마스크의 계단을 실루엣 안쪽으로 되돌린다(원본 해상도 마스크와 교집합 → 가장자리 선명)
    return out & mask


def fill_holes(mask):
    img = Image.fromarray(np.where(mask, 0, 255).astype(np.uint8), "L")
    ImageDraw.floodfill(img, (0, 0), 100, thresh=0)
    outside = np.asarray(img) == 100
    return mask | (~outside)


def cut(key, ref, diff, roi, seed, max_w):
    x0, y0, x1, y1 = roi
    m = diff[y0:y1, x0:x1] > THRESH
    comp = largest_component(m, (seed[0] - x0, seed[1] - y0))
    # 그림자 테두리(물체 바깥으로 번진 차이)를 3px 깎아 낸 뒤 1px 부풀려 다시 붙인다
    am = Image.fromarray((fill_holes(comp).astype(np.uint8) * 255), "L")
    am = am.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
    crop = ref.crop((x0, y0, x1, y1)).convert("RGBA")
    crop.putalpha(am)
    bbox = am.getbbox()
    if bbox:
        crop = crop.crop(bbox)
    if crop.width > max_w:
        crop = crop.resize((max_w, round(crop.height * max_w / crop.width)), Image.LANCZOS)
    dst = os.path.join(ASSETS, key + ".webp")
    crop.save(dst, "WEBP", quality=90, method=6)
    print(key, crop.size, round(os.path.getsize(dst) / 1024, 1), "KB")


if __name__ == "__main__":
    ref = Image.open(REF).convert("RGB")
    empty = Image.open(EMPTY).convert("RGB").resize(ref.size, Image.LANCZOS)
    diff = np.abs(np.asarray(ref).astype(int) - np.asarray(empty).astype(int)).max(axis=2)
    for key, (roi, seed, max_w) in JOBS.items():
        cut(key, ref, diff, roi, seed, max_w)
