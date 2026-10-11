/* 견본 효과 팩 — 비눗방울. 효과 id = '팩 id.key' 로 등록 (assets/fx.js)
   host 가 없으면 화면 전체, 있으면 그 상자 안(관리자 미리보기). 홈 위 창 안의 페이지에는 fx.js 가 띄우지 않음 */
(function () {
  'use strict';
  if (!window.ORFx) return;
  ORFx.define('sample-fx.bubbles', function (host, opts) {
    var layer = document.createElement('div'), n = opts && opts.preview ? 8 : (innerWidth < 640 ? 14 : 24), html = '';
    layer.className = 'bb-layer' + (host ? ' in' : '');
    layer.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < n; i++) {
      html += '<i style="--x:' + (Math.random() * 100).toFixed(1) + '%;--s:' + (8 + Math.random() * 22).toFixed(0) + 'px;--d:' + (8 + Math.random() * 10).toFixed(1) + 's;animation-delay:-' + (Math.random() * 18).toFixed(1) + 's"></i>';
    }
    layer.innerHTML = html;
    (host || document.body).appendChild(layer);
  });
})();
