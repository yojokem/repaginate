#set document(title: "Repaginate G06 — 컨테이너 2단계", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

#show heading.where(level: 2): it => block(sticky: true, it)

= 컨테이너 2단계 기준 샘플

// G06: 바깥 컨테이너(depth 1, 2단) 안에 안쪽 컨테이너(depth 2) 하나.
// 3단계 컨테이너 시도 1건은 depth 상한 2로 차단되어 렌더하지 않는다.
// LossReport: container_depth_limit = 1 (차단 1건, 문서 본문에는 미노출)

#block(breakable: true, width: 100%, inset: 10pt, stroke: 0.6pt + luma(140))[
  *바깥 컨테이너 — depth 1 (2단)*

  #columns(2, gutter: 7mm)[
    바깥 컨테이너의 왼쪽 단입니다. 이 안에 안쪽 컨테이너가 놓인다. 바깥 컨테이너는 두 개의 단으로 나뉘어 같은 내용을 나란히 배치한다. 컨테이너의 깊이는 최대 두 단계까지만 허용하며, 세 번째 단계의 시도는 차단된다.

    안쪽 컨테이너는 depth 2에 해당하며 바깥 컨테이너의 레이아웃 안에서 독립된 여백과 테두리를 가진다.

    #block(breakable: true, width: 100%, inset: 8pt, stroke: 0.5pt + luma(160))[
      *안쪽 컨테이너 — depth 2*

      안쪽 컨테이너의 본문입니다. 이 블록은 더 이상 컨테이너를 중첩하지 않는다. depth 2에서 중첩이 멈추므로 레이아웃 계산이 단순해지고 인쇄 결과가 예측 가능해진다.
    ]

    오른쪽 단의 본문입니다. 컨테이너 안의 두 단은 같은 깊이의 내용을 나눠 담고, 바깥 컨테이너가 끝나는 지점에서 다시 한 단으로 돌아온다. 컨테이너 안의 표와 목록도 같은 구조를 따른다.
  ]
]

바깥 컨테이너가 끝난 뒤의 본문 문단입니다. 컨테이너는 문서 전체가 아니라 특정 위치에 적용되는 지역 레이아웃이다.
