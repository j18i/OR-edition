/* 그리드 블록 편집 칸 — 관리자 > 메인 화면 편집기와 메인 화면 바로 편집(홈 앱)이 같이 씀.
   GridFields.build(type, opt, env, onChange) → 칸 요소 배열
     env = { boards: [{value,label}], links: [{url,label}], upload: function(file) → Promise(주소) }
   여러 줄 옵션(일정·디데이·할 일·링크·슬라이드)은 줄 편집기로 보여 주고, 저장은 "칸 | 칸" 한 줄씩 (서버 형식 그대로) */
(function () {
  'use strict';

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
  function field(label, input, cls) { return h('label', { class: 'field' + (cls ? ' ' + cls : '') }, [h('span', { text: label }), input]); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- 줄 편집기 형식 ----------
     cols: [키, 이름, 종류]  종류 = text · date · link · image · icon · check */
  var LISTS = {
    events: {
      add: '일정 추가', cols: [['date', '날짜', 'date'], ['yearly', '매년', 'check'], ['t', '내용', 'text']],
      parse: function (l) {
        var m = /^(\d{4}-)?(\d{1,2})-(\d{1,2})\s*\|?\s*(.*)$/.exec(l) || [];
        var y = m[1] ? m[1].slice(0, 4) : String(new Date().getFullYear());
        return { date: m[2] ? y + '-' + pad(+m[2]) + '-' + pad(+m[3]) : '', yearly: !m[1] && !!m[2], t: m[4] || '' };
      },
      line: function (r) { return r.date ? (r.yearly ? r.date.slice(5) : r.date) + ' | ' + r.t : ''; }
    },
    dday: {
      add: '디데이 추가', cols: [['date', '날짜', 'date'], ['name', '이름', 'text'], ['img', '이미지', 'image']],
      parse: function (l) { var p = l.split('|').map(function (s) { return s.trim(); }); return { date: p[0] || '', name: p[1] || '', img: p[2] || '' }; },
      line: function (r) { return r.date ? [r.date, r.name, r.img].join(' | ').replace(/( \| )+$/, '') : ''; }
    },
    todo: {
      add: '할 일 추가', cols: [['done', '끝남', 'check'], ['t', '할 일', 'text']],
      parse: function (l) { var d = /^\[[xXvV✓]\]/.test(l); return { done: d, t: l.replace(/^\[[^\]]?\]\s*/, '') }; },
      line: function (r) { return r.t ? (r.done ? '[x] ' : '[ ] ') + r.t : ''; }
    },
    // "이름 | 주소 | 아이콘 | self" — 새 창이 기본, 이 창이면 넷째 칸에 self
    links: {
      add: '링크 추가', cols: [['icon', '아이콘', 'icon'], ['t', '이름', 'text'], ['url', '주소', 'link'], ['nw', '새 창', 'check']],
      parse: function (l) { var p = l.split('|').map(function (s) { return s.trim(); }); return { t: p[0] || '', url: p[1] || '', icon: p[2] || 'arrow-up-right', nw: p[3] !== 'self' }; },
      line: function (r) { return r.url ? [r.t, r.url, r.icon || 'arrow-up-right'].concat(r.nw === false ? ['self'] : []).join(' | ') : ''; }
    },
    slides: {
      add: '이미지 추가', cols: [['img', '이미지', 'image']],
      parse: function (l) { return { img: l.trim() }; },
      line: function (r) { return r.img || ''; }
    }
  };

  var SHAPES = { blob: '말랑한 덩어리', rstar: '둥근 별', flower: '꽃', asterisk: '별표', halftone: '망점 원', ring: '고리', cross: '십자' };
  var TONES = { text: '메인 텍스트', 'text-sub': '서브 텍스트', point: '메인 포인트', 'point-sub': '서브 포인트' };

  /* 블록 종류 → 칸 [키, 이름, 종류, 옵션…] */
  var SCHEMA = {
    posts: [['title', '제목', 'text'], ['board', '게시판 (하나만 볼 때)', 'board'], ['skip', '빼고 볼 게시판 (여러 개)', 'boards'], ['count', '글 수', 'number', 1, 12]],
    clock: [['title', '이름표', 'text'], ['face', '모양', 'select', { ruler: '숫자 + 눈금자', analog: '아날로그 (바늘)', digital: '디지털 (초까지)' }]],
    gauge: [['title', '제목', 'text'], ['mode', '값', 'select', { posts: '전체 글 수', members: '회원 수', days: '날짜부터 지난 날', value: '직접 입력(%)' }],
      ['value', '직접 입력 %', 'number', 0, 100], ['goal', '목표 (100% 기준)', 'number', 1, 100000], ['date', '기준 날짜', 'date']],
    image: [['src', '이미지', 'image'], ['caption', '설명', 'text'], ['link', '누르면 이동', 'link'],
      ['fx', '효과', 'select', { none: '없음', strips: '띠로 자르기', halftone: '망점', dither: '도트', duotone: '포인트 색 입히기' }]],
    text: [['title', '큰 제목', 'text'], ['body', '내용', 'textarea'], ['size', '제목 크기', 'select', { s: '작게', m: '보통', l: '크게' }], ['align', '정렬', 'select', { left: '왼쪽', center: '가운데' }]],
    link: [['label', '이름', 'text'], ['sub', '설명', 'text'], ['url', '주소', 'link'], ['img', '이미지 (있으면 이미지 + 글)', 'image'],
      ['fit', '이미지 맞춤', 'select', { cover: '꽉 채우기', contain: '전체 보이기' }], ['icon', '아이콘 (이미지가 없을 때)', 'icon']],
    shape: [['kind', '모양', 'select', SHAPES], ['tone', '색', 'select', TONES],
      ['anim', '효과 (마우스를 올리면)', 'select', { none: '없음 (기본 움직임)', spin: '빙글 돌기', bounce: '통통 튀기', squish: '말랑 눌리기', wobble: '흔들흔들', pulse: '두근두근' }]],
    menu: [['title', '제목', 'text'], ['look', '형태', 'select', { fold: '접고 펴는 목록', tiles: '아이콘 모음' }]],
    ticker: [['text', '흐르는 글', 'text']],
    calendar: [['from', '일정', 'select', { block: '이 블록에 직접 적기', board: '캘린더 게시판과 연결 (일정만)' }], ['board', '연결할 캘린더 게시판', 'calboard'],
      ['events', '직접 적는 일정 (블록에 직접 적기일 때)', 'list', 'events']],
    profile: [['title', '이름표', 'text']],
    dday: [['items', '디데이 (모두 같은 크기로)', 'list', 'dday'], ['ddimg', '이미지 배치', 'select', { side: '세로로 나란히', full: '가로로 나란히' }]],
    slider: [['title', '설명', 'text'], ['srcs', '이미지', 'list', 'slides'], ['sec', '넘기는 간격(초)', 'number', 2, 20]],
    todo: [['title', '제목', 'text'], ['items', '할 일', 'list', 'todo']],
    links: [['title', '제목', 'text'], ['items', '링크', 'list', 'links']],
    music: [['title', '이름표', 'text']],
    neighbors: [['title', '제목', 'text'], ['count', '글 수', 'number', 1, 12]],
    nblinks: [['title', '제목', 'text']]
  };
  var SIZE = { posts: [2, 2], clock: [1, 1], gauge: [2, 1], image: [1, 2], text: [2, 1], link: [1, 1], shape: [1, 1], menu: [1, 2], ticker: [2, 1],
    calendar: [2, 2], profile: [1, 2], dday: [1, 2], slider: [2, 2], todo: [1, 2], links: [2, 1], music: [2, 1], neighbors: [2, 2], nblinks: [2, 1] };

  /* ---------- 아이콘 고르기 (Phosphor 스타일시트에서 이름을 읽음) ---------- */
  var iconNames = null, ip = null;
  function icons() {
    if (iconNames) return iconNames;
    var set = {};
    Array.prototype.forEach.call(document.styleSheets, function (sh) {
      if (!/phosphor\/regular\/style\.css/.test(sh.href || '')) return;
      var rules; try { rules = sh.cssRules; } catch (e) { return; }
      Array.prototype.forEach.call(rules, function (r) { var m = /^\.ph\.ph-([a-z0-9-]+)::?before$/.exec(r.selectorText || ''); if (m) set[m[1]] = 1; });
    });
    return (iconNames = Object.keys(set).sort());
  }
  function pickIcon(btn, cur, done) {
    if (!ip) {
      ip = h('div', { class: 'gf-ipk', hidden: true }, [
        h('div', { class: 'gf-ipk-h' }, [icon('magnifying-glass'), h('input', { type: 'search', placeholder: '검색 (영문: heart, star, book…)', 'aria-label': '아이콘 검색' })]),
        h('div', { class: 'gf-ipk-g', role: 'listbox' }), h('p', { class: 'lbl gf-ipk-n' })]);
      document.body.appendChild(ip);
      ip.querySelector('input').addEventListener('input', function () { fill(this.value); });
      document.addEventListener('pointerdown', function (e) { if (!ip.hidden && !ip.contains(e.target) && !e.target.closest('.gf-icon')) ip.hidden = true; });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ip.hidden = true; });
    }
    function fill(q) {
      var g = ip.querySelector('.gf-ipk-g'), all = icons();
      q = (q || '').trim().toLowerCase();
      var list = all.filter(function (n) { return !q || n.indexOf(q) >= 0; });
      g.innerHTML = '';
      list.slice(0, 200).forEach(function (n) {
        g.appendChild(h('button', { type: 'button', class: 'ghost sq' + (n === ip.cur ? ' on' : ''), title: n, onclick: function () { ip.hidden = true; ip.done(n); } }, [icon(n)]));
      });
      ip.querySelector('.gf-ipk-n').textContent = list.length + ' ICONS' + (list.length > 200 ? ' · 일부만 표시합니다' : '');
    }
    ip.cur = cur; ip.done = done; ip.hidden = false;
    var r = btn.getBoundingClientRect();
    ip.style.left = Math.max(8, Math.min(r.left + scrollX, scrollX + document.documentElement.clientWidth - 296)) + 'px';
    ip.style.top = (r.bottom + scrollY + 4) + 'px';
    var q = ip.querySelector('input'); q.value = ''; fill(''); q.focus();
  }

  /* ---------- 하나짜리 입력 ---------- */
  function input(type, value, env, set, extra) {
    var el;
    if (type === 'textarea') {
      el = h('textarea', { rows: 4, maxlength: 600 }, [String(value || '')]);
      el.addEventListener('input', function () { set(el.value); });
      return el;
    }
    if (type === 'select') {
      el = h('select');
      Object.keys(extra).forEach(function (o) { el.appendChild(h('option', { value: o, text: extra[o], selected: String(value) === o })); });
      el.addEventListener('change', function () { set(el.value); });
      return el;
    }
    if (type === 'board') {
      el = h('select');
      (env.boards || []).forEach(function (o) { el.appendChild(h('option', { value: o.value, text: o.label, selected: String(value || '') === o.value })); });
      el.addEventListener('change', function () { set(el.value); });
      return el;
    }
    // 캘린더 유형 게시판만 (캘린더 블록 연결)
    if (type === 'calboard') {
      el = h('select');
      el.appendChild(h('option', { value: '', text: '— 고르기' }));
      (env.boards || []).filter(function (o) { return o.type === 'cal'; }).forEach(function (o) { el.appendChild(h('option', { value: o.value, text: o.label, selected: String(value || '') === o.value })); });
      el.addEventListener('change', function () { set(el.value); });
      return el;
    }
    if (type === 'boards') {
      var cur = Array.isArray(value) ? value.slice() : [];
      el = h('div', { class: 'gf-checks' });
      (env.boards || []).filter(function (o) { return o.value; }).forEach(function (o) {
        var c = h('input', { type: 'checkbox', checked: cur.indexOf(o.value) >= 0 });
        c.addEventListener('change', function () {
          cur = cur.filter(function (v) { return v !== o.value; });
          if (c.checked) cur.push(o.value);
          set(cur.slice());
        });
        el.appendChild(h('label', { class: 'check' }, [c, ' ' + o.label]));
      });
      return el;
    }
    if (type === 'check') {
      el = h('input', { type: 'checkbox', checked: !!value });
      el.addEventListener('change', function () { set(el.checked); });
      return el;
    }
    if (type === 'icon') {
      var name = value || 'arrow-up-right';
      var b = h('button', { type: 'button', class: 'ghost sq gf-icon', title: '아이콘 고르기: ' + name }, [icon(name)]);
      b.addEventListener('click', function () {
        pickIcon(b, name, function (n) { name = n; b.title = '아이콘 고르기: ' + n; b.querySelector('.ph').className = 'ph ph-' + n; set(n); });
      });
      return b;
    }
    if (type === 'image') {
      // [그림 칸 — 누르면 파일 고르기, 고르면 바로 올림] [바깥 주소 · 올린 파일 이름] [지우기]
      var cur = value || '';
      var nameOf = function (v) { return /^https:\/\//.test(v) ? v : (v ? v.split('/').pop() : ''); };
      var file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true });
      var pv = h('label', { class: 'gf-pv', tabindex: 0, role: 'button', title: '눌러서 그림 고르기 — 고르면 바로 올라갑니다', 'aria-label': '그림 고르기 (고르면 바로 올라갑니다)' });
      var url = h('input', { value: nameOf(cur), placeholder: '바깥 그림 주소 (https://…)', class: 'gf-url', spellcheck: 'false', 'aria-label': '바깥 그림 주소 또는 올린 파일 이름' });
      var del = h('button', { type: 'button', class: 'ghost sq danger gf-x', title: '그림 빼기' }, [icon('trash'), h('span', { class: 'sr', text: '그림 빼기' })]);
      function show(v, busy) {
        pv.innerHTML = ''; pv.classList.toggle('empty', !v);
        pv.appendChild(busy ? h('i', { class: 'ph ph-circle-notch gf-spin' }) : v ? h('img', { src: v, alt: '' }) : icon('image'));
        if (!busy) pv.appendChild(h('span', { class: 'pick-ov', 'aria-hidden': 'true' }, [icon('upload-simple')]));
        pv.appendChild(file);
        del.hidden = !v;
      }
      function put(v) { cur = v; url.value = nameOf(v); url.title = v; set(v); show(v); }
      function commit() {
        var v = url.value.trim();
        if (v === nameOf(cur)) return;
        if (!v) { url.value = nameOf(cur); return; }
        if (!/^https:\/\//.test(v)) { window.UI && UI.toast('https:// 로 시작하는 그림 주소를 입력해 주십시오.', false); url.value = nameOf(cur); return; }
        put(v);
      }
      url.addEventListener('change', commit);
      url.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') url.value = nameOf(cur); });
      pv.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
      del.addEventListener('click', function () { put(''); });
      file.addEventListener('change', function () {
        var f = file.files[0];
        if (!f || !env.upload) return;
        show(cur, true);
        env.upload(f).then(function (u) { put(u); })
          .catch(function (m) { window.UI && UI.toast(String(m || '올리지 못했습니다.'), false); show(cur); })
          .then(function () { file.value = ''; });
      });
      show(cur);
      url.title = cur;
      return h('span', { class: 'gf-img' }, [pv, url, del]);
    }
    var attrs = { value: value == null ? '' : value };
    if (type === 'number') { attrs.type = 'number'; attrs.min = extra; attrs.max = arguments[5]; }
    else if (type === 'date') attrs.type = 'date';
    else if (type === 'link') { attrs.placeholder = './?r=board&b=… 또는 https://'; if (env.datalist) attrs.list = env.datalist; }
    el = h('input', attrs);
    el.addEventListener('input', function () { set(type === 'number' ? (parseInt(el.value, 10) || 0) : el.value); });
    return el;
  }

  /* ---------- 줄 편집기 ---------- */
  function listEditor(kind, value, env, set) {
    var spec = LISTS[kind];
    var rows = String(value || '').split('\n').filter(function (l) { return l.trim(); }).map(spec.parse);
    var box = h('div', { class: 'gf-list' });
    function save() { set(rows.map(spec.line).filter(Boolean).join('\n')); }
    function draw() {
      box.innerHTML = '';
      rows.forEach(function (r, i) {
        var row = h('div', { class: 'gf-row' });
        spec.cols.forEach(function (c) {
          var el = input(c[2], r[c[0]], env, function (v) { r[c[0]] = v; save(); });
          if (c[2] === 'check') el = h('label', { class: 'check gf-c', title: c[1] }, [el, ' ' + c[1]]);
          else if (c[2] !== 'icon') el.setAttribute('aria-label', c[1]);
          if (c[2] === 'text' || c[2] === 'link') el.placeholder = c[1];
          row.appendChild(el);
        });
        row.appendChild(h('span', { class: 'gf-ops' }, [
          h('button', { type: 'button', class: 'ghost sq', title: '위로', disabled: i === 0, onclick: function () { rows.splice(i - 1, 0, rows.splice(i, 1)[0]); save(); draw(); } }, [icon('caret-up')]),
          h('button', { type: 'button', class: 'ghost sq', title: '아래로', disabled: i === rows.length - 1, onclick: function () { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); save(); draw(); } }, [icon('caret-down')]),
          h('button', { type: 'button', class: 'ghost sq danger', title: '지우기', onclick: function () { rows.splice(i, 1); save(); draw(); } }, [icon('x')])]));
        box.appendChild(row);
      });
      box.appendChild(h('button', { type: 'button', class: 'ghost gf-add', onclick: function () {
        var r = spec.parse('');
        if ('date' in r && !r.date) { var d = new Date(); r.date = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
        rows.push(r); draw();
        var last = box.querySelectorAll('.gf-row'); last = last[last.length - 1];
        var f = last && last.querySelector('input[type=text],input:not([type]),input[type=date]'); f && f.focus();
      } }, [icon('plus'), spec.add]));
    }
    draw();
    return box;
  }

  function build(type, opt, env, onChange) {
    var out = [];
    // 예전 디데이(이름·날짜 하나)는 줄 편집기의 첫 줄로
    if (type === 'dday' && !opt.items && opt.date) { opt.items = opt.date + ' | ' + (opt.title || ''); delete opt.date; delete opt.title; }
    // 모든 블록 공통: 투명 블록 (바탕·테두리·그림자 없이 내용만)
    out.push(h('label', { class: 'check gf-wide' }, [input('check', !!opt.clear, env, function (v) { if (v) opt.clear = true; else delete opt.clear; onChange && onChange('clear', v); }), ' 투명 블록 (바탕·테두리 없이 내용만)']));
    (SCHEMA[type] || []).forEach(function (f) {
      var k = f[0], t = f[2];
      var set = function (v) { opt[k] = v; onChange && onChange(k, v); };
      var el = t === 'list' ? listEditor(f[3], opt[k], env, set) : input(t, opt[k] == null ? '' : opt[k], env, set, f[3], f[4]);
      out.push(field(f[1], el, t === 'list' || t === 'boards' ? 'gf-wide' : ''));
    });
    return out;
  }

  /** 관리자 > 메인 화면 주소로 그림 올리기 (do=grid_upload) */
  function uploader(action, csrf) {
    return function (file) {
      var fd = new FormData();
      fd.append('csrf', csrf); fd.append('do', 'grid_upload'); fd.append('gfile', file);
      return fetch(action, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (!j.ok) throw j.msg; return j.url; });
    };
  }

  window.GridFields = { SCHEMA: SCHEMA, SIZE: SIZE, build: build, uploader: uploader, h: h };
})();
