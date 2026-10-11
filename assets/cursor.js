/* 마우스 커서 그림 (관리 > 디자인 > 커서). core/design.php head_assets 가 data-src · data-size 와 함께 넣음
   - CSS cursor: url() 은 GIF 를 첫 장면에 멈춰 보이고 크기도 128px 로 막히므로, 그림을 마우스에 붙여 따라다니게 함 (GIF 움직임 그대로)
   - 기준점은 그림의 왼쪽 위 (보통 화살표 끝). 크기는 가로 px (세로는 비율대로)
   - 글 입력 칸 위에서는 원래 글자 커서 · 창 안 페이지(iframe) 위에서는 그 페이지가 자기 커서를 그림
   - 마우스가 없는 기기(터치)에서는 켜지 않음 */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || !window.matchMedia || !matchMedia('(pointer:fine)').matches) return;
  var src = me.getAttribute('data-src'), size = parseInt(me.getAttribute('data-size'), 10) || 32;
  if (!src) return;

  var TEXT = 'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]),textarea,select,[contenteditable=""],[contenteditable="true"]';
  var img = new Image(), x = -100, y = -100, raf = 0, shown = false;
  img.className = 'or-cursor';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.style.width = size + 'px';
  img.onload = function () { document.documentElement.classList.add('or-cur'); };
  img.src = src;

  function place() { raf = 0; img.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
  function show(on) { if (on !== shown) { shown = on; img.classList.toggle('on', on); } }
  function move(e) {
    x = e.clientX; y = e.clientY;
    var t = e.target, typing = t && t.closest && t.closest(TEXT), frame = t && t.tagName === 'IFRAME';
    show(!typing && !frame);
    if (!raf) raf = requestAnimationFrame(place);
  }
  function start() {
    document.body.appendChild(img);
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', function (e) { move(e); img.classList.add('down'); }, { passive: true });
    addEventListener('pointerup', function () { img.classList.remove('down'); }, { passive: true });
    document.addEventListener('mouseout', function (e) { if (!e.relatedTarget) show(false); });   // 창 밖으로
    addEventListener('blur', function () { show(false); });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
