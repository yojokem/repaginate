# Repaginate 기능 명세서 v1 (SPEC-v1, v5)

- 기준 HEAD: `feat/ui-wire-ready` 0c4cddd6 (0090~0092 푸시본). 좌표는 이 커밋에서 실측(v4 74255be 대비 0087~0092 반영, 0094).
- 근거: 842 §3 Free/Pro 경계 단일 정본(운영자 2026-12-31 21:59 정정, 2026-12-07 원칙 재확인), 818 기술 스펙 표, 824 AC(F-03은 842로 대체), 837 좌표 정정, 849 LOW-849-2·3 반영, 0087~0093 모듈 동기화(0094)
- 이 문서는 문서 전용이다. 런타임 코드·의존성 변경 0.
- 파일 경로 표기: `src/` 기준. UI 진입점은 `src/ui/app.ts`. 좌표는 심볼명 우선, 줄 번호는 참고용.

## 0. Free vs Pro 경계표 (842 §3 정본)

원칙: 편집은 100% 무료 유입구. 과금은 편집 밖(반복·브랜딩·출판·배포)에서만. 가격: Pro $29 1회 결제(구독 아님), 할인·얼리버드 없음.

| 구분 | 내용 | 상태 |
|---|---|---|
| Free 편집 | 텍스트·표·목록·코드·수식·각주·표 캡션·열 정렬·슬래시 메뉴·로컬 메모·로컬 버전 히스토리, Zone 기본 편집 | 출시 시점은 §1, 미출시 현재형 금지 (`isPro` 게이트 아님) |
| Free 조판 | 기본 판형 3종(`2col`·`outline`·`report`) + 기본 여백·글자 크기·머리글/바닥글·쪽번호 | 판형·여백·글자·hf 반영 출시됨(0081 v2, 74255be) |
| Free I/O·AI | `.md`·`.txt`·`.html`·`.rpage`·`.pdf`(하단 6.5pt `Typeset with Repaginate`, `pageChrome` `templates/presets.ts:96`), 기본 BYO-AI | `.html`·BYO-AI는 후속 |
| Pro ① | 하단 표기 제거 + 브랜드 키트 저장·재사용 | 표기 제거 출시 준비, 키트 코어·패널 코드 반영(0087~0089, `ENABLE_PRO_UI=false` 동안 hidden) |
| Pro ② | 고급 판형/매크로 팩(`academic`·`book`·`handout` 등) | 판형 3종 0079, 매크로 후속 |
| Pro ③ | 멀티 문서 병합·1권 Export·배치 출력 | v0.2 (병합 순수 코어 `lib/merge-docs.ts`만 존재, 배선 0) |
| Pro ④ | 고급 워크플로우·내보내기(`.docx`/`.hwpx` 왕복 등) | 중장기 |
| Pro ⑤ | v0.3 B2E 경로(클라우드 동기화·링크 통제·멀티 커서는 별도 플랜) | v0.3 |

`isPro` 게이트 화이트리스트(이 5종만): 1 프리셋 저장·재사용 · 2 브랜드 키트 · 3 고급 판형 팩 · 4 배치·병합 · 5 하단 표기 제거. 게이트 밖은 전부 Free. 편집 기능을 `isPro`로 막는 코드·문구·표 0건.

## 1. 게이트

| 게이트 | 범위 |
|---|---|
| 1/5 | F-01, F-02, F-03, F-04(완료), F-14 기존 import |
| v0.1 후속 | F-05~F-10(F-10 로컬 디프), F-14 `.html`·붙여넣기 정규화, F-15 로컬 디프 |
| v0.2 | F-11, F-12, F-13 |
| v0.2~v0.3 | F-14 `.docx`·`.pdf`·`.hwpx` 어댑터, F-15 에이전트 브리지, F-10 멀티 커서(v0.3) |

1/5 코드에는 Zone·Format I/O 어댑터·AI Bridge 런타임 배선 0줄(`lib/zones.ts`·`lib/version-history.ts`·`lib/merge-docs.ts`는 순수 코어만 존재, `ui/app.ts` import 0, `.rpage` 스키마 무변경). 미출시 기능은 공개 문구에서 현재형 금지(HWP/HWPX/PPT/PPTX 포함, 427).

## 2. 기술 스펙 + 수용 기준

