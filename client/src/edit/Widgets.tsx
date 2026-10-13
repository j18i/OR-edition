import { tbFade } from './tbFade';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Api } from '../api';

/* 방 위젯 (core/widgets.php): 그리드 블록을 방 위에 띄움
   - 펼친 창(panel): 무대 안 x · y(%) 자리에 w × h 크기로 늘 보임
   - 아이콘(icon): 바탕화면 아이콘처럼 있다가 누르면 창이 펼쳐짐 (화면 밖으로 나가지 않게 맞춤)
   - 좁은 화면(640px 이하)은 모두 아이콘으로 오른쪽 위에 줄 세우고, 펼친 창은 화면 가운데
   - 관리자: 방 편집 중 스티커 책갈피 옆 '위젯' 책갈피 → 서랍에서 추가 · 내용(GridFields) · 모양 · 크기, 무대에서 끌어 옮기고 모서리로 크기. 고치는 대로 저장 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
export interface Widget { id: string; type: string; opt: Record<string, Any>; mode: 'panel' | 'icon'; x: number; y: number; w: number; h: number }
export interface WidgetType { label: string; icon: string; fields?: Any[] }
export interface WidgetBoot {
  list: Widget[]; html: Record<string, string>;
  types?: Record<string, WidgetType>; boards?: { value: string; label: string }[]; upload?: string;
}

const GF = (): Any => (window as Any).GridFields;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const toast = (m: string, ok?: boolean) => window.UI?.toast?.(m, ok);
const MAX = 16;
const SIZES: [string, number, number][] = [['작게', 180, 140], ['보통', 240, 220], ['크게', 320, 320], ['넓게', 440, 220], ['길게', 220, 420]];

function useNarrow() {
  const q = '(max-width:640px)';
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q), f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return on;
}

/** 블록 HTML 을 넣고 그리드와 같은 움직임(home.js)을 붙임. HTML 이 바뀔 때만 다시 넣음 */
function Body({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = html;
    const go = () => window.ORHome?.init(el);
    if (window.ORHome) go(); else window.addEventListener('load', go, { once: true });
  }, [html]);
  return <div ref={ref} className="rw-body" />;
}

const nameOf = (w: Widget, types: Record<string, WidgetType>) => String(w.opt?.title || '').trim() || types[w.type]?.label || w.type;

