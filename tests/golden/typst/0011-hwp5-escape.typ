
#set text(lang: "ko", region: "KR", font: ("RepaginateSansKR",), size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular", fill: rgb("#0f172a"))
#show raw: set text(font: ("RepaginateMono", "RepaginateSansKR"), size: 0.88em)
#show heading: set block(sticky: true)
#show raw.where(block: true): block.with(fill: rgb("#f8fafc"), inset: 8pt, radius: 4pt, width: 100%)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), footer: align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate]), numbering: "1 / 1")
#set par(leading: 0.8em, justify: true)
#show heading.where(level: 1): set text(size: 16pt, weight: "bold")
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")

2027년 HWP 5.x 원문 이스케이프 기준본

\# 제목 마커가 아닌 일반 문단과 \*\*별표 강조 아님\*\* · \`백틱 아님\`

\[라벨\](https:\/\/example.com) 및 짝 없는 대괄호 \[열림만

경로 표기 C:\\Users\\docs\\report.hwp 및 주석 기호 \/\/ 그대로 출력

\= 등호 시작 줄과 + 더하기 시작 줄, - 하이픈 시작 줄, 1. 번호 시작 줄

가격 \$29 및 메일 기호 \@ 그대로 출력
