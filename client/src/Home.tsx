import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Boot, MeInfo, RoomBoot } from './types';
import type { Api } from './api';
import type { RoomLink } from './edit/RoomEditor';
import type { GridData } from './edit/GridEditor';
// 편집기는 관리자가 '편집'을 누를 때만 받음 (방문자 첫 화면에서 빠져 앱 묶음이 작아짐)
const RoomEditor = lazy(() => import('./edit/RoomEditor').then((m) => ({ default: m.RoomEditor })));
const GridEditor = lazy(() => import('./edit/GridEditor').then((m) => ({ default: m.GridEditor })));
import { useInner } from './boards/common';
import { Stickers } from './edit/Stickers';
import { RoomWidgets } from './edit/Widgets';

/** 예전 스크립트가 아직 안 불렸으면 잠깐 기다렸다가 (defer 스크립트 → 앱 순서라 보통 바로 있음) */
function whenReady(test: () => boolean, run: () => void) {
  let n = 0;
  const tick = () => { if (test()) run(); else if (++n < 80) window.setTimeout(tick, 50); };
  tick();
}

/** '홈에서 편집' 표시를 한 번만 꺼냄 (관리 화면이 남김) */
function takeEditFlag() {
  try { if (sessionStorage.getItem('or-edit')) { sessionStorage.removeItem('or-edit'); return true; } } catch { /* 무시 */ }
  return false;
}

/** 홈 화면: 원룸 또는 그리드 + 왼쪽 아래 내 정보 */
export function Home({ boot, api, me }: { boot: Boot; api: Api; me: MeInfo }) {
  useDockTips();
  if (boot.view === 'room' && boot.room) return <RoomView room={boot.room} me={me} api={api} csrf={boot.csrf} stickers={boot.stickers || []} />;
  if (boot.view === 'grid' && boot.grid) return <GridView grid={boot.grid} api={api} csrf={boot.csrf} me={me} stickers={boot.stickers || []} />;
  return null;
}

