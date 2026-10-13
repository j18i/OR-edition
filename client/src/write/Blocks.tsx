import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import * as Toolbar from '@radix-ui/react-toolbar';

/*
 * 블록 에디터 (글쓰기 · 수정). 글 · 이미지 · 단(가로 2~3칸)을 블록으로 쌓음
 * - 저장 형식은 그대로 표기 글자 (core/content.php render_body): 글 블록 = 그 줄들, 이미지 블록 = [img:n w=60 a=left] 한 줄, 묶음 = [imgs:1,2],
 *   단 = [cols=1:2] … [col] … [/cols] (칸마다 글 · 이미지)
 *   → 예전 글도 그대로 열리고, 서버 · 다른 화면은 바뀌지 않음
 * - 손잡이를 끌어 옮기기 (노션처럼): 다른 블록의 위 · 아래 = 순서, 왼쪽 · 오른쪽 끝 = 단 (2~3칸). 단 사이 경계를 끌면 폭 (퍼센트로 저장)
 * - 이미지 하나만 든 칸은 옆 칸 높이에 맞춰 꽉 채움 (cover)
 * - 이미지: 모서리를 끌어 가로(10~100%, 단 안에서는 그 칸 기준) · 세로(r = 가로의 %, 그림은 틀을 채움), 도구 막대(Radix Toolbar)로 정렬 · 글 감싸기 · 크기 · 비율 · 빼기
 * - 글 블록: 다른 곳을 누르면 결과 모양(굵게 · 글꼴 · 이모티콘 · 목록 …)으로 보이고, 누르면 표기 글자로 고침 (꾸미기 도구는 마지막으로 누른 글 블록에)
 */

export type Img = { key: string; src: string; n: number };
/** 결과 모양에 쓰는 것: 글꼴 id → 글꼴 이름, 이모티콘 id → 그림 · 크기 */
export type Look = { fonts: Record<string, string>; emo: Record<string, { src: string; size: string }>; on: boolean };
type Align = 'center' | 'left' | 'right' | 'wl' | 'wr';
type Leaf =
  | { id: string; kind: 'text'; init: string }
  | { id: string; kind: 'img'; key: string; w: number | null; a: Align; r: number | null }
  | { id: string; kind: 'gal'; keys: string[] };
type Cols = { id: string; kind: 'cols'; ratio: number[]; cells: Block[][]; h?: number | null };
type Block = Leaf | Cols;
export interface EdHandle {
  text(): string;                                // 저장할 본문
  area(): HTMLTextAreaElement | null;            // 꾸미기 도구가 다룰 글 블록
  insert(keys: string[]): void;                  // 커서 자리에 이미지 블록
  cols(ratio: number[]): void;                   // 커서 자리에 단 나누기 (고른 글은 첫 칸으로)
}

let seq = 0;
const nid = () => 'b' + (++seq);
const ALIGNS: [Align, string, string][] = [['left', 'align-left', '왼쪽'], ['center', 'align-center-horizontal', '가운데'], ['right', 'align-right', '오른쪽'],
  ['wl', 'text-align-left', '글 감싸기 (이미지 왼쪽)'], ['wr', 'text-align-right', '글 감싸기 (이미지 오른쪽)']];
const RATIOS: [string, string][] = [['1:1', '반반'], ['1:2', '왼쪽 좁게'], ['2:1', '오른쪽 좁게'], ['1:1:1', '3단'], ['1:2:1', '3단 가운데 넓게']];
const COLS_RE = /^\[cols(?:=(\d{1,3}(?::\d{1,3}){0,2}))?(?:\s+h=(\d{2,4}))?\]$/;
const ratioOf = (s?: string) => (s && /:/.test(s) ? s.split(':').map((x) => Math.max(1, Math.min(100, +x))) : Array(Math.max(2, Math.min(3, +(s || 2)))).fill(1));

/** 본문 표기 → 블록. n 번 이미지 = 처음 이미지 목록(keyOf)의 n 번째. cols = 단 나누기를 받을지 (단 안에서는 다시 나누지 않음) */
function parse(text: string, keyOf: (n: number) => string | null, cols = true): Block[] {
  const out: Block[] = [];
  let buf: string[] = [], inHtml = false, colBuf: string[] | null = null, ratio: number[] = [], colH: number | null = null;
  const flush = () => { out.push({ id: nid(), kind: 'text', init: buf.join('\n') }); buf = []; };
  const endCols = () => {
    const cells = colBuf!.join('\n').split(/^\s*\[col\]\s*$/m).map((c) => c.replace(/^\n|\n$/g, ''));
    while (cells.length < ratio.length) cells.push('');
    out.push({ id: nid(), kind: 'cols', ratio, h: colH, cells: cells.slice(0, ratio.length).map((c) => parse(c, keyOf, false)) });
    colBuf = null;
  };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const t = line.trim();
    if (colBuf) { if (t === '[/cols]') endCols(); else colBuf.push(line); continue; }
    if (t === '[html]') inHtml = true;
    if (t === '[/html]') inHtml = false;
    let m: RegExpMatchArray | null;
    if (!inHtml && cols && (m = t.match(COLS_RE))) { flush(); ratio = ratioOf(m[1]); colH = m[2] ? Math.max(60, Math.min(2000, +m[2])) : null; colBuf = []; continue; }
    if (!inHtml && (m = t.match(/^\[img:(\d{1,2})((?:\s+[war]=[a-z0-9]{1,6}){0,3})\]$/)) && keyOf(+m[1])) {
      flush();
      const w = m[2].match(/\bw=(\d{1,3})\b/), a = m[2].match(/\ba=(center|left|right|wl|wr)\b/), r = m[2].match(/\br=(\d{2,3})\b/);
      out.push({ id: nid(), kind: 'img', key: keyOf(+m[1])!, w: w ? Math.max(10, Math.min(100, +w[1])) : null, a: (a ? a[1] : 'center') as Align, r: r ? Math.max(10, Math.min(400, +r[1])) : null });
      continue;
    }
    if (!inHtml && (m = t.match(/^\[imgs:([\d,\s]{1,80})\]$/))) {
      const keys = m[1].split(/[,\s]+/).filter(Boolean).map((n) => keyOf(+n)).filter((k): k is string => !!k);
      if (keys.length) { flush(); out.push({ id: nid(), kind: 'gal', keys }); continue; }
    }
    buf.push(line);
  }
  if (colBuf) endCols();
  flush();
  return out;
}

