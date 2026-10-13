/* 메인 화면 바로 편집 (관리자에게만 실림) — 오른쪽 아래 '블록 편집'을 켜면 블록마다 연필이 생기고,
   누르면 그 블록의 내용(일정·글·링크·디데이…)을 그 자리에서 고쳐 저장. 위치·크기는 관리자 > 메인 화면에서 */
(function () {
  'use strict';
  // 홈 앱(React)은 블록 HTML 을 넣은 뒤 ORGridEdit.init(그 상자) 를 부름
  window.ORGridEdit = { init: init };
  if (!document.getElementById('or-app')) init(document);
  function init(root) {
  var wrap = root.querySelector('[data-grid-edit]');
  if (!wrap || !window.GridFields || wrap._ge) return;
  wrap._ge = 1;
  var D; try { D = JSON.parse(wrap.dataset.gridEdit); } catch (e) { return; }
  var GF = window.GridFields, h = GF.h;
  var env = { boards: [{ value: '', label: '전체 게시판' }].concat(D.boards || []), upload: GF.uploader(D.action, D.csrf) };
  var on = false, panel = null;

  // 블록 편집 켜기: 왼쪽 아래 단추 줄의 연필 (없으면 예전처럼 오른쪽 아래)
  var tog = document.querySelector('[data-gz=edit]');
  if (!tog) { tog = h('button', { type: 'button', class: 'ge-tog', 'aria-pressed': 'false', title: '블록 내용 바로 고치기' }, [h('i', { class: 'ph ph-pencil-simple-line' }), h('span', { text: '블록 편집' })]); document.body.appendChild(tog); }
  tog.setAttribute('aria-pressed', 'false');
  tog.addEventListener('click', function () {
    on = !on;
    tog.setAttribute('aria-pressed', on ? 'true' : 'false');
    wrap.classList.toggle('ge-on', on);
    if (!on) close();
  });

  // 블록마다 연필 단추
  wrap.querySelectorAll('.blk[data-bi]').forEach(function (b) {
    var bi = +b.dataset.bi, info = D.blocks[bi];
    if (!info) return;
    var name = (D.labels[info.type] || [info.type])[0];
    var btn = h('button', { type: 'button', class: 'ge-pen sq', title: name + ' 고치기' }, [h('i', { class: 'ph ph-pencil-simple' }), h('span', { class: 'sr', text: name + ' 고치기' })]);
    b.appendChild(btn);
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(b, bi); });
    // 편집 중에는 블록 안 링크를 눌러도 이동하지 않고 편집 창을 엶
    b.addEventListener('click', function (e) {
      if (!on || e.target.closest('.ge-pen')) return;
      if (e.target.closest('a,button,input,label,select,textarea')) { e.preventDefault(); e.stopPropagation(); open(b, bi); }
    }, true);
  });

  function close() {
    if (!panel) return;
    var p = panel; panel = null;
    p.classList.add('out');
    wrap.querySelectorAll('.blk.ge-cur').forEach(function (x) { x.classList.remove('ge-cur'); });
    setTimeout(function () { p.remove(); }, 180);
  }
  function open(blk, bi) {
    close();
    var info = D.blocks[bi], opt = JSON.parse(JSON.stringify(info.opt || {}));
    var label = D.labels[info.type] || [info.type, 'square'];
    blk.classList.add('ge-cur');
    var body = h('div', { class: 'ge-body' }, GF.build(info.type, opt, env));
    if (!body.children.length) body.appendChild(h('p', { class: 'sub small', text: '이 블록은 고칠 내용이 없습니다. (위치·크기는 관리자 > 메인 화면)' }));
    var save = h('button', { type: 'button', class: 'pt' }, [h('i', { class: 'ph ph-floppy-disk' }), '저장']);
    panel = h('div', { class: 'ge-panel', role: 'dialog', 'aria-label': label[0] + ' 고치기' }, [
      h('div', { class: 'ge-head' }, [h('i', { class: 'ph ph-' + label[1] }), h('b', { text: label[0] }), h('span', { class: 'lbl', text: '#' + (bi + 1) }),
        h('button', { type: 'button', class: 'ghost sq', title: '닫기 (Esc)', onclick: close }, [h('i', { class: 'ph ph-x' })])]),
      body,
      h('div', { class: 'ge-foot' }, [h('a', { class: 'btn ghost', href: D.action + '#m-grid' }, [h('i', { class: 'ph ph-squares-four' }), '위치·크기']), h('span', { class: 'grow' }), save])
    ]);
    document.body.appendChild(panel);
    // 블록 옆에 띄움 (좁은 화면에서는 아래에서 올라오는 시트)
    if (window.innerWidth > 720) {
      var r = blk.getBoundingClientRect(), w = 320;
      var left = r.right + 8 + w < window.innerWidth ? r.right + 8 : Math.max(8, r.left - w - 8);
      panel.style.left = left + scrollX + 'px';
      panel.style.top = Math.max(scrollY + 8, r.top + scrollY) + 'px';
    }
    var first = panel.querySelector('input,textarea,select'); first && first.focus();
    save.addEventListener('click', function () {
      save.disabled = true;
      var fd = new FormData();
      fd.append('csrf', D.csrf); fd.append('do', 'block_save'); fd.append('bi', String(bi)); fd.append('opt', JSON.stringify(opt));
      fetch(D.action, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) throw j.msg;
          window.UI && UI.toast(j.msg, true);
          trySet('ge-on', '1');
          location.reload();
        })
        .catch(function (m) { save.disabled = false; window.UI && UI.toast(String(m || '저장하지 못했습니다.'), false); });
    });
  }
  /* ---------- 할 일 · 캘린더: 편집을 켜지 않아도 바로 (+ 로 추가, 할 일은 눌러서 끝남·안 끝남) ---------- */
  function saveOpt(bi, opt, done) {
    var fd = new FormData();
    fd.append('csrf', D.csrf); fd.append('do', 'block_save'); fd.append('bi', String(bi)); fd.append('opt', JSON.stringify(opt));
    return fetch(D.action, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw j.msg; if (done) done(); location.reload(); })
      .catch(function (m) { window.UI && UI.toast(String(m || '저장하지 못했습니다.'), false); });
  }
  function lines(v) { return String(v || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  wrap.querySelectorAll('.blk[data-bi]').forEach(function (b) {
    var bi = +b.dataset.bi, info = D.blocks[bi];
    if (!info || (info.type !== 'todo' && info.type !== 'calendar')) return;
    var opt = info.opt || {}, todo = info.type === 'todo';
    b.classList.add('ge-live');
    var add = h('button', { type: 'button', class: 'ge-add sq pt', title: todo ? '할 일 추가' : '일정 추가' }, [h('i', { class: 'ph ph-plus' }), h('span', { class: 'sr', text: todo ? '할 일 추가' : '일정 추가' })]);
    b.appendChild(add);
    add.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var old = b.querySelector('.ge-qf'); if (old) { old.remove(); return; }
      var txt = h('input', { placeholder: todo ? '할 일' : '일정', maxlength: 60, 'aria-label': todo ? '할 일' : '일정' });
      var day = todo ? null : h('input', { type: 'date', value: today(), 'aria-label': '날짜' });
      var ok = h('button', { type: 'submit', class: 'pt sq', title: '추가' }, [h('i', { class: 'ph ph-check' }), h('span', { class: 'sr', text: '추가' })]);
      var f = h('form', { class: 'ge-qf' }, [day, txt, ok]);
      f.addEventListener('click', function (ev) { ev.stopPropagation(); });
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var t = txt.value.trim(); if (!t) { txt.focus(); return; }
        ok.disabled = true;
        var o = JSON.parse(JSON.stringify(opt));
        if (todo) o.items = lines(o.items).concat(['[ ] ' + t]).join('\n');
        else o.events = lines(o.events).concat([(day.value || today()) + ' | ' + t]).join('\n');
        saveOpt(bi, o);
      });
      b.appendChild(f);
      (day && !todo ? txt : txt).focus();
    });
    if (todo) b.querySelectorAll('.td-l li').forEach(function (li, i) {
      li.addEventListener('click', function (e) {
        if (on) return;
        e.preventDefault();
        var L = lines(opt.items); if (!L[i]) return;
        L[i] = /^\[[xXvV✓]\]/.test(L[i]) ? L[i].replace(/^\[[^\]]?\]\s*/, '[ ] ') : (/^\[[^\]]?\]/.test(L[i]) ? L[i].replace(/^\[[^\]]?\]\s*/, '[x] ') : '[x] ' + L[i]);
        li.classList.toggle('done');
        var o = JSON.parse(JSON.stringify(opt)); o.items = L.join('\n');
        saveOpt(bi, o);
      });
    });
  });

  function trySet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* 저장소를 못 써도 괜찮음 */ } }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  document.addEventListener('pointerdown', function (e) {
    if (panel && !panel.contains(e.target) && !e.target.closest('.ge-pen,.gf-ipk') && !e.target.closest('.blk.ge-cur')) close();
  });
  // 저장하고 새로 고친 뒤에도 편집 상태 유지
  try { if (sessionStorage.getItem('ge-on')) { sessionStorage.removeItem('ge-on'); tog.click(); } } catch (e) { /* 무시 */ }
  }
})();
