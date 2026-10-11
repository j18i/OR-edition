import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Reorder, useDragControls, AnimatePresence, motion } from 'motion/react';
import * as Toolbar from '@radix-ui/react-toolbar';

/*
 * 블록 에디터 (글쓰기 · 수정). 글과 이미지를 블록으로 쌓음
 * - 저장 형식은 그대로 표기 글자 (core/content.php render_body): 글 블록 = 그 줄들, 이미지 블록 = [img:n w=60 a=left] 한 줄, 묶음 = [imgs:1,2]
 *   → 예전 글도 그대로 열리고, 서버 · 다른 화면은 바뀌지 않음
 * - 손잡이를 끌어 순서 바꾸기 (Motion Reorder: 자리를 비켜 주며 부드럽게 모양이 바뀜)
 * - 이미지: 모서리를 끌어 크기(10~100%), 도구 막대(Radix Toolbar)로 정렬 · 글 감싸기 · 크기 단계 · 빼기
 * - 글 블록은 표기 글자 그대로 (꾸미기 도구는 마지막으로 누른 글 블록에)
 */

export type Img = { key: string; src: string; n: number };
type Align = 'center' | 'left' | 'right' | 'wl' | 'wr';
type Block =
  | { id: string; kind: 'text'; init: string }
  | { id: string; kind: 'img'; key: string; w: number | null; a: Align }
  | { id: string; kind: 'gal'; keys: string[] };
export interface EdHandle {
  text(): string;                                // 저장할 본문
  area(): HTMLTextAreaElement | null;            // 꾸미기 도구가 다룰 글 블록
  insert(keys: string[]): void;                  // 커서 자리에 이미지 블록
}

let seq = 0;
const nid = () => 'b' + (++seq);
const ALIGNS: [Align, string, string][] = [['left', 'align-left', '왼쪽'], ['center', 'align-center-horizontal', '가운데'], ['right', 'align-right', '오른쪽'],
  ['wl', 'text-align-left', '글 감싸기 (이미지 왼쪽)'], ['wr', 'text-align-right', '글 감싸기 (이미지 오른쪽)']];

/** 본문 표기 → 블록. n 번 이미지 = 처음 이미지 목록(keyOf)의 n 번째 */
function parse(text: string, keyOf: (n: number) => string | null): Block[] {
  const out: Block[] = [];
  let buf: string[] = [], inHtml = false;
  const flush = () => { out.push({ id: nid(), kind: 'text', init: buf.join('\n') }); buf = []; };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const t = line.trim();
    if (t === '[html]') inHtml = true;
    if (t === '[/html]') inHtml = false;
    let m: RegExpMatchArray | null;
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
  flush();
  return out;
}

