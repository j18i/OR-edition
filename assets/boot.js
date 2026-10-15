/* 로딩 화면: 포인트 색으로 화면을 채우고 가운데 로고, 아래 로딩 막대 (로고는 관리 > 디자인 > 로고).
   그림을 다 받고(원룸 그림 포함) 화면이 연달아 부드럽게 그려질 때까지 가림 → 처음 몇 초의 버벅임을 덮음.
   새로 고칠 때도 같은 화면. 홈 위 창 안의 페이지에서는 쓰지 않음.
   <head> 에서 바로 실행 → 내용이 그려지기 전에 html.or-loading 으로 가림 (home.css) */
(function () {
  'use strict';
  var me = document.currentScript;
  // 창이 떠 있을 때 메인 화면 멈춤 방식 (fx.js rest · room.js idle 이 봄)
  try { document.documentElement.setAttribute('data-pause', me.getAttribute('data-pause') || 'cover'); } catch (e) {}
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
  // 끝나는 때: ① 페이지 · 글꼴을 다 받음 ② (홈이면) 홈 앱이 방 · 판을 처음 다 그림 — 'load' 는 앱이 그리기 전에 끝나므로 따로 기다림
  // ③ 원룸 그림을 다 받음 ④ 그 뒤 화면이 0.5초 넘게 끊기지 않고 돎 ⑤ 브라우저가 쉬는 틈(할 일 없음)이 옴 ⑥ 적어도 0.9초는 보임. 늦어도 12초면 걷음
  var wantHome = me.getAttribute('data-wait') === 'home';
  var loaded = false, fonts = !document.fonts, home = !wantHome, stable = 0, smooth = 0, last = 0, idle = false;
  // 쉬는 틈: requestIdleCallback 이 제때(1초 안) 남은 시간과 함께 오면 (움직이는 화면은 프레임 사이의 짧은 틈) true, 프레임이 끊기면 다시 기다림 (없는 브라우저는 늘 true)
  var ric = window.requestIdleCallback, askIdle = function () { if (!ric) { idle = true; return; } ric(function (d) { idle = !d.didTimeout && d.timeRemaining() > 2; if (!idle && !done) askIdle(); }, { timeout: 1000 }); };
  askIdle();
  window.addEventListener('load', function () { loaded = true; smooth = 0; });
  if (document.fonts) document.fonts.ready.then(function () { fonts = true; });
  var homeDone = function () { if (!home) { home = true; smooth = 0; } };   // 다 그린 다음부터 다시 셈 (그리자마자 무거운 일이 몰림)
  document.addEventListener('room:ready', homeDone);
  window.addEventListener('or-home-ready', homeDone);
  window.addEventListener('load', function () { setTimeout(homeDone, 4000); });   // 알림을 보내지 않는 홈(앱 없이 그린 판 등)은 받은 뒤 4초까지만
  function tick(now) {
    if (done) return;
    // 화면이 부드럽게 도는지: 프레임 사이가 34ms 안이면(30fps 기기도 됨) +1, 끊기면 0부터 (+ 쉬는 틈도 다시)
    if (now) { if (last && now - last < 34) smooth++; else { if (last && idle) { idle = false; askIdle(); } smooth = 0; } last = now; }
    var L = window.OrRoom && window.OrRoom.load, age = Date.now() - t0, p = 1 - Math.exp(-age / 2400);
    if (L && L.total) p = Math.max(p * 0.6, L.done / L.total * 0.9);
    if (!home) p = Math.min(p, 0.7);   // 앱이 다 그리기 전에는 막대를 끝까지 채우지 않음
    var ready = loaded && fonts && home && (!L || L.done >= L.total) && smooth >= 30 && idle && age > 900;
    stable = ready ? stable + 1 : 0;
    shown = Math.max(shown, Math.min(0.95, p));
    bar.style.width = (shown * 100).toFixed(1) + '%';
    if (stable > 6 || age > 12000) finish(); else requestAnimationFrame(tick);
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
