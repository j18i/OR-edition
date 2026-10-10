/* 화면 효과 '눈' — 순수 CSS 눈 (codepen alphardex 'Snow (Pure CSS)' 방식을 참고해 직접 작성)
   눈송이마다 시작 자리 · 크기 · 투명도 · 속도 · 늦게 출발을 무작위로 정하고,
   떨어지는 도중 한 번(30~80% 지점) 옆으로 흔들렸다가 반쯤 되돌아가며 바닥까지 내림. 은은하게 빛이 번짐.
   window.ORSnow(host, 개수) — host 가 없으면 화면 전체(사이트), 있으면 그 상자 안(관리자 미리보기).
   글 위에 깔리지만 누를 수 없음. 움직임 줄이기 설정이면 멈춘 채로 */
(function () {
  'use strict';
  var me = document.currentScript;
  function make(host, n) {
    var layer = document.createElement('div');
    layer.className = 'snow-layer' + (host ? ' in' : '');
    layer.setAttribute('aria-hidden', 'true');
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function fill() {
      var W = host ? host.clientWidth : innerWidth, H = host ? host.clientHeight : innerHeight, html = '';
      for (var i = 0; i < n; i++) {
        var x = rnd(0, W), off = rnd(-W * 0.1, W * 0.1), t = [30, 40, 50, 60, 70, 80][Math.floor(Math.random() * 6)];
        var s = rnd(0.12, 1), dur = rnd(10, 30) * (host ? 0.5 : 1);
        html += '<i class="sn sn-' + t + '" style="--x0:' + x.toFixed(1) + 'px;--x1:' + (x + off).toFixed(1) + 'px;--x2:' + (x + off / 2).toFixed(1) + 'px;' +
          '--y1:' + (H * t / 100).toFixed(1) + 'px;--h:' + (H + 10) + 'px;--s:' + s.toFixed(3) + ';opacity:' + rnd(0.15, 1).toFixed(2) + ';' +
          'animation-duration:' + dur.toFixed(1) + 's;animation-delay:' + (-rnd(0, 30)).toFixed(1) + 's"></i>';
      }
      layer.innerHTML = html;
    }
    fill();
    (host || document.body).appendChild(layer);
    var rt;
    if (host && window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(fill, 200); }).observe(host);
    else addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(fill, 200); });
    return layer;
  }
  window.ORSnow = make;
  if (me && me.hasAttribute('data-auto') && !document.documentElement.classList.contains('in-sheet')) {   // 홈 위 창 안의 페이지에는 효과 없음
    var go = function () { make(null, innerWidth < 640 ? 90 : 160); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
})();
