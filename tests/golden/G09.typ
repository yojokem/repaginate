#set document(title: "Repaginate G09 — unknown 노드", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

= 미지원 노드 보존

편집기가 모르는 블록 하나가 구조에 들어 있어도 원형 데이터를 그대로 보존한다.

#block(inset: 8pt, stroke: 0.5pt + luma(160))[
  *미지원 노드 폴백 — type: x-future*

  #raw(block: true, lang: "json", "{\"type\": \"x-future\", \"id\": \"u-01\", \"payload\": {\"label\": \"미래 확장\", \"version\": 2}}")
]

폴백 블록 아래의 본문입니다. 미지원 노드는 삭제되지 않고 다음 편집 왕복에서도 같은 자리에 남는다.
