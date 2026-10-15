/* 뮤직 플레이어 — 안쪽 화면 (바깥 틀 assets/music.js 의 window.parent.ORMusic 과 이어 줌)
   - 그리드 '뮤직' 블록: 바깥 플레이어와 같은 모양 + 곡 이름·진행 막대·조작 단추
   - 사이트 밖으로 나가는 링크는 틀째로 이동 (다른 사이트는 안쪽 화면에 뜨지 않을 수 있음)
   원룸 가구의 재생·애니메이션은 assets/room.js 가 같은 ORMusic 을 직접 씀 */
(function () {
  'use strict';
  function api() { try { return window.ORMusic || (window.parent !== window && window.parent.ORMusic) || null; } catch (e) { return window.ORMusic || null; } }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target) return;
    try { if (window.top !== window && new URL(a.href, location.href).origin !== location.origin) a.target = '_top'; } catch (x) {}
  }, true);

  function btn(act, ic, label) { return '<button type="button" class="sq ghost mp-b" data-act="' + act + '" title="' + label + '"><i class="ph ph-' + ic + '"></i><span class="sr">' + label + '</span></button>'; }
  function block(el, M) {
    if (el._mb) return; el._mb = 1;
    el.innerHTML = '<span class="mb-face mp-' + M.skin + '">' + (M.face || '') + '</span>' +
      '<div class="mb-main">' + '<div class="mp-head"><span class="mp-no" title="지금 곡 / 전체 곡"><i class="ph ph-playlist"></i><b>--/--</b></span></div>' +
      '<div class="mp-name"><b class="mp-title">…</b></div>' + '<div class="mp-prog"><span class="mp-cur">0:00</span><div class="mp-bar" data-act="seek" role="slider" aria-label="재생 위치" tabindex="0"><i></i></div><span class="mp-dur">0:00</span></div>' +
      '<div class="mp-ctl">' + btn('prev', 'skip-back', '이전 곡') + btn('toggle', 'play', '재생') + btn('next', 'skip-forward', '다음 곡') + '</div></div>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'seek') { var r = b.getBoundingClientRect(); M.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); return; }
      if (M[b.dataset.act]) M[b.dataset.act]();
    });
    var off = M.on(function (st) {
      if (!el.isConnected) { off && off(); return; }
      el.dataset.state = st.playing ? 'playing' : 'paused';
      el.querySelectorAll('.mp-title').forEach(function (t) { if (st.title && t.textContent !== st.title) t.textContent = st.title; });
      var art = st.id ? 'url("https://i.ytimg.com/vi/' + st.id + '/mqdefault.jpg")' : '';
      el.querySelectorAll('.mp-art').forEach(function (a) { a.style.backgroundImage = art; });
      el.querySelector('.mp-no b').textContent = st.n ? (st.i + 1) + '/' + st.n : '--/--';
      el.querySelector('.mp-cur').textContent = fmt(st.t);
      el.querySelector('.mp-dur').textContent = fmt(st.d);
      el.querySelector('.mp-bar i').style.width = (st.d ? st.t / st.d * 100 : 0) + '%';
      var tg = el.querySelector('[data-act=toggle]');
      tg.querySelector('i').className = 'ph ph-' + (st.playing ? 'pause' : 'play');
      tg.title = st.playing ? '일시 정지' : '재생';
    });
  }
  // 플레이어가 준비될 때까지 잠깐 기다림. 홈 앱이 블록을 나중에 넣으면 ORMusicBlocks(그 상자) 로 다시
  function scan(root) {
    var tries = 0;
    (function wait() {
      var M = api();
      if (M && M.on) { root.querySelectorAll('[data-music-block]').forEach(function (el) { block(el, M); }); return; }
      if (++tries < 40) setTimeout(wait, 250);
    })();
  }
  window.ORMusicBlocks = scan;
  scan(document);
  document.addEventListener('frag:load', function (e) { var M = api(); if (M) e.detail.querySelectorAll('[data-music-block]').forEach(function (el) { block(el, M); }); });
})();
