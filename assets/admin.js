/* 관리자 화면 — 설정 목차, 디자인(색상 피커·프리셋·테마·미리보기), 링크 복사 */
(function () {
  'use strict';

  /* ---------- 링크 복사 ---------- */
  document.addEventListener('click', function (e) {
    // 새 메뉴: 게시판을 누르면 그 게시판의 아이콘·이름·링크로 채움
    var fb = e.target.closest('[data-fill-url]');
    if (fb) {
      var form = fb.closest('.fold-body').querySelector('form');
      form.elements.label.value = fb.dataset.fillName;
      form.elements.url.value = fb.dataset.fillUrl;
      form.elements.icon.value = fb.dataset.fillIcon;
      var ic = form.querySelector('[data-icon-pick] .ph'); if (ic) ic.className = 'ph ph-' + fb.dataset.fillIcon;
      form.elements.label.focus();
      window.UI && UI.toast('"' + fb.dataset.fillName + '" 게시판으로 채웠습니다. 추가를 누르면 메뉴가 생깁니다.');
      return;
    }
    var b = e.target.closest('[data-copy]');
    if (!b || !navigator.clipboard) return;
    navigator.clipboard.writeText(b.dataset.copy).then(function () { window.UI && UI.toast('복사했습니다: ' + b.dataset.copy); });
  });

  /* ---------- 아이콘 고르기 ([data-icon-pick] 옆의 input 에 Phosphor 이름을 넣음) ---------- */
  var iconNames = null;
  function icons() {
    if (iconNames) return iconNames;
    var set = {};
    Array.prototype.forEach.call(document.styleSheets, function (sh) {
      if (!/phosphor\/regular\/style\.css/.test(sh.href || '')) return;
      var rules; try { rules = sh.cssRules; } catch (e) { return; }
      Array.prototype.forEach.call(rules, function (r) {
        var m = /^\.ph\.ph-([a-z0-9-]+)::?before$/.exec(r.selectorText || '');
        if (m) set[m[1]] = 1;
      });
    });
    return (iconNames = Object.keys(set).sort());
  }
  var ip = null;
  function openPicker(btn) {
    var input = btn.parentElement.querySelector('input');
    if (!ip) {
      ip = document.createElement('div');
      ip.className = 'ipk';
      ip.innerHTML = '<div class="ipk-h"><i class="ph ph-magnifying-glass"></i><input type="search" placeholder="검색 (영문: home, heart, book…)" aria-label="아이콘 검색">' +
        '<button type="button" class="ghost sq" data-x title="닫기"><i class="ph ph-x"></i></button></div><div class="ipk-g" role="listbox"></div><p class="lbl ipk-n"></p>';
      document.body.appendChild(ip);
      ip.querySelector('[data-x]').addEventListener('click', function () { ip.hidden = true; });
      ip.querySelector('input').addEventListener('input', function () { fillPicker(this.value); });
      document.addEventListener('pointerdown', function (e) { if (!ip.hidden && !ip.contains(e.target) && !e.target.closest('[data-icon-pick]')) ip.hidden = true; });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ip.hidden = true; });
    }
    ip.target = { btn: btn, input: input };
    ip.hidden = false;
    var r = btn.getBoundingClientRect();
    ip.style.left = Math.max(8, Math.min(r.left + scrollX, scrollX + document.documentElement.clientWidth - 328)) + 'px';
    ip.style.top = (r.bottom + scrollY + 6) + 'px';
    var q = ip.querySelector('input');
    q.value = '';
    fillPicker('');
    q.focus();
  }
  function fillPicker(q) {
    var g = ip.querySelector('.ipk-g'), all = icons(), cur = ip.target.input.value;
    q = q.trim().toLowerCase();
    var list = all.filter(function (n) { return !q || n.indexOf(q) >= 0; });
    g.innerHTML = '';
    list.slice(0, 240).forEach(function (n) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'ghost sq' + (n === cur ? ' on' : ''); b.title = n;
      b.innerHTML = '<i class="ph ph-' + n + '"></i>';
      b.addEventListener('click', function () {
        ip.target.input.value = n;
        ip.target.btn.querySelector('.ph').className = 'ph ph-' + n;
        ip.hidden = true;
        ip.target.input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      g.appendChild(b);
    });
    ip.querySelector('.ipk-n').textContent = list.length + ' ICONS' + (list.length > 240 ? ' · 앞 240개 표시 — 검색으로 좁히세요' : '');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-icon-pick]');
    if (b) openPicker(b);
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('.ip') || t.name !== 'icon') return;
    var i = t.parentElement.querySelector('[data-icon-pick] .ph');
    if (i && /^[a-z0-9-]+$/.test(t.value)) i.className = 'ph ph-' + t.value;
  });

  /* ---------- 게시판 유형별 옵션: 고른 유형에 해당하는 칸만 보임 ---------- */
  function boardOpts(form) {
    var cur = form.querySelector('input[name=type]:checked');
    var t = cur ? cur.value : 'bbs';
    form.querySelectorAll('[data-for]').forEach(function (el) { el.hidden = el.dataset.for.split(' ').indexOf(t) < 0; });
    var lbl = form.querySelector('.bt-opts-t');
    if (lbl) lbl.textContent = 'OPTIONS · ' + t.toUpperCase();
  }
  document.querySelectorAll('form').forEach(function (f) { if (f.querySelector('input[name=type]') && f.querySelector('[data-for]')) boardOpts(f); });
  document.addEventListener('change', function (e) {
    if (e.target.name === 'type' && e.target.form) boardOpts(e.target.form);
  });

  /* ---------- 설정 화면: 목차 따라가기 ---------- */
  document.querySelectorAll('.set').forEach(function (set) {
    var links = Array.prototype.slice.call(set.querySelectorAll('.set-toc a[href^="#"]'));
    var secs = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
    var toc = set.querySelector('.set-toc'), lockUntil = 0;
    function mark(id) {
      links.forEach(function (a) {
        var on = a.getAttribute('href') === '#' + id;
        a.classList.toggle('on', on);
        // 좁은 화면(가로 칩): 목차 줄만 옆으로 밀어 고른 칩을 가운데로. scrollIntoView 는 페이지 스크롤까지 멈추게 해서 쓰지 않음
        if (on && toc && toc.scrollWidth > toc.clientWidth) toc.scrollTo({ left: a.offsetLeft - toc.clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' });
      });
    }
    if ('IntersectionObserver' in window) {
      var vis = {};
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (x) { vis[x.target.id] = x.isIntersecting ? x.intersectionRatio : 0; });
        var best = secs.filter(function (s) { return vis[s.id] > 0; })[0];
        if (best && Date.now() > lockUntil) mark(best.id);
      }, { rootMargin: '-90px 0px -55% 0px', threshold: [0, .01, .5, 1] });
      secs.forEach(function (s) { io.observe(s); });
    }
    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var s = document.getElementById(a.getAttribute('href').slice(1));
        if (!s) return;
        e.preventDefault();
        lockUntil = Date.now() + 900;   // 눌러서 이동하는 동안 지나가는 칸으로 목차가 흔들리지 않게
        s.scrollIntoView({ behavior: 'smooth', block: 'start' });
        history.replaceState(null, '', a.getAttribute('href'));
        s.classList.remove('flash-in'); void s.offsetWidth; s.classList.add('flash-in');
        mark(s.id);
      });
    });
    set.querySelectorAll('[data-pv-toggle]').forEach(function (b) {
      b.addEventListener('click', function () { set.classList.toggle('pv-open'); });
    });
  });

  var form = document.getElementById('dz');
  if (!form) return;

  /* ---------- 색 계산 ---------- */
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function hx(n) { return ('0' + Math.round(n).toString(16)).slice(-2).toUpperCase(); }
  function norm(v) {
    v = String(v || '').trim().toUpperCase();
    if (v[0] !== '#') v = '#' + v;
    if (/^#[0-9A-F]{3}$/.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    if (/^#[0-9A-F]{6}$/.test(v)) v += 'FF';
    return /^#[0-9A-F]{8}$/.test(v) ? v : null;
  }
  function toRgba(h) { return [1, 3, 5, 7].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function toHex(r, g, b, a) { return '#' + hx(r) + hx(g) + hx(b) + hx(a); }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
  }
  function hsvToRgb(h, s, v) {
    var f = function (n) { var k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
    return [f(5), f(3), f(1)];
  }

  /* ---------- 폼 읽기·채우기 ---------- */
  var FAM = JSON.parse(form.dataset.fonts || '{}');
  var MOTION = JSON.parse(form.dataset.motions || '{}');
  var KEYS = ['base', 'base-sub', 'text', 'text-sub', 'point', 'point-sub', 'base-op', 'text-op'];
  var ROLES = { body: '--f-sans', head: '--f-head', display: '--f-display', mono: '--f-mono' };
  var FALLBACK = { body: 'system-ui,sans-serif', head: 'system-ui,sans-serif', display: 'system-ui,sans-serif', mono: 'ui-monospace,monospace' };
  function el(name) { return form.elements[name]; }
  function val(name) { var e = el(name); return e ? e.value : ''; }
  function setVal(name, v) { var e = el(name); if (e != null && v != null) e.value = String(v); }
  function colorInput(k) { return el('colors[' + k + ']'); }
  function colors() {
    var c = {};
    KEYS.forEach(function (k) { c[k] = norm(colorInput(k).value) || '#00000000'; });
    return c;
  }

  /** 디자인 배열 → 폼 (전체 테마·프리셋 불러오기) */
  function fill(d) {
    if (d.colors) KEYS.forEach(function (k) { if (d.colors[k]) colorInput(k).value = d.colors[k]; });
    if (d.ani != null) { setVal('ani', d.ani); aniRange.value = d.ani; }
    // 배경 이미지는 테마를 불러와도 그대로 둠 (올린 파일이라)
    if (d.base) Object.keys(d.base).forEach(function (k) { if (k !== 'bg_img') setVal('base[' + k + ']', d.base[k]); });
    if (d.fonts) {
      setVal('fonts[order]', d.fonts.order);
      Object.keys(d.fonts.roles || {}).forEach(function (r) {
        Object.keys(d.fonts.roles[r]).forEach(function (l) { setVal('fonts[roles][' + r + '][' + l + ']', d.fonts.roles[r][l]); });
      });
    }
    if (d.theme) {
      Object.keys(d.theme.menu || {}).forEach(function (k) { setVal('theme[menu][' + k + ']', d.theme.menu[k]); });
      Object.keys(d.theme.main || {}).forEach(function (k) { setVal('theme[main][' + k + ']', d.theme.main[k]); });
      setVal('theme[motion]', d.theme.motion);
      setVal('theme[look]', d.theme.look || 'none');
    }
    paint(); cp.load();
  }

  /* ---------- 미리보기 ---------- */
  var pv = document.getElementById('dz-pv');
  var mnDemo = form.querySelector('.mn-demo');
  var aniIn = el('ani');
  var aniRange = form.querySelector('.dz-ani-range');
  var rows = Array.prototype.slice.call(form.querySelectorAll('.dz-row[data-key]'));
  var pvIcons = Array.prototype.slice.call(pv.querySelectorAll('.ph'));

  function stack(role) {
    var order = val('fonts[order]').split('-'), seen = {}, out = [];
    order.forEach(function (l) {
      var id = val('fonts[roles][' + role + '][' + l + ']');
      if (id && FAM[id] && !seen[FAM[id]]) { seen[FAM[id]] = 1; out.push('"' + FAM[id] + '"'); }
    });
    return out.length ? out.join(',') + ',' + FALLBACK[role] : '';
  }

  function paint() {
    var c = colors(), s = pv.style;
    KEYS.forEach(function (k) { s.setProperty('--' + k, c[k]); });
    rows.forEach(function (r) { r.querySelector('.dz-sw').style.setProperty('--c', c[r.dataset.key]); });
    s.setProperty('--on-point', c.base);
    s.setProperty('--line', c['text-op']);

    var mo = MOTION[val('theme[motion]')] || MOTION.smooth;
    var ani = val('theme[motion]') === 'none' ? 0 : Math.round((parseInt(aniIn.value, 10) || 0) * parseFloat(mo['ani-k']));
    s.setProperty('--ani', ani + 'ms');
    s.setProperty('--ani-fast', ani / 2 + 'ms');
    s.setProperty('--ani-slow', ani * 2 + 'ms');
    ['ease', 'ease-back', 'lift', 'press', 'hover-shadow', 'rise', 'grow'].forEach(function (k) { s.setProperty('--' + k, mo[k]); });

    var fs = parseFloat(val('base[size]')) || 13;
    s.setProperty('--fs-base', fs + 'px');
    s.setProperty('--fs', fs + 'px');
    s.setProperty('--fs-m', Math.max(10, fs * .923) + 'px');
    s.setProperty('--fs-s', Math.max(10, fs * .846) + 'px');
    s.setProperty('--fs-xs', Math.max(10, fs * .77) + 'px');
    s.setProperty('--fs-h3', fs * 1.23 + 'px');
    s.setProperty('--lh', val('base[lh]'));
    s.setProperty('--ls', val('base[ls]') + 'em');
    var r = parseInt(val('base[radius]'), 10) || 0;
    s.setProperty('--r-max', r + 'px');
    s.setProperty('--r1', r * .25 + 'px');
    s.setProperty('--r2', r * .5 + 'px');
    s.setProperty('--r3', r + 'px');
    s.setProperty('--bw', val('base[line]') + 'px');
    s.setProperty('--select', 'var(--' + val('base[select]') + ')');
    s.setProperty('--btn-style', val('base[button]'));
    // 배경: 색 → 이미지 → 무늬
    var pat = { grid: 'linear-gradient(var(--line) 1px,transparent 1px) 0 0/16px 16px,linear-gradient(90deg,var(--line) 1px,transparent 1px) 0 0/16px 16px',
      dot: 'radial-gradient(var(--line) 1px,transparent 1.3px) 0 0/8px 8px', lines: 'repeating-linear-gradient(var(--base-sub) 0 23px,var(--line) 23px 24px)',
      noise: 'repeating-radial-gradient(circle at 30% 40%,var(--line) 0 1px,transparent 1px 3px)', none: '' }[val('base[bg]')] || '';
    var layers = pat ? [pat] : [], blends = pat ? pat.split('),').map(function () { return 'normal'; }) : [];
    var img = val('base[bg_img]');
    if (img) {
      layers.push('url("assets/uploads/bg/' + img + '") ' + { cover: 'center/cover no-repeat', contain: 'center/contain no-repeat', tile: '0 0/auto repeat' }[val('base[bg_size]')]);
      blends.push(val('base[bg_blend]'));
    }
    var main = pv.querySelector('.pv-main');
    main.style.background = layers.length ? layers.join(',') + ',var(--base-sub)' : '';
    main.style.backgroundBlendMode = layers.length ? blends.concat('normal').join(',') : '';
    var w = val('base[icon]'), cls = w === 'regular' ? 'ph' : 'ph-' + w;
    pvIcons.forEach(function (i) { i.classList.remove('ph', 'ph-thin', 'ph-light', 'ph-bold', 'ph-fill'); i.classList.add(cls); });

    Object.keys(ROLES).forEach(function (role) {
      var st = stack(role);
      if (st) s.setProperty(ROLES[role], st); else s.removeProperty(ROLES[role]);
      var row = form.querySelector('.fr-row[data-role="' + role + '"] .fr-sample');
      if (row) row.style.fontFamily = st || '';
    });

    ['pos', 'mode', 'style'].forEach(function (k) {
      var v = val('theme[menu][' + k + ']');
      pv.dataset[k] = v;
      if (mnDemo) mnDemo.dataset[k] = v;
    });
    // 미리보기 메뉴: 모양·위치가 바뀌면 움직임을 다시 붙임
    var nav = document.getElementById('pv-nav'), key = pv.dataset.style + pv.dataset.pos + pv.dataset.mode;
    if (nav && nav.dataset.key !== key) {
      nav.dataset.key = key;
      nav.className = 'nav nav-' + pv.dataset.style;
      nav.dataset.nav = pv.dataset.style;
      if (window.UI && UI.nav) requestAnimationFrame(function () { UI.nav(nav); });
    }

    form.querySelectorAll('.dz-preset').forEach(function (p) {
      var pc = JSON.parse(p.dataset.colors);
      p.classList.toggle('on', KEYS.every(function (k) { return pc[k] === c[k]; }));
    });
    form.querySelectorAll('.set-v.rng').forEach(function (g) {
      var i = g.querySelector('input'), o = g.querySelector('output');
      o.textContent = i.value + (i.dataset.unit || '');
    });
  }

  form.addEventListener('input', function (e) {
    var t = e.target;
    if (t === aniRange) aniIn.value = aniRange.value;
    if (t === aniIn) aniRange.value = aniIn.value;
    if (/^colors\[/.test(t.name || '')) { if (!norm(t.value)) return; if (cp.key) cp.load(); }
    paint();
  });
  form.addEventListener('change', paint);
  rows.forEach(function (r) {
    var inp = colorInput(r.dataset.key);
    inp.addEventListener('blur', function () { var v = norm(inp.value); if (v) inp.value = v; });
    r.querySelector('.dz-sw').addEventListener('click', function (e) { e.stopPropagation(); cp.open(r.dataset.key, e.currentTarget); });
  });

  form.querySelectorAll('.dz-preset').forEach(function (p) {
    p.addEventListener('click', function () { fill({ colors: JSON.parse(p.dataset.colors) }); });
  });
  form.querySelectorAll('.th-load').forEach(function (b) {
    b.addEventListener('click', function () {
      fill(JSON.parse(b.dataset.design));
      form.querySelectorAll('.th-load.on').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      window.UI && UI.toast('"' + b.querySelector('b').textContent + '" 을(를) 불러왔습니다. 저장해야 사이트에 적용됩니다.');
    });
  });
  document.getElementById('dz-reset').addEventListener('click', function () {
    form.reset();
    form.querySelectorAll('.th-load.on').forEach(function (x) { x.classList.remove('on'); });
    aniRange.value = aniIn.value;
    paint(); cp.load();
    window.UI && UI.toast('마지막으로 저장한 상태로 되돌렸습니다.');
  });
  // 이름 칸에서 Enter = 그 이름으로 저장
  [['preset_name', 'preset_save'], ['color_name', 'color_save']].forEach(function (p) {
    var inp = el(p[0]);
    if (inp) inp.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      form.querySelector('button[value="' + p[1] + '"]').click();
    });
  });
  // 폰트 '전체' 줄: 네 역할의 같은 언어 칸을 한 번에
  form.querySelectorAll('select[data-all]').forEach(function (s) {
    s.addEventListener('change', function () {
      if (s.value === '__keep') return;
      Object.keys(ROLES).forEach(function (role) { setVal('fonts[roles][' + role + '][' + s.dataset.all + ']', s.value); });
      paint();
      window.UI && UI.toast('본문·제목·디스플레이·고정폭의 ' + s.closest('.field').querySelector('span').textContent + ' 폰트를 모두 바꿨습니다.');
    });
  });

  /* ---------- 색상 피커 ---------- */
  var cp = (function () {
    var box = document.createElement('div');
    box.className = 'cp';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.innerHTML =
      '<div class="cp-head"><span class="lbl cp-var"></span><b class="cp-name"></b>' +
      '<button type="button" class="ghost sq" data-x title="닫기"><i class="ph ph-x"></i></button></div>' +
      '<div class="cp-sv"><span class="cp-dot"></span></div>' +
      '<div class="cp-slider cp-hue"><span class="cp-knob"></span></div>' +
      '<div class="cp-alpha-row lbl"><span>ALPHA</span><span class="cp-a-val"></span></div>' +
      '<div class="cp-slider cp-alpha"><span class="cp-knob"></span></div>' +
      '<div class="cp-row"><span class="cp-prev"></span><input class="cp-hex" maxlength="9" spellcheck="false" aria-label="헥스 코드">' +
      '<button type="button" class="sq ghost cp-drop" title="화면에서 색 따오기"><i class="ph ph-eyedropper"></i></button></div>' +
      '<div class="lbl">다른 토큰에서 가져오기</div><div class="cp-quick"></div>';
    document.body.appendChild(box);

    var sv = box.querySelector('.cp-sv'), dot = box.querySelector('.cp-dot');
    var hue = box.querySelector('.cp-hue'), hueK = hue.firstChild;
    var alp = box.querySelector('.cp-alpha'), alpK = alp.firstChild;
    var hexIn = box.querySelector('.cp-hex'), prev = box.querySelector('.cp-prev');
    var quick = box.querySelector('.cp-quick'), drop = box.querySelector('.cp-drop');
    var st = { h: 0, s: 0, v: 0, a: 255 }, api = { key: null }, anchor = null;
    if (!window.EyeDropper) drop.hidden = true;

    function commit() {
      var rgb = hsvToRgb(st.h, st.s, st.v), hex = toHex(rgb[0], rgb[1], rgb[2], st.a);
      colorInput(api.key).value = hex;
      draw(hex);
      paint();
    }
    function draw(hex) {
      box.style.setProperty('--h', Math.round(st.h));
      dot.style.left = st.s * 100 + '%';
      dot.style.top = (1 - st.v) * 100 + '%';
      hueK.style.left = st.h / 360 * 100 + '%';
      alpK.style.left = st.a / 255 * 100 + '%';
      alp.style.setProperty('--solid', hex.slice(0, 7));
      prev.style.setProperty('--c', hex);
      if (document.activeElement !== hexIn) hexIn.value = hex;
      box.querySelector('.cp-a-val').textContent = Math.round(st.a / 2.55) + '% · ' + hex.slice(7);
    }
    api.load = function () {
      if (!api.key) return;
      var hex = norm(colorInput(api.key).value);
      if (!hex) return;
      var c = toRgba(hex), hsv = rgbToHsv(c[0], c[1], c[2]);
      if (hsv[1] > 0 && hsv[2] > 0) st.h = hsv[0]; // 무채색이면 색상환 위치 유지
      st.s = hsv[1]; st.v = hsv[2]; st.a = c[3];
      draw(hex);
      quick.innerHTML = '';
      var cur = colors();
      KEYS.forEach(function (k) {
        var b = document.createElement('button');
        b.type = 'button'; b.title = '--' + k + ' ' + cur[k];
        b.style.setProperty('--c', cur[k]);
        b.addEventListener('click', function () { colorInput(api.key).value = cur[k]; paint(); api.load(); });
        quick.appendChild(b);
      });
    };
    function place() {
      if (!anchor || window.innerWidth <= 720) { box.style.left = box.style.top = ''; return; }
      var r = anchor.getBoundingClientRect();
      var left = clamp(r.left + window.scrollX, 8, window.scrollX + document.documentElement.clientWidth - box.offsetWidth - 8);
      var top = r.bottom + window.scrollY + 6;
      if (r.bottom + box.offsetHeight + 12 > window.innerHeight) top = r.top + window.scrollY - box.offsetHeight - 6;
      box.style.left = left + 'px'; box.style.top = top + 'px';
    }
    api.open = function (key, btn) {
      if (api.key === key && !box.hidden) { api.close(); return; }
      document.querySelectorAll('.dz-sw.on').forEach(function (b) { b.classList.remove('on'); });
      btn.classList.add('on');
      api.key = key; anchor = btn;
      box.querySelector('.cp-var').textContent = '--' + key;
      box.querySelector('.cp-name').textContent = btn.closest('.dz-row').querySelector('.dz-name b').textContent;
      box.hidden = false;
      api.load(); place();
    };
    api.close = function () {
      box.hidden = true; api.key = null;
      document.querySelectorAll('.dz-sw.on').forEach(function (b) { b.classList.remove('on'); });
    };
    function drag(target, fn) {
      target.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        target.setPointerCapture(e.pointerId);
        var move = function (ev) {
          var r = target.getBoundingClientRect();
          fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1));
          commit();
        };
        move(e);
        target.onpointermove = move;
        target.onpointerup = target.onpointercancel = function () { target.onpointermove = null; };
      });
    }
    drag(sv, function (x, y) { st.s = x; st.v = 1 - y; });
    drag(hue, function (x) { st.h = x * 359.9; });
    drag(alp, function (x) { st.a = Math.round(x * 255); });
    hexIn.addEventListener('input', function () {
      var v = norm(hexIn.value);
      if (v) { colorInput(api.key).value = v; paint(); api.load(); }
    });
    hexIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); api.close(); } });
    drop.addEventListener('click', function () {
      new window.EyeDropper().open().then(function (r) {
        var c = toRgba(norm(r.sRGBHex));
        colorInput(api.key).value = toHex(c[0], c[1], c[2], st.a);
        paint(); api.load();
      }).catch(function () {});
    });
    box.querySelector('[data-x]').addEventListener('click', api.close);
    document.addEventListener('pointerdown', function (e) {
      if (!box.hidden && !box.contains(e.target) && !e.target.closest('.dz-sw')) api.close();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) api.close(); });
    window.addEventListener('resize', function () { if (!box.hidden) place(); });
    return api;
  })();

  paint();
})();

