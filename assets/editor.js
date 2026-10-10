/* 글쓰기 에디터 — textarea[data-editor] 에 도구 막대·이미지·미리보기를 붙임.
   본문은 표기 글자로 저장 (core/content.php render_body 가 그림): [b] [i] [u] [s] [font=id] [fold=제목] [html] [img:n] [imgs:1,2] - 목록 > 인용 ## 소제목
   이미지: 고르거나 끌어다 놓으면 바로 미리보기, 저장할 때 글과 함께 올라감. 번호는 '남긴 이미지 → 주소 → 새 파일' 순서 */
(function () {
  'use strict';
  var form = document.querySelector('[data-editor-form]');
  if (!form) return;
  var ta = form.querySelector('textarea[data-editor]');
  if (!ta) return;
  var timeline = form.dataset.timeline === '1';
  var fonts; try { fonts = JSON.parse(form.dataset.fonts || '[]'); } catch (e) { fonts = []; }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function icon(n) { return h('i', { class: 'ph ph-' + n }); }

  /* ---------- 글자 다루기 ---------- */
  function sel() { return { a: ta.selectionStart, b: ta.selectionEnd, t: ta.value.slice(ta.selectionStart, ta.selectionEnd) }; }
  function put(text, a, b, selA, selB) {
    ta.focus();
    ta.setRangeText(text, a, b, 'end');
    if (selA != null) ta.setSelectionRange(a + selA, a + selB);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** 고른 글자를 감싸기. 고른 게 없으면 표기 사이에 커서 */
  function wrap(open, close, hint) {
    var s = sel(), t = s.t || hint || '';
    put(open + t + close, s.a, s.b, open.length, open.length + t.length);
  }
  /** 고른 줄들 앞에 붙이기 (목록·인용) — 이미 붙어 있으면 뗌 */
  function prefix(mark) {
    var v = ta.value, a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1, b = v.indexOf('\n', ta.selectionEnd);
    if (b < 0) b = v.length;
    var lines = v.slice(a, b).split('\n'), n = 0;
    var all = lines.every(function (l) { return mark === '1. ' ? /^\d+[.)]\s/.test(l) : l.indexOf(mark) === 0; });
    var out = lines.map(function (l) {
      if (all) return mark === '1. ' ? l.replace(/^\d+[.)]\s/, '') : l.slice(mark.length);
      return (mark === '1. ' ? (++n) + '. ' : mark) + l;
    }).join('\n');
    put(out, a, b, 0, out.length);
  }
  /** 고른 부분을 줄 단위 블록으로 감싸기 (접기·HTML) */
  function block(open, close, hint) {
    var s = sel(), v = ta.value;
    var pre = s.a > 0 && v[s.a - 1] !== '\n' ? '\n' : '', post = s.b < v.length && v[s.b] !== '\n' ? '\n' : '';
    var t = s.t || hint;
    put(pre + open + '\n' + t + '\n' + close + post, s.a, s.b, pre.length + open.length + 1, pre.length + open.length + 1 + t.length);
  }
  /** 커서 자리에 한 줄로 넣기 (이미지) */
  function line(text) {
    var s = sel(), v = ta.value;
    var pre = s.a > 0 && v[s.a - 1] !== '\n' ? '\n' : '', post = v[s.b] !== '\n' ? '\n' : '';
    put(pre + text + post, s.a, s.b);
  }

  /* ---------- 도구 막대 ---------- */
  var bar = h('div', { class: 'ed-bar', role: 'toolbar', 'aria-label': '글 꾸미기' });
  function btn(ic, title, fn, label) {
    var b = h('button', { type: 'button', class: 'ghost ed-b' + (label ? '' : ' sq'), title: title }, [icon(ic), label ? h('span', { class: 'ed-bl', text: label }) : h('span', { class: 'sr', text: title })]);
    b.addEventListener('click', function () { fn(); });
    bar.appendChild(b);
    return b;
  }
  function sep() { bar.appendChild(h('span', { class: 'ed-sep', 'aria-hidden': 'true' })); }
  btn('text-b', '굵게 (Ctrl+B)', function () { wrap('[b]', '[/b]'); });
  btn('text-italic', '기울임 (Ctrl+I)', function () { wrap('[i]', '[/i]'); });
  btn('text-underline', '밑줄 (Ctrl+U)', function () { wrap('[u]', '[/u]'); });
  btn('text-strikethrough', '취소선', function () { wrap('[s]', '[/s]'); });
  // 글꼴: 홈페이지에 있는 모든 폰트
  if (fonts.length) {
    var fs = h('select', { class: 'ed-font', 'aria-label': '글꼴', title: '글꼴 (고른 글자에)' }, [h('option', { value: '', text: '글꼴' })]);
    fonts.forEach(function (f) { fs.appendChild(h('option', { value: f.id, text: f.name })); });
    fs.addEventListener('change', function () { if (fs.value) wrap('[font=' + fs.value + ']', '[/font]'); fs.value = ''; });
    bar.appendChild(fs);
  }
  sep();
  btn('list-bullets', '글머리 목록', function () { prefix('- '); });
  btn('list-numbers', '번호 목록', function () { prefix('1. '); });
  btn('quotes', '인용', function () { prefix('> '); });
  btn('text-h-two', '소제목', function () { prefix('## '); });
  sep();
  btn('caret-circle-down', '접기·펼치기', function () { var tt = prompt('접기 제목 (누르면 펼쳐지는 글자)', '더 보기'); if (tt === null) return; block('[fold=' + tt.replace(/[\]\n]/g, '') + ']', '[/fold]', '숨길 내용'); }, '접기');
  btn('link-simple', '링크 (https 주소는 그대로 써도 링크가 됨)', function () { var u = prompt('주소 (https://…)', 'https://'); if (u && /^https:\/\//.test(u)) { var s = sel(); put((s.t ? s.t + ' ' : '') + u, s.a, s.b); } });
  btn('code', 'HTML (허용한 태그만 남음)', function () { block('[html]', '[/html]', '<p>HTML</p>'); }, 'HTML');
  var tray = form.querySelector('[data-ed-tray]');
  if (tray) { sep(); btn('image-square', '이미지 넣기', function () { picker.click(); }, '이미지'); }
  var pvBtn = btn('eye', '미리보기', function () { togglePreview(); }, '미리보기');
  pvBtn.classList.add('ed-pvb');
  ta.parentNode.insertBefore(bar, ta);

  ta.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); wrap('[b]', '[/b]'); }
    else if (k === 'i') { e.preventDefault(); wrap('[i]', '[/i]'); }
    else if (k === 'u') { e.preventDefault(); wrap('[u]', '[/u]'); }
  });

  /* ---------- 이미지: 고르기·끌어다 놓기 → 미리보기 + 저장할 때 함께 올라감 ---------- */
  var picker = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', multiple: true, hidden: true });
  form.appendChild(picker);
  var real = form.querySelector('[data-ed-files]'), thumbs = form.querySelector('[data-ed-thumbs]'), urls = form.querySelector('[name=img_urls]');
  var added = [];   // { file, url }
  function keptOld() { return Array.prototype.slice.call(thumbs ? thumbs.querySelectorAll('[data-old]') : []).filter(function (l) { return l.querySelector('input').checked; }); }
  function urlList() { return urls ? urls.value.split(/\s+/).filter(function (u) { return /^https:\/\//.test(u); }) : []; }
  function base() { return keptOld().length + urlList().length; }
  function syncFiles() {
    if (!real) return;
    try { var dt = new DataTransfer(); added.forEach(function (a) { dt.items.add(a.file); }); real.files = dt.files; } catch (e) { /* 아주 오래된 브라우저: 마지막에 고른 것만 */ }
  }
  function drawThumbs() {
    if (!thumbs) return;
    thumbs.querySelectorAll('.wr-new').forEach(function (n) { n.remove(); });
    // 남긴 이미지 번호도 다시 매김 (빼면 뒤 번호가 당겨짐)
    keptOld().forEach(function (l, i) { l.querySelector('.wr-no').textContent = i + 1; });
    var b0 = base();
    added.forEach(function (a, i) {
      var no = b0 + i + 1;
      var el = h('span', { class: 'wr-thumb wr-new', title: no + '번 · 누르면 글에 넣기' }, [
        h('img', { src: a.url, alt: '' }), h('span', { class: 'tag ink wr-no', text: String(no) }),
        h('button', { type: 'button', class: 'sq danger wr-x', title: '빼기', onclick: function (e) { e.stopPropagation(); URL.revokeObjectURL(a.url); added.splice(i, 1); syncFiles(); drawThumbs(); } }, [icon('x')])
      ]);
      el.addEventListener('click', function () { line('[img:' + no + ']'); });
      thumbs.appendChild(el);
    });
  }
  function addFiles(list) {
    var files = Array.prototype.filter.call(list, function (f) { return /^image\/(png|jpeg|gif|webp)$/.test(f.type); });
    if (!files.length) return;
    var first = base() + added.length + 1;
    files.forEach(function (f) { added.push({ file: f, url: URL.createObjectURL(f) }); });
    syncFiles(); drawThumbs();
    // 알아서 배치: 일반 게시판은 커서 자리에 넣음 (한 장 = 크게, 여러 장 = 묶음). 로드비는 글 아래에 저절로 묶여 나옴
    if (!timeline) {
      var nums = files.map(function (f, i) { return first + i; });
      line(nums.length === 1 ? '[img:' + nums[0] + ']' : '[imgs:' + nums.join(',') + ']');
    }
  }
  if (tray) {
    var pick = tray.querySelector('[data-ed-pick]');
    pick && pick.addEventListener('click', function () { picker.click(); });
    picker.addEventListener('change', function () { addFiles(picker.files); picker.value = ''; });
    [tray, ta].forEach(function (zone) {
      zone.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); tray.classList.add('drag'); } });
      zone.addEventListener('dragleave', function () { tray.classList.remove('drag'); });
      zone.addEventListener('drop', function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); tray.classList.remove('drag'); addFiles(e.dataTransfer.files); });
    });
    ta.addEventListener('paste', function (e) { var f = e.clipboardData && e.clipboardData.files; if (f && f.length) { e.preventDefault(); addFiles(f); } });
    thumbs && thumbs.addEventListener('change', drawThumbs);
    urls && urls.addEventListener('input', drawThumbs);
    // 기존 그림 누르면 글에 넣기
    thumbs && thumbs.querySelectorAll('[data-old] img').forEach(function (im) {
      im.addEventListener('click', function (e) { e.preventDefault(); var l = im.closest('[data-old]'); var i = keptOld().indexOf(l); if (i >= 0) line('[img:' + (i + 1) + ']'); });
    });
  }

  /* ---------- 미리보기: 서버와 똑같이 그린 결과 (새 그림은 화면에서 바꿔 끼움) ---------- */
  var pv = h('div', { class: 'ed-pv post', hidden: true });
  ta.parentNode.insertBefore(pv, ta.nextSibling);
  function togglePreview() {
    if (!pv.hidden) { pv.hidden = true; ta.hidden = false; pvBtn.classList.remove('on'); ta.focus(); return; }
    var fd = new FormData();
    fd.append('csrf', form.querySelector('[name=csrf]').value);
    fd.append('content', ta.value);
    var imgs = keptOld().map(function (l) { return l.dataset.old; }).concat(urlList(), added.map(function (a, i) { return 'new:' + i; }));
    fd.append('images', JSON.stringify(imgs));
    pvBtn.classList.add('on');
    fetch(form.dataset.preview, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      pv.innerHTML = html;
      var b0 = base();
      pv.querySelectorAll('img[src*="#new"]').forEach(function (im) { var i = +im.getAttribute('src').split('#new')[1] - b0; if (added[i]) im.src = added[i].url; });
      pv.hidden = false; ta.hidden = true;
    }).catch(function () { pvBtn.classList.remove('on'); });
  }
  // 미리보기 상태로 저장해도 글은 그대로 보내짐 (textarea 는 숨겨도 전송됨)
  form.addEventListener('submit', function () { if (!pv.hidden) { pv.hidden = true; ta.hidden = false; } });
})();
