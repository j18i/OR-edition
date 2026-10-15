import { ErrCard, errOf, type ErrInfo } from './ErrCard';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Api } from './api';
import type { EdHandle, Img, Look } from './write/Blocks';
import { EmojiPalette, loadEmo, type EmoPack } from './write/Emoji';
import { useEmoCmd } from './write/EmoCmd';
import { forget } from './api';
import { guard } from './guard';
import { useInner, type Any } from './boards/common';

/*
 * 글쓰기 · 수정 (앱 화면). 서버의 write_form 이 화면에 넘기던 데이터를 받아 그대로 그리고, 저장은 같은 함수에 보냄 (이미지 파일도 함께).
 * 본문은 표기 글자로 저장: [b] [i] [u] [s] [font=id] [fold=제목] [html] [img:n] [imgs:1,2] - 목록 > 인용 # ## ### 제목 --- 구분선 **굵게** ~~취소선~~ (core/content.php render_body)
 * 이미지 번호는 '남긴 이미지 → 주소 → 새 파일' 순서. 고르거나 끌어다 놓거나 붙여 넣으면 바로 미리보기, 저장할 때 같이 올라감
 * 본문 칸은 블록 에디터(write/Blocks.tsx): 글 · 이미지 · 단(2~3칸) 블록을 끌어 옮기고 이미지 크기 · 정렬을 바꿈. 저장할 때 표기 글자로 바꿔 보냄
 * 글 블록은 결과 모양(글꼴 · 이모티콘 · 목록…)으로 보이다가 누르면 표기 글자로 고침 ('모양 보기'로 끔). 이모티콘 팔레트는 write/Emoji.tsx
 * (에디터는 Motion · Radix 를 쓰므로 글쓰기를 열 때만 따로 불러옴)
 */
const BlockEditor = lazy(() => import('./write/Blocks'));

interface Props {
  url: string;
  api: Api;
  nav: { close(): void; setUrl(url: string): void; setTitle(t: string): void; refreshBelow(): void };
}

/** 주소 → 글쓰기(write: b) / 수정(edit: id) */
export function writeRoute(url: string): null | { kind: 'write' | 'edit'; params: Record<string, string> } {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    const r = u.searchParams.get('r');
    if (r === 'write' && u.searchParams.get('b')) return { kind: 'write', params: { b: u.searchParams.get('b')! } };
    if (r === 'edit' && u.searchParams.get('id')) return { kind: 'edit', params: { id: u.searchParams.get('id')! } };
  } catch { /* 무시 */ }
  return null;
}

interface NewImg { file: File; url: string }

/** 글꼴 CSS 를 한 번만 붙임 (에디터의 글꼴 고르기 · 결과 모양) */
function useFontAssets(a: { links: string[]; faces: string } | undefined) {
  useEffect(() => {
    if (!a || document.getElementById('or-ed-fonts')) return;
    const box = document.createElement('div'); box.id = 'or-ed-fonts'; box.hidden = true;
    a.links.forEach((u) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; document.head.appendChild(l); });
    if (a.faces) { const s = document.createElement('style'); s.textContent = a.faces; document.head.appendChild(s); }
    document.body.appendChild(box);
  }, [a]);
}
/** 바이트 → '4MB' */
const mb = (b: number) => (b >= 1048576 ? `${+(b / 1048576).toFixed(1)}MB` : `${Math.ceil(b / 1024)}KB`);
const LANG: Record<string, string> = { en: '영문', ja: '일문', ko: '한글' };
const emoMap = (packs: EmoPack[]) => {
  const m: Look['emo'] = {};
  packs.forEach((p) => { if (p.kind === 'img') p.items.forEach((it) => { if (it.id && it.src) m[it.id] = { src: it.src, size: p.size }; }); });
  return m;
};