/** 원룸: 방 그림·확대는 room.js (캔버스 렌더러), 편집 모드는 앱(RoomEditor)이 맡음 */
function RoomView({ room, me, api, csrf, stickers }: { room: RoomBoot; me: MeInfo; api: Api; csrf: string; stickers: import('./edit/Stickers').Sticker[] }) {
  const sec = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  const [paint, setPaint] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [links, setLinks] = useState<RoomLink[]>(room.links);
  const on = useRef(false); on.current = editing;
  useEffect(() => {
    const el = sec.current;
    if (!el) return;
    whenReady(() => !!window.OrRoom?.mount, () => window.OrRoom!.mount(el));
    // 확대 단추 줄의 연필 → 편집 시작 (편집 중에는 편집기가 받아서 끝냄)
    const f = () => { if (!on.current && (el as unknown as { _or?: unknown })._or) setEditing(true); };
    el.addEventListener('room:edit', f);
    // 관리 > 메인 화면의 '홈에서 편집' 으로 새로 그려졌으면 방이 뜨는 대로 편집 시작
    const ready = () => { if (takeEditFlag()) setEditing(true); };
    el.addEventListener('room:ready', ready);
    if ((el as unknown as { _or?: unknown })._or) ready();
    return () => { el.removeEventListener('room:edit', f); el.removeEventListener('room:ready', ready); };
  }, []);
  const done = useCallback(() => { setEditing(false); setPaint(false); }, []);
  const a = room.admin;
  return (
    <section ref={sec} className={'room' + (room.menu ? '' : ' no-menu') + (editing ? ' room-editing' : '') + (paint ? ' re-painting' : '')} data-room={JSON.stringify(room.data)} aria-label="방"
      {...(a ? { 'data-admin': a.admin, 'data-edit': a.edit, 'data-csrf': a.csrf, 'data-app-edit': '1' } : {})}>
      <div className="room-stage">
        <div className="room-view"><canvas className="room-cv" role="img" aria-label="픽셀아트로 그린 공간. 가구를 누르면 메뉴가 열립니다" /></div>
        <span className="room-tip" hidden />
        {/* 예전 팝업 자리 (room.js 가 찾음 — 지금은 홈 위 창을 씀) */}
        <div className="room-pop" hidden role="dialog" aria-modal="true">
          <div className="room-pop-bar"><span className="lbl room-pop-t" />
            <button type="button" className="sq room-pop-x" title="닫기 (Esc)"><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
          <div className="room-pop-body" />
        </div>
        {editing && sec.current && <Suspense fallback={null}><RoomEditor sec={sec.current} api={api} onClose={done} onSaved={setLinks} onPaint={setPaint} /></Suspense>}
        {room.widgets && <RoomWidgets boot={room.widgets} api={api} csrf={csrf} editing={editing} slot={slot} />}
      </div>
      <DockMe me={me} find={() => sec.current?.querySelector<HTMLElement>('.room-zoom') || null} />
      <Stickers kind="room" init={stickers} editing={editing} api={api} csrf={csrf} getHost={() => sec.current?.querySelector<HTMLElement>('.room-view') || null}
        room={() => (sec.current as unknown as { _or?: { room: unknown } } | null)?._or?.room} onSlot={room.widgets?.boards ? setSlot : undefined} />
      {links.length > 0 && (
        <nav className="room-list il-wrap" aria-label="방 메뉴">
          {links.map((l) => (
            <a key={l.i} className="room-link il" href={l.href} data-item={l.i}><i className="ph ph-arrow-elbow-down-right" /><span className="t">{l.label}</span></a>
          ))}
        </nav>
      )}
    </section>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const today = () => { const d = new Date(), p = (n: number) => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const lines = (v: unknown) => String(v || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

/** 그리드: 블록은 스킨 템플릿으로 서버가 만든 HTML 그대로 (판매 스킨이 그대로 적용되게), 움직임은 home.js. 편집 모드는 앱(GridEditor) */
function GridView({ grid, api, csrf, me, stickers }: { grid: NonNullable<Boot['grid']>; api: Api; csrf: string; me: MeInfo; stickers: import('./edit/Stickers').Sticker[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState(grid.html);
  const [wrap, setWrap] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [data, setData] = useState<GridData | null>(null);
  const on = useRef(false); on.current = editing;
  const bento = useInner(html), dock = useInner(grid.dock);
  const load = useCallback(async () => {
    if (data) return data;
    const d = await api<GridData>('grid_data');
    setData(d);
    return d;
  }, [api, data]);
  const loadRef = useRef(load); loadRef.current = load;

  // 판(HTML)이 바뀔 때마다: 블록 움직임 붙이기 · 나타나기 · (관리자) 할 일·일정 바로 추가
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWrap(el.querySelector<HTMLElement>('.bento-wrap'));
    whenReady(() => !!window.ORHome, () => {
      window.ORHome!.init(el);
      window.ORMusicBlocks?.(el);
      el.querySelectorAll('.reveal').forEach((r) => r.classList.add('in'));
      window.dispatchEvent(new Event('or-home-ready'));   // 첫 로딩 화면(assets/boot.js)이 이걸 기다림
    });
    if (!grid.edit) return;
    return live(el, api, () => loadRef.current(), () => on.current, (h) => { setHtml(h); setData(null); });
  }, [html, grid.edit, api]);

  // 왼쪽 아래 연필 → 편집 시작 (편집 중에는 편집기가 받아서 끝냄)
  useEffect(() => {
    if (!grid.edit) return;
    const f = async (e: MouseEvent) => {
      if (on.current || !(e.target as Element).closest?.('[data-gz=edit]')) return;
      try { await loadRef.current(); setEditing(true); } catch (x) { window.UI?.toast?.(String((x as Error).message), false); }
    };
    document.addEventListener('click', f);
    return () => document.removeEventListener('click', f);
  }, [grid.edit]);
  // 관리 > 메인 화면의 '홈에서 편집' 으로 새로 그려졌으면 바로 편집
  useEffect(() => {
    if (!grid.edit || !takeEditFlag()) return;
    loadRef.current().then(() => setEditing(true)).catch(() => {});
  }, [grid.edit]);
  useEffect(() => {
    document.querySelectorAll('[data-gz=edit]').forEach((b) => b.setAttribute('aria-pressed', editing ? 'true' : 'false'));
    document.body.classList.toggle('grid-editing', editing);
  }, [editing]);

  return (
    <div className="app-grid">
      <div ref={box} className="app-bento" dangerouslySetInnerHTML={bento} />
      {/* 왼쪽 아래: 내 정보 상자(앱) + 보기 단추 줄(서버 HTML) */}
      <div className="gz-dock"><div className="app-dock" dangerouslySetInnerHTML={dock} /><DockMe me={me} find={() => box.current?.parentElement?.querySelector<HTMLElement>('.app-dock .room-zoom') || null} /></div>
      <Stickers kind="grid" init={stickers} editing={editing} api={api} csrf={csrf} getHost={() => box.current?.parentElement || null} />
      {editing && data && <Suspense fallback={null}><GridEditor data={data} wrap={wrap} api={api} csrf={csrf} html={html}
        onHtml={setHtml} onClose={() => { setEditing(false); setData(null); }} /></Suspense>}
    </div>
  );
}

/** 편집을 켜지 않고 바로 (관리자): 할 일·일정 + 로 추가, 할 일은 눌러서 끝남·안 끝남 */
function live(el: HTMLElement, api: Api, load: () => Promise<GridData>, editing: () => boolean, done: (h: string) => void) {
  const offs: (() => void)[] = [];
  const save = async (bi: number, opt: Any) => {
    try { const r = await api<{ html: string }>('block_save', { bi: String(bi), opt: JSON.stringify(opt) }); done(r.html); }
    catch (e) { window.UI?.toast?.(String((e as Error).message || '저장하지 못했습니다.'), false); }
  };
  const optOf = async (bi: number) => JSON.parse(JSON.stringify((await load()).grid.blocks[bi]?.opt || {}));
  el.querySelectorAll<HTMLElement>('.blk-todo[data-bi], .blk-calendar[data-bi]').forEach((b) => {
    const bi = +b.dataset.bi!, todo = b.classList.contains('blk-todo'), name = todo ? '할 일' : '일정';
    b.classList.add('ge-live');
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'ge-add sq pt'; add.title = name + ' 추가';
    add.innerHTML = '<i class="ph ph-plus"></i><span class="sr"></span>';
    add.querySelector('.sr')!.textContent = name + ' 추가';
    b.appendChild(add);
    const onAdd = (e: Event) => {
      e.preventDefault(); e.stopPropagation();
      if (editing()) return;
      const old = b.querySelector('.ge-qf'); if (old) { old.remove(); return; }
      const f = document.createElement('form'); f.className = 'ge-qf';
      if (!todo) { const d = document.createElement('input'); d.type = 'date'; d.value = today(); d.setAttribute('aria-label', '날짜'); f.appendChild(d); }
      const txt = document.createElement('input'); txt.placeholder = name; txt.maxLength = 60; txt.setAttribute('aria-label', name); f.appendChild(txt);
      const ok = document.createElement('button'); ok.type = 'submit'; ok.className = 'pt sq'; ok.title = '추가'; ok.innerHTML = '<i class="ph ph-check"></i><span class="sr">추가</span>'; f.appendChild(ok);
      f.addEventListener('click', (ev) => ev.stopPropagation());
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const t = txt.value.trim(); if (!t) { txt.focus(); return; }
        ok.disabled = true;
        const o = await optOf(bi);
        if (todo) o.items = lines(o.items).concat(['[ ] ' + t]).join('\n');
        else o.events = lines(o.events).concat([((f.querySelector('input[type=date]') as HTMLInputElement)?.value || today()) + ' | ' + t]).join('\n');
        await save(bi, o);
      });
      b.appendChild(f);
      txt.focus();
    };
    add.addEventListener('click', onAdd);
    offs.push(() => add.removeEventListener('click', onAdd));
    if (todo) b.querySelectorAll('.td-l li').forEach((li, i) => {
      const t = async (e: Event) => {
        if (editing()) return;
        e.preventDefault();
        li.classList.toggle('done');
        const o = await optOf(bi), L = lines(o.items);
        if (!L[i]) return;
        L[i] = /^\[[xXvV✓]\]/.test(L[i]) ? L[i].replace(/^\[[^\]]?\]\s*/, '[ ] ') : (/^\[[^\]]?\]/.test(L[i]) ? L[i].replace(/^\[[^\]]?\]\s*/, '[x] ') : '[x] ' + L[i]);
        o.items = L.join('\n');
        await save(bi, o);
      };
      li.addEventListener('click', t);
      offs.push(() => li.removeEventListener('click', t));
    });
  });
  return () => offs.forEach((f) => f());
}

