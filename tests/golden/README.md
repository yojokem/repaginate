# tests/golden — G01~G11 골든 Typst 샘플 (R&D-P1, 2026-12-17 · 84-클로드B C1~C4 반영 2026-12-20)

`bench/bench.ts`가 fetch하는 `/tests/golden/{G01..G11}.typ`의 완성본입니다.
기준선: `52-클로드B §2` C2 v2(54-피클 3단계 총괄 PASS) · `v4.2-patch1 §2.4` · `71-피클` CB4-a ②안 ·
`17-2 #229` 프리셋 3종 파라미터 표 · `17-2 #261` 통합 프리앰블.

## 파일

- `G01.typ` … `G11.typ` — 자립형(self-contained) Typst 문서. 외부 파일 참조 없음.
  - G08·G11의 이미지는 PNG 바이트를 Typst `bytes((...))`로 인라인(파일명 = 내용 SHA-256).
  - 머리말에 `#set document(author: (), date: none)` — Zero-PII 메타데이터(#231).
- `manifest.json` — 11종 × (input_spec / expect_ast / pass_condition / fail_example) + Typst 기대·실측(쪽·바이트·컴파일 시간·체크 결과).
  - 허용 5종·절대 금지 5종(v4.2-patch1 §2.4), 판정 절차 3단계(45번 §2-2) 수록.
  - `rubric_version: v2.1` — G11 input_spec을 "10쪽 우선, 한글 27,276음절"로 정정(`84-클로드B C3`).
  - `preset_audit` — `#229`·`#261` 프리셋 파라미터 대조 결과(`84-클로드B C4`).

## 프리셋 배정 (68-클로드 §4-3 임시값 교정)

| 프리셋 | G | 근거 | 여백 · 단 · 글자 · 행간 · 정렬 (#229) |
| --- | --- | --- | --- |
| 2col | G07, G11 | 2단 기술문서 · 실문서 10p 혼합(한글 2단) | 상하 14mm / 좌우 12mm · columns 2 · gutter 7mm · 9pt · 0.65em · justify false |
| outline | G02 | 개조식 1페이지 요약 | 상하 16mm / 좌우 16mm · columns 1 · 10pt · 0.72em · justify false |
| report | G01·G03·G04·G05·G06·G08·G09·G10 | 표·리포트형 문서 | 상하 22mm / 좌우 20mm · columns 1 · 10.5pt · 0.8em · justify true |

공통: `lang: "ko"` · `region: "KR"` · `font: "RepaginateSansKR"` · `cjk-latin-spacing: auto` ·
`number-width: "tabular"` · `#show heading: set block(sticky: true)` · `numbering: "1 / 1"` · `author: (), date: none`.
이 표는 `tests/security/embedVectors.test.ts`의 `C4` 테스트가 11종 전부 검사한다.

## 로컬 검증 결과 (2026-12-20 재실행, 84-클로드B C2)

- 컴파일: **11/11 OK** (typst.ts 0.7.0 WASM + RepaginateSansKR-Regular/Bold, A4 595.28×841.89pt, 폰트 임베드).
- 구조·PDF 체크: **103/103 PASS**.
  - G05: 2쪽, 두 쪽 모두 헤더 행(`번호·점검 항목·결과`) 반복.
  - G07: 2개 코드 블록, code A 정확히 61,440바이트(60KB), PDF 양방향 제어문자 0건.
  - G11: 10쪽, 2단, 표 2(병합 1)·리스트 10·이미지 1·codeEmbed 1.
- `vitest`: **56 passed | 1 todo (57)** — 기존 `tests/unit/normalizePaste.test.ts` 17 passed | 1 todo + 신규 `tests/security/embedVectors.test.ts` 39 passed.
- `tsc --noEmit`: exit 0 (`@types/node` ^22.20.8 포함, `@ts-ignore` 0건).
- 폰트 검증(`scripts/fonts/verify-subset.py`): Regular·Bold 2/2 OK.

## G11 비고

45번 입력 스펙은 "약 15,000자 / 10쪽"이다. 2단 9pt 실측에서는 15,000자면 약 5.5쪽이라
**10쪽 기준을 우선**해 한글 27,276음절(약 39,000자, 문단 186)으로 늘렸다(루브릭 v2.1).

## C4 프리앰블 정렬 (2026-12-20)

86-피클 §4에서 지적된 미명시 2건을 `#229`·`#261` 기준으로 맞췄다.

- 전 11종: `#set text(...)`에 `cjk-latin-spacing: auto` 명시(Typst 기본값과 동일이라 조판 결과 불변).
- 2단(G07·G11): `#set columns(gutter: 7mm)` 추가(Typst 기본 4% ≈ 7.44mm → 7mm). 재컴파일 후 10쪽 유지,
  PDF 바이트만 G07 727,263 → 726,990 B, G11 156,994 → 157,025 B로 바뀌었다.
- 남은 후속: `#261`의 코드블록 모노스페이스(`RepaginateMono`)는 서브셋 폰트가 아직 없어 미적용.
