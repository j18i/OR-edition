import { useEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Api } from '../api';
import { Undo } from './undo';

/* 메인 화면 원룸 바로 편집 (관리자). 방 그리기는 room.js(캔버스 렌더러)가 하고, 편집 상태·도구·창은 여기서.
   - 도구: 가구 · 바닥 칠하기 · 바닥 지우기 · 단차 · 벽 그리기 · 벽 지우기 (+ 층), 재질은 아래 띠에서
   - 가구: 누르면 고름 → 고른 가구를 끌면 옮겨짐. 고른 가구 위 단추 줄 · 우클릭 목록 · 키보드 (R · Delete · 화살표)
   - 되돌리기 · 다시 하기 (Ctrl+Z · Ctrl+Y), 저장 (Ctrl+S)
   room.js 의 방 데이터(R)를 그대로 고침 (렌더러가 같은 배열을 붙잡고 있음) */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
type Tool = 'item' | 'paint' | 'erase' | 'step' | 'wall' | 'wallerase';
type Panel = null | 'set' | 'room' | 'add';
interface Link { url: string; label: string; name?: string }
interface Info { packs: Any; links: Link[]; assets: Any[]; opts: Record<string, { label: string; opt: Record<string, string> }> }
export interface RoomLink { i: number; href: string; label: string }

const TOOLS: [Tool, string, string][] = [['item', 'armchair', '가구'], ['paint', 'paint-brush', '바닥 칠하기'], ['erase', 'eraser', '바닥 지우기'], ['step', 'stairs', '단차'],
  ['wall', 'wall', '벽 그리기'], ['wallerase', 'selection-slash', '벽 지우기']];
const IDLE = '가구를 누르면 고르고, 고른 가구를 끌면 옮겨져요';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const toast = (m: string, ok?: boolean) => window.UI?.toast?.(m, ok);
const OR = (): Any => (window as Any).OrRoom;

/** 편집 상태와 방 고치기 (room-edit.js 와 같은 규칙). React 는 emit() 때마다 다시 그림 */
class Core {
  sec: HTMLElement; room: Any; V: Any; data: Any; R: Any; cv: HTMLCanvasElement; stage: HTMLElement; api: Api;
  T: number;
  tool: Tool = 'item'; curL = 0; brush: Record<string, string> = { m: 'p', step: '1', wall: 'a' };
  sel = -1; mode: null | 'place' = null; placing: string | null = null;
  panel: Panel = null; side: 'left' | 'right' = 'right';
  ctx: null | { i: number; x: number; y: number } = null;
  hint = ''; dirty = false; saving = false; info: Info | null = null;
  ibar: null | { x: number; y: number } = null;
  topEl: HTMLElement | null = null;
  stroke: Any = null; drag: Any = null; justDragged = false; raf = 0;
  orig: string; undo: Undo<string>;
  onSaved: (l: RoomLink[]) => void = () => {};
  private subs = new Set<() => void>();
  private offs: (() => void)[] = [];

