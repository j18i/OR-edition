import { ImgField } from '../ImgField';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '../api';
import type { Any } from '../boards/common';
import { DesignTab, FontOptions } from './DesignTab';
import { MainTab } from './MainTab';
import { EmojiPalette } from '../write/Emoji';

/* 관리 화면 탭들 (회원 · 게시판 · 메뉴 · 팩 · 사이트 설정). 입력 칸 이름은 서버 admin_post_<탭> 이 받는 이름 그대로.
   저장은 post(FormData) → 서버가 검사하고 새 데이터를 돌려줌 → 다시 그림 */

export interface TabProps {
  d: Any;
  post(body: FormData | Record<string, string>, confirmMsg?: string, keep?: boolean): Promise<Any | null>;
  ver: number;
  params: Record<string, string>;
  setParams(p: Record<string, string>): void;
  nav: { open(u: string, t?: string): void; editHome?(type: string): void };
  /** 지금 관리 화면 주소 (탭 안에서 특정 항목을 바로 펼칠 때 — 게시판 ?bo=) */
  url?: string;
  api: Api;
  toast(m: string, ok?: boolean): void;
}
type Opt = { value: string | number; label: string; selected?: boolean; checked?: boolean };

/** 폼 → 서버 (do 값 포함). 성공하면 알림 */
function useSend(post: TabProps['post'], toast: TabProps['toast']) {
  const [busy, setBusy] = useState('');
  const send = async (form: HTMLFormElement, act: string, confirmMsg?: string) => {
    if (busy) return null;
    if (!form.reportValidity()) return null;
    const fd = new FormData(form);
    fd.set('do', act);
    setBusy(act);
    const r = await post(fd, confirmMsg, act === 'live_test');
    setBusy('');
    if (r) toast(r.msg || '저장했습니다.', true);
    return r;
  };
  return { busy, send };
}
/** 폼 안의 단추로 보내기: data-do 값이 do */
function submitter(send: ReturnType<typeof useSend>['send'], confirmOf?: (act: string, f: HTMLFormElement) => string | undefined) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const b = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const act = b?.dataset.do || 'save';
    void send(e.currentTarget, act, confirmOf?.(act, e.currentTarget));
  };
}

