/* 메인 화면에서 원룸 바로 편집 (관리자에게만 실림, room.js 의 연필 단추로 켬). 관리 페이지로 가지 않고 전부 여기서
   - 도구: 가구 · 바닥 칠하기 · 바닥 지우기 · 단차 · 벽 그리기 · 벽 지우기 (+ 층 고르기), 재질은 아래 띠에서
   - 가구: 누르면 고름 → 고른 가구를 그대로 끌면 옮겨짐, 다른 곳을 짧게 누르면 고르기 풀림
     고른 가구 위 작은 단추 줄 (↺ ↻ · 설정 · 삭제), 우클릭 목록, 키보드 (R · Delete · 화살표)
   - 가구 추가: 목록에서 고른 뒤 놓을 칸을 누름
   - 방 설정: 크기 · 층 수 · 벽 높이 · 색 · 시간대 · 칸 크기
   - 옆 창: PC 는 고른 가구 반대쪽 옆에, 모바일은 화면을 채움
   저장은 방만 (관리자 > 메인 화면의 do=room_save) */
(function () {
  'use strict';
  var OR = window.OrRoom, T = OR && OR.T;

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function icon(n) { return h('i', { class: 'ph ph-' + n }); }
  function btn(ic, label, fn, cls) { return h('button', { type: 'button', class: 'sq ' + (cls || 'ghost'), title: label, onclick: fn }, [icon(ic), h('span', { class: 'sr', text: label })]); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function toast(m, ok) { window.UI && UI.toast(m, ok); }

  window.OrRoomEdit = function (sec, room, V, data) {
    if (sec._re) { sec._re.toggle(); return; }
    var R = data.room, items = R.items, stage = sec.querySelector('.room-stage'), cv = room.cv;
    var on = false, sel = -1, mode = null, placing = null, dirty = false, info = null, panel = null, ctx = null;
    var tool = 'item', brush = { m: 'p', step: '1', wall: 'a' }, curL = 0, stroke = null, drag = null, justDragged = false;
    var orig = JSON.stringify(R);
    var IDLE = '가구를 누르면 고르고, 고른 가구를 끌면 옮겨져요';

    function model(id) { return OR.modelOf(id, info ? info.assets : data.assets); }
    function draw() { room.sel = sel; room.render(); bar(); }
    function rebuild(resize) { room.set(data); room.showTo = on ? curL : 99; if (resize) V.reset(); else V.apply(false); draw(); }
    // 끌기 중에는 한 화면에 한 번만 다시 그림
    var raf = 0;
    function later(fn) { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; fn(); }); }

    /* ---------- 위 줄: 편집 중 ---------- */
    var TOOLS = [['item', 'armchair', '가구'], ['paint', 'paint-brush', '바닥 칠하기'], ['erase', 'eraser', '바닥 지우기'], ['step', 'stairs', '단차'],
      ['wall', 'wall', '벽 그리기'], ['wallerase', 'selection-slash', '벽 지우기']];
    var toolsEl = h('div', { class: 're-tools', role: 'radiogroup', 'aria-label': '편집 도구' });
    var lvEl = h('div', { class: 're-lv', role: 'radiogroup', 'aria-label': '편집할 층' });
    var mats = h('div', { class: 're-mats', role: 'radiogroup', 'aria-label': '재질' });
    var top = h('div', { class: 're-top', role: 'toolbar', 'aria-label': '메인 화면 편집' }, [
      h('div', { class: 're-row' }, [
        h('span', { class: 'lbl re-tag', text: 'EDIT' }),
        h('button', { type: 'button', class: 'ghost', title: '가구 추가', onclick: function () { setTool('item'); palette(); } }, [icon('plus'), h('span', { text: '가구' })]),
        h('button', { type: 'button', class: 'ghost', title: '방 설정 (크기·층·색·시간대)', onclick: function () { roomSettings(); } }, [icon('house-line'), h('span', { text: '방' })]),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'pt re-save', onclick: function () { save(); } }, [icon('floppy-disk'), '저장']),
        btn('x', '편집 끝내기 (Esc)', function () { toggle(); })
      ]),
      h('div', { class: 're-row' }, [toolsEl, lvEl]),
      mats
    ]);
    var hint = h('p', { class: 're-hint', role: 'status' });
    var ibar = h('div', { class: 're-ibar', role: 'toolbar', 'aria-label': '고른 가구' }, [
      btn('arrow-counter-clockwise', '왼쪽으로 돌리기 (Shift+R)', function () { turn(-1); }),
      btn('arrow-clockwise', '오른쪽으로 돌리기 (R)', function () { turn(1); }),
      btn('sliders-horizontal', '설정', function () { settings(); }),
      btn('trash', '삭제 (Delete)', function () { remove(); }, 'ghost re-del')
    ]);
    ibar.hidden = true;
    // 단추 줄을 누를 때 방이 따라 움직이지 않게
    [top, ibar].forEach(function (el) { el.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); });
    function say(t) { hint.textContent = t || ''; hint.hidden = !t; }
    function toolHint() {
      say(tool === 'item' ? IDLE : tool === 'paint' ? '칸을 누르거나 끌어서 바닥을 칠해요' : tool === 'erase' ? '칸을 누르거나 끌어서 바닥을 지워요'
        : tool === 'step' ? '칸을 눌러 단차를 정해요' : tool === 'wall' ? '칸의 모서리를 따라 끌면 벽이 이어져요' : '벽을 누르거나 모서리를 따라 끌어서 지워요');
    }

    function setTool(t) {
      if (tool === t) return;
      tool = t; mode = null; placing = null; sel = -1; closePanel(); closeCtx();
      sec.classList.toggle('re-painting', t !== 'item');
      tools(); toolHint(); draw();
    }
    function tools() {
      toolsEl.innerHTML = '';
      TOOLS.forEach(function (t) {
        toolsEl.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': tool === t[0] ? 'true' : 'false', class: 'sq' + (tool === t[0] ? ' on' : ''),
          title: t[2], onclick: function () { setTool(t[0]); } }, [icon(t[1]), h('span', { class: 'sr', text: t[2] })]));
      });
      lvEl.innerHTML = '';
      lvEl.hidden = R.floors < 2;
      for (var L = 0; L < R.floors; L++) (function (L) {
        lvEl.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': curL === L ? 'true' : 'false', class: curL === L ? 'on' : '', title: (L + 1) + '층 편집 (위층은 숨김)',
          onclick: function () { curL = L; sel = -1; room.showTo = L; tools(); draw(); } }, [h('span', { text: (L + 1) + 'F' })]));
      })(L);
      matStrip();
    }
    // 재질 띠: 칠하기·벽 그리기·단차일 때만
    function matStrip() {
      mats.innerHTML = '';
      var tok = room.opt.tokens ? room.opt.tokens() : {};
      function chip(key, v, name, sw, img) {
        mats.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': brush[key] === v ? 'true' : 'false', class: 're-mat' + (brush[key] === v ? ' on' : ''), title: name,
          onclick: function () { brush[key] = v; matStrip(); } },
          [sw ? h('span', { class: 're-sw', style: 'background:' + sw }) : null, img ? h('img', { src: encodeURI(img), alt: '', class: 're-sw' }) : null, h('span', { text: name })]));
      }
      var pk = (info ? info.packs : data.packs) || {};
      if (tool === 'paint') {
        Object.keys(OR.FLOORS).forEach(function (v) { chip('m', v, OR.FLOORS[v], OR.swatch('f_' + v, R.palette, tok)); });
        (pk.mats || []).forEach(function (m) { chip('m', 'pk:' + m.id, m.name, null, m.src || m.l); });
      } else if (tool === 'wall') {
        Object.keys(OR.WALLS).forEach(function (v) { chip('wall', v, OR.WALLS[v], OR.swatch('w' + v, R.palette, tok)); });
        (pk.walls || []).forEach(function (m) { chip('wall', 'pk:' + m.id, m.name, null, m.src || m.l); });
      } else if (tool === 'step') {
        [['0', '평평하게'], ['1', '낮은 단차'], ['2', '높은 단차']].forEach(function (o) { chip('step', o[0], o[1]); });
      }
      mats.hidden = !mats.firstChild;
    }

    function toggle() {
      if (on && dirty && !confirm('저장하지 않은 바뀐 점이 있어요. 버리고 끝낼까요?')) return;
      on = !on;
      sec.classList.toggle('room-editing', on);
      if (on) {
        stage.appendChild(top); stage.appendChild(hint); stage.appendChild(ibar);
        tools(); toolHint();
        load().then(function () { if (on) matStrip(); });
      } else {
        if (dirty) {
          // 바뀐 것 버리기: 가구 목록은 같은 배열을 그대로 (room.js 가 붙잡고 있음)
          var o = JSON.parse(orig), its = R.items;
          Object.keys(R).forEach(function (k) { delete R[k]; });
          Object.keys(o).forEach(function (k) { R[k] = o[k]; });
          its.length = 0; o.items.forEach(function (x) { its.push(x); }); R.items = its;
          dirty = false; top.classList.remove('dirty');
        }
        sel = -1; mode = null; placing = null; tool = 'item'; curL = 0; closePanel(); closeCtx();
        sec.classList.remove('re-painting');
        top.remove(); hint.remove(); ibar.remove();
        rebuild(true);
      }
    }
    sec._re = { toggle: toggle };

    // 전체 팩 가구·재질·연결할 곳·방 설정 선택지 (처음 한 번)
    function load() {
      if (info) return Promise.resolve(info);
      var fd = new FormData(); fd.append('csrf', sec.dataset.csrf); fd.append('do', 'room_data');
      return fetch(sec.dataset.edit, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (!j.ok) throw j.msg; info = j; OR.registerPacks(j.packs); return info; })
        .catch(function (m) { toast(String(m || '편집 자료를 불러오지 못했어요.'), false); });
    }
    function mark() { dirty = true; top.classList.add('dirty'); }
    function changed() { mark(); draw(); }

    /* ---------- 고른 가구 위 단추 줄 ---------- */
    function bar() {
      var it = items[sel], m = it && model(it.m);
      ibar.hidden = !on || !it || !m || !!mode || !!(drag && drag.moved);
      if (ibar.hidden) return;
      var fp = OR.footprint(it, m, R), p = room.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      var cr = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      var x = cr.left - sr.left + p[0] * cr.width / room.W, y = cr.top - sr.top + p[1] * cr.height / room.H;
      ibar.style.left = clamp(x, 80, sr.width - 80) + 'px';
      ibar.style.top = clamp(y - 10, top.getBoundingClientRect().bottom - sr.top + 44, sr.height - 20) + 'px';
    }
    // 확대·이동하면 따라감
    new MutationObserver(function () { if (on) bar(); }).observe(cv, { attributes: true, attributeFilter: ['style'] });

    /* ---------- 돌리기 (관리자 편집기와 같은 규칙) ---------- */
    function turn(dir) {
      var it = items[sel]; if (!it) return;
      var m = model(it.m);
      if (m.wall) it.wall = it.wall === 'l' ? 'r' : 'l';
      else if (m.pack && m.pack.rot) {
        var n = m.pack.vars.length;
        if (m.pack.mir) {
          var seq = n === 2 ? [[0, false], [1, true], [1, false], [0, true]] : [];
          if (!seq.length) for (var q = 0; q < n; q++) seq.push([q, false], [q, true]);
          var cur = 0; seq.forEach(function (s, i) { if (s[0] === (it.v || 0) && s[1] === !!it.flip) cur = i; });
          var nx = seq[((cur + dir) % seq.length + seq.length) % seq.length];
          it.v = nx[0]; it.flip = nx[1];
        } else {
          var D = m.pack.dirs || n, b = Math.floor((it.v || 0) / D) * D;
          it.v = b + ((((it.v || 0) - b + dir) % D + D) % D);
        }
        if (!it.v) delete it.v; if (!it.flip) delete it.flip;
      } else it.flip = !it.flip;
      changed();
    }
    function remove() {
      if (sel < 0) return;
      items.splice(sel, 1); sel = -1; closePanel(); changed();
      say('지웠어요. 저장해야 반영돼요');
    }

    /* ---------- 놓기 · 옮기기 ---------- */
    function free(it, m) { return !m.wall && (m.kind === 'small' || OR.levelOf(it, m) === 2); }
    function placeAt(it, e) {
      var m = model(it.m), p = room.toPx(e), k = room.k, L = it.f == null ? curL : it.f;
      if (m.wall) {
        var span = m.wall, topH = OR.wallTop(m), A = (p[0] - room.ox) / (2 * k), B = (p[1] - room.oy) / k, best = null, whv = R.wh || 32;
        OR.wallList(R, L).forEach(function (w) {
          if (w.m === 'f') return;
          var x = w.x, y = w.y, base = OR.wallGround(R, L, w);
          if (w.s === 'l') {
            var yy = x * T - A, zz = (x * T + yy - B) / 2;
            if (yy >= y * T && yy < y * T + T && zz >= base - 4 && zz <= base + whv + 4 && (!best || x + y > best.d)) best = { wall: 'l', p: x, along: yy, z: zz - base, d: x + y };
          } else {
            var xx = A + y * T, z2 = (xx + y * T - B) / 2;
            if (xx >= x * T && xx < x * T + T && z2 >= base - 4 && z2 <= base + whv + 4 && (!best || x + y > best.d)) best = { wall: 'r', p: y, along: xx, z: z2 - base, d: x + y };
          }
        });
        if (!best) return false;
        it.wall = best.wall; it.p = best.p; it.f = L;
        it.u = clamp(Math.round(best.along - span / 2), 0, Math.max(0, (best.wall === 'l' ? R.d : R.w) * T - span));
        it.v = m.pack && m.pack.door ? 0 : clamp(Math.round(best.z - topH / 2), 0, Math.max(whv - 2, whv - topH));
        delete it.x; delete it.y; delete it.lift;
        return true;
      }
      var fp = OR.footprint(it, m), fw = fp.w / T, fd = fp.d / T;
      it.f = L;
      if (free(it, m)) {
        var q = room.unproject(p[0], p[1], it._z != null ? it._z : OR.levelZ(R, L));
        it.x = clamp(Math.round((q.x / T - fw / 2) * 8) / 8, 0, Math.max(0, R.w - fw));
        it.y = clamp(Math.round((q.y / T - fd / 2) * 8) / 8, 0, Math.max(0, R.d - fd));
        return true;
      }
      var c = room.cellAt(e, L);
      if (c.x < -1 || c.y < -1 || c.x > R.w || c.y > R.d) return false;
      it.x = clamp(c.x - Math.floor((fw - 1) / 2), 0, Math.max(0, R.w - Math.ceil(fw)));
      it.y = clamp(c.y - Math.floor((fd - 1) / 2), 0, Math.max(0, R.d - Math.ceil(fd)));
      return true;
    }
    /** 가구 추가: 지금 층에서 가장 앞쪽(화면 아래쪽) 빈자리에 바로 놓음 → 그대로 끌어서 옮김. 자리가 없으면 false */
    function autoPlace(id) {
      var m = model(id); if (!m) return false;
      var it = { m: id, label: '', link: '', f: curL }, best = null;
      if (m.wall) {
        // 벽 가구: 벽이 이어진 곳 중 겹치지 않는 가장 앞쪽
        var span = m.wall, whv = R.wh || 32, walls = OR.wallList(R, curL).filter(function (w) { return w.m !== 'f'; });
        var has = function (s, p, c) { return walls.some(function (w) { return w.s === s && (s === 'l' ? w.x === p && w.y === c : w.y === p && w.x === c); }); };
        ['l', 'r'].forEach(function (s) {
          var len = (s === 'l' ? R.d : R.w) * T;
          for (var p = 0; p <= (s === 'l' ? R.w : R.d); p++) {
            var used = items.filter(function (o) { return o.wall === s && (o.p || 0) === p && (o.f || 0) === curL; }).map(function (o) { var om = model(o.m); return [o.u || 0, (o.u || 0) + (om ? om.wall : T)]; });
            for (var u = len - span; u >= 0; u -= 4) {
              var ok = true;
              for (var c = Math.floor(u / T); c <= Math.floor((u + span - 1) / T); c++) if (!has(s, p, c)) { ok = false; break; }
              if (!ok || used.some(function (r) { return u < r[1] && u + span > r[0]; })) continue;
              var sc = p + (u + span) / T;
              if (!best || sc > best.sc) best = { sc: sc, wall: s, p: p, u: u };
              break;
            }
          }
        });
        if (!best) return false;
        it.wall = best.wall; it.p = best.p; it.u = best.u;
        it.v = m.pack && m.pack.door ? 0 : Math.max(0, Math.round((whv - OR.wallTop(m)) / 2));
      } else {
        // 바닥 가구: 바닥이 있는 칸 중 같은 층(깔개끼리 / 가구끼리)과 겹치지 않는 가장 앞쪽
        it.lv = OR.levelOf(it, m);
        if (m.kind === 'hang') it.lift = OR.hangLift(R);
        var rug = it.lv === 0, sz = OR.dims(it, m), fw = Math.max(1, Math.ceil(sz[0] - 1e-6)), fd = Math.max(1, Math.ceil(sz[1] - 1e-6)), occ = {};
        items.forEach(function (o) {
          var om = model(o.m);
          if (!om || om.wall || (o.f || 0) !== curL || (OR.levelOf(o, om) === 0) !== rug) return;
          var s2 = OR.dims(o, om);
          for (var y = Math.floor(o.y || 0); y < Math.ceil((o.y || 0) + s2[1] - 1e-6); y++) for (var x = Math.floor(o.x || 0); x < Math.ceil((o.x || 0) + s2[0] - 1e-6); x++) occ[x + ',' + y] = 1;
        });
        for (var y0 = 0; y0 + fd <= R.d; y0++) for (var x0 = 0; x0 + fw <= R.w; x0++) {
          var free2 = true;
          for (var yy = y0; yy < y0 + fd && free2; yy++) for (var xx = x0; xx < x0 + fw; xx++) if (occ[xx + ',' + yy] || !OR.tileAt(R, xx, yy, curL)) { free2 = false; break; }
          if (!free2) continue;
          var sc2 = (x0 + fw) + (y0 + fd) - Math.abs((x0 + fw / 2) - (y0 + fd / 2)) * 0.01;   // 앞쪽일수록, 같으면 가운데
          if (!best || sc2 > best.sc) best = { sc: sc2, x: x0, y: y0 };
        }
        if (!best) return false;
        it.x = best.x; it.y = best.y;
      }
      items.push(it); sel = items.length - 1; closePanel(); changed();
      say('가장 앞쪽 빈자리에 놓았어요. 끌어서 옮기세요');
      return true;
    }
    function addItem(id) { setTool('item'); if (!autoPlace(id)) startPlace(id); }
    function startPlace(id) {
      setTool('item');
      placing = id; mode = 'place'; sel = -1; draw(); closePanel();
      var m = model(id);
      say('"' + (m ? m.name : '') + '": ' + (m && m.wall ? '걸 벽을' : '놓을 자리를') + ' 누르세요 (Esc 취소)');
    }
    function cancelMode() { mode = null; placing = null; toolHint(); bar(); }

    /* ---------- 바닥·벽 칠하기 (관리자 편집기와 같은 규칙) ---------- */
    function matCode(v, list) {
      if (String(v).indexOf('pk:') !== 0) return v;
      var c = OR.packCode(R, list, v.slice(3));
      if (!c) { toast('한 방에서 팩 재질은 26가지까지 쓸 수 있어요.', false); return null; }
      return c;
    }
    function floorPoint(e) { var c = room.cellAt(e, curL); return { x: c.x + c.fx, y: c.y + c.fy }; }
    // 벽 그리기: 한 붓 그리기처럼 칸의 꼭짓점을 따라 이어 그림 (다른 방향으로 한 칸 이상 끌면 꺾임)
    function wallStep(axis, sgn) {
      var v = stroke.v, nx = v.x + (axis === 'x' ? sgn : 0), ny = v.y + (axis === 'y' ? sgn : 0);
      if (nx < 0 || ny < 0 || nx > R.w || ny > R.d) return false;
      var wx = axis === 'x' ? Math.min(v.x, nx) : v.x, wy = axis === 'y' ? Math.min(v.y, ny) : v.y, side = axis === 'x' ? 'r' : 'l';
      var code = tool === 'wall' ? matCode(brush.wall, 'wmats') : null;
      if (tool === 'wall' && !code) return false;
      OR.setWall(R, curL, wx, wy, side, code);
      stroke.v = { x: nx, y: ny }; stroke.moved = true;
      return true;
    }
    function wallDrag(e) {
      var p = floorPoint(e), guard = 0;
      while (guard++ < 40) {
        var dx = p.x - stroke.v.x, dy = p.y - stroke.v.y, ax = stroke.axis;
        var along = ax === 'x' ? dx : ax === 'y' ? dy : 0, cross = ax === 'x' ? dy : ax === 'y' ? dx : 0;
        if (ax && Math.abs(along) >= 0.6 && Math.abs(along) >= Math.abs(cross) * 0.5) { if (!wallStep(ax, along > 0 ? 1 : -1)) break; continue; }
        var need = ax ? 1 : 0.6;
        if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= need && ax !== 'x') { stroke.axis = 'x'; continue; }
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= need && ax !== 'y') { stroke.axis = 'y'; continue; }
        break;
      }
    }
    function once(key) { if (stroke && stroke[key]) return false; if (stroke) stroke[key] = 1; return true; }
    function applyTile(e) {
      if (tool === 'wallerase') {
        var hit = room.wallAt(e);
        if (hit && hit.L === curL) {
          var w = OR.wallList(R, curL)[hit.i];
          if (w) { OR.setWall(R, curL, w.x, w.y, w.s, null); return; }
        }
      }
      var c = room.cellAt(e, curL);
      if (tool === 'wall' || tool === 'wallerase') {
        // 칸의 네 모서리 중 가장 가까운 곳. 앞쪽 모서리는 옆 칸의 뒤쪽 모서리
        var ed = [[c.fx, c.x, c.y, 'l'], [1 - c.fx, c.x + 1, c.y, 'l'], [c.fy, c.x, c.y, 'r'], [1 - c.fy, c.x, c.y + 1, 'r']]
          .filter(function (o) { return o[1] >= 0 && o[2] >= 0 && o[1] <= R.w && o[2] <= R.d && (o[3] === 'l' ? o[2] < R.d : o[1] < R.w); })
          .sort(function (a, b) { return a[0] - b[0]; })[0];
        if (!ed || ed[0] > 0.5) return;
        if (!once(ed[1] + ',' + ed[2] + ed[3])) return;
        var wc = tool === 'wall' ? matCode(brush.wall, 'wmats') : null;
        if (tool === 'wall' && !wc) return;
        OR.setWall(R, curL, ed[1], ed[2], ed[3], wc);
        return;
      }
      if (c.x < 0 || c.y < 0 || c.x >= R.w || c.y >= R.d) return;
      if (!once(c.x + ',' + c.y)) return;
      var t = OR.tileAt(R, c.x, c.y, curL);
      if (tool === 'paint') { var mc = matCode(brush.m, 'mats'); if (mc) OR.setTile(R, c.x, c.y, { m: mc, h: t ? t.h : 0 }, curL); }
      else if (tool === 'erase') OR.setTile(R, c.x, c.y, null, curL);
      else if (tool === 'step' && t) OR.setTile(R, c.x, c.y, { m: t.m, h: +brush.step }, curL);
    }

    /* ---------- 누르기 · 끌기 ----------
       칠하기 도구: 누르고 끄는 동안 방은 그대로 (가구 도구에서는 다시 끌어서 방 이동)
       가구 도구: 고른 가구를 누르고 끌면 옮겨짐, 그 밖을 끌면 방 이동 */
    function pt(e) { return { clientX: e.clientX, clientY: e.clientY }; }
    cv.addEventListener('pointerdown', function (e) {
      if (!on || (e.pointerType === 'mouse' && e.button !== 0)) return;
      closeCtx();
      if (tool !== 'item') {
        e.stopPropagation();
        if (tool === 'wall' || tool === 'wallerase') {
          var p0 = floorPoint(e);
          stroke = { wall: true, v: { x: clamp(Math.round(p0.x), 0, R.w), y: clamp(Math.round(p0.y), 0, R.d) }, axis: null, moved: false, e0: pt(e) };
        } else { stroke = {}; applyTile(e); rebuild(); }
        try { cv.setPointerCapture(e.pointerId); } catch (x) {}
        return;
      }
      if (mode || sel < 0 || room.hit(e) !== sel) return;
      e.stopPropagation();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    });
    cv.addEventListener('pointermove', function (e) {
      if (!on) return;
      if (stroke) {
        var ev = pt(e);
        if (stroke.wall) wallDrag(ev); else applyTile(ev);
        later(function () { rebuild(); });
        return;
      }
      if (drag && drag.id === e.pointerId) {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        if (!drag.moved) { drag.moved = true; cv.style.cursor = 'grabbing'; ibar.hidden = true; }
        var ev2 = pt(e);
        later(function () { if (drag && placeAt(items[sel], ev2)) { room.sel = sel; room.render(); } });
        return;
      }
      if (tool !== 'item' || mode) cv.style.cursor = 'crosshair';
      else cv.style.cursor = sel >= 0 && room.hit(e) === sel ? 'grab' : '';
    });
    function up(e) {
      if (stroke) {
        if (stroke.wall && !stroke.moved) { var e0 = stroke.e0; stroke = {}; applyTile(e0); }
        stroke = null; mark(); rebuild();
        return;
      }
      if (drag && drag.id === e.pointerId) {
        var moved = drag.moved;
        drag = null; cv.style.cursor = '';
        if (moved) { justDragged = true; setTimeout(function () { justDragged = false; }, 0); changed(); say('옮겼어요. 저장해야 반영돼요'); }
      }
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    // 짧게 누르기: 가구 고르기 / 빈 곳은 고르기 풀기 / 놓기
    cv.addEventListener('click', function (e) {
      if (!on || justDragged || V.dragged() || tool !== 'item') return;
      if (mode === 'place') {
        var m = model(placing), it = { m: placing, label: '', link: '' };
        if (!m.wall) it.lv = OR.levelOf(it, m);
        if (m.kind === 'hang') it.lift = OR.hangLift(R);
        if (!placeAt(it, e)) { say('그 자리에는 놓을 수 없어요. 다른 곳을 누르세요'); return; }
        items.push(it); sel = items.length - 1; mode = null; placing = null; changed();
        say('놓았어요. 설정에서 연결할 메뉴를 고르세요');
        return;
      }
      sel = room.hit(e);
      draw();
      if (panel && panel._kind === 'set') { if (sel >= 0) settings(); else closePanel(); }
    });

    /* ---------- 우클릭 목록 (편집 중) ---------- */
    function closeCtx() { if (ctx) { ctx.remove(); ctx = null; } }
    cv.addEventListener('contextmenu', function (e) {
      if (!on || tool !== 'item') return;
      var i = room.hit(e);
      if (i < 0) return;
      e.preventDefault();
      sel = i; draw(); closeCtx();
      var sr = stage.getBoundingClientRect(), act = function (fn) { return function () { closeCtx(); fn(); }; };
      ctx = h('div', { class: 're-ctx', role: 'menu' }, [
        h('span', { class: 'lbl', text: items[i].label || model(items[i].m).name }),
        h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(1); }) }, [icon('arrow-clockwise'), '오른쪽으로 돌리기', h('kbd', { text: 'R' })]),
        h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(-1); }) }, [icon('arrow-counter-clockwise'), '왼쪽으로 돌리기', h('kbd', { text: '⇧R' })]),
        h('button', { type: 'button', role: 'menuitem', onclick: act(settings) }, [icon('sliders-horizontal'), '설정']),
        h('button', { type: 'button', role: 'menuitem', class: 'danger', onclick: act(remove) }, [icon('trash'), '삭제', h('kbd', { text: 'Del' })])
      ]);
      ctx.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      ctx.style.left = clamp(e.clientX - sr.left, 8, sr.width - 190) + 'px';
      ctx.style.top = clamp(e.clientY - sr.top, 8, sr.height - 180) + 'px';
      stage.appendChild(ctx);
    });
    document.addEventListener('pointerdown', function (e) { if (ctx && !ctx.contains(e.target)) closeCtx(); });

    document.addEventListener('keydown', function (e) {
      if (!on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (ctx) closeCtx(); else if (mode) cancelMode(); else if (panel) closePanel(); else if (sel >= 0) { sel = -1; draw(); } else if (tool !== 'item') setTool('item');
        return;
      }
      if (sel < 0) return;
      if (e.key === 'r' || e.key === 'R') { turn(e.shiftKey ? -1 : 1); e.preventDefault(); }
      if (e.key === 'Delete' || e.key === 'Backspace') { remove(); e.preventDefault(); return; }
      // 화살표: 한 칸씩 (작은 소품·가구 위는 1/8 칸, 벽 가구는 벽을 따라)
      var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      var it = items[sel], m = model(it.m);
      if (m.wall) it.u = clamp((it.u || 0) + (dir[0] + dir[1]) * 4, 0, Math.max(0, (it.wall === 'l' ? R.d : R.w) * T - m.wall));
      else {
        var st = free(it, m) ? 1 / 8 : 1, fp = OR.footprint(it, m);
        it.x = clamp((it.x || 0) + dir[0] * st, 0, Math.max(0, R.w - fp.w / T));
        it.y = clamp((it.y || 0) + dir[1] * st, 0, Math.max(0, R.d - fp.d / T));
      }
      changed();
    });

    /* ---------- 옆 창 (PC: 고른 가구 반대쪽 옆 / 모바일: 화면을 채움) ---------- */
    function openPanel(kind, title, body) {
      closePanel();
      var it = items[sel], side = 'right';
      if (it) {
        var cr = cv.getBoundingClientRect(), m = model(it.m), fp = OR.footprint(it, m, R), p = room.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z);
        if (cr.left + p[0] * cr.width / room.W > window.innerWidth / 2) side = 'left';
      }
      panel = h('aside', { class: 're-panel re-' + side, role: 'dialog', 'aria-label': title }, [
        h('div', { class: 're-ph' }, [h('b', { text: title }), h('span', { class: 'grow' }), btn('x', '닫기 (Esc)', closePanel)]),
        h('div', { class: 're-pb' }, body)
      ]);
      panel._kind = kind;
      document.body.appendChild(panel);
      document.body.classList.add('re-sheet');
    }
    function closePanel() { if (panel) { panel.remove(); panel = null; document.body.classList.remove('re-sheet'); } }
    function field(label, input) { return h('label', { class: 'field' }, [h('span', { text: label }), input]); }

    /* ---------- 방 설정 (관리자 > 메인 화면과 같은 항목) ---------- */
    function reshape() {
      // 칸 수가 바뀌면 층마다 타일 줄을 늘리고 줄임 (1층의 늘어난 칸은 기본 바닥)
      R.levels.forEach(function (lv, L) {
        var rows = [];
        for (var y = 0; y < R.d; y++) {
          var src = lv.tiles[y] || '', row = '';
          for (var x = 0; x < R.w; x++) { var s = src.substr(x * 2, 2); row += s.length === 2 ? s : L === 0 ? 'p0' : '..'; }
          rows.push(row);
        }
        lv.tiles = rows;
        lv.walls = lv.walls.filter(function (w) { var p = w.split(','); return +p[0] <= R.w && +p[1] <= R.d; });
      });
      items.forEach(function (it) { if (!it.wall) { it.x = clamp(it.x, 0, R.w - 1); it.y = clamp(it.y, 0, R.d - 1); } });
      mark(); rebuild(true);
    }
    function roomSettings() {
      load().then(function () {
        sel = -1; draw();
        var body = [], opts = (info && info.opts) || {};
        var size = h('div', { class: 'cluster' });
        ['w', 'd'].forEach(function (k) {
          var inp = h('input', { type: 'number', min: 1, max: 16, value: R[k], 'aria-label': k === 'w' ? '가로 칸' : '세로 칸', class: 're-num' });
          inp.addEventListener('change', function () { R[k] = clamp(parseInt(inp.value, 10) || 7, 1, 16); inp.value = R[k]; reshape(); });
          size.appendChild(h('label', { class: 'cluster' }, [h('span', { class: 'lbl', text: k === 'w' ? '가로' : '세로' }), inp]));
        });
        body.push(field('크기 (칸, 1~16)', size));
        var fl = h('select', { 'aria-label': '최대 층수' });
        [1, 2, 3].forEach(function (n) { fl.appendChild(h('option', { value: n, text: n + '층까지', selected: R.floors === n })); });
        fl.addEventListener('change', function () {
          var n = +fl.value;
          if (n < R.floors && items.some(function (it) { return (it.f || 0) >= n; }) && !confirm((n + 1) + '층 위의 가구와 바닥이 지워집니다. 계속할까요?')) { fl.value = R.floors; return; }
          R.floors = n; OR.norm(R);
          R.levels = R.levels.slice(0, n);
          for (var i = items.length - 1; i >= 0; i--) if ((items[i].f || 0) >= n) items.splice(i, 1);
          if (curL >= n) curL = n - 1;
          tools(); mark(); rebuild(true);
        });
        body.push(field('층 수', fl));
        var wh = h('input', { type: 'range', min: 16, max: 64, step: 4, value: R.wh || 32 }), who = h('output', { class: 'lbl', text: String(R.wh || 32) });
        wh.addEventListener('input', function () { R.wh = +wh.value; who.textContent = wh.value; mark(); rebuild(true); });
        body.push(field('벽 높이 = 층 높이', h('span', { class: 'cluster' }, [wh, who])));
        Object.keys(opts).forEach(function (k) {
          var s = h('select', { 'aria-label': opts[k].label });
          Object.keys(opts[k].opt).forEach(function (v) { s.appendChild(h('option', { value: v, text: opts[k].opt[v], selected: String(R[k]) === v })); });
          s.addEventListener('change', function () {
            R[k] = (k === 'base' || k === 'cell') ? parseInt(s.value, 10) : s.value;
            var fixed = R.cell < R.base;
            if (fixed) { if (k === 'cell') toast('화면 칸은 원본 칸보다 작을 수 없어요. (축소하면 픽셀이 깨짐)', false); R.cell = R.base; }
            mark(); rebuild(k === 'base' || k === 'cell');
            if (k === 'palette') matStrip();
            if (fixed || k === 'base' || k === 'cell') roomSettings();   // 고친 값·배율 안내를 다시 보여 줌
          });
          body.push(field(opts[k].label, s));
        });
        body.push(h('p', { class: 'lbl', text: '원본 ' + R.base + ' → 화면 ' + R.cell + ' = ' + Math.round(R.cell / R.base) + '배 (pixelated)' }));
        openPanel('room', '방 설정', body);
      });
    }

    /* ---------- 가구 설정 ---------- */
    function settings() {
      var it = items[sel]; if (!it) return;
      load().then(function () {
        var m = model(it.m), links = (info && info.links) || [], body = [];
        var lab = h('input', { value: it.label || '', maxlength: 30, placeholder: m.name });
        lab.addEventListener('input', function () { it.label = lab.value; mark(); });
        body.push(field('이름 (마우스를 올리면 보임)', lab));
        var sl = h('select');
        var known = links.some(function (l) { return l.url === (it.link || ''); });
        links.forEach(function (l) { sl.appendChild(h('option', { value: l.url, text: l.label, selected: l.url === (it.link || '') })); });
        sl.appendChild(h('option', { value: '__custom', text: '직접 입력…', selected: !known }));
        var custom = h('input', { value: known ? '' : it.link || '', placeholder: './?r=board&b=… 또는 https://', hidden: known });
        sl.addEventListener('change', function () {
          if (sl.value === '__custom') { custom.hidden = false; custom.focus(); return; }
          // 이름이 비어 있거나 전에 고른 메뉴 이름 그대로면 → 새 메뉴 이름 (Cat 99 → 캐릭터)
          var nm = function (l) { return l.name || l.label; };
          var prev = links.filter(function (l) { return l.url === (it.link || ''); })[0], now = links.filter(function (l) { return l.url === sl.value; })[0];
          if (now && now.url && (!it.label || (prev && it.label === nm(prev)))) { it.label = nm(now); lab.value = it.label; }
          custom.hidden = true; it.link = sl.value; changed();
        });
        custom.addEventListener('input', function () { it.link = custom.value.trim(); mark(); });
        body.push(field('누르면 열 곳 (메뉴)', sl), custom);
        var mu = h('input', { type: 'checkbox', checked: OR.isMusic(it, m) });
        mu.addEventListener('change', function () { it.music = mu.checked; changed(); });
        body.push(h('label', { class: 'check' }, [mu, ' 음악과 연결 (누르면 재생·정지)']));
        if (m.wall) {
          var vv = h('input', { type: 'range', min: 0, max: R.wh || 32, value: it.v || 0 });
          vv.addEventListener('input', function () { it.v = +vv.value; changed(); });
          body.push(field('벽에서 높이', vv));
        } else {
          var seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '층' });
          [[0, '바닥에 깔기'], [1, '바닥에 놓기'], [2, '가구 위']].forEach(function (o) {
            var r = h('input', { type: 'radio', name: 're-lv', value: o[0], checked: OR.levelOf(it, m) === o[0] });
            r.addEventListener('change', function () { it.lv = o[0]; changed(); });
            seg.appendChild(h('label', {}, [r, h('span', { text: o[1] })]));
          });
          body.push(field('층', seg));
          var lift = h('input', { type: 'range', min: 0, max: m.kind === 'hang' ? 40 : 16, value: it.lift || 0 });
          lift.addEventListener('input', function () { it.lift = +lift.value; changed(); });
          body.push(field(m.kind === 'hang' ? '벽에 건 높이' : '미세 높이', lift));
        }
        var layer = h('input', { type: 'range', min: -5, max: 5, value: it.layer || 0 });
        layer.addEventListener('input', function () { it.layer = +layer.value; changed(); });
        body.push(field('겹침 순서 (뒤로 / 앞으로)', layer));
        var key = m.wall ? 'k' : 'v';
        var looks = !m.pack || m.pack.vars.length < 2 ? 0 : m.pack.rot ? (m.pack.dirs ? m.pack.vars.length / m.pack.dirs : 0) : m.pack.vars.length;
        if (looks > 1) {
          var D = m.pack.rot ? m.pack.dirs : 1, vs = h('div', { class: 'cluster' });
          for (var li = 0; li < looks; li++) (function (i) {
            vs.appendChild(h('button', { type: 'button', class: 'sq ' + (Math.floor((it[key] || 0) / D) === i ? 'pt' : 'ghost'), title: '모양 ' + (i + 1),
              onclick: function () { it[key] = i * D + ((it[key] || 0) % D); if (!it[key]) delete it[key]; changed(); settings(); } }, [h('span', { text: String(i + 1) })]));
          })(li);
          body.push(field('모양', vs));
        }
        if (m.tint) {
          var tint = h('input', { type: 'color', value: (it.tint || '#E0866A').slice(0, 7) });
          tint.addEventListener('input', function () { it.tint = tint.value.toUpperCase(); changed(); });
          var clr = h('button', { type: 'button', class: 'ghost', onclick: function () { delete it.tint; changed(); } }, ['기본 색']);
          body.push(field('색 바꾸기', h('span', { class: 'cluster' }, [tint, clr])));
        }
        body.push(h('div', { class: 'cluster re-pf' }, [
          h('button', { type: 'button', class: 'ghost', onclick: function () {
            var c = JSON.parse(JSON.stringify(it));
            if (m.wall) c.u = (c.u || 0) + 4; else c.x = clamp((c.x || 0) + 1, 0, R.w - 1);
            items.push(c); sel = items.length - 1; changed(); settings();
          } }, [icon('copy'), '복제']),
          h('button', { type: 'button', class: 'ghost danger', onclick: remove }, [icon('trash'), '삭제'])
        ]));
        openPanel('set', it.label || m.name, body);
      });
    }

    /* ---------- 가구 추가 목록 ---------- */
    function thumb(e) {
      var c = h('canvas', { width: 1, height: 1, class: 're-thumb' }), look = e.vars[0].f[0];
      Promise.all(look.map(OR.loadImg)).then(function (ims) {
        var w = 0, hh = 0, parts = look.map(function (s, i) {
          var im = ims[i]; if (!im) return null;
          var mm = /#(\d+)@(\d+)$/.exec(s), sw = mm ? +mm[2] : im.width, sh = mm ? Math.min(+mm[2], im.height) : im.height, cols = Math.max(1, Math.floor(im.width / sw));
          w = Math.max(w, sw); hh = Math.max(hh, sh);
          return { im: im, sx: mm ? (+mm[1] % cols) * sw : 0, sy: mm ? Math.floor(+mm[1] / cols) * sw : 0, sw: sw, sh: sh };
        }).filter(Boolean);
        c.width = w || 1; c.height = hh || 1;
        var g = c.getContext('2d');
        parts.forEach(function (p) { g.drawImage(p.im, p.sx, p.sy, p.sw, p.sh, 0, 0, p.sw, p.sh); });
      });
      return c;
    }
    var openCat = null, query = '';
    function palette() {
      load().then(function (d) {
        if (!d) return;
        var cats = (window.ROOM_CATS || []).concat(d.packs.cats || []), all = d.packs.items || [];
        var list = h('div', { class: 're-items' }), tabs = h('div', { class: 're-cats', role: 'tablist' });
        var q = h('input', { type: 'search', placeholder: '가구 찾기 (이름)', value: query, 'aria-label': '가구 찾기' });
        function fill() {
          list.innerHTML = '';
          var ids = all.filter(function (e) { return query ? e.name.toLowerCase().indexOf(query) >= 0 : e.cat === openCat; }).slice(0, 160);
          ids.forEach(function (e) {
            list.appendChild(h('button', { type: 'button', class: 're-item no-fill', title: e.name, onclick: function () { addItem(e.id); } },
              [h('span', { class: 're-img' }, [thumb(e)]), h('span', { class: 're-n', text: e.name })]));
          });
          if (!ids.length) list.appendChild(h('p', { class: 'sub small', text: '없어요.' }));
        }
        cats.forEach(function (c) {
          if (!all.some(function (e) { return e.cat === c.id; })) return;
          if (!openCat) openCat = c.id;
          tabs.appendChild(h('button', { type: 'button', role: 'tab', class: openCat === c.id ? 'on' : '', onclick: function () {
            openCat = c.id; query = ''; q.value = '';
            tabs.querySelectorAll('button').forEach(function (b) { b.classList.remove('on'); }); this.classList.add('on'); fill();
          } }, [icon(c.icon || 'package'), h('span', { text: c.name })]));
        });
        q.addEventListener('input', function () { query = q.value.trim().toLowerCase(); fill(); });
        fill();
        sel = -1; draw();
        openPanel('add', '가구 추가', [q, tabs, list]);
      });
    }

    /* ---------- 저장 ---------- */
    function save() {
      var b = top.querySelector('.re-save'); b.disabled = true;
      var fd = new FormData(); fd.append('csrf', sec.dataset.csrf); fd.append('do', 'room_save'); fd.append('room_json', JSON.stringify(R));
      fetch(sec.dataset.edit, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          b.disabled = false;
          if (!j.ok) throw j.msg;
          dirty = false; orig = JSON.stringify(R); top.classList.remove('dirty');
          toast(j.msg || '저장했어요.', true);
        })
        .catch(function (m) { b.disabled = false; toast(String(m || '저장하지 못했어요.'), false); });
    }
    window.addEventListener('beforeunload', function (e) { if (on && dirty) { e.preventDefault(); e.returnValue = ''; } });

    toggle();
  };
})();
