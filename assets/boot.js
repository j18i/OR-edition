/* 로딩 화면: 포인트 색으로 화면을 채우고 가운데 로고, 아래 로딩 막대 (로고는 관리 > 디자인 > 로고).
   그림을 다 받고(원룸 그림 포함) 화면이 연달아 부드럽게 그려질 때까지 가림 → 처음 몇 초의 버벅임을 덮음.
   새로 고칠 때도 같은 화면. 홈 위 창 안의 페이지에서는 쓰지 않음.
   <head> 에서 바로 실행 → 내용이 그려지기 전에 html.or-loading 으로 가림 (home.css) */
(function () {
  'use strict';
  var me = document.currentScript;
  try { if (window.frameElement && window.frameElement.hasAttribute('data-sheet')) return; } catch (e) {}
  var root = document.documentElement;
  root.classList.add('or-loading');
  var logo = {};
  try { logo = JSON.parse(me.getAttribute('data-logo') || '{}'); } catch (e) {}
  var t0 = Date.now(), box = null, bar = null, shown = 0, done = false;

  function build() {
    box = document.createElement('div');
    box.className = 'or-boot';
    box.setAttribute('role', 'progressbar');
    box.setAttribute('aria-label', '불러오는 중');
    var mark = document.createElement('div');
    mark.className = 'or-boot-logo';
    if (logo.img) {
      var im = document.createElement('img'); im.src = logo.img; im.alt = ''; im.setAttribute('style', logo.style || ''); mark.appendChild(im);
    } else {
      var t = document.createElement('span'); t.className = 'or-boot-t'; t.setAttribute('style', logo.style || '');
      (logo.lines || []).forEach(function (l) { var s = document.createElement('span'); s.textContent = l.t; t.appendChild(s); });
      mark.appendChild(t);
    }
    var track = document.createElement('div'); track.className = 'or-boot-bar';
    bar = document.createElement('i'); track.appendChild(bar);
    box.appendChild(mark); box.appendChild(track);
    document.body.appendChild(box);
    tick();
  }
  // 진행: 그림을 받는 비율 (원룸), 없으면 시간에 따라 천천히 → 다 받으면 끝까지 채우고 사라짐
  var loaded = false, stable = 0, smooth = 0, last = 0;
  window.addEventListener('load', function () { loaded = true; });
  function tick(now) {
    if (done) return;
    // 화면이 부드럽게 도는지: 프레임 사이가 34ms 안이면 +1, 끊기면 0부터
    if (now) { smooth = last && now - last < 34 ? smooth + 1 : 0; last = now; }
    var L = window.OrRoom && window.OrRoom.load, p = 1 - Math.exp(-(Date.now() - t0) / 1600);
    if (L && L.total) p = Math.max(p * 0.5, L.done / L.total * 0.95);
    var ready = loaded && (!L || L.done >= L.total) && smooth >= 12;
    stable = ready ? stable + 1 : 0;
    shown = Math.max(shown, Math.min(0.95, p));
    bar.style.width = (shown * 100).toFixed(1) + '%';
    if (stable > 3 || Date.now() - t0 > 9000) finish(); else requestAnimationFrame(tick);
  }
  function finish() {
    done = true;
    bar.style.width = '100%';
    setTimeout(function () {
      box.classList.add('out');
      root.classList.remove('or-loading');
      setTimeout(function () { box.remove(); }, 700);
    }, 260);
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
