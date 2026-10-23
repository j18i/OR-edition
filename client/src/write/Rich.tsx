import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { EmoCmd } from './Emoji';
import './rich.css';

/*
 * 글쓰기 에디터 (스마트에디터처럼 쓰는 대로 보이는 칸 — contentEditable)
 * - 저장 형식은 그대로 표기 글자 (core/content.php render_body). 열 때 표기 → 화면, 저장할 때 화면 → 표기 → 예전 글 · 다른 화면 · 서버 보안 필터가 그대로
 *   줄 = 문단(<p>), 빈 줄 = 빈 문단 / # ## ### 제목 · - 목록 · 1. 번호 목록 · > 인용 · --- 구분선 · [img:n w a r] · [imgs:…] · [fold=…] · [cols=…] · [html]
 *   글자: [b] [i] [u] [s] [hl] [u2] [pa] [sq] [font=id] [emo:id] (**굵게** ~~취소선~~ ==형광펜== 도 읽음)
 * - 꾸미기는 고른 글자에 바로 적용 (굵게 · 글꼴 · 밑줄 효과 …). 다시 누르면 풀림
 * - 이미지: 문단 사이 어디로든 끌어 옮김. 문단의 왼쪽 · 오른쪽 끝에 놓으면 글 옆(감싸기). 누르면 정렬 · 크기 · 비율 도구, 오른쪽 아래 손잡이로 폭
 * - HTML: html() 이 지금 글을 HTML 로, setHtml() 이 고친 HTML 을 다시 화면으로 (모르는 덩어리는 [html] 블록으로 남음)
 */

export type Img = { key: string; src: string; n: number };
export type Look = { fonts: Record<string, string>; emo: Record<string, { src: string; size: string }> };
export type Cmd = 'b' | 'i' | 'u' | 's' | 'hl' | 'u2' | 'pa' | 'sq' | 'font' | 'ul' | 'ol' | 'quote' | 'h1' | 'h2' | 'h3' | 'hr' | 'fold' | 'link' | 'html' | 'emo';
export interface EdHandle {
  text(): string;                       // 저장할 본문 (표기 글자)
  insert(keys: string[]): void;         // 커서 자리에 이미지
  cmd(c: Cmd, arg?: string): void;      // 도구 막대
  html(): string;                       // 지금 글 → HTML (HTML 탭)
  setHtml(h: string): void;             // HTML 탭에서 고친 것 → 화면
}
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Align = 'center' | 'left' | 'right' | 'wl' | 'wr';

const MARKS: Record<string, { tag: string; cls?: string }> = {
  b: { tag: 'B' }, i: { tag: 'I' }, u: { tag: 'U' }, s: { tag: 'S' },
  hl: { tag: 'MARK', cls: 'b-hl' }, u2: { tag: 'SPAN', cls: 'b-u2' }, pa: { tag: 'SPAN', cls: 'b-pa' }, sq: { tag: 'SPAN', cls: 'b-sq' },
};
const BLOCKS = new Set(['P', 'DIV', 'H2', 'H3', 'H4', 'UL', 'OL', 'BLOCKQUOTE', 'HR', 'FIGURE', 'TABLE', 'PRE', 'SECTION', 'ARTICLE']);
const IMG_RE = /^\[img:(\d{1,2})((?:\s+[war]=[a-z0-9]{1,6}){0,3})\]$/;
const IMGS_RE = /^\[imgs:([\d,\s]{1,80})\]$/;
const COLS_RE = /^\[cols(?:=(\d{1,3}(?::\d{1,3}){0,2}))?(?:\s+h=(\d{2,4}))?\]$/;
const FOLD_RE = /^\[fold(?:=(.{0,80}))?\]$/u;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

/* ====================== 표기 → 화면 ====================== */
function md2br(s: string) {
  return s.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '[b]$1[/b]').replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '[s]$1[/s]').replace(/==(?=\S)(.+?)(?<=\S)==/g, '[hl]$1[/hl]');
}
/** 글자 단위 표기 → 노드 (짝이 맞지 않는 표기는 글자 그대로) */
function inlineInto(s: string, parent: HTMLElement, look: Look) {
  const re = /\[(\/?)(b|i|u|s|hl|u2|pa|sq)\]|\[font=([a-z0-9_:-]{1,40})\]|\[\/font\]|\[emo:([a-f0-9]{12})\]/g;
  const stack: { name: string; node: HTMLElement }[] = [{ name: '', node: parent }];
  const top = () => stack[stack.length - 1].node;
  const text = (t: string) => { if (t) top().appendChild(document.createTextNode(t)); };
  s = md2br(s);
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    text(s.slice(last, m.index)); last = re.lastIndex;
    if (m[4]) { top().appendChild(emoNode(m[4], look)); continue; }
    const close = m[1] === '/' || m[0] === '[/font]', name = m[3] ? 'font' : m[0] === '[/font]' ? 'font' : m[2];
    if (!close) {
      const n = name === 'font' ? fontNode(m[3], look) : markNode(name);
      top().appendChild(n); stack.push({ name, node: n });
      continue;
    }
    const at = stack.map((x) => x.name).lastIndexOf(name);
    if (at > 0) stack.length = at; else text(m[0]);
  }
  text(s.slice(last));
}
function markNode(name: string) { const k = MARKS[name], n = document.createElement(k.tag); if (k.cls) n.className = k.cls; return n; }
function fontNode(id: string, look: Look) {
  const n = el('span', 'rt-font'); n.dataset.font = id;
  const fam = look.fonts[id]; if (fam) n.style.fontFamily = `"${fam}", var(--f-sans)`;
  return n;
}
function emoNode(id: string, look: Look) {
  const e = look.emo[id], n = el('img', 'rt-emo b-emo' + (e ? ' b-emo-' + e.size : ''));
  n.dataset.emo = id; n.alt = ''; n.draggable = false; n.contentEditable = 'false';
  if (e) n.src = e.src;
  return n;
}
function figNode(key: string, src: string, o: { w: number | null; a: Align; r: number | null }) {
  const f = el('figure', 'rt-img pimg al-' + o.a);
  f.contentEditable = 'false'; f.draggable = true; f.dataset.key = key;
  if (o.w) { f.dataset.w = String(o.w); f.style.width = o.w + '%'; }
  if (o.r) f.dataset.r = String(o.r);
  const im = el('img'); im.src = src; im.alt = ''; im.draggable = false;
  if (o.r) { im.style.aspectRatio = `100/${o.r}`; im.style.objectFit = 'cover'; im.style.width = '100%'; }
  f.appendChild(im);
  return f;
}
function imgOpts(s: string) {
  const o: { w: number | null; a: Align; r: number | null } = { w: null, a: 'center', r: null };
  const w = s.match(/\bw=(\d{1,3})\b/), r = s.match(/\br=(\d{2,3})\b/), a = s.match(/\ba=(center|left|right|wl|wr)\b/);
  if (w) o.w = Math.max(10, Math.min(100, +w[1]));
  if (r) o.r = Math.max(10, Math.min(400, +r[1]));
  if (a) o.a = a[1] as Align;
  return o;
}
function htmlBlock(code: string) {
  const b = el('div', 'rt-html'); b.contentEditable = 'false';
  const h = el('span', 'rt-tag'); h.textContent = 'HTML';
  const ta = el('textarea'); ta.value = code; ta.rows = Math.min(12, Math.max(2, code.split('\n').length)); ta.spellcheck = false;
  b.append(h, ta);
  return b;
}
function foldBlock(title: string) {
  const b = el('div', 'rt-fold');
  const h = el('div', 'rt-fold-h'); h.contentEditable = 'false';
  const ic = el('i', 'ph ph-caret-circle-down');
  const t = el('input'); t.value = title; t.placeholder = '접기 제목'; t.className = 'rt-fold-t';
  h.append(ic, t);
  const inner = el('div', 'rt-fold-in');
  b.append(h, inner);
  return b;
}