export default function BlockEditor({ init, imgs, initKeyOf, allowImages, onFiles, onKeys, handle }: {
  init: string; imgs: Img[]; initKeyOf: (n: number) => string | null; allowImages: boolean;
  onFiles(files: File[]): void; onKeys(e: React.KeyboardEvent): void; handle: Ref<EdHandle>;
}) {
  const [blocks, setBlocks] = useState<Block[]>(() => parse(init, initKeyOf));
  const [sel, setSel] = useState<string | null>(null);
  const areas = useRef(new Map<string, HTMLTextAreaElement>());
  const cur = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const byKey = new Map(imgs.map((i) => [i.key, i]));

  const firstText = () => blocks.find((b) => b.kind === 'text')?.id || null;
  const area = () => areas.current.get(cur.current || '') || areas.current.get(firstText() || '') || null;

  useImperativeHandle(handle, () => ({
    area,
    text() {
      return blocks.map((b) => {
        if (b.kind === 'text') return areas.current.get(b.id)?.value ?? b.init;
        if (b.kind === 'img') {
          const im = byKey.get(b.key); if (!im) return null;
          return `[img:${im.n}${b.w ? ` w=${b.w}` : ''}${b.a !== 'center' ? ` a=${b.a}` : ''}]`;
        }
        const ns = b.keys.map((k) => byKey.get(k)?.n).filter(Boolean);
        return ns.length ? `[imgs:${ns.join(',')}]` : null;
      }).filter((x): x is string => x !== null && x !== '').join('\n').replace(/\n{3,}$/, '\n');
    },
    insert(keys) {
      if (!keys.length) return;
      setBlocks((bs) => {
        const id = cur.current && bs.some((b) => b.id === cur.current) ? cur.current : null;
        const at = id ? bs.findIndex((b) => b.id === id) : bs.length - 1;
        const b = bs[at];
        const add: Block[] = keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center' }));
        if (b && b.kind === 'text') {
          // 커서 자리에서 글 블록을 둘로 나누고 그 사이에 이미지
          const el = areas.current.get(b.id), v = el?.value ?? b.init, p = el ? el.selectionStart : v.length;
          const before = v.slice(0, p).replace(/\n$/, ''), after = v.slice(p).replace(/^\n/, '');
          const next: Block = { id: nid(), kind: 'text', init: after };
          cur.current = next.id;
          return [...bs.slice(0, at), { id: nid(), kind: 'text', init: before }, ...add, next, ...bs.slice(at + 1)];
        }
        const next: Block = { id: nid(), kind: 'text', init: '' };
        cur.current = next.id;
        return [...bs.slice(0, at + 1), ...add, next, ...bs.slice(at + 1)];
      });
    },
  }));

  const patch = (id: string, p: Partial<Block>) => setBlocks((bs) => bs.map((b) => (b.id === id ? ({ ...b, ...p } as Block) : b)));
  const remove = (id: string) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.id === id), out = bs.filter((b) => b.id !== id);
    // 이미지를 빼서 글 블록 둘이 맞닿으면 하나로
    const a = out[i - 1], c = out[i];
    if (a && c && a.kind === 'text' && c.kind === 'text') {
      const v = [areas.current.get(a.id)?.value ?? a.init, areas.current.get(c.id)?.value ?? c.init].filter((x) => x !== '').join('\n');
      return [...out.slice(0, i - 1), { id: nid(), kind: 'text', init: v }, ...out.slice(i + 1)];
    }
    return out;
  });

  // 바깥을 누르면 이미지 선택 풀기
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.be-img, .be-tools')) setSel(null); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, []);

  return (
    <div className="be" ref={list}
      onDragOver={(e) => { if (allowImages && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (!allowImages || !e.dataTransfer.files.length) return; e.preventDefault(); onFiles(Array.from(e.dataTransfer.files)); }}>
      <Reorder.Group axis="y" values={blocks} onReorder={setBlocks} className="be-list" as="div">
        {blocks.map((b) => (
          <Item key={b.id} b={b}>
            {b.kind === 'text' ? (
              <TextBlock init={b.init} onRef={(el) => { if (el) areas.current.set(b.id, el); else areas.current.delete(b.id); }}
                onFocus={() => { cur.current = b.id; setSel(null); }} onKeys={onKeys}
                onFiles={allowImages ? (f) => { cur.current = b.id; onFiles(f); } : undefined} />
            ) : b.kind === 'img' ? (
              <ImgBlock b={b} im={byKey.get(b.key)} on={sel === b.id} box={list} onSel={() => setSel(b.id)}
                onChange={(p) => patch(b.id, p)} onRemove={() => remove(b.id)} />
            ) : (
              <div className="be-gal" data-n={Math.min(5, b.keys.length)}>
                {b.keys.map((k) => { const im = byKey.get(k); return im ? <img key={k} src={im.src} alt="" /> : <span key={k} className="be-miss">빠진 이미지</span>; })}
                <button type="button" className="sq ghost be-x" title="묶음 빼기" onClick={() => remove(b.id)}><i className="ph ph-x" /><span className="sr">묶음 빼기</span></button>
                <button type="button" className="ghost be-split" title="한 장씩 나누기 (크기 · 정렬을 따로)" onClick={() => setBlocks((bs) => {
                  const i = bs.findIndex((x) => x.id === b.id);
                  return [...bs.slice(0, i), ...b.keys.map((k) => ({ id: nid(), kind: 'img', key: k, w: null, a: 'center' } as Block)), ...bs.slice(i + 1)];
                })}><i className="ph ph-squares-four" />나누기</button>
              </div>
            )}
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

function TextBlock({ init, onRef, onFocus, onKeys, onFiles }: {
  init: string; onRef(el: HTMLTextAreaElement | null): void; onFocus(): void; onKeys(e: React.KeyboardEvent): void; onFiles?(f: File[]): void;
}) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  const fit = () => { const t = el.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  useEffect(fit, []);
  return (
    <textarea ref={(t) => { el.current = t; onRef(t); }} className="be-text" defaultValue={init} rows={2} placeholder="여기에 글을 쓰세요"
      onInput={fit} onFocus={onFocus} onKeyDown={onKeys}
      onPaste={(e) => { const f = e.clipboardData?.files; if (onFiles && f && f.length) { e.preventDefault(); onFiles(Array.from(f)); } }} />
  );
}

function ImgBlock({ b, im, on, box, onSel, onChange, onRemove }: {
  b: Extract<Block, { kind: 'img' }>; im?: Img; on: boolean; box: React.RefObject<HTMLDivElement | null>;
  onSel(): void; onChange(p: { w?: number | null; a?: Align }): void; onRemove(): void;
}) {
  const fig = useRef<HTMLElement>(null);
  // 모서리 끌기: 편집 칸 폭에 대한 % (5% 단위). 오른쪽에 붙은 이미지는 왼쪽으로 끌면 커짐
  const resize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const f = fig.current, wrap = box.current?.querySelector('.be-body') as HTMLElement | null;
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
