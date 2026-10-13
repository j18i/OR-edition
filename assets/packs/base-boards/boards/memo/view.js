/* 기본 게시판 — 메모 (글귀 · 가사 스크랩 · 방명록)
   - 목록: 맨 위 작은 칸에 내용(+ 추신)을 써서 바로 남김(Ctrl+Enter), 아래는 카드가 메이슨리로 쌓임. 게시판 제목은 그리지 않음
   - 카드: 글 · 추신, 덧글이 있으면 오른쪽 위에 ⑪ 처럼 수. 글쓴이 · 시각은 마우스를 올렸을 때 (터치 화면은 늘)
   - 카드를 누르면 그 자리에서 아래로 덧글 · 덧글 쓰기가 펼쳐짐 (화면 전환 없음). ↗ 는 글 화면(수정 · 삭제). 도구 줄의 '글쓰기'는 정식 에디터
   - 제목 = 추신 (비우면 글의 첫 줄) → 제목이 글의 첫 줄과 다르면 추신으로 보여 줌
   - 본문 · 덧글은 서버가 목록에 함께 넘김 (pack.json boards[].list_body) — 서버가 정리한 HTML 이라 그대로 넣음
   홈 앱이 window.ORApp.boards.register 로 받음 (React 는 window.ORApp.React) */
