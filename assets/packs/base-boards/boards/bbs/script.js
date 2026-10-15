/* 게시판 유형: bbs(긴 글) — 목록 아코디언. 펼친 글은 늘 하나(.lw-i.on): 처음엔 맨 위 글,
   커서가 다른 글에 잠깐 머물면(지나가기만 하면 바뀌지 않게) 그 글로, 키보드로 고르면 바로. 목록 밖으로 나가도 마지막 글은 열린 채.
   홈 앱은 client/src/boards/views.tsx 가 같은 일을 함 */
(function () {
  'use strict';
  function acc(ol) {
    if (ol._ok) return; ol._ok = 1;
    var t = 0;
    function on(li) {
      if (!li || li.classList.contains('on')) return;
      Array.prototype.forEach.call(ol.children, function (x) { x.classList.toggle('on', x === li); });
    }
    if (!ol.querySelector('.lw-i.on') && ol.firstElementChild) ol.firstElementChild.classList.add('on');
    ol.addEventListener('pointerover', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var li = e.target.closest('.lw-i');
      clearTimeout(t);
      if (li) t = setTimeout(function () { on(li); }, 90);
    });
    ol.addEventListener('pointerleave', function () { clearTimeout(t); });
    ol.addEventListener('focusin', function (e) { on(e.target.closest('.lw-i')); });
  }
  ORBoard.on('[data-lw]', acc);
})();
