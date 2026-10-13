import { useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '../api';
import { useEmoCmd } from '../write/EmoCmd';

/* 게시판 화면 공용 — 서버(page_board · page_post)가 화면에 넘기던 데이터를 그대로 받아 같은 클래스로 그림 (스킨 CSS 가 그대로 적용됨) */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Any = any;

/** 화면 안의 링크·이동을 앱에 맡김 (새 창으로 쌓기 · 같은 화면에서 쪽 넘기기 · 다시 받기) */
export interface Nav {
  open(url: string, title?: string): void;     // 위에 새 화면
  goto(url: string): void;                      // 이 화면을 다른 쪽으로 (쪽 번호 · 캐릭터 바꾸기)
  reload(): void;                               // 이 화면 데이터 다시 받기
  close(): void;                                // 이 화면 닫기
  refreshBelow(): void;                         // 아래 화면(목록)도 다음에 다시 받게
  api: Api;
}

/** 서버가 만든 HTML (본문 등 — 서버에서 이미 안전하게 거른 것만).
 *  React 19 는 dangerouslySetInnerHTML 객체가 바뀌면 같은 내용이어도 다시 넣으므로, 내용이 바뀔 때만 새 객체 */
export function useInner(html: string) { return useMemo(() => ({ __html: html || '' }), [html]); }
export function Html({ html, className, tag = 'div' }: { html: string; className?: string; tag?: 'div' | 'span' }) {
  const T = tag, inner = useInner(html);
  return <T className={className} dangerouslySetInnerHTML={inner} />;
}

/** 게시판 유형별 CSS (스킨의 boards/<유형>/style.css) 를 한 번만 */
export function useCss(href?: string | null) {
  useEffect(() => {
    if (!href || document.querySelector(`link[data-or-css="${href}"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; l.dataset.orCss = href;
    document.head.appendChild(l);
  }, [href]);
}

export function Pager({ p }: { p: Any }) {
  if (!p || !p.show) return null;
  return (
    <nav className="pager">
      {p.prev && <a href={p.prev}>‹</a>}
      {p.pages.map((x: Any) => (x.current ? <b key={x.number}>{x.number}</b> : <a key={x.number} href={x.url}>{x.number}</a>))}
      {p.next && <a href={p.next}>›</a>}
    </nav>
  );
}

/** 글쓰기: 창 위 도구 줄로 옮김 (Sheet · boardTools). 팩 화면(view.js)이 부르는 이름이라 남겨 둠 */
export function WriteBtn(_p: { c: Any }) {
  return null;
}

/** 글 아래: 목록 · 수정 · 삭제 + 덧글 */
export function PostActions({ c, nav }: { c: Any; nav: Nav }) {
  const del = async () => {
    if (!confirm('이 글을 삭제하시겠습니까?')) return;
    try {
      await nav.api('delete', { csrf: c.csrf }, { id: String(c.post.id) });
      window.UI?.toast?.('글을 삭제했습니다.', true);
      nav.refreshBelow(); nav.close();
    } catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };
  return (
    <>
      <div className="actions">
        <a className="btn ghost" href={c.board.url}><i className="ph ph-list" />목록</a>
        {c.can_edit && <>
          <a className="btn ghost" href={c.edit_url}><i className="ph ph-pencil-simple" />수정</a>
          <button type="button" className="danger" onClick={del}><i className="ph ph-trash" />삭제</button>
        </>}
      </div>
      {c.comments && <Comments init={c.comments} nav={nav} />}
    </>
  );
}

/** 덧글 · 답글 (답글을 누르면 입력 칸이 그 덧글 밑으로). 보내면 목록을 새로 받아 그 자리에서 바뀜 */
export function Comments({ init, nav, compact }: { init: Any; nav: Nav; compact?: boolean }) {
  const [c, setC] = useState<Any>(init);
  const [reply, setReply] = useState<{ id: number; name: string } | null>(null);
  const [editId, setEditId] = useState<number | null>(null);   // 고치는 중인 덧글
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const emoCmd = useEmoCmd(nav.api);   // 이모티콘 명령어 (/아니 …)
  useEffect(() => setC(init), [init]);

  const send = async (fields: Record<string, string>) => {
    setBusy(true);
    try {
      const d = await nav.api<Any>('comment', { csrf: c.csrf, ...fields }, { id: String(c.pid) });
      setC(d.comments);
      return true;
    } catch (e) {
      window.UI?.toast?.(String((e as Error).message), false);
      return false;
    } finally { setBusy(false); }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = form.current!;
    const data: Record<string, string> = { do: 'add', body: (f.elements.namedItem('body') as HTMLTextAreaElement).value, parent: reply ? String(reply.id) : '' };
    if (c.need_name) {
      data.author_name = (f.elements.namedItem('author_name') as HTMLInputElement).value;
      data.pw = (f.elements.namedItem('pw') as HTMLInputElement).value;
      data.homepage = (f.elements.namedItem('homepage') as HTMLInputElement).value;   // 함정 칸 (사람은 비워 둠)
    }
    if (await send(data)) { f.reset(); setReply(null); }
  };
  const remove = async (id: number, pw?: string) => {
    if (pw === undefined && !confirm('이 덧글을 지우시겠습니까?')) return;
    await send({ do: 'del', cid: String(id), ...(pw !== undefined ? { pw } : {}) });
  };

  const formEl = c.can_write ? (
    <form ref={form} className="cmt-f" onSubmit={add} key="f">
      {reply && <p className="cmt-re lbl"><i className="ph ph-arrow-bend-down-right" /> <span>{reply.name}</span> 님에게 답글
        <button type="button" className="ghost sq" title="답글 취소" onClick={() => setReply(null)}><i className="ph ph-x" /><span className="sr">답글 취소</span></button></p>}
      {c.need_name && <label className="hp-f" aria-hidden="true">홈페이지 <input name="homepage" tabIndex={-1} autoComplete="off" /></label>}
      {c.need_name && <div className="cmt-who"><input name="author_name" maxLength={20} placeholder="이름" aria-label="이름" required autoComplete="nickname" />
        <input type="password" name="pw" minLength={4} maxLength={100} placeholder="비밀번호 (지울 때 씀)" aria-label="비밀번호" required autoComplete="new-password" /></div>}
      <textarea name="body" rows={3} maxLength={c.max} placeholder="덧글 (/명령어로 이모티콘)" aria-label="덧글" required
        onInput={(e) => emoCmd.check(e.currentTarget)} onBlur={() => window.setTimeout(emoCmd.close, 150)}
        onKeyDown={(e) => { if (emoCmd.keyDown(e)) return; if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.current?.requestSubmit(); } }} />
      {emoCmd.view}
      <div className="split"><span className="lbl">CTRL + ENTER</span><button type="submit" className="pt" disabled={busy}><i className="ph ph-paper-plane-tilt" />남기기</button></div>
    </form>
  ) : <p className="sub small cmt-login"><i className="ph ph-lock-simple" /> 덧글을 쓸 수 없는 등급입니다. <a href={c.login_url}>로그인</a></p>;

  return (
    <section className="cmt" aria-label="덧글">
      {!compact && <header className="cmt-h"><i className="ph ph-chat-circle-dots" /><span className="lbl">COMMENTS</span><span className="lbl cmt-n">{c.count}</span></header>}
      {c.list.length ? (
        <ol className="cmt-l">
          {c.list.map((m: Any) => (
            <li key={m.id} className={'cmt-i' + (m.deleted ? ' del' : '') + (m.pending ? ' wait' : '')} id={'c' + m.id} style={{ ['--in' as string]: m.indent }}>
              <span className="cmt-av" aria-hidden="true">{m.avatar ? <img src={m.avatar} alt="" /> : m.initial}</span>
              <div className="cmt-b">
                {m.deleted ? <p className="cmt-t muted">지워진 덧글입니다.</p> : <>
                  <div className="cmt-m"><b>{m.author}</b>{m.is_guest && <small className="tag">손님</small>}{m.pending && <small className="tag ink">승인 대기</small>}<time className="mono">{m.date}</time></div>
                  {editId === m.id ? (
                    <CmtEdit m={m} guest={m.need_pw} busy={busy} api={nav.api} onCancel={() => setEditId(null)}
                      onSave={async (body, pw) => { if (await send({ do: 'edit', cid: String(m.id), body, ...(pw !== undefined ? { pw } : {}) })) setEditId(null); }} />
                  ) : <div className="cmt-t">{m.to && <a className="cmt-to" href={'#c' + m.parent}>@{m.to}</a>}{m.lines.map((l: Any, i: number) => <p key={i} dangerouslySetInnerHTML={{ __html: l.h }} />)}</div>}
                  <div className="cmt-a">
                    {m.can_ok && <button type="button" className="ghost" onClick={() => send({ do: 'approve', cid: String(m.id) })}><i className="ph ph-check" /><span>승인</span></button>}
                    {c.can_write && <button type="button" className="ghost" onClick={() => setReply(reply?.id === m.id ? null : { id: m.id, name: m.author })}><i className="ph ph-arrow-bend-down-right" /><span>답글</span></button>}
                    {(m.can_del || m.need_pw) && editId !== m.id && <button type="button" className="ghost" onClick={() => setEditId(m.id)}><i className="ph ph-pencil-simple" /><span>고치기</span></button>}
                    {m.can_del && <button type="button" className="ghost danger" onClick={() => remove(m.id)}><i className="ph ph-trash" /><span>지우기</span></button>}
                    {m.need_pw && <GuestDel onDel={(pw) => remove(m.id, pw)} />}
                  </div>
                </>}
                {reply?.id === m.id && formEl}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="cmt-empty sub small">아직 덧글이 없습니다.</p>}
      {!reply && formEl}
    </section>
  );
}

/** 덧글 고치기 칸 (손님 덧글은 비밀번호도) — 이모티콘 명령어 그대로 */
function CmtEdit({ m, guest, busy, api, onSave, onCancel }: { m: Any; guest: boolean; busy: boolean; api: Api; onSave(body: string, pw?: string): void; onCancel(): void }) {
  const emoCmd = useEmoCmd(api);
  return (
    <form className="cmt-edit stack tight" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); onSave(String(f.get('body') || ''), guest ? String(f.get('pw') || '') : undefined); }}>
      <textarea name="body" rows={3} defaultValue={m.raw} required aria-label="덧글 고치기" autoFocus
        onInput={(e) => emoCmd.check(e.currentTarget)} onBlur={() => window.setTimeout(emoCmd.close, 150)}
        onKeyDown={(e) => { if (emoCmd.keyDown(e)) return; if (e.key === 'Escape') onCancel(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
      {emoCmd.view}
      <div className="cluster">
        {guest && <input type="password" name="pw" placeholder="비밀번호" aria-label="비밀번호" required autoComplete="off" />}
        <span className="grow" />
        <button type="button" className="ghost" onClick={onCancel}>취소</button>
        <button type="submit" className="pt" disabled={busy}><i className="ph ph-check" />고치기</button>
      </div>
    </form>
  );
}

function GuestDel({ onDel }: { onDel: (pw: string) => void }) {
  const [pw, setPw] = useState('');
  return (
    <details className="cmt-pw"><summary className="lbl"><i className="ph ph-lock-simple" /> 지우기</summary>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); onDel(pw); }}>
        <input type="password" placeholder="비밀번호" aria-label="비밀번호" required autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button type="submit" className="danger"><span>지우기</span></button>
      </form>
    </details>
  );
}