/** 방 위 위젯 층 + (관리자) 위젯 설정 창 */
export function RoomWidgets({ boot, api, csrf, editing: roomEdit, slot }: { boot: WidgetBoot; api: Api; csrf: string; editing: boolean; slot: HTMLElement | null }) {
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);              // 위젯 책갈피 서랍 열림 = 위젯 편집 중
  const [fold, setFold] = useState(false);                  // 편집은 계속하면서 설정 창만 접음 (방 위가 가려지지 않게)
  const [moving, setMoving] = useState(false);              // 위젯을 끄는 중: 서랍이 흐려지며 비켜 줌
  const editing = roomEdit && drawer && !!boot.boards;
  const [list, setList] = useState<Widget[]>(boot.list || []);
  const [html, setHtml] = useState<Record<string, string>>(boot.html || {});
  const [open, setOpen] = useState<string | null>(null);   // 펼친 아이콘 위젯
  const [sel, setSel] = useState<string | null>(null);     // 편집 중 고른 위젯
  const types = boot.types || {};
  const listRef = useRef(list); listRef.current = list;
  const timer = useRef(0);
  const layer = useRef<HTMLDivElement>(null);

  // 고친 뒤 잠깐 쉬면 저장 → 서버가 검사한 목록 · 새 HTML
  const save = (next: Widget[], now = false) => {
    setList(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      api<{ list: Widget[]; html: Record<string, string> }>('widget_save', { list: JSON.stringify(listRef.current) })
        .then((d) => {
          setHtml((old) => { const o: Record<string, string> = {}; Object.keys(d.html).forEach((k) => { o[k] = old[k] === d.html[k] ? old[k] : d.html[k]; }); return o; });
          // 서버가 고친 값(범위 · 옵션)만 맞춤, 고르는 중인 opt 객체는 그대로 두어 편집 칸이 끊기지 않게
          setList((cur) => cur.map((w) => { const s = d.list.find((x) => x.id === w.id); return s ? { ...w, x: s.x, y: s.y, w: s.w, h: s.h, mode: s.mode } : w; }));
        })
        .catch((e) => toast(String(e.message || e), false));
    }, now ? 0 : 700);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (!editing) { setSel(null); setFold(false); } }, [editing]);
  useEffect(() => { if (!roomEdit) setDrawer(false); }, [roomEdit]);
  // 책갈피는 하나만 열림 (스티커 서랍이 열리면 닫힘)
  useEffect(() => {
    const f = (e: Event) => { if ((e as CustomEvent).detail !== 'widget') setDrawer(false); };
    addEventListener('bm:open', f);
    return () => removeEventListener('bm:open', f);
  }, []);
  const toggle = () => {
    if (drawer && fold) { setFold(false); return; }   // 접어 둔 상태에서 누르면 다시 펼침
    if (!drawer) dispatchEvent(new CustomEvent('bm:open', { detail: 'widget' }));
    setDrawer(!drawer);
  };

  // 아이콘 창: 밖을 누르거나 Esc → 닫기
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const d = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!t.closest('.rw-pop') && !t.closest('.rw-ic')) setOpen(null); };
    addEventListener('keydown', k); addEventListener('pointerdown', d, true);
    return () => { removeEventListener('keydown', k); removeEventListener('pointerdown', d, true); };
  }, [open]);

  // 모서리 끌기: 창 크기 (편집 중)
  const resize = (e: React.PointerEvent, w: Widget) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    setSel(w.id);
    const sx = e.clientX, sy = e.clientY, ow = w.w, oh = w.h;
    const move = (ev: PointerEvent) => {
      const nw = clamp(Math.round((ow + ev.clientX - sx) / 4) * 4, 140, 520), nh = clamp(Math.round((oh + ev.clientY - sy) / 4) * 4, 100, 640);
      setList((cur) => cur.map((it) => (it.id === w.id ? { ...it, w: nw, h: nh } : it)));
    };
    const up = () => { setMoving(false); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(listRef.current); };
    setMoving(true);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };

  // 무대에서 끌어 옮기기 (편집 중)
  const drag = (e: React.PointerEvent, w: Widget) => {
    const stage = layer.current?.parentElement;
    if (!stage || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    setSel(w.id);
    const r = stage.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
    const move = (ev: PointerEvent) => {
      const x = clamp(Math.round((ox + (ev.clientX - sx) / r.width * 100) * 10) / 10, 0, 96);
      const y = clamp(Math.round((oy + (ev.clientY - sy) / r.height * 100) * 10) / 10, 0, 96);
      setList((cur) => cur.map((it) => (it.id === w.id ? { ...it, x, y } : it)));
      tbFade(() => layer.current?.querySelector('.rw-win.sel, .rw-ic.sel'));   // 도구 줄과 겹치면 도구 줄 전체를 흐리게
    };
    const up = () => { tbFade(null); setMoving(false); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(listRef.current); };
    setMoving(true);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };

  const icon = (w: Widget) => (
    <button key={w.id} type="button" className={'rw-ic' + (open === w.id ? ' on' : '') + (sel === w.id ? ' sel' : '')} aria-expanded={open === w.id}
      style={narrow ? undefined : { '--x': w.x, '--y': w.y } as React.CSSProperties} title={nameOf(w, types)}
      onPointerDown={editing && !narrow ? (e) => drag(e, w) : undefined}
      onClick={() => { if (editing) { setSel(w.id); return; } setOpen(open === w.id ? null : w.id); }}>
      <i className={'ph ph-' + (types[w.type]?.icon || 'square')} /><span className="t">{nameOf(w, types)}</span>
    </button>
  );

  const shown = list.filter((w) => html[w.id] != null);
  const icons = shown.filter((w) => narrow || w.mode === 'icon');
  const panels = narrow ? [] : shown.filter((w) => w.mode === 'panel');
  const ow = open ? list.find((w) => w.id === open) : null;
  // 편집 중 고른 아이콘 위젯: 펼쳤을 때 크기를 아이콘 옆에 미리 보여 주고 모서리로 맞춤
  const prev = editing && !narrow ? shown.find((w) => w.id === sel && w.mode === 'icon') : undefined;
  // 미리보기 자리: 아이콘 오른쪽, 자리가 모자라면 왼쪽
  const prevLeft = (w: Widget) => {
    const W = layer.current?.clientWidth || innerWidth, x = W * w.x / 100;
    return { left: Math.max(0, x + 68 + w.w <= W ? x + 68 : x - w.w - 4) };
  };
  const win = (w: Widget, cls = '') => (
    <div key={w.id + cls} className={'rw-win' + cls + (sel === w.id ? ' sel' : '')} style={{ '--x': w.x, '--y': w.y, '--w': w.w, '--h': w.h, ...(cls ? prevLeft(w) : {}) } as React.CSSProperties}>
      {/* 제목 줄: 창 모양이 제목 줄을 쓰는 창 · 패널 테마(픽셀 · 98)에서만 보임 */}
      <div className="rw-win-h" aria-hidden="true"><span className="lbl">{nameOf(w, types)}</span></div>
      <Body html={html[w.id]} />
      {editing && <span className="rw-grip" title={cls ? '펼쳤을 때 크기 (모서리를 끌어 맞춤)' : '끌어서 옮기기 · 눌러서 고치기'} onPointerDown={cls ? undefined : (e) => drag(e, w)} />}
      {editing && <span className="rw-rz" title="끌어서 크기 바꾸기" onPointerDown={(e) => resize(e, w)}><span className="lbl">{w.w}×{w.h}</span></span>}
    </div>
  );

  return (
    <>
      {shown.length > 0 && (
        <div ref={layer} className={'rw-layer' + (editing ? ' rw-editing' : '')}>
          {panels.map((w) => win(w))}
          {prev && win(prev, ' rw-prev')}
          {narrow ? <div className="rw-dock">{icons.map(icon)}</div> : icons.map(icon)}
        </div>
      )}
      {ow && html[ow.id] != null && <Pop w={ow} html={html[ow.id]} narrow={narrow} name={nameOf(ow, types)} onClose={() => setOpen(null)} />}
      {roomEdit && boot.boards && slot && createPortal(
        <div className={'st-drawer wd-drawer' + (drawer && !fold ? ' open' : '') + (drawer ? ' is-edit' : '') + (moving ? ' is-moving' : '')}>
          <div className="st-slide" aria-hidden={!drawer || fold}>
            <div className="st-body">
              {drawer && !fold && <WidgetPanel list={list} types={types} boot={boot} csrf={csrf} sel={sel} setSel={setSel} save={save} onClose={() => setDrawer(false)} onFold={() => setFold(true)} />}
            </div>
          </div>
          <div className="wd-tabs">
            <button type="button" className="st-tab" onClick={toggle} aria-pressed={drawer} aria-expanded={drawer && !fold}
              title={drawer ? (fold ? '설정 창 펼치기' : '위젯 편집 끝내기') : '위젯 편집'}>
              <i className="ph ph-squares-four" />위젯{drawer ? ' 편집 중' : ''}<i className={'ph ph-caret-' + (drawer && !fold ? 'up' : 'down') + ' st-car'} /></button>
            {drawer && fold && <button type="button" className="st-tab wd-done" onClick={() => setDrawer(false)} title="위젯 편집 끝내기"><i className="ph ph-check" /><span className="sr">편집 끝내기</span></button>}
          </div>
        </div>, slot)}
    </>
  );
}

