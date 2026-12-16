#!/usr/bin/env python3
"""RepaginateSansKR 서브셋 검증 (CI 게이트 · 배포 없음).

68-클로드 §4-1의 verify-subset.py 명세를 그대로 구현한다:
  · RFN 잔존 0건 (nameID 1·3·4·6·16·17) + 저작권·라이선스(nameID 0·13·14) 보존
  · 0x00B7(가운데점) + 공문서 기호 14종 + U+2014 · U+20A9 · 11자 추가분 cmap 존재
  · GPOS kern 피처 존재
  · 한글 완성형 11,172/11,172 (U+AC00~U+D7A3)
  · tnum 10/10 매핑 + hmtx 단일폭 (Regular 1258 / Bold 1340)

사용:
    python3 scripts/fonts/verify-subset.py public/fonts/RepaginateSansKR-Regular.ttf
    python3 scripts/fonts/verify-subset.py public/fonts/*.ttf

성공 시 1줄:
    [OK] public/fonts/RepaginateSansKR-Regular.ttf: RFN clean, 0x00B7+14 symbols OK, kern OK, Hangul 11,172/11,172 OK, tnum 10/10 width=1258
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

RFN_NAME_IDS = {1, 3, 4, 6, 16, 17}
PRESERVED_NAME_IDS = {0, 13, 14}

# 54-피클 §2 확정 공문서 기호 14종 + 0x00B7(63-피클 추가) + U+2014 · U+20A9 · 11자 추가분
REQUIRED_SYMBOLS = [
    0x203B,  # ※
    0x00B0,  # °
    0x00B1,  # ±
    0x00D7,  # ×
    0x00F7,  # ÷
    0x3000,  # 전각공백
    0x3001,  # 、
    0x3002,  # 。
    0x2032,  # ′
    0x2033,  # ″
    0x2030,  # ‰
    0x2116,  # №
    0x2103,  # ℃
    0x33A1,  # ㎡
    0x00B7,  # · (가운데점)
    0x2014,  # — (normalizePaste가 U+2500을 치환하는 대상)
    0x20A9,  # ₩
    0x00A0,  # NBSP
    0x25A0,  # ■
    0x25A1,  # □
    0x25B2,  # ▲
    0x25B6,  # ▶
    0x25CB,  # ○
    0x25CF,  # ●
    0xFF08,  # （
    0xFF09,  # ）
    0xFF5E,  # ～
]

EXPECTED_TNUM_WIDTH = {"Regular": 1258, "Bold": 1340}
HANGUL_FIRST, HANGUL_LAST = 0xAC00, 0xD7A3  # 11,172자


def weight_from_name(path: Path) -> str | None:
    stem = path.stem
    for weight in EXPECTED_TNUM_WIDTH:
        if stem.endswith(weight):
            return weight
    return None


def tnum_state(font: TTFont) -> tuple[int, set[int]]:
    """tnum 매핑 글리프 수와 그 hmtx 전진폭 집합."""
    if "GSUB" not in font:
        return 0, set()
    cmap = font.getBestCmap()
    digits = [cmap[ord(str(d))] for d in range(10) if ord(str(d)) in cmap]
    tnum_map: dict[str, str] = {}
    gsub = font["GSUB"].table
    for feat in gsub.FeatureList.FeatureRecord:
        if feat.FeatureTag != "tnum":
            continue
        for idx in feat.Feature.LookupListIndex:
            for sub in gsub.LookupList.Lookup[idx].SubTable:
                if hasattr(sub, "mapping"):
                    tnum_map.update(sub.mapping)
    glyphs = [tnum_map[g] for g in digits if g in tnum_map]
    widths = {font["hmtx"][g][0] for g in glyphs}
    return len(glyphs), widths


def has_kern(font: TTFont) -> bool:
    if "GPOS" not in font:
        return False
    gpos = font["GPOS"].table
    return any(rec.FeatureTag == "kern" for rec in gpos.FeatureList.FeatureRecord)


def verify(path: Path, weight: str | None) -> list[str]:
    """문제 목록을 돌려준다. 빈 리스트면 PASS."""
    problems: list[str] = []
    font = TTFont(str(path))
    cmap = font.getBestCmap()

    # 1) RFN: 치환 대상 nameID에 'Pretendard' 잔존 0건, 'RepaginateSansKR' 존재
    names = {rec.nameID: rec.toUnicode() for rec in font["name"].names}
    for nid in sorted(RFN_NAME_IDS):
        text = names.get(nid, "")
        if "Pretendard" in text:
            problems.append(f"RFN 잔존: nameID {nid} = {text!r}")
    if "RepaginateSansKR" not in " ".join(names.get(nid, "") for nid in RFN_NAME_IDS):
        problems.append("RFN 미적용: nameID 1·3·4·6·16·17에 'RepaginateSansKR' 없음")

    # 2) 저작권·라이선스(nameID 0·13·14) 보존
    missing_meta = [nid for nid in sorted(PRESERVED_NAME_IDS) if not names.get(nid, "").strip()]
    if missing_meta:
        problems.append(f"저작권/라이선스 nameID 누락: {missing_meta}")

    # 3) 필수 기호 cmap
    missing = [hex(cp) for cp in REQUIRED_SYMBOLS if cp not in cmap]
    if missing:
        problems.append(f"필수 기호 누락: {missing}")

    # 4) 기본 라틴
    if any(cp not in cmap for cp in range(0x0020, 0x007F)):
        problems.append("기본 라틴 U+0020-007E 누락")

    # 5) kern
    kern_ok = has_kern(font)
    if not kern_ok:
        problems.append("GPOS kern 피처 없음")

    # 6) 한글 완성형 11,172자
    hangul_missing = sum(1 for cp in range(HANGUL_FIRST, HANGUL_LAST + 1) if cp not in cmap)
    hangul_total = HANGUL_LAST - HANGUL_FIRST + 1
    if hangul_missing:
        problems.append(f"한글 완성형 누락: {hangul_total - hangul_missing}/{hangul_total}")

    # 7) tnum 10/10 + hmtx 단일폭
    tnum_count, widths = tnum_state(font)
    if tnum_count != 10:
        problems.append(f"tnum 매핑 불완전: {tnum_count}/10")
    expected = EXPECTED_TNUM_WIDTH.get(weight) if weight else None
    if expected is not None:
        if widths != {expected}:
            problems.append(f"tnum 폭 불일치: {sorted(widths)} (기대 {{{expected}}})")
    elif len(widths) != 1:
        problems.append(f"tnum 폭이 단일값이 아님: {sorted(widths)}")

    print(
        f"[CHECK] {path.name}: RFN {len(RFN_NAME_IDS)} IDs, symbols {len(REQUIRED_SYMBOLS)}, "
        f"kern {'OK' if kern_ok else 'NG'}, "
        f"Hangul {hangul_total - hangul_missing}/{hangul_total}, tnum {tnum_count}/10 width={sorted(widths)}"
    )
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description="RepaginateSansKR 서브셋 검증")
    ap.add_argument("fonts", nargs="+", help="검증할 TTF 경로")
    ap.add_argument("--weight", choices=sorted(EXPECTED_TNUM_WIDTH), default=None,
                    help="tnum 기대폭을 고정한다(파일명에 굵기가 있으면 생략 가능)")
    args = ap.parse_args()

    failed = 0
    for raw in args.fonts:
        path = Path(raw)
        if not path.is_file():
            print(f"[FAIL] {path}: 파일 없음 (먼저 build-subset.py를 실행하세요)")
            failed += 1
            continue
        weight = args.weight or weight_from_name(path)
        problems = verify(path, weight)
        if problems:
            failed += 1
            print(f"[FAIL] {path}")
            for p in problems:
                print(f"       · {p}")
            continue
        width = "?"
        font = TTFont(str(path))
        _, widths = tnum_state(font)
        if widths:
            width = str(next(iter(widths)))
        print(
            f"[OK] {path}: RFN clean, 0x00B7+14 symbols OK, kern OK, "
            f"Hangul 11,172/11,172 OK, tnum 10/10 width={width}"
        )
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