/* 디자인 > 로고: 고치는 대로 미리보기 (첫 접속 로딩 화면과 같은 모습: 포인트 색 + 로고 + 막대) */
(function () {
  'use strict';
  var pv = document.querySelector('.logo-pv');
  if (!pv) return;
  var form = pv.closest('form'), mark = pv.querySelector('.logo-pv-mark'), fams = {};
  try { fams = JSON.parse(form.dataset.fonts || '{}'); } catch (e) {}
  function val(n) { var e = form.querySelector('[name="' + n + '"]'); return e ? e.value : ''; }
  function draw() {
    var pt = val('colors[point]'), on = val('colors[base]');
    if (pt) pv.style.setProperty('--lp-bg', pt);
    if (on) pv.style.setProperty('--lp-fg', on);
    mark.innerHTML = '';
    if (pv.dataset.img) {
      var im = document.createElement('img'); im.src = pv.dataset.img; im.alt = ''; im.style.height = (+val('theme[logo][img_h]') || 32) + 'px';
      mark.appendChild(im); return;
    }
    var t = document.createElement('span'), fam = fams[val('theme[logo][font]')];
    t.className = 'logo-t';
    t.style.fontSize = (+val('theme[logo][size]') || 18) + 'px';
    t.style.letterSpacing = (+val('theme[logo][ls]') || 0) + 'em';
    t.style.lineHeight = +val('theme[logo][lh]') || 1;
    if (fam) t.style.fontFamily = '"' + fam + '"';
    var rot = +val('theme[logo][rot]') || 0; if (rot) t.style.transform = 'rotate(' + rot + 'deg)';
    var text = val('theme[logo][text]').trim() || pv.dataset.title || '';
    text.split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (l) { var s = document.createElement('span'); s.textContent = l; t.appendChild(s); });
    mark.appendChild(t);
  }
  form.addEventListener('input', function (e) { if (/^(theme\[logo\]|colors\[(point|base)\])/.test(e.target.name || '')) draw(); });
  form.addEventListener('change', function (e) { if (/^theme\[logo\]/.test(e.target.name || '')) draw(); });
  draw();
})();

