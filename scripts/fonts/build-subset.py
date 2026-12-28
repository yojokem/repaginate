#!/usr/bin/env python3
"""RepaginateSansKR 정적 서브셋 빌드 (Day 1 Step 2 · 64-제미나이 §5 이관).

Pretendard v1.3.9 정적(Static) TTF 2종(Regular 400 / Bold 700)을 한국어 문서
화이트리스트로 서브셋하고, SIL OFL 1.1 RFN(Reserved Font Name) 조항에 따라
nameID 1·3·4·6·16·17의 'Pretendard'를 'RepaginateSansKR'로 치환한 뒤
verify-subset.py로 검증한다.

가변 폰트(VF)는 쓰지 않는다. Typst 0.14.x 계열에서 VF 굵기 무시·tofu 이슈가 있어
정적 TTF만 대상으로 한다(09 v1.1 §2.3, 17번 #1).

사용:
    python3 scripts/fonts/build-subset.py \
        --src-dir vendor/pretendard-1.3.9/public/static/alternative \
        --out-dir public/fonts

산출:
    public/fonts/RepaginateSansKR-Regular.ttf
    public/fonts/RepaginateSansKR-Bold.ttf

필요: fonttools, brotli (pip install "fonttools[woff]" brotli)
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

import fontTools
if fontTools.version != "4.68.0":
    sys.exit(f"fonttools {fontTools.version} != 4.68.0 (fonts.lock.json 해시 기준 버전)")

# 64-제미나이 §5 UNICODES (58 §5 + 63-피클 지시 11자: U+00A0 · U+00B7 · ■□▲▶○● · （）～)
UNICODES = (
    "U+0020-007E,"
    "U+00A0,"
    "U+00B0-00B1,"
    "U+00B7,"
    "U+00D7,"
    "U+00F7,"
    "U+2010-2027,"
    "U+2030,"
    "U+2032-2033,"
    "U+203B,"
    "U+20A9,"
    "U+2103,"
    "U+2116,"
    "U+2190-2193,"
    "U+2460-2473,"
    "U+25A0-25A1,"
    "U+25B2,"
    "U+25B6,"
    "U+25CB,"
    "U+25CF,"
    "U+3000-3002,"
    "U+3008-3011,"
    "U+3131-318E,"
    "U+33A1,"
    "U+AC00-D7A3,"
    "U+FF08-FF09,"
    "U+FF5E"
)

# RFN 치환 대상. nameID 0(저작권)·13·14(라이선스 전문)는 원문 보존.
RFN_NAME_IDS = {1, 3, 4, 6, 16, 17}
OLD_NAME = "Pretendard"
NEW_NAME = "RepaginateSansKR"

WEIGHTS = ("Regular", "Bold")


def parse_unicodes(spec: str) -> set[int]:
    """'U+0020-007E,U+00B7' 형태를 코드포인트 집합으로 편다."""
    out: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if not part.upper().startswith("U+"):
            raise ValueError(f"잘못된 유니코드 표기: {part}")
        body = part[2:]
        if "-" in body:
            lo, hi = body.split("-", 1)
            out.update(range(int(lo, 16), int(hi, 16) + 1))
        else:
            out.add(int(body, 16))
    return out


def build_one(src_ttf: Path, out_ttf: Path, unicodes: set[int]) -> None:
    if not src_ttf.is_file():
        raise SystemExit(
            f"[FAIL] 원본을 찾을 수 없음: {src_ttf}\n"
            "       Pretendard v1.3.9 ZIP의 public/static/alternative/ 를 --src-dir 로 지정하세요."
        )

    options = subset.Options()
    options.layout_features = ["kern", "tnum", "ccmp", "locl"]
    options.hinting = False           # --no-hinting
    options.desubroutinize = True     # --desubroutinize
    options.glyph_names = False
    options.notdef_outline = True
    options.recalc_bounds = True
    options.name_IDs = ["*"]          # 저작권·라이선스(nameID 0·13·14) 보존
    options.name_legacy = True
    options.name_languages = ["*"]

    # recalcTimestamp=False: head.modified를 원본 값으로 유지해 빌드마다 같은 바이트(SHA-256 고정, MED-292-1 F-3)
    font = TTFont(str(src_ttf), recalcTimestamp=False)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)

    for rec in font["name"].names:
        if rec.nameID in RFN_NAME_IDS:
            text = rec.toUnicode()
            if OLD_NAME in text:
                rec.string = text.replace(OLD_NAME, NEW_NAME).encode(rec.getEncoding())

    out_ttf.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(out_ttf))
    font.close()


def main() -> int:
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description="RepaginateSansKR 정적 서브셋 빌드 + RFN 치환")
    ap.add_argument(
        "--src-dir",
        default="vendor/pretendard-1.3.9/public/static/alternative",
        help="Pretendard-{Regular,Bold}.ttf 가 있는 디렉터리",
    )
    ap.add_argument("--out-dir", default="public/fonts", help="산출 디렉터리")
    ap.add_argument("--skip-verify", action="store_true", help="빌드 후 검증을 건너뛴다(비권장)")
    args = ap.parse_args()

    src_dir = Path(args.src_dir)
    out_dir = Path(args.out_dir)
    unicodes = parse_unicodes(UNICODES)

    built: list[tuple[Path, str]] = []
    for weight in WEIGHTS:
        src_ttf = src_dir / f"{OLD_NAME}-{weight}.ttf"
        out_ttf = out_dir / f"{NEW_NAME}-{weight}.ttf"
        build_one(src_ttf, out_ttf, unicodes)
        print(f"[BUILD] {out_ttf} ({out_ttf.stat().st_size / 1024:.1f} KB)")
        built.append((out_ttf, weight))

    if args.skip_verify:
        return 0

    failures = 0
    for out_ttf, weight in built:
        rc = subprocess.run(
            [sys.executable, str(here / "verify-subset.py"), str(out_ttf), "--weight", weight],
            check=False,
        ).returncode
        failures += rc
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
