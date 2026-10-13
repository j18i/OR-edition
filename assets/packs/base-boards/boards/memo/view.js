/* 기본 게시판 — 메모 (글귀 · 가사 스크랩 · 방명록)
   - 목록: 맨 위 작은 칸에 옮겨 적고(+ 출처) 바로 남김(Ctrl+Enter), 아래는 발췌 카드가 메이슨리로 쌓임. 게시판 제목은 그리지 않음
   - 카드: 큰 따옴표 · 발췌한 글 · '— 출처', 덧글이 있으면 오른쪽 위에 ⑪ 처럼 수
   - 카드를 누르면 그 글 (덧글 · 수정 · 삭제는 엔진의 PostActions). 도구 줄의 '글쓰기'는 그대로 정식 에디터
   - 제목 = 출처 (비우면 글의 첫 줄) → 제목이 글의 첫 줄과 다르면 출처로 보여 줌
   - 본문은 서버가 목록에 함께 넘김 (pack.json boards[].list_body) — 서버가 정리한 HTML 이라 그대로 넣음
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
    // 제목이 글의 첫 줄(자동 제목)이 아니면 출처
    var sourceOf = function (x) {
      var t = String(x.title || '').replace(/…$/, '').trim(), first = String(x.excerpt || '').trim();
      return t && first.indexOf(t) !== 0 ? x.title : '';
    };

    /* 바로 쓰기: 옮겨 적을 글 + 출처 + (손님이면) 이름 */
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
        if (guest && !name.trim()) { toast('이름을 적어 주세요.', false); return; }
        var first = chars(body.split('\n')[0].trim()), src = source.trim();
        var fd = new FormData();
        fd.append('title', src ? chars(src).slice(0, 80).join('') : first.slice(0, 40).join('') + (first.length > 40 ? '…' : ''));
        fd.append('content', body);
        if (guest) fd.append('author_name', name.trim());
        if (tok.current) fd.append('csrf', tok.current);
        setBusy(true);
        p.nav.api('write', fd, { b: p.slug }).then(function () {
          setText(''); setSource(''); if (ta.current) ta.current.style.height = '';
          toast('옮겨 적었어요.', true);
          p.nav.reload();
        }).catch(function (x) { toast(String(x.message || x), false); }).then(function () { setBusy(false); });
      };
      return h('form', { className: 'memo-q', onSubmit: send },
        h('span', { className: 'memo-q-mark', 'aria-hidden': 'true' }, '“'),
        h('textarea', { ref: ta, rows: 1, value: text, maxLength: 3000, placeholder: '마음에 남은 글귀 · 가사를 옮겨 적기…', 'aria-label': '옮겨 적을 글',
          onChange: function (e) { setText(e.target.value); fit(); },
          onKeyDown: function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); } }),
        h('div', { className: 'memo-q-b' },
          h('label', { className: 'memo-q-src' }, h('span', { 'aria-hidden': 'true' }, '—'),
            h('input', { value: source, maxLength: 80, placeholder: '출처 (책 · 노래 · 사람)', 'aria-label': '출처', onChange: function (e) { setSource(e.target.value); } })),
          guest ? h('input', { className: 'memo-q-nm', value: name, maxLength: 20, placeholder: '이름', 'aria-label': '이름', onChange: function (e) { setName(e.target.value); } }) : null,
          h('span', { className: 'lbl memo-q-n' }, chars(text).length ? chars(text).length + ' / 3000' : ''),
          h('button', { type: 'submit', className: 'pt', disabled: busy || !text.trim() }, h('i', { className: 'ph ph-' + (busy ? 'circle-notch adm-spin' : 'quotes'), 'aria-hidden': 'true' }), '남기기')));
    }

    function Card(p) {
      var x = p.x, src = sourceOf(x);
      return h('li', { className: 'memo-c', style: { '--i': p.i } },
        h('a', { href: x.url, className: 'memo-a', title: '이 글귀 열기' },
          x.cmt_n ? h('span', { className: 'memo-n', title: '덧글 ' + x.cmt_n + '개' }, circled(x.cmt_n), h('span', { className: 'sr' }, '덧글 ' + x.cmt_n + '개')) : null,
          h('span', { className: 'memo-mark', 'aria-hidden': 'true' }, '“'),
          x.body ? h(ui.Html, { className: 'memo-b post-body', html: x.body }) : h('p', { className: 'memo-b' }, x.excerpt || x.title),
          src ? h('cite', { className: 'memo-src' }, '— ', src) : null,
          h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', h('span', null, x.date))));
    }

    function List(p) {
      var c = p.c, posts = c.posts || [];
      return h('div', { className: 'memo' },
        c.can_write ? h(Quick, { nav: p.nav, slug: c.board.slug }) : null,
        posts.length ? h('ul', { className: 'memo-m' }, posts.map(function (x, i) { return h(Card, { key: x.id, x: x, i: i }); }))
          : h('p', { className: 'memo-empty sub' }, '아직 옮겨 적은 글귀가 없어요.'),
        h(ui.Pager, { p: c.pager }));
    }

    // 글 하나: 발췌 카드 크게 + (엔진의) 수정 · 삭제 · 덧글
    function Post(p) {
      var c = p.c, x = c.post, src = sourceOf({ title: x.title, excerpt: (x.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') });
      return h('div', { className: 'memo memo-one' },
        h('article', { className: 'memo-c is-one' },
          h('span', { className: 'memo-mark', 'aria-hidden': 'true' }, '“'),
          h(ui.Html, { className: 'memo-b post-body', html: x.body }),
          (x.rest_images || []).length ? h('div', { className: 'post-imgs' }, x.rest_images.map(function (im) { return h('figure', { className: 'pimg', key: im.no }, h('img', { src: im.src, alt: '', loading: 'lazy', 'data-zoom': '' })); })) : null,
          src ? h('cite', { className: 'memo-src' }, '— ', src) : null,
          h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', h('span', null, x.date + (x.updated ? ' (수정 ' + x.updated + ')' : '')))),
        h(ui.PostActions, { c: c, nav: p.nav }));
    }

    App.boards.register('memo', { List: List, Post: Post });
  }
  boot();
})();
