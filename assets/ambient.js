/* 환경음 — 빗소리 · 천둥 · 바람 · 연필 · 키보드 · 아이폰 · 풍경 · 커피 · 카페. assets/sounds/ 의 녹음 파일을 끝없이 반복 재생.
   음량은 관리자 > 디자인 > 뮤직 플레이어에서 사이트마다 정함 (모든 방문자에게 같게). 방문자는 플레이어의 소리 단추로 끄고 켜기만.
   뮤직 플레이어 바깥 틀(assets/music.js)이 #mp 의 data-amb 로 받은 목록을 setup() 으로 넘김. 페이지를 옮겨도 끊기지 않음.
   window.ORAmbient = { list, setup([{id,name,icon,src,v}]), set(id, 0~100, def?), get(id), any(), mute(bool), start() }
   — start() 는 방문자의 첫 동작 뒤 (브라우저 규칙). 파일은 음량이 0 보다 클 때만 받음 */
(function () {
  'use strict';
  var LIST = [], defs = {}, ch = {}, ctx = null, master = null, hush = false, started = false;

  function boot() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
    Object.keys(ch).forEach(wire);
    return true;
  }
  // 소리 하나 = <audio loop> 하나 → (가능하면) Web Audio 음량 (아이폰은 audio.volume 을 무시하므로)
  function wire(id) {
    var c = ch[id];
    if (!ctx || c.g) return;
    try { c.node = ctx.createMediaElementSource(c.a); c.g = ctx.createGain(); c.g.gain.value = 0; c.node.connect(c.g); c.g.connect(master); } catch (e) { c.g = null; }
  }
  function chan(id) {
    if (ch[id]) return ch[id];
    var d = defs[id];
    if (!d || !d.src) return null;
    var a = new Audio();
    a.loop = true; a.preload = 'auto'; a.src = d.src;
    ch[id] = { a: a, v: d.v || 0, g: null, node: null, t: 0 };
    wire(id);
    return ch[id];
  }
  function apply(id) {
    var c = ch[id];
    if (!c) { if ((defs[id] && defs[id].v) > 0) c = chan(id); if (!c) return; }
    var v = hush ? 0 : c.v / 100, tgt = v * v * 0.9;   // 귀로 듣기에 고르게 (제곱)
    if (c.g && ctx) c.g.gain.setTargetAtTime(tgt, ctx.currentTime, 0.3);
    else { try { c.a.volume = tgt; } catch (e) {} }
    clearTimeout(c.t);
    if (tgt > 0) { if (started && c.a.paused) { var p = c.a.play(); if (p && p.catch) p.catch(function () {}); } }
    else c.t = setTimeout(function () { if (!c.a.paused) c.a.pause(); }, 1200);   // 소리가 잦아든 뒤 멈춤 (받기 · 재생 아낌)
  }
  window.ORAmbient = {
    list: LIST,
    /** 사이트 목록과 음량 (관리자 설정) */
    setup: function (list) {
      LIST.length = 0;
      (Array.isArray(list) ? list : []).forEach(function (d) {
        if (!d || !d.id || !d.src) return;
        defs[d.id] = { id: d.id, name: d.name || d.id, icon: d.icon || 'waveform', src: d.src, v: Math.max(0, Math.min(100, +d.v || 0)) };
        LIST.push(defs[d.id]);
        if (ch[d.id]) ch[d.id].v = defs[d.id].v;
      });
      if (started) LIST.forEach(function (d) { apply(d.id); });
    },
    get: function (id) { return ch[id] ? ch[id].v : (defs[id] ? defs[id].v : 0); },
    any: function () { return LIST.some(function (d) { return (ch[d.id] ? ch[d.id].v : d.v) > 0; }); },
    /** 음량 바꾸기 (저장하지 않음 — 관리자 화면의 미리 듣기). def 를 주면 목록에 없던 소리도 */
    set: function (id, v, def) {
      if (def && !defs[id]) { defs[id] = { id: id, name: def.name || id, icon: def.icon || 'waveform', src: def.src, v: 0 }; }
      if (!defs[id]) return;
      defs[id].v = Math.max(0, Math.min(100, Math.round(+v || 0)));
      var c = defs[id].v > 0 ? chan(id) : ch[id];
      if (c) c.v = defs[id].v;
      if (defs[id].v > 0) this.start();
      apply(id);
    },
    mute: function (m) { hush = !!m; Object.keys(defs).forEach(apply); },
    // 방문자의 첫 동작 뒤에 부름 (소리 켜기 허용)
    start: function () {
      started = true;
      boot();
      if (ctx && ctx.state === 'suspended') ctx.resume();
      Object.keys(defs).forEach(apply);
    }
  };
})();
