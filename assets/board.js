/* 게시판 공용 — 덧글, 이미지 크게 보기, 유형별 스크립트 불러오기
   유형마다의 동작은 skins/<스킨>/boards/<유형>/script.js 에 있고, 화면에 [data-board-js] 표시가 있으면 한 번만 불러옴.
   유형 스크립트는 ORBoard.on(선택자, 함수) 로 등록 → 지금 화면과 원룸 팝업 조각('frag:load')에 모두 붙음 */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function ms() { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')); return isNaN(v) ? 240 : v; }

  /* ---------- 이미지 크게 보기 ([data-zoom]) — 같은 묶음(.b-imgs · [data-zoom-group])의 그림은 슬라이드로 (← → · 끌기 · 단추, 숨은 그림도 포함) ---------- */
  var lb = null, list = [], at = 0;
  function show(i) {
    at = (i + list.length) % list.length;
    var im = lb.querySelector('img');
    im.classList.remove('in'); void im.offsetWidth;
    im.src = list[at]; im.classList.add('in');
    var many = list.length > 1;
    lb.querySelector('.lb-n').textContent = many ? (at + 1) + ' / ' + list.length : '';
    lb.querySelectorAll('.lb-p,.lb-nx').forEach(function (b) { b.hidden = !many; });
  }
  function zoom(srcs, i) {
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
      lb.innerHTML = '<img alt="" draggable="false"><span class="lbl lb-n"></span>' +
        '<button type="button" class="sq lb-p" title="이전 그림 (←)"><i class="ph ph-caret-left"></i><span class="sr">이전</span></button>' +
        '<button type="button" class="sq lb-nx" title="다음 그림 (→)"><i class="ph ph-caret-right"></i><span class="sr">다음</span></button>' +
        '<button type="button" class="sq lb-x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button>';
      document.body.appendChild(lb);
      lb.addEventListener('click', function (e) {
        if (lb._drag) { lb._drag = 0; return; }
        if (e.target.closest('.lb-p')) show(at - 1);
        else if (e.target.closest('.lb-nx')) show(at + 1);
        else if (e.target === lb || e.target.closest('.lb-x')) close();
      });
      document.addEventListener('keydown', function (e) {
        if (!lb.classList.contains('on')) return;
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft' && list.length > 1) show(at - 1);
        else if (e.key === 'ArrowRight' && list.length > 1) show(at + 1);
      });
      // 끌어서 넘기기 (손가락 · 마우스)
      var sx = null;
      lb.addEventListener('pointerdown', function (e) { if (list.length > 1 && !e.target.closest('button')) sx = e.clientX; });
      lb.addEventListener('pointerup', function (e) {
        if (sx === null) return;
        var dx = e.clientX - sx; sx = null;
        if (Math.abs(dx) > 40) { lb._drag = 1; show(at + (dx < 0 ? 1 : -1)); }
      });
    }
    list = srcs; show(i || 0);
    lb.classList.add('on');
    lb.querySelector('.lb-x').focus();
  }
  function close() { lb.classList.remove('on'); }
  document.addEventListener('click', function (e) {
    // '+3' 칸을 눌러도 그 칸의 그림부터
    var more = e.target.closest('.b-more');
    var img = more ? more.querySelector('img[data-zoom]') : e.target.closest('img[data-zoom]');
    if (!img || e.target.closest('a')) return;
    e.preventDefault();
    var g = img.closest('[data-zoom-group], .b-imgs');
    var all = g ? Array.prototype.slice.call(g.querySelectorAll('img[data-zoom]')) : [img];
    zoom(all.map(function (x) { return x.dataset.zoom || x.currentSrc || x.src; }), Math.max(0, all.indexOf(img)));
  });

  /* ---------- 덧글: 답글 버튼 → 입력 칸을 그 덧글 밑으로 옮김, Ctrl+Enter 로 보내기 ---------- */
  function comments(sec) {
    if (sec._ok) return; sec._ok = 1;
    var form = sec.querySelector('.cmt-f');
    if (!form) return;
    var home = document.createComment('cmt-form'), re = form.querySelector('.cmt-re'), ta = form.querySelector('textarea');
    form.parentNode.insertBefore(home, form);
    function reset() {
      form.elements.parent.value = '';
      re.hidden = true;
      home.parentNode.insertBefore(form, home.nextSibling);
    }
    sec.addEventListener('click', function (e) {
      var b = e.target.closest('[data-reply]');
      if (b) {
        var li = b.closest('.cmt-i');
        if (form.elements.parent.value === b.dataset.reply) { reset(); return; }
        form.elements.parent.value = b.dataset.reply;
        re.querySelector('span').textContent = b.dataset.replyName || '';
        re.hidden = false;
        li.appendChild(form);
        ta.focus();
        return;
      }
      if (e.target.closest('[data-reply-cancel]')) { reset(); ta.focus(); }
    });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (form.reportValidity()) form.requestSubmit ? form.requestSubmit() : form.submit(); }
    });
  }

  /* ---------- 유형별 스크립트 ---------- */
  var hooks = [], loaded = {};
  window.ORBoard = {
    reduce: reduce, ms: ms,
    on: function (sel, fn) { hooks.push([sel, fn]); document.querySelectorAll(sel).forEach(fn); }
  };
  function load(root) {
    root.querySelectorAll('[data-board-js]').forEach(function (m) {
      var src = m.dataset.boardJs;
      if (loaded[src]) return; loaded[src] = 1;
      var sc = document.createElement('script'); sc.src = src; document.head.appendChild(sc);
    });
  }

  function init(root) {
    root.querySelectorAll('.cmt').forEach(comments);
    hooks.forEach(function (h) { root.querySelectorAll(h[0]).forEach(h[1]); });
    load(root);
  }
  init(document);
  document.addEventListener('frag:load', function (e) { init(e.detail); });
})();
