/* 그리드 메인 — 시계(1초마다), 캘린더, 디데이, 슬라이더, 이미지 띠 효과 */
(function () {
  'use strict';
  // 홈 앱(React)은 블록 HTML 을 넣은 뒤 ORHome.init(그 상자) 를 부름 (편집으로 판을 다시 그리면 또 부름). 예전 화면은 처음에 문서 전체로
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  /* ---------- 좁은 화면에서 넘치는 블록은 아래로 ----------
     한 칸이 너무 좁아지면(90px 미만) 들어가는 열 수로 다시 배치: 블록 폭은 그 열 수까지, 위→아래·왼→오른 순서로 채움 */
  // 보기: 0 = 설정한 배치, 1 = 가로로 펼침(화면 폭 전체, 아래 블록이 옆으로), -1 = 좁게(모바일처럼 2열)
  var GZ = 0, started = false;
  try { GZ = +(sessionStorage.getItem('or-gz') || 0) || 0; } catch (e) {}
  function setGz(z) {
    GZ = Math.max(-1, Math.min(1, z));
    try { sessionStorage.setItem('or-gz', String(GZ)); } catch (e) {}
    document.body.classList.toggle('gz-wide', GZ > 0);
    document.body.classList.toggle('gz-narrow', GZ < 0);
    flow();
  }
  function flow() {
    document.querySelectorAll('.bento-wrap').forEach(function (w) {
      delete w._wb; w.classList.toggle('wb-on', !!wbGeo(w));   // 창 단추가 있는 위젯 테마 (CSS --wb)
      var g = w.querySelector('.bento'); if (!g) return;
      // 배치 편집 중에는 설정한 배치 그대로 (홈 앱의 그리드 편집기)
      if (w.classList.contains('gl-on')) { w.classList.remove('bento-flow'); return; }
      var cs = getComputedStyle(g), cols = parseInt(cs.getPropertyValue('--cols'), 10) || 4, gap = parseFloat(cs.getPropertyValue('--gap')) || 0;
      var fit = Math.max(2, Math.floor((w.clientWidth + gap) / (90 + gap)));
      var on = fit < cols && window.innerWidth > 640;   // 640 이하는 CSS 가 2열로 따로 처리
      if (GZ > 0) { fit = Math.max(cols, Math.floor((w.clientWidth + gap) / (120 + gap))); on = fit > cols || on; }
      if (GZ < 0) { fit = 2; on = true; }
      w.classList.toggle('bento-flow', on);
      g.style.setProperty('--fc', fit);
      g.querySelectorAll('.blk').forEach(function (b) { b.style.setProperty('--wf', Math.min(parseInt(b.style.getPropertyValue('--w'), 10) || 1, fit)); });
    });

    winFit();
    winRows();
    var mx = document.querySelector('.blk.w-max');
    if (mx) maxFit(mx);
  }
  /* 윈도우 테마 제목줄: 글자가 단추(□ _ ×) 자리까지 오면 단추를 숨김 (.wb-off) — 단추가 글자를 덮지 않게 */
  function winFit() {
    document.querySelectorAll('.wb-on .blk-h').forEach(function (h) {
      var g = wbGeo(h.closest('.bento-wrap'));
      if (!g) return;
      var cs = getComputedStyle(h), gap = parseFloat(cs.columnGap) || 0, need = parseFloat(cs.paddingLeft) || 0, n = 0;
      Array.prototype.forEach.call(h.children, function (c) { if (getComputedStyle(c).display === 'none') return; need += c.scrollWidth; n++; });
      need += gap * Math.max(0, n - 1);
      h.classList.toggle('wb-off', need > h.clientWidth - (g.w + g.bar[0] + 6));
    });
  }

  /* ---------- 시계: 눈금자 / 아날로그 / 디지털 (문서 안의 시계를 1초마다 한꺼번에) ---------- */
  function tick() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
    document.querySelectorAll('.blk-clock').forEach(function (c) {
      var t = c.querySelector('.clk-t');
      var dig = c.querySelector('.clk-s');
      if (t) t.innerHTML = (h % 12 || 12) + '<span class="clk-colon">:</span>' + pad(m) + (dig ? '<small>' + pad(s) + '</small>' : '') + '<small>' + (h < 12 ? 'AM' : 'PM') + '</small>';
      var dd = c.querySelector('.clk-d');
      if (dd) dd.textContent = DAYS[d.getDay()] + ' ' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
      // 눈금: 1칸 = 30분, 현재 시각이 가운데 바늘에 오도록
      var tr = c.querySelector('.clk-track');
      if (tr) tr.style.transform = 'translateX(' + (-((h * 60 + m) / 30) % 48 * 4 - 2) + 'px)';
      // 아날로그: 바늘 각도. 초침은 한 칸씩 똑딱 (59 → 0 에서 거꾸로 돌지 않게 누적 각도)
      var a = c.querySelector('.clk-a');
      if (a) {
        var turns = a._t || 0;
        if (a._s != null && s < a._s) turns++;
        a._t = turns; a._s = s;
        a.style.setProperty('--h', ((h % 12) * 30 + m / 2) + 'deg');
        a.style.setProperty('--m', (m * 6 + s / 10) + 'deg');
        a.style.setProperty('--s', (turns * 360 + s * 6) + 'deg');
      }
      if (dig) dig.style.setProperty('--p', (s / 59).toFixed(3));
    });
    if (!tick.fit) { tick.fit = true; winFit(); }   // 시계 날짜가 처음 들어간 뒤 한 번 더 잼
  }

  // 처음 한 번: 보기 단추 · 화면 크기 · 시계 타이머
  /* ---------- 윈도우 테마: 제목줄의 □ _ × 단추 (그림은 CSS 가상 요소라 누른 자리로 어느 단추인지 가림) ----------
     _ = 접기(제목줄만) · □ = 크게(화면 위에 띄움, 다시 누르거나 Esc · 바깥을 누르면 돌아옴) · × = 닫기(이번 방문 동안) */
  // 단추 자리는 위젯 테마 CSS 의 --wb 로 받음 (엔진 테마 · 팩 테마 같은 방식):
  //   "묶음폭 높이 제목줄오른쪽 제목줄위 블록오른쪽 블록위 동작:왼쪽:폭 …"  예) "50 14 2 2 5 5 min:0:16 max:16:16 close:34:16"
  function wbGeo(wrap) {
    if (!wrap) return null;
    if (wrap._wb !== undefined) return wrap._wb;
    var v = getComputedStyle(wrap).getPropertyValue('--wb').replace(/["']/g, '').trim().split(/\s+/), n = v.slice(0, 6).map(Number);
    if (v.length < 7 || n.some(isNaN)) return (wrap._wb = null);
    return (wrap._wb = { w: n[0], h: n[1], bar: [n[2], n[3]], blk: [n[4], n[5]], btn: v.slice(6).map(function (x) { var p = x.split(':'); return [+p[1], +p[2], p[0]]; }) });
  }
  var shut = {};
  try { shut = JSON.parse(sessionStorage.getItem('or-wclose') || '{}') || {}; } catch (e) {}
  function wbHit(e) {
    var blk = e.target.closest && e.target.closest('.wb-on .blk');
    if (!blk || blk.classList.contains('blk-clear') || blk.closest('.ge-on')) return null;
    var g = wbGeo(blk.closest('.bento-wrap'));
    if (!g) return null;
    var head = blk.querySelector(':scope > .blk-h'), onHead = head && head.offsetParent !== null && getComputedStyle(head).display !== 'none';
    if (onHead && head.classList.contains('wb-off')) return null;   // 단추를 숨긴 제목줄
    var el = onHead ? head : blk, pos = onHead ? g.bar : g.blk, r = el.getBoundingClientRect();
    var x0 = r.left + el.clientLeft + el.clientWidth - pos[0] - g.w, y0 = r.top + el.clientTop + pos[1];
    var x = e.clientX - x0, y = e.clientY - y0;
    if (y < 0 || y > g.h || x < 0 || x > g.w) return null;
    for (var i = 0; i < g.btn.length; i++) if (x >= g.btn[i][0] && x <= g.btn[i][0] + g.btn[i][1]) return { blk: blk, act: g.btn[i][2] };
    return null;
  }
  var dim = null;
  function wbMax(blk, on) {
    var cur = document.querySelector('.blk.w-max');
    if (cur && cur !== blk) wbMax(cur, false);
    blk.classList.toggle('w-max', on);
    var wrap = blk.closest('.bento-wrap');
    if (on) maxFit(blk);
    if (wrap) wrap.classList.toggle('has-max', on);
    if (on && !dim) {
      dim = document.createElement('div');
      dim.className = 'w-dim';
      dim.addEventListener('click', function () { var m = document.querySelector('.blk.w-max'); if (m) wbMax(m, false); });
      (wrap || document.body).appendChild(dim);   // 판과 같은 쌓임 맥락 안에 (다른 블록은 덮고, 크게 본 블록은 그 위)
    } else if (!on && dim) { dim.remove(); dim = null; }
  }
  function wbClose(blk) {
    var id = blk.dataset.bi;
    if (blk.classList.contains('w-max')) wbMax(blk, false);
    blk.classList.add('w-out');
    var hide = function () { blk.classList.add('w-x'); };
    blk.addEventListener('animationend', hide, { once: true });
    setTimeout(hide, 1500);   // 움직임을 끈 경우
    if (id != null) { shut[id] = 1; try { sessionStorage.setItem('or-wclose', JSON.stringify(shut)); } catch (e) {} }
    restBtn(blk.closest('.bento-wrap'));
  }
  // 크게 본 창: 판(.bento-wrap)의 가로 자리 안에서만
  function maxFit(blk) {
    var wrap = blk.closest('.bento-wrap'); if (!wrap) return;
    var r = wrap.getBoundingClientRect();
    blk.style.setProperty('--mx-l', Math.max(8, r.left) + 'px');
    blk.style.setProperty('--mx-w', Math.min(r.width, window.innerWidth - 16) + 'px');
  }
  // 닫은 창이 하나라도 있으면 판 위에 [ 닫힌 창 복구 ] — 누르면 모두 다시 나타남
  function restBtn(wrap) {
    if (!wrap) return;
    var any = !!wrap.querySelector('.blk.w-x, .blk.w-out'), row = wrap.querySelector(':scope > .w-rest-row');
    if (!any) { if (row) { row.classList.remove('on'); setTimeout(function () { row.remove(); }, 400); } return; }
    if (row) return;
    row = document.createElement('div');
    row.className = 'w-rest-row';
    row.innerHTML = '<div><button type="button" class="btn ghost w-rest" title="닫은 창을 모두 다시 보이기">[ 닫힌 창 복구 ]</button></div>';
    wrap.insertBefore(row, wrap.firstChild);
    requestAnimationFrame(function () { requestAnimationFrame(function () { row.classList.add('on'); }); });
    row.querySelector('button').addEventListener('click', function () {
      wrap.querySelectorAll('.blk.w-x, .blk.w-out').forEach(function (b) { b.classList.remove('w-x', 'w-out'); delete shut[b.dataset.bi]; });
      try { sessionStorage.setItem('or-wclose', JSON.stringify(shut)); } catch (e) {}
      restBtn(wrap); winRows();
    });
  }
  /* 접은 창이 있으면 판을 다시 정렬: 접혀서 빈 높이만큼, 그 아래(같은 열) 블록이 위로 올라옴 (--wy, translate)
     위에서부터 블록마다 '그 열들에서 위가 비어 생긴 높이' 중 가장 작은 만큼 올림 → 아래 블록은 그만큼을 물려받음
     좁은 판(자동 배치 · 모바일)은 CSS 가 접힌 창을 한 줄로 */
  function winRows() {
    document.querySelectorAll('.bento-wrap').forEach(function (w) {
      var g = w.querySelector('.bento'); if (!g) return;
      var all = Array.prototype.slice.call(g.querySelectorAll(':scope > .blk'));
      all.forEach(function (b) { b.style.removeProperty('--wy'); });
      if (!w.querySelector('.blk.w-min') || w.classList.contains('bento-flow') || w.classList.contains('gl-on') || window.innerWidth <= 640) return;
      var cs = getComputedStyle(g), row = parseFloat(cs.gridAutoRows) || 120, gap = parseFloat(cs.rowGap) || 0;
      var cols = parseInt(cs.getPropertyValue('--cols'), 10) || 4, freed = [];
      for (var c = 0; c <= cols; c++) freed.push(0);
      var num = function (b, k, d) { return parseInt(b.style.getPropertyValue(k), 10) || d; };
      all.filter(function (b) { return !b.classList.contains('w-x'); })
        .map(function (b) { return { el: b, x: num(b, '--x', 1), y: num(b, '--y', 1), w: num(b, '--w', 1), h: num(b, '--h', 1) }; })
        .sort(function (a, b) { return a.y - b.y || a.x - b.x; })
        .forEach(function (b) {
          var s = Infinity, c;
          for (c = b.x; c < b.x + b.w && c <= cols; c++) s = Math.min(s, freed[c]);
          if (!isFinite(s)) s = 0;
          if (s) b.el.style.setProperty('--wy', String(Math.round(s)));
          var add = b.el.classList.contains('w-min') ? Math.max(0, b.h * row + (b.h - 1) * gap - b.el.offsetHeight) : 0;
          for (c = b.x; c < b.x + b.w && c <= cols; c++) freed[c] = s + add;
        });
    });
  }

  // 이번 방문에 닫은 블록은 다시 그려도 닫힌 채로
  function wbRestore(root) {
    (root || document).querySelectorAll('.wb-on .blk[data-bi]').forEach(function (b) { if (shut[b.dataset.bi]) b.classList.add('w-x'); });
    document.querySelectorAll('.bento-wrap').forEach(restBtn);
  }

  function start() {
    if (started) return;
    started = true;
    // 윈도우 단추: 누른 자리가 단추면 그 동작만 하고 블록 안의 링크 · 이동은 막음
    document.addEventListener('click', function (e) {
      var hit = wbHit(e);
      if (!hit) return;
      e.preventDefault(); e.stopPropagation();
      if (hit.act === 'min') { if (hit.blk.classList.contains('w-max')) wbMax(hit.blk, false); hit.blk.classList.toggle('w-min'); winRows(); }
      else if (hit.act === 'max') { hit.blk.classList.remove('w-min'); wbMax(hit.blk, !hit.blk.classList.contains('w-max')); }
      else wbClose(hit.blk);
    }, true);
    // 단추 위에서는 손가락 커서
    document.addEventListener('mousemove', function (e) {
      var b = e.target.closest && e.target.closest('.wb-on .blk');
      if (b) b.classList.toggle('wb-hot', !!wbHit(e));
    }, { passive: true });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var m = document.querySelector('.blk.w-max'); if (m) wbMax(m, false); } });
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-gz]');
      if (!b) return;
      var z = b.dataset.gz;
      if (z === 'in') setGz(GZ + 1);
      else if (z === 'out') setGz(GZ - 1);
      else if (z === 'home') setGz(0);
      else if (z === 'admin') { if (window.ORSheet) ORSheet.open(b.dataset.href, '홈페이지 관리자', true); else location.href = b.dataset.href; }
    });
    window.addEventListener('resize', flow);
    setGz(GZ);
    // 다음 정각 초에 맞춰 1초마다
    setTimeout(function () { tick(); setInterval(tick, 1000); }, 1000 - new Date().getMilliseconds());
  }

  function init(root) {
  start();
  flow();
  wbRestore(root);   // flow 가 창 단추 테마(.wb-on)를 표시한 다음에
  tick();

  /* ---------- 이웃: 사이트 아이콘이 없으면 숨김 · 지난번 방문 뒤 올라온 글에 '새 글' 점 ---------- */
  function nbFav(box) {
    box.querySelectorAll('img[data-fav]').forEach(function (im) {
      if (im.dataset.favOn) return;
      im.dataset.favOn = '1';
      var bad = function () { im.remove(); };
      if (im.complete && !im.naturalWidth) bad(); else im.addEventListener('error', bad);
    });
  }
  var NB_SEEN = 'or-nb-seen', nbSeen = null;
  try { nbSeen = +localStorage.getItem(NB_SEEN) || 0; } catch (e) { nbSeen = 0; }
  function nbMark(ul) {
    if (!nbSeen) return;   // 처음 온 사람은 표시 없이 지금부터 셈
    ul.querySelectorAll('time[datetime]').forEach(function (t) {
      var d = Date.parse(t.getAttribute('datetime'));
      if (d && d > nbSeen) t.closest('li').classList.add('nb-new');
    });
  }
  if (!window.__orNbSeenSet) {
    window.__orNbSeenSet = true;
    var nbSave = function () { try { localStorage.setItem(NB_SEEN, String(Date.now())); } catch (e) { /* 그대로 */ } };
    addEventListener('pagehide', nbSave);
    document.addEventListener('visibilitychange', function () { if (document.hidden) nbSave(); });
  }
  root.querySelectorAll('[data-nb]').forEach(function (ul) { nbFav(ul); nbMark(ul); });
  root.querySelectorAll('.nb-g').forEach(nbFav);

  /* ---------- 이웃 새 글: 모아 둔 목록이 오래됐으면 새로 받아 다시 그림 (화면은 기다리지 않음) ---------- */
  root.querySelectorAll('[data-nb][data-stale]').forEach(function (ul) {
    ul.removeAttribute('data-stale');
    fetch('./?r=api&a=nb&n=' + encodeURIComponent(ul.dataset.nb || '6'), { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !j.data || !j.data.items.length) return;
        ul.textContent = '';
        j.data.items.forEach(function (it) {
          var li = document.createElement('li'), a = document.createElement('a'), n = document.createElement('span'), t = document.createElement('span'), tm = document.createElement('time');
          a.href = /^https?:\/\//i.test(it.url) ? it.url : '#';
          a.target = '_blank'; a.rel = 'noopener noreferrer';
          n.className = 'nb-n';
          if (it.fav) { var fi = document.createElement('img'); fi.src = it.fav; fi.alt = ''; fi.loading = 'lazy'; fi.referrerPolicy = 'no-referrer'; fi.dataset.fav = ''; n.append(fi); }
          n.append(it.name);
          t.className = 'nb-t'; t.textContent = it.title;
          tm.dateTime = it.iso; tm.textContent = it.date;
          a.append(n, t); li.append(a, tm); ul.append(li);
        });
        nbFav(ul); nbMark(ul);
      })
      .catch(function () { /* 다음에 */ });
  });

  /* ---------- 메뉴 (접고 펴는 목록): 머리줄을 누르면 목록을 접음 → 창이 머리줄 높이로 ---------- */
  root.querySelectorAll('[data-mn-fold]').forEach(function (b) {
    if (b.dataset.mnOn) return;
    b.dataset.mnOn = '1';
    var blk = b.closest('.blk');
    var set = function (shut) {
      blk.classList.toggle('mn-shut', shut);
      b.setAttribute('aria-expanded', shut ? 'false' : 'true');
    };
    try { if (sessionStorage.getItem('or-mn-shut') === '1') set(true); } catch (e) { /* 그대로 */ }
    b.addEventListener('click', function () {
      var shut = !blk.classList.contains('mn-shut');
      set(shut);
      try { sessionStorage.setItem('or-mn-shut', shut ? '1' : '0'); } catch (e) { /* 그대로 */ }
    });
  });

  /* ---------- 캘린더: 이번 달 + 일정 점, 앞뒤 달 넘기기 ---------- */
  root.querySelectorAll('.blk-calendar').forEach(function (blk) {
    var body = blk.querySelector('[data-events]'), g = blk.querySelector('.cal-g'), list = blk.querySelector('.cal-ev'), title = blk.querySelector('.cal-m');
    var ev; try { ev = JSON.parse(body.dataset.events || '[]'); } catch (e) { ev = []; }
    var wr; try { wr = JSON.parse(body.dataset.days || '{}') || {}; } catch (e) { wr = {}; }   // 글을 쓴 날 {Y-m-d: 글 수}
    var picked = '';   // 누른 날 (그날 쓴 글 · 끝낸 할 일 · 일정을 아래 목록에)
    var now = new Date(), cur = new Date(now.getFullYear(), now.getMonth(), 1);
    // "2026-10-12" = 그날 한 번, "10-12" = 매년
    function on(y, mo, day) {
      return ev.filter(function (e) {
        var p = e.d.split('-').map(Number);
        if (p.length === 2) p.unshift(y);
        return p[0] === y && p[1] === mo + 1 && p[2] === day;
      });
    }
    function draw() {
      var y = cur.getFullYear(), mo = cur.getMonth(), first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate();
      title.textContent = y + '. ' + pad(mo + 1);
      g.innerHTML = '';
      var items = [];
      for (var i = 0; i < first; i++) g.appendChild(document.createElement('span'));
      for (var day = 1; day <= n; day++) {
        var c = document.createElement('span'), es = on(y, mo, day);
        c.textContent = day;
        if (y === now.getFullYear() && mo === now.getMonth() && day === now.getDate()) c.className = 'today';
        if (es.length) {
          c.classList.add('ev'); c.title = es.map(function (e) { return e.t; }).join(', ');
          es.forEach(function (e) { items.push([day, e.t]); });
        }
        var iso = y + '-' + pad(mo + 1) + '-' + pad(day);
        if (wr[iso]) { c.classList.add('wr'); c.title = (c.title ? c.title + ' · ' : '') + '글 ' + wr[iso] + '개'; }
        if (iso === picked) c.classList.add('on');
        // 날짜 누르기: 그날 쓴 글 · 끝낸 할 일 · 일정 (다시 누르면 이달 일정으로)
        c.dataset.iso = iso; c.tabIndex = 0; c.setAttribute('role', 'button');
        g.appendChild(c);
      }
      if (picked && picked.slice(0, 7) === y + '-' + pad(mo + 1)) { showDay(picked); return; }
      list.innerHTML = '';
      items.slice(0, 4).forEach(function (it) {
        var li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
        b.textContent = pad(it[0]); s.textContent = it[1];
        li.appendChild(b); li.appendChild(s); list.appendChild(li);
      });
    }
    function li(icon, text, href, sub) {
      var el = document.createElement('li'), i = document.createElement('i'), t = document.createElement(href ? 'a' : 'span');
      i.className = 'ph ph-' + icon; t.textContent = text; if (href) t.href = href;
      el.appendChild(i); el.appendChild(t);
      if (sub) { var s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
      return el;
    }
    var seq = 0;
    function showDay(iso) {
      var p = iso.split('-').map(Number), mine = ++seq;
      list.innerHTML = '';
      list.classList.add('cal-day');
      var h = document.createElement('li'); h.className = 'cal-dh lbl'; h.textContent = p[1] + '월 ' + p[2] + '일'; list.appendChild(h);
      on(p[0], p[1] - 1, p[2]).forEach(function (e) { list.appendChild(li('calendar-check', e.t)); });
      var wait = document.createElement('li'); wait.className = 'sub'; wait.textContent = '불러오는 중…'; list.appendChild(wait);
      fetch('./?r=api&a=cal_day&d=' + iso, { credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (mine !== seq) return;
          wait.remove();
          var d = j && j.ok ? j.data : { posts: [], done: [] };
          d.posts.forEach(function (x) { list.appendChild(li('note-pencil', x.title, x.url, x.board + ' · ' + x.time)); });
          (d.done || []).forEach(function (x) { list.appendChild(li('check-square', x.t, x.url, x.path || '')); });
          if (list.children.length === 1) { var n = document.createElement('li'); n.className = 'sub'; n.textContent = '이날은 기록이 없습니다'; list.appendChild(n); }
        })
        .catch(function () { if (mine === seq) wait.textContent = '불러오지 못했습니다'; });
    }
    g.addEventListener('click', function (e) {
      var c = e.target.closest && e.target.closest('[data-iso]'); if (!c) return;
      picked = picked === c.dataset.iso ? '' : c.dataset.iso;
      list.classList.toggle('cal-day', !!picked);
      draw();
    });
    g.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.iso) { e.preventDefault(); e.target.click(); } });
    blk.querySelectorAll('[data-cal]').forEach(function (b) {
      b.addEventListener('click', function () { cur = new Date(cur.getFullYear(), cur.getMonth() + (+b.dataset.cal), 1); draw(); });
    });
    draw();
  });

  /* ---------- 디데이: 방문자 날짜 기준으로 다시 셈 ---------- */
  root.querySelectorAll('[data-dday]').forEach(function (b) {
    var p = b.dataset.dday.split('-').map(Number), t = new Date(p[0], p[1] - 1, p[2]), n = new Date();
    var diff = Math.round((t - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
    var el = b.querySelector('.dd-n');
    el.textContent = diff === 0 ? 'D-DAY' : diff > 0 ? 'D-' + diff : 'D+' + (-diff);
    el.classList.toggle('past', diff < 0);
  });

  /* ---------- 슬라이더: 자동으로 넘김, 누르거나 좌우 키로도 ---------- */
  root.querySelectorAll('.sl').forEach(function (sl) {
    var imgs = sl.querySelectorAll('img'), dots = sl.querySelector('.sl-dots'), i = 0, timer = 0;
    if (imgs.length < 2) return;
    imgs.forEach(function () { dots.appendChild(document.createElement('i')); });
    function go(k) {
      i = (k + imgs.length) % imgs.length;
      imgs.forEach(function (im, j) { im.classList.toggle('on', j === i); });
      Array.prototype.forEach.call(dots.children, function (d, j) { d.classList.toggle('on', j === i); });
    }
    function play() { clearInterval(timer); if (!reduce) timer = setInterval(function () { go(i + 1); }, (+sl.dataset.sec || 5) * 1000); }
    sl.addEventListener('click', function () { go(i + 1); play(); });
    sl.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { go(i + 1); play(); }
      if (e.key === 'ArrowLeft') { go(i - 1); play(); }
    });
    sl.addEventListener('pointerenter', function () { clearInterval(timer); });
    sl.addEventListener('pointerleave', play);
    go(0); play();
  });

  /* ---------- 마우스 반응: 열 지도 ----------
     Bencho 'Heat map'(MIT) 의 손 움직임을 그대로 씀: 커서를 부드럽게 따라가고(0.002^dt),
     다가오면 서서히 데워지고 떠나면 식음(0.01^dt). 움직이는 동안만 그림 */
  root.querySelectorAll('.hv-heat').forEach(function (wrap) {
    // 바탕이 어두우면 darken 으로 (밝은 글씨가 물듦)
    var pr = document.createElement('span'); pr.style.color = 'var(--base)'; wrap.appendChild(pr);
    var m = (getComputedStyle(pr).color.match(/[\d.]+/g) || [255, 255, 255]).map(Number); pr.remove();
    if (m[0] * .3 + m[1] * .59 + m[2] * .11 < 110) wrap.classList.add('heat-dark');
    wrap.querySelectorAll('.blk').forEach(function (b) {
      var glow = document.createElement('i'), fx = document.createElement('i');
      glow.className = 'hfx-glow'; fx.className = 'hfx';
      glow.setAttribute('aria-hidden', 'true'); fx.setAttribute('aria-hidden', 'true');
      b.insertBefore(glow, b.firstChild); b.appendChild(fx);
      var s = { px: .5, py: .5, tx: .5, ty: .5, power: 0, want: 0, raf: 0 };
      function put() {
        var r = b.getBoundingClientRect();
        b.style.setProperty('--hx', (s.px * 100).toFixed(2) + '%');
        b.style.setProperty('--hy', (s.py * 100).toFixed(2) + '%');
        b.style.setProperty('--hp', s.power.toFixed(3));
        b.style.setProperty('--hr', Math.max(60, Math.min(170, Math.min(r.width, r.height) * .6)).toFixed(0) + 'px');
      }
      /* the loop runs only while something is moving */
      function run() {
        if (s.raf) return;
        var prev = performance.now();
        function step(t) {
          var dt = Math.min(0.05, (t - prev) / 1000);
          prev = t;
          var k = 1 - Math.pow(0.002, dt);
          s.px += (s.tx - s.px) * k;
          s.py += (s.ty - s.py) * k;
          s.power += (s.want - s.power) * (1 - Math.pow(0.01, dt));
          put();
          var still = Math.abs(s.want - s.power) < 0.004 && Math.abs(s.tx - s.px) < 0.001 && Math.abs(s.ty - s.py) < 0.001;
          if (still && s.want === 0) { s.power = 0; put(); }
          s.raf = still ? 0 : requestAnimationFrame(step);
        }
        s.raf = requestAnimationFrame(step);
      }
      function aim(e) { var r = b.getBoundingClientRect(); s.tx = (e.clientX - r.left) / r.width; s.ty = (e.clientY - r.top) / r.height; }
      b.addEventListener('pointerenter', function (e) { aim(e); s.px = s.tx; s.py = s.ty; s.want = 1; run(); });
      b.addEventListener('pointermove', function (e) { aim(e); s.want = 1; run(); });
      b.addEventListener('pointerleave', function () { s.want = 0; run(); });
    });
  });

  /* ---------- 마우스 반응: 눌려 밀리기 / 판 전체 기울기 ---------- */
  if (!reduce && window.matchMedia('(pointer: fine)').matches) {
    // 블록: 커서가 있는 쪽이 뒤로 눌림 (커서에서 먼 쪽이 앞으로 들림)
    root.querySelectorAll('.hv-push .blk').forEach(function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        var k = 10 / Math.max(1, Math.sqrt(r.width * r.height) / 140); // 큰 블록은 덜 기울게
        // rotateY(+) = 오른쪽이 뒤로, rotateX(+) = 위쪽이 뒤로
        b.style.setProperty('--ry', (x * k).toFixed(2) + 'deg');
        b.style.setProperty('--rx', (-y * k).toFixed(2) + 'deg');
      });
      b.addEventListener('pointerleave', function () { b.style.removeProperty('--rx'); b.style.removeProperty('--ry'); });
    });
    // 판 전체: 커서 쪽 모서리가 눌려 들어가듯 기울기
    root.querySelectorAll('.hv-tilt').forEach(function (w) {
      var g = w.querySelector('.bento'), raf = 0, px = 0, py = 0;
      function put() { raf = 0; g.style.setProperty('--gry', (px * 5).toFixed(2) + 'deg'); g.style.setProperty('--grx', (-py * 4).toFixed(2) + 'deg'); }
      w.addEventListener('pointermove', function (e) {
        var r = w.getBoundingClientRect();
        px = (e.clientX - r.left) / r.width - 0.5; py = (e.clientY - r.top) / r.height - 0.5;
        if (!raf) raf = requestAnimationFrame(put);
      });
      w.addEventListener('pointerleave', function () { px = py = 0; put(); });
    });
  }

  /* ---------- 도형 '망점원': 하프톤 점을 캔버스로. 커서가 가까울수록 점이 굵어지고(어두워지고) 멀어지면 돌아옴.
     평소에는 동그란 원, 마우스를 올리면 커서 쪽으로 당겨지며 말랑하게 일그러지고(물결이 돎) 떠나면 다시 원으로 ---------- */
  root.querySelectorAll('.shp-halftone').forEach(function (el) {
    if (el._ht) return; el._ht = 1;
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    if (!g) return;
    el.appendChild(cv); el.classList.add('ht-on');
    var blk = el.closest('.blk') || el, dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, mx = -1e4, my = -1e4, heat = 0, want = 0, raf = 0, seed = Math.random() * 6.283, ph = 0, ca = 0;
    // 바깥선: heat 0 = 원, heat 1 = 물결 세 겹 + 커서 쪽(ca)으로 불룩 (ph 가 돌며 출렁임)
    function edge(a) {
      var w = 0.07 * Math.sin(3 * a + seed + ph) + 0.05 * Math.sin(5 * a + seed * 1.7 - ph * 1.3) + 0.04 * Math.sin(2 * a - seed * 0.6 + ph * 0.7) + 0.06 * Math.cos(a - ca);
      return 0.44 * (1 + heat * w);
    }
    function size() { var r = el.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr)); }
    function draw() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.fillStyle = getComputedStyle(el).color;
      var R = Math.min(W, H), step = Math.max(5, R / 22), cx = W / 2, cy = H / 2, reach = R * 0.5;
      for (var y = step / 2; y < H; y += step) for (var x = step / 2; x < W; x += step) {
        var dx = x - cx, dy = y - cy, e = edge(Math.atan2(dy, dx)), d = Math.sqrt(dx * dx + dy * dy) / R;
        if (d > e) continue;
        var inner = 1 - d / e;                                   // 가운데일수록 진하게
        var md = Math.sqrt((x - mx) * (x - mx) + (y - my) * (y - my)) / reach;
        var near = heat * Math.max(0, 1 - md * md);              // 커서 가까이
        var r = step * Math.min(0.68, 0.14 + 0.24 * Math.min(1, inner * 1.6) + 0.3 * near);
        g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
      }
    }
    function loop() {
      if (raf) return;
      raf = requestAnimationFrame(function step() {
        heat += (want - heat) * 0.12;
        if (heat > 0.01) ph += 0.05;
        draw();
        raf = Math.abs(want - heat) > 0.01 || want ? requestAnimationFrame(step) : 0;
        if (!raf) { heat = want; draw(); }
      });
    }
    function aim(e) { var r = el.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; ca = Math.atan2(my - r.height / 2, mx - r.width / 2); }
    size(); draw();
    if (window.ResizeObserver) new ResizeObserver(function () { size(); draw(); }).observe(el);
    if (!reduce) {
      blk.addEventListener('pointerenter', function (e) { aim(e); want = 1; loop(); });
      blk.addEventListener('pointermove', function (e) { aim(e); want = 1; loop(); });
      blk.addEventListener('pointerleave', function () { want = 0; loop(); });
    }
  });

  // 띠 효과: 그림 하나를 5조각으로
  root.querySelectorAll('.fx-strips[data-src]').forEach(function (s) {
    var src = s.dataset.src;
    for (var i = 0; i < 5; i++) {
      var sp = document.createElement('span');
      sp.style.backgroundImage = 'url("' + src.replace(/"/g, '') + '")';
      sp.style.backgroundPosition = (i * 25) + '% 50%';
      sp.style.backgroundSize = '500% 100%';
      s.appendChild(sp);
    }
  });
  }
  window.ORHome = { init: init, flow: flow };
  if (!document.getElementById('or-app')) init(document);
})();
