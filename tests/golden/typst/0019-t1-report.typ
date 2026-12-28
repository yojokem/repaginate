// T1 깔끔한 보고서 골든 후보 0019-t1-report.typ (448-Muse v2 원본, 449-피클 배정)
// 폰트: RepaginateSansKR 단일 (0017 pdffonts 허용목록 준수, 세리프 제목은 굵은 산세리프로 대체)
// 상태: 시안, 미출시 (v0.2 예정). 프리셋 표기 공개 조건은 실조판 판정 후 별도 결정.
#set page(
  paper: "a4",
  margin: (x: 20mm, top: 22mm, bottom: 20mm),
  header: [
    #set text(font: "RepaginateSansKR", size: 9pt, fill: rgb("#6e6e6e"))
    T1 · 깔끔한 보고서 #h(1fr) 시안 · 미출시 (v0.2 예정)
    #v(4pt)
    #line(length: 100%, stroke: 0.7pt + rgb("#d2d2d2"))
  ],
  footer: [
    #set text(font: "RepaginateSansKR", size: 9pt, fill: rgb("#6e6e6e"))
    #align(center)[#context counter(page).display()]
    #align(center)[Typeset with Repaginate]
  ],
)
#set text(font: "RepaginateSansKR", size: 10.5pt, fill: rgb("#1a1a1a"), lang: "ko")
#set par(leading: 0.85em, spacing: 0.9em)
#show heading.where(level: 2): it => block(above: 16pt, below: 8pt)[
  #set text(size: 12pt, weight: "bold")
  #it.body
]
#set list(marker: text(fill: rgb("#5a4632"))[·], indent: 4pt, body-indent: 8pt, spacing: 0.7em)
#set enum(indent: 4pt, body-indent: 8pt, spacing: 0.7em)

#text(size: 20pt, weight: "bold")[주간 보고서]
#v(6pt)
#text(size: 10.5pt, fill: rgb("#6e6e6e"))[기간 2027-01-04 \~ 2027-01-08 · 작성 김예시]

== 요약
이번 주 핵심 결과를 세 줄 이내로 적습니다. 예시 문장이며 실제 수치가 아닙니다.

== 진행한 일
- 예시 항목 하나 · 결과와 근거를 한 줄로
- 예시 항목 둘 · 결과와 근거를 한 줄로

== 수치
#table(
  columns: (2fr, 1fr, 1fr),
  stroke: 0.7pt + rgb("#d2d2d2"),
  inset: 8pt,
  fill: (x, y) => if y == 0 { rgb("#f7f5f2") },
  [*지표*], [*지난 주*], [*이번 주*],
  [예시 지표], [0], [0],
)

== 다음 주 계획
+ 계획 하나 · 마감 2027-01-12
+ 계획 둘 · 마감 2027-01-14

== 막힌 것
- 예시 문제 · 필요한 결정 또는 도움
