#!/usr/bin/env bash
# MED-292-1: 공개 릴리스 ZIP(SHA-256 고정)만으로 public/fonts 서브셋 재생성. 외부 배포본(*.pages.dev) 의존 0.
# 필요: curl, unzip, sha256sum, python3 + pip install "fonttools[woff]==4.68.0" "brotli==1.2.1"
set -euo pipefail
python3 -m pip install -q "fonttools[woff]==4.68.0" "brotli==1.2.1"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOCK="$ROOT/scripts/fonts/fonts.lock.json"
j() { python3 -I -c 'import json,sys
d=json.load(open(sys.argv[1]))
for k in sys.argv[2:]:
    d=d[k]
if not isinstance(d,str): sys.exit("lock: not a string: "+"/".join(sys.argv[2:]))
print(d)' "$LOCK" "$@"; }
URL="$(j source url)"; SHA="$(j source sha256)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
curl -fsSL -o "$WORK/src.zip" "$URL"
echo "$SHA  $WORK/src.zip" | sha256sum -c -
mkdir "$WORK/x"
for m in public/static/alternative/Pretendard-Regular.ttf public/static/alternative/Pretendard-Bold.ttf; do
  unzip -q -d "$WORK/x" "$WORK/src.zip" "$m"
  echo "$(j source members "$m")  $WORK/x/$m" | sha256sum -c -
done
python3 -I "$ROOT/scripts/fonts/build-subset.py" --src-dir "$WORK/x/public/static/alternative" --out-dir "$ROOT/public/fonts"
for f in RepaginateSansKR-Regular.ttf RepaginateSansKR-Bold.ttf; do
  echo "$(j outputs "$f" sha256)  $ROOT/public/fonts/$f" | sha256sum -c -
done
