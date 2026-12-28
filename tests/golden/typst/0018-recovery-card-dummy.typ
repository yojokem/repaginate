#set page(paper: "a4", margin: 18.6mm, footer: align(right, text(size: 6.5pt, fill: rgb("#5C574F"))[Typeset with Repaginate]))
#set text(lang: "ko", region: "KR", font: ("RepaginateSansKR",), size: 10pt, fill: rgb("#1A1916"))
#set par(leading: 0.75em)

#grid(
  columns: (1fr, auto),
  align: (left + horizon, right + horizon),
  text(size: 16pt, weight: "bold", "Repaginate"),
  text(size: 10pt, fill: rgb("#5C574F"), "복구 키 보관 카드"),
)
#v(3mm)
#line(length: 100%, stroke: 1.2pt + rgb("#1A1916"))
#v(6mm)
#block(
  width: 100%,
  inset: (x: 10pt, y: 7pt),
  stroke: 0.75pt + rgb("#7A2E2E"),
  fill: rgb("#FAF8F3"),
)[
  #align(center, text(size: 9pt, weight: "bold", fill: rgb("#7A2E2E"), "시안 · 미출시 · 더미 키(실제 키 아님)"))
]
#v(14mm)
#block(
  width: 100%,
  inset: (x: 14pt, y: 18pt),
  stroke: 1pt + rgb("#1A1916"),
  radius: 3pt,
)[
  #align(center, text(
    font: ("DejaVu Sans Mono", "RepaginateSansKR"),
    size: 18pt,
    weight: "regular",
    tracking: 0.06em,
    "XXXX-XXXX-DEMO-ONLY",
  ))
]

#v(12mm)
#text(size: 11pt, weight: "bold", "보관 확인 체크리스트")
#v(4mm)
#block(below: 2.5mm)[#text(size: 9.5pt, fill: rgb("#1A1916"), "□ 인쇄 후 안전한 오프라인 공간에 보관했습니다.")]
#block(below: 2.5mm)[#text(size: 9.5pt, fill: rgb("#1A1916"), "□ 화면 캡처, 클라우드, 메신저에 키를 저장하지 않았습니다.")]
#block(below: 0mm)[#text(size: 9.5pt, fill: rgb("#1A1916"), "□ 타인과 공유하지 않고 본인만 접근할 수 있게 두었습니다.")]

#v(10mm)
#text(size: 11pt, weight: "bold", "보관 메모")
#v(4mm)
#block(
  width: 100%,
  inset: 10pt,
  stroke: 0.75pt + rgb("#E4DFD4"),
  radius: 2pt,
)[
  #text(size: 9.5pt, fill: rgb("#5C574F"), "발급 일자: ____ - __ - __")
  #v(6mm)
  #line(length: 100%, stroke: 0.5pt + rgb("#E4DFD4"))
  #v(8mm)
  #line(length: 100%, stroke: 0.5pt + rgb("#E4DFD4"))
]

#v(12mm)
#block(
  width: 100%,
  inset: 12pt,
  stroke: 0.75pt + rgb("#5C574F"),
  fill: rgb("#FAF8F3"),
  radius: 2pt,
)[
  #text(size: 9.5pt, weight: "bold", "기기에서만 생성 · 서버 미보관 / 분실 시 복구 불가")
  #v(2mm)
  #text(size: 9pt, fill: rgb("#5C574F"), "이 카드는 사용자의 브라우저 안에서만 만들어지며 외부 서버로 전송되거나 저장되지 않습니다. 분실하면 키를 다시 찾을 수 없으므로 인쇄본을 안전한 곳에 보관해 주세요.")
]
