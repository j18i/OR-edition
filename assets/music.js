/* 뮤직 플레이어 — 바깥 틀 (core/music.php page_frame)
   - 안쪽 화면(iframe)이 이동하면 주소창·제목을 그 페이지로 맞춤 → 주소 복사·새로고침이 그대로 됨
   - 유튜브 재생목록 또는 곡 하나(반복): 소리를 끈 채 자동 재생으로 시작하고, 방문자가 처음 누르거나 키를 누르는 순간 소리를 켬
     (브라우저는 사용자의 동작 없이 소리 나는 자동 재생을 막음 → 허용되는 방식으로 바로 시작)
   - 환경음(assets/ambient.js): 빗소리·바람·연필·키보드·조약돌. 소리 조절 패널에서 음악과 함께 각각 음량
   - 새로고침해도 이어지게 곡 번호·위치를 sessionStorage 에 잠깐 기억, 음량은 localStorage
   - 모양: CD · LP · MODERN · CASSETTE · RADIO · MINI — 앞모습 + 펼쳐지는 패널
   - 안쪽 화면은 window.parent.ORMusic 으로 조작·구독 (원룸 가구, 그리드 블록) */
(function () {
  'use strict';
  var box = document.getElementById('mp'), site = document.getElementById('mf-site');   // site = 예전 바깥 틀의 안쪽 화면 (홈 앱에서는 없음)
  if (!box || box._mp) return;
  box._mp = 1;
  var FACE = {
    cd: '<span class="cd-disc"><span class="cd-art mp-art"></span><i class="cd-hole"></i></span>',
    lp: '<span class="lp-base"><span class="lp-rec"><span class="lp-lbl mp-art"></span></span><span class="lp-arm"><i></i></span></span>',
    modern: '<span class="md-art mp-art"></span>',
    cassette: '<span class="cs-body"><span class="cs-lbl mp-art"></span><span class="cs-win"><i class="cs-reel"></i><i class="cs-reel"></i></span></span>',
    radio: '<span class="rd-body"><span class="rd-ant"></span><span class="rd-grill"></span><span class="rd-dial"><i></i></span></span>',
    mini: '<span class="mn-body"><i></i><i></i><i></i><i></i><i></i></span>'
  };
  var LIST = box.dataset.list || '', VIDEO = box.dataset.video || '', SKIN = FACE[box.dataset.skin] ? box.dataset.skin : 'modern', KEY = 'or-music:' + (LIST || VIDEO);
  var SONG = !!(LIST || VIDEO), AMB = box.dataset.ambient === '1' && !!window.ORAmbient;
  var yt = null, ready = false, muted = true, heard = false, subs = [];
  var st = { playing: false, title: '', id: '', i: 0, n: 0, t: 0, d: 0, muted: true, vol: 70 };

  function store(k, v, local) {
    var S; try { S = local ? localStorage : sessionStorage; } catch (e) { return null; }
    try { if (v === undefined) return JSON.parse(S.getItem(k) || 'null'); S.setItem(k, JSON.stringify(v)); } catch (e) { return null; }
  }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  var sv = store('or-music-vol', undefined, true);
  st.vol = sv == null ? 70 : sv;

  /* ---------- 안쪽 화면 ↔ 주소창 ---------- */
  function sync() {
    try {
      var w = site.contentWindow, l = w.location;
      if (l.origin === location.origin) history.replaceState(null, '', l.pathname + l.search + l.hash);
      document.title = w.document.title || document.title;
      hookGesture(w.document);
    } catch (e) { /* 다른 사이트로 나간 경우 */ }
  }
  if (site) site.addEventListener('load', sync);

  /* ---------- 첫 동작에서 소리 켜기 (음악 + 환경음) ---------- */
  function gesture() {
    if (!heard) { heard = true; if (AMB) ORAmbient.start(); }
    if (!yt || !ready || !muted) return;
    muted = false;
    try { yt.unMute(); yt.setVolume(st.vol); if (yt.getPlayerState() !== 1) yt.playVideo(); } catch (e) {}
    update();
  }
  function hookGesture(doc) {
    if (!doc || doc._mpHooked) return;
    doc._mpHooked = 1;
    // 소리 단추 자체를 누른 것은 빼고 (그 단추의 click 이 켜고 끔 — 여기서 먼저 켜면 click 이 다시 꺼서 두 번 눌린 것처럼 됨)
    var first = function (e) { if (e.target && e.target.closest && e.target.closest('[data-act=mute]')) return; gesture(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { doc.addEventListener(ev, first, { capture: true, passive: true }); });
  }
  hookGesture(document);

  /* ---------- 상태 · 구독 ---------- */
  function update() {
    if (yt && ready) {
      try {
        var d = yt.getVideoData() || {}, pl = yt.getPlaylist() || [];
        st.playing = yt.getPlayerState() === 1;
        st.title = d.title || st.title; st.id = d.video_id || st.id;
        st.i = Math.max(0, yt.getPlaylistIndex()); st.n = LIST ? pl.length : 1;
        st.t = yt.getCurrentTime() || 0; st.d = yt.getDuration() || 0;
        st.muted = muted;
      } catch (e) {}
    }
    paint();
    subs.forEach(function (fn) { try { fn(st); } catch (e) {} });
  }
  function setVol(v) {
    st.vol = Math.max(0, Math.min(100, Math.round(v)));
    store('or-music-vol', st.vol, true);
    if (yt) { gesture(); try { yt.setVolume(st.vol); } catch (e) {} }
    update();
  }
  window.ORMusic = {
    get playing() { return st.playing; },
    state: function () { return st; },
    toggle: function () { if (!yt) return; gesture(); st.playing ? yt.pauseVideo() : yt.playVideo(); },
    play: function () { if (yt) { gesture(); yt.playVideo(); } },
    pause: function () { if (yt) yt.pauseVideo(); },
    next: function () { if (!yt) return; gesture(); if (LIST) yt.nextVideo(); else yt.seekTo(0, true); },
    prev: function () { if (!yt) return; gesture(); if (LIST) yt.previousVideo(); else yt.seekTo(0, true); },
    seek: function (r) { if (yt && st.d) yt.seekTo(st.d * r, true); },
    vol: function (delta) { setVol(st.vol + delta); },
    gesture: function () { gesture(); },
    on: function (fn) { subs.push(fn); fn(st); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
    // 안쪽 화면에 창(게시판 등)이 떠 있는 동안: 플레이어는 그 창 뒤로
    cover: function (on) { box.classList.toggle('covered', !!on); if (on) box.classList.remove('open'); }
  };
  window.ORMusic.skin = SKIN; window.ORMusic.face = FACE[SKIN];
  try { window.dispatchEvent(new Event('or-music')); } catch (e) { /* 예전 브라우저 */ }   // 늦게 실려도 원룸의 음악 가구가 알아차리게

  /* ---------- 모양 ---------- */
  function btn(act, ic, label) { return '<button type="button" class="sq ghost mp-b" data-act="' + act + '" title="' + label + '"><i class="ph ph-' + ic + '"></i><span class="sr">' + label + '</span></button>'; }
  function row(id, icon, name, v) {
    return '<label class="mx-row' + (v > 0 ? ' on' : '') + '" data-mx="' + id + '"><i class="ph ph-' + icon + '"></i><span>' + name + '</span>' +
      '<input type="range" min="0" max="100" step="5" value="' + v + '" aria-label="' + name + ' 음량"><output>' + v + '</output></label>';
  }
  var mix = (SONG ? row('music', 'music-notes', '음악', st.vol) : '') +
    (AMB ? ORAmbient.list.map(function (s) { return row(s.id, s.icon, s.name, ORAmbient.get(s.id)); }).join('') : '');
  box.innerHTML =
    '<button type="button" class="mp-face no-fill" data-act="open" title="뮤직 플레이어" aria-expanded="false">' + FACE[SKIN] + '<span class="sr">뮤직 플레이어 열기</span></button>' +
    '<div class="mp-panel" role="group" aria-label="뮤직 플레이어">' +
      '<div class="mp-head"><span class="lbl mp-no">-- / --</span><span class="lbl mp-time">0:00</span></div>' +
      '<div class="mp-name"><b class="mp-title">재생 목록을 불러오는 중…</b></div>' +
      '<div class="mp-bar" data-act="seek" role="slider" aria-label="재생 위치" tabindex="0"><i></i></div>' +
      '<div class="mp-ctl">' + btn('prev', 'skip-back', '이전 곡') + btn('toggle', 'play', '재생') + btn('next', 'skip-forward', '다음 곡') + btn('mute', 'speaker-high', '소리') +
        (mix && SONG ? btn('mix', 'sliders-horizontal', '소리 조절 (음악 · 환경음)') : '') + '</div>' +
      (mix ? '<div class="mp-mix" role="group" aria-label="소리 조절">' + (SONG ? '' : '<span class="lbl">AMBIENT · 환경음</span>') + mix + '</div>' : '') +
    '</div>';
  box.classList.toggle('no-song', !SONG);
  box.hidden = false;

  function ambOn() { return AMB && ORAmbient.any(); }
  function paint() {
    box.dataset.state = st.playing || (!SONG && ambOn()) ? 'playing' : 'paused';
    box.classList.toggle('muted', SONG && muted);
    box.classList.toggle('amb', ambOn());
    box.querySelectorAll('.mp-title').forEach(function (el) { if (st.title && el.textContent !== st.title) el.textContent = st.title; });
    var art = st.id ? 'url("https://i.ytimg.com/vi/' + st.id + '/mqdefault.jpg")' : '';
    box.querySelectorAll('.mp-art').forEach(function (el) { el.style.backgroundImage = art; });
    var no = st.n > 1 ? ('0' + (st.i + 1)).slice(-2) + ' / ' + ('0' + st.n).slice(-2) : st.n === 1 ? 'REPEAT' : '-- / --';
    box.querySelectorAll('.mp-no').forEach(function (el) { el.textContent = no; });
    box.querySelectorAll('.mp-time').forEach(function (el) { el.textContent = fmt(st.t) + ' / ' + fmt(st.d); });
    box.querySelectorAll('.mp-bar i').forEach(function (el) { el.style.width = (st.d ? st.t / st.d * 100 : 0) + '%'; });
    box.querySelectorAll('[data-act=toggle]').forEach(function (tg) {
      var i = tg.querySelector('i');
      if (i) i.className = 'ph ph-' + (st.playing ? 'pause' : 'play');
      tg.title = st.playing ? '일시 정지' : '재생';
    });
    var mu = box.querySelector('[data-act=mute]');
    if (mu) { mu.querySelector('i').className = 'ph ph-' + (muted ? 'speaker-x' : 'speaker-high'); mu.title = muted ? '소리 켜기' : '소리 끄기'; }
  }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var a = b.dataset.act;
    if (a === 'open') { var o = !box.classList.contains('open'); box.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); return; }
    if (a === 'mix') { var m = !box.classList.contains('mix'); box.classList.toggle('mix', m); b.classList.toggle('on', m); return; }
    if (a === 'seek') { e.stopPropagation(); var r = b.getBoundingClientRect(); ORMusic.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); return; }
    if (a === 'mute') {
      if (!yt) return;
      if (muted) gesture(); else { muted = true; yt.mute(); update(); }
      return;
    }
    if (ORMusic[a]) ORMusic[a]();
  });
  // 음량 막대: 음악은 유튜브, 나머지는 환경음
  box.addEventListener('input', function (e) {
    var r = e.target.closest('.mx-row'); if (!r) return;
    var v = +e.target.value, id = r.dataset.mx;
    r.querySelector('output').textContent = v;
    r.classList.toggle('on', v > 0);
    gesture();
    if (id === 'music') setVol(v); else { ORAmbient.set(id, v); paint(); }
  });
  box.querySelectorAll('.mp-bar').forEach(function (bar) {
    bar.addEventListener('keydown', function (e) {
      if (!st.d || !yt) return;
      if (e.key === 'ArrowRight') yt.seekTo(st.t + 5, true);
      if (e.key === 'ArrowLeft') yt.seekTo(Math.max(0, st.t - 5), true);
    });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') box.classList.remove('open'); });
  paint();

  /* ---------- 유튜브 ---------- */
  if (!SONG) return;
  window.onYouTubeIframeAPIReady = function () {
    var saved = store(KEY);
    var vars = { autoplay: 1, mute: 1, playsinline: 1, controls: 0, disablekb: 1, rel: 0 };
    if (LIST) { vars.listType = 'playlist'; vars.list = LIST; if (saved) vars.index = saved.i || 0; }
    else { vars.loop = 1; vars.playlist = VIDEO; }   // 곡 하나: 같은 곡을 목록으로 줘야 반복됨
    var opt = { width: '200', height: '200', playerVars: vars };
    if (VIDEO && (!LIST || !saved)) opt.videoId = VIDEO;
    opt.events = {
      onReady: function () {
        ready = true;
        try {
          yt.mute();
          if (LIST && box.dataset.shuffle === '1' && !saved) yt.setShuffle(true);
          if (LIST && saved) yt.playVideoAt(saved.i || 0); else yt.playVideo();
        } catch (e) {}
        update();
      },
      onError: function (ev) {
        st.err = ev.data;
        // 101·150: 다른 사이트 재생이 막힌 곡 → 다음 곡으로 (목록에 곡이 더 있을 때)
        var pl = []; try { pl = yt.getPlaylist() || []; } catch (e) {}
        if (LIST && (ev.data === 101 || ev.data === 150) && pl.length > 1 && (st.skip = (st.skip || 0) + 1) < pl.length) { try { yt.nextVideo(); } catch (e) {} return; }
        st.title = ev.data === 2 ? '유튜브 주소가 올바르지 않아요'
          : ev.data === 100 ? '비공개이거나 없는 곡·목록이에요'
          : ev.data === 101 || ev.data === 150 ? '이 곡은 다른 사이트에서 재생할 수 없게 막혀 있어요'
          : '곡을 불러올 수 없어요';
        paint();
      },
      onStateChange: function (ev) {
        if (ev.data === 1) st.skip = 0;
        // 새로고침 전 위치에서 이어서 (처음 한 번만)
        if (ev.data === 1 && saved && saved.t > 3) { var t = saved.t; saved = null; try { yt.seekTo(t, true); } catch (e) {} }
        // 곡 하나: 끝나면 처음부터 (loop 가 안 먹는 경우 대비)
        if (ev.data === 0 && !LIST) { try { yt.seekTo(0, true); yt.playVideo(); } catch (e) {} }
        update();
      }
    };
    yt = new YT.Player('mp-yt', opt);
  };
  var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s);
  setInterval(function () {
    update();
    if (ready && st.d) store(KEY, { i: st.i, t: st.t });
  }, 1000);
})();