  constructor(sec: HTMLElement, api: Api) {
    const o = (sec as Any)._or;
    this.sec = sec; this.api = api; this.room = o.room; this.V = o.V; this.data = o.data; this.R = this.data.room;
    this.cv = this.room.cv; this.stage = sec.querySelector('.room-stage') as HTMLElement;
    this.T = OR().T;
    this.orig = JSON.stringify(this.R);
    this.undo = new Undo(() => JSON.stringify(this.R), (s) => this.restore(s));
  }
  get items(): Any[] { return this.R.items; }
  sub(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  emit() { this.subs.forEach((f) => f()); }

  model(id: string) { return OR().modelOf(id, this.info ? this.info.assets : this.data.assets); }
  draw() { this.room.sel = this.sel; this.room.render(); this.bar(); this.emit(); }
  rebuild(resize = false) { this.room.set(this.data); this.room.showTo = this.curL; if (resize) this.V.reset(); else this.V.apply(false); this.draw(); }
  later(fn: () => void) { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; fn(); }); }
  say(t: string) { this.hint = t; this.emit(); }
  toolHint() {
    const t = this.tool;
    this.say(t === 'item' ? IDLE : t === 'paint' ? '칸을 누르거나 끌어서 바닥을 칠해요' : t === 'erase' ? '칸을 누르거나 끌어서 바닥을 지워요'
      : t === 'step' ? '칸을 눌러 단차를 정해요' : t === 'wall' ? '칸의 모서리를 따라 끌면 벽이 이어져요' : '벽을 누르거나 모서리를 따라 끌어서 지워요');
  }
  setTool(t: Tool) {
    if (this.tool === t) return;
    this.tool = t; this.mode = null; this.placing = null; this.sel = -1; this.ctx = null;
    if (this.panel === 'set') this.panel = null;
    this.toolHint(); this.draw();
  }
  setLevel(L: number) { this.curL = L; this.sel = -1; this.room.showTo = L; this.draw(); }

  /** 전체 팩 가구·재질·연결할 곳·방 설정 선택지 (처음 한 번) */
  async load(): Promise<Info | null> {
    if (this.info) return this.info;
    try {
      this.info = await this.api<Info>('room_data');
      OR().registerPacks(this.info.packs);
      this.emit();
      return this.info;
    } catch (e) { toast(String((e as Error).message || '편집 자료를 불러오지 못했어요.'), false); return null; }
  }

  /* ---------- 바뀐 점 · 되돌리기 ---------- */
  /** 고치기 직전에 부름. 같은 key 를 잇달아 고치면(끌기·슬라이더) 한 번으로 묶음 */
  before(key = '') { this.undo.push(key); }
  mark() { this.dirty = JSON.stringify(this.R) !== this.orig; this.emit(); }
  changed() { this.mark(); this.draw(); }
  /** 방 데이터를 통째로 바꿈: 가구 목록은 같은 배열 그대로 (room.js 가 붙잡고 있음) */
  restore(s: string) {
    const o = JSON.parse(s), R = this.R, its = R.items, size = ['w', 'd', 'wh', 'base', 'cell', 'floors'].some((k) => R[k] !== o[k]);
    Object.keys(R).forEach((k) => { delete R[k]; });
    Object.keys(o).forEach((k) => { R[k] = o[k]; });
    its.length = 0; o.items.forEach((x: Any) => its.push(x)); R.items = its;
    if (this.curL >= R.floors) this.curL = R.floors - 1;
    if (this.sel >= its.length) this.sel = -1;
    this.dirty = s !== this.orig;
    this.rebuild(size);
  }
  doUndo() { if (this.undo.back()) this.say('되돌렸어요'); }
  doRedo() { if (this.undo.fwd()) this.say('다시 했어요'); }

  /* ---------- 고른 가구 위 단추 줄 ---------- */
  bar() {
    const it = this.items[this.sel], m = it && this.model(it.m);
    if (!it || !m || this.mode || (this.drag && this.drag.moved)) { this.ibar = null; return; }
    const fp = OR().footprint(it, m, this.R), p = this.room.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z + fp.h);
    const cr = this.cv.getBoundingClientRect(), sr = this.stage.getBoundingClientRect();
    const x = cr.left - sr.left + p[0] * cr.width / this.room.W, y = cr.top - sr.top + p[1] * cr.height / this.room.H;
    const topB = this.topEl ? this.topEl.getBoundingClientRect().bottom - sr.top + 44 : 60;
    this.ibar = { x: clamp(x, 80, sr.width - 80), y: clamp(y - 10, topB, sr.height - 20) };
  }

  /* ---------- 돌리기 · 지우기 · 복제 ---------- */
  turn(dir: number) {
    const it = this.items[this.sel]; if (!it) return;
    this.before();
    const m = this.model(it.m);
    if (m.wall) it.wall = it.wall === 'l' ? 'r' : 'l';
    else if (m.stair) {   // 계단: 오르는 방향 네 가지 (홀수면 가로 · 세로가 바뀜)
      it.v = (((it.v || 0) + dir) % 4 + 4) % 4; it.flip = it.v % 2 === 1;
      if (!it.v) delete it.v;
      if (!it.flip) delete it.flip;
    } else if (m.pack && m.pack.rot) {
      const n = m.pack.vars.length;
      if (m.pack.mir) {
        const seq: [number, boolean][] = n === 2 ? [[0, false], [1, true], [1, false], [0, true]] : [];
        if (!seq.length) for (let q = 0; q < n; q++) seq.push([q, false], [q, true]);
        let cur = 0; seq.forEach((s, i) => { if (s[0] === (it.v || 0) && s[1] === !!it.flip) cur = i; });
        const nx = seq[((cur + dir) % seq.length + seq.length) % seq.length];
        it.v = nx[0]; it.flip = nx[1];
      } else {
        const D = m.pack.dirs || n, b = Math.floor((it.v || 0) / D) * D;
        it.v = b + ((((it.v || 0) - b + dir) % D + D) % D);
      }
      if (!it.v) delete it.v;
      if (!it.flip) delete it.flip;
    } else it.flip = !it.flip;
    this.changed();
  }
  remove() {
    if (this.sel < 0) return;
    this.before();
    this.items.splice(this.sel, 1); this.sel = -1;
    if (this.panel === 'set') this.panel = null;
    this.changed();
    this.say('지웠어요. 되돌리려면 Ctrl+Z');
  }
  dup() {
    const it = this.items[this.sel]; if (!it) return;
    this.before();
    const m = this.model(it.m), c = JSON.parse(JSON.stringify(it));
    if (m.wall) c.u = (c.u || 0) + 4; else c.x = clamp((c.x || 0) + 1, 0, this.R.w - 1);
    this.items.push(c); this.sel = this.items.length - 1; this.changed();
  }

  /* ---------- 놓기 · 옮기기 ---------- */
  free(it: Any, m: Any) { return !m.wall && (m.kind === 'small' || OR().levelOf(it, m) === 2); }
  placeAt(it: Any, e: { clientX: number; clientY: number }) {
    const O = OR(), R = this.R, T = this.T, room = this.room;
    const m = this.model(it.m), p = room.toPx(e), k = room.k, L = it.f == null ? this.curL : it.f;
    if (m.wall) {
      const span = m.wall, topH = O.wallTop(m), A = (p[0] - room.ox) / (2 * k), B = (p[1] - room.oy) / k, whv = R.wh || 32;
      let best: Any = null;
      O.wallList(R, L).forEach((w: Any) => {
        if (w.m === 'f') return;
        const x = w.x, y = w.y, base = O.wallGround(R, L, w);
        if (w.s === 'l') {
          const yy = x * T - A, zz = (x * T + yy - B) / 2;
          if (yy >= y * T && yy < y * T + T && zz >= base - 4 && zz <= base + whv + 4 && (!best || x + y > best.d)) best = { wall: 'l', p: x, along: yy, z: zz - base, d: x + y };
        } else {
          const xx = A + y * T, z2 = (xx + y * T - B) / 2;
          if (xx >= x * T && xx < x * T + T && z2 >= base - 4 && z2 <= base + whv + 4 && (!best || x + y > best.d)) best = { wall: 'r', p: y, along: xx, z: z2 - base, d: x + y };
        }
      });
      if (!best) return false;
      it.wall = best.wall; it.p = best.p; it.f = L;
      it.u = clamp(Math.round(best.along - span / 2), 0, Math.max(0, (best.wall === 'l' ? R.d : R.w) * T - span));
      it.v = m.pack && m.pack.door ? 0 : clamp(Math.round(best.z - topH / 2), 0, Math.max(whv - 2, whv - topH));
      delete it.x; delete it.y; delete it.lift;
      return true;
    }
    const fp = O.footprint(it, m), fw = fp.w / T, fd = fp.d / T;
    it.f = L;
    if (this.free(it, m)) {
      const q = room.unproject(p[0], p[1], it._z != null ? it._z : O.levelZ(R, L));
      it.x = clamp(Math.round((q.x / T - fw / 2) * 8) / 8, 0, Math.max(0, R.w - fw));
      it.y = clamp(Math.round((q.y / T - fd / 2) * 8) / 8, 0, Math.max(0, R.d - fd));
      return true;
    }
    const c = room.cellAt(e, L);
    if (c.x < -1 || c.y < -1 || c.x > R.w || c.y > R.d) return false;
    it.x = clamp(c.x - Math.floor((fw - 1) / 2), 0, Math.max(0, R.w - Math.ceil(fw)));
    it.y = clamp(c.y - Math.floor((fd - 1) / 2), 0, Math.max(0, R.d - Math.ceil(fd)));
    return true;
  }
  /** 가구 추가: 지금 층에서 가장 앞쪽(화면 아래쪽) 빈자리에 바로 놓음 → 그대로 끌어서 옮김. 자리가 없으면 false */
  autoPlace(id: string) {
    const O = OR(), R = this.R, T = this.T, items = this.items, curL = this.curL;
    const m = this.model(id); if (!m) return false;
    const it: Any = { m: id, label: '', link: '', f: curL };
    let best: Any = null;
    if (m.wall) {
      // 벽 가구: 벽이 이어진 곳 중 겹치지 않는 가장 앞쪽
      const span = m.wall, whv = R.wh || 32, walls = O.wallList(R, curL).filter((w: Any) => w.m !== 'f');
      const has = (s: string, p: number, c: number) => walls.some((w: Any) => w.s === s && (s === 'l' ? w.x === p && w.y === c : w.y === p && w.x === c));
      (['l', 'r'] as const).forEach((s) => {
        const len = (s === 'l' ? R.d : R.w) * T;
        for (let p = 0; p <= (s === 'l' ? R.w : R.d); p++) {
          const used = items.filter((o) => o.wall === s && (o.p || 0) === p && (o.f || 0) === curL).map((o) => { const om = this.model(o.m); return [o.u || 0, (o.u || 0) + (om ? om.wall : T)]; });
          for (let u = len - span; u >= 0; u -= 4) {
            let ok = true;
            for (let c = Math.floor(u / T); c <= Math.floor((u + span - 1) / T); c++) if (!has(s, p, c)) { ok = false; break; }
            if (!ok || used.some((r) => u < r[1] && u + span > r[0])) continue;
            const sc = p + (u + span) / T;
            if (!best || sc > best.sc) best = { sc, wall: s, p, u };
            break;
          }
        }
      });
      if (!best) return false;
      it.wall = best.wall; it.p = best.p; it.u = best.u;
      it.v = m.pack && m.pack.door ? 0 : Math.max(0, Math.round((whv - O.wallTop(m)) / 2));
    } else {
      // 바닥 가구: 바닥이 있는 칸 중 같은 층(깔개끼리 / 가구끼리)과 겹치지 않는 가장 앞쪽
      it.lv = O.levelOf(it, m);
      if (m.kind === 'hang') it.lift = O.hangLift(R);
      const holes = O.stairHoles ? O.stairHoles(R) : {};   // 계단 구멍(위층 바닥이 뚫린 칸)에는 놓지 않음
      const rug = it.lv === 0, sz = O.dims(it, m), fw = Math.max(1, Math.ceil(sz[0] - 1e-6)), fd = Math.max(1, Math.ceil(sz[1] - 1e-6)), occ: Record<string, 1> = {};
      items.forEach((o) => {
        const om = this.model(o.m);
        if (!om || om.wall || (o.f || 0) !== curL || (O.levelOf(o, om) === 0) !== rug) return;
        const s2 = O.dims(o, om);
        for (let y = Math.floor(o.y || 0); y < Math.ceil((o.y || 0) + s2[1] - 1e-6); y++) for (let x = Math.floor(o.x || 0); x < Math.ceil((o.x || 0) + s2[0] - 1e-6); x++) occ[x + ',' + y] = 1;
      });
      for (let y0 = 0; y0 + fd <= R.d; y0++) for (let x0 = 0; x0 + fw <= R.w; x0++) {
        let ok = true;
        for (let yy = y0; yy < y0 + fd && ok; yy++) for (let xx = x0; xx < x0 + fw; xx++) if (occ[xx + ',' + yy] || !O.tileAt(R, xx, yy, curL) || holes[curL + ':' + xx + ',' + yy]) { ok = false; break; }
        if (!ok) continue;
        const sc = (x0 + fw) + (y0 + fd) - Math.abs((x0 + fw / 2) - (y0 + fd / 2)) * 0.01;   // 앞쪽일수록, 같으면 가운데
        if (!best || sc > best.sc) best = { sc, x: x0, y: y0 };
      }
      if (!best) return false;
      it.x = best.x; it.y = best.y;
    }
    this.before();
    items.push(it); this.sel = items.length - 1; this.changed();   // 목록은 열어 둠 (여러 개를 이어서 추가)
    this.say('가장 앞쪽 빈자리에 놓았어요. 끌어서 옮기세요');
    return true;
  }
  addItem(id: string) {
    this.setTool('item');
    // 모바일: 목록이 화면을 덮으므로 닫고 놓인 자리를 보여 줌
    if (window.matchMedia('(max-width:640px)').matches) this.panel = null;
    if (!this.autoPlace(id)) this.startPlace(id);
  }
  startPlace(id: string) {
    this.setTool('item');
    this.placing = id; this.mode = 'place'; this.sel = -1; this.panel = null; this.draw();
    const m = this.model(id);
    this.say('"' + (m ? m.name : '') + '": ' + (m && m.wall ? '걸 벽을' : '놓을 자리를') + ' 누르세요 (Esc 취소)');
  }
  cancelMode() { this.mode = null; this.placing = null; this.toolHint(); this.draw(); }

  /* ---------- 바닥·벽 칠하기 ---------- */
  matCode(v: string, list: string) {
    if (String(v).indexOf('pk:') !== 0) return v;
    const c = OR().packCode(this.R, list, v.slice(3));
    if (!c) { toast('한 방에서 팩 재질은 26가지까지 쓸 수 있어요.', false); return null; }
    return c;
  }
  floorPoint(e: Any) { const c = this.room.cellAt(e, this.curL); return { x: c.x + c.fx, y: c.y + c.fy }; }
  // 벽 그리기: 한 붓 그리기처럼 칸의 꼭짓점을 따라 이어 그림 (다른 방향으로 한 칸 이상 끌면 꺾임)
  wallStep(axis: 'x' | 'y', sgn: number) {
    const R = this.R, v = this.stroke.v, nx = v.x + (axis === 'x' ? sgn : 0), ny = v.y + (axis === 'y' ? sgn : 0);
    if (nx < 0 || ny < 0 || nx > R.w || ny > R.d) return false;
    const wx = axis === 'x' ? Math.min(v.x, nx) : v.x, wy = axis === 'y' ? Math.min(v.y, ny) : v.y, side = axis === 'x' ? 'r' : 'l';
    const code = this.tool === 'wall' ? this.matCode(this.brush.wall, 'wmats') : null;
    if (this.tool === 'wall' && !code) return false;
    OR().setWall(R, this.curL, wx, wy, side, code);
    this.stroke.v = { x: nx, y: ny }; this.stroke.moved = true;
    return true;
  }
  wallDrag(e: Any) {
    const p = this.floorPoint(e), st = this.stroke;
    let guard = 0;
    while (guard++ < 40) {
      const dx = p.x - st.v.x, dy = p.y - st.v.y, ax = st.axis;
      const along = ax === 'x' ? dx : ax === 'y' ? dy : 0, cross = ax === 'x' ? dy : ax === 'y' ? dx : 0;
      if (ax && Math.abs(along) >= 0.6 && Math.abs(along) >= Math.abs(cross) * 0.5) { if (!this.wallStep(ax, along > 0 ? 1 : -1)) break; continue; }
      const need = ax ? 1 : 0.6;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= need && ax !== 'x') { st.axis = 'x'; continue; }
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= need && ax !== 'y') { st.axis = 'y'; continue; }
      break;
    }
  }
  once(key: string) { if (this.stroke && this.stroke[key]) return false; if (this.stroke) this.stroke[key] = 1; return true; }
  applyTile(e: Any) {
    const O = OR(), R = this.R, curL = this.curL, tool = this.tool;
    if (tool === 'wallerase') {
      const hit = this.room.wallAt(e);
      if (hit && hit.L === curL) {
        const w = O.wallList(R, curL)[hit.i];
        if (w) { O.setWall(R, curL, w.x, w.y, w.s, null); return; }
      }
    }
    const c = this.room.cellAt(e, curL);
    if (tool === 'wall' || tool === 'wallerase') {
      // 칸의 네 모서리 중 가장 가까운 곳. 앞쪽 모서리는 옆 칸의 뒤쪽 모서리
      const ed = ([[c.fx, c.x, c.y, 'l'], [1 - c.fx, c.x + 1, c.y, 'l'], [c.fy, c.x, c.y, 'r'], [1 - c.fy, c.x, c.y + 1, 'r']] as [number, number, number, string][])
        .filter((o) => o[1] >= 0 && o[2] >= 0 && o[1] <= R.w && o[2] <= R.d && (o[3] === 'l' ? o[2] < R.d : o[1] < R.w))
        .sort((a, b) => a[0] - b[0])[0];
      if (!ed || ed[0] > 0.5) return;
      if (!this.once(ed[1] + ',' + ed[2] + ed[3])) return;
      const wc = tool === 'wall' ? this.matCode(this.brush.wall, 'wmats') : null;
      if (tool === 'wall' && !wc) return;
      O.setWall(R, curL, ed[1], ed[2], ed[3], wc);
      return;
    }
    if (c.x < 0 || c.y < 0 || c.x >= R.w || c.y >= R.d) return;
    if (!this.once(c.x + ',' + c.y)) return;
    const t = O.tileAt(R, c.x, c.y, curL);
    if (tool === 'paint') { const mc = this.matCode(this.brush.m, 'mats'); if (mc) O.setTile(R, c.x, c.y, { m: mc, h: t ? t.h : 0 }, curL); }
    else if (tool === 'erase') O.setTile(R, c.x, c.y, null, curL);
    else if (tool === 'step' && t) O.setTile(R, c.x, c.y, { m: t.m, h: +this.brush.step }, curL);
  }

  /* ---------- 누르기 · 끌기 · 키보드 (편집하는 동안만 붙임) ----------
     칠하기 도구: 누르고 끄는 동안 방은 그대로 / 가구 도구: 고른 가구를 끌면 옮겨짐, 그 밖을 끌면 방 이동 */
  attach() {
    const cv = this.cv, on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Document, ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(ev, fn as EventListener); this.offs.push(() => el.removeEventListener(ev, fn as EventListener));
    };
    const pt = (e: PointerEvent | MouseEvent) => ({ clientX: e.clientX, clientY: e.clientY });
    on(cv, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.ctx = null;
      if (this.tool !== 'item') {
        e.stopPropagation();
        this.before();
        if (this.tool === 'wall' || this.tool === 'wallerase') {
          const p0 = this.floorPoint(e);
          this.stroke = { wall: true, v: { x: clamp(Math.round(p0.x), 0, this.R.w), y: clamp(Math.round(p0.y), 0, this.R.d) }, axis: null, moved: false, e0: pt(e) };
        } else { this.stroke = {}; this.applyTile(e); this.rebuild(); }
        try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
        return;
      }
      if (this.mode || this.sel < 0 || this.room.hit(e) !== this.sel) return;
      e.stopPropagation();
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
    });
    on(cv, 'pointermove', (e) => {
      if (this.stroke) {
        // 실제로 바뀐 것이 있을 때만 다시 그림 (같은 칸 위에서 움직이는 동안은 그대로)
        const ev = pt(e), was = JSON.stringify(this.R.levels);
        if (this.stroke.wall) this.wallDrag(ev); else this.applyTile(ev);
        if (JSON.stringify(this.R.levels) !== was) this.later(() => this.rebuild());
        return;
      }
      const d = this.drag;
      if (d && d.id === e.pointerId) {
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
        if (!d.moved) { d.moved = true; cv.style.cursor = 'grabbing'; this.before(); this.ibar = null; this.emit(); }
        const ev = pt(e);
        this.later(() => { if (this.drag && this.placeAt(this.items[this.sel], ev)) { this.room.sel = this.sel; this.room.render(); } });
        return;
      }
      if (this.tool !== 'item' || this.mode) cv.style.cursor = 'crosshair';
      else cv.style.cursor = this.sel >= 0 && this.room.hit(e) === this.sel ? 'grab' : '';
    });
    const up = (e: PointerEvent) => {
      if (this.stroke) {
        if (this.stroke.wall && !this.stroke.moved) { const e0 = this.stroke.e0; this.stroke = {}; this.applyTile(e0); }
        this.stroke = null; this.mark(); this.rebuild();
        return;
      }
      if (this.drag && this.drag.id === e.pointerId) {
        const moved = this.drag.moved;
        this.drag = null; cv.style.cursor = '';
        if (moved) { this.justDragged = true; setTimeout(() => { this.justDragged = false; }, 0); this.changed(); this.say('옮겼어요. 저장해야 반영돼요'); }
      }
    };
    on(cv, 'pointerup', up);
    on(cv, 'pointercancel', up);
    // 짧게 누르기: 가구 고르기 / 빈 곳은 고르기 풀기 / 놓기
    on(cv, 'click', (e) => {
      if (this.justDragged || this.V.dragged() || this.tool !== 'item') return;
      if (this.mode === 'place') {
        const m = this.model(this.placing!), it: Any = { m: this.placing, label: '', link: '' };
        if (!m.wall) it.lv = OR().levelOf(it, m);
        if (m.kind === 'hang') it.lift = OR().hangLift(this.R);
        if (!this.placeAt(it, e)) { this.say('그 자리에는 놓을 수 없어요. 다른 곳을 누르세요'); return; }
        this.before();
        this.items.push(it); this.sel = this.items.length - 1; this.mode = null; this.placing = null; this.changed();
        this.say('놓았어요. 설정에서 연결할 메뉴를 고르세요');
        return;
      }
      this.sel = this.room.hit(e);
      if (this.panel === 'set' && this.sel < 0) this.panel = null;
      if (this.panel === 'set') this.openPanel('set');
      this.draw();
    });
    // 우클릭 목록
    on(cv, 'contextmenu', (e) => {
      if (this.tool !== 'item') return;
      const i = this.room.hit(e);
      if (i < 0) return;
      e.preventDefault();
      const sr = this.stage.getBoundingClientRect();
      this.sel = i;
      this.ctx = { i, x: clamp(e.clientX - sr.left, 8, sr.width - 190), y: clamp(e.clientY - sr.top, 8, sr.height - 180) };
      this.draw();
    });
    on(document, 'pointerdown', (e) => { if (this.ctx && !(e.target as Element).closest?.('.re-ctx')) { this.ctx = null; this.emit(); } });
    on(document, 'keydown', (e) => this.key(e));
    // 확대·이동하면 단추 줄이 따라감
    const mo = new MutationObserver(() => { this.bar(); this.emit(); });
    mo.observe(cv, { attributes: true, attributeFilter: ['style'] });
    this.offs.push(() => mo.disconnect());
    const bu = (e: BeforeUnloadEvent) => { if (this.dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', bu);
    this.offs.push(() => window.removeEventListener('beforeunload', bu));
  }
  detach() { this.offs.splice(0).forEach((f) => f()); if (this.raf) cancelAnimationFrame(this.raf); }

  key(e: KeyboardEvent) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); void this.save(); return; }
    if (e.key === 'Escape' && typing) { (e.target as HTMLElement).blur(); this.panel = null; this.emit(); return; }
    if (typing) return;
    if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) this.doRedo(); else this.doUndo(); return; }
    if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); this.doRedo(); return; }
    if (e.key === 'Escape') {
      if (this.ctx) { this.ctx = null; this.emit(); } else if (this.mode) this.cancelMode(); else if (this.panel) { this.panel = null; this.emit(); }
      else if (this.sel >= 0) { this.sel = -1; this.draw(); } else if (this.tool !== 'item') this.setTool('item');
      return;
    }
    if (this.sel < 0) return;
    if (e.key === 'r' || e.key === 'R') { this.turn(e.shiftKey ? -1 : 1); e.preventDefault(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { this.remove(); e.preventDefault(); return; }
    // 화살표: 한 칸씩 (작은 소품·가구 위는 1/8 칸, 벽 가구는 벽을 따라)
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!dir) return;
    e.preventDefault();
    this.before('key' + this.sel);
    const it = this.items[this.sel], m = this.model(it.m), R = this.R, T = this.T;
    if (m.wall) it.u = clamp((it.u || 0) + (dir[0] + dir[1]) * 4, 0, Math.max(0, (it.wall === 'l' ? R.d : R.w) * T - m.wall));
    else {
      const st = this.free(it, m) ? 1 / 8 : 1, fp = OR().footprint(it, m);
      it.x = clamp((it.x || 0) + dir[0] * st, 0, Math.max(0, R.w - fp.w / T));
      it.y = clamp((it.y || 0) + dir[1] * st, 0, Math.max(0, R.d - fp.d / T));
    }
    this.changed();
  }

  /* ---------- 옆 창 (PC: 고른 가구 반대쪽 옆 / 모바일: 화면을 채움) ---------- */
  openPanel(kind: Panel) {
    const it = this.items[this.sel];
    this.side = 'right';
    if (kind === 'set' && it) {
      const cr = this.cv.getBoundingClientRect(), m = this.model(it.m), fp = OR().footprint(it, m, this.R), p = this.room.P(fp.x + fp.w / 2, fp.y + fp.d / 2, fp.z);
      if (cr.left + p[0] * cr.width / this.room.W > window.innerWidth / 2) this.side = 'left';
    }
    if (kind !== 'set') { this.sel = -1; this.room.sel = -1; this.room.render(); this.ibar = null; }
    this.panel = kind; this.ctx = null;
    this.emit();
    void this.load();
  }

  /* ---------- 방 설정 ---------- */
  reshape() {
    // 칸 수가 바뀌면 층마다 타일 줄을 늘리고 줄임 (1층의 늘어난 칸은 기본 바닥)
    const R = this.R;
    R.levels.forEach((lv: Any, L: number) => {
      const rows: string[] = [];
      for (let y = 0; y < R.d; y++) {
        const src = lv.tiles[y] || '';
        let row = '';
        for (let x = 0; x < R.w; x++) { const s = src.substr(x * 2, 2); row += s.length === 2 ? s : L === 0 ? 'p0' : '..'; }
        rows.push(row);
      }
      lv.tiles = rows;
      lv.walls = lv.walls.filter((w: string) => { const p = w.split(','); return +p[0] <= R.w && +p[1] <= R.d; });
    });
    this.items.forEach((it) => { if (!it.wall) { it.x = clamp(it.x, 0, R.w - 1); it.y = clamp(it.y, 0, R.d - 1); } });
    this.mark(); this.rebuild(true);
  }
  /** 모든 가구의 겹침 순서를 자동으로 (예전 정렬을 피하려고 걸어 둔 앞으로 · 뒤로 단계를 한 번에 지움) */
  resetLayers() { this.before('layers'); this.items.forEach((it: Any) => { delete it.layer; }); this.changed(); this.say('모든 가구의 겹침 순서를 자동으로 돌렸어요. 되돌리려면 Ctrl+Z'); }
  setSize(k: 'w' | 'd', v: number) { this.before('size'); this.R[k] = clamp(v || 7, 1, 16); this.reshape(); }
  setFloors(n: number) {
    const R = this.R;
    if (n < R.floors && this.items.some((it) => (it.f || 0) >= n) && !confirm((n + 1) + '층 위의 가구와 바닥이 지워집니다. 계속할까요?')) { this.emit(); return; }
    this.before();
    R.floors = n; OR().norm(R);
    R.levels = R.levels.slice(0, n);
    for (let i = this.items.length - 1; i >= 0; i--) if ((this.items[i].f || 0) >= n) this.items.splice(i, 1);
    if (this.curL >= n) this.curL = n - 1;
    this.mark(); this.rebuild(true);
  }
  setWallH(v: number) { this.before('wh'); this.R.wh = v; this.mark(); this.rebuild(true); }
  setOpt(k: string, v: string) {
    const R = this.R;
    this.before();
    R[k] = (k === 'base' || k === 'cell') ? parseInt(v, 10) : v;
    if (R.cell < R.base) { if (k === 'cell') toast('화면 칸은 원본 칸보다 작을 수 없어요. (축소하면 픽셀이 깨짐)', false); R.cell = R.base; }
    this.mark(); this.rebuild(k === 'base' || k === 'cell');
  }

  /* ---------- 저장 ---------- */
  async save() {
    if (this.saving) return;
    this.saving = true; this.emit();
    try {
      const r = await this.api<{ links: RoomLink[] }>('room_save', { room_json: JSON.stringify(this.R) });
      this.orig = JSON.stringify(this.R); this.dirty = false;
      this.onSaved(r.links || []);
      toast('방을 저장했습니다.', true);
    } catch (e) { toast(String((e as Error).message || '저장하지 못했어요.'), false); }
    this.saving = false; this.emit();
  }
  /** 끝내기: 저장하지 않은 것은 버리고 처음 상태로 */
  finish() {
    if (this.dirty) this.restore(this.orig);
    this.sel = -1; this.mode = null; this.placing = null; this.tool = 'item'; this.curL = 0; this.panel = null; this.ctx = null;
    this.detach();
    this.room.sel = -1; this.room.showTo = 99; this.room.set(this.data); this.V.reset(); this.room.render();
  }
}

