import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Reorder, useDragControls, AnimatePresence, motion } from 'motion/react';
import * as Toolbar from '@radix-ui/react-toolbar';

/*
 * 블록 에디터 (글쓰기 · 수정). 글 · 이미지 · 단(가로 2~3칸)을 블록으로 쌓음
 * - 저장 형식은 그대로 표기 글자 (core/content.php render_body): 글 블록 = 그 줄들, 이미지 블록 = [img:n w=60 a=left] 한 줄, 묶음 = [imgs:1,2],
 *   단 = [cols=1:2] … [col] … [/cols] (칸마다 글 · 이미지)
 *   → 예전 글도 그대로 열리고, 서버 · 다른 화면은 바뀌지 않음
 * - 손잡이를 끌어 순서 바꾸기 (Motion Reorder: 자리를 비켜 주며 부드럽게 모양이 바뀜)
 * - 이미지: 모서리를 끌어 크기(10~100%, 단 안에서는 그 칸 기준), 도구 막대(Radix Toolbar)로 정렬 · 글 감싸기 · 크기 단계 · 빼기
 * - 글 블록: 다른 곳을 누르면 결과 모양(굵게 · 글꼴 · 이모티콘 · 목록 …)으로 보이고, 누르면 표기 글자로 고침 (꾸미기 도구는 마지막으로 누른 글 블록에)
 */

export type Img = { key: string; src: string; n: number };
/** 결과 모양에 쓰는 것: 글꼴 id → 글꼴 이름, 이모티콘 id → 그림 · 크기 */
export type Look = { fonts: Record<string, string>; emo: Record<string, { src: string; size: string }>; on: boolean };
type Align = 'center' | 'left' | 'right' | 'wl' | 'wr';
type Leaf =
  | { id: string; kind: 'text'; init: string }
  | { id: string; kind: 'img'; key: string; w: number | null; a: Align }
  | { id: string; kind: 'gal'; keys: string[] };
type Cols = { id: string; kind: 'cols'; ratio: number[]; cells: Block[][] };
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
const COLS_RE = /^\[cols(?:=([1-4](?::[1-4]){0,2}))?\]$/;
const ratioOf = (s?: string) => (s && /:/.test(s) ? s.split(':').map(Number) : Array(Math.max(2, Math.min(3, +(s || 2)))).fill(1));

