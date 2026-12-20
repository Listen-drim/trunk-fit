#!/usr/bin/env bash
# 미니앱(9cbac994-3a97-4941-b5d6-4762dacaac24) 갱신용 — 페이지가 실제로 쓰는 파일만 모아 둔다.
# 배포 폴더(projects/stroller-trunk-fit)에는 스크린샷(browser/)·테스트·도구까지 있어서
# 그대로 update 하면 80개 파일 제한에 data.js·styles.css 가 밀려 나간다(v3.25에 실제로 발생).
# 사용: bash tools/sync-mini-app.sh && mini-app update 9cbac994-… --file mini-apps/trunk-fit/index.html --seen <marker>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# 미니앱의 source_path 는 워크스페이스 기준 "mini-apps/trunk-fit" — 배포 폴더 위치에 따라
# 바로 위(워크스페이스/deploy-trunk-fit) 또는 두 단계 위(워크스페이스/projects/stroller-trunk-fit)에 있다.
# (v3.25 스크립트는 projects/mini-apps 에 복사해 mini-app update 가 'unchanged'로 끝나던 버그)
UP1="$(cd "$ROOT/.." && pwd)"
UP2="$(cd "$ROOT/../.." && pwd)"
if [ -d "$UP1/mini-apps" ]; then WS="$UP1"; else WS="$UP2"; fi
DST="$WS/mini-apps/trunk-fit"
mkdir -p "$DST/assets"
cp "$ROOT/index.html" "$ROOT/app.js" "$ROOT/data.js" "$ROOT/stroller-3d.js" "$ROOT/styles.css" "$ROOT/favicon-48x48.png" "$ROOT/apple-touch-icon.png" "$DST/"
# favicon.ico 는 미니앱 업로더가 허용하지 않는 형식(format)이라 폴더에 넣지 않는다 — 웹 파비콘 전용.
rm -f "$DST/favicon.ico"
rm -f "$DST"/assets/*.webp
cp "$ROOT"/assets/*.webp "$DST/assets/"
# v3.66 — 차종별 SEO 가이드 6장(guide/index.html + 차종 5종)도 미니앱에 포함한다 (상대경로 ../ 로 메인과 연결)
mkdir -p "$DST/guide"
rm -f "$DST"/guide/*.html
cp "$ROOT"/guide/*.html "$DST/guide/"
echo "synced -> $DST"
ls -1 "$DST" "$DST/assets" | wc -l
echo "guide: $(ls -1 "$DST/guide" | wc -l) files"
