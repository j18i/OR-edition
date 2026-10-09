/* 그리드 메인 — 시계, 이미지 띠 효과 */
(function () {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var clocks = document.querySelectorAll('.blk-clock');
  function tick() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    clocks.forEach(function (c) {
      var t = c.querySelector('.clk-t');
      if (t) t.innerHTML = (h % 12 || 12) + ':' + pad(m) + '<small>' + (h < 12 ? 'AM' : 'PM') + '</small>';
      // 눈금: 1칸 = 30분, 현재 시각이 가운데 바늘에 오도록
      var tr = c.querySelector('.clk-track');
      if (tr) tr.style.transform = 'translateX(' + (-((h * 60 + m) / 30) % 48 * 4 - 2) + 'px)';
    });
  }
  if (clocks.length) { tick(); setInterval(tick, 15000); }

  // 띠 효과: 그림 하나를 5조각으로
  document.querySelectorAll('.fx-strips[data-src]').forEach(function (s) {
    var src = s.dataset.src;
    for (var i = 0; i < 5; i++) {
      var sp = document.createElement('span');
      sp.style.backgroundImage = 'url("' + src.replace(/"/g, '') + '")';
      sp.style.backgroundPosition = (i * 25) + '% 50%';
      sp.style.backgroundSize = '500% 100%';
      s.appendChild(sp);
    }
  });
})();