| F-ID | 입력 (좌표) | 출력 | 예외·용량 | 수용 기준 (AC, 824) |
|---|---|---|---|---|
| F-01 Pro 판형 | `AnyPresetId` `templates/presets.ts:43`, `resolvePreset` `:81`, `isPro` | `buildTypstPreamble` `:142` | 무료: academic·book→report, handout→outline (게이트 3) | 무료 fallback 프리앰블 = 대응 무료 판형(같은 layout·hf 기준) 바이트 동일; Pro 3종은 무료와 다름; G01~G11 불변; 새 의존성 0 |
| F-02 판형 UI | `PRESET_ORDER` `ui/app.ts:43`, `ENABLE_PRO_UI`=false, `resolveFeatureGate` | 판형 버튼 | `VALID_PRESETS` `lib/rpage-io.ts:97` 6종 | Pro 버튼 hidden(DOM 유지); Alt+1/2/3 불변; 무료에서 Pro 파일 열면 id 보존 + fallback + 안내 1회(노출명만); e.ts·analytics 6종, prefill 3종(의도) |
| F-03 레이아웃·hf (Free) | `LayoutPrefs` `lib/rpage-io.ts:13-16`, `HeaderFooterPrefs` `lib/rpage-io.ts:22-26`(presets.ts `:86` 재노출) | `pageChrome` `templates/presets.ts:95-107` | `sanitizeHfText` `lib/rpage-io.ts:30`, `parseHf` `:41`; 무료·Pro 모두 hf 반영 | 허용값 밖 버림; 무료도 hf 반영 + 하단 표기 유지; Pro 표기 없음(게이트 5) + hf 반영; hf 없으면 무료 출력 바이트 불변; Typst 특수문자 이스케이프; G12~G14 프리앰블 단언(0081 v2, hf-wire-0081 12/12) |
| F-04 저장 힌트·상태줄 | 뷰포트 ≤640px | 줄바꿈 | - | 360·320px overflowX 0, 버튼 40px 이상 (완료, save-hint-0077); 상태줄 잘림 0 (0080, 감사 PASS 837) |
| F-05 서식 | `FormatEdit` `ui/format.ts:7`, `FORMAT_ORDER` `:15` | `applyEdit` `ui/app.ts:330` | IME·코드펜스 | 7종 1회 적용·재적용 해제; 코드펜스 무동작; IME 조합 중 무시 |
| F-06 초안 | IndexedDB `lib/draft-store.ts:3-4` | 스냅샷 | 2 MB `MAX_DRAFT_BYTES` `:6` | 초과 저장 거부 + 안내; v1 초안 손실 0; wipe 후 잔존 0 |
| F-07 수식 | `$`·`$$` | Typst 수식 | `escapeTypstText` `core/transpile.ts:8`가 `$` 이스케이프 | `$$` 펜스만 수식 경로; 본문 `$` 회귀 0; 수식 골든 1건 이상 |
| F-08 Export | markdown | Blob, `exportRpage` `lib/rpage-io.ts:212` | `.docx` v0.2 | `.md`·`.txt` 왕복 동일; `.rpage` preset·layout·markdown 보존; 서버 전송 0 |
| F-09 메모 | 메모·anchor | 화면·PDF 토글 | - | CRUD; 토글이 PDF 바이트에 반영; 메모 원문 analytics 0 |
| F-10 변경 추적 | `RpageMeta` `lib/rpage-io.ts:59-62`, `lib/change-tracking.ts`(타입 전용, `TextRange` `:17`) | 색상 바·배지 | `parseMeta` `:65` 모르는 키 버림 | 1/5 런타임 import 0; 잘못된 값 버리고 파일 열림; 내부 id 화면 노출 0 |
| F-11 멀티 탭 | `tabs[] = {id,title,markdown}` | 1권 PDF | - | tabs 없으면 현행 동작; 구버전은 병합본으로 열림; 360px 고정 크롬 143px 초과 0 |
| F-12 병합 | `.md` 2~20개, `MAX_MERGE_FILES` `lib/merge-docs.ts:19`, `mergeDocuments` `:58` | 병합 문서 | 합계 65,536 B | 65,536 허용·65,537 거부; 장 사이 pagebreak; merge-docs-v02 6건 |
| F-13 Zone | `ZoneDef` `lib/zones.ts:18`, `parseZones` `:84`, `isEditBlocked` `:120`, `canAiEditZone` `:130` (0090, 배선 0) | 구역별 조판 | 겹침·잘못된 type 버림, `MAX_ZONES` 32 `:36` | 버림 규칙; locked 편집 차단(사용자가 건 Zone 잠금, Pro 잠금 아님); Zone 없는 문서 결과 불변 |
| F-14 Import | `normalizePaste` `normalizePaste.ts:11`, `clipboardHtmlToMarkdown` `lib/paste-html.ts:417`, `parseLocalOfficeDocument`, `decodePlainText` `lib/rpage-io.ts:249`(0091 BOM·CRLF) | markdown | `DOC_IMPORT_LIMITS` 30 MB·2,000 엔트리·100:1·10 s | 1/5 accept=`.rpage,.md,.txt` (`ui/app.ts:241`); 한도 초과 거부; losses 있으면 1줄 안내 |
| F-15 AI 브리지 | `ChangeRecord`, `PatchScope` | 인라인 디프 | 권한 없는 Zone 거부 | applyPatch 결과 항상 pending, 적용 전 본문 변경 0; aiEdit=false 거부; API 키 기기 로컬만, 요청 본문·analytics에 키 0 |
| F-16 로컬 버전 히스토리 (Free) | `makeSnapshot` `lib/version-history.ts:36`, `addSnapshot` `:54`, `planRestore` `:75` | 스냅샷 목록·복원 계획 | `MAX_SNAPSHOTS` 50 `:5`, `MAX_HISTORY_BYTES` 8 MB `:6` | 순수 코어만(0092), 배선 0; `isPro` 게이트 아님 |
| F-17 브랜드 키트 (Pro 게이트 2) | `parseKits` `lib/brand-kit.ts:25`, `planSaveKit` `:54`, `createBrandKitPanel` `ui/brand-kit-panel.ts:111`, 배선 `ui/app.ts:282` | hf 적용 `applyKit` `:49` | `MAX_KITS` 5 `:15`, `MAX_KITS_BYTES` 16 KiB `:16` | `ENABLE_PRO_UI=false` 동안 패널 hidden; 편집 잠금 0 |
| F-18 변경 검토 (Free) | `0093` `lib/review-changes.ts`·`ui/review-panel.ts` | 인라인 Accept/Reject | - | 0093 패치 감사 대기(미푸시), 좌표는 푸시 후 기재; 배선 0 |

