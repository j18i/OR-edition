/* 마우스 커서 그림 (관리 > 디자인 > 커서). core/design.php head_assets 가 종류마다 그림 주소(data-img 기본 · data-pointer · data-text · data-grab · data-wait · data-deny)와 data-size 를 넣음
   - CSS cursor: url() 은 GIF 를 첫 장면에 멈춰 보이고 크기도 128px 로 막히므로, 그림을 마우스에 붙여 따라다니게 함 (GIF 움직임 그대로)
   - 종류: 마우스 아래 요소가 원래 쓰려던 커서(CSS cursor)를 잠깐 읽어서 고름 (.cur-pr 동안만 커서 숨김을 풂). 요소마다 한 번 읽고 기억, 누르면 다시
   - 그 종류에 그림이 없으면 기본 그림, 기본도 없으면 원래 마우스 커서
   - 누르는 끝(핫스팟): 관리 화면에서 정한 값(data-hot-<종류> = "x,y", 그림 폭 · 높이 비율), 없으면 그림을 보고 자동
     (기본 · 누르는 곳 = 맨 위의 첫 칠한 점 — 화살표 · 손가락 끝, 나머지 = 칠한 부분의 가운데). 크기는 가로 px (세로는 비율대로)
   - 글 입력 칸: 글자 그림이 있으면 그 그림, 없으면 원래 글자 커서 · 창 안 페이지(iframe) 위에서는 그 페이지가 자기 커서를 그림
   - 마우스가 없는 기기(터치)에서는 켜지 않음 */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || !window.matchMedia || !matchMedia('(pointer:fine)').matches) return;
  var size = parseInt(me.getAttribute('data-size'), 10) || 32, SRC = {};
  var HOT = {}, AUTO = {};   // 종류 → [x, y] 비율 (정한 값) · 그림 주소 → [x, y] (자동으로 찾은 값)
  ['img', 'pointer', 'text', 'grab', 'wait', 'deny'].forEach(function (k) {
    var v = me.getAttribute('data-' + k);
    if (!v) return;
    SRC[k] = v;
    var h = (me.getAttribute('data-hot-' + k) || '').split(',').map(Number);
    if (h.length === 2 && h.every(function (n) { return n >= 0 && n <= 1; })) HOT[k] = h;
    var pre = new Image();
    pre.onload = function () { if (!AUTO[v]) AUTO[v] = autoHot(pre, k === 'img' || k === 'pointer'); };
    if (!/^(https?:)?\/\//.test(v) || v.indexOf(location.origin) === 0) pre.src = v; else AUTO[v] = k === 'img' || k === 'pointer' ? [0, 0] : [0.5, 0.5];   // 바깥 주소는 픽셀을 못 읽음
  });
  /** 그림에서 누르는 끝 찾기: tip = 맨 위의 첫 칠한 점, 아니면 칠한 부분의 가운데 */
  function autoHot(im, tip) {
    try {
      var w = im.naturalWidth, h = im.naturalHeight;
      if (!w || !h || w > 512 || h > 512) return tip ? [0, 0] : [0.5, 0.5];
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var g = c.getContext('2d'); g.drawImage(im, 0, 0);
      var d = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = -1, y1 = -1, tx = -1, ty = -1;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] < 128) continue;
        if (ty < 0) { tx = x; ty = y; }
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (ty < 0) return [0, 0];
      // 화살표 · 손가락: 맨 위 줄의 칠한 점 (그 줄에 여러 점이면 가장 왼쪽) — 테두리 바깥쪽 한 칸 안으로
      return tip ? [(tx + 0.5) / w, (ty + 0.5) / h] : [((x0 + x1 + 1) / 2) / w, ((y0 + y1 + 1) / 2) / h];
    } catch (e) { return tip ? [0, 0] : [0.5, 0.5]; }
  }
  if (!Object.keys(SRC).length) return;
  var root = document.documentElement;
  if (SRC.text) root.classList.add('cur-text');

  var TEXT = 'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]),textarea,select,[contenteditable=""],[contenteditable="true"]';
  // CSS 커서 이름 → 종류
  var KIND = { pointer: 'pointer', text: 'text', 'vertical-text': 'text', grab: 'grab', grabbing: 'grab', move: 'grab', 'all-scroll': 'grab', wait: 'wait', progress: 'wait', 'not-allowed': 'deny', 'no-drop': 'deny' };
  var img = new Image(), x = -100, y = -100, raf = 0, shown = false, cur = '', curKind = 'img', memo = new WeakMap();
  img.className = 'or-cursor';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.style.width = size + 'px';
  root.classList.add('or-cur');

  // 요소가 원래 쓰려던 커서: 그 요소와 위 요소들의 숨김만 잠깐 풀고 읽음 (cursor 는 물려받는 값이라 위까지)
  function kindOf(t) {
    if (!t || t.nodeType !== 1) return 'img';
    if (memo.has(t)) return memo.get(t);
    var chain = [], p = t;
    while (p && p.nodeType === 1) { chain.push(p); p = p.parentElement; }
    chain.forEach(function (e) { e.classList.add('cur-pr'); });
    var c = getComputedStyle(t).cursor.split(',').pop().trim();
    chain.forEach(function (e) { e.classList.remove('cur-pr'); });
    var k = KIND[c] || (c === 'auto' && t.closest(TEXT) ? 'text' : 'img');
    memo.set(t, k);
    return k;
  }
  // 자리는 translate 속성으로 (누를 때 줄이는 scale 이 transform 의 자리까지 줄여서 왼쪽 위로 튀던 것) → scale 은 마우스 끝을 기준으로
  function hotOf() { return HOT[SRC[curKind] === cur ? curKind : 'img'] || AUTO[cur] || [0, 0]; }
  function place() {
    raf = 0;
    var hs = hotOf(), w = img.offsetWidth || size, h = img.offsetHeight || size;
    img.style.translate = (x - hs[0] * w) + 'px ' + (y - hs[1] * h) + 'px';
    img.style.transformOrigin = (hs[0] * 100) + '% ' + (hs[1] * 100) + '%';   // 누를 때 작아지는 것도 누르는 끝을 기준으로
  }
  function show(on) { if (on !== shown) { shown = on; img.classList.toggle('on', on); } }
  function move(e) {
    x = e.clientX; y = e.clientY;
    var t = e.target;
    if (t && t.tagName === 'IFRAME') { show(false); return; }
    var k = kindOf(t), src = SRC[k] || SRC.img || '';
    // 글자 그림이 없으면 입력칸은 원래 글자 커서
    if (k === 'text' && !SRC.text && t.closest && t.closest(TEXT)) src = '';
    root.classList.toggle('cur-sys', !src);
    if (src && src !== cur) { cur = src; img.src = src; }
    curKind = SRC[k] === src ? k : 'img';
    show(!!src);
    if (!raf) raf = requestAnimationFrame(place);
  }
  function start() {
    document.body.appendChild(img);
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', function (e) { memo = new WeakMap(); move(e); img.classList.add('down'); }, { passive: true });
    addEventListener('pointerup', function (e) { memo = new WeakMap(); img.classList.remove('down'); move(e); }, { passive: true });
    document.addEventListener('mouseout', function (e) { if (!e.relatedTarget) show(false); });   // 창 밖으로
    addEventListener('blur', function () { show(false); });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
