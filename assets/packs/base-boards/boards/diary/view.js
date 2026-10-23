/* 기본 게시판 — 일기장
   - 목록: 메모지 같은 카드가 메이슨리로 쌓임. 긴 글(또는 사진이 많은 글)은 한 줄 전체 폭, 짧은 글은 2열 (좁은 창은 1열)
   - 카드: 날짜 머리 · 제목 · 첫 사진 · 앞부분. '펼치기'를 누르면 그 자리에서 글 전체 · 넣지 않은 사진 · 덧글 (화면 전환 없음). ↗ 는 글 화면
   - 본문 · 덧글은 서버가 목록에 함께 넘김 (pack.json boards[].list_body) — 서버가 정리한 HTML 이라 그대로 넣음
   홈 앱이 window.ORApp.boards.register 로 받음 (React 는 window.ORApp.React) */
(function () {
  'use strict';
  var WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var LONG = 280;   // 이 글자 수보다 길거나 사진이 3장 이상이면 넓은 칸
  function boot() {
    var App = window.ORApp;
    if (!App || !App.React || !App.boards || !App.ui) return setTimeout(boot, 60);
    var R = App.React, h = R.createElement, useState = R.useState, useEffect = R.useEffect, useRef = R.useRef, useLayoutEffect = R.useLayoutEffect;
    var ui = App.ui;
    var ic = function (n) { return h('i', { className: 'ph ph-' + n, 'aria-hidden': 'true' }); };
    // 날짜 머리: 큰 날 · 월 · 요일 (ymd = 2026.10.23)
    function DateHead(p) {
      var m = String(p.ymd || '').split('.'), d = m.length === 3 ? new Date(+m[0], +m[1] - 1, +m[2]) : null;
      return h('span', { className: 'dy-date' },
        h('b', { className: 'dy-day' }, m[2] || ''),
        h('span', { className: 'dy-ym' }, h('span', null, (m[0] || '') + '.' + (m[1] || '')), h('span', { className: 'dy-wd' }, d ? WD[d.getDay()] : '')));
    }
    function Photos(p) {
      if (!p.list || !p.list.length) return null;
      return h('div', { className: 'dy-ph n' + Math.min(p.list.length, 4) }, p.list.map(function (im) {
        return h('img', { key: im.no, src: im.thumb || im.src, alt: '', loading: 'lazy', 'data-zoom': im.src });
      }));
    }

    function Card(p) {
      var x = p.x, wide = p.wide;
      var os = useState(false), open = os[0], setOpen = os[1];
      var first = (x.images || [])[0];
      var hasMore = (x.len || 0) > (wide ? 220 : 120) || (x.images || []).length > 1 || x.cmt_n > 0;
      return h('li', { id: 'diary-' + x.id, ref: p.cellRef, className: 'dy-c' + (wide ? ' is-wide' : '') + (open ? ' is-open' : ''), style: { '--i': p.i } },
        h('article', { className: 'dy-paper' },
          h('header', { className: 'dy-h' },
            h(DateHead, { ymd: x.ymd }),
            x.cmt_n ? h('span', { className: 'dy-cn lbl', title: '덧글 ' + x.cmt_n + '개' }, ic('chat-circle'), x.cmt_n) : null,
            h('a', { href: x.url, className: 'dy-go', title: '글 화면' }, ic('arrow-up-right'), h('span', { className: 'sr' }, '글 화면'))),
          x.title ? h('h3', { className: 'dy-t' }, x.title) : null,
          open
            ? h(R.Fragment, null,
                x.body ? h(ui.Html, { className: 'dy-b post-body', html: x.body }) : null,
                h(Photos, { list: x.rest_images }),
                x.comments ? h('div', { className: 'dy-cm' }, h(ui.Comments, { init: x.comments, nav: p.nav, compact: true })) : null)
            : h(R.Fragment, null,
                first ? h('figure', { className: 'dy-fig' }, h('img', { src: first.thumb || first.src, alt: '', loading: 'lazy' })) : null,
                x.excerpt ? h('p', { className: 'dy-ex' }, x.excerpt) : null),
          h('footer', { className: 'dy-f' },
            h('span', { className: 'lbl dy-au' }, x.author, x.is_guest_post ? ' (손님)' : ''),
            hasMore ? h('button', { type: 'button', className: 'ghost dy-more', 'aria-expanded': open, onClick: function () { setOpen(!open); } },
              ic(open ? 'caret-up' : 'caret-down'), open ? '접기' : '펼치기') : null)));
    }

    /* 메이슨리: 칸 높이를 재서 격자 줄 수(span)를 정함 → 넓은 칸 · 2열이 섞여도 빈틈 없이. 펼치면 다시 잼 */
    function Masonry(p) {
      var box = useRef(null), ns = useState(2), n = ns[0], setN = ns[1];
      var cells = useRef({});
      useEffect(function () {
        var el = box.current;
        if (!el) return;
        var fit = function () { setN(el.clientWidth >= 460 ? 2 : 1); };
        fit();
        var ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
        if (ro) ro.observe(el);
        return function () { if (ro) ro.disconnect(); };
      }, []);
      useLayoutEffect(function () {
        var el = box.current;
        if (!el) return;
        var g0 = parseFloat(getComputedStyle(el).rowGap), gap = isNaN(g0) ? 0 : g0, row = 2;   // 줄 간격 0 도 그대로 (칸 사이는 칸의 아래 여백)
        var size = function (c) {
          var a = c.firstChild; if (!a) return;
          var hh = a.getBoundingClientRect().height + (parseFloat(getComputedStyle(c).paddingBottom) || 0);   // 메모지 + 아래 간격
          c.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((hh + gap) / (row + gap)));
        };
        var list = Object.keys(cells.current).map(function (k) { return cells.current[k]; }).filter(Boolean);
        list.forEach(size);
        var ro = window.ResizeObserver ? new ResizeObserver(function (es) { es.forEach(function (e) { size(e.target.parentNode); }); }) : null;
        if (ro) list.forEach(function (c) { if (c.firstChild) ro.observe(c.firstChild); });
        // 사진이 늦게 뜨면 높이가 바뀜
        var imgs = [].slice.call(el.querySelectorAll('img'));
        var onImg = function (e) { var c = e.target.closest('.dy-c'); if (c) size(c); };
        imgs.forEach(function (im) { im.addEventListener('load', onImg); });
        return function () { if (ro) ro.disconnect(); imgs.forEach(function (im) { im.removeEventListener('load', onImg); }); };
      }, [p.items, n]);
      return h('ul', { ref: box, className: 'dy-m', style: { '--n': n } }, p.items.map(function (x, i) {
        var wide = n > 1 && ((x.len || 0) > LONG || (x.images || []).length >= 3);
        return h(Card, { key: x.id, x: x, i: i, wide: wide, nav: p.nav, cellRef: function (el) { cells.current[x.id] = el; } });
      }));
    }

    function List(p) {
      var c = p.c, posts = c.posts || [];
      return h('div', { className: 'dy' },
        posts.length ? h(Masonry, { items: posts, nav: p.nav })
          : h('p', { className: 'dy-empty sub' }, ic('notebook'), ' 아직 쓴 일기가 없습니다.'),
        h(ui.Pager, { p: c.pager }));
    }

    // 글 하나: 큰 메모지 한 장 + (엔진의) 수정 · 삭제 · 덧글
    function Post(p) {
      var c = p.c, x = c.post;
      return h('div', { className: 'dy dy-one' },
        h('article', { className: 'dy-paper is-one' },
          h('header', { className: 'dy-h' }, h(DateHead, { ymd: x.ymd || '' }), h('span', { className: 'lbl dy-au' }, x.author, x.is_guest_post ? ' (손님)' : '')),
          x.title ? h('h2', { className: 'dy-t' }, x.title) : null,
          h(ui.Html, { className: 'dy-b post-body', html: x.body }),
          h(Photos, { list: x.rest_images })),
        h(ui.PostActions, { c: c, nav: p.nav }));
    }

    App.boards.register('diary', { List: List, Post: Post });
  }
  boot();
})();