export function WriteScreen({ url, api, nav }: Props) {
  const route = writeRoute(url)!;
  const [d, setD] = useState<Any>(null);
  const [err, setErr] = useState<ErrInfo | null>(null);
  const [keep, setKeep] = useState<boolean[]>([]);
  const [urls, setUrls] = useState('');
  const [added, setAdded] = useState<NewImg[]>([]);
  const [info, setInfo] = useState<Record<string, { t: string; d: string }>>({});   // 갤러리: 이미지마다 제목 · 설명 (키 = o<i> · u:<주소> · n:<미리보기 주소>)
  const [pv, setPv] = useState<string | null>(null);
  const pvInner = useInner(pv || '');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [emo, setEmo] = useState<Look['emo']>({});
  const [emoOpen, setEmoOpen] = useState(false);
  const emoCmd = useEmoCmd(api);   // 이모티콘 명령어 (/아니 …) — write/EmoCmd.tsx
  const [lookOn, setLookOn] = useState(() => { try { return localStorage.getItem('or-ed-look') !== '0'; } catch { return true; } });
  const ed = useRef<EdHandle>(null);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Any>(route.kind, null, route.params)
      .then((x) => { setD(x.ctx); setKeep((x.ctx.old_images || []).map(() => true)); setInfo(Object.fromEntries((x.ctx.old_images || []).map((im: Any, i: number) => ['o' + i, { t: im.t || '', d: im.d || '' }]))); nav.setTitle(x.ctx.board.name + ' · ' + (x.ctx.is_edit ? '글 수정' : '글쓰기')); })
      .catch((e) => { setErr(errOf(e)); nav.setTitle('글쓰기'); });
  }, [url]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadEmo(api).then((x) => { setEmo(emoMap(x.packs)); }).catch(() => {}); }, [api]);
  useFontAssets(d?.font_assets);
  useEffect(() => () => guard.set('write', null), []);   // 창이 닫히면 지킴 풂
  // 새로 고른 그림 미리보기 주소는 화면을 닫을 때 정리
  useEffect(() => () => added.forEach((a) => URL.revokeObjectURL(a.url)), []);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- 임시 저장: 쓰는 동안 이 브라우저에 (게시판 · 글마다 하나). 다시 열면 이어 쓸지 물음 ---------- */
  const dkey = 'or-draft:' + (route.kind === 'edit' ? 'e' + route.params.id : 'w' + route.params.b);
  const [draft, setDraft] = useState<{ t: string; c: string; at: number } | null>(null);
  const [edKey, setEdKey] = useState(0);              // 이어 쓰기 = 편집기를 새 내용으로 다시 그림
  const [initText, setInitText] = useState<string | null>(null);
  const dTimer = useRef(0);
  useEffect(() => {
    if (!d) return;
    try {
      const x = JSON.parse(localStorage.getItem(dkey) || 'null');
      if (x && typeof x.c === 'string' && (x.c.trim() || x.t) && x.c !== (d.form.content || '')) setDraft(x);
    } catch { /* 저장 없음 */ }
  }, [d, dkey]);
  useEffect(() => () => clearTimeout(dTimer.current), []);
  const keepDraft = () => {
    if (draft) return;   // 이어 쓸지 고르기 전에는 예전 임시 글을 덮어쓰지 않음
    clearTimeout(dTimer.current);
    dTimer.current = window.setTimeout(() => {
      const c = ed.current?.text() || '';
      const t = (form.current?.elements.namedItem('title') as HTMLInputElement | null)?.value || '';
      try { if (c.trim() || t.trim()) localStorage.setItem(dkey, JSON.stringify({ t, c, at: Date.now() })); } catch { /* 저장 못 함 */ }
    }, 1200);
  };
  /* ---------- 글자 수 (표기 글자는 빼고 셈) ---------- */
  const [count, setCount] = useState<[number, number]>([0, 0]);
  const cTimer = useRef(0);
  const recount = () => {
    clearTimeout(cTimer.current);
    cTimer.current = window.setTimeout(() => {
      const raw = ed.current?.text() || '';
      const plain = raw.replace(/\[html\][\s\S]*?\[\/html\]/g, '')
        .replace(/\[(?:\/?(?:b|i|u|s|font|fold|cols|col)(?:=[^\]]*)?|img:\d+[^\]]*|imgs:[^\]]*|emo:[a-f0-9]{12})\]/g, '')
        .replace(/^\s*(?:#{1,3}|[-*•]|\d{1,3}[.)]|>)\s+/gm, '').replace(/^\s*(?:-{3,}|\*{3,})\s*$/gm, '').replace(/\*\*|~~/g, '');
      const chars = (x: string) => Array.from(x).length;
      setCount([chars(plain.replace(/\n/g, '')), chars(plain.replace(/\s/g, ''))]);
    }, 150);
  };
  useEffect(() => { if (d) recount(); }, [d, edKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(cTimer.current), []);
  const dropDraft = () => { clearTimeout(dTimer.current); try { localStorage.removeItem(dkey); } catch { /* 무시 */ } };
  const resume = () => {
    if (!draft) return;
    setInitText(draft.c);
    setEdKey((k) => k + 1);
    const ti = form.current?.elements.namedItem('title') as HTMLInputElement | null;
    if (ti && draft.t) ti.value = draft.t;
    setDraft(null);
    guard.set('write', '작성 중인 글이 있습니다.');
  };

  if (err) return <div className="as-page"><ErrCard err={err} onClose={nav.close} /></div>;
  if (!d) return null;

  const old: Any[] = d.old_images || [];
  const kept = old.filter((_, i) => keep[i]);
  const urlList = urls.split(/\s+/).filter((u) => /^https:\/\//.test(u));
  const base = kept.length + urlList.length;
  // 에디터가 이미지를 가리키는 키: 남긴 옛 이미지 o<i> · 주소 u:<주소> · 새 파일 n:<미리보기 주소>. 번호는 지금 순서대로
  const imgs: Img[] = [...old.map((im, i) => ({ key: 'o' + i, src: im.src, on: !!keep[i] })).filter((x) => x.on), ...urlList.map((u) => ({ key: 'u:' + u, src: u })), ...added.map((a) => ({ key: 'n:' + a.url, src: a.url }))]
    .map((x, i) => ({ key: x.key, src: x.src, n: i + 1 }));

  /* ---------- 글자 다루기 (도구 막대) ---------- */
  const t = () => ed.current!.area()!;
  const sel = () => ({ a: t().selectionStart, b: t().selectionEnd, s: t().value.slice(t().selectionStart, t().selectionEnd) });
  const put = (text: string, a: number, b: number, sa?: number, sb?: number) => {
    const el = t(); el.focus(); el.setRangeText(text, a, b, 'end');
    if (sa != null && sb != null) el.setSelectionRange(a + sa, a + sb);
    el.dispatchEvent(new Event('input', { bubbles: true }));   // 글 블록 높이 다시 맞춤
  };
  const wrap = (open: string, close: string, hint = '') => { const s = sel(), x = s.s || hint; put(open + x + close, s.a, s.b, open.length, open.length + x.length); };
  const prefix = (mark: string) => {
    const el = t(), v = el.value, a = v.lastIndexOf('\n', el.selectionStart - 1) + 1;
    let b = v.indexOf('\n', el.selectionEnd); if (b < 0) b = v.length;
    const lines = v.slice(a, b).split('\n'); let n = 0;
    const num = mark === '1. ';
    const all = lines.every((l) => (num ? /^\d+[.)]\s/.test(l) : l.indexOf(mark) === 0));
    const out = lines.map((l) => (all ? (num ? l.replace(/^\d+[.)]\s/, '') : l.slice(mark.length)) : (num ? ++n + '. ' : mark) + l)).join('\n');
    put(out, a, b, 0, out.length);
  };
  /** 줄 머리 제목 표시: 이미 같은 단계면 지우고, 다른 단계면 바꿈 */
  const heading = (n: number) => {
    const el = t(), v = el.value, a = v.lastIndexOf('\n', el.selectionStart - 1) + 1;
    let b = v.indexOf('\n', el.selectionEnd); if (b < 0) b = v.length;
    const mark = '#'.repeat(n) + ' ';
    const lines = v.slice(a, b).split('\n');
    const all = lines.every((l) => l.startsWith(mark));
    const out = lines.map((l) => { const bare = l.replace(/^#{1,3}\s+/, ''); return all ? bare : mark + bare; }).join('\n');
    put(out, a, b, 0, out.length);
  };
  const block = (open: string, close: string, hint: string) => {
    const s = sel(), v = t().value;
    const pre = s.a > 0 && v[s.a - 1] !== '\n' ? '\n' : '', post = s.b < v.length && v[s.b] !== '\n' ? '\n' : '';
    const x = s.s || hint;
    put(pre + open + '\n' + x + '\n' + close + post, s.a, s.b, pre.length + open.length + 1, pre.length + open.length + 1 + x.length);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (emoCmd.keyDown(e)) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); wrap('[b]', '[/b]'); }
    else if (k === 'i') { e.preventDefault(); wrap('[i]', '[/i]'); }
    else if (k === 'u') { e.preventDefault(); wrap('[u]', '[/u]'); }
    else if (k === 'enter') { e.preventDefault(); form.current?.requestSubmit(); }
  };

  /* ---------- 이미지 ---------- */
  const addFiles = (list: FileList | File[]) => {
    const all = Array.from(list).filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
    // 한 장 한도를 넘는 그림은 미리 빼고 알림 (저장할 때 실패하지 않게)
    const big = all.filter((f) => d?.img_bytes && f.size > d.img_bytes);
    if (big.length) window.UI?.toast?.(`${big.map((f) => f.name).slice(0, 2).join(', ')}${big.length > 2 ? ` 외 ${big.length - 2}장` : ''}: 한 장 ${d.img_size} 를 넘어 뺐습니다.`, false);
    const files = all.filter((f) => !big.includes(f));
    if (!files.length) return;
    const add = files.map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    setAdded((x) => [...x, ...add]);
    // 일반 게시판은 커서 자리에 한 장씩 이미지 블록 (크기 · 정렬을 따로). 로드비는 글 아래에 저절로 묶여 나옴
    if (!d.is_timeline && !d.is_gallery) ed.current?.insert(add.map((a) => 'n:' + a.url));   // 갤러리는 글에 넣지 않고 슬라이드로
  };
  const dropZone = {
    onDragOver: (e: React.DragEvent) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); setDrag(true); } },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); },
  };

  /* ---------- 미리보기: 서버와 똑같이 그린 결과 (새 그림은 화면에서 바꿔 끼움) ---------- */
  const preview = async () => {
    if (pv !== null) { setPv(null); return; }
    const fd = new FormData();
    fd.append('csrf', d.csrf); fd.append('content', ed.current?.text() || '');
    fd.append('images', JSON.stringify([...kept.map((i) => i.src), ...urlList, ...added.map((_, i) => 'new:' + i)]));
    const html = await fetch(d.preview_url, { method: 'POST', body: fd, credentials: 'same-origin' }).then((r) => r.text()).catch(() => '');
    const box = document.createElement('div'); box.innerHTML = html;
    box.querySelectorAll<HTMLImageElement>('img[src*="#new"]').forEach((im) => { const i = +im.getAttribute('src')!.split('#new')[1] - base; if (added[i]) im.src = added[i].url; });
    setPv(box.innerHTML);
  };

  /* ---------- 저장 ---------- */
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const body = ed.current?.text() || '';
    if (!body.trim() && !((d.is_timeline || d.is_gallery) && (kept.length || urlList.length || added.length))) { window.UI?.toast?.(d.is_gallery ? '이미지를 한 장 이상 넣어 주십시오.' : '내용을 입력해 주십시오.', false); return; }
    const fd = new FormData(form.current!);
    fd.set('content', body);
    if (d.is_gallery) fd.set('img_info', JSON.stringify(imgs.map((x) => info[x.key] || { t: '', d: '' })));   // 저장 순서(남긴 것 → 주소 → 새 파일)대로
    added.forEach((a) => fd.append('img_files[]', a.file));
    // 서버가 한 번에 받는 크기를 넘으면 보내기 전에 알림 (넘으면 서버가 내용을 통째로 버림)
    const total = added.reduce((n, a) => n + a.file.size, 0) + body.length * 3;
    if (d.post_bytes && total > d.post_bytes * 0.95) { window.UI?.toast?.(`새 그림이 모두 ${mb(total)}로, 이 서버가 한 번에 받는 ${mb(d.post_bytes)}를 넘습니다. 그림 수를 줄이거나 나눠서 올려 주십시오.`, false); return; }
    setBusy(true);
    try {
      const r = await api<Any>(route.kind, fd, route.params);
      guard.set('write', null);
      dropDraft();
      window.UI?.toast?.('저장했습니다.', true);
      forget('b:');           // 목록·글 기억 지움
      nav.refreshBelow();
      // 새 글: 이 화면이 저장한 글 화면으로 바뀜 / 수정: 닫고 아래(글·목록)가 바뀐 내용으로
      if (route.kind === 'edit') nav.close(); else nav.setUrl(r.url);
    } catch (x) {
      window.UI?.toast?.(String((x as Error).message), false);
    } finally { setBusy(false); }
  };

  let fonts: Any[] = [];
  try { fonts = JSON.parse(d.js_fonts || '[]'); } catch { /* 무시 */ }
  const look: Look = { fonts: Object.fromEntries(fonts.map((f) => [f.id, f.family || f.name])), emo, on: lookOn };
  const cat = (f: Any) => (f.langs && !f.langs.includes('ko') ? ' · ' + f.langs.map((l: string) => LANG[l] || l).join('/') + '만' : '');
  return (
    <div className="as-page">
      <form ref={form} className={'form wr' + (d.is_timeline ? ' wr-tl' : '')} onSubmit={save} onInput={(e) => { guard.set('write', '작성 중인 글이 있습니다.'); keepDraft(); recount(); const tg = e.target as HTMLElement; if (tg instanceof HTMLTextAreaElement && tg.classList.contains('be-text')) emoCmd.check(tg); }}>
        <input type="hidden" name="csrf" value={d.csrf} />
        {draft && (
          <p className="flash wr-draft"><i className="ph ph-clock-counter-clockwise" />
            <span>임시 저장된 글이 있습니다. <time>{new Date(draft.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time> · 새로 올린 그림은 다시 넣어야 합니다.</span>
            <button type="button" className="pt" onClick={resume}>이어 쓰기</button>
            <button type="button" className="ghost" onClick={() => { dropDraft(); setDraft(null); }}>버리기</button></p>
        )}
        {d.need_name && <label>이름 <input name="author_name" defaultValue={d.form.author_name} maxLength={20} required /></label>}
        {d.is_timeline ? <input type="hidden" name="title" defaultValue={d.form.title} />
          : <label>제목 <input name="title" defaultValue={d.form.title} maxLength={200} required /></label>}

        <div className={'wr-main' + (d.is_gallery ? ' wr-gal' : '')}>
          {d.allow_images && d.is_gallery && (
            <section className={'wr-box wr-gl' + (drag ? ' drag' : '')} {...dropZone}>
              <span className="lbl">IMAGES · 최대 {d.img_max}장 · 한 장 {d.img_size}{d.post_bytes ? ` · 한 번에 ${mb(d.post_bytes)}` : ''} · 한 장 이상 필요</span>
              {/* 한 장마다 이미지 제목 · 설명 (비워도 됨). 글 보기에서 슬라이드 아래에 나옴 */}
              <ol className="wr-gl-list">
                {[...old.map((im, i) => ({ key: 'o' + i, src: im.thumb || im.src, old: i })), ...urlList.map((u) => ({ key: 'u:' + u, src: u, old: -1 })), ...added.map((a) => ({ key: 'n:' + a.url, src: a.url, old: -1 }))].map((x) => {
                  const on = x.old < 0 || !!keep[x.old], no = on ? imgs.findIndex((m) => m.key === x.key) + 1 : 0, v = info[x.key] || { t: '', d: '' };
                  const set = (k: 't' | 'd', val: string) => setInfo((m) => ({ ...m, [x.key]: { ...(m[x.key] || { t: '', d: '' }), [k]: val } }));
                  return (
                    <li className={'wr-gl-i' + (on ? '' : ' off')} key={x.key}>
                      <span className="wr-gl-th"><img src={x.src} alt="" loading="lazy" /><span className="tag ink wr-no">{no || '–'}</span></span>
                      <span className="wr-gl-f">
                        <input value={v.t} maxLength={80} placeholder="이미지 제목 (비워도 됨)" aria-label="이미지 제목" disabled={!on} onChange={(e) => set('t', e.target.value)} />
                        <textarea value={v.d} maxLength={500} rows={2} placeholder="이미지 설명 (비워도 됨)" aria-label="이미지 설명" disabled={!on} onChange={(e) => set('d', e.target.value)} />
                        <span className="wr-gl-ctl">
                          {x.old >= 0
                            ? <label className="check"><input type="checkbox" name="img_keep[]" value={x.old} checked={on} onChange={(e) => setKeep((k) => k.map((q, j) => (j === x.old ? e.target.checked : q)))} /> 남기기</label>
                            : x.key.startsWith('n:') && <button type="button" className="ghost danger" onClick={() => { const u = x.key.slice(2); URL.revokeObjectURL(u); setAdded((a) => a.filter((q) => q.url !== u)); }}><i className="ph ph-x" /> 빼기</button>}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <button type="button" className="wr-drop" onClick={() => picker.current?.click()}><i className="ph ph-images-square" /><span>이미지 고르기 · 끌어다 놓기<small>여러 장 한 번에 · 저장할 때 함께 올라감</small></span></button>
              <input ref={picker} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
              <details className="fold wr-urls"><summary className="lbl"><i className="ph ph-link" /> 이미지 주소로 넣기</summary>
                <textarea name="img_urls" rows={2} placeholder="https://… (한 줄에 하나)" value={urls} onChange={(e) => setUrls(e.target.value)} /></details>
            </section>
          )}
          {d.allow_images && !d.is_gallery && (
            <section className={'wr-box wr-img' + (drag ? ' drag' : '')} {...dropZone}>
              <span className="lbl">IMAGES · 최대 {d.img_max}장 · 한 장 {d.img_size}{d.post_bytes ? ` · 한 번에 ${mb(d.post_bytes)}` : ''}{d.images_required && ' · 한 장 이상 필요'}</span>
              <div className="wr-thumbs">
                {old.map((im, i) => (
                  <label className="wr-thumb" key={im.src}>
                    <img src={im.src} alt="" loading="lazy" title="누르면 글에 넣기" onClick={(e) => { if (!keep[i] || d.is_timeline) return; e.preventDefault(); ed.current?.insert(['o' + i]); }} />
                    <span className="tag ink wr-no">{keep[i] ? old.slice(0, i + 1).filter((_, j) => keep[j]).length : '–'}</span>
                    <span className="check"><input type="checkbox" name="img_keep[]" value={i} checked={!!keep[i]} onChange={(e) => setKeep((k) => k.map((v, j) => (j === i ? e.target.checked : v)))} /> 남기기</span>
                  </label>
                ))}
                {added.map((a, i) => (
                  <span className="wr-thumb wr-new" key={a.url} title={`${base + i + 1}번 · 누르면 글에 넣기`} onClick={() => { if (!d.is_timeline) ed.current?.insert(['n:' + a.url]); }}>
                    <img src={a.url} alt="" /><span className="tag ink wr-no">{base + i + 1}</span>
                    <button type="button" className="sq danger wr-x" title="빼기" onClick={(e) => { e.stopPropagation(); URL.revokeObjectURL(a.url); setAdded((x) => x.filter((_, j) => j !== i)); }}><i className="ph ph-x" /></button>
                  </span>
                ))}
              </div>
              <button type="button" className="wr-drop" onClick={() => picker.current?.click()}><i className="ph ph-images-square" /><span>이미지 고르기 · 끌어다 놓기<small>여러 장 한 번에 · 저장할 때 함께 올라감</small></span></button>
              <input ref={picker} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
              <details className="fold wr-urls"><summary className="lbl"><i className="ph ph-link" /> 이미지 주소로 넣기</summary>
                <textarea name="img_urls" rows={2} placeholder="https://… (한 줄에 하나)" value={urls} onChange={(e) => setUrls(e.target.value)} /></details>
            </section>
          )}

          <div className="wr-ed">
            <label className="wr-ed-l">{d.is_gallery ? '글 (비워도 됨)' : '내용'} <small className="muted">최대 {d.max_size}</small></label>
            <div className="ed-bar" role="toolbar" aria-label="글 꾸미기">
              <B ic="text-b" t="굵게 (Ctrl+B)" on={() => wrap('[b]', '[/b]')} />
              <B ic="text-italic" t="기울임 (Ctrl+I)" on={() => wrap('[i]', '[/i]')} />
              <B ic="text-underline" t="밑줄 (Ctrl+U)" on={() => wrap('[u]', '[/u]')} />
              <B ic="text-strikethrough" t="취소선" on={() => wrap('[s]', '[/s]')} />
              {fonts.length > 0 && (
                <select className="ed-font" aria-label="글꼴" title="글꼴 (고른 글자에). 한글이 없는 글꼴은 한글만 본문 글꼴로 나옴" value="" onChange={(e) => { if (e.target.value) wrap(`[font=${e.target.value}]`, '[/font]', '글자'); }}>
                  <option value="">글꼴</option>{fonts.map((f: Any) => <option key={f.id} value={f.id} style={{ fontFamily: `"${f.family}"` }}>{f.name}{cat(f)}</option>)}
                </select>)}
              <span className="ed-pop-wrap">
                <B ic="smiley" t="이모티콘" on={() => setEmoOpen(!emoOpen)} cls={emoOpen ? 'on' : ''} />
                {emoOpen && (
                  <div className="ed-pop" onKeyDown={(e) => { if (e.key === 'Escape') setEmoOpen(false); }}>
                    <div className="ed-pop-h"><span className="lbl">EMOTICON</span><button type="button" className="sq ghost" title="닫기" onClick={() => setEmoOpen(false)}><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
                    <EmojiPalette api={api} onPacks={(p) => { setEmo(emoMap(p)); emoCmd.setPacks(p); }} onPick={(x) => { const s = sel(); put(x, s.a, s.b); }} />
                  </div>
                )}
              </span>
              <span className="ed-sep" aria-hidden="true" />
              <B ic="list-bullets" t="글머리 목록" on={() => prefix('- ')} />
              <B ic="list-numbers" t="번호 목록" on={() => prefix('1. ')} />
              <B ic="quotes" t="인용" on={() => prefix('> ')} />
              <B ic="text-h-one" t="제목 (# )" on={() => heading(1)} />
              <B ic="text-h-two" t="소제목 (## )" on={() => heading(2)} />
              <B ic="text-h-three" t="작은 제목 (### )" on={() => heading(3)} />
              <select className="ed-font ed-mark" aria-label="밑줄 효과" title="밑줄 효과 (고른 글자에)" value="" onChange={(e) => { const v = e.target.value; if (v) wrap(`[${v}]`, `[/${v}]`, '강조할 문장'); }}>
                <option value="">밑줄 효과</option>
                <option value="hl">형광펜</option>
                <option value="u2">빨간 두 줄</option>
                <option value="pa">( 괄호 )</option>
                <option value="sq">[ 대괄호 ]</option>
              </select>
              <B ic="minus" t="구분선 (---)" on={() => { const s = sel(), v = t().value; const pre = s.a > 0 && v[s.a - 1] !== '\n' ? '\n' : ''; put(pre + '---\n', s.a, s.b); }} />
              <span className="ed-sep" aria-hidden="true" />
              <B ic="caret-circle-down" t="접기·펼치기" label="접기" on={() => { const x = prompt('접기 제목 (누르면 펼쳐지는 글자)', '더 보기'); if (x !== null) block(`[fold=${x.replace(/[\]\n]/g, '')}]`, '[/fold]', '숨길 내용'); }} />
              <B ic="link-simple" t="링크 (https 주소는 그대로 써도 링크가 됨)" on={() => { const u = prompt('주소 (https://…)', 'https://'); if (u && /^https:\/\//.test(u)) { const s = sel(); put((s.s ? s.s + ' ' : '') + u, s.a, s.b); } }} />
              <B ic="code" t="HTML (허용한 태그만 남음)" label="HTML" on={() => block('[html]', '[/html]', '<p>HTML</p>')} />
              {d.allow_images && !d.is_gallery && <><span className="ed-sep" aria-hidden="true" /><B ic="image-square" t="이미지 넣기" label="이미지" on={() => picker.current?.click()} /></>}
              <B ic="text-aa" t="글 블록을 결과 모양으로 보기 (누르면 표기 글자로 고침)" label="모양" on={() => { const v = !lookOn; setLookOn(v); try { localStorage.setItem('or-ed-look', v ? '1' : '0'); } catch { /* 무시 */ } }} cls={'ed-lookb' + (lookOn ? ' on' : '')} />
              <B ic="eye" t="미리보기" label="미리보기" on={preview} cls={'ed-pvb' + (pv !== null ? ' on' : '')} />
            </div>
            <div hidden={pv !== null}>
              <Suspense fallback={<div className="be-wait"><i className="ph ph-circle-notch adm-spin" /> 편집기를 불러오는 중…</div>}>
                <BlockEditor key={edKey} handle={ed} look={look} init={initText ?? (d.form.content || '')} imgs={imgs} allowImages={!!d.allow_images && !d.is_timeline && !d.is_gallery} onKeys={keys}
                  initKeyOf={(n) => (n >= 1 && n <= old.length ? 'o' + (n - 1) : null)} onFiles={(f) => addFiles(f)} />
              </Suspense>
            </div>
            {pv !== null && <div className="ed-pv post" dangerouslySetInnerHTML={pvInner} />}
            {emoCmd.view}
            {d.is_bbs && <SideImg cur={d.form.side} />}
            {d.is_bbs && <label className="wr-src"><span className="lbl">추가 텍스트</span><input name="src" defaultValue={d.form.src || ''} maxLength={120} placeholder="출처·저자 등" /></label>}
            <p className="ed-count lbl" aria-live="off">공백 포함 <b>{count[0].toLocaleString()}</b>자 · 공백 제외 <b>{count[1].toLocaleString()}</b>자</p>
          </div>
        </div>

        <div className="actions">
          <button type="button" className="ghost" onClick={() => nav.close()}>취소</button>
          <button className="pt" type="submit" disabled={busy}><i className={'ph ' + (busy ? 'ph-circle-notch' : 'ph-floppy-disk')} />{busy ? '저장 중…' : '저장'}</button>
        </div>
      </form>
    </div>
  );
}

function B({ ic, t, on, label, cls }: { ic: string; t: string; on: () => void; label?: string; cls?: string }) {
  return (
    <button type="button" className={'ghost ed-b' + (label ? '' : ' sq') + (cls ? ' ' + cls : '')} title={t} onClick={on}>
      <i className={'ph ph-' + ic} />{label ? <span className="ed-bl">{label}</span> : <span className="sr">{t}</span>}
    </button>
  );
}

/** 긴 글 옆 그림: 본문 왼쪽 아래에 세로로 (가로 그림은 돌려서). 고를 때 바로 미리보기 */
function SideImg({ cur }: { cur?: { thumb: string; rot: boolean; ar: number } | null }) {
  const [pv, setPv] = useState<{ url: string; rot: boolean; ar: number } | null>(cur ? { url: cur.thumb, rot: cur.rot, ar: cur.ar } : null);
  const [del, setDel] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (pv?.url.startsWith('blob:')) URL.revokeObjectURL(pv.url); }, [pv]);
  const pick = (f?: File) => {
    if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => { const w = im.naturalWidth, h = im.naturalHeight; setPv({ url, rot: w > h, ar: Math.min(3, Math.max(1, Math.max(w, h) / Math.max(1, Math.min(w, h)))) }); setDel(false); };
    im.src = url;
  };
  const clear = () => { if (file.current) file.current.value = ''; setPv(null); setDel(true); };
  return (
    <div className="wr-side">
      <span className="lbl">옆 그림</span>
      <div className="wr-side-row">
        {pv && <figure className={'lw-fig' + (pv.rot ? ' rot' : '')} style={{ ['--ar' as string]: pv.ar }}><img src={pv.url} alt="" /></figure>}
        <div className="wr-side-ctl">
          <label className="btn ghost"><i className="ph ph-image" /> {pv ? '바꾸기' : '고르기'}
            <input ref={file} type="file" name="side_file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr" onChange={(e) => pick(e.target.files?.[0])} /></label>
          {pv && <button type="button" className="btn ghost" onClick={clear}><i className="ph ph-x" /> 지우기</button>}
          <input type="hidden" name="side_del" value={del ? '1' : ''} />
          <span className="sub small">본문 왼쪽 아래에 세로로 들어갑니다. 가로 그림은 돌려서 넣습니다.</span>
        </div>
      </div>
    </div>
  );
}