function Sel({ name, opts, label, skip0 }: { name: string; opts: Opt[]; label?: string; skip0?: boolean }) {
  const cur = opts.find((o) => o.selected || o.checked);
  return (
    <select name={name} aria-label={label} defaultValue={cur ? String(cur.value) : undefined}>
      {opts.filter((o) => !(skip0 && !o.value)).map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
    </select>
  );
}
function Field({ label, children, cls = '' }: { label: string; children: React.ReactNode; cls?: string }) {
  return <label className={'field ' + cls}><span>{label}</span>{children}</label>;
}
function SaveBtn({ busy, act = 'save', label = '저장', icon = 'floppy-disk', cls = 'pt' }: { busy: string; act?: string; label?: string; icon?: string; cls?: string }) {
  return <button type="submit" data-do={act} className={cls} disabled={!!busy}>{busy === act ? <i className="ph ph-circle-notch adm-spin" /> : <i className={'ph ph-' + icon} />}{label}</button>;
}

/** ⋯ 메뉴: 누르면 아래에 항목 목록 (바깥을 누르거나 Esc 로 닫힘) */
function RowMenu({ label, items }: { label: string; items: { icon: string; text: string; danger?: boolean; on: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span className="adm-rm" ref={box}>
      <button type="button" className={'ghost sq' + (open ? ' on' : '')} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="ph ph-dots-three-vertical" /><span className="sr">{label}</span></button>
      {open && (
        <span className="adm-rm-pop" role="menu">
          {items.map((it) => (
            <button key={it.text} type="button" role="menuitem" className={'adm-rm-o' + (it.danger ? ' danger-t' : '')} onClick={() => { setOpen(false); it.on(); }}>
              <i className={'ph ph-' + it.icon} />{it.text}</button>
          ))}
        </span>
      )}
    </span>
  );
}

/* ---------- 회원 ---------- */
function Users({ d, post, toast, params, setParams, ver }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [q, setQ] = useState(d.q || '');
  const [open, setOpen] = useState<number | null>(null);   // 고치는 중인 회원
  const [pick, setPick] = useState<string[]>([]);           // 고른 회원 (한꺼번에 하기)
  const [bulkOp, setBulkOp] = useState('level');
  useEffect(() => { setPick([]); }, [ver, d.users]);   // 목록이 바뀌면(저장 · 쪽 넘김 · 검색) 고른 것은 비움
  const req = d.pending_n > 0 || d.reg_mode === 'approve';
  return (
    <div className="stack">
      {req && (
        <section className="panel">
          <div className="panel-head"><span className="no">A</span> 가입 신청 <span className={'tag ' + (d.pending_n ? 'pt' : 'ink')}>{d.pending_n}</span><span className="lbl">SIGN-UP REQUESTS · {d.reg_label}</span></div>
          <div className="panel-body stack">
            {d.reg_mode !== 'approve' && <p className="sub small"><i className="ph ph-info" /> 지금 가입 방식은 &lsquo;{d.reg_label}&rsquo;입니다. 신청을 받으려면 사이트 설정에서 &lsquo;가입 신청 후 승인&rsquo;을 골라 주십시오.</p>}
            {d.pending.length > 0 ? (
              <>
                <div className="adm-users">
                  {d.pending.map((u: Any) => (
                    <div key={u.id + ':' + ver} className="adm-user">
                      <span className="adm-user-i"><span className="lbl">#{u.id}</span><b>{u.username}</b><span>{u.nickname}</span><span className="sub small">신청 {u.joined}</span></span>
                      <form className="cluster" onSubmit={submitter(send, (act) => (act === 'reject' ? `'${u.username}'의 가입 신청을 거절할까요? (계정이 지워짐)` : undefined))}>
                        <input type="hidden" name="id" value={u.id} />
                        <SaveBtn busy={busy} act="reject" label="거절" icon="x" cls="ghost danger" />
                        <SaveBtn busy={busy} act="approve" label="수락" icon="check" />
                      </form>
                    </div>
                  ))}
                </div>
                {d.pending.length > 1 && (
                  <form className="cluster adm-right" onSubmit={submitter(send, () => `가입 신청 ${d.pending_n}건을 모두 수락하시겠습니까?`)}>
                    <SaveBtn busy={busy} act="approve_all" label={`모두 수락 (${d.pending_n})`} icon="checks" cls="ghost" />
                  </form>
                )}
              </>
            ) : <p className="sub small">대기 중인 가입 신청이 없습니다.</p>}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-head"><span className="no">{req ? 'B' : 'A'}</span> 회원 목록 <span className="tag ink">{d.total}</span>
          <span className="lbl">MEMBER INDEX · 최고 관리자 {d.admins}</span></div>
        <div className="panel-body stack">
          <form className="cluster adm-search" onSubmit={(e) => { e.preventDefault(); setParams({ ...params, q, p: '1' }); }}>
            <label className="grow"><span className="sr">검색어</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="아이디 · 닉네임 · 이메일 검색" /></label>
            <button type="submit"><i className="ph ph-magnifying-glass" /><span>검색</span></button>
          </form>
          {/* 고른 회원 한꺼번에: 등급 · 차단 · 차단 풀기 · 삭제 */}
          <form className={'adm-bulk' + (pick.length ? ' on' : '')} onSubmit={submitter(send, (_act, f) => {
            const op = (f.elements.namedItem('op') as HTMLSelectElement).value;
            return op === 'delete' ? `고른 회원 ${pick.length}명을 지우시겠습니까? 쓴 글과 댓글은 이름만 남고, 되돌릴 수 없습니다.` : undefined;
          })}>
            <label className="check"><input type="checkbox" checked={!!d.users.length && pick.length === d.users.length} aria-label="이 쪽 회원 모두 고르기"
              onChange={(e) => setPick(e.target.checked ? d.users.map((u: Any) => String(u.id)) : [])} /> {pick.length ? pick.length + '명 고름' : '모두 고르기'}</label>
            {pick.map((id) => <input key={id} type="hidden" name="ids[]" value={id} />)}
            {pick.length > 0 && <>
              <select name="op" aria-label="할 일" value={bulkOp} onChange={(e) => setBulkOp(e.target.value)}>
                <option value="level">등급 바꾸기</option><option value="ban">차단</option><option value="unban">차단 풀기</option><option value="delete">삭제</option>
              </select>
              {bulkOp === 'level' && <Sel name="level" opts={d.levels} skip0 label="바꿀 등급" />}
              <SaveBtn busy={busy} act="bulk" label="적용" icon="check" cls={bulkOp === 'delete' ? 'danger' : 'pt'} />
            </>}
          </form>
          <div className="adm-users">
            {d.users.map((u: Any) => (
              <div key={u.id + ':' + ver} className={'adm-user' + (open === u.id ? ' on' : '') + (pick.includes(String(u.id)) ? ' picked' : '')}>
                <input type="checkbox" className="adm-pick" checked={pick.includes(String(u.id))} aria-label={u.username + ' 고르기'}
                  onChange={(e) => setPick((x) => e.target.checked ? [...x, String(u.id)] : x.filter((v) => v !== String(u.id)))} />
                <span className="adm-u-av" aria-hidden="true">{u.avatar ? <img src={u.avatar} alt="" loading="lazy" /> : (u.nickname || u.username || '?').slice(0, 1)}</span>
                <span className="adm-u-main">
                  <span className="adm-u-l1"><b>{u.username}</b><span className="adm-u-nick">{u.nickname}</span>
                    <span className={'tag' + (u.super ? ' pt' : '')}>{u.super && <i className="ph ph-crown-simple" />}{u.level_name}</span>
                    {u.is_me && <span className="tag ink">본인</span>}
                    {u.banned && <span className="tag danger">차단</span>}</span>
                  <span className="adm-u-l2 lbl">#{u.id}{u.email && <> · {u.email}</>} · 가입 {u.joined} · 최근 {u.last_login || '—'} · 글 {u.posts}</span>
                </span>
                <span className="adm-u-act">
                  <button type="button" className={'ghost' + (open === u.id ? ' on' : '')} aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? null : u.id)}><i className="ph ph-pencil-simple" />편집</button>
                  {u.lock ? (
                    <button type="button" className="ghost adm-lock" disabled title={u.lock} aria-label={'삭제 잠김: ' + u.lock}><i className="ph ph-lock-simple" />삭제</button>
                  ) : (
                    <form onSubmit={submitter(send, () => `'${u.username}' 회원을 지우시겠습니까? 쓴 글 ${u.posts}개와 댓글은 이름만 남고, 되돌릴 수 없습니다.`)}>
                      <input type="hidden" name="id" value={u.id} />
                      <SaveBtn busy={busy} act="delete" label="삭제" icon="trash" cls="ghost danger" />
                    </form>
                  )}
                </span>
                {open === u.id && (
                  <form className="adm-uedit" onSubmit={submitter(send)} autoComplete="off">
                    <input type="hidden" name="id" value={u.id} />
                    <div className="fields" style={{ ['--col' as string]: '150px' }}>
                      <Field label="닉네임"><input name="nickname" defaultValue={u.nickname} maxLength={20} required /></Field>
                      <Field label="이메일"><input type="email" name="email" defaultValue={u.email} maxLength={190} /></Field>
                      <Field label={'등급' + (u.is_me ? ' (본인은 못 바꿈)' : u.last_admin ? ' (하나뿐인 최고 관리자)' : '')}>
                        {u.is_me || u.last_admin ? <select disabled aria-label="등급"><option>{u.level_name}</option></select> : <Sel name="level" opts={u.levels} skip0 label="등급" />}</Field>
                      <Field label="새 비밀번호 (바꿀 때만, 8자 이상)"><input type="password" name="new_pw" autoComplete="new-password" minLength={8} placeholder="비우면 그대로" /></Field>
                    </div>
                    <div className="cluster">
                      {!u.is_me && !u.last_admin && <label className="check"><input type="checkbox" name="banned" defaultChecked={u.banned} /> 차단 (로그인 못 함)</label>}
                      {!u.is_me && u.last_admin && <input type="hidden" name="level" value={u.level} />}
                      <span className="grow" />
                      <button type="button" className="ghost" onClick={() => setOpen(null)}>닫기</button>
                      <SaveBtn busy={busy} />
                    </div>
                  </form>
                )}
              </div>
            ))}
            {!d.users.length && <p className="sub">회원이 없습니다.</p>}
          </div>
          {d.pager?.show && (
            <nav className="cluster adm-pager" aria-label="쪽">
              {d.pager.pages.map((p: Any) => p.current ? <b key={p.number} className="tag ink">{p.number}</b>
                : <button key={p.number} type="button" className="tag" onClick={() => setParams({ ...params, p: String(p.number) })}>{p.number}</button>)}
            </nav>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------- 게시판 ---------- */
/** 이 게시판만 다른 글꼴 — 관리 > 디자인의 폰트(언어 우선순위 · 전체 · 역할 × 언어)와 같은 구조. 끄면 사이트 글꼴 (고른 값은 남겨 둠) */
const FONT_FB: Record<string, string> = { body: 'system-ui,sans-serif', head: 'system-ui,sans-serif', display: 'system-ui,sans-serif', mono: 'ui-monospace,monospace' };
/** 글꼴 견본 CSS 를 한 번만 붙임 (디자인 탭이 이미 붙였으면 그대로) */
function useFontHead(head?: { css: string[]; style: string }) {
  useEffect(() => {
    if (!head) return;
    const base = (u: string) => u.split('?')[0];
    (head.css || []).forEach((u) => {
      if ([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].some((l) => base(l.getAttribute('href') || '') === base(u))) return;
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; document.head.appendChild(l);
    });
    if (head.style && !document.getElementById('adm-font-faces')) {
      const st = document.createElement('style'); st.id = 'adm-font-faces'; st.textContent = head.style; document.head.appendChild(st);
    }
  }, [head]);
}
function BoardFont({ f, langs, fams, head }: { f: Any; langs: Record<string, string[]>; fams: Record<string, string>; head?: { css: string[]; style: string } }) {
  useFontHead(head);
  const [on, setOn] = useState(!!f.on);
  const [order, setOrder] = useState<string>(String((f.order_opts.find((o: Opt) => o.checked || o.selected) || { value: 'en-ja-ko' }).value));
  const [roles, setRoles] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(f.roles.map((r: Any) => [r.key,
    Object.fromEntries(r.slots.map((sl: Any) => [sl.lang, ((sl.options as Opt[]).find((o) => o.selected) || { value: '' }).value as string]))])));
  /** 역할의 견본 글꼴: 우선순위대로 고른 글꼴 (모두 비면 사이트 글꼴 → 견본도 그대로) */
  const stackOf = (role: string) => {
    const seen: Record<string, 1> = {}, out: string[] = [];
    order.split('-').forEach((l) => { const id = roles[role]?.[l]; if (id && fams[id] && !seen[fams[id]]) { seen[fams[id]] = 1; out.push('"' + fams[id] + '"'); } });
    return out.length ? out.join(',') + ',' + FONT_FB[role] : '';
  };
  const langOf = useMemo(() => Object.fromEntries(Object.entries(langs || {}).map(([id, l]) => [id, (l as string[]).map((x) => x.toLowerCase())])), [langs]);
  return (
    <div className="field adm-wide bfont">
      <span>글꼴</span>
      <label className="check"><input type="checkbox" name="bo[font_on]" checked={on} onChange={(e) => setOn(e.target.checked)} /> 이 게시판만 다른 글꼴</label>
      <div className="stack" hidden={!on}>
        <div className="set-row">
          <div className="set-k"><b>언어 우선순위</b><span className="sub small">한자·전각 기호에 쓸 폰트</span></div>
          <div className="seg" role="radiogroup" aria-label="언어 우선순위">{f.order_opts.map((o: Opt) => (
            <label key={String(o.value)}><input type="radio" name="bo[font_order]" value={String(o.value)} checked={order === String(o.value)} onChange={() => setOrder(String(o.value))} /><span>{o.label}</span></label>))}</div>
        </div>
        <div className="fr-table">
          <div className="fr-head lbl"><span>ROLE</span><span>EN 영문</span><span>JA 일문</span><span>KO 한글</span></div>
          <div className="fr-row fr-all">
            <div className="fr-k"><b>전체</b></div>
            {f.font_all.map((a: Any) => (
              <label key={a.lang} className="field"><span>{a.lang_label}</span>
                <select value="__keep" aria-label={'전체 ' + a.lang_label + ' 폰트'} onChange={(e) => {
                  const v = e.target.value; if (v === '__keep') return;
                  setRoles((x) => Object.fromEntries(Object.entries(x).map(([r, sl]) => [r, { ...sl, [a.lang]: v }])));
                }}><FontOptions opts={a.options} lang={a.lang} langOf={langOf} /></select></label>
            ))}
          </div>
          {f.roles.map((r: Any) => (
            <div key={r.key} className="fr-row" data-role={r.key}>
              <div className="fr-k"><b>{r.label}</b><code className="dz-var">{r.var}</code><span className="sub small">{r.hint}</span></div>
              {r.slots.map((sl: Any) => (
                <label key={sl.lang} className="field"><span>{sl.lang_label}</span>
                  <select name={`bo[font][${r.key}][${sl.lang}]`} value={roles[r.key]?.[sl.lang] || ''} onChange={(e) => { const v = e.target.value; setRoles((x) => ({ ...x, [r.key]: { ...x[r.key], [sl.lang]: v } })); }}>
                    <FontOptions opts={sl.options} lang={sl.lang} langOf={langOf} /></select></label>
              ))}
              {/* 견본: 비운 역할은 사이트 글꼴 그대로 */}
              <div className="fr-sample" aria-hidden="true" style={{ fontFamily: stackOf(r.key) || undefined }}>{stackOf(r.key) ? 'Aa Quick 가나다 漢字 あア 0123' : '사이트 글꼴 · Aa 가나다 0123'}</div>
            </div>
          ))}
        </div>
        <p className="sub small"><i className="ph ph-info" /> 비운 역할은 사이트 글꼴을 그대로 씁니다. 글꼴 목록은 관리 &gt; 디자인 &gt; 폰트 라이브러리와 같습니다.</p>
      </div>
    </div>
  );
}
function BoardForm({ b, isNew, d, busy, send, open }: { b: Any; isNew?: boolean; d: Any; busy: string; send: ReturnType<typeof useSend>['send']; open: TabProps['nav']['open'] }) {
  const types: Opt[] = isNew ? d.new_types : b.types;
  const opt = isNew ? d.new_opt : b.opt;
  const [type, setType] = useState(String((types.find((t) => t.checked) || types[0]).value));
  return (
    <form className="stack" onSubmit={submitter(send, (act, f) => {
      if (act !== 'delete') return undefined;
      return (f.elements.namedItem('confirm') as HTMLInputElement)?.checked ? `'${b.name}' 게시판과 글 ${b.posts}개를 모두 지울까요? 되돌릴 수 없습니다.` : undefined;
    })}>
      <input type="hidden" name="id" value={isNew ? 0 : b.id} />
      <div className="fields">
        <Field label="이름"><input name="name" defaultValue={isNew ? '' : b.name} required maxLength={60} /></Field>
        <Field label="주소 (slug)"><input name="slug" defaultValue={isNew ? '' : b.slug} placeholder="diary" required pattern="[a-z0-9_\-]{1,30}" /></Field>
        <Field label="읽기"><Sel name="read_level" opts={isNew ? d.new_read : b.read_levels} /></Field>
        <Field label="쓰기"><Sel name="write_level" opts={isNew ? d.new_write : b.write_levels} /></Field>
        <Field label="댓글"><Sel name="comment_level" opts={isNew ? d.new_comment : b.comment_levels} /></Field>
        <Field label="HTML 작성"><Sel name="bo[html_level]" opts={isNew ? d.new_html : b.html_levels} /></Field>
        <Field label="쪽당 글"><input name="per_page" type="number" min={5} max={100} defaultValue={isNew ? 20 : b.per_page} /></Field>
        <Field label="순서"><input name="sort" type="number" defaultValue={isNew ? 0 : b.sort} /></Field>
      </div>
      <div className="field"><span>스킨</span>
        <div className="bt-grid" role="radiogroup" aria-label="게시판 스킨">
          {types.map((t: Any) => (
            <label key={t.value} className="bt-card"><input type="radio" name="type" value={t.value} checked={type === String(t.value)} onChange={() => setType(String(t.value))} />
              <i className={'ph ph-' + t.icon} /><b>{t.label}</b><span className="sub small">{t.desc}</span></label>
          ))}
        </div>
      </div>
      <details className="fold" open>
        <summary><i className="ph ph-sliders-horizontal" /> 스킨별 옵션 <span className="lbl">OPTIONS</span></summary>
        <div className="fold-body fields" style={{ ['--col' as string]: '150px' }}>
          <div className="field"><span>이미지</span><label className="check"><input type="checkbox" name="bo[img]" defaultChecked={opt.img} /> 글에 이미지 넣기 허용</label></div>
          <Field label="글당 최대 장수"><input type="number" name="bo[img_max]" min={1} max={30} defaultValue={opt.img_max} /></Field>
          <Field label="한 장 최대 (MB)"><input type="number" name="bo[img_mb]" min={1} max={200} step={1} defaultValue={Math.max(1, Math.round(opt.img_kb / 1024))} /></Field>
          <p className="sub small adm-wide"><i className="ph ph-info" /> 이 서버(호스팅)가 받는 한도: <b>{d.upload}</b>. 게시판에서 더 크게 정해도 이 한도를 넘는 파일은 올라가지 않습니다.</p>
          <BoardFont f={isNew ? d.new_font : b.font} langs={d.font_langs} fams={d.font_fams || {}} head={d.font_head} />
          {type === 'gallery' && <>
            <Field label="갤러리 보기"><select name="bo[mode]" defaultValue={opt.is_masonry ? 'masonry' : 'slide'}><option value="masonry">틈 없이 쌓기</option><option value="slide">슬라이드</option></select></Field>
            <Field label="갤러리 열 수"><input type="number" name="bo[cols]" min={2} max={6} defaultValue={opt.cols} /></Field>
          </>}
          {type !== 'gallery' && <><input type="hidden" name="bo[mode]" value={opt.mode} /><input type="hidden" name="bo[cols]" value={opt.cols} /></>}
          {type === 'timeline' ? <>
            <Field label="큰 그림 가로 기준 (px)"><input type="number" name="bo[tl_big]" min={100} max={4000} step={10} defaultValue={opt.tl_big ?? 600} title="원본 가로가 이 값 이상이면 가로를 꽉 채워 보임" /></Field>
            <Field label="옆 그림 가로 (px)"><input type="number" name="bo[tl_side]" min={80} max={480} step={10} defaultValue={opt.tl_side ?? 220} title="기준보다 작은 그림은 이 폭으로 왼쪽에 붙고 본문은 오른쪽" /></Field>
            <p className="sub small adm-wide"><i className="ph ph-info" /> 기준 이상인 그림은 가로를 꽉 채우고, 작은 그림은 '옆 그림 가로' 폭으로 왼쪽에 붙습니다.</p>
          </> : <><input type="hidden" name="bo[tl_big]" value={opt.tl_big ?? 600} /><input type="hidden" name="bo[tl_side]" value={opt.tl_side ?? 220} /></>}
          {type === 'character' ? <Field label="캐릭터 항목 (한 줄에 하나)" cls="adm-wide"><textarea name="bo[fields]" rows={4} placeholder={'나이\n키\n생일'} defaultValue={opt.fields_text} /></Field>
            : <input type="hidden" name="bo[fields]" value={opt.fields_text} />}
        </div>
      </details>
      <div className="split adm-actions">
        {!isNew && <button type="button" className="ghost" onClick={() => open(b.url, b.name)}><i className="ph ph-arrow-square-out" />보기</button>}
        <span className="grow" />
        {!isNew && <>
          <label className="check danger-check"><input type="checkbox" name="confirm" /> 글까지 전부 삭제</label>
          <SaveBtn busy={busy} act="delete" label="삭제" icon="trash" cls="danger" />
        </>}
        <SaveBtn busy={busy} label={isNew ? '추가' : '저장'} icon={isNew ? 'plus' : 'floppy-disk'} />
      </div>
    </form>
  );
}
function Boards({ d, post, toast, nav, url }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [pick, setPick] = useState<string[]>([]);   // 고른 게시판 (한꺼번에 하기)
  const [bulkOp, setBulkOp] = useState('levels');
  useEffect(() => { setPick((x) => x.filter((id) => d.boards.some((b: Any) => String(b.id) === id))); }, [d.boards]);
  let focus = '';
  try { focus = new URL(url || '', location.href).searchParams.get('bo') || ''; } catch { /* 무시 */ }
  const hasFocus = d.boards.some((b: Any) => b.slug === focus);
  useEffect(() => {
    if (!hasFocus) return;
    const el = document.querySelector<HTMLElement>(`[data-bo="${CSS.escape(focus)}"]`);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focus, hasFocus]);
  return (
    <div className="stack">
      <p className="sub adm-note"><i className="ph ph-info" /> 등급 0 = 손님(비회원)</p>
      {/* 고른 게시판 한꺼번에: 읽기 · 쓰기 · 덧글 등급 (비운 것은 그대로) · 삭제 */}
      <form className={'adm-bulk' + (pick.length ? ' on' : '')} onSubmit={submitter(send, (_act, f) => {
        const op = (f.elements.namedItem('op') as HTMLSelectElement).value;
        if (op !== 'delete') return undefined;
        return (f.elements.namedItem('confirm') as HTMLInputElement)?.checked ? `고른 게시판 ${pick.length}개와 글을 모두 지우시겠습니까? 되돌릴 수 없습니다.` : undefined;
      })}>
        <label className="check"><input type="checkbox" checked={!!d.boards.length && pick.length === d.boards.length} aria-label="게시판 모두 고르기"
          onChange={(e) => setPick(e.target.checked ? d.boards.map((b: Any) => String(b.id)) : [])} /> {pick.length ? pick.length + '개 고름' : '모두 고르기'}</label>
        {pick.map((id) => <input key={id} type="hidden" name="ids[]" value={id} />)}
        {pick.length > 0 && <>
          <select name="op" aria-label="할 일" value={bulkOp} onChange={(e) => setBulkOp(e.target.value)}>
            <option value="levels">등급 바꾸기</option><option value="delete">삭제</option>
          </select>
          {bulkOp === 'levels' ? [['read_level', '읽기'], ['write_level', '쓰기'], ['comment_level', '덧글']].map(([k, l]) => (
            <label key={k} className="adm-bulk-lv"><span className="lbl">{l}</span>
              <select name={k} defaultValue="" aria-label={l + ' 등급'}><option value="">그대로</option>{d.new_read.map((o: Opt) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select></label>
          )) : <label className="check danger-check"><input type="checkbox" name="confirm" /> 글까지 전부 삭제</label>}
          <SaveBtn busy={busy} act="bulk" label="적용" icon="check" cls={bulkOp === 'delete' ? 'danger' : 'pt'} />
        </>}
      </form>
      {d.boards.map((b: Any, i: number) => (
        <details key={b.id} className={'fold' + (pick.includes(String(b.id)) ? ' picked' : '')} data-bo={b.slug} open={hasFocus && b.slug === focus}>
          <summary><input type="checkbox" className="adm-pick" checked={pick.includes(String(b.id))} aria-label={b.name + ' 고르기'} onClick={(e) => e.stopPropagation()}
            onChange={(e) => setPick((x) => e.target.checked ? [...x, String(b.id)] : x.filter((v) => v !== String(b.id)))} /> <span className="tag ink">{i + 1}</span> <i className={'ph ph-' + b.type_icon} /> {b.name} <span className="lbl">/{b.slug} · {b.type_name}</span> <span className="tag">{b.posts} POSTS</span></summary>
          <div className="fold-body"><BoardForm b={b} d={d} busy={busy} send={send} open={nav.open} /></div>
        </details>
      ))}
      <details className="fold">
        <summary><i className="ph ph-plus-square" /> 새 게시판 <span className="lbl">NEW BOARD</span></summary>
        <div className="fold-body"><BoardForm b={{}} isNew d={d} busy={busy} send={send} open={nav.open} /></div>
      </details>
    </div>
  );
}

/* ---------- 글 · 덧글 ---------- */
function Pager2({ d, params, setParams }: { d: Any; params: Record<string, string>; setParams(p: Record<string, string>): void }) {
  if (d.last <= 1) return null;
  const go = (p: number) => setParams({ ...params, p: String(p) });
  return (
    <div className="cluster adm-pager">
      <button type="button" className="ghost sq" disabled={d.page <= 1} onClick={() => go(d.page - 1)} title="앞 쪽"><i className="ph ph-caret-left" /><span className="sr">앞 쪽</span></button>
      <span className="lbl">{d.page} / {d.last}</span>
      <button type="button" className="ghost sq" disabled={d.page >= d.last} onClick={() => go(d.page + 1)} title="다음 쪽"><i className="ph ph-caret-right" /><span className="sr">다음 쪽</span></button>
    </div>
  );
}
function Content({ d, post, toast, params, setParams, ver, nav }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [q, setQ] = useState(d.q || '');
  const [pick, setPick] = useState<number[]>([]);
  useEffect(() => { setPick([]); setQ(d.q || ''); }, [ver, d]);
  // 알림 숫자를 홈 화면 단추(배지)에도
  useEffect(() => { if (d.alerts) window.dispatchEvent(new CustomEvent('or-alerts', { detail: d.alerts })); }, [d]);
  const list: Any[] = d.v === 'posts' ? d.posts : d.cmts;
  const all = !!list.length && pick.length === list.length;
  const toggle = (id: number, on: boolean) => setPick((x) => (on ? [...x, id] : x.filter((v) => v !== id)));
  const view = (v: string) => setParams({ v, ...(v === 'cmts' && d.alerts?.wait ? { f: 'wait' } : {}) });
  /** ⋯ 메뉴의 동작: 삭제(확인 창) · IP 차단 / 풀기 */
  const act = async (fields: Record<string, string>, ask: string) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    const r = await post(fd, ask);
    if (r) toast(r.msg || '처리했습니다.', true);
  };
  const ipItems = (ip: string, banned: boolean, who: string) => !ip ? [] : banned
    ? [{ icon: 'lock-open', text: '이 IP 차단 풀기', on: () => void act({ do: 'ip_unban', ip }, `${ip} 차단을 푸시겠습니까?`) }]
    : [{ icon: 'prohibit', text: '이 IP 차단하기', danger: true, on: () => void act({ do: 'ip_ban', ip, note: who }, `${ip} 를 차단하시겠습니까?\n이 IP 에서는 사이트에 접속할 수 없게 됩니다.`) }];
  return (
    <div className="stack">
      <div className="seg adm-cv" role="tablist" aria-label="보기">
        <button type="button" role="tab" aria-selected={d.v === 'posts'} className={d.v === 'posts' ? 'on' : ''} onClick={() => view('posts')}><i className="ph ph-article" />글</button>
        <button type="button" role="tab" aria-selected={d.v === 'cmts'} className={d.v === 'cmts' ? 'on' : ''} onClick={() => view('cmts')}><i className="ph ph-chat-circle-dots" />덧글
          {d.alerts?.wait > 0 && <span className="tag pt">대기 {d.alerts.wait}</span>}</button>
      </div>
      <form className="cluster adm-search" onSubmit={(e) => { e.preventDefault(); setParams({ ...params, q, p: '1' }); }}>
        {d.v === 'posts' && (
          <select aria-label="게시판" value={d.b || ''} onChange={(e) => setParams({ ...params, b: e.target.value, p: '1' })}>
            <option value="">모든 게시판</option>{d.boards.map((b: Opt) => <option key={String(b.value)} value={String(b.value)}>{b.label}</option>)}
          </select>
        )}
        {d.v === 'cmts' && (
          <select aria-label="거르기" value={d.f || ''} onChange={(e) => setParams({ ...params, f: e.target.value, p: '1' })}>
            <option value="">모든 덧글</option><option value="wait">승인 대기만</option>
          </select>
        )}
        <label className="grow"><span className="sr">검색어</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={d.v === 'posts' ? '제목 · 글쓴이' : '내용 · 이름'} /></label>
        <button type="submit"><i className="ph ph-magnifying-glass" /><span>검색</span></button>
      </form>
      <form className={'adm-bulk' + (pick.length ? ' on' : '')} onSubmit={submitter(send, (act) => (act === 'posts_del' ? `글 ${pick.length}개와 덧글을 모두 지우시겠습니까? 되돌릴 수 없습니다.` : act === 'cmts_del' ? `덧글 ${pick.length}개를 지우시겠습니까?` : undefined))}>
        <label className="check"><input type="checkbox" checked={all} aria-label="모두 고르기" onChange={(e) => setPick(e.target.checked ? list.map((x) => x.id) : [])} /> {pick.length ? pick.length + '개 고름' : `모두 고르기 · ${d.total}개`}</label>
        {pick.map((id) => <input key={id} type="hidden" name="ids[]" value={id} />)}
        {pick.length > 0 && (d.v === 'posts' ? <>
          <label className="check danger-check"><input type="checkbox" name="confirm" /> 덧글까지 삭제</label>
          <SaveBtn busy={busy} act="posts_del" label="삭제" icon="trash" cls="danger" />
        </> : <>
          <SaveBtn busy={busy} act="cmts_ok" label="승인" icon="check" cls="ghost" />
          <SaveBtn busy={busy} act="cmts_del" label="지우기" icon="trash" cls="danger" />
        </>)}
      </form>
      <section className="panel">
        <div className="panel-body stack tight">
          {d.v === 'posts' ? d.posts.map((p: Any) => (
            <div key={p.id} className={'adm-crow' + (pick.includes(p.id) ? ' picked' : '')}>
              <input type="checkbox" className="adm-pick" checked={pick.includes(p.id)} aria-label={p.title + ' 고르기'} onChange={(e) => toggle(p.id, e.target.checked)} />
              <span className="adm-crow-i">
                <a href={p.url} onClick={(e) => { e.preventDefault(); nav.open(p.url, p.title); }}><b>{p.title}</b></a>
                <span className="lbl">#{p.id} · {p.board} · {p.author} · {p.date} · 조회 {p.views} · 덧글 {p.cmts}{p.ip && <> · <span className={'adm-ip' + (p.banned ? ' banned' : '')} title={p.banned ? '차단된 IP' : 'IP'}>{p.banned && <i className="ph ph-prohibit" />}{p.ip}</span></>}</span>
              </span>
              <span className="adm-crow-b">
                <button type="button" className="ghost sq" title="수정" onClick={() => nav.open(p.edit, '글 수정')}><i className="ph ph-pencil-simple" /><span className="sr">수정</span></button>
                <RowMenu label="더 보기" items={[
                  { icon: 'trash', text: '삭제', danger: true, on: () => void act({ do: 'posts_del', 'ids[]': String(p.id), confirm: '1' }, `'${p.title}' 글을 삭제하시겠습니까?\n덧글도 함께 지워지며 되돌릴 수 없습니다.`) },
                  ...ipItems(p.ip, p.banned, p.author),
                ]} />
              </span>
            </div>
          )) : d.cmts.map((c: Any) => (
            <div key={c.id} className={'adm-crow' + (pick.includes(c.id) ? ' picked' : '') + (c.pending ? ' wait' : '')}>
              <input type="checkbox" className="adm-pick" checked={pick.includes(c.id)} aria-label={c.author + ' 덧글 고르기'} onChange={(e) => toggle(c.id, e.target.checked)} />
              <span className="adm-crow-i">
                <span>{c.new && <span className="tag pt">새 덧글</span>}{c.pending && <span className="tag ink">승인 대기</span>} {c.body}</span>
                <span className="lbl">{c.author}{c.guest ? ' (손님)' : ''} · {c.date} · <a href={c.url} onClick={(e) => { e.preventDefault(); nav.open(c.url, c.post); }}>{c.post || '지워진 글'}</a>{c.ip && <> · <span className={'adm-ip' + (c.banned ? ' banned' : '')} title={c.banned ? '차단된 IP' : 'IP'}>{c.banned && <i className="ph ph-prohibit" />}{c.ip}</span></>}</span>
              </span>
              <span className="adm-crow-b">
                <RowMenu label="더 보기" items={[
                  ...(c.pending ? [{ icon: 'check', text: '승인', on: () => void act({ do: 'cmts_ok', 'ids[]': String(c.id) }, '') }] : []),
                  { icon: 'trash', text: '삭제', danger: true, on: () => void act({ do: 'cmts_del', 'ids[]': String(c.id) }, '이 덧글을 삭제하시겠습니까?') },
                  ...ipItems(c.ip, c.banned, c.author),
                ]} />
              </span>
            </div>
          ))}
          {!list.length && <p className="sub">{d.q ? '찾은 것이 없습니다.' : d.v === 'posts' ? '글이 없습니다.' : '덧글이 없습니다.'}</p>}
        </div>
      </section>
      <Pager2 d={d} params={params} setParams={setParams} />
    </div>
  );
}

/* ---------- 메뉴 ---------- */
/** 새 메뉴 추가 칸 */
function MenuNew({ d, busy, send }: { d: Any; busy: string; send: ReturnType<typeof useSend>['send'] }) {
  const [icon, setIcon] = useState('');
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  return (
    <form className="adm-menu" onSubmit={submitter(send)}>
      <span className="adm-menu-ic" aria-hidden="true"><i className={'ph ph-' + (icon || 'dot-outline')} /></span>
      <Field label="아이콘"><input name="icon" value={icon} onChange={(e) => setIcon(e.target.value.toLowerCase())} maxLength={40} placeholder="house" /></Field>
      <Field label="이름"><input name="label" value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} /></Field>
      <Field label="링크" cls="adm-url"><input name="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="./?r=board&b=free" required /></Field>
      <Field label="보이는 등급"><Sel name="min_level" opts={d.new_levels} /></Field>
      <Field label="순서" cls="adm-sort"><input name="sort" type="number" defaultValue={0} /></Field>
      <span className="cluster adm-row-btns"><SaveBtn busy={busy} label="추가" icon="plus" /></span>
      <div className="adm-fill">
        <span className="lbl">게시판 링크: 누르면 위 칸이 채워짐</span>
        <div className="cluster">{d.board_links.map((b: Any) => (
          <button key={b.url} type="button" className="ghost" title={b.url} onClick={() => { setIcon(b.icon); setLabel(b.name); setUrl(b.url); }}><i className={'ph ph-' + b.icon} />{b.name}</button>
        ))}</div>
      </div>
    </form>
  );
}
/** 폴더 아이콘 고르기: 게시판 만들기의 유형 카드처럼 눌러서 고름 (직접 이름을 넣어도 됨) */
const FOLDER_ICONS = ['folder-simple', 'folder', 'folder-open', 'folder-star', 'folder-notch', 'folders', 'archive', 'tray', 'stack', 'books', 'book-open', 'squares-four',
  'star', 'heart', 'sparkle', 'flower', 'house-line', 'users-three', 'image-square', 'music-notes', 'chats-circle', 'game-controller', 'coffee', 'palette'];
function FolderIcons({ name = 'icon', value, onChange }: { name?: string; value?: string; onChange?: (v: string) => void }) {
  const [v, setV] = useState(value || 'folder-simple');
  const pick = (x: string) => { setV(x); onChange?.(x); };
  return (
    <div className="fi-pick">
      <div className="fi-grid" role="radiogroup" aria-label="폴더 아이콘">
        {FOLDER_ICONS.map((ic) => (
          <label key={ic} className="fi-card" title={ic}><input type="radio" name={name} value={ic} checked={v === ic} onChange={() => pick(ic)} /><i className={'ph ph-' + ic} /><span className="sr">{ic}</span></label>
        ))}
      </div>
      <label className="fi-own"><span className="lbl">직접 넣기</span><input className="mono" value={FOLDER_ICONS.includes(v) ? '' : v} maxLength={40} placeholder="다른 Phosphor 아이콘 이름"
        onChange={(e) => pick(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'folder-simple')} />
        {!FOLDER_ICONS.includes(v) && <><input type="hidden" name={name} value={v} /><i className={'ph ph-' + v} /></>}</label>
    </div>
  );
}
/** 목록의 폴더 줄: 아이콘 칸을 누르면 아이콘 카드가 열림 (고르면 바로 바뀌고, '모두 저장'으로 저장) */
function FolderIconBtn({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span className="adm-m-ic fi-btnw" ref={box}>
      <button type="button" className="fi-btn" aria-expanded={open} title="폴더 아이콘 고르기" onClick={() => setOpen(!open)}><i className={'ph ph-' + value} /><span className="mono">{value}</span><i className="ph ph-caret-down" /></button>
      {open && <span className="fi-pop"><FolderIcons name={'fi-' + value} value={value} onChange={(v) => onChange(v)} /></span>}
    </span>
  );
}
type MItem = { id: number; icon: string; label: string; url: string; min_level: number; sort: number; parent: number; folder: boolean };
/** 보이는 순서로: 위 줄 메뉴를 차례로, 폴더 바로 아래에 그 안의 메뉴 — 순서(sort)는 이 순서대로 다시 매김 */
const mGroup = (rows: MItem[]): MItem[] => {
  const fold = new Set(rows.filter((r) => r.folder).map((r) => r.id));
  const out: MItem[] = [];
  rows.filter((r) => !r.parent || !fold.has(r.parent)).forEach((r) => { out.push(r); if (r.folder) rows.filter((k) => k.parent === r.id).forEach((k) => out.push(k)); });
  return out.map((r, i) => (r.sort === i ? r : { ...r, sort: i }));
};
const mItems = (d: Any): MItem[] => mGroup(d.menus.map((m: Any) => ({ id: m.id, icon: m.icon, label: m.label, url: m.url, min_level: m.min_level, sort: m.sort, parent: m.parent || 0, folder: !!m.folder })));
function Menus({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [rows, setRows] = useState<MItem[]>(() => mItems(d));
  const [pick, setPick] = useState<number[]>([]);   // 고른 메뉴 (한꺼번에 하기)
  const [bulkOp, setBulkOp] = useState('level');
  const [bulkLv, setBulkLv] = useState('0');
  const [saving, setSaving] = useState('');
  useEffect(() => { setRows(mItems(d)); setPick((x) => x.filter((id) => d.menus.some((m: Any) => m.id === id))); }, [d]);
  const orig = new Map(mItems(d).map((m) => [m.id, JSON.stringify(m)]));
  const changed = rows.filter((r) => orig.get(r.id) !== JSON.stringify(r)).length;
  const form = useRef<HTMLFormElement>(null);
  const set = (id: number, k: keyof MItem, v: string | number) => setRows((x) => { const y = x.map((r) => (r.id === id ? { ...r, [k]: v } : r)); return k === 'parent' ? mGroup(y) : y; });
  const folders = rows.filter((r) => r.folder);
  /** 순서 바꾸기: 줄을 옮긴 뒤 '순서' 칸을 위에서부터 0, 1, 2 … 로 다시 매김 */
  const move = (id: number, to: number) => setRows((x) => {
    const from = x.findIndex((r) => r.id === id);
    if (from < 0 || to < 0 || to >= x.length || from === to) return x;
    const y = x.slice(); const [it] = y.splice(from, 1); y.splice(to, 0, it);
    // 폴더 안의 메뉴를 다른 폴더 무리 사이로 끌어 놓으면 그 폴더로 옮김 (위쪽 가장 가까운 폴더 또는 그 폴더의 메뉴를 따라)
    if (!it.folder && it.parent) {
      const above = y[to - 1];
      const p = above ? (above.folder ? above.id : above.parent) : 0;
      if (p !== it.parent) y[to] = { ...it, parent: p };
    }
    return mGroup(y);
  });
  const [dragId, setDragId] = useState<number | null>(null);
  /** 끄는 동안 놓일 자리: 폴더 줄 가운데 = 그 폴더 안으로(into), 줄 위 · 아래 가장자리 = 그 앞 · 뒤(before · after), indent = 오른쪽으로 들여 끌면 위 폴더 안으로 */
  const [drop, setDrop] = useState<{ id: number; mode: 'into' | 'before' | 'after'; indent: boolean } | null>(null);
  const rowsRef = useRef(rows); rowsRef.current = rows;
  /** 놓기: 끈 줄(폴더면 안의 메뉴까지 함께)을 빼서 자리에 넣고, 폴더 안/밖을 정함 */
  const place = (id: number, d: { id: number; mode: 'into' | 'before' | 'after'; indent: boolean }) => setRows((x) => {
    const it = x.find((r) => r.id === id); if (!it || d.id === id) return x;
    const block = it.folder ? x.filter((r) => r.id === id || r.parent === id) : [it];
    const rest = x.filter((r) => !block.includes(r));
    let idx: number, parent = 0;
    if (d.mode === 'into') {
      const kids = rest.filter((r) => r.parent === d.id);
      idx = rest.indexOf(kids.length ? kids[kids.length - 1] : rest.find((r) => r.id === d.id)!) + 1;
      parent = d.id;
    } else {
      const t = rest.findIndex((r) => r.id === d.id); if (t < 0) return x;
      idx = d.mode === 'before' ? t : t + 1;
      // 폴더 줄 바로 아래(after)는 그 폴더의 맨 앞 → 안으로, 그 밖은 위아래 이웃을 보고 정함
      const above = rest[idx - 1], below = rest[idx];
      const f = above ? (above.folder ? above.id : above.parent) : 0;
      if (!it.folder) parent = f && ((below && below.parent === f) || d.indent || (above?.folder && d.mode === 'after')) ? f : 0;
    }
    const moved = block.map((r) => (r.id === id ? { ...r, parent: it.folder ? 0 : parent } : r));
    const y = rest.slice(); y.splice(idx, 0, ...moved);
    return mGroup(y);
  });
  /** 손잡이를 누른 채 위아래로 끌기 (마우스 · 터치 같이) — 끄는 동안은 자리 표시만, 놓을 때 한 번에 옮김 (줄이 튀지 않게) */
  const startDrag = (id: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const h = e.currentTarget;
    try { h.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
    setDragId(id);
    let cur: { id: number; mode: 'into' | 'before' | 'after'; indent: boolean } | null = null;
    const me = rowsRef.current.find((r) => r.id === id);
    const over = (ev: PointerEvent) => {
      const els = Array.from(form.current?.querySelectorAll<HTMLElement>('.adm-mrow[data-mid]') || []);
      let hit: HTMLElement | null = null;
      for (const el of els) { const r = el.getBoundingClientRect(); if (ev.clientY >= r.top && ev.clientY < r.bottom) { hit = el; break; } }
      if (!hit && els.length) { const f = els[0].getBoundingClientRect(), l = els[els.length - 1].getBoundingClientRect(); hit = ev.clientY < f.top ? els[0] : ev.clientY >= l.bottom ? els[els.length - 1] : null; }
      if (!hit) return;
      const tid = Number(hit.dataset.mid), t = rowsRef.current.find((r) => r.id === tid), r = hit.getBoundingClientRect(), rel = (ev.clientY - r.top) / r.height;
      if (!t || tid === id || (me?.folder && t.parent === id)) { cur = null; setDrop(null); return; }
      const mode = t.folder && !me?.folder && rel > 0.25 && rel < 0.75 ? 'into' : rel < 0.5 ? 'before' : 'after';
      const indent = !me?.folder && ev.clientX > r.left + 90;
      if (!cur || cur.id !== tid || cur.mode !== mode || cur.indent !== indent) { cur = { id: tid, mode, indent }; setDrop(cur); }
    };
    const up = () => {
      h.removeEventListener('pointermove', over); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      if (cur) place(id, cur);
      setDrop(null); setDragId(null);
    };
    h.addEventListener('pointermove', over);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  };
  /** 목록 전체 + 지울 것을 한 번에 저장 */
  const commit = async (items: MItem[], del: number[], act: string, msg?: string) => {
    if (saving || busy) return;
    if (!del.length && form.current && !form.current.reportValidity()) return;
    const fd = new FormData();
    fd.set('do', 'save_all');
    fd.set('items', JSON.stringify(items));
    del.forEach((id) => fd.append('del[]', String(id)));
    setSaving(act);
    const r = await post(fd, msg);
    setSaving('');
    if (r) toast(r.msg || '저장했습니다.', true);
  };
  const applyBulk = () => {
    if (!pick.length) return;
    if (bulkOp === 'delete') {
      void commit(rows.filter((r) => !pick.includes(r.id)), pick, 'bulk', `고른 메뉴 ${pick.length}개를 지우시겠습니까?`);
      return;
    }
    const next = rows.map((r) => (pick.includes(r.id) ? { ...r, min_level: Number(bulkLv) } : r));
    setRows(next);
    void commit(next, [], 'bulk');
  };
  const spin = (act: string, icon: string) => <i className={'ph ' + (saving === act ? 'ph-circle-notch adm-spin' : 'ph-' + icon)} />;
  const lvOpts = d.new_levels as Opt[];
  return (
    <div className="stack">
      <p className="sub adm-note"><i className="ph ph-info" /> 왼쪽 손잡이를 끌거나 ↑↓ 키로 순서를 바꿉니다. 폴더 줄 한가운데에 놓으면 그 폴더 안으로, 오른쪽으로 들여 끌면 위 폴더 안으로 들어갑니다. 아이콘 이름은 <a href="https://phosphoricons.com" target="_blank" rel="noopener">Phosphor</a>에서 찾을 수 있습니다.</p>
      {/* 고른 메뉴 한꺼번에: 보이는 등급 · 삭제 (바로 저장됨) */}
      <div className={'adm-bulk' + (pick.length ? ' on' : '')}>
        <label className="check"><input type="checkbox" checked={!!rows.length && pick.length === rows.length} aria-label="메뉴 모두 고르기"
          onChange={(e) => setPick(e.target.checked ? rows.map((r) => r.id) : [])} /> {pick.length ? pick.length + '개 고름' : '모두 고르기'}</label>
        {pick.length > 0 && <>
          <select aria-label="할 일" value={bulkOp} onChange={(e) => setBulkOp(e.target.value)}>
            <option value="level">보이는 등급 바꾸기</option><option value="delete">삭제</option>
          </select>
          {bulkOp === 'level' && <select aria-label="바꿀 등급" value={bulkLv} onChange={(e) => setBulkLv(e.target.value)}>
            {lvOpts.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select>}
          <button type="button" className={bulkOp === 'delete' ? 'danger' : 'pt'} disabled={!!saving || !!busy} onClick={applyBulk}>{spin('bulk', 'check')}적용</button>
        </>}
      </div>
      <section className="panel">
        <div className="panel-head"><i className="ph ph-list-bullets" /> 메뉴 항목 <span className="lbl">NAV ITEMS · {rows.length}</span></div>
        <form ref={form} className="panel-body adm-mlist" onSubmit={(e) => { e.preventDefault(); void commit(rows, [], 'all'); }}>
          {rows.length > 0 && (
            <div className="adm-mrow adm-mhead lbl" aria-hidden="true">
              <span className="adm-m-dr" /><span className="adm-m-ck" /><span className="adm-m-pv" />
              <span className="adm-m-ic">아이콘</span><span className="adm-m-nm">이름</span><span className="adm-m-url">링크</span><span className="adm-m-fd">폴더</span><span className="adm-m-lv">보이는 등급</span><span className="adm-m-del" />
            </div>
          )}
          {rows.map((m, idx) => {
            const on = pick.includes(m.id), dirty = orig.get(m.id) !== JSON.stringify(m);
            return (
              <div key={m.id} data-mid={m.id} className={'adm-menu adm-mrow' + (on ? ' picked' : '') + (dirty ? ' dirty' : '') + (dragId === m.id ? ' dragging' : '') + (m.folder ? ' is-fold' : '') + (m.parent ? ' is-kid' : '')
                + (drop?.id === m.id ? ' drop-' + drop.mode + (drop.indent ? ' drop-in' : '') : '')}>
                <button type="button" className="ghost sq adm-m-dr" title="끌어서 순서 바꾸기 (↑↓ 키도 됨)" onPointerDown={startDrag(m.id)}
                  onKeyDown={(e) => { const i = rows.findIndex((r) => r.id === m.id); if (e.key === 'ArrowUp') { e.preventDefault(); move(m.id, i - 1); } if (e.key === 'ArrowDown') { e.preventDefault(); move(m.id, i + 1); } }}>
                  <i className="ph ph-dots-six-vertical" /><span className="sr">순서 바꾸기</span></button>
                <input type="checkbox" className="adm-pick adm-m-ck" checked={on} aria-label={m.label + ' 고르기'}
                  onChange={(e) => setPick((x) => (e.target.checked ? [...x, m.id] : x.filter((v) => v !== m.id)))} />
                <span className="adm-m-pv" aria-hidden="true"><span className="adm-m-no lbl">{String(idx + 1).padStart(2, '0')}</span><i className={'ph ph-' + (m.icon || 'dot-outline')} /></span>
                {m.folder
                  ? <FolderIconBtn value={m.icon || 'folder-simple'} onChange={(v) => set(m.id, 'icon', v)} />
                  : <input className="adm-m-ic mono" aria-label="아이콘" value={m.icon} onChange={(e) => set(m.id, 'icon', e.target.value.toLowerCase())} maxLength={40} placeholder="house" />}
                <input className="adm-m-nm" aria-label="이름" value={m.label} onChange={(e) => set(m.id, 'label', e.target.value)} required maxLength={60} />
                {m.folder
                  ? <span className="adm-m-url adm-m-fdinfo lbl"><i className="ph ph-folder-open" /> 폴더 · 안에 {rows.filter((k) => k.parent === m.id).length}개</span>
                  : <input className="adm-m-url mono" aria-label="링크" value={m.url} onChange={(e) => set(m.id, 'url', e.target.value)} placeholder="./?r=board&b=free" required />}
                {m.folder ? <span className="adm-m-fd" />
                  : <select className="adm-m-fd" aria-label="폴더" value={String(m.parent)} onChange={(e) => set(m.id, 'parent', Number(e.target.value))}>
                    <option value="0">— 위 줄</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>}
                <select className="adm-m-lv" aria-label="보이는 등급" value={String(m.min_level)} onChange={(e) => set(m.id, 'min_level', Number(e.target.value))}>
                  {lvOpts.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select>
                <button type="button" className="ghost sq adm-m-del" title="삭제" disabled={!!saving || !!busy}
                  onClick={() => void commit(rows.filter((r) => r.id !== m.id), [m.id], 'del', `'${m.label}' 메뉴를 지우시겠습니까?`)}><i className="ph ph-trash" /><span className="sr">삭제</span></button>
              </div>
            );
          })}
          {!rows.length && <p className="sub">메뉴가 없습니다.</p>}
          {rows.length > 0 && (
            <div className="adm-saveall">
              <span className="lbl">{changed ? `${changed}개 바뀜` : '바뀐 것 없음'}</span>
              {changed > 0 && <button type="button" className="ghost" onClick={() => setRows(mItems(d))}><i className="ph ph-arrow-counter-clockwise" />되돌리기</button>}
              <button type="submit" className="pt" disabled={!changed || !!saving || !!busy}>{spin('all', 'floppy-disk')}모두 저장</button>
            </div>
          )}
        </form>
      </section>
      <details className="fold">
        <summary><i className="ph ph-plus-square" /> 새 메뉴 <span className="lbl">NEW ITEM</span></summary>
        <div className="fold-body"><MenuNew d={d} busy={busy} send={send} /></div>
      </details>
      <details className="fold">
        <summary><i className="ph ph-folder-simple-plus" /> 새 폴더 <span className="lbl">NEW FOLDER</span></summary>
        <div className="fold-body">
          <form className="stack adm-newfold" onSubmit={submitter(send)}>
            <div className="cluster">
              <input name="label" required maxLength={60} placeholder="폴더 이름" aria-label="폴더 이름" />
              <Sel name="min_level" opts={d.new_levels} label="보이는 등급" />
            </div>
            <FolderIcons />
            <div className="cluster"><span className="grow" /><SaveBtn busy={busy} act="add_folder" label="폴더 만들기" icon="folder-simple-plus" /></div>
          </form>
          <p className="sub small"><i className="ph ph-info" /> 폴더를 만든 뒤 목록의 '폴더' 칸에서 안에 넣을 메뉴를 고릅니다. 메뉴를 누르면 안의 메뉴가 작은 창으로 열리며, 창 모양은 디자인 &gt; 창 · 패널 테마를 따릅니다.</p>
        </div>
      </details>
    </div>
  );
}

/* ---------- 팩 ---------- */
function Packs({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  return (
    <div className="stack">
      <p className="sub adm-note"><i className="ph ph-info" /> 끈 팩은 사이트와 선택 목록에서 빠집니다.</p>
      <section className="panel">
        <div className="panel-head"><i className="ph ph-upload-simple" /> 팩 설치 <span className="lbl">INSTALL · ZIP</span></div>
        <div className="panel-body stack">
          <form className="adm-pack-up" onSubmit={submitter(send)}>
            <Field label="팩 파일 (.zip)"><input type="file" name="pack" accept=".zip,application/zip" required /></Field>
            <label className="check"><input type="checkbox" name="trust_code" value="1" /> 코드가 든 팩도 설치</label>
            <SaveBtn busy={busy} act="install" label="설치" icon="package" />
          </form>
          <p className="sub small">같은 id 의 팩을 올리면 새 버전으로 바뀝니다.
            그림·CSS·JS·글꼴·소리·게시판 템플릿만 받고, 서버 실행 파일은 받지 않습니다.
            JS · 게시판 템플릿이 든 팩은 모든 방문자 화면에서 실행되므로, 만든 사람을 믿을 수 있을 때만 '코드가 든 팩도 설치'에 체크하십시오. 이 서버가 받는 파일 크기 한도: <b>{d.upload_max}</b></p>
          {!d.zip && <p className="flash"><i className="ph ph-warning" /> 이 서버에는 zip 기능(ZipArchive)이 없어 설치할 수 없습니다. 팩 폴더를 FTP 로 assets/packs/ 에 올려도 됩니다.</p>}
        </div>
      </section>
      {d.kinds.map((k: Any) => (
        <section key={k.code} className="panel">
          <div className="panel-head"><span className="no">{k.no}</span><i className={'ph ph-' + k.icon} /> {k.label} <span className="lbl">{k.code} · {k.count}</span></div>
          <div className="panel-body stack tight">
            {k.packs.map((p: Any) => (
              <form key={p.id} className={'adm-pack' + (p.on ? '' : ' off')} onSubmit={submitter(send, (act) => (act === 'delete' ? `'${p.name}' 팩을 지우시겠습니까? 이 팩의 가구·효과·프리셋을 쓰던 곳은 기본으로 돌아갑니다.` : undefined))}>
                <input type="hidden" name="id" value={p.id} />
                <div className="adm-pack-i">
                  <div className="adm-pack-t"><b>{p.name}</b><span className="lbl">{p.code || p.id}{p.version && ' · v' + p.version}</span>{p.base && <span className="tag ink">기본</span>}{!p.on && <span className="tag">꺼짐</span>}</div>
                  {p.desc && <p className="sub small">{p.desc}</p>}
                  <p className="lbl">{p.summary}{p.author && ' · ' + p.author}</p>
                  {p.license && <p className="sub small adm-pack-lic"><i className="ph ph-scroll" />{p.license}</p>}
                </div>
                <span className="cluster adm-row-btns">
                  {p.url && <a className="btn ghost sq" href={p.url} target="_blank" rel="noopener noreferrer" title="만든 곳"><i className="ph ph-arrow-square-out" /><span className="sr">만든 곳</span></a>}
                  {!p.locked && <SaveBtn busy={busy} act={p.on ? 'off' : 'on'} label={p.on ? '끄기' : '켜기'} icon={p.on ? 'toggle-right' : 'toggle-left'} cls="ghost" />}
                  {!p.base && <button type="submit" data-do="delete" className="danger sq" title="삭제" disabled={!!busy}><i className="ph ph-trash" /><span className="sr">삭제</span></button>}
                </span>
              </form>
            ))}
            {!k.packs.length && <p className="sub">설치된 팩이 없습니다.</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ---------- 이웃 (RSS) ---------- */
type NbRow = { key: number; name: string; url: string; code?: string; open?: boolean; title?: string; ok?: boolean | null; err?: string; count?: number };
function Neighbors({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const seq = useRef(0);
  const init = (): NbRow[] => d.list.map((n: Any) => ({ ...n, code: n.key || '', key: ++seq.current }));
  const [rows, setRows] = useState<NbRow[]>(init);
  useEffect(() => { setRows(init()); }, [d]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: number, f: 'name' | 'url' | 'code', v: string) => setRows((x) => x.map((r) => (r.key === k ? { ...r, [f]: v } : r)));
  const copy = (t: string, what: string) => { navigator.clipboard?.writeText(t).then(() => toast(what + '을(를) 복사했습니다.', true), () => toast('복사하지 못했습니다.', false)); };
  return (
    <form className="stack" onSubmit={submitter(send)}>
      <input type="hidden" name="items" value={JSON.stringify(rows.map((r) => ({ name: r.name, url: r.url, key: r.open ? '' : r.code || '', open: !!r.open })))} />
      <section className="panel">
        <div className="panel-head"><span className="no">A</span><i className="ph ph-upload-simple" /> 내보내기 <span className="lbl">MY RSS</span></div>
        <div className="panel-body stack">
          <p className="sub small">이웃이 내 새 글을 받아 가려면 <b>주소와 16자 코드</b>가 함께 필요합니다. 코드를 알려 준 곳만 받아 갈 수 있어, 허락하지 않은 곳이 자꾸 받아 가 부하를 늘리지 못합니다.</p>
          <div className="nb-rss"><span className="lbl">주소</span><input readOnly value={d.rss} aria-label="내 RSS 주소" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="ghost sq" title="주소 복사" onClick={() => copy(d.rss, '주소')}><i className="ph ph-copy" /><span className="sr">주소 복사</span></button></div>
          <div className="nb-rss"><span className="lbl">코드</span><input readOnly className="mono nb-key" value={d.key} aria-label="내 RSS 코드" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="ghost sq" title="코드 복사" onClick={() => copy(d.key, '코드')}><i className="ph ph-copy" /><span className="sr">코드 복사</span></button>
            <SaveBtn busy={busy} act="rekey" label="새 코드" icon="arrows-clockwise" cls="ghost" /></div>
          <span className="lbl">내보낼 게시판 (손님이 읽을 수 있는 게시판만)</span>
          <div className="cluster">{d.boards.map((b: Any) => (
            <label key={b.slug} className={'check' + (b.guest ? '' : ' off')} title={b.guest ? '' : '손님이 읽을 수 없는 게시판'}>
              <input type="checkbox" name="boards[]" value={b.slug} defaultChecked={b.on} disabled={!b.guest} /> {b.name}</label>
          ))}</div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">B</span><i className="ph ph-download-simple" /> 받아오기 <span className="lbl">NEIGHBORS · {rows.length}/{d.max}</span></div>
        <div className="panel-body stack tight">
          <p className="sub small">이웃 사이트 주소와 그 사이트의 16자 코드를 넣습니다. (그 사이트의 관리 &gt; 이웃 &gt; 내보내기에 있음) {d.ttl}분마다 새 글을 받습니다.{d.at && <> 마지막: <time>{d.at}</time></>}</p>
          {rows.filter((r) => !r.open).map((r) => (
            <div key={r.key} className="nb-row">
              <span className={'nb-st ' + (r.ok === false ? 'bad' : r.ok ? 'ok' : '')} title={r.ok === false ? r.err : r.ok ? `${r.title} · 글 ${r.count}개` : '저장하면 받아옴'}>
                <i className={'ph ' + (r.ok === false ? 'ph-warning' : r.ok ? 'ph-check-circle' : 'ph-circle-dashed')} /></span>
              <input value={r.name} onChange={(e) => set(r.key, 'name', e.target.value)} maxLength={30} placeholder={r.title || '이름'} aria-label="이웃 이름" />
              <input value={r.url} onChange={(e) => set(r.key, 'url', e.target.value)} maxLength={500} placeholder="https://…" aria-label="주소" required />
              <input className="mono nb-key" value={r.code || ''} onChange={(e) => set(r.key, 'code', e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 16))} maxLength={16} minLength={16} pattern="[A-Za-z0-9]{16}" placeholder="16자 코드" aria-label="코드" required />
              <button type="button" className="ghost sq" title="빼기" onClick={() => setRows((x) => x.filter((v) => v.key !== r.key))}><i className="ph ph-x" /><span className="sr">빼기</span></button>
            </div>
          ))}
          {rows.length < d.max && <button type="button" className="ghost" onClick={() => setRows((x) => [...x, { key: ++seq.current, name: '', url: '' }])}><i className="ph ph-plus" />이웃 추가</button>}
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">C</span><i className="ph ph-rss-simple" /> 코드 없는 피드 <span className="lbl">OPEN FEEDS · {rows.filter((r) => r.open).length}</span></div>
        <div className="panel-body stack tight">
          <p className="sub small">네이버 블로그 · 티스토리처럼 코드 없이 열려 있는 RSS 입니다. 사이트 주소를 넣으면 피드를 찾아 줍니다. 같은 {d.ttl}분마다 받습니다.</p>
          {rows.filter((r) => r.open).map((r) => (
            <div key={r.key} className="nb-row nb-open">
              <span className={'nb-st ' + (r.ok === false ? 'bad' : r.ok ? 'ok' : '')} title={r.ok === false ? r.err : r.ok ? `${r.title} · 글 ${r.count}개` : '저장하면 받아옴'}>
                <i className={'ph ' + (r.ok === false ? 'ph-warning' : r.ok ? 'ph-check-circle' : 'ph-circle-dashed')} /></span>
              <input value={r.name} onChange={(e) => set(r.key, 'name', e.target.value)} maxLength={30} placeholder={r.title || '이름'} aria-label="피드 이름" />
              <input value={r.url} onChange={(e) => set(r.key, 'url', e.target.value)} maxLength={500} placeholder="https://blog.naver.com/… 또는 RSS 주소" aria-label="주소" required />
              <button type="button" className="ghost sq" title="빼기" onClick={() => setRows((x) => x.filter((v) => v.key !== r.key))}><i className="ph ph-x" /><span className="sr">빼기</span></button>
            </div>
          ))}
          {rows.length < d.max && <button type="button" className="ghost" onClick={() => setRows((x) => [...x, { key: ++seq.current, name: '', url: '', open: true }])}><i className="ph ph-plus" />피드 추가</button>}
        </div>
      </section>
      <div className="cluster adm-actions">
        <SaveBtn busy={busy} label="저장" />
        {d.list.length > 0 && <SaveBtn busy={busy} act="refresh" label="지금 받기" icon="arrows-clockwise" cls="ghost" />}
      </div>
    </form>
  );
}

/* ---------- 사이트 설정 ---------- */
function Row({ k, sub, children }: { k: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="set-k"><b>{k}</b>{sub && <span className="sub small">{sub}</span>}</div><div className="set-v">{children}</div></div>;
}
/** 백업 내려받기 (폼을 ./?r=backup 으로 보내면 파일이 내려옴) · 복원 · 올린 PNG 정리 */
function Backup({ d, busy, send }: { d: Any; busy: string; send: ReturnType<typeof useSend>['send'] }) {
  const down = (files: boolean) => {
    const f = document.createElement('form');
    f.method = 'post'; f.action = d.url; f.hidden = true;
    const add = (k: string, v: string) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); };
    add('csrf', d.csrf);
    if (files) add('files', '1');
    document.body.appendChild(f); f.submit(); f.remove();
  };
  return (
    <section className="panel">
      <div className="panel-head"><span className="no">H</span> 백업 <span className="lbl">BACKUP · 바로 실행</span></div>
      <div className="panel-body stack">
        {!d.zip && <p className="flash"><i className="ph ph-warning" /> 이 서버에는 zip 기능(ZipArchive)이 없어 백업할 수 없습니다.</p>}
        <div className="cluster adm-actions">
          <button type="button" className="pt" disabled={!d.zip} onClick={() => down(false)}><i className="ph ph-download-simple" />글 · 설정 백업</button>
          <button type="button" className="ghost" disabled={!d.zip} onClick={() => down(true)}><i className="ph ph-archive" />올린 파일까지 ({d.uploads})</button>
        </div>
        <p className="sub small">회원 · 글 · 덧글 · 디자인 · 메인 화면 등 DB 전체가 zip 하나에 담깁니다. 서버 접속 정보(data/config.php)와 설치한 팩은 넣지 않습니다.</p>
        <form className="adm-restore" onSubmit={submitter(send, () => '지금 내용을 백업 파일의 내용으로 모두 바꿉니다. 계속하시겠습니까?')}>
          <span className="lbl">복원 · 이 서버가 받는 크기 {d.max}</span>
          <input type="file" name="backup" accept=".zip,application/zip" required aria-label="백업 파일" />
          <label className="check danger-check"><input type="checkbox" name="confirm" /> 지금 내용을 덮어씀 (복원 전 상태는 서버에 자동으로 남김)</label>
          <SaveBtn busy={busy} act="restore" label="복원" icon="clock-counter-clockwise" cls="danger" />
        </form>
        <form className="cluster" onSubmit={submitter(send)}>
          <SaveBtn busy={busy} act="png_clean" label="올린 그림 정리" icon="broom" cls="ghost" />
          <span className="sub small">사진의 촬영 위치(GPS) · 기기 정보와 그림 프로그램이 붙인 부가 정보를 지웁니다. 그림은 그대로입니다.</span>
        </form>
      </div>
    </section>
  );
}
function Settings({ d, post, toast, api }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [icon, setIcon] = useState<string | null>(null);
  const [iconDel, setIconDel] = useState(false);   // 지우기를 눌렀으면 저장할 때 자동 아이콘으로
  return (
    <>
    <form className="stack" onSubmit={submitter(send)}>
      <section className="panel">
        <div className="panel-head"><span className="no">A</span> 기본 <span className="lbl">GENERAL</span></div>
        <div className="panel-body set-rows">
          <Row k="사이트 이름"><input name="site_title" defaultValue={d.site_title} required maxLength={100} aria-label="사이트 이름" /></Row>
          <Row k="스킨"><Sel name="skin" opts={d.skins} label="스킨" /></Row>
          <Row k="검색 엔진" sub="끄면(기본) 구글 · 네이버 같은 검색 엔진에 사이트가 나오지 않도록 막습니다.">
            <label className="check"><input type="checkbox" name="allow_index" value="1" defaultChecked={d.allow_index} /> 검색 엔진에 보이기</label></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">B</span><i className="ph ph-gauge" /> 성능 <span className="lbl">PERFORMANCE</span></div>
        <div className="panel-body set-rows">
          <Row k="창이 떠 있을 때" sub="게시판 · 글 같은 창이 열려 있는 동안 메인 화면(방의 움직임 · 화면 효과)을 멈춰 가볍게 합니다.">
            <div className="seg" role="radiogroup" aria-label="창이 떠 있을 때 메인 화면">{d.perf_pause.map((o: Opt) => (
              <label key={o.value}><input type="radio" name="perf_pause" value={o.value} defaultChecked={o.checked} /><span>{o.label}</span></label>))}</div>
          </Row>
          <p className="sub small"><i className="ph ph-info" /> 움직임 줄이기는 방문자 기기의 설정을 따릅니다 (Windows: 설정 › 접근성 › 시각 효과 › 애니메이션 효과 끄기 · 맥: 손쉬운 사용 › 디스플레이 › 동작 줄이기 · 아이폰: 손쉬운 사용 › 동작 › 동작 줄이기 · 안드로이드: 접근성 › 애니메이션 삭제). 사이트 전체의 움직임 시간은 디자인 › 애니메이션 시간에서 0으로 끌 수 있습니다.</p>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">C</span> 회원가입 <span className="lbl">SIGN UP</span></div>
        <div className="panel-body set-rows">
          <Row k="가입 받기" sub="승인제는 관리자가 승인해야 로그인할 수 있습니다.">
            <div className="seg" role="radiogroup" aria-label="가입 받기">{d.reg_opts.map((o: Opt) => (
              <label key={o.value}><input type="radio" name="registration" value={o.value} defaultChecked={o.checked} /><span>{o.label}</span></label>))}</div>
          </Row>
          <Row k="가입 시 등급"><Sel name="default_level" opts={d.default_levels} label="가입 시 등급" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">D</span> 등급 이름 <span className="lbl">LEVEL NAMES · 0–10</span></div>
        <div className="panel-body stack">
          <p className="sub small"><i className="ph ph-info" /> 비워 두면 기본 이름(Guest, Lv.1 ~ Lv.10)을 씁니다.</p>
          <div className="fields" style={{ ['--col' as string]: '110px' }}>
            {d.level_names.map((l: Any) => <Field key={l.level} label={'LV.' + l.level}><input name="level_names[]" defaultValue={l.name} maxLength={20} /></Field>)}
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">E</span> 앱 설치 <span className="lbl">PWA · HOME SCREEN</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 휴대폰의 '홈 화면에 추가'로 앱처럼 설치됩니다 (https 에서만).</p>
          <Row k="앱 아이콘" sub="정사각형 PNG, 512px 권장. 비워 두면 자동으로 만듭니다.">
            <div className="stack tight">
              {/* 앱 아이콘은 설정과 함께 저장할 때 올라감 (홈 화면 아이콘은 이 사이트의 PNG 라야 해서 바깥 주소는 받지 않음) */}
              <ImgField value={iconDel ? '' : icon ? '새 파일 — 저장하면 올라감' : d.app_icon ? d.app_icon_name || '' : '자동 아이콘'} src={icon || d.app_icon_url} label="앱 아이콘" accept="image/png" fileName="app_icon" keepFile empty="app-window"
                onFile={(f) => { setIcon(URL.createObjectURL(f)); setIconDel(false); }} onDel={(d.app_icon && !iconDel) || icon ? () => { setIcon(null); setIconDel(!!d.app_icon); } : undefined} />
              {iconDel && <input type="hidden" name="app_icon_del" value="1" />}
              <span className="sub small">저장할 때 올라갑니다.{iconDel ? ' 저장하면 자동 아이콘으로 돌아갑니다.' : ''}</span>
            </div>
          </Row>
          <Row k="짧은 이름" sub="비워 두면 사이트 이름을 씁니다."><input name="app_short" defaultValue={d.app_short} maxLength={12} placeholder={d.site_title} aria-label="짧은 이름" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">F</span> 대문 비밀번호 <span className="lbl">GATE · OPTIONAL</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 켜면 사이트에 들어올 때 비밀번호를 먼저 묻습니다. 로그인한 회원은 묻지 않습니다. 비밀번호는 암호화해 저장하므로 다시 볼 수 없습니다.</p>
          <Row k="대문 잠그기"><label className="check"><input type="checkbox" name="gate_on" value="1" defaultChecked={d.gate_on} /> 비밀번호를 넣어야 들어오기</label></Row>
          <Row k="비밀번호" sub={d.gate_set ? '바꿀 때만 입력합니다.' : '4자 이상'}>
            <div className="stack tight">
              <input type="password" name="gate_pw" autoComplete="new-password" placeholder={d.gate_set ? '바꿀 때만 입력' : '대문 비밀번호'} aria-label="대문 비밀번호" />
              <input type="password" name="gate_pw2" autoComplete="new-password" placeholder="한 번 더" aria-label="대문 비밀번호 확인" />
            </div>
          </Row>
          <Row k="힌트 (선택)"><input name="gate_hint" defaultValue={d.gate_hint} maxLength={100} placeholder="힌트" aria-label="힌트" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">G</span> 외부 서버 (라이브 기능) <span className="lbl">EXTERNAL · OPTIONAL</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 실시간 기능(채팅 · 접속자 · 알림 등)을 맡는 외부 서비스(Supabase 등)에 연결합니다.</p>
          <details className="fold sb-help">
            <summary><i className="ph ph-question" /> Supabase 연결 방법</summary>
            <div className="fold-body">
              <p><a className="btn ghost" href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer"><i className="ph ph-arrow-square-out" /> Supabase 열기</a></p>
              <ol>
                <li><b>새 프로젝트 만들기</b>: 지역(Region)은 <b>Northeast Asia (Seoul)</b>, <b>Automatically expose new tables</b> 는 체크를 끕니다. 이때 정하는 데이터베이스 비밀번호는 여기 넣지 않습니다. 따로 적어 두기만 하면 됩니다.</li>
                <li><b>표 만들기</b>: 왼쪽 메뉴 <b>SQL Editor</b> 에 아래 <b>메신저 준비 SQL</b> 을 복사해 붙여 넣고 <b>Run</b> 을 누릅니다.</li>
                <li><b>서버 주소</b>: 프로젝트 첫 화면(또는 Project Settings › Data API)의 <b>Project URL</b> 을 넣습니다.</li>
                <li><b>키</b>: Project Settings › <b>API Keys</b> 에서
                  <br />· <b>Publishable key</b> → 공개 키 칸
                  <br />· <b>Secret key</b> (Reveal 을 눌러 복사) → 관리 키 칸
                  <br /><small>예전 화면이면 anon → 공개 키, service_role → 관리 키</small></li>
                <li><b>외부 서버 쓰기</b> · <b>메신저 쓰기</b> 를 켜고 <b>연결 확인</b> 후 저장합니다.</li>
              </ol>
              <p className="small"><i className="ph ph-warning" /> 관리 키는 남에게 보여 주지 마십시오. 이 서버에만 저장됩니다.</p>
            </div>
          </details>
          <Row k="연결"><label className="check"><input type="checkbox" name="live_on" value="1" defaultChecked={d.live_on} /> 외부 서버 쓰기</label></Row>
          <Row k="서버 주소" ><input name="live_url" defaultValue={d.live_url} placeholder="https://프로젝트.supabase.co" inputMode="url" aria-label="외부 서버 주소" /></Row>
          <Row k="관리 키" sub={d.live_key_set ? <>저장된 키: {d.live_key_mask}</> : '서버에만 둡니다 (Supabase: service_role · secret)'}>
            <div className="stack tight">
              <input type="password" name="live_key" autoComplete="off" placeholder={d.live_key_set ? '바꿀 때만 입력' : '관리 키'} aria-label="관리 키" />
              {d.live_key_set && <label className="check"><input type="checkbox" name="live_key_del" value="1" /> 저장된 키 지우기</label>}
              <span className="cluster"><SaveBtn busy={busy} act="live_test" label="연결 확인" icon="plugs-connected" cls="ghost" /></span>
            </div>
          </Row>
          <Row k="공개 키" sub="방문자 브라우저가 실시간 알림을 받을 때 씁니다 (Supabase: anon · publishable)">
            <input name="live_anon" defaultValue={d.live_anon} autoComplete="off" spellCheck={false} placeholder="sb_publishable_… 또는 eyJ…" aria-label="공개 키" />
          </Row>
          <Row k="메신저" sub="회원끼리 1:1 · 단체방 · 공개 채팅방. 외부 서버가 연결돼 있을 때만 메인 화면에 단추가 나옵니다">
            <label className="check"><input type="checkbox" name="msg_on" value="1" defaultChecked={d.msg_on} /> 메신저 쓰기</label>
          </Row>
          <details className="fold">
            <summary><i className="ph ph-database" /> 메신저 준비 SQL (Supabase › SQL Editor 에서 한 번 실행)</summary>
            <div className="fold-body stack tight">
              <textarea readOnly rows={8} value={d.msg_sql} aria-label="메신저 준비 SQL" className="mono small" onFocus={(e) => e.currentTarget.select()} />
              <span className="cluster"><button type="button" className="ghost" onClick={() => { navigator.clipboard?.writeText(d.msg_sql).then(() => window.UI?.toast?.('복사했습니다.', true)); }}><i className="ph ph-copy" /> 복사</button></span>
            </div>
          </details>
        </div>
      </section>
      <div className="adm-bar"><span className="grow lbl">SETTINGS · 저장해야 적용됩니다</span><SaveBtn busy={busy} /></div>
    </form>
    <Backup d={d.backup} busy={busy} send={send} />
    <section className="panel">
      <div className="panel-head"><span className="no">I</span> 이모티콘 <span className="lbl">EMOTICON · 바로 저장</span></div>
      <div className="panel-body stack">
        <p className="sub small"><i className="ph ph-info" /> 글쓰기 에디터의 이모티콘 팔레트입니다.</p>
        <EmojiPalette api={api} manage />
      </div>
    </section>
    </>
  );
}

/* ---------- 방문자: 누가(IP · 회원) 어디서 넘어왔는지(경로) · IP 차단 목록 ---------- */
function Visitors({ d, post, toast, params, setParams }: TabProps) {
  const act = async (fields: Record<string, string>, ask: string) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    const r = await post(fd, ask);
    if (r) toast(r.msg || '처리했습니다.', true);
  };
  const ban = (ip: string, who: string) => void act({ do: 'ip_ban', ip, note: who }, `${ip} 를 차단하시겠습니까?\n이 IP 에서는 사이트에 접속할 수 없게 됩니다.`);
  const unban = (ip: string) => void act({ do: 'ip_unban', ip }, `${ip} 차단을 푸시겠습니까?`);
  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><span className="no">A</span><i className="ph ph-chart-bar" /> 요약 <span className="lbl">TODAY · 7 DAYS</span></div>
        <div className="panel-body vs-sum">
          {/* 방문자: 같은 사람(같은 IP)은 여러 번 들어와도 1명 */}
          <div className="vs-k"><span className="lbl">오늘 방문자</span><b>{d.today}</b></div>
          <div className="vs-k"><span className="lbl">어제 방문자</span><b>{d.yday}</b></div>
          <div className="vs-k"><span className="lbl">7일 방문자</span><b>{d.week}</b></div>
          <div className="vs-top"><span className="lbl">7일 동안 넘어온 곳</span>
            {d.top.length ? <ol>{d.top.map((t: Any) => <li key={t.host}><span>{t.host}</span><span className="vs-bar"><i style={{ width: `${Math.round(t.n / d.top[0].n * 100)}%` }} /></span><b>{t.n}</b></li>)}</ol>
              : <p className="sub small">아직 다른 사이트에서 넘어온 방문이 없습니다.</p>}
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">B</span><i className="ph ph-footprints" /> 방문 기록 <span className="lbl">VISITS · {d.total}</span></div>
        <div className="panel-body stack tight">
          <div className="cluster">
            <div className="seg" role="tablist" aria-label="거르기">
              {[['', '모두'], ['ext', '다른 사이트에서'], ['m', '회원만']].map(([k, t]) => (
                <button key={k} type="button" role="tab" aria-selected={d.f === k} className={d.f === k ? 'on' : ''} onClick={() => setParams({ f: k, p: '1' })}>{t}</button>
              ))}
            </div>
            <span className="grow" />
            <button type="button" className="ghost danger-t" onClick={() => void act({ do: 'clear' }, '방문 기록을 모두 지우시겠습니까? 되돌릴 수 없습니다.')}><i className="ph ph-trash" />기록 비우기</button>
          </div>
          <p className="sub small"><i className="ph ph-info" /> 주소로 들어온 첫 화면만 적습니다. 30분 안에 다시 오면 다른 사이트에서 넘어온 때만 새로 적고, 관리자 · 검색 로봇은 빼며, {d.keep}일이 지난 기록은 지웁니다.</p>
          {d.rows.length ? (
            <table className="tbl stack-sm vs-tbl">
              <thead><tr><th>시간</th><th>방문자</th><th>IP</th><th>경로</th><th>들어온 화면</th><th aria-label="더 보기" /></tr></thead>
              <tbody>
                {d.rows.map((r: Any) => (
                  <tr key={r.id} className={r.banned ? 'banned' : ''}>
                    <td data-label="시간" className="mono">{r.date}</td>
                    <td data-label="방문자">{r.member ? <b>{r.nick}</b> : <span className="sub">손님</span>}{r.ua && <span className="lbl vs-ua">{r.ua}</span>}</td>
                    <td data-label="IP" className="mono">{r.banned && <i className="ph ph-prohibit t-danger" title="차단된 IP" />}{r.ip}{r.ip === d.me && <span className="tag">나</span>}</td>
                    <td data-label="경로">{r.host ? <a href={r.ref} target="_blank" rel="noopener noreferrer nofollow" title={r.ref}><i className="ph ph-arrow-square-in" />{r.host}</a> : <span className="sub">직접 · 즐겨찾기</span>}</td>
                    <td data-label="들어온 화면" className="mono vs-path" title={r.path}>{r.path}</td>
                    <td>{r.ip !== d.me && <RowMenu label="더 보기" items={r.banned ? [{ icon: 'lock-open', text: '이 IP 차단 풀기', on: () => unban(r.ip) }] : [{ icon: 'prohibit', text: '이 IP 차단하기', danger: true, on: () => ban(r.ip, r.nick) }]} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="sub">기록이 없습니다.</p>}
          <Pager2 d={d} params={params} setParams={setParams} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">C</span><i className="ph ph-prohibit" /> 차단한 IP <span className="lbl">BANNED · {d.bans.length}</span></div>
        <div className="panel-body stack tight">
          <p className="sub small">차단한 IP 에서는 사이트에 접속할 수 없습니다. 관리자로 로그인해 있으면 막히지 않습니다.</p>
          {d.bans.length ? d.bans.map((b: Any) => (
            <div key={b.ip} className="adm-crow vs-ban">
              <i className="ph ph-prohibit t-danger" />
              <span className="adm-crow-i"><b className="mono">{b.ip}</b><span className="lbl">{b.date}{b.note && ` · ${b.note}`}</span></span>
              <button type="button" className="ghost" onClick={() => unban(b.ip)}><i className="ph ph-lock-open" />풀기</button>
            </div>
          )) : <p className="sub">차단한 IP 가 없습니다.</p>}
          <form className="cluster" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, ip = (f.elements.namedItem('ip') as HTMLInputElement).value.trim(); if (ip) ban(ip, ''); }}>
            <label className="grow"><span className="sr">차단할 IP</span><input name="ip" className="mono" placeholder="차단할 IP 직접 넣기 (예: 203.0.113.7)" maxLength={45} /></label>
            <button type="submit" className="danger"><i className="ph ph-prohibit" />차단</button>
          </form>
        </div>
      </section>
    </div>
  );
}

/* ---------- 음악: 켜기 · 유튜브 · 섞어 재생 · 환경음 처음 음량 (플레이어 모양 · 위치는 디자인 탭) ---------- */
function Music({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [amb, setAmb] = useState<Record<string, number>>(d.amb || {});
  const [ambOn, setAmbOn] = useState<boolean>(!!d.ambient);
  useEffect(() => { setAmb(d.amb || {}); setAmbOn(!!d.ambient); }, [d]);
  return (
    <form className="stack" onSubmit={submitter(send)}>
      <section className="panel">
        <div className="panel-head"><span className="no">A</span><i className="ph ph-music-notes" /> 음악 <span className="lbl">YOUTUBE PLAYLIST · ALWAYS ON</span></div>
        <div className="panel-body stack">
          <label className="check"><input type="checkbox" name="on" value="1" defaultChecked={d.on} /> 사이트에서 음악을 틉니다 <span className="sub small">(재생 목록이나 환경음이 있어야 켜집니다.)</span></label>
          <Field label="유튜브 주소 (재생 목록 또는 곡 하나)"><input name="src" defaultValue={d.list_url} placeholder="https://www.youtube.com/playlist?list=… 또는 https://youtu.be/…" className="mono" maxLength={300} /></Field>
          <label className="check"><input type="checkbox" name="shuffle" value="1" defaultChecked={d.shuffle} /> 처음 들어올 때 순서를 섞습니다 <span className="sub small">(방문자가 플레이어의 셔플 · 반복 단추로 바꾸면 그 사람 브라우저에는 그 설정이 남습니다)</span></label>
          <p className="sub small"><i className="ph ph-info" /> 플레이어 모양과 위치는 디자인 &gt; 테마 &gt; 뮤직 플레이어에서 고릅니다.</p>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">B</span><i className="ph ph-waveform" /> 환경음 <span className="lbl">AMBIENT · {d.ambs.length}</span></div>
        <div className="panel-body stack">
          <label className="check"><input type="checkbox" name="ambient" value="1" checked={ambOn} onChange={(e) => setAmbOn(e.target.checked)} /> 환경음 쓰기</label>
          <p className="sub small">방문자가 처음 들어왔을 때의 음량입니다. 들어온 뒤에는 방문자마다 자기 플레이어에서 따로 바꿀 수 있습니다.</p>
          {ambOn && (
            <div className="amb-grid" role="group" aria-label="환경음 음량">
              {d.ambs.map((x: Any) => {
                const v = +(amb[x.id] || 0);
                return (
                  <label key={x.id} className={'amb-row' + (v > 0 ? ' on' : '')}>
                    <i className={'ph ph-' + x.icon} /><span>{x.name}</span>
                    <input type="range" name={`amb[${x.id}]`} min={0} max={100} step={5} value={v} aria-label={x.name + ' 음량'}
                      onChange={(e) => { const n = +e.target.value; setAmb((m) => ({ ...m, [x.id]: n })); (window as Any).ORAmbient?.set?.(x.id, n, x); }} />
                    <output>{v}</output>
                  </label>
                );
              })}
              <p className="sub small amb-note"><i className="ph ph-info" /> 막대를 움직이면 바로 미리 들립니다. (플레이어가 켜진 사이트에서) 저장해야 방문자의 처음 음량이 바뀝니다.</p>
            </div>
          )}
          {!ambOn && Object.keys(amb).map((k) => <input key={k} type="hidden" name={`amb[${k}]`} value={amb[k]} />)}
        </div>
      </section>
      <div className="cluster adm-actions"><SaveBtn busy={busy} label="저장" /></div>
    </form>
  );
}

export const TABS: Record<string, (p: TabProps) => React.ReactNode> = { users: Users, boards: Boards, content: Content, menus: Menus, design: DesignTab, main: MainTab, music: Music, packs: Packs, neighbors: Neighbors, visitors: Visitors, settings: Settings };
