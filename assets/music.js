/* 뮤직 플레이어 — 바깥 틀 (core/music.php page_frame)
   - 안쪽 화면(iframe)이 이동하면 주소창·제목을 그 페이지로 맞춤 → 주소 복사·새로고침이 그대로 됨
   - 유튜브 재생목록 또는 곡 하나(반복): 소리를 끈 채 자동 재생으로 시작하고, 방문자가 처음 누르거나 키를 누르는 순간 소리를 켬
     (브라우저는 사용자의 동작 없이 소리 나는 자동 재생을 막음 → 허용되는 방식으로 바로 시작)
   - 환경음(assets/ambient.js): 빗소리·천둥·바람·연필·키보드·아이폰·풍경·커피·카페. 처음 음량은 관리자가 사이트마다 정한 값, 방문자는 소리 조절 패널에서 자기 것만 바꿈 (이번 방문 동안)
   - 새로고침해도 이어지게 곡 번호·위치를 sessionStorage 에 잠깐 기억, 음량은 localStorage
   - 모양: CD · LP · MODERN · CASSETTE · RADIO · MINI — 앞모습 + 펼쳐지는 패널
   - 안쪽 화면은 window.parent.ORMusic 으로 조작·구독 (원룸 가구, 그리드 블록) */
(function () {
  'use strict';
  var box = document.getElementById('mp'), site = document.getElementById('mf-site');   // site = 예전 바깥 틀의 안쪽 화면 (홈 앱에서는 없음)
  if (!box || box._mp) return;
  box._mp = 1;
  // 툴바와 겹칠 때 쌓기용 크기: --mp-h(플레이어 앞모습 · 한 줄 막대 높이) · --tools-h(툴바 높이) → home.css body.tools-stack
  (function () {
    var root = document.documentElement, ro = window.ResizeObserver ? new ResizeObserver(sync) : null, seen = null, q = 0, last = {};
    // 값이 바뀔 때만 문서에 씀 (같은 값을 다시 써도 문서 전체의 모양을 다시 계산하므로)
    function put(k, v) { if (last[k] === v) return; last[k] = v; if (v === null) root.style.removeProperty(k); else root.style.setProperty(k, v); }
    function sync() {
      var f = SKIN === 'line' ? box : box.querySelector('.mp-face');
      if (f && f.offsetHeight) put('--mp-h', f.offsetHeight + 'px');
      var t = document.querySelector('.gz-dock') || document.querySelector('section.room .room-zoom');
      if (t && t.offsetHeight) put('--tools-h', t.offsetHeight + 'px');
      // 아래 구석에서 툴바와 쌓일 때: 플레이어 아래 끝을 툴바 위 끝 + 4px 로 (툴바가 아래 막대 · 메뉴로 올라가 있어도 맞게)
      var B = document.body;
      if (t && t.offsetHeight && B.classList.contains('tools-stack') && /(^| )tools-b[lr]( |$)/.test(B.className)) {
        var base = parseFloat(getComputedStyle(box).bottom) || 0;
        put('--mp-lift', Math.max(0, Math.round(innerHeight - t.getBoundingClientRect().top + 4 - base)) + 'px');
      } else put('--mp-lift', null);
      var rm = document.querySelector('section.room');
      if (rm) put('--room-y', Math.round(rm.getBoundingClientRect().top + (window.scrollY || 0)) + 'px');
      if (ro && t && t !== seen) { if (seen) ro.unobserve(seen); ro.observe(t); seen = t; }
      if (ro && f && !f._ro) { f._ro = 1; ro.observe(f); }
    }
    // 툴바는 홈 앱이 나중에 그림 → 화면이 바뀔 때 한 번씩 다시 (프레임당 한 번)
    //   방 · 시계 · 슬라이드처럼 자주 바뀌는 곳 때문에 매번 재지 않게: 툴바를 아직 못 찾았거나 툴바가 바뀐(떨어져 나간) 때만
    new MutationObserver(function () {
      if (seen && seen.isConnected && seen === (document.querySelector('.gz-dock') || document.querySelector('section.room .room-zoom'))) return;
      if (!q) q = requestAnimationFrame(function () { q = 0; sync(); });
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', function () { if (!q) q = requestAnimationFrame(function () { q = 0; sync(); }); });
    setTimeout(sync, 0);
  })();
  var FACE = {
    cd: '<span class="cd-disc"><span class="cd-art mp-art"></span><i class="cd-hole"></i></span>',
    lp: '<span class="lp-base"><span class="lp-rec"><span class="lp-lbl mp-art"></span></span><span class="lp-arm"><i></i></span></span>',
    modern: '<span class="md-art mp-art"></span>',
    cassette: '<span class="cs-body"><span class="cs-lbl mp-art"></span><span class="cs-win"><i class="cs-reel"></i><i class="cs-reel"></i></span></span>',
    line: '<span class="ln-body"><i class="ln-dot"></i><i class="ln-bar"><b></b></i></span>',
    mini: '<span class="mn-body"><i></i><i></i><i></i><i></i><i></i></span>'
  };
  var LIST = box.dataset.list || '', VIDEO = box.dataset.video || '', SKIN = FACE[box.dataset.skin] ? box.dataset.skin : 'modern', KEY = 'or-music:' + (LIST || VIDEO);
  var SONG = !!(LIST || VIDEO), AMB = box.dataset.ambient === '1' && !!window.ORAmbient;
  if (AMB) { try { ORAmbient.setup(JSON.parse(box.dataset.amb || '[]')); } catch (e) { ORAmbient.setup([]); } AMB = ORAmbient.list.length > 0; }   // 사이트 음량 (관리자 설정)
  var yt = null, ready = false, muted = true, heard = false, subs = [];
  // 방문자가 소리 단추로 직접 끈 상태 (이 브라우저에만 기억 — 다른 방문자와 상관없음): 이때는 다른 곳을 눌러도 · 재생 단추를 눌러도 켜지지 않고, 소리 단추로만 켜짐. 환경음도 함께 꺼짐
  var userMuted = (SONG || AMB) && !!store('or-music-muted', undefined, true);
  var st = { playing: false, title: '', id: '', i: 0, n: 0, t: 0, d: 0, muted: true, vol: 70 };
  // 환경음은 들어올 때부터 (방문자가 끈 상태가 아니면). 브라우저가 클릭 전 소리를 막으면 첫 동작에서 이어서 시작
  if (AMB && !userMuted && ORAmbient.auto) ORAmbient.auto();

  function store(k, v, local) {
    var S; try { S = local ? localStorage : sessionStorage; } catch (e) { return null; }
    try { if (v === undefined) return JSON.parse(S.getItem(k) || 'null'); S.setItem(k, JSON.stringify(v)); } catch (e) { return null; }
  }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  var sv = store('or-music-vol', undefined, true);
  st.vol = sv == null ? 70 : sv;
  // 반복: 'all' 목록 반복(마지막 곡 다음 첫 곡) · 'one' 한 곡 반복 · 'off' 끝나면 멈춤 / 셔플 — 방문자마다 이 브라우저에 기억
  // 처음 값: 반복은 목록이면 전체 · 곡 하나면 한 곡, 셔플은 관리자 설정(음악 탭)
  var pm = store('or-music-mode', undefined, true) || {};
  st.loop = pm.loop === 'all' || pm.loop === 'one' || pm.loop === 'off' ? pm.loop : (LIST ? 'all' : 'one');
  if (!LIST && st.loop === 'all') st.loop = 'one';
  st.shuffle = pm.shuffle == null ? box.dataset.shuffle === '1' : !!pm.shuffle;
  var lastI = 0;   // 지금 곡의 목록 번호 (재생이 시작될 때 기억 → 한 곡 반복 · 목록 끝 판단)
  function saveMode() { store('or-music-mode', { loop: st.loop, shuffle: st.shuffle }, true); }
  function applyMode() {
    if (!yt || !ready || !LIST) return;
    try { yt.setLoop(st.loop === 'all'); } catch (e) {}
  }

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
    if (!userMuted) ytBoot();   // 사이트 음악: 첫 동작에서 플레이어를 만듦 (끈 상태면 켤 때)
    if (!heard) { heard = true; if (AMB) { if (ORAmbient.mute) ORAmbient.mute(userMuted); ORAmbient.start(); } }
    if (userMuted || !muted || !((yt && ready) || (ov && ovReady))) return;
    muted = false;
    // 캐릭터 BGM 이 대신 나오는 중이면 바닥 목록은 멈춘 채로 두고 BGM 만 소리를 켬
    try { if (yt && ready) { yt.unMute(); yt.setVolume(st.vol); if (!ovId && yt.getPlayerState() !== 1) yt.playVideo(); } } catch (e) {}
    try { if (ov && ovReady && ovId) { ov.unMute(); ov.setVolume(st.vol); } } catch (e) {}
    update();
  }
  function hookGesture(doc) {
    if (!doc || doc._mpHooked) return;
    doc._mpHooked = 1;
    // 소리 단추 자체를 누른 것은 빼고 (그 단추의 click 이 켜고 끔 — 여기서 먼저 켜면 click 이 다시 꺼서 두 번 눌린 것처럼 됨)
    // 플레이어 안을 누른 것도 빼고 (패널을 여는 것만으로 소리가 켜지지 않게 — 재생 · 넘기기 단추는 자기가 켬)
    var first = function (e) { if (e.target && e.target.closest && e.target.closest('[data-act=mute], #mp')) return; gesture(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { doc.addEventListener(ev, first, { capture: true, passive: true }); });
  }
  hookGesture(document);

  /* ---------- 상태 · 구독 ---------- */
  function update() {
    var p = cur();
    if (p) {
      try {
        var d = p.getVideoData() || {}, pl = p === ov ? [] : yt.getPlaylist() || [];
        st.playing = p.getPlayerState() === 1;
        st.title = d.title || st.title; st.id = d.video_id || st.id;
        st.i = p === ov ? 0 : Math.max(0, yt.getPlaylistIndex()); st.n = p === yt && LIST ? pl.length : 1;
        st.t = p.getCurrentTime() || 0; st.d = p.getDuration() || 0;
        st.muted = muted;
      } catch (e) {}
    }
    st.bgm = !!ovId;
    paint();
    subs.forEach(function (fn) { try { fn(st); } catch (e) {} });
  }
  function setVol(v) {
    st.vol = Math.max(0, Math.min(100, Math.round(v)));
    store('or-music-vol', st.vol, true);
    gesture();
    var p = cur();
    if (p) { try { p.setVolume(st.vol); } catch (e) {} }
    update();
  }

  /* ---------- 캐릭터 BGM: 다른 곡을 잠깐 대신 틀기 (ORMusic.bgm(유튜브 id), 끄기는 bgm('')) ----------
     바닥 목록은 줄이며 멈춰 두고(자리 그대로) BGM 은 키우며 시작, 끄면 반대로. 음량을 조금씩 바꾸는 페이드라 iOS(유튜브 음량 조절 막힘)에서는 바로 바뀜 */
  var ov = null, ovReady = false, ovId = '', back = false, fadeT = {}, FADE = 1200, apiQ = [];
  function cur() { return ovId && ov && ovReady ? ov : yt && ready ? yt : null; }
  function fade(p, key, to, ms, done) {
    clearInterval(fadeT[key]);
    var from = to; try { from = p.getVolume(); } catch (e) {}
    if (typeof from !== 'number' || isNaN(from)) from = 0;
    var n = Math.max(1, Math.round(ms / 50)), i = 0;
    fadeT[key] = setInterval(function () {
      i++;
      try { p.setVolume(Math.round(from + (to - from) * i / n)); } catch (e) {}
      if (i >= n) { clearInterval(fadeT[key]); if (done) done(); }
    }, 50);
  }
  function api(cb) {
    if (window.YT && YT.loaded && YT.Player) { cb(); return; }
    apiQ.push(cb);
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) { var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s); }
  }
  function ovStart() {
    try { if (muted) ov.mute(); else { ov.unMute(); ov.setVolume(0); } ov.playVideo(); } catch (e) {}
    if (!muted) fade(ov, 'ov', st.vol, FADE);
  }
  function bgm(id) {
    id = /^[\w-]{11}$/.test(id || '') ? id : '';
    if (id === ovId) return;
    var prev = ovId;
    ovId = id;
    if (id) {
      // 바닥 목록: 처음 바꿀 때만 (재생 중이었는지 기억해 두고) 줄이며 멈춤
      if (!prev) {
        back = !!(yt && ready && st.playing);
        if (back) { if (muted) { try { yt.pauseVideo(); } catch (e) {} } else fade(yt, 'main', 0, FADE, function () { try { if (ovId) yt.pauseVideo(); } catch (e) {} }); }
      }
      api(function () {
        if (ovId !== id) return;
        if (!ov) {
          var el = document.createElement('div'), hold = document.createElement('div');
          hold.className = 'mp-yt'; hold.setAttribute('aria-hidden', 'true'); el.id = 'mp-ov'; hold.appendChild(el); document.body.appendChild(hold);
          ov = new YT.Player('mp-ov', { width: '200', height: '200', videoId: id,
            playerVars: { autoplay: 1, mute: 1, playsinline: 1, controls: 0, disablekb: 1, rel: 0, loop: 1, playlist: id },
            events: {
              onReady: function () { ovReady = true; if (ovId) { if (ovId !== id) ov.loadVideoById(ovId); ovStart(); } else { try { ov.pauseVideo(); } catch (e) {} } update(); },
              onStateChange: function (ev) { if (ev.data === 0) { try { ov.seekTo(0, true); ov.playVideo(); } catch (e) {} } update(); },
              // 못 트는 곡(다른 사이트 재생이 막힘 · 라이브 등): 플레이어 제목 자리에 알림
              onError: function (ev) { st.title = ev.data === 101 || ev.data === 150 ? 'BGM: 외부 재생이 막힌 곡입니다' : 'BGM: 곡을 불러올 수 없습니다'; paint(); }
            } });
        } else if (ovReady) {
          // 다른 BGM 으로: 지금 것을 줄인 뒤 바꿔서 키움
          var swap = function () { if (ovId !== id) return; try { ov.loadVideoById(id); } catch (e) {} ovStart(); };
          if (prev && !muted) fade(ov, 'ov', 0, FADE / 2, swap); else swap();
        }
      });
    } else {
      if (ov && ovReady) { if (muted) { try { ov.pauseVideo(); } catch (e) {} } else fade(ov, 'ov', 0, FADE, function () { try { if (!ovId) ov.pauseVideo(); } catch (e) {} }); }
      if (back && yt && ready) {
        try { if (!muted) yt.setVolume(0); yt.playVideo(); } catch (e) {}
        if (!muted) fade(yt, 'main', st.vol, FADE);
      }
      back = false;
    }
    update();
  }

  window.ORMusic = {
    get playing() { return st.playing; },
    state: function () { return st; },
    toggle: function () { var p = cur(); if (!p) { gesture(); return; } gesture(); st.playing ? p.pauseVideo() : p.playVideo(); },   // 플레이어가 아직 없으면 만들고(만들어지면 바로 재생)
    play: function () { var p = cur(); gesture(); if (p) p.playVideo(); },
    pause: function () { var p = cur(); if (p) p.pauseVideo(); },
    next: function () { var p = cur(); if (!p) return; gesture(); if (p === yt && LIST) yt.nextVideo(); else p.seekTo(0, true); },
    prev: function () { var p = cur(); if (!p) return; gesture(); if (p === yt && LIST) yt.previousVideo(); else p.seekTo(0, true); },
    seek: function (r) { var p = cur(); if (p && st.d) p.seekTo(st.d * r, true); },
    // 반복 단추: 목록이면 전체 → 한 곡 → 끔, 곡 하나면 한 곡 ↔ 끔
    loop: function () {
      var order = LIST ? ['all', 'one', 'off'] : ['one', 'off'];
      st.loop = order[(order.indexOf(st.loop) + 1) % order.length];
      saveMode(); applyMode(); paint();
      if (window.UI && UI.toast) UI.toast(st.loop === 'all' ? '목록 반복: 마지막 곡 다음에 첫 곡' : st.loop === 'one' ? '한 곡 반복' : '반복 끔', true);
    },
    shuffle: function () {
      if (!LIST) return;
      st.shuffle = !st.shuffle; saveMode();
      try { if (yt && ready) yt.setShuffle(st.shuffle); } catch (e) {}
      paint();
      if (window.UI && UI.toast) UI.toast(st.shuffle ? '셔플 켬' : '셔플 끔', true);
    },
    bgm: bgm,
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
  // 환경음: 처음엔 관리자가 정한 음량, 방문자가 막대로 바꾸면 자기 플레이어에만 (이번 방문 동안)
  var mix = (SONG ? row('music', 'music-notes', '음악', st.vol) : '') +
    (AMB ? ORAmbient.list.map(function (s) { return row(s.id, s.icon, s.name, ORAmbient.get(s.id)); }).join('') : '');
  box.innerHTML =
    '<button type="button" class="mp-face no-fill" data-act="open" title="뮤직 플레이어" aria-expanded="false">' + FACE[SKIN] + '<span class="sr">뮤직 플레이어 열기</span></button>' +
    '<div class="mp-panel" role="group" aria-label="뮤직 플레이어">' +
      '<div class="mp-head"><span class="mp-no" title="지금 곡 / 전체 곡"><i class="ph ph-playlist"></i><b>--/--</b></span></div>' +
      '<div class="mp-name"><b class="mp-title">' + (SONG ? '화면을 누르면 음악이 시작됩니다' : '') + '</b></div>' +
      '<div class="mp-prog"><span class="mp-cur">0:00</span><div class="mp-bar" data-act="seek" role="slider" aria-label="재생 위치" tabindex="0"><i></i></div><span class="mp-dur">0:00</span></div>' +
      '<div class="mp-ctl">' + (LIST ? btn('shuffle', 'shuffle', '셔플') : '') + btn('prev', 'skip-back', '이전 곡') + btn('toggle', 'play', '재생') + btn('next', 'skip-forward', '다음 곡') +
        (SONG ? btn('loop', 'repeat', '반복') : '') + btn('mute', 'speaker-high', '소리') +
        (mix && SONG ? btn('mix', 'sliders-horizontal', '소리 조절 (음악 · 환경음)') : '') + '</div>' +
      (mix ? '<div class="mp-mix" role="group" aria-label="소리 조절">' + (SONG ? '' : '<span class="lbl">AMBIENT · 환경음' + btn('mute', 'speaker-high', '소리') + '</span>') + mix +
        // 관리자만: 지금 듣는 환경음 음량을 사이트 처음 음량으로 (마우스를 올리면 설명)
        (AMB && box.dataset.save ? '<div class="mp-apply"><button type="button" class="mp-save" data-act="amb_save"><i class="ph ph-floppy-disk"></i>설정에 적용</button><span class="mp-tip" role="tooltip">이 설정으로 함께 듣습니다.</span></div>' : '') + '</div>' : '') +
    '</div>';
  box.classList.toggle('no-song', !SONG);
  box.hidden = false;

  function ambOn() { return AMB && ORAmbient.any(); }
  /** 소리 단추가 '꺼짐'인지: 유튜브가 있으면 그 상태, 환경음만 있으면 방문자가 끈 것 */
  function isOff() { return (yt || ov) ? muted : userMuted; }
  function paint() {
    box.dataset.state = st.playing || (!SONG && ambOn()) ? 'playing' : 'paused';
    var off = isOff();
    box.classList.toggle('muted', off);
    box.classList.toggle('no-song', !SONG && !ovId);   // 사이트 음악이 없어도 BGM 이 나오는 동안은 조작 단추를 보임
    box.classList.toggle('is-bgm', !!ovId);
    box.classList.toggle('amb', ambOn());
    box.querySelectorAll('.mp-title').forEach(function (el) { if (st.title && el.textContent !== st.title) el.textContent = st.title; });
    var art = st.id ? 'url("https://i.ytimg.com/vi/' + st.id + '/mqdefault.jpg")' : '';
    box.querySelectorAll('.mp-art').forEach(function (el) { el.style.backgroundImage = art; });
    // 목록 아이콘 옆 '지금 곡/전체 곡' (2/8), 막대 왼쪽 지금 시간 · 오른쪽 전체 시간
    var no = st.n ? (st.i + 1) + '/' + st.n : '--/--';
    box.querySelectorAll('.mp-no b').forEach(function (el) { el.textContent = no; });
    box.querySelectorAll('.mp-cur').forEach(function (el) { el.textContent = fmt(st.t); });
    box.querySelectorAll('.mp-dur').forEach(function (el) { el.textContent = fmt(st.d); });
    box.querySelectorAll('.mp-bar i').forEach(function (el) { el.style.width = (st.d ? st.t / st.d * 100 : 0) + '%'; });
    box.querySelectorAll('[data-act=toggle]').forEach(function (tg) {
      var i = tg.querySelector('i');
      if (i) i.className = 'ph ph-' + (st.playing ? 'pause' : 'play');
      tg.title = st.playing ? '일시 정지' : '재생';
    });
    box.querySelectorAll('[data-act=mute]').forEach(function (mu) { mu.querySelector('i').className = 'ph ph-' + (off ? 'speaker-x' : 'speaker-high'); mu.title = off ? '소리 켜기' : '소리 끄기'; });
    box.querySelectorAll('[data-act=loop]').forEach(function (b) {
      b.querySelector('i').className = 'ph ph-' + (st.loop === 'one' ? 'repeat-once' : 'repeat');
      b.classList.toggle('on', st.loop !== 'off');
      b.title = st.loop === 'all' ? '목록 반복 중 (누르면 한 곡 반복)' : st.loop === 'one' ? '한 곡 반복 중 (누르면 반복 끔)' : '반복 꺼짐 (누르면 ' + (LIST ? '목록 반복)' : '한 곡 반복)');
      b.setAttribute('aria-pressed', st.loop !== 'off' ? 'true' : 'false');
    });
    box.querySelectorAll('[data-act=shuffle]').forEach(function (b) {
      b.classList.toggle('on', st.shuffle); b.title = st.shuffle ? '셔플 켜짐' : '셔플 꺼짐'; b.setAttribute('aria-pressed', st.shuffle ? 'true' : 'false');
    });
  }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var a = b.dataset.act;
    if (a === 'open') { var o = !box.classList.contains('open'); box.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); return; }
    if (a === 'mix') { var m = !box.classList.contains('mix'); box.classList.toggle('mix', m); b.classList.toggle('on', m); return; }
    if (a === 'seek') { e.stopPropagation(); var r = b.getBoundingClientRect(); ORMusic.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); return; }
    if (a === 'mute') {
      // 끄고 켠 것은 이 브라우저에 기억 (유튜브가 아직 준비 전이어도)
      if (isOff()) { userMuted = false; store('or-music-muted', false, true); if (AMB) ORAmbient.mute(false); gesture(); paint(); }
      else { muted = true; userMuted = true; store('or-music-muted', true, true); if (AMB) ORAmbient.mute(true); try { if (yt) yt.mute(); } catch (x) {} try { if (ov) ov.mute(); } catch (x) {} if (yt || ov) update(); else paint(); }
      return;
    }
    if (a === 'amb_save') { ambSave(b); return; }
    if (ORMusic[a]) ORMusic[a]();
  });
  // [설정에 적용]: 관리자가 지금 듣는 환경음 음량 → 사이트 설정 (다음에 들어오는 모든 방문자의 처음 음량)
  function ambSave(b) {
    if (b.disabled) return;
    var fd = new FormData();
    fd.append('csrf', box.dataset.csrf || '');
    ORAmbient.list.forEach(function (s) { fd.append('amb[' + s.id + ']', String(ORAmbient.get(s.id))); });
    b.disabled = true;
    fetch(box.dataset.save, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (window.UI && UI.toast) UI.toast(j.ok ? '설정에 적용했습니다. 이 설정으로 함께 듣습니다.' : (j.msg || '적용하지 못했습니다.'), !!j.ok); })
      .catch(function () { if (window.UI && UI.toast) UI.toast('적용하지 못했습니다.', false); })
      .then(function () { b.disabled = false; });
  }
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
      var p = cur();
      if (!st.d || !p) return;
      if (e.key === 'ArrowRight') p.seekTo(st.t + 5, true);
      if (e.key === 'ArrowLeft') p.seekTo(Math.max(0, st.t - 5), true);
    });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') box.classList.remove('open'); });
  paint();

  /* ---------- 유튜브 ---------- */
  // API 가 준비되면: 사이트 음악을 만들고, 기다리던 BGM 도 시작
  // 사이트 음악 플레이어는 첫 동작(gesture)에서 처음 만듦 — 들어오자마자 숨은 영상을 돌리지 않음
  var ytBooted = false;
  function ytBoot() { if (ytBooted || !SONG) return; ytBooted = true; st.title = '재생 목록을 불러오는 중…'; paint(); api(function () { /* 사이트 음악은 onYouTubeIframeAPIReady 에서 */ }); }
  window.onYouTubeIframeAPIReady = function () {
    if (SONG) main();
    var q = apiQ; apiQ = [];
    q.forEach(function (f) { f(); });
  };
  setInterval(function () {
    update();
    if (ready && !ovId && st.loop === 'one' && st.playing && st.d > 2 && st.d - st.t < 1.2) { try { yt.seekTo(0, true); } catch (e) {} }
    if (ready && st.d && !ovId) store(KEY, { i: st.i, t: st.t });   // BGM 이 나오는 동안은 바닥 목록 자리를 덮어쓰지 않음
  }, 1000);
  if (!SONG) return;
  function main() {
    var saved = store(KEY);
    var vars = { autoplay: 1, mute: 1, playsinline: 1, controls: 0, disablekb: 1, rel: 0 };
    if (LIST) { vars.listType = 'playlist'; vars.list = LIST; if (saved) vars.index = saved.i || 0; }
    else { vars.loop = 1; vars.playlist = VIDEO; }   // 곡 하나: 같은 곡을 목록으로 줘야 반복됨 (반복을 끄면 끝날 때 멈춤 — onStateChange)
    var opt = { width: '200', height: '200', playerVars: vars };
    if (VIDEO && (!LIST || !saved)) opt.videoId = VIDEO;
    opt.events = {
      onReady: function () {
        ready = true;
        try {
          yt.mute();
          if (LIST && st.shuffle) yt.setShuffle(true);
          applyMode();
          if (LIST && saved) yt.playVideoAt(saved.i || 0); else yt.playVideo();
        } catch (e) {}
        if (heard && !userMuted) gesture();   // 첫 동작 뒤에 만들어졌으니 바로 소리를 켬
        update();
      },
      onError: function (ev) {
        st.err = ev.data;
        // 101·150: 다른 사이트 재생이 막힌 곡 → 다음 곡으로 (목록에 곡이 더 있을 때)
        var pl = []; try { pl = yt.getPlaylist() || []; } catch (e) {}
        if (LIST && (ev.data === 101 || ev.data === 150) && pl.length > 1 && (st.skip = (st.skip || 0) + 1) < pl.length) { try { yt.nextVideo(); } catch (e) {} return; }
        st.title = ev.data === 2 ? '유튜브 주소가 올바르지 않습니다'
          : ev.data === 100 ? '비공개이거나 없는 곡 · 목록입니다'
          : ev.data === 101 || ev.data === 150 ? '외부 재생이 막힌 곡입니다'
          : '곡을 불러올 수 없습니다';
        paint();
      },
      onStateChange: function (ev) {
        if (ev.data === 1) { st.skip = 0; try { lastI = Math.max(0, yt.getPlaylistIndex()); } catch (e) {} }
        // 새로고침 전 위치에서 이어서 (처음 한 번만)
        if (ev.data === 1 && saved && saved.t > 3) { var t = saved.t; saved = null; try { yt.seekTo(t, true); } catch (e) {} }
        // 곡이 끝남: 한 곡 반복 → 같은 곡 처음부터, 목록 반복 → 마지막 곡이면 첫 곡 (setLoop 가 안 먹는 경우 대비), 반복 끔 → 곡 하나는 멈춤
        if (ev.data === 0 && !ovId) {
          try {
            if (st.loop === 'one') { if (LIST) yt.playVideoAt(lastI); else { yt.seekTo(0, true); yt.playVideo(); } }
            else if (st.loop === 'all' && LIST) { var n = (yt.getPlaylist() || []).length; if (n && lastI >= n - 1) yt.playVideoAt(0); }
            else if (st.loop === 'off' && !LIST) yt.pauseVideo();
          } catch (e) {}
        }
        update();
      }
    };
    yt = new YT.Player('mp-yt', opt);
  }
})();