/* ---------- 결과 모양 (서버 render_body 와 같은 규칙, 글 블록만) ---------- */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function inline(src: string, look: Look) {
  let s = esc(src);
  s = s.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>').replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '<s>$1</s>').replace(/==(?=\S)(.+?)(?<=\S)==/g, '<mark class="b-hl">$1</mark>');   // 마크다운 **굵게** ~~취소선~~
  s = s.replace(/(^|[^="\w])(https:\/\/[^\s<]{3,300})/g, '$1<a>$2</a>');
  s = s.replace(/\[emo:([a-f0-9]{12})\]/g, (_, id) => { const e = look.emo[id]; return e ? `<img class="b-emo b-emo-${e.size}" src="${esc(e.src)}" alt="">` : '<span class="be-bad">[이모티콘 없음]</span>'; });
  const pairs: [string, string][] = [['b', 'strong'], ['i', 'em'], ['u', 'u'], ['s', 's'], ['hl', 'mark class="b-hl"'], ['u2', 'span class="b-u2"'], ['pa', 'span class="b-pa"'], ['sq', 'span class="b-sq"']];
  for (let k = 0; k < 8; k++) {
    const before = s;
    for (const [t, el] of pairs) s = s.replace(new RegExp(`\\[${t}\\]((?:(?!\\[${t}\\])[\\s\\S])*?)\\[/${t}\\]`, 'g'), `<${el}>$1</${el.split(' ')[0]}>`);
    s = s.replace(/\[font=([a-z0-9_:-]{1,40})\]((?:(?!\[font=)[\s\S])*?)\[\/font\]/g, (_, id, x) => {
      const f = look.fonts[id];
      return f ? `<span style="font-family:&quot;${esc(f)}&quot;,var(--f-sans)">${x}</span>` : x;
    });
    if (s === before) break;
  }
  return s;
}
function render(src: string, look: Look) {
  let out = '', list = '', quote = false, para = false, html: string[] | null = null;
  const close = () => { if (list) { out += `</${list}>`; list = ''; } if (quote) { out += '</blockquote>'; quote = false; } };
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (html) { if (t === '[/html]') { out += `<div class="be-htmlpv"><span class="lbl">HTML</span><pre>${esc(html.join('\n'))}</pre></div>`; html = null; } else html.push(line); continue; }
    if (t === '[html]') { close(); html = []; para = false; continue; }
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^\[fold(?:=(.{0,80}))?\]$/))) { close(); para = false; out += `<details class="b-fold" open><summary>${m[1] ? inline(m[1], look) : '펼치기'}</summary><div class="b-fold-in">`; continue; }
    if (t === '[/fold]') { close(); para = false; out += '</div></details>'; continue; }
    const li = t.match(/^[-*•]\s+(.*)$/) ? ['ul', t.replace(/^[-*•]\s+/, '')] : t.match(/^\d{1,3}[.)]\s+(.*)$/) ? ['ol', t.replace(/^\d{1,3}[.)]\s+/, '')] : null;
    if (li) {
      if (quote) { out += '</blockquote>'; quote = false; }
      if (list !== li[0]) { if (list) out += `</${list}>`; out += `<${li[0]} class="b-list">`; list = li[0]; }
      out += `<li>${inline(li[1], look)}</li>`; para = false; continue;
    }
    if ((m = t.match(/^>\s?(.*)$/))) {
      if (list) { out += `</${list}>`; list = ''; }
      if (!quote) { out += '<blockquote class="b-quote">'; quote = true; para = false; }
      out += (para ? '<br>' : '') + inline(m[1] || '', look); para = true; continue;
    }
    if ((m = t.match(/^(#{1,3})\s+(.*)$/))) { close(); para = false; const n = m[1].length; out += `<h${n + 1} class="b-h b-h${n}">${inline(m[2], look)}</h${n + 1}>`; continue; }
    if (/^(-{3,}|\*{3,})$/.test(t)) { close(); para = false; out += '<hr class="b-hr">'; continue; }
    close();
    if (t === '') { if (para) out += '<br>'; continue; }
    out += (para ? '<br>' : '') + inline(line, look); para = true;
  }
  if (html) out += `<div class="be-htmlpv"><span class="lbl">HTML</span><pre>${esc((html as string[]).join('\n'))}</pre></div>`;
  close();
  const open = (out.match(/<details/g) || []).length - (out.match(/<\/details>/g) || []).length;
  for (let i = 0; i < open; i++) out += '</div></details>';
  return out;
}

/* ---------- 블록 목록 다루기 (단 안까지) ---------- */
const deep = (bs: Block[], f: (b: Block) => Block): Block[] => bs.map((b) => { const x = f(b); return x.kind === 'cols' ? { ...x, cells: x.cells.map((c) => deep(c, f)) } : x; });
const has = (bs: Block[], id: string): boolean => bs.some((b) => b.id === id || (b.kind === 'cols' && b.cells.some((c) => has(c, id))));

/** 비율 → 퍼센트 (합 100). 경계를 끌면 이 값으로 저장 ([cols=40:60]) */
const pct = (r: number[]) => {
  const s = r.reduce((a, b) => a + b, 0) || 1;
  const out = r.map((x) => Math.max(1, Math.round(x / s * 100)));
  out[out.length - 1] += 100 - out.reduce((a, b) => a + b, 0);
  return out;
};
const even = (n: number) => pct(Array(n).fill(1));
const MAXC = 3;   // 단은 3칸까지
type Where = 'before' | 'after' | 'left' | 'right';
type Drop = { id: string; where: Where; box: { x: number; y: number; w: number; h: number } };

export default function BlockEditor({ init, imgs, initKeyOf, allowImages, onFiles, onKeys, handle, look }: {
  init: string; imgs: Img[]; initKeyOf: (n: number) => string | null; allowImages: boolean;
  onFiles(files: File[]): void; onKeys(e: React.KeyboardEvent): void; handle: Ref<EdHandle>; look: Look;
}) {
  const [blocks, setBlocks] = useState<Block[]>(() => parse(init, initKeyOf));
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; label: string; x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const areas = useRef(new Map<string, HTMLTextAreaElement>());
  const cur = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const byKey = new Map(imgs.map((i) => [i.key, i]));

  const firstText = (bs: Block[]): string | null => { for (const b of bs) { if (b.kind === 'text') return b.id; if (b.kind === 'cols') { for (const c of b.cells) { const x = firstText(c); if (x) return x; } } } return null; };
  const area = () => areas.current.get(cur.current || '') || areas.current.get(firstText(blocks) || '') || null;
  const val = (b: Extract<Block, { kind: 'text' }>) => areas.current.get(b.id)?.value ?? b.init;
  /** 글 칸의 지금 글을 블록에 적어 둠 (옮기면 칸이 새로 그려지므로) */
  const syncText = (bs: Block[]): Block[] => bs.map((b) => (b.kind === 'text' ? { ...b, init: val(b) } : b.kind === 'cols' ? { ...b, cells: b.cells.map(syncText) } : b));

  const ser = (bs: Block[]): string => bs.map((b) => {
    if (b.kind === 'text') return val(b);
    if (b.kind === 'img') {
      const im = byKey.get(b.key); if (!im) return null;
      return `[img:${im.n}${b.w ? ` w=${b.w}` : ''}${b.a !== 'center' ? ` a=${b.a}` : ''}${b.r ? ` r=${b.r}` : ''}]`;
    }
    if (b.kind === 'cols') return `[cols=${b.ratio.join(':')}${b.h ? ` h=${b.h}` : ''}]\n` + b.cells.map((c) => ser(c)).join('\n[col]\n') + '\n[/cols]';
    const ns = b.keys.map((k) => byKey.get(k)?.n).filter(Boolean);
    return ns.length ? `[imgs:${ns.join(',')}]` : null;
  }).filter((x): x is string => x !== null && x !== '').join('\n');

  /** 커서가 있는 글 블록을 커서 자리에서 둘로 나누고 그 사이에 add. 커서가 없으면 맨 끝에 */
  const splitAt = (bs: Block[], add: (sel: string) => Block[], top = true): Block[] | null => {
    const id = cur.current;
    const at = id ? bs.findIndex((b) => b.id === id) : -1;
    if (at >= 0) {
      const b = bs[at];
      if (b.kind === 'text') {
        const el = areas.current.get(b.id), v = el?.value ?? b.init, p = el ? el.selectionStart : v.length, q = el ? el.selectionEnd : v.length;
        const before = v.slice(0, p).replace(/\n$/, ''), after = v.slice(q).replace(/^\n/, '');
        const next: Block = { id: nid(), kind: 'text', init: after };
        cur.current = next.id;
        return [...bs.slice(0, at), { id: nid(), kind: 'text', init: before }, ...add(v.slice(p, q)), next, ...bs.slice(at + 1)];
      }
      const next: Block = { id: nid(), kind: 'text', init: '' };
      cur.current = next.id;
      return [...bs.slice(0, at + 1), ...add(''), next, ...bs.slice(at + 1)];
    }
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (b.kind === 'cols' && id && b.cells.some((c) => has(c, id))) {
        return [...bs.slice(0, i), { ...b, cells: b.cells.map((c) => (has(c, id) ? splitAt(c, add, false) || c : c)) }, ...bs.slice(i + 1)];
      }
    }
    if (!top) return null;
    const next: Block = { id: nid(), kind: 'text', init: '' };
    cur.current = next.id;
    return [...bs, ...add(''), next];
  };

  useImperativeHandle(handle, () => ({
    area,
    text() { return ser(blocks).replace(/\n{3,}$/, '\n'); },
    insert(keys) {
      if (!keys.length) return;
      setBlocks((bs) => splitAt(bs, () => keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center', r: null } as Block)))!);
    },
    cols(ratio) {
      setBlocks((bs) => {
        const id = cur.current;
        const inCols = id ? bs.find((b) => b.kind === 'cols' && b.cells.some((c) => has(c, id))) : null;
        if (inCols && inCols.kind === 'cols') return bs.map((b) => (b === inCols ? reshape(inCols, ratio) : b));
        return splitAt(bs, (s) => [{ id: nid(), kind: 'cols', ratio, cells: ratio.map((_, i) => [{ id: nid(), kind: 'text', init: i === 0 ? s : '' } as Block]) }])!;
      });
    },
  }));

  /** 칸 수 바꾸기: 줄어들면 남는 칸의 내용은 마지막 칸 뒤로 */
  const reshape = (b: Cols, ratio: number[]): Cols => {
    const cells = b.cells.map((c) => c.map((x) => (x.kind === 'text' ? { ...x, init: val(x) } : x)));
    while (cells.length < ratio.length) cells.push([{ id: nid(), kind: 'text', init: '' }]);
    while (cells.length > ratio.length) { const extra = cells.pop()!; cells[cells.length - 1] = [...cells[cells.length - 1], ...extra]; }
    return { ...b, ratio, cells };
  };

  const patch = (id: string, p: Partial<Block>) => setBlocks((bs) => deep(bs, (b) => (b.id === id ? ({ ...b, ...p } as Block) : b)));
  /** 블록 빼기 (빠진 자리에서 글 블록 둘이 맞닿으면 하나로). 단의 칸이 비면 그 칸을 없애고, 한 칸만 남으면 단을 풂 */
  const removeIn = (bs: Block[], id: string): Block[] => {
    const i = bs.findIndex((b) => b.id === id);
    if (i < 0) {
      return bs.flatMap((b) => {
        if (b.kind !== 'cols' || !has(b.cells.flat(), id)) return [b];
        const cells: Block[][] = [], ratio: number[] = [];
        b.cells.forEach((c, k) => { const c2 = c.some((x) => x.id === id) ? c.filter((x) => x.id !== id) : c; if (c2.length) { cells.push(c2); ratio.push(b.ratio[k] || 1); } });
        if (cells.length >= 2) return [{ ...b, cells, ratio: cells.length === b.cells.length ? b.ratio : pct(ratio) }];
        return cells.length ? syncText(cells[0]) : [];
      });
    }
    const out = bs.filter((b) => b.id !== id);
    const a = out[i - 1], c = out[i];
    if (a && c && a.kind === 'text' && c.kind === 'text') {
      const v = [val(a), val(c)].filter((x) => x !== '').join('\n');
      return [...out.slice(0, i - 1), { id: nid(), kind: 'text', init: v }, ...out.slice(i + 1)];
    }
    return out.length ? out : [{ id: nid(), kind: 'text', init: '' }];
  };
  const remove = (id: string) => setBlocks((bs) => { const r = removeIn(bs, id); return r.length ? r : [{ id: nid(), kind: 'text', init: '' }]; });
  /** 단 풀기: 칸의 내용을 차례로 위아래로 */
  const unwrap = (b: Cols) => setBlocks((bs) => {
    const i = bs.findIndex((x) => x.id === b.id);
    const flat = b.cells.flat().map((x) => (x.kind === 'text' ? { ...x, id: nid(), init: val(x) } : x));
    return [...bs.slice(0, i), ...flat, ...bs.slice(i + 1)];
  });

  /* ---------- 끌어 옮기기 (노션처럼): 위 · 아래에 놓으면 순서, 다른 블록의 왼쪽 · 오른쪽 끝에 놓으면 단 ---------- */
  /** dragId 블록을 떼어 d 자리에 놓은 새 목록 */
  const moveBlock = (bs0: Block[], dragId: string, d: { id: string; where: Where }): Block[] => {
    if (dragId === d.id) return bs0;
    const bs = syncText(bs0);
    let moving: Block | null = null;
    const top: Block[] = [];
    for (const b of bs) {
      if (b.id === dragId) { moving = b; continue; }
      if (b.kind === 'cols') {
        const cells: Block[][] = [], ratio: number[] = [];
        b.cells.forEach((c, k) => {
          const c2 = c.filter((x) => { if (x.id === dragId) { moving = x; return false; } return true; });
          if (c2.length) { cells.push(c2); ratio.push(b.ratio[k] || 1); }
        });
        if (cells.length === b.cells.length) top.push({ ...b, cells });
        else if (cells.length >= 2) top.push({ ...b, cells, ratio: pct(ratio) });
        else if (cells.length === 1) top.push(...cells[0]);   // 한 칸만 남으면 단을 풂
        continue;
      }
      top.push(b);
    }
    if (!moving) return bs0;
    const m: Block = moving;
    const ti = top.findIndex((b) => b.id === d.id);
    if (ti >= 0) {
      const t = top[ti];
      if ((d.where === 'left' || d.where === 'right') && t.kind !== 'cols' && m.kind !== 'cols') {
        const cols: Cols = { id: nid(), kind: 'cols', ratio: [50, 50], cells: d.where === 'left' ? [[m], [t]] : [[t], [m]] };
        return [...top.slice(0, ti), cols, ...top.slice(ti + 1)];
      }
      const at = d.where === 'before' || d.where === 'left' ? ti : ti + 1;
      return [...top.slice(0, at), m, ...top.slice(at)];
    }
    for (let i = 0; i < top.length; i++) {
      const c = top[i];
      if (c.kind !== 'cols') continue;
      const ci = c.cells.findIndex((cell) => cell.some((x) => x.id === d.id));
      if (ci < 0) continue;
      if (m.kind === 'cols') { const at = d.where === 'before' ? i : i + 1; return [...top.slice(0, at), m, ...top.slice(at)]; }
      if ((d.where === 'left' || d.where === 'right') && c.cells.length < MAXC) {
        const at = d.where === 'left' ? ci : ci + 1;
        const cells = [...c.cells.slice(0, at), [m], ...c.cells.slice(at)];
        return [...top.slice(0, i), { ...c, cells, ratio: even(cells.length) }, ...top.slice(i + 1)];
      }
      const cell = c.cells[ci], xi = cell.findIndex((x) => x.id === d.id);
      const at = d.where === 'before' || d.where === 'left' ? xi : xi + 1;
      const cells = c.cells.map((cc, k) => (k === ci ? [...cc.slice(0, at), m, ...cc.slice(at)] : cc));
      return [...top.slice(0, i), { ...c, cells }, ...top.slice(i + 1)];
    }
    return [...top, m];
  };

  /** 손가락 · 마우스 자리 → 놓을 자리 (가장 안쪽 블록 기준) */
  const hit = (x: number, y: number, dragged: Block): Drop | null => {
    const root = list.current;
    if (!root) return null;
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-bid]')).filter((r) => r.dataset.bid !== dragged.id && !r.closest(`[data-bid="${dragged.id}"]`));
    let best: HTMLElement | null = null, size = Infinity;
    for (const r of rows) {
      const q = r.getBoundingClientRect();
      if (x >= q.left && x <= q.right && y >= q.top && y <= q.bottom && q.width * q.height < size) { best = r; size = q.width * q.height; }
    }
    if (!best) {
      // 블록 사이 빈 곳 · 목록 위아래: 가장 가까운 맨 바깥 블록의 위 · 아래
      let dist = Infinity;
      for (const r of rows) {
        if (r.dataset.top !== '1') continue;
        const q = r.getBoundingClientRect(), dd = y < q.top ? q.top - y : y > q.bottom ? y - q.bottom : 0;
        if (dd < dist) { dist = dd; best = r; }
      }
      if (!best) return null;
    }
    if (dragged.kind === 'cols' && best.dataset.top !== '1') best = best.closest<HTMLElement>('[data-top="1"]') || best;   // 단은 단 안으로 못 들어감
    const q = best.getBoundingClientRect(), id = best.dataset.bid!;
    const inCell = best.dataset.top !== '1', isCols = best.dataset.kind === 'cols';
    let where: Where = y < q.top + q.height / 2 ? 'before' : 'after';
    if (dragged.kind !== 'cols' && !isCols && !(inCell && Number(best.dataset.ncols) >= MAXC)) {
      const edge = Math.max(24, Math.min(90, q.width * 0.2));
      if (x < q.left + edge) where = 'left'; else if (x > q.right - edge) where = 'right';
    }
    // 표시선: 위 · 아래 = 가로선, 왼쪽 · 오른쪽 = 세로선 (단 안이면 그 칸 가장자리)
    const zone = (where === 'left' || where === 'right') && inCell ? (best.closest('.be-cell') as HTMLElement).getBoundingClientRect() : q;
    const box = where === 'before' ? { x: q.left, y: q.top - 2, w: q.width, h: 3 } : where === 'after' ? { x: q.left, y: q.bottom - 1, w: q.width, h: 3 }
      : { x: where === 'left' ? zone.left - 2 : zone.right - 1, y: zone.top, w: 3, h: zone.height };
    return { id, where, box };
  };

  const labelOf = (b: Block) => (b.kind === 'text' ? (val(b).trim().split('\n')[0] || '빈 글').slice(0, 30) : b.kind === 'img' ? '이미지' : b.kind === 'gal' ? '이미지 묶음' : `${b.ratio.length}단`);
  const startDrag = (b: Block) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const grip = e.currentTarget;
    try { grip.setPointerCapture(e.pointerId); } catch { /* 이미 놓은 포인터 */ }
    let last: Drop | null = null, moved = false;
    const x0 = e.clientX, y0 = e.clientY;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
      if (!moved) { moved = true; setDrag({ id: b.id, label: labelOf(b), x: ev.clientX, y: ev.clientY }); }
      setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY } : d));
      last = hit(ev.clientX, ev.clientY, b);
      setDrop(last);
      // 창 위 · 아래 끝에 가면 그쪽으로 굴림
      const sc = list.current?.closest('.as-scroll, .as-body') as HTMLElement | null;
      if (sc) { const r = sc.getBoundingClientRect(); if (ev.clientY < r.top + 40) sc.scrollTop -= 12; else if (ev.clientY > r.bottom - 40) sc.scrollTop += 12; }
    };
    const end = (ok: boolean) => () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', onUp);
      grip.removeEventListener('pointercancel', onCancel);
      setDrag(null); setDrop(null);
      if (ok && moved && last) { const t = last; setBlocks((bs) => moveBlock(bs, b.id, t)); }
    };
    const onUp = end(true), onCancel = end(false);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', onUp);
    grip.addEventListener('pointercancel', onCancel);
  };
  /** 키보드: 손잡이에서 ↑ ↓ 로 같은 줄(맨 바깥 또는 같은 칸) 안에서 한 칸씩 */
  const keyMove = (b: Block) => (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const sib = (bs: Block[]): Block[] | null => { if (bs.some((x) => x.id === b.id)) return bs; for (const x of bs) if (x.kind === 'cols') for (const c of x.cells) { const s = sib(c); if (s) return s; } return null; };
    const s = sib(blocks); if (!s) return;
    const i = s.findIndex((x) => x.id === b.id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= s.length) return;
    setBlocks((bs) => moveBlock(bs, b.id, { id: s[j].id, where: e.key === 'ArrowUp' ? 'before' : 'after' }));
    const g = e.currentTarget as HTMLElement;
    window.setTimeout(() => list.current?.querySelector<HTMLElement>(`[data-bid="${b.id}"] > .be-grip`)?.focus() || g.focus(), 0);
  };

  /** 단 아래 가장자리 끌기: 단의 최소 높이 (10px 단위, 글이 더 길면 늘어남). 두 번 누르면 자동 높이 */
  const hDrag = (c: Cols) => (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, grid = el.parentElement?.querySelector('.be-cgrid') as HTMLElement | null;
    if (!grid) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* 이미 놓은 포인터 */ }
    const h0 = grid.getBoundingClientRect().height, y0 = e.clientY;
    const move = (ev: PointerEvent) => {
      const h = Math.max(60, Math.min(2000, Math.round((h0 + ev.clientY - y0) / 10) * 10));
      setBlocks((bs) => bs.map((x) => (x.id === c.id && x.kind === 'cols' ? { ...x, h } : x)));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const setColH = (c: Cols, h: number | null) => setBlocks((bs) => bs.map((x) => (x.id === c.id && x.kind === 'cols' ? { ...x, h } : x)));

  /** 단 사이 경계 끌기: 이웃한 두 칸의 폭을 5% 단위로 (각 10% 이상) */
  const divDrag = (c: Cols, i: number) => (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, grid = el.closest('.be-cgrid') as HTMLElement | null;
    if (!grid) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* 이미 놓은 포인터 */ }
    const g = grid.getBoundingClientRect(), base = pct(c.ratio);
    const before = base.slice(0, i).reduce((a, b) => a + b, 0), pair = base[i] + base[i + 1];
    const move = (ev: PointerEvent) => {
      const f = (ev.clientX - g.left) / g.width * 100;
      const left = Math.max(10, Math.min(pair - 10, Math.round((f - before) / 5) * 5));
      const r = base.slice(); r[i] = left; r[i + 1] = pair - left;
      setBlocks((bs) => bs.map((x) => (x.id === c.id && x.kind === 'cols' ? { ...x, ratio: r } : x)));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  // 바깥을 누르면 이미지 선택 풀기
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.be-img, .be-tools')) setSel(null); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, []);

  const leaf = (b: Block) => b.kind === 'text' ? (
    <TextBlock key={b.id} init={b.init} look={look} onRef={(el) => { if (el) areas.current.set(b.id, el); else areas.current.delete(b.id); }}
      onFocus={() => { cur.current = b.id; setSel(null); }} onKeys={onKeys}
      onFiles={allowImages ? (f) => { cur.current = b.id; onFiles(f); } : undefined} />
  ) : b.kind === 'img' ? (
    <ImgBlock key={b.id} b={b} im={byKey.get(b.key)} on={sel === b.id} onSel={() => { setSel(b.id); cur.current = b.id; }}
      onChange={(p) => patch(b.id, p)} onRemove={() => remove(b.id)} />
  ) : b.kind === 'gal' ? (
    <div key={b.id} className="be-gal" data-n={Math.min(5, b.keys.length)}>
      {b.keys.map((k) => { const im = byKey.get(k); return im ? <img key={k} src={im.src} alt="" /> : <span key={k} className="be-miss">빠진 이미지</span>; })}
      <button type="button" className="sq ghost be-x" title="묶음 빼기" onClick={() => remove(b.id)}><i className="ph ph-x" /><span className="sr">묶음 빼기</span></button>
      <button type="button" className="ghost be-split" title="한 장씩 나누기 (크기 · 정렬을 따로)" onClick={() => setBlocks((bs) => {
        const each = (lst: Block[]): Block[] => lst.flatMap((x) => (x.id === b.id ? b.keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center', r: null } as Block))
          : x.kind === 'cols' ? [{ ...x, cells: x.cells.map(each) }] : [x]));
        return each(syncText(bs));
      })}><i className="ph ph-squares-four" />나누기</button>
    </div>
  ) : null;
  const row = (b: Block, top: boolean, ncols = 0, body: React.ReactNode = leaf(b)) => (
    <Row key={b.id} b={b} top={top} ncols={ncols} dragging={drag?.id === b.id} onGrip={startDrag(b)} onKey={keyMove(b)}>{body}</Row>
  );

  return (
    <div className={'be' + (look.on ? ' be-look' : '') + (drag ? ' be-moving' : '')} ref={list}
      onDragOver={(e) => { if (allowImages && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (!allowImages || !e.dataTransfer.files.length) return; e.preventDefault(); onFiles(Array.from(e.dataTransfer.files)); }}>
      <div className="be-list">
        {blocks.map((b) => (b.kind === 'cols' ? row(b, true, 0, (
          <div className="be-cols">
            <div className="be-cbar">
              <span className="lbl"><i className="ph ph-columns" /> {b.ratio.length}단 · {pct(b.ratio).join(' : ')}{b.h ? ` · 높이 ${b.h}` : ''}</span>
              <span className="be-cr">
                {RATIOS.map(([r, t]) => (
                  <button key={r} type="button" className={'ghost be-rb' + (pct(b.ratio).join(':') === pct(r.split(':').map(Number)).join(':') ? ' on' : '')} title={t}
                    onClick={() => setBlocks((bs) => bs.map((x) => (x.id === b.id && x.kind === 'cols' ? reshape(x, r.split(':').map(Number)) : x)))}>
                    {r.split(':').map((n, i) => <i key={i} style={{ flex: +n }} />)}
                  </button>
                ))}
              </span>
              <span className="grow" />
              {b.h ? <button type="button" className="ghost be-cb" title="높이를 내용에 맞춤" onClick={() => setColH(b, null)}><i className="ph ph-arrows-vertical" /><span>높이 자동</span></button> : null}
              <button type="button" className="ghost be-cb" title="단 풀기 (내용은 위아래로)" onClick={() => unwrap(b)}><i className="ph ph-rows" /><span>풀기</span></button>
              <button type="button" className="sq ghost danger be-cb" title="단 지우기 (안의 내용도)" onClick={() => { if (confirm('이 단을 안의 내용과 함께 지우시겠습니까?')) remove(b.id); }}><i className="ph ph-trash" /><span className="sr">단 지우기</span></button>
            </div>
            <div className="be-cgrid" style={{ gridTemplateColumns: b.ratio.map((r) => `minmax(0,${r}fr)`).join(' '), minHeight: b.h || undefined }}>
              {b.cells.map((c, i) => {
                const fill = c.length === 1 && c[0].kind === 'img' && !c[0].r;   // 이미지 하나만 든 칸: 옆 칸 높이에 맞춰 꽉 채움
                return (
                  <div key={i} className={'be-cell' + (fill ? ' be-fill' : '')}>
                    {c.map((x) => row(x, false, b.cells.length))}
                    {i < b.cells.length - 1 && <span className="be-div" role="separator" aria-orientation="vertical" title="끌어서 폭 바꾸기" onPointerDown={divDrag(b, i)} />}
                  </div>
                );
              })}
            </div>
            <span className="be-hdiv" role="separator" aria-orientation="horizontal" title="끌어서 단 높이 바꾸기 (두 번 누르면 자동)" onPointerDown={hDrag(b)} onDoubleClick={() => setColH(b, null)} />
          </div>
        )) : row(b, true)))}
      </div>
      {/* 놓을 자리 선 · 이름표는 문서 바로 아래에 (창의 흐림 효과가 fixed 의 기준을 창으로 바꿔 엉뚱한 곳에 뜨지 않게) */}
      {drop && createPortal(<div className="be-drop" aria-hidden="true" style={{ left: drop.box.x, top: drop.box.y, width: drop.box.w, height: drop.box.h }} />, document.body)}
      {drag && createPortal(<div className="be-ghost" aria-hidden="true" style={{ left: drag.x + 14, top: drag.y + 10 }}>{drag.label}</div>, document.body)}
    </div>
  );
}

/** 블록 한 칸: 왼쪽 손잡이를 끌어야 움직임 (글을 고르거나 이미지 크기를 바꿀 때 딸려 가지 않게) */
function Row({ b, top, ncols, dragging, onGrip, onKey, children }: {
  b: Block; top: boolean; ncols: number; dragging: boolean; onGrip(e: React.PointerEvent<HTMLButtonElement>): void; onKey(e: React.KeyboardEvent): void; children: React.ReactNode;
}) {
  return (
    <div className={'be-row be-k-' + b.kind + (dragging ? ' be-dragging' : '')} data-bid={b.id} data-top={top ? '1' : ''} data-kind={b.kind} data-ncols={ncols || undefined}>
      <button type="button" className="be-grip" title="끌어서 옮기기 · 다른 블록의 왼쪽 · 오른쪽 끝에 놓으면 단으로 (↑↓ 키로 순서)" aria-label="끌어서 옮기기"
        onPointerDown={onGrip} onKeyDown={onKey}>
        <i className="ph ph-dots-six-vertical" />
      </button>
      <div className="be-body">{children}</div>
    </div>
  );
}

/** 글 블록: 고칠 때는 표기 글자, 다른 곳을 누르면 결과 모양 (투명한 글 칸이 위에 있어 누르면 바로 고침) */
function TextBlock({ init, look, onRef, onFocus, onKeys, onFiles }: {
  init: string; look: Look; onRef(el: HTMLTextAreaElement | null): void; onFocus(): void; onKeys(e: React.KeyboardEvent): void; onFiles?(f: File[]): void;
}) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  const [v, setV] = useState(init);
  const [focus, setFocus] = useState(false);
  const fit = () => { const t = el.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  useEffect(fit, [focus]);
  const view = look.on && !focus && v.trim() !== '';
  return (
    <div className={'be-tb-wrap' + (view ? ' be-viewing' : '')}>
      {view && <div className="be-view post-body" aria-hidden="true" dangerouslySetInnerHTML={{ __html: render(v, look) }} />}
      <textarea ref={(t) => { el.current = t; onRef(t); }} className="be-text" defaultValue={init} rows={2} placeholder="내용"
        onInput={(e) => { setV(e.currentTarget.value); fit(); }} onFocus={() => { setFocus(true); onFocus(); }} onBlur={() => setFocus(false)} onKeyDown={onKeys}
        onPaste={(e) => { const f = e.clipboardData?.files; if (onFiles && f && f.length) { e.preventDefault(); onFiles(Array.from(f)); } }} />
    </div>
  );
}

function ImgBlock({ b, im, on, onSel, onChange, onRemove }: {
  b: Extract<Block, { kind: 'img' }>; im?: Img; on: boolean;
  onSel(): void; onChange(p: { w?: number | null; a?: Align; r?: number | null }): void; onRemove(): void;
}) {
  const fig = useRef<HTMLElement>(null);
  // 모서리 끌기: 가로 = 이 이미지가 있는 칸(본문 또는 단의 한 칸) 폭에 대한 % (5% 단위), 세로 = 틀 높이 (그림은 틀을 채움 · cover)
  // Shift 를 누르고 끌면 지금 비율 그대로. 오른쪽에 붙은 이미지는 왼쪽으로 끌면 커짐
  const resize = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault(); e.stopPropagation();
    const f = fig.current, wrap = f?.parentElement, hd = e.currentTarget;
    if (!f || !wrap) return;
    try { hd.setPointerCapture(e.pointerId); } catch { /* 이미 놓은 포인터 */ }
    const r0 = f.getBoundingClientRect(), full = wrap.getBoundingClientRect().width;
    const x0 = e.clientX, y0 = e.clientY, flip = b.a === 'right' || b.a === 'wr', k = b.a === 'center' ? 2 : 1;
    const move = (ev: PointerEvent) => {
      const w = Math.max(48, r0.width + (ev.clientX - x0) * (flip ? -1 : 1) * k);
      const wp = Math.max(10, Math.min(100, Math.round(w / full * 20) * 5));
      const realW = wp / 100 * full;
      const h = ev.shiftKey ? realW * r0.height / r0.width : Math.max(32, r0.height + (ev.clientY - y0));
      onChange({ w: wp === 100 ? null : wp, r: Math.max(10, Math.min(400, Math.round(h / realW * 100))) });
    };
    const up = () => { hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); };
    hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
  };
  return (
    <div className={'be-imgrow al-' + b.a}>
      <figure ref={fig} className={'be-img' + (on ? ' on' : '') + (b.r ? ' be-crop' : '')} style={{ width: (b.w || 100) + '%' }} tabIndex={0} onClick={onSel} onFocus={onSel}>
        {im ? <img src={im.src} alt="" draggable={false} style={b.r ? { aspectRatio: `100 / ${b.r}` } : undefined} /> : <span className="be-miss">빠진 이미지 (위 목록에서 남기기를 다시 켜면 돌아옴)</span>}
        <span className="be-w mono">{b.w || 100}%{b.r ? ` · ${b.r}` : ''}</span>
        <span className="be-rz" title="끌어서 크기 바꾸기 (가로 · 세로, Shift = 비율 그대로)" onPointerDown={resize} />
      </figure>
      <AnimatePresence>
        {on && (
          <motion.div className="be-tools" initial={{ opacity: 0, y: -6, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }}
            transition={{ type: 'spring', stiffness: 600, damping: 34 }}>
            <Toolbar.Root className="be-tb" aria-label="이미지 꾸미기">
              <Toolbar.ToggleGroup type="single" value={b.a} onValueChange={(v) => v && onChange({ a: v as Align })} aria-label="정렬" className="be-tg">
                {ALIGNS.map(([v, ic, t]) => <Toolbar.ToggleItem key={v} value={v} className="sq ghost" title={t} aria-label={t}><i className={'ph ph-' + ic} /></Toolbar.ToggleItem>)}
              </Toolbar.ToggleGroup>
              <Toolbar.Separator className="ed-sep" />
              {[25, 50, 75, 100].map((w) => (
                <Toolbar.Button key={w} className={'ghost be-wb' + ((b.w || 100) === w ? ' on' : '')} onClick={() => onChange({ w: w === 100 ? null : w })}>{w}</Toolbar.Button>
              ))}
              <Toolbar.Separator className="ed-sep" />
              <Toolbar.Button className={'sq ghost' + (b.r ? '' : ' on')} title="원래 비율 (자르지 않음)" disabled={!b.r} onClick={() => onChange({ r: null })}><i className="ph ph-arrows-out-simple" /><span className="sr">원래 비율</span></Toolbar.Button>
              {[[100, '정사각'], [75, '4:3'], [56, '16:9']].map(([r, t]) => (
                <Toolbar.Button key={r} className={'ghost be-wb' + (b.r === r ? ' on' : '')} title={t + ' 틀에 맞춰 자름'} onClick={() => onChange({ r: r as number })}>{t}</Toolbar.Button>
              ))}
              <Toolbar.Separator className="ed-sep" />
              <Toolbar.Button className="sq ghost danger" title="이미지 블록 빼기 (이미지 파일은 위 목록에 남음)" onClick={onRemove}><i className="ph ph-trash" /><span className="sr">빼기</span></Toolbar.Button>
            </Toolbar.Root>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
