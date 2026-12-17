#!/usr/bin/env python3
"""트렁크 개구부 측정 v2 — 중심 행/열의 '어두운 연속 구간'으로 개구부 사각형을 잡는다.
(열린 테일게이트 안쪽 판이 어두운 세단에서도 트렁크 입구를 고른다)"""
import os
import sys
import json

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
DEBUG = os.path.join(ROOT, "shots")
LUM = 78


def dark_row_runs(px, w, y, x_center):
    runs = []
    start = None
    for x in range(w):
        r, g, b = px[x, y]
        d = (r * 299 + g * 587 + b * 114) // 1000 < LUM
        if d and start is None:
            start = x
        elif not d and start is not None:
            runs.append((start, x - 1))
            start = None
    if start is not None:
        runs.append((start, w - 1))
    # 중심을 포함하는 구간
    for a, b in runs:
        if a - 2 <= x_center <= b + 2:
            return a, b
    return None


def measure(name):
    path = os.path.join(ASSETS, name)
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = im.load()
    xc = w // 2
    rows = []
    for y in range(h):
        r = dark_row_runs(px, w, y, xc)
        if r and (r[1] - r[0]) > 0.24 * w:
            rows.append((y, r[0], r[1]))
    # 연속 블록으로 묶기
    blocks = []
    cur = []
    for item in rows:
        if cur and item[0] != cur[-1][0] + 1:
            blocks.append(cur)
            cur = []
        cur.append(item)
    if cur:
        blocks.append(cur)
    # 바닥(개구부 하단)이 아래쪽에 있는 블록 = 트렁크 입구
    cands = [b for b in blocks if b[-1][0] > 0.5 * h and b[-1][0] < 0.9 * h]
    if not cands:
        cands = blocks
    block = max(cands, key=lambda b: b[-1][0])
    y0, y1 = block[0][0], block[-1][0]
    # 좌우는 블록 안에서 가장 넓은 행 기준
    widest = max(block, key=lambda it: it[2] - it[1])
    x0, x1 = widest[1], widest[2]
    # 위쪽으로 갈수록 좁아지는 테두리(실링)를 반영해 상단 5%는 여유를 준다
    out = {
        "file": name, "size": [w, h],
        "open": {"x": round(x0 / w, 4), "y": round(y0 / h, 4),
                 "w": round((x1 - x0) / w, 4), "h": round((y1 - y0) / h, 4)},
        "aspect": round((x1 - x0) / (y1 - y0), 3),
        "px": [x0, y0, x1, y1],
    }
    dbg = im.copy()
    d = ImageDraw.Draw(dbg)
    d.rectangle([x0, y0, x1, y1], outline=(0, 200, 255), width=3)
    d.line([xc - 14, y0 - 10, xc + 14, y0 - 10], fill=(255, 0, 0), width=3)
    for frac in (0.25, 0.5, 0.75):
        d.line([0, h * frac, w, h * frac], fill=(255, 0, 255), width=1)
    os.makedirs(DEBUG, exist_ok=True)
    dbg.save(os.path.join(DEBUG, "measure2-" + name))
    print(json.dumps(out, ensure_ascii=False))
    return out


if __name__ == "__main__":
    res = []
    for f in sorted(os.listdir(ASSETS)):
        if f.startswith("trunk-") and f.endswith(".webp"):
            res.append(measure(f))
    with open(os.path.join(ROOT, "tools", "trunk-openings.json"), "w") as fp:
        json.dump(res, fp, ensure_ascii=False, indent=2)
