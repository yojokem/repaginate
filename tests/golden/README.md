# tests/golden — 골든 샘플 자리

`bench/bench.ts`는 `/tests/golden/{G01..G11}.typ`을 fetch합니다.

이 파일들은 R&D-P1(12/17 20:00) 산출물입니다. 스캐폴딩 단계에서는 내용을 지어내지 않고
자리만 잡아 둡니다(68-클로드 §4-3의 `TBD`와 같은 이유).

- G01~G10: 프리셋 2col / outline / report 배정은 45번 기준으로 교정 예정(임시값).
- G11: HWPX 왕복(`roundtrip_diff: 0`) 검증용.
- 보안 벡터는 `tests/security/embed-vectors.json`(XSS/CSP 10종 + 골든 11종 스켈레톤).
