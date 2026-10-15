/* 화면 효과 공용 — 효과 팩(kind=effect)의 스크립트가 씀. 효과마다:
     ORFx.define('효과 id', function (host, opts) { … })
   host = null 이면 화면 전체(사이트), 상자이면 그 안(관리자 미리보기). opts = { bg: 배경 그림 주소, preview: 미리보기인지 }
   사이트: <script src="assets/fx.js" data-auto="효과 id" data-bg="…"> 다음에 효과 스크립트 → define 되는 즉시 띄움.
   홈 위 창 안의 페이지(html.in-sheet)에는 띄우지 않음. 관리자 미리보기: ORFx.preview(상자, id) */
(function () {
  'use strict';
  if (window.ORFx) return;
  var me = document.currentScript, defs = {}, waits = {}, shown = false;   // shown: 사이트 효과는 한 번만 (스크립트를 다시 불러와도)
  var auto = me ? me.getAttribute('data-auto') || '' : '', opts = { bg: me ? me.getAttribute('data-bg') || '' : '', o: {} };
  try { opts.o = JSON.parse(me && me.getAttribute('data-opts') || '{}') || {}; } catch (e) { /* 기본값 */ }   // 효과 조절 값 (관리 > 디자인)
  function ready(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn); }
  window.ORFx = {
    define: function (id, mount) {
      defs[id] = mount;
      (waits[id] || []).forEach(function (f) { f(); });
      delete waits[id];
      if (id === auto && !shown && !document.documentElement.classList.contains('in-sheet')) { shown = true; ready(function () { mount(null, opts); }); }
    },
    /** 미리보기: 효과가 조절 값을 바로 바꾸는 기능(set)을 돌려주면 그것을 돌려줌 (o.o = 조절 값) */
    preview: function (el, id, o) {
      var out = null, run = function () { out = defs[id](el, Object.assign({}, opts, { preview: true, o: {} }, o || {})) || null; };
      if (defs[id]) run(); else (waits[id] = waits[id] || []).push(run);
      return out;
    },
    has: function (id) { return !!defs[id]; },
    /** 사이트 효과가 쉴 때: 탭이 숨었거나, 열린 창(게시판 등)이 화면을 거의 다 덮었을 때 (0.4초마다 한 번만 잼) */
    rest: function () {
      if (document.hidden) return true;
      var n = performance.now();
      if (n - restAt < 400) return restV;
      restAt = n; restV = false;
      var mode = document.documentElement.getAttribute('data-pause') || 'cover';   // 관리 > 사이트 설정 > 성능
      if (mode === 'never') return false;
      if (mode === 'open' && document.documentElement.classList.contains('sheet-open')) return (restV = true);
      if (document.documentElement.classList.contains('sheet-open')) {
        var area = innerWidth * innerHeight;
        document.querySelectorAll('.as-sheet:not([data-phase=out])').forEach(function (sh) {
          var q = sh.getBoundingClientRect(), w = Math.max(0, Math.min(innerWidth, q.right) - Math.max(0, q.left)), h = Math.max(0, Math.min(innerHeight, q.bottom) - Math.max(0, q.top));
          if (w * h >= area * 0.85) restV = true;
        });
      }
      return restV;
    },
    /** 그리기 빠르기 제한: 모니터가 120 · 165Hz 여도 fps 번까지만 (움직임은 시간 기준이라 느려지지 않음). st = 효과마다 {} 하나 */
    pace: function (st, now, fps) {
      if (now - (st.t || 0) < 1000 / (fps || 30) - 2) return false;
      st.t = now;
      return true;
    }
  };
  var restAt = 0, restV = false;
})();
