import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Api } from '../api';
import { Undo } from './undo';

/* 메인 화면 그리드 바로 편집 (관리자). 블록 안쪽은 스킨 템플릿이라 서버가 그리고(grid_render), 배치는 여기서 바로 바꿈
   - 블록 끌어 옮기기 · 오른쪽 아래 모서리로 크기 (터치는 길게 눌러서 끌기), 화살표 = 옮기기 · Shift+화살표 = 크기
   - 블록 추가 · 복제 · 삭제 · 내용 고치기(GridFields, 고치는 대로 미리 보임) · 판 설정(열·줄 높이·테마…)
   - 되돌리기 · 다시 하기 (Ctrl+Z · Ctrl+Y), 저장 (Ctrl+S). 끝낼 때 저장하지 않은 것은 버림 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
export interface Blk { type: string; x: number; y: number; w: number; h: number; opt: Record<string, Any>; tx?: number; ty?: number; z?: number }
export interface Grid { cols: number; row: number; gap: number; theme: string; square: boolean; titles: string; pad: number; hover: string; orient: string; blocks: Blk[] }
export interface GridData {
  grid: Grid; blocks: Record<string, { label: string; icon: string }>; themes: Record<string, string>; hovers: Record<string, string>; max: number;
  boards: { value: string; label: string }[]; upload: string;
}
type Panel = null | 'blk' | 'add' | 'grid';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const toast = (m: string, ok?: boolean) => window.UI?.toast?.(m, ok);
const GF = (): Any => (window as Any).GridFields;
const coarse = () => window.matchMedia('(pointer: coarse)').matches;

class Core {
  G: Grid; d: GridData; api: Api;
  orig: string; undo: Undo<string>;
  sel = -1; panel: Panel = null; hint = ''; saving = false; dirty = false;
  savedHtml: string;
  wrap: HTMLElement | null = null;
  stale = false;           // 블록을 더하거나 지워서 지금 보이는 판의 번호(data-bi)가 어긋남 → 다시 그릴 때까지 바로 반영하지 않음
  onHtml: (h: string) => void = () => {};
  private seq = 0; private timer = 0;
  private subs = new Set<() => void>();

  constructor(d: GridData, api: Api, html: string) {
    this.d = d; this.api = api; this.G = d.grid; this.savedHtml = html;
    // 팩 블록: 편집 칸 · 처음 크기를 팩이 정함 → GridFields 에 더함
    Object.entries(d.blocks || {}).forEach(([k, v]: [string, Any]) => { const gf = GF(); if (gf && v.fields) { gf.SCHEMA[k] = v.fields; gf.SIZE[k] = v.size || [1, 1]; } });
    this.orig = JSON.stringify(this.G);
    this.undo = new Undo(() => JSON.stringify(this.G), (s) => this.restore(s));
  }
  sub(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  emit() { this.subs.forEach((f) => f()); }
  say(t: string) { this.hint = t; this.emit(); }
  label(b: Blk) { return (this.d.blocks[b.type] || { label: b.type }).label; }
  icon(b: Blk) { return (this.d.blocks[b.type] || { icon: 'square' }).icon; }

  /** 고친 뒤에 부름: prev = 고치기 전 상태 (같은 key 를 잇달아 고치면 되돌리기 한 번으로 묶음). draw = 서버가 판을 다시 그려야 함 */
  private snap = '';
  commit(key: string, draw: boolean, now = false) {
    this.undo.push(key, this.snap);
    this.snap = JSON.stringify(this.G);
    this.dirty = this.snap !== this.orig;
    if (draw) this.render(now); else this.vars();
    this.emit();
  }
  begin() { this.snap = JSON.stringify(this.G); }
  restore(s: string) {
    const n = JSON.parse(s) as Grid, same = n.blocks.length === this.G.blocks.length && n.blocks.every((b, i) => b.type === this.G.blocks[i].type);
    this.G = n; this.snap = s; this.dirty = s !== this.orig;
    if (this.sel >= n.blocks.length) { this.sel = -1; if (this.panel === 'blk') this.panel = null; }
    if (!same) this.stale = true;
    this.vars(); this.render(true); this.emit();
  }
  doUndo() { if (this.undo.back()) this.say('되돌렸습니다'); }
  doRedo() { if (this.undo.fwd()) this.say('다시 실행했습니다'); }

  /** 보이는 판의 블록 자리를 바로 바꿈 (서버를 거치지 않음) */
  vars() {
    if (!this.wrap || this.stale) return;
    this.wrap.querySelectorAll<HTMLElement>('.blk[data-bi]').forEach((el) => {
      const b = this.G.blocks[+el.dataset.bi!];
      if (!b) return;
      el.style.setProperty('--x', String(b.x)); el.style.setProperty('--y', String(b.y));
      el.style.setProperty('--w', String(b.w)); el.style.setProperty('--h', String(b.h)); el.style.setProperty('--mw', String(Math.min(b.w, 2)));
      el.style.setProperty('--tx', String(b.tx || 0)); el.style.setProperty('--ty', String(b.ty || 0));
      if (b.z) el.style.setProperty('--z', String(b.z)); else el.style.removeProperty('--z');
      el.classList.toggle('has-z', !!b.z);
    });
  }
  /** 겹침 순서: 위(+1) · 아래(-1). -9 ~ 9 */
  layer(i: number, d: number) {
    const b = this.G.blocks[i]; if (!b) return;
    const z = clamp((b.z || 0) + d, -9, 9);
    if (z === (b.z || 0)) return;
    this.begin();
    if (z) b.z = z; else delete b.z;
    this.commit('', false);
    this.say('겹침 순서 ' + z + (d > 0 ? ' (앞으로)' : ' (뒤로)'));
  }
  /** 서버가 스킨 템플릿으로 판을 다시 그림 (글자를 치는 동안은 잠깐 모았다가) */
  render(now = false) {
    clearTimeout(this.timer);
    const go = async () => {
      const id = ++this.seq;
      try {
        const r = await this.api<{ html: string }>('grid_render', { grid_json: JSON.stringify(this.G) });
        if (id !== this.seq) return;
        this.stale = false;
        this.onHtml(r.html);
      } catch (e) { toast(String((e as Error).message || '미리보기를 불러오지 못했습니다.'), false); }
    };
    if (now) void go(); else this.timer = window.setTimeout(go, 280);
  }

  occupied(x: number, y: number, w: number, h: number, skip = -1) {
    return this.G.blocks.some((b, i) => i !== skip && x < b.x + b.w && b.x < x + w && y < b.y + b.h && b.y < y + h);
  }
  overlaps(i: number) { const b = this.G.blocks[i]; return this.occupied(b.x, b.y, b.w, b.h, i); }
  /** 블록 추가: 맨 위부터 들어가는 첫 빈자리 */
  add(type: string) {
    const G = this.G;
    if (G.blocks.length >= this.d.max) { toast('블록은 ' + this.d.max + '개까지 둘 수 있습니다.', false); return; }
    const s = (GF()?.SIZE || {})[type] || [1, 1], w = Math.min(s[0], G.cols);
    this.begin();
    for (let y = 1; y < 80; y++) for (let x = 1; x <= G.cols - w + 1; x++) {
      if (this.occupied(x, y, w, s[1])) continue;
      G.blocks.push({ type, x, y, w, h: s[1], opt: {} });
      // 모바일은 창이 화면을 덮으므로 닫고 넣은 자리를 보여 줌 (내용은 연필로)
      const narrow = window.matchMedia('(max-width:640px)').matches;
      this.sel = G.blocks.length - 1; this.panel = narrow ? null : 'blk'; this.stale = true;
      if (narrow) window.setTimeout(() => this.wrap?.querySelectorAll('.gl-b')[this.sel]?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
      this.commit('', true, true);
      this.say(this.label(G.blocks[this.sel]) + ' 블록을 넣었습니다. 끌어서 옮길 수 있습니다');
      return;
    }
  }
  remove(i: number) {
    if (!this.G.blocks[i]) return;
    this.begin();
    this.G.blocks.splice(i, 1);
    this.sel = -1; if (this.panel === 'blk') this.panel = null; this.stale = true;
    this.wrap?.querySelector(`.blk[data-bi="${i}"]`)?.classList.add('gl-gone');
    this.commit('', true, true);
    this.say('지웠어요. 되돌리려면 Ctrl+Z');
  }
  dup(i: number) {
    const b = this.G.blocks[i]; if (!b) return;
    if (this.G.blocks.length >= this.d.max) { toast('블록은 ' + this.d.max + '개까지 둘 수 있습니다.', false); return; }
    this.begin();
    const c: Blk = JSON.parse(JSON.stringify(b));
    let y = b.y + b.h;
    while (this.occupied(c.x, y, c.w, c.h) && y < 80) y++;
    c.y = y;
    this.G.blocks.push(c); this.sel = this.G.blocks.length - 1; this.stale = true;
    this.commit('', true, true);
  }
  /** 판 설정 (열 수가 줄면 블록 폭·자리를 맞춤) */
  setGrid(k: keyof Grid, v: Any) {
    const G = this.G as Any;
    this.begin();
    G[k] = v;
    if (k === 'orient' && v === 'portrait' && G.cols > 4) G.cols = 4;
    if (k === 'cols' || k === 'orient') G.blocks.forEach((b: Blk) => { b.w = Math.min(b.w, G.cols); b.x = clamp(b.x, 1, G.cols - b.w + 1); });
    this.commit('g:' + k, true);
  }

  async save() {
    if (this.saving) return;
    this.saving = true; this.emit();
    try {
      const r = await this.api<{ html: string; grid: Grid }>('grid_save', { grid_json: JSON.stringify(this.G) });
      this.G = r.grid; this.orig = this.snap = JSON.stringify(r.grid); this.dirty = false; this.stale = false;
      this.savedHtml = r.html; this.onHtml(r.html);
      toast('메인 화면을 저장했습니다.', true);
    } catch (e) { toast(String((e as Error).message || '저장하지 못했습니다.'), false); }
    this.saving = false; this.emit();
  }
  key(e: KeyboardEvent) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName) || (e.target as HTMLElement).isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); void this.save(); return; }
    if (e.key === 'Escape') { if (typing) (e.target as HTMLElement).blur(); if (this.panel) this.panel = null; else this.sel = -1; this.emit(); return; }
    if (typing) return;
    if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) this.doRedo(); else this.doUndo(); return; }
    if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); this.doRedo(); return; }
    const b = this.G.blocks[this.sel]; if (!b) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.remove(this.sel); return; }
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!dir) return;
    e.preventDefault();
    this.begin();
    if (e.shiftKey) { b.w = clamp(b.w + dir[0], 1, this.G.cols - b.x + 1); b.h = clamp(b.h + dir[1], 1, 8); }
    else { b.x = clamp(b.x + dir[0], 1, this.G.cols - b.w + 1); b.y = clamp(b.y + dir[1], 1, 60); }
    this.commit('key' + this.sel, false);
  }
}

