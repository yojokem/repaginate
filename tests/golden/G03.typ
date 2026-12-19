#set document(title: "Repaginate G03 — 병합 표", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

= 병합 셀과 열 폭이 지정된 표

표 1. 기준표 — 6행 × 5열, colspan 2건, rowspan 2건, 열 폭 5값 지정

#table(
  columns: (20mm, 32mm, 44mm, 16mm, 22mm),
  table.header([구분], [평가 항목], [판정 기준], [배점], [비고]),
  [A], table.cell(colspan: 2)[문서 구조], [10점], [상],
  [A], [표 병합], [셀 병합 유지], [10점], [중],
  table.cell(rowspan: 2)[B], [인쇄 품질], [여백 12mm 이상], [10점], table.cell(rowspan: 2)[필수],
  [페이지 번호], [1 / N 형식], [5점],
  [C], table.cell(colspan: 2)[코드 임베드], [5점], [하],
)

표 아래 문단입니다. 병합 셀 두 건과 행 병합 두 건이 원래 자리에 그대로 남아 있다.
