/* 홈 위 창(sheet.js) 안에서 열린 페이지: 머리글·바닥글 숨김(.in-sheet), 홈으로 가는 링크는 창 닫기.
   로그인처럼 홈으로 돌아온 경우 창을 닫고 홈을 새로 고침. <head> 에서 바로 실행 (깜빡임 없게) */
(function () {
  'use strict';
  var fe = null;
  try { fe = window.frameElement; } catch (e) { return; }
  if (!fe || !fe.hasAttribute('data-sheet')) return;
  var P = window.parent;
  document.documentElement.classList.add('in-sheet');
  function isHome(u) {
    try { u = new URL(u, location.href); } catch (e) { return false; }
    if (u.origin !== location.origin) return false;
    var r = u.searchParams.get('r');
    return (!r || r === 'home') && !u.searchParams.has('b') && /\/(index\.php)?$/.test(u.pathname);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target || e.ctrlKey || e.metaKey) return;
    if (isHome(a.href)) { e.preventDefault(); P.ORSheet && P.ORSheet.close(false); return; }
    try { if (new URL(a.href, location.href).origin !== location.origin) a.target = '_blank'; } catch (x) {}
  }, true);
  // 창 안에서 무언가 저장하면(폼 전송) 창을 닫을 때 홈을 새로 고침 → 디자인·메뉴 등이 바로 반영
  // 창 안에서 처음 누르는 동작으로도 소리 켜기 (플레이어는 홈 앱에 있음)
  ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { try { P.ORMusic && P.ORMusic.gesture && P.ORMusic.gesture(); } catch (x) {} }, { capture: true, passive: true }); });
  function changed() { P.ORSheet && P.ORSheet.changed && P.ORSheet.changed(); }
  document.addEventListener('submit', function (e) {
    changed();
    // 로그인·가입·로그아웃: 다음 화면이 뜨는 즉시 홈을 새로 고침 (프사·권한·편집 단추가 바로 바뀌게)
    var a = (e.target && e.target.getAttribute('action')) || '';
    if (/[?&]r=(login|logout|register)\b/.test(a)) { try { sessionStorage.setItem('or-relog', '1'); } catch (x) {} }
  }, true);
  document.addEventListener('sent', changed, true);   // fetch 로 보내는 폼(data-send) 성공
  document.addEventListener('DOMContentLoaded', function () {
    var relog = false;
    try { relog = !!sessionStorage.getItem('or-relog'); sessionStorage.removeItem('or-relog'); } catch (x) {}
    // 로그인 실패로 같은 화면이 다시 뜬 경우(로그인 폼이 또 있음)는 그대로
    if (relog && !document.querySelector('form[action*="r=login"] input[type=password]')) { P.location.reload(); return; }
    var b = document.body.classList;
    // 저장·로그인 뒤 홈으로 돌아옴 → 창을 닫고 홈을 새로 (바뀐 것이 보이게)
    if (b.contains('home-room') || b.contains('home-grid')) P.ORSheet && P.ORSheet.close(true);
    else P.ORSheet && P.ORSheet.title(document.title);
  });
})();
