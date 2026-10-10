/* 메인 화면에서 원룸 바로 편집 (관리자에게만 실림, room.js 의 연필 단추로 켬)
   모바일을 생각해 '끌기' 대신 '고르기 → 옮기기':
   - 가구를 누르면 고름 → 위에 작은 단추 줄 (↺ ↻ · 옮기기 · 설정 · 삭제)
   - 옮기기: 단추를 누른 뒤 옮길 칸(벽 가구는 벽)을 누름
   - 가구 추가: 목록에서 고른 뒤 놓을 칸을 누름
   - 설정 창: PC 는 고른 가구 반대쪽 옆에, 모바일은 화면을 채움
   - 우클릭(편집 중): 돌리기 · 옮기기 · 설정 · 삭제
   저장은 방만 (관리자 > 메인 화면의 do=room_save). 바닥·벽 칠하기 같은 큰 편집은 관리자 > 메인 화면에서 */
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
    var orig = JSON.stringify(R);

    function model(id) { return OR.modelOf(id, info ? info.assets : data.assets); }
    function draw() { room.sel = sel; room.render(); bar(); }

    /* ---------- 위 줄: 편집 중 ---------- */
    var top = h('div', { class: 're-top', role: 'toolbar', 'aria-label': '메인 화면 편집' }, [
      h('span', { class: 'lbl re-tag', text: 'EDIT' }),
      h('button', { type: 'button', class: 'ghost', onclick: function () { palette(); } }, [icon('plus'), '가구 추가']),
      h('span', { class: 'grow' }),
      h('a', { class: 'btn ghost sq', href: sec.dataset.edit, title: '바닥·벽까지 자세히 (관리자 > 메인 화면)' }, [icon('paint-roller'), h('span', { class: 'sr', text: '자세한 편집' })]),
      h('button', { type: 'button', class: 'pt re-save', onclick: save }, [icon('floppy-disk'), '저장']),
      btn('x', '편집 끝내기 (Esc)', function () { toggle(); })
    ]);
    var hint = h('p', { class: 're-hint', role: 'status' });
    var ibar = h('div', { class: 're-ibar', role: 'toolbar', 'aria-label': '고른 가구' }, [
      btn('arrow-counter-clockwise', '왼쪽으로 돌리기 (Shift+R)', function () { turn(-1); }),
      btn('arrow-clockwise', '오른쪽으로 돌리기 (R)', function () { turn(1); }),
      btn('arrows-out-cardinal', '옮기기 (누른 뒤 옮길 곳을 누름)', function () { startMove(); }),
      btn('sliders-horizontal', '설정', function () { settings(); }),
      btn('trash', '삭제 (Delete)', function () { remove(); }, 'ghost re-del')
    ]);
    ibar.hidden = true;
    function say(t) { hint.textContent = t || ''; hint.hidden = !t; }

    function toggle() {
      if (on && dirty && !confirm('저장하지 않은 바뀐 점이 있어요. 버리고 끝낼까요?')) return;
      on = !on;
      sec.classList.toggle('room-editing', on);
      if (on) {
        stage.appendChild(top); stage.appendChild(hint); stage.appendChild(ibar);
        say('가구를 누르면 고르고, 옮기기·돌리기·설정을 할 수 있어요');
        load();
      } else {
        if (dirty) { R.items.length = 0; JSON.parse(orig).items.forEach(function (x) { R.items.push(x); }); dirty = false; }
        sel = -1; mode = null; placing = null; closePanel(); closeCtx();
        top.remove(); hint.remove(); ibar.remove();
        draw();
      }
    }
    sec._re = { toggle: toggle };

    // 전체 팩 가구·연결할 곳 (처음 한 번)
    function load() {
      if (info) return Promise.resolve(info);
      var fd = new FormData(); fd.append('csrf', sec.dataset.csrf); fd.append('do', 'room_data');
      return fetch(sec.dataset.edit, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (!j.ok) throw j.msg; info = j; OR.registerPacks(j.packs); return info; })
        .catch(function (m) { toast(String(m || '편집 자료를 불러오지 못했어요.'), false); });
    }
    function changed() { dirty = true; top.classList.add('dirty'); draw(); }

    /* ---------- 고른 가구 위 단추 줄 ---------- */
    function bar() {
      var it = items[sel], m = it && model(it.m);
      ibar.hidden = !on || !it || !m || !!mode;
      if (ibar.hidden) return;
      var fp = OR.footprint(it, m, R), p = room.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
      var cr = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      var x = cr.left - sr.left + p[0] * cr.width / room.W, y = cr.top - sr.top + p[1] * cr.height / room.H;
      ibar.style.left = clamp(x, 90, sr.width - 90) + 'px';
      ibar.style.top = clamp(y - 10, 60, sr.height - 20) + 'px';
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
      var m = model(it.m), p = room.toPx(e), k = room.k, L = it.f || 0;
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
    function startMove() {
      if (sel < 0) return;
      mode = 'move'; bar(); closePanel();
      say(model(items[sel].m).wall ? '옮길 벽을 누르세요 (Esc 취소)' : '옮길 자리를 누르세요 (Esc 취소)');
    }
    function startPlace(id) {
      placing = id; mode = 'place'; sel = -1; draw(); closePanel();
      var m = model(id);
      say('"' + (m ? m.name : '') + '" — ' + (m && m.wall ? '걸 벽을' : '놓을 자리를') + ' 누르세요 (Esc 취소)');
    }
    function cancelMode() { mode = null; placing = null; say('가구를 누르면 고르고, 옮기기·돌리기·설정을 할 수 있어요'); bar(); }

    cv.addEventListener('click', function (e) {
      if (!on || V.dragged()) return;
      if (mode === 'move') {
        if (placeAt(items[sel], e)) { mode = null; changed(); say('옮겼어요. 저장해야 반영돼요'); } else say('그 자리에는 놓을 수 없어요. 다른 곳을 누르세요');
        return;
      }
      if (mode === 'place') {
        var m = model(placing), it = { m: placing, label: '', link: '' };
        if (!m.wall) it.lv = OR.levelOf(it, m);
        if (m.kind === 'hang') it.lift = OR.hangLift(R);
        if (!placeAt(it, e)) { say('그 자리에는 놓을 수 없어요. 다른 곳을 누르세요'); return; }
        items.push(it); sel = items.length - 1; mode = null; placing = null; changed();
        say('놓았어요. 설정에서 연결할 메뉴를 고르세요');
        return;
      }
      var i = room.hit(e);
      sel = i === sel ? -1 : i;
      draw();
      if (panel && panel._kind === 'set') { if (sel >= 0) settings(); else closePanel(); }
    });

    /* ---------- 우클릭 목록 (편집 중) ---------- */
    function closeCtx() { if (ctx) { ctx.remove(); ctx = null; } }
    cv.addEventListener('contextmenu', function (e) {
      if (!on) return;
      var i = room.hit(e);
      if (i < 0) return;
      e.preventDefault();
      sel = i; draw(); closeCtx();
      var sr = stage.getBoundingClientRect(), act = function (fn) { return function () { closeCtx(); fn(); }; };
      ctx = h('div', { class: 're-ctx', role: 'menu' }, [
        h('span', { class: 'lbl', text: items[i].label || model(items[i].m).name }),
        h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(1); }) }, [icon('arrow-clockwise'), '오른쪽으로 돌리기', h('kbd', { text: 'R' })]),
        h('button', { type: 'button', role: 'menuitem', onclick: act(function () { turn(-1); }) }, [icon('arrow-counter-clockwise'), '왼쪽으로 돌리기', h('kbd', { text: '⇧R' })]),
        h('button', { type: 'button', role: 'menuitem', onclick: act(startMove) }, [icon('arrows-out-cardinal'), '옮기기']),
        h('button', { type: 'button', role: 'menuitem', onclick: act(settings) }, [icon('sliders-horizontal'), '설정']),
        h('button', { type: 'button', role: 'menuitem', class: 'danger', onclick: act(remove) }, [icon('trash'), '삭제', h('kbd', { text: 'Del' })])
      ]);
      ctx.style.left = clamp(e.clientX - sr.left, 8, sr.width - 190) + 'px';
      ctx.style.top = clamp(e.clientY - sr.top, 8, sr.height - 220) + 'px';
      stage.appendChild(ctx);
    });
    document.addEventListener('pointerdown', function (e) { if (ctx && !ctx.contains(e.target)) closeCtx(); });

    document.addEventListener('keydown', function (e) {
      if (!on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { if (ctx) closeCtx(); else if (mode) cancelMode(); else if (panel) closePanel(); else if (sel >= 0) { sel = -1; draw(); } return; }
      if (sel < 0) return;
      if (e.key === 'r' || e.key === 'R') { turn(e.shiftKey ? -1 : 1); e.preventDefault(); }
      if (e.key === 'Delete' || e.key === 'Backspace') { remove(); e.preventDefault(); }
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

    function settings() {
      var it = items[sel]; if (!it) return;
      load().then(function () {
        var m = model(it.m), links = (info && info.links) || [], body = [];
        var lab = h('input', { value: it.label || '', maxlength: 30, placeholder: m.name });
        lab.addEventListener('input', function () { it.label = lab.value; dirty = true; top.classList.add('dirty'); });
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
        custom.addEventListener('input', function () { it.link = custom.value.trim(); dirty = true; });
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
          h('button', { type: 'button', class: 'ghost', onclick: startMove }, [icon('arrows-out-cardinal'), '옮기기']),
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
            list.appendChild(h('button', { type: 'button', class: 're-item', title: e.name, onclick: function () { startPlace(e.id); } },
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
