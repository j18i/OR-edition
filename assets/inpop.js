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
  function changed() { P.ORSheet && P.ORSheet.changed && P.ORSheet.changed(); }
  document.addEventListener('submit', changed, true);
  document.addEventListener('sent', changed, true);   // fetch 로 보내는 폼(data-send) 성공
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.body.classList;
    // 저장·로그인 뒤 홈으로 돌아옴 → 창을 닫고 홈을 새로 (바뀐 것이 보이게)
    if (b.contains('home-room') || b.contains('home-grid')) P.ORSheet && P.ORSheet.close(true);
    else P.ORSheet && P.ORSheet.title(document.title);
  });
})();