/** 그리드 편집기. wrap = 지금 보이는 판(.bento-wrap) — 서버가 다시 그리면 바뀜 */
export function GridEditor({ data, wrap, api, csrf, html, onHtml, onClose }: {
  data: GridData; wrap: HTMLElement | null; api: Api; csrf: string; html: string; onHtml(h: string): void; onClose(): void;
}) {
  const [c] = useState(() => new Core(data, api, html));
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [out, setOut] = useState(false);
  c.onHtml = onHtml;
  c.wrap = wrap;

  useEffect(() => {
    const off = c.sub(rerender);
    c.begin();
    c.say(coarse() ? '블록을 길게 누른 채 끌어 옮기고, 모서리로 크기를 바꿉니다' : '블록을 끌어 옮기고, 오른쪽 아래 모서리로 크기를 바꿉니다');
    const k = (e: KeyboardEvent) => c.key(e);
    const bu = (e: BeforeUnloadEvent) => { if (c.dirty) { e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('keydown', k);
    window.addEventListener('beforeunload', bu);
    document.body.classList.add('or-editing');
    return () => { off(); document.removeEventListener('keydown', k); window.removeEventListener('beforeunload', bu); document.body.classList.remove('or-editing'); };
  }, [c]);
  // 판이 바뀌면(다시 그림) 배치 편집 표시를 다시 붙이고 자리를 맞춤
  useLayoutEffect(() => {
    if (!wrap) return;
    wrap.classList.add('gl-on');
    c.vars();
    window.ORHome?.flow?.();
    return () => { wrap.classList.remove('gl-on'); };
  }, [wrap, c]);

  const close = () => {
    if (c.dirty && !confirm('저장하지 않은 변경 사항이 있습니다. 버리고 끝내시겠습니까?')) return;
    if (c.dirty) onHtml(c.savedHtml);
    setOut(true);
    window.setTimeout(onClose, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')) || 240);
  };
  // 왼쪽 아래 연필 단추를 다시 누르면 끝내기
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const f = (e: MouseEvent) => { if ((e.target as Element).closest?.('[data-gz=edit]')) { e.stopPropagation(); closeRef.current(); } };
    document.addEventListener('click', f, true);
    return () => document.removeEventListener('click', f, true);
  }, []);

  return (
    <>
      <div className={'re-top gl-top' + (c.dirty ? ' dirty' : '') + (out ? ' out' : '')} role="toolbar" aria-label="메인 화면 편집">
        <div className="re-row">
          <button type="button" className="ghost" title="블록 추가" onClick={() => { c.panel = 'add'; c.sel = -1; c.emit(); }}><i className="ph ph-plus" /><span>블록</span></button>
          <button type="button" className="ghost" title="판 설정 (열·줄 높이·테마)" onClick={() => { c.panel = 'grid'; c.sel = -1; c.emit(); }}><i className="ph ph-squares-four" /><span>판 설정</span></button>
          <span className="grow" />
          <button type="button" className="sq ghost" title="되돌리기 (Ctrl+Z)" disabled={!c.undo.canBack} onClick={() => c.doUndo()}><i className="ph ph-arrow-u-up-left" /><span className="sr">되돌리기</span></button>
          <button type="button" className="sq ghost" title="다시 하기 (Ctrl+Y)" disabled={!c.undo.canFwd} onClick={() => c.doRedo()}><i className="ph ph-arrow-u-up-right" /><span className="sr">다시 하기</span></button>
          <button type="button" className="pt re-save" disabled={c.saving} title="저장 (Ctrl+S)" onClick={() => void c.save()}><i className="ph ph-floppy-disk" />저장</button>
          <button type="button" className="sq ghost" title="편집 끝내기" onClick={close}><i className="ph ph-x" /><span className="sr">편집 끝내기</span></button>
        </div>
      </div>
      {!out && c.hint && <p className="re-hint gl-hint" role="status">{c.hint}</p>}
      {!out && wrap && createPortal(<Layer c={c} wrap={wrap} />, wrap)}
      {!out && c.panel && createPortal(<SidePanel c={c} csrf={csrf} />, document.body)}
    </>
  );
}

/** 판 위에 겹친 손잡이 층: 블록마다 끌기 · 크기 · 고치기 · 삭제 */
function Layer({ c, wrap }: { c: Core; wrap: HTMLElement }) {
  const [pos, setPos] = useState({ l: 0, t: 0, w: 0 });
  const [drag, setDrag] = useState(-1);
  const [lift, setLift] = useState(-1);
  const layer = useRef<HTMLDivElement>(null);
  const holding = useRef(false);
  useLayoutEffect(() => {
    const bento = wrap.querySelector<HTMLElement>('.bento');
    const fit = () => { if (bento) setPos({ l: bento.offsetLeft, t: bento.offsetTop, w: bento.offsetWidth }); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [wrap]);
  // 터치로 끄는 동안에는 화면이 밀리지 않게 (길게 누른 뒤에만)
  useEffect(() => {
    const el = layer.current; if (!el) return;
    const f = (e: TouchEvent) => { if (holding.current) e.preventDefault(); };
    el.addEventListener('touchmove', f, { passive: false });
    return () => el.removeEventListener('touchmove', f);
  }, []);

  const G = c.G;
  const down = (e: React.PointerEvent, i: number, rz: boolean) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!rz && (e.target as Element).closest('button')) return;
    const box = (rz ? (e.currentTarget as HTMLElement).parentElement : e.currentTarget) as HTMLElement;
    const b = G.blocks[i], r = box.getBoundingClientRect();
    const cw = (r.width + G.gap) / b.w, ch = (r.height + G.gap) / b.h;
    const st = { x: b.x, y: b.y, w: b.w, h: b.h, px: e.clientX, py: e.clientY, key: 'drag' + Date.now(), on: rz || e.pointerType !== 'touch', moved: false };
    const target = e.currentTarget as HTMLElement, pid = e.pointerId;
    if (st.on) { e.preventDefault(); try { target.setPointerCapture(pid); } catch { /* 무시 */ } }
    if (rz) e.stopPropagation();
    c.sel = i; c.begin(); c.emit();
    // 터치: 길게 누르면(0.35초) 끌기 시작. 그 전에 손가락이 움직이면 화면 넘기기
    let timer = 0;
    if (!st.on) timer = window.setTimeout(() => { st.on = true; holding.current = true; setLift(i); try { target.setPointerCapture(pid); } catch { /* 무시 */ } navigator.vibrate?.(8); }, 350);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      if (!st.on) { if (Math.hypot(ev.clientX - st.px, ev.clientY - st.py) > 8) { clearTimeout(timer); end(); } return; }
      const dx = Math.round((ev.clientX - st.px) / cw), dy = Math.round((ev.clientY - st.py) / ch);
      if (!st.moved && Math.hypot(ev.clientX - st.px, ev.clientY - st.py) < 4) return;
      if (!st.moved) { st.moved = true; setDrag(i); }
      const o = [b.x, b.y, b.w, b.h].join();
      if (rz) { b.w = clamp(st.w + dx, 1, G.cols - b.x + 1); b.h = clamp(st.h + dy, 1, 8); }
      else { b.x = clamp(st.x + dx, 1, G.cols - b.w + 1); b.y = clamp(st.y + dy, 1, 60); }
      if ([b.x, b.y, b.w, b.h].join() !== o) c.commit(st.key, false);
    };
    const end = () => {
      clearTimeout(timer);
      holding.current = false; setDrag(-1); setLift(-1);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
      if (st.moved && c.overlaps(i)) c.say('다른 블록과 겹쳐 있어요. 겹친 곳은 빨간 테두리');
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  };

  // 옮기기: 단추를 누른 채로 끌면 칸은 그대로 두고 보이는 위치만 (px). 두 번 누르면 제자리
  const nudge = (e: React.PointerEvent, i: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const b = G.blocks[i], st = { tx: b.tx || 0, ty: b.ty || 0, px: e.clientX, py: e.clientY, key: 'nudge' + Date.now() };
    const target = e.currentTarget as HTMLElement, pid = e.pointerId;
    try { target.setPointerCapture(pid); } catch { /* 무시 */ }
    c.sel = i; c.begin(); c.emit(); setDrag(i);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      const tx = clamp(Math.round(st.tx + ev.clientX - st.px), -600, 600), ty = clamp(Math.round(st.ty + ev.clientY - st.py), -600, 600);
      if (tx === (b.tx || 0) && ty === (b.ty || 0)) return;
      if (tx) b.tx = tx; else delete b.tx;
      if (ty) b.ty = ty; else delete b.ty;
      c.commit(st.key, false);
    };
    const end = () => {
      setDrag(-1);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  };
  const home = (i: number) => {
    const b = G.blocks[i]; if (!b || (!b.tx && !b.ty)) return;
    c.begin(); delete b.tx; delete b.ty; c.commit('', false); c.say('제자리로 돌렸습니다');
  };

  return (
    <div ref={layer} className={'gl-layer' + (drag >= 0 ? ' dragging' : '')} style={{ left: pos.l, top: pos.t, width: pos.w, ['--cols' as string]: G.cols, ['--row' as string]: G.row + 'px', ['--gap' as string]: G.gap + 'px' }}>
      {G.blocks.map((b, i) => (
        <div key={i} className={'gl-b' + (c.sel === i ? ' on' : '') + (drag === i ? ' drag' : '') + (lift === i ? ' lift' : '') + (c.overlaps(i) ? ' bad' : '')}
          style={{ gridColumn: b.x + ' / span ' + b.w, gridRow: b.y + ' / span ' + b.h }}
          tabIndex={0} role="button" aria-label={c.label(b) + ' 블록 (' + b.x + '열 ' + b.y + '줄, ' + b.w + '×' + b.h + '). 화살표로 옮기기, Shift+화살표로 크기'}
          onPointerDown={(e) => down(e, i, false)} onFocus={() => { if (c.sel !== i) { c.sel = i; c.emit(); } }}
          onDoubleClick={() => { c.sel = i; c.panel = 'blk'; c.emit(); }}>
          <span className="gl-name"><i className={'ph ph-' + c.icon(b)} />{c.label(b)}<small>{b.w}×{b.h}</small></span>
          <span className="gl-tools">
            <button type="button" className="sq" title="내용 고치기" onClick={() => { c.sel = i; c.panel = 'blk'; c.emit(); }}><i className="ph ph-pencil-simple" /><span className="sr">내용 고치기</span></button>
            <button type="button" className="sq gl-del" title="삭제 (Delete)" onClick={() => c.remove(i)}><i className="ph ph-trash" /><span className="sr">삭제</span></button>
          </span>
          <span className="gl-mv">
            <button type="button" className="sq gl-nudge" title="옮기기: 누른 채로 끌면 칸은 그대로, 보이는 위치만 (두 번 누르면 제자리)"
              onPointerDown={(e) => nudge(e, i)} onDoubleClick={(e) => { e.stopPropagation(); home(i); }}><i className="ph ph-arrows-out-cardinal" /><span className="sr">옮기기</span></button>
            <button type="button" className="sq" title={'위로 (겹칠 때 앞) · 지금 ' + (b.z || 0)} onClick={() => c.layer(i, 1)}><i className="ph ph-caret-up" /><span className="sr">위로</span></button>
            <button type="button" className="sq" title={'아래로 (겹칠 때 뒤) · 지금 ' + (b.z || 0)} onClick={() => c.layer(i, -1)}><i className="ph ph-caret-down" /><span className="sr">아래로</span></button>
          </span>
          <span className="gl-rz" title="크기 바꾸기" onPointerDown={(e) => down(e, i, true)} />
        </div>
      ))}
    </div>
  );
}

function SidePanel({ c, csrf }: { c: Core; csrf: string }) {
  const b = c.G.blocks[c.sel];
  if (c.panel === 'blk' && !b) return null;
  const title = c.panel === 'add' ? '블록 추가' : c.panel === 'grid' ? '판 설정' : c.label(b) + ' #' + (c.sel + 1);
  return (
    <aside className="re-panel re-right" role="dialog" aria-label={title}>
      <div className="re-ph"><b>{title}</b><span className="grow" />
        <button type="button" className="sq ghost" title="닫기 (Esc)" onClick={() => { c.panel = null; c.emit(); }}><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
      <div className="re-pb">
        {c.panel === 'add' && (
          <div className="gl-add">
            {Object.keys(c.d.blocks).map((k) => (
              <button key={k} type="button" className="ghost" onClick={() => c.add(k)}><i className={'ph ph-' + c.d.blocks[k].icon} /><span>{c.d.blocks[k].label}</span></button>
            ))}
          </div>
        )}
        {c.panel === 'grid' && <GridSettings c={c} />}
        {c.panel === 'blk' && b && <BlockFields key={c.sel + ':' + b.type} c={c} i={c.sel} csrf={csrf} />}
      </div>
    </aside>
  );
}

/** 블록 내용 칸: 관리자 > 메인 화면과 같은 GridFields. 고치는 대로 판을 다시 그려 보여 줌 */
function BlockFields({ c, i, csrf }: { c: Core; i: number; csrf: string }) {
  const box = useRef<HTMLDivElement>(null);
  const b = c.G.blocks[i];
  useEffect(() => {
    const el = box.current, gf = GF();
    if (!el || !gf) return;
    el.innerHTML = '';
    c.begin();
    const env = { boards: [{ value: '', label: '전체 게시판' }].concat(c.d.boards || []), upload: gf.uploader(c.d.upload, csrf) };
    const kids: HTMLElement[] = gf.build(b.type, b.opt, env, (k: string) => c.commit('opt' + i + k, true));
    kids.forEach((k) => el.appendChild(k));
    if (!kids.length) el.appendChild(gf.h('p', { class: 'sub small', text: '이 블록은 고칠 내용이 없습니다.' }));
    // 되돌리기로 내용이 바뀌면 칸을 다시 만들도록 key 가 바뀌지 않으므로, 열 때의 내용으로 만듦
  }, [c, i, b, csrf]);
  return (
    <>
      <div ref={box} className="gl-fields" />
      <div className="cluster re-pf">
        <span className="lbl">{b.x}열 {b.y}줄 · {b.w}×{b.h}</span>
        <span className="grow" />
        <button type="button" className="ghost" onClick={() => c.dup(i)}><i className="ph ph-copy" />복제</button>
        <button type="button" className="ghost danger" onClick={() => c.remove(i)}><i className="ph ph-trash" />삭제</button>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
function Num({ value, min, max, label, on }: { value: number; min: number; max: number; label: string; on(v: number): void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const done = () => { const n = clamp(parseInt(v, 10) || min, min, max); setV(String(n)); if (n !== value) on(n); };
  return <input type="number" className="re-num" min={min} max={max} aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />;
}

function GridSettings({ c }: { c: Core }) {
  const G = c.G, portrait = (G.orient || 'portrait') === 'portrait';
  return (
    <>
      <Field label="방향">
        <select value={G.orient || 'portrait'} onChange={(e) => c.setGrid('orient', e.target.value)}>
          <option value="portrait">세로형 (모바일 기준, 4열까지)</option>
          <option value="landscape">가로형 (좁으면 아래로)</option>
        </select>
      </Field>
      <div className="cluster">
        <Field label="열 수"><Num value={G.cols} min={2} max={portrait ? 4 : 12} label="열 수" on={(v) => c.setGrid('cols', v)} /></Field>
        <Field label="줄 높이(px)"><Num value={G.row} min={60} max={320} label="줄 높이" on={(v) => c.setGrid('row', v)} /></Field>
        <Field label="간격(px)"><Num value={G.gap} min={0} max={16} label="간격" on={(v) => c.setGrid('gap', v)} /></Field>
      </div>
      <Field label="테마">
        <select value={G.theme} onChange={(e) => c.setGrid('theme', e.target.value)}>
          {Object.keys(c.d.themes).map((k) => <option key={k} value={k}>{c.d.themes[k]}</option>)}
        </select>
      </Field>
      <label className="check"><input type="checkbox" checked={!!G.square} onChange={(e) => c.setGrid('square', e.target.checked)} /> 정사각형 칸 (줄 높이 = 열 폭)</label>
      <Field label="블록 제목">
        <select value={G.titles || 'auto'} onChange={(e) => c.setGrid('titles', e.target.value)}>
          <option value="auto">테마 기본값 (유리는 숨김)</option>
          <option value="show">모두 보이기</option>
          <option value="hide">숨기기 (텍스트 제목은 그대로)</option>
        </select>
      </Field>
      <Field label={'블록 안 여백 · ' + (G.pad ?? 16) + 'px'}>
        <input type="range" min={0} max={40} value={G.pad ?? 16} onChange={(e) => c.setGrid('pad', +e.target.value)} />
      </Field>
      <Field label="마우스 반응">
        <select value={G.hover || 'lift'} onChange={(e) => c.setGrid('hover', e.target.value)}>
          {Object.keys(c.d.hovers).map((k) => <option key={k} value={k}>{c.d.hovers[k]}</option>)}
        </select>
      </Field>
    </>
  );
}
