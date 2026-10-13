import { useEffect, useRef, useState } from 'react';
import type { Api } from '../api';

/*
 * 이모티콘 팔레트 (core/emoji.php)
 * - 글쓰기 에디터: 팔레트를 골라 누르면 넣음 (그림 = [emo:id] 표기, 글자 = 그 글자 그대로)
 * - 관리자: 같은 화면에서 새 팔레트 · 그림 올리기 · 글자 더하기 · 지우기 (관리 > 사이트 설정에도 같은 화면)
 * - 명령어: 항목마다 /아니 같은 명령어를 정하면 글쓰기에서 그 명령어를 쳐서 넣음 (팔레트는 목록 보기용). 고치기 상태에서 각 칸 아래에 입력
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface EmoItem { id?: string; f?: string; src?: string; t?: string; c?: string }
/** 명령어 목록: 명령어 → 넣을 글자 ([emo:id] 또는 글자 이모티콘) */
export interface EmoCmd { c: string; insert: string; src?: string; t?: string }
export function emoCmds(packs: EmoPack[]): EmoCmd[] {
  const out: EmoCmd[] = [];
  packs.forEach((p) => p.items.forEach((it) => { if (it.c) out.push({ c: it.c, insert: p.kind === 'img' ? `[emo:${it.id}]` : it.t || '', src: it.src, t: it.t }); }));
  return out;
}
export interface EmoPack { id: string; name: string; kind: 'img' | 'text'; size: 's' | 'm' | 'l'; items: EmoItem[] }
interface EmoData { packs: EmoPack[]; sizes: Record<string, string>; admin: boolean }

const toast = (m: string, ok?: boolean) => { if (m) window.UI?.toast?.(m, ok); };
let memo: Promise<EmoData> | null = null;
/** 팔레트 목록 (한 화면에서 한 번만 받음, 고치면 새로) */
export function loadEmo(api: Api, fresh = false): Promise<EmoData> {
  if (!memo || fresh) { memo = api<EmoData>('emo_data'); memo.catch(() => { memo = null; }); }
  return memo;
}

