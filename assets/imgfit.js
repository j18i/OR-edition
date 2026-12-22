/*
 * 작게 보이는 그림을 깨지지 않게
 * 크롬은 칸에 맞춰 잘라 보이는(object-fit: cover) 큰 그림을 작게 줄일 때, 보이는 부분만 잘라 읽으면서 픽셀을 건너뜀 → 선이 끊기고 거칠어짐.
 * 그림 전체를 그릴 때는 부드럽게 줄이므로, 넘치는 부분까지 그리게 하고(overflow: visible) 칸 밖은 clip-path 로 가림.
 * - 원본 주소 · 크기 · 배치는 그대로. 바깥 주소 그림 · 움직이는 그림도 됨
 * - 하지 않는 것: 도트 그림(image-rendering: pixelated), 글쓰기 칸 안, 그림 자체에 그림자가 있는 것(clip-path 가 그림자를 자름), data-nofit
 */
(function () {
  'use strict';
  if (!window.ResizeObserver || !window.MutationObserver) return;
  var MIN = 1.35;   // 원본이 보이는 크기보다 이만큼 클 때부터
  function off(im) { if (im._fit) { im._fit = 0; im.style.overflow = ''; im.style.clipPath = ''; } }
  function fit(im) {
    var w = im.clientWidth, h = im.clientHeight;
    if (!im.complete || !im.naturalWidth || !w || !h) return;   // 아직 못 받음 · 숨어 있음 → load · 크기 변화 때 다시
    var cs = getComputedStyle(im), k = Math.max(w / im.naturalWidth, h / im.naturalHeight) * (window.devicePixelRatio || 1);
    if (k * MIN > 1 || cs.objectFit !== 'cover' || cs.boxShadow !== 'none' || /pixelated|crisp/.test(cs.imageRendering)
      || (!im._fit && cs.clipPath !== 'none') || im.hasAttribute('data-nofit') || im.closest('[contenteditable=""],[contenteditable="true"]')) { off(im); return; }
    im._fit = 1;
    im.style.overflow = 'visible';
    im.style.clipPath = 'inset(0 round ' + cs.borderRadius + ')';
  }
  var ro = new ResizeObserver(function (es) { es.forEach(function (e) { fit(e.target); }); });
  function add(n) {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'IMG') ro.observe(n);
    else n.querySelectorAll('img').forEach(function (i) { ro.observe(i); });
  }
  document.addEventListener('load', function (e) { if (e.target.tagName === 'IMG') fit(e.target); }, true);
  new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(add); }); }).observe(document.documentElement, { childList: true, subtree: true });
  add(document.documentElement);
})();