(function () {
  'use strict';
  function boot() {
    var App = window.ORApp;
    if (!App || !App.React || !App.boards || !App.ui) return setTimeout(boot, 60);
    var R = App.React, h = R.createElement, useState = R.useState, useEffect = R.useEffect, useRef = R.useRef;
    var ui = App.ui;
    var toast = function (m, ok) { if (window.UI && UI.toast) UI.toast(m, ok); };
    var chars = function (s) { return Array.from(String(s || '')); };
    // 동그라미 숫자: ①~⑳ · ㉑~㉟ · ㊱~㊿, 그 위는 (n)
    var circled = function (n) {
      if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
      if (n <= 35) return String.fromCharCode(0x3251 + n - 21);
      if (n <= 50) return String.fromCharCode(0x32B1 + n - 36);
      return '(' + n + ')';
    };
    // 제목이 글의 첫 줄(자동 제목)이 아니면 추신
    var sourceOf = function (x) {
      var t = String(x.title || '').replace(/…$/, '').trim(), first = String(x.excerpt || '').trim();
      return t && first.indexOf(t) !== 0 ? x.title : '';
    };

    /* 바로 쓰기: 내용 + 추신 + (손님이면) 이름. 어느 칸에서든 Ctrl+Enter 로 남김 */
    function Quick(p) {
      var ts = useState(''), text = ts[0], setText = ts[1];
      var ss = useState(''), source = ss[0], setSource = ss[1];
      var ns = useState(''), name = ns[0], setName = ns[1];
      var gs = useState(false), guest = gs[0], setGuest = gs[1];
      var bs = useState(false), busy = bs[0], setBusy = bs[1];
      var ta = useRef(null), tok = useRef('');   // 손님은 앱의 처음 데이터에 CSRF 토큰이 없어 여기서 받아 둠 (account)
      useEffect(function () {
        var alive = true;
        p.nav.api('account').then(function (r) { tok.current = r.csrf || ''; if (alive) setGuest(!r.user); }).catch(function () {});
        return function () { alive = false; };
      }, []);
      var fit = function () { var t = ta.current; if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 260) + 'px'; };
      var send = function (e) {
        if (e) e.preventDefault();
        var body = text.trim();
        if (!body || busy) return;
        if (guest && !name.trim()) { toast('이름을 입력해 주십시오.', false); return; }
        var first = chars(body.split('\n')[0].trim()), src = source.trim();
        var fd = new FormData();
        fd.append('title', src ? chars(src).slice(0, 80).join('') : first.slice(0, 40).join('') + (first.length > 40 ? '…' : ''));
        fd.append('content', body);
        if (guest) fd.append('author_name', name.trim());
        if (tok.current) fd.append('csrf', tok.current);
        setBusy(true);
        p.nav.api('write', fd, { b: p.slug }).then(function () {
          setText(''); setSource(''); if (ta.current) ta.current.style.height = '';
          toast('남겼습니다.', true);
          p.nav.reload();
        }).catch(function (x) { toast(String(x.message || x), false); }).then(function () { setBusy(false); });
      };
      var key = function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); };
      return h('form', { className: 'memo-q', onSubmit: send },
        h('textarea', { ref: ta, rows: 1, value: text, maxLength: 3000, placeholder: '내용', 'aria-label': '내용',
          onChange: function (e) { setText(e.target.value); fit(); }, onKeyDown: key }),
        h('div', { className: 'memo-q-b' },
          h('input', { className: 'memo-q-src', value: source, maxLength: 80, placeholder: '추신', 'aria-label': '추신', onChange: function (e) { setSource(e.target.value); }, onKeyDown: key }),
          guest ? h('input', { className: 'memo-q-nm', value: name, maxLength: 20, placeholder: '이름', 'aria-label': '이름', onChange: function (e) { setName(e.target.value); }, onKeyDown: key }) : null,
          h('span', { className: 'lbl memo-q-n' }, chars(text).length ? chars(text).length + ' / 3000 · Ctrl+Enter' : ''),
          h('button', { type: 'submit', className: 'pt', disabled: busy || !text.trim() }, h('i', { className: 'ph ph-' + (busy ? 'circle-notch adm-spin' : 'paper-plane-tilt'), 'aria-hidden': 'true' }), '남기기')));
    }

    /* 카드: 누르면 그 자리에서 아래로 덧글 · 덧글 쓰기가 펼쳐짐 (화면 전환 없음). 글쓴이 · 시각은 마우스를 올렸을 때(또는 펼쳤을 때) */
    function Card(p) {
      var x = p.x, src = sourceOf(x);
      var os = useState(false), open = os[0], setOpen = os[1];
      var toggle = function (e) {
        if (e.target.closest && e.target.closest('a,button,input,textarea,select,label')) return;
        setOpen(!open);
      };
      return h('li', { id: 'memo-' + x.id, className: 'memo-c' + (open ? ' is-open' : ''), style: { '--i': p.i } },
        h('div', { className: 'memo-a', role: 'button', tabIndex: 0, 'aria-expanded': open, title: open ? '덧글 접기' : '덧글 보기 · 쓰기', onClick: toggle,
            onKeyDown: function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setOpen(!open); } } },
          x.cmt_n ? h('span', { className: 'memo-n', title: '덧글 ' + x.cmt_n + '개' }, circled(x.cmt_n), h('span', { className: 'sr' }, '덧글 ' + x.cmt_n + '개')) : null,
          x.body ? h(ui.Html, { className: 'memo-b post-body', html: x.body }) : h('p', { className: 'memo-b' }, x.excerpt || x.title),
          src ? h('p', { className: 'memo-src' }, src) : null,
          h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', h('span', null, x.date),
            h('a', { href: x.url, className: 'memo-go', title: '글 화면 (수정 · 삭제)' }, h('i', { className: 'ph ph-arrow-up-right', 'aria-hidden': 'true' }), h('span', { className: 'sr' }, '글 화면')))),
        h('div', { className: 'memo-cm', 'aria-hidden': !open },
          h('div', { className: 'memo-cm-in' }, open && x.comments ? h(ui.Comments, { init: x.comments, nav: p.nav, compact: true }) : null)));
    }

    /* 메이슨리: 카드마다 들어갈 줄을 순서대로 정해 둠 (i % 줄 수) — 카드가 펼쳐져 높이가 바뀌어도 다른 줄로 옮겨 가지 않음 */
    function Masonry(p) {
      var box = useRef(null), ns = useState(1), n = ns[0], setN = ns[1];
      useEffect(function () {
        var el = box.current;
        if (!el) return;
        var fit = function () { setN(Math.max(1, Math.floor((el.clientWidth + 12) / 252))); };   // 240px 칸 + 간격
        fit();
        var ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
        if (ro) ro.observe(el); else addEventListener('resize', fit);
        return function () { if (ro) ro.disconnect(); else removeEventListener('resize', fit); };
      }, []);
      var cols = [];
      for (var k = 0; k < n; k++) cols.push([]);
      p.items.forEach(function (x, i) { cols[i % n].push(h(Card, { key: x.id, x: x, i: i, nav: p.nav })); });
      return h('div', { ref: box, className: 'memo-m', style: { '--n': n } }, cols.map(function (cl, k) { return h('ul', { key: k, className: 'memo-col' }, cl); }));
    }

    function List(p) {
      var c = p.c, posts = c.posts || [];
      return h('div', { className: 'memo' },
        c.can_write ? h(Quick, { nav: p.nav, slug: c.board.slug }) : null,
        posts.length ? h(Masonry, { items: posts, nav: p.nav })
          : h('p', { className: 'memo-empty sub' }, '아직 남긴 글이 없습니다.'),
        h(ui.Pager, { p: c.pager }));
    }

    // 글 하나 (카드의 ↗ 로 들어온 경우): 크게 + (엔진의) 수정 · 삭제 · 덧글
    function Post(p) {
      var c = p.c, x = c.post, src = sourceOf({ title: x.title, excerpt: (x.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') });
      return h('div', { className: 'memo memo-one' },
        h('article', { className: 'memo-c is-one' },
          h(ui.Html, { className: 'memo-b post-body', html: x.body }),
          (x.rest_images || []).length ? h('div', { className: 'post-imgs' }, x.rest_images.map(function (im) { return h('figure', { className: 'pimg', key: im.no }, h('img', { src: im.thumb || im.src, alt: '', loading: 'lazy', 'data-zoom': im.src })); })) : null,
          src ? h('p', { className: 'memo-src' }, src) : null,
          h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', h('span', null, x.date + (x.updated ? ' (수정 ' + x.updated + ')' : '')))),
        h(ui.PostActions, { c: c, nav: p.nav }));
    }

    App.boards.register('memo', { List: List, Post: Post });
  }
  boot();
})();
