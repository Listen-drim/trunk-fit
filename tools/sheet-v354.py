#!/usr/bin/env python3
"""v3.54 콘택트 시트 — sheet-v353.js 가 만든 도면 20장을 뒤/위 두 장으로 묶는다.

사용: python3 tools/sheet-v354.py [json] [outPrefix]
  입력: browser/v354-cargo-sheet.json (+ browser/v354-cargo-{rear|top}-{id}-{0|90}.png)
  출력: browser/v354-cargo-rear-sheet.png · browser/v354-cargo-top-sheet.png
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BROWSER = os.path.join(ROOT, "browser")
FONT = "/workspace/.fonts/Pretendard-Bold.ttf"
FONT_R = "/workspace/.fonts/Pretendard-Regular.ttf"

NAMES = {"carry20": "20인치 기내", "carry24": "24인치 중형", "carry28": "28인치 대형",
         "diaper-bag": "기저귀 가방", "wagon": "접이식 웨건"}
VIEW_KO = {"rear": "뒤에서 보기", "plan": "위에서 보기"}


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def compose(view, jobs, prefix):
    cells = []
    for j in jobs:
        if j["view"] != view:
            continue
        path = os.path.join(BROWSER, j["outName"])
        if not os.path.exists(path):
            continue
        cells.append((j, Image.open(path).convert("RGB")))
    if not cells:
        raise SystemExit("no cells for " + view)
    cw = max(im.width for _, im in cells)
    ch = max(im.height for _, im in cells)
    pad, head = 16, 46
    colw = cw + pad * 2
    rowh = ch + head + pad
    W = colw * 2
    H = 64 + rowh * ((len(cells) + 1) // 2)
    sheet = Image.new("RGB", (W, H), (244, 247, 250))
    d = ImageDraw.Draw(sheet)
    f_title = font(FONT, 28)
    f_head = font(FONT, 20)
    f_sub = font(FONT_R, 17)
    d.text((pad, 18), "v3.54 추가 짐 %s — 스포티지 NQ5 + 폭스 5 · 0° / 90°" % VIEW_KO[view],
           fill=(15, 23, 42), font=f_title)
    for i, (j, im) in enumerate(cells):
        cx = (i % 2) * colw + pad
        cy = 64 + (i // 2) * rowh
        cut = j.get("cut") or {}
        fp = j.get("fp") or {}
        tag = "%s · %s×%s×%scm" % (NAMES.get(j["cargoId"], j["cargoId"]), fp.get("w"), fp.get("d"), fp.get("h"))
        sub = "%s · 그림 %s%s · 비율 오차 %s배" % (
            90 if j["rotated"] else 0, cut.get("key", "?"), " (90° 회전)" if cut.get("rot") else "",
            ("%.2f" % cut.get("err", 0)))
        d.text((cx, cy + 4), tag, fill=(15, 23, 42), font=f_head)
        d.text((cx + cw - 210, cy + 8), sub, fill=(71, 85, 105), font=f_sub)
        sheet.paste(im, (cx, cy + head - 12))
        d.rectangle([cx - 4, cy + head - 16, cx + im.width + 4, cy + head - 12 + im.height + 4],
                    outline=(203, 213, 225), width=1)
    dst = os.path.join(BROWSER, prefix + "-" + ("rear" if view == "rear" else "top") + "-sheet.png")
    sheet.save(dst, optimize=True)
    print(dst, sheet.size)
    return dst


def main():
    js = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BROWSER, "v354-cargo-sheet.json")
    prefix = sys.argv[2] if len(sys.argv) > 2 else "v354-cargo"
    with open(js, encoding="utf-8") as f:
        data = json.load(f)
    jobs = sorted(data["jobs"], key=lambda j: (j["view"], ["carry20", "carry24", "carry28", "diaper-bag", "wagon"].index(j["cargoId"]), j["rotated"]))
    compose("rear", jobs, prefix)
    compose("plan", jobs, prefix)


if __name__ == "__main__":
    main()
