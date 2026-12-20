#set page(width: 600pt, height: 315pt, margin: 0pt, fill: rgb("#0f172a"))
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", fill: rgb("#f8fafc"))


#pad(x: 42pt, y: 36pt)[
  #grid(
    columns: (1.25fr, 1fr),
    gutter: 28pt,
    [
      #box(fill: rgb("#1d4ed8"), inset: (x: 10pt, y: 4pt), radius: 99pt)[
        #text(size: 10pt, weight: "bold", fill: white)[100% 브라우저 로컬 · 서버 업로드 0]
      ]
      #v(14pt)
      #text(size: 34pt, weight: "bold")[Repaginate]
      #v(8pt)
      #text(size: 16pt, fill: rgb("#cbd5e1"))[
        노션·텍스트 복붙 한 번으로\
        인쇄용 A4 2단·개조식 PDF 즉시 조판
      ]
      #v(24pt)
      #text(size: 11pt, fill: rgb("#94a3b8"))[
        로그인 없음 · 무료 체험 · 2단 / 개조식 / 보고서 3종 프리셋
      ]
    ],
    [
      #box(fill: white, width: 100%, height: 243pt, radius: 8pt, inset: 14pt)[
        #set text(fill: rgb("#0f172a"), size: 7.5pt)
        #text(size: 10pt, weight: "bold")[A4 2단 시험·요약 노트]
        #v(6pt)
        #columns(2, gutter: 10pt)[
          *1. 핵심 개념 정리*\
          • 긴 노션 필기를 자동 2단 분할\
          • 인쇄 여백·행간·쪽 번호 고정\
          • 한글/영문 혼용 간격 자동 보정\
          #colbreak()
          *2. 프라이버시 보장*\
          • 입력 원문 외부 서버 전송 0\
          • 브라우저 내 1초 미만 PDF 생성\
          • 인쇄·태블릿 필기 즉시 호환
        ]
      ]
    ],
  )
]
