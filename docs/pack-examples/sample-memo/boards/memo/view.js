/* 견본 게시판 팩 — 메모 (문구 · 방명록 용)
   - 목록: 맨 위 작은 입력 칸에 바로 줄글을 써서 등록(Ctrl+Enter), 아래는 단정한 카드가 메이슨리로 쌓임. 게시판 제목은 그리지 않음
   - 카드를 누르면 그 글 (덧글 · 수정 · 삭제). 도구 줄의 '글쓰기'는 그대로 정식 에디터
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

    /* 바로 쓰기: 줄글 + (손님이면) 이름. 제목은 첫 줄에서 */
    function Quick(p) {
      var ts = useState(''), text = ts[0], setText = ts[1];
      var ns = useState(''), name = ns[0], setName = ns[1];
      var gs = useState(false), guest = gs[0], setGuest = gs[1];
      var tok = useRef('');   // 손님은 앱의 처음 데이터에 CSRF 토큰이 없어 여기서 받아 둠 (account)
      var bs = useState(false), busy = bs[0], setBusy = bs[1];
      var ta = useRef(null);
      useEffect(function () {
        var alive = true;
        p.nav.api('account').then(function (r) { tok.current = r.csrf || ''; if (alive) setGuest(!r.user); }).catch(function () {});
        return function () { alive = false; };
      }, []);
      var fit = function () { var t = ta.current; if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 240) + 'px'; };
      var send = function (e) {
        if (e) e.preventDefault();
        var body = text.trim();
        if (!body || busy) return;
        if (guest && !name.trim()) { toast('이름을 적어 주세요.', false); return; }
        var first = body.split('\n')[0].trim();
        var fd = new FormData();
        fd.append('title', Array.from(first).slice(0, 40).join('') + (Array.from(first).length > 40 ? '…' : ''));
        fd.append('content', body);
        if (guest) fd.append('author_name', name.trim());
        if (tok.current) fd.append('csrf', tok.current);
        setBusy(true);
        p.nav.api('write', fd, { b: p.slug }).then(function () {
          setText(''); if (ta.current) ta.current.style.height = '';
          toast('남겼어요.', true);
          p.nav.reload();
        }).catch(function (x) { toast(String(x.message || x), false); }).then(function () { setBusy(false); });
      };
      return h('form', { className: 'memo-q', onSubmit: send },
        h('textarea', { ref: ta, rows: 1, value: text, maxLength: 3000, placeholder: '한마디 남기기…', 'aria-label': '메모 내용',
          onChange: function (e) { setText(e.target.value); fit(); },
          onKeyDown: function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); } }),
        h('div', { className: 'memo-q-b' },
          guest ? h('input', { value: name, maxLength: 20, placeholder: '이름', 'aria-label': '이름', onChange: function (e) { setName(e.target.value); } }) : null,
          h('span', { className: 'lbl memo-q-n' }, Array.from(text).length ? Array.from(text).length + ' / 3000 · Ctrl+Enter' : ''),
          h('button', { type: 'submit', className: 'pt', disabled: busy || !text.trim() }, h('i', { className: 'ph ph-' + (busy ? 'circle-notch adm-spin' : 'paper-plane-tilt'), 'aria-hidden': 'true' }), '남기기')));
    }

    function List(p) {
      var c = p.c, posts = c.posts || [];
      return h('div', { className: 'memo' },
        c.can_write ? h(Quick, { nav: p.nav, slug: c.board.slug }) : null,
        posts.length ? h('ul', { className: 'memo-m' }, posts.map(function (x, i) {
          return h('li', { key: x.id, className: 'memo-c', style: { '--i': i } },
            h('a', { href: x.url, className: 'memo-a', title: '이 메모 열기' },
              x.body ? h(ui.Html, { className: 'memo-b post-body', html: x.body }) : h('p', { className: 'memo-b' }, x.excerpt || x.title),
              h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', ' · ', x.date)));
        })) : h('p', { className: 'memo-empty sub' }, '아직 남긴 글이 없어요.'),
        h(ui.Pager, { p: c.pager }));
    }

    function Post(p) {
      var c = p.c, x = c.post;
      return h('div', { className: 'memo memo-one' },
        h('article', { className: 'memo-c is-one' },
          h(ui.Html, { className: 'memo-b post-body', html: x.body }),
          (x.rest_images || []).length ? h('div', { className: 'post-imgs' }, x.rest_images.map(function (im) { return h('figure', { className: 'pimg', key: im.no }, h('img', { src: im.src, alt: '', loading: 'lazy', 'data-zoom': '' })); })) : null,
          h('span', { className: 'memo-f lbl' }, h('b', null, x.author), x.is_guest_post ? ' (손님)' : '', ' · ', x.date, x.updated ? ' (수정 ' + x.updated + ')' : '')),
        h(ui.PostActions, { c: c, nav: p.nav }),
        c.comments ? h(ui.Comments, { init: c.comments, nav: p.nav }) : null);
    }

    App.boards.register('memo', { List: List, Post: Post });
  }
  boot();
})();