export function EmojiPalette({ api, onPick, onPacks, manage = false }: { api: Api; onPick?(insert: string, item: EmoItem, pack: EmoPack): void; onPacks?(p: EmoPack[]): void; manage?: boolean }) {
  const [d, setD] = useState<EmoData | null>(null);
  const [cur, setCur] = useState('');
  const [edit, setEdit] = useState(manage);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<null | { name: string; kind: 'img' | 'text'; size: string }>(null);
  const [lines, setLines] = useState('');
  const file = useRef<HTMLInputElement>(null);

  // 열 때마다 새로 받음 (다른 화면에서 등록한 것도 보이게)
  useEffect(() => { loadEmo(api, true).then((x) => { setD(x); onPacks?.(x.packs); setCur((c) => c || x.packs[0]?.id || ''); }).catch((e) => toast(String(e.message || e), false)); }, [api]);   // eslint-disable-line react-hooks/exhaustive-deps
  const p = d?.packs.find((x) => x.id === cur) || null;

  const call = async (a: string, body: Record<string, string> | FormData) => {
    setBusy(true);
    try {
      const r = await api<{ packs: EmoPack[] }>(a, body);
      memo = Promise.resolve({ ...(d as EmoData), packs: r.packs });
      setD((x) => (x ? { ...x, packs: r.packs } : x));
      onPacks?.(r.packs);
      return r.packs;
    } catch (e) { toast(String((e as Error).message), false); return null; } finally { setBusy(false); }
  };
  const newPack = async () => {
    if (!form || !form.name.trim()) return;
    const before = new Set(d?.packs.map((x) => x.id));
    const r = await call('emo_pack', { name: form.name, kind: form.kind, size: form.size });
    if (r) { const n = r.find((x) => !before.has(x.id)); if (n) setCur(n.id); setForm(null); }
  };
  const upload = (fl: FileList) => {
    if (!p) return;
    const fd = new FormData(); fd.append('id', p.id);
    Array.from(fl).forEach((f) => fd.append('files[]', f));
    call('emo_upload', fd);
  };

  if (!d) return <div className="emo"><small className="muted">이모티콘을 불러오는 중…</small></div>;
  const admin = d.admin;
  return (
    <div className={'emo' + (edit ? ' emo-edit' : '')}>
      <div className="emo-tabs" role="tablist" aria-label="팔레트">
        {d.packs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === cur} className={'emo-tab' + (x.id === cur ? ' on' : '')} onClick={() => { setCur(x.id); setForm(null); }}
            title={x.name}>{x.kind === 'img' && x.items[0]?.src ? <img src={x.items[0].src} alt="" /> : x.kind === 'text' ? <i className="ph ph-text-aa" /> : <i className="ph ph-smiley" />}<span>{x.name}</span></button>
        ))}
        {admin && <button type="button" className={'emo-tab emo-new' + (form ? ' on' : '')} title="새 팔레트" onClick={() => setForm(form ? null : { name: '', kind: 'img', size: 's' })}><i className="ph ph-plus" /><span>새 팔레트</span></button>}
        {admin && !manage && <button type="button" className={'emo-tab emo-gear' + (edit ? ' on' : '')} title="팔레트 고치기" aria-pressed={edit} onClick={() => setEdit(!edit)}><i className="ph ph-pencil-simple" /><span className="sr">고치기</span></button>}
      </div>

      {form && (
        <div className="emo-form">
          <input value={form.name} maxLength={20} placeholder="팔레트 이름" aria-label="팔레트 이름" autoFocus onChange={(e) => setForm({ ...form, name: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); newPack(); } }} />
          <select value={form.kind} aria-label="종류" onChange={(e) => setForm({ ...form, kind: e.target.value as 'img' | 'text' })}>
            <option value="img">그림 이모티콘</option><option value="text">글자 이모티콘</option></select>
          {form.kind === 'img' && <select value={form.size} aria-label="크기" onChange={(e) => setForm({ ...form, size: e.target.value })}>
            {Object.entries(d.sizes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          <button type="button" className="pt" disabled={busy || !form.name.trim()} onClick={newPack}><i className="ph ph-plus" />만들기</button>
        </div>
      )}

      {!form && !p && <p className="muted small">{admin ? '아직 팔레트가 없습니다.' : '아직 등록된 이모티콘이 없습니다.'}</p>}
      {!form && p && (
        <>
          <div className={'emo-grid emo-' + p.kind}>
            {p.items.map((it, n) => (
              <span key={(it.id || it.t || '') + n} className="emo-it">
                <button type="button" className="emo-b" title={(it.c ? it.c + ' · ' : '') + (p.kind === 'img' ? '넣기' : it.t)} onClick={() => onPick?.(p.kind === 'img' ? `[emo:${it.id}]` : it.t || '', it, p)} disabled={!onPick}>
                  {p.kind === 'img' ? <img src={it.src} alt="" loading="lazy" /> : <span>{it.t}</span>}
                </button>
                {edit && admin ? <input className="emo-c" defaultValue={it.c || ''} key={it.c || ''} placeholder="/명령어" aria-label="명령어" maxLength={21} disabled={busy}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v !== (it.c || '')) call('emo_cmd', { id: p.id, n: String(n), c: v }).then((r) => { if (!r) e.target.value = it.c || ''; }); }} />
                  : it.c && <small className="emo-cmd">{it.c}</small>}
                {edit && admin && <button type="button" className="emo-x" title="지우기" disabled={busy} onClick={() => { if (confirm('이 이모티콘을 지우시겠습니까? 이미 쓴 글에서도 보이지 않게 됩니다.')) call('emo_item_del', { id: p.id, n: String(n) }); }}><i className="ph ph-x" /><span className="sr">지우기</span></button>}
              </span>
            ))}
            {!p.items.length && <small className="muted">비어 있습니다</small>}
          </div>
          {edit && admin && (
            <div className="emo-add">
              {p.kind === 'img' ? (
                <>
                  <button type="button" className="ghost" disabled={busy} onClick={() => file.current?.click()}><i className={'ph ' + (busy ? 'ph-circle-notch adm-spin' : 'ph-upload-simple')} />그림 올리기 (여러 장)</button>
                  <input ref={file} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} />
                  <small className="muted">PNG · GIF · WEBP · JPG, 512KB · 512px 이하</small>
                </>
              ) : (
                <>
                  <textarea rows={2} value={lines} placeholder={'한 줄에 하나\n(｡•̀ᴗ-)✧'} aria-label="글자 이모티콘" onChange={(e) => setLines(e.target.value)} />
                  <button type="button" className="ghost" disabled={busy || !lines.trim()} onClick={async () => { if (await call('emo_text', { id: p.id, lines })) setLines(''); }}><i className="ph ph-plus" />더하기</button>
                </>
              )}
              <span className="grow" />
              {p.kind === 'img' && <select value={p.size} aria-label="보이는 크기" disabled={busy} onChange={(e) => call('emo_pack', { id: p.id, name: p.name, size: e.target.value })}>
                {Object.entries(d.sizes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
              <button type="button" className="sq ghost" title="앞으로" disabled={busy} onClick={() => call('emo_move', { id: p.id, dir: '-1' })}><i className="ph ph-caret-left" /><span className="sr">앞으로</span></button>
              <button type="button" className="sq ghost" title="뒤로" disabled={busy} onClick={() => call('emo_move', { id: p.id, dir: '1' })}><i className="ph ph-caret-right" /><span className="sr">뒤로</span></button>
              <button type="button" className="ghost danger" disabled={busy} onClick={async () => {
                if (!confirm(`'${p.name}' 팔레트를 지우시겠습니까? 안의 그림도 지워집니다.`)) return;
                const r = await call('emo_pack_del', { id: p.id }); if (r) setCur(r[0]?.id || '');
              }}><i className="ph ph-trash" />팔레트 지우기</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
