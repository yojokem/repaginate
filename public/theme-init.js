/* 0043 (554-Muse 조건 3): 첫 페인트 전 저장 테마 적용. CSP script-src 'self'라 인라인 대신 같은 출처 동기 스크립트.
   키·값 규칙은 src/lib/theme.ts와 같다(tests/ui/theme-0043.test.ts가 묶는다). 실패는 모두 무시 = 시스템. */
(function () {
  try {
    var v = window.localStorage.getItem('rp-theme');
    if (v !== 'light' && v !== 'dark') return;
    document.documentElement.setAttribute('data-theme', v);
    // 0044 LOW-557-1: 브라우저 크롬 색도 첫 페인트 전에 (theme.ts THEME_COLOR와 같은 값, 테스트로 묶음)
    var c = v === 'dark' ? '#141412' : '#FAF8F3';
    var m = document.querySelectorAll ? document.querySelectorAll('meta[name="theme-color"]') : [];
    for (var i = 0; i < m.length; i++) m[i].setAttribute('content', c);
  } catch (e) { /* 프라이빗 모드·저장소 차단: 시스템 */ }
})();
