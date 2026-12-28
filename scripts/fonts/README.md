# scripts/fonts — RepaginateSansKR 서브셋

Day 1 Step 2(12/18 13:20~13:40)에 바로 돌릴 수 있는 정적 폰트 빌드·검증 스크립트입니다.
근거: 64-제미나이 §5(스크립트 원문), 63-피클 §1(11자 추가), 62-클로드B §3·§4(가운데점·assert 보강),
68-클로드 §4-1(파일 구조).

## 준비

```bash
pip install "fonttools[woff]" brotli
# Pretendard v1.3.9 ZIP(공개 릴리스) 안의 정적 TTF만 필요하다. 가변 폰트(VF)는 쓰지 않는다.
#   public/static/alternative/Pretendard-Regular.ttf
#   public/static/alternative/Pretendard-Bold.ttf
```

## 빌드

```bash
python3 scripts/fonts/build-subset.py \
  --src-dir vendor/pretendard-1.3.9/public/static/alternative \
  --out-dir public/fonts
```

해시 재현(fonts.lock.json SHA-256 일치)은 `scripts/fonts/fetch-and-build.sh` 경로 전용이다. 위 단독 실행은 head.modified가 빌드 시각으로 찍혀 크기만 같고 SHA-256은 달라진다(LOW-429-1).

## 검증만 (CI 게이트와 같은 경로)

```bash
python3 scripts/fonts/verify-subset.py public/fonts/RepaginateSansKR-*.ttf
```

통과하면 아래 두 줄이 나온다(68-클로드 §2 Day 1 Step 2 통과 기준).

```
[OK] .../RepaginateSansKR-Regular.ttf: RFN clean, 0x00B7+14 symbols OK, kern OK, Hangul 11,172/11,172 OK, tnum 10/10 width=1258
[OK] .../RepaginateSansKR-Bold.ttf: RFN clean, 0x00B7+14 symbols OK, kern OK, Hangul 11,172/11,172 OK, tnum 10/10 width=1340
```

## CI 게이트

`scripts/fonts/font-verify.workflow.yml`을 `.github/workflows/font-verify.yml`로 옮기면
push마다 위 검증이 자동으로 돕니다. 지금은 scripts/ 아래에 둡니다(Pickle 앱 토큰에
`workflows` 권한이 없어 그 경로로는 푸시가 거부됨). 내용은 옮기는 즉시 동작합니다.

## 2026-12-16 실측 (Pretendard v1.3.9, fontTools 4.68.0)

| 파일 | TTF | brotli q11 | 글리프 검증 |
| --- | --- | --- | --- |
| RepaginateSansKR-Regular.ttf | 2,095.7 KB | 682.8 KB | RFN clean · 27 symbols · kern · Hangul 11,172 · tnum 10/10 (1258) |
| RepaginateSansKR-Bold.ttf | 2,034.5 KB | 710.5 KB | RFN clean · 27 symbols · kern · Hangul 11,172 · tnum 10/10 (1340) |

두 굵기 brotli 합계 **1,393.3 KB ≈ 1.39 MB** (#189·#181 A1 수치와 일치).

## 법적 고지

서브셋·개명본은 SIL OFL 1.1의 Modified Version이므로 `RepaginateSansKR`로 개명했고,
nameID 0·13·14(저작권·라이선스 전문)는 폰트 안에 원문 그대로 남습니다.
유료 배포 ZIP에 폰트 파일을 동봉하지 않습니다(v4.2 T2). 고지는 `public/THIRD_PARTY_NOTICES.txt`.
