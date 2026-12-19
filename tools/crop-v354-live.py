#!/usr/bin/env python3
"""v3.54 라이브 캡처 자르기 — shot-live-v354.js 가 찍은 390×844 뷰포트 PNG 에서 도면 패널만 남긴다.

사용: python3 tools/crop-v354-live.py [json] [dpr]
  입력: browser/v354-live.json (rows[].rect = 뷰포트 좌표) · browser/v354-live-*-vp.png
  출력: browser/v354-live-<cargo>-<view>-<rot>.png (패널 영역만)
"""
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BROWSER = os.path.join(ROOT, "browser")


def main():
    js = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BROWSER, "v354-live.json")
    dpr = float(sys.argv[2]) if len(sys.argv) > 2 else 2.0
    with open(js, encoding="utf-8") as f:
        data = json.load(f)
    made = 0
    for row in data["rows"]:
        vp = os.path.join(BROWSER, row["outName"].replace(".png", "-vp.png"))
        rect = row.get("rect")
        if not os.path.exists(vp) or not rect:
            print("skip", row["outName"])
            continue
        im = Image.open(vp)
        box = (max(0, round(rect["x"] * dpr)), max(0, round(rect["y"] * dpr)),
               min(im.width, round((rect["x"] + rect["width"]) * dpr)),
               min(im.height, round((rect["y"] + rect["height"]) * dpr)))
        if box[2] - box[0] < 40 or box[3] - box[1] < 40:
            print("small box", row["outName"], box)
            continue
        im.crop(box).save(os.path.join(BROWSER, row["outName"]))
        os.remove(vp)
        made += 1
    print("cropped", made, "of", len(data["rows"]))


if __name__ == "__main__":
    main()
