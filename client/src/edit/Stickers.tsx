import { tbFade } from './tbFade';
import { FloatWin } from './FloatWin';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Api } from '../api';

/*
 * 메인 화면 스티커 (원룸 · 그리드). 방문자에게는 마우스를 받지 않는 꾸밈 그림, 편집 중에는 스티커 패널로 붙이고 고침
 * - 원룸: 방 그림(캔버스) 좌표에 붙음 → 확대 · 이동을 같이 따라감 (캔버스의 크기 · transform 을 그대로 베낀 층 두 장: 뒤 · 앞)
 * - 그리드: 블록 판(.bento-wrap) 가운데에서 가로 x px, 맨 위에서 세로 y px (뒤 층은 블록 아래, 앞 층은 블록 위)
 * - 편집: 끌어 옮기기 · 오른쪽 아래 손잡이로 크기 · 위 손잡이로 회전 · 효과 3 · 움직임 5 · 앞/뒤 층 · 겹침 순서 · 여러 장 올리기
 * - 휴대폰에서 보이는 범위를 점선으로 (원룸 = 처음 크기의 휴대폰 화면, 그리드 = 가로 375px 폭)
 * - 바꾸면 잠시 뒤 저절로 저장 (core/stickers.php)
 * - 편집 칸은 옮길 수 있는 떠 있는 창(FloatWin) — 방 위를 막지 않음. 책갈피(편집 도구 줄 아래 탭)는 켜고 끄기만
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
export interface Sticker { id: string; f: string; src?: string; x: number; y: number; w: number; r: number; z: number; layer: 'front' | 'back'; fx: string; mo: string }
interface Lib { files: { f: string; src: string }[]; fx: Record<string, string>; mo: Record<string, string>; dir: string }

const MOBILE = { w: 375, h: 560 };   // 휴대폰에서 메뉴 · 단추 줄을 뺀 대략의 보이는 칸

/** 스티커 층 두 장(뒤 · 앞)을 만들어 두는 곳: 원룸은 캔버스 앞뒤, 그리드는 판 안 */
function useLayers(kind: 'room' | 'grid', getHost: () => HTMLElement | null) {
  const [layers, setLayers] = useState<{ back: HTMLElement; front: HTMLElement; cv: HTMLCanvasElement | null } | null>(null);
  const hostRef = useRef(getHost); hostRef.current = getHost;
  useEffect(() => {
    let n = 0, t = 0, mo: MutationObserver | null = null, made: HTMLElement[] = [];
    const look = () => {
      const host = hostRef.current();
      if (!host) { if (++n < 100) t = window.setTimeout(look, 60); return; }
      const mk = (cls: string) => { const d = document.createElement('div'); d.className = 'st-layer ' + cls; d.setAttribute('aria-hidden', 'true'); made.push(d); return d; };
      const back = mk('st-back'), front = mk('st-front');
      if (kind === 'room') {
        const cv = host.querySelector<HTMLCanvasElement>('.room-cv');
        if (!cv) { made = []; if (++n < 100) t = window.setTimeout(look, 60); return; }
        cv.before(back); cv.after(front);
        // 캔버스가 확대 · 이동하면 층도 같이 (캔버스의 style 이 바뀔 때마다 베낌)
        const sync = () => [back, front].forEach((l) => {
          l.style.width = cv.style.width; l.style.height = cv.style.height; l.style.transform = cv.style.transform;
          l.classList.toggle('room-snap', cv.classList.contains('room-snap'));
        });
        sync();
        mo = new MutationObserver(sync); mo.observe(cv, { attributes: true, attributeFilter: ['style', 'class'] });
        setLayers({ back, front, cv });
      } else {
        host.prepend(back); host.append(front); host.classList.add('st-host');
        setLayers({ back, front, cv: null });
      }
    };
    look();
    return () => { clearTimeout(t); mo?.disconnect(); made.forEach((d) => d.remove()); };
  }, [kind]);
  return layers;
}

