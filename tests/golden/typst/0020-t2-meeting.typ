// T2 회의록 골든 후보 0020-t2-meeting.typ (448-Muse v2 원본, 449-피클 배정)
// 폰트: RepaginateSansKR 단일 (0017 pdffonts 허용목록 준수, 체크박스는 U+25A1)
// 상태: 시안, 미출시 (v0.2 예정). 프리셋 표기 공개 조건은 실조판 판정 후 별도 결정.
#set page(
  paper: "a4",
  margin: (x: 20mm, top: 22mm, bottom: 20mm),
  header: [
    #set text(font: "RepaginateSansKR", size: 9pt, fill: rgb("#6e6e6e"))
    T2 · 회의록 #h(1fr) 시안 · 미출시 (v0.2 예정)
    #v(4pt)
    #line(length: 100%, stroke: 0.7pt + rgb("#d2d2d2"))
  ],
  footer: [
    #set text(font: "RepaginateSansKR", size: 9pt, fill: rgb("#6e6e6e"))
    #align(center)[#context counter(page).display()]
    #align(center)[Typeset with Repaginate]
  ],
)
#set text(font: "RepaginateSansKR", size: 10pt, fill: rgb("#1a1a1a"), lang: "ko")
#set par(leading: 0.85em, spacing: 0.9em)
#show heading.where(level: 2): it => block(above: 16pt, below: 8pt)[
  #set text(size: 12pt, weight: "bold")
  #it.body
]
#set list(marker: text(fill: rgb("#5a4632"))[·], indent: 4pt, body-indent: 8pt, spacing: 0.7em)

#text(size: 19pt, weight: "bold")[제품 회의 회의록]
#v(10pt)
#table(
  columns: (28mm, 1fr),
  stroke: 0.7pt + rgb("#d2d2d2"),
  inset: 8pt,
  fill: (x, y) => if x == 0 { rgb("#f7f5f2") },
  [*일시*], [2027-01-05 14:00],
  [*참석*], [김예시, 이예시],
  [*안건*], [예시 안건],
)

== 결정
#list(marker: text(fill: rgb("#5a4632"))[□])[
  예시 결정 사항 · 근거 한 줄
][
  예시 결정 사항 둘 · 근거 한 줄
]

== 논의
*예시 안건*

의견과 반론을 짧게 적습니다. 결정과 할 일은 분리해 기록합니다.

== 할 일
#table(
  columns: (28mm, 1fr, 28mm),
  stroke: 0.7pt + rgb("#d2d2d2"),
  inset: 8pt,
  fill: (x, y) => if y == 0 { rgb("#f7f5f2") },
  [*담당*], [*내용*], [*마감*],
  [김예시], [예시 작업], [2027-01-09],
  [이예시], [예시 작업 둘], [2027-01-10],
)

== 다음 회의
- 2027-01-12 14:00 · 예시 안건
