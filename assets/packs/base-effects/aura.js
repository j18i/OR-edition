/* 화면 효과 '그라데이션' — 마우스(손가락)를 따라 빛 그라데이션 층들이 서로 반대로 움직임
   (codepen MarkBoots 'Background gradient moves with mouse' 방식을 참고해 직접 작성. 색은 사이트 토큰, 배경 설정 위에 섞임 — looks.css)
   화면 전체는 <html> 의 --posX/--posY, 관리자 미리보기 상자(.lk-aura)는 그 상자 기준으로 따로 */
(function () {
  'use strict';
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (document.documentElement.classList.contains('in-sheet')) return;   // 홈 위 창 안의 페이지에는 효과 없음
  var raf = 0, ev = null;
  function set(el, r, x, y) {
    el.style.setProperty('--posX', Math.round(x - r.left - r.width / 2));
    el.style.setProperty('--posY', Math.round(y - r.top - r.height / 2));
  }
  function paint() {
    raf = 0;
    var x = ev.clientX, y = ev.clientY, root = document.documentElement;
    if (document.body.classList.contains('look-aura')) set(root, { left: 0, top: 0, width: innerWidth, height: innerHeight }, x, y);
    document.querySelectorAll('.lk-aura').forEach(function (el) { set(el, el.getBoundingClientRect(), x, y); });
  }
  document.addEventListener('pointermove', function (e) { ev = e; if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
  // 그리는 일은 CSS(looks.css) 가 하고, 여기서는 마우스 자리만 넘김 → 띄울 것은 없음
  window.ORFx && ORFx.define('aura', function () {});
})();
