/* 원룸 — 쿼터뷰 픽셀아트 공간 렌더러 + 방문자 화면(가구 = 메뉴, 팝업) + 편집기용 API
   - 공간: 층(최대 3) × 칸. 층마다 바닥 타일(재질·단차 0/1/2), 직접 칠하는 벽(재질 5종), 위층은 바닥판 + 난간
   - 그리기: 작은 캔버스에 픽셀을 직접 찍음 (안티앨리어싱 없음)
     · 파스텔 팔레트, 면 명암은 부드럽게
     · 외곽선은 '자기 색보다 진한 색'(셀아웃), 부품 사이는 옅은 선, 윗면 앞 모서리는 밝은 테두리
     · 위쪽 모서리 픽셀을 깎아 둥글게
     · 같은 재질의 벽·바닥은 이음매 없이 이어짐 (질감은 월드 좌표 기준, 벽 이음 면은 그리지 않음)
   - 크기: 원본 칸(32/64px) 으로 그리고, 화면 칸(32/64/128px) 에 맞춰 '정수 배율' 로만 확대 */
(function () {
  'use strict';
  var T = 8;                  // 한 칸 = 8 단위
  var STEP = [0, 2, 5];       // 단차: 0 / 1(낮음) / 2(높음). -1(납작하게)은 평평보다 1단위 낮음 — 저장은 숫자 9
  function stepZ(h) { return h < 0 ? -1 : STEP[h] || 0; }
  var SLAB = 4;               // 위층 바닥판 두께
  var RAISE = 2;              // 1층 방바닥(마루·타일 등)의 높이
  var GROUND = { g: 1, o: 1, w: 0, f: 1, b: 0, x: 0, h: 0 }; // 땅(잔디·꽃밭·콘크리트)은 방바닥보다 반 단 아래, 물(물·빛나는 물·독·온천)은 땅보다 반 단 더 아래
  var WATERS = 'wbxh';      // 물처럼 출렁이고 물결이 지는 바닥: 물 · 빛나는 물 · 독 · 온천
  var FENCES = 'fjkl';      // 울타리 (벽이 아님 — 뒤가 보이고 벽 가구를 걸지 않음): 나무 · 철제 · 흰 원목 · 정원
  function isFence(m) { return FENCES.indexOf(m) >= 0; }
  var FENCE = 7;              // 울타리 높이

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

  /* 파스텔 내추럴 (참고: 도트 가구 시트의 크림·세이지·버터·하늘·코럴) */
  var NATURAL = {
    wood: '#D2A679', woodD: '#9C7350', straw: '#E3CF8E', fabric: '#E8957A', fabric2: '#F6EBD3', metal: '#A7AFB3', leaf: '#86B46A',
    pot: '#D98B62', glass: '#BFE3EC', light: '#FFE8A3', paper: '#FFFBEF', white: '#F4F0E4', black: '#4C4848', screen: '#8ED6C8',
    stone: '#B9B4AA', trim: '#9C7350', outline: '#4A3B2E',
    wa: '#EFE6D2', wb: '#EADCC0', wc: '#C98B6B', wd: '#C49A6C', we: '#B8B2A6', wf: '#D2A679',
    wg: '#BFE3EC', wh: '#BFE3EC', wi: '#EFE6D2', wj: '#4A5058', wk: '#F3EFE6', wl: '#D8BC8C',
    f_p: '#D9B48A', f_d: '#A27650', f_t: '#ECE7DC', f_k: '#E2D8C6', f_s: '#B3AEA4', f_c: '#D98B7E', f_g: '#8DBE6C', f_w: '#78B9D6', f_n: '#E3D7C1', f_o: '#C4C1BA',
    f_b: '#4FDCCB', f_x: '#2F5E52', f_h: '#AEE0EE', f_f: '#8DBE6C'
  };
  var TOKEN = {
    wood: 'text-sub', woodD: 'text', straw: 'base-sub', fabric: 'point', fabric2: 'point-sub', metal: 'text-sub', leaf: 'point', pot: 'text-sub',
    glass: 'base-sub', light: 'point-sub', paper: 'base', white: 'base', black: 'text', screen: 'point', stone: 'text-sub', trim: 'text', outline: 'text',
    wa: 'base', wb: 'base-sub', wc: 'text-sub', wd: 'text-sub', we: 'base-sub', wf: 'text-sub',
    wg: 'base-sub', wh: 'base-sub', wi: 'base', wj: 'text', wk: 'base', wl: 'text-sub',
    f_p: 'base', f_d: 'text-sub', f_t: 'base', f_k: 'base-sub', f_s: 'text-sub', f_c: 'point', f_g: 'point', f_w: 'point-sub', f_n: 'base', f_o: 'base-sub',
    f_b: 'point-sub', f_x: 'text', f_h: 'base-sub', f_f: 'point'
  };
  var FLOORS = { p: '마루', d: '짙은 마루', t: '타일', k: '체크', s: '돌', c: '카펫', g: '잔디', f: '꽃밭', w: '물', b: '빛나는 물', x: '독', h: '온천', o: '콘크리트', n: '단색' };
  var WALLS = { a: '단색', b: '줄무늬 벽지', c: '벽돌', d: '나무 판넬', e: '돌', i: '반 벽', g: '유리 벽', h: '블라인드 유리 벽', f: '나무 울타리', j: '철제 울타리', k: '흰 원목 울타리', l: '정원 울타리' };
  function palette(kind, tk) {
    var p = {};
    if (kind === 'token') Object.keys(TOKEN).forEach(function (k) { p[k] = hex(tk[TOKEN[k]]); });
    else Object.keys(NATURAL).forEach(function (k) { p[k] = hex(NATURAL[k]); });
    p.point = hex(tk.point); p.sub = hex(tk['point-sub']);
    return p;
  }
  var GLOW = { light: 1, screen: 1 };
  /** 부품 효과는 여러 개를 띄어 써서 붙일 수 있음: 'soft sway' */
  function fxHas(fx, k) { return !!fx && (' ' + fx + ' ').indexOf(' ' + k + ' ') >= 0; }

  /* ---------- 공간 데이터 ----------
     room.levels[L] = { tiles: ["p0p1..", …], walls: ["x,y,l,a", …] }  · 타일: 재질글자 + 단차(0~2), ".." 빈 칸
     벽은 칸의 뒤쪽 모서리에만 섬: l = 왼쪽 뒤(x 쪽), r = 오른쪽 뒤(y 쪽) */
  function norm(R) {
    R.floors = Math.max(1, Math.min(3, R.floors || 1));
    if (!R.levels || !R.levels.length) {
      var tiles = R.tiles && R.tiles.length ? R.tiles : fullTiles(R, 'p');
      tiles = tiles.map(function (row) { return row.replace(/([a-z])([3-6])/g, '$12'); });
      R.levels = [{ tiles: tiles, walls: autoWalls({ w: R.w, d: R.d, tiles: tiles }, R.walls || 'both') }];
    }
    while (R.levels.length < R.floors) R.levels.push({ tiles: emptyTiles(R), walls: [] });
    R.levels.forEach(function (lv) { lv.tiles = lv.tiles || emptyTiles(R); lv.walls = lv.walls || []; });
    R.mats = R.mats || []; R.wmats = R.wmats || [];   // 팩 재질: 타일·벽의 대문자 A~Z = 이 목록의 순번
    delete R.tiles;
    return R;
  }
  /** 팩 재질 id → 칸에 적을 글자 (A~Z). 없으면 목록에 더함 (26개까지) */
  function packCode(R, list, id) {
    var arr = R[list] = R[list] || [], i = arr.indexOf(id);
    if (i < 0) { i = arr.indexOf(''); if (i < 0) { if (arr.length >= 26) return null; i = arr.length; arr.push(id); } else arr[i] = id; }
    return String.fromCharCode(65 + i);
  }
  function isPackCode(ch) { return ch >= 'A' && ch <= 'Z'; }
  function fullTiles(R, m) { var rows = []; for (var y = 0; y < R.d; y++) { var r = ''; for (var x = 0; x < R.w; x++) r += (m || 'p') + '0'; rows.push(r); } return rows; }
  function emptyTiles(R) { var rows = []; for (var y = 0; y < R.d; y++) rows.push(new Array(R.w + 1).join('..')); return rows; }
  /** 예전처럼 타일 뒤쪽 가장자리를 따라 벽 만들기 */
  function autoWalls(lv, mode) {
    var out = [];
    if (mode === 'none') return out;
    for (var y = 0; y < lv.tiles.length; y++) for (var x = 0; x < lv.tiles[y].length / 2; x++) {
      if (!tileOf(lv, x, y)) continue;
      if ((mode === 'both' || mode === 'left') && !tileOf(lv, x - 1, y)) out.push(x + ',' + y + ',l,a');
      if ((mode === 'both' || mode === 'right') && !tileOf(lv, x, y - 1)) out.push(x + ',' + y + ',r,a');
    }
    return out;
  }
  function tileOf(lv, x, y) {
    if (!lv || x < 0 || y < 0) return null;
    var row = lv.tiles[y] || '', s = row.substr(x * 2, 2);
    if (s.length < 2 || s[0] === '.') return null;
    return { m: s[0], h: s[1] === '9' ? -1 : Math.min(2, parseInt(s[1], 10) || 0) };
  }
  function tileAt(R, x, y, L) { return x >= R.w || y >= R.d ? null : tileOf(R.levels[L || 0], x, y); }
  function setTile(R, x, y, t, L) {
    var lv = R.levels[L || 0], rows = lv.tiles;
    while (rows.length < R.d) rows.push('');
    var row = rows[y];
    while (row.length < R.w * 2) row += '..';
    rows[y] = row.substr(0, x * 2) + (t ? t.m + (t.h < 0 ? '9' : Math.max(0, Math.min(2, t.h))) : '..') + row.substr(x * 2 + 2);
  }
  function wallList(R, L) {
    return (R.levels[L || 0].walls || []).map(function (s) { var p = s.split(','); return { x: +p[0], y: +p[1], s: p[2], m: p[3] || 'a' }; });
  }
  function hasWall(R, L, x, y, s) { return wallList(R, L).some(function (w) { return w.x === x && w.y === y && w.s === s; }); }
  function setWall(R, L, x, y, s, m) {
    var lv = R.levels[L || 0];
    lv.walls = (lv.walls || []).filter(function (w) { var p = w.split(','); return !(+p[0] === x && +p[1] === y && p[2] === s); });
    if (m) lv.walls.push(x + ',' + y + ',' + s + ',' + m);
  }
  function levelZ(R, L) { return (L || 0) * (R.wh || 32); }
  /** 타일 윗면이 층 바닥에서 얼마나 높은지: 1층 방바닥은 RAISE 만큼 위, 땅은 0, 그 위에 단차 */
  function tileLift(t, L) { return ((L || 0) === 0 ? (t.m in GROUND ? GROUND[t.m] : RAISE) : 0) + stepZ(t.h); }
  function groundAt(R, L, x, y) { var t = tileAt(R, x, y, L); return levelZ(R, L) + (t ? tileLift(t, L) : 0); }
  /** 벽(울타리)이 서는 높이: 벽을 사이에 둔 두 칸 중 높은 쪽 (앞쪽 가장자리 울타리도 바닥에 맞게) */
  function wallGround(R, L, w) {
    var a = tileAt(R, w.x, w.y, L), b = w.s === 'l' ? tileAt(R, w.x - 1, w.y, L) : tileAt(R, w.x, w.y - 1, L), z = levelZ(R, L);
    return z + Math.max(a ? tileLift(a, L) : 0, b ? tileLift(b, L) : 0);
  }

  /* ---------- 상자 정렬 (뒤 → 앞) ---------- */
  /** 두 상자의 앞뒤: -1 = a 먼저, 1 = b 먼저, 0 = 상관없음
     어느 축에서든 떨어져 있으면 그 축이 정함. 두 축 이상에서 서로 반대로 떨어져 있으면 화면에서 겹치지 않으므로 제약을 두지 않음 (순환을 막음).
     어느 축에서도 안 떨어졌으면 x+y+z 가 작은 쪽이 먼저 */
  /** 정렬에 쓰는 상자: 벽 가구(문 · 액자)는 벽 두께 안으로 옮겨 벽과 같은 자리로 (방 쪽 칸의 가구보다 늘 뒤 · 벽 뒤 칸의 가구보다 늘 앞) */
  function sbox(o) {
    if (!o.m || !o.m.wall || !o.it) return o;
    return o.it.wall === 'l' ? { x: o.x - 2, y: o.y, z: o.z, w: 2, d: o.d, h: o.h } : { x: o.x, y: o.y - 2, z: o.z, w: o.w, d: 2, h: o.h };
  }
  function order(a, b) {
    // 캐릭터 ↔ 계단 디딤: 상자 겹침으로는 못 가름 (디딤은 바닥부터 솟은 기둥) → 디딤이 캐릭터보다 앞(화면 아래쪽)이고 발보다 높으면 디딤이 가림
    if (a.isChar && b.stepTop != null) return stepHides(a, b) ? -1 : 1;
    if (b.isChar && a.stepTop != null) return stepHides(b, a) ? 1 : -1;
    // 벽 ↔ 그 벽에 걸린 가구(문 · 액자): 상자가 겹치므로 늘 벽 먼저. ㄱ 모서리의 두 벽은 왼쪽 벽 먼저 (모서리 채움은 오른쪽 벽이 그림)
    if (a.wallBox && b.m && b.m.wall && hangsOn(b, a)) return -1;
    if (b.wallBox && a.m && a.m.wall && hangsOn(a, b)) return 1;
    a = sbox(a); b = sbox(b);
    var sx = a.x + a.w <= b.x ? -1 : b.x + b.w <= a.x ? 1 : 0;
    var sy = a.y + a.d <= b.y ? -1 : b.y + b.d <= a.y ? 1 : 0;
    var sz = a.z + a.h <= b.z ? -1 : b.z + b.h <= a.z ? 1 : 0;
    var s = sx || sy || sz;
    if (!s) { var da = a.x + a.y + a.z, db = b.x + b.y + b.z; return da === db ? 0 : da < db ? -1 : 1; }
    if ((sx && sx !== s) || (sy && sy !== s) || (sz && sz !== s)) return a.wallBox && b.wallBox && a.ws !== b.ws && sx && sy ? (a.ws === 'l' ? -1 : 1) : 0;
    return s;
  }
  function before(a, b) { return order(a, b) < 0; }
  /** 벽 가구 f 가 벽 상자 w 의 줄에 걸려 있는지 (같은 방향 · 같은 줄 · 길이가 겹침) */
  function hangsOn(f, w) {
    if (f.it.wall !== w.ws) return false;
    return f.it.wall === 'l' ? Math.abs(f.x - (w.x + w.w)) < 1 && f.y < w.y + w.d && w.y < f.y + f.d : Math.abs(f.y - (w.y + w.d)) < 1 && f.x < w.x + w.w && w.x < f.x + f.w;
  }
  function mid(o) { return o.x + o.w / 2 + o.y + o.d / 2; }   // 바닥 가운데의 깊이 (아이소메트릭: 클수록 화면 앞)
  function stepHides(c, st) { return st.x + st.y + (st.w + st.d) / 2 > c.x + c.y + (c.w + c.d) / 2 && st.stepTop > c.z + .5; }
  var DS = { sorts: 0, cycles: 0 };   // 정렬 횟수 · 순환이 생겨 통째로 포기한 횟수 (점검용: OrRoom.DS)
  function depthSort(list) {
    var n = list.length, inDeg = new Array(n).fill(0), adj = list.map(function () { return []; });
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var o = order(list[i], list[j]);
      if (o < 0) { adj[i].push(j); inDeg[j]++; } else if (o > 0) { adj[j].push(i); inDeg[i]++; }
    }
    var out = [], q = [], done = new Array(n).fill(false);
    for (i = 0; i < n; i++) if (!inDeg[i]) q.push(i);
    // 앞뒤 제약이 없는 것끼리(대각선으로 이웃한 칸 등)는 놓은 차례가 아니라 칸 위치로: 바닥 가운데가 뒤(x+y 작음)인 것 먼저, 같으면 낮은 것 먼저
    //   → 그림이 자기 칸 밖으로 나오는 가구(열린 냉장고 문 등)를 옆 칸의 낮은 가구가 덮지 않음
    var cmp = function (a, b) { return (list[a].layer || 0) - (list[b].layer || 0) || mid(list[a]) - mid(list[b]) || (list[a].z || 0) - (list[b].z || 0) || a - b; };
    DS.sorts++;
    while (out.length < n) {
      if (!q.length) {
        // 순환(세 가구가 서로 물고 도는 배치 등): 남은 것 중 가장 뒤의 것 하나만 끊고 계속 — 나머지 순서는 그대로 지킴
        DS.cycles++;
        var best = -1;
        for (i = 0; i < n; i++) if (!done[i] && (best < 0 || cmp(i, best) < 0)) best = i;
        inDeg[best] = 0; q.push(best);
      }
      q.sort(cmp);
      var k = q.shift();
      if (done[k]) continue;
      done[k] = true; out.push(list[k]);
      adj[k].forEach(function (m) { if (!done[m] && --inDeg[m] <= 0) q.push(m); });
    }
    return out;
  }

  /* ---------- 에셋 팩 (assets/packs/*) ----------
     가구: vars(모양, R 로 바꿈) × f(평소 프레임) / h(마우스를 올렸을 때 프레임). 프레임 = 겹(그림 경로) 목록, "경로#번호@폭" 은 시트 조각
     색 바꾸기: 그림에서 가장 많이 쓴 색상(채도 있는 픽셀) 영역을 자동으로 찾아, 명암은 두고 색만 바꿈 */
  var PACK = { items: {}, mats: {}, walls: {} }, PIMG = {};
  function registerPacks(p) {
    if (!p) return;
    (p.items || []).forEach(function (e) { PACK.items[e.id] = e; });
    (p.mats || []).forEach(function (e) { PACK.mats[e.id] = e; });
    (p.walls || []).forEach(function (e) { PACK.walls[e.id] = e; });
  }
  function srcOf(s) { return encodeURI(s.split('#')[0]); }
  /** 그림 하나 불러오기 (같은 파일은 한 번만) → Promise(Image) */
  // 받는 중인 그림 수 (첫 접속 로딩 화면 assets/boot.js 가 진행 막대에 씀)
  var LOAD = { total: 0, done: 0 };
  function loadImg(s) {
    var k = srcOf(s);
    if (!PIMG[k]) {
      LOAD.total++;
      PIMG[k] = new Promise(function (ok) {
        var im = new Image(), fin = function (v) { LOAD.done++; ok(v); };
        im.onload = function () { fin(im); }; im.onerror = function () { fin(null); }; im.src = k;
      });
    }
    return PIMG[k];
  }
  /** 시트 조각 "#번호@칸" → 그림 안의 자리 (칸은 정사각, 왼→오·위→아래) */
  function cell(s, im) {
    var m = /#(\d+)@(\d+)$/.exec(s);
    if (!m) return { sx: 0, sy: 0, sw: im.width, sh: im.height };
    var c = +m[2], cols = Math.max(1, Math.floor(im.width / c)), i = +m[1];
    return { sx: (i % cols) * c, sy: Math.floor(i / cols) * c, sw: c, sh: Math.min(c, im.height) };
  }
  /** 색 바꾸기: 바꿀 영역(주된 색상 ±30°)의 색상을 tint 로, 채도·명도는 비율로. 결과는 그림별·색별로 기억 */
  function recolor(fr, ti, tintHex) {
    if (!ti || !tintHex) return fr.d;
    fr._c = fr._c || {}; fr._ck = fr._ck || [];
    if (fr._c[tintHex]) return fr._c[tintHex];
    // 색을 끌며 고르는 동안 지나간 색이 쌓이지 않게: 그림마다 최근 4색만 기억
    if (fr._ck.push(tintHex) > 4) delete fr._c[fr._ck.shift()];
    var tq = hsv.apply(null, hex(tintHex)), d = fr.d, o = new Uint8ClampedArray(d);
    for (var i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      var q = hsv(d[i], d[i + 1], d[i + 2]);
      if (q[1] > .18 && Math.abs(((q[0] - ti.hue + 540) % 360) - 180) < 30) {
        var c = rgbOf(tq[0], Math.min(1, tq[1] * q[1] / Math.max(.05, ti.s)), Math.min(1, q[2] * tq[2] / Math.max(.05, ti.v)));
        o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2];
      }
    }
    return (fr._c[tintHex] = o);
  }
  /** '사이트 색 따라감': 주된 색과 밝기가 가장 가까운 사이트 색으로 */
  function tokenTint(ti, tk, keys) {
    if (!ti || !tk) return null;
    var best = null, bd = 9;
    keys.forEach(function (k) {
      var v = tk[k]; if (!v) return;
      var q = hsv.apply(null, hex(v)), dd = Math.abs(q[2] - ti.v) + Math.abs(q[1] - ti.s) * .3;
      if (dd < bd) { bd = dd; best = v.slice(0, 7); }
    });
    return best;
  }
  /** 겹 목록을 한 장으로 합침 → {w, h, d(RGBA)} */
  function compose(look, imgs) {
    var w = 0, h = 0, parts = look.map(function (s) {
      var im = imgs[srcOf(s)]; if (!im) return null;
      var r = cell(s, im);
      w = Math.max(w, r.sw); h = Math.max(h, r.sh);
      return { im: im, r: r };
    }).filter(Boolean);
    var c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h);
    var g = c.getContext('2d');
    parts.forEach(function (p) { g.drawImage(p.im, p.r.sx, p.r.sy, p.r.sw, p.r.sh, 0, 0, p.r.sw, p.r.sh); });
    return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
  }
  /**
   * 스프라이트 스태킹 (base-stack 팩): 위에서 본 2D 슬라이스(층마다 한 장, 가로로 이어 붙인 띠)를 1픽셀씩 올려 쌓아 아이소 그림 한 장으로
   * - 슬라이스 한 칸 = 0.5 단위 (바닥 한 칸 = 16 × 16), 층 하나 = 화면 1픽셀 (높이 0.5 단위)
   * - 화면 픽셀마다 거꾸로 슬라이스 자리를 찾아 읽음 → 층 안에서도, 층 사이에도 틈이 생기지 않음
   * - 돌리기(r = 0~3)는 슬라이스를 돌려 읽음 — 좌우 뒤집기가 아니라 진짜 네 방향
   * - 명암: 윗면은 그대로(앞 가장자리는 조금 밝게), 오른쪽 앞면 · 왼쪽 앞면은 어둡게
   * - 테두리: 바깥 1픽셀 + 안쪽에서 앞에 있는 면이 뒤의 면을 가리는 경계 → 픽셀 그림처럼
   * 반환: compose 와 같은 {w, h, d} + ax, ay (앞 모서리 바닥 = 그림 안 자리)
   */
  function stackFrame(im, v) {
    var n = Math.max(1, v.n | 0), SW = Math.floor(im.width / n), SD = im.height, r = (v.r | 0) & 3;
    var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    var g = c.getContext('2d'); g.drawImage(im, 0, 0);
    var src = g.getImageData(0, 0, im.width, im.height).data, IW = im.width;
    var W2 = r & 1 ? SD : SW, D2 = r & 1 ? SW : SD;   // 돌린 뒤의 가로(u) · 세로(v)
    // 돌린 자리 (u, v, 층) → 원본 띠의 바이트 위치 (없으면 -1)
    var at = function (u, vv, l) {
      if (u < 0 || vv < 0 || u >= W2 || vv >= D2 || l < 0 || l >= n) return -1;
      var sx, sy;
      if (r === 0) { sx = u; sy = vv; } else if (r === 1) { sx = vv; sy = SD - 1 - u; } else if (r === 2) { sx = SW - 1 - u; sy = SD - 1 - vv; } else { sx = SW - 1 - vv; sy = u; }
      var o = (sy * IW + l * SW + sx) * 4;
      return src[o + 3] > 127 ? o : -1;
    };
    var P = 1, w = W2 + D2 + 2 * P, Y0 = n + P, h = Y0 + Math.ceil((W2 + D2) / 2) + P, Xb = D2 + P;
    var out = new Uint8ClampedArray(w * h * 4), dep = new Int16Array(w * h).fill(-32768);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var a = x + .5 - Xb;
      for (var l = n - 1; l >= 0; l--) {
        var b = 2 * (y + .5 + l - Y0), u = Math.floor((a + b) / 2), vv = Math.floor((b - a) / 2);
        if (u < 0 || vv < 0 || u >= W2 || vv >= D2) continue;
        var o = at(u, vv, l);
        if (o < 0) continue;
        var f = 1;
        if (at(u, vv, l + 1) >= 0) f = at(u + 1, vv, l) < 0 ? .7 : at(u, vv + 1, l) < 0 ? .86 : .8;   // 옆면: 오른쪽 앞 · 왼쪽 앞
        else if (at(u + 1, vv, l) < 0 || at(u, vv + 1, l) < 0) f = 1.1;                                 // 윗면의 앞 가장자리
        var q = (y * w + x) * 4;
        out[q] = src[o] * f; out[q + 1] = src[o + 1] * f; out[q + 2] = src[o + 2] * f; out[q + 3] = 255;
        dep[y * w + x] = u + vv + l;   // 시선 방향 깊이: 클수록 앞 (같은 화면 픽셀에서 한 층 위 = u · v 가 1씩 앞)
        break;
      }
    }
    // 테두리: 앞에 있는 면의 가장자리를 진하게 (뒤 면과 깊이가 크게 다르면), 바깥은 한 겹 두름
    var line = new Uint8Array(w * h), N4 = [-1, 1, -w, w];
    for (var i = 0; i < w * h; i++) {
      if (!out[i * 4 + 3]) continue;
      for (var j = 0; j < 4; j++) {
        var nb = i + N4[j];
        if (nb < 0 || nb >= w * h || (j < 2 && Math.floor(nb / w) !== Math.floor(i / w))) continue;
        if (out[nb * 4 + 3] && dep[i] - dep[nb] > 3) { line[i] = 1; break; }
      }
    }
    var ring = [];
    for (var y2 = 0; y2 < h; y2++) for (var x2 = 0; x2 < w; x2++) {
      var i2 = y2 * w + x2; if (out[i2 * 4 + 3]) continue;
      var nb2 = -1;
      if (x2 > 0 && out[(i2 - 1) * 4 + 3]) nb2 = i2 - 1; else if (x2 < w - 1 && out[(i2 + 1) * 4 + 3]) nb2 = i2 + 1;
      else if (y2 > 0 && out[(i2 - w) * 4 + 3]) nb2 = i2 - w; else if (y2 < h - 1 && out[(i2 + w) * 4 + 3]) nb2 = i2 + w;
      if (nb2 >= 0) ring.push(i2, nb2);
    }
    var dark = function (q2, from) { out[q2] = out[from] * .32 + 14; out[q2 + 1] = out[from + 1] * .3 + 10; out[q2 + 2] = out[from + 2] * .34 + 18; out[q2 + 3] = 255; };
    for (var i3 = 0; i3 < w * h; i3++) if (line[i3]) dark(i3 * 4, i3 * 4);
    for (var i4 = 0; i4 < ring.length; i4 += 2) dark(ring[i4] * 4, ring[i4 + 1] * 4);
    return { w: w, h: h, d: out, ax: Xb + W2 - D2, ay: Y0 + (W2 + D2) / 2 };
  }
  function hsv(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, hh = 0;
    if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(hh * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
  }
  function rgbOf(hh, s, v) {
    var c = v * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; } else if (hh < 120) { r = x; g = c; } else if (hh < 180) { g = c; b = x; } else if (hh < 240) { g = x; b = c; } else if (hh < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255 | 0, (g + m) * 255 | 0, (b + m) * 255 | 0];
  }
  /** 바꿀 색 영역: 채도가 있는 픽셀의 색상 분포에서 가장 큰 덩어리 (±24°) */
  function tintInfo(fr) {
    var bins = new Float32Array(15), d = fr.d, i;
    for (i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      var q = hsv(d[i], d[i + 1], d[i + 2]);
      if (q[1] > .22 && q[2] > .18) bins[Math.floor(q[0] / 24) % 15] += q[1];
    }
    var best = 0; for (i = 1; i < 15; i++) if (bins[i] > bins[best]) best = i;
    if (!bins[best]) return null;
    var hue = best * 24 + 12, sS = 0, sV = 0, n = 0;
    for (i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      var p = hsv(d[i], d[i + 1], d[i + 2]), dh = Math.abs(((p[0] - hue + 540) % 360) - 180);
      if (p[1] > .18 && dh < 30) { sS += p[1]; sV += p[2]; n++; }
    }
    return n ? { hue: hue, s: sS / n, v: sV / n } : null;
  }
  /** 팩 가구 불러오기: 모든 모양·프레임을 합쳐 둠. 다 되면 cb */
  function loadPack(e, cb) {
    // 불러오는 중에 같은 요청이 여러 번 와도 한 번만 기다림 (다시 그릴 때마다 쌓여 연달아 수십 번 다시 그리던 문제)
    if (e._st) { if (e._st === 2) cb && cb(); else if (cb && e._wait.indexOf(cb) < 0) e._wait.push(cb); return; }
    e._st = 1; e._wait = cb ? [cb] : [];
    var all = {};
    e.vars.forEach(function (v) { if (v.st) all[srcOf(v.st)] = v.st; v.f.concat(v.h || []).forEach(function (look) { look.forEach(function (s) { all[srcOf(s)] = s; }); }); });
    var keys = Object.keys(all), imgs = {};
    Promise.all(keys.map(function (k) { return loadImg(all[k]).then(function (im) { imgs[k] = im; }); })).then(function () {
      e._vars = e.vars.map(function (v) {
        var st = v.st && imgs[srcOf(v.st)] ? stackFrame(imgs[srcOf(v.st)], v) : null;   // 스프라이트 스태킹 가구: 슬라이스를 쌓아 만든 그림 한 장
        var f = st ? [st] : v.f.map(function (l) { return compose(l, imgs); }), h = (v.h || []).map(function (l) { return compose(l, imgs); });
        var once = !!(v.h && v.h.length > 1 && v.h[0].join() === v.f[0].join());
        // 그림의 맨 위 불투명 줄 (효과 위치용)
        var top = 0;
        if (f[0]) { var d0 = f[0].d, w0 = f[0].w; outer: for (var yy = 0; yy < f[0].h; yy++) for (var xx = 0; xx < w0; xx++) if (d0[(yy * w0 + xx) * 4 + 3] > 128) { top = yy; break outer; } }
        return { f: f, h: h.length ? h : null, ax: st ? st.ax : v.ax, ay: st ? st.ay : v.ay, side: v.side || 'l', tint: f[0] ? tintInfo(f[0]) : null, once: once, top: top };
      });
      e._st = 2;
      e._wait.forEach(function (fn) { fn(); }); e._wait = [];
    });
  }
  /** 팩 바닥·벽 재질 불러오기 (32×32 타일 한 장) */
  function loadMat(e, cb) {
    if (e._st === 2) return true;
    if (!e._st) {
      e._st = 1;
      var srcs = e.src ? [e.src].concat(e.alt ? [e.alt] : []) : [e.l, e.r];
      Promise.all(srcs.map(loadImg)).then(function (ims) {
        e._img = ims.map(function (im) {
          if (!im) return null;
          var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          var g = c.getContext('2d'); g.drawImage(im, 0, 0);
          var fr = { w: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data };
          fr.ti = tintInfo(fr);
          return fr;
        });
        e._st = 2; cb && cb();
      });
    }
    return false;
  }
  function px(img, x, y, d) {
    if (!img) return null;
    x = Math.max(0, Math.min(img.w - 1, x | 0)); y = Math.max(0, Math.min(img.h - 1, y | 0));
    var o = (y * img.w + x) * 4; d = d || img.d;
    return d[o + 3] > 40 ? [d[o], d[o + 1], d[o + 2]] : null;
  }
  /** 바닥·벽 타일 그림 안의 자리 (32 / 64 타일). 단위 좌표 → 픽셀
     바닥: 윗면 마름모 꼭짓점(cx, top), 한 단위 = 가로 2·세로 1 (64 는 ×2)
     벽: 방 쪽 면의 시작 열(l: 오른쪽 끝 / r: 왼쪽 끝)과 윗줄, 높이 10 단위마다 반복 */
  var TILE = {
    32: { cx: 16, top: 4, s: 1, side2: [8, 22], side3: [24, 22], lx: 27, rx: 4, wy: 4, capL: [6, 14], capR: [25, 14], mid: [16, 12], wmidL: [20, 16], wmidR: [12, 16] },
    64: { cx: 32, top: 16, s: 2, side2: [16, 44], side3: [48, 44], lx: 47, rx: 16, wy: 8, capL: [10, 30], capR: [53, 30], mid: [32, 32], wmidL: [36, 34], wmidR: [26, 34] }
  };
  function m8(a) { return ((a % T) + T) % T; }
  function mod(a, n) { return ((a % n) + n) % n; }

  /* ---------- 모델 ---------- */
  function modelOf(id, assets) {
    if (/^u:/.test(id)) {
      var a = (assets || []).filter(function (x) { return x.id === id; })[0];
      return a ? { name: a.name, img: a, size: [a.w, a.d], wall: a.wall ? a.w * T : 0, cat: 'mine', tint: a.mask ? 'mask' : null } : null;
    }
    if (/^p:/.test(id)) {
      var e = PACK.items[id];
      if (!e) return null;
      var v0 = e.vars[0] || {};
      if (!e._model) e._model = { key: id, name: e.name, cat: e.cat, kind: e.kind, size: [e.w, e.d], wall: e.wall ? (v0.span || Math.max(1, e.w) * T) : 0, tint: 'auto', pack: e, img: { pack: e, h: v0.hh || 16 } };
      return e._model;
    }
    if (/^s:/.test(id)) return stairModel(id);
    return (window.ROOM_MODELS || {})[id] || null;
  }
  /* ---------- 계단 (코드로 그리는 기본 가구, 울타리 4종과 짝) ----------
     s:f 나무 · s:j 철제 · s:k 흰 원목 · s:l 정원. 1×3칸, 놓인 층의 바닥에서 바로 위층 바닥 높이까지 오름.
     방향 it.v: 0 뒤(-y)로 오름 · 1 뒤(-x) · 2 앞(+y) · 3 앞(+x). x 축이면 it.flip (가로 · 세로가 바뀜) */
  var STAIRS = { f: '나무 계단', j: '철제 계단', k: '흰 원목 계단', l: '정원 계단' }, STAIR_LEN = 3, STAIR_M = {};
  function stairModel(id) {
    var s = id.slice(2);
    if (!STAIRS[s]) return null;
    return STAIR_M[s] || (STAIR_M[s] = { name: STAIRS[s], cat: 'stair', stair: s, size: [1, STAIR_LEN] });
  }
  /** 계단 자리 · 방향 · 높이 { ax, neg(− 쪽으로 오름), X, Y, len, z0, rise, L } */
  function stairGeo(it, R) {
    var v = ((it.v || 0) % 4 + 4) % 4, z0 = zOf(it), L = it.f || 0, rise = Math.max(4, levelZ(R, L + 1) - z0), N = Math.max(2, Math.round(rise / 4));
    return { it: it, ax: it.flip ? 'x' : 'y', neg: v < 2, X: (it.x || 0) * T, Y: (it.y || 0) * T, len: STAIR_LEN * T, z0: z0, rise: rise, L: L, N: N, run: STAIR_LEN * T / N, st: rise / N };
  }
  /** 계단 위 a 지점에 섰을 때 발 높이 = 그 디딤판 윗면 (경사가 아니라 계단처럼 한 칸씩) */
  function stairZ(g, a) { return g.z0 + (Math.min(g.N - 1, Math.floor(a / g.run)) + 1) * g.st; }
  /** 점 (wx, wy) 가 계단 위면 오른 정도 0~1, 아니면 null */
  function stairProg(g, wx, wy) {
    var a, c;
    if (g.ax === 'y') { c = wx - g.X; a = g.neg ? g.Y + g.len - wy : wy - g.Y; }
    else { c = wy - g.Y; a = g.neg ? g.X + g.len - wx : wx - g.X; }
    if (c < 0 || c > T || a < 0 || a > g.len) return null;
    return a / g.len;
  }
  /** 계단이 지나가는 칸의 바로 위층 바닥 = 계단 구멍 (그리지 않고 걷지 않음) → { 'L:x,y': 1 } */
  function stairHoles(R) {
    var out = {}, nL = Math.min(R.floors, R.levels.length);
    (R.items || []).forEach(function (it) {
      if (!/^s:/.test(it.m || '') || !stairModel(it.m) || (it.f || 0) + 1 >= nL) return;
      var x0 = it.x || 0, y0 = it.y || 0, L = (it.f || 0) + 1;
      for (var n = 0; n < STAIR_LEN; n++) out[L + ':' + (it.flip ? x0 + n : x0) + ',' + (it.flip ? y0 : y0 + n)] = 1;
    });
    return out;
  }
  /** 계단 밖 점이 계단의 옆쪽(난간 쪽)인지 — 계단은 아래 · 위 끝으로만 드나듦 */
  function stairSide(g, wx, wy) { var c = g.ax === 'y' ? wx - g.X : wy - g.Y; return c < 0 || c > T; }
  /** 팩 가구의 지금 모양 번호: 바닥 가구는 it.v, 벽 가구는 it.k (it.v 는 벽에서의 높이).
     벽에 거는 회전 묶음(왼쪽 벽용·오른쪽 벽용 그림)은 걸린 벽 쪽 그림을 고름 */
  function varIndex(it, m) {
    var e = m && m.pack;
    if (!e) return 0;
    var n = e.vars.length || 1;
    if (m.wall && e.rot) {
      for (var i = 0; i < n; i++) if ((e.vars[i].side || 'l') === (it.wall || 'l')) return i;
      return 0;
    }
    return (((m.wall ? it.k : it.v) || 0) % n + n) % n;
  }
  /** 바닥 가구의 크기 [가로, 세로] (칸, 돌리거나 뒤집으면 바뀜).
     팩 가구는 그림의 실제 크기(1/8칸 단위) → 칸보다 작은 가구도 칸의 뒤쪽 모서리(벽)에 딱 붙음 */
  function dims(it, m) {
    var s = m.size || [1, 1];
    if (m.pack) {
      var pv = m.pack.vars[varIndex(it, m)] || {};
      s = pv.wu ? [pv.wu / T, pv.du / T] : [pv.w || s[0], pv.d || s[1]];
    }
    return it.flip ? [s[1], s[0]] : [s[0], s[1]];
  }
  /** 벽걸이(윗장·선반 등) 기본 높이: 벽 높이의 반 조금 넘게 */
  function hangLift(R) { return Math.round((R && R.wh || 32) * 0.55); }
  /* ---------- 뮤직 플레이어 (바깥 틀 assets/music.js 의 ORMusic) ---------- */
  function musicApi() { try { return window.ORMusic || (window.parent !== window && window.parent.ORMusic) || null; } catch (e) { return window.ORMusic || null; } }
  var MUSIC_NAME = /speaker|radio|stereo|boombox|jukebox|record|turntable|gramophone|music|sound|cassette|ipod|walkman|hi-?fi/i;
  /** 음악과 연결된 가구: 편집기에서 정한 값, 없으면 이름에 스피커·라디오 같은 말이 있는 것 */
  function isMusic(it, m) { return it.music != null ? !!it.music : !!(m && MUSIC_NAME.test(m.name || '')); }
  /** 벽에 걸린 납작한 그림(포스터 · 사진 · 액자 · 게시판 등): 반대쪽 벽에서 좌우를 뒤집지 않고 기울기만 바꿈 */
  var DECAL = /poster|photo|painting|board|diploma|blueprint|cork|picture|frame|canvas|letters|sign|calendar|map|note/i;
  function isDecal(it, m) {
    if (it.sh === 1 || it.sh === '1') return true;
    if (it.sh === 0 || it.sh === '0') return false;
    return DECAL.test((m.key || '') + ' ' + (m.name || ''));
  }
  function wallTop(mdl) {
    if (mdl.img) return Math.max(6, Math.round(mdl.img.h || 16));
    var t = 12; (mdl.parts || []).forEach(function (p) { t = Math.max(t, p[2] + p[5]); }); return t;
  }
  // 팩에서 '작은 것'으로 들어왔지만 바닥에 두는 가구 (협탁 · 의자 · 방석 · 쓰레기통 · 바닥 스탠드 · 로봇 청소기 …) → 다른 가구 위로 올라가지 않음
  // 팩에서 '작은 것'으로 들어왔지만 바닥에 두는 것이 자연스러운 가구 (협탁 · 스툴 · 쓰레기통 · 바닥 스탠드 · 로봇 청소기 …) → 기본값만 바닥
  var FLOOR_SMALL = /night.?table|stool|japanese.(seat|lamp)|fire.?extinguisher|trash|cleaning.?robot|rumba|cable|pipe|welder|shredder|clothes.(basket|case)|lamp.?10|sun.?flower/i;
  // 작은 기기(PC 본체 · 게임기 · 작은 화면 …): 책상 위가 기본
  var DESK_THING = /computer|console|keyboard|screen|monitor|gameboy|psp|switch|laptop|macbook|imac|tablet|phone|calculator|headset/i;
  /** 가구의 기본 층: 0 바닥에 깔기 · 1 바닥에 놓기 · 2 가구 위. 기본값일 뿐 — 편집기 설정에서 어떤 가구든 바꿀 수 있음 (it.lv) */
  function defaultLevel(m) {
    if (!m || m.wall) return 1;
    if (m.kind === 'floor') return 0;
    var id = (m.key || '') + ' ' + (m.name || '');
    if (m.kind === 'small') return FLOOR_SMALL.test(id) ? 1 : 2;
    if (m.kind !== 'hang' && m.size && m.size[0] * m.size[1] <= 1 && DESK_THING.test(id)) return 2;
    return 1;
  }
  /** 소품처럼 다룰 것: 지금 가구 위에 있거나 가구 위가 기본인 것 — 놓는 자리에 따라 '바닥에 놓기' / '가구 위'가 저절로 바뀌고 1/8 칸 단위로 움직임 */
  function isProp(it, m) { return !!m && !m.wall && (levelOf(it || {}, m) === 2 || defaultLevel(m) === 2); }
  function levelOf(it, m) {
    if (!m || m.wall) return 1;
    if (it.lv != null) return it.lv;
    return defaultLevel(m);
  }
  /** 가구 윗면 높이(그 위에 소품이 놓이는 곳): 앉는 가구는 등받이 말고 앉는 면, 침대는 매트리스 — 그림 높이의 비율로 어림 */
  function topOf(m, b) {
    var id = (m.key || '') + ' ' + (m.name || '');
    var r = m.cat === 'seat' && !/stool/i.test(id) ? .45 : /bed-[a-z]/i.test(id) ? .6 : 1;
    return b.z + Math.max(1, Math.round(b.h * r));
  }
  /** 벽에 거는 가구 중 위에 물건을 올릴 수 있는 것(선반 · 수납장). 에어컨 · 카메라 · 벽에 붙는 종이(포스터 등)는 받치지 않음 */
  var SHELF_HANG = /shelf|cabinet|furniture|rack|drawer|hanger|counter/i;
  function canHold(m) {
    if (!m || m.wall) return false;
    if (m.kind === 'hang') return SHELF_HANG.test((m.key || '') + ' ' + (m.name || ''));
    return true;
  }
  /** 받침이 될 가구: 같은 층 · 바닥에 놓인(층 1) · 벽걸이가 아닌 가구 중 a(바닥 기준 사각형, 칸 단위 px)와 겹치는 것. skip = 뺄 가구 */
  function supportsUnder(items, assets, a, L, skip) {
    var out = [];
    items.forEach(function (p, i) {
      if (skip && skip.indexOf(p) >= 0) return;
      var m = modelOf(p.m, assets);
      if (!m || m.stair || !canHold(m) || levelOf(p, m) !== 1 || (p.f || 0) !== L) return;   // canHold: wall items never, hang only shelves
      var b = footprint(p, m);
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d) out.push({ i: i, it: p, m: m, b: b, top: topOf(m, b) });
    });
    return out;
  }
  function zOf(it) { return it._z != null ? it._z : (it.lift || 0); }
  function setZ(it, z) { Object.defineProperty(it, '_z', { value: z, writable: true, configurable: true, enumerable: false }); }
  function wallBase(R, it) {
    var c = Math.floor((it.u || 0) / T), p = it.p || 0, L = it.f || 0;
    return wallGround(R, L, it.wall === 'l' ? { x: p, y: c, s: 'l' } : { x: c, y: p, s: 'r' });
  }
  function itemBoxes(it, mdl, R) {
    var out = [];
    if (mdl.wall) {
      var U = it.u || 0, V = (it.v || 0) + (R ? wallBase(R, it) : 0), P0 = (it.p || 0) * T;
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
  function footprint(it, mdl, R) {
    if (mdl.wall) {
      var span = mdl.wall, top = wallTop(mdl), P0 = (it.p || 0) * T, V = (it.v || 0) + (R ? wallBase(R, it) : 0);
      return it.wall === 'l' ? { x: P0, y: it.u || 0, z: V, w: 2, d: span, h: top } : { x: it.u || 0, y: P0, z: V, w: span, d: 2, h: top };
    }
    var s = dims(it, mdl), w = s[0], d = s[1], h = 1;
    (mdl.parts || []).forEach(function (p) { h = Math.max(h, p[2] + p[5]); });
    if (mdl.img) h = Math.max(4, Math.round(mdl.img.h || 16));
    if (mdl.pack) h = Math.max(2, (mdl.pack.vars[varIndex(it, mdl)] || {}).hh || h);
    if (mdl.stair) h = Math.max(4, (R ? levelZ(R, (it.f || 0) + 1) : 32) - zOf(it));
    return { x: (it.x || 0) * T, y: (it.y || 0) * T, z: zOf(it), w: w * T, d: d * T, h: mdl.kind === 'floor' ? 1 : h };
  }
  function groundOf(R, it, m) {
    var s = dims(it, m), g = levelZ(R, it.f || 0), x0 = it.x || 0, y0 = it.y || 0;
    for (var y = Math.floor(y0); y < Math.ceil(y0 + s[1] - 1e-6); y++) for (var x = Math.floor(x0); x < Math.ceil(x0 + s[0] - 1e-6); x++) g = Math.max(g, groundAt(R, it.f || 0, x, y));
    return g;
  }
  /** 층에 따라 실제 높이: 0 바닥재 = 바닥 / 1 가구 = 바닥 + 미세 / 2 소품 = 아래 가구 윗면 + 미세 */
  function layout(items, assets, R) {
    var info = items.map(function (it) { var m = modelOf(it.m, assets); return { it: it, m: m, lv: levelOf(it, m) }; });
    info.forEach(function (o) {
      if (!o.m || o.m.wall) return;
      var g = R ? groundOf(R, o.it, o.m) : 0;
      o.g = g;
      var lift = o.m.kind === 'hang' && o.it.lift == null ? hangLift(R) : (o.it.lift || 0);
      setZ(o.it, o.lv === 0 ? g : g + lift);
    });
    info.forEach(function (o) {
      if (!o.m || o.m.wall || o.lv !== 2) return;
      // 받침: 바닥에 놓인 가구 위. 그런 가구가 없을 때만 벽걸이(선반 등) 위 (조리대 위 물건이 윗장 꼭대기로 올라가지 않게)
      var a = footprint(o.it, o.m), top = o.g || 0, topHang = null;
      info.forEach(function (p) {
        if (p === o || !p.m || p.m.wall || p.lv !== 1 || (p.it.f || 0) !== (o.it.f || 0)) return;
        var b = footprint(p.it, p.m);
        if (!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d)) return;
        if (!canHold(p.m)) return;
        if (p.m.kind === 'hang') topHang = Math.max(topHang || 0, b.z + b.h);
        else top = Math.max(top, topOf(p.m, b));
      });
      if (top === (o.g || 0) && topHang != null) top = topHang;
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
    this.showTo = 99;            // 편집기: 이 층까지만 그림
    this.imgs = {};
    this.set(data);
  }
  Room.prototype.set = function (data) {
    this.data = data;
    registerPacks(data.packs);
    var R = this.room = norm(data.room);
    var k = this.k = (R.base === 64 ? 2 : 1);
    var top = (R.wh || 32) * R.floors + STEP[2] + 10, pad = 6;
    this.ox = (R.d * T * 2 + pad + 6) * k;
    this.oy = (top * 2 + pad) * k;
    var W0 = this.W, H0 = this.H;
    this.W = ((R.w + R.d) * T * 2 + pad * 2 + 12) * k;
    this.H = ((R.w + R.d) * T + top * 2 + 6 * 2 + pad * 2) * k;
    this._st = null; this._nav = null;
    // 크기가 그대로면 버퍼를 다시 만들지 않음 (편집기에서 칠하기 · 벽 그리기를 할 때마다 불림 — 매번 만들면 버벅임)
    if (this.px && W0 === this.W && H0 === this.H) { this.wList = null; this.loadImages(); return; }
    this.cv.width = this.W; this.cv.height = this.H;
    this.img = this.ctx.createImageData(this.W, this.H);
    this.px = new Uint32Array(this.img.data.buffer);
    this.id = new Int16Array(this.W * this.H);     // 가구 번호 + 1 (클릭 판정)
    this.pid = new Int32Array(this.W * this.H);    // 상자를 그린 순서 (외곽선: 먼저 그린 것과의 경계)
    this.grp = new Int32Array(this.W * this.H);    // 묶음: 같은 높이의 바닥끼리·같은 벽끼리는 선을 긋지 않음
    this.face = new Uint8Array(this.W * this.H);   // 1 윗면 2 왼면 3 오른면 9 그림
    this.tid = new Int32Array(this.W * this.H);    // (층×4096 + 칸) + 1 — 타일 칠하기
    this.wid = new Int32Array(this.W * this.H);    // (층×4096 + 벽 번호) + 1 — 벽 고르기
    this.under = new Uint32Array(this.W * this.H); // 벽에 덮이기 전 픽셀 (열린 문 뒤로 벽 너머를 보여 줌)
    this.dz = new Float32Array(this.W * this.H);    // 깊이 버퍼: 픽셀마다 그려진 면(도형)의 x+y+z (클수록 화면 앞). 순서가 틀려도 앞의 것이 덮이지 않게
    this.sz = new Float32Array(this.W * this.H);
    this.sl = new Int8Array(this.W * this.H);       // 그 픽셀 그림의 층 (-1 = 그림 아님): 층이 다른 그림끼리는 깊이로 가림    // 그림(가구 그림 · 캐릭터)의 깊이: 도형만 이것을 봄 (그림끼리는 정렬 순서대로 — 그림의 상자는 근사치라서)
    this.uset = new Uint8Array(this.W * this.H);
    // 물 픽셀만 따로 다시 칠하기: 칸 좌표(u, v) · 그릴 때 쓴 밝기 배율
    this.wF = new Uint8Array(this.W * this.H); this.wU = new Float32Array(this.W * this.H); this.wV = new Float32Array(this.W * this.H); this.wS = new Float32Array(this.W * this.H); this.wT = new Uint8Array(this.W * this.H);   // wT = 물 종류 (글자 코드)
    this.wList = null;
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
        var w = a.mask ? Math.floor(im.width / 2) : im.width;
        self.imgs[a.id] = { ready: true, w: w, full: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data };
        a.h = Math.round(im.height / 2 / self.k);
        self.render();
      };
      im.src = a.src;
    });
  };
  /** 그림을 다 받은 뒤 다시 그리기: 이 방마다 같은 함수 하나 → 여러 가구가 연달아 도착해도 잠깐 모았다가 한 번만 그림 */
  Room.prototype.later = function () {
    var self = this;
    if (!this._later) this._later = function () {
      if (self._lt) return;
      self._lt = setTimeout(function () { self._lt = 0; self.render(); }, 30);
    };
    return this._later;
  };
  Room.prototype.P = function (x, y, z) { var k = this.k; return [this.ox + (x - y) * 2 * k, this.oy + (x + y) * k - z * 2 * k]; };
  Room.prototype.unproject = function (px, py, z) {
    var k = this.k, a = (px - this.ox) / (2 * k), b = (py - this.oy) / k + 2 * (z || 0);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  /** 시간대(day · evening · night)와 날씨(clear · cloudy · rain · snow). 시간대 auto = 방문자 시각 (17시 저녁, 19시~6시 밤) */
  Room.prototype.mood = function () {
    var R = this.room, t = R.time, h = new Date().getHours();
    var time = t === 'day' || t === 'evening' || t === 'night' ? t : (h >= 19 || h < 6 ? 'night' : h >= 17 ? 'evening' : 'day');
    return { time: time, weather: R.weather === 'cloudy' || R.weather === 'rain' || R.weather === 'snow' ? R.weather : 'clear' };
  };
  Room.prototype.isNight = function () { return this.mood().time === 'night'; };
  /** 창밖 하늘: night · evening · grey(흐림·비) · null(맑은 낮 = 그림 그대로) */
  Room.prototype.sky = function () {
    var m = this.mood();
    return m.time === 'night' ? 'night' : m.time === 'evening' ? 'evening' : m.weather !== 'clear' ? 'grey' : null;
  };

  /* ---------- 물: 여러 방향 물결이 겹치고, 커서가 지나가면 물이 밀려 물결이 퍼짐 (WATER.rip = 퍼지는 고리) ---------- */
  var WATER = { now: 0, rip: [] };
  function water(u, v) {
    var t = WATER.now;
    var w = Math.sin(u * 0.55 + t * 1.1) + Math.sin(v * 0.7 - t * 0.8) + 0.7 * Math.sin((u - v) * 0.9 + t * 1.6) + 0.35 * Math.sin((u + v) * 2.1 - t * 2.3), ring = 0;
    for (var i = 0; i < WATER.rip.length; i++) {
      var r = WATER.rip[i], age = t - r.t, dx = u - r.u, dy = v - r.v, d = Math.sqrt(dx * dx + dy * dy), dd = d - age * r.sp;
      if (dd > -5 && dd < 5) ring += r.a * Math.max(0, 1 - age / r.life) * Math.cos(dd * 1.5) * Math.exp(-dd * dd / 5);
      if (d < 6 && age < 0.5) w += r.a * 0.6 * (1 - age * 2) * Math.sin(dx * 2.3 + dy * 1.7 + t * 9);   // 밀린 자리: 잘게 흐트러짐
    }
    // 퍼지는 고리: 밝은 물마루 줄 + 바로 안쪽 어두운 골 (도트로 또렷하게)
    if (ring > 0.7) return 1.38;
    if (ring < -0.6) return 0.82;
    w += ring;
    if (w > 2.1) return 1.3;          // 반짝이는 물마루
    if (w > 1.25) return 1.13;
    if (w < -1.7) return 0.86;        // 깊게 패인 골
    if (w < -0.9) return 0.94;
    return 1;   // (예전: 아무 데서나 가끔 밝은 점이 깜빡였음 → 뺌)
  }
  /** 물 종류별 밝기 (c = 재질 글자 코드: w 물 · h 온천 · b 빛나는 물 · x 독). 처음 그릴 때와 물결만 다시 칠할 때(waterTick)가 꼭 같은 식을 써야 함
     — 다르면 가구가 들려 전체를 다시 그리거나 캐릭터 둘레만 다시 그릴 때마다 그 순간만 색이 튐 */
  function waterOf(c, u, v) {
    if (c === 98) return water(u, v) * 1.08;                                                      // 빛나는 물: 조금 더 밝게
    if (c === 120) { var wx = water(u * .7, v * .7); return wx > 1 ? 1 + (wx - 1) * .6 : wx; }  // 독: 느리고 무겁게
    return water(u, v);
  }

  /* ---------- 질감 (바닥·벽만, 가구는 깨끗하게) ---------- */
  function texture(mat, face, u, v, t) {
    var m4 = function (a, n) { return ((a % n) + n) % n; };
    switch (mat) {
      case 'f_p': case 'f_d': {
        var row = Math.floor(v / 4);
        if (m4(v, 4) < 0.5) return 0.88;
        if (m4(u + row * 7, 14) < 0.5 && face === 1) return 0.9;
        return 1;
      }
      case 'wood': case 'woodD': return face !== 1 && m4(v, 3) < 0.5 ? 0.93 : 1;
      case 'f_t': return (m4(u, 4) < 0.5 || m4(v, 4) < 0.5) ? 0.9 : 1;
      case 'f_k': return (Math.floor(u / 4) + Math.floor(v / 4)) % 2 ? 0.93 : 1.02;
      case 'f_s': case 'we': case 'stone': {
        var cy = Math.floor(v / 4), cx = Math.floor(u / 4 + (cy % 2) * 0.5);
        var edge = m4(u + (cy % 2) * 2, 4) < 0.5 || m4(v, 4) < 0.5;
        return edge ? 0.8 : 0.94 + hash(cx, cy) * 0.1;
      }
      case 'f_c': return m4(u, 8) < 0.5 || m4(v, 8) < 0.5 ? 0.92 : 1;
      case 'f_g': { var n = hash(Math.floor(u * 2), Math.floor(v * 2)); return n < 0.1 ? 0.86 : n > 0.92 ? 1.1 : 1; }
      case 'f_w': case 'f_h': case 'f_b': case 'f_x': return waterOf(mat.charCodeAt(2), u, v);
      case 'f_f': { var nf = hash(Math.floor(u * 2), Math.floor(v * 2)); return nf < 0.1 ? 0.86 : nf > 0.92 ? 1.1 : 1; }
      case 'f_o': return hash(Math.floor(u * 2), Math.floor(v * 2)) < 0.06 ? 0.92 : 1;
      case 'wb': return m4(u, 4) < 2 ? 0.96 : 1;                                             // 줄무늬 벽지
      case 'wc': { var r = Math.floor(v / 3); return (m4(v, 3) < 0.5 || m4(u + (r % 2) * 3, 6) < 0.5) ? 0.82 : 1; } // 벽돌
      case 'wd': return m4(u, 4) < 0.5 ? 0.86 : 1;                                           // 나무 판넬
      case 'glass': return m4(u + v, 6) < 1.2 ? 1.14 : 1;
      case 'straw': return m4(v, 2) < 0.5 ? 0.94 : 1;
      default: return 1;
    }
  }

  /* ---------- 깊이 (z-buffer) ----------
     시선 방향은 (1,1,1): 화면 한 점을 지나는 세계의 직선 위에서 x+y+z 가 클수록 화면 앞.
     화면 픽셀 (px, py) → A = x − y, B = x + y − 2z (단위 좌표). 직선 위의 점은 s = x + y 로 매기면 깊이 D = 1.5·s − B/2
     - 상자 면: 면의 평면(z · y · x 가 일정)으로 s 를 구함 (poly 의 pl)
     - 그림 가구: 차지한 상자에서 시선이 처음 닿는 면 (앞의 세로면 · 윗면), 상자 위로 솟은 부분은 앞 세로면을 위로 늘인 것
     - 캐릭터: 발 가운데를 지나 화면을 마주 보는 세로판 (x + y 일정)
     - 일반 벽: '잘라 보이는 벽' 관례(가구 앞의 벽도 가구를 가리지 않음)를 지키려고 깊이를 남기지 않음 → 나중에 그린 것이 덮음 */
  var DZ_EPS = .6;   // 이만큼 뒤까지는 나중에 그린 것이 이김 (맞닿은 면 · 바닥 위 깔개)
  Room.prototype.scrAB = function (px, py) { return [(px + .5 - this.ox) / (2 * this.k), (py + .5 - this.oy) / this.k]; };
  /** 상자 b 의 그림이 픽셀에서 갖는 깊이 */
  Room.prototype.boxDepth = function (b, px, py) {
    var q = this.scrAB(px, py), A = q[0], B = q[1];
    var sv = Math.min(2 * (b.x + b.w) - A, 2 * (b.y + b.d) + A), st = 2 * (b.z + b.h) + B, lo = Math.max(2 * b.x - A, 2 * b.y + A);
    var s2 = st >= sv ? sv : st >= lo ? st : sv;   // 앞 세로면 · 윗면 · (상자 위로 솟음) 앞 세로면을 위로
    // 그림이 상자 아래(앞쪽 바닥 쪽)로 삐져나온 픽셀: 상자 바닥 높이의 면으로 → 받치는 바닥 · 가구 윗면보다 뒤로 가지 않음
    if ((s2 - B) / 2 < b.z) s2 = 2 * b.z + B;
    return 1.5 * s2 - B / 2;
  };
  /** 깊이 시험 (도형): 앞에 도형이나 그림이 이미 있으면 false. 통과하면 깊이를 남김 (keep = 남기지 않음) */
  Room.prototype.ztest = function (kk, D, keep) {
    if (D < Math.max(this.dz[kk], this.sz[kk]) - DZ_EPS) return false;
    if (!keep) { this.dz[kk] = D; this.sz[kk] = -1e9; this.sl[kk] = -1; }
    return true;
  };
  /** 깊이 시험 (그림): 앞의 도형을 봄. 같은 층 그림끼리는 그리는 순서대로 덮고, 층이 다른 그림(아래층 가구가 위층 바닥 앞에 섬 등)은 깊이로 */
  Room.prototype.ztestS = function (kk, D, keep, L) {
    if (D < this.dz[kk] - DZ_EPS) return false;
    var pl = this.sl[kk];
    if (pl >= 0 && pl !== (L || 0) && D < this.sz[kk] - 2) return false;
    if (!keep) { this.sz[kk] = D; this.sl[kk] = L || 0; }
    return true;
  };

  // 볼록 다각형 채우기 (픽셀 중심 판정) + 질감 + 깊이(pl = { f: 1 윗면 z | 2 앞면 y | 3 옆면 x, c: 그 값 }, ids.weak = 깊이 없이 덮어씀)
  Room.prototype.poly = function (pts, rgb, ids, face, tex, pl) {
    if (this._fx && this._fx(ids)) return;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, i;
    for (i = 0; i < pts.length; i++) { x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]); y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.W - 1, Math.ceil(x1)); y1 = Math.min(this.H - 1, Math.ceil(y1));
    var CL = this.C;
    if (CL) { x0 = Math.max(x0, CL.x0); y0 = Math.max(y0, CL.y0); x1 = Math.min(x1, CL.x1); y1 = Math.min(y1, CL.y1); if (x1 < x0 || y1 < y0) return; }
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
        var c = rgb, isW = false;
        if (tex) {
          // 면 위 단위 좌표. 떠오른 가구(dy)는 원래 자리 기준으로 계산 → 질감이 가구와 같이 움직임
          var A = (cx - this.ox) / (2 * k), B = (cy - this.oy) / k - (tex.dy || 0), u, v;
          if (face === 1) { u = (A + B + 2 * tex.z) / 2; v = (B + 2 * tex.z - A) / 2; }
          else if (face === 2) { u = A + tex.y; v = (u + tex.y - B) / 2; }
          else { u = tex.x - A; v = (tex.x + u - B) / 2; }
          if (tex.sample) { var col = tex.sample(face, u, v); if (col) c = col; }
          else {
            if (face === 1 && tex.alongY) { var sw = u; u = v; v = sw; }
            // 바닥 무늬는 윗면에만 (옆면에 칸마다 줄이 찍혀 계단처럼 보이지 않게)
            var s = /^f_/.test(tex.mat) && face !== 1 ? 1 : texture(tex.mat, face, u, v, this.t);
            if (s !== 1) c = mul(rgb, s);
            if (face === 1 && /^f_[wbxh]$/.test(tex.mat)) { isW = true; var wu = u, wv = v, ws = s, wt = tex.mat.charCodeAt(2); }
            // 꽃밭: 잔디 사이사이 흰 꽃 (칸마다 정해진 자리 — 다시 그려도 그대로), 가끔 노란 꽃술
            if (tex.mat === 'f_f' && face === 1) {
              var fu = Math.floor(u / 1.5), fv = Math.floor(v / 1.5), fh = hash(fu * 3 + 7, fv * 5 + 1);
              if (fh > .8) {   // 이 칸에 꽃: 꽃잎(마름모) + 가운데 노란 꽃술
                var lu = u / 1.5 - fu - .5, lv = v / 1.5 - fv - .5, dd = Math.abs(lu) + Math.abs(lv);
                if (dd < .14) c = [246, 206, 84];
                else if (dd < .42) c = Math.abs(lu) < .1 || Math.abs(lv) < .1 || dd < .3 ? [252, 250, 244] : c;
              }
            }
          }
        }
        var kk = y * this.W + x, A = 255;
        if (pl && !ids.weak) {
          var qa = (cx - this.ox) / (2 * k), qb = (cy - this.oy) / k - (pl.dy || 0), D;
          if (pl.f === 1) D = qb + 3 * pl.c;
          else if (pl.f === 2) { var xx2 = qa + pl.c; D = xx2 + pl.c + (xx2 + pl.c - qb) / 2; }
          else { var yy3 = pl.c - qa; D = pl.c + yy3 + (pl.c + yy3 - qb) / 2; }
          if (!this.ztest(kk, D, tex && tex.alpha != null && typeof tex.alpha !== 'function' && tex.alpha < 1)) continue;
        } else if (ids.weak) { this.dz[kk] = -1e9; this.sz[kk] = -1e9; this.sl[kk] = -1; }
        // 물 픽셀 표시는 깊이 검사를 통과한 뒤에만 (뒤에 가려진 물이 앞 픽셀의 물결 자리 · 밝기를 덮어쓰지 않게)
        if (isW) { this.wF[kk] = 1; this.wU[kk] = wu; this.wV[kk] = wv; this.wS[kk] = ws; this.wT[kk] = wt; } else this.wF[kk] = 0;
        if (ids.wall && !this.uset[kk]) { this.uset[kk] = 1; this.under[kk] = this.px[kk]; }
        // 반투명 면 (유리 벽): 뒤에 이미 그린 것과 섞음, 뒤가 비었으면 반투명 그대로
        if (tex && tex.alpha != null) {
          var al = typeof tex.alpha === 'function' ? tex.alpha(face, u, v) : tex.alpha;
          if (al <= 0) continue;
          if (al < 1) {
            var o0 = this.px[kk];
            if (o0 >>> 24) c = mix([o0 & 255, o0 >> 8 & 255, o0 >> 16 & 255], c, al);
            else A = Math.round(al * 255);
          }
        }
        this.px[kk] = (A << 24 >>> 0) | (c[2] << 16) | (c[1] << 8) | c[0];
        this.id[kk] = ids.item; this.pid[kk] = ids.part; this.grp[kk] = ids.grp || ids.part; this.face[kk] = face; this.tid[kk] = ids.tile || 0; this.wid[kk] = ids.wall || 0;
      }
    }
  };
  /** 상자. skip.l / skip.r 이면 그 옆면을 그리지 않음 (벽 이음매 없애기) */
  Room.prototype.box = function (b, rgb, ids, dy, mat, skip) {
    var P = this.P.bind(this), x = b.x, y = b.y, z = b.z, w = b.w, d = b.d, h = b.h, k = this.k;
    var sh = function (p) { return [p[0], p[1] + (dy || 0) * k]; };
    var tx = function (o) { if (!mat) return null; if (typeof mat === 'object') { o.mat = mat.mat; o.sample = mat.sample; o.alpha = mat.alpha; } else o.mat = mat; o.dy = dy || 0; return o; };
    if (h > 0) {
      if (!(skip && skip.l)) this.poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), mul(rgb, .88), ids, 2, tx({ y: y + d }), { f: 2, c: y + d, dy: dy || 0 });
      if (!(skip && skip.r)) this.poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)].map(sh), mul(rgb, .76), ids, 3, tx({ x: x + w }), { f: 3, c: x + w, dy: dy || 0 });
    }
    this.poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)].map(sh), rgb, ids, 1, tx({ z: z + h, alongY: d > w }), { f: 1, c: z + h, dy: dy || 0 });
  };

  /** 그리기. clip = [x0, y0, x1, y1] 이면 그 사각형 안만 다시 그림 (움직이는 가구 둘레만 — 나머지 픽셀은 그대로) */
  Room.prototype.render = function (clip) {
    if (this.fade && !this._pass) return this.renderFaded();
    var R = this.room, self = this, MU = musicApi();
    var Cin = clip ? { x0: Math.max(0, clip[0] | 0), y0: Math.max(0, clip[1] | 0), x1: Math.min(this.W - 1, clip[2] | 0), y1: Math.min(this.H - 1, clip[3] | 0) } : null;
    if (Cin && (Cin.x1 < Cin.x0 || Cin.y1 < Cin.y0)) return;
    // 부분 다시 그리기: 둘레를 조금 넓혀 그린 뒤(테두리 · 둥글리기 · 바깥선이 이웃 픽셀을 새 값과 비교하게) 화면엔 안쪽만 내보내고,
    // 넓힌 둘레는 그리기 전 상태로 되돌림 (그대로 두면 낡은 이웃과 비교한 가짜 선이 사각형 경계에 남음 — 캐릭터가 지나간 자리의 선)
    var C = null, snap = null;
    if (Cin) {
      var M = 4 * this.k;
      C = { x0: Math.max(0, Cin.x0 - M), y0: Math.max(0, Cin.y0 - M), x1: Math.min(this.W - 1, Cin.x1 + M), y1: Math.min(this.H - 1, Cin.y1 + M) };
      snap = this.snapRect(C);
    }
    this.C = C;
    this._an = {};   // 이번에 그리면서 찾은 '움직이는 가구' (프레임 애니메이션·음악·김·zzz·밤의 반짝임)
    this.musicOn = !!(MU && MU.playing && !this.opt.edit);
    WATER.now = performance.now() / 1000;
    this.ripples = (this.ripples || []).filter(function (r) { return WATER.now - r.t < r.life; });
    WATER.rip = this.ripples;
    var tk = this.opt.tokens ? this.opt.tokens() : {};
    var pal = palette(R.palette, tk), md = this.mood(), night = md.time === 'night', lit = md.time !== 'day' || md.weather !== 'clear';   // lit = 조명이 켜짐 (저녁 · 밤 · 흐림 · 비 · 눈)
    // 저녁 · 밤 · 흐림 · 비: 그릴 때는 낮 색 그대로 → 마지막에 색 보정을 씌우고 조명 둘레만 되살림 (gradePass)
    var dark = function (c) { return c; };
    if (C) {
      for (var cy = C.y0; cy <= C.y1; cy++) {
        var a0 = cy * this.W + C.x0, a1 = cy * this.W + C.x1 + 1;
        this.px.fill(0, a0, a1); this.id.fill(0, a0, a1); this.pid.fill(0, a0, a1); this.grp.fill(0, a0, a1); this.face.fill(0, a0, a1);
        this.tid.fill(0, a0, a1); this.wid.fill(0, a0, a1); this.uset.fill(0, a0, a1); this.wF.fill(0, a0, a1); this.wT.fill(0, a0, a1); this.dz.fill(-1e9, a0, a1); this.sz.fill(-1e9, a0, a1); this.sl.fill(-1, a0, a1);
      }
    } else { this.px.fill(0); this.id.fill(0); this.pid.fill(0); this.grp.fill(0); this.face.fill(0); this.tid.fill(0); this.wid.fill(0); this.uset.fill(0); this.wF.fill(0); this.wT.fill(0); this.dz.fill(-1e9); this.sz.fill(-1e9); this.sl.fill(-1); }
    var pidN = 1, WHt = R.wh || 32, maxL = Math.min(R.floors, this.showTo + 1);
    var queue = []; // [칸 합(앞뒤), 층, 순서, 그리기]
    var seeWalls = {};   // 층마다 비치는 벽(유리 · 블라인드 · 반 벽): 가구와 같은 상자 정렬로 앞뒤를 정함 (아래 가구 정렬에 섞음)

    if (!C) this._st = null;   // 계단 목록은 전체를 그릴 때마다 새로 (편집기에서 옮긴 직후에도 맞게)
    // 층계참: 뒤로 오르는 계단의 꼭대기가 닿는 위층 칸. 그 바닥판은 아래층 상자 정렬에서 그림 (landBox[계단 층] = 정렬 상자, landFn = 그리기)
    var landing = {}, landFn = {}, landBox = {}, upPieces = {}, stepBox = {}, hole = this.opt.bare ? {} : stairHoles(R);   // upPieces[층] = 아래층 계단에서 넘어온 맨 윗 난간
    // (여기서는 자리 · 방향만 씀 — 높이를 정하는 layout 전이므로 계단 목록 this.stairs() 를 만들지 않음)
    if (!this.opt.bare) (R.items || []).forEach(function (it) {
      if (!/^s:/.test(it.m || '') || !stairModel(it.m)) return;
      var g = stairGeo(it, R);
      if (!g.neg || g.L + 1 >= maxL) return;
      var cx = g.X / T - (g.ax === 'x' ? 1 : 0), cy = g.Y / T - (g.ax === 'y' ? 1 : 0), key = (g.L + 1) + ':' + cx + ',' + cy;
      if (!tileAt(R, cx, cy, g.L + 1) || landing[key]) return;
      landing[key] = 1;
      var z1 = levelZ(R, g.L + 1);
      (landBox[g.L] = landBox[g.L] || []).push({ x: cx * T, y: cy * T, w: T, d: T, z: z1 - SLAB, h: SLAB, m: {}, it: {}, lv: 1, layer: 0, landing: key,
        pseudo: function () { if (landFn[key]) landFn[key](); } });
    });
    if (!this.opt.bare) {
      for (var L = 0; L < maxL; L++) (function (L) {
        var base = levelZ(R, L), lvRec = R.levels[L];
        // 바닥 타일
        var under = L > 0 ? wallList(R, L - 1) : [], here = L > 0 ? wallList(R, L) : [];
        var upWall = function (s, x, y) { return here.some(function (w) { return !isFence(w.m) && w.s === s && w.x === x && w.y === y; }); };
        for (var y = 0; y < R.d; y++) for (var x = 0; x < R.w; x++) {
          var t = tileAt(R, x, y, L);
          if (!t || hole[L + ':' + x + ',' + y]) continue;   // 계단 구멍
          (function (x, y, t) {
            var H = tileLift(t, L);
            // 위층 바닥판은 아래층 벽 두께만큼 넓혀서 벽 윗면을 덮음 (벽이 뚫고 올라와 보이지 않게)
            // 그 자리에 위층 벽이 서 있으면 넓히지 않음 (넓힌 바닥이 벽 밑동을 톱니처럼 덮어 틈처럼 보임)
            var exL = !upWall('l', x, y) && under.some(function (w) { return !isFence(w.m) && w.s === 'l' && w.x === x && w.y === y; }) ? 2 : 0;
            var exR = !upWall('r', x, y) && under.some(function (w) { return !isFence(w.m) && w.s === 'r' && w.x === x && w.y === y; }) ? 2 : 0;
            // 단차 없는 1층 바닥은 무엇보다 먼저 (겹침 순서를 어떻게 바꿔도 가구를 가리지 않게). 바닥끼리는 앞뒤 순서대로
            // 위층 바닥판은 아래층 무엇보다 나중에 (아래층 캐릭터 · 가구 · 벽 가구가 위층 바닥을 뚫고 나오지 않게)
            var lk = L + ':' + x + ',' + y;
            (landing[lk] ? function (f) { landFn[lk] = f; }
              : t.h > 0 ? function (f) { (stepBox[L] = stepBox[L] || []).push({ x: x * T, y: y * T, z: levelZ(R, L) - (L ? SLAB : 3), w: T, d: T, h: (L ? SLAB : 3) + H, stepTile: true, wkey: x + y, m: {}, it: {}, lv: 1, layer: 0, pseudo: f }); }
              : function (f) { queue.push([L === 0 && t.h <= 0 ? x + y - 1000 : x + y, L, 0, f]); })(function () {
              var c = dark(pal['f_' + t.m] || pal.f_n), ids = { item: 0, part: pidN++, grp: 800000 + L * 100 + H, tile: L * 4096 + y * R.w + x + 1 };
              var mat = 'f_' + t.m;
              // 팩 바닥: 32px 타일의 윗면 마름모(꼭짓점 16,4)를 칸마다 그대로 이어 붙임, 옆면은 타일 두께 색
              var pm = isPackCode(t.m) ? PACK.mats[R.mats[t.m.charCodeAt(0) - 65]] : null;
              if (pm && loadMat(pm, self.later()) && pm._img[0]) {
                // 섞을 타일이 있으면 칸 위치로 정해지는 난수로 골라 씀 (다시 그려도 같은 칸)
                var im = pm.alt && pm._img[1] && hash(x * 7 + L, y * 13 + 5) < (pm.altRate || .3) ? pm._img[1] : pm._img[0], G = TILE[pm.tile] || TILE[32];
                var dd = R.palette === 'token' ? recolor(im, im.ti, tokenTint(im.ti, tk, ['base', 'base-sub', 'text-sub'])) : im.d;
                c = dark(px(im, G.mid[0], G.mid[1], dd) || pal.f_n);
                ids.grp = 810000 + L * 100 + H + t.m.charCodeAt(0) * 1000;
                // 윗면: 타일 마름모의 테두리 안쪽(94%)만 읽어 칸끼리 이음선 없이 이어 붙임
                // 옆면: 타일 그림의 어두운 옆면 대신, 우리 바닥처럼 대표색에 면 밝기(왼 .88 · 오른 .76)
                var tc = c;
                mat = { mat: 'pk', sample: function (face, u, v) {
                  if (face !== 1) return mul(tc, face === 2 ? .88 : .76);
                  var a = m8(u), b = m8(v);
                  var col = px(im, G.cx + 2 * G.s * (a - b) * .94, G.top + G.s * (a + b) * .94 + .3 * G.s, dd);
                  return col ? dark(col) : null;
                } };
              }
              // 앞쪽에 붙은 칸이 같거나 더 높으면 그쪽 옆면은 그리지 않음 (붙은 바닥 사이에 틈·선이 안 생기게)
              var nl = hole[L + ':' + x + ',' + (y + 1)] ? null : tileAt(R, x, y + 1, L), nr = hole[L + ':' + (x + 1) + ',' + y] ? null : tileAt(R, x + 1, y, L);
              var sk = { l: !!nl && tileLift(nl, L) >= H, r: !!nr && tileLift(nr, L) >= H };
              if (L === 0) {
                // 옆면은 앞 칸 바닥 윗면부터만: 단차 타일은 낮은 바닥보다 나중에 그리므로, 땅까지 그리면 앞 칸 바닥을 덮어 앞으로 튀어나와 보임
                // 옆면마다 시작 높이가 다름 (bl · br, 그리지 않는 면은 H). 낮은 쪽 옆면만 아래 토막을 먼저 그리고, 그 위에 본 상자를 얹음 (토막 윗면은 본 상자가 덮음)
                var bl = sk.l ? H : Math.max(-3, nl ? tileLift(nl, 0) : -3), br = sk.r ? H : Math.max(-3, nr ? tileLift(nr, 0) : -3);
                var lo = Math.min(bl, br), hi = Math.max(bl, br);
                if (lo >= H) self.box({ x: x * T, y: y * T, z: -3, w: T, d: T, h: 3 + H }, c, ids, 0, mat, sk);   // 옆면 없음: 윗면만
                else if (hi >= H || lo === hi) self.box({ x: x * T, y: y * T, z: lo, w: T, d: T, h: H - lo }, c, ids, 0, mat, sk);
                else {
                  self.box({ x: x * T, y: y * T, z: lo, w: T, d: T, h: hi - lo }, c, ids, 0, mat, { l: bl !== lo, r: br !== lo });
                  self.box({ x: x * T, y: y * T, z: hi, w: T, d: T, h: H - hi }, c, ids, 0, mat, sk);
                }
              }
              else self.box({ x: x * T - exL, y: y * T - exR, z: base - SLAB, w: T + exL, d: T + exR, h: SLAB + H }, c, ids, 0, mat, sk);
            });
          })(x, y, t);
        }
        // 벽: 같은 재질·높이가 이어지면 이음 면을 그리지 않음. 울타리는 기둥 + 가로대
        var walls = wallList(R, L), ceil = levelZ(R, L) + WHt;
        walls.forEach(function (wl, i) {
          if (wl.x > R.w || wl.y > R.d) return;
          var gz = wallGround(R, L, wl), mat = 'w' + (WALLS[wl.m] ? wl.m : 'a');
          if (isFence(wl.m)) {
            // 울타리 (벽 한 칸 = T 단위 길이). 이어진 울타리끼리는 끝 기둥을 한 번만
            //  f 나무(목장): 굵은 기둥 + 가로 널 세 줄 · j 철제: 가는 세로 살 · 위아래 가로대 · 굵은 기둥 끝 구슬 · 가운데 소용돌이
            //  k 흰 원목: 끝이 둥근 널빤지 + 가로대 두 줄 · l 정원: 마름모 격자 + 굵은 양 끝 기둥
            // 울타리는 낮아서 앞뒤가 보임 → 가구와 같은 상자 정렬 (앞 울타리는 뒤 가구의 발을 가림)
            (seeWalls[L] = seeWalls[L] || []).push({ x: wl.s === 'l' ? wl.x * T - 1 : wl.x * T, y: wl.s === 'l' ? wl.y * T : wl.y * T - 1, z: gz,
              w: wl.s === 'l' ? 1.5 : T, d: wl.s === 'l' ? T : 1.5, h: FENCE + 3, wallBox: true, ws: wl.s, seeWall: true, wkey: wl.x + wl.y - 0.5, m: {}, it: {}, lv: 1, layer: 0, pseudo: function () {
              var M = wl.m, c = dark(pal[{ f: 'wf', j: 'wj', k: 'wk', l: 'wl' }[M]] || pal.wood), ids = { item: 0, part: pidN++, grp: 700000 + L, wall: L * 4096 + i + 1 }, isL = wl.s === 'l';
              var bx = isL ? wl.x * T - 1 : wl.x * T, by = isL ? wl.y * T : wl.y * T - 1;
              var seg = function (o, z, len, th, h, col, tex) {   // 울타리 줄을 따라 o 에서 len 길이, 높이 z~z+h
                self.box({ x: isL ? bx : bx + o, y: isL ? by + o : by, z: gz + z, w: isL ? th : len, d: isL ? len : th, h: h }, col, ids, 0, tex || null);
              };
              // 이어진 같은 울타리: 종류 · 방향이 같고 서 있는 높이도 같아야 (단차로 높이가 다르면 끊긴 것 → 양쪽에 기둥)
              var same = function (d) { return walls.some(function (o) { return o.m === M && o.s === wl.s && o.x === wl.x + (isL ? 0 : d) && o.y === wl.y + (isL ? d : 0) && wallGround(R, L, o) === gz; }); };
              var post = function (o, w, h, col, th) { seg(o, 0, w, th || 1.5, h, col); };
              // 기둥은 이어진 같은 울타리의 시작 · 끝에만, 가운데는 가로대 · 살 · 격자로 채움 (칸끼리 끊김 없이)
              var head = !same(-1), tail = !same(1);
              if (M === 'f') {                                   // 나무: 목장 울타리 (가로 널 세 줄)
                // 가로 널 세 줄 먼저, 기둥은 그 위에 (널을 감싸는 두께) → 칸마다 · 끊긴 양 끝마다 기둥이 또렷이 (칸 하나짜리도 양쪽에)
                [1.5, 3.8, 6.1].forEach(function (z) { self.box({ x: isL ? bx - .3 : bx, y: isL ? by : by - .3, z: gz + z, w: isL ? .5 : T, d: isL ? T : .5, h: 1.2 }, c, ids, 0, 'wood'); });
                var wp = function (o) { self.box({ x: isL ? bx - .6 : bx + o, y: isL ? by + o : by - .6, z: gz, w: isL ? 1.4 : 1.2, d: isL ? 1.2 : 1.4, h: FENCE + .8 }, mul(c, .94), ids, 0, null); };
                wp(0);
                if (tail) wp(T - 1.2);
              } else if (M === 'j') {                            // 철제: 세로 막대만 (위아래 가는 가로대로 묶음)
                var hi = mix(c, [255, 255, 255], .25), H = FENCE + 2;
                seg(0, 1, T, .5, .5, c); seg(0, H - 1.5, T, .5, .5, c);
                for (var p = head ? 2 : 0; p < (tail ? T - 1.5 : T); p += 2) seg(p, 0, .4, .5, H - .5, c);
                if (head) { post(0, 1.2, H + .3, c); seg(.1, H + .3, 1, 1, .9, hi); }       // 끝 기둥 + 구슬
                if (tail) { post(T - 1.2, 1.2, H + .3, c); seg(T - 1.1, H + .3, 1, 1, .9, hi); }
              } else if (M === 'k') {                            // 흰 원목: 얇은 널빤지 사이로 틈
                var sh = mul(c, .9);
                seg(0, 2, T, .5, .8, sh); seg(0, FENCE - 1.5, T, .5, .8, sh);
                for (var p2 = .5; p2 < T; p2 += 2.5) {
                  self.box({ x: isL ? bx - .3 : bx + p2, y: isL ? by + p2 : by - .3, z: gz, w: isL ? .5 : 1.4, d: isL ? 1.4 : .5, h: FENCE }, c, ids, 0, null);
                  self.box({ x: isL ? bx - .3 : bx + p2 + .35, y: isL ? by + p2 + .35 : by - .3, z: gz + FENCE, w: isL ? .5 : .7, d: isL ? .7 : .5, h: .7 }, c, ids, 0, null);   // 둥근 끝
                }
              } else {                                            // 정원: 마름모 격자 (한 겹 · 칸끼리 이어짐)
                var lat = dark([248, 246, 240]), dkw = lat;   // 정원 울타리: 전부 흰색
                self.box({ x: isL ? bx : bx, y: isL ? by : by, z: gz + .5, w: isL ? .3 : T, d: isL ? T : .3, h: FENCE - .5 },
                  lat, ids, 0, { mat: 'lat', sample: function () { return lat; },
                    // 칸 좌표가 아니라 울타리 줄 전체 좌표로 무늬 → 이웃 칸과 이어짐. 옆 · 윗면(두께)은 그리지 않음
                    alpha: function (face, u, v) {
                      if (face !== (isL ? 3 : 2)) return 0;
                      var a = mod(u + v * 1.6, 3), b2 = mod(u - v * 1.6, 3); return a < 1 || b2 < 1 ? 1 : 0;
                    } });
                if (head) post(0, .8, FENCE + .6, dkw, .8);                              // 얇은 양 끝 기둥 (위 막대 없음)
                if (tail) post(T - .8, .8, FENCE + .6, dkw, .8);
              }
            } });
            return;
          }
          // 잘라 보이는 벽: 벽의 앞쪽 칸(방 쪽)에 바닥이 없는 벽 = 방 앞 가장자리의 벽. 그 뒤의 가구를 가리지 않게 맨 먼저 그림
          //   앞 칸에 바닥이 있는 벽(뒷벽 · 방 안쪽 벽)은 가구와 같은 상자 정렬 → 벽 뒤 가구는 가려지고 벽 앞 가구는 벽을 덮음
          var cutAway = !tileAt(R, wl.x, wl.y, L);
          // 벽 꼭대기 = 이 층 천장. 위층 바닥이 덮는 칸이면 바닥판 아래까지만 (바닥판이 벽 윗면을 덮음)
          var covered = L + 1 < R.floors && !!tileAt(R, wl.x, wl.y, L + 1);
          var hh = Math.max(2, (covered ? ceil - SLAB : ceil) - gz);
          if (wl.m === 'i') hh = Math.max(2, Math.round(hh / 2));   // 반 벽
          var nb = function (dx, dy) {
            return walls.some(function (o) {
              // 재질이 달라도 높이가 같으면 이어진 벽 (재질이 바뀌는 곳에 끝면이 세로 띠로 보이지 않게)
              return o.s === wl.s && o.x === wl.x + dx && o.y === wl.y + dy && !isFence(o.m) && wallGround(R, L, o) === gz
                && (L + 1 < R.floors && !!tileAt(R, o.x, o.y, L + 1)) === covered;
            });
          };
          // ㄱ 모서리: 오른쪽 벽(r)의 시작 꼭짓점에 왼쪽 벽(l)이 닿으면, 두 벽 두께가 만나는 빈 사각형의 윗면만 채움.
          // (r 을 늘리면 왼쪽 벽 면 앞으로 튀어나옴 → 두 벽 면이 바닥 모서리와 같은 선에서 만나게)
          var corner = wl.s === 'r' && walls.some(function (o) { return o.s === 'l' && !isFence(o.m) && o.x === wl.x && (o.y === wl.y || o.y === wl.y - 1); });
          // 비치는 벽(유리 · 블라인드 · 반 벽)은 가구와 같은 상자 정렬(depthSort)에 넣어 앞뒤를 정함 → 앞의 유리가 뒤 가구 · 벽에 건 가구를 덮음
          var seeThru = wl.m === 'g' || wl.m === 'h' || wl.m === 'i';
          var wfn = function () {
            // 외곽선 묶음은 재질과 상관없이 층마다 하나 → 재질 경계에 선이 생기지 않음
            var c = dark(pal[mat] || pal.wa), ids = { item: 0, part: pidN++, grp: 900000 + L * 10, wall: L * 4096 + i + 1, weak: cutAway };
            var wm = mat;
            // 팩 벽지: Wall_L/R 32px 타일의 면(한 칸 폭 16px, 높이 20px = 10 단위)을 위에서부터 반복
            var pw = isPackCode(wl.m) ? PACK.walls[R.wmats[wl.m.charCodeAt(0) - 65]] : null;
            if (pw && loadMat(pw, self.later())) {
              var im = pw._img[wl.s === 'l' ? 0 : 1], top = gz + hh, G = TILE[pw.tile] || TILE[32];
              if (im) {
                var wd = R.palette === 'token' ? recolor(im, im.ti, tokenTint(im.ti, tk, ['base', 'base-sub'])) : im.d;
                var md = wl.s === 'l' ? G.wmidL : G.wmidR;
                c = dark(px(im, md[0], md[1], wd) || pal.wa);
                var wc0 = c;
                wm = { mat: 'pk', sample: function (face, u, v) {
                  // 높이 10단위마다 반복: 면의 위 · 아래 끝(두께 줄 · 그림 밖)을 읽지 않게 안쪽 94%만 → 반복 경계에 줄이 생기지 않음
                  var a = m8(u), tt = .3 + ((((top - v) % 10) + 10) % 10) * .94, col;
                  // 방 쪽 면: 타일 양 끝의 어두운 두께 열을 빼고 무늬만 읽어 칸끼리 이어 붙임
                  var span = 2 * G.s * T - 1, off = Math.min(span - 1, Math.floor(span * a / T));
                  if (wl.s === 'l' && face === 3) col = px(im, G.lx - off, G.wy + G.s * a + tt * 2 * G.s, wd);
                  else if (wl.s === 'r' && face === 2) col = px(im, G.rx + off, G.wy + G.s * a + tt * 2 * G.s, wd);
                  // 윗면·끝면: 타일의 어두운 묘사 대신 우리 벽처럼 대표색 + 면 밝기 (윗면은 조금 밝게)
                  else return face === 1 ? mix(wc0, [255, 255, 255], .12) : mul(wc0, .82);
                  return col ? dark(col) : wc0;
                } };
              }
            }
            // 유리 벽 · 블라인드: 틀을 따로 세우지 않고 같은 상자의 면에 칠함 → 틀이 유리와 한 면 (앞으로 튀어나오지 않고, 단차에서도 어긋나지 않음)
            //   벽 면 좌표: 가로(u) = 벽을 따라가는 길이, 세로(v) = 높이 z. 위 · 아래 1단위와 이어진 유리 벽의 양 끝 1단위 = 틀
            //   유리는 뿌옇게 (뒤 가구가 비치되 흐릿하게), 블라인드는 가로 살 사이로 유리
            var glassNext = null;
            if (wl.m === 'g' || wl.m === 'h') {
              var isLw = wl.s === 'l', fr = dark(pal.metal || [167, 175, 179]), glc = mix(c, [236, 246, 250], .45), slat = dark([238, 234, 224]);
              // 이어진 유리: 같은 방향 · 바로 옆 칸 · 천장 높이(2층 아래면 낮아짐)가 같으면 → 바닥 단차가 달라도 틀 없이 이어짐 (아래 틀만 단차를 따라감)
              var topOf = function (o) { return L + 1 < R.floors && !!tileAt(R, o.x, o.y, L + 1) ? ceil - SLAB : ceil; };
              var glassAt = function (d) { return walls.some(function (o) { return (o.m === 'g' || o.m === 'h') && o.s === wl.s && o.x === wl.x + (isLw ? 0 : d) && o.y === wl.y + (isLw ? d : 0) && topOf(o) === topOf(wl); }); };
              glassNext = !glassAt(1) ? null : true;
              var s0 = (isLw ? wl.y : wl.x) * T, e0 = s0 + T, head = !glassAt(-1), tail = !glassAt(1), main = isLw ? 3 : 2, blind = wl.m === 'h';
              var frameAt = function (face, u, v) {
                if (face !== main) return true;                                   // 윗면 · 끝면 = 틀
                return v < gz + 1 || v > gz + hh - 1 || (head && u < s0 + 1) || (tail && u > e0 - 1);
              };
              wm = { mat: 'glass',
                sample: function (face, u, v) {
                  if (frameAt(face, u, v)) return face === 1 ? mix(fr, [255, 255, 255], .15) : fr;
                  if (blind && mod(v, 1.5) < .95) return mul(slat, mod(v, 1.5) < .25 ? .86 : 1);
                  return mod(u + v, 6) < 1.1 ? mix(glc, [255, 255, 255], .35) : glc;   // 사선 반사
                },
                alpha: function (face, u, v) { return frameAt(face, u, v) || (blind && mod(v, 1.5) < .95) ? 1 : .64; } };
            }
            // 끝면: 이어진 벽(유리는 이어진 유리)이 있으면 그리지 않음
            if (wl.s === 'l') self.box({ x: wl.x * T - 2, y: wl.y * T, z: gz, w: 2, d: T, h: hh }, mul(c, 1.08), ids, 0, wm, { l: nb(0, 1) || !!glassNext });
            else {
              if (corner) self.box({ x: wl.x * T - 2, y: wl.y * T - 2, z: gz, w: 2, d: 2, h: hh }, c, ids, 0, wm, { l: true, r: true });
              self.box({ x: wl.x * T, y: wl.y * T - 2, z: gz, w: T, d: 2, h: hh }, c, ids, 0, wm, { r: nb(1, 0) || !!glassNext });
            }
            // (걸레받이는 그리지 않음 — 바닥이 벽에 바로 붙어 보이게)
          };
          if (!cutAway || seeThru) (seeWalls[L] = seeWalls[L] || []).push({ x: wl.s === 'l' ? wl.x * T - 2 : wl.x * T, y: wl.s === 'l' ? wl.y * T : wl.y * T - 2, z: gz,
            w: wl.s === 'l' ? 2 : T, d: wl.s === 'l' ? T : 2, h: hh, pseudo: wfn, seeWall: true, wallBox: true, ws: wl.s, opaque: !seeThru, wkey: wl.x + wl.y - 0.5, m: {}, it: {}, lv: 1, layer: 0 });
          else queue.push([-400, L, wl.x + wl.y + (wl.s === 'r' ? 0.1 : 0), wfn]);   // 잘라 보이는 앞벽: 바닥 다음 · 가구 전에 (앞뒤 순서만 지킴)
        });
      })(L);
    }

    // 가구
    var items = this.room.items, list = [];
    var all = this.ghost ? items.concat([this.ghost]) : items;
    layout(all, this.data.assets, R).forEach(function (o, i) {
      if (!o.m || (o.it.f || 0) >= maxL) return;
      var fp = footprint(o.it, o.m, R);
      fp.i = o.it === self.ghost ? -2 : i; fp.layer = o.it === self.ghost ? 9 : (o.it.layer || 0); fp.it = o.it; fp.m = o.m; fp.lv = o.lv;
      list.push(fp);
    });
    var cellSum = function (fp) { return Math.floor((fp.x + fp.w - 1) / T) + Math.floor((fp.y + fp.d - 1) / T); };
    var overlap = function (a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d; };
    // 팩 가구 그림이 자기 칸 밖으로 나오면(열린 냉장고 문 등) 칸마다 잘라 앞뒤를 따로: 화면 가로(A = x - y)로 자르고,
    //   왼쪽으로 나온 조각은 앞 왼쪽 칸(+y), 오른쪽으로 나온 조각은 앞 오른쪽 칸(+x)에 놓인 것처럼 정렬 (같은 가구라 누르기 · 외곽선은 하나로)
    var packPieces = function (f) {
      var e = f.m.pack;
      if (!e || f.m.wall || e._st !== 2) return [f];
      var vv = e._vars[varIndex(f.it, f.m)];
      if (!vv || !vv.f.length) return [f];
      if (!vv._ext) {
        var lo = Infinity, hi = -Infinity;
        vv.f.concat(vv.h || []).forEach(function (fr) {
          if (!fr || !fr.d) return;
          for (var xx = 0; xx < fr.w; xx++) for (var yy = 0; yy < fr.h; yy++) if (fr.d[(yy * fr.w + xx) * 4 + 3]) { lo = Math.min(lo, xx); hi = Math.max(hi, xx); break; }
        });
        var u = 16 / (e.base || 32);
        vv._ext = lo > hi ? [0, 0] : [(vv.ax - lo) * u, (hi + 1 - vv.ax) * u];   // 기준점(앞 모서리)에서 왼쪽 · 오른쪽으로 그림이 뻗은 길이 (단위)
      }
      var mir = !!f.it.flip, eL = mir ? vv._ext[1] : vv._ext[0], eR = mir ? vv._ext[0] : vv._ext[1];
      var oL = eL - f.w, oR = eR - f.d, A0 = (f.x + f.w) - (f.y + f.d);
      if (oL <= 2 && oR <= 2) return [f];
      var share = { pid: null }, cp = function (b, clip) {
        return { x: b.x, y: b.y, z: f.z, w: b.w, d: b.d, h: f.h, i: f.i, layer: f.layer, it: f.it, m: f.m, lv: f.lv, clipA: clip, share: share, main: f };
      };
      var out = [cp(f, [oL > 2 ? A0 - f.w : -Infinity, oR > 2 ? A0 + f.d : Infinity])];
      if (oL > 2) out.push(cp({ x: f.x, y: f.y + f.d, w: f.w, d: Math.max(2, Math.ceil(oL)) }, [-Infinity, A0 - f.w]));
      if (oR > 2) out.push(cp({ x: f.x + f.w, y: f.y, w: Math.max(2, Math.ceil(oR)), d: f.d }, [A0 + f.d, Infinity]));
      return out;
    };
    if (!C) { this._fps = list; this._nav = null; }   // 캐릭터가 부딪히는 가구 · 길 찾기 이웃 (전체를 그릴 때마다 새로)
    for (var L2 = 0; L2 < maxL; L2++) {
      var mine = list.filter(function (f) { return (f.it.f || 0) === L2; });
      // 층 0 (바닥에 까는 것): 겹친 가구보다 언제나 먼저
      var flat = mine.filter(function (f) { return f.lv === 0 && !f.m.wall; });
      // 깔개(러그 등)는 바닥과 같음: 그 층의 가구 · 캐릭터보다 언제나 먼저 (바닥 타일 다음). 깔개끼리는 앞뒤 순서대로
      flat.forEach(function (fp) { fp.key = cellSum(fp) - 500; queue.push([fp.key, L2, 1 + fp.layer * 0.01, drawItem(fp)]); });
      var last = -Infinity, keyed = [], pend = [];
      var extra = (seeWalls[L2] || []).slice();
      var chars = self.charBoxes(L2);   // 그 층에 있는 캐릭터: 가구 순서를 정한 뒤 그 사이에 끼워 넣음 (아래)
      // 한 층의 가구 · 비치는 벽 · 캐릭터 · 계단 디딤을 한 번에 상자 정렬 → 그 순서 그대로 그림 (순서 값은 뒤로 갈수록 커지게만 맞춤)
      //   계단은 디딤마다 따로 (캐릭터가 중간에 서면 앞 디딤이 가리고 뒤 디딤은 가려지게)
      //   뒤로 오르는 계단이 닿는 위층 칸(층계참)의 바닥판도 이 정렬에 (바닥판 옆면이 계단 꼭대기 · 난간을 덮지 않고, 그 아래 캐릭터는 바닥판에 가려지게)
      var group = (landBox[L2] || []).concat(upPieces[L2] || [], stepBox[L2] || []);
      mine.forEach(function (f) {
        if (f.lv === 0 && !f.m.wall) return;
        if (!f.m.stair) { packPieces(f).forEach(function (pc) { group.push(pc); }); return; }
        stairPieces(f).forEach(function (pc) { if (pc.up) (upPieces[L2 + 1] = upPieces[L2 + 1] || []).push(pc); else group.push(pc); });
      });
      depthSort(group.concat(extra)).forEach(function (fp, n) {
        var key;
        // 순서 값은 상자 정렬 순서를 그대로 따르되(뒤로 갈수록 커지게만), 바닥 타일(x+y) 과 섞이는 기준은 맨 앞 칸
        if (fp.seeWall) key = fp.wkey;
        else if (fp.stepTile) key = fp.wkey;
        else if (fp.m.wall) key = Math.floor(fp.x / T) + Math.floor(fp.y / T) - 0.4;
        else {   // 바닥 가구 · 캐릭터
          key = fp.isChar ? fp.wkey : cellSum(fp);
          // 깔개 위에 놓인 것 · 깔개 위에 선 캐릭터는 깔개 뒤에
          flat.forEach(function (c) { if (overlap(fp, c)) key = Math.max(key, c.key); });
          // 가구 위 소품(층 2)은 받치는 가구 뒤에
          if (fp.lv === 2) keyed.forEach(function (o) { if (o.lv === 1 && !o.isChar && !o.seeWall && overlap(fp, o)) key = Math.max(key, o.key); });
        }
        key = Math.max(key, last); last = key; fp.key = key; keyed.push(fp);
        // 겹침 순서(편집기 '앞으로 / 뒤로'): 한 단계마다 칸 하나만큼 확실히 앞뒤로 (자동 순서보다 우선) — 단 아래에서 앞에 있는 비치는 벽은 넘지 않음
        pend.push({ k: key, fp: fp, wall: fp.seeWall ? 1 : 0, layer: fp.seeWall || fp.isChar || fp.stepTile ? 0 : (fp.layer || 0), pr: 4 + n * 0.0001, fn: fp.pseudo || drawItem(fp) });
      });
      // 겹침 순서(편집기 '앞으로 / 뒤로')는 벽을 넘지 못함: 앞에 있는 벽보다 앞으로 못 가고, 뒤에 있는 벽(문이 걸린 벽 등) 뒤로 못 감
      var cap = Infinity, floorK = -Infinity, pi, e;
      for (pi = 0; pi < pend.length; pi++) { e = pend[pi]; if (e.wall) floorK = e.k; else e.floorK = floorK; }
      for (pi = pend.length - 1; pi >= 0; pi--) {
        e = pend[pi];
        if (e.wall) { cap = Math.min(cap, e.k); e.fk = e.k; queue.push([e.k, L2, e.pr, e.fn]); continue; }
        var kk2 = e.k + e.layer * 1.01;
        if (e.layer > 0 && kk2 >= cap) kk2 = Math.max(e.k, cap - 0.01);
        if (e.layer < 0 && kk2 <= e.floorK) kk2 = Math.min(e.k, e.floorK + 0.01);
        e.fk = kk2;
        queue.push([kk2, L2, e.pr, e.fn]);
      }
      // 캐릭터 끼워 넣기: 캐릭터보다 뒤인 것들의 마지막 순서 값과 앞인 것들의 첫 순서 값 사이 (가구끼리의 순서는 캐릭터가 어디 있든 그대로
      //   — 캐릭터를 같은 정렬에 넣으면 순서 값이 앞에서부터 밀려 멀리 있는 가구까지 앞뒤가 바뀌고, 부분 다시 그리기에서 그 자리만 낡아 깜박임)
      //   기준점: 가구는 맨 앞(하단) 칸(cellSum), 캐릭터는 발이 딛고 있는 칸 + 칸 안에서 앞쪽으로 나온 정도. 상자로 분명히 갈리는 앞뒤는 넘지 않게 그 사이로 맞춤
      chars.sort(function (a, b) { return (a.x + a.y) - (b.x + b.y); }).forEach(function (cb, ci) {
        var lo = -Infinity, hi = Infinity, fx = cb.x + cb.w / 2, fy = cb.y + cb.d / 2;
        var tb = cb.tile;
        pend.forEach(function (e) {
          // 같은 칸에 걸친 것(계단 디딤 · 깔개 위 가구 등)은 발 위치로 세밀하게, 다른 칸의 것은 칸 상자로
          var f = e.fp, same = f.x < tb.x + tb.w && f.x + f.w > tb.x && f.y < tb.y + tb.d && f.y + f.d > tb.y;
          var o = order(f, same ? cb : tb);
          if (o < 0) lo = Math.max(lo, e.fk); else if (o > 0) hi = Math.min(hi, e.fk);
        });
        var piv = Math.floor(fx / T) + Math.floor(fy / T) + (m8(fx) + m8(fy)) / (2 * T) * .9;   // 딛고 있는 칸
        var ck = hi > lo ? Math.max(lo + 0.001, Math.min(hi - 0.001, piv)) : lo + 0.002;
        if (ck === -Infinity || ck === Infinity) ck = piv;
        queue.push([ck + ci * 1e-5, L2, 4.5 + ci * 0.0001, cb.pseudo]);
      });
    }
    function drawItem(fp) {
      return function () {
        var it = fp.it, m = fp.m, id = fp.i + 1, dy = -(self.lift[fp.i] || 0);
        // 음악 재생 중: 연결된 가구가 박자에 맞춰 '둠 둠' 통통 튐
        if (self.musicOn && fp.i >= 0 && isMusic(it, m)) { dy -= self.t % 2 ? 0 : 1; self._an[fp.i] = self._an[fp.i] || 1; }
        if (fp.i === -2) id = -1;
        // 조명은 밤에도 어두워지지 않음 (불이 켜진 채로)
        if (m.pack) {
          var pp0 = fp.share ? (fp.share.pid != null ? fp.share.pid : (fp.share.pid = pidN++)) : pidN++;   // 잘린 조각끼리는 같은 번호 (외곽선 · 누르기)
          self.blitPack(it, m, fp, id, dy, pp0, fp.i, m.pack.glow ? null : dark);
          if (fp.main) { fp.main._px = fp._px; fp.main._py = fp._py; }
          return;
        }
        fp._py = null;
        if (m.img) { self.blit(it, m, fp, id, dy, pidN++); return; }
        depthSort(itemBoxes(it, m, R)).forEach(function (b) {
          var key = b.mat === m.tint && it.tint ? null : b.mat;
          var c = key ? (pal[key] || pal.point) : hex(it.tint);
          if ((fxHas(b.fx, 'blink') || fxHas(b.fx, 'sway')) && fp.i >= 0) self._an[fp.i] = self._an[fp.i] || 1;
          if (fxHas(b.fx, 'blink') && Math.floor(self.t / 4) % 3 === 2) c = mix(c, [255, 255, 255], .35);
          var bb = b;
          if (fxHas(b.fx, 'sway')) { var s = Math.round(Math.sin(self.t / 3 + b.z) * .6); bb = { x: b.x + (it.flip ? 0 : s), y: b.y + (it.flip ? s : 0), z: b.z, w: b.w, d: b.d, h: b.h }; }
          if (!GLOW[b.mat]) c = dark(c);
          else if (lit) c = mix(c, [255, 250, 220], .25);
          if (b.mat === 'glass' && night) c = [64, 76, 124];
          var tex = (b.mat === 'wood' || b.mat === 'woodD' || b.mat === 'glass' || b.mat === 'straw') ? b.mat : null, pp = pidN++;
          if (fxHas(b.fx, 'soft') && bb.w >= 3 && bb.d >= 3 && bb.h >= 2) {
            // 말랑한 부품: 몸통 + 한 칸 안쪽의 윗단 → 위 모서리가 둥글게. 같은 묶음이라 사이에 선이 없음
            self.box({ x: bb.x, y: bb.y, z: bb.z, w: bb.w, d: bb.d, h: bb.h - 1 }, c, { item: id, part: pp, grp: pp }, dy, tex);
            self.box({ x: bb.x + 1, y: bb.y + 1, z: bb.z + bb.h - 1, w: bb.w - 2, d: bb.d - 2, h: 1 }, mix(c, [255, 255, 255], .08), { item: id, part: pidN++, grp: pp }, dy, tex);
          } else self.box(bb, c, { item: id, part: pp }, dy, tex);
        });
      };
    }
    /** 계단: 디딤판 + 울타리와 같은 모양의 난간 (양옆). 디딤마다 정렬용 상자 하나 + 그 디딤에 속한 부품을 그리는 함수 → 캐릭터와 섞어 정렬 */
    function stairPieces(fp) {
      var g = stairGeo(fp.it, R), M = fp.m.stair, bxs = [];
      var c = dark(pal[{ f: 'wf', j: 'wj', k: 'wk', l: 'wl' }[M]] || pal.wood);
      if (M === 'l') c = dark([248, 246, 240]);   // 정원: 전부 흰색 (울타리와 같이)
      if (fp.it.tint) c = dark(hex(fp.it.tint));
      // 계단 좌표 → 세계 좌표: a = 오르는 방향 거리(아래 끝 0), s = 가로(0~T, 큰 쪽이 화면 앞), z = 계단 바닥에서 높이
      var N = g.N, run = g.run, st = g.st, i;
      var wpt = function (a, s, z) {
        var x = g.ax === 'y' ? g.X + s : (g.neg ? g.X + g.len - a : g.X + a), y = g.ax === 'y' ? (g.neg ? g.Y + g.len - a : g.Y + a) : g.Y + s;
        return [x, y, g.z0 + z];
      };
      var side = function (s0, s1) { return s1 - s0 >= T / 2 ? 'c' : (s0 < T / 2 ? 'l' : 'r'); };   // 디딤(c) · 뒤쪽 난간(l) · 앞쪽 난간(r)
      var sb = function (a0, a1, s0, s1, z, h, col, tex, grp) {   // 상자. grp: 같은 값끼리는 사이에 테두리 없이 한 덩어리
        var p = wpt(a0, s0, z), q = wpt(a1, s1, z);
        var b = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), d: Math.abs(q[1] - p[1]), z: p[2], h: h, col: col, tex: tex || null, grp: grp };
        b.si = Math.min(N - 1, Math.floor((a0 + 1e-6) / run)); b.side = side(s0, s1);
        bxs.push(b);
      };
      // 난간 가로대: 디딤마다 한 토막씩, 경사를 따라 비스듬한 면으로 (토막끼리 같은 묶음 → 이음매 없이 한 줄)
      var rz = function (a) { return st + (g.rise - st) * a / g.len; };   // 디딤판 앞 끝을 잇는 경사선 (아래 끝 = 첫 디딤 높이, 위 끝 = 위층 바닥)
      var rail = function (zOff, h, col, th, key) {
        [[0, th], [T - th, T]].forEach(function (sd, k) {
          for (var j = 0; j < N; j++) {
            var a0 = j * run, a1 = (j + 1) * run, lo = Math.min(rz(a0), rz(a1)) + zOff, p = wpt(a0, sd[0], 0), q = wpt(a1, sd[1], 0);
            bxs.push({ rail: true, a0: a0, a1: a1, s0: sd[0], s1: sd[1], zOff: zOff, rh: h, col: col, grp: key + k,
              x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), d: Math.abs(q[1] - p[1]), z: g.z0 + lo, h: rz(a1) - rz(a0) + h,
              si: j, side: k ? 'r' : 'l' });
          }
        });
      };
      var hi = mix(c, [255, 255, 255], .25), sh = mul(c, .9), RH = 7;   // 난간 높이 (울타리와 같게)
      var posts = function (w, h, col, ball, th) {   // 아래 · 위 끝 기둥 (+ 구슬). 계단 폭 안쪽에
        th = th || 1;
        [[0, th], [T - th, T]].forEach(function (sd) {
          [[0, 0, rz(0)], [g.len - w, g.rise, 0]].forEach(function (p) {   // 아래 끝은 바닥부터, 위 끝은 맨 윗 디딤 위에
            sb(p[0], p[0] + w, sd[0], sd[1], p[1], p[2] + h, col);
            p = [p[0], p[1] + p[2]];
            if (ball) sb(p[0] + .1, p[0] + w - .1, sd[0] + .1, sd[1] - .1, p[1] + h, .9, hi);
          });
        });
      };
      if (M === 'j') {                                      // 철제: 얇은 디딤판 + 옆판 + 가는 세로 살
        for (i = 0; i < N; i++) {
          sb(i * run, (i + 1) * run, .5, T - .5, (i + 1) * st - 1, 1, mix(c, [255, 255, 255], .12), null, 'tread');
          [[0, .5], [T - .5, T]].forEach(function (sd) {
            sb(i * run, (i + 1) * run, sd[0], sd[1], Math.max(0, (i + 1) * st - 3), Math.min(3, (i + 1) * st), c, null, 'str' + sd[0]);
            sb(i * run + run / 2 - .2, i * run + run / 2 + .2, sd[0], sd[1], (i + 1) * st, rz(i * run + run / 2) + RH + 1.5 - (i + 1) * st, c);
          });
        }
        rail(RH + 1.5, .6, c, .5, 'hr'); posts(1.2, RH + 1.8, c, true);
      } else {                                              // 나무 · 흰 원목 · 정원: 꽉 찬 계단 + 난간
        for (i = 0; i < N; i++) sb(i * run, (i + 1) * run, 0, T, 0, (i + 1) * st, c, M === 'f' ? 'wood' : null, 'step');
        if (M === 'f') {                                    // 나무: 가로 널 두 줄 + 굵은 끝 기둥
          rail(2.5, 1.1, c, .6, 'r1'); rail(RH - .5, 1.2, c, .6, 'r2'); posts(1.2, RH + .8, mul(c, .94));
        } else if (M === 'k') {                             // 흰 원목: 디딤마다 널빤지 + 둥근 끝, 가로대
          [[0, .5], [T - .5, T]].forEach(function (sd) {
            for (i = 0; i < N; i++) { var m0 = i * run + run / 2 - .6; sb(m0, m0 + 1.2, sd[0], sd[1], (i + 1) * st, RH, c); sb(m0 + .3, m0 + .9, sd[0], sd[1], (i + 1) * st + RH, .7, c); }
          });
          rail(RH - 1.5, .8, sh, .5, 'r1');
        } else {                                            // 정원: 옆에 마름모 격자판 + 얇은 끝 기둥
          var lat = c, face = g.ax === 'y' ? 3 : 2;
          [[0, .3], [T - .3, T]].forEach(function (sd) {
            for (i = 0; i < N; i++) sb(i * run, (i + 1) * run, sd[0], sd[1], (i + 1) * st + .5, RH - .5, lat, { mat: 'lat', sample: function () { return lat; },
              alpha: function (fc, u, v) { if (fc !== face) return 0; var a = mod(u + v * 1.6, 3), b2 = mod(u - v * 1.6, 3); return a < 1 || b2 < 1 ? 1 : 0; } }, 'lat' + sd[0]);
          });
          rail(RH, .6, lat, .4, 'r1'); posts(.8, RH + .6, lat, false, .6);
        }
      }
      // 난간 토막 그리기: 바깥 옆면(화면 앞쪽을 보는 면) + 윗면
      var drawRail = function (b, ids, dy) {
        var P = function (a, s, z) { var w = wpt(a, s, z); var q = self.P(w[0], w[1], w[2]); return [q[0], q[1] + dy * self.k]; };
        var z0 = rz(b.a0) + b.zOff, z1 = rz(b.a1) + b.zOff, fc = g.ax === 'y' ? 3 : 2;
        var sw = wpt(0, b.s1, 0), plS = fc === 3 ? { f: 3, c: sw[0], dy: dy } : { f: 2, c: sw[1], dy: dy };
        self.poly([P(b.a0, b.s1, z0), P(b.a1, b.s1, z1), P(b.a1, b.s1, z1 + b.rh), P(b.a0, b.s1, z0 + b.rh)], mul(b.col, fc === 3 ? .76 : .88), ids, fc, null, plS);
        self.poly([P(b.a0, b.s0, z0 + b.rh), P(b.a1, b.s0, z1 + b.rh), P(b.a1, b.s1, z1 + b.rh), P(b.a0, b.s1, z0 + b.rh)], b.col, ids, 1, null,
          { f: 1, c: g.z0 + (z0 + z1) / 2 + b.rh, dy: dy });
      };
      // 디딤마다 정렬 상자 셋: 디딤 기둥(가운데, 캐릭터와는 stepHides 로 가림) · 뒤쪽 난간 · 앞쪽 난간
      //   기둥 상자는 난간 폭만큼 안쪽으로 → 난간과 가로 축으로 떨어져 뒤 난간 → 기둥 → 앞 난간 순서가 확실
      var pieces = [], gp = {};
      for (i = 0; i < N; i++) ['c', 'l', 'r'].forEach(function (sd) {
        var mine = depthSort(bxs.filter(function (b) { return b.si === i && b.side === sd; }));
        if (!mine.length) return;
        var s0 = sd === 'c' ? 1 : sd === 'l' ? 0 : T - 1, s1 = sd === 'c' ? T - 1 : sd === 'l' ? 1 : T;
        var p = wpt(i * run, s0, 0), q = wpt((i + 1) * run, s1, 0);
        var box = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), d: Math.abs(q[1] - p[1]), z: g.z0, h: (i + 1) * st + (sd === 'c' ? 0 : RH + 3) };
        if (sd === 'c') box.stepTop = g.z0 + (i + 1) * st;
        box.it = fp.it; box.m = fp.m; box.lv = 1; box.layer = fp.layer; box.i = fp.i; box.si = i; box.side = sd;
        // 뒤로 오르는 계단의 맨 윗 디딤 난간 · 기둥: 위층 바닥판보다 높이 솟아 뒤의 바닥판에 덮이므로 위층 정렬에서 그림
        box.up = g.neg && i === N - 1 && sd !== 'c' && g.L + 1 < maxL;
        box.pseudo = function () {
          var id = fp.i === -2 ? -1 : fp.i + 1, dy = -(self.lift[fp.i] || 0);
          mine.forEach(function (b) {
            var pp = pidN++; if (b.grp && !gp[b.grp]) gp[b.grp] = pp;
            var ids = { item: id, part: pp, grp: b.grp ? gp[b.grp] : pp };
            if (b.rail) drawRail(b, ids, dy); else self.box(b, b.col, ids, dy, b.tex);
          });
        };
        pieces.push(box);
      });
      return pieces;
    }
    // 층마다 따로: 아래층을 다 그린 뒤 위층 (위층 바닥판은 아래층 무엇보다 위 → 아래층 벽 가구가 위층 바닥을 침범하지 않음)
    queue.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0] || a[2] - b[2]; });
    queue.forEach(function (q) { q[3](); });

    // 편집기에서도 칸 테두리를 그리지 않음 (바닥이 틈 없이 붙어 보이게)
    this.round();
    this.outline(pal);
    if (lit || md.weather !== 'clear') this.gradePass(list, md);
    else this.lights = [];
    if (this.opt.silhouette) this.silhouette(pal);
    this.effects(list, pal, night, lit);
    if (snap) { this.restoreRect(snap, C, Cin); this.C = Cin; }
    this.waterIndex();
    if (this._pass === 'B') { this.C = null; return; }
    if (Cin) this.ctx.putImageData(this.img, 0, 0, Cin.x0, Cin.y0, Cin.x1 - Cin.x0 + 1, Cin.y1 - Cin.y0 + 1);
    else { this.ctx.putImageData(this.img, 0, 0); this.animRects(list); this._full = Date.now(); }
    this.C = null;
    this._pal = pal; this._night = night;
    this.drawSplash(pal, night);
  };
  /** 편집기: 가로막는 가구 · 벽을 반투명하게 (this.fade = {items: [번호], walls: [벽 id]}) — 커서는 그 뒤를 집음
   *  B: 반투명할 것만 그려 둠 → A: 그것을 빼고 그림(누르기 · 칸 찾기는 이 결과) → A 위에 B 를 옅게 섞음 */
  Room.prototype.renderFaded = function () {
    var F = this.fade, items = F.items || [], walls = F.walls || [];
    var isF = function (ids) { return (ids.item > 0 && items.indexOf(ids.item - 1) >= 0) || (ids.wall > 0 && walls.indexOf(ids.wall) >= 0); };
    this._pass = 'B'; this._fx = function (ids) { return !isF(ids); };
    try { this.render(); } finally { this._pass = null; this._fx = null; }
    var pxB = this.px.slice(), idB = this.id.slice(), widB = this.wid.slice();
    this._pass = 'A'; this._fx = isF;
    try { this.render(); } finally { this._pass = null; this._fx = null; }
    var px = this.px, n = px.length, AL = 0.32;
    for (var k = 0; k < n; k++) {
      var b = pxB[k];
      if (!(b >>> 24)) continue;
      if (!((idB[k] > 0 && items.indexOf(idB[k] - 1) >= 0) || (widB[k] > 0 && walls.indexOf(widB[k]) >= 0))) continue;
      var a = px[k];
      if (a >>> 24) px[k] = (255 << 24 >>> 0) | (Math.round((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * AL) << 16) | (Math.round((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * AL) << 8) | Math.round((a & 255) + ((b & 255) - (a & 255)) * AL);
      else px[k] = (Math.round(255 * AL) << 24 >>> 0) | (b & 0xffffff);
    }
    this.fadeId = idB; this.fadeWid = widB;
    this.ctx.putImageData(this.img, 0, 0);
  };
  /** 지금 반투명한 것 중 커서 아래의 것 ({item} / {wall}) */
  Room.prototype.fadedAt = function (e) {
    if (!this.fade || !this.fadeId) return null;
    var p = this.toPx(e);
    if (p[0] < 0 || p[1] < 0 || p[0] >= this.W || p[1] >= this.H) return null;
    var k = p[1] * this.W + p[0], i = this.fadeId[k] - 1, w = this.fadeWid[k];
    if (i >= 0 && (this.fade.items || []).indexOf(i) >= 0) return { item: i };
    if (w > 0 && (this.fade.walls || []).indexOf(w) >= 0) return { wall: w };
    return null;
  };
  /** 커서 아래 맨 앞의 것: {item: 번호} · {wall: 벽 id, L, i} · {tile} · null */
  Room.prototype.topAt = function (e) {
    var p = this.toPx(e);
    if (p[0] < 0 || p[1] < 0 || p[0] >= this.W || p[1] >= this.H) return null;
    var k = p[1] * this.W + p[0];
    if (this.id[k] > 0) return { item: this.id[k] - 1 };
    if (this.wid[k] > 0) return { wall: this.wid[k], L: Math.floor((this.wid[k] - 1) / 4096), i: (this.wid[k] - 1) % 4096 };
    if (this.tid[k] > 0) return { tile: this.tid[k] };
    return null;
  };

  /** 부분 다시 그리기용: 사각형 E 안의 모든 버퍼를 떠 둠 */
  var SNAP_BUFS = ['px', 'id', 'pid', 'grp', 'face', 'tid', 'wid', 'under', 'uset', 'wF', 'wU', 'wV', 'wS', 'wT', 'dz', 'sz', 'sl'];
  Room.prototype.snapRect = function (E) {
    var W = this.W, self = this, w = E.x1 - E.x0 + 1, out = {};
    SNAP_BUFS.forEach(function (n) {
      var b = self[n]; if (!b) return;
      var c = new b.constructor(w * (E.y1 - E.y0 + 1));
      for (var y = E.y0; y <= E.y1; y++) c.set(b.subarray(y * W + E.x0, y * W + E.x1 + 1), (y - E.y0) * w);
      out[n] = c;
    });
    return out;
  };
  /** E 안에서 안쪽 사각형 I 를 뺀 둘레만 떠 둔 값으로 되돌림 */
  Room.prototype.restoreRect = function (snap, E, I) {
    var W = this.W, self = this, w = E.x1 - E.x0 + 1;
    SNAP_BUFS.forEach(function (n) {
      var b = self[n], c = snap[n]; if (!b || !c) return;
      for (var y = E.y0; y <= E.y1; y++) {
        var row = (y - E.y0) * w, base = y * W + E.x0;
        if (y < I.y0 || y > I.y1) { b.set(c.subarray(row, row + w), base); continue; }
        if (I.x0 > E.x0) b.set(c.subarray(row, row + (I.x0 - E.x0)), base);
        if (I.x1 < E.x1) b.set(c.subarray(row + (I.x1 - E.x0 + 1), row + w), y * W + I.x1 + 1);
      }
    });
  };
  /** 전체를 그린 뒤: 움직이는 가구마다 차지한 사각형(+ 음표·김이 오르는 위쪽 여유)을 구해 둠 → 평소엔 그 사각형만 다시 그림 */
  Room.prototype.animRects = function (list) {
    var an = this._an, ids = Object.keys(an).map(Number), k = this.k;
    this.rects = [];
    if (!ids.length) return;
    var W = this.W, id = this.id, n = id.length, box = {};
    ids.forEach(function (i) { box[i + 1] = [1e9, 1e9, -1, -1]; });
    for (var p = 0; p < n; p++) {
      var b = box[id[p]];
      if (!b) continue;
      var x = p % W, y = (p / W) | 0;
      if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y;
    }
    var rs = [];
    ids.forEach(function (i) {
      var b = box[i + 1], wide = an[i] === 2 ? (LIGHT_R * 1.15 + 8) * k : 8 * k;   // 2 = 저녁 · 밤의 불빛 (숨 쉬는 빛 반경까지 넓게)
      if (b[2] < 0) return;
      rs.push([b[0] - wide, b[1] - Math.max(wide, 34 * k), b[2] + wide, b[3] + Math.max(4 * k, an[i] === 2 ? wide : 0)]);
    });
    // 겹치는 사각형은 하나로
    for (var merged = true; merged;) {
      merged = false;
      for (var a = 0; a < rs.length && !merged; a++) for (var c = a + 1; c < rs.length; c++) {
        var A = rs[a], B = rs[c];
        if (A[0] <= B[2] && B[0] <= A[2] && A[1] <= B[3] && B[1] <= A[3]) { rs[a] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])]; rs.splice(c, 1); merged = true; break; }
      }
    }
    this.rects = rs;
  };
  /** 다 그린 뒤: 아직 물로 보이는 픽셀(가구·외곽선에 덮이지 않은 바닥 윗면)과 그 최종 색을 기억 */
  Room.prototype.waterIndex = function () {
    var C = this.C;
    // 일부만 다시 그렸으면: 그 안의 물 픽셀 색만 새로 기억 (밖의 픽셀은 물결로 이미 바뀐 색이라 기준으로 쓰면 안 됨)
    if (C && this.wList) {
      var Lw = this.wList, Cw = this.wC, W0 = this.W;
      for (var j = 0; j < Lw.length; j++) {
        var kk = Lw[j], xx = kk % W0, yy = (kk / W0) | 0;
        if (xx < C.x0 || xx > C.x1 || yy < C.y0 || yy > C.y1) continue;
        Cw[j] = this.wF[kk] && this.face[kk] === 1 && this.id[kk] === 0 ? this.px[kk] : 0;   // 0 = 지금은 가려짐
      }
      return;
    }
    if (C) return;
    var n = this.W * this.H, wF = this.wF, face = this.face, id = this.id, list = [], x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, W = this.W;
    for (var k = 0; k < n; k++) if (wF[k] && face[k] === 1 && id[k] === 0) {
      list.push(k);
      var x = k % W, y = (k / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (!list.length) { this.wList = null; this.wKinds = null; return; }
    this.wList = new Int32Array(list);
    // 종류별 자리 (덧그림 층의 반짝이 · 거품 · 김) — b 빛나는 물 · x 독 · h 온천
    var by = { 98: [], 120: [], 104: [] };
    for (var q = 0; q < list.length; q++) { var ty = this.wT[list[q]]; if (by[ty]) by[ty].push(list[q]); }
    this.wKinds = { b: by[98], x: by[120], h: by[104] };
    this.wC = new Uint32Array(list.length);
    for (var i = 0; i < list.length; i++) this.wC[i] = this.px[list[i]];
    // 물방울이 위로 튀어도 지워지게 위쪽으로 넉넉히
    var up = 48 * this.k;
    this.wBox = [Math.max(0, x0), Math.max(0, y0 - up), x1, y1];
  };
  /** 물만 다시 칠함 (전체를 다시 그리지 않음): 그릴 때의 밝기 대비 지금 물결 밝기만큼 최종 색을 바꿈 */
  Room.prototype.waterTick = function () {
    if (!this.wList) return false;
    WATER.now = performance.now() / 1000;
    this.ripples = (this.ripples || []).filter(function (r) { return WATER.now - r.t < r.life; });
    WATER.rip = this.ripples;
    var L = this.wList, C = this.wC, px = this.px, wU = this.wU, wV = this.wV, wS = this.wS, wT = this.wT;
    for (var i = 0; i < L.length; i++) {
      var k = L[i], o = C[i];
      if (!o) continue;
      var f = waterOf(wT[k], wU[k], wV[k]) / (wS[k] || 1);
      if (f > .9999 && f < 1.0001) { px[k] = o; continue; }   // 그릴 때와 같은 밝기 (소수 오차로 1 색씩 어긋나지 않게)
      var r = Math.min(255, (o & 255) * f) | 0, g = Math.min(255, (o >> 8 & 255) * f) | 0, b = Math.min(255, (o >> 16 & 255) * f) | 0;
      px[k] = (255 << 24) | (b << 16) | (g << 8) | r;
    }
    var B = this.wBox;
    this.ctx.putImageData(this.img, 0, 0, B[0], B[1], B[2] - B[0] + 1, B[3] - B[1] + 1);
    if (this._pal) this.drawSplash(this._pal, this._night);
    return true;
  };
  /** 물결 고리 하나 (u, v = 바닥 단위 좌표). a 세기, sp 퍼지는 빠르기, life 초 */
  Room.prototype.ripple = function (u, v, a, sp, life) {
    (this.ripples = this.ripples || []).push({ u: u, v: v, a: a, sp: sp || 14, life: life || 1.6, t: performance.now() / 1000 });
    if (this.ripples.length > 24) this.ripples.shift();
    this.wake();
  };
  /** 물방울 튀기기: 캔버스 픽셀 (x, y) 에서 작은 방울들이 솟았다 떨어짐 → 떨어진 자리에 작은 물결 */
  Room.prototype.splash = function (x, y, n) {
    var k = this.k;
    this.drops = this.drops || [];
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, s = (1.4 + Math.random() * 2.2) * k;
      this.drops.push({ x: x, y: y, y0: y, vx: Math.cos(a) * s * 0.8, vy: Math.sin(a) * s, z: 0, size: Math.random() < 0.3 ? 2 : 1 });
    }
    this.wake();
  };
  Room.prototype.drawSplash = function (pal, night) {
    var g = this.ctx, self = this;
    // 지난 장면에 찍은 방울 자리를 그림 그대로 되돌림 (물 영역 밖으로 날아간 방울이 픽셀로 남지 않게)
    (this._spl || []).forEach(function (r) { g.putImageData(self.img, 0, 0, r[0], r[1], r[2], r[2]); });
    this._spl = [];
    if (!this.drops || !this.drops.length) return;
    var k = this.k, c = mul(pal.f_w || [120, 185, 214], night ? 0.9 : 1.45), keep = [];
    g.fillStyle = 'rgb(' + c.join(',') + ')';
    this.drops.forEach(function (d) {
      d.x += d.vx; d.y += d.vy; d.vy += 0.32 * k;
      if (d.vy > 0 && d.y >= d.y0) {                       // 수면에 다시 닿음 → 작은 물결
        var r = self.cv.getBoundingClientRect(), c2 = self.cellAt({ clientX: r.left + d.x / self.W * r.width, clientY: r.top + d.y / self.H * r.height }, 0);
        self.ripple((c2.x + c2.fx) * T, (c2.y + c2.fy) * T, 0.9, 10, 0.9);
        return;
      }
      var s = d.size * k;
      g.fillRect(Math.round(d.x), Math.round(d.y), s, s);
      self._spl.push([Math.round(d.x), Math.round(d.y), s]);
      keep.push(d);
    });
    this.drops = keep;
  };
  /** 물결·물방울이 있는 동안만 부드럽게 다시 그림 (평소에는 animate 의 느린 박자) */
  Room.prototype.wake = function () {
    if (this._wk) return;
    var self = this, last = 0;
    this._wk = requestAnimationFrame(function loop(ts) {
      var busy = (self.ripples && self.ripples.length) || (self.drops && self.drops.length);
      if (!busy) { self._wk = 0; if (self._spl && self._spl.length && self._pal) self.drawSplash(self._pal, self._night); return; }
      if (ts - last > 40) { last = ts; if (!self.waterTick()) self.render(); }
      self._wk = requestAnimationFrame(loop);
    });
  };

  /** 팩 가구: 모양(it.v) · 프레임(시간) · 마우스 올림 상태 · 색 바꾸기(it.tint) · 좌우 뒤집기 · 정수 배율 */
  Room.prototype.blitPack = function (it, m, fp, id, dy, pid, idx, dark) {
    if (this._fx && this._fx({ item: id })) return;
    var e = m.pack;
    if (e._st !== 2) {
      loadPack(e, this.later());
      return;
    }
    var vv = e._vars[varIndex(it, m)];
    if (!vv || !vv.f.length) return;
    // 누르면 움직이는 가구(h 프레임): 누른 순간부터 한 번 재생 → 잠깐 멈춤 → 거꾸로 (this.play = {i, t0})
    var pl = idx >= 0 && vv.h && vv.h.length && this.play && this.play.i === idx ? this.play : null, fr = null;
    if (pl) {
      var L = vv.h.length, HOLD = 4, n = this.t - pl.t0, k = n < L ? n : n < L + HOLD ? L - 1 : 2 * L - 2 + HOLD - n;
      if (k < 0) { this.play = null; pl = null; } else { fr = vv.h[k]; this._an[idx] = this._an[idx] || 1; }
    }
    if (!pl) {
      var list = vv.f;
      if (idx >= 0 && list.length > 1) this._an[idx] = this._an[idx] || 1;
      fr = list[this.t % list.length] || list[0];
    }
    // 배율: 팩 원본(64 기준) → 이 방의 칸. 원본 칸 64 방이면 1배, 32 방이면 0.5배(한 칸 건너 읽기)
    var s = this.k * 32 / (e.base || 32);
    var af = fp.main || fp;   // 잘린 조각도 그림 자리는 원래 가구 기준
    var p = m.wall ? (it.wall === 'l' ? this.P(af.x, af.y + af.d / 2, af.z) : this.P(af.x + af.w / 2, af.y, af.z)) : this.P(af.x + af.w, af.y + af.d, af.z);
    // 반대쪽 벽에 걸린 그림: 보통은 좌우를 뒤집음(입체감 있는 선반 · 창). 글자 · 사진이 든 납작한 그림은 뒤집으면 글자가 거꾸로 되므로
    //   세로 기울기만 바꿈(열마다 위아래로 밀기 — 2:1 아이소메트릭에서 벽 면의 기울기가 반대가 되는 만큼). 편집기 '그림 방향'(it.sh: 1 유지 · 0 뒤집기 · 없으면 자동)
    var mirror = m.wall ? it.wall !== vv.side : !!it.flip, shear = 0;
    if (mirror && m.wall && isDecal(it, m)) { mirror = false; shear = it.wall === 'l' ? -1 : 1; }
    var x0 = Math.round(p[0]), y0 = Math.round(p[1] + (dy || 0) * this.k);
    var tint = it.tint || (this.room.palette === 'token' && this.opt.tokens ? tokenTint(vv.tint, this.opt.tokens(), ['point', 'point-sub', 'text-sub', 'base-sub', 'text']) : null);
    var d = recolor(fr, vv.tint, tint), W = this.W, H = this.H, CB = this.C, CA = fp.clipA || null;
    var ox = Math.round(vv.ax * s), oy = Math.round(vv.ay * s), dw = Math.ceil(fr.w * s), dh = Math.ceil(fr.h * s);
    // 그림이 실제로 그려진 위쪽 끝 (음표 등 효과를 가구 머리 위에서 시작하려고)
    fp._px = mirror ? x0 + ox - dw / 2 : x0 - ox + dw / 2; fp._py = y0 - oy + Math.round((vv.top || 0) * s);
    // 열린 문: 닫힌 그림에선 막혀 있었는데 지금 빈 곳(문틈) = 벽에 구멍 → 벽에 덮이기 전 픽셀(벽 너머·화면 배경)로
    var shut = e.door && vv.f[0] && vv.f[0] !== fr && vv.f[0].w === fr.w && vv.f[0].h === fr.h ? vv.f[0].d : null;
    // 창밖 하늘: 유리(반투명한 밝은 픽셀)를 밤하늘(별) · 노을 · 잿빛 하늘로 (색 보정은 gradePass 에서 한 번 더)
    var sky = /window/i.test(e.name || '') ? this.sky() : null, nightGlass = !!sky, colTop = null, colBot = null;
    if (nightGlass) {
      // 세로줄마다 창틀(불투명)의 맨 위·맨 아래 → 그 사이의 반투명 = 유리, 아래로 뻗은 반투명 = 햇빛 줄기
      if (!fr._cb) {
        fr._ct = new Int16Array(fr.w).fill(-1); fr._cb = new Int16Array(fr.w).fill(-1);
        for (var cy = 0; cy < fr.h; cy++) for (var cx = 0; cx < fr.w; cx++) if (fr.d[(cy * fr.w + cx) * 4 + 3] >= 250) { if (fr._ct[cx] < 0) fr._ct[cx] = cy; fr._cb[cx] = cy; }
      }
      colTop = fr._ct; colBot = fr._cb;
    }
    for (var yy = 0; yy < dh; yy++) for (var xx = 0; xx < dw; xx++) {
      var sx = Math.min(fr.w - 1, Math.floor(xx / s)), sy = Math.min(fr.h - 1, Math.floor(yy / s));
      var o = (sy * fr.w + sx) * 4, a = d[o + 3];
      if (!a && !(shut && shut[o + 3] >= 200)) continue;
      var X = mirror ? x0 + ox - 1 - xx : x0 + xx - ox, Y = y0 + yy - oy + (shear ? shear * (xx - ox) : 0);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      if (CA) { var Ap = (X + .5 - this.ox) / (2 * this.k); if (Ap < CA[0] || Ap >= CA[1]) continue; }   // 칸마다 자른 조각 (packPieces)
      if (CB && (X < CB.x0 || X > CB.x1 || Y < CB.y0 || Y > CB.y1)) continue;
      if (!a) {
        var kh = Y * W + X;
        if (this.wid[kh] && this.uset[kh]) {
          this.px[kh] = this.under[kh];
          this.id[kh] = 0; this.pid[kh] = 0; this.grp[kh] = 0; this.face[kh] = 0; this.wid[kh] = 0; this.tid[kh] = 0;
        }
        continue;
      }
      var c = [d[o], d[o + 1], d[o + 2]];
      if (dark) c = dark(c);
      var k2 = Y * W + X;
      if (nightGlass && a < 250) continue;   // 반투명 = 창으로 들어온 햇빛 줄기 → 맑은 낮에만
      // 유리(창밖 풍경): 창틀 위아래 사이의, 푸르거나 푸릇한 밝은 픽셀 (나무·회색 창틀은 제외)
      if (nightGlass && sy > colTop[sx] && sy < colBot[sx] && c[0] + c[1] + c[2] > 420 && (c[2] > c[0] + 8 || c[1] > c[0] + 8)) {
        var star = sky === 'night' && hash(X, Y) < 0.012, band = (Y % 7) / 7;
        c = star ? [255, 248, 214] : sky === 'night' ? mix([48, 60, 112], [70, 84, 140], band / 2)
          : sky === 'evening' ? mix([250, 176, 120], [214, 132, 168], band) : mix([156, 166, 182], [184, 192, 204], band / 2);
        a = 255;
      }
      var Dp = this.boxDepth(fp, X, Y);
      if (!this.ztestS(k2, Dp, a < 250, it.f || 0)) continue;
      if (a < 250) {
        // 반투명(그림자 등): 아래 색과 섞고, 누르기·외곽선에는 끼지 않음
        var b = this.px[k2], ba = b >>> 24, t2 = a / 255;
        if (ba) c = [(b & 255) + (c[0] - (b & 255)) * t2 | 0, (b >> 8 & 255) + (c[1] - (b >> 8 & 255)) * t2 | 0, (b >> 16 & 255) + (c[2] - (b >> 16 & 255)) * t2 | 0];
        this.px[k2] = ((ba ? 255 : a) << 24 >>> 0) | (c[2] << 16) | (c[1] << 8) | c[0];
        continue;
      }
      this.px[k2] = (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0];
      this.id[k2] = id; this.pid[k2] = pid; this.grp[k2] = pid; this.face[k2] = 9;
    }
  };

  /** 업로드 그림: '색 입히기' 그림은 오른쪽 절반(색 영역)을 고른 색으로 칠한 뒤 왼쪽 절반(선·명암)을 위에 얹음 */
  Room.prototype.blit = function (it, m, fp, id, dy, pid) {
    if (this._fx && this._fx({ item: id })) return;
    var im = this.imgs[m.img.id];
    if (!im || !im.ready) return;
    var p = m.wall
      ? (it.wall === 'l' ? this.P(fp.x, fp.y + fp.d / 2, fp.z) : this.P(fp.x + fp.w / 2, fp.y, fp.z))
      : this.P(fp.x + fp.w, fp.y + fp.d, fp.z);
    var x0 = Math.round(p[0] - im.w / 2 + (m.img.ox || 0) * this.k), y0 = Math.round(p[1] - im.h + (m.img.oy || 0) * this.k + (dy || 0) * this.k);
    var tint = hex(it.tint || m.img.tint || '#E0866A'), self = this;
    var put = function (sx0, colorize) {
      for (var y = 0; y < im.h; y++) for (var x = 0; x < im.w; x++) {
        var sx = sx0 + (it.flip ? im.w - 1 - x : x), o = (y * im.full + sx) * 4;
        if (im.d[o + 3] < 128) continue;
        var X = x0 + x, Y = y0 + y;
        if (X < 0 || Y < 0 || X >= self.W || Y >= self.H) continue;
        if (self.C && (X < self.C.x0 || X > self.C.x1 || Y < self.C.y0 || Y > self.C.y1)) continue;
        var r = im.d[o], g = im.d[o + 1], b = im.d[o + 2];
        if (colorize) { var l = (r * .3 + g * .59 + b * .11) / 255; r = tint[0] * l; g = tint[1] * l; b = tint[2] * l; }
        var k = Y * self.W + X;
        if (!self.ztestS(k, self.boxDepth(fp, X, Y), false, it.f || 0)) continue;
        self.px[k] = (255 << 24) | (b << 16) | (g << 8) | r;
        self.id[k] = id; self.pid[k] = pid; self.grp[k] = pid; self.face[k] = 9;
      }
    };
    if (m.img.mask) put(im.w, true); // 색 영역 먼저
    put(0, false);                    // 그 위에 선·명암
  };

  /** 편집기: 바닥 칸 테두리를 옅게 */
  Room.prototype.gridLines = function () {
    var W = this.W, H = this.H, tid = this.tid, px = this.px;
    for (var y = 1; y < H; y++) for (var x = 1; x < W; x++) {
      var k = y * W + x, t = tid[k];
      if (!t || this.id[k] !== 0 || this.face[k] !== 1) continue;
      if (tid[k - 1] !== t || tid[k - W] !== t) {
        var o = px[k];
        px[k] = (255 << 24) | ((((o >> 16) & 255) * .86) << 16) | ((((o >> 8) & 255) * .86) << 8) | ((o & 255) * .86);
      }
    }
  };

  /** 가구 위쪽 모서리 픽셀 깎기 (둥글게). 깎은 자리는 바로 위 픽셀로 채움 */
  Room.prototype.round = function () {
    var W = this.W, H = this.H, id = this.id, pid = this.pid, px = this.px, face = this.face, cut = [], C = this.C;
    var ya = C ? Math.max(1, C.y0) : 1, yb = C ? Math.min(H - 2, C.y1) : H - 2, xa = C ? Math.max(1, C.x0) : 1, xb = C ? Math.min(W - 2, C.x1) : W - 2;
    for (var y = ya; y <= yb; y++) for (var x = xa; x <= xb; x++) {
      var k = y * W + x, v = id[k];
      if (v <= 0 || face[k] === 9) continue;
      var up = id[k - W] !== v, lf = id[k - 1] !== v, rt = id[k + 1] !== v;
      if (up && (lf || rt) && pid[k - W] < pid[k]) cut.push(k);
    }
    for (var i = 0; i < cut.length; i++) {
      var c = cut[i], s = c - W;
      px[c] = px[s]; id[c] = id[s]; pid[c] = pid[s]; this.grp[c] = this.grp[s]; face[c] = face[s];
    }
  };

  /** 픽셀아트 외곽선
     - 다른 것과 맞닿은 가구 윤곽 → 자기 색을 진하게 (셀아웃)
     - 같은 가구의 부품 사이 → 옅은 선
     - 윗면 바로 아래가 같은 상자의 옆면 → 밝은 테두리
     - 선택·hover → 포인트 색 */
  Room.prototype.outline = function (pal) {
    var W = this.W, H = this.H, id = this.id, pid = this.pid, grp = this.grp, face = this.face, px = this.px;
    var hl = this.sel + 1, hv = this.hover + 1, pt = pal.point, ol = pal.outline, marks = [], C = this.C;
    var its = this.opt.edit ? null : this.room.items, lk = function (v) { return v > 0 && its && its[v - 1] && its[v - 1].link; };   // 메뉴로 가는 가구
    var ya = C ? Math.max(1, C.y0) : 1, yb = C ? Math.min(H - 2, C.y1) : H - 2, xa = C ? Math.max(1, C.x0) : 1, xb = C ? Math.min(W - 2, C.x1) : W - 2;
    for (var y = ya; y <= yb; y++) for (var x = xa; x <= xb; x++) {
      var k = y * W + x, p = pid[k];
      if (!p) continue;
      var v = id[k], g = grp[k], kind = 0;
      var nk = [k - 1, k + 1, k - W, k + W];
      // 고른 · 마우스를 올린 가구: 그리는 순서와 상관없이 둘레 전체 (조각으로 나눠 그리는 계단 · 깊이로 가려진 가구도 테두리가 끊기지 않게)
      if (v > 0 && (v === hl || v === hv)) for (var j0 = 0; j0 < 4; j0++) if (id[nk[j0]] !== v) { kind = 2; break; }
      if (kind) { marks.push(k, kind); continue; }
      for (var j = 0; j < 4; j++) {
        var n = nk[j], q = pid[n];
        if (q === p || (q && grp[n] === g)) continue;          // 같은 상자·같은 묶음
        if (q && !v && !id[n] && (g >= 900000) !== (grp[n] >= 900000)) continue; // 바닥과 벽이 맞닿는 곳은 선 없이
        if (q === 0) { kind = 2; break; }                     // 바깥(빈 곳)
        if (q < p) kind = Math.max(kind, id[n] !== v ? 2 : 1); // 먼저 그린(뒤에 있는) 것과의 경계
      }
      if (!kind && face[k] === 1 && face[k + W] > 1 && face[k + W] < 9 && pid[k + W] === p) kind = 3;
      if (kind) marks.push(k, kind);
    }
    for (var i = 0; i < marks.length; i += 2) {
      var k2 = marks[i], kd = marks[i + 1], v2 = id[k2], o = px[k2];
      var rgb = [o & 255, o >> 8 & 255, o >> 16 & 255];
      if (v2 === -1 || (v2 && (v2 === hl || v2 === hv) && kd === 2)) rgb = pt;
      else if (kd === 2 && lk(v2)) rgb = mix(mix(mul(rgb, .5), ol, .45), pt, .7);   // 메뉴 가구: 바깥 테두리를 포인트 색으로 (늘)
      else if (kd === 2) rgb = mix(mul(rgb, .5), ol, .45);   // 셀아웃: 자기 색을 진하게
      else if (kd === 1) rgb = mul(rgb, .82);
      else rgb = mix(rgb, [255, 255, 255], .28);
      px[k2] = (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0];
    }
  };
  var LIGHT_R = 104;   // 조명이 밝히는 반경 (원본 단위)
  /** 조명 하나의 숨 쉬듯 일렁이는 반경 배수 (t = 박자, j = 조명 번호) — 번짐 층(bloom)도 같은 식 */
  function breath(t, j) { return 1 + .07 * Math.sin(t * .55 + j * 1.9) + .035 * Math.sin(t * 1.37 + j * .7); }
  /**
   * 그린 뒤 한 번 씌우는 색 보정
   * - 날씨: 흐림은 채도를 조금 빼고 살짝 어둡게, 비는 더 차갑고 어둡게
   * - 저녁: 노을빛 (붉은 기 · 보랏빛 그림자), 밤: 채도를 뺀 남색 — 그냥 검게 누르지 않고 밝은 곳은 푸른빛으로 남김
   * - 조명(저녁 · 밤 · 흐림 · 비 · 눈): 둘레만 원래 색으로 되살림. 부드러운 그라데이션
   *   반경은 박자(t)에 따라 숨 쉬듯 커졌다 작아짐 → 조명 둘레는 animRects 가 자주 다시 그림
   */
  Room.prototype.gradePass = function (list, md) {
    var self = this, W = this.W, H = this.H, px = this.px, k = this.k, C = this.C, t = this.t, lights = [];
    var night = md.time === 'night', eve = md.time === 'evening', wx = md.weather, lit = night || eve || wx !== 'clear';
    if (lit) list.forEach(function (fp) {
      var m = fp.m;
      if (!m || !m.pack || !m.pack.glow || fp.i < 0) return;
      var c = self.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h * (m.wall ? 0.7 : 0.75));
      lights.push([c[0], c[1] - (self.lift[fp.i] || 0) * k]);
      self._an[fp.i] = 2;   // 일렁이는 빛: 둘레를 자주 다시 그림
    });
    if (!C) this.lights = lights;   // 번짐 층이 씀
    var R0 = LIGHT_R * k, rr = lights.map(function (l, j) { return R0 * breath(t, j); });
    for (var y = C ? C.y0 : 0; y < (C ? C.y1 + 1 : H); y++) for (var x = C ? C.x0 : 0; x < (C ? C.x1 + 1 : W); x++) {
      var i = y * W + x, o = px[i];
      if (!(o >>> 24)) continue;
      var c = [o & 255, o >> 8 & 255, o >> 16 & 255], g, orig = c;   // orig = 날씨 · 시간 보정 전 색 (조명이 되살리는 색)
      if (wx === 'snow') {   // 눈: 채도를 조금 빼고 차갑고 희뿌옇게
        g = c[0] * .3 + c[1] * .59 + c[2] * .11;
        c = mix(mix(c, [g, g, g], .28), [214, 224, 238], .12);
      } else if (wx !== 'clear') {
        g = c[0] * .3 + c[1] * .59 + c[2] * .11;
        var rain = wx === 'rain';
        c = mix(mul(mix(c, [g, g, g], rain ? .45 : .3), rain ? .8 : .9), [120, 132, 152], rain ? .12 : .06);
      }
      var n = c;   // 날씨만 보정한 색 (시간대 보정이 아래에서 덧씌움)
      if (night) {
        g = c[0] * .3 + c[1] * .59 + c[2] * .11;
        var d = mix(c, [g, g, g], .62);
        n = [d[0] * .4 + 16 | 0, d[1] * .46 + 20 | 0, d[2] * .62 + 46 | 0];   // 흰색 → 푸른 회색, 검정 → 짙은 남색
      } else if (eve) {
        g = c[0] * .3 + c[1] * .59 + c[2] * .11;
        var e2 = mix(c, [g, g, g], .2);
        n = [Math.min(255, e2[0] * .86 + 22) | 0, e2[1] * .7 + 10 | 0, e2[2] * .66 + 24 | 0];   // 노을: 붉고 보랏빛
      }
      var L = 0;
      for (var j = 0; j < lights.length; j++) {
        var dx = (x - lights[j][0]) / 1.15, dy = y - lights[j][1], d2 = dx * dx + dy * dy, r = rr[j];
        if (d2 < r * r) L = Math.max(L, 1 - Math.sqrt(d2) / r);
      }
      if (L > 0) {   // 부드러운 그라데이션 (가운데 넓게 밝고 바깥으로 매끄럽게)
        L = Math.min(1, L * 1.3); L = L * L * (3 - 2 * L) * (night ? 1 : eve ? .85 : .95);   // 낮의 흐림 · 비 · 눈도 조명 둘레는 거의 원래 색으로
      }
      if (this.wT[i] === 98 && this.face[i] === 1) L = Math.max(L, night ? .85 : .7);   // 빛나는 물: 스스로 빛남
      var out = L > 0 ? mix(n, orig, L) : n;   // 불빛 = 보정 전 원래 색으로 되살림 (낮의 흐림 · 비도 걷힘)
      px[i] = (o & 0xff000000) | (out[2] << 16) | (out[1] << 8) | out[0];
    }
  };

  /**
   * 화면 위에 겹치는 두 층 (방 캔버스와 같은 자리·확대·이동을 따라감)
   * - 번짐(bloom): 저녁 · 밤의 조명 둘레만 방 그림을 흐리게 한 번 더 스크린으로 얹음. 색은 그대로 밝기만 더해져 뽀얗게 번짐. 숨 쉬듯 커졌다 작아짐
   * - 비: 원본 칸 크기 점으로 된 빗줄기. 바닥에 닿으면 작게 튀고, 물에 떨어지면 물결 / 눈: 흔들리며 천천히 내리는 눈송이
   */
  Room.prototype.overlays = function () {
    var self = this, cv = this.cv, stage = cv.parentNode;
    if (!stage || this.opt.edit || this.opt.bare) return;
    function layer(cls) {
      var o = document.createElement('canvas');
      o.className = 'room-ov ' + cls; o.setAttribute('aria-hidden', 'true');
      cv.after(o);
      return o;
    }
    var bl = this.bloomCv || (this.bloomCv = layer('room-bloom')), rn = this.rainCv || (this.rainCv = layer('room-rain'));
    var drops = [], hits = [], flakes = [], lastRip = 0, last = 0, wfx = [];
    // 물 효과: 빛나는 물 = 반짝이(십자) · 독 = 올라와 터지는 거품 · 온천 = 피어오르는 김. 자리는 waterIndex 의 종류별 픽셀에서 무작위
    function waterFx(rg, W, k, ts) {
      var K = self.wKinds, now = ts / 1000;
      if (!K) { wfx.length = 0; return; }
      var spawn = function (list, kind, rate) {
        if (!list.length) return;
        var n = rate * list.length / 400;
        while (n > 0) { if (Math.random() < n) { var p = list[(Math.random() * list.length) | 0]; wfx.push({ k: kind, x: p % W, y: (p / W) | 0, t: now, s: Math.random() }); } n--; }
      };
      if (wfx.length < 27) { spawn(K.b, 'b', .028); spawn(K.x, 'x', .01); spawn(K.h, 'h', .042); }   // 반짝이 · 거품 · 김: 처음의 1/6
      // 지금도 보이는 물 픽셀인지 (캐릭터 · 가구가 그 위로 지나가면 효과를 그리지 않음). 김은 물이 아니어도 되지만 캐릭터 · 가구 위에는 그리지 않음
      var R0 = self.W, open = function (x, y, wat) {
        x = Math.round(x); y = Math.round(y);
        if (x < 0 || y < 0 || x >= R0 || y >= self.H) return false;
        var kk = y * R0 + x;
        if (self.id[kk] > 0 || self.pid[kk] >= 7000000) return false;
        return !wat || (self.wF[kk] && self.face[kk] === 1);
      };
      var cur = null;
      var blk = function (x, y, a, col) { if (!open(x, y, cur !== 'h')) return; rg.globalAlpha = a; rg.fillStyle = col; rg.fillRect(Math.round(x / k) * k, Math.round(y / k) * k, k, k); };
      wfx = wfx.filter(function (f) {
        var age = now - f.t;
        cur = f.k;
        if (f.k !== 'h' && !open(f.x, f.y, true)) return age < 2;   // 가려진 동안은 그리지 않고 기다림
        if (f.k === 'b') {            // 반짝이: 0.9초 동안 커졌다 작아지는 십자
          if (age > .9) return false;
          var a = Math.sin(age / .9 * Math.PI), arm = a > .6 ? 2 : 1;
          blk(f.x, f.y, a, '#ffffff');
          for (var d = 1; d <= arm; d++) { blk(f.x + d * k, f.y, a * .7, '#c8fff6'); blk(f.x - d * k, f.y, a * .7, '#c8fff6'); blk(f.x, f.y + d * k, a * .7, '#c8fff6'); blk(f.x, f.y - d * k, a * .7, '#c8fff6'); }
        } else if (f.k === 'x') {     // 거품: 1.4초 동안 부풀다 톡 터짐
          if (age > 1.6) return false;
          var col = '#9fd88a';
          if (age < 1.4) {
            var r = 1 + Math.floor(age / 1.4 * 3);
            for (var q = 0; q < 8; q++) { var an = q / 8 * Math.PI * 2; blk(f.x + Math.cos(an) * r * k, f.y + Math.sin(an) * r * k * .6, .85, col); }
            blk(f.x - k, f.y - k, .6, '#e8ffd8');
          } else for (var z = 0; z < 4; z++) { var az = z / 4 * Math.PI * 2 + .4; blk(f.x + Math.cos(az) * 5 * k, f.y + Math.sin(az) * 3 * k, .5, col); }
        } else {                      // 김: 2.4초 동안 흔들리며 올라가고, 올라갈수록 퍼지며 옅어지는 작은 구름
          if (age > 2.4) return false;
          var yy = f.y - age * 14 * k, xx = f.x + Math.sin(age * 3 + f.s * 6) * 2 * k, aa = .5 * (1 - age / 2.4), sp = age > .8 ? 2 : 1;
          var PUFF = [[0, 0, 1], [1, 0, .9], [-1, 0, .8], [0, -1, .85], [1, -1, .7], [-1, -1, .6], [0, -2, .55], [2, 0, .5], [-2, -1, .45], [1, -2, .4]];
          PUFF.forEach(function (q) { blk(xx + q[0] * sp * k, yy + q[1] * sp * k, aa * q[2], '#ffffff'); });
        }
        return true;
      });
      rg.globalAlpha = 1;
    }
    // 눈: 원본 2~3칸 크기 눈송이가 좌우로 흔들리며 천천히 내림. 앞쪽(아래) 것일수록 크고 빠름
    function snow(rg, md, W, H, k) {
      var want = Math.round(W * H / (k * k * 700)), tt = performance.now() / 1000;
      if (flakes.length > want) flakes.length = want;
      while (flakes.length < want) flakes.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random(), ph: Math.random() * 6.28 });   // 처음엔 화면 전체에
      var fc = md.time === 'night' ? 'rgba(214,222,246,.9)' : 'rgba(255,255,255,.95)', sc = 'rgba(96,112,148,.35)';   // 눈송이 · 오른쪽 아래 옅은 그림자 (밝은 바탕에서도 보이게)
      flakes.forEach(function (f) {
        f.y += (.35 + f.z * .6) * k; f.x += Math.sin(tt * 1.3 + f.ph) * .35 * k;
        if (f.y > H + 4 * k) { f.y = -4 * k; f.x = Math.random() * W; }
        var sz = f.z > .8 ? 3 * k : 2 * k;   // 원본 2칸, 가까운 것은 3칸
        var X = Math.round(f.x / k) * k, Y = Math.round(f.y / k) * k;
        rg.fillStyle = sc; rg.fillRect(X + k, Y + k, sz, sz);
        rg.fillStyle = fc; rg.fillRect(X, Y, sz, sz);
      });
    }
    if (this._ov) return;
    this._ov = requestAnimationFrame(function loop(ts) {
      if (!cv.isConnected) { self._ov = 0; return; }
      self._ov = requestAnimationFrame(loop);
      if (ts - last < 50 || self.idle()) return;
      last = ts;
      var md = self.mood(), lit = md.time !== 'day' || md.weather !== 'clear', W = self.W, H = self.H, k = self.k;
      [bl, rn].forEach(function (o) {   // 방 캔버스와 같은 크기 · 확대 · 이동
        if (o.width !== W || o.height !== H) { o.width = W; o.height = H; }
        o.style.width = cv.style.width; o.style.height = cv.style.height; o.style.transform = cv.style.transform;
        o.classList.toggle('room-snap', cv.classList.contains('room-snap'));
      });
      // 번짐: 방 그림을 조명 둘레만 (가운데 진하고 바깥으로 사라지게) 오려서, 흐리게(CSS blur) 스크린으로 더함 → 색은 그대로, 밝게 뽀얗게
      var g = bl.getContext('2d'), L = self.lights || [], tt = ts / 170;   // 170ms = 방 박자 (animate) → 픽셀 빛과 같은 숨
      g.clearRect(0, 0, W, H);
      if (lit && L.length) {
        var a0 = md.time === 'night' ? .55 : md.time === 'evening' ? .42 : .38;
        g.globalCompositeOperation = 'source-over';
        L.forEach(function (p, j) {
          var r = LIGHT_R * k * .8 * breath(tt, j), gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
          gr.addColorStop(0, 'rgba(0,0,0,' + a0 + ')'); gr.addColorStop(.4, 'rgba(0,0,0,' + a0 * .45 + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
        });
        g.globalCompositeOperation = 'source-in';   // 위 모양(알파)대로 방 그림을 오림
        g.drawImage(cv, 0, 0);
        g.globalCompositeOperation = 'source-over';
      }
      // 비
      var rg = rn.getContext('2d');
      rg.clearRect(0, 0, W, H);
      waterFx(rg, W, k, ts);
      if (md.weather === 'snow') { drops.length = 0; snow(rg, md, W, H, k); return; }
      flakes.length = 0;
      if (md.weather !== 'rain') { drops.length = 0; return; }
      var want = Math.round(W * H / (k * k * 260)), px = self.px;
      while (drops.length < want) drops.push({ x: Math.random() * W, y: -Math.random() * H, v: (5 + Math.random() * 3) * k, n: 3 + (Math.random() * 3 | 0), ty: Math.random() * H * 1.1 });
      rg.fillStyle = md.time === 'night' ? 'rgba(150,170,220,.5)' : 'rgba(214,226,242,.6)';
      drops.forEach(function (d) {
        d.y += d.v; d.x -= d.v * .25;
        for (var s = 0; s < d.n; s++) rg.fillRect(Math.round((d.x + s * k * .25) / k) * k, Math.round((d.y - s * k) / k) * k, k, k);
        if (d.y < d.ty) return;
        var X = Math.round(d.x), Y = Math.round(d.ty);
        if (X >= 0 && Y >= 0 && X < W && Y < H && (px[Y * W + X] >>> 24)) {
          var i = Y * W + X;
          if (self.wF[i] && self.face[i] === 1 && self.id[i] === 0 && self.wU && ts - lastRip > 120) { lastRip = ts; self.ripple(self.wU[i], self.wV[i], .45, 10, .9); }
          else hits.push({ x: X, y: Y, t: 0 });
        }
        d.x = Math.random() * W * 1.2; d.y = -Math.random() * 40 * k; d.ty = Math.random() * H * 1.1;
      });
      hits = hits.filter(function (h) {   // 튀는 물방울: 양옆으로 두 점, 두 박자
        h.t++;
        rg.fillRect(Math.round(h.x / k - h.t) * k, Math.round(h.y / k - 1) * k, k, k);
        rg.fillRect(Math.round(h.x / k + h.t) * k, Math.round(h.y / k - 1) * k, k, k);
        return h.t < 2;
      });
    });
  };

  /** 방 전체 둘레 외곽선 (미니 디오라마처럼): 빈 곳 중 그림에 맞닿은 픽셀을 진한 선 색으로, 두께는 원본 칸 배율만큼 */
  Room.prototype.silhouette = function (pal) {
    var W = this.W, H = this.H, px = this.px, k = this.k, ol = mix(mul(pal.outline, .7), [20, 18, 24], .4);
    var col = (255 << 24) | (ol[2] << 16) | (ol[1] << 8) | ol[0], mark = [], C = this.C;
    for (var y = C ? C.y0 : 0; y < (C ? C.y1 + 1 : H); y++) for (var x = C ? C.x0 : 0; x < (C ? C.x1 + 1 : W); x++) {
      var i = y * W + x;
      if (px[i] >>> 24) continue;
      var hit = false;
      for (var dy = -k; dy <= k && !hit; dy++) for (var dx = -k; dx <= k; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > k) continue;
        var xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        if (px[yy * W + xx] >>> 24 && this.pid[yy * W + xx]) { hit = true; break; }
      }
      if (hit) mark.push(i);
    }
    for (var m = 0; m < mark.length; m++) px[mark[m]] = col;
  };

  /** 아이들 효과: 김, zzz, 밤의 불빛 */
  Room.prototype.effects = function (list, pal, night, lit) {
    var self = this, t = this.t, k = this.k;
    // 음악 재생 중: 연결된 가구 위로 음표가 흔들리며 올라가다 사라짐
    var NOTE = ['0110', '0101', '0100', '0100', '1100', '1100'];
    if (this.musicOn) list.forEach(function (fp) {
      if (!fp.m || fp.i < 0 || !isMusic(fp.it, fp.m)) return;
      var top = fp._py != null ? [fp._px, fp._py] : self.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      for (var n = 0; n < 2; n++) {
        var ph = (t + n * 6) % 12, a = 1 - ph / 12, sx = Math.round(Math.sin((t + n * 4) / 2) * 2 + (n ? 5 : -6)) * k;
        var col = n ? pal.point : pal.outline;
        for (var gy = 0; gy < NOTE.length; gy++) for (var gx = 0; gx < 4; gx++) if (NOTE[gy][gx] === '1')
          for (var q = 0; q < k * k; q++) self.dot(top[0] + sx + gx * k + (q % k), top[1] - (6 + ph * 2) * k + gy * k + Math.floor(q / k), col, a);
      }
    });
    list.forEach(function (fp) {
      var m = fp.m;
      if (!m || m.img || fp.i < 0) return;
      var dy = -(self.lift[fp.i] || 0) * k;
      var top = self.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      if (m.fx === 'steam' || (m.fx === 'zzz' && night)) self._an[fp.i] = self._an[fp.i] || 1;
      if (m.fx === 'steam') {
        var sp = m.steam || [3, 3, 9], mug = self.P(fp.x + (fp.it.flip ? sp[1] : sp[0]), fp.y + (fp.it.flip ? sp[0] : sp[1]), fp.z + sp[2]);
        for (var s = 0; s < 3; s++) {
          var ph = (t + s * 4) % 12;
          for (var q = 0; q < k; q++) self.dot(mug[0] + Math.round(Math.sin((t + s * 5) / 2)) * k + q, mug[1] - ph * k + dy, [255, 255, 255], 1 - ph / 12);
        }
      }
      if (m.fx === 'zzz' && night) {
        for (var z = 0; z < 2; z++) {
          var p2 = (t + z * 8) % 16;
          self.glyphZ(top[0] + (4 + z * 3) * k, top[1] - (6 + p2) * k + dy, pal.outline, 1 - p2 / 16);
        }
      }
      if (!lit) return;
      var glows = itemBoxes(fp.it, m, self.room).filter(function (x) { return fxHas(x.fx, 'glow'); });
      if (glows.length) self._an[fp.i] = 2;
      glows.forEach(function (b) {
        var c = self.P(b.x + b.w / 2, b.y + b.d / 2, fp.z), r0 = 14 * k;
        for (var yy = -r0; yy <= r0; yy++) for (var xx = -r0 * 2; xx <= r0 * 2; xx++) {
          var r = Math.sqrt(xx * xx / 4 + yy * yy);
          // 원본 칸 크기 점을 3칸 간격으로 (박자마다 자리를 조금씩 옮겨 반짝임)
          if (r > r0 || (Math.floor((xx + 9999) / k) + Math.floor((yy + 9999) / k) * 2 + (t >> 1)) % 3) continue;
          self.dot(c[0] + xx, c[1] + yy, [255, 255, 255], .2 * (1 - r / r0));
        }
      });
    });
  };
  Room.prototype.dot = function (x, y, rgb, a) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H || a <= 0) return;
    if (this.C && (x < this.C.x0 || x > this.C.x1 || y < this.C.y0 || y > this.C.y1)) return;
    var k = y * this.W + x, o = this.px[k];
    var r0 = o & 255, g0 = o >> 8 & 255, b0 = o >> 16 & 255, a0 = o >>> 24;
    if (!a0) { r0 = rgb[0]; g0 = rgb[1]; b0 = rgb[2]; }
    this.px[k] = (255 << 24) | ((b0 + (rgb[2] - b0) * a) << 16) | ((g0 + (rgb[1] - g0) * a) << 8) | (r0 + (rgb[0] - r0) * a);
  };
  Room.prototype.glyphZ = function (x, y, rgb, a) {
    var g = ['111', '001', '010', '100', '111'], k = this.k;
    for (var j = 0; j < 5; j++) for (var i = 0; i < 3; i++) if (g[j][i] === '1') for (var q = 0; q < k * k; q++) this.dot(x + i * k + (q % k), y + j * k + Math.floor(q / k), rgb, a);
  };

  Room.prototype.toPx = function (e) {
    var r = this.cv.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / r.width * this.W), Math.floor((e.clientY - r.top) / r.height * this.H)];
  };
  Room.prototype.hit = function (e) {
    var p = this.toPx(e);
    if (p[0] < 0 || p[1] < 0 || p[0] >= this.W || p[1] >= this.H) return -1;
    return this.id[p[1] * this.W + p[0]] - 1;
  };
  /** 화면 좌표 → 칸 {x, y, has, fx, fy}. 보이는 타일 윗면이면 그 칸, 아니면 그 층 바닥 높이의 평면에서 */
  Room.prototype.cellAt = function (e, L) {
    var p = this.toPx(e), R = this.room, z = levelZ(R, L || 0);
    if (p[0] >= 0 && p[1] >= 0 && p[0] < this.W && p[1] < this.H) {
      var kk = p[1] * this.W + p[0], t = this.tid[kk];
      if (t && this.face[kk] === 1 && Math.floor((t - 1) / 4096) === (L || 0)) {
        var c = (t - 1) % 4096, x = c % R.w, y = Math.floor(c / R.w), tt = tileAt(R, x, y, L);
        var q0 = this.unproject(p[0], p[1], z + (tt ? tileLift(tt, L || 0) : 0));
        return { x: x, y: y, has: true, fx: q0.x / T - x, fy: q0.y / T - y };
      }
    }
    var q = this.unproject(p[0], p[1], z), cx = Math.floor(q.x / T), cy = Math.floor(q.y / T);
    return { x: cx, y: cy, has: false, fx: q.x / T - cx, fy: q.y / T - cy };
  };
  /** 화면 좌표 → 벽 {L, i} (편집기 벽 지우기) */
  Room.prototype.wallAt = function (e) {
    var p = this.toPx(e);
    if (p[0] < 0 || p[1] < 0 || p[0] >= this.W || p[1] >= this.H) return null;
    var w = this.wid[p[1] * this.W + p[0]];
    return w ? { L: Math.floor((w - 1) / 4096), i: (w - 1) % 4096 } : null;
  };
  /** hover 반응: 가구를 살짝 들어 올렸다 내림 (질감·효과도 같이 움직임) */
  Room.prototype.bump = function (i) {
    var self = this, motion = this.data.motion || 'smooth';
    if (motion === 'none' || motion === 'simple') return;
    var seq = motion === 'bounce' ? [1, 3, 4, 3, 2, 2] : [1, 2, 2];
    var n = 0;
    clearInterval(this['b' + i]);
    this['b' + i] = setInterval(function () {
      if (self.hover !== i) {
        // 내려올 때도 한 단계씩
        self.lift[i] = Math.max(0, (self.lift[i] || 0) - 1);
        self.render();
        if (!self.lift[i]) clearInterval(self['b' + i]);
        return;
      }
      if (n < seq.length) { self.lift[i] = seq[n++]; self.render(); }
    }, 50);
  };
  /** 움직임을 쉴 때: 탭이 숨었거나, 열린 창(게시판 등)이 방을 거의 다 덮었을 때 (0.5초마다 한 번만 잼) */
  Room.prototype.idle = function () {
    if (document.hidden) return true;
    var n = performance.now();
    if (n - (this._idleAt || 0) < 500) return this._idle;
    this._idleAt = n;
    var cov = false, mode = document.documentElement.getAttribute('data-pause') || 'cover';   // 관리 > 사이트 설정 > 성능
    if (mode === 'never') return (this._idle = false);
    if (mode === 'open' && document.documentElement.classList.contains('sheet-open')) return (this._idle = true);
    if (document.documentElement.classList.contains('sheet-open')) {
      var st = this.cv.parentNode.getBoundingClientRect();
      var L = Math.max(0, st.left), T = Math.max(0, st.top), R = Math.min(innerWidth, st.right), B = Math.min(innerHeight, st.bottom);
      var area = Math.max(0, R - L) * Math.max(0, B - T);
      if (area > 0) {
        document.querySelectorAll('.as-sheet:not([data-phase=out])').forEach(function (sh) {
          var q = sh.getBoundingClientRect();
          var w = Math.max(0, Math.min(R, q.right) - Math.max(L, q.left)), h = Math.max(0, Math.min(B, q.bottom) - Math.max(T, q.top));
          if (w * h >= area * 0.85) cov = true;
        });
      }
    }
    this._idle = cov;
    return cov;
  };
  Room.prototype.animate = function () {
    var self = this, motion = this.data.motion || 'smooth';
    this.overlays();
    if (motion === 'none' || this.timer) return;
    var cLast = performance.now();
    // '움직임 줄이기'(접근성 설정)면 간격을 3배로
    var slow = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 3 : 1;
    this.ctimer = setInterval(function () { var n = performance.now(), dt = Math.min(.3, (n - cLast) / 1000); cLast = n; if (!self.idle()) self.charTick(dt); }, 110 * slow);
    this.timer = setInterval(function () {
      self.t++;
      if (self.idle()) return;
      // 평소에는 움직이는 가구 둘레만 다시 그림. 1분에 한 번은 전체 (밤·낮이 바뀌는 시각 등)
      if (!self.rects || Date.now() - (self._full || 0) > 60000) { self.render(); return; }
      self.rects.forEach(function (r) { self.render(r); });
    }, 170 * slow);
    // 물: 사이사이에 물 픽셀만 다시 칠해 부드럽게 (가벼움). 움직임 줄이기면 물결은 쉼
    if (slow === 1) this.wtimer = setInterval(function () { if (!self._wk && !self.idle()) self.waterTick(); }, 60);
  };
  /** 화면 칸 ÷ 원본 칸 = 정수 배율로만 확대 */
  Room.prototype.fit = function (box) {
    var R = this.room, want = Math.max(1, Math.round((R.cell || 64) / (R.base === 64 ? 64 : 32)));
    var s = want; // 화면 칸 크기 그대로 (넘치면 감싼 칸이 가로 스크롤)
    this.cv.style.width = this.W * s + 'px';
    this.cv.style.height = this.H * s + 'px';
    this.scale = s;
    return s;
  };

  /** 가구 하나만 그린 작은 그림 (편집기 목록용) */
  function thumb(id, assets, tokens, palKind) {
    var m = modelOf(id, assets);
    if (!m) return null;
    var it = m.wall ? { m: id, wall: 'r', u: 0, v: 0 } : { m: id, x: 0, y: 0 };
    var cv = document.createElement('canvas');
    var r = new Room(cv, { room: { w: 4, d: 4, wh: 32, floors: 1, palette: palKind || 'natural', time: 'day', levels: [{ tiles: fullTiles({ w: 4, d: 4 }, 'n'), walls: [] }], items: [it] }, assets: assets, motion: 'none' },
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
  function swatch(key, palKind, tokens) { var p = palette(palKind, tokens || {}); var c = p[key] || p.f_n; return 'rgb(' + c.join(',') + ')'; }

  window.OrRoom = {
    Room: Room, modelOf: modelOf, footprint: footprint, dims: dims, varIndex: varIndex, hangLift: hangLift, isMusic: isMusic, levelOf: levelOf, isProp: isProp, defaultLevel: defaultLevel, canHold: canHold, topOf: topOf, isDecal: isDecal, supportsUnder: supportsUnder, layout: layout, thumb: thumb, norm: norm, stackFrame: stackFrame,
    tileAt: tileAt, setTile: setTile, fullTiles: fullTiles, emptyTiles: emptyTiles, wallList: wallList, setWall: setWall, hasWall: hasWall,
    load: LOAD, STAIRS: STAIRS, stairHoles: stairHoles, levelZ: levelZ, groundAt: groundAt, wallGround: wallGround, packCode: packCode, registerPacks: registerPacks, PACK: PACK, loadPack: loadPack, loadImg: loadImg, FLOORS: FLOORS, WALLS: WALLS, STEP: STEP, swatch: swatch, wallTop: wallTop, T: T, DS: DS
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

  /* ---------- 방 캐릭터: 혼자 돌아다님 (room.char — 관리자가 그림 12장을 올림) ----------
     - 앞(f) · 뒤(b) · 왼쪽(l) · 오른쪽(r) × [서 있기, 걷기1, 걷기2]. 빠진 그림은 같은 방향 서 있기 → 반대쪽 좌우 뒤집기 → 앞으로 채움
     - 높이가 이어지는 바닥을 따라 걸음(어느 층이든 · 계단으로 층 사이): 벽 · 울타리는 넘지 않고, 가구에 막히고, 6단위보다 큰 단차는 오르지 않음. 물에서는 아래가 잠김
     - 가구 · 비치는 벽 · 계단 디딤과 같은 상자 정렬로 앞뒤가 정해짐 (charBoxes). 깔개 위에 서면 깔개 뒤에 */
  var CHIMG = {};
  function charImg(f) {
    if (!f) return null;
    var src = 'assets/uploads/char/' + f;
    if (CHIMG[src] !== undefined) return CHIMG[src];
    CHIMG[src] = null;
    var im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      var g = c.getContext('2d'); g.drawImage(im, 0, 0);
      var d = g.getImageData(0, 0, im.width, im.height).data, top = im.height;
      for (var i = 3; i < d.length; i += 4) if (d[i] > 100) { top = Math.min(top, Math.floor((i >> 2) / im.width)); break; }
      CHIMG[src] = { w: im.width, h: im.height, d: d };
      CHAR_WAIT.forEach(function (f) { f(); }); CHAR_WAIT.length = 0;
    };
    im.src = src;
    return null;
  }
  var CHAR_WAIT = [];
  /** 켜진 캐릭터 목록 (그림이 한 장이라도 있는 것). 예전 한 마리(room.char)도 받아 줌 */
  Room.prototype.charList = function () {
    var R = this.room, list = R.chars || (R.char ? [Object.assign({ id: 'c0' }, R.char)] : []);
    return list.filter(function (c) { return c && c.on === '1' && c.sp && ['f', 'b', 'l', 'r'].some(function (d) { return c.sp[d] && c.sp[d].some(Boolean); }); });
  };
  /** 지금 방향 · 걸음에 맞는 그림 → { img, mirror } */
  Room.prototype.charFrame = function (ch, def) {
    var sp = def.sp, idx = ch.mode === 'walk' ? 1 + (ch.step % 2) : 0;
    var pick = function (d, i) { var row = sp[d] || []; return row[i] || row[0] || ''; };
    var opp = { l: 'r', r: 'l' }[ch.dir], f = pick(ch.dir, idx), mirror = false;
    if (!f && opp) { f = pick(opp, idx); mirror = !!f; }
    if (!f) f = pick('f', idx) || pick('b', idx) || pick('l', idx) || pick('r', idx);
    return { img: charImg(f), mirror: mirror, src: f ? 'assets/uploads/char/' + f : '' };
  };
  /** 방의 계단들 (자리 · 높이) */
  Room.prototype.stairs = function () {
    if (this._st) return this._st;
    var R = this.room, nL = Math.min(R.floors, R.levels.length);
    this._holes = stairHoles(R);
    return (this._st = (R.items || []).filter(function (it) { return /^s:/.test(it.m || '') && stairModel(it.m) && (it.f || 0) < nL; }).map(function (it) { return stairGeo(it, R); }));
  };
  /** 화면 점이 계단(it) 위라면 경사 위의 그 자리 → { wx, wy, g } (경사를 따라가며 화면에서 가장 가까운 점) */
  Room.prototype.stairPoint = function (it, e) {
    var g = this.stairs().filter(function (o) { return o.it === it; })[0], p = this.toPx(e), best = null;
    if (!g) return null;
    for (var a = 0; a <= g.len; a += .5) {
      var wx = g.ax === 'y' ? g.X + T / 2 : (g.neg ? g.X + g.len - a : g.X + a), wy = g.ax === 'y' ? (g.neg ? g.Y + g.len - a : g.Y + a) : g.Y + T / 2;
      var q = this.P(wx, wy, stairZ(g, a)), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!best || d < best.d) best = { d: d, wx: wx, wy: wy };
    }
    if (best.d > 8 * this.k) return null;
    var gs = this.grounds(best.wx, best.wy).filter(function (o) { return o.st === g; })[0];
    return gs ? { wx: best.wx, wy: best.wy, g: gs } : null;
  };
  /** 그 자리(x, y)에서 설 수 있는 바닥들: 층마다 바닥 칸 + 계단 위 (계단이 덮은 바닥 칸은 빼고)
     → [{ z, L(그릴 층), wL(부딪히는 벽의 층), sink, st(계단이면) }] */
  Room.prototype.grounds = function (x, y) {
    var R = this.room, cx = Math.floor(x / T), cy = Math.floor(y / T), out = [], under = {}, nL = Math.min(R.floors, R.levels.length);
    if (x < 0 || y < 0 || cx >= R.w || cy >= R.d) return out;
    this.stairs().forEach(function (g) {
      var p = stairProg(g, x, y);
      if (p == null) return;
      under[g.L] = 1;
      // 반 넘게 오르면 위층 벽에 부딪힘. 그리는 층: 뒤로 오르는 계단은 위층 바닥판이 뒤에 있어 위층과 함께, 앞으로 오르는 계단은 앞 디딤이 가려야 하므로 그 층에서
      var up = p > .5 && g.L + 1 < nL ? g.L + 1 : g.L;
      out.push({ z: stairZ(g, p * g.len), L: g.neg ? up : g.L, wL: up, sink: 0, st: g });
    });
    for (var L = 0; L < nL; L++) {
      if (under[L]) continue;
      var t = this._holes[L + ':' + cx + ',' + cy] ? null : tileAt(R, cx, cy, L);   // 계단 구멍은 바닥 없음
      if (t) out.push({ z: levelZ(R, L) + tileLift(t, L), L: L, wL: L, sink: WATERS.indexOf(t.m) >= 0 ? 6 : 0 });   // 물이면 6단위 잠김
    }
    return out;
  };
  /** 지금 높이(zRef)에서 이어지는 바닥 (6단위 안에서 가장 가까운 것) */
  Room.prototype.charGround = function (x, y, zRef) {
    var best = null;
    this.grounds(x, y).forEach(function (g) { var d = Math.abs(g.z - zRef); if (d <= 6 && (!best || d < Math.abs(best.z - zRef))) best = g; });
    return best;
  };
  /** 칸 경계를 넘을 때 그 층의 벽 · 울타리에 막히는지 */
  Room.prototype.charWall = function (ax, ay, bx, by, wL) {
    var R = this.room, walls = wallList(R, Math.min(wL, R.levels.length - 1)), ca = [Math.floor(ax / T), Math.floor(ay / T)], cb = [Math.floor(bx / T), Math.floor(by / T)];
    if (ca[0] !== cb[0]) { var X = Math.max(ca[0], cb[0]); if (walls.some(function (w) { return w.s === 'l' && w.x === X && w.y === cb[1]; })) return true; }
    if (ca[1] !== cb[1]) { var Y = Math.max(ca[1], cb[1]); if (walls.some(function (w) { return w.s === 'r' && w.y === Y && w.x === cb[0]; })) return true; }
    return false;
  };
  /** (ax, ay, az) → (bx, by) 한 걸음: 갈 수 있으면 그 자리의 바닥, 아니면 null
     (벽 · 울타리 · 가구 · 높은 단차 · 같은 층의 다른 캐릭터. solo 면 다른 캐릭터는 보지 않음 — 길 찾기용) */
  Room.prototype.charStep = function (ax, ay, az, bx, by, me, solo) {
    var gb = this.charGround(bx, by, az);
    if (!gb || this.charWall(ax, ay, bx, by, gb.wL)) return null;
    var ga = this.charGround(ax, ay, az);
    if (ga && ga.st !== gb.st && ((ga.st && stairSide(ga.st, bx, by)) || (gb.st && stairSide(gb.st, ax, ay)))) return null;   // 난간 너머로는 못 감
    var r = 1.5, fl = gb.st ? gb.st.L : gb.L;
    if ((this._fps || []).some(function (fp) {
      if ((fp.it.f || 0) !== fl || fp.m.wall || fp.m.stair || fp.lv === 0 || fp.i < 0) return false;
      return bx > fp.x - r && bx < fp.x + fp.w + r && by > fp.y - r && by < fp.y + fp.d + r;
    })) return null;
    if (solo) return gb;
    // 다른 캐릭터와 겹치지 않게 (멀어지는 걸음은 허용 — 겹친 채 갇히지 않게)
    var chs = this.chs || {};
    return Object.keys(chs).some(function (id) {
      var o = chs[id]; if (o === me || o.lost || o.held || o.L !== gb.L) return false;
      var nb = Math.hypot(bx - o.x, by - o.y), na = Math.hypot(ax - o.x, ay - o.y);
      return nb < 4 && nb < na;
    }) ? null : gb;
  };
  /** 한 칸 가운데에서 이웃 칸 가운데로 걸어갈 수 있는지 (1단위씩 따라가며 높이가 이어져야) → 도착한 높이 */
  Room.prototype.charWalk = function (ax, ay, az, bx, by) {
    var n = Math.ceil(Math.hypot(bx - ax, by - ay)), z = az, px = ax, py = ay;
    for (var i = 1; i <= n; i++) {
      var qx = ax + (bx - ax) * i / n, qy = ay + (by - ay) * i / n, g = this.charStep(px, py, z, qx, qy, null, true);
      if (!g) return null;
      z = g.z; px = qx; py = qy;
    }
    return z;
  };
  /** 길 찾기: 지금 자리에서 칸 가운데를 따라 갈 수 있는 곳을 모두 찾고(계단으로 층 사이도), 그중 하나를 골라 그 길 */
  Room.prototype.charRoute = function (ch) {
    var R = this.room, self = this, key = function (cx, cy, z) { return cx + ',' + cy + ',' + Math.round(z); };
    var sx = Math.floor(ch.x / T), sy = Math.floor(ch.y / T), sz = this.charWalk(ch.x, ch.y, ch.z, sx * T + T / 2, sy * T + T / 2);
    if (sz == null) return null;
    var start = { cx: sx, cy: sy, z: sz, k: key(sx, sy, sz), from: null }, seen = {}, q = [start], all = [];
    var nav = this._nav || (this._nav = {});   // 칸(높이)마다 갈 수 있는 이웃 — 한 번 구하면 다음 그리기까지 그대로 씀
    seen[start.k] = start;
    while (q.length && all.length < 400) {
      var a = q.shift(); all.push(a);
      if (!nav[a.k]) nav[a.k] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(function (d) {
        var nx = a.cx + d[0], ny = a.cy + d[1];
        if (nx < 0 || ny < 0 || nx >= R.w || ny >= R.d) return null;
        var z = self.charWalk(a.cx * T + T / 2, a.cy * T + T / 2, a.z, nx * T + T / 2, ny * T + T / 2);
        return z == null ? null : { cx: nx, cy: ny, z: z, k: key(nx, ny, z) };
      }).filter(Boolean);
      nav[a.k].forEach(function (nb) {
        if (seen[nb.k]) return;
        seen[nb.k] = { cx: nb.cx, cy: nb.cy, z: nb.z, k: nb.k, from: a }; q.push(seen[nb.k]);
      });
    }
    if (all.length < 2) return null;
    // 다른 높이(층)로 가는 곳을 조금 더 자주 고름 → 계단을 오르내림
    var far = all.filter(function (n) { return Math.abs(n.z - ch.z) > 10; });
    var pool = far.length && Math.random() < .45 ? far : all.slice(1), goal = pool[(Math.random() * pool.length) | 0], path = [];
    for (var n = goal; n && n !== start; n = n.from) path.unshift({ x: n.cx * T + T / 2, y: n.cy * T + T / 2 });
    // 마지막 칸 안에서는 아무 데나 (칸 가운데에만 서 있지 않게)
    var last = path[path.length - 1];
    if (last) { last.x += (Math.random() - .5) * (T - 3); last.y += (Math.random() - .5) * (T - 3); }
    return path;
  };
  /** L 층의 정렬에 넣을 상자들 (마리마다 그리기 함수 포함) */
  Room.prototype.charBoxes = function (L) {
    var self = this, list = this.charList(), out = [];
    this.chs = this.chs || {};
    list.forEach(function (def) {
      var ch = self.chs[def.id] || (self.chs[def.id] = self.charStart(def));
      if (!ch) { delete self.chs[def.id]; return; }
      ch.def = def;
      if (ch.held || ch.lost || (ch.L || 0) !== L) return;   // 집어 들었거나 방 밖에서 길 잃은 중 · 다른 층
      // 앞뒤 판정용 칸 상자: 그림 크기와 상관없이 캐릭터가 선 칸 하나를 차지한 가구처럼 (옆 칸 난간 · 가구와 앞뒤가 칸 단위로 갈림)
      var cx = Math.floor(ch.x / T) * T, cy = Math.floor(ch.y / T) * T;
      out.push({ x: ch.x - 2, y: ch.y - 2, z: ch.z, w: 4, d: 4, h: 14, isChar: true, wkey: Math.floor(ch.x / T) + Math.floor(ch.y / T), m: {}, it: {}, lv: 1, layer: 0,
        tile: { x: cx, y: cy, z: ch.z, w: T, d: T, h: 14, isChar: true }, pseudo: function () { self.charDraw(ch); } });
    });
    return out;
  };
  Room.prototype.charStart = function (def) {
    var R = this.room, cand = [];
    for (var y = 0; y < R.d; y++) for (var x = 0; x < R.w; x++) {
      var t = tileAt(R, x, y, 0), cx = x * T + T / 2, cy = y * T + T / 2;
      if (t && this.charStep(cx, cy, levelZ(R, 0) + tileLift(t, 0), cx, cy)) cand.push([x, y]);
    }
    if (!cand.length) return null;
    var c = cand[(Math.random() * cand.length) | 0], px0 = c[0] * T + 1 + Math.random() * (T - 2), py0 = c[1] * T + 1 + Math.random() * (T - 2), t0 = tileAt(R, c[0], c[1], 0);
    var g = this.charGround(px0, py0, levelZ(R, 0) + tileLift(t0, 0)) || { z: levelZ(R, 0) + tileLift(t0, 0), sink: 0, L: 0 };
    return { x: px0, y: py0, z: g.z, sink: g.sink, L: g.L, dir: 'f', mode: 'idle', until: performance.now() + 800 + Math.random() * 2000, step: 0, tx: 0, ty: 0, def: def };
  };
  /** 캐릭터 그리기: 발(아래 가운데)이 바닥 점에 오게, 원본 64 기준 그림을 화면 배율로. 물이면 수면 아래는 그리지 않음. 떨어진 직후엔 땀방울 */
  Room.prototype.charDraw = function (ch) {
    var fr = this.charFrame(ch, ch.def), im = fr.img;
    if (!im) { var self = this; CHAR_WAIT.push(function () { self.render(); }); return; }
    var s = this.k * 32 / 64 * (ch.def.size || 100) / 100, k = this.k;
    var foot = this.P(ch.x, ch.y, ch.z - ch.sink), water = ch.sink ? this.P(ch.x, ch.y, ch.z)[1] : Infinity;
    var dw = Math.round(im.w * s), dh = Math.round(im.h * s), x0 = Math.round(foot[0] - dw / 2), y0 = Math.round(foot[1] - dh), W = this.W, H = this.H, C = this.C;
    var pid = (this._chPid = (this._chPid || 7000000) + 1);
    ch.pid = pid;   // 누른 픽셀이 이 캐릭터인지 (charHit)
    // 깊이: 캐릭터가 차지하는 작은 상자(발 둘레 4×4, 그림 높이). 그림이 상자보다 넓은 부분은 상자 폭 안으로 당겨 계산
    //   (화면을 마주 보는 세로판으로 하면 넓은 단차 · 상자와 비스듬히 엇갈려 캐릭터가 가로로 잘림)
    var cb = { x: ch.x - 2, y: ch.y - 2, w: 4, d: 4, z: ch.z - ch.sink, h: dh / (2 * k) }, aLo = cb.x - (cb.y + cb.d), aHi = cb.x + cb.w - cb.y;
    var depthOf = function (X, Y) {
      var q = this.scrAB(X, Y), A = Math.max(aLo, Math.min(aHi, q[0])), B = q[1];
      var sv = Math.min(2 * (cb.x + cb.w) - A, 2 * (cb.y + cb.d) + A);
      if ((sv - B) / 2 < cb.z) sv = 2 * cb.z + B;   // 발밑보다 아래로 내려온 픽셀은 발 높이로
      return 1.5 * sv - B / 2;
    }.bind(this);
    // a = 그림의 불투명도: 반투명 가장자리는 뒤 색과 섞음 (불투명하게 찍으면 둘레에 회색 테가 생김) — 누르기 · 외곽선에는 끼지 않음
    var put = function (X, Y, c, a) {
      if (X < 0 || X >= W || Y < 0 || Y >= H || (C && (X < C.x0 || X > C.x1 || Y < C.y0 || Y > C.y1))) return false;
      var kk = Y * W + X, soft = a != null && a < 250;
      if (!this.ztestS(kk, depthOf(X, Y), soft, ch.L || 0)) return false;
      if (soft) {
        var o0 = this.px[kk], t = a / 255;
        if (!(o0 >>> 24)) return false;
        var r = (o0 & 255) + ((c & 255) - (o0 & 255)) * t, g = (o0 >> 8 & 255) + ((c >> 8 & 255) - (o0 >> 8 & 255)) * t, b = (o0 >> 16 & 255) + ((c >> 16 & 255) - (o0 >> 16 & 255)) * t;
        this.px[kk] = (255 << 24) | (b << 16) | (g << 8) | r;
        return true;
      }
      this.px[kk] = c; this.id[kk] = 0; this.pid[kk] = pid; this.grp[kk] = pid; this.face[kk] = 9; this.wF[kk] = 0;
      return true;
    }.bind(this);
    // 발밑 그림자: 바닥에 납작한 타원 하나 (테두리 없이 옅게 어둡힘, 픽셀 단위). 물에 잠겼으면 없음
    //   자리: 그림 아래쪽의 투명한 여백을 빼고, 실제로 색이 있는 맨 아랫줄(= 발바닥)에 · 가로는 그 줄의 색 있는 칸 가운데
    if (im.foot == null) {
      im.foot = im.h - 1; im.footX = im.w / 2;
      found: for (var fy = im.h - 1; fy >= 0; fy--) for (var fx = 0; fx < im.w; fx++) if (im.d[(fy * im.w + fx) * 4 + 3] >= 16) { im.foot = fy; break found; }
      var fx0 = im.w, fx1 = -1;
      for (var fy2 = Math.max(0, im.foot - 2); fy2 <= im.foot; fy2++) for (var fx2 = 0; fx2 < im.w; fx2++) if (im.d[(fy2 * im.w + fx2) * 4 + 3] >= 16) { fx0 = Math.min(fx0, fx2); fx1 = Math.max(fx1, fx2); }
      if (fx1 >= 0) im.footX = (fx0 + fx1 + 1) / 2;
    }
    var shR = Math.max(3, Math.round(dw * .3)), shV = Math.max(2, Math.round(shR * .45));
    var shX = x0 + Math.round((fr.mirror ? im.w - im.footX : im.footX) * s), shY = y0 + Math.round((im.foot + 1) * s) - Math.round(shV * .35);
    if (!ch.sink) {
      for (var sy2 = -shV; sy2 <= shV; sy2++) for (var sx2 = -shR; sx2 <= shR; sx2++) {
        if ((sx2 * sx2) / (shR * shR) + (sy2 * sy2) / (shV * shV) > 1) continue;
        put(shX + sx2, shY + sy2, 0xFF000000, 60);   // 검정을 약 24% 섞음
      }
    }
    for (var yy = 0; yy < dh; yy++) {
      var Y = y0 + yy;
      if (Y >= water - k) continue;
      var sy = Math.min(im.h - 1, Math.floor(yy / s));
      for (var xx = 0; xx < dw; xx++) {
        var sx = Math.min(im.w - 1, Math.floor(xx / s)); if (fr.mirror) sx = im.w - 1 - sx;
        var o = (sy * im.w + sx) * 4;
        var al = im.d[o + 3];
        if (al < 16) continue;
        put(x0 + xx, Y, (255 << 24) | (im.d[o + 2] << 16) | (im.d[o + 1] << 8) | im.d[o], al);
      }
    }
    if (ch.sweat > performance.now()) {   // 땀방울: 머리 오른쪽 위에 작은 물방울 (위가 뾰족)
      var D = ['..#..', '.###.', '#####', '#####', '.###.'], sx0 = x0 + dw - Math.round(dw * .1), sy0 = y0 - 2 * k, u = Math.max(1, Math.round(s * 1.5));
      D.forEach(function (row, r) {
        for (var q = 0; q < row.length; q++) if (row[q] === '#') {
          var col = r === 2 && q === 1 ? 0xFFFFFFFF : (255 << 24) | (250 << 16) | (200 << 8) | 120;   // 반짝 한 점 + 하늘색 (ABGR)
          for (var a = 0; a < u; a++) for (var b = 0; b < u; b++) put(sx0 + q * u + a, sy0 + r * u + b, col);
        }
      });
    }
    ch.rect = [x0 - 2 * k, y0 - 4 * k, x0 + dw + 4 * k, y0 + dh + Math.max(2 * k, shV + k)];   // 그림자까지
    ch.hitBox = [x0, y0, x0 + dw, y0 + dh];   // 잡기 범위: 그림 네모 (픽셀 하나하나가 아니라)
  };
  /** 캔버스 픽셀 (px, py) 에 그려진 캐릭터 → 그 상태 (없으면 null) */
  //   그림 픽셀 위면 그 캐릭터, 아니면 그림 네모(가장자리 여유 포함) 안에서 화면 앞(발이 아래)인 캐릭터 — 가는 그림도 잡기 쉽게
  Room.prototype.charHit = function (px, py) {
    var chs = this.chs || {}, W = this.W, best = null, pad = 2 * this.k;
    if (px < 0 || py < 0 || px >= W || py >= this.H) return null;
    var p = this.pid[py * W + px];
    for (var id in chs) { var ch = chs[id]; if (!ch.held && !ch.lost && ch.pid === p) return ch; }
    // 가구 · 벽에 가려진 자리는 그 물건을 누른 것으로 (가구 메뉴를 막지 않게)
    if (this.id[py * W + px] > 0) return null;
    for (var id2 in chs) {
      var c = chs[id2], b = c.hitBox;
      if (c.held || c.lost || !b) continue;
      if (px >= b[0] - pad && px <= b[2] + pad && py >= b[1] - pad && py <= b[3] + pad && (!best || b[3] > best.hitBox[3])) best = c;
    }
    return best;
  };
  /** 한 박자: 마리마다 쉬다가 갈 곳을 골라 걸어감 (대개 길을 찾아 칸을 따라 · 계단으로 층 사이도, 가끔 그냥 곧장).
     곧장 가다 울타리 없는 가장자리를 만나면 대개 멈추고, 가끔 발을 헛디뎌 아래로 떨어짐 → 땀방울.
     움직인 마리의 지난 자리 + 새 자리만 다시 그림 */
  Room.prototype.charTick = function (dt) {
    var self = this, R = this.room, list = this.charList(), now = performance.now(), ids = {};
    this.chs = this.chs || {};
    list.forEach(function (d) { ids[d.id] = d; });
    // 목록에서 빠지거나 꺼진 마리는 지움
    var gone = Object.keys(this.chs).filter(function (id) { return !ids[id]; });
    if (gone.length) { gone.forEach(function (id) { if (self.chs[id].el) self.chs[id].el.remove(); delete self.chs[id]; }); this.render(); return; }
    if (list.some(function (d) { return !self.chs[d.id]; })) { this.render(); return; }   // 새 마리: 전체를 그리며 자리 잡음
    var rest = function (ch, a, b) { ch.mode = 'idle'; ch.path = null; ch.straight = false; ch.until = now + a + Math.random() * b; };
    list.forEach(function (def) {
      var ch = self.chs[def.id], old = ch.rect, moved = false;
      ch.def = def;
      if (ch.held || ch.lost) return;
      if (ch.sweat && now > ch.sweat) { ch.sweat = 0; moved = true; }
      if (ch.fall) {   // 떨어지는 중: 점점 빨라지며 아래 바닥까지
        ch.fall.v += 260 * dt; ch.z -= ch.fall.v * dt;
        if (ch.z <= ch.fall.g.z) {
          var g0 = ch.fall.g; ch.z = g0.z; ch.sink = g0.sink; ch.L = g0.L; ch.fall = null;
          ch.sweat = now + 1600; ch.dir = 'f'; rest(ch, 1400, 800);
          if (g0.sink) self.ripple(ch.x, ch.y, 1.2, 9, 1.1);   // 물에 퐁당
        }
        if (old) self.render(old);
        if (ch.rect) self.render(ch.rect);
        return;
      }
      if (ch.mode === 'idle') {
        if (now < ch.until) { if (moved && old) self.render(old); return; }
        // 서 있던 자리가 없어졌으면(편집기에서 계단 · 바닥을 치움) 아래 바닥으로 떨어지고, 가구가 덮쳤으면 빈자리로 옮겨 섬
        var here = self.charGround(ch.x, ch.y, ch.z);
        if (!here) {
          var dn = null;
          self.grounds(ch.x, ch.y).forEach(function (o) { if (o.z < ch.z && (!dn || o.z > dn.z)) dn = o; });
          if (dn) { ch.fall = { g: dn, v: 0 }; return; }
        }
        if (!here || !self.charStep(ch.x, ch.y, ch.z, ch.x, ch.y, ch)) {
          var fresh = self.charStart(def);
          if (fresh) { ch.x = fresh.x; ch.y = fresh.y; ch.z = fresh.z; ch.sink = fresh.sink; ch.L = fresh.L; }
          rest(ch, 600, 600); self.render(); return;
        }
        ch.path = Math.random() < .7 ? self.charRoute(ch) : null;
        ch.straight = !ch.path;
        if (ch.straight) {   // 곧장: 같은 높이의 아무 칸이나 (가장자리를 만나면 멈추거나 떨어짐)
          var tx = Math.floor(Math.random() * R.w), ty = Math.floor(Math.random() * R.d);
          ch.path = [{ x: tx * T + 1 + Math.random() * (T - 2), y: ty * T + 1 + Math.random() * (T - 2) }];
        }
        if (!ch.path || !ch.path.length || Math.hypot(ch.path[ch.path.length - 1].x - ch.x, ch.path[ch.path.length - 1].y - ch.y) < 3) { rest(ch, 800, 600); return; }
        ch.mode = 'walk';
      }
      var tg = ch.path[0], dx = tg.x - ch.x, dy = tg.y - ch.y, dist = Math.hypot(dx, dy), v = 9 * (def.speed || 100) / 100 * dt;
      if (dist < .5) { ch.path.shift(); if (!ch.path.length) rest(ch, 1200, 2800); }
      else {
        var nx = ch.x + dx / dist * Math.min(v, dist), ny = ch.y + dy / dist * Math.min(v, dist);
        // 화면에서 움직이는 방향 → 그림 방향 (x 는 오른쪽 아래, y 는 왼쪽 아래로)
        var vx = dx - dy, vy = dx + dy;
        ch.dir = Math.abs(vx) > Math.abs(vy) * .8 ? (vx > 0 ? 'r' : 'l') : (vy > 0 ? 'f' : 'b');
        var g = self.charStep(ch.x, ch.y, ch.z, nx, ny, ch);
        if (!g) {
          // 울타리 · 벽 없는 가장자리 너머가 아래 바닥이면: 곧장 걷던 중에 가끔 발을 헛디딤
          var below = null;
          var cur = self.charGround(ch.x, ch.y, ch.z);
          if (ch.straight && !(cur && cur.st) && !self.charGround(nx, ny, ch.z)) self.grounds(nx, ny).forEach(function (o) { if (o.z < ch.z - 6 && (!below || o.z > below.z)) below = o; });
          if (below && !self.charWall(ch.x, ch.y, nx, ny, ch.L) && Math.random() < .25) {
            ch.x = nx; ch.y = ny; ch.fall = { g: below, v: 0 }; ch.mode = 'idle'; ch.path = null;
          } else rest(ch, 600, 1200);
        } else {
          ch.x = nx; ch.y = ny; ch.z = g.z; ch.sink = g.sink; ch.L = g.L; ch.step++;
          if (g.sink && g.L === 0 && Math.random() < .25) self.ripple(nx, ny, .5, 8, .8);   // 물에서 걸으면 잔물결
        }
      }
      if (old) self.render(old);
      if (ch.rect) self.render(ch.rect);
    });
  };


  /* ---------- 캐릭터 집기 · 놓기 · 길 잃기 ----------
     - 방 안 캐릭터를 누르면 집어 듦 (화면 위 그림이 손가락을 따라옴). 방 바닥 위에 놓으면 그 자리에 섬
     - 방 밖(또는 걸을 수 없는 곳)에 놓으면 길을 잃음: 화면 전체를 빠르게 서성이며 방향을 자주 바꾸고, 가끔 '?' 와 땀방울
     - 길 잃은 캐릭터도 다시 집어 방 바닥에 놓으면 돌아감 (저장하지 않음 — 새로 고치면 방으로) */
  function grabChars(sec, cv, room) {
    var lostLoop = 0, suppress = 0;
    var editing = function () { return sec.classList.contains('room-editing'); };
    var cssK = function () { var r = cv.getBoundingClientRect(); return r.width / room.W; };   // 캔버스 픽셀 → 화면 px
    var spriteSize = function (ch, f) { var s = room.k * 32 / 64 * (ch.def.size || 100) / 100 * cssK(); return [f.img.w * s, f.img.h * s]; };
    function face(ch) {   // 화면 위 그림 (방향 · 걸음에 맞춰)
      var f = room.charFrame(ch, ch.def);
      if (!f.img) return;
      var el = ch.el;
      if (!el) {
        el = ch.el = document.createElement('div'); el.className = 'char-fly';
        el.innerHTML = '<img alt="" draggable="false"><span class="cf-q" aria-hidden="true">?</span><span class="cf-sw" aria-hidden="true"></span>';
        el.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); pick(ch, e); });
        document.body.appendChild(el);
      }
      var sz = spriteSize(ch, f), im = el.firstChild;
      if (im.getAttribute('src') !== f.src) im.src = f.src;
      im.style.width = sz[0] + 'px'; im.style.height = sz[1] + 'px';
      im.style.transform = f.mirror ? 'scaleX(-1)' : '';
      ch.sw = sz[0]; ch.sh = sz[1];
    }
    function at(ch, x, y) { ch.lx = x; ch.ly = y; ch.el.style.transform = 'translate(' + Math.round(x - ch.sw / 2) + 'px,' + Math.round(y - ch.sh) + 'px)'; }   // (x, y) = 발
    function pick(ch, e) {
      if (editing()) return;
      ch.held = true; ch.mode = 'idle';
      room.render();
      face(ch);
      if (!ch.el) { ch.held = false; return; }
      ch.el.classList.add('held'); ch.el.classList.remove('lost');
      var off = ch.sh * .45;   // 몸 가운데쯤을 잡은 것처럼
      at(ch, e.clientX, e.clientY + off);
      var move = function (ev) { at(ch, ev.clientX, ev.clientY + off); };
      var up = function (ev) {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        drop(ch, ev.clientX, ev.clientY + off);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    }
    function drop(ch, x, y) {
      ch.held = false; ch.el.classList.remove('held');
      suppress = Date.now();   // 놓을 때 생기는 click 이 가구 메뉴를 열지 않게
      var r = cv.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        var f = pointFloor(ch, x, y);
        if (f) { land(ch, f.wx, f.wy, f.g); return; }   // 방 바닥(어느 층이든) → 그 자리에 섬
      }
      // 방 밖 → 길을 잃음
      ch.lost = true; ch.el.classList.add('lost');
      at(ch, Math.max(ch.sw / 2, Math.min(innerWidth - ch.sw / 2, x)), Math.max(ch.sh, Math.min(innerHeight, y)));
      ch.vx = 0; ch.vy = 0; ch.turn = 0; ch.qT = performance.now() + 400; ch.fT = 0; ch.fall = null;
      ch.calm = performance.now() + 1500;   // 놓자마자 도로 방에 들어가지 않게 잠깐은 길을 잃은 채로
      if (!lostLoop) lostLoop = requestAnimationFrame(wander);
    }
    function land(ch, wx, wy, g) {   // 방으로 돌아감
      ch.x = wx; ch.y = wy; ch.z = g.z; ch.sink = g.sink; ch.L = g.L; ch.lost = false; ch.fall = null; ch.path = null; ch.sweat = 0; ch.mode = 'idle'; ch.dir = 'f'; ch.until = performance.now() + 900;
      if (ch.el) ch.el.remove();
      ch.el = null; ch.rect = null;
      room.render();
    }
    /** 화면 점 (x, y) 가 보이는 방 바닥 위인지 → { wx, wy, g } (무대 밖 · 가려진 곳 · 걸을 수 없는 곳은 null) */
    function floorAt(ch, x, y) {
      var v = sec.getBoundingClientRect(), r = cv.getBoundingClientRect();
      if (x < Math.max(v.left, r.left) || x > Math.min(v.right, r.right) || y < Math.max(v.top, r.top) || y > Math.min(v.bottom, r.bottom)) return null;
      var f = pointFloor(ch, x, y);
      if (f) f.y = y;
      return f;
    }
    /** 화면 점에 보이는 바닥 윗면이 몇 층의 어느 자리인지 (위층부터) → 걸을 수 있으면 { wx, wy, g } */
    function pointFloor(ch, x, y) {
      var e = { clientX: x, clientY: y }, hi = room.hit(e), it = hi >= 0 ? room.room.items[hi] : null;
      if (it && /^s:/.test(it.m || '')) { var sp = room.stairPoint(it, e); if (sp) return sp; }   // 계단 위
      for (var L = room.room.levels.length - 1; L >= 0; L--) {
        var c = room.cellAt(e, L);
        if (!c.has) continue;
        var wx = (c.x + c.fx) * T, wy = (c.y + c.fy) * T, g = room.grounds(wx, wy).filter(function (o) { return !o.st && o.L === L; })[0];
        return g && room.charStep(wx, wy, g.z, wx, wy, ch) ? { wx: wx, wy: wy, g: g } : null;
      }
      return null;
    }
    /** 발 아래로 곧장 내려가며 처음 만나는 방 바닥 (방 위쪽을 서성이다 떨어질 자리) */
    function floorBelow(ch, x, y) {
      var bot = Math.min(sec.getBoundingClientRect().bottom, cv.getBoundingClientRect().bottom);
      for (var yy = y; yy <= bot; yy += 6) { var f = floorAt(ch, x, yy); if (f) return f; }
      return null;
    }
    // 길 잃은 캐릭터들: 바쁘게 서성임 (자주 방향을 바꾸고 빠르게 걸음), 가끔 '?' · 땀
    var lastT = 0;
    function wander(ts) {
      var dt = Math.min(.05, (ts - (lastT || ts)) / 1000), any = false; lastT = ts;
      var chs = room.chs || {};
      for (var id in chs) {
        var ch = chs[id];
        if (!ch.lost || ch.held || !ch.el) continue;
        any = true;
        if (ch.fall) {   // 방 안으로 떨어지는 중: 점점 빨라지며 곧장 아래로, 바닥에 닿으면 방으로
          ch.fall.v += 2600 * dt;
          var fy = ch.ly + ch.fall.v * dt;
          if (fy >= ch.fall.f.y) { land(ch, ch.fall.f.wx, ch.fall.f.wy, ch.fall.f.g); continue; }
          at(ch, ch.lx, fy);
          continue;
        }
        if (performance.now() > ch.calm) {
          var here = floorAt(ch, ch.lx, ch.ly);
          if (here) { land(ch, here.wx, here.wy, here.g); continue; }   // 방 바닥으로 걸어 들어감 → 돌아감
          var below = floorBelow(ch, ch.lx, ch.ly);
          if (below) {   // 방 위쪽 → 그 안으로 떨어짐
            ch.fall = { f: below, v: 0 }; ch.dir = 'f'; ch.mode = 'idle'; face(ch);
            ch.el.classList.add('falling');
            continue;
          }
        }
        if (ts > ch.turn) {   // 0.3~0.9초마다 새 방향 · 빠르기 (가끔 잠깐 멈칫)
          var a = Math.random() * Math.PI * 2, sp = Math.random() < .15 ? 0 : 140 + Math.random() * 120;
          ch.vx = Math.cos(a) * sp; ch.vy = Math.sin(a) * sp * .7; ch.turn = ts + 300 + Math.random() * 600;
        }
        var nx = ch.lx + ch.vx * dt, ny = ch.ly + ch.vy * dt;
        if (nx < ch.sw / 2 || nx > innerWidth - ch.sw / 2) { ch.vx = -ch.vx; nx = Math.max(ch.sw / 2, Math.min(innerWidth - ch.sw / 2, nx)); }
        if (ny < ch.sh + 20 || ny > innerHeight - 4) { ch.vy = -ch.vy; ny = Math.max(ch.sh + 20, Math.min(innerHeight - 4, ny)); }
        var moving = Math.abs(ch.vx) + Math.abs(ch.vy) > 1;
        ch.dir = Math.abs(ch.vx) > Math.abs(ch.vy) ? (ch.vx > 0 ? 'r' : 'l') : (ch.vy > 0 ? 'f' : 'b');
        ch.mode = moving ? 'walk' : 'idle';
        if (ts > ch.fT) { ch.step++; ch.fT = ts + 110; face(ch); }   // 걸음이 빠름
        at(ch, nx, ny);
        if (ts > ch.qT) {   // '?' 와 땀방울
          var q = ch.el.querySelector('.cf-q'), sw = ch.el.querySelector('.cf-sw');
          q.classList.remove('on'); sw.classList.remove('on'); void q.offsetWidth;
          q.classList.add('on'); sw.classList.add('on');
          ch.qT = ts + 1800 + Math.random() * 2200;
        }
      }
      lostLoop = any ? requestAnimationFrame(wander) : 0;
    }
    // 방 안 캐릭터: 누르면 집기 (끌어 둘러보기보다 먼저), 마우스를 올리면 손 모양
    cv.addEventListener('pointerdown', function (e) {
      if (editing() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var p = room.toPx(e), ch = room.charHit(p[0], p[1]);
      if (!ch) return;
      e.preventDefault(); e.stopPropagation();
      pick(ch, e);
    });
    cv.addEventListener('pointermove', function (e) {
      if (editing()) return;
      var p = room.toPx(e);
      if (room.charHit(p[0], p[1])) cv.style.cursor = 'grab';
    });
    cv.addEventListener('click', function (e) { if (Date.now() - suppress < 400) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }

  /** 메뉴 가구에 마우스를 올렸을 때: 짧고 작은 '똑' (Web Audio, 파일 없음). 페이지를 한 번이라도 누른 뒤부터 들림 (브라우저 자동 재생 규칙) */
  var sndCtx = null, sndLast = 0;
  function hoverSound() {
    var AC = window.AudioContext || window.webkitAudioContext, now = Date.now();
    if (!AC || now - sndLast < 90 || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    sndLast = now;
    try {
      sndCtx = sndCtx || new AC();
      if (sndCtx.state === 'suspended') { sndCtx.resume(); if (sndCtx.state === 'suspended') return; }
      var t = sndCtx.currentTime, o = sndCtx.createOscillator(), g = sndCtx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.05);   // 살짝 올라가는 음 (뽁)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(sndCtx.destination); o.start(t); o.stop(t + 0.14);
    } catch (e) { /* 소리는 없어도 됨 */ }
  }

  /** 방문자 화면 뷰어: 방을 무대 가운데에 두고 확대·축소·이동
     - 모바일: 두 손가락으로 확대·축소, 한 손가락으로 끌어 이동
     - 컴퓨터: 휠(트랙패드 두 손가락 포함)로 확대·축소, 끌어서 이동, 두 번 누르면 처음 크기
     - 손을 떼면 도트가 고르게 보이는 배율(1 이상 정수 · 1 미만 0.5 단위)로 맞춤 */
  function viewer(view, cv, room, sec) {
    var R = room.room, z = 1, tx = 0, ty = 0, z0 = 1, pts = {}, g = null, moved = 0, lastUp = 0;
    var MIN = .5, MAX = 8;
    function size() { return [view.clientWidth, view.clientHeight]; }
    // 홈에서는 무대가 머리글 아래 남은 화면을 꽉 채움 (아래 고정 메뉴가 있으면 그만큼 뺌)
    function fillHeight() {
      if (!document.body.classList.contains('home-room')) return;
      var top = view.getBoundingClientRect().top + window.scrollY, bot = 0;
      var bar = document.querySelector('.menu-bottom .top');
      if (bar && getComputedStyle(bar).position === 'fixed') bot = bar.offsetHeight;
      view.style.height = Math.max(320, (window.visualViewport ? visualViewport.height : innerHeight) - top - bot) + 'px';
    }
    fillHeight();
    window.addEventListener('resize', fillHeight);
    // 처음 크기: 관리자가 정한 화면 칸(예: 원본 64 → 화면 64 = 1배) 그대로. 화면 전체(기둥 폭이 아님)에 다 들어가지 않으면 잘리지 않는 가장 큰 배율
    // 처음 크기 = 관리자가 정한 화면 칸 그대로 (원본 64 → 화면 64 = 1배). 화면보다 크면 끌어서 둘러봄
    /** 실제로 그려진 부분(투명하지 않은 픽셀)의 범위 [x0, y0, x1, y1] — 방 그림 둘레의 빈 여백은 빼고 */
    function content() {
      var px = room.px, W = room.W, H = room.H, x0 = W, y0 = H, x1 = -1, y1 = -1;
      if (!px) return [0, 0, W, H];
      for (var y = 0; y < H; y += 2) for (var x = 0; x < W; x += 2) if (px[y * W + x] >>> 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return x1 < 0 ? [0, 0, W, H] : [x0, y0, x1 + 2, y1 + 2];
    }
    // 처음 크기: 정한 화면 칸 그대로. 다만 방의 위아래가 무대에 다 들어가지 않으면 들어가는 가장 큰 배율 (위가 잘리지 않게. 가로는 끌어서 둘러봄)
    function home() {
      var want = Math.max(1, Math.round((R.cell || 64) / (R.base === 64 ? 64 : 32))), s = size(), b = content();
      if (!s[1]) return want;
      var fit = (s[1] - 16) / Math.max(1, b[3] - b[1]);
      fit = fit >= 1 ? Math.floor(fit) : Math.max(MIN, Math.floor(fit * 2) / 2);           // 도트가 고르게 보이는 배율로 내림
      return Math.min(want, fit);
    }
    /** 처음 자리: 그려진 부분의 가운데가 무대 가운데에 오게 */
    function center() { var b = content(); tx = (room.W / 2 - (b[0] + b[2]) / 2) * z; ty = (room.H / 2 - (b[1] + b[3]) / 2) * z; }
    function snap(v) { return v >= 1 ? Math.max(1, Math.round(v)) : Math.max(MIN, Math.round(v * 2) / 2); }
    function clampPan() {
      var s = size(), w = room.W * z, h = room.H * z, mx = Math.max(0, (w - s[0]) / 2 + s[0] * .35), my = Math.max(0, (h - s[1]) / 2 + s[1] * .35);
      tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty));
    }
    function apply(smooth) {
      clampPan();
      var s = size();
      cv.classList.toggle('room-snap', !!smooth);
      cv.style.width = room.W + 'px'; cv.style.height = room.H + 'px';
      cv.style.transform = 'translate(' + Math.round(s[0] / 2 - room.W * z / 2 + tx) + 'px,' + Math.round(s[1] / 2 - room.H * z / 2 + ty) + 'px) scale(' + z + ')';
      sec.dataset.zoom = z;
    }
    // (cx, cy) 를 중심으로 배율을 nz 로: 그 점이 손가락·커서 아래에 그대로 남게
    function zoomAt(nz, cx, cy, smooth) {
      nz = Math.max(MIN, Math.min(MAX, nz));
      var s = size(), ox = cx - s[0] / 2, oy = cy - s[1] / 2;
      tx = ox - (ox - tx) * nz / z; ty = oy - (oy - ty) * nz / z; z = nz;
      apply(smooth);
    }
    function local(e) { var r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    // 처음 크기 · 가운데로: 지금 방을 먼저 그린 뒤 그려진 부분으로 잼 (방 크기를 바꾼 직후엔 그림 버퍼가 비어 있어 빈 캔버스 기준으로 틀어지던 것)
    function reset() { room.render(); z = home(); center(); apply(true); }

    view.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pts[e.pointerId] = local(e);
      var ids = Object.keys(pts);
      if (ids.length === 1) { g = { mode: 'pan', p: pts[e.pointerId], tx: tx, ty: ty }; moved = 0; }
      if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]];
        g = { mode: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z: z, tx: tx, ty: ty };
        moved = 9;
      }
    });
    view.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId] || !g) return;
      pts[e.pointerId] = local(e);
      var ids = Object.keys(pts);
      if (g.mode === 'pan' && ids.length === 1) {
        var p = pts[ids[0]], dx = p[0] - g.p[0], dy = p[1] - g.p[1];
        if (!moved && Math.hypot(dx, dy) < 5) return;
        if (!moved) { try { view.setPointerCapture(e.pointerId); } catch (x) {} }
        moved = 1; tx = g.tx + dx; ty = g.ty + dy; apply(false);
        sec.classList.add('room-panning');
      } else if (g.mode === 'pinch' && ids.length >= 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        z = g.z; tx = g.tx + (c[0] - g.c[0]); ty = g.ty + (c[1] - g.c[1]);
        zoomAt(g.z * d / g.d, c[0], c[1], false);
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      var p = pts[e.pointerId];
      delete pts[e.pointerId];
      sec.classList.remove('room-panning');
      if (g && g.mode === 'pinch') { var s = snap(z); zoomAt(s, g.c[0], g.c[1], true); g = null; return; }
      g = null;
      if (moved) setTimeout(function () { moved = 0; }, 0);
    }
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    // 휠: 한 칸마다 다음 배율 단계로 바로 (0.5 → 1 → 2 → 3 …). 트랙패드처럼 잘게 오는 입력은 한 칸 분량이 쌓이면 한 단계
    function stepZoom(dir, cx, cy) {
      var nz = dir > 0 ? (z >= 1 ? Math.floor(z) + 1 : z + .5) : (z > 1 ? Math.ceil(z) - 1 : z - .5);
      zoomAt(snap(nz), cx, cy, true);
    }
    var acc = 0, accT = 0;
    view.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = local(e), now = Date.now();
      if (now - accT > 250) acc = 0;
      accT = now;
      var d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY, need = e.ctrlKey ? 30 : 60;
      if (!d) return;
      // 마우스 휠 한 칸 = 정확히 한 단계 (남는 양을 다음 칸에 더하지 않음)
      if (Math.abs(d) >= need) { acc = 0; stepZoom(d < 0 ? 1 : -1, p[0], p[1]); return; }
      acc += d;
      if (Math.abs(acc) >= need) { stepZoom(acc < 0 ? 1 : -1, p[0], p[1]); acc = 0; }
    }, { passive: false });
    // 확대·축소 단추
    var bar = document.createElement('div');
    bar.className = 'room-zoom';
    bar.innerHTML = '<button type="button" class="sq" data-z="in" title="확대"><i class="ph ph-plus"></i><span class="sr">확대</span></button>' +
      '<button type="button" class="sq" data-z="out" title="축소"><i class="ph ph-minus"></i><span class="sr">축소</span></button>' +
      '<button type="button" class="sq" data-z="home" title="100%"><i class="ph ph-arrow-clockwise"></i><span class="sr">100%</span></button>' +
      (sec.dataset.admin ? '<span class="room-zoom-sep" aria-hidden="true"></span>' +
        '<button type="button" class="sq" data-z="edit" title="메인 화면 편집"><i class="ph ph-pencil-simple"></i><span class="sr">메인 화면 편집</span></button>' +
        '<button type="button" class="sq" data-z="admin" title="홈페이지 관리자"><i class="ph ph-gear-six"></i><span class="sr">홈페이지 관리자</span></button>' : '');
    view.parentNode.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-z]'); if (!b) return;
      var s = size();
      if (b.dataset.z === 'edit') { sec.dispatchEvent(new CustomEvent('room:edit', { bubbles: true })); return; }
      if (b.dataset.z === 'admin') { if (window.ORSheet) window.ORSheet.open(sec.dataset.admin, '홈페이지 관리자', true); else location.href = sec.dataset.admin; return; }
      if (b.dataset.z === 'home') reset();
      else stepZoom(b.dataset.z === 'in' ? 1 : -1, s[0] / 2, s[1] / 2);
    });
    new ResizeObserver(function () { apply(false); }).observe(view);
    z = home(); center(); apply(false);
    return { dragged: function () { return moved > 0; }, reset: reset, bar: bar, apply: apply };
  }

  function mount(sec) {
    var data;
    try { data = JSON.parse(sec.dataset.room); } catch (e) { return; }
    var cv = sec.querySelector('.room-cv'), tip = sec.querySelector('.room-tip'), stage = sec.querySelector('.room-stage');
    var view = sec.querySelector('.room-view') || stage;
    var pop = sec.querySelector('.room-pop'), body = sec.querySelector('.room-pop-body'), ptitle = sec.querySelector('.room-pop-t');
    var room = new Room(cv, data, { tokens: function () { return tokensOf(sec); }, silhouette: true });
    room.render();
    var V = viewer(view, cv, room, sec);
    room.animate();
    grabChars(sec, cv, room);
    var items = data.room.items, lastFocus = null;
    function label(i) { var it = items[i]; var m = modelOf(it.m, data.assets); return it.label || (m && m.name) || ''; }
    function open(href, title) {
      var u = internal(href);
      if (!u) { window.open(href, '_blank', 'noopener'); return; }
      // 홈 위 창(홈 앱)이 있으면 실제 페이지를 창 안에 (글쓰기·로그인·저장까지 메인 화면 안에서)
      if (window.ORSheet) { window.ORSheet.open(u.href, title, u.searchParams.get('r') === 'admin'); return; }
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
    // 음악과 연결된 가구: 누르면 재생·정지. 재생 상태가 바뀌면 다시 그림 (움직임 끔 설정이어도 음표가 보이게)
    // 뮤직 플레이어는 홈 앱이 방보다 늦게 실을 수 있음 → 쓸 때마다 찾고, 처음 찾았을 때 재생 상태를 구독
    var MU = null, playing = null;
    function mu() {
      if (!MU && (MU = musicApi())) MU.on(function (st) { if (st.playing !== playing) { playing = st.playing; room.render(); } });
      return MU;
    }
    mu();
    window.addEventListener('or-music', mu);   // music.js 가 준비되면 알림
    function musical(i) { return i >= 0 && !!mu() && isMusic(items[i], modelOf(items[i].m, data.assets)); }
    // 마우스를 올리면 움직이는 가구 (팩 가구의 h 프레임: 문 열림 · 식기세척기 등) — 링크가 없어도 반응
    function hoverFx(i) {
      var m = i >= 0 && modelOf(items[i].m, data.assets);
      return !!(m && m.pack && (m.pack.vars || []).some(function (v) { return v.h && v.h.length; }));
    }
    // 메인 화면에서 바로 편집 (관리자): 홈 앱(React)의 편집기가 'room:edit' 를 받음 (sec._or)
    var editing = function () { return sec.classList.contains('room-editing'); };
    sec._or = { room: room, V: V, data: data };
    sec.dispatchEvent(new CustomEvent('room:ready', { bubbles: true }));
    // 마우스를 올린 가구는 그 가구가 차지한 사각형 안에 있는 동안 그대로 (움직이는 가구·들어 올린 가구에서 깜빡이지 않게)
    var hbox = null;
    function boxOf(i) {
      var id = room.id, W = room.W, x0 = W, y0 = room.H, x1 = -1, y1 = -1, n = i + 1;
      for (var p = 0; p < id.length; p++) if (id[p] === n) { var x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return x1 < 0 ? null : [x0 - 2, y0 - 8 * room.k, x1 + 2, y1 + 2];
    }
    // 물: 커서가 지나가면 물이 밀려 물결 (너무 잦지 않게)
    var lastRip = 0, lastU = 1e9, lastV = 1e9;
    // 커서 아래 픽셀이 지금 보이는 물이면 그 물의 좌표 (층과 상관없이 — 예전엔 1층 바닥 칸만 봐서 2층 물은 반응하지 않았음)
    function overWater(e) {
      var p = room.toPx(e), x = Math.round(p[0]), y = Math.round(p[1]);
      if (x < 0 || y < 0 || x >= room.W || y >= room.H) return null;
      var kk = y * room.W + x;
      return room.wF[kk] && room.face[kk] === 1 && room.id[kk] === 0 ? { u: room.wU[kk], v: room.wV[kk] } : null;
    }
    cv.addEventListener('pointermove', function (e) {
      if (!editing() && room.id) {
        var now = Date.now(), wv = now - lastRip > 70 && overWater(e);
        if (wv && Math.abs(wv.u - lastU) + Math.abs(wv.v - lastV) > 1.5) { room.ripple(wv.u, wv.v, 1.1, 9, 1.1); lastRip = now; lastU = wv.u; lastV = wv.v; }
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (editing()) { tip.hidden = true; return; }
      var i = room.hit(e);
      var fx = i >= 0 && !items[i].link && !musical(i) && hoverFx(i);   // 누르면 움직이는 가구: 테두리·튀기 없이 손가락 모양만
      if (i >= 0 && !items[i].link && !musical(i)) i = -1;
      if (i < 0 && room.hover >= 0 && hbox) { var p = room.toPx(e); if (p[0] >= hbox[0] && p[0] <= hbox[2] && p[1] >= hbox[1] && p[1] <= hbox[3]) i = room.hover; }
      if (i >= 0 && i !== room.hover) hbox = boxOf(i);
      if (i < 0) hbox = null;
      if (i !== room.hover) {
        var old = room.hover; room.hover = i;
        if (old >= 0 && items[old].link) room.bump(old);   // 튀어 오르기는 메뉴로 가는 가구만 (음악 가구는 테두리만)
        if (i >= 0 && items[i].link) { room.bump(i); hoverSound(); }
        room.render();
      }
      var act = i >= 0;
      cv.style.cursor = act || fx ? 'pointer' : '';
      if (act) {
        var r = stage.getBoundingClientRect();
        tip.hidden = false;
        tip.textContent = musical(i) ? (label(i) ? label(i) + ' · ' : '') + (MU.playing ? '♪ 멈추기' : '♪ 틀기') : label(i);
        tip.style.left = (e.clientX - r.left) + 'px';
        tip.style.top = (e.clientY - r.top) + 'px';
      } else tip.hidden = true;
    });
    cv.addEventListener('pointerleave', function () { var old = room.hover; room.hover = -1; tip.hidden = true; cv.style.cursor = ''; if (old >= 0 && items[old].link) room.bump(old); room.render(); });
    cv.addEventListener('click', function (e) {
      if (V.dragged() || editing()) return;   // 끌어서 옮긴 직후·편집 중의 클릭은 메뉴를 열지 않음
      var i = room.hit(e);
      if (i < 0 && room.hover >= 0 && hbox) { var hp = room.toPx(e); if (hp[0] >= hbox[0] && hp[0] <= hbox[2] && hp[1] >= hbox[1] && hp[1] <= hbox[3]) i = room.hover; }
      // 물을 누르면 물방울이 튀고 큰 물결
      if (i < 0) { var wv = overWater(e); if (wv) { var px = room.toPx(e); room.ripple(wv.u, wv.v, 2.4, 14, 1.9); room.splash(px[0], px[1], 10); return; } }
      if (i >= 0 && hoverFx(i) && (data.motion || 'smooth') !== 'none' && !(room.play && room.play.i === i)) { room.play = { i: i, t0: room.t }; room.render(); }
      if (musical(i)) { mu().gesture(); MU.toggle(); return; }
      if (i >= 0 && items[i].link) open(items[i].link, label(i));
    });
    sec.querySelectorAll('.room-link').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        open(a.getAttribute('href'), a.textContent.trim());
      });
      a.addEventListener('pointerenter', function () { var i = +a.dataset.item; room.hover = i; room.bump(i); });
      a.addEventListener('pointerleave', function () { var i = room.hover; room.hover = -1; if (i >= 0) room.bump(i); });
    });
  }
  // 홈 앱(React)은 방을 그린 뒤 OrRoom.mount(section) 을 부름. 예전 화면은 처음에 있는 방을 바로
  window.OrRoom.mount = function (sec) { if (!sec._mounted) { sec._mounted = 1; mount(sec); } };
  document.querySelectorAll('section.room[data-room]').forEach(window.OrRoom.mount);
})();