/** 아이콘을 눌러 펼친 창: 아이콘 옆, 화면 밖으로 나가지 않게. 좁은 화면은 가운데 */
function Pop({ w, html, narrow, name, onClose }: { w: Widget; html: string; narrow: boolean; name: string; onClose(): void }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (narrow) { setPos(null); return; }
    const b = document.querySelector<HTMLElement>('.rw-ic.on');
    if (!b) return;
    const r = b.getBoundingClientRect(), W = innerWidth, H = innerHeight, pw = Math.min(w.w, W - 16), ph = Math.min(w.h + 28, H - 16);
    let left = r.right + 4, top = r.top;
    if (left + pw > W - 8) left = r.left - pw - 4;
    left = clamp(left, 8, W - pw - 8);
    top = clamp(top, 8, H - ph - 8);
    setPos({ left, top });
  }, [w, narrow]);
  return createPortal(
    <div className={'rw-pop' + (narrow ? ' rw-pop-m' : '')} role="dialog" aria-label={name}
      style={{ '--w': w.w, '--h': w.h, ...(pos ? { left: pos.left, top: pos.top } : narrow ? {} : { visibility: 'hidden' }) } as unknown as React.CSSProperties}>
      <div className="rw-pop-h"><span className="lbl">{name}</span>
        <button type="button" className="sq ghost" title="닫기 (Esc)" onClick={onClose}><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
      <Body html={html} />
    </div>, document.body);
}

