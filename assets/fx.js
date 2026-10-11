/* 화면 효과 공용 — 효과 팩(kind=effect)의 스크립트가 씀. 효과마다:
     ORFx.define('효과 id', function (host, opts) { … })
   host = null 이면 화면 전체(사이트), 상자이면 그 안(관리자 미리보기). opts = { bg: 배경 그림 주소, preview: 미리보기인지 }
   사이트: <script src="assets/fx.js" data-auto="효과 id" data-bg="…"> 다음에 효과 스크립트 → define 되는 즉시 띄움.
   홈 위 창 안의 페이지(html.in-sheet)에는 띄우지 않음. 관리자 미리보기: ORFx.preview(상자, id) */
(function () {
  'use strict';
  if (window.ORFx) return;
  var me = document.currentScript, defs = {}, waits = {}, shown = false;   // shown: 사이트 효과는 한 번만 (스크립트를 다시 불러와도)
  var auto = me ? me.getAttribute('data-auto') || '' : '', opts = { bg: me ? me.getAttribute('data-bg') || '' : '' };
  function ready(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn); }
  window.ORFx = {
    define: function (id, mount) {
      defs[id] = mount;
      (waits[id] || []).forEach(function (f) { f(); });
      delete waits[id];
      if (id === auto && !shown && !document.documentElement.classList.contains('in-sheet')) { shown = true; ready(function () { mount(null, opts); }); }
    },
    preview: function (el, id, o) {
      var run = function () { defs[id](el, Object.assign({}, opts, { preview: true }, o || {})); };
      if (defs[id]) run(); else (waits[id] = waits[id] || []).push(run);
    },
    has: function (id) { return !!defs[id]; }
  };
})();
