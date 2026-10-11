/* 게시판 유형: gallery — 이미지 중심. 틈 없이 쌓기(메이슨리) 또는 슬라이드
   assets/board.js 가 이 유형 화면을 만나면 불러옴. 원룸 팝업 조각에도 다시 붙음 */
(function () {
  'use strict';
  var reduce = ORBoard.reduce, ms = ORBoard.ms;

  /* ---------- 갤러리 슬라이드 ---------- */
  function slider(el) {
    if (el._ok) return; el._ok = 1;
    var track = el.querySelector('.gl-track'), dots = el.querySelector('.gl-dots'), slides = track.children;
    function page() { return Math.round(track.scrollLeft / track.clientWidth); }
    function go(i) { track.scrollTo({ left: Math.max(0, i) * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); }
    var n = Math.max(1, Math.ceil(track.scrollWidth / track.clientWidth));
    dots.innerHTML = '';
    for (var i = 0; i < n && i < 30; i++) dots.appendChild(document.createElement('i'));
    function mark() { Array.prototype.forEach.call(dots.children, function (d, j) { d.classList.toggle('on', j === page()); }); }
    track.addEventListener('scroll', function () { requestAnimationFrame(mark); }, { passive: true });
    el.querySelector('[data-prev]').addEventListener('click', function () { go(page() - 1); });
    el.querySelector('[data-next]').addEventListener('click', function () { go(page() + 1 >= n ? 0 : page() + 1); });
    el.tabIndex = 0;
    el.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') go(page() - 1); if (e.key === 'ArrowRight') go(page() + 1); });
    mark();
    if (!slides.length) el.classList.add('empty');
  }

  ORBoard.on('[data-slider]', slider);
})();
