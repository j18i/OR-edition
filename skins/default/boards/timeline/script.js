/* 게시판 유형: timeline — 로드비 — 글이 흐르듯 이어지고 그 자리에서 읽음
   assets/board.js 가 이 유형 화면을 만나면 불러옴. 원룸 팝업 조각에도 다시 붙음 */
(function () {
  'use strict';
  var reduce = ORBoard.reduce, ms = ORBoard.ms;

  /* ---------- 로드비: 더 보기 ---------- */
  function timeline(btn) {
    if (btn._ok) return; btn._ok = 1;
    btn.addEventListener('click', function () {
      var url = btn.dataset.more;
      if (!url || btn.disabled) return;
      btn.disabled = true;
      var u = new URL(url, location.href); u.searchParams.set('frag', '1');
      fetch(u.href, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var list = btn.parentElement.querySelector('[data-timeline]');
        doc.querySelectorAll('.tl-item').forEach(function (it, i) {
          it.classList.add('in'); it.style.animationDelay = (i * 40) + 'ms'; it.classList.add('tl-new');
          list.appendChild(document.adoptNode(it));
        });
        var next = doc.querySelector('[data-more]');
        if (next) { btn.dataset.more = next.dataset.more; btn.disabled = false; } else btn.remove();
      }).catch(function () { btn.disabled = false; });
    });
  }

  ORBoard.on('[data-more]', timeline);

  /* ---------- 덧글 접기 단추: 접고 나서 그 글의 덧글 줄이 화면에 보이게 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cmt-close]');
    if (!b) return;
    var d = b.closest('details');
    if (!d) return;
    d.open = false;
    var s = d.querySelector('summary');
    if (s.getBoundingClientRect().top < 0) s.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  });
})();
