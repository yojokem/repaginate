#set document(title: "Repaginate G10 — 정규화 허용", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

= 정규화 허용 항목

// 원본 입력의 특성: CRLF 줄바꿈, 연속 공백 3곳, 빈 문단 5개, 키 순서가 뒤섞인 JSON 1개.
// 허용 5종 중 ①(CRLF→LF·연속 공백) ②(빈 문단 트림) ③(JSON 키 사전순)만 적용된 기대 출력이다.

첫 문단입니다. 연속 공백이 하나로 정리되었습니다.

둘째 문단입니다. 줄바꿈은 운영체제와 무관하게 LF 하나로 통일됩니다.

셋째 문단입니다. 빈 문단 다섯 개는 트림되어 문서에 남지 않습니다.

넷째 문단입니다. 문단 사이의 간격은 문단 사이 여백으로만 표현됩니다.

#raw(block: true, lang: "json", "{\"align\":\"left\",\"gap\":12,\"title\":\"정규화\",\"version\":1}")

다섯째 문단입니다. 위 JSON의 속성 키는 사전순(align, gap, title, version)으로 정렬되어 있습니다.
