/* 원룸 — 쿼터뷰 도트 방 렌더러 + 방문자 화면(가구 = 메뉴, 팝업) + 편집기용 API
   작은 캔버스에 픽셀을 직접 찍은 뒤 CSS 로 크게 늘림(image-rendering: pixelated). 안티앨리어싱 없음. */
(function () {
  'use strict';
  var T = 8;          // 한 칸 = 8 단위
  var WH = 32;        // 벽 높이 (단위)
  var PAD = 10;

  /* ---------- 색 ---------- */
  function hex(s) {
    s = String(s || '').trim();
    var m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
    if (!m) return [128, 128, 128];
    var n = parseInt(m[1], 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function mul(c, k) { return [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t | 0, a[1] + (b[1] - a[1]) * t | 0, a[2] + (b[2] - a[2]) * t | 0]; }

  var NATURAL = {
    wood: '#C9935D', woodD: '#8C5B37', straw: '#D6C487', fabric: '#E2805F', fabric2: '#F3E2C2', metal: '#5E6670', leaf: '#5FA067',
    pot: '#B8693F', glass: '#A9DCEB', light: '#FFE6A0', paper: '#FFFBF0', white: '#F2EEE6', black: '#2B2A30', screen: '#77D4C6',
    floorA: '#D7AF83', floorB: '#CDA37A', wallL: '#E9DFD0', wallR: '#F2EADC', trim: '#8C5B37'
  };
  /** 재질 → 색. token = 사이트 색 토큰만으로 */
  function palette(kind, tk) {
    var p = {};
    if (kind === 'token') {
      var map = { wood: 'text-sub', woodD: 'text', straw: 'base-sub', fabric: 'point', fabric2: 'point-sub', metal: 'text', leaf: 'point', pot: 'text-sub',
        glass: 'base-sub', light: 'point-sub', paper: 'base', white: 'base', black: 'text', screen: 'point', floorA: 'base', floorB: 'base-sub',
        wallL: 'base-sub', wallR: 'base', trim: 'text' };
      Object.keys(map).forEach(function (k) { p[k] = hex(tk[map[k]]); });
    } else {
      Object.keys(NATURAL).forEach(function (k) { p[k] = hex(NATURAL[k]); });
    }
    p.point = hex(tk.point); p.sub = hex(tk['point-sub']); p.outline = hex(tk.text);
    // 포인트와 서브가 같거나 흐릿하면 구분되게
    return p;
  }
  var GLOW = { light: 1, screen: 1 };

  /* ---------- 상자 정렬 (뒤 → 앞) ---------- */
  function before(a, b) {
    if (a.x + a.w <= b.x) return true; if (b.x + b.w <= a.x) return false;
    if (a.y + a.d <= b.y) return true; if (b.y + b.d <= a.y) return false;
    if (a.z + a.h <= b.z) return true; if (b.z + b.h <= a.z) return false;
    return (a.x + a.y + a.z) < (b.x + b.y + b.z);
  }
  function depthSort(list) {
    var n = list.length, inDeg = new Array(n).fill(0), adj = list.map(function () { return []; });
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      if (before(list[i], list[j])) { adj[i].push(j); inDeg[j]++; } else { adj[j].push(i); inDeg[i]++; }
    }
    var out = [], q = [];
    for (i = 0; i < n; i++) if (!inDeg[i]) q.push(i);
    while (q.length) {
      q.sort(function (a, b) { return (list[a].layer || 0) - (list[b].layer || 0) || a - b; });
      var k = q.shift(); out.push(list[k]);
      adj[k].forEach(function (m) { if (!--inDeg[m]) q.push(m); });
    }
    if (out.length < n) { // 순환 → 단순 정렬
      return list.slice().sort(function (a, b) { return (a.x + a.y + a.z + a.w / 2 + a.d / 2) - (b.x + b.y + b.z + b.w / 2 + b.d / 2); });
    }
    return out;
  }

  /* ---------- 모델 → 월드 상자 ---------- */
  function modelOf(id, assets) {
    if (/^u:/.test(id)) {
      var a = (assets || []).filter(function (x) { return x.id === id; })[0];
      return a ? { name: a.name, img: a, size: [a.w, a.d], wall: a.wall ? a.w * T : 0 } : null;
    }
    return (window.ROOM_MODELS || {})[id] || null;
  }
  function itemBoxes(it, mdl) {
    var out = [];
    if (mdl.wall) {
      var U = it.u || 0, V = it.v || 0;
      mdl.parts && mdl.parts.forEach(function (p) {
        var b = it.wall === 'l'
          ? { x: p[1], y: U + p[0], z: V + p[2], w: p[4], d: p[3], h: p[5] }
          : { x: U + p[0], y: p[1], z: V + p[2], w: p[3], d: p[4], h: p[5] };
        b.mat = p[6]; b.fx = p[7]; out.push(b);
      });
      return out;
    }
    var X = (it.x || 0) * T, Y = (it.y || 0) * T, Z = zOf(it);
    (mdl.parts || []).forEach(function (p) {
      var b = it.flip ? { x: X + p[1], y: Y + p[0], z: Z + p[2], w: p[4], d: p[3], h: p[5] }
        : { x: X + p[0], y: Y + p[1], z: Z + p[2], w: p[3], d: p[4], h: p[5] };
      b.mat = p[6]; b.fx = p[7]; out.push(b);
    });
    return out;
  }
  function footprint(it, mdl) {
    if (mdl.wall) {
      var span = mdl.wall, top = 0;
      (mdl.parts || []).forEach(function (p) { top = Math.max(top, p[2] + p[5]); });
      if (!mdl.parts) top = 12;
      return it.wall === 'l' ? { x: 0, y: it.u || 0, z: it.v || 0, w: 2, d: span, h: top }
        : { x: it.u || 0, y: 0, z: it.v || 0, w: span, d: 2, h: top };
    }
    var s = mdl.size || [1, 1], w = it.flip ? s[1] : s[0], d = it.flip ? s[0] : s[1], h = 1;
    (mdl.parts || []).forEach(function (p) { h = Math.max(h, p[2] + p[5]); });
    if (mdl.img) h = Math.max(4, Math.round(mdl.img.h || 16));
    return { x: (it.x || 0) * T, y: (it.y || 0) * T, z: zOf(it), w: w * T, d: d * T, h: mdl.flat ? 0.5 : h };
  }
  /** 층: 0 = 바닥에 까는 것, 1 = 바닥에 놓는 가구, 2 = 가구 위에 올리는 소품 */
  function levelOf(it, m) {
    if (!m || m.wall) return 1;
    if (it.lv != null) return it.lv;
    if ((it.lift || 0) > 0) return 1; // 예전 데이터 (높이만 있던 것)
    return m.kind === 'floor' ? 0 : m.kind === 'small' ? 2 : 1;
  }
  function zOf(it) { return it._z != null ? it._z : (it.lift || 0); }
  function setZ(it, z) { Object.defineProperty(it, '_z', { value: z, writable: true, configurable: true, enumerable: false }); }
  /** 모든 가구의 실제 높이 계산: 층 2 는 아래에 겹친 층 1 가구의 윗면에 올라감 (+ 미세 높이) */
  function layout(items, assets) {
    var info = items.map(function (it) { var m = modelOf(it.m, assets); return { it: it, m: m, lv: levelOf(it, m) }; });
    info.forEach(function (o) { if (o.m && !o.m.wall) setZ(o.it, o.lv === 0 ? 0 : (o.it.lift || 0)); });
    info.forEach(function (o) {
      if (!o.m || o.m.wall || o.lv !== 2) return;
      var a = footprint(o.it, o.m), top = 0;
      info.forEach(function (p) {
        if (p === o || !p.m || p.m.wall || p.lv !== 1) return;
        var b = footprint(p.it, p.m);
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d) top = Math.max(top, b.z + b.h);
      });
      setZ(o.it, top + (o.it.lift || 0));
    });
    return info;
  }

  /* ======================================================================
     렌더러
     ====================================================================== */
  function Room(canvas, data, opt) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opt = opt || {};
    this.hover = -1; this.sel = -1; this.ghost = null; this.t = 0; this.lift = {};
    this.imgs = {};
    this.set(data);
  }
  Room.prototype.set = function (data) {
    this.data = data;
    this.room = data.room;
    var W = this.room.w, D = this.room.d;
    this.ox = D * T * 2 + PAD + 4;
    this.oy = WH * 2 + PAD + 4;
    this.W = (W + D) * T * 2 + PAD * 2 + 8;
    this.H = (W + D) * T + WH * 2 + PAD * 2 + 12;
    this.cv.width = this.W; this.cv.height = this.H;
    this.img = this.ctx.createImageData(this.W, this.H);
    this.px = new Uint32Array(this.img.data.buffer);
    this.id = new Int16Array(this.W * this.H);
    this.loadImages();
  };
  Room.prototype.loadImages = function () {
    var self = this;
    (this.data.assets || []).forEach(function (a) {
      if (self.imgs[a.id]) return;
      var im = new Image();
      self.imgs[a.id] = { ready: false };
      im.onload = function () {
        var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        var g = c.getContext('2d'); g.drawImage(im, 0, 0);
        self.imgs[a.id] = { ready: true, w: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data };
        a.h = Math.round(im.height / 2);
        self.render();
      };
      im.src = a.src;
    });
  };
  Room.prototype.P = function (x, y, z) { return [this.ox + (x - y) * 2, this.oy + (x + y) - z * 2]; };
  /** 화면 픽셀 → 바닥 단위 좌표 (높이 z 에서) */
  Room.prototype.unproject = function (px, py, z) {
    var a = (px - this.ox) / 2, b = (py - this.oy) + 2 * (z || 0);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };

  Room.prototype.isNight = function () {
    var t = this.room.time;
    if (t === 'night') return true;
    if (t === 'day') return false;
    var h = new Date().getHours();
    return h >= 19 || h < 6;
  };

  // 볼록 다각형 채우기 (픽셀 중심 판정)
  Room.prototype.poly = function (pts, rgb, id, alpha) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, i;
    for (i = 0; i < pts.length; i++) { x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]); y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.W - 1, Math.ceil(x1)); y1 = Math.min(this.H - 1, Math.ceil(y1));
    var n = pts.length, col = (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0];
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        var cx = x + .5, cy = y + .5, pos = 0, neg = 0;
        for (i = 0; i < n; i++) {
          var a = pts[i], b = pts[(i + 1) % n];
          var cr = (b[0] - a[0]) * (cy - a[1]) - (b[1] - a[1]) * (cx - a[0]);
          if (cr > 0) pos++; else if (cr < 0) neg++;
        }
        if (pos && neg) continue;
        var k = y * this.W + x;
        if (alpha != null) {
          var o = this.px[k];
          var r0 = o & 255, g0 = o >> 8 & 255, b0 = o >> 16 & 255;
          this.px[k] = (255 << 24) | ((b0 + (rgb[2] - b0) * alpha) << 16) | ((g0 + (rgb[1] - g0) * alpha) << 8) | (r0 + (rgb[0] - r0) * alpha);
        } else { this.px[k] = col; this.id[k] = id; }
      }
    }
  };
  Room.prototype.box = function (b, rgb, id, dy) {
    var P = this.P.bind(this), x = b.x, y = b.y, z = b.z, w = b.w, d = b.d, h = b.h;
    var sh = function (p) { return [p[0], p[1] + (dy || 0)]; };
    if (h > 0) {
      this.poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), mul(rgb, .86), id);
      this.poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)].map(sh), mul(rgb, .72), id);
    }
    this.poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), rgb, id);
  };

  Room.prototype.render = function () {
    var R = this.room, W = R.w * T, D = R.d * T, self = this;
    var tk = this.opt.tokens ? this.opt.tokens() : {};
    var pal = palette(R.palette, tk), night = this.isNight();
    var dark = function (c) { return night ? mix(mul(c, .58), [40, 48, 90], .18) : c; };
    this.px.fill(0); this.id.fill(0);

    // 바닥 판 · 벽 (썸네일용 bare 모드에서는 생략)
    if (!this.opt.bare) {
    this.box({ x: -3, y: -3, z: -3, w: W + 3, d: D + 3, h: 3 }, dark(mul(pal.trim, 1.05)), 0);
    this.box({ x: -3, y: -3, z: 0, w: 3, d: D, h: WH }, dark(pal.wallL), 0);
    this.box({ x: 0, y: -3, z: 0, w: W, d: 3, h: WH }, dark(pal.wallR), 0);
    for (var gx = 0; gx < R.w; gx++) for (var gy = 0; gy < R.d; gy++) {
      var c = pal.floorA;
      if (R.floor === 'checker') c = (gx + gy) % 2 ? pal.floorA : pal.floorB;
      else if (R.floor === 'plank') c = (gy % 2 ? (gx % 3 === 1) : (gx % 3 === 2)) ? pal.floorB : pal.floorA;
      else if (R.floor === 'tile') c = (gx + gy) % 2 ? pal.floorA : mix(pal.floorA, pal.floorB, .5);
      var P = this.P.bind(this);
      this.poly([P(gx * T, gy * T, 0), P(gx * T + T, gy * T, 0), P(gx * T + T, gy * T + T, 0), P(gx * T, gy * T + T, 0)], dark(c), 0);
      if (R.floor === 'plank' || R.floor === 'tile') {
        this.poly([P(gx * T, gy * T + T - .5, 0), P(gx * T + T, gy * T + T - .5, 0), P(gx * T + T, gy * T + T, 0), P(gx * T, gy * T + T, 0)], dark(mul(c, .9)), 0);
      }
    }
    // 걸레받이
    this.box({ x: 0, y: 0, z: 0, w: 1, d: D, h: 2 }, dark(pal.trim), 0);
    this.box({ x: 0, y: 0, z: 0, w: W, d: 1, h: 2 }, dark(pal.trim), 0);
    if (this.opt.edit) this.gridLines(pal);
    }

    // 가구: 층을 계산한 뒤, 바닥재(층 0)를 먼저 깔고 나머지를 뒤→앞 순서로
    var items = this.room.items, list = [], floorList = [];
    var all = this.ghost ? items.concat([this.ghost]) : items;
    layout(all, this.data.assets).forEach(function (o, i) {
      if (!o.m) return;
      var fp = footprint(o.it, o.m);
      fp.i = o.it === self.ghost ? -2 : i; fp.layer = o.it === self.ghost ? 9 : (o.it.layer || 0); fp.it = o.it; fp.m = o.m;
      (o.lv === 0 ? floorList : list).push(fp);
    });
    floorList.sort(function (a, b) { return (a.layer - b.layer) || (a.x + a.y - b.x - b.y); });
    floorList.concat(depthSort(list)).forEach(function (fp) {
      var it = fp.it, m = fp.m, id = fp.i + 1, dy = -(self.lift[fp.i] || 0);
      if (fp.i === -2) id = -1;
      if (m.img) { self.blit(it, m, fp, id, dy); return; }
      var parts = itemBoxes(it, m);
      parts = depthSort(parts);
      parts.forEach(function (b) {
        var key = b.mat === m.tint && it.tint ? null : b.mat;
        var c = key ? (pal[key] || pal.point) : hex(it.tint);
        if (b.fx === 'blink' && Math.floor(self.t / 4) % 3 === 2) c = mix(c, [255, 255, 255], .35);
        var bb = b;
        if (b.fx === 'sway') { var s = Math.round(Math.sin(self.t / 3 + b.z) * .6); bb = { x: b.x + (it.flip ? 0 : s), y: b.y + (it.flip ? s : 0), z: b.z, w: b.w, d: b.d, h: b.h }; }
        if (!GLOW[b.mat]) c = dark(c);
        else if (night) c = mix(c, [255, 250, 220], .25);
        if (b.mat === 'glass' && night) c = [44, 56, 104];
        self.box(bb, c, id, dy);
      });
    });

    this.outline(pal);
    this.effects(list, pal, night);
    this.ctx.putImageData(this.img, 0, 0);
  };

  /** 업로드 그림 붙이기: 그림 아래 가운데 = 가구 칸의 맨 앞 모서리 */
  Room.prototype.blit = function (it, m, fp, id, dy) {
    var im = this.imgs[m.img.id];
    if (!im || !im.ready) return;
    var p = m.wall
      ? (it.wall === 'l' ? this.P(0, fp.y + fp.d / 2, fp.z) : this.P(fp.x + fp.w / 2, 0, fp.z))
      : this.P(fp.x + fp.w, fp.y + fp.d, fp.z);
    var x0 = Math.round(p[0] - im.w / 2 + (m.img.ox || 0)), y0 = Math.round(p[1] - im.h + (m.img.oy || 0) + (dy || 0));
    var flip = it.flip;
    for (var y = 0; y < im.h; y++) for (var x = 0; x < im.w; x++) {
      var sx = flip ? im.w - 1 - x : x, o = (y * im.w + sx) * 4;
      if (im.d[o + 3] < 128) continue;
      var X = x0 + x, Y = y0 + y;
      if (X < 0 || Y < 0 || X >= this.W || Y >= this.H) continue;
      var k = Y * this.W + X;
      this.px[k] = (255 << 24) | (im.d[o + 2] << 16) | (im.d[o + 1] << 8) | im.d[o];
      this.id[k] = id;
    }
  };

  Room.prototype.gridLines = function (pal) {
    var R = this.room, P = this.P.bind(this), c = pal.outline;
    for (var i = 0; i <= R.w; i++) this.line(P(i * T, 0, 0), P(i * T, R.d * T, 0), c, .18);
    for (i = 0; i <= R.d; i++) this.line(P(0, i * T, 0), P(R.w * T, i * T, 0), c, .18);
  };
  Room.prototype.line = function (a, b, rgb, alpha) {
    var n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) | 0;
    for (var i = 0; i <= n; i++) {
      var x = Math.round(a[0] + (b[0] - a[0]) * i / n), y = Math.round(a[1] + (b[1] - a[1]) * i / n);
      if (x < 0 || y < 0 || x >= this.W || y >= this.H) continue;
      var k = y * this.W + x, o = this.px[k];
      var r0 = o & 255, g0 = o >> 8 & 255, b0 = o >> 16 & 255;
      this.px[k] = (255 << 24) | ((b0 + (rgb[2] - b0) * alpha) << 16) | ((g0 + (rgb[1] - g0) * alpha) << 8) | (r0 + (rgb[0] - r0) * alpha);
    }
  };

  /** 가구 테두리: 뒤에 있는 것과 맞닿은 가장자리 픽셀을 진하게. 선택·hover 는 포인트 색 */
  Room.prototype.outline = function (pal) {
    var W = this.W, H = this.H, id = this.id, px = this.px, mark = [];
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var k = y * W + x, v = id[k];
      if (v === 0) continue;
      var edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      if (!edge) {
        var a = id[k - 1], b = id[k + 1], c = id[k - W], d = id[k + W];
        edge = (a !== v && (a < v || a === 0)) || (b !== v && (b < v || b === 0)) || (c !== v && (c < v || c === 0)) || (d !== v && (d < v || d === 0));
        if (v === -1) edge = a !== -1 || b !== -1 || c !== -1 || d !== -1;
      }
      if (edge) mark.push(k);
    }
    var hl = this.sel + 1, hv = this.hover + 1;
    var pt = pal.point, ol = pal.outline;
    for (var i = 0; i < mark.length; i++) {
      var k2 = mark[i], v2 = id[k2], o = px[k2];
      var rgb;
      if (v2 === -1) rgb = pt;
      else if (v2 === hl || v2 === hv) rgb = pt;
      else rgb = mix([o & 255, o >> 8 & 255, o >> 16 & 255], ol, .55);
      px[k2] = (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0];
    }
  };

  /** 아이들 효과: 김, zzz, 밤의 불빛 */
  Room.prototype.effects = function (list, pal, night) {
    var self = this, t = this.t;
    list.forEach(function (fp) {
      var m = fp.m;
      if (!m || m.img || fp.i < 0) return;
      var top = self.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      if (m.fx === 'steam') {
        var sp = m.steam || [3, 3, 9], mug = self.P(fp.x + (fp.it.flip ? sp[1] : sp[0]), fp.y + (fp.it.flip ? sp[0] : sp[1]), fp.z + sp[2]);
        for (var s = 0; s < 3; s++) {
          var ph = (t + s * 4) % 12;
          self.dot(mug[0] + Math.round(Math.sin((t + s * 5) / 2)), mug[1] - ph, [255, 255, 255], 1 - ph / 12);
        }
      }
      if (m.fx === 'zzz' && night) {
        for (var z = 0; z < 2; z++) {
          var p2 = (t + z * 8) % 16;
          self.glyphZ(top[0] + 4 + z * 3, top[1] - 6 - p2, pal.outline, 1 - p2 / 16);
        }
      }
      (m.parts || []).forEach(function (p) {
        if (p[7] !== 'glow' || !night) return;
        var b = itemBoxes(fp.it, m).filter(function (x) { return x.fx === 'glow'; })[0];
        if (!b) return;
        var c = self.P(b.x + b.w / 2, b.y + b.d / 2, 0);
        for (var yy = -14; yy <= 14; yy++) for (var xx = -28; xx <= 28; xx++) {
          var r = Math.sqrt(xx * xx / 4 + yy * yy);
          if (r > 14 || (xx + yy + t) % 2) continue;
          self.dot(c[0] + xx, c[1] + yy, pal.light, .22 * (1 - r / 14));
        }
      });
    });
  };
  Room.prototype.dot = function (x, y, rgb, a) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H || a <= 0) return;
    var k = y * this.W + x, o = this.px[k];
    var r0 = o & 255, g0 = o >> 8 & 255, b0 = o >> 16 & 255, a0 = o >>> 24;
    if (!a0) { r0 = rgb[0]; g0 = rgb[1]; b0 = rgb[2]; }
    this.px[k] = (255 << 24) | ((b0 + (rgb[2] - b0) * a) << 16) | ((g0 + (rgb[1] - g0) * a) << 8) | (r0 + (rgb[0] - r0) * a);
  };
  Room.prototype.glyphZ = function (x, y, rgb, a) {
    var g = ['111', '001', '010', '100', '111'];
    for (var j = 0; j < 5; j++) for (var i = 0; i < 3; i++) if (g[j][i] === '1') this.dot(x + i, y + j, rgb, a);
  };

  /** 화면 좌표 → 캔버스 픽셀 */
  Room.prototype.toPx = function (e) {
    var r = this.cv.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / r.width * this.W), Math.floor((e.clientY - r.top) / r.height * this.H)];
  };
  Room.prototype.hit = function (e) {
    var p = this.toPx(e);
    if (p[0] < 0 || p[1] < 0 || p[0] >= this.W || p[1] >= this.H) return -1;
    return this.id[p[1] * this.W + p[0]] - 1;
  };
  /** 가구를 살짝 들어 올렸다 내림 (hover 반응) */
  Room.prototype.bump = function (i) {
    var self = this, motion = this.data.motion || 'smooth';
    if (motion === 'none' || motion === 'simple') return;
    var seq = motion === 'bounce' ? [2, 4, 5, 4, 2, 1, 2, 1] : motion === 'retro' ? [2, 2, 2] : [1, 2, 2, 2];
    var n = 0;
    clearInterval(this['b' + i]);
    this['b' + i] = setInterval(function () {
      if (self.hover !== i && n >= seq.length) { self.lift[i] = 0; clearInterval(self['b' + i]); self.render(); return; }
      self.lift[i] = seq[Math.min(n, seq.length - 1)];
      if (self.hover !== i) self.lift[i] = 0;
      n++; self.render();
    }, motion === 'retro' ? 90 : 45);
  };
  Room.prototype.animate = function () {
    var self = this, motion = this.data.motion || 'smooth';
    if (motion === 'none' || this.timer) return;
    this.timer = setInterval(function () { self.t++; self.render(); }, motion === 'retro' ? 260 : 160);
  };

  /** 가구 하나만 그린 작은 그림 (편집기 목록용). 빈 여백은 잘라냄 */
  function thumb(id, assets, tokens, palKind) {
    var m = modelOf(id, assets);
    if (!m) return null;
    var it = m.wall ? { m: id, wall: 'r', u: 0, v: 0 } : { m: id, x: 0, y: 0 };
    var cv = document.createElement('canvas');
    var r = new Room(cv, { room: { w: 4, d: 4, palette: palKind || 'natural', floor: 'plain', time: 'day', items: [it] }, assets: assets, motion: 'none' },
      { bare: true, tokens: function () { return tokens || {}; } });
    r.render();
    var x0 = r.W, y0 = r.H, x1 = -1, y1 = -1;
    for (var y = 0; y < r.H; y++) for (var x = 0; x < r.W; x++) if (r.id[y * r.W + x] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return cv;
    var out = document.createElement('canvas');
    out.width = x1 - x0 + 3; out.height = y1 - y0 + 3;
    out.getContext('2d').drawImage(cv, x0 - 1, y0 - 1, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  window.OrRoom = { Room: Room, modelOf: modelOf, footprint: footprint, levelOf: levelOf, layout: layout, thumb: thumb, T: T, WH: WH };

  /* ======================================================================
     방문자 화면: 가구 = 메뉴. 누르면 방 위를 덮는 팝업으로 게시판
     ====================================================================== */
  function tokensOf(el) {
    var cs = getComputedStyle(el), o = {};
    ['base', 'base-sub', 'text', 'text-sub', 'point', 'point-sub'].forEach(function (k) { o[k] = cs.getPropertyValue('--' + k).trim(); });
    return o;
  }
  function internal(href) {
    try { var u = new URL(href, location.href); return u.origin === location.origin ? u : null; } catch (e) { return null; }
  }

  function mount(sec) {
    var data;
    try { data = JSON.parse(sec.dataset.room); } catch (e) { return; }
    var cv = sec.querySelector('.room-cv'), tip = sec.querySelector('.room-tip');
    var pop = sec.querySelector('.room-pop'), body = sec.querySelector('.room-pop-body'), ptitle = sec.querySelector('.room-pop-t');
    var room = new Room(cv, data, { tokens: function () { return tokensOf(sec); } });
    room.render();
    room.animate();
    var items = data.room.items, lastFocus = null;

    function label(i) { var it = items[i]; var m = modelOf(it.m, data.assets); return it.label || (m && m.name) || ''; }

    function open(href, title) {
      var u = internal(href);
      if (!u) { window.open(href, '_blank', 'noopener'); return; }
      u.searchParams.set('frag', '1');
      lastFocus = document.activeElement;
      pop.hidden = false;
      sec.classList.add('popped');
      ptitle.textContent = title || '';
      body.innerHTML = '<p class="room-pop-load lbl">LOADING<span class="blink">_</span></p>';
      pop.querySelector('.room-pop-x').focus();
      fetch(u.href, { credentials: 'same-origin' }).then(function (r) {
        var t = r.headers.get('X-Page-Title');
        if (t && !title) ptitle.textContent = decodeURIComponent(t);
        return r.text();
      }).then(function (html) {
        body.innerHTML = html;
        body.scrollTop = 0;
        body.querySelectorAll('.reveal').forEach(function (x) { x.classList.add('in'); });
      }).catch(function () { body.innerHTML = '<p class="flash">불러오지 못했습니다.</p>'; });
    }
    function close() {
      pop.hidden = true;
      sec.classList.remove('popped');
      body.innerHTML = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    // 팝업 안의 링크는 팝업 안에서 이동 (글 읽기 등)
    body.addEventListener('click', function (e) {
      var a = e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download') || e.ctrlKey || e.metaKey) return;
      var u = internal(a.href);
      if (!u || /[?&]r=(admin|logout)\b/.test(u.search)) return;
      e.preventDefault();
      open(u.href, '');
    });
    pop.querySelector('.room-pop-x').addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) close(); });

    cv.addEventListener('pointermove', function (e) {
      var i = room.hit(e);
      if (i >= 0 && !items[i].link) i = -1;
      if (i !== room.hover) {
        room.hover = i;
        if (i >= 0) room.bump(i); else room.render();
      }
      cv.style.cursor = i >= 0 ? 'pointer' : '';
      if (i >= 0) {
        var r = sec.querySelector('.room-stage').getBoundingClientRect();
        tip.hidden = false;
        tip.textContent = label(i);
        tip.style.left = (e.clientX - r.left) + 'px';
        tip.style.top = (e.clientY - r.top) + 'px';
      } else tip.hidden = true;
    });
    cv.addEventListener('pointerleave', function () { room.hover = -1; tip.hidden = true; room.render(); });
    cv.addEventListener('click', function (e) {
      var i = room.hit(e);
      if (i >= 0 && items[i].link) open(items[i].link, label(i));
    });
    sec.querySelectorAll('.room-link').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        open(a.getAttribute('href'), a.textContent.trim());
      });
      a.addEventListener('pointerenter', function () { var i = +a.dataset.item; room.hover = i; room.bump(i); });
      a.addEventListener('pointerleave', function () { room.hover = -1; room.render(); });
    });
  }

  document.querySelectorAll('section.room[data-room]').forEach(mount);
})();
