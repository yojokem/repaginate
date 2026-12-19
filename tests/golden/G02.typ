#set document(title: "Repaginate G02 — 개조식 리스트", author: (), date: none)
#set page(paper: "a4", margin: (top: 16mm, bottom: 16mm, x: 16mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.72em, justify: false)
#show heading: set block(sticky: true)

= 개조식 점검 목록

- 1. 문서 구조 점검
  - 1.1 제목 계층
    - 1.1.1 제목 단계가 세 개를 넘지 않는가
    - 1.1.2 소제목이 단독으로 남지 않는가
  - 1.2 문단 정리
    - 1.2.1 빈 문단이 남아 있지 않은가
    - 1.2.2 연속 공백이 정리되었는가
- 2. 표 점검
  - 2.1 병합 셀
    - 2.1.1 행 병합이 유지되는가
    - 2.1.2 열 병합이 유지되는가
  - 2.2 열 폭
    - 2.2.1 지정된 열 폭이 유지되는가
    - 2.2.2 폭이 없는 표가 균등한가
- 3. 인쇄 점검
  - 3.1 여백과 쪽 번호
    - 3.1.1 여백이 12mm 이상인가
    - 3.1.2 쪽 번호가 1 / N 형식인가
  - 3.2 글꼴과 기호
    - 3.2.1 내장 글리프만 쓰는가
    - 3.2.2 공문서 기호가 누락 없이 보이는가
- 4. 체크리스트
  - ■ 체크박스 1 — 문서 제목이 한 번만 있다
  - ■ 체크박스 2 — 표 머리글이 반복된다
  - ■ 체크박스 3 — 코드 바이트가 그대로다
  - □ 체크박스 4 — 이미지 해시가 일치한다
  - □ 체크박스 5 — 미지원 노드가 보존된다
  - □ 체크박스 6 — 빈 문단이 모두 정리됐다
  - □ 체크박스 7 — 키 순서가 사전순이다
  - □ 체크박스 8 — 쪽 번호가 끊기지 않는다