interface Ctx { look: Look; keyOf(n: number): string | null; srcOf(key: string): string | null }
/** 줄 단위 표기 → 블록 (단 나누기 안에서는 다시 나누지 않음) */
function parseInto(text: string, root: HTMLElement, cx: Ctx, cols = true) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const stack: HTMLElement[] = [root];
  const cur = () => stack[stack.length - 1];
  let list: HTMLElement | null = null, listKind = '', quote: HTMLElement | null = null;
  const close = () => { list = null; listKind = ''; quote = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    if (t === '[html]') {
      close();
      const buf: string[] = [];
      while (++i < lines.length && lines[i].trim() !== '[/html]') buf.push(lines[i]);
      cur().appendChild(htmlBlock(buf.join('\n')));
      continue;
    }
    let m: RegExpMatchArray | null;
    if (cols && (m = t.match(COLS_RE))) {
      close();
      const buf: string[] = [];
      while (++i < lines.length && lines[i].trim() !== '[/cols]') buf.push(lines[i]);
      const ratio = m[1] && /:/.test(m[1]) ? m[1].split(':').map((x) => Math.max(1, Math.min(100, +x))) : Array(Math.max(2, Math.min(3, +(m[1] || 2)))).fill(1);
      const box = el('div', 'rt-cols'); box.dataset.ratio = ratio.join(':'); if (m[2]) box.dataset.h = m[2];
      box.style.gridTemplateColumns = ratio.map((r) => `minmax(0,${r}fr)`).join(' ');
      const cells = buf.join('\n').split(/^\s*\[col\]\s*$/m);
      ratio.forEach((_, k) => { const c = el('div', 'rt-col'); parseInto((cells[k] || '').replace(/^\n+|\n+$/g, ''), c, cx, false); if (!c.firstChild) c.appendChild(emptyP()); box.appendChild(c); });
      cur().appendChild(box);
      continue;
    }
    if ((m = t.match(IMG_RE))) {
      close();
      const key = cx.keyOf(+m[1]), src = key && cx.srcOf(key);
      if (key && src) cur().appendChild(figNode(key, src, imgOpts(m[2] || '')));
      continue;
    }
    if ((m = t.match(IMGS_RE))) {
      close();
      const keys = m[1].split(/[,\s]+/).map((n) => cx.keyOf(+n)).filter((k): k is string => !!k && !!cx.srcOf(k));
      if (keys.length) cur().appendChild(galNode(keys, cx));
      continue;
    }
    if ((m = t.match(FOLD_RE))) { close(); const f = foldBlock((m[1] || '').trim()); cur().appendChild(f); stack.push(f.querySelector('.rt-fold-in') as HTMLElement); continue; }
    if (t === '[/fold]') { close(); if (stack.length > 1) { const inn = stack.pop()!; if (!inn.firstChild) inn.appendChild(emptyP()); } continue; }
    let kind = '', body = '';
    if ((m = t.match(/^[-*•]\s+(.*)$/u))) { kind = 'UL'; body = m[1]; }
    else if ((m = t.match(/^\d{1,3}[.)]\s+(.*)$/u))) { kind = 'OL'; body = m[1]; }
    if (kind) {
      quote = null;
      if (listKind !== kind) { list = document.createElement(kind.toLowerCase() as 'ul'); cur().appendChild(list); listKind = kind; }
      const li = el('li'); inlineInto(body, li, cx.look); if (!li.firstChild) li.appendChild(el('br')); list!.appendChild(li);
      continue;
    }
    if ((m = t.match(/^>\s?(.*)$/u))) {
      list = null; listKind = '';
      if (!quote) { quote = el('blockquote', 'b-quote'); cur().appendChild(quote); }
      const p = el('p'); inlineInto(m[1] || '', p, cx.look); if (!p.firstChild) p.appendChild(el('br')); quote.appendChild(p);
      continue;
    }
    close();
    if ((m = t.match(/^(#{1,3})\s+(.*)$/u))) { const h = document.createElement(('h' + (m[1].length + 1)) as 'h2'); h.className = 'b-h b-h' + m[1].length; inlineInto(m[2], h, cx.look); cur().appendChild(h); continue; }
    if (/^(-{3,}|\*{3,})$/.test(t)) { const hr = el('hr', 'b-hr'); hr.contentEditable = 'false'; cur().appendChild(hr); continue; }
    const p = el('p'); inlineInto(line, p, cx.look); if (!p.firstChild) p.appendChild(el('br'));
    cur().appendChild(p);
  }
  // 열린 접기는 그대로 둠 (저장할 때 닫힘)
}
function emptyP() { const p = el('p'); p.appendChild(el('br')); return p; }
function galNode(keys: string[], cx: Ctx) {
  const g = el('div', 'rt-gal b-imgs n' + Math.min(keys.length, 5)); g.contentEditable = 'false'; g.draggable = true; g.dataset.keys = keys.join(' ');
  keys.forEach((k) => { const im = el('img'); im.src = cx.srcOf(k) || ''; im.alt = ''; im.draggable = false; g.appendChild(im); });
  return g;
}

/* ====================== 화면 → 표기 ====================== */
const wrapLines = (open: string, close: string, inner: string) => inner.split('\n').map((x) => (x ? open + x + close : '')).join('\n');
function inlineText(n: Node): string {
  if (n.nodeType === 3) return (n.nodeValue || '').replace(/ /g, ' ').replace(/[​﻿]/g, '');
  if (n.nodeType !== 1) return '';
  const e = n as HTMLElement, tag = e.tagName;
  if (tag === 'BR') return '\n';
  if (tag === 'IMG') return e.dataset.emo ? `[emo:${e.dataset.emo}]` : '';
  const inner = Array.from(e.childNodes).map(inlineText).join('');
  if (!inner.replace(/\n/g, '')) return inner;
  if (tag === 'B' || tag === 'STRONG') return wrapLines('[b]', '[/b]', inner);
  if (tag === 'I' || tag === 'EM') return wrapLines('[i]', '[/i]', inner);
  if (tag === 'U') return wrapLines('[u]', '[/u]', inner);
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') return wrapLines('[s]', '[/s]', inner);
  if (tag === 'MARK') return wrapLines('[hl]', '[/hl]', inner);
  if (e.classList.contains('b-u2')) return wrapLines('[u2]', '[/u2]', inner);
  if (e.classList.contains('b-pa')) return wrapLines('[pa]', '[/pa]', inner);
  if (e.classList.contains('b-sq')) return wrapLines('[sq]', '[/sq]', inner);
  if (e.dataset.font && /^[a-z0-9_:-]{1,40}$/.test(e.dataset.font)) return wrapLines(`[font=${e.dataset.font}]`, '[/font]', inner);
  // 굵기를 style 로만 준 것(붙여 넣기 등)
  const st = e.style;
  if (st && (st.fontWeight === 'bold' || +st.fontWeight >= 600)) return wrapLines('[b]', '[/b]', inner);
  if (st && st.fontStyle === 'italic') return wrapLines('[i]', '[/i]', inner);
  return inner;
}
/** 줄 바꿈(<br>)으로 나뉜 글 줄들. 마지막에 붙은 <br> 하나는 빈 줄로 치지 않음 */
function lineOf(e: Element): string[] {
  let s = Array.from(e.childNodes).map(inlineText).join('');
  if (s.endsWith('\n')) s = s.slice(0, -1);
  return s.split('\n');
}
interface Ser { nOf(key: string): number; htmlOk: boolean }
function serialize(root: Element, sx: Ser, cols = true): string[] {
  const out: string[] = [];
  let loose: Node[] = [];   // 블록 밖에 놓인 글자 (한 줄로 묶음)
  const flush = () => { if (!loose.length) return; const d = el('p'); loose.forEach((x) => d.appendChild(x.cloneNode(true))); out.push(...lineOf(d)); loose = []; };
  Array.from(root.childNodes).forEach((n) => {
    if (n.nodeType !== 1) { if ((n.nodeValue || '').trim()) loose.push(n); return; }
    const e = n as HTMLElement, tag = e.tagName;
    if (!BLOCKS.has(tag) && !e.classList.contains('rt-gal')) { loose.push(e); return; }
    flush();
    if (e.classList.contains('rt-img')) {
      const no = sx.nOf(e.dataset.key || ''); if (!no) return;
      const a = (Array.from(e.classList).find((c) => c.startsWith('al-')) || 'al-center').slice(3);
      out.push(`[img:${no}${e.dataset.w ? ' w=' + e.dataset.w : ''}${a !== 'center' ? ' a=' + a : ''}${e.dataset.r ? ' r=' + e.dataset.r : ''}]`);
      return;
    }
    if (e.classList.contains('rt-gal')) {
      const ns = (e.dataset.keys || '').split(' ').map((k) => sx.nOf(k)).filter((x) => x > 0);
      if (ns.length) out.push(`[imgs:${ns.join(',')}]`);
      return;
    }
    if (e.classList.contains('rt-html')) { const ta = e.querySelector('textarea'); out.push('[html]', ...(ta ? ta.value : '').split('\n'), '[/html]'); return; }
    if (e.classList.contains('rt-fold')) {
      const ti = (e.querySelector('.rt-fold-t') as HTMLInputElement | null)?.value.replace(/[\]\n]/g, '').trim() || '';
      out.push(ti ? `[fold=${ti}]` : '[fold]');
      const inn = e.querySelector('.rt-fold-in'); if (inn) out.push(...serialize(inn, sx, cols));
      out.push('[/fold]');
      return;
    }
    if (e.classList.contains('rt-cols') && cols) {
      out.push(`[cols=${e.dataset.ratio || '1:1'}${e.dataset.h ? ' h=' + e.dataset.h : ''}]`);
      Array.from(e.children).forEach((c, k) => { if (k) out.push('[col]'); out.push(...serialize(c, sx, false)); });
      out.push('[/cols]');
      return;
    }
    if (tag === 'H2' || tag === 'H3' || tag === 'H4') { out.push('#'.repeat(+tag[1] - 1) + ' ' + lineOf(e).join(' ')); return; }
    if (tag === 'UL' || tag === 'OL') {
      Array.from(e.children).forEach((li, k) => { if (li.tagName === 'LI') out.push((tag === 'UL' ? '- ' : k + 1 + '. ') + lineOf(li).join(' ')); });
      return;
    }
    if (tag === 'BLOCKQUOTE') {
      const parts = Array.from(e.children).some((c) => BLOCKS.has(c.tagName)) ? Array.from(e.children).flatMap((c) => lineOf(c)) : lineOf(e);
      parts.forEach((l) => out.push('> ' + l));
      return;
    }
    if (tag === 'HR') { out.push('---'); return; }
    if (tag === 'P' || (tag === 'DIV' && !e.className)) {
      // 문단 안에 다시 블록이 든 경우(붙여 넣기 등)는 안쪽을 차례로
      if (Array.from(e.children).some((c) => BLOCKS.has(c.tagName))) { out.push(...serialize(e, sx, cols)); return; }
      out.push(...lineOf(e));
      return;
    }
    // 모르는 덩어리(표 등 — HTML 탭에서 넣은 것): HTML 등급이면 [html] 로 남기고, 아니면 글자만
    if (sx.htmlOk) out.push('[html]', ...e.outerHTML.split('\n'), '[/html]');
    else out.push(...lineOf(e));
  });
  flush();
  return out;
}

/* ====================== HTML 정리 (HTML 탭 → 화면) ====================== */
function cleanHtml(h: string): DocumentFragment {
  const doc = new DOMParser().parseFromString('<body>' + h + '</body>', 'text/html');
  doc.querySelectorAll('script,style,link,meta,object,embed,base,form').forEach((x) => x.remove());
  doc.body.querySelectorAll('*').forEach((x) => {
    Array.from(x.attributes).forEach((a) => {
      if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) x.removeAttribute(a.name);
    });
  });
  const frag = document.createDocumentFragment();
  Array.from(doc.body.childNodes).forEach((n) => frag.appendChild(document.importNode(n, true)));
  return frag;
}
/** 보여 줄 HTML: 편집용 속성은 빼고 줄을 나눠서 */
function prettyHtml(root: HTMLElement) {
  const c = root.cloneNode(true) as HTMLElement;
  c.querySelectorAll('[contenteditable]').forEach((x) => x.removeAttribute('contenteditable'));
  c.querySelectorAll('[draggable]').forEach((x) => x.removeAttribute('draggable'));
  c.querySelectorAll('.rt-html').forEach((x) => { const ta = x.querySelector('textarea'); x.innerHTML = ''; x.textContent = ta ? ta.value : ''; });
  c.querySelectorAll('.rt-fold').forEach((x) => { const t = x.querySelector('.rt-fold-t') as HTMLInputElement | null; (x as HTMLElement).dataset.title = t ? t.value : ''; x.querySelector('.rt-fold-h')?.remove(); });
  return Array.from(c.childNodes).map((n) => (n.nodeType === 1 ? (n as Element).outerHTML : n.textContent || '')).join('\n');
}

