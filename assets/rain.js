/* 화면 효과 '비' — 비 오는 날 유리창. 캔버스 2D로 직접 그림 (외부 코드 없음)
   배경(디자인 배경 이미지, 없으면 사이트 색으로 만든 흐린 불빛)을 뿌옇게 깔고,
   유리에 맺힌 물방울은 뒤 풍경을 뒤집어 비추며, 큰 방울은 흘러내리면서 자국과 작은 방울을 남김.
   글 뒤(z-index:-1)에 깔리고 누를 수 없음. 움직임 줄이기 설정이면 한 장면만 그리고 멈춤 */
(function () {
  'use strict';
  var me = document.currentScript;
  var BG = me && me.dataset.bg || '';
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var cv = document.createElement('canvas');
  cv.className = 'rain-cv';
  cv.setAttribute('aria-hidden', 'true');
  var ctx = cv.getContext('2d');
  if (!ctx) return;

  var W = 0, H = 0, DPR = 1, K = 1;          // K: 화면 크기에 맞춘 물방울 배율
  var sharp = document.createElement('canvas'), blur = document.createElement('canvas'), mist = document.createElement('canvas');
  var sc = sharp.getContext('2d'), bc = blur.getContext('2d'), mc = mist.getContext('2d');
  var img = null, drops = [], frame = 0;

  // 물방울 음영 한 장 (가장자리 어둡게 + 위 왼쪽 반짝임 + 아래 빛 모임)을 미리 그려 두고 크기만 바꿔 씀
  var shade = (function () {
    var s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    var g = c.getContext('2d'), m = s / 2, gr;
    gr = g.createRadialGradient(m - 6, m - 8, 2, m, m, m);
    gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(.62, 'rgba(0,0,0,0)'); gr.addColorStop(.9, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,.42)');
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
    gr = g.createRadialGradient(m, m + 20, 1, m, m + 16, 14);
    gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, m - 1, 0, 7); g.fill();
    gr = g.createRadialGradient(m - 10, m - 12, 0, m - 10, m - 12, 9);
    gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(m - 10, m - 12, 9, 0, 7); g.fill();
    return c;
  })();

  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888'; }

  // 배경 이미지가 없을 때: 사이트 색으로 창밖 풍경(흐린 불빛)을 만듦
  function scene(g) {
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, css('--base-sub')); gr.addColorStop(1, css('--text-sub'));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    var cols = [css('--point'), css('--point-sub'), css('--base'), css('--text-sub')], n = 18, i, x, y, r;
    for (i = 0; i < n; i++) {
      x = (i * 0.618 % 1) * W; y = H * (.35 + ((i * 0.377) % 1) * .6); r = 20 + (i * 37 % 70);
      g.globalAlpha = .35; g.fillStyle = cols[i % cols.length];
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  function cover(g, w, h) {
    if (!img) { scene(g); return; }
    var s = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s;
    g.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }

  // 뒤 풍경: 또렷한 판(물방울 속에 비침)과 뿌연 판(유리 너머)
  function paintBg() {
    sharp.width = blur.width = W * DPR; sharp.height = blur.height = H * DPR;
    sc.setTransform(DPR, 0, 0, DPR, 0, 0); cover(sc, W, H);
    sc.fillStyle = 'rgba(255,255,255,.06)'; sc.fillRect(0, 0, W, H);
    // 줄였다 키우면 어느 브라우저에서나 흐려짐 (ctx.filter 없이)
    var t = document.createElement('canvas'), tw = Math.max(8, Math.round(W / 18)), th = Math.max(8, Math.round(H / 18));
    t.width = tw; t.height = th;
    var tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(sharp, 0, 0, tw, th);
    bc.imageSmoothingEnabled = true; bc.imageSmoothingQuality = 'high';
    bc.setTransform(1, 0, 0, 1, 0, 0); bc.drawImage(t, 0, 0, blur.width, blur.height);
    bc.fillStyle = 'rgba(20,32,48,.22)'; bc.fillRect(0, 0, blur.width, blur.height);
  }

  function resize() {
    W = innerWidth; H = innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    K = Math.max(.7, Math.min(1, W / 1100));
    cv.width = mist.width = W * DPR; cv.height = mist.height = H * DPR;
    mc.setTransform(DPR, 0, 0, DPR, 0, 0);
    paintBg();
    drops = drops.filter(function (d) { return d.x < W && d.y < H; });
  }

  var MIN = 4, MAX = 32;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function drop(x, y, r, still) {
    return { x: x, y: y, r: r, vy: 0, vx: 0, sliding: !still && r > MAX * K * .6 && Math.random() < .3, trail: 0, life: 1 };
  }

  // 작은 물안개 방울을 유리에 뿌림
  function sprinkle(n) {
    for (var i = 0; i < n; i++) {
      var r = rnd(.8, 2.4) * K;
      mc.drawImage(shade, rnd(0, W) - r, rnd(0, H) - r, r * 2, r * 2);
    }
  }

  function spawn() {
    var r = MIN * K + Math.pow(Math.random(), 2.4) * (MAX - MIN) * K;
    var d = drop(rnd(0, W), rnd(-H * .1, H * .95), r);
    for (var i = 0; i < drops.length; i++) {           // 맺히다 겹치면 합쳐짐
      var o = drops[i], dx = o.x - d.x, dy = o.y - d.y;
      if (dx * dx + dy * dy < Math.pow((o.r + d.r) * .8, 2)) { o.r = Math.min(MAX * K * 1.2, Math.sqrt(o.r * o.r + d.r * d.r * .8)); return; }
    }
    drops.push(d);
  }

  function step(dt) {
    var i, j, d, o, dx, dy, keep = [];
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      if (d.dead) continue;
      // 큰 방울은 가끔 무게를 못 이기고 흘러내림
      if (!d.sliding && d.r > MAX * K * .55 && Math.random() < .004 * dt * (d.r / (MAX * K))) d.sliding = true;
      if (d.sliding) {
        var top = 1 + d.r / (MAX * K) * 5;
        d.vy = Math.min(top, d.vy + .06 * dt * (d.r / (MAX * K)));
        if (Math.random() < .015 * dt) d.vy *= .2;          // 유리 위 마찰로 잠깐 멈칫
        if (Math.random() < .02 * dt) d.vx = rnd(-.3, .3);
        d.vx *= .9;
        d.x += d.vx * dt; d.y += d.vy * dt;
        // 지나간 자리: 물안개를 지우고, 작은 방울을 남김
        mc.save(); mc.globalCompositeOperation = 'destination-out';
        mc.beginPath(); mc.ellipse(d.x, d.y - d.r * .3, d.r * .85, d.r * 1.1, 0, 0, 7); mc.fill(); mc.restore();
        d.trail += d.vy * dt;
        if (d.trail > d.r * rnd(1.2, 3) && d.r > MIN * K) {
          d.trail = 0;
          var tr = d.r * rnd(.18, .34);
          o = drop(d.x + rnd(-1, 1), d.y - d.r * 1.1, tr, true);
          keep.push(o);
          d.r = Math.sqrt(Math.max(0, d.r * d.r - tr * tr * .5));
        }
        // 길 위의 방울을 삼킴
        for (j = 0; j < drops.length; j++) {
          o = drops[j];
          if (o === d || o.dead || o.r > d.r) continue;
          dx = o.x - d.x; dy = o.y - d.y;
          if (dx * dx + dy * dy < Math.pow((o.r + d.r) * .7, 2)) { d.r = Math.min(MAX * K * 1.4, Math.sqrt(d.r * d.r + o.r * o.r * .8)); o.dead = true; }
        }
        if (d.y - d.r > H) continue;
      }
      keep.push(d);
    }
    drops = keep.filter(function (d) { return !d.dead; });
    if (drops.length > 260) drops.splice(0, drops.length - 260);
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(blur, 0, 0);
    ctx.drawImage(mist, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i], rx = d.r, ry = d.r * (1 + Math.min(d.vy * .05, .35)), s = d.r * 5;
      // 물방울 = 작은 볼록렌즈: 주변 풍경을 위아래·좌우 뒤집어 작게 비춤
      ctx.save();
      ctx.beginPath(); ctx.ellipse(d.x, d.y, rx, ry, 0, 0, 7); ctx.clip();
      ctx.translate(d.x, d.y); ctx.scale(-1, -1);
      ctx.drawImage(sharp, (d.x - s / 2) * DPR, (d.y - s / 2) * DPR, s * DPR, s * DPR, -rx, -ry, rx * 2, ry * 2);
      ctx.restore();
      ctx.drawImage(shade, d.x - rx, d.y - ry, rx * 2, ry * 2);
    }
  }

  var last = 0;
  function loop(t) {
    var dt = last ? Math.min(3, (t - last) / 16.7) : 1; last = t;
    frame++;
    if (Math.random() < .35 * dt) spawn();
    sprinkle(Math.round(W * H / 90000 * dt));
    if (frame % 90 === 0) {                                 // 오래된 물안개는 조금씩 마름
      mc.save(); mc.globalCompositeOperation = 'destination-out'; mc.fillStyle = 'rgba(0,0,0,.08)'; mc.fillRect(0, 0, W, H); mc.restore();
    }
    step(dt);
    render();
    requestAnimationFrame(loop);
  }

  function start() {
    document.body.prepend(cv);
    resize();
    var rt; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { resize(); if (still) render(); }, 150); });
    // 처음부터 유리가 젖어 있게 미리 맺혀 둠
    for (var i = 0; i < 120; i++) spawn();
    sprinkle(Math.round(W * H / 900));
    if (still) { render(); return; }
    requestAnimationFrame(loop);
  }

  function ready() {
    if (!BG) { start(); return; }
    img = new Image();
    img.onload = start;
    img.onerror = function () { img = null; start(); };
    img.src = BG;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
