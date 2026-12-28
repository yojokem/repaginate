// T3 한 장 이력서 골든 후보 0021-t3-resume.typ (448-Muse v2 원본, 449-피클 배정)
// 폰트: RepaginateSansKR 단일 (0017 pdffonts 허용목록 준수, 이름은 굵은 산세리프로 대체)
// 상태: 시안, 미출시 (v0.2 예정). 프리셋 표기 공개 조건은 실조판 판정 후 별도 결정.
#set page(
  paper: "a4",
  margin: (x: 20mm, top: 22mm, bottom: 20mm),
  header: [
    #set text(font: "RepaginateSansKR", size: 9pt, fill: rgb("#6e6e6e"))
    T3 · 한 장 이력서 #h(1fr) 시안 · 미출시 (v0.2 예정)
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
#set list(marker: text(fill: rgb("#5a4632"))[·], indent: 4pt, body-indent: 8pt, spacing: 0.7em)
#let sec(title) = block(above: 18pt, below: 10pt)[
  #set text(size: 10pt, weight: "bold", fill: rgb("#5a4632"), tracking: 0.35em)
  #title
  #v(5pt)
  #line(length: 100%, stroke: 0.7pt + rgb("#d2d2d2"))
]

#text(size: 22pt, weight: "bold")[김예시]
#v(6pt)
#text(size: 11pt, fill: rgb("#6e6e6e"))[예시 직무 · 한 줄 소개를 적습니다]

#sec[경력]
*예시 회사 · 예시 역할 (2024-2026)*
- 성과를 동사와 수치로 한 줄 적습니다
- 성과 둘을 동사와 수치로 한 줄 적습니다

#sec[프로젝트]
- 예시 프로젝트 · 무엇을 만들었고 결과가 어땠는지

#sec[기술]
예시 기술, 예시 기술, 예시 기술

#sec[연락]
example\@example.com
