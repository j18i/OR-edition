import { useEffect, useState } from 'react';
import type { Api } from '../api';
import type { Any } from '../boards/common';
import { DesignTab } from './DesignTab';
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

/* ---------- 회원 ---------- */
function Users({ d, post, toast, params, setParams, ver }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [q, setQ] = useState(d.q || '');
  const [open, setOpen] = useState<number | null>(null);   // 고치는 중인 회원
  const req = d.pending_n > 0 || d.reg_mode === 'approve';
  return (
    <div className="stack">
      {req && (
        <section className="panel">
          <div className="panel-head"><span className="no">A</span> 가입 신청 <span className={'tag ' + (d.pending_n ? 'pt' : 'ink')}>{d.pending_n}</span><span className="lbl">SIGN-UP REQUESTS · {d.reg_label}</span></div>
          <div className="panel-body stack">
            {d.reg_mode !== 'approve' && <p className="sub small"><i className="ph ph-info" /> 지금 가입 방식은 &lsquo;{d.reg_label}&rsquo;입니다. 신청을 받으려면 사이트 설정 &gt; 회원가입에서 &lsquo;가입 신청 후 승인&rsquo;을 고르세요.</p>}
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
                  <form className="cluster adm-right" onSubmit={submitter(send, () => `가입 신청 ${d.pending_n}건을 모두 수락할까요?`)}>
                    <SaveBtn busy={busy} act="approve_all" label={`모두 수락 (${d.pending_n})`} icon="checks" cls="ghost" />
                  </form>
                )}
              </>
            ) : <p className="sub small">기다리는 가입 신청이 없어요.</p>}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-head"><span className="no">{req ? 'B' : 'A'}</span> 회원 목록 <span className="tag ink">{d.total}</span>
          <span className="lbl">MEMBER INDEX · 최고 관리자 {d.admins}</span></div>
        <div className="panel-body stack">
          <form className="cluster adm-search" onSubmit={(e) => { e.preventDefault(); setParams({ ...params, q, p: '1' }); }}>
            <label className="grow"><span className="sr">검색어</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="아이디 · 닉네임 검색" /></label>
            <button type="submit"><i className="ph ph-magnifying-glass" /><span>검색</span></button>
          </form>
          <div className="adm-users">
            {d.users.map((u: Any) => (
              <div key={u.id + ':' + ver} className={'adm-user' + (open === u.id ? ' on' : '')}>
                <span className="adm-user-i"><span className="lbl">#{u.id}</span><b>{u.username}</b><span>{u.nickname}</span>
                  <span className={'tag' + (u.super ? ' pt' : '')}>{u.super && <i className="ph ph-crown-simple" />}{u.level_name}</span>
                  {u.is_me && <span className="tag ink">본인</span>}
                  {u.banned && <span className="tag danger">차단</span>}
                  <span className="sub small">가입 {u.joined} · 최근 {u.last_login || '—'} · 글 {u.posts}</span></span>
                <span className="cluster">
                  <button type="button" className={'ghost' + (open === u.id ? ' on' : '')} aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? null : u.id)}><i className="ph ph-pencil-simple" />편집</button>
                  {u.lock ? (
                    <button type="button" className="ghost adm-lock" disabled title={u.lock} aria-label={'삭제 잠김: ' + u.lock}><i className="ph ph-lock-simple" />삭제</button>
                  ) : (
                    <form onSubmit={submitter(send, () => `'${u.username}' 회원을 지울까요? 쓴 글 ${u.posts}개와 댓글은 이름만 남고, 되돌릴 수 없습니다.`)}>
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
          <Field label="한 장 최대 (KB)"><input type="number" name="bo[img_kb]" min={100} max={20480} defaultValue={opt.img_kb} /></Field>
          {type === 'gallery' && <>
            <Field label="갤러리 보기"><select name="bo[mode]" defaultValue={opt.is_masonry ? 'masonry' : 'slide'}><option value="masonry">틈 없이 쌓기</option><option value="slide">슬라이드</option></select></Field>
            <Field label="갤러리 열 수"><input type="number" name="bo[cols]" min={2} max={6} defaultValue={opt.cols} /></Field>
          </>}
          {type !== 'gallery' && <><input type="hidden" name="bo[mode]" value={opt.mode} /><input type="hidden" name="bo[cols]" value={opt.cols} /></>}
          {type === 'timeline' ? <>
            <Field label="큰 그림 가로 기준 (px)"><input type="number" name="bo[tl_big]" min={100} max={4000} step={10} defaultValue={opt.tl_big ?? 600} title="원본 가로가 이 값 이상이면 가로를 꽉 채워 보임" /></Field>
            <Field label="옆 그림 가로 (px)"><input type="number" name="bo[tl_side]" min={80} max={480} step={10} defaultValue={opt.tl_side ?? 220} title="기준보다 작은 그림은 이 폭으로 왼쪽에 붙고 본문은 오른쪽" /></Field>
            <p className="sub small adm-wide"><i className="ph ph-info" /> 원본 가로가 '큰 그림 가로 기준' 이상인 그림은 가로를 꽉 채우고, 그보다 작은 그림은 '옆 그림 가로' 폭으로 줄여 왼쪽에 붙이고 본문을 오른쪽에 둡니다. 좁은 화면(560px 이하)에서는 모두 꽉 채웁니다.</p>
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
      <p className="sub adm-note"><i className="ph ph-info" /> 등급 0 = 손님(비회원). 설정한 등급 이상만 읽기·쓰기·댓글이 됩니다.</p>
      {d.boards.map((b: Any, i: number) => (
        <details key={b.id} className="fold" data-bo={b.slug} open={hasFocus ? b.slug === focus : i === 0}>
          <summary><span className="tag ink">{i + 1}</span> <i className={'ph ph-' + b.type_icon} /> {b.name} <span className="lbl">/{b.slug} · {b.type_name}</span> <span className="tag">{b.posts} POSTS</span></summary>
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

/* ---------- 메뉴 ---------- */
function MenuRow({ m, d, busy, send, isNew }: { m: Any; d: Any; busy: string; send: ReturnType<typeof useSend>['send']; isNew?: boolean }) {
  const [icon, setIcon] = useState(m.icon || '');
  const [label, setLabel] = useState(m.label || '');
  const [url, setUrl] = useState(m.url || '');
  return (
    <form className="adm-menu" onSubmit={submitter(send, (act) => (act === 'delete' ? `'${m.label}' 메뉴를 지울까요?` : undefined))}>
      <input type="hidden" name="id" value={isNew ? 0 : m.id} />
      <span className="adm-menu-ic" aria-hidden="true"><i className={'ph ph-' + (icon || 'dot-outline')} /></span>
      <Field label="아이콘"><input name="icon" value={icon} onChange={(e) => setIcon(e.target.value.toLowerCase())} maxLength={40} placeholder="house" /></Field>
      <Field label="이름"><input name="label" value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} /></Field>
      <Field label="링크" cls="adm-url"><input name="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="./?r=board&b=free" required /></Field>
      <Field label="보이는 등급"><Sel name="min_level" opts={isNew ? d.new_levels : m.levels} /></Field>
      <Field label="순서" cls="adm-sort"><input name="sort" type="number" defaultValue={isNew ? 0 : m.sort} /></Field>
      <span className="cluster adm-row-btns">
        {!isNew && <SaveBtn busy={busy} act="delete" label="삭제" icon="trash" cls="danger" />}
        <SaveBtn busy={busy} label={isNew ? '추가' : '저장'} icon={isNew ? 'plus' : 'floppy-disk'} />
      </span>
      {isNew && (
        <div className="adm-fill">
          <span className="lbl">게시판 링크 — 누르면 위 칸이 채워짐</span>
          <div className="cluster">{d.board_links.map((b: Any) => (
            <button key={b.url} type="button" className="ghost" title={b.url} onClick={() => { setIcon(b.icon); setLabel(b.name); setUrl(b.url); }}><i className={'ph ph-' + b.icon} />{b.name}</button>
          ))}</div>
        </div>
      )}
    </form>
  );
}
function Menus({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  return (
    <div className="stack">
      <p className="sub adm-note"><i className="ph ph-info" /> 스킨의 메뉴 자리에 나오는 항목입니다. 아이콘은 메뉴가 좁아지거나 도크 모양일 때 대신 보입니다(<a href="https://phosphoricons.com" target="_blank" rel="noopener">아이콘 이름</a>). "보이는 등급" 미만에게는 숨겨집니다.</p>
      <section className="panel">
        <div className="panel-head"><i className="ph ph-list-bullets" /> 메뉴 항목 <span className="lbl">NAV ITEMS</span></div>
        <div className="panel-body stack tight">
          {d.menus.map((m: Any) => <MenuRow key={m.id} m={m} d={d} busy={busy} send={send} />)}
          {!d.menus.length && <p className="sub">메뉴가 없습니다.</p>}
        </div>
      </section>
      <details className="fold">
        <summary><i className="ph ph-plus-square" /> 새 메뉴 <span className="lbl">NEW ITEM</span></summary>
        <div className="fold-body"><MenuRow m={{}} d={d} busy={busy} send={send} isNew /></div>
      </details>
    </div>
  );
}

/* ---------- 팩 ---------- */
function Packs({ d, post, toast }: TabProps) {
  const { busy, send } = useSend(post, toast);
  return (
    <div className="stack">
      <p className="sub adm-note"><i className="ph ph-info" /> 판매·배포용 팩입니다. 원룸 가구 · 디자인 프리셋 · 화면 효과 · 게시판 스킨을 zip 하나로 설치합니다. 끈 팩은 사이트와 고르는 목록에서 빠집니다.</p>
      <section className="panel">
        <div className="panel-head"><i className="ph ph-upload-simple" /> 팩 설치 <span className="lbl">INSTALL · ZIP</span></div>
        <div className="panel-body stack">
          <form className="adm-pack-up" onSubmit={submitter(send)}>
            <Field label="팩 파일 (.zip)"><input type="file" name="pack" accept=".zip,application/zip" required /></Field>
            <SaveBtn busy={busy} act="install" label="설치" icon="package" />
          </form>
          <p className="sub small">zip 맨 위(또는 폴더 하나 안)에 <code>pack.json</code> 이 있어야 합니다. 같은 id 의 팩을 올리면 새 버전으로 바뀝니다.
            그림·CSS·JS·글꼴·소리·게시판 템플릿만 받고, 서버 실행 파일은 받지 않습니다. 이 서버가 받는 파일 크기 한도: <b>{d.upload_max}</b></p>
          {!d.zip && <p className="flash"><i className="ph ph-warning" /> 이 서버에는 zip 기능(ZipArchive)이 없어 설치할 수 없습니다. 팩 폴더를 FTP 로 assets/packs/ 에 올려도 됩니다.</p>}
        </div>
      </section>
      {d.kinds.map((k: Any) => (
        <section key={k.code} className="panel">
          <div className="panel-head"><span className="no">{k.no}</span><i className={'ph ph-' + k.icon} /> {k.label} <span className="lbl">{k.code} · {k.count}</span></div>
          <div className="panel-body stack tight">
            {k.packs.map((p: Any) => (
              <form key={p.id} className={'adm-pack' + (p.on ? '' : ' off')} onSubmit={submitter(send, (act) => (act === 'delete' ? `'${p.name}' 팩을 지울까요? 이 팩의 가구·효과·프리셋을 쓰던 곳은 기본으로 돌아갑니다.` : undefined))}>
                <input type="hidden" name="id" value={p.id} />
                <div className="adm-pack-i">
                  <div className="adm-pack-t"><b>{p.name}</b><span className="lbl">{p.id}{p.version && ' · v' + p.version}</span>{p.base && <span className="tag ink">기본</span>}{!p.on && <span className="tag">꺼짐</span>}</div>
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

/* ---------- 사이트 설정 ---------- */
function Row({ k, sub, children }: { k: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="set-k"><b>{k}</b>{sub && <span className="sub small">{sub}</span>}</div><div className="set-v">{children}</div></div>;
}
function Settings({ d, post, toast, api }: TabProps) {
  const { busy, send } = useSend(post, toast);
  const [icon, setIcon] = useState<string | null>(null);
  return (
    <>
    <form className="stack" onSubmit={submitter(send)}>
      <section className="panel">
        <div className="panel-head"><span className="no">A</span> 기본 <span className="lbl">GENERAL</span></div>
        <div className="panel-body set-rows">
          <Row k="사이트 이름" sub="브라우저 탭·로고 자리에 나옴"><input name="site_title" defaultValue={d.site_title} required maxLength={100} aria-label="사이트 이름" /></Row>
          <Row k="스킨" sub="skins/ 폴더 안의 스킨"><Sel name="skin" opts={d.skins} label="스킨" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">B</span> 회원가입 <span className="lbl">SIGN UP</span></div>
        <div className="panel-body set-rows">
          <Row k="가입 받기" sub="승인제면 관리자 > 회원에서 승인해야 로그인할 수 있음 · 받지 않으면 가입 링크가 사라짐">
            <div className="seg" role="radiogroup" aria-label="가입 받기">{d.reg_opts.map((o: Opt) => (
              <label key={o.value}><input type="radio" name="registration" value={o.value} defaultChecked={o.checked} /><span>{o.label}</span></label>))}</div>
          </Row>
          <Row k="가입 시 등급" sub="새 회원이 처음 받는 등급"><Sel name="default_level" opts={d.default_levels} label="가입 시 등급" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">C</span> 등급 이름 <span className="lbl">LEVEL NAMES · 0–10</span></div>
        <div className="panel-body stack">
          <p className="sub small"><i className="ph ph-info" /> 0 = 손님(비회원), 10 = 관리자. 비워 두면 기본 이름(Guest, Lv.1 ~ Lv.10)이 쓰입니다.</p>
          <div className="fields" style={{ ['--col' as string]: '110px' }}>
            {d.level_names.map((l: Any) => <Field key={l.level} label={'LV.' + l.level}><input name="level_names[]" defaultValue={l.name} maxLength={20} /></Field>)}
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">D</span> 앱 설치 <span className="lbl">PWA · HOME SCREEN</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 휴대폰 브라우저의 '홈 화면에 추가'로 앱처럼 설치됩니다 (https 주소에서만). 색은 디자인의 포인트·베이스 색을 씁니다.</p>
          <Row k="앱 아이콘" sub="정사각형 PNG, 192~1024px (512px 권장). 없으면 사이트 이름 첫 글자 + 포인트 색으로 자동">
            <div className="stack tight">
              <span className="cluster"><label className="adm-appicon-pick" tabIndex={0} role="button" title="눌러서 아이콘 고르기 (저장할 때 올라감)" aria-label="앱 아이콘 고르기"
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.click(); } }}>
                  <img className="adm-appicon" src={icon || d.app_icon_url} alt="지금 앱 아이콘" width={48} height={48} /><span className="pick-ov" aria-hidden="true"><i className="ph ph-upload-simple" /></span>
                  <input type="file" name="app_icon" accept="image/png" hidden onChange={(e) => { const f = e.target.files?.[0]; setIcon(f ? URL.createObjectURL(f) : null); }} /></label>
                <span className="sub small">아이콘을 눌러 고르기{icon ? ' — 저장하면 올라갑니다' : ''}</span></span>
              {d.app_icon && <label className="check"><input type="checkbox" name="app_icon_del" value="1" /> 올린 아이콘 지우기 (자동 아이콘으로)</label>}
            </div>
          </Row>
          <Row k="짧은 이름" sub="홈 화면 아이콘 아래 이름 (12자). 비우면 사이트 이름"><input name="app_short" defaultValue={d.app_short} maxLength={12} placeholder={d.site_title} aria-label="짧은 이름" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">E</span> 대문 비밀번호 <span className="lbl">GATE · OPTIONAL</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 켜면 사이트에 들어올 때 로고 아래 비밀번호 칸이 먼저 나옵니다. 로그인한 회원은 그냥 지나가고, 대문에서 회원 로그인도 할 수 있습니다. 비밀번호는 암호화해서 저장하고 화면으로는 보내지 않으므로 여기서도 다시 볼 수 없습니다. 바꾸면 이미 들어온 사람도 다시 넣어야 합니다.</p>
          <Row k="대문 잠그기"><label className="check"><input type="checkbox" name="gate_on" value="1" defaultChecked={d.gate_on} /> 비밀번호를 넣어야 들어오기</label></Row>
          <Row k="비밀번호" sub={d.gate_set ? '정해져 있음 — 바꿀 때만 새로 입력' : '아직 없음 (4자 이상)'}>
            <div className="stack tight">
              <input type="password" name="gate_pw" autoComplete="new-password" placeholder={d.gate_set ? '바꿀 때만 입력' : '대문 비밀번호'} aria-label="대문 비밀번호" />
              <input type="password" name="gate_pw2" autoComplete="new-password" placeholder="한 번 더" aria-label="대문 비밀번호 확인" />
            </div>
          </Row>
          <Row k="힌트 (선택)" sub="비밀번호 칸 아래에 보이는 한 줄. 비우면 안 보임"><input name="gate_hint" defaultValue={d.gate_hint} maxLength={100} placeholder="힌트" aria-label="힌트" /></Row>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><span className="no">F</span> 라이브 서버 <span className="lbl">LIVE · OPTIONAL</span></div>
        <div className="panel-body set-rows">
          <p className="sub small"><i className="ph ph-info" /> 채팅·접속자 같은 실시간 기능을 위한 선택 연결입니다. 꺼 두면 사이트는 지금처럼 동작합니다. 키는 이 서버에만 저장되고 방문자 브라우저로는 보내지 않습니다.</p>
          <Row k="연결"><label className="check"><input type="checkbox" name="live_on" value="1" defaultChecked={d.live_on} /> 라이브 서버 쓰기</label></Row>
          <Row k="서버 주소" sub="https://… (로컬 시험은 http://localhost 도 됨)"><input name="live_url" defaultValue={d.live_url} placeholder="https://live.example.com" inputMode="url" aria-label="라이브 서버 주소" /></Row>
          <Row k="API 키" sub={d.live_key_set ? <>저장된 키: {d.live_key_mask} — 바꿀 때만 새로 입력</> : '아직 없음'}>
            <div className="stack tight">
              <input type="password" name="live_key" autoComplete="off" placeholder={d.live_key_set ? '바꿀 때만 입력' : 'API 키'} aria-label="API 키" />
              {d.live_key_set && <label className="check"><input type="checkbox" name="live_key_del" value="1" /> 저장된 키 지우기</label>}
              <span className="cluster"><SaveBtn busy={busy} act="live_test" label="연결 확인" icon="plugs-connected" cls="ghost" /></span>
            </div>
          </Row>
        </div>
      </section>
      <div className="adm-bar"><span className="grow lbl">SETTINGS · 저장해야 적용됩니다</span><SaveBtn busy={busy} /></div>
    </form>
    <section className="panel">
      <div className="panel-head"><span className="no">G</span> 이모티콘 <span className="lbl">EMOTICON · 바로 저장</span></div>
      <div className="panel-body stack">
        <p className="sub small"><i className="ph ph-info" /> 글쓰기 에디터의 이모티콘 팔레트입니다. 그림 팔레트는 본문에 그림으로, 글자 팔레트는 글자 그대로 들어갑니다. 에디터의 팔레트에서도 관리자는 바로 등록할 수 있습니다.</p>
        <EmojiPalette api={api} manage />
      </div>
    </section>
    </>
  );
}

export const TABS: Record<string, (p: TabProps) => React.ReactNode> = { users: Users, boards: Boards, menus: Menus, design: DesignTab, main: MainTab, packs: Packs, settings: Settings };
