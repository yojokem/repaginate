
#set text(lang: "ko", region: "KR", font: ("RepaginateSansKR",), size: 9.5pt, cjk-latin-spacing: auto, number-width: "tabular", fill: rgb("#0f172a"))
#show raw: set text(font: ("RepaginateMono", "RepaginateSansKR"), size: 0.88em)
#show heading: set block(sticky: true)
#show raw.where(block: true): block.with(fill: rgb("#f8fafc"), inset: 8pt, radius: 4pt, width: 100%)
#set page(paper: "a4", margin: (top: 15mm, bottom: 15mm, x: 15mm), columns: 2, footer: align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate]), numbering: "1 / 1")
#set columns(gutter: 7mm)
#set par(leading: 0.65em, justify: false)
#show heading.where(level: 1): set text(size: 12pt, weight: "bold")
#show heading.where(level: 2): set text(size: 10pt, weight: "semibold")

= 2단 조판 및 수동 페이지 나눔 기준본

== 1. 레이아웃 여백과 글자 크기
- 여백 15mm · 본문 9.5pt · 단 간격 7mm 기준선 확인
- 한국어 본문과 영문/숫자 2027-01-05 표기 혼재 테스트

#table(
  columns: 3,
  stroke: 0.5pt + luma(190),
  inset: 5pt,
  [#strong[항목]], [#strong[기준값]], [#strong[비고]], [단 구성], [2단], [gutter 7mm], [페이지 나눔], [수동], [pagebreak]
)

#pagebreak(weak: true)

== 2. 다음 페이지 시작
+ 수동 페이지 나눔 이후 첫 문단이 2쪽 상단에 배치되는지 확인한다.
+ 코드 블록과 인라인 `const ok = true` 표기가 깨지지 않아야 한다.
