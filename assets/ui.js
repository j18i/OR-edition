/* OR-edition UI — 전송 버튼, 접기/펼치기, 나타나기, 패럴렉스, 알림
   인라인 스크립트가 막혀 있으므로(CSP) 동작은 모두 data- 속성으로 켬. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ms() {
    var v = parseFloat(getComputedStyle(root).getPropertyValue('--ani'));
    return isNaN(v) ? 240 : v;
  }

  /* ---------- 알림 ---------- */
  var box;
  function toast(msg, ok) {
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    var t = document.createElement('div');
    t.className = 'toast' + (ok === false ? ' fail' : '');
    t.innerHTML = '<i class="ph ' + (ok === false ? 'ph-warning' : 'ph-check-circle') + '"></i>';
    t.appendChild(document.createTextNode(msg));
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, ms()); }, 2600);
  }

  /* ---------- 전송 버튼 ---------- */
  function prepSend(btn) {
    if (btn.querySelector(':scope > .lab')) return;
    var lab = document.createElement('span');
    lab.className = 'lab';
    while (btn.firstChild) lab.appendChild(btn.firstChild);
    var st = document.createElement('span');
    st.className = 'st';
    st.innerHTML = '<i class="ph ph-check"></i>';
    btn.appendChild(lab);
    btn.appendChild(st);
  }

  /** 버튼을 동그라미로 줄임 */
  function shrink(btn) {
    btn.style.width = btn.offsetWidth + 'px';
    btn.dataset.w = btn.style.width;
    void btn.offsetWidth; // 현재 너비에서 출발하도록 강제 계산
    btn.dataset.state = 'busy';
    btn.style.width = btn.offsetHeight + 'px';
  }

  /** 결과 표시 후 원래 너비로 */
  function finish(btn, ok, then) {
    var icon = btn.querySelector('.st > .ph');
    if (icon) icon.className = 'ph ' + (ok ? 'ph-check' : 'ph-x');
    btn.dataset.state = ok ? 'done' : 'fail';
    setTimeout(function () {
      btn.style.width = btn.dataset.w;
      delete btn.dataset.state;
      setTimeout(function () { btn.style.width = ''; if (then) then(); }, ms());
    }, Math.max(ms() * 3, 700));
  }

  document.querySelectorAll('.btn-send').forEach(prepSend);

  document.addEventListener('submit', function (e) {
    var form = e.target;
    var sub = e.submitter && e.submitter.form === form ? e.submitter : null;
    var ask = (sub && sub.dataset.confirm) || form.dataset.confirm;
    if (ask && !window.confirm(ask)) { e.preventDefault(); return; }
    // Enter 로 보낸 경우 등: 대표 버튼(data-main)을 움직임
    var btn = sub && sub.classList.contains('btn-send') ? sub : (form.querySelector('.btn-send[data-main]') || form.querySelector('.btn-send'));
    if (!btn) return;
    prepSend(btn);
    if (btn.dataset.state) { e.preventDefault(); return; }

    // data-send 가 없으면 일반 전송 (페이지 이동) — 줄어드는 모습까지만
    if (!('send' in form.dataset) || !window.fetch) { shrink(btn); return; }

    e.preventDefault();
    var fd = new FormData(form);
    if (sub && sub.name) fd.append(sub.name, sub.value);
    shrink(btn);
    fetch(form.action || location.href, {
      method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' }
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, msg: '요청을 처리하지 못했습니다. (' + r.status + ')' }; });
    }).then(function (res) {
      toast(res.msg || (res.ok ? '완료했습니다.' : '실패했습니다.'), !!res.ok);
      var reload = res.ok && ('reload' in form.dataset || (sub && 'reload' in sub.dataset));
      finish(btn, !!res.ok, reload ? function () { location.reload(); } : null);
      if (res.ok) form.dispatchEvent(new CustomEvent('sent', { detail: res }));
    }).catch(function () {
      toast('연결이 끊겼습니다. 다시 시도해 주세요.', false);
      finish(btn, false);
    });
  });

  /* ---------- 접기/펼치기 (details.fold) ---------- */
  document.addEventListener('click', function (e) {
    var sum = e.target.closest('details.fold > summary');
    if (!sum || reduce) return;
    var d = sum.parentElement, body = d.querySelector(':scope > .fold-body');
    if (!body || !body.animate) return;
    e.preventDefault();
    if (d.dataset.busy) return;
    d.dataset.busy = '1';
    var opening = !d.open;
    if (opening) d.open = true;
    var h = body.scrollHeight;
    var a = body.animate(
      opening ? [{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }] : [{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }],
      { duration: ms(), easing: getComputedStyle(root).getPropertyValue('--ease').trim() || 'ease' }
    );
    a.onfinish = function () { if (!opening) d.open = false; delete d.dataset.busy; };
  });

  /* ---------- 나타나기 (.reveal) ---------- */
  var rv = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else {
    rv.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- 패럴렉스 ----------
     data-parallax="0.2"      스크롤할 때 속도 차이 (음수면 반대 방향)
     data-tilt="6"            마우스를 따라 최대 6px 움직임 */
  var px = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
  var tl = Array.prototype.slice.call(document.querySelectorAll('[data-tilt]'));
  if (!reduce && (px.length || tl.length)) {
    var mx = 0, my = 0, tick = false;
    function frame() {
      tick = false;
      var vh = window.innerHeight;
      px.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        var f = parseFloat(el.dataset.parallax) || 0;
        el.style.translate = '0 ' + ((r.top + r.height / 2 - vh / 2) * -f).toFixed(1) + 'px';
      });
      tl.forEach(function (el) {
        var f = parseFloat(el.dataset.tilt) || 0;
        el.style.translate = (mx * f).toFixed(1) + 'px ' + (my * f).toFixed(1) + 'px';
      });
    }
    function req() { if (!tick) { tick = true; requestAnimationFrame(frame); } }
    window.addEventListener('scroll', req, { passive: true });
    window.addEventListener('resize', req);
    if (tl.length && window.matchMedia('(pointer: fine)').matches) {
      window.addEventListener('pointermove', function (e) {
        mx = e.clientX / window.innerWidth * 2 - 1;
        my = e.clientY / window.innerHeight * 2 - 1;
        req();
      }, { passive: true });
    }
    req();
  }

  window.UI = { toast: toast, ms: ms };
})();
