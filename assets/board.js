/* 게시판 — 갤러리 슬라이드, 로드비 더 보기, 캐릭터 게임 화면, 덧글, 이미지 크게 보기
   원룸 팝업 안에 불러온 조각에도 붙도록 'frag:load' 이벤트에서 다시 실행 */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function ms() { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')); return isNaN(v) ? 240 : v; }

  /* ---------- 갤러리 슬라이드 ---------- */
  function slider(el) {
    if (el._ok) return; el._ok = 1;
    var track = el.querySelector('.gl-track'), dots = el.querySelector('.gl-dots'), slides = track.children;
    function page() { return Math.round(track.scrollLeft / track.clientWidth); }
    function go(i) { track.scrollTo({ left: Math.max(0, i) * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); }
    var n = Math.max(1, Math.ceil(track.scrollWidth / track.clientWidth));
    dots.innerHTML = '';
    for (var i = 0; i < n && i < 30; i++) dots.appendChild(document.createElement('i'));
    function mark() { Array.prototype.forEach.call(dots.children, function (d, j) { d.classList.toggle('on', j === page()); }); }
    track.addEventListener('scroll', function () { requestAnimationFrame(mark); }, { passive: true });
    el.querySelector('[data-prev]').addEventListener('click', function () { go(page() - 1); });
    el.querySelector('[data-next]').addEventListener('click', function () { go(page() + 1 >= n ? 0 : page() + 1); });
    el.tabIndex = 0;
    el.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') go(page() - 1); if (e.key === 'ArrowRight') go(page() + 1); });
    mark();
    if (!slides.length) el.classList.add('empty');
  }

  /* ---------- 로드비: 더 보기 ---------- */
  function timeline(btn) {
    if (btn._ok) return; btn._ok = 1;
    btn.addEventListener('click', function () {
      var url = btn.dataset.more;
      if (!url || btn.disabled) return;
      btn.disabled = true;
      var u = new URL(url, location.href); u.searchParams.set('frag', '1');
      fetch(u.href, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var list = btn.parentElement.querySelector('[data-timeline]');
        doc.querySelectorAll('.tl-item').forEach(function (it, i) {
          it.classList.add('in'); it.style.animationDelay = (i * 40) + 'ms'; it.classList.add('tl-new');
          list.appendChild(document.adoptNode(it));
        });
        var next = doc.querySelector('[data-more]');
        if (next) { btn.dataset.more = next.dataset.more; btn.disabled = false; } else btn.remove();
      }).catch(function () { btn.disabled = false; });
    });
  }

  /* ---------- 캐릭터: 모바일 게임 메인 화면 ----------
     대사는 한 글자씩. 대사 상자·스탠딩·TALK 를 누르면: 나오는 중이면 끝까지, 다 나왔으면 다음 대사.
     아래 목록에서 다른 캐릭터를 누르면 새로고침 없이 바뀜 (주소도 바뀜). 좌우 화살표로도 넘김 */
  function gm(sec) {
    if (sec._ok) return; sec._ok = 1;
    var chars; try { chars = JSON.parse(sec.dataset.gm || '[]'); } catch (e) { chars = []; }
    var stage = sec.querySelector('.gm-stage');
    if (!stage) return;
    var q = sec.querySelector('.gm-q'), stand = sec.querySelector('.gm-stand'), prof = sec.querySelector('.gm-prof'), say = sec.querySelector('.gm-say');
    var cur = chars.filter(function (c) { return String(c.id) === sec.dataset.cur; })[0] || chars[0];
    var line = 0, timer = 0, typing = false;

    function quotes() { return cur.quotes && cur.quotes.length ? cur.quotes : ['…']; }
    function type(text) {
      clearInterval(timer);
      if (reduce || ms() <= 1) { q.textContent = text; typing = false; return; }
      var i = 0; typing = true; q.textContent = '';
      timer = setInterval(function () {
        i++; q.textContent = text.slice(0, i);
        if (i >= text.length) { clearInterval(timer); typing = false; }
      }, Math.max(14, ms() / 8));
    }
    function talk() {
      if (typing) { clearInterval(timer); typing = false; q.textContent = quotes()[line % quotes().length]; return; }
      line++; type(quotes()[line % quotes().length]);
      say.classList.remove('pop'); void say.offsetWidth; say.classList.add('pop');
    }
    [say, stand].forEach(function (el) { el && el.addEventListener('click', talk); });
    say.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); talk(); } });
    sec.querySelectorAll('[data-gm-talk]').forEach(function (b) { b.addEventListener('click', talk); });
    sec.querySelectorAll('[data-gm-prof]').forEach(function (b) {
      b.addEventListener('click', function () { prof.hidden = !prof.hidden; });
    });

    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
    function show(c) {
      cur = c; line = 0;
      sec.dataset.cur = c.id;
      sec.style.setProperty('--nc', c.color || 'var(--point)');
      sec.querySelectorAll('.gm-name,.gm-say-n,.gm-p-name,.gm-wm').forEach(function (el) { el.textContent = c.name; });
      sec.querySelectorAll('.gm-sub,.gm-p-sub').forEach(function (el) { el.textContent = c.sub || ''; });
      var no = sec.querySelector('.gm-no-n'); if (no) no.textContent = c.no || '';
      var face = sec.querySelector('.gm-face');
      if (face) face.innerHTML = c.face ? '<img src="' + esc(c.face) + '" alt="">' : '';
      var chips = (c.fields || []).map(function (f) { return '<span class="gm-chip"><small>' + esc(f.label) + '</small><b>' + esc(f.value) + '</b></span>'; }).join('');
      var res = sec.querySelector('.gm-res'); if (res) res.innerHTML = chips;
      sec.querySelector('[data-gm-link]').href = c.url;
      var ed = sec.querySelector('[data-gm-edit]');
      if (ed) { ed.hidden = !c.edit; if (c.edit) ed.href = c.edit; }
      // 스탠딩: 옆으로 빠졌다가 새 그림으로 들어옴
      stand.classList.add('out');
      setTimeout(function () {
        stand.src = c.stand || ''; stand.alt = c.name;
        stand.onload = stand.onerror = function () { stand.classList.remove('out'); };
        if (!c.stand) stand.classList.remove('out');
      }, reduce ? 0 : ms());
      if (prof) {
        prof.querySelector('.gm-tags').innerHTML = (c.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
        prof.querySelector('.gm-fields').innerHTML = (c.fields || []).map(function (f) { return '<dt>' + esc(f.label) + '</dt><dd>' + esc(f.value) + '</dd>'; }).join('');
        prof.querySelector('.gm-intro').innerHTML = '<p>' + esc(c.excerpt) + '</p><a href="' + esc(c.url) + '" data-no-pop class="btn ghost">전체 소개 보기</a>';
      }
      sec.querySelectorAll('.gm-c').forEach(function (a) { a.classList.toggle('on', a.dataset.id === String(c.id)); });
      if (history.replaceState && !sec.closest('.room-pop')) history.replaceState(null, '', c.url);
      type(quotes()[0]);
    }
    sec.querySelectorAll('.gm-c').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var c = chars.filter(function (x) { return String(x.id) === a.dataset.id; })[0];
        if (!c || e.ctrlKey || e.metaKey) return;
        e.preventDefault(); e.stopPropagation();
        if (c !== cur) show(c);
      });
    });
    sec.tabIndex = -1;
    sec.addEventListener('keydown', function (e) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var i = chars.indexOf(cur);
      if (e.key === 'ArrowRight' && chars.length > 1) show(chars[(i + 1) % chars.length]);
      if (e.key === 'ArrowLeft' && chars.length > 1) show(chars[(i - 1 + chars.length) % chars.length]);
      if (e.key === 'Escape' && prof && !prof.hidden) prof.hidden = true;
    });
    // 마우스를 따라 스탠딩과 배경 글씨가 다른 깊이로 움직임 (패럴렉스)
    if (!reduce && window.matchMedia('(pointer: fine)').matches) {
      var wm = sec.querySelector('.gm-wm');
      stage.addEventListener('pointermove', function (e) {
        var r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        stand.style.marginLeft = (x * 14).toFixed(1) + 'px';
        if (wm) wm.style.translate = (x * -26).toFixed(1) + 'px ' + (y * -10).toFixed(1) + 'px';
      });
      stage.addEventListener('pointerleave', function () { stand.style.marginLeft = ''; if (wm) wm.style.translate = ''; });
    }
    if (cur) type(quotes()[0]);
  }

  /* ---------- 이미지 크게 보기 ([data-zoom]) ---------- */
  var lb = null;
  function zoom(src) {
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
      lb.innerHTML = '<img alt=""><button type="button" class="sq lb-x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button>';
      document.body.appendChild(lb);
      lb.addEventListener('click', function (e) { if (e.target === lb || e.target.closest('.lb-x')) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lb.classList.contains('on')) close(); });
    }
    lb.querySelector('img').src = src;
    lb.classList.add('on');
    lb.querySelector('.lb-x').focus();
  }
  function close() { lb.classList.remove('on'); }
  document.addEventListener('click', function (e) {
    var img = e.target.closest('img[data-zoom]');
    if (img && !e.target.closest('a')) { e.preventDefault(); zoom(img.currentSrc || img.src); }
  });

  /* ---------- 덧글: 답글 버튼 → 입력 칸을 그 덧글 밑으로 옮김, Ctrl+Enter 로 보내기 ---------- */
  function comments(sec) {
    if (sec._ok) return; sec._ok = 1;
    var form = sec.querySelector('.cmt-f');
    if (!form) return;
    var home = document.createComment('cmt-form'), re = form.querySelector('.cmt-re'), ta = form.querySelector('textarea');
    form.parentNode.insertBefore(home, form);
    function reset() {
      form.elements.parent.value = '';
      re.hidden = true;
      home.parentNode.insertBefore(form, home.nextSibling);
    }
    sec.addEventListener('click', function (e) {
      var b = e.target.closest('[data-reply]');
      if (b) {
        var li = b.closest('.cmt-i');
        if (form.elements.parent.value === b.dataset.reply) { reset(); return; }
        form.elements.parent.value = b.dataset.reply;
        re.querySelector('span').textContent = b.dataset.replyName || '';
        re.hidden = false;
        li.appendChild(form);
        ta.focus();
        return;
      }
      if (e.target.closest('[data-reply-cancel]')) { reset(); ta.focus(); }
    });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (form.reportValidity()) form.requestSubmit ? form.requestSubmit() : form.submit(); }
    });
  }

  function init(root) {
    root.querySelectorAll('.cmt').forEach(comments);
    root.querySelectorAll('[data-slider]').forEach(slider);
    root.querySelectorAll('[data-more]').forEach(timeline);
    root.querySelectorAll('[data-gm]').forEach(gm);
  }
  init(document);
  document.addEventListener('frag:load', function (e) { init(e.detail); });
})();
