/* 그리드 블록 '히트맵' — Bencho 의 "Heat map" 컴포넌트를 React 없이 옮긴 것.
   원본: bencho.dev · MIT 라이선스 (bencho.dev/licence). 원본 주석은 영어 그대로 둠.
   바꾼 점: 크기는 블록에 맞춤, 글꼴은 사이트의 디스플레이 글꼴, 쉴 때 회색은 --text-sub,
   블록 옵션으로 팔레트(data-heat) · 모양(data-form) · 단어(data-word).

   ══ Heat word ════════════════════════════════════════════
   A big word in flat, dull grey — until the hand comes. Around
   the cursor the word turns into a heat map of its own shape:
   deep navy in the middle of every stroke, through blue, cyan,
   yellow, orange and red, to a pink rim. Right under the pointer
   the heat opens up and the strokes thin, like something melting;
   leave and it fades back to grey. Press it and the next shape
   melts in.

   ── A FIELD, THEN A PALETTE ─────────────────────────────
   The word is drawn once, blurred, into a grey field: bright in
   the thick of a stroke, fading at its edge. The cursor adds a
   soft round of heat to that field. Every pixel's brightness is
   then looked up in a 256-entry table of colours. Two strokes
   close together overlap in the field, so they fuse where the
   heat pools — that is the liquid, and nothing animates it but
   the field.

   ── THE BLUR IS A SHADOW ────────────────────────────────
   ctx.filter is not in every Safari, shadowBlur is. The word is
   drawn far off the canvas with its shadow thrown back on, so
   only the blurred shadow lands. */
