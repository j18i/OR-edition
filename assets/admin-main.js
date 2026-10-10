/* 관리자 > 메인 화면 — 원룸 편집기 · 그리드 편집기 */
(function () {
  'use strict';
  var form = document.getElementById('mn');
  if (!form || !window.OrRoom) return;
  var J = function (k) { try { return JSON.parse(form.dataset[k] || 'null'); } catch (e) { return null; } };
  var room = J('room'), grid = J('grid'), assets = J('assets') || [], links = J('links') || [], boards = J('boards') || [];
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
  var R = new OrRoom.Room(cv, { room: room, assets: assets, motion: 'smooth' }, { edit: true, tokens: function () { return colors; } });
  var armed = null, drag = null;

  function model(id) { return OrRoom.modelOf(id, assets); }
  function draw() { R.render(); sync(); }

  // 공간 설정 (크기·층 수·층 높이·색·시간대·칸 크기)
  OrRoom.norm(room);
  var curL = 0;                       // 지금 편집 중인 층
  var mode = 'item', brush = { m: 'p', step: '1', wall: 'a' };
  var opts = document.getElementById('room-opts');
  function rebuild() { R.set({ room: room, assets: assets, motion: 'smooth' }); R.showTo = curL; draw(); }
  function reshape() {
    // 칸 수가 바뀌면 층마다 타일 줄을 늘리고 줄임 (1층의 늘어난 칸은 지금 고른 재질로)
    room.levels.forEach(function (lv, L) {
      var rows = [];
      for (var y = 0; y < room.d; y++) {
        var src = lv.tiles[y] || '', row = '';
        for (var x = 0; x < room.w; x++) {
          var s = src.substr(x * 2, 2);
          row += s.length === 2 ? s : (L === 0 ? brush.m + '0' : '..');
        }
        rows.push(row);
      }
      lv.tiles = rows;
      lv.walls = lv.walls.filter(function (w) { var p = w.split(','); return +p[0] < room.w && +p[1] < room.d; });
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
  function scaleNote() { note.textContent = '원본 ' + room.base + ' → 화면 ' + room.cell + ' = ' + Math.round(room.cell / room.base) + '배 확대 (pixelated)'; }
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
    if (mode === 'paint') chips(OrRoom.FLOORS, 'm', function (v) { return 'f_' + v; }, '바닥 재질');
    if (mode === 'step') chips({ 0: '0 · 평평하게', 1: '1 · 낮은 단차', 2: '2 · 높은 단차' }, 'step', null, '단차');
    if (mode === 'wall') chips(OrRoom.WALLS, 'wall', function (v) { return 'w' + v; }, '벽 재질');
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
    if (c.x < 0 || c.y < 0 || c.x >= room.w || c.y >= room.d) return;
    if (mode === 'wall' || mode === 'wallerase') {
      // 칸에서 더 가까운 뒤쪽 모서리: fx < fy 이면 왼쪽 뒤(l), 아니면 오른쪽 뒤(r)
      var s = c.fx < c.fy ? 'l' : 'r';
      if (!once(c.x + ',' + c.y + s)) return;
      OrRoom.setWall(room, curL, c.x, c.y, s, mode === 'wall' ? brush.wall : null);
      return;
    }
    if (!once(c.x + ',' + c.y)) return;
    var t = OrRoom.tileAt(room, c.x, c.y, curL);
    if (mode === 'paint') OrRoom.setTile(room, c.x, c.y, { m: brush.m, h: t ? t.h : 0 }, curL);
    else if (mode === 'erase') OrRoom.setTile(room, c.x, c.y, null, curL);
    else if (mode === 'step' && t) OrRoom.setTile(room, c.x, c.y, { m: t.m, h: +brush.step }, curL);
  }

  // 가구 목록: 분류(그림) → 누르면 그 분류의 가구 그림들이 펼쳐짐
  var pal = document.getElementById('room-pal');
  var CATS = (window.ROOM_CATS || []).slice();
  if (assets.length) CATS.push({ id: 'mine', name: '내 가구', icon: 'upload-simple' });
  var openCat = CATS.length ? CATS[0].id : null;
  var thumbs = {};
  function idsOf(cat) {
    if (cat === 'mine') return assets.map(function (a) { return a.id; });
    return Object.keys(MODELS).filter(function (k) { return MODELS[k].cat === cat; });
  }
  function thumbOf(id) {
    var m = model(id);
    if (m && m.img) return h('img', { src: m.img.src, alt: '' });
    var key = id + '|' + room.palette;
    if (!thumbs[key]) thumbs[key] = OrRoom.thumb(id, assets, colors, room.palette);
    var c = thumbs[key];
    if (!c) return icon('cube');
    var img = h('img', { src: c.toDataURL(), alt: '', width: c.width, height: c.height });
    return img;
  }
  function palette() {
    pal.innerHTML = '';
    var tabs = h('div', { class: 'rp-cats', role: 'tablist' });
    CATS.forEach(function (c) {
      var first = idsOf(c.id)[0];
      var b = h('button', { type: 'button', class: 'rp-cat' + (openCat === c.id ? ' on' : ''), role: 'tab', 'aria-selected': openCat === c.id ? 'true' : 'false', title: c.name },
        [h('span', { class: 'rp-img' }, [first ? thumbOf(first) : icon(c.icon)]), h('span', { class: 'rp-n', text: c.name })]);
      b.addEventListener('click', function () { openCat = c.id; palette(); });
      tabs.appendChild(b);
    });
    pal.appendChild(tabs);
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
        wall: F + ' 칸의 뒤쪽 모서리 근처를 누르거나 끌면 벽이 섭니다 (왼쪽 뒤 · 오른쪽 뒤 중 가까운 쪽). 같은 재질끼리는 이음매 없이 이어집니다',
        wallerase: F + ' 벽이나 칸의 뒤쪽 모서리를 누르거나 끌어서 벽을 지웁니다'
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
        var x = w.x, y = w.y, base = OrRoom.groundAt(room, curL, x, y);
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
      it.v = clamp(Math.round(best.z - top / 2), 0, Math.max(0, whv - top));
      delete it.x; delete it.y; delete it.lift;
      return;
    }
    var fp = OrRoom.footprint(it, m), fw = fp.w / T, fd = fp.d / T, c = R.cellAt(e, curL);
    it.f = curL;
    it.x = clamp(c.x - Math.floor((fw - 1) / 2), 0, Math.max(0, room.w - fw));
    it.y = clamp(c.y - Math.floor((fd - 1) / 2), 0, Math.max(0, room.d - fd));
  }

  cv.addEventListener('pointermove', function (e) {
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
    if (mode !== 'item') {
      stroke = {};
      cv.setPointerCapture(e.pointerId);
      applyTile(e); rebuild();
      return;
    }
    if (armed) {
      var it = { m: armed, label: '', link: '' };
      if (!model(armed).wall) it.lv = OrRoom.levelOf(it, model(armed));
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
    else if (k === 'r' || k === 'R') { if (!m.wall) it.flip = !it.flip; else it.wall = it.wall === 'l' ? 'r' : 'l'; }
    else if (k === 'PageUp') level(it, 1);
    else if (k === 'PageDown') level(it, -1);
    else if (/^Arrow/.test(k)) {
      var dx = { ArrowRight: 1, ArrowLeft: -1 }[k] || 0, dy = { ArrowDown: 1, ArrowUp: -1 }[k] || 0;
      if (m.wall) { it.u = Math.max(0, (it.u || 0) + dx * 2); it.v = Math.max(0, (it.v || 0) - dy * 2); }
      else { it.x = clamp(it.x + dx, 0, room.w - 1); it.y = clamp(it.y + dy, 0, room.d - 1); }
    } else return;
    e.preventDefault();
    draw(); props();
  });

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
      h('button', { type: 'button', role: 'menuitem', onclick: act(function () { if (!m.wall) it.flip = !it.flip; else it.wall = it.wall === 'l' ? 'r' : 'l'; }) }, [icon('arrows-clockwise'), '회전', h('kbd', { text: 'R' })]),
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
      custom.hidden = true; it.link = sel.value; sync();
    });
    custom.addEventListener('input', function () { it.link = custom.value.trim(); sync(); });
    prop.appendChild(field('누르면 열 곳 (메뉴)', sel));
    prop.appendChild(custom);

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
      var lift = h('input', { type: 'range', min: 0, max: 16, value: it.lift || 0 });
      var out = h('output', { class: 'mono', text: String(it.lift || 0) });
      lift.addEventListener('input', function () { it.lift = +lift.value; out.textContent = lift.value; up(); });
      prop.appendChild(field('미세 높이 (층 위에서 더 띄우기)', h('span', { class: 'rng' }, [lift, out])));
      var fl = h('input', { type: 'checkbox', checked: !!it.flip });
      fl.addEventListener('change', function () { it.flip = fl.checked; up(); });
      prop.appendChild(h('label', { class: 'check' }, [fl, ' 방향 돌리기 (R)']));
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

  tools(); palette(); hint(); props(); draw(); R.animate();

  /* =====================================================================
     그리드
     ===================================================================== */
  var SCHEMA = {
    posts: [['title', '제목', 'text'], ['board', '게시판', 'board'], ['count', '글 수', 'number', 1, 12]],
    clock: [['title', '이름표', 'text'], ['face', '모양', 'select', { ruler: '숫자 + 눈금자', analog: '아날로그 (바늘)', digital: '디지털 (초까지)' }]],
    calendar: [['events', '일정 (한 줄에 하나)', 'textarea', 1200, '2026-10-12 정기 업데이트\n12-25 크리스마스 (매년)']],
    profile: [['title', '이름표', 'text']],
    dday: [['title', '이름', 'text'], ['date', '날짜', 'date']],
    slider: [['title', '설명', 'text'], ['srcs', '이미지 주소 (한 줄에 하나)', 'textarea', 2000, 'https://…/1.png\nhttps://…/2.png'], ['sec', '넘기는 간격(초)', 'number', 2, 20]],
    todo: [['title', '제목', 'text'], ['items', '할 일 (한 줄에 하나 · 끝난 것은 앞에 [x])', 'textarea', 1200, '[x] 홈페이지 열기\n[ ] 캐릭터 소개 쓰기\n[ ] 그림 올리기']],
    links: [['title', '제목 (비우면 머리글 없음)', 'text'], ['items', '링크 (이름 | 주소 | 아이콘)', 'textarea', 1200, '공지 | ./?r=board&b=notice | megaphone\n트위터 | https://x.com/… | x-logo']],
    heat: [['word', '단어 (12자까지)', 'text'], ['form', '처음 모양', 'select', { Word: '단어', Dots: '점', Asterisk: '별표' }],
      ['heat', '열 색', 'select', { Neon: '네온', Fire: '불', Sea: '바다', Pop: '팝' }]],
    gauge: [['title', '제목', 'text'], ['mode', '값', 'select', { posts: '전체 글 수', members: '회원 수', days: '날짜부터 지난 날', value: '직접 입력(%)' }],
      ['value', '직접 입력 %', 'number', 0, 100], ['goal', '목표 (100% 기준)', 'number', 1, 100000], ['date', '기준 날짜', 'date']],
    image: [['src', '이미지 주소', 'text'], ['caption', '설명', 'text'], ['link', '누르면 이동', 'text'],
      ['fx', '효과', 'select', { none: '없음', strips: '띠로 자르기', halftone: '망점', dither: '도트', duotone: '포인트 색 입히기' }]],
    text: [['title', '큰 제목', 'text'], ['body', '내용', 'textarea'], ['size', '제목 크기', 'select', { s: '작게', m: '보통', l: '크게' }], ['align', '정렬', 'select', { left: '왼쪽', center: '가운데' }]],
    link: [['label', '이름', 'text'], ['sub', '설명', 'text'], ['url', '주소', 'link'], ['icon', '아이콘 (phosphoricons.com 이름)', 'text']],
    shape: [['kind', '모양', 'select', { blob: '말랑한 덩어리', asterisk: '별표', halftone: '망점 원', ring: '고리', cross: '십자' }],
      ['tone', '색', 'select', { text: '메인 텍스트', 'text-sub': '서브 텍스트', point: '메인 포인트', 'point-sub': '서브 포인트' }]],
    menu: [['title', '제목', 'text']],
    ticker: [['text', '흐르는 글', 'text']]
  };
  var SIZE = { posts: [2, 2], clock: [1, 1], gauge: [2, 1], image: [1, 2], text: [2, 1], link: [1, 1], shape: [1, 1], menu: [1, 2], ticker: [2, 1],
    calendar: [2, 2], profile: [1, 2], dday: [1, 1], slider: [2, 2], todo: [1, 2], links: [2, 1], heat: [2, 1] };
  var THEMES = J('themes') || { hud: 'HUD' };
  var gsel = -1;
  var gcv = document.getElementById('grid-cv'), gprop = document.getElementById('grid-prop');

  var gopts = document.getElementById('grid-opts');
  [['cols', '열 수', 2, 12], ['row', '줄 높이(px)', 60, 320], ['gap', '간격(px)', 0, 16]].forEach(function (o) {
    var inp = h('input', { type: 'number', min: o[2], max: o[3], value: grid[o[0]] });
    inp.addEventListener('change', function () {
      grid[o[0]] = clamp(parseInt(inp.value, 10) || o[2], o[2], o[3]);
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
    (SCHEMA[b.type] || []).forEach(function (f) {
      var k = f[0], type = f[2], v = b.opt[k] == null ? '' : b.opt[k], inp;
      if (type === 'textarea') inp = h('textarea', { rows: f[3] ? 5 : 4, maxlength: f[3] || 600, placeholder: f[4] || false }, [String(v)]);
      else if (type === 'select') {
        inp = h('select');
        Object.keys(f[3]).forEach(function (o) { inp.appendChild(h('option', { value: o, text: f[3][o], selected: String(v) === o })); });
      } else if (type === 'board') {
        inp = h('select');
        boards.forEach(function (o) { inp.appendChild(h('option', { value: o.value, text: o.label, selected: String(v) === o.value })); });
      } else if (type === 'link') {
        inp = h('input', { value: v, list: 'mn-links', placeholder: './?r=board&b=…' });
      } else inp = h('input', { type: type === 'number' ? 'number' : type === 'date' ? 'date' : 'text', value: v, min: f[3], max: f[4] });
      var ev = inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(ev, function () {
        b.opt[k] = type === 'number' ? (parseInt(inp.value, 10) || 0) : inp.value;
        var el = gcv.children[gsel];
        if (el) el.querySelector('.ge-s').textContent = b.opt.title || b.opt.label || b.opt.text || b.opt.caption || '';
        sync();
      });
      gprop.appendChild(field(f[1], inp));
    });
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
