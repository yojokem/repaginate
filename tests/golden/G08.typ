#set document(title: "Repaginate G08 — 이미지 자산", author: (), date: none)
#set page(paper: "a4", margin: (top: 22mm, bottom: 22mm, x: 20mm), numbering: "1 / 1")
#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: 10.5pt, cjk-latin-spacing: auto, number-width: "tabular")
#set par(leading: 0.8em, justify: true)
#show heading: set block(sticky: true)

// G08 이미지 자산 2장. 파일명은 내용 SHA-256이다.
//   asset A: 0f184c604f35530f89d9efb961231b33a8f00bc48b1bf0079cb6dfc4ed378ac2.png (88 bytes) — 본문 2곳 참조
//   asset B: 676edb605db7f5fc86b7c44d29ddcf885461f6eb370bcb83c69a92bb3e7e44df.png (79 bytes) — 1곳 참조
#let assetA = bytes((137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,24,0,0,0,24,8,2,0,0,0,111,21,170,175,0,0,0,31,73,68,65,84,120,218,99,112,107,218,66,21,196,48,106,208,168,65,163,6,141,26,52,106,208,168,65,3,111,16,0,110,187,87,46,131,7,50,91,0,0,0,0,73,69,78,68,174,66,96,130))
#let assetB = bytes((137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,16,0,0,0,16,8,2,0,0,0,144,145,104,54,0,0,0,22,73,68,65,84,120,218,99,216,18,101,67,18,98,24,213,48,170,97,248,106,0,0,232,167,74,16,111,102,203,251,0,0,0,0,73,69,78,68,174,66,96,130))

= 이미지 자산과 참조

첫 번째 그림입니다. 자산 A를 본문 첫 곳에서 참조합니다.

#figure(image(assetA, width: 60pt), caption: [그림 1. 자산 A — 첫 번째 참조])

두 번째 그림입니다. 같은 자산 A를 본문 둘째 곳에서 다시 참조합니다.

#figure(image(assetA, width: 44pt), caption: [그림 2. 자산 A — 두 번째 참조])

세 번째 그림은 자산 B입니다.

#figure(image(assetB, width: 48pt), caption: [그림 3. 자산 B — 단일 참조])
