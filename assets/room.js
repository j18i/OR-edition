/* 원룸 — 쿼터뷰 픽셀아트 공간 렌더러 + 방문자 화면(가구 = 메뉴, 팝업) + 편집기용 API
   - 공간: 가로·세로 칸, 칸마다 바닥 재질·높이, 벽은 타일 모양을 따라 자동으로 섬
   - 그리기: 작은 캔버스에 픽셀을 직접 찍음 (안티앨리어싱 없음). 면마다 픽셀 질감 + 1px 외곽선 + 윗면 테두리 하이라이트
   - 크기: 원본 칸(32/64px) 으로 그리고, 화면 칸(32/64/128px) 에 맞춰 '정수 배율' 로만 확대 → 픽셀이 깨지지 않음 */
(function () {
  'use strict';
  var T = 8;          // 한 칸 = 8 단위
  var LV = 4;         // 바닥 높이 한 단계 = 4 단위

  /* ---------- 색 ---------- */
  function hex(s) {
    var m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(s || '').trim());
    if (!m) return [128, 128, 128];
    var n = parseInt(m[1], 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function mul(c, k) { return [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t | 0, a[1] + (b[1] - a[1]) * t | 0, a[2] + (b[2] - a[2]) * t | 0]; }
  function hash(x, y) { var h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  /* 가구 재질 + 바닥 재질(f_*) + 벽 */
  var NATURAL = {
    wood: '#C08A5A', woodD: '#7E5235', straw: '#D3BE82', fabric: '#D9805F', fabric2: '#F1E2C3', metal: '#5C636E', leaf: '#5E9A5B',
    pot: '#B5673F', glass: '#A7D8E6', light: '#FFE3A0', paper: '#FFF9EC', white: '#EEE9DF', black: '#2E2B30', screen: '#7AD2C2',
    stone: '#9C978E', wallL: '#E6DAC6', wallR: '#EFE5D3', trim: '#7E5235', outline: '#3A2A22',
    f_p: '#D2A878', f_d: '#8F6243', f_t: '#E7E2D8', f_k: '#D9CFBF', f_s: '#A39E94', f_c: '#B9655A', f_g: '#79A85A', f_w: '#5AA3C9', f_n: '#D8CDB8'
  };
  var TOKEN = {
    wood: 'text-sub', woodD: 'text', straw: 'base-sub', fabric: 'point', fabric2: 'point-sub', metal: 'text', leaf: 'point', pot: 'text-sub',
    glass: 'base-sub', light: 'point-sub', paper: 'base', white: 'base', black: 'text', screen: 'point', stone: 'text-sub',
    wallL: 'base-sub', wallR: 'base', trim: 'text', outline: 'text',
    f_p: 'base', f_d: 'text-sub', f_t: 'base', f_k: 'base-sub', f_s: 'text-sub', f_c: 'point', f_g: 'point', f_w: 'point-sub', f_n: 'base'
  };
  var FLOORS = { p: '마루', d: '짙은 마루', t: '타일', k: '체크', s: '돌', c: '카펫', g: '잔디', w: '물', n: '단색' };
  function palette(kind, tk) {
    var p = {};
    if (kind === 'token') Object.keys(TOKEN).forEach(function (k) { p[k] = hex(tk[TOKEN[k]]); });
    else Object.keys(NATURAL).forEach(function (k) { p[k] = hex(NATURAL[k]); });
    p.point = hex(tk.point); p.sub = hex(tk['point-sub']);
    return p;
  }
  var GLOW = { light: 1, screen: 1 };

  /* ---------- 공간 데이터 ---------- */
  /** tiles: 줄마다 "재질글자+높이숫자" 2글자씩. ".." = 빈 칸 */
  function tileAt(room, x, y) {
    if (x < 0 || y < 0 || x >= room.w || y >= room.d) return null;
    var row = (room.tiles || [])[y] || '', s = row.substr(x * 2, 2);
    if (!s || s[0] === '.') return null;
    return { m: s[0], h: parseInt(s[1], 10) || 0 };
  }
  function setTile(room, x, y, t) {
    var rows = room.tiles;
    while (rows.length < room.d) rows.push('');
    var row = rows[y];
    while (row.length < room.w * 2) row += '..';
    rows[y] = row.substr(0, x * 2) + (t ? t.m + Math.max(0, Math.min(6, t.h)) : '..') + row.substr(x * 2 + 2);
  }
  function fullTiles(room, m) {
    var rows = [];
    for (var y = 0; y < room.d; y++) { var r = ''; for (var x = 0; x < room.w; x++) r += (m || 'p') + '0'; rows.push(r); }
    return rows;
  }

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
    if (out.length < n) return list.slice().sort(function (a, b) { return (a.x + a.y + a.z + a.w / 2 + a.d / 2) - (b.x + b.y + b.z + b.w / 2 + b.d / 2); });
    return out;
  }

  /* ---------- 모델 ---------- */
  function modelOf(id, assets) {
    if (/^u:/.test(id)) {
      var a = (assets || []).filter(function (x) { return x.id === id; })[0];
      return a ? { name: a.name, img: a, size: [a.w, a.d], wall: a.wall ? a.w * T : 0, cat: 'mine' } : null;
    }
    return (window.ROOM_MODELS || {})[id] || null;
  }
  function wallTop(mdl) { var t = 12; (mdl.parts || []).forEach(function (p) { t = Math.max(t, p[2] + p[5]); }); return t; }
  function levelOf(it, m) {
    if (!m || m.wall) return 1;
    if (it.lv != null) return it.lv;
    return m.kind === 'floor' ? 0 : m.kind === 'small' ? 2 : 1;
  }
  function zOf(it) { return it._z != null ? it._z : (it.lift || 0); }
  function setZ(it, z) { Object.defineProperty(it, '_z', { value: z, writable: true, configurable: true, enumerable: false }); }
  /** 벽 가구의 벽 바닥 높이 */
  function wallBase(room, it) {
    var c = Math.floor((it.u || 0) / T), p = it.p || 0;
    var t = it.wall === 'l' ? tileAt(room, p, c) : tileAt(room, c, p);
    return t ? t.h * LV : 0;
  }
  function itemBoxes(it, mdl, room) {
    var out = [];
    if (mdl.wall) {
      var U = it.u || 0, V = (it.v || 0) + (room ? wallBase(room, it) : 0), P0 = (it.p || 0) * T;
      (mdl.parts || []).forEach(function (p) {
        var b = it.wall === 'l'
          ? { x: P0 + p[1], y: U + p[0], z: V + p[2], w: p[4], d: p[3], h: p[5] }
          : { x: U + p[0], y: P0 + p[1], z: V + p[2], w: p[3], d: p[4], h: p[5] };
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
  function footprint(it, mdl, room) {
    if (mdl.wall) {
      var span = mdl.wall, top = wallTop(mdl), P0 = (it.p || 0) * T, V = (it.v || 0) + (room ? wallBase(room, it) : 0);
      return it.wall === 'l' ? { x: P0, y: it.u || 0, z: V, w: 2, d: span, h: top } : { x: it.u || 0, y: P0, z: V, w: span, d: 2, h: top };
    }
    var s = mdl.size || [1, 1], w = it.flip ? s[1] : s[0], d = it.flip ? s[0] : s[1], h = 1;
    (mdl.parts || []).forEach(function (p) { h = Math.max(h, p[2] + p[5]); });
    if (mdl.img) h = Math.max(4, Math.round(mdl.img.h || 16));
    return { x: (it.x || 0) * T, y: (it.y || 0) * T, z: zOf(it), w: w * T, d: d * T, h: mdl.kind === 'floor' ? 1 : h };
  }
  /** 바닥 높이 (발밑 칸 중 가장 높은 곳) */
  function groundOf(room, it, m) {
    var s = m.size || [1, 1], w = it.flip ? s[1] : s[0], d = it.flip ? s[0] : s[1], g = 0;
    for (var y = it.y || 0; y < (it.y || 0) + d; y++) for (var x = it.x || 0; x < (it.x || 0) + w; x++) {
      var t = tileAt(room, x, y); if (t) g = Math.max(g, t.h * LV);
    }
    return g;
  }
  /** 층에 따라 실제 높이 계산: 0 바닥재 = 바닥 / 1 가구 = 바닥 + 미세 / 2 소품 = 아래 가구 윗면 + 미세 */
  function layout(items, assets, room) {
    var info = items.map(function (it) { var m = modelOf(it.m, assets); return { it: it, m: m, lv: levelOf(it, m) }; });
    info.forEach(function (o) {
      if (!o.m || o.m.wall) return;
      var g = room ? groundOf(room, o.it, o.m) : 0;
      o.g = g;
      setZ(o.it, o.lv === 0 ? g : g + (o.it.lift || 0));
    });
    info.forEach(function (o) {
      if (!o.m || o.m.wall || o.lv !== 2) return;
      var a = footprint(o.it, o.m), top = o.g || 0;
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
    var R = this.room = data.room;
    if (!R.tiles || !R.tiles.length) R.tiles = fullTiles(R, 'p');
    var k = this.k = (R.base === 64 ? 2 : 1);
    var maxH = 0;
    for (var y = 0; y < R.d; y++) for (var x = 0; x < R.w; x++) { var t = tileAt(R, x, y); if (t) maxH = Math.max(maxH, t.h); }
    var top = (R.wh || 32) + maxH * LV + 8, pad = 6;
    this.ox = (R.d * T * 2 + pad + 6) * k;
    this.oy = (top * 2 + pad) * k;
    this.W = ((R.w + R.d) * T * 2 + pad * 2 + 12) * k;
    this.H = ((R.w + R.d) * T + top * 2 + 6 * 2 + pad * 2) * k;
    this.cv.width = this.W; this.cv.height = this.H;
    this.img = this.ctx.createImageData(this.W, this.H);
    this.px = new Uint32Array(this.img.data.buffer);
    this.id = new Int16Array(this.W * this.H);     // 가구 번호 + 1 (클릭 판정)
    this.pid = new Int32Array(this.W * this.H);    // 상자 번호 (외곽선)
    this.face = new Uint8Array(this.W * this.H);   // 1 윗면 2 왼면 3 오른면
    this.tid = new Int32Array(this.W * this.H);    // 바닥 칸 번호 + 1 (타일 칠하기)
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
        a.h = Math.round(im.height / 2 / self.k);
        self.render();
      };
      im.src = a.src;
    });
  };
  Room.prototype.P = function (x, y, z) { var k = this.k; return [this.ox + (x - y) * 2 * k, this.oy + (x + y) * k - z * 2 * k]; };
  /** 화면 픽셀 → 바닥 단위 좌표 (높이 z 에서) */
  Room.prototype.unproject = function (px, py, z) {
    var k = this.k, a = (px - this.ox) / (2 * k), b = (py - this.oy) / k + 2 * (z || 0);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  Room.prototype.isNight = function () {
    var t = this.room.time;
    if (t === 'night') return true;
    if (t === 'day') return false;
    var h = new Date().getHours();
    return h >= 19 || h < 6;
  };

  /* ---------- 질감: 면 위의 단위 좌표(u, v)로 밝기 배율 ---------- */
  function texture(mat, face, u, v, t, seed) {
    var n = hash(Math.floor(u * 2) + seed * 31, Math.floor(v * 2) + seed * 17);
    switch (mat) {
      case 'wood': case 'woodD': case 'f_p': case 'f_d': {
        // 판자 결: 4단위마다 이음 줄, 줄마다 엇갈린 끝 이음
        var row = Math.floor(v / 4);
        if (((v % 4) + 4) % 4 < 0.5) return 0.82;
        if ((((u + row * 7) % 14) + 14) % 14 < 0.5 && face === 1) return 0.86;
        return 0.97 + n * 0.06;
      }
      case 'f_t': return (((u % 4) + 4) % 4 < 0.5 || ((v % 4) + 4) % 4 < 0.5) ? 0.86 : 1;
      case 'f_k': return (Math.floor(u / 4) + Math.floor(v / 4)) % 2 ? 0.9 : 1.03;
      case 'f_s': case 'stone': {
        var cy = Math.floor(v / 4), cx = Math.floor(u / 4 + (cy % 2) * 0.5);
        var edge = (((u + (cy % 2) * 2) % 4) + 4) % 4 < 0.5 || ((v % 4) + 4) % 4 < 0.5;
        return edge ? 0.74 : 0.9 + hash(cx, cy) * 0.18;
      }
      case 'f_c': case 'fabric': case 'fabric2': return ((Math.floor(u * 2) + Math.floor(v * 2)) % 2) ? 0.97 : 1.02;
      case 'f_g': case 'leaf': return n < 0.12 ? 0.78 : n > 0.9 ? 1.16 : 1;
      case 'f_w': {
        var w = Math.sin(u * 0.9 + t * 0.6) + Math.sin(v * 1.3 - t * 0.4);
        return w > 1.6 ? 1.28 : w < -1.4 ? 0.9 : 1;
      }
      case 'metal': return face === 2 && ((u % 3) + 3) % 3 < 1 ? 1.15 : 1;
      case 'glass': return ((u + v) % 6 + 6) % 6 < 1.2 ? 1.18 : 1;
      case 'straw': return ((v % 2) + 2) % 2 < 0.5 ? 0.92 : 1.02;
      case 'wallL': case 'wallR': return ((u % 4) + 4) % 4 < 0.5 ? 0.95 : (v < 3 ? 0.93 : 1); // 벽지 줄무늬 + 아래 띠
      default: return 1;
    }
  }

  // 볼록 다각형 채우기 (픽셀 중심 판정) + 면마다 질감
  Room.prototype.poly = function (pts, rgb, ids, face, tex) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, i;
    for (i = 0; i < pts.length; i++) { x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]); y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.W - 1, Math.ceil(x1)); y1 = Math.min(this.H - 1, Math.ceil(y1));
    var n = pts.length, k = this.k;
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        var cx = x + .5, cy = y + .5, pos = 0, neg = 0;
        for (i = 0; i < n; i++) {
          var a = pts[i], b = pts[(i + 1) % n];
          var cr = (b[0] - a[0]) * (cy - a[1]) - (b[1] - a[1]) * (cx - a[0]);
          if (cr > 0) pos++; else if (cr < 0) neg++;
        }
        if (pos && neg) continue;
        var c = rgb;
        if (tex) {
          // 면 위 단위 좌표: 화면 → (x−y), (x+y−2z)
          var A = (cx - this.ox) / (2 * k), B = (cy - this.oy) / k, u, v;
          if (face === 1) { u = (A + B + 2 * tex.z) / 2; v = (B + 2 * tex.z - A) / 2; if (tex.alongY) { var sw = u; u = v; v = sw; } }
          else if (face === 2) { u = A + tex.y; v = (u + tex.y - B) / 2; }
          else { u = tex.x - A; v = (tex.x + u - B) / 2; }
          var s = texture(tex.mat, face, u, v, this.t, tex.seed || 0);
          if (s !== 1) c = mul(rgb, s);
        }
        var kk = y * this.W + x;
        this.px[kk] = (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0];
        this.id[kk] = ids.item; this.pid[kk] = ids.part; this.face[kk] = face; this.tid[kk] = ids.tile || 0;
      }
    }
  };
  Room.prototype.box = function (b, rgb, ids, dy, mat, seed) {
    var P = this.P.bind(this), x = b.x, y = b.y, z = b.z, w = b.w, d = b.d, h = b.h, k = this.k;
    var sh = function (p) { return [p[0], p[1] + (dy || 0) * k]; };
    if (h > 0) {
      this.poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), mul(rgb, .82), ids, 2, mat && { mat: mat, y: y + d, seed: seed });
      this.poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)].map(sh), mul(rgb, .66), ids, 3, mat && { mat: mat, x: x + w, seed: seed });
    }
    this.poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), rgb, ids, 1, mat && { mat: mat, z: z + h, alongY: d > w, seed: seed });
  };

  Room.prototype.render = function () {
    var R = this.room, self = this;
    var tk = this.opt.tokens ? this.opt.tokens() : {};
    var pal = palette(R.palette, tk), night = this.isNight();
    var dark = function (c) { return night ? mix(mul(c, .56), [36, 44, 88], .2) : c; };
    this.px.fill(0); this.id.fill(0); this.pid.fill(0); this.face.fill(0); this.tid.fill(0);
    var pidN = 1, WHt = R.wh || 32, walls = R.walls || 'both';

    // 그릴 것 목록: [깊이 키, 순서, 그리기 함수]
    var queue = [];
    if (!this.opt.bare) {
      for (var y = 0; y < R.d; y++) for (var x = 0; x < R.w; x++) {
        var t = tileAt(R, x, y);
        if (!t) continue;
        (function (x, y, t) {
          var H = t.h * LV, key = (x + y) * 10;
          // 벽: 뒤쪽(왼쪽 x-1, 오른쪽 y-1)에 칸이 없으면 세움
          if ((walls === 'both' || walls === 'left') && !tileAt(R, x - 1, y)) {
            queue.push([key - 3, 0, function () {
              self.box({ x: x * T - 2, y: y * T, z: H, w: 2, d: T, h: WHt }, dark(pal.wallL), { item: 0, part: 900001 }, 0, 'wallL', 3);
              self.box({ x: x * T, y: y * T, z: H, w: 1, d: T, h: 2 }, dark(pal.trim), { item: 0, part: 900003 }, 0, 'wood', 4);
            }]);
          }
          if ((walls === 'both' || walls === 'right') && !tileAt(R, x, y - 1)) {
            queue.push([key - 2, 0, function () {
              self.box({ x: x * T, y: y * T - 2, z: H, w: T, d: 2, h: WHt }, dark(pal.wallR), { item: 0, part: 900002 }, 0, 'wallR', 5);
              self.box({ x: x * T, y: y * T, z: H, w: T, d: 1, h: 2 }, dark(pal.trim), { item: 0, part: 900003 }, 0, 'wood', 6);
            }]);
          }
          queue.push([key, 0, function () {
            // 바닥 칸: 받침(옆면)까지 상자로. 같은 높이 칸끼리는 외곽선이 생기지 않게 같은 번호
            self.box({ x: x * T, y: y * T, z: -3, w: T, d: T, h: 3 + H }, dark(pal['f_' + t.m] || pal.f_n), { item: 0, part: 800000 + t.h, tile: y * R.w + x + 1 }, 0, 'f_' + t.m, 7);
          }]);
        })(x, y, t);
      }
    }

    // 가구
    var items = this.room.items, list = [];
    var all = this.ghost ? items.concat([this.ghost]) : items;
    layout(all, this.data.assets, R).forEach(function (o, i) {
      if (!o.m) return;
      var fp = footprint(o.it, o.m, R);
      fp.i = o.it === self.ghost ? -2 : i; fp.layer = o.it === self.ghost ? 9 : (o.it.layer || 0); fp.it = o.it; fp.m = o.m; fp.lv = o.lv;
      list.push(fp);
    });
    var floorItems = list.filter(function (f) { return f.lv === 0 && !f.m.wall; });
    var rest = depthSort(list.filter(function (f) { return !(f.lv === 0 && !f.m.wall); }));
    var last = -Infinity;
    floorItems.forEach(function (fp) { queue.push([(Math.floor((fp.x + fp.w - 1) / T) + Math.floor((fp.y + fp.d - 1) / T)) * 10 + 1, 1 + fp.layer * 0.01, drawItem(fp)]); });
    // 깊이 키: 가구의 맨 앞 칸. 정렬 순서가 뒤집히지 않게 단조 증가
    rest.forEach(function (fp, n) {
      var key = fp.m.wall ? (Math.floor(fp.x / T) + Math.floor(fp.y / T)) * 10 - 1
        : (Math.floor((fp.x + fp.w - 1) / T) + Math.floor((fp.y + fp.d - 1) / T)) * 10 + 5;
      key = Math.max(key, last); last = key;
      queue.push([key, 2 + n * 0.001, drawItem(fp)]);
    });
    function drawItem(fp) {
      return function () {
        var it = fp.it, m = fp.m, id = fp.i + 1, dy = -(self.lift[fp.i] || 0);
        if (fp.i === -2) id = -1;
        if (m.img) { self.blit(it, m, fp, id, dy, pidN++); return; }
        var parts = depthSort(itemBoxes(it, m, R));
        var seed = (fp.i + 3) * 13;
        parts.forEach(function (b) {
          var key = b.mat === m.tint && it.tint ? null : b.mat;
          var c = key ? (pal[key] || pal.point) : hex(it.tint);
          if (b.fx === 'blink' && Math.floor(self.t / 4) % 3 === 2) c = mix(c, [255, 255, 255], .35);
          var bb = b;
          if (b.fx === 'sway') { var s = Math.round(Math.sin(self.t / 3 + b.z) * .6); bb = { x: b.x + (it.flip ? 0 : s), y: b.y + (it.flip ? s : 0), z: b.z, w: b.w, d: b.d, h: b.h }; }
          if (!GLOW[b.mat]) c = dark(c);
          else if (night) c = mix(c, [255, 250, 220], .25);
          if (b.mat === 'glass' && night) c = [44, 56, 104];
          self.box(bb, c, { item: id, part: pidN++ }, dy, b.mat, seed);
        });
      };
    }
    queue.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    queue.forEach(function (q) { q[2](); });

    if (this.opt.edit) this.gridLines();
    this.outline(pal);
    this.effects(list, pal, night);
    this.ctx.putImageData(this.img, 0, 0);
  };

  /** 업로드 그림 붙이기: 그림 아래 가운데 = 가구 칸의 맨 앞 모서리 */
  Room.prototype.blit = function (it, m, fp, id, dy, pid) {
    var im = this.imgs[m.img.id];
    if (!im || !im.ready) return;
    var p = m.wall
      ? (it.wall === 'l' ? this.P(fp.x, fp.y + fp.d / 2, fp.z) : this.P(fp.x + fp.w / 2, fp.y, fp.z))
      : this.P(fp.x + fp.w, fp.y + fp.d, fp.z);
    var x0 = Math.round(p[0] - im.w / 2 + (m.img.ox || 0) * this.k), y0 = Math.round(p[1] - im.h + (m.img.oy || 0) * this.k + (dy || 0) * this.k);
    for (var y = 0; y < im.h; y++) for (var x = 0; x < im.w; x++) {
      var sx = it.flip ? im.w - 1 - x : x, o = (y * im.w + sx) * 4;
      if (im.d[o + 3] < 128) continue;
      var X = x0 + x, Y = y0 + y;
      if (X < 0 || Y < 0 || X >= this.W || Y >= this.H) continue;
      var k = Y * this.W + X;
      this.px[k] = (255 << 24) | (im.d[o + 2] << 16) | (im.d[o + 1] << 8) | im.d[o];
      this.id[k] = id; this.pid[k] = pid; this.face[k] = 9;
    }
  };

  /** 편집기: 바닥 칸 테두리를 옅게 */
  Room.prototype.gridLines = function () {
    var W = this.W, H = this.H, tid = this.tid, px = this.px;
    for (var y = 1; y < H; y++) for (var x = 1; x < W; x++) {
      var k = y * W + x, t = tid[k];
      if (!t || this.id[k] !== 0 || this.face[k] !== 1) continue;
      if (tid[k - 1] !== t || tid[k - W] !== t) {
        var o = px[k];
        px[k] = (255 << 24) | ((((o >> 16) & 255) * .84) << 16) | ((((o >> 8) & 255) * .84) << 8) | ((o & 255) * .84);
      }
    }
  };

  /** 픽셀아트 외곽선
     - 뒤에 있는 것(먼저 그린 상자)과 맞닿은 가장자리 → 진한 외곽선 (다른 가구·배경이면 더 진하게)
     - 윗면 바로 아래가 같은 상자의 옆면 → 밝은 테두리(하이라이트)
     - 선택·hover → 포인트 색 */
  Room.prototype.outline = function (pal) {
    var W = this.W, H = this.H, id = this.id, pid = this.pid, face = this.face, px = this.px;
    var hl = this.sel + 1, hv = this.hover + 1, pt = pal.point, ol = pal.outline;
    var marks = [];
    var tileP = function (p) { return p >= 800000 && p < 900000; };
    for (var y = 1; y < H - 1; y++) for (var x = 1; x < W - 1; x++) {
      var k = y * W + x, p = pid[k];
      if (!p) continue;
      var n4 = [pid[k - 1], pid[k + 1], pid[k - W], pid[k + W]], v = id[k], out = false, strong = false;
      for (var j = 0; j < 4; j++) {
        var q = n4[j];
        if (q === p) continue;
        if (tileP(p)) { if (!q || !tileP(q) || q < p) { out = true; if (!q) strong = true; } }
        else if (q < p || q === 0) { out = true; var nk = j === 0 ? k - 1 : j === 1 ? k + 1 : j === 2 ? k - W : k + W; if (id[nk] !== v) strong = true; }
      }
      if (out) marks.push(k, strong ? 2 : 1);
      else if (face[k] === 1 && face[k + W] > 1 && face[k + W] < 9 && pid[k + W] === p) marks.push(k, 3);
    }
    for (var i = 0; i < marks.length; i += 2) {
      var k2 = marks[i], kd = marks[i + 1], v2 = id[k2], o = px[k2];
      var rgb = [o & 255, o >> 8 & 255, o >> 16 & 255];
      if (v2 === -1 || (v2 && (v2 === hl || v2 === hv) && kd === 2)) rgb = pt;
      else if (kd === 2) rgb = mix(rgb, ol, .8);
      else if (kd === 1) rgb = mix(rgb, ol, .45);
      else rgb = mix(rgb, [255, 255, 255], .24);
      px[k2] = (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0];
    }
  };

  /** 아이들 효과: 김, zzz, 밤의 불빛 */
  Room.prototype.effects = function (list, pal, night) {
    var self = this, t = this.t, k = this.k;
    list.forEach(function (fp) {
      var m = fp.m;
      if (!m || m.img || fp.i < 0) return;
      var top = self.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      if (m.fx === 'steam') {
        var sp = m.steam || [3, 3, 9], mug = self.P(fp.x + (fp.it.flip ? sp[1] : sp[0]), fp.y + (fp.it.flip ? sp[0] : sp[1]), fp.z + sp[2]);
        for (var s = 0; s < 3; s++) {
          var ph = (t + s * 4) % 12;
          for (var q = 0; q < k; q++) self.dot(mug[0] + Math.round(Math.sin((t + s * 5) / 2)) * k + q, mug[1] - ph * k, [255, 255, 255], 1 - ph / 12);
        }
      }
      if (m.fx === 'zzz' && night) {
        for (var z = 0; z < 2; z++) {
          var p2 = (t + z * 8) % 16;
          self.glyphZ(top[0] + (4 + z * 3) * k, top[1] - (6 + p2) * k, pal.outline, 1 - p2 / 16);
        }
      }
      if (!night) return;
      itemBoxes(fp.it, m, self.room).filter(function (x) { return x.fx === 'glow'; }).forEach(function (b) {
        var c = self.P(b.x + b.w / 2, b.y + b.d / 2, fp.z), r0 = 14 * k;
        for (var yy = -r0; yy <= r0; yy++) for (var xx = -r0 * 2; xx <= r0 * 2; xx++) {
          var r = Math.sqrt(xx * xx / 4 + yy * yy);
          if (r > r0 || (xx + yy + t) % 2) continue;
          self.dot(c[0] + xx, c[1] + yy, pal.light, .22 * (1 - r / r0));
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
    var g = ['111', '001', '010', '100', '111'], k = this.k;
    for (var j = 0; j < 5; j++) for (var i = 0; i < 3; i++) if (g[j][i] === '1') for (var q = 0; q < k * k; q++) this.dot(x + i * k + (q % k), y + j * k + Math.floor(q / k), rgb, a);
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
  /** 화면 좌표 → 바닥 칸 {x, y, has}. 보이는 타일 윗면이면 그 칸, 아니면 높이 0 평면에서 */
  Room.prototype.cellAt = function (e) {
    var p = this.toPx(e);
    if (p[0] >= 0 && p[1] >= 0 && p[0] < this.W && p[1] < this.H) {
      var kk = p[1] * this.W + p[0], t = this.tid[kk];
      if (t && this.face[kk] === 1) return { x: (t - 1) % this.room.w, y: Math.floor((t - 1) / this.room.w), has: true };
    }
    var q = this.unproject(p[0], p[1], 0);
    return { x: Math.floor(q.x / T), y: Math.floor(q.y / T), has: false };
  };
  /** 가구를 살짝 들어 올렸다 내림 (hover 반응) */
  Room.prototype.bump = function (i) {
    var self = this, motion = this.data.motion || 'smooth';
    if (motion === 'none' || motion === 'simple') return;
    var seq = motion === 'bounce' ? [2, 4, 5, 4, 3, 3] : motion === 'retro' ? [2, 2, 2] : [1, 2, 2, 2];
    var n = 0;
    clearInterval(this['b' + i]);
    this['b' + i] = setInterval(function () {
      if (self.hover !== i && n >= seq.length) { self.lift[i] = 0; clearInterval(self['b' + i]); self.render(); return; }
      self.lift[i] = self.hover === i ? seq[Math.min(n, seq.length - 1)] : 0;
      n++; self.render();
    }, motion === 'retro' ? 90 : 45);
  };
  Room.prototype.animate = function () {
    var self = this, motion = this.data.motion || 'smooth';
    if (motion === 'none' || this.timer) return;
    this.timer = setInterval(function () { self.t++; self.render(); }, motion === 'retro' ? 260 : 170);
  };
  /** 화면 칸 크기 ÷ 원본 칸 크기 = 정수 배율로만 확대. 자리가 모자라면 맞는 정수 배율, 1배로도 넘치면 가로 스크롤 */
  Room.prototype.fit = function (box) {
    var R = this.room, want = Math.max(1, Math.round((R.cell || 64) / (R.base === 64 ? 64 : 32)));
    var avail = box ? box.clientWidth : Infinity, s = want;
    while (s > 1 && this.W * s > avail) s--;
    this.cv.style.width = this.W * s + 'px';
    this.cv.style.height = this.H * s + 'px';
    this.scale = s;
    return s;
  };

  /** 가구 하나만 그린 작은 그림 (편집기 목록용). 빈 여백은 잘라냄 */
  function thumb(id, assets, tokens, palKind) {
    var m = modelOf(id, assets);
    if (!m) return null;
    var it = m.wall ? { m: id, wall: 'r', u: 0, v: 0 } : { m: id, x: 0, y: 0 };
    var cv = document.createElement('canvas');
    var r = new Room(cv, { room: { w: 4, d: 4, wh: 32, palette: palKind || 'natural', time: 'day', tiles: fullTiles({ w: 4, d: 4 }, 'n'), items: [it] }, assets: assets, motion: 'none' },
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
  /** 바닥 재질 견본 색 (편집기) */
  function floorColor(m, palKind, tokens) { var p = palette(palKind, tokens || {}); var c = p['f_' + m] || p.f_n; return 'rgb(' + c.join(',') + ')'; }

  window.OrRoom = {
    Room: Room, modelOf: modelOf, footprint: footprint, levelOf: levelOf, layout: layout, thumb: thumb,
    tileAt: tileAt, setTile: setTile, fullTiles: fullTiles, FLOORS: FLOORS, floorColor: floorColor, wallTop: wallTop, T: T, LV: LV
  };

  /* ======================================================================
     방문자 화면: 가구 = 메뉴. 누르면 공간 위를 덮는 팝업으로 게시판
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
    var cv = sec.querySelector('.room-cv'), tip = sec.querySelector('.room-tip'), stage = sec.querySelector('.room-stage');
    var view = sec.querySelector('.room-view') || stage;
    var pop = sec.querySelector('.room-pop'), body = sec.querySelector('.room-pop-body'), ptitle = sec.querySelector('.room-pop-t');
    var room = new Room(cv, data, { tokens: function () { return tokensOf(sec); } });
    room.render();
    room.fit(view);
    view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; // 1배로도 넘치면 가운데부터
    window.addEventListener('resize', function () { room.fit(view); });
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
        document.dispatchEvent(new CustomEvent('frag:load', { detail: body }));
      }).catch(function () { body.innerHTML = '<p class="flash">불러오지 못했습니다.</p>'; });
    }
    function close() {
      pop.hidden = true;
      sec.classList.remove('popped');
      body.innerHTML = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    body.addEventListener('click', function (e) {
      var a = e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download') || e.ctrlKey || e.metaKey || a.hasAttribute('data-no-pop')) return;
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
      if (i !== room.hover) { room.hover = i; if (i >= 0) room.bump(i); else room.render(); }
      cv.style.cursor = i >= 0 ? 'pointer' : '';
      if (i >= 0) {
        var r = stage.getBoundingClientRect();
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