(function () {
  'use strict';
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  /* ── or a shape, instead of a word ─────────────────────────
     The heat reads any shape, and the ones that look most liquid
     are where strokes meet or nearly touch: bars crossing at a
     centre, dots close enough to run together. Each takes a seed,
     so a press deals a new arrangement of the same kind. */
  var SHAPES = ['Blob', 'Star', 'Asterisk', 'Dots', 'Ring', 'Cross', 'Flower'];
  /* 도형 블록의 모양 이름 → 히트맵 모양 */
  var FROM_KIND = { blob: 'Blob', rstar: 'Star', asterisk: 'Asterisk', halftone: 'Dots', ring: 'Ring', cross: 'Cross', flower: 'Flower' };

  function rng(seed) {
    var t = seed * 9301 + 49297;
    return function () {
      t = (t * 9301 + 49297) % 233280;
      return t / 233280;
    };
  }

  /* a thick line through a list of points */
  function line(g, pts) {
    g.beginPath();
    pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    g.stroke();
  }

  /* where the hand is, in the field's pixels, and how present it is:
     hand = { x, y, on, area } */
  function drawShape(g, shape, w, h, r, seed, hand) {
    var rand = rng(seed);
    var cx = w / 2, cy = h / 2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // 블록 크기에 맞게: 원본은 360×170 기준. 한 덩어리 모양은 정사각 160 기준
    var fit = (shape === 'Dots' ? Math.min(w / (360 * r), h / (170 * r)) : Math.min(w, h) / (160 * r)) * r;
    if (shape === 'Dots') {
      /* a loose grid, near enough that neighbours run together. The
         dots under the hand swell, on a gaussian, so the ones nearest
         grow into each other and fuse while the far ones keep their
         size — and the rand() calls stay in the same order, so the
         arrangement never shifts while they do */
      var cols = 7, rows = 3;
      var reach = 62 * fit * (hand ? hand.area : 1);
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < cols; i++) {
          var x = cx + (i - (cols - 1) / 2) * 38 * fit + (rand() - 0.5) * 8 * fit;
          var y = cy + (j - (rows - 1) / 2) * 38 * fit + (rand() - 0.5) * 8 * fit;
          var rad = (9 + rand() * 7) * fit;
          if (hand && hand.on > 0.002) {
            var d2 = ((x - hand.x) * (x - hand.x) + (y - hand.y) * (y - hand.y)) / (reach * reach);
            rad *= 1 + 0.75 * hand.on * Math.exp(-d2);
          }
          g.beginPath();
          g.arc(x, y, rad, 0, Math.PI * 2);
          g.fill();
        }
      }
    } else if (shape === 'Blob' || shape === 'Star' || shape === 'Flower') {
      /* 이 엔진에서 더한 모양들: 둥근 덩어리 · 둥근 별 · 꽃. 굵은 둥근 선으로 테두리를 같이 그려서
         모서리가 동글게 녹아 보이게 함 */
      var R0 = 62 * fit, pts = [];
      var n2 = shape === 'Star' ? 5 : shape === 'Flower' ? 6 : 1, turn2 = rand() * Math.PI * 2;
      for (var a2 = 0; a2 < 96; a2++) {
        var th = a2 / 96 * Math.PI * 2, rr = R0;
        if (shape === 'Star') rr = R0 * (0.62 + 0.38 * Math.pow(Math.abs(Math.cos((th + turn2) * n2 / 2)), 3));
        else if (shape === 'Flower') rr = R0 * (0.72 + 0.28 * Math.abs(Math.cos((th + turn2) * n2 / 2)));
        else rr = R0 * (0.86 + 0.08 * Math.sin(th * 3 + turn2) + 0.06 * Math.cos(th * 2 - turn2));
        pts.push([cx + Math.cos(th) * rr, cy + Math.sin(th) * rr]);
      }
      g.lineWidth = 10 * fit;
      g.beginPath();
      pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
      g.closePath();
      g.fill(); g.stroke();
    } else if (shape === 'Ring') {
      g.lineWidth = 18 * fit;
      g.beginPath(); g.arc(cx, cy, 48 * fit, 0, Math.PI * 2); g.stroke();
    } else if (shape === 'Cross') {
      g.lineWidth = 26 * fit;
      line(g, [[cx - 56 * fit, cy], [cx + 56 * fit, cy]]);
      line(g, [[cx, cy - 56 * fit], [cx, cy + 56 * fit]]);
    } else if (shape === 'Asterisk') {
      /* fat bars crossing, every one of them through the centre */
      g.lineWidth = 16 * fit;
      var n = 3 + Math.floor(rand() * 2), turn = rand() * Math.PI;
      for (var k = 0; k < n; k++) {
        var a = turn + (k / n) * Math.PI;
        var c = Math.cos(a) * 66 * fit, sn = Math.sin(a) * 66 * fit;
        line(g, [[cx - c, cy - sn], [cx + c, cy + sn]]);
      }
    }
  }

  /* the palettes, rim (0) to core (1); below the floor it is the card.
     Neon is the heat camera: a pink rim through red, yellow and
     cyan to a navy core. The others keep its shape — a light rim, a
     dark core, a bright band between — in other colours. */
  var PALETTES = {
    Neon: [
      [0.0, [255, 150, 225]], [0.1, [255, 90, 190]], [0.2, [255, 50, 60]], [0.32, [255, 150, 40]], [0.42, [255, 228, 100]],
      [0.54, [120, 215, 255]], [0.68, [40, 120, 245]], [0.84, [12, 44, 150]], [1.0, [6, 18, 80]]
    ],
    Fire: [
      [0.0, [255, 238, 180]], [0.16, [255, 200, 80]], [0.34, [255, 130, 30]], [0.52, [228, 58, 28]],
      [0.72, [150, 18, 44]], [0.88, [74, 6, 42]], [1.0, [30, 2, 24]]
    ],
    Sea: [
      [0.0, [210, 255, 225]], [0.16, [110, 245, 175]], [0.34, [40, 215, 200]], [0.52, [40, 150, 235]],
      [0.72, [80, 70, 205]], [0.88, [60, 20, 130]], [1.0, [24, 8, 60]]
    ],
    Pop: [
      [0.0, [255, 225, 240]], [0.16, [255, 160, 210]], [0.34, [245, 110, 190]], [0.52, [180, 110, 255]],
      [0.72, [100, 150, 255]], [0.88, [40, 70, 190]], [1.0, [20, 24, 100]]
    ]
  };
  var FLOOR = 34;

  function table(STOPS) {
    var t = new Uint8ClampedArray(256 * 4);
    for (var i = 0; i < 256; i++) {
      if (i < FLOOR) {
        /* under the floor: nothing, so the card shows through */
        t[i * 4 + 3] = 0;
        continue;
      }
      var u = (i - FLOOR) / (255 - FLOOR);
      var k = 0;
      while (k < STOPS.length - 2 && u > STOPS[k + 1][0]) k++;
      var u0 = STOPS[k][0], c0 = STOPS[k][1], u1 = STOPS[k + 1][0], c1 = STOPS[k + 1][1];
      var f = clamp((u - u0) / (u1 - u0), 0, 1);
      for (var c = 0; c < 3; c++) t[i * 4 + c] = c0[c] + (c1[c] - c0[c]) * f;
      /* the rim fades in over the first stretch, so the pink is a
         glow at the edge rather than a hard line */
      t[i * 4 + 3] = 255 * clamp((i - FLOOR) / 26, 0, 1);
    }
    return t;
  }
  /* one table per palette, made the first time it is asked for */
  var LUTS = {};
  function lut(name) { return LUTS[name] || (LUTS[name] = table(PALETTES[name] || PALETTES.Neon)); }

  /* ── and at rest, just grey ────────────────────────────────
     The word sits on the card as a flat, dull grey — solid where
     the heat would be, soft at the edge — and the heat map is only
     ever shown where the hand is. GREY_A is the grey's alpha per
     brightness: the letter's body at full, a short soft edge. */
  var GREY_A = new Uint8ClampedArray(256);
  for (var gi = 0; gi < 256; gi++) GREY_A[gi] = 255 * clamp((gi - 70) / 45, 0, 1);

  /** 쉴 때 회색 = 사이트의 서브 텍스트 색 */
  function greyOf(el) {
    var probe = document.createElement('span');
    probe.style.color = 'var(--text-sub)';
    el.appendChild(probe);
    var m = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) || [150, 150, 154];
    probe.remove();
    return [+m[0], +m[1], +m[2]];
  }

  function HeatWord(el) {
    /* how much heat the cursor brings, how soft the letters are, how
       big the patch under the hand is — the original's knobs, fixed */
    var heat = 60, soft = 50, area = 50;
    var colors = el.dataset.heat || 'Neon', word = el.dataset.word || 'OR';
    var shape = FROM_KIND[el.dataset.form] || (SHAPES.indexOf(el.dataset.form) >= 0 ? el.dataset.form : 'Blob');
    var seed = Math.floor(Math.random() * 1000);
    var shown = el.querySelector('canvas');
    var GREY = greyOf(el);
    var s = {
      base: null, work: null,
      px: 0.5, py: 0.5, tx: 0.5, ty: 0.5,
      power: 0, want: 0,
      grow: 0,
      raf: 0,
      ratio: 1,
      /* the dots were last drawn swollen, and owe one redraw at rest */
      swollen: false
    };
    /* Area as a multiplier on every radius the hand has: half at 0,
       as it was at 50, half again at 100 */
    function spread() { return 0.5 + clamp(area, 0, 100) / 100; }
    var FACE = getComputedStyle(el).getPropertyValue('--f-display').trim() || 'system-ui, sans-serif';

    /* the word, blurred, into the base field — redrawn when the
       word, the softness or the block's size changes */
    function build() {
      var r = Math.min(2, window.devicePixelRatio || 1);
      s.ratio = r;
      var box = el.getBoundingClientRect();
      var w = Math.max(40, Math.round(box.width * r)), h = Math.max(30, Math.round(box.height * r));
      var base = s.base || document.createElement('canvas');
      base.width = w; base.height = h;
      s.base = base;
      if (!s.work) s.work = document.createElement('canvas');
      s.work.width = w; s.work.height = h;
      shown.width = w; shown.height = h;
      field();
    }

    /* the field itself, into the base at its current size — once per
       build for a word, and every frame the hand moves for the dots,
       which change size under it */
    function field() {
      var base = s.base, r = s.ratio, w = base.width, h = base.height;
      var g = base.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.shadowColor = 'transparent';
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      var blur = (6 + (clamp(soft, 0, 100) / 100) * 16) * r;
      var off = w * 3;
      g.shadowColor = '#fff';
      g.shadowBlur = blur;
      g.shadowOffsetX = off;
      g.fillStyle = '#fff';
      g.strokeStyle = '#fff';
      if (shape !== 'Word') {
        /* drawn off the canvas so only the blurred shadow lands */
        g.save();
        g.translate(-off, 0);
        var hand = { x: s.px * w, y: s.py * h, on: s.power, area: spread() };
        drawShape(g, shape, w, h, r, seed, hand);
        drawShape(g, shape, w, h, r, seed, hand);
        g.restore();
        return;
      }
      /* as large as fits */
      // 블록 높이의 60% 를 넘지 않게 (번짐이 위아래로 퍼질 자리)
      var size = h * 0.6;
      g.font = '800 ' + size + 'px ' + FACE;
      var fit = (w * 0.8) / g.measureText(word).width;
      size = Math.min(size, size * fit);
      g.font = '800 ' + size + 'px ' + FACE;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      /* twice over, so the thick of a stroke saturates */
      g.fillText(word, w / 2 - off, h / 2 + size * 0.04);
      g.fillText(word, w / 2 - off, h / 2 + size * 0.04);
    }

    /* one frame: base, plus heat at the cursor, through the palette */
    function paint() {
      if (!s.base || !s.work) return;
      var w = shown.width, h = shown.height;
      /* the dots follow the hand, so their field is redrawn with it */
      if (shape === 'Dots' && (s.power > 0.002 || s.swollen)) {
        field();
        s.swollen = s.power > 0.002;
      }
      var g = s.work.getContext('2d', { willReadFrequently: true });
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      /* the shape grows in from nothing when it changes */
      g.globalAlpha = s.grow;
      g.drawImage(s.base, 0, 0);
      g.globalAlpha = 1;
      if (s.power > 0.002) {
        var cx0 = s.px * w, cy0 = s.py * h;
        var rad = (60 + (heat / 100) * 50) * s.ratio * spread();
        var amt = s.power * (0.35 + (heat / 100) * 0.55);
        /* the cursor COOLS the field: a multiply that dims it toward
           the middle of the pointer, so the navy cores open up into
           rings of blue, cyan, yellow and red and the strokes thin
           there — the letters melting under the hand */
        g.globalCompositeOperation = 'multiply';
        var cool = g.createRadialGradient(cx0, cy0, 0, cx0, cy0, rad);
        var v = function (k) { return Math.round(255 * (1 - amt * k)); };
        cool.addColorStop(0, 'rgb(' + v(1) + ',' + v(1) + ',' + v(1) + ')');
        cool.addColorStop(0.45, 'rgb(' + v(0.6) + ',' + v(0.6) + ',' + v(0.6) + ')');
        cool.addColorStop(1, 'rgb(255,255,255)');
        g.fillStyle = cool;
        g.fillRect(0, 0, w, h);
      }
      var src = g.getImageData(0, 0, w, h).data;
      var LUT = lut(colors);
      var out = shown.getContext('2d').createImageData(w, h);
      var d = out.data;
      /* the reveal: how much heat map each pixel shows, a soft disc
         around the cursor scaled by how present the hand is. Outside
         it the word is grey. */
      var cx = s.px * w, cy = s.py * h;
      var R = (95 + (heat / 100) * 55) * s.ratio * spread();
      var R2 = R * R;
      var on = s.power;
      for (var y = 0, i = 0; y < h; y++) {
        var dy2 = (y - cy) * (y - cy);
        for (var x = 0; x < w; x++, i += 4) {
          var f = src[i];
          var vv = f * 4;
          var m = 0;
          if (on > 0.002) {
            var q = ((x - cx) * (x - cx) + dy2) / R2;
            if (q < 1) {
              var t = 1 - q;
              m = on * t * t * (3 - 2 * t);
            }
          }
          var ga = GREY_A[f];
          if (m <= 0) {
            d[i] = GREY[0]; d[i + 1] = GREY[1]; d[i + 2] = GREY[2]; d[i + 3] = ga;
            continue;
          }
          var k = 1 - m;
          d[i] = GREY[0] * k + LUT[vv] * m;
          d[i + 1] = GREY[1] * k + LUT[vv + 1] * m;
          d[i + 2] = GREY[2] * k + LUT[vv + 2] * m;
          d[i + 3] = ga * k + LUT[vv + 3] * m;
        }
      }
      shown.getContext('2d').putImageData(out, 0, 0);
    }

    /* the loop runs only while something is moving */
    function run() {
      if (s.raf) return;
      var prev = performance.now();
      function step(t) {
        var dt = Math.min(0.05, (t - prev) / 1000);
        prev = t;
        var k = 1 - Math.pow(0.002, dt);
        s.px += (s.tx - s.px) * k;
        s.py += (s.ty - s.py) * k;
        s.power += (s.want - s.power) * (1 - Math.pow(0.01, dt));
        s.grow = Math.min(1, s.grow + dt / 0.9);
        paint();
        var still = s.grow >= 1 && Math.abs(s.want - s.power) < 0.004 && Math.abs(s.tx - s.px) < 0.001 && Math.abs(s.ty - s.py) < 0.001;
        if (still && s.want === 0) s.power = 0;
        s.raf = still ? 0 : requestAnimationFrame(step);
        if (still) paint();
      }
      s.raf = requestAnimationFrame(step);
    }
    function go() { build(); s.grow = 0; run(); }

    function aim(e) {
      var r = el.getBoundingClientRect();
      s.tx = (e.clientX - r.left) / r.width;
      s.ty = (e.clientY - r.top) / r.height;
    }
    el.addEventListener('pointerenter', function (e) { aim(e); s.px = s.tx; s.py = s.ty; s.want = 1; run(); });
    el.addEventListener('pointermove', function (e) { aim(e); s.want = 1; run(); });
    el.addEventListener('pointerleave', function () { s.want = 0; run(); });
    function next() {
      /* the next shape round, the dots and the asterisk dealt a
         fresh arrangement as they come back */
      seed++;
      shape = SHAPES[(SHAPES.indexOf(shape) + 1) % SHAPES.length];
      el.setAttribute('aria-label', (shape === 'Word' ? word : shape) + ' — 누르면 다음 모양');
      go();
    }
    el.addEventListener('click', next);
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); } });
    // 블록 크기가 바뀌면 다시 그림
    if (window.ResizeObserver) {
      var last = '';
      new ResizeObserver(function () {
        var b = el.getBoundingClientRect(), key = Math.round(b.width) + 'x' + Math.round(b.height);
        if (key !== last) { last = key; build(); paint(); }
      }).observe(el);
    }
    /* the face first, or the first word is drawn in the fallback */
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(go, go);
  }

  document.querySelectorAll('.heat[data-heat]').forEach(HeatWord);
})();