/** 본문 표기 → 블록. n 번 이미지 = 처음 이미지 목록(keyOf)의 n 번째. cols = 단 나누기를 받을지 (단 안에서는 다시 나누지 않음) */
function parse(text: string, keyOf: (n: number) => string | null, cols = true): Block[] {
  const out: Block[] = [];
  let buf: string[] = [], inHtml = false, colBuf: string[] | null = null, ratio: number[] = [];
  const flush = () => { out.push({ id: nid(), kind: 'text', init: buf.join('\n') }); buf = []; };
  const endCols = () => {
    const cells = colBuf!.join('\n').split(/^\s*\[col\]\s*$/m).map((c) => c.replace(/^\n|\n$/g, ''));
    while (cells.length < ratio.length) cells.push('');
    out.push({ id: nid(), kind: 'cols', ratio, cells: cells.slice(0, ratio.length).map((c) => parse(c, keyOf, false)) });
    colBuf = null;
  };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const t = line.trim();
    if (colBuf) { if (t === '[/cols]') endCols(); else colBuf.push(line); continue; }
    if (t === '[html]') inHtml = true;
    if (t === '[/html]') inHtml = false;
    let m: RegExpMatchArray | null;
    if (!inHtml && cols && (m = t.match(COLS_RE))) { flush(); ratio = ratioOf(m[1]); colBuf = []; continue; }
    if (!inHtml && (m = t.match(/^\[img:(\d{1,2})((?:\s+[wa]=[a-z0-9]{1,6}){0,2})\]$/)) && keyOf(+m[1])) {
      flush();
      const w = m[2].match(/\bw=(\d{1,3})\b/), a = m[2].match(/\ba=(center|left|right|wl|wr)\b/);
      out.push({ id: nid(), kind: 'img', key: keyOf(+m[1])!, w: w ? Math.max(10, Math.min(100, +w[1])) : null, a: (a ? a[1] : 'center') as Align });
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
  s = s.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>').replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '<s>$1</s>');   // 마크다운 **굵게** ~~취소선~~
  s = s.replace(/(^|[^="\w])(https:\/\/[^\s<]{3,300})/g, '$1<a>$2</a>');
  s = s.replace(/\[emo:([a-f0-9]{12})\]/g, (_, id) => { const e = look.emo[id]; return e ? `<img class="b-emo b-emo-${e.size}" src="${esc(e.src)}" alt="">` : '<span class="be-bad">[이모티콘 없음]</span>'; });
  const pairs: [string, string][] = [['b', 'strong'], ['i', 'em'], ['u', 'u'], ['s', 's']];
  for (let k = 0; k < 8; k++) {
    const before = s;
    for (const [t, el] of pairs) s = s.replace(new RegExp(`\\[${t}\\]((?:(?!\\[${t}\\])[\\s\\S])*?)\\[/${t}\\]`, 'g'), `<${el}>$1</${el}>`);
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

export default function BlockEditor({ init, imgs, initKeyOf, allowImages, onFiles, onKeys, handle, look }: {
  init: string; imgs: Img[]; initKeyOf: (n: number) => string | null; allowImages: boolean;
  onFiles(files: File[]): void; onKeys(e: React.KeyboardEvent): void; handle: Ref<EdHandle>; look: Look;
}) {
  const [blocks, setBlocks] = useState<Block[]>(() => parse(init, initKeyOf));
  const [sel, setSel] = useState<string | null>(null);
  const areas = useRef(new Map<string, HTMLTextAreaElement>());
  const cur = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const byKey = new Map(imgs.map((i) => [i.key, i]));

  const firstText = (bs: Block[]): string | null => { for (const b of bs) { if (b.kind === 'text') return b.id; if (b.kind === 'cols') { for (const c of b.cells) { const x = firstText(c); if (x) return x; } } } return null; };
  const area = () => areas.current.get(cur.current || '') || areas.current.get(firstText(blocks) || '') || null;
  const val = (b: Extract<Block, { kind: 'text' }>) => areas.current.get(b.id)?.value ?? b.init;

  const ser = (bs: Block[]): string => bs.map((b) => {
    if (b.kind === 'text') return val(b);
    if (b.kind === 'img') {
      const im = byKey.get(b.key); if (!im) return null;
      return `[img:${im.n}${b.w ? ` w=${b.w}` : ''}${b.a !== 'center' ? ` a=${b.a}` : ''}]`;
    }
    if (b.kind === 'cols') return `[cols=${b.ratio.join(':')}]\n` + b.cells.map((c) => ser(c)).join('\n[col]\n') + '\n[/cols]';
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
      setBlocks((bs) => splitAt(bs, () => keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center' } as Block)))!);
    },
    cols(ratio) {
      setBlocks((bs) => {
        // 단 안에서 또 나누면 그 단의 칸 수만 바꿈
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
  /** 블록 빼기 (빠진 자리에서 글 블록 둘이 맞닿으면 하나로) */
  const removeIn = (bs: Block[], id: string): Block[] => {
    const i = bs.findIndex((b) => b.id === id);
    if (i < 0) return bs.map((b) => (b.kind === 'cols' ? { ...b, cells: b.cells.map((c) => removeIn(c, id)) } : b));
    const out = bs.filter((b) => b.id !== id);
    const a = out[i - 1], c = out[i];
    if (a && c && a.kind === 'text' && c.kind === 'text') {
      const v = [val(a), val(c)].filter((x) => x !== '').join('\n');
      return [...out.slice(0, i - 1), { id: nid(), kind: 'text', init: v }, ...out.slice(i + 1)];
    }
    return out.length ? out : [{ id: nid(), kind: 'text', init: '' }];
  };
  const remove = (id: string) => setBlocks((bs) => removeIn(bs, id));
  /** 단 풀기: 칸의 내용을 차례로 위아래로 */
  const unwrap = (b: Cols) => setBlocks((bs) => {
    const i = bs.findIndex((x) => x.id === b.id);
    const flat = b.cells.flat().map((x) => (x.kind === 'text' ? { ...x, id: nid(), init: val(x) } : x));
    return [...bs.slice(0, i), ...flat, ...bs.slice(i + 1)];
  });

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
        const each = (list: Block[]): Block[] => list.flatMap((x) => (x.id === b.id ? b.keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center' } as Block))
          : x.kind === 'cols' ? [{ ...x, cells: x.cells.map(each) }] : [x]));
        return each(bs);
      })}><i className="ph ph-squares-four" />나누기</button>
    </div>
  ) : null;

  return (
    <div className={'be' + (look.on ? ' be-look' : '')} ref={list}
      onDragOver={(e) => { if (allowImages && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (!allowImages || !e.dataTransfer.files.length) return; e.preventDefault(); onFiles(Array.from(e.dataTransfer.files)); }}>
      <Reorder.Group axis="y" values={blocks} onReorder={setBlocks} className="be-list" as="div">
        {blocks.map((b) => (
          <Item key={b.id} b={b}>
            {b.kind === 'cols' ? (
              <div className="be-cols">
                <div className="be-cbar">
                  <span className="lbl"><i className="ph ph-columns" /> {b.ratio.length}단 · {b.ratio.join(':')}</span>
                  <span className="be-cr">
                    {RATIOS.map(([r, t]) => (
                      <button key={r} type="button" className={'ghost be-rb' + (b.ratio.join(':') === r ? ' on' : '')} title={t} onClick={() => setBlocks((bs) => bs.map((x) => (x.id === b.id && x.kind === 'cols' ? reshape(x, r.split(':').map(Number)) : x)))}>
                        {r.split(':').map((n, i) => <i key={i} style={{ flex: +n }} />)}
                      </button>
                    ))}
                  </span>
                  <span className="grow" />
                  <button type="button" className="ghost be-cb" title="단 풀기 (내용은 위아래로)" onClick={() => unwrap(b)}><i className="ph ph-rows" /><span>풀기</span></button>
                  <button type="button" className="sq ghost danger be-cb" title="단 지우기 (안의 내용도)" onClick={() => { if (confirm('이 단을 안의 내용과 함께 지우시겠습니까?')) remove(b.id); }}><i className="ph ph-trash" /><span className="sr">단 지우기</span></button>
                </div>
                <div className="be-cgrid" style={{ gridTemplateColumns: b.ratio.map((r) => `minmax(0,${r}fr)`).join(' ') }}>
                  {b.cells.map((c, i) => <div key={i} className="be-cell">{c.map(leaf)}</div>)}
                </div>
              </div>
            ) : leaf(b)}
          </Item>
        ))}
      </Reorder.Group>
    </div>
  );
}

/** 블록 한 칸: 왼쪽 손잡이를 끌어야 움직임 (글을 고르거나 이미지 크기를 바꿀 때 딸려 가지 않게) */
function Item({ b, children }: { b: Block; children: React.ReactNode }) {
  const ctl = useDragControls();
  return (
    <Reorder.Item value={b} dragListener={false} dragControls={ctl} as="div" className={'be-row be-k-' + b.kind}
      whileDrag={{ scale: 1.01, boxShadow: 'var(--hover-shadow)', zIndex: 5 }} transition={{ type: 'spring', stiffness: 520, damping: 40 }}>
      <button type="button" className="be-grip" title="끌어서 순서 바꾸기" aria-label="끌어서 순서 바꾸기" onPointerDown={(e) => { e.preventDefault(); ctl.start(e); }}>
        <i className="ph ph-dots-six-vertical" />
      </button>
      <div className="be-body">{children}</div>
    </Reorder.Item>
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
  onSel(): void; onChange(p: { w?: number | null; a?: Align }): void; onRemove(): void;
}) {
  const fig = useRef<HTMLElement>(null);
  // 모서리 끌기: 이 이미지가 있는 칸(본문 또는 단의 한 칸) 폭에 대한 % (5% 단위). 오른쪽에 붙은 이미지는 왼쪽으로 끌면 커짐
  const resize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const f = fig.current, wrap = f?.parentElement;
    if (!f || !wrap) return;
    const x0 = e.clientX, w0 = f.getBoundingClientRect().width, full = wrap.getBoundingClientRect().width, flip = b.a === 'right' || b.a === 'wr';
    const move = (ev: PointerEvent) => {
      const w = w0 + (ev.clientX - x0) * (flip ? -1 : 1) * (b.a === 'center' ? 2 : 1);
      onChange({ w: Math.max(10, Math.min(100, Math.round(w / full * 20) * 5)) });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (
    <div className={'be-imgrow al-' + b.a}>
      <figure ref={fig} className={'be-img' + (on ? ' on' : '')} style={{ width: (b.w || 100) + '%' }} tabIndex={0} onClick={onSel} onFocus={onSel}>
        {im ? <img src={im.src} alt="" draggable={false} /> : <span className="be-miss">빠진 이미지 (위 목록에서 남기기를 다시 켜면 돌아옴)</span>}
        <span className="be-w mono">{b.w || 100}%</span>
        <span className="be-rz" title="끌어서 크기 바꾸기" onPointerDown={resize} />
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
              <Toolbar.Button className="sq ghost danger" title="이미지 블록 빼기 (이미지 파일은 위 목록에 남음)" onClick={onRemove}><i className="ph ph-trash" /><span className="sr">빼기</span></Toolbar.Button>
            </Toolbar.Root>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
