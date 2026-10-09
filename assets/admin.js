/* 관리자 화면 — 디자인 탭(색상 피커·프리셋·미리보기), 링크 복사 */
(function () {
  'use strict';

  /* ---------- 링크 복사 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]');
    if (!b || !navigator.clipboard) return;
    navigator.clipboard.writeText(b.dataset.copy).then(function () { window.UI && UI.toast('복사했습니다: ' + b.dataset.copy); });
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

  /* ---------- 입력칸 · 미리보기 ---------- */
  var pv = document.getElementById('dz-pv');
  var rows = Array.prototype.slice.call(form.querySelectorAll('.dz-row[data-key]'));
  var aniIn = form.querySelector('input[name=ani]');
  var aniRange = form.querySelector('.dz-ani-range');
  function inputOf(key) { return form.querySelector('input[name="c[' + key + ']"]'); }
  function current() {
    var c = {};
    rows.forEach(function (r) { c[r.dataset.key] = norm(inputOf(r.dataset.key).value) || '#00000000'; });
    return c;
  }
  var saved = { c: current(), ani: aniIn.value };

  function paint() {
    var c = current();
    rows.forEach(function (r) {
      var k = r.dataset.key;
      pv.style.setProperty('--' + k, c[k]);
      r.querySelector('.dz-sw').style.setProperty('--c', c[k]);
    });
    pv.style.setProperty('--on-point', c.base);
    pv.style.setProperty('--line', c['text-op']);
    pv.style.setProperty('--ani', (parseInt(aniIn.value, 10) || 0) + 'ms');
    form.querySelectorAll('.dz-preset').forEach(function (p) {
      var pc = JSON.parse(p.dataset.colors);
      p.classList.toggle('on', Object.keys(pc).every(function (k) { return pc[k] === c[k]; }));
    });
  }

  rows.forEach(function (r) {
    var inp = inputOf(r.dataset.key);
    inp.addEventListener('input', function () { if (norm(inp.value)) { paint(); if (cp.key === r.dataset.key) cp.load(); } });
    inp.addEventListener('blur', function () { var v = norm(inp.value); if (v) inp.value = v; });
    r.querySelector('.dz-sw').addEventListener('click', function (e) { e.stopPropagation(); cp.open(r.dataset.key, e.currentTarget); });
  });
  aniIn.addEventListener('input', function () { aniRange.value = aniIn.value; paint(); });
  aniRange.addEventListener('input', function () { aniIn.value = aniRange.value; paint(); });

  form.querySelectorAll('.dz-preset').forEach(function (p) {
    p.addEventListener('click', function () {
      var pc = JSON.parse(p.dataset.colors);
      Object.keys(pc).forEach(function (k) { var i = inputOf(k); if (i) i.value = pc[k]; });
      paint(); cp.load();
      p.animate && p.animate([{ transform: 'scale(.97)' }, { transform: 'none' }], { duration: 200 });
    });
  });

  document.getElementById('dz-reset').addEventListener('click', function () {
    Object.keys(saved.c).forEach(function (k) { inputOf(k).value = saved.c[k]; });
    aniIn.value = aniRange.value = saved.ani;
    paint(); cp.load();
  });
  form.addEventListener('sent', function () { saved = { c: current(), ani: aniIn.value }; });

  /* ---------- 색상 피커 ---------- */
  var cp = (function () {
    var el = document.createElement('div');
    el.className = 'cp';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.innerHTML =
      '<div class="cp-head"><span class="lbl cp-var"></span><b class="cp-name"></b>' +
      '<button type="button" class="ghost sq" data-x title="닫기"><i class="ph ph-x"></i></button></div>' +
      '<div class="cp-sv"><span class="cp-dot"></span></div>' +
      '<div class="cp-slider cp-hue"><span class="cp-knob"></span></div>' +
      '<div class="cp-alpha-row lbl"><span>ALPHA</span><span class="cp-a-val"></span></div>' +
      '<div class="cp-slider cp-alpha"><span class="cp-knob"></span></div>' +
      '<div class="cp-row"><span class="cp-prev"></span><input class="cp-hex" maxlength="9" spellcheck="false" aria-label="헥스 코드">' +
      '<button type="button" class="sq ghost cp-drop" title="화면에서 색 따오기"><i class="ph ph-eyedropper"></i></button></div>' +
      '<div class="lbl">다른 토큰에서 가져오기</div><div class="cp-quick"></div>';
    document.body.appendChild(el);

    var sv = el.querySelector('.cp-sv'), dot = el.querySelector('.cp-dot');
    var hue = el.querySelector('.cp-hue'), hueK = hue.firstChild;
    var alp = el.querySelector('.cp-alpha'), alpK = alp.firstChild;
    var hexIn = el.querySelector('.cp-hex'), prev = el.querySelector('.cp-prev');
    var quick = el.querySelector('.cp-quick'), drop = el.querySelector('.cp-drop');
    var st = { h: 0, s: 0, v: 0, a: 255 }, api = { key: null }, anchor = null;
    if (!window.EyeDropper) drop.hidden = true;

    function commit() {
      var rgb = hsvToRgb(st.h, st.s, st.v), hex = toHex(rgb[0], rgb[1], rgb[2], st.a);
      inputOf(api.key).value = hex;
      draw(hex);
      paint();
    }
    function draw(hex) {
      el.style.setProperty('--h', Math.round(st.h));
      dot.style.left = st.s * 100 + '%';
      dot.style.top = (1 - st.v) * 100 + '%';
      hueK.style.left = st.h / 360 * 100 + '%';
      alpK.style.left = st.a / 255 * 100 + '%';
      alp.style.setProperty('--solid', hex.slice(0, 7));
      prev.style.setProperty('--c', hex);
      if (document.activeElement !== hexIn) hexIn.value = hex;
      el.querySelector('.cp-a-val').textContent = Math.round(st.a / 2.55) + '% · ' + hex.slice(7);
    }
    api.load = function () {
      if (!api.key) return;
      var hex = norm(inputOf(api.key).value);
      if (!hex) return;
      var c = toRgba(hex), hsv = rgbToHsv(c[0], c[1], c[2]);
      if (hsv[1] > 0 && hsv[2] > 0) st.h = hsv[0]; // 무채색이면 색상환 위치 유지
      st.s = hsv[1]; st.v = hsv[2]; st.a = c[3];
      draw(hex);
      quick.innerHTML = '';
      var cur = current();
      Object.keys(cur).forEach(function (k) {
        var b = document.createElement('button');
        b.type = 'button'; b.title = '--' + k + ' ' + cur[k];
        b.style.setProperty('--c', cur[k]);
        b.addEventListener('click', function () { inputOf(api.key).value = cur[k]; paint(); api.load(); });
        quick.appendChild(b);
      });
    };
    function place() {
      if (!anchor || window.innerWidth <= 720) { el.style.left = el.style.top = ''; return; }
      var r = anchor.getBoundingClientRect();
      var left = clamp(r.left + window.scrollX, 8, window.scrollX + document.documentElement.clientWidth - el.offsetWidth - 8);
      var top = r.bottom + window.scrollY + 6;
      if (r.bottom + el.offsetHeight + 12 > window.innerHeight) top = r.top + window.scrollY - el.offsetHeight - 6;
      el.style.left = left + 'px'; el.style.top = top + 'px';
    }
    api.open = function (key, btn) {
      if (api.key === key && !el.hidden) { api.close(); return; }
      document.querySelectorAll('.dz-sw.on').forEach(function (b) { b.classList.remove('on'); });
      btn.classList.add('on');
      api.key = key; anchor = btn;
      var row = btn.closest('.dz-row');
      el.querySelector('.cp-var').textContent = '--' + key;
      el.querySelector('.cp-name').textContent = row.querySelector('.dz-name b').textContent;
      el.hidden = false;
      api.load(); place();
    };
    api.close = function () {
      el.hidden = true; api.key = null;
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
      if (v) { inputOf(api.key).value = v; paint(); api.load(); }
    });
    hexIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); api.close(); } });
    drop.addEventListener('click', function () {
      new window.EyeDropper().open().then(function (r) {
        var c = toRgba(norm(r.sRGBHex));
        inputOf(api.key).value = toHex(c[0], c[1], c[2], st.a);
        paint(); api.load();
      }).catch(function () {});
    });
    el.querySelector('[data-x]').addEventListener('click', api.close);
    document.addEventListener('pointerdown', function (e) {
      if (!el.hidden && !el.contains(e.target) && !e.target.closest('.dz-sw')) api.close();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !el.hidden) api.close(); });
    window.addEventListener('resize', function () { if (!el.hidden) place(); });
    return api;
  })();

  paint();
})();
