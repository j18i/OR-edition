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

  function isMorph(btn) { return getComputedStyle(btn).getPropertyValue('--btn-style').trim() === 'morph'; }

  /** 버튼을 동그라미로 줄임 */
  // 너비를 그대로 두는 전송 모양 (진행 막대 · 맥박 · 점 세 개): data-state 만 바꾸고 모양은 디자인 CSS 가
  function keepW(btn) { return /^(bar|pulse|dots)$/.test(getComputedStyle(btn).getPropertyValue('--btn-style').trim()); }
  function shrink(btn) {
    if (isMorph(btn)) { Morph.start(btn); return; }
    if (keepW(btn)) { btn.dataset.keep = getComputedStyle(btn).getPropertyValue('--btn-style').trim(); btn.dataset.state = 'busy'; return; }   // data-keep = bar · pulse · dots (ui.css 가 모양별로 그림)
    btn.style.width = btn.offsetWidth + 'px';
    btn.dataset.w = btn.style.width;
    void btn.offsetWidth; // 현재 너비에서 출발하도록 강제 계산
    btn.dataset.state = 'busy';
    btn.style.width = btn.offsetHeight + 'px';
  }

  /** 결과 표시 후 원래 너비로 */
  function finish(btn, ok, then) {
    if (btn._morph) { Morph.end(btn, ok, then); return; }
    if (btn.dataset.keep) {
      btn.dataset.state = ok ? 'done' : 'fail';
      setTimeout(function () { delete btn.dataset.state; delete btn.dataset.keep; if (then) then(); }, ms() * 3);
      return;
    }
    var icon = btn.querySelector('.st > .ph');
    if (icon) icon.className = 'ph ' + (ok ? 'ph-check' : 'ph-x');
    btn.dataset.state = ok ? 'done' : 'fail';
    setTimeout(function () {
      btn.style.width = btn.dataset.w;
      delete btn.dataset.state;
      setTimeout(function () { btn.style.width = ''; if (then) then(); }, ms());
    }, Math.max(ms() * 3, 700));
  }

  /* ---------- 스프링 ----------
     닫힌 식(closed-form) 계단 응답. 목표가 여러 번 바뀌면 바뀔 때마다 스프링 하나씩을 더함 →
     값은 언제나 '시간의 순수 함수' 라서 중간에 목표가 바뀌어도 튀지 않음. 감쇠 0.84 = 아주 작은 오버슈트 */
  var Z = 0.84;
  function step(t, w) {
    if (t <= 0) return 0;
    var wd = w * Math.sqrt(1 - Z * Z);
    return 1 - Math.exp(-Z * w * t) * (Math.cos(wd * t) + (Z * w / wd) * Math.sin(wd * t));
  }
  function Ch(v) { this.base = v; this.s = []; }
  Ch.prototype.goal = function () { var v = this.base; for (var i = 0; i < this.s.length; i++) v += this.s[i].d; return v; };
  Ch.prototype.to = function (v, t0, w) { var d = v - this.goal(); if (Math.abs(d) > 1e-4) this.s.push({ t0: t0, d: d, w: w }); return this; };
  Ch.prototype.at = function (t) {
    var v = this.base;
    for (var i = 0; i < this.s.length; i++) v += this.s[i].d * step(t - this.s[i].t0, this.s[i].w);
    return v;
  };
  Ch.prototype.done = function (t) {
    for (var i = 0; i < this.s.length; i++) if (t - this.s[i].t0 < 7 / (Z * this.s[i].w)) return false;
    return true;
  };
  function now() { return performance.now() / 1000; }
  /** --ani 에서 스프링 세기: 대략 ani × 1.4 안에 멈춤 */
  function omega(el, k) { var a = parseFloat(getComputedStyle(el).getPropertyValue('--ani')) || 240; return a <= 1 ? 400 : 4 / (Z * a * 1.4 / 1000) * (k || 1); }

  /* ---------- MORPH 전송 버튼 ----------
     하나의 덩어리가 크기·둥글기·색만 바꾸며 버튼 → 로더 → 체크 → 버튼. 내용은 짧은 블러로 교체.
     나가는 내용은 빠르게, 들어오는 내용은 조금 늦게 (겹쳐 보이지 않게) */
  var SVG = {
    spin: '<svg viewBox="0 0 20 20" class="mo-spin" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="30 44"/></svg>',
    ok: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/></svg>',
    no: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/></svg>'
  };
  function rgb(s) { var m = String(s).match(/[\d.]+/g) || [0, 0, 0]; return [+m[0], +m[1], +m[2]]; }
  var Morph = {
    layers: function (btn) {
      if (btn._mo) return btn._mo;
      var box = document.createElement('span');
      box.className = 'mo';
      box.innerHTML = '<span class="mo-l mo-spinw">' + SVG.spin + '</span><span class="mo-l mo-ok">' + SVG.ok + '</span><span class="mo-l mo-no">' + SVG.no + '</span>';
      btn.appendChild(box);
      btn._mo = { spin: box.children[0], ok: box.children[1], no: box.children[2], okPath: box.children[1].querySelector('path'), noPath: box.children[2].querySelector('path') };
      return btn._mo;
    },
    start: function (btn) {
      var L = Morph.layers(btn), cs = getComputedStyle(btn), t = now(), w = omega(btn);
      var m = btn._morph = {
        w0: btn.offsetWidth, h: btn.offsetHeight, r0: parseFloat(cs.borderTopLeftRadius) || 0,
        bg0: rgb(cs.backgroundColor), fg0: rgb(cs.color), L: L, raf: 0
      };
      m.W = new Ch(m.w0).to(m.h, t, w);
      m.R = new Ch(m.r0).to(m.h / 2, t, w);
      m.BG = m.bg0.map(function (v) { return new Ch(v); });
      m.FG = m.fg0.map(function (v) { return new Ch(v); });
      m.lab = new Ch(1).to(0, t, w * 1.7);              // 나감: 빠르게
      m.spin = new Ch(0).to(1, t + 0.12, w * 1.2);      // 들어옴: 조금 늦게
      m.ok = new Ch(0); m.no = new Ch(0); m.draw = new Ch(0);
      btn.classList.add('is-morph');
      btn.dataset.state = 'busy';
      Morph.loop(btn);
    },
    end: function (btn, ok, then) {
      var m = btn._morph, t = now(), w = omega(btn);
      if (!m) { if (then) then(); return; }
      // 토큰 색을 실제 rgb 로 읽기
      var probe = function (v) { var p = document.createElement('span'); p.style.color = v; btn.appendChild(p); var c = rgb(getComputedStyle(p).color); p.remove(); return c; };
      var to = ok ? probe('var(--point)') : [215, 38, 30];
      var fg = ok ? probe('var(--on-point)') : [255, 255, 255];
      // 이미 포인트 색 버튼이면 완료 색은 메인 텍스트 → 그래도 같으면 서브 텍스트 색으로 (변화가 보이게)
      if (ok && to.join() === m.bg0.join()) { to = probe('var(--text)'); fg = probe('var(--base)'); }
      if (ok && to.join() === m.bg0.join()) { to = probe('var(--text-sub)'); fg = probe('var(--base)'); }
      m.BG.forEach(function (c, i) { c.to(to[i], t, w); });
      m.FG.forEach(function (c, i) { c.to(fg[i], t, w); });
      m.spin.to(0, t, w * 1.7);
      (ok ? m.ok : m.no).to(1, t + 0.1, w * 1.2);
      m.draw.to(1, t + 0.16, w * 0.9);
      btn.dataset.state = ok ? 'done' : 'fail';
      var hold = Math.max(ms() * 3, 700) / 1000;
      setTimeout(function () {
        var t2 = now();
        m.W.to(m.w0, t2, w); m.R.to(m.r0, t2, w);
        m.BG.forEach(function (c, i) { c.to(m.bg0[i], t2, w); });
        m.FG.forEach(function (c, i) { c.to(m.fg0[i], t2, w); });
        (ok ? m.ok : m.no).to(0, t2, w * 1.7);
        m.lab.to(1, t2 + 0.14, w * 1.2);
        m.fin = then || true;
        Morph.loop(btn);
      }, hold * 1000);
      Morph.loop(btn);
    },
    apply: function (btn, t) {
      var m = btn._morph, s = btn.style, L = m.L;
      s.width = m.W.at(t).toFixed(2) + 'px';
      s.borderRadius = Math.max(0, m.R.at(t)).toFixed(2) + 'px';
      s.background = 'rgb(' + m.BG.map(function (c) { return Math.round(c.at(t)); }).join(',') + ')';
      s.color = 'rgb(' + m.FG.map(function (c) { return Math.round(c.at(t)); }).join(',') + ')';
      var vis = function (el, v) {
        v = Math.max(0, Math.min(1.05, v));
        el.style.opacity = Math.min(1, v).toFixed(3);
        el.style.filter = v < 0.999 ? 'blur(' + ((1 - Math.min(1, v)) * 5).toFixed(2) + 'px)' : '';
        el.style.transform = 'scale(' + (0.78 + 0.22 * v).toFixed(3) + ')';
      };
      vis(btn.querySelector(':scope > .lab'), m.lab.at(t));
      vis(L.spin, m.spin.at(t)); vis(L.ok, m.ok.at(t)); vis(L.no, m.no.at(t));
      var dr = Math.max(0, Math.min(1, m.draw.at(t)));
      L.okPath.style.strokeDashoffset = L.noPath.style.strokeDashoffset = (1 - dr).toFixed(3);
    },
    loop: function (btn) {
      var m = btn._morph;
      if (!m || m.raf) return;
      var tick = function () {
        m.raf = 0;
        var t = now();
        Morph.apply(btn, t);
        var all = [m.W, m.R, m.lab, m.spin, m.ok, m.no, m.draw].concat(m.BG, m.FG);
        if (all.every(function (c) { return c.done(t); })) {
          if (m.fin) Morph.reset(btn);
          return;
        }
        m.raf = requestAnimationFrame(tick);
      };
      m.raf = requestAnimationFrame(tick);
    },
    reset: function (btn) {
      var m = btn._morph, then = m.fin;
      ['width', 'borderRadius', 'background', 'color'].forEach(function (k) { btn.style[k] = ''; });
      var lab = btn.querySelector(':scope > .lab');
      lab.style.opacity = lab.style.filter = lab.style.transform = '';
      btn.classList.remove('is-morph');
      delete btn.dataset.state;
      btn._morph = null;
      if (typeof then === 'function') then();
    }
  };

  document.querySelectorAll('.btn-send').forEach(prepSend);

  // 미리보기용: data-demo 버튼은 가짜로 전송 흐름을 보여 줌
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.btn-send[data-demo]');
    if (!b || b.dataset.state) return;
    prepSend(b);
    shrink(b);
    setTimeout(function () { finish(b, true); }, 900);
  });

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
      toast('연결이 끊겼습니다. 다시 시도해 주십시오.', false);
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

  /* ---------- 메뉴 (data-nav = bar | tab | dock | index) ----------
     bar   : 밑줄이 미끄러지듯 따라감 (두 끝이 같이 움직임)
     tab   : 알약 표시가 늘어나며 따라감 (앞 끝이 먼저, 뒤 끝이 늦게 — 액체처럼)
     dock  : 아이콘은 그대로, 마우스 자리에 포인트 색이 히트맵처럼 번지고 가까운 아이콘일수록 포인트 색. 이름은 말풍선
     index : 번호 목차. 작은 표식이 줄을 따라 내려가고, 항목은 옆으로 밀리며 선이 그려짐 */
  function initNav(nav) {
    if (nav._nav) nav._nav.off();
    var style = nav.dataset.nav, ind = nav.querySelector('.nav-ind');
    var items = Array.prototype.slice.call(nav.querySelectorAll('.nav-i'));
    if (!items.length) return;
    var st = { a: null, b: null, raf: 0, cur: null, scale: items.map(function () { return new Ch(0); }) };
    var vertical = function () { return /column/.test(getComputedStyle(nav).flexDirection); };
    var active = function () { return nav.querySelector('.nav-i.on') || null; };
    function box(el) { return vertical() ? [el.offsetTop, el.offsetTop + el.offsetHeight] : [el.offsetLeft, el.offsetLeft + el.offsetWidth]; }
    function paintInd(t) {
      if (!ind || !st.a) return;
      var a = st.a.at(t), b = st.b.at(t), v = vertical();
      ind.style[v ? 'top' : 'left'] = a.toFixed(2) + 'px';
      ind.style[v ? 'height' : 'width'] = Math.max(0, b - a).toFixed(2) + 'px';
      ind.style[v ? 'left' : 'top'] = ind.style[v ? 'width' : 'height'] = '';
    }
    function loop() {
      if (st.raf) return;
      var tick = function () {
        st.raf = 0;
        var t = now();
        paintInd(t);
        if (style === 'dock' && !st.hover) items.forEach(function (it, i) { setScale(it, st.scale[i].at(t)); });
        var busy = (st.a && !(st.a.done(t) && st.b.done(t))) || (style === 'dock' && !st.scale.every(function (c) { return c.done(t); }));
        if (busy) st.raf = requestAnimationFrame(tick);
      };
      st.raf = requestAnimationFrame(tick);
    }
    function go(el, instant) {
      st.cur = el;
      nav.classList.toggle('v', vertical());
      items.forEach(function (it) { it.classList.toggle('ind-on', it === el); });
      if (!ind) return;
      if (!el) { ind.style.opacity = '0'; return; }
      ind.style.opacity = '';
      var p = box(el), t = now(), w = omega(nav);
      if (!st.a || instant) { st.a = new Ch(p[0]); st.b = new Ch(p[1]); paintInd(t); return; }
      if (style === 'tab') {
        var fwd = p[0] > st.a.goal();
        st.a.to(p[0], t, w * (fwd ? 0.75 : 1.5)); // 앞으로 갈 땐 뒤 끝(a)이 늦게
        st.b.to(p[1], t, w * (fwd ? 1.5 : 0.75));
      } else {
        st.a.to(p[0], t, w * 1.2); st.b.to(p[1], t, w * 1.2);
      }
      loop();
    }
    function setScale(it, s) {
      it.style.setProperty('--ds', s.toFixed(3));
    }
    var onEnter = function (e) { if (style !== 'dock') go(e.currentTarget); };
    var onLeave = function () {
      if (style === 'dock') {
        st.hover = false;
        nav.style.setProperty('--heat', '0');
        var t = now(), w = omega(nav);
        items.forEach(function (it, i) { st.scale[i] = new Ch(parseFloat(it.style.getPropertyValue('--ds')) || 0).to(0, t, w); });
        loop();
      } else go(active());
    };
    var onMove = function (e) {
      if (style !== 'dock' || reduce) return;
      st.hover = true;
      var nr = nav.getBoundingClientRect();
      // 화면 위쪽 끝에 붙은 독이면 이름표를 아래로 (위로 뜨면 화면 밖으로 잘림)
      nav.classList.toggle('tip-below', nr.top < 40);
      nav.style.setProperty('--hx', (e.clientX - nr.left).toFixed(1) + 'px');
      nav.style.setProperty('--hy', (e.clientY - nr.top).toFixed(1) + 'px');
      nav.style.setProperty('--heat', '1');
      var v = vertical(), p = v ? e.clientY : e.clientX;
      items.forEach(function (it) {
        var r = it.getBoundingClientRect(), c = v ? r.top + r.height / 2 : r.left + r.width / 2, size = v ? r.height : r.width;
        var d = Math.abs(p - c) / (size * 1.6);
        setScale(it, Math.max(0, 1 - d * d)); // 커서에 가까울수록 포인트 색 (0~1)
      });
    };
    items.forEach(function (it) { it.addEventListener('pointerenter', onEnter); it.addEventListener('focus', onEnter); });
    nav.addEventListener('pointerleave', onLeave);
    nav.addEventListener('pointermove', onMove);
    var onResize = function () { go(st.cur || active(), true); };
    window.addEventListener('resize', onResize);
    nav._nav = {
      // 활성 항목 바꾸기 (홈 앱: 메뉴로 연 창이 떠 있는 동안 그 메뉴를 활성으로)
      set: function (el) {
        items.forEach(function (it) { it.classList.toggle('on', it === el); if (it === el) it.setAttribute('aria-current', 'page'); else it.removeAttribute('aria-current'); });
        go(el);
      },
      off: function () {
        items.forEach(function (it) { it.removeEventListener('pointerenter', onEnter); it.removeEventListener('focus', onEnter); it.style.removeProperty('--ds'); it.classList.remove('ind-on'); });
        ['--hx', '--hy', '--heat'].forEach(function (k) { nav.style.removeProperty(k); });
        nav.removeEventListener('pointerleave', onLeave); nav.removeEventListener('pointermove', onMove);
        window.removeEventListener('resize', onResize);
        if (st.raf) cancelAnimationFrame(st.raf);
        if (ind) ind.removeAttribute('style');
      }
    };
    go(active(), true);
    if (document.fonts) document.fonts.ready.then(onResize); // 웹폰트가 늦게 오면 폭이 바뀜
  }
  document.querySelectorAll('[data-nav]').forEach(initNav);
  // 오류 화면의 '이전 페이지' (이 사이트에서 왔으면 뒤로, 아니면 홈으로)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-back]');
    if (!b) return;
    var same = document.referrer && document.referrer.indexOf(location.origin) === 0;
    if (same && history.length > 1) history.back(); else location.href = './';
  });

  /* ---------- 메뉴 폴더 (data-fold): 누르면 안의 메뉴가 작은 창(rw-pop 틀 = 창 · 패널 테마)으로 — 아래 자리가 모자라면 위로 ---------- */
  var foldOpen = null;
  function foldClose() {
    if (!foldOpen) return;
    var f = foldOpen; foldOpen = null;
    f.b.setAttribute('aria-expanded', 'false');
    f.pop.hidden = true;
    if (f.b.isConnected) f.b.after(f.pop); else f.pop.remove();   // 메뉴가 다시 그려졌으면 옛 창은 버림
  }
  function foldOpenAt(b) {
    var pop = b._pop || (b.nextElementSibling && b.nextElementSibling.classList.contains('nav-pop') ? b.nextElementSibling : null);
    if (!pop) return;
    b._pop = pop;
    document.body.appendChild(pop);
    pop.hidden = false;
    var r = b.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight, gap = 6;
    var nav = b.closest('.nav'), vert = nav && /column/.test(getComputedStyle(nav).flexDirection);
    var left, top;
    if (vert) {   // 세로 메뉴: 화면 안쪽으로 (오른쪽 메뉴면 왼쪽으로), 자리가 모자라면 반대쪽
      var toLeft = document.body.classList.contains('menu-right');
      if (toLeft && r.left - gap - w < 8) toLeft = false;
      if (!toLeft && r.right + gap + w > innerWidth - 8) toLeft = true;
      left = toLeft ? r.left - gap - w : r.right + gap;
      top = r.top;
    } else {      // 가로 메뉴: 아래에 자리가 있으면 아래, 없으면 위
      left = r.left;
      top = r.bottom + gap + hh <= innerHeight - 8 || r.top < hh + gap + 8 ? r.bottom + gap : r.top - gap - hh;
    }
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, left)) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - hh - 8, top)) + 'px';
    b.setAttribute('aria-expanded', 'true');
    foldOpen = { b: b, pop: pop };
    var first = pop.querySelector('a'); if (first && b.matches(':focus-visible')) first.focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fold]');
    if (b) { e.preventDefault(); var same = foldOpen && foldOpen.b === b; foldClose(); if (!same) foldOpenAt(b); return; }
    if (foldOpen && (!e.target.closest('.nav-pop') || e.target.closest('a'))) foldClose();   // 바깥을 누르거나 안의 메뉴를 고르면 닫힘
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && foldOpen) { var b = foldOpen.b; foldClose(); b.focus(); } });
  addEventListener('resize', foldClose);
  document.addEventListener('scroll', function (e) { if (foldOpen && !foldOpen.pop.contains(e.target)) foldClose(); }, true);

  window.UI = { toast: toast, ms: ms, nav: initNav, spring: { Ch: Ch, now: now, omega: omega } };
})();
