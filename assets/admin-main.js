/* 관리자 > 메인 화면 — 원룸 편집기 · 그리드 편집기 */
(function () {
  'use strict';
  var form = document.getElementById('mn');
  if (!form || !window.OrRoom) return;
  var J = function (k) { try { return JSON.parse(form.dataset[k] || 'null'); } catch (e) { return null; } };
  var room = J('room'), grid = J('grid'), assets = J('assets') || [], links = J('links') || [], boards = J('boards') || [];
  var packs = J('packs') || { items: [], mats: [], walls: [], cats: [] };   // 에셋 팩 (assets/packs)
  OrRoom.registerPacks(packs);
  // 없어진 가구(예전 기본 가구 등)는 목록에서 뺌 → 저장하면 사라짐
  room.items = (room.items || []).filter(function (it) { return !!OrRoom.modelOf(it.m, assets); });
  // 없어진 팩 재질(대문자 칸)은 기본 재질로 (바닥 마루 p · 벽 단색 a)
  (function () {
    var mats = room.mats || [], wmats = room.wmats || [];
    (room.levels || []).forEach(function (lv) {
      lv.tiles = (lv.tiles || []).map(function (row) { return row.replace(/[A-Z](?=\d)/g, function (ch) { return OrRoom.PACK.mats[mats[ch.charCodeAt(0) - 65]] ? ch : 'p'; }); });
      lv.walls = (lv.walls || []).map(function (w) { return w.replace(/,([A-Z])$/, function (m0, ch) { return OrRoom.PACK.walls[wmats[ch.charCodeAt(0) - 65]] ? m0 : ',a'; }); });
    });
    room.mats = mats.map(function (id) { return OrRoom.PACK.mats[id] ? id : ''; });
    room.wmats = wmats.map(function (id) { return OrRoom.PACK.walls[id] ? id : ''; });
  })();
  var BLOCKS = J('blocks') || {}, ROOM_OPTS = J('roomOpts') || {}, colors = J('colors') || {};
  var MODELS = window.ROOM_MODELS || {}, T = OrRoom.T;
  var toast = function (m, ok) { window.UI && UI.toast(m, ok); };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function icon(n) { return h('i', { class: 'ph ph-' + n }); }
  function field(label, input) { return h('label', { class: 'field' }, [h('span', { text: label }), input]); }
  function sync() {
    document.getElementById('mn-room-json').value = JSON.stringify(room);
    document.getElementById('mn-grid-json').value = JSON.stringify(grid);
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* =====================================================================
     원룸
     ===================================================================== */
  var cv = document.getElementById('room-cv');
  var R = new OrRoom.Room(cv, { room: room, assets: assets, packs: packs, motion: 'smooth' }, { edit: true, tokens: function () { return colors; } });
  var armed = null, drag = null;

  function model(id) { return OrRoom.modelOf(id, assets); }
  function draw() { R.fit(null); R.render(); sync(); rotBar(); }

  /** 고른 가구 위에 왼쪽·오른쪽 돌리기 단추 (가구를 옮기면 따라감) */
  var rot = null;
  function rotBar() {
    var it = room.items[R.sel], m = it && model(it.m);
    if (!it || !m || mode !== 'item') { if (rot) { rot.remove(); rot = null; } return; }
    if (!rot) {
      var b = function (dir, ic, label) {
        return h('button', { type: 'button', class: 'ghost sq', title: label, 'aria-label': label,
          onpointerdown: function (e) { e.stopPropagation(); },
          onclick: function (e) { e.stopPropagation(); var x = room.items[R.sel]; if (!x) return; turn(x, model(x.m), dir); draw(); props(); } }, [icon(ic)]);
      };
      rot = h('div', { class: 'rp-rot', role: 'toolbar', 'aria-label': '가구 돌리기' }, [b(-1, 'arrow-counter-clockwise', '왼쪽으로 돌리기 (Shift+R)'), b(1, 'arrow-clockwise', '오른쪽으로 돌리기 (R)')]);
      cv.parentElement.appendChild(rot);
    }
    var fp = OrRoom.footprint(it, m, room), p = R.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
    var sx = cv.clientWidth / R.W, sy = cv.clientHeight / R.H;
    rot.style.left = (cv.offsetLeft + p[0] * sx) + 'px';
    rot.style.top = (cv.offsetTop + Math.max(28, p[1] * sy)) + 'px';
  }

  // 공간 설정 (크기·층 수·층 높이·색·시간대·칸 크기)
  OrRoom.norm(room);
  var curL = 0;                       // 지금 편집 중인 층
  var mode = 'item', brush = { m: 'p', step: '1', wall: 'a' };
  var opts = document.getElementById('room-opts');
  function rebuild() { R.set({ room: room, assets: assets, packs: packs, motion: 'smooth' }); R.showTo = curL; draw(); }
  function reshape() {
    // 칸 수가 바뀌면 층마다 타일 줄을 늘리고 줄임 (1층의 늘어난 칸은 지금 고른 재질로)
    room.levels.forEach(function (lv, L) {
      var rows = [];
      for (var y = 0; y < room.d; y++) {
        var src = lv.tiles[y] || '', row = '';
        for (var x = 0; x < room.w; x++) {
          var s = src.substr(x * 2, 2);
          row += s.length === 2 ? s : (L === 0 && String(brush.m).indexOf('pk:') < 0 ? brush.m + '0' : L === 0 ? 'p0' : '..');
        }
        rows.push(row);
      }
      lv.tiles = rows;
      lv.walls = lv.walls.filter(function (w) { var p = w.split(','); return +p[0] <= room.w && +p[1] <= room.d; });
    });
    room.items.forEach(function (it) { if (!it.wall) { it.x = clamp(it.x, 0, room.w - 1); it.y = clamp(it.y, 0, room.d - 1); } });
    rebuild();
  }
  ['w', 'd'].forEach(function (k) {
    var inp = h('input', { type: 'number', min: 1, max: 16, value: room[k], 'aria-label': k === 'w' ? '가로 칸' : '세로 칸' });
    inp.addEventListener('change', function () { room[k] = clamp(parseInt(inp.value, 10) || 7, 1, 16); inp.value = room[k]; reshape(); });
    opts.appendChild(field(k === 'w' ? '가로 칸 (1~16)' : '세로 칸 (1~16)', inp));
  });
  var flSel = h('select', { 'aria-label': '최대 층수' });
  [1, 2, 3].forEach(function (n) { flSel.appendChild(h('option', { value: n, text: n + '층까지', selected: room.floors === n })); });
  flSel.addEventListener('change', function () {
    var n = +flSel.value;
    if (n < room.floors && room.items.some(function (it) { return (it.f || 0) >= n; }) && !confirm((n + 1) + '층 위의 가구와 바닥이 지워집니다. 계속할까요?')) { flSel.value = room.floors; return; }
    room.floors = n;
    OrRoom.norm(room);
    room.levels = room.levels.slice(0, n);
    room.items = room.items.filter(function (it) { return (it.f || 0) < n; });
    if (curL >= n) curL = n - 1;
    R.sel = -1; levelTabs(); rebuild(); props(); hint();
  });
  opts.appendChild(field('최대 층수', flSel));
  var wh = h('input', { type: 'range', min: 16, max: 64, step: 4, value: room.wh || 32 });
  var who = h('output', { class: 'mono', text: String(room.wh || 32) });
  wh.addEventListener('input', function () { room.wh = +wh.value; who.textContent = wh.value; rebuild(); });
  opts.appendChild(field('벽 높이 = 층 높이', h('span', { class: 'rng ed-wh' }, [wh, who])));
  Object.keys(ROOM_OPTS).forEach(function (k) {
    var sel = h('select', { 'aria-label': ROOM_OPTS[k].label });
    Object.keys(ROOM_OPTS[k].opt).forEach(function (v) { sel.appendChild(h('option', { value: v, text: ROOM_OPTS[k].opt[v], selected: String(room[k]) === v })); });
    sel.addEventListener('change', function () {
      room[k] = (k === 'base' || k === 'cell') ? parseInt(sel.value, 10) : sel.value;
      if (k === 'base' && room.cell < room.base) { room.cell = room.base; opts.querySelector('select[aria-label="화면 칸"]').value = String(room.base); }
      if (k === 'cell' && room.cell < room.base) { room.cell = room.base; sel.value = String(room.base); toast('화면 칸은 원본 칸보다 작을 수 없어요. (축소하면 픽셀이 깨짐)', false); }
      if (k === 'palette') { thumbs = {}; palette(); tools(); }
      if (k === 'base') rebuild(); else draw();
      scaleNote();
    });
    opts.appendChild(field(ROOM_OPTS[k].label, sel));
  });
  var note = h('span', { class: 'lbl ed-scale' });
  opts.appendChild(note);
  function scaleNote() {
    note.textContent = '원본 ' + room.base + ' → 화면 ' + room.cell + ' = ' + Math.round(room.cell / room.base) + '배 확대 (pixelated)'
      + (room.base === 32 && room.items.some(function (it) { return /^p:/.test(it.m); }) ? ' · 에셋 팩 가구는 원본 칸 64 에서 제 크기 (지금은 절반으로 줄여 그림)' : '');
  }
  scaleNote();

  // 층 고르기: 고른 층까지만 보이고, 칠하기·가구 놓기는 그 층에
  var toolsEl = document.getElementById('room-tools');
  var lvEl = h('div', { class: 'seg ed-levels', role: 'radiogroup', 'aria-label': '편집할 층' });
  function levelTabs() {
    lvEl.innerHTML = '';
    lvEl.hidden = room.floors < 2;
    for (var L = 0; L < room.floors; L++) (function (L) {
      var r = h('input', { type: 'radio', name: 'rp-floor', value: L, checked: L === curL });
      r.addEventListener('change', function () { curL = L; R.sel = -1; R.ghost = null; R.showTo = L; props(); hint(); draw(); });
      lvEl.appendChild(h('label', { title: (L + 1) + '층 편집 (위층은 숨김)' }, [r, h('span', {}, [icon('stack'), ' ' + (L + 1) + 'F'])]));
    })(L);
  }
  levelTabs();
  R.showTo = curL;

  // 도구: 가구 / 바닥 칠하기·지우기 / 단차 / 벽 칠하기·지우기
  var TOOLS = [['item', 'armchair', '가구'], ['paint', 'paint-brush', '바닥 칠하기'], ['erase', 'eraser', '바닥 지우기'], ['step', 'stairs', '단차'],
    ['wall', 'wall', '벽 칠하기'], ['wallerase', 'selection-slash', '벽 지우기']];
  function tools() {
    toolsEl.innerHTML = '';
    toolsEl.appendChild(lvEl);
    var seg = h('div', { class: 'seg ed-mode', role: 'radiogroup', 'aria-label': '편집 도구' });
    TOOLS.forEach(function (t) {
      var r = h('input', { type: 'radio', name: 'rp-mode', value: t[0], checked: mode === t[0] });
      r.addEventListener('change', function () { mode = t[0]; armed = null; R.ghost = null; R.sel = -1; palette(); props(); hint(); draw(); tools(); });
      seg.appendChild(h('label', { title: t[2] }, [r, h('span', {}, [icon(t[1]), h('span', { class: 'ed-tl', text: t[2] })])]));
    });
    toolsEl.appendChild(seg);
    // 재질·단차 고르기
    function chips(list, key, sw, label) {
      var box = h('div', { class: 'ed-mats', role: 'radiogroup', 'aria-label': label });
      Object.keys(list).forEach(function (v) {
        var b = h('button', { type: 'button', class: 'ed-mat' + (brush[key] === v ? ' on' : ''), title: list[v] },
          [sw ? h('span', { class: 'ed-mat-sw', style: 'background:' + OrRoom.swatch(sw(v), room.palette, colors) }) : null, h('span', { text: list[v] })]);
        b.addEventListener('click', function () { brush[key] = v; tools(); });
        box.appendChild(b);
      });
      toolsEl.appendChild(box);
    }
    // 팩 재질: 타일 그림을 견본으로. 고르면 brush 에 'pk:<id>' 로 기억했다가 칠할 때 A~Z 글자로 바꿈
    function packChips(list, key, label) {
      if (!list.length) return;
      var box = h('details', { class: 'ed-pk', open: true }, [h('summary', { class: 'lbl' }, [icon('package'), ' 에셋 팩 ' + label + ' · ' + list.length])]);
      var g = h('div', { class: 'ed-mats' });
      list.forEach(function (m) {
        var v = 'pk:' + m.id;
        var b = h('button', { type: 'button', class: 'ed-mat ed-mat-pk' + (brush[key] === v ? ' on' : ''), title: m.name },
          [h('img', { src: encodeURI(m.src || m.l), alt: '', class: 'ed-mat-img' }), h('span', { text: m.name })]);
        b.addEventListener('click', function () { brush[key] = v; tools(); });
        g.appendChild(b);
      });
      box.appendChild(g);
      toolsEl.appendChild(box);
    }
    if (mode === 'paint') { chips(OrRoom.FLOORS, 'm', function (v) { return 'f_' + v; }, '바닥 재질'); packChips(packs.mats || [], 'm', '바닥'); }
    if (mode === 'step') chips({ '-1': '납작하게', 0: '0 · 평평하게', 1: '1 · 낮은 단차', 2: '2 · 높은 단차' }, 'step', null, '단차');
    if (mode === 'wall') { chips(OrRoom.WALLS, 'wall', function (v) { return 'w' + v; }, '벽 재질'); packChips(packs.walls || [], 'wall', '벽지'); }
  }
  /** 고른 재질 → 칸에 적을 글자 (팩 재질은 방의 목록에 더하고 A~Z) */
  function matCode(v, list) {
    if (String(v).indexOf('pk:') !== 0) return v;
    var c = OrRoom.packCode(room, list, v.slice(3));
    if (!c) { toast('한 방에서 팩 재질은 26가지까지 쓸 수 있어요.', false); return null; }
    return c;
  }
  /** 벽 그리기: 한 붓 그리기처럼 칸의 꼭짓점을 따라 이어 그림.
     처음 움직인 방향(가로 x / 세로 y)으로만 이어지고, 다른 방향으로 한 칸 이상 확실히 끌면 그 꼭짓점에서 꺾임 (ㄱ·ㄴ 자).
     끌지 않고 누르기만 하면 가장 가까운 모서리 하나 */
  function floorPoint(e) { var c = R.cellAt(e, curL); return { x: c.x + c.fx, y: c.y + c.fy }; }
  function wallStep(axis, sgn) {
    var v = stroke.v, nx = v.x + (axis === 'x' ? sgn : 0), ny = v.y + (axis === 'y' ? sgn : 0);
    if (nx < 0 || ny < 0 || nx > room.w || ny > room.d) return false;
    // x 방향 선분 = 오른쪽 벽(r) (칸 x, 줄 y) · y 방향 선분 = 왼쪽 벽(l)
    var wx = axis === 'x' ? Math.min(v.x, nx) : v.x, wy = axis === 'y' ? Math.min(v.y, ny) : v.y, side = axis === 'x' ? 'r' : 'l';
    var code = mode === 'wall' ? matCode(brush.wall, 'wmats') : null;
    if (mode === 'wall' && !code) return false;
    OrRoom.setWall(room, curL, wx, wy, side, code);
    stroke.v = { x: nx, y: ny }; stroke.moved = true;
    return true;
  }
  function wallDrag(e) {
    var p = floorPoint(e), guard = 0;
    while (guard++ < 40) {
      var dx = p.x - stroke.v.x, dy = p.y - stroke.v.y, ax = stroke.axis;
      var along = ax === 'x' ? dx : ax === 'y' ? dy : 0, cross = ax === 'x' ? dy : ax === 'y' ? dx : 0;
      if (ax && Math.abs(along) >= 0.6 && Math.abs(along) >= Math.abs(cross) * 0.5) { if (!wallStep(ax, along > 0 ? 1 : -1)) break; continue; }
      // 처음이거나, 다른 방향으로 한 칸 이상 끌었을 때만 방향을 바꿈
      var need = ax ? 1 : 0.6;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= need && ax !== 'x') { stroke.axis = 'x'; continue; }
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= need && ax !== 'y') { stroke.axis = 'y'; continue; }
      break;
    }
  }
  /** 도구 적용 (끌기 중에는 같은 칸·같은 벽을 한 번만) */
  var stroke = null;
  function once(key) { if (stroke && stroke[key]) return false; if (stroke) stroke[key] = 1; return true; }
  function applyTile(e) {
    if (mode === 'wallerase') {
      var hit = R.wallAt(e);
      if (hit && hit.L === curL) {
        var w = OrRoom.wallList(room, curL)[hit.i];
        if (w) { OrRoom.setWall(room, curL, w.x, w.y, w.s, null); return; }
      }
    }
    var c = R.cellAt(e, curL);
    if (mode === 'wall' || mode === 'wallerase') {
      // 칸의 네 모서리 중 가장 가까운 곳. 앞쪽 모서리는 옆 칸의 뒤쪽 모서리 (울타리를 앞에도 세울 수 있게)
      var ed = [[c.fx, c.x, c.y, 'l'], [1 - c.fx, c.x + 1, c.y, 'l'], [c.fy, c.x, c.y, 'r'], [1 - c.fy, c.x, c.y + 1, 'r']]
        .filter(function (o) { return o[1] >= 0 && o[2] >= 0 && o[1] <= room.w && o[2] <= room.d && (o[3] === 'l' ? o[2] < room.d : o[1] < room.w); })
        .sort(function (a, b) { return a[0] - b[0]; })[0];
      if (!ed || ed[0] > 0.5) return;
      if (!once(ed[1] + ',' + ed[2] + ed[3])) return;
      var wc = mode === 'wall' ? matCode(brush.wall, 'wmats') : null;
      if (mode === 'wall' && !wc) return;
      OrRoom.setWall(room, curL, ed[1], ed[2], ed[3], wc);
      return;
    }
    if (c.x < 0 || c.y < 0 || c.x >= room.w || c.y >= room.d) return;
    if (!once(c.x + ',' + c.y)) return;
    var t = OrRoom.tileAt(room, c.x, c.y, curL);
    if (mode === 'paint') { var mc = matCode(brush.m, 'mats'); if (mc) OrRoom.setTile(room, c.x, c.y, { m: mc, h: t ? t.h : 0 }, curL); }
    else if (mode === 'erase') OrRoom.setTile(room, c.x, c.y, null, curL);
    else if (mode === 'step' && t) OrRoom.setTile(room, c.x, c.y, { m: t.m, h: +brush.step }, curL);
  }

  // 가구 목록: 분류(그림) → 누르면 그 분류의 가구 그림들이 펼쳐짐
  var pal = document.getElementById('room-pal');
  var CATS = (window.ROOM_CATS || []).slice().concat(packs.cats || []);
  if (assets.length) CATS.push({ id: 'mine', name: '내 가구', icon: 'upload-simple' });
  var openCat = null, query = '';
  var thumbs = {};
  function idsOf(cat) {
    if (query) {
      // 검색: 기본 가구 + 팩 + 내 가구에서 이름으로
      var q = query.toLowerCase(), all = Object.keys(MODELS).concat((packs.items || []).map(function (e) { return e.id; }), assets.map(function (a) { return a.id; }));
      return all.filter(function (id) { var m = model(id); return m && (m.name || '').toLowerCase().indexOf(q) >= 0; }).slice(0, 120);
    }
    if (cat === 'mine') return assets.map(function (a) { return a.id; });
    return Object.keys(MODELS).filter(function (k) { return MODELS[k].cat === cat; })
      .concat((packs.items || []).filter(function (e) { return e.cat === cat; }).map(function (e) { return e.id; }));
  }
  /** 팩 가구 견본: 첫 모양의 첫 프레임 (시트 조각이면 그 칸만) */
  function packThumb(e) {
    var c = h('canvas', { width: 1, height: 1, class: 'rp-pk' });
    var look = e.vars[0].f[0];
    Promise.all(look.map(OrRoom.loadImg)).then(function (ims) {
      var w = 0, hh = 0;
      // 시트 조각: 정사각 칸, 왼→오·위→아래
      var parts = look.map(function (s, i) {
        var im = ims[i]; if (!im) return null;
        var m = /#(\d+)@(\d+)$/.exec(s), sw = m ? +m[2] : im.width, sh = m ? Math.min(+m[2], im.height) : im.height, cols = Math.max(1, Math.floor(im.width / sw));
        w = Math.max(w, sw); hh = Math.max(hh, sh);
        return { im: im, sx: m ? (+m[1] % cols) * sw : 0, sy: m ? Math.floor(+m[1] / cols) * sw : 0, sw: sw, sh: sh };
      }).filter(Boolean);
      c.width = w || 1; c.height = hh || 1;
      var g = c.getContext('2d');
      parts.forEach(function (p) { g.drawImage(p.im, p.sx, p.sy, p.sw, p.sh, 0, 0, p.sw, p.sh); });
    });
    return c;
  }
  function thumbOf(id) {
    var m = model(id);
    if (m && m.pack) return packThumb(m.pack);
    if (m && m.img) return h('img', { src: m.img.src, alt: '' });
    var key = id + '|' + room.palette;
    if (!thumbs[key]) thumbs[key] = OrRoom.thumb(id, assets, colors, room.palette);
    var c = thumbs[key];
    if (!c) return icon('cube');
    var img = h('img', { src: c.toDataURL(), alt: '', width: c.width, height: c.height });
    return img;
  }
  function palette() {
    var focus = document.activeElement && document.activeElement.classList.contains('rp-q');
    pal.innerHTML = '';
    var qi = h('input', { type: 'search', class: 'rp-q', placeholder: '가구 찾기 (이름)', value: query, 'aria-label': '가구 찾기' });
    qi.addEventListener('input', function () { query = qi.value.trim(); palette(); });
    pal.appendChild(h('label', { class: 'rp-search' }, [icon('magnifying-glass'), qi]));
    if (focus) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
    var tabs = h('div', { class: 'rp-cats', role: 'tablist' });
    CATS.forEach(function (c) {
      if (!idsOf(c.id).length && c.id !== openCat) return;
      var first = idsOf(c.id)[0];
      var b = h('button', { type: 'button', class: 'rp-cat' + (openCat === c.id ? ' on' : ''), role: 'tab', 'aria-selected': openCat === c.id ? 'true' : 'false', title: c.name },
        [h('span', { class: 'rp-img' }, [first ? thumbOf(first) : icon(c.icon)]), h('span', { class: 'rp-n', text: c.name })]);
      b.addEventListener('click', function () { openCat = c.id; palette(); });
      tabs.appendChild(b);
    });
    pal.appendChild(tabs);
    if (!openCat || !idsOf(openCat).length) { var first = CATS.filter(function (c) { return idsOf(c.id).length; })[0]; openCat = first ? first.id : null; }
    if (!CATS.some(function (c) { return idsOf(c.id).length; }) && !query) {
      pal.appendChild(h('p', { class: 'sub small rp-empty', text: '아직 가구 그림이 없어요. 아래 "가구 그림 올리기"에서 도트 그림을 올리면 여기에 나옵니다.' }));
      return;
    }
    var grid = h('div', { class: 'rp-items' });
    idsOf(openCat).forEach(function (id) {
      var m = model(id);
      var b = h('button', { type: 'button', class: 'rp-item' + (armed === id ? ' on' : ''), title: m.name + (m.kind === 'floor' ? ' · 바닥에 까는 것' : m.kind === 'small' ? ' · 가구 위에 올리는 소품' : '') },
        [h('span', { class: 'rp-img' }, [thumbOf(id)]), h('span', { class: 'rp-n', text: m.name })]);
      b.addEventListener('click', function () { armed = armed === id ? null : id; R.ghost = null; palette(); draw(); hint(); });
      grid.appendChild(b);
    });
    pal.appendChild(grid);
  }
  function hint() {
    var F = (curL + 1) + '층';
    document.getElementById('room-hint').textContent = mode !== 'item'
      ? {
        paint: F + ' 바닥을 누르거나 끌어서 칠합니다 (빈 칸에도 새로 깔림) · 1층의 잔디·물·콘크리트는 받침 없이 땅에 붙습니다',
        erase: F + ' 바닥을 누르거나 끌어서 지웁니다. 공간 모양을 자유롭게 만들 수 있습니다',
        step: '고른 단차(0 평평 · 1 낮게 · 2 높게)로 ' + F + ' 바닥을 누르거나 끌어서 바꿉니다',
        wall: F + ' 칸 꼭짓점에서 끌면 한 붓 그리기처럼 한 방향으로 이어 그려지고, 다른 방향으로 한 칸 넘게 끌면 ㄱ 자로 꺾입니다 · 누르기만 하면 가까운 모서리 하나',
        wallerase: F + ' 벽·울타리를 누르거나, 꼭짓점을 따라 한 붓 그리기로 끌어서 지웁니다'
      }[mode]
      : armed
      ? '"' + model(armed).name + '" — ' + F + '을 누르면 놓입니다 (Shift 누르고 놓으면 계속 놓기 · Esc 취소)'
      : '가구를 고른 뒤 방을 누르면 ' + F + '에 놓입니다 · 끌어서 옮기기 · 우클릭 메뉴 · Delete 삭제 · R 돌리기 · PageUp/Down 높이';
  }

  /** 포인터 위치 → 가구 위치 */
  function placeAt(it, e) {
    var m = model(it.m), p = R.toPx(e), k = R.k;
    if (m.wall) {
      // 지금 층에 칠한 벽 중에서 포인터가 닿은 가장 앞쪽 벽
      var span = m.wall, top = OrRoom.wallTop(m), A = (p[0] - R.ox) / (2 * k), B = (p[1] - R.oy) / k, best = null;
      var whv = room.wh || 32;
      OrRoom.wallList(room, curL).forEach(function (w) {
        if (w.m === 'f') return; // 울타리에는 걸지 않음
        var x = w.x, y = w.y, base = OrRoom.wallGround(room, curL, w);
        if (w.s === 'l') {
          var yy = x * T - A, zz = (x * T + yy - B) / 2;
          if (yy >= y * T && yy < y * T + T && zz >= base && zz <= base + whv && (!best || x + y > best.d)) best = { wall: 'l', p: x, along: yy, z: zz - base, d: x + y };
        } else {
          var xx = A + y * T, z2 = (xx + y * T - B) / 2;
          if (xx >= x * T && xx < x * T + T && z2 >= base && z2 <= base + whv && (!best || x + y > best.d)) best = { wall: 'r', p: y, along: xx, z: z2 - base, d: x + y };
        }
      });
      if (!best) return;
      it.wall = best.wall; it.p = best.p; it.f = curL;
      var max = (best.wall === 'l' ? room.d : room.w) * T - span;
      it.u = clamp(Math.round(best.along - span / 2), 0, Math.max(0, max));
      // 문은 바닥에 붙여서. 그 밖은 포인터 높이에 자유롭게 (가구가 벽보다 커도 위로 올릴 수 있게)
      it.v = m.pack && m.pack.door ? 0 : clamp(Math.round(best.z - top / 2), 0, Math.max(whv - 2, whv - top));
      delete it.x; delete it.y; delete it.lift;
      return;
    }
    var fp = OrRoom.footprint(it, m), fw = fp.w / T, fd = fp.d / T;
    it.f = curL;
    if (free(it, m)) {
      // 소품·가구 위 물건: 칸에 맞추지 않고 1/8칸 단위로. 놓일 높이의 평면에서 포인터 위치를 읽음
      var z = it._z != null ? it._z : OrRoom.levelZ(room, curL), q = R.unproject(p[0], p[1], z);
      it.x = clamp(Math.round((q.x / T - fw / 2) * 8) / 8, 0, Math.max(0, room.w - fw));
      it.y = clamp(Math.round((q.y / T - fd / 2) * 8) / 8, 0, Math.max(0, room.d - fd));
      return;
    }
    var c = R.cellAt(e, curL);
    it.x = clamp(c.x - Math.floor((fw - 1) / 2), 0, Math.max(0, room.w - Math.ceil(fw)));
    it.y = clamp(c.y - Math.floor((fd - 1) / 2), 0, Math.max(0, room.d - Math.ceil(fd)));
  }
  /** 칸에 맞추지 않고 자유롭게 옮기는 것: 작은 소품, 가구 위에 올린 것 */
  function free(it, m) { return !m.wall && (m.kind === 'small' || OrRoom.levelOf(it, m) === 2); }

  cv.addEventListener('pointermove', function (e) {
    if (stroke && stroke.wall) { wallDrag(e); rebuild(); return; }
    if (stroke) { applyTile(e); rebuild(); return; }
    if (drag) { placeAt(room.items[drag.i], e); draw(); return; }
    if (mode !== 'item') { cv.style.cursor = 'crosshair'; return; }
    if (armed) {
      R.ghost = R.ghost && R.ghost.m === armed ? R.ghost : { m: armed };
      placeAt(R.ghost, e); R.render(); return;
    }
    var i = R.hit(e);
    if (i !== R.hover) { R.hover = i; R.render(); }
    cv.style.cursor = i >= 0 ? 'grab' : '';
  });
  cv.addEventListener('pointerleave', function () { R.ghost = null; R.hover = -1; R.render(); });
  cv.addEventListener('pointerdown', function (e) {
    cv.focus();
    if (e.button === 2) return;
    if (mode === 'wall' || mode === 'wallerase') {
      // 시작점 = 가장 가까운 칸 꼭짓점
      var p0 = floorPoint(e);
      stroke = { wall: true, v: { x: Math.max(0, Math.min(room.w, Math.round(p0.x))), y: Math.max(0, Math.min(room.d, Math.round(p0.y))) }, axis: null, moved: false, e0: e };
      cv.setPointerCapture(e.pointerId);
      return;
    }
    if (mode !== 'item') {
      stroke = {};
      cv.setPointerCapture(e.pointerId);
      applyTile(e); rebuild();
      return;
    }
    if (armed) {
      var it = { m: armed, label: '', link: '' }, am = model(armed);
      if (!am.wall) it.lv = OrRoom.levelOf(it, am);
      if (am.kind === 'hang') it.lift = OrRoom.hangLift(room);   // 벽걸이: 벽 높이의 반쯤에 띄움
      placeAt(it, e);
      room.items.push(it);
      R.sel = room.items.length - 1;
      if (!e.shiftKey) { armed = null; R.ghost = null; palette(); hint(); }
      draw(); props();
      return;
    }
    var i = R.hit(e);
    R.sel = i;
    props();
    if (i >= 0) { drag = { i: i }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; }
    draw();
  });
  cv.addEventListener('pointerup', function () {
    if (stroke && stroke.wall && !stroke.moved) { var e0 = stroke.e0; stroke = {}; applyTile(e0); }   // 누르기만: 가까운 모서리 하나
    if (stroke) { stroke = null; rebuild(); return; }
    if (drag) { drag = null; cv.style.cursor = ''; props(); sync(); }
  });
  cv.tabIndex = 0;
  cv.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { armed = null; R.ghost = null; R.sel = -1; palette(); hint(); props(); draw(); return; }
    var it = room.items[R.sel];
    if (!it) return;
    var m = model(it.m), k = e.key;
    if (k === 'Delete' || k === 'Backspace') { room.items.splice(R.sel, 1); R.sel = -1; }
    else if (k === 'r' || k === 'R') turn(it, m, e.shiftKey ? -1 : 1);
    else if (k === 'PageUp') level(it, 1);
    else if (k === 'PageDown') level(it, -1);
    else if (/^Arrow/.test(k)) {
      var dx = { ArrowRight: 1, ArrowLeft: -1 }[k] || 0, dy = { ArrowDown: 1, ArrowUp: -1 }[k] || 0;
      var st = free(it, m) ? 0.125 : 1;   // 소품은 1/8칸씩
      if (m.wall) { it.u = Math.max(0, (it.u || 0) + dx * 2); it.v = Math.max(0, (it.v || 0) - dy * 2); }
      else { it.x = clamp(it.x + dx * st, 0, room.w - st); it.y = clamp(it.y + dy * st, 0, room.d - st); }
    } else return;
    e.preventDefault();
    draw(); props();
  });

  /** 돌리기 (R 오른쪽 · Shift+R 왼쪽).
     - 각도별 그림이 있는 팩 가구(의자 A~D 등): 다음·이전 각도
     - 벽 가구: 반대쪽 벽으로
     - 그 밖: 좌우 뒤집기 (쿼터뷰에서 90° 돌린 모습) */
  function turn(it, m, dir) {
    if (m.wall) { it.wall = it.wall === 'l' ? 'r' : 'l'; return; }
    if (m.pack && m.pack.rot) {
      var n = m.pack.vars.length;
      if (m.pack.mir) {
        // 앞·뒷면 그림 + 좌우 반전 = 4방향. 시계 방향: 앞 → 뒤(반전) → 뒤 → 앞(반전)
        var seq = [];
        if (n === 2) seq = [[0, false], [1, true], [1, false], [0, true]];
        else for (var q = 0; q < n; q++) seq.push([q, false], [q, true]);
        var cur = 0;
        seq.forEach(function (s, i) { if (s[0] === (it.v || 0) && s[1] === !!it.flip) cur = i; });
        var nx = seq[((cur + (dir || 1)) % seq.length + seq.length) % seq.length];
        it.v = nx[0]; it.flip = nx[1];
        if (!it.v) delete it.v;
        if (!it.flip) delete it.flip;
        return;
      }
      // 모양마다 방향이 dirs 개씩 (책: 줄 = 모양, 줄 안 4칸 = 방향) → 같은 모양 안에서만 돌림
      var D = m.pack.dirs || n, b = Math.floor((it.v || 0) / D) * D;
      it.v = b + ((((it.v || 0) - b + (dir || 1)) % D + D) % D);
      if (!it.v) delete it.v;
      return;
    }
    it.flip = !it.flip;
  }
  /** 모양 바꾸기 (색·조각 등, 각도 묶음이 아닌 것) */
  function nextLook(it, m) {
    var n = m.pack ? m.pack.vars.length : 1, key = m.wall ? 'k' : 'v', step = m.pack && m.pack.rot ? (m.pack.dirs || n) : 1;
    if (n <= step) return;
    it[key] = ((it[key] || 0) + step) % n;
    if (!it[key]) delete it[key];
  }
  /** 층 올리기·내리기 (벽 가구는 벽에서 높이) */
  function level(it, d) {
    var m = model(it.m);
    if (m.wall) { it.v = clamp((it.v || 0) + d * 4, 0, room.wh || 32); return; }
    it.lv = clamp(OrRoom.levelOf(it, m) + d, 0, 2);
    it.lift = 0;
  }
  function iconOf(m) {
    if (!m) return 'question';
    if (m.icon) return m.icon;
    var c = (window.ROOM_CATS || []).filter(function (x) { return x.id === m.cat; })[0];
    return c ? c.icon : (m.img ? 'image' : 'cube');
  }

  // 우클릭 메뉴: 회전 / 위로 / 아래로 / 삭제. 마우스가 메뉴 밖으로 나가면 스르륵 사라짐
  var stage = cv.parentElement, ctx = null, ctxTimer = 0;
  function closeCtx() {
    if (!ctx) return;
    var c = ctx; ctx = null;
    c.classList.add('out');
    setTimeout(function () { c.remove(); }, 160);
  }
  cv.addEventListener('contextmenu', function (e) {
    var i = R.hit(e);
    if (i < 0) { closeCtx(); return; }
    e.preventDefault();
    R.sel = i; draw(); props();
    closeCtx();
    var it = room.items[i], m = model(it.m), r = stage.getBoundingClientRect();
    var act = function (fn) { return function () { fn(); draw(); props(); }; };
    ctx = h('div', { class: 'rp-ctx', role: 'menu' }, [
      h('span', { class: 'lbl', text: (it.label || m.name) }),
      h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(it, m, 1); }) }, [icon('arrow-clockwise'), '오른쪽으로 돌리기', h('kbd', { text: 'R' })]),
      h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(it, m, -1); }) }, [icon('arrow-counter-clockwise'), '왼쪽으로 돌리기', h('kbd', { text: '⇧R' })]),
      m.pack && m.pack.vars.length > (m.pack.rot ? (m.pack.dirs || 99) : 1) ? h('button', { type: 'button', role: 'menuitem', onclick: act(function () { nextLook(it, m); }) }, [icon('swatches'), '모양 바꾸기']) : null,
      h('button', { type: 'button', role: 'menuitem', onclick: act(function () { level(it, 1); }) }, [icon('arrow-fat-up'), m.wall ? '위로' : '위로 (층 +1)', h('kbd', { text: 'PgUp' })]),
      h('button', { type: 'button', role: 'menuitem', onclick: act(function () { level(it, -1); }) }, [icon('arrow-fat-down'), m.wall ? '아래로' : '아래로 (층 −1)', h('kbd', { text: 'PgDn' })]),
      h('button', { type: 'button', role: 'menuitem', class: 'danger', onclick: function () { room.items.splice(R.sel, 1); R.sel = -1; closeCtx(); draw(); props(); } }, [icon('trash'), '삭제', h('kbd', { text: 'Del' })])
    ]);
    ctx.style.left = (e.clientX - r.left) + 'px';
    ctx.style.top = (e.clientY - r.top) + 'px';
    stage.appendChild(ctx);
    // 화면 밖으로 넘치면 안쪽으로
    var cr = ctx.getBoundingClientRect();
    if (cr.right > r.right) ctx.style.left = (e.clientX - r.left - cr.width) + 'px';
    if (cr.bottom > r.bottom) ctx.style.top = (e.clientY - r.top - cr.height) + 'px';
    ctx.addEventListener('pointerenter', function () { clearTimeout(ctxTimer); });
    ctx.addEventListener('pointerleave', function () { ctxTimer = setTimeout(closeCtx, 220); });
    ctxTimer = setTimeout(function () { if (ctx && !ctx.matches(':hover')) closeCtx(); }, 1400);
  });
  document.addEventListener('pointerdown', function (e) { if (ctx && !ctx.contains(e.target)) closeCtx(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCtx(); });

  // 속성 패널
  var prop = document.getElementById('room-prop');
  function props() {
    prop.innerHTML = '';
    var it = room.items[R.sel];
    if (!it) {
      prop.appendChild(h('span', { class: 'lbl', text: 'ITEMS · ' + room.items.length }));
      var ul = h('ol', { class: 'ed-list' });
      room.items.forEach(function (x, i) {
        var m = model(x.m);
        ul.appendChild(h('li', {}, [h('button', { type: 'button', class: 'ghost', onclick: function () { R.sel = i; draw(); props(); } },
          [icon(iconOf(m)), h('span', { text: (x.label || (m && m.name) || x.m) + (x.link ? ' ↗' : '') })])]));
      });
      prop.appendChild(ul);
      prop.appendChild(h('p', { class: 'sub small', text: '가구를 누르면 여기서 이름·링크·높이를 바꿀 수 있어요. 링크가 있는 가구가 메뉴가 됩니다.' }));
      return;
    }
    var m = model(it.m);
    var up = function () { draw(); };
    prop.appendChild(h('div', { class: 'split' }, [h('b', {}, [icon(iconOf(m)), ' ' + m.name]), h('span', { class: 'lbl', text: '#' + (R.sel + 1) })]));

    var lab = h('input', { value: it.label || '', maxlength: 30, placeholder: m.name });
    lab.addEventListener('input', function () { it.label = lab.value; sync(); });
    prop.appendChild(field('이름 (마우스를 올리면 보임)', lab));

    var sel = h('select');
    var known = links.some(function (l) { return l.url === (it.link || ''); });
    links.forEach(function (l) { sel.appendChild(h('option', { value: l.url, text: l.label, selected: l.url === (it.link || '') })); });
    sel.appendChild(h('option', { value: '__custom', text: '직접 입력…', selected: !known }));
    var custom = h('input', { value: known ? '' : it.link || '', placeholder: './?r=board&b=… 또는 https://', hidden: known });
    sel.addEventListener('change', function () {
      if (sel.value === '__custom') { custom.hidden = false; custom.focus(); return; }
      // 이름이 비어 있거나 전에 고른 메뉴 이름 그대로면 → 새 메뉴 이름으로 (예: Cat 99 → 캐릭터)
      var prev = links.filter(function (l) { return l.url === (it.link || ''); })[0], now = links.filter(function (l) { return l.url === sel.value; })[0];
      var nm = function (l) { return l.name || l.label; };
      if (now && now.url && (!it.label || (prev && it.label === nm(prev)))) { it.label = nm(now); lab.value = nm(now); }
      custom.hidden = true; it.link = sel.value; sync();
    });
    custom.addEventListener('input', function () { it.link = custom.value.trim(); sync(); });
    prop.appendChild(field('누르면 열 곳 (메뉴)', sel));
    prop.appendChild(custom);
    // 음악과 연결: 방문자가 누르면 뮤직 플레이어 재생·정지, 재생 중엔 통통 튀며 음표 (기본: 스피커·라디오류)
    var mu = h('input', { type: 'checkbox', checked: OrRoom.isMusic(it, m) });
    mu.addEventListener('change', function () { it.music = mu.checked; sync(); });
    prop.appendChild(h('label', { class: 'check', title: '관리자 > 디자인 > 뮤직 플레이어가 켜져 있을 때 동작' }, [mu, ' 음악과 연결 (누르면 재생·정지)']));

    if (room.floors > 1) {
      var fsel = h('select');
      for (var L = 0; L < room.floors; L++) fsel.appendChild(h('option', { value: L, text: (L + 1) + '층', selected: (it.f || 0) === L }));
      fsel.addEventListener('change', function () {
        it.f = +fsel.value;
        if (it.f > curL) { curL = it.f; levelTabs(); hint(); }
        R.showTo = curL; up();
      });
      prop.appendChild(field('놓인 층', fsel));
    }

    if (m.wall) {
      var wsel = h('select');
      [['l', '왼쪽 벽'], ['r', '오른쪽 벽']].forEach(function (o) { wsel.appendChild(h('option', { value: o[0], text: o[1], selected: it.wall === o[0] })); });
      wsel.addEventListener('change', function () { it.wall = wsel.value; up(); });
      prop.appendChild(field('벽', wsel));
      var vv = h('input', { type: 'range', min: 0, max: room.wh || 32, value: it.v || 0 });
      vv.addEventListener('input', function () { it.v = +vv.value; up(); });
      prop.appendChild(field('벽에서 높이', vv));
    } else {
      // 층: 0 바닥에 깔기 / 1 바닥에 놓기 / 2 가구 위에 올리기
      var seg = h('div', { class: 'seg rp-lv', role: 'radiogroup', 'aria-label': '층' });
      var lvNow = OrRoom.levelOf(it, m);
      [[0, '0 · 바닥에 깔기'], [1, '1 · 바닥에 놓기'], [2, '2 · 가구 위']].forEach(function (o) {
        var r = h('input', { type: 'radio', name: 'rp-lv', value: o[0], checked: lvNow === o[0] });
        r.addEventListener('change', function () { it.lv = o[0]; it.lift = 0; up(); props(); });
        seg.appendChild(h('label', {}, [r, h('span', { text: o[1] })]));
      });
      prop.appendChild(field('층 (위아래) · PageUp/Down', seg));
      var hangK = m.kind === 'hang';
      var lift = h('input', { type: 'range', min: 0, max: hangK ? 40 : 16, value: it.lift || 0 });
      var out = h('output', { class: 'mono', text: String(it.lift || 0) });
      lift.addEventListener('input', function () { it.lift = +lift.value; out.textContent = lift.value; up(); });
      prop.appendChild(field(hangK ? '벽에 건 높이' : '미세 높이 (층 위에서 더 띄우기)', h('span', { class: 'rng' }, [lift, out])));
    }
    var key = m.wall ? 'k' : 'v';
    // 모양 고르기: 색·조각 묶음은 그림마다, 4×4 시트(책 등)는 줄마다. 방향은 가구 위 돌리기 단추로
    var looks = !m.pack || m.pack.vars.length < 2 ? 0 : m.pack.rot ? (m.pack.dirs ? m.pack.vars.length / m.pack.dirs : 0) : m.pack.vars.length;
    if (looks > 1) {
      var D = m.pack.rot ? m.pack.dirs : 1, curLook = Math.floor((it[key] || 0) / D);
      var vs = h('div', { class: 'ed-vars' });
      for (var li = 0; li < looks; li++) (function (i) {
        vs.appendChild(h('button', { type: 'button', class: 'ghost sq' + (curLook === i ? ' on' : ''), title: '모양 ' + (i + 1),
          onclick: function () { it[key] = i * D + ((it[key] || 0) % D); if (!it[key]) delete it[key]; up(); props(); } }, [h('span', { text: String(i + 1) })]));
      })(li);
      prop.appendChild(field('모양', vs));
    }
    var layer = h('input', { type: 'range', min: -5, max: 5, value: it.layer || 0 });
    layer.addEventListener('input', function () { it.layer = +layer.value; up(); });
    prop.appendChild(field('겹침 순서 (앞으로 / 뒤로)', layer));

    if (m.tint) {
      var tint = h('input', { value: it.tint || '', placeholder: '기본 색', maxlength: 9, class: 'mono' });
      var sw = h('span', { class: 'ed-sw', style: '--c:' + (it.tint || 'transparent') });
      tint.addEventListener('input', function () {
        var v = tint.value.trim();
        if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) { it.tint = v.toUpperCase(); sw.style.setProperty('--c', v); up(); }
        else if (!v) { delete it.tint; sw.style.setProperty('--c', 'transparent'); up(); }
      });
      prop.appendChild(field('색 바꾸기 (#RRGGBB)', h('span', { class: 'ed-tint' }, [sw, tint])));
      var quick = h('span', { class: 'ed-quick' });
      ['#E2805F', '#5FA067', '#4F7CC9', '#F2C14E', '#8B6BB8', '#2B2A30', '#F2EEE6', colors.point].forEach(function (c) {
        if (!c) return;
        quick.appendChild(h('button', { type: 'button', style: '--c:' + c, title: c, onclick: function () { tint.value = c.slice(0, 7); tint.dispatchEvent(new Event('input')); } }));
      });
      prop.appendChild(quick);
    }
    prop.appendChild(h('div', { class: 'cluster' }, [
      h('button', { type: 'button', onclick: function () { var c = JSON.parse(JSON.stringify(it)); if (!m.wall) c.x = clamp(c.x + 1, 0, room.w - 1); else c.u += 4; room.items.push(c); R.sel = room.items.length - 1; draw(); props(); } }, [icon('copy'), '복제']),
      h('button', { type: 'button', class: 'danger', onclick: function () { room.items.splice(R.sel, 1); R.sel = -1; draw(); props(); } }, [icon('trash'), '삭제']),
      h('button', { type: 'button', class: 'ghost', onclick: function () { R.sel = -1; draw(); props(); } }, [icon('x'), '선택 해제'])
    ]));
  }

  /* ---------- 가구 그림 여러 장 올리기: 그림을 보고 칸 수·보정을 미리 계산 ----------
     지금 원본 칸(32/64) 기준: 한 칸 마름모 폭 = 원본 칸 → 아래 꼭짓점에서 왼쪽 폭 = 가로(x) 칸, 오른쪽 폭 = 세로(y) 칸.
     크기는 불투명 픽셀로만 (반투명 그림자가 칸 수를 키우지 않게). 보정: 그림의 아래 꼭짓점이 가구 칸의 맨 앞 모서리에 오도록 */
  var aFiles = document.querySelector('[data-asset-files]');
  if (aFiles) {
    var aHint = form.querySelector('[name=asset_hint]'), aNote = form.querySelector('.as-auto');
    var analyse = function (file, mask) {
      return new Promise(function (ok) {
        var im = new Image(), url = URL.createObjectURL(file);
        im.onload = function () {
          var w = mask ? Math.floor(im.width / 2) : im.width, hh = im.height;
          var c = document.createElement('canvas'); c.width = w; c.height = hh;
          var g = c.getContext('2d'); g.drawImage(im, 0, 0);
          var d = g.getImageData(0, 0, w, hh).data, mx = w, Mx = -1, My = -1;
          var A = 9;
          [200, 9].some(function (a) {   // 불투명한 곳이 없으면 반투명까지
            A = a;
            for (var y = 0; y < hh; y++) for (var x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= a) { if (x < mx) mx = x; if (x > Mx) Mx = x; if (y > My) My = y; }
            return Mx >= 0;
          });
          URL.revokeObjectURL(url);
          if (Mx < 0) return ok({ w: 1, d: 1, ox: 0, oy: 0 });
          var xs = [];
          for (var y2 = Math.max(0, My - 1); y2 <= My; y2++) for (var x2 = 0; x2 < w; x2++) if (d[(y2 * w + x2) * 4 + 3] >= A) xs.push(x2);
          var ax = Math.round(xs.reduce(function (a, b) { return a + b; }, 0) / xs.length), base = room.base === 64 ? 64 : 32, half = base / 2, k = base === 64 ? 2 : 1;
          ok({ w: clamp(Math.round((ax - mx) / half), 1, 4), d: clamp(Math.round((Mx - ax) / half), 1, 4),
               ox: clamp(Math.round((w / 2 - ax) / k), -64, 64), oy: clamp(Math.round((hh - (My + 1)) / k), -64, 64) });
        };
        im.onerror = function () { URL.revokeObjectURL(url); ok({}); };
        im.src = url;
      });
    };
    var reHint = function () {
      var mask = (form.querySelector('[name=asset_kind]:checked') || {}).value === 'mask';
      var files = Array.prototype.slice.call(aFiles.files || []);
      if (!files.length) { aHint.value = ''; aNote.hidden = true; return; }
      Promise.all(files.map(function (f) { return analyse(f, mask); })).then(function (hs) {
        aHint.value = JSON.stringify(hs);
        aNote.hidden = false;
        aNote.textContent = '원본 칸 ' + room.base + ' 기준 자동 계산: ' + files.map(function (f, i) { return f.name.replace(/\.[a-z0-9]+$/i, '') + ' ' + (hs[i].w || 1) + '×' + (hs[i].d || 1); }).join(' · ');
      });
    };
    aFiles.addEventListener('change', reHint);
    form.querySelectorAll('[name=asset_kind]').forEach(function (r) { r.addEventListener('change', reHint); });
  }

  tools(); palette(); hint(); props(); draw(); R.animate();

  /* =====================================================================
     그리드
     ===================================================================== */
  // 칸 정의·줄 편집기·그림 올리기는 assets/grid-fields.js (메인 화면 바로 편집과 같이 씀)
  var GF = window.GridFields, SIZE = GF.SIZE;
  var genv = { boards: boards, datalist: 'mn-links', upload: GF.uploader(form.getAttribute('action'), form.querySelector('[name=csrf]').value) };
  var THEMES = J('themes') || { hud: 'HUD' };
  var gsel = -1;
  var gcv = document.getElementById('grid-cv'), gprop = document.getElementById('grid-prop');

  var gopts = document.getElementById('grid-opts');
  // 방향: 세로형(모바일 기준, 열 4개까지) / 가로형(열 12개까지, 화면이 좁으면 넘치는 블록은 아래로)
  var ori = h('select', { 'aria-label': '방향' });
  [['portrait', '세로형 (모바일 기준)'], ['landscape', '가로형 (좁으면 아래로)']].forEach(function (o) { ori.appendChild(h('option', { value: o[0], text: o[1], selected: (grid.orient || 'portrait') === o[0] })); });
  ori.addEventListener('change', function () {
    grid.orient = ori.value;
    if (grid.orient === 'portrait' && grid.cols > 4) { grid.cols = 4; grid.blocks.forEach(function (b) { b.w = Math.min(b.w, 4); b.x = clamp(b.x, 1, 4 - b.w + 1); }); var ci = gopts.querySelector('input[type=number]'); if (ci) ci.value = 4; }
    gdraw();
  });
  gopts.appendChild(field('방향', ori));
  [['cols', '열 수', 2, 12], ['row', '줄 높이(px)', 60, 320], ['gap', '간격(px)', 0, 16]].forEach(function (o) {
    var inp = h('input', { type: 'number', min: o[2], max: o[3], value: grid[o[0]] });
    inp.addEventListener('change', function () {
      grid[o[0]] = clamp(parseInt(inp.value, 10) || o[2], o[2], o[0] === 'cols' && (grid.orient || 'portrait') === 'portrait' ? 4 : o[3]);
      inp.value = grid[o[0]];
      grid.blocks.forEach(function (b) { b.w = Math.min(b.w, grid.cols); b.x = clamp(b.x, 1, grid.cols - b.w + 1); });
      gdraw();
    });
    gopts.appendChild(field(o[1], inp));
  });
  var th = h('select', { 'aria-label': '위젯 테마' });
  Object.keys(THEMES).forEach(function (k) { th.appendChild(h('option', { value: k, text: THEMES[k], selected: (grid.theme || 'hud') === k })); });
  th.addEventListener('change', function () { grid.theme = th.value; gdraw(); });
  gopts.appendChild(field('위젯 테마', th));
  var sqc = h('input', { type: 'checkbox', checked: !!grid.square });
  sqc.addEventListener('change', function () { grid.square = sqc.checked; gdraw(); });
  gopts.appendChild(h('div', { class: 'field' }, [h('span', { text: '칸 모양' }), h('label', { class: 'check' }, [sqc, ' 정사각 칸 (줄 높이 무시)'])]));
  // 블록 제목: 테마마다 기본값이 다름 (iOS·유리는 숨김)
  var ttl = h('select', { 'aria-label': '블록 제목' });
  [['auto', '테마 기본값 (유리는 숨김)'], ['show', '모두 보이기'], ['hide', '숨기기 (텍스트 제목은 그대로)']].forEach(function (o) { ttl.appendChild(h('option', { value: o[0], text: o[1], selected: (grid.titles || 'auto') === o[0] })); });
  ttl.addEventListener('change', function () { grid.titles = ttl.value; sync(); });
  gopts.appendChild(field('블록 제목', ttl));
  // 블록 안쪽 여백 (블록마다 같은 값)
  var bp = h('input', { type: 'range', min: 0, max: 40, step: 1, value: grid.pad == null ? 16 : grid.pad });
  var bpo = h('output', { class: 'mono', text: (grid.pad == null ? 16 : grid.pad) + 'px' });
  bp.addEventListener('input', function () { grid.pad = +bp.value; bpo.textContent = bp.value + 'px'; sync(); });
  gopts.appendChild(field('블록 안쪽 여백', h('span', { class: 'rng ed-wh' }, [bp, bpo])));
  var hv = h('select', { 'aria-label': '마우스 반응' });
  [['lift', '떠오르기'], ['heat', '열 지도 (커서 주변이 포인트 색으로)'], ['push', '눌려 밀리기 (블록)'], ['tilt', '판 전체가 기울기'], ['none', '없음']].forEach(function (o) { hv.appendChild(h('option', { value: o[0], text: o[1], selected: (grid.hover || 'lift') === o[0] })); });
  hv.addEventListener('change', function () { grid.hover = hv.value; sync(); });
  gopts.appendChild(field('마우스를 올리면', hv));

  var gpal = document.getElementById('grid-pal');
  gpal.appendChild(h('span', { class: 'lbl', text: 'ADD BLOCK' }));
  Object.keys(BLOCKS).forEach(function (k) {
    gpal.appendChild(h('button', { type: 'button', class: 'ghost ed-pi', onclick: function () { addBlock(k); } }, [icon(BLOCKS[k].icon), h('span', { text: BLOCKS[k].label })]));
  });

  function occupied(x, y, w, hh, skip) {
    return grid.blocks.some(function (b, i) { return i !== skip && x < b.x + b.w && b.x < x + w && y < b.y + b.h && b.y < y + hh; });
  }
  function addBlock(type) {
    var s = SIZE[type] || [1, 1], w = Math.min(s[0], grid.cols);
    for (var y = 1; y < 80; y++) for (var x = 1; x <= grid.cols - w + 1; x++) {
      if (!occupied(x, y, w, s[1], -1)) {
        grid.blocks.push({ type: type, x: x, y: y, w: w, h: s[1], opt: {} });
        gsel = grid.blocks.length - 1; gdraw(); gprops();
        var el = gcv.children[gsel]; el && el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
    }
  }

  function cell(e) {
    var r = gcv.getBoundingClientRect(), gap = parseFloat(getComputedStyle(gcv).columnGap) || 0;
    var cw = (r.width - gap * (grid.cols - 1)) / grid.cols, rh = parseFloat(getComputedStyle(gcv).gridAutoRows) || 60;
    return { x: Math.floor((e.clientX - r.left) / (cw + gap)) + 1, y: Math.floor((e.clientY - r.top) / (rh + gap)) + 1 };
  }

  function gdraw() {
    var rows = 2;
    grid.blocks.forEach(function (b) { rows = Math.max(rows, b.y + b.h); });
    gcv.style.setProperty('--cols', grid.cols);
    gcv.style.setProperty('--grow', Math.max(44, Math.round(grid.row * .5)) + 'px');
    gcv.style.setProperty('--ggap', grid.gap / 2 + 'px');
    gcv.style.setProperty('--rows', rows + 1);
    gcv.innerHTML = '';
    grid.blocks.forEach(function (b, i) {
      var meta = BLOCKS[b.type] || { label: b.type, icon: 'square' };
      var bad = occupied(b.x, b.y, b.w, b.h, i);
      var el = h('div', { class: 'ge-b' + (i === gsel ? ' on' : '') + (bad ? ' bad' : ''), tabindex: 0,
        style: 'grid-column:' + b.x + ' / span ' + b.w + ';grid-row:' + b.y + ' / span ' + b.h },
        [h('span', { class: 'ge-t' }, [icon(meta.icon), h('b', { text: meta.label })]),
          h('span', { class: 'sub small ge-s', text: b.opt.title || b.opt.label || b.opt.text || b.opt.caption || '' }),
          h('span', { class: 'lbl ge-wh', text: b.w + '×' + b.h }), h('span', { class: 'ge-rz', title: '크기 조절' })]);
      el.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        gsel = i; gprops();
        var rz = e.target.classList.contains('ge-rz'), c0 = cell(e), start = { x: b.x, y: b.y, w: b.w, h: b.h };
        el.setPointerCapture(e.pointerId);
        el.onpointermove = function (ev) {
          var c = cell(ev);
          if (rz) { b.w = clamp(start.w + c.x - c0.x, 1, grid.cols - b.x + 1); b.h = clamp(start.h + c.y - c0.y, 1, 8); }
          else { b.x = clamp(start.x + c.x - c0.x, 1, grid.cols - b.w + 1); b.y = clamp(start.y + c.y - c0.y, 1, 60); }
          el.style.gridColumn = b.x + ' / span ' + b.w; el.style.gridRow = b.y + ' / span ' + b.h;
          el.querySelector('.ge-wh').textContent = b.w + '×' + b.h;
          el.classList.toggle('bad', occupied(b.x, b.y, b.w, b.h, i));
        };
        el.onpointerup = function () { el.onpointermove = null; gdraw(); gprops(); };
        gcv.querySelectorAll('.ge-b.on').forEach(function (x) { x.classList.remove('on'); });
        el.classList.add('on');
      });
      el.addEventListener('keydown', function (e) {
        if (e.target !== el) return;
        if (e.key === 'Delete') { grid.blocks.splice(i, 1); gsel = -1; gdraw(); gprops(); }
      });
      gcv.appendChild(el);
    });
    sync();
  }

  function gprops() {
    gprop.innerHTML = '';
    var b = grid.blocks[gsel];
    if (!b) {
      gprop.appendChild(h('span', { class: 'lbl', text: 'BLOCKS · ' + grid.blocks.length }));
      gprop.appendChild(h('p', { class: 'sub small', text: '왼쪽에서 블록을 추가하고, 블록을 누르면 여기서 내용을 바꿉니다. 빨간 테두리는 다른 블록과 겹친 것입니다.' }));
      return;
    }
    var meta = BLOCKS[b.type];
    gprop.appendChild(h('div', { class: 'split' }, [h('b', {}, [icon(meta.icon), ' ' + meta.label]), h('span', { class: 'lbl', text: '#' + (gsel + 1) })]));
    var pos = h('div', { class: 'ed-pos' });
    [['x', '열', 1, grid.cols], ['y', '줄', 1, 60], ['w', '너비', 1, grid.cols], ['h', '높이', 1, 8]].forEach(function (o) {
      var inp = h('input', { type: 'number', min: o[2], max: o[3], value: b[o[0]] });
      inp.addEventListener('change', function () {
        b[o[0]] = clamp(parseInt(inp.value, 10) || 1, o[2], o[3]);
        b.w = Math.min(b.w, grid.cols); b.x = clamp(b.x, 1, grid.cols - b.w + 1);
        gdraw();
      });
      pos.appendChild(field(o[1], inp));
    });
    gprop.appendChild(pos);
    GF.build(b.type, b.opt, genv, function () {
      var el = gcv.children[gsel];
      if (el) el.querySelector('.ge-s').textContent = b.opt.title || b.opt.label || b.opt.text || b.opt.caption || '';
      sync();
    }).forEach(function (f) { gprop.appendChild(f); });
    gprop.appendChild(h('div', { class: 'cluster' }, [
      h('button', { type: 'button', onclick: function () { var c = JSON.parse(JSON.stringify(b)); c.y = b.y + b.h; grid.blocks.push(c); gsel = grid.blocks.length - 1; gdraw(); gprops(); } }, [icon('copy'), '복제']),
      h('button', { type: 'button', class: 'danger', onclick: function () { grid.blocks.splice(gsel, 1); gsel = -1; gdraw(); gprops(); } }, [icon('trash'), '삭제']),
      h('button', { type: 'button', class: 'ghost', onclick: function () { gsel = -1; gdraw(); gprops(); } }, [icon('x'), '선택 해제'])
    ]));
  }
  var dl = h('datalist', { id: 'mn-links' });
  links.forEach(function (l) { if (l.url) dl.appendChild(h('option', { value: l.url, label: l.label })); });
  form.appendChild(dl);

  gdraw(); gprops();

  // 미리보기: 그리드가 바뀌면 잠시 뒤 저장 전 내용을 iframe 으로 POST (같은 관리자 주소, do=preview)
  var pv = document.getElementById('grid-pv'), pvForm = null, pvLast = '', pvTimer = 0;
  if (pv) {
    pvForm = h('form', { method: 'post', action: form.getAttribute('action') || location.href, target: 'grid-pv', hidden: true }, [
      h('input', { type: 'hidden', name: 'csrf', value: form.querySelector('[name=csrf]').value }),
      h('input', { type: 'hidden', name: 'do', value: 'preview' }),
      h('input', { type: 'hidden', name: 'grid_json' })
    ]);
    document.body.appendChild(pvForm);
    var pvSend = function () {
      var j = JSON.stringify(grid);
      if (j === pvLast) return;
      pvLast = j; pvForm.elements.grid_json.value = j;
      pv.classList.add('busy');
      pvForm.submit();
    };
    pv.addEventListener('load', function () { pv.classList.remove('busy'); });
    var _sync = sync;
    sync = function () { _sync(); clearTimeout(pvTimer); pvTimer = setTimeout(pvSend, 700); };
    document.querySelectorAll('[name=gpv_w]').forEach(function (r) {
      r.addEventListener('change', function () { pv.style.setProperty('--pvw', r.value); });
    });
    // 미리보기 칸이 화면에 들어올 때 처음 그림
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { pvSend(); o.disconnect(); } }).observe(pv);
    else pvSend();
  }

  document.getElementById('mn-reset').addEventListener('click', function () { location.reload(); });
  form.addEventListener('submit', sync);
})();