/* 디자인 > 화면 효과: 선택지마다 작은 실시간 미리보기 (눈·비는 사이트와 같은 스크립트를 상자 안에서) */
(function () {
  'use strict';
  function go() {
    document.querySelectorAll('.lk-demo[data-look]').forEach(function (el) {
      if (el._lk) return; el._lk = 1;
      if (el.dataset.look === 'snow' && window.ORSnow) window.ORSnow(el, 34);
      if (el.dataset.look === 'firefly' && window.ORSnow) window.ORSnow(el, 10, 'firefly');
      if (el.dataset.look === 'petal' && window.ORSnow) window.ORSnow(el, 14, 'petal');
      if (el.dataset.look === 'rain' && window.ORRain) window.ORRain(el, el.dataset.bg || '');
    });
  }
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();

/* 관리 화면에서 저장하면 열려 있는 사이트 화면(홈·다른 탭)이 바로 새로 그리도록 알림 (assets/sheet.js 가 받음) */
document.addEventListener('sent', function () { try { localStorage.setItem('or-site-ver', String(Date.now())); } catch (e) {} }, true);

/* 디자인 > 애니메이션 > 버튼 마우스오버: 고르는 즉시 관리 화면 전체(저장·프리셋 저장 단추, 미리보기의 전송·취소)에 적용해 보여 줌.
   사이트에는 저장하면 core/design.php 가 같은 규칙을 넣음 */
(function () {
  'use strict';
  var radios = document.querySelectorAll('[name="base[hover]"]');
  if (!radios.length) return;
  var st = document.createElement('style');
  st.id = 'bh-live';
  document.head.appendChild(st);
  var B = '.btn:not(.no-fill):not(.dz-preset):not(.dz-sw),button:not(.no-fill):not(.dz-preset):not(.dz-sw)', H = B.split(',').map(function (x) { return x + ':hover'; }).join(',');
  function css(mode) {
    if (mode === 'scale') return ':root{--bh-tf:scale(1.05);--bh-sh:none}';
    if (mode === 'underline') return ':root{--bh-tf:none;--bh-sh:inset 0 -2px 0 var(--point)}';
    if (mode === 'sink') return ':root{--bh-tf:translateY(1px);--bh-sh:inset 0 2px 5px color-mix(in srgb,var(--text) 24%,transparent)}';
    if (mode === 'shine') return ':root{--bh-tf:none;--bh-sh:none}' + B + '{background-image:linear-gradient(110deg,transparent 35%,color-mix(in srgb,var(--base) 60%,transparent) 50%,transparent 65%);background-repeat:no-repeat;background-size:250% 100%;background-position:130% 0;transition:background-position calc(var(--ani) * 2.5) var(--ease)}' + H + '{background-position:-30% 0}';
    if (mode === 'ring') return ':root{--bh-tf:none;--bh-sh:0 0 0 3px color-mix(in srgb,var(--point) 30%,transparent)}' + H + '{--bd:var(--point)}';
    if (mode === 'fill') return ':root{--bh-tf:none;--bh-sh:none}' +
      B + '{background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)));background-repeat:no-repeat;background-position:0 0;background-size:0 100%;' +
      'transition:background-size var(--ani) var(--ease),color var(--ani-fast),border-color var(--ani-fast),transform var(--ani-fast) var(--ease)}' +
      '.btn.pt,button.pt{--bh-fill:var(--text);--bh-on:var(--base)}.btn.danger,button.danger{--bh-fill:#D7261E;--bh-on:#fff}' +
      H + '{background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)))!important;background-repeat:no-repeat!important;background-size:100% 100%!important;' +
      '--fg:var(--bh-on,var(--on-point));--bd:var(--bh-fill,var(--point));color:var(--bh-on,var(--on-point))!important}' +
      H.split(',').map(function (x) { return x + ' *'; }).join(',') + '{color:inherit!important}';
    return '';
  }
  function apply() { var r = document.querySelector('[name="base[hover]"]:checked'); st.textContent = css(r ? r.value : 'lift'); }
  radios.forEach(function (r) { r.addEventListener('change', apply); });
  apply();
})();