/** 위젯 설정 창 (방 편집 > 위젯) */
function WidgetPanel({ list, types, boot, csrf, sel, setSel, save, onClose, onFold }: {
  list: Widget[]; types: Record<string, WidgetType>; boot: WidgetBoot; csrf: string; sel: string | null; setSel(id: string | null): void; save(l: Widget[], now?: boolean): void; onClose(): void; onFold(): void }) {
  const [add, setAdd] = useState(Object.keys(types)[0] || '');
  const cur = list.find((w) => w.id === sel) || null;
  useEffect(() => {
    // 팩 블록의 편집 칸을 GridFields 에 더함
    const gf = GF();
    if (gf) Object.entries(types).forEach(([k, v]) => { if (v.fields) { gf.SCHEMA[k] = v.fields; gf.SIZE[k] = gf.SIZE[k] || [1, 1]; } });
  }, [types]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input,textarea,select')) onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  const set = (id: string, patch: Partial<Widget>, now = false) => save(list.map((w) => (w.id === id ? { ...w, ...patch } : w)), now);
  const create = () => {
    if (!add || list.length >= MAX) return;
    const n = list.length, id = Math.random().toString(36).slice(2, 10);
    save([...list, { id, type: add, opt: {}, mode: 'panel', x: 4 + (n % 6) * 6, y: 8 + (n % 6) * 6, w: 240, h: 220 }], true);
    setSel(id);
  };
  return (
    <div className="rw-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="st-row"><span className="lbl">{cur ? nameOf(cur, types) : 'WIDGETS · ' + list.length + '/' + MAX}</span>
        <span className="cluster">
          {cur && <button type="button" className="ghost" onClick={() => setSel(null)}><i className="ph ph-caret-left" />목록</button>}
          <button type="button" className="ghost" title="설정 창만 접고 편집은 계속 (방 위를 가리지 않게)" onClick={onFold}><i className="ph ph-arrows-in-line-vertical" />접기</button>
        </span></div>
      <div className="rw-pb">
        {!cur && (
          <>
            <label className="field"><span>위젯 추가</span>
              <span className="cluster">
                <select aria-label="블록 종류" value={add} onChange={(e) => setAdd(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                  {Object.entries(types).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
                </select>
                <button type="button" className="pt" disabled={list.length >= MAX} onClick={create}><i className="ph ph-plus" />추가</button>
              </span>
            </label>
            <p className="muted small">방 위에 그리드 블록을 띄웁니다. 끌어서 옮기고, 오른쪽 아래 모서리로 크기를 바꿉니다.</p>
            <ol className="rw-list">
              {list.map((w, i) => (
                <li key={w.id}>
                  <button type="button" className="ghost" onClick={() => setSel(w.id)}>
                    <span className="lbl">{String(i + 1).padStart(2, '0')}</span><i className={'ph ph-' + (types[w.type]?.icon || 'square')} />
                    <span className="t">{nameOf(w, types)}</span><span className="lbl">{w.mode === 'icon' ? '아이콘' : '창'}</span>
                  </button>
                </li>
              ))}
              {!list.length && <li className="sub small">아직 위젯이 없습니다.</li>}
            </ol>
          </>
        )}
        {cur && (
          <>
            <div className="field"><span>보이는 모양</span>
              <div className="seg">
                {([['panel', '펼친 창'], ['icon', '아이콘 (누르면 펼침)']] as const).map(([v, t]) => (
                  <label key={v}><input type="radio" name="rw-mode" checked={cur.mode === v} onChange={() => set(cur.id, { mode: v }, true)} />{t}</label>
                ))}
              </div>
            </div>
            <div className="field"><span>창 크기{cur.mode === 'icon' ? ' (펼쳤을 때)' : ''}</span>
              <div className="seg rw-sizes">
                {SIZES.map(([t, w, h]) => <button key={t} type="button" className={cur.w === w && cur.h === h ? 'on' : ''} onClick={() => set(cur.id, { w, h }, true)}>{t}<small>{w}×{h}</small></button>)}
              </div>
            </div>
            <div className="cluster">
              <NumField label="창 가로 (px)" value={cur.w} min={140} max={520} on={(v) => set(cur.id, { w: v })} />
              <NumField label="창 세로 (px)" value={cur.h} min={100} max={640} on={(v) => set(cur.id, { h: v })} />
            </div>
            <div className="cluster">
              <NumField label="왼쪽 (%)" value={cur.x} min={0} max={96} on={(v) => set(cur.id, { x: v })} />
              <NumField label="위 (%)" value={cur.y} min={0} max={96} on={(v) => set(cur.id, { y: v })} />
            </div>
            <Fields key={cur.id} w={cur} boot={boot} csrf={csrf} onChange={() => save([...list])} />
            <div className="cluster re-pf">
              <span className="lbl">{types[cur.type]?.label || cur.type}</span>
              <span className="grow" />
              <button type="button" className="ghost danger" onClick={() => { save(list.filter((w) => w.id !== cur.id), true); setSel(null); }}><i className="ph ph-trash" />삭제</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function NumField({ label, value, min, max, on }: { label: string; value: number; min: number; max: number; on(v: number): void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const done = () => { const n = clamp(parseFloat(v) || min, min, max); setV(String(n)); if (n !== value) on(n); };
  return (
    <label className="field"><span>{label}</span>
      <input type="number" min={min} max={max} value={v} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} /></label>
  );
}

/** 블록 내용 칸 (그리드 편집기와 같은 GridFields). opt 를 그 자리에서 고치고 알려 줌 */
function Fields({ w, boot, csrf, onChange }: { w: Widget; boot: WidgetBoot; csrf: string; onChange(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onChange); cb.current = onChange;
  useEffect(() => {
    const el = box.current, gf = GF();
    if (!el) return;
    el.innerHTML = '';
    if (!gf) { el.textContent = '편집 칸을 불러오지 못했습니다.'; return; }
    if (Array.isArray(w.opt) || !w.opt) w.opt = {};
    const env = { boards: [{ value: '', label: '전체 게시판' }].concat(boot.boards || []), upload: gf.uploader(boot.upload, csrf) };
    const kids: HTMLElement[] = gf.build(w.type, w.opt, env, () => cb.current());
    kids.forEach((k) => el.appendChild(k));
    if (!kids.length) el.appendChild(gf.h('p', { class: 'sub small', text: '이 블록은 고칠 내용이 없습니다.' }));
  }, [w.id, w.type]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="gl-fields" />;
}