/**
 * 왼쪽 아래 패널 하나로: (프사) 닉네임 권한 (로그아웃) | 확대 · 축소 · 편집 …
 * 조작 단추 줄(.room-zoom)은 room.js · 서버가 그리므로, 그 맨 앞에 칸을 하나 만들어 내 정보 상자를 React 포털로 넣음
 * (단추 줄이 끝내 없으면 예전처럼 따로 띄움)
 */
function DockMe({ me, find }: { me: MeInfo; find: () => HTMLElement | null }) {
  const [slot, setSlot] = useState<HTMLElement | null | false>(null);   // null = 찾는 중, false = 없음
  const findRef = useRef(find); findRef.current = find;
  useEffect(() => {
    let el: HTMLElement | null = null, n = 0, t = 0;
    const look = () => {
      const bar = findRef.current();
      if (bar) {
        el = bar.querySelector<HTMLElement>(':scope > .room-me-slot') || document.createElement('span');
        el.className = 'room-me-slot';
        bar.prepend(el); bar.classList.add('has-me');
        setSlot(el);
        return;
      }
      if (++n < 80) t = window.setTimeout(look, 50); else setSlot(false);
    };
    look();
    return () => { clearTimeout(t); if (el) { el.parentElement?.classList.remove('has-me'); el.remove(); } };
  }, []);
  if (slot === false) return <MeCard me={me} />;
  return slot ? createPortal(<><MeCard me={me} /><span className="room-zoom-sep" aria-hidden="true" /></>, slot) : null;
}