/** 원룸 편집기. sec = room.js 가 붙은 방 (sec._or 에 렌더러) */
export function RoomEditor({ sec, api, onClose, onSaved, onPaint, onWidgets }: { sec: HTMLElement; api: Api; onClose(): void; onSaved(l: RoomLink[]): void; onPaint(on: boolean): void; onWidgets?(): void }) {
  const [c] = useState(() => new Core(sec, api));
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [out, setOut] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  c.onSaved = onSaved;

  useEffect(() => {
    const off = c.sub(rerender);
    c.topEl = top.current;
    c.attach(); c.toolHint(); c.rebuild();
    void c.load();
    document.body.classList.add('or-editing');
    return () => { off(); document.body.classList.remove('or-editing'); };
  }, [c]);
  useEffect(() => { onPaint(c.tool !== 'item'); }, [c.tool, onPaint]);

  const close = () => {
    if (c.dirty && !confirm('저장하지 않은 바뀐 점이 있어요. 버리고 끝낼까요?')) return;
    c.finish();
    setOut(true);
    window.setTimeout(onClose, (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')) || 240));
  };
  // room.js 의 연필 단추를 다시 누르면 끝내기
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const f = () => closeRef.current();
    sec.addEventListener('room:edit', f);
    return () => sec.removeEventListener('room:edit', f);
  }, [sec]);

  const R = c.R, it = c.items[c.sel];
  return (
    <>
      <div ref={top} className={'re-top' + (c.dirty ? ' dirty' : '') + (out ? ' out' : '')} role="toolbar" aria-label="메인 화면 편집" onPointerDown={(e) => e.stopPropagation()}>
        <div className="re-row">
          <button type="button" className="ghost" title="가구 추가" onClick={() => { c.setTool('item'); c.openPanel('add'); }}><i className="ph ph-plus" /><span>가구</span></button>
          <button type="button" className="ghost" title="방 설정 (크기·층·색·시간대)" onClick={() => c.openPanel('room')}><i className="ph ph-house-line" /><span>방 설정</span></button>
          {onWidgets && <button type="button" className="ghost" title="위젯 (방 위에 띄우는 블록)" onClick={() => { c.panel = null; c.emit(); onWidgets(); }}><i className="ph ph-squares-four" /><span>위젯</span></button>}
          <span className="grow" />
          <button type="button" className="sq ghost" title="되돌리기 (Ctrl+Z)" disabled={!c.undo.canBack} onClick={() => c.doUndo()}><i className="ph ph-arrow-u-up-left" /><span className="sr">되돌리기</span></button>
          <button type="button" className="sq ghost" title="다시 하기 (Ctrl+Y)" disabled={!c.undo.canFwd} onClick={() => c.doRedo()}><i className="ph ph-arrow-u-up-right" /><span className="sr">다시 하기</span></button>
          <button type="button" className="pt re-save" disabled={c.saving} title="저장 (Ctrl+S)" onClick={() => void c.save()}><i className="ph ph-floppy-disk" />저장</button>
          <button type="button" className="sq ghost" title="편집 끝내기" onClick={close}><i className="ph ph-x" /><span className="sr">편집 끝내기</span></button>
        </div>
        <div className="re-row">
          <div className="re-tools" role="radiogroup" aria-label="편집 도구">
            {TOOLS.map((t) => (
              <button key={t[0]} type="button" role="radio" aria-checked={c.tool === t[0]} className={'sq' + (c.tool === t[0] ? ' on' : '')} title={t[2]} onClick={() => c.setTool(t[0])}>
                <i className={'ph ph-' + t[1]} /><span className="sr">{t[2]}</span>
              </button>
            ))}
          </div>
          {R.floors > 1 && (
            <div className="re-lv" role="radiogroup" aria-label="편집할 층">
              {Array.from({ length: R.floors }, (_, L) => (
                <button key={L} type="button" role="radio" aria-checked={c.curL === L} className={c.curL === L ? 'on' : ''} title={(L + 1) + '층 편집 (위층은 숨김)'} onClick={() => c.setLevel(L)}><span>{L + 1}F</span></button>
              ))}
            </div>
          )}
        </div>
        <Mats c={c} />
      </div>
      {!out && c.hint && <p className="re-hint" role="status">{c.hint}</p>}
      {!out && c.ibar && it && (
        <div className="re-ibar" role="toolbar" aria-label="고른 가구" style={{ left: c.ibar.x, top: c.ibar.y }} onPointerDown={(e) => e.stopPropagation()}>
          <IconBtn ic="arrow-counter-clockwise" t="왼쪽으로 돌리기 (Shift+R)" on={() => c.turn(-1)} />
          <IconBtn ic="arrow-clockwise" t="오른쪽으로 돌리기 (R)" on={() => c.turn(1)} />
          <IconBtn ic="sliders-horizontal" t="설정" on={() => c.openPanel('set')} />
          <IconBtn ic="trash" t="삭제 (Delete)" on={() => c.remove()} cls="re-del" />
        </div>
      )}
      {!out && c.ctx && c.items[c.ctx.i] && (
        <div className="re-ctx" role="menu" style={{ left: c.ctx.x, top: c.ctx.y }} onPointerDown={(e) => e.stopPropagation()}>
          <span className="lbl">{c.items[c.ctx.i].label || c.model(c.items[c.ctx.i].m)?.name}</span>
          <button type="button" role="menuitem" onClick={() => { c.ctx = null; c.turn(1); }}><i className="ph ph-arrow-clockwise" />오른쪽으로 돌리기<kbd>R</kbd></button>
          <button type="button" role="menuitem" onClick={() => { c.ctx = null; c.turn(-1); }}><i className="ph ph-arrow-counter-clockwise" />왼쪽으로 돌리기<kbd>⇧R</kbd></button>
          <button type="button" role="menuitem" onClick={() => { c.ctx = null; c.dup(); }}><i className="ph ph-copy" />복제</button>
          <button type="button" role="menuitem" onClick={() => c.openPanel('set')}><i className="ph ph-sliders-horizontal" />설정</button>
          <button type="button" role="menuitem" className="danger" onClick={() => { c.ctx = null; c.remove(); }}><i className="ph ph-trash" />삭제<kbd>Del</kbd></button>
        </div>
      )}
      {!out && c.panel && createPortal(<SidePanel c={c} />, document.body)}
    </>
  );
}

