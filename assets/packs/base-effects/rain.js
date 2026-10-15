/* 화면 효과 '비' — 비 오는 날 유리창 (외부 코드 없이 직접 작성)
   원리: 물방울을 '물 지도' 캔버스에 그림 (R·G = 굴절 방향, B = 두께, A = 물의 양).
   WebGL 셰이더가 픽셀마다 물 지도를 읽어, 물이 있는 곳은 또렷한 풍경을 뒤집어 굴절시켜 보여 주고
   없는 곳은 뿌연 풍경을 보여 줌. 겹친 물방울은 경계가 녹아 하나로 이어짐.
   배경은 디자인 배경 이미지, 없으면 사이트 색으로 만든 흐린 불빛 풍경.
   WebGL 이 안 되면 캔버스 2D 로 비슷하게 그림. 글 뒤(z-index:-1)에 깔리고 누를 수 없음.
   움직임 줄이기 설정이면 한 장면만 그리고 멈춤 */
(function () {
  'use strict';
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // host 가 없으면 화면 전체(사이트), 있으면 그 상자 안(관리자 미리보기)
  function make(host, BG) {
  var cv = document.createElement('canvas');
  cv.className = 'rain-cv' + (host ? ' in' : '');
  cv.setAttribute('aria-hidden', 'true');

  var W = 0, H = 0, DPR = 1, K = 1;          // K: 화면 크기에 맞춘 물방울 배율
  var MIN = 3, MAX = 24;                    // 물방울 반지름 (CSS px, K 곱하기 전)
  var img = null, drops = [];
  function mk() { return document.createElement('canvas'); }
  var sharp = mk(), blur = mk(), water = mk(), mist = mk(), trail = mk();
  var sc = sharp.getContext('2d'), bc = blur.getContext('2d'), wc = water.getContext('2d'), mc = mist.getContext('2d'), tc = trail.getContext('2d');

  /* ---------- 물방울 한 개의 물 지도 그림 (반구 모양) ---------- */
  var DROP = (function () {
    var s = 64, c = mk(); c.width = c.height = s;
    var g = c.getContext('2d'), d = g.createImageData(s, s), p = d.data, x, y, i;
    for (y = 0; y < s; y++) for (x = 0; x < s; x++) {
      var dx = (x + .5) / s * 2 - 1, dy = (y + .5) / s * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
      i = (y * s + x) * 4;
      if (r >= 1) { p[i + 3] = 0; continue; }
      var h = Math.sqrt(1 - r * r);                 // 반구 높이
      // 렌즈처럼 반대쪽을 비추도록 바깥으로 갈수록 크게 꺾임 (GL 좌표는 y 가 위쪽이라 y 는 부호 반대)
      p[i] = 128 + dy * 127;
      p[i + 1] = 128 - dx * 127;
      p[i + 2] = h * 255;
      p[i + 3] = Math.min(255, h * 300);
    }
    g.putImageData(d, 0, 0);
    return c;
  })();

  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888'; }

  // 배경 이미지가 없을 때: 디자인의 배경색 그대로 (물방울이 비칠 만큼만 위아래로 아주 옅게 음영)
  function scene(g) {
    g.fillStyle = css('--base-sub'); g.fillRect(0, 0, W, H);
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.10)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }

  function cover(g, w, h) {
    if (!img) { scene(g); return; }
    var s = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s;
    g.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }

  // 줄였다 키우기를 몇 번 거쳐 부드럽게 흐림 (ctx.filter 없이 어느 브라우저에서나)
  function soften(src, dst, f) {
    var dg = dst.getContext('2d');
    dg.filter = 'blur(' + (f * 3) + 'px)';
    if (dg.filter && dg.filter !== 'none') {                // 브라우저가 흐림 필터를 지원하면 그것으로
      dg.drawImage(src, -f * 6, -f * 6, dst.width + f * 12, dst.height + f * 12);  // 가장자리가 비치지 않게 조금 크게
      dg.filter = 'none';
      return;
    }
    var a = mk(), b = mk();
    a.width = Math.max(4, Math.round(src.width / f)); a.height = Math.max(4, Math.round(src.height / f));
    b.width = Math.max(4, Math.round(src.width / (f * 3))); b.height = Math.max(4, Math.round(src.height / (f * 3)));
    var ag = a.getContext('2d'), bg = b.getContext('2d');
    ag.drawImage(src, 0, 0, a.width, a.height);
    bg.drawImage(a, 0, 0, b.width, b.height);
    ag.clearRect(0, 0, a.width, a.height); ag.drawImage(b, 0, 0, a.width, a.height);
    dg.imageSmoothingEnabled = true; dg.drawImage(a, 0, 0, dst.width, dst.height);
  }

  // 뒤 풍경: 또렷한 판(물방울 속에 비침)과 뿌연 판(유리 너머)
  function paintBg() {
    var raw = mk(); raw.width = W; raw.height = H;
    cover(raw.getContext('2d'), W, H);
    // 물방울 속 풍경은 살짝만 흐리게 (작은 렌즈라 초점이 맞지 않음)
    sharp.width = Math.round(W / 3); sharp.height = Math.round(H / 3);
    sc.drawImage(raw, 0, 0, sharp.width, sharp.height);
    sc.fillStyle = 'rgba(0,0,0,.05)'; sc.fillRect(0, 0, sharp.width, sharp.height);
    blur.width = W; blur.height = H;
    soften(raw, blur, 6);
    bc.fillStyle = 'rgba(0,0,0,.06)'; bc.fillRect(0, 0, W, H);
  }

  /* ---------- 물방울 움직임 ---------- */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function drop(x, y, r) { return { x: x, y: y, r: r, vy: 0, vx: 0, sliding: false, trail: 0, spread: 0, bend: 0, bx: 0, wob: rnd(.5, 1) }; }
  var later = [];   // 지나간 자리에 남길 방울: 물줄기가 다 지나간 뒤에 맺힘

  function sprinkle(n) {                          // 유리에 작은 물안개 방울을 뿌림
    for (var i = 0; i < n; i++) {
      var r = rnd(.6, 2.2) * K;
      mc.drawImage(DROP, rnd(0, W) - r, rnd(0, H) - r, r * 2, r * 2);
    }
  }

  function spawn() {
    var r = MIN * K + Math.pow(Math.random(), 2.2) * (MAX - MIN) * K;
    var d = drop(rnd(0, W), rnd(-H * .1, H * .95), r);
    for (var i = 0; i < drops.length; i++) {      // 맺히다 겹치면 합쳐짐
      var o = drops[i], dx = o.x - d.x, dy = o.y - d.y;
      if (dx * dx + dy * dy < Math.pow((o.r + d.r) * .8, 2)) { o.r = Math.min(MAX * K, Math.sqrt(o.r * o.r + d.r * d.r * .8)); return; }
    }
    drops.push(d);
  }

  function step(dt) {
    var i, j, d, o, dx, dy, keep = [], big = MAX * K, now = performance.now();
    // 물줄기가 지나간 뒤: 그 자리의 물줄기를 닦고 작은 방울을 남김 (둘이 겹치지 않게)
    later = later.filter(function (p) {
      if (p.at > now) return true;
      tc.save(); tc.globalCompositeOperation = 'destination-out';
      tc.beginPath(); tc.ellipse(p.x, p.y, p.r * 2.2, p.r * 2.6, 0, 0, 7); tc.fill(); tc.restore();
      keep.push(drop(p.x, p.y, p.r));
      return false;
    });
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      if (d.dead) continue;
      d.spread *= Math.pow(.92, dt);
      if (!d.sliding && d.r > big * .35 && Math.random() < .02 * dt * (d.r / big)) d.sliding = true;
      if (d.sliding) {
        var top = .6 + d.r / big * 6;
        d.vy = Math.min(top, d.vy + .08 * dt * (d.r / big));
        if (Math.random() < .006 * dt) d.vy *= .35;          // 유리 위 마찰로 멈칫
        // 대부분 곧게 내려가다(약 80%) 가끔 불규칙하게 살짝 꺾였다가(약 20%) 다시 곧게
        if (d.bend > 0) {
          d.bend -= dt;
          if (Math.random() < .12 * dt) d.bx = rnd(-1, 1) * d.wob;          // 꺾이는 방향이 고르지 않게 흔들림
          d.vx += (d.bx - d.vx) * .2;
        } else {
          d.vx *= .82;                                                       // 곧게
          if (Math.random() < .012 * dt) { d.bend = rnd(6, 20); d.bx = (Math.random() < .5 ? -1 : 1) * rnd(.3, 1) * d.wob; }
        }
        d.vx = Math.max(-1.1, Math.min(1.1, d.vx)) * Math.min(1, d.vy + .2);
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.spread = Math.max(d.spread, Math.min(.9, d.vy * .18));
        // 지나간 자리: 물안개를 닦아 냄
        mc.save(); mc.globalCompositeOperation = 'destination-out';
        mc.beginPath(); mc.ellipse(d.x, d.y - d.r * .5, d.r * .7, d.r * 1.1, 0, 0, 7); mc.fill(); mc.restore();
        // 지나간 자리에 가는 물줄기를 그림 (몇 초에 걸쳐 마르며 가늘어짐)
        var tw = d.r * .24, tl = d.vy * dt + d.r * .8;
        tc.drawImage(DROP, d.x - tw, d.y - d.r * .5 - tl, tw * 2, tl + d.r * .5);
        // 지나간 자리에 작은 방울을 남김
        d.trail += d.vy * dt;
        if (d.trail > d.r * rnd(.5, 1.5) && d.r > MIN * K * 1.5) {
          d.trail = 0;
          var tr = d.r * rnd(.15, .32);
          later.push({ x: d.x + rnd(-1.5, 1.5), y: d.y - d.r * 2.4, r: tr, at: now + rnd(900, 1600) });
          d.r = Math.sqrt(Math.max(0, d.r * d.r - tr * tr * .35));
        }
        for (j = 0; j < drops.length; j++) {               // 길 위의 방울을 삼킴
          o = drops[j];
          if (o === d || o.dead || o.r > d.r) continue;
          dx = o.x - d.x; dy = o.y - d.y;
          if (dx * dx + dy * dy < Math.pow((o.r + d.r) * .7, 2)) { d.r = Math.min(big * 1.3, Math.sqrt(d.r * d.r + o.r * o.r * .8)); o.dead = true; }
        }
        if (d.y - d.r * 3 > H) continue;
      }
      keep.push(d);
    }
    drops = keep.filter(function (d) { return !d.dead; });
    if (drops.length > 400) drops.splice(0, drops.length - 400);
  }

  // 물 지도: 물안개 + 물방울 (흘러내리는 방울은 위로 길게 늘어짐)
  function paintWater() {
    wc.clearRect(0, 0, W, H);
    wc.drawImage(mist, 0, 0);
    wc.drawImage(trail, 0, 0);
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i], rx = d.r * (1 - d.spread * .25), ry = d.r * (1 + d.spread);
      wc.drawImage(DROP, d.x - rx, d.y - ry * 1.4 + d.r * .4, rx * 2, ry * 2);
      if (d.sliding && d.spread > .35) wc.drawImage(DROP, d.x - rx * .5, d.y - ry * 1.6, rx, ry);   // 꼬리 (짧고 가늘게: 뒤에 남긴 방울을 덮지 않게)
    }
  }

  /* ---------- WebGL 그리기 ---------- */
  var gl = null, prog, tex = {}, uRes;
  var VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var FS = [
    'precision mediump float;',
    'uniform sampler2D uWater,uFg,uBg;uniform vec2 uRes;varying vec2 uv;',
    'void main(){',
    '  vec4 w=texture2D(uWater,uv);',
    '  vec2 n=(vec2(w.g,w.r)-.5)*2.;',
    '  float top=clamp(-n.y*1.2,0.,1.);',                  // 물방울 윗부분: 경계를 넓게 풀어 흐리게
    '  float a=clamp((w.a-.5)/mix(.07,.32,top),0.,1.);',  // 물의 양 → 물방울 모양 (겹치면 녹아 이어짐)
    '  vec2 pos=uv+n*(24.+w.b*90.)/uRes;',                 // 굴절: 바깥일수록 멀리, 반대쪽을 비춤
    '  vec3 fg=texture2D(uFg,pos).rgb*1.04;',
    '  float rim=1.-smoothstep(.5,.85,w.a);',               // 가장자리는 어둡게
    '  fg*=1.-rim*.5;',
    '  float sh=smoothstep(.7,.95,dot(n,vec2(.6,.8)))*smoothstep(.3,.7,w.b);',   // 위 왼쪽 반짝임
    '  fg+=sh*.5+(1.-rim)*.04;',
    '  vec3 bg=texture2D(uBg,uv).rgb;',
    '  fg=mix(fg,bg,top*top*.45);',
    '  gl_FragColor=vec4(mix(bg,fg,a),1.);',
    '}'].join('\n');

  function glSetup() {
    try { gl = cv.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) return false;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }
    var v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS);
    if (!v || !f) { gl = null; return false; }
    prog = gl.createProgram(); gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }
    gl.useProgram(prog);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    ['uWater', 'uFg', 'uBg'].forEach(function (n, i) {
      var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(prog, n), i);
      tex[n] = i;
    });
    uRes = gl.getUniformLocation(prog, 'uRes');
    if (!cv._lostOn) {   // GPU 가 리셋되거나 오래 숨겨 두면 WebGL 이 끊김 → 빈(하얀) 판이 배경을 덮지 않게 숨기고, 돌아오면 다시 준비
      cv._lostOn = true;
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); gl = null; cv.style.visibility = 'hidden'; });
      cv.addEventListener('webglcontextrestored', function () {
        if (glSetup()) { resize(); cv.style.visibility = ''; if (still) render(); }
      });
    }
    return true;
  }
  function upload(n, src) { gl.activeTexture(gl.TEXTURE0 + tex[n]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }

  /* ---------- 2D 대체 그리기 (WebGL 이 안 될 때) ---------- */
  var ctx2 = null, shade = null;
  function shadeSprite() {
    var s = 64, c = mk(); c.width = c.height = s;
    var g = c.getContext('2d'), m = s / 2, gr = g.createRadialGradient(m - 6, m - 8, 2, m, m, m);
    gr.addColorStop(0, 'rgba(255,255,255,.08)'); gr.addColorStop(.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.3)');
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
    return c;
  }
  function render2d() {
    var c = ctx2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(blur, 0, 0, cv.width, cv.height);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.globalAlpha = .5; c.drawImage(mist, 0, 0, W, H); c.globalAlpha = 1;
    var fx = sharp.width / W;
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i], rx = d.r, ry = d.r * (1 + d.spread * .6), s = d.r * 5;
      c.save(); c.beginPath(); c.ellipse(d.x, d.y, rx, ry, 0, 0, 7); c.clip();
      c.translate(d.x, d.y); c.scale(-1, -1);
      c.drawImage(sharp, (d.x - s / 2) * fx, (d.y - s / 2) * fx, s * fx, s * fx, -rx, -ry, rx * 2, ry * 2);
      c.restore();
      c.drawImage(shade, d.x - rx, d.y - ry, rx * 2, ry * 2);
    }
  }

  function render() {
    if (!gl && !ctx2) return;   // WebGL 이 끊겨 돌아오기를 기다리는 중
    paintWater();
    if (gl) {
      upload('uWater', water);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uRes, W, H);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else render2d();
  }

  function resize() {
    W = host ? Math.max(40, host.clientWidth) : innerWidth; H = host ? Math.max(40, host.clientHeight) : innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    K = host ? .45 : Math.max(.7, Math.min(1, W / 1100));
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    water.width = mist.width = trail.width = W; water.height = mist.height = trail.height = H;
    paintBg();
    if (gl) { upload('uFg', sharp); upload('uBg', blur); }
    drops = drops.filter(function (d) { return d.x < W && d.y < H; });
  }

  var last = 0, frame = 0;
  var pc = {};
  function loop(t) {
    if (host && !cv.isConnected) return;
    if ((host ? document.hidden : ORFx.rest()) || !ORFx.pace(pc, t, 40)) { requestAnimationFrame(loop); return; }   // 창이 덮었으면 쉼, 초당 40장까지
    var dt = last ? Math.min(3, (t - last) / 16.7) : 1; last = t;
    frame++;
    if (Math.random() < .35 * dt) spawn();
    sprinkle(Math.round(W * H / 40000 * dt));
    if (frame % 20 === 0) {                                 // 물줄기 자국은 몇 초에 걸쳐 마름
      tc.save(); tc.globalCompositeOperation = 'destination-out'; tc.fillStyle = 'rgba(0,0,0,.03)'; tc.fillRect(0, 0, W, H); tc.restore();
    }
    if (frame % 60 === 0) {                                 // 오래된 물안개는 조금씩 마름
      mc.save(); mc.globalCompositeOperation = 'destination-out'; mc.fillStyle = 'rgba(0,0,0,.06)'; mc.fillRect(0, 0, W, H); mc.restore();
    }
    step(dt);
    render();
    if (host && !cv.isConnected) return;
    requestAnimationFrame(loop);
  }

  function start() {
    (host || document.body).prepend(cv);
    if (!glSetup()) { ctx2 = cv.getContext('2d'); shade = shadeSprite(); if (!ctx2) { cv.remove(); return; } }   // 빈 판이 배경을 덮지 않게
    resize();
    var rt, re = function () { clearTimeout(rt); rt = setTimeout(function () { resize(); if (still) render(); }, 150); };
    if (host && window.ResizeObserver) new ResizeObserver(re).observe(host); else addEventListener('resize', re);
    // 처음부터 유리가 젖어 있게 미리 맺혀 둠
    for (var i = 0; i < (host ? 60 : 260); i++) spawn();
    sprinkle(Math.round(W * H / 300));
    if (still) { render(); return; }
    requestAnimationFrame(loop);
  }

  function ready() {
    if (!BG) { start(); return; }
    img = new Image();
    // 바깥 주소 배경: 그대로 그리면 캔버스가 오염돼 WebGL 에 못 올림 → CORS 로 받고, 막혀 있으면 배경 없이
    try { if (new URL(BG, location.href).origin !== location.origin) img.crossOrigin = 'anonymous'; } catch (e) { /* 그대로 */ }
    img.onload = start;
    img.onerror = function () { img = null; start(); };
    img.src = BG;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
  }
  window.ORFx && ORFx.define('rain', function (host, o) { make(host, (o && o.bg) || ''); });   // assets/fx.js (홈 위 창 안의 페이지에는 fx.js 가 띄우지 않음)
})();