/** 마우스를 따라다니는 말풍선 (가구 이름표와 같은 모양): 올리면 뜨고 움직이면 따라오고 나가면 사라짐. 터치 · 키보드는 title 로 */
let tipEl: HTMLSpanElement | null = null, tipRoot: ReturnType<typeof createRoot> | null = null;
function showTip(content: React.ReactNode, cx: number, cy: number) {
  if (!tipEl) { tipEl = document.createElement('span'); tipEl.className = 'room-tip or-tip'; document.body.appendChild(tipEl); tipRoot = createRoot(tipEl); }
  flushSync(() => tipRoot!.render(content));
  tipEl.hidden = false;
  // 화면 끝에서 잘리지 않게: 말풍선 반 폭만큼 안쪽으로 (말풍선은 가운데 정렬 · 커서 위)
  const w = tipEl.offsetWidth || 160, x = Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, cx));
  tipEl.style.left = x + 'px'; tipEl.style.top = cy + 'px';
}
function hideTip() { if (tipEl) tipEl.hidden = true; }

/** 왼쪽 아래 단추 줄(원룸 · 그리드)의 단추마다 말풍선: 이름 + 짧은 설명. 단추는 room.js · 서버 HTML 이 만들므로 문서에서 한꺼번에 받음 */
const DOCK_TIPS: Record<string, [string, string]> = {
  'z:in': ['확대', ''], 'z:out': ['축소', ''], 'z:home': ['100%', ''],
  'z:edit': ['메인 화면 편집', '가구 · 바닥 · 벽 · 스티커 · 위젯'], 'z:admin': ['홈페이지 관리자', ''],
  'gz:in': ['펼치기', '넓은 지면으로 블럭 펼치기'], 'gz:out': ['모으기', '좁은 지면으로 블럭 모으기'], 'gz:home': ['기본', '설정값대로'],
  'gz:edit': ['메인 화면 편집', '블록 · 스티커'], 'gz:admin': ['홈페이지 관리자', ''],
  'logout': ['로그아웃', ''],
};
function useDockTips() {
  useEffect(() => {
    let on: HTMLElement | null = null;
    const keyOf = (b: HTMLElement) => (b.dataset.z ? 'z:' + b.dataset.z : b.dataset.gz ? 'gz:' + b.dataset.gz : b.dataset.tip || '');
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const b = (e.target as Element).closest?.<HTMLElement>('.room-zoom button, .room-zoom a.btn');
      if (!b || b.closest('.room-me-a')) { if (on) { hideTip(); if (on.dataset.t) on.title = on.dataset.t; on = null; } return; }
      if (on !== b) {
        if (on && on.dataset.t) on.title = on.dataset.t;
        on = b;
        if (b.title) { b.dataset.t = b.title; b.title = ''; }   // 브라우저 기본 말풍선과 겹치지 않게
      }
      const t = DOCK_TIPS[keyOf(b)], name = b.dataset.t || b.textContent?.trim() || '';
      if (!t && !name) return;
      showTip(t ? <>{t[0]}{t[1] && <small>{t[1]}</small>}</> : name, e.clientX, e.clientY);
    };
    const out = (e: PointerEvent) => { if (on && !on.contains(e.relatedTarget as Node)) { hideTip(); if (on.dataset.t) on.title = on.dataset.t; on = null; } };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerout', out);
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerout', out); hideTip(); };
  }, []);
}

