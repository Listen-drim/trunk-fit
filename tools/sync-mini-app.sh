#!/usr/bin/env bash
# 미니앱(9cbac994-3a97-4941-b5d6-4762dacaac24) 갱신용 — 페이지가 실제로 쓰는 파일만 모아 둔다.
# 배포 폴더(projects/stroller-trunk-fit)에는 스크린샷(browser/)·테스트·도구까지 있어서
# 그대로 update 하면 80개 파일 제한에 data.js·styles.css 가 밀려 나간다(v3.25에 실제로 발생).
# 사용: bash tools/sync-mini-app.sh && mini-app update 9cbac994-… --file mini-apps/trunk-fit/index.html --seen <marker>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DST="$ROOT/../mini-apps/trunk-fit"
mkdir -p "$DST/assets"
cp "$ROOT/index.html" "$ROOT/app.js" "$ROOT/data.js" "$ROOT/styles.css" "$DST/"
rm -f "$DST"/assets/*.webp
cp "$ROOT"/assets/*.webp "$DST/assets/"
echo "synced -> $DST"
ls -1 "$DST" "$DST/assets" | wc -l
