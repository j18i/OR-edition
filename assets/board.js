/* 게시판 공용 — 덧글, 이미지 크게 보기, 유형별 스크립트 불러오기
   유형마다의 동작은 skins/<스킨>/boards/<유형>/script.js 에 있고, 화면에 [data-board-js] 표시가 있으면 한 번만 불러옴.
   유형 스크립트는 ORBoard.on(선택자, 함수) 로 등록 → 지금 화면과 원룸 팝업 조각('frag:load')에 모두 붙음 */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function ms() { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')); return isNaN(v) ? 240 : v; }

  /* ---------- 이미지 크게 보기 ([data-zoom]) ---------- */
  var lb = null;
  function zoom(src) {
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
      lb.innerHTML = '<img alt=""><button type="button" class="sq lb-x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button>';
      document.body.appendChild(lb);
      lb.addEventListener('click', function (e) { if (e.target === lb || e.target.closest('.lb-x')) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lb.classList.contains('on')) close(); });
    }
    lb.querySelector('img').src = src;
    lb.classList.add('on');
    lb.querySelector('.lb-x').focus();
  }
  function close() { lb.classList.remove('on'); }
  document.addEventListener('click', function (e) {
    var img = e.target.closest('img[data-zoom]');
    if (img && !e.target.closest('a')) { e.preventDefault(); zoom(img.dataset.zoom || img.currentSrc || img.src); }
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