function followTip(content: React.ReactNode) {
  const place = (e: React.PointerEvent) => { if (e.pointerType === 'mouse') showTip(content, e.clientX, e.clientY); };
  return {
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { e.currentTarget.dataset.t = e.currentTarget.title; e.currentTarget.title = ''; place(e); },   // 브라우저 기본 말풍선과 겹치지 않게
    onPointerMove: place,
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { hideTip(); e.currentTarget.title = e.currentTarget.dataset.t || ''; },
  };
}

/** 내 정보 상자 (프사 · 이름 · 권한 · 로그아웃) / 손님은 로그인·가입 */
export function MeCard({ me }: { me: MeInfo }) {
  if ('login' in me) {
    return (
      <div className="room-me guest">
        <a className="btn ghost" href={me.login} title="로그인"><i className="ph ph-sign-in" /><span className="t">로그인</span></a>
        {me.register && <a className="btn ghost" href={me.register} title="가입"><i className="ph ph-user-plus" /><span className="t">가입</span></a>}
      </div>
    );
  }
  return (
    <div className="room-me">
      <a className="room-me-a" href={me.me} title={me.levelName + ' · 누르면 내 정보 편집'} {...followTip(<>{me.levelName}<small>누르면 내 정보 편집</small></>)}>
        <span className="room-me-av" aria-hidden="true">{me.avatar ? <img src={me.avatar} alt="" /> : me.initial}</span>
        <span className="room-me-t"><b>{me.nickname}</b></span>
      </a>
      <form method="post" action={me.logout} className="inline">
        <input type="hidden" name="csrf" value={me.csrf} />
        <button type="submit" className="ghost sq" title="로그아웃" data-tip="logout"><i className="ph ph-sign-out" /><span className="sr">로그아웃</span></button>
      </form>
    </div>
  );
}
