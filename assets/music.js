/* 뮤직 플레이어 — 바깥 틀 (core/music.php page_frame)
   - 안쪽 화면(iframe)이 이동하면 주소창·제목을 그 페이지로 맞춤 → 주소 복사·새로고침이 그대로 됨
   - 유튜브 재생목록: 소리를 끈 채 자동 재생으로 시작하고, 방문자가 처음 누르거나 키를 누르는 순간 소리를 켬
     (브라우저는 사용자의 동작 없이 소리 나는 자동 재생을 막음 → 허용되는 방식으로 바로 시작)
   - 새로고침해도 이어지게 곡 번호·위치를 sessionStorage 에 잠깐 기억
   - 안쪽 화면은 window.parent.ORMusic 으로 조작·구독 (원룸 가구, 그리드 블록) */
(function () {
  'use strict';
  var box = document.getElementById('mp'), site = document.getElementById('mf-site');
  if (!box || !site) return;
  var LIST = box.dataset.list, SKIN = box.dataset.skin || 'mp3', KEY = 'or-music:' + LIST;
  var yt = null, ready = false, muted = true, subs = [], st = { playing: false, title: '', id: '', i: 0, n: 0, t: 0, d: 0, muted: true };

  function store(k, v) { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null'); sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  /* ---------- 안쪽 화면 ↔ 주소창 ---------- */
  function sync() {
    try {
      var w = site.contentWindow, l = w.location;
      if (l.origin === location.origin) history.replaceState(null, '', l.pathname + l.search + l.hash);
      document.title = w.document.title || document.title;
      hookGesture(w.document);
    } catch (e) { /* 다른 사이트로 나간 경우 */ }
  }
  site.addEventListener('load', sync);

  /* ---------- 첫 동작에서 소리 켜기 ---------- */
  function gesture() {
    if (!yt || !ready) return;
    if (muted) {
      muted = false;
      try { yt.unMute(); yt.setVolume(store('or-music-vol') || 70); if (yt.getPlayerState() !== 1) yt.playVideo(); } catch (e) {}
      update();
    }
  }
  function hookGesture(doc) {
    if (!doc || doc._mpHooked) return;
    doc._mpHooked = 1;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { doc.addEventListener(ev, gesture, { capture: true, passive: true }); });
  }
  hookGesture(document);

  /* ---------- 상태 · 구독 ---------- */
  function update() {
    if (!yt || !ready) return;
    try {
      var d = yt.getVideoData() || {}, pl = yt.getPlaylist() || [];
      st.playing = yt.getPlayerState() === 1;
      st.title = d.title || st.title; st.id = d.video_id || st.id;
      st.i = yt.getPlaylistIndex(); st.n = pl.length;
      st.t = yt.getCurrentTime() || 0; st.d = yt.getDuration() || 0;
      st.muted = muted;
    } catch (e) {}
    paint();
    subs.forEach(function (fn) { try { fn(st); } catch (e) {} });
  }
  window.ORMusic = {
    get playing() { return st.playing; },
    state: function () { return st; },
    toggle: function () { if (!yt) return; gesture(); st.playing ? yt.pauseVideo() : yt.playVideo(); },
    play: function () { if (yt) { gesture(); yt.playVideo(); } },
    pause: function () { if (yt) yt.pauseVideo(); },
    next: function () { if (yt) { gesture(); yt.nextVideo(); } },
    prev: function () { if (yt) { gesture(); yt.previousVideo(); } },
    seek: function (r) { if (yt && st.d) yt.seekTo(st.d * r, true); },
    on: function (fn) { subs.push(fn); fn(st); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; }
  };

  /* ---------- 플레이어 모양 ---------- */
  function btn(act, ic, label) { return '<button type="button" class="sq ghost mp-b" data-act="' + act + '" title="' + label + '"><i class="ph ph-' + ic + '"></i><span class="sr">' + label + '</span></button>'; }
  var FACE = {
    mp3: '<span class="mp3-body"><span class="mp3-scr"><span class="mp3-t"><b class="mp-title"></b></span><i class="mp3-eq"><i></i><i></i><i></i><i></i></i></span><span class="mp3-wheel"><i></i></span></span><span class="mp3-cord"></span>',
    cd: '<span class="cd-disc"><span class="cd-art mp-art"></span><i class="cd-hole"></i></span>',
    lp: '<span class="lp-base"><span class="lp-rec"><span class="lp-lbl mp-art"></span></span><span class="lp-arm"><i></i></span></span>',
    modern: '<span class="md-art mp-art"></span>'
  };
  window.ORMusic.skin = SKIN; window.ORMusic.face = FACE[SKIN];   // 그리드 블록이 같은 모양을 그리도록
  box.innerHTML =
    '<button type="button" class="mp-face" data-act="open" title="뮤직 플레이어" aria-expanded="false">' + FACE[SKIN] + '<span class="sr">뮤직 플레이어 열기</span></button>' +
    '<div class="mp-panel" role="group" aria-label="뮤직 플레이어">' +
      '<div class="mp-head"><span class="lbl mp-no">-- / --</span><span class="lbl mp-time">0:00</span></div>' +
      '<div class="mp-name"><b class="mp-title">재생 목록을 불러오는 중…</b></div>' +
      '<div class="mp-bar" data-act="seek" role="slider" aria-label="재생 위치" tabindex="0"><i></i></div>' +
      '<div class="mp-ctl">' + btn('prev', 'skip-back', '이전 곡') + btn('toggle', 'play', '재생') + btn('next', 'skip-forward', '다음 곡') + btn('mute', 'speaker-high', '소리') + '</div>' +
    '</div>';
  box.hidden = false;
  var face = box.querySelector('.mp-face');
  function paint() {
    box.dataset.state = st.playing ? 'playing' : 'paused';
    box.classList.toggle('muted', muted);
    box.querySelectorAll('.mp-title').forEach(function (el) { if (el.textContent !== st.title && st.title) el.textContent = st.title; });
    var art = st.id ? 'url("https://i.ytimg.com/vi/' + st.id + '/mqdefault.jpg")' : '';
    box.querySelectorAll('.mp-art').forEach(function (el) { el.style.backgroundImage = art; });
    box.querySelector('.mp-no').textContent = st.n ? ('0' + (st.i + 1)).slice(-2) + ' / ' + ('0' + st.n).slice(-2) : '-- / --';
    box.querySelector('.mp-time').textContent = fmt(st.t) + ' / ' + fmt(st.d);
    box.querySelector('.mp-bar i').style.width = (st.d ? st.t / st.d * 100 : 0) + '%';
    var tg = box.querySelector('[data-act=toggle]');
    tg.querySelector('i').className = 'ph ph-' + (st.playing ? 'pause' : 'play');
    tg.title = st.playing ? '일시 정지' : '재생';
    var mu = box.querySelector('[data-act=mute]');
    mu.querySelector('i').className = 'ph ph-' + (muted ? 'speaker-x' : 'speaker-high');
    mu.title = muted ? '소리 켜기' : '소리 끄기';
  }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var a = b.dataset.act;
    if (a === 'open') { var o = !box.classList.contains('open'); box.classList.toggle('open', o); face.setAttribute('aria-expanded', o ? 'true' : 'false'); return; }
    if (a === 'seek') { var r = b.getBoundingClientRect(); ORMusic.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); return; }
    if (a === 'mute') {
      if (!yt) return;
      if (muted) gesture(); else { muted = true; yt.mute(); update(); }
      return;
    }
    if (ORMusic[a]) ORMusic[a]();
  });
  box.querySelector('.mp-bar').addEventListener('keydown', function (e) {
    if (!st.d) return;
    if (e.key === 'ArrowRight') yt.seekTo(st.t + 5, true);
    if (e.key === 'ArrowLeft') yt.seekTo(Math.max(0, st.t - 5), true);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('open')) { box.classList.remove('open'); face.setAttribute('aria-expanded', 'false'); } });

  /* ---------- 유튜브 ---------- */
  window.onYouTubeIframeAPIReady = function () {
    var saved = store(KEY);
    yt = new YT.Player('mp-yt', {
      width: '200', height: '200',
      playerVars: { listType: 'playlist', list: LIST, autoplay: 1, mute: 1, playsinline: 1, controls: 0, disablekb: 1, rel: 0, index: saved ? saved.i : 0 },
      events: {
        onReady: function () {
          ready = true;
          try {
            yt.mute();
            if (box.dataset.shuffle === '1' && !saved) yt.setShuffle(true);
            if (saved) yt.playVideoAt(saved.i || 0); else yt.playVideo();
          } catch (e) {}
          update();
        },
        onError: function (ev) {
          st.err = ev.data;
          // 101·150: 다른 사이트 재생이 막힌 곡 → 다음 곡으로 (목록에 곡이 더 있을 때)
          var pl = []; try { pl = yt.getPlaylist() || []; } catch (e) {}
          if ((ev.data === 101 || ev.data === 150) && pl.length > 1 && (st.skip = (st.skip || 0) + 1) < pl.length) { try { yt.nextVideo(); } catch (e) {} return; }
          st.title = ev.data === 2 ? '재생 목록 주소가 올바르지 않아요'
            : ev.data === 100 ? '비공개이거나 없는 재생 목록이에요'
            : ev.data === 101 || ev.data === 150 ? '이 목록의 곡은 다른 사이트에서 재생할 수 없게 막혀 있어요 (다른 목록을 써 주세요)'
            : '재생 목록을 불러올 수 없어요';
          paint();
        },
        onStateChange: function (ev) {
          // 새로고침 전 위치에서 이어서 (처음 한 번만)
          if (ev.data === 1) st.skip = 0;
          if (ev.data === 1 && saved && saved.t > 3) { var t = saved.t; saved = null; try { yt.seekTo(t, true); } catch (e) {} }
          update();
        }
      }
    });
  };
  var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s);
  setInterval(function () {
    update();
    if (ready && st.n) store(KEY, { i: st.i, t: st.t });
  }, 1000);
})();
