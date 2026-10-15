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

  /* ---------- 갤러리 글: 왼쪽 목록 ↔ 오른쪽 슬라이드 ---------- */
  function gp(el) {
    if (el._ok) return; el._ok = 1;
    var track = el.querySelector('.gp-track'), bs = el.querySelectorAll('.gp-b'), cur = el.querySelector('[data-cur]'), n = bs.length;
    if (!track || !n) return;
    function page() { return Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); }
    function go(i) { i = (i + n) % n; track.scrollTo({ left: i * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); }
    function mark() {
      var p = page();
      Array.prototype.forEach.call(bs, function (b, j) { b.classList.toggle('on', j === p); if (j === p) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      if (cur) cur.textContent = String(p + 1);
      var on = bs[p]; if (on && on.scrollIntoView) { var nav = on.closest('.gp-nav'); if (nav) { var r = on.getBoundingClientRect(), q = nav.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom || r.left < q.left || r.right > q.right) on.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); } }
    }
    var raf = 0;
    track.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; mark(); }); }, { passive: true });
    Array.prototype.forEach.call(bs, function (b, j) { b.addEventListener('click', function () { go(j); }); });
    var pv = el.querySelector('[data-prev]'), nx = el.querySelector('[data-next]');
    if (pv) pv.addEventListener('click', function () { go(page() - 1); });
    if (nx) nx.addEventListener('click', function () { go(page() + 1); });
    el.querySelector('.gp-stage').addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') { e.preventDefault(); go(page() - 1); } if (e.key === 'ArrowRight') { e.preventDefault(); go(page() + 1); } });
    if (n < 2) el.classList.add('one');
  }
  ORBoard.on('[data-gp]', gp);
})();
