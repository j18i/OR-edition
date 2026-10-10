/* 홈 위 창 — 홈에서는 다른 페이지로 옮겨 가지 않고 모든 것이 이 창 안에서 (미니 코지룸)
   - 사이트 안 링크(메뉴·로그인·내 정보·가구·블록…)를 누르면 창 안에 그 페이지를 띄움 (iframe: 글쓰기·저장도 창 안에서)
   - 창 크기는 가운데 기둥(앱 화면 폭)에 맞춤, 관리 화면만 화면 전체
   - 창 안 페이지는 assets/inpop.js 가 머리글·바닥글을 숨기고, 홈으로 가면 창을 닫음
   - 뒤로 가기 · Esc · 닫기 단추로 닫힘 */
(function () {
  'use strict';
  if (window.ORSheet) return;
  var box = null, frame = null, ttl = null, pushed = false, reloadOnClose = false, dirty = false;

  function build() {
    box = document.createElement('div');
    box.className = 'sheet';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<div class="sheet-card"><div class="sheet-bar"><span class="sheet-dot" aria-hidden="true"></span><b class="sheet-t"></b>' +
      '<button type="button" class="sq sheet-b" data-sh="back" title="뒤로"><i class="ph ph-arrow-left"></i><span class="sr">뒤로</span></button>' +
      '<button type="button" class="sq sheet-b" data-sh="x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button></div>' +
      '<p class="sheet-load lbl" aria-hidden="true">LOADING<span class="blink">_</span></p></div>';
    document.body.appendChild(box);
    ttl = box.querySelector('.sheet-t');
    box.addEventListener('click', function (e) {
      if (e.target === box) { close(false); return; }
      var b = e.target.closest('[data-sh]'); if (!b) return;
      if (b.dataset.sh === 'x') close(false);
      if (b.dataset.sh === 'back') { try { frame && frame.contentWindow.history.back(); } catch (x) {} }
    });
  }
  // 창 화면은 열 때마다 새로 만듦 → 전에 보던 페이지가 잠깐 비치지 않음. 다 뜨면 그때 보여 줌
  function newFrame(url) {
    if (frame) frame.remove();
    var f = frame = document.createElement('iframe');
    f.className = 'sheet-f'; f.setAttribute('data-sheet', ''); f.title = '창';
    box.classList.add('loading');
    f.addEventListener('load', function () {
      if (f !== frame) return;
      try { if (f.contentWindow.location.href === 'about:blank') return; } catch (x) {}
      box.classList.remove('loading');
      try { setTitle(f.contentDocument.title); } catch (x) {}
    });
    f.src = url;
    box.querySelector('.sheet-card').appendChild(f);
  }
  function dropFrame() { if (frame) { frame.remove(); frame = null; } }
  // 처음 연 페이지는 누른 메뉴 이름 그대로, 창 안에서 다른 페이지로 가면 그 페이지 제목
  var first = '', firstT = '';
  function setTitle(t) {
    var here = ''; try { here = frame ? frame.contentWindow.location.href : ''; } catch (x) {}
    ttl.textContent = here === first && firstT ? firstT : String(t || '').split(' · ')[0];
  }
  // 뮤직 플레이어(바깥 틀)는 창이 떠 있는 동안 창 뒤로
  function cover(on) { try { var M = window.parent !== window && window.parent.ORMusic; if (M && M.cover) M.cover(on); } catch (e) {} }
  function open(url, title, wide) {
    if (!box) build();
    first = new URL(url, location.href).href; firstT = title || '';
    box.classList.toggle('wide', !!wide);
    ttl.textContent = title || '';
    newFrame(url);
    box.hidden = false;
    document.documentElement.classList.add('sheet-open');
    cover(true);
    if (!pushed) { try { history.pushState({ sheet: 1 }, ''); pushed = true; } catch (x) {} }
    box.querySelector('[data-sh=x]').focus();
  }
  function close(reload) {
    reload = reload || dirty; dirty = false;
    if (!box || box.hidden) { if (reload) location.reload(); return; }
    box.hidden = true;
    document.documentElement.classList.remove('sheet-open');
    cover(false);
    dropFrame();
    if (pushed) { pushed = false; reloadOnClose = !!reload; try { history.back(); } catch (x) {} return; }
    if (reload) location.reload();
  }
  window.addEventListener('popstate', function () {
    if (pushed && box && !box.hidden) { pushed = false; box.hidden = true; document.documentElement.classList.remove('sheet-open'); cover(false); dropFrame(); if (dirty) { dirty = false; reloadOnClose = true; } }
    if (reloadOnClose) { reloadOnClose = false; location.reload(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box && !box.hidden) close(false); });
  // 관리 화면(창 안이든 다른 탭이든)에서 저장하면: 디자인 CSS 는 바로 새로 받고, 나머지(메뉴·배치)는 창을 닫을 때 / 창이 없으면 바로 새로 고침
  function restyle() {
    document.querySelectorAll('link[rel=stylesheet][href*="r=css"]').forEach(function (l) {
      var u = new URL(l.href, location.href); u.searchParams.set('v', Date.now().toString(36));
      var n = l.cloneNode(); n.href = u.href; n.onload = function () { l.remove(); }; l.after(n);
    });
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== 'or-site-ver') return;
    if (box && !box.hidden) { dirty = true; restyle(); } else location.reload();
  });
  window.ORSheet = { open: open, close: close, changed: function () { dirty = true; restyle(); }, title: function (t) { if (ttl) setTitle(t); } };

  // 홈 화면의 사이트 안 링크 → 창으로 (홈·로그아웃·새 창·내려받기·바깥 링크는 그대로)
  function internal(href) { try { var u = new URL(href, location.href); return u.origin === location.origin ? u : null; } catch (e) { return null; } }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    if (a.closest('.sheet')) return;
    var u = internal(a.href); if (!u) return;
    var r = u.searchParams.get('r');
    if (!r || r === 'home' || r === 'logout' || (u.hash && u.pathname === location.pathname && u.search === location.search)) return;
    e.preventDefault();
    open(u.href, a.getAttribute('title') || a.textContent.trim(), r === 'admin');
  });
})();
