/* 환경음 — 빗소리 · 바람 · 연필 · 키보드 · 조약돌. 파일 없이 브라우저(Web Audio)가 직접 만들어 끝없이 이어 재생.
   뮤직 플레이어 바깥 틀(assets/music.js)이 소리 조절 패널과 함께 씀. 페이지를 옮겨도 끊기지 않음.
   window.ORAmbient = { list, set(id, 0~100), get(id), start() }  — start() 는 방문자의 첫 동작 뒤 (브라우저 규칙) */
(function () {
  'use strict';
  var LIST = [
    { id: 'rain', name: '빗소리', icon: 'cloud-rain' },
    { id: 'wind', name: '바람', icon: 'wind' },
    { id: 'pencil', name: '연필', icon: 'pencil-simple-line' },
    { id: 'keys', name: '키보드', icon: 'keyboard' },
    { id: 'pebble', name: '조약돌', icon: 'circles-three' }
  ];
  var ctx = null, master = null, noiseBuf = null, brownBuf = null, ch = {}, vols = {}, timer = 0;
  try { vols = JSON.parse(localStorage.getItem('or-amb') || '{}') || {}; } catch (e) { vols = {}; }
  function save() { try { localStorage.setItem('or-amb', JSON.stringify(vols)); } catch (e) {} }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function boot() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
    // 4초짜리 흰 소음 · 갈색 소음 (이어 붙여도 티 나지 않게 반복)
    var n = ctx.sampleRate * 4;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate); brownBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var w = noiseBuf.getChannelData(0), b = brownBuf.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    LIST.forEach(function (s) { var g = ctx.createGain(); g.gain.value = 0; g.connect(master); ch[s.id] = { out: g, next: 0, on: false }; });
    timer = setInterval(schedule, 250);
    return true;
  }
  function loopSrc(buf) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = buf.duration; return s; }
  function filt(type, f, q) { var x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q) x.Q.value = q; return x; }
  function lfo(rate, depth, param) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); return o; }

  /* ---------- 계속 흐르는 소리: 비 · 바람 ---------- */
  function startBed(id) {
    var c = ch[id];
    if (c.bed) return;
    if (id === 'rain') {
      var s = loopSrc(noiseBuf), hp = filt('highpass', 500), lp = filt('lowpass', 5200), g = ctx.createGain();
      g.gain.value = 0.32;
      s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(c.out);
      s.start(0, rnd(0, 3));
      lfo(0.07, 900, lp.frequency);
      c.bed = [s];
    } else if (id === 'wind') {
      var s2 = loopSrc(brownBuf), bp = filt('lowpass', 520, 0.8), g2 = ctx.createGain();
      g2.gain.value = 0.55;
      s2.connect(bp); bp.connect(g2); g2.connect(c.out);
      s2.start(0, rnd(0, 3));
      lfo(0.06, 300, bp.frequency);     // 바람이 불었다 잦아듦
      lfo(0.11, 0.25, g2.gain);
      c.bed = [s2];
    }
  }
  function stopBed(id) { var c = ch[id]; if (!c.bed) return; c.bed.forEach(function (s) { try { s.stop(); } catch (e) {} }); c.bed = null; }

  /* ---------- 하나씩 나는 소리: 빗방울 · 연필 · 키보드 · 조약돌 ---------- */
  function burst(out, t, dur, type, f, q, gain, attack) {
    var s = ctx.createBufferSource(), fl = filt(type, f, q), g = ctx.createGain();
    s.buffer = noiseBuf;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(out);
    s.start(t, rnd(0, 3.5)); s.stop(t + dur + 0.02);
  }
  function thump(out, t, f, dur, gain) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  // 톡: 창유리에 맞는 짧고 맑은 소리 (높은 울림이 아주 짧게) — 한두 번
  function tap(out, t) {
    var n = Math.random() < 0.3 ? 2 : 1;
    for (var i = 0; i < n; i++) {
      var tt = t + i * rnd(0.06, 0.14), f = rnd(2400, 3800), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 0.82, tt + 0.03);
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(rnd(0.12, 0.22), tt + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, tt + rnd(0.025, 0.045));
      o.connect(g); g.connect(out); o.start(tt); o.stop(tt + 0.06);
      burst(out, tt, 0.012, 'highpass', 5000, 0.7, rnd(0.25, 0.45), 0.0005);
    }
  }
  // 연필 획 하나: 흰 소음을 고역(1.2k↑) · 넓은 대역(Q 낮음)으로 걸러 종이 긁는 소리, 세기는 들어가고-유지-빠지는 모양에 불규칙한 결을 얹음
  // (같은 간격으로 끊어 치면 '지이잉' 매미 소리처럼 들리므로, 한 덩어리 소리를 주기 없는 결로만 흔듦)
  function stroke(out, t, dur, f, gain) {
    var s = ctx.createBufferSource(), hp = filt('highpass', 1200), bp = filt('bandpass', f, 0.7), g = ctx.createGain(), N = 48, cv = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var x = i / (N - 1), env = Math.min(1, x / 0.18) * Math.min(1, (1 - x) / 0.3);
      cv[i] = Math.max(0.0001, gain * env * (0.55 + 0.45 * Math.random()));
    }
    s.buffer = noiseBuf;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.setValueCurveAtTime(cv, t, dur);
    s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(out);
    s.start(t, rnd(0, 3.5)); s.stop(t + dur + 0.02);
  }
  var make = {
    rain: function (c, t) {         // 유리·지붕에 떨어지는 굵은 빗방울 + 가끔 가까운 창에 톡톡
      burst(c.out, t, rnd(0.02, 0.06), 'bandpass', rnd(1800, 5200), 3, rnd(0.08, 0.22));
      if (Math.random() < 0.09) tap(c.out, t + rnd(0, 0.05));
      return t + rnd(0.03, 0.18);
    },
    pencil: function (c, t) {       // 사각사각: 짧은 획 2~4번(왕복, 결이 거친 연속 마찰음) → 잠깐 쉼 → 가끔 길게 쉼
      var n = Math.floor(rnd(2, 5)), tt = t, f = rnd(2600, 3600);
      for (var i = 0; i < n; i++) {
        var len = rnd(0.07, 0.15);
        stroke(c.out, tt, len, i % 2 ? f * 0.82 : f, rnd(0.35, 0.55));   // 올리고 내리는 획은 결이 조금 다름
        tt += len + rnd(0.02, 0.06);
      }
      return tt + (Math.random() < 0.18 ? rnd(0.7, 1.8) : rnd(0.12, 0.45));
    },
    keys: function (c, t) {         // 타닥타닥: 몇 글자 치고 잠깐 멈춤, 가끔 스페이스
      c.k = (c.k || 0) - 1;
      var space = Math.random() < 0.12;
      burst(c.out, t, space ? 0.05 : 0.025, 'bandpass', space ? 1400 : rnd(2200, 3600), 2.2, space ? 0.45 : rnd(0.35, 0.6));
      thump(c.out, t, space ? 90 : rnd(140, 190), 0.03, space ? 0.25 : 0.12);
      if (c.k <= 0) { c.k = Math.floor(rnd(3, 14)); return t + rnd(0.35, 1.4); }
      return t + rnd(0.07, 0.19);
    },
    pebble: function (c, t) {       // 달그락: 한두 개씩 부딪히고 가끔 여러 개가 굴러감
      var roll = Math.random() < 0.25, n = roll ? Math.floor(rnd(3, 7)) : Math.floor(rnd(1, 3)), tt = t;
      for (var i = 0; i < n; i++) {
        var f = rnd(1600, 4200);
        burst(c.out, tt, rnd(0.03, 0.07), 'bandpass', f, 9, rnd(0.5, 0.9), 0.001);
        burst(c.out, tt + 0.004, 0.02, 'bandpass', f * 1.6, 12, 0.25, 0.001);
        tt += roll ? rnd(0.05, 0.13) : rnd(0.08, 0.25);
      }
      return tt + rnd(0.3, 1.8);
    }
  };
  // 앞으로 1.5초 치를 미리 예약 (탭이 뒤로 가서 타이머가 느려져도 끊기지 않게)
  function schedule() {
    var now = ctx.currentTime, until = now + 1.5;
    Object.keys(make).forEach(function (id) {
      var c = ch[id];
      if (!c.on) return;
      if (c.next < now) c.next = now + 0.05;
      while (c.next < until) c.next = make[id](c, c.next);
    });
  }

  var hush = false;   // 플레이어 소리 단추로 끔: 환경음도 들리지 않게 (음량 값은 그대로 둠)
  function apply(id) {
    if (!ctx) return;
    var c = ch[id], v = hush ? 0 : (vols[id] || 0) / 100, on = v > 0;
    c.out.gain.setTargetAtTime(v * v * 0.9, ctx.currentTime, 0.15);   // 귀로 듣기에 고르게 (제곱)
    if (on && !c.on) { c.on = true; c.next = 0; if (id === 'rain' || id === 'wind') startBed(id); }
    if (!on && c.on) { c.on = false; setTimeout(function () { if (!c.on) stopBed(id); }, 600); }
  }
  window.ORAmbient = {
    list: LIST,
    get: function (id) { return vols[id] || 0; },
    any: function () { return LIST.some(function (s) { return (vols[s.id] || 0) > 0; }); },
    set: function (id, v) {
      vols[id] = Math.max(0, Math.min(100, Math.round(v)));
      save();
      if (vols[id] > 0) this.start();
      apply(id);
    },
    mute: function (m) { hush = !!m; if (ctx) LIST.forEach(function (s) { apply(s.id); }); },
    // 방문자의 첫 동작 뒤에 부름 (소리 켜기 허용)
    start: function () {
      if (!boot()) return;
      if (ctx.state === 'suspended') ctx.resume();
      LIST.forEach(function (s) { apply(s.id); });
    }
  };
})();