function IconBtn({ ic, t, on, cls = '' }: { ic: string; t: string; on(): void; cls?: string }) {
  return <button type="button" className={'sq ghost ' + cls} title={t} onClick={on}><i className={'ph ph-' + ic} /><span className="sr">{t}</span></button>;
}

/** 재질 띠: 칠하기·벽 그리기·단차일 때만 */
function Mats({ c }: { c: Core }) {
  const O = OR(), R = c.R, tok = c.room.opt.tokens ? c.room.opt.tokens() : {}, pk = (c.info ? c.info.packs : c.data.packs) || {};
  const chips: { key: string; v: string; name: string; sw?: string; img?: string }[] = [];
  if (c.tool === 'paint') {
    Object.keys(O.FLOORS).forEach((v) => chips.push({ key: 'm', v, name: O.FLOORS[v], sw: O.swatch('f_' + v, R.palette, tok) }));
    (pk.mats || []).forEach((m: Any) => chips.push({ key: 'm', v: 'pk:' + m.id, name: m.name, img: m.src || m.l }));
  } else if (c.tool === 'wall') {
    Object.keys(O.WALLS).forEach((v) => chips.push({ key: 'wall', v, name: O.WALLS[v], sw: O.swatch('w' + v, R.palette, tok) }));
    (pk.walls || []).forEach((m: Any) => chips.push({ key: 'wall', v: 'pk:' + m.id, name: m.name, img: m.src || m.l }));
  } else if (c.tool === 'step') {
    [['0', '평평하게'], ['1', '낮은 단차'], ['2', '높은 단차']].forEach((o) => chips.push({ key: 'step', v: o[0], name: o[1] }));
  }
  if (!chips.length) return null;
  return (
    <div className="re-mats" role="radiogroup" aria-label="재질">
      {chips.map((x) => {
        const on = c.brush[x.key] === x.v;
        return (
          <button key={x.key + x.v} type="button" role="radio" aria-checked={on} className={'re-mat' + (on ? ' on' : '')} title={x.name} onClick={() => { c.brush[x.key] = x.v; c.emit(); }}>
            {x.sw && <span className="re-sw" style={{ background: x.sw }} />}
            {x.img && <img src={encodeURI(x.img)} alt="" className="re-sw" />}
            <span>{x.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function SidePanel({ c }: { c: Core }) {
  const it = c.items[c.sel], m = it && c.model(it.m);
  const title = c.panel === 'room' ? '방 설정' : c.panel === 'add' ? '가구 추가' : it ? (it.label || m?.name || '가구') : '';
  if (c.panel === 'set' && !it) return null;
  return (
    <aside className={'re-panel re-' + c.side} role="dialog" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
      <div className="re-ph"><b>{title}</b><span className="grow" /><IconBtn ic="x" t="닫기 (Esc)" on={() => { c.panel = null; c.emit(); }} /></div>
      <div className="re-pb">
        {c.panel === 'room' && <RoomSettings c={c} />}
        {c.panel === 'set' && it && <ItemSettings key={c.sel} c={c} it={it} m={m} />}
        {c.panel === 'add' && <AddList c={c} />}
      </div>
    </aside>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function RoomSettings({ c }: { c: Core }) {
  const R = c.R, opts = c.info?.opts || {};
  return (
    <>
      <Field label="크기 (칸, 1~16)">
        <div className="cluster">
          {(['w', 'd'] as const).map((k) => (
            <label key={k} className="cluster"><span className="lbl">{k === 'w' ? '가로' : '세로'}</span>
              <NumInput value={R[k]} min={1} max={16} label={k === 'w' ? '가로 칸' : '세로 칸'} onCommit={(v) => c.setSize(k, v)} /></label>
          ))}
        </div>
      </Field>
      {c.items.some((it: Any) => it.layer) && (
        <Field label="겹침 순서">
          <button type="button" className="ghost" onClick={() => c.resetLayers()}><i className="ph ph-stack" />모두 자동으로 ({c.items.filter((it: Any) => it.layer).length}개 지정됨)</button>
        </Field>
      )}
      <Field label="층 수">
        <select aria-label="최대 층수" value={R.floors} onChange={(e) => c.setFloors(+e.target.value)}>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{n}층까지</option>)}
        </select>
      </Field>
      <Field label="벽 높이 = 층 높이">
        <span className="cluster"><input type="range" min={16} max={64} step={4} value={R.wh || 32} onChange={(e) => c.setWallH(+e.target.value)} /><output className="lbl">{R.wh || 32}</output></span>
      </Field>
      {Object.keys(opts).map((k) => (
        <Field key={k} label={opts[k].label}>
          <select aria-label={opts[k].label} value={String(R[k])} onChange={(e) => c.setOpt(k, e.target.value)}>
            {Object.keys(opts[k].opt).map((v) => <option key={v} value={v}>{opts[k].opt[v]}</option>)}
          </select>
        </Field>
      ))}
      {!c.info && <p className="lbl">LOADING<span className="blink">_</span></p>}
      <p className="lbl">원본 {R.base} → 화면 {R.cell} = {Math.round(R.cell / R.base)}배 (pixelated)</p>
      <CharSettings c={c} />
    </>
  );
}

/** 방 캐릭터 목록 (최대 8마리, 혼자 돌아다님) — 마리마다 이름 · 켜기 · 앞 · 뒤 · 왼쪽 · 오른쪽 × 서 있기 · 걷기 2장 · 크기 · 빠르기
 * 빠진 칸은 room.js 가 비슷한 그림으로 채움. 예전 한 마리(R.char)는 목록 첫 마리로 옮김 */
const CH_DIRS: [string, string][] = [['f', '앞'], ['b', '뒤'], ['l', '왼쪽'], ['r', '오른쪽']];
const CH_MAX = 8;
const newChar = (n: number): Any => ({ id: 'c' + Math.random().toString(36).slice(2, 8), name: '캐릭터 ' + n, on: '1', sp: { f: ['', '', ''], b: ['', '', ''], l: ['', '', ''], r: ['', '', ''] }, size: 100, speed: 100 });
function CharSettings({ c }: { c: Core }) {
  const R = c.R;
  const list: Any[] = R.chars || (R.char && R.char.sp ? [{ ...R.char, id: 'c0', name: '캐릭터 1' }] : []);
  const [open, setOpen] = useState<string | null>(list[0]?.id || null);
  const [busy, setBusy] = useState('');
  const setList = (key: string, fn: (l: Any[]) => void) => { c.before('chars' + key); const l = JSON.parse(JSON.stringify(list)); fn(l); R.chars = l; delete R.char; c.changed(); };
  const up = async (id: string, d: string, i: number, f: File) => {
    const fd = new FormData(); fd.append('file', f);
    setBusy(id + d + i);
    try { const r = await c.api<{ file: string }>('char_upload', fd); setList('sp', (l) => { const x = l.find((y) => y.id === id); if (x) x.sp[d][i] = r.file; }); }
    catch (e) { toast(String((e as Error).message), false); }
    finally { setBusy(''); }
  };
  const add = () => { const n = newChar(list.length + 1); setList('add', (l) => { l.push(n); }); setOpen(n.id); };
  return (
    <section className="re-char">
      <div className="re-char-head"><span className="lbl">CHARACTERS · {list.length}/{CH_MAX} · 혼자 돌아다님</span>
        <button type="button" className="ghost" disabled={list.length >= CH_MAX} onClick={add}><i className="ph ph-plus" />캐릭터 추가</button></div>
      {!list.length && <p className="lbl">캐릭터를 추가하고 그림을 올리면 방 안을 혼자 돌아다녀요.</p>}
      {list.map((ch) => {
        const thumb = ch.sp.f[0] || ch.sp.l[0] || ch.sp.r[0] || ch.sp.b[0];
        const isOpen = open === ch.id;
        const upd = (key: string, fn: (x: Any) => void) => setList(key + ch.id, (l) => { const x = l.find((y) => y.id === ch.id); if (x) fn(x); });
        return (
          <div key={ch.id} className={'re-char-card' + (isOpen ? ' open' : '') + (ch.on === '1' ? '' : ' off')}>
            <div className="re-char-top">
              <button type="button" className="re-char-face" title={isOpen ? '접기' : '펼치기'} onClick={() => setOpen(isOpen ? null : ch.id)}>
                {thumb ? <img src={'assets/uploads/char/' + thumb} alt="" /> : <i className="ph ph-user" />}</button>
              <input className="re-char-name" value={ch.name} maxLength={20} aria-label="캐릭터 이름" onChange={(e) => upd('name', (x) => { x.name = e.target.value; })} />
              <label className="check" title="방에 두기"><input type="checkbox" checked={ch.on === '1'} onChange={(e) => upd('on', (x) => { x.on = e.target.checked ? '1' : '0'; })} /><span className="sr">방에 두기</span></label>
              <button type="button" className="sq ghost" title={isOpen ? '접기' : '펼치기'} onClick={() => setOpen(isOpen ? null : ch.id)}><i className={'ph ph-caret-' + (isOpen ? 'up' : 'down')} /></button>
              <button type="button" className="sq ghost danger" title="캐릭터 빼기" onClick={() => { if (confirm(`'${ch.name}' 을(를) 뺄까요?`)) setList('del', (l) => { l.splice(l.findIndex((y) => y.id === ch.id), 1); }); }}><i className="ph ph-trash" /><span className="sr">빼기</span></button>
            </div>
            {isOpen && <>
              <div className="re-char-grid" role="group" aria-label={ch.name + ' 그림'}>
                <span /><span className="lbl">서기</span><span className="lbl">걷기 1</span><span className="lbl">걷기 2</span>
                {CH_DIRS.map(([d, name]) => (
                  <div key={d} className="re-char-row">
                    <span className="lbl">{name}</span>
                    {[0, 1, 2].map((i) => {
                      const f = ch.sp[d][i];
                      return (
                        <label key={i} className={'re-char-slot' + (f ? ' on' : '')} title={`${name} · ${i ? '걷기 ' + i : '서 있기'} 그림 올리기`}>
                          {busy === ch.id + d + i ? <i className="ph ph-circle-notch adm-spin" /> : f ? <img src={'assets/uploads/char/' + f} alt="" /> : <i className="ph ph-plus" />}
                          <input type="file" accept="image/png,image/gif,image/webp" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) up(ch.id, d, i, x); e.target.value = ''; }} />
                          {f && <button type="button" className="sq ghost re-char-x" title="빼기" onClick={(e) => { e.preventDefault(); upd('sp', (x) => { x.sp[d][i] = ''; }); }}><i className="ph ph-x" /><span className="sr">빼기</span></button>}
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
              <Field label="크기">
                <span className="cluster"><input type="range" min={30} max={300} step={10} value={ch.size} onChange={(e) => upd('size', (x) => { x.size = +e.target.value; })} /><output className="lbl">{ch.size}%</output></span>
              </Field>
              <Field label="걷는 빠르기">
                <span className="cluster"><input type="range" min={20} max={300} step={10} value={ch.speed} onChange={(e) => upd('speed', (x) => { x.speed = +e.target.value; })} /><output className="lbl">{ch.speed}%</output></span>
              </Field>
            </>}
          </div>
        );
      })}
      {list.length > 0 && <p className="lbl">원본 64 칸 기준 PNG · GIF · WEBP (투명 배경). 빠진 칸은 같은 방향 서 있기 → 반대쪽 뒤집기 → 앞 그림으로 채워요. 벽 · 울타리 · 가구 · 서로에게 막히고 물에서는 조금 잠겨요.</p>}
    </section>
  );
}

/** 숫자 칸: 다 쓰고 나서(바꿈·Enter) 반영 */
function NumInput({ value, min, max, label, onCommit }: { value: number; min: number; max: number; label: string; onCommit(v: number): void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return <input type="number" className="re-num" min={min} max={max} aria-label={label} value={v} onChange={(e) => setV(e.target.value)}
    onBlur={() => { if (+v !== value) onCommit(parseInt(v, 10)); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

function ItemSettings({ c, it, m }: { c: Core; it: Any; m: Any }) {
  const O = OR(), R = c.R, links = c.info?.links || [];
  const known = links.some((l) => l.url === (it.link || ''));
  const [custom, setCustom] = useState(!known && !!c.info);
  const set = (key: string, fn: () => void, draw = true) => { c.before(key + c.sel); fn(); if (draw) c.changed(); else c.mark(); };
  // 색 고르기: 끄는 동안 값이 계속 바뀌므로 다시 그리기는 한 장면에 한 번만 (되돌리기는 같은 열쇠라 한 번으로 묶임)
  const tintRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(tintRaf.current), []);
  const setTint = (v: string) => {
    c.before('tint' + c.sel); it.tint = v;
    if (!tintRaf.current) tintRaf.current = requestAnimationFrame(() => { tintRaf.current = 0; c.changed(); });
  };
  const looks = !m.pack || m.pack.vars.length < 2 ? 0 : m.pack.rot ? (m.pack.dirs ? m.pack.vars.length / m.pack.dirs : 0) : m.pack.vars.length;
  const lkKey = m.wall ? 'k' : 'v', D = m.pack && m.pack.rot ? m.pack.dirs : 1;
  return (
    <>
      <Field label="이름 (마우스를 올리면 보임)">
        <input value={it.label || ''} maxLength={30} placeholder={m.name} onChange={(e) => set('label', () => { it.label = e.target.value; }, false)} />
      </Field>
      <Field label="누르면 열 곳 (메뉴)">
        <select value={custom ? '__custom' : (it.link || '')} onChange={(e) => {
          const v = e.target.value;
          if (v === '__custom') { setCustom(true); return; }
          setCustom(false);
          // 이름이 비어 있거나 전에 고른 메뉴 이름 그대로면 → 새 메뉴 이름
          const nm = (l: Link) => l.name || l.label;
          const prev = links.find((l) => l.url === (it.link || '')), now = links.find((l) => l.url === v);
          set('link', () => { if (now && now.url && (!it.label || (prev && it.label === nm(prev)))) it.label = nm(now); it.link = v; });
        }}>
          {links.map((l) => <option key={l.url} value={l.url}>{l.label}</option>)}
          <option value="__custom">직접 입력…</option>
        </select>
      </Field>
      {custom && <input value={it.link || ''} placeholder="./?r=board&b=… 또는 https://" aria-label="열 주소" autoFocus onChange={(e) => set('link', () => { it.link = e.target.value.trim(); }, false)} />}
      <label className="check"><input type="checkbox" checked={O.isMusic(it, m)} onChange={(e) => set('music', () => { it.music = e.target.checked; })} /> 음악과 연결 (누르면 재생·정지)</label>
      {m.wall ? (
        <Field label="벽에서 높이"><input type="range" min={0} max={R.wh || 32} value={it.v || 0} onChange={(e) => set('v', () => { it.v = +e.target.value; })} /></Field>
      ) : (
        <>
          <Field label="층">
            <div className="seg" role="radiogroup" aria-label="층">
              {([[0, '바닥에 깔기'], [1, '바닥에 놓기'], [2, '가구 위']] as [number, string][]).map((o) => (
                <label key={o[0]}><input type="radio" name="re-lv" value={o[0]} checked={O.levelOf(it, m) === o[0]} onChange={() => set('lv', () => { it.lv = o[0]; })} /><span>{o[1]}</span></label>
              ))}
            </div>
          </Field>
          <Field label={m.kind === 'hang' ? '벽에 건 높이' : '미세 높이'}>
            <input type="range" min={0} max={m.kind === 'hang' ? 40 : 16} value={it.lift || 0} onChange={(e) => set('lift', () => { it.lift = +e.target.value; })} />
          </Field>
        </>
      )}
      <Field label="겹침 순서 (뒤로 / 앞으로) — 보통은 자동">
        <span className="cluster">
          <input type="range" min={-5} max={5} value={it.layer || 0} onChange={(e) => set('layer', () => { it.layer = +e.target.value; if (!it.layer) delete it.layer; })} />
          <output className="lbl">{it.layer ? (it.layer > 0 ? '+' : '') + it.layer : '자동'}</output>
          {!!it.layer && <button type="button" className="ghost sm" title="자동 순서로" onClick={() => set('layer', () => { delete it.layer; })}><i className="ph ph-arrow-counter-clockwise" />자동</button>}
        </span>
      </Field>
      {looks > 1 && (
        <Field label="모양">
          <div className="cluster">
            {Array.from({ length: looks }, (_, i) => (
              <button key={i} type="button" className={'sq ' + (Math.floor((it[lkKey] || 0) / D) === i ? 'pt' : 'ghost')} title={'모양 ' + (i + 1)}
                onClick={() => set('look', () => { it[lkKey] = i * D + ((it[lkKey] || 0) % D); if (!it[lkKey]) delete it[lkKey]; })}><span>{i + 1}</span></button>
            ))}
          </div>
        </Field>
      )}
      {m.tint && (
        <Field label="색 바꾸기">
          <span className="cluster">
            <input type="color" value={(it.tint || '#E0866A').slice(0, 7)} onChange={(e) => setTint(e.target.value.toUpperCase())} />
            <button type="button" className="ghost" onClick={() => set('tint0', () => { delete it.tint; })}>기본 색</button>
          </span>
        </Field>
      )}
      <div className="cluster re-pf">
        <button type="button" className="ghost" onClick={() => c.dup()}><i className="ph ph-copy" />복제</button>
        <button type="button" className="ghost danger" onClick={() => c.remove()}><i className="ph ph-trash" />삭제</button>
      </div>
    </>
  );
}

let openCat: string | null = null, lastQuery = '';
function AddList({ c }: { c: Core }) {
  const [q, setQ] = useState(lastQuery);
  const [cat, setCat] = useState<string | null>(openCat);
  if (!c.info) return <p className="lbl">LOADING<span className="blink">_</span></p>;
  const st = OR().STAIRS || {};
  const all: Any[] = (c.info.packs.items || []).concat(Object.keys(st).map((k) => ({ id: 's:' + k, name: st[k], cat: 'stair', builtin: true })));
  const cats: Any[] = (((window as Any).ROOM_CATS || []) as Any[]).concat(c.info.packs.cats || []).filter((x: Any) => all.some((e) => e.cat === x.id));
  const cur = cat && cats.some((x) => x.id === cat) ? cat : cats[0]?.id ?? null;
  const qq = q.trim().toLowerCase();
  const list = all.filter((e) => (qq ? e.name.toLowerCase().indexOf(qq) >= 0 : e.cat === cur)).slice(0, 160);
  return (
    <>
      <input type="search" placeholder="가구 찾기 (이름)" aria-label="가구 찾기" value={q} onChange={(e) => { setQ(e.target.value); lastQuery = e.target.value; }} />
      <div className="re-cats" role="tablist">
        {cats.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={!qq && cur === x.id} className={!qq && cur === x.id ? 'on' : ''}
            onClick={() => { setCat(x.id); openCat = x.id; setQ(''); lastQuery = ''; }}><i className={'ph ph-' + (x.icon || 'package')} /><span>{x.name}</span></button>
        ))}
      </div>
      <div className="re-items">
        {list.map((e) => (
          <button key={e.id} type="button" className="re-item no-fill" title={e.name} onClick={() => c.addItem(e.id)}>
            <span className="re-img"><Thumb e={e} /></span><span className="re-n">{e.name}</span>
          </button>
        ))}
        {!list.length && <p className="sub small">없어요.</p>}
      </div>
    </>
  );
}

/** 팩 가구 그림 (첫 모양) */
function Thumb({ e }: { e: Any }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    let live = true;
    if (e.builtin) {   // 코드로 그리는 가구(계단): 작은 방에 하나만 그린 그림
      const t = OR().thumb(e.id, [], null, 'natural');
      if (t) { cv.width = t.width; cv.height = t.height; cv.getContext('2d')!.drawImage(t, 0, 0); }
      return;
    }
    const look: string[] = e.vars[0].f[0];
    Promise.all(look.map(OR().loadImg)).then((ims: Any[]) => {
      if (!live) return;
      let w = 0, hh = 0;
      const parts = look.map((s, i) => {
        const im = ims[i]; if (!im) return null;
        const mm = /#(\d+)@(\d+)$/.exec(s), sw = mm ? +mm[2] : im.width, sh = mm ? Math.min(+mm[2], im.height) : im.height, cols = Math.max(1, Math.floor(im.width / sw));
        w = Math.max(w, sw); hh = Math.max(hh, sh);
        return { im, sx: mm ? (+mm[1] % cols) * sw : 0, sy: mm ? Math.floor(+mm[1] / cols) * sw : 0, sw, sh };
      }).filter(Boolean) as Any[];
      cv.width = w || 1; cv.height = hh || 1;
      const g = cv.getContext('2d')!;
      parts.forEach((p) => g.drawImage(p.im, p.sx, p.sy, p.sw, p.sh, 0, 0, p.sw, p.sh));
    });
    return () => { live = false; };
  }, [e]);
  return <canvas ref={ref} width={1} height={1} className="re-thumb" />;
}