`.rpage` 파일 상한은 `lib/rpage-io.ts:98` `MAX_BYTES` = 2 MB. 65,536 B는 F-12 병합 상한에만 해당.

## 3. 3대 기둥 스키마 (타입 전용, v0.2 이후 구현)

- A. Zone: `src/lib/zones.ts` (0090 순수 코어 구현됨). `range`는 `change-tracking.ts`의 `TextRange` import, `MarginMm`·`FontPt`는 `rpage-io.ts:11-12` import. `.rpage` 선택 필드 `zones?: DocZones` (`version: 1`), 파싱은 `parseMeta` 방침(모르는 값 버림).
- B. Format I/O: 새 파일 없이 `src/lib/doc-import/types.ts`에 `ImportAdapter` 추가. `losses?: string[]` 유지.
- C. AI Bridge: 새 파일 `src/lib/ai-bridge.ts`. `ChangeRecord`·`ActorRef`는 `change-tracking.ts` 재사용(`source: 'ai'|'paste'|'rev'`), `zoneId?`만 추가. `applyPatch` 결과는 항상 `pending`.

## 4. 미확인

- G12~G14는 프리앰블 단언만(typst 실컴파일 `.typ` 골든 미작성). 무료 stack 바닥글 높이·쪽수(LOW-849-1)는 배포 폰트 환경 1/2 QA 재측정. F-05·F-06·F-09 상태 모델 미정. `.html` import 실제 품질. Playwright E2E(`tests/e2e/gate-a-browser.spec.ts`)는 0094 실행 환경에 브라우저 바이너리가 없어 미실행. 0093·910 미푸시분 좌표.

## 5. 성능·번들 실측 (0094, base 0c4cddd6, Node 22)

- `tsc --noEmit` exit 0 · vitest 70 files 646 passed + 1 todo · `npm run build` 벽시계 약 1.8 s(vite 591 ms).
- dist 33 files 11,174,489 B = 10.66 MiB (상한 25 MiB, 여유 14.34 MiB) · `typst-compiler-0.7.0.wasm.bin` 10,839,742 B(dist의 97.0%).
- `index-*.js` 78.98 kB (gzip 28.97 kB) · `index-*.css` 13.49 kB (gzip 3.11 kB) · CSP strict PASS · NOTICES PASS · raw .wasm 0 · 폰트 WARN 2(CI 클린 빌드, 배포 시 `--require-fonts`).
- 실브라우저 로드 시간·첫 컴파일 시간은 1/2 QA에서 측정(미확인).