/* ====================== 에디터 ====================== */
interface Props {
  handle: Ref<EdHandle>;
  look: Look;
  init: string;
  imgs: Img[];
  allowImages: boolean;
  htmlOk: boolean;
  initKeyOf(n: number): string | null;   // 처음 본문의 이미지 번호 → 키 (저장된 옛 이미지)
  onFiles(f: File[]): void;
  onKeys(e: React.KeyboardEvent): void;
  cmds: EmoCmd[];
}

export default function Rich({ handle, look, init, imgs, allowImages, htmlOk, initKeyOf, onFiles, onKeys, cmds }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const wrapEl = useRef<HTMLDivElement>(null);
  const imgsRef = useRef(imgs); imgsRef.current = imgs;
  const lookRef = useRef(look); lookRef.current = look;
  const [sel, setSel] = useState<HTMLElement | null>(null);      // 고른 이미지
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [drop, setDrop] = useState<{ x: number; y: number; w: number; h: number; side: boolean } | null>(null);
  const dragging = useRef<HTMLElement | null>(null);
  const [pop, setPop] = useState<{ list: EmoCmd[]; i: number; x: number; y: number; node: Text; start: number; end: number } | null>(null);

  const srcOf = (key: string) => imgsRef.current.find((x) => x.key === key)?.src || null;

  // 처음 내용
  useEffect(() => {
    const r = root.current!;
    r.innerHTML = '';
    parseInto(init, r, { look: lookRef.current, keyOf: initKeyOf, srcOf });
    if (!r.firstChild || r.lastElementChild?.matches('.rt-img,.rt-gal,.rt-html,.rt-cols,.rt-fold,hr')) r.appendChild(emptyP());
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, 'false'); } catch { /* 옛 브라우저 */ }
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // 이미지 목록이 바뀌면(빼기 등) 화면의 그림도 맞춤 — 없어진 키의 그림은 지움
  useEffect(() => {
    const r = root.current; if (!r) return;
    r.querySelectorAll<HTMLElement>('.rt-img').forEach((f) => { const s = srcOf(f.dataset.key || ''); if (!s) { f.remove(); if (sel === f) setSel(null); } else { const im = f.querySelector('img'); if (im && im.getAttribute('src') !== s) im.src = s; } });
  }, [imgs]);   // eslint-disable-line react-hooks/exhaustive-deps

  // 글꼴 · 이모티콘 그림이 나중에 오면 채움
  useEffect(() => {
    const r = root.current; if (!r) return;
    r.querySelectorAll<HTMLElement>('.rt-font').forEach((s) => { const f = look.fonts[s.dataset.font || '']; if (f) s.style.fontFamily = `"${f}", var(--f-sans)`; });
    r.querySelectorAll<HTMLImageElement>('img.rt-emo').forEach((im) => { const e = look.emo[im.dataset.emo || '']; if (e && !im.getAttribute('src')) { im.src = e.src; im.classList.add('b-emo-' + e.size); } });
  }, [look]);

  const changed = () => root.current?.dispatchEvent(new Event('input', { bubbles: true }));
  const nOf = (key: string) => imgsRef.current.find((x) => x.key === key)?.n || 0;
  const inRoot = (n: Node | null) => !!n && !!root.current && root.current.contains(n);
  /** 커서가 든 블록 (root 바로 아래 또는 접기 · 단 안의 블록) */
  const blockOf = (n: Node | null): HTMLElement | null => {
    let e: Node | null = n;
    while (e && e !== root.current) {
      const p = e.parentNode as HTMLElement | null;
      if (p && (p === root.current || p.classList?.contains('rt-fold-in') || p.classList?.contains('rt-col'))) return e as HTMLElement;
      e = p;
    }
    return null;
  };
  const range = () => { const s = getSelection(); return s && s.rangeCount && inRoot(s.getRangeAt(0).commonAncestorContainer) ? s.getRangeAt(0) : null; };
  const lastRange = useRef<Range | null>(null);
  const keepRange = () => { const r = range(); if (r) lastRange.current = r.cloneRange(); };
  const restore = () => {
    root.current?.focus();
    const r = lastRange.current, s = getSelection();
    if (r && s && inRoot(r.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(r); }
  };

  /** 블록 뒤에 넣기 (블록이 빈 문단이면 그 자리에) */
  const putBlock = (nodes: HTMLElement[], at?: HTMLElement | null) => {
    const r = root.current!;
    const b = at ?? blockOf(range()?.startContainer ?? null) ?? blockOf(lastRange.current?.startContainer ?? null);
    const host = b?.parentNode ?? r;
    const empty = b && b.tagName === 'P' && !b.textContent?.trim() && !b.querySelector('img');
    let ref: Node | null = b ? (empty ? b : b.nextSibling) : null;
    nodes.forEach((n) => { host.insertBefore(n, ref); });
    if (empty) b!.remove();
    const lastN = nodes[nodes.length - 1];
    if (!lastN.nextSibling || !(lastN.nextSibling as HTMLElement).matches?.('p,h2,h3,h4,ul,ol,blockquote')) { const p = emptyP(); host.insertBefore(p, lastN.nextSibling); ref = p; }
    const s = getSelection(), rg = document.createRange();
    const after = lastN.nextSibling as HTMLElement;
    if (s && after) { rg.setStart(after, 0); rg.collapse(true); s.removeAllRanges(); s.addRange(rg); }
    changed();
  };

  /** 커서 자리에 넣기 (스마트에디터처럼): 문단 한가운데면 그 자리에서 문단을 둘로 나누고 사이에. 문단 처음 · 끝이면 앞 · 뒤에.
   *  목록 · 인용 · 접기 제목 등 나눌 수 없는 곳이면 그 블록 뒤에 */
  const putAt = (nodes: HTMLElement[], rg: Range | null) => {
    const b = rg ? blockOf(rg.startContainer) : null;
    if (!rg || !b || !/^(P|H2|H3|H4)$/.test(b.tagName) || !(b === rg.startContainer || b.contains(rg.startContainer))) { putBlock(nodes, b); return; }
    const tail = document.createRange();
    tail.setStart(rg.startContainer, rg.startOffset); tail.setEnd(b, b.childNodes.length);
    const rest = document.createElement(b.tagName); rest.className = b.className;
    rest.appendChild(tail.extractContents());
    const blank = (x: HTMLElement) => !x.textContent?.replace(/[\u200b\s]/g, '') && !x.querySelector('img');
    const host = b.parentNode!, ref = b.nextSibling;
    nodes.forEach((n) => host.insertBefore(n, ref));
    if (!blank(rest)) host.insertBefore(rest, ref);
    else if (!ref || !(ref as HTMLElement).matches?.('p,h2,h3,h4,ul,ol,blockquote')) host.insertBefore(emptyP(), ref);
    if (blank(b)) b.remove();
    // 커서는 그림 바로 뒤 문단의 처음
    const after = nodes[nodes.length - 1].nextSibling as HTMLElement | null, sl = getSelection();
    if (after && sl) { const nr = document.createRange(); nr.setStart(after, 0); nr.collapse(true); sl.removeAllRanges(); sl.addRange(nr); keepRange(); }
    changed();
  };

  /* ---------- 글자 꾸미기: 고른 글자에 바로 (같은 꾸밈 안이면 풂) ---------- */
  const markMatch = (name: string, id?: string) => (e: Element) => {
    if (name === 'font') return e.classList.contains('rt-font') && (!id || (e as HTMLElement).dataset.font === id);
    const k = MARKS[name];
    return e.tagName === k.tag && (!k.cls || e.classList.contains(k.cls));
  };
  const unwrap = (e: Element) => { const p = e.parentNode!; while (e.firstChild) p.insertBefore(e.firstChild, e); p.removeChild(e); };
  const toggleMark = (name: string, id?: string) => {
    restore();
    const r = range(); if (!r) return;
    const match = markMatch(name, name === 'font' ? undefined : id);
    // 이미 그 꾸밈 안이면 풂 (글꼴은 같은 글꼴일 때만, 다른 글꼴이면 바꿈)
    let a: Node | null = r.commonAncestorContainer;
    while (a && a !== root.current) { if (a.nodeType === 1 && match(a as Element)) break; a = a.parentNode; }
    if (a && a !== root.current) {
      const e = a as HTMLElement;
      if (name === 'font' && id && e.dataset.font !== id) { e.dataset.font = id; const f = lookRef.current.fonts[id]; if (f) e.style.fontFamily = `"${f}", var(--f-sans)`; changed(); return; }
      unwrap(e); changed(); return;
    }
    if (r.collapsed) return;
    if (name === 'font' && !id) return;
    // 고른 범위가 걸친 블록마다 따로 감쌈 (문단을 넘지 않게)
    const blocks: HTMLElement[] = [];
    const walker = document.createTreeWalker(root.current!, NodeFilter.SHOW_ELEMENT);
    let n: Node | null = walker.currentNode;
    while (n) {
      const e = n as HTMLElement;
      if (/^(P|H2|H3|H4|LI)$/.test(e.tagName) && r.intersectsNode(e)) blocks.push(e);
      n = walker.nextNode();
    }
    const made: HTMLElement[] = [];
    (blocks.length ? blocks : [r.commonAncestorContainer.parentElement!]).forEach((b) => {
      const sub = document.createRange();
      sub.selectNodeContents(b);
      if (b.contains(r.startContainer) || b === r.startContainer) sub.setStart(r.startContainer, r.startOffset);
      if (b.contains(r.endContainer) || b === r.endContainer) sub.setEnd(r.endContainer, r.endOffset);
      if (sub.collapsed) return;
      const frag = sub.extractContents();
      frag.querySelectorAll('*').forEach((x) => { if (match(x)) unwrap(x); });
      const w = name === 'font' ? fontNode(id!, lookRef.current) : markNode(name);
      w.appendChild(frag); sub.insertNode(w); made.push(w);
    });
    if (made.length) { const s = getSelection()!, nr = document.createRange(); nr.setStartBefore(made[0]); nr.setEndAfter(made[made.length - 1]); s.removeAllRanges(); s.addRange(nr); keepRange(); }
    changed();
  };
  /** 문단 모양 바꾸기 (제목 · 인용): 이미 그 모양이면 문단으로 */
  const formatBlock = (tag: string) => {
    restore();
    const b = blockOf(range()?.startContainer ?? null);
    const isIt = b && (b.tagName === tag.toUpperCase() || (tag === 'blockquote' && b.closest('blockquote')));
    document.execCommand('formatBlock', false, isIt ? 'p' : tag);
    const nb = blockOf(range()?.startContainer ?? null);
    if (nb && /^H[234]$/.test(nb.tagName)) nb.className = 'b-h b-h' + (+nb.tagName[1] - 1);
    if (nb && nb.tagName === 'BLOCKQUOTE') nb.className = 'b-quote';
    changed();
  };

  const insertEmo = (insert: string) => {
    restore();
    const m = insert.match(/^\[emo:([a-f0-9]{12})\]$/);
    if (m) {
      const r = range(); if (!r) return;
      r.deleteContents();
      const n = emoNode(m[1], lookRef.current); r.insertNode(n);
      const s = getSelection()!, nr = document.createRange(); nr.setStartAfter(n); nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
      changed();
    } else document.execCommand('insertText', false, insert);
  };

  useImperativeHandle(handle, () => ({
    text: () => {
      const r = root.current; if (!r) return '';
      const lines = serialize(r, { nOf, htmlOk });
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      return lines.join('\n');
    },
    insert: (keys: string[]) => {
      if (!allowImages) return;
      const figs = keys.map((k) => { const s = srcOf(k); return s ? figNode(k, s, { w: null, a: 'center', r: null }) : null; }).filter((x): x is HTMLElement => !!x);
      if (!figs.length) return;
      const rg = range() ?? (lastRange.current && inRoot(lastRange.current.startContainer) ? lastRange.current : null);
      putAt(figs, rg);
    },
    cmd: (c: Cmd, arg?: string) => {
      if (c === 'b' || c === 'i' || c === 'u' || c === 's') { restore(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[c], false); changed(); return; }
      if (c === 'hl' || c === 'u2' || c === 'pa' || c === 'sq') return toggleMark(c);
      if (c === 'font') return toggleMark('font', arg);
      if (c === 'ul' || c === 'ol') { restore(); document.execCommand(c === 'ul' ? 'insertUnorderedList' : 'insertOrderedList', false); changed(); return; }
      if (c === 'quote') return formatBlock('blockquote');
      if (c === 'h1' || c === 'h2' || c === 'h3') return formatBlock('h' + (+c[1] + 1));
      if (c === 'hr') { restore(); const hr = el('hr', 'b-hr'); hr.contentEditable = 'false'; putBlock([hr]); return; }
      if (c === 'fold') { restore(); const f = foldBlock(arg || '더 보기'); f.querySelector('.rt-fold-in')!.appendChild(emptyP()); putBlock([f]); return; }
      if (c === 'html') { restore(); putBlock([htmlBlock(arg || '<p>HTML</p>')]); return; }
      if (c === 'link') { restore(); const r = range(); const t = r && !r.collapsed ? r.toString() + ' ' : ''; document.execCommand('insertText', false, t + (arg || '')); changed(); return; }
      if (c === 'emo' && arg) insertEmo(arg);
    },
    html: () => (root.current ? prettyHtml(root.current) : ''),
    setHtml: (h: string) => {
      const r = root.current; if (!r) return;
      const frag = cleanHtml(h);
      r.innerHTML = '';
      Array.from(frag.childNodes).forEach((n) => {
        if (n.nodeType !== 1) { if ((n.textContent || '').trim()) { const p = el('p'); p.textContent = n.textContent; r.appendChild(p); } return; }
        const e = n as HTMLElement;
        // 이 편집기가 아는 덩어리는 그대로, 모르는 것은 HTML 블록으로
        if (e.classList.contains('rt-img') && e.dataset.key && srcOf(e.dataset.key)) {
          const a = (Array.from(e.classList).find((x) => x.startsWith('al-')) || 'al-center').slice(3) as Align;
          r.appendChild(figNode(e.dataset.key, srcOf(e.dataset.key)!, { w: e.dataset.w ? +e.dataset.w : null, a, r: e.dataset.r ? +e.dataset.r : null }));
        } else if (e.classList.contains('rt-html')) r.appendChild(htmlBlock(e.textContent || ''));
        else if (e.classList.contains('rt-fold')) { const f = foldBlock(e.dataset.title || ''); const inn = f.querySelector('.rt-fold-in')!; Array.from(e.querySelector('.rt-fold-in')?.childNodes || []).forEach((x) => inn.appendChild(x.cloneNode(true))); r.appendChild(f); }
        else if (/^(P|H2|H3|H4|UL|OL|BLOCKQUOTE|HR)$/.test(e.tagName) || e.classList.contains('rt-gal') || e.classList.contains('rt-cols')) {
          if (e.tagName === 'HR' || e.classList.contains('rt-gal')) e.contentEditable = 'false';
          r.appendChild(e);
        } else if (htmlOk) r.appendChild(htmlBlock(e.outerHTML));
        else { const p = el('p'); p.textContent = e.textContent || ''; r.appendChild(p); }
      });
      if (!r.firstChild) r.appendChild(emptyP());
      setSel(null); changed();
    },
  }));

  /* ---------- 이미지 고르기 · 도구 ---------- */
  const place = (f: HTMLElement | null) => {
    if (!f || !wrapEl.current || !wrapEl.current.contains(f)) { setBox(null); return; }
    const a = wrapEl.current.getBoundingClientRect(), b = f.getBoundingClientRect();
    setBox({ x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height });
  };
  useEffect(() => {
    if (!sel) { setBox(null); return; }
    place(sel);
    const ro = new ResizeObserver(() => place(sel));
    ro.observe(sel); if (root.current) ro.observe(root.current);
    return () => ro.disconnect();
  }, [sel]);
  const setAlign = (a: Align) => { if (!sel) return; sel.className = sel.className.replace(/\bal-\w+/, 'al-' + a); changed(); place(sel); };
  const setW = (w: number | null) => {
    if (!sel) return;
    if (w) { sel.dataset.w = String(w); sel.style.width = w + '%'; } else { delete sel.dataset.w; sel.style.width = ''; }
    changed(); requestAnimationFrame(() => place(sel));
  };
  const setR = (r: number | null) => {
    if (!sel) return;
    const im = sel.querySelector('img') as HTMLImageElement;
    if (r) { sel.dataset.r = String(r); im.style.aspectRatio = `100/${r}`; im.style.objectFit = 'cover'; im.style.width = '100%'; }
    else { delete sel.dataset.r; im.style.aspectRatio = ''; im.style.objectFit = ''; im.style.width = ''; }
    changed(); requestAnimationFrame(() => place(sel));
  };
  const delImg = () => { if (!sel) return; const n = sel.nextSibling; sel.remove(); setSel(null); if (n && root.current?.contains(n)) { const s = getSelection(), rg = document.createRange(); rg.setStart(n, 0); rg.collapse(true); s?.removeAllRanges(); s?.addRange(rg); } changed(); };
  // 오른쪽 아래 손잡이: 끄는 만큼 폭(%)
  const resize = (e: React.PointerEvent) => {
    if (!sel) return;
    e.preventDefault(); e.stopPropagation();
    const host = (sel.parentElement as HTMLElement).getBoundingClientRect(), x0 = e.clientX, w0 = sel.getBoundingClientRect().width;
    const mv = (ev: PointerEvent) => { const w = Math.round(Math.max(10, Math.min(100, ((w0 + ev.clientX - x0) / host.width) * 100))); sel.dataset.w = String(w); sel.style.width = w + '%'; place(sel); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); changed(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  /* ---------- 끌어 옮기기 (스마트에디터처럼)
     글자 위 = 그 글자 사이(문단을 나누고 한가운데에) · 문단의 왼쪽 · 오른쪽 끝 = 글 옆(감싸기) · 블록 사이 빈 곳 = 그 위 · 아래 ---------- */
  type Tgt = { b: HTMLElement; before: boolean; side: string; at: Range | null };
  const target = (e: React.DragEvent): Tgt | null => {
    const r = root.current!;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    let b = hit && r.contains(hit) ? blockOf(hit) : null;
    if (!b) {
      // 블록 사이 빈 곳: 가장 가까운 블록
      let bd = Infinity;
      (Array.from(r.children) as HTMLElement[]).forEach((k) => {
        const q = k.getBoundingClientRect(), d = e.clientY < q.top ? q.top - e.clientY : e.clientY > q.bottom ? e.clientY - q.bottom : 0;
        if (d < bd) { bd = d; b = k; }
      });
    }
    if (!b || b === dragging.current) return null;
    const q = b.getBoundingClientRect(), fx = (e.clientX - q.left) / Math.max(1, q.width);
    const textual = /^(P|H2|H3|H4|BLOCKQUOTE|UL|OL)$/.test(b.tagName);
    const side = textual && dragging.current?.classList.contains('rt-img') ? (fx < .1 ? 'wl' : fx > .92 ? 'wr' : '') : '';
    if (side) return { b, before: true, side, at: null };
    // 글자 위: 그 글자 사이
    if (/^(P|H2|H3|H4)$/.test(b.tagName) && b.textContent?.trim()) {
      const cp = (document as Any).caretRangeFromPoint?.(e.clientX, e.clientY) as Range | undefined;
      if (cp && b.contains(cp.startContainer)) return { b, before: false, side: '', at: cp };
    }
    return { b, before: e.clientY < q.top + q.height / 2, side: '', at: null };
  };
  const onDragStart = (e: React.DragEvent) => {
    const f = (e.target as HTMLElement).closest?.('.rt-img,.rt-gal') as HTMLElement | null;
    if (!f || !root.current?.contains(f)) return;
    dragging.current = f; setSel(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/x-rt', '1');
  };
  const onDragOver = (e: React.DragEvent) => {
    if (dragging.current) {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const t = target(e), w = wrapEl.current!.getBoundingClientRect();
      if (!t) { setDrop(null); return; }
      const q = t.b.getBoundingClientRect();
      const c = t.at ? t.at.getBoundingClientRect() : null;
      setDrop(t.side ? { x: (t.side === 'wl' ? q.left : q.right - 6) - w.left, y: q.top - w.top, w: 6, h: q.height, side: true }
        : c && c.height ? { x: c.left - w.left - 1, y: c.top - w.top, w: 3, h: c.height, side: false }   // 글자 사이: 커서 모양 막대
        : { x: q.left - w.left, y: (t.before ? q.top : q.bottom) - w.top - 1, w: q.width, h: 3, side: false });
      return;
    }
    if (allowImages && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
  };
  const onDrop = (e: React.DragEvent) => {
    setDrop(null);
    if (dragging.current) {
      e.preventDefault();
      const f = dragging.current, t = target(e);
      dragging.current = null;
      if (!t) return;
      if (t.at) { f.remove(); putAt([f], t.at); setSel(f.classList.contains('rt-img') ? f : null); return; }
      t.b.parentNode!.insertBefore(f, t.before ? t.b : t.b.nextSibling);
      if (t.side && f.classList.contains('rt-img')) { f.className = f.className.replace(/\bal-\w+/, 'al-' + t.side); if (!f.dataset.w) { f.dataset.w = '40'; f.style.width = '40%'; } }
      else if (f.classList.contains('rt-img') && /\bal-w[lr]\b/.test(f.className) && !t.before) { /* 아래로 옮긴 감싸기 그림은 그대로 */ }
      if (!f.nextSibling) f.parentNode!.appendChild(emptyP());
      setSel(f.classList.contains('rt-img') ? f : null);
      changed();
      return;
    }
    if (allowImages && e.dataTransfer.files.length) {
      e.preventDefault(); e.stopPropagation();
      // 놓은 자리에 커서를 두고 파일 → 글쓰기 화면이 받아 그 자리에 넣음
      const cp = (document as Any).caretRangeFromPoint?.(e.clientX, e.clientY) as Range | undefined;
      if (cp && inRoot(cp.startContainer)) { const s = getSelection()!; s.removeAllRanges(); s.addRange(cp); keepRange(); }
      onFiles(Array.from(e.dataTransfer.files));
    }
  };

  /* ---------- 붙여 넣기: 그림 파일은 이미지로, 글은 꾸밈 없이 (줄은 문단으로) ---------- */
  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length && allowImages) { e.preventDefault(); keepRange(); onFiles(files); return; }
    const t = e.clipboardData.getData('text/plain');
    if (t) { e.preventDefault(); document.execCommand('insertText', false, t.replace(/\r\n/g, '\n')); }
  };

  /* ---------- 이모티콘 명령어 (/아니 …) ---------- */
  const checkCmd = () => {
    if (!cmds.length) { setPop(null); return; }
    const s = getSelection(); if (!s || !s.rangeCount || !s.isCollapsed) { setPop(null); return; }
    const r = s.getRangeAt(0), n = r.startContainer;
    if (n.nodeType !== 3 || !inRoot(n)) { setPop(null); return; }
    const before = (n.nodeValue || '').slice(0, r.startOffset);
    const done = before.match(/(^|\s)(\/[^\s/]{1,20})\s$/);
    if (done) {
      const hit = cmds.find((c) => c.c === done[2]);
      if (hit) {
        const a = r.startOffset - done[2].length - 1, nr = document.createRange();
        nr.setStart(n, a); nr.setEnd(n, r.startOffset - 1); s.removeAllRanges(); s.addRange(nr); keepRange();
        insertEmo(hit.insert); setPop(null); return;
      }
    }
    const m = before.match(/(^|\s)(\/[^\s/]{0,20})$/);
    const list = m ? cmds.filter((c) => c.c.startsWith(m[2])).slice(0, 8) : [];
    if (!m || !list.length) { setPop(null); return; }
    const rc = r.getBoundingClientRect();
    setPop({ list, i: 0, x: Math.max(8, Math.min(innerWidth - 288, rc.left)), y: Math.min(innerHeight - 40, rc.bottom + 4), node: n as Text, start: r.startOffset - m[2].length, end: r.startOffset });
  };
  const pickCmd = (c: EmoCmd) => {
    if (!pop) return;
    const s = getSelection()!, nr = document.createRange();
    nr.setStart(pop.node, pop.start); nr.setEnd(pop.node, Math.min(pop.end, pop.node.length)); s.removeAllRanges(); s.addRange(nr); keepRange();
    insertEmo(c.insert); setPop(null);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (pop) {
      const n = pop.list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPop({ ...pop, i: (pop.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickCmd(pop.list[pop.i]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPop(null); return; }
    }
    if (sel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); delImg(); return; }
    if (sel && e.key === 'Escape') { setSel(null); return; }
    onKeys(e);
  };
  const onClick = (e: React.MouseEvent) => {
    const f = (e.target as HTMLElement).closest('.rt-img') as HTMLElement | null;
    setSel(f && root.current?.contains(f) ? f : null);
    // 접기 제목 칸 · HTML 칸은 그대로 입력
  };

  const cur = sel ? (Array.from(sel.classList).find((c) => c.startsWith('al-')) || 'al-center').slice(3) : 'center';
  const ALIGNS: [Align, string, string][] = [['left', 'align-left', '왼쪽'], ['center', 'align-center-horizontal', '가운데'], ['right', 'align-right', '오른쪽'],
    ['wl', 'text-align-left', '글 옆 (이미지 왼쪽)'], ['wr', 'text-align-right', '글 옆 (이미지 오른쪽)']];
  return (
    <div className="rt-wrap" ref={wrapEl}>
      <div ref={root} className="rt post-body" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="내용"
        onKeyDown={onKeyDown} onKeyUp={keepRange} onMouseUp={keepRange} onBlur={keepRange} onInput={() => { keepRange(); checkCmd(); }}
        onClick={onClick} onDragStart={onDragStart} onDragOver={onDragOver} onDragLeave={(e) => { if (!wrapEl.current?.contains(e.relatedTarget as Node)) setDrop(null); }}
        onDrop={onDrop} onDragEnd={() => { dragging.current = null; setDrop(null); }} onPaste={onPaste} />
      {drop && <div className={'rt-drop' + (drop.side ? ' side' : '')} style={{ left: drop.x, top: drop.y, width: drop.w, height: drop.h }} aria-hidden="true" />}
      {sel && box && (
        <>
          <div className="rt-sel" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} aria-hidden="true">
            <span className="rt-grip" title="끌어서 폭 바꾸기" onPointerDown={resize} />
          </div>
          <div className="rt-bar" role="toolbar" aria-label="이미지" style={{ left: Math.max(0, box.x), top: Math.max(0, box.y - 38) }} onMouseDown={(e) => e.preventDefault()}>
            {ALIGNS.map(([a, ic, t]) => <button key={a} type="button" className={'ghost sq' + (cur === a ? ' on' : '')} title={t} onClick={() => setAlign(a)}><i className={'ph ph-' + ic} /><span className="sr">{t}</span></button>)}
            <span className="rt-sep" />
            <select aria-label="폭" title="폭" value={sel.dataset.w || ''} onChange={(e) => setW(e.target.value ? +e.target.value : null)}>
              <option value="">원래 폭</option>{[25, 33, 50, 66, 75, 100].map((w) => <option key={w} value={w}>{w}%</option>)}
              {sel.dataset.w && ![25, 33, 50, 66, 75, 100].includes(+sel.dataset.w) && <option value={sel.dataset.w}>{sel.dataset.w}%</option>}
            </select>
            <select aria-label="비율" title="비율 (틀을 채우게 잘림)" value={sel.dataset.r || ''} onChange={(e) => setR(e.target.value ? +e.target.value : null)}>
              <option value="">원본 비율</option><option value="100">1:1</option><option value="75">4:3</option><option value="56">16:9</option><option value="133">3:4</option>
              {sel.dataset.r && !['100', '75', '56', '133'].includes(sel.dataset.r) && <option value={sel.dataset.r}>{sel.dataset.r}</option>}
            </select>
            <span className="rt-sep" />
            <button type="button" className="ghost sq danger" title="빼기 (Delete)" onClick={delImg}><i className="ph ph-trash" /><span className="sr">빼기</span></button>
          </div>
        </>
      )}
      {pop && (
        <div className="ed-cmd" role="listbox" aria-label="이모티콘 명령어" style={{ left: pop.x, top: pop.y }} onMouseDown={(e) => e.preventDefault()}>
          {pop.list.map((c, i) => (
            <button key={c.c} type="button" role="option" aria-selected={i === pop.i} className={i === pop.i ? 'on' : ''} onClick={() => pickCmd(c)}>
              {c.src ? <img src={c.src} alt="" /> : null}<b>{c.c}</b>{c.t && <span>{c.t}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