export function Stickers({ kind, init, editing, api, csrf, getHost, room, onSlot }: {
  kind: 'room' | 'grid'; init: Sticker[]; editing: boolean; api: Api; csrf: string; getHost: () => HTMLElement | null;
  onSlot?(el: HTMLElement | null): void;   // 책갈피 옆 자리 (원룸: 위젯 책갈피가 들어옴)
  room?: () => Any;   // 원룸: room.js 의 Room (W · H · px — 휴대폰 범위의 가운데를 구할 때)
}) {
  const [list, setList] = useState<Sticker[]>(init || []);
  const [on, setOn] = useState(false);          // 스티커 편집 중 (켜면 스티커가 마우스를 받음)
  const [sel, setSel] = useState<string | null>(null);
  const [lib, setLib] = useState<Lib | null>(null);
  const [state, setState] = useState('');       // 저장 상태 글자
  const layers = useLayers(kind, getHost);
  const saveT = useRef(0), first = useRef(true);
  const active = editing && on;

  useEffect(() => { if (!editing) { setOn(false); setSel(null); } }, [editing]);
  // 책갈피는 하나만 열림 (위젯 서랍이 열리면 닫힘)
  useEffect(() => {
    const f = (e: Event) => { if ((e as CustomEvent).detail !== 'sticker') { setOn(false); setSel(null); } };
    addEventListener('bm:open', f);
    return () => removeEventListener('bm:open', f);
  }, []);
  // 책갈피 자리: 편집 패널(.re-top) 아래 끝에 딱 붙임 (패널 높이는 화면 폭 · 줄 수에 따라 바뀌므로 잼)
  const [tabTop, setTabTop] = useState<number | null>(null);
  useEffect(() => {
    if (!editing) return;
    let ro: ResizeObserver | null = null, el: HTMLElement | null = null, t = 0;
    // getBoundingClientRect 는 패널이 나타나는 애니메이션(살짝 올라옴) 도중의 자리를 줌 → 틈이 생김. 레이아웃 값(변형 무시)으로
    const fit = () => { if (el) setTabTop(el.offsetTop + el.offsetHeight - 1); };
    const find = () => {
      el = document.querySelector<HTMLElement>('.re-top');
      if (!el) { t = window.setTimeout(find, 120); return; }
      fit(); ro = new ResizeObserver(fit); ro.observe(el); el.addEventListener('animationend', fit);
    };
    find(); addEventListener('resize', fit);
    return () => { clearTimeout(t); ro?.disconnect(); removeEventListener('resize', fit); };
  }, [editing]);
  useEffect(() => { document.body.classList.toggle('st-active', active); return () => document.body.classList.remove('st-active'); }, [active]);
  useEffect(() => {
    if (!active || lib) return;
    api<Any>('sticker_data').then((d) => setLib({ files: d.files, fx: d.fx, mo: d.mo, dir: d.dir })).catch((e) => window.UI?.toast?.(String(e.message || e), false));
  }, [active]);   // eslint-disable-line react-hooks/exhaustive-deps

  // 바꾸면 0.7초 뒤 저장
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!editing) return;
    setState('저장 중…');
    clearTimeout(saveT.current);
    saveT.current = window.setTimeout(() => {
      api('sticker_save', { csrf, kind, list: JSON.stringify(list.map(({ src, ...s }) => s)) })   // eslint-disable-line @typescript-eslint/no-unused-vars
        .then(() => setState('저장됨')).catch((e) => { setState(''); window.UI?.toast?.(String(e.message || e), false); });
    }, 700);
  }, [list]);   // eslint-disable-line react-hooks/exhaustive-deps

  const srcOf = (s: Sticker) => s.src || (lib ? lib.dir + '/' + s.f : 'assets/uploads/sticker/' + s.f);
  const patch = (id: string, p: Partial<Sticker>) => setList((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const cur = list.find((s) => s.id === sel) || null;

  /** 지금 보이는 곳의 가운데 (새 스티커 자리) */
  const center = (): [number, number] => {
    if (kind === 'room' && layers?.front) {
      const r = layers.front.getBoundingClientRect(), W = parseFloat(layers.front.style.width) || r.width, k = r.width / W;
      return [Math.round((innerWidth / 2 - r.left) / k), Math.round((innerHeight / 2 - r.top) / k)];
    }
    const r = layers?.front.getBoundingClientRect();
    return [0, Math.max(40, Math.round(innerHeight / 2 - (r?.top || 0)))];
  };
  const add = (f: string) => {
    const [x, y] = center(), id = Math.random().toString(36).slice(2, 10);
    setList((l) => [...l, { id, f, x, y, w: kind === 'room' ? 96 : 140, r: 0, z: l.reduce((m, s) => Math.max(m, s.z), 0) + 1, layer: 'front', fx: 'die', mo: 'none' }]);
    setSel(id);
  };
  const upload = async (files: FileList) => {
    const fd = new FormData();
    fd.append('csrf', csrf);
    Array.from(files).forEach((f) => fd.append('files[]', f));
    setState('올리는 중…');
    try {
      const d = await api<Any>('sticker_upload', fd);
      setLib((x) => (x ? { ...x, files: d.files } : x));
      (d.added as string[]).forEach(add);
      setState('');
    } catch (e) { setState(''); window.UI?.toast?.(String((e as Error).message), false); }
  };
  const delFile = async (f: string) => {
    if (!confirm('이 그림을 지우시겠습니까? 붙여 둔 스티커에서도 빠집니다.')) return;
    try {
      const d = await api<Any>('sticker_del', { csrf, f });
      setLib((x) => (x ? { ...x, files: d.files } : x));
      first.current = true;   // 서버가 이미 정리함 → 다시 저장하지 않음
      setList((l) => l.filter((s) => s.f !== f));
    } catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };

  // 끌기 · 크기 · 회전 (편집 중에만)
  const drag = (e: React.PointerEvent, s: Sticker, mode: 'move' | 'size' | 'rot') => {
    if (!active) return;
    e.preventDefault(); e.stopPropagation();
    setSel(s.id);
    const box = (e.currentTarget as HTMLElement).closest('.st') as HTMLElement, L = box.parentElement!;
    const lr = L.getBoundingClientRect(), W = parseFloat(L.style.width) || lr.width, k = kind === 'room' ? lr.width / W : 1;
    const br = box.getBoundingClientRect(), cx = br.left + br.width / 2, cy = br.top + br.height / 2;
    const x0 = e.clientX, y0 = e.clientY, d0 = Math.hypot(x0 - cx, y0 - cy) || 1;
    const move = (ev: PointerEvent) => {
      if (mode === 'move') { patch(s.id, { x: Math.round(s.x + (ev.clientX - x0) / k), y: Math.round(s.y + (ev.clientY - y0) / k) }); tbFade(() => box); }   // 도구 줄과 겹치면 도구 줄 전체를 흐리게
      else if (mode === 'size') patch(s.id, { w: Math.max(12, Math.round(s.w * Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0)) });
      else {
        let a = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI + 90;
        if (Math.abs(a % 45) < 4 || Math.abs(a % 45) > 41) a = Math.round(a / 45) * 45;   // 45° 마다 살짝 붙음
        patch(s.id, { r: Math.round(((a + 540) % 360) - 180) });
      }
    };
    const up = () => { tbFade(null); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  useEffect(() => {
    if (!active || !sel) return;
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { setList((l) => l.filter((s) => s.id !== sel)); setSel(null); }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [active, sel]);

  const one = (s: Sticker) => {
    const pos = kind === 'room' ? { left: s.x, top: s.y } : { left: `calc(50% + ${s.x}px)`, top: s.y };
    return (
      <div key={s.id} className={'st st-fx-' + s.fx + (active ? ' st-edit' : '') + (sel === s.id && active ? ' on' : '')}
        style={{ ...pos, width: s.w, zIndex: s.z, transform: `translate(-50%,-50%) rotate(${s.r}deg)` }}
        onPointerDown={(e) => drag(e, s, 'move')}>
        <div className={'st-mo st-mo-' + s.mo}>
          <img src={srcOf(s)} alt="" draggable={false} />
          {s.fx === 'holo' && <span className="st-holo" style={{ WebkitMaskImage: `url("${srcOf(s)}")`, maskImage: `url("${srcOf(s)}")` }} />}
        </div>
        {active && sel === s.id && <>
          <span className="st-h st-rot" title="돌리기" onPointerDown={(e) => drag(e, s, 'rot')} />
          <span className="st-h st-size" title="크기" onPointerDown={(e) => drag(e, s, 'size')} />
        </>}
      </div>
    );
  };
  const sorted = [...list].sort((a, b) => a.z - b.z);

  // 휴대폰에서 보이는 범위 (점선)
  let guide: React.ReactNode = null;
  if (active && layers) {
    if (kind === 'room') {
      const R = room?.(), W = R?.W || 0, H = R?.H || 0;
      let cx = W / 2, cy = H / 2;
      if (R?.px) {   // 그려진 부분의 가운데 (room.js 의 처음 자리와 같음)
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) if (R.px[y * W + x] >>> 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 > 0) { cx = (x0 + x1) / 2; cy = (y0 + y1) / 2; }
      }
      guide = <div className="st-guide" style={{ left: cx - MOBILE.w / 2, top: cy - MOBILE.h / 2, width: MOBILE.w, height: MOBILE.h }}><span className="lbl">휴대폰 화면</span></div>;
    } else guide = <div className="st-guide st-guide-col" style={{ left: `calc(50% - ${MOBILE.w / 2}px)`, width: MOBILE.w }}><span className="lbl">휴대폰 화면 폭</span></div>;
  }

  return (
    <>
      {layers && createPortal(sorted.filter((s) => s.layer === 'back').map(one), layers.back)}
      {layers && createPortal(<>{sorted.filter((s) => s.layer === 'front').map(one)}{guide}</>, layers.front)}
      {active && (
        <FloatWin id={'sticker-' + kind} title="스티커 편집" icon="sticker" lbl={state || 'STICKERS · ' + list.length} onClose={() => { setOn(false); setSel(null); }}>
              <div className="st-row"><span className="lbl">IMAGES · 여러 장 올리기</span></div>
              <label className="btn st-up"><i className="ph ph-upload-simple" />그림 올리기
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} /></label>
              <div className="st-lib">
                {lib ? lib.files.map((f) => (
                  <span key={f.f} className="st-thumb" title="누르면 붙이기">
                    <img src={f.src} alt="" onClick={() => add(f.f)} />
                    <button type="button" className="sq ghost danger st-del" title="그림 지우기" onClick={() => delFile(f.f)}><i className="ph ph-x" /><span className="sr">지우기</span></button>
                  </span>
                )) : <small className="muted">불러오는 중…</small>}
              </div>
              {cur ? (
                <div className="st-props">
                  <span className="lbl">선택한 스티커</span>
                  <label className="field"><span>효과</span><select value={cur.fx} onChange={(e) => patch(cur.id, { fx: e.target.value })}>
                    {Object.entries(lib?.fx || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label className="field"><span>움직임</span><select value={cur.mo} onChange={(e) => patch(cur.id, { mo: e.target.value })}>
                    {Object.entries(lib?.mo || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <div className="st-row">
                    <span className="seg st-seg">
                      <button type="button" className={cur.layer === 'back' ? 'on' : ''} onClick={() => patch(cur.id, { layer: 'back' })}>{kind === 'room' ? '방 뒤' : '블록 뒤'}</button>
                      <button type="button" className={cur.layer === 'front' ? 'on' : ''} onClick={() => patch(cur.id, { layer: 'front' })}>{kind === 'room' ? '방 앞' : '블록 위'}</button>
                    </span>
                    <button type="button" className="sq" title="한 칸 위로" onClick={() => patch(cur.id, { z: cur.z + 1 })}><i className="ph ph-arrow-up" /><span className="sr">위로</span></button>
                    <button type="button" className="sq" title="한 칸 아래로" onClick={() => patch(cur.id, { z: Math.max(0, cur.z - 1) })}><i className="ph ph-arrow-down" /><span className="sr">아래로</span></button>
                  </div>
                  <div className="st-row">
                    <button type="button" className="ghost" onClick={() => patch(cur.id, { r: 0 })}><i className="ph ph-arrow-counter-clockwise" />똑바로</button>
                    <button type="button" className="ghost danger" onClick={() => { setList((l) => l.filter((s) => s.id !== cur.id)); setSel(null); }}><i className="ph ph-trash" />떼기</button>
                  </div>
                </div>
              ) : <p className="muted small">그림을 누르면 화면 가운데에 붙습니다. 붙인 스티커를 끌어 옮기고, 모서리로 크기, 위 손잡이로 돌립니다. 점선 안이 휴대폰에서 보이는 곳입니다.</p>}
        </FloatWin>
      )}
      {editing && createPortal(
        <div className={'st-panel' + (on ? ' open' : '')} style={tabTop != null ? { top: tabTop } : undefined}>
          {/* 책갈피: 편집 도구 줄 아래에 붙은 탭 — 누르면 스티커 편집 창이 열림 */}
          <div className={'st-drawer tab-only' + (on ? ' open' : '')}>
            <button type="button" className="st-tab" onClick={() => { if (!on) dispatchEvent(new CustomEvent('bm:open', { detail: 'sticker' })); setOn((v) => !v); setSel(null); }} aria-pressed={on} aria-expanded={on}>
              <i className="ph ph-sticker" />스티커{on ? ' 편집 중' : ''}</button>
          </div>
          {onSlot && <div className="bm-slot" ref={onSlot} />}
        </div>, document.body)}
    </>
  );
}
