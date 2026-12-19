#set document(title: "Repaginate G04 — 열 폭 미지정 표", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

= 열 폭을 지정하지 않은 표

표 2. 폭이 없는 마크다운 표 — 4행 × 3열, 균등 배분

#table(
  columns: (1fr, 1fr, 1fr),
  table.header([항목], [기준], [결과]),
  [여백], [12mm 이상], [통과],
  [글꼴], [내장 글리프 사용], [통과],
  [표 너비], [본문 폭 100%], [통과],
)

열 폭이 없는 표는 남는 폭을 세 열에 균등하게 나눈다.
