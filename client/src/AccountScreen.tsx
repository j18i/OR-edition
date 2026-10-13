import { ImgField } from './ImgField';
import { useEffect, useRef, useState } from 'react';
import type { Api } from './api';
import type { MeInfo } from './types';
import type { Any } from './boards/common';

/* 홈 앱의 계정 화면: 로그인 · 가입 · 내 정보 (스킨의 login.html · register.html · me.html 과 같은 마크업)
   로그인·가입이 끝나면 홈을 새로 그림 (방 편집 단추·내 정보 상자 등이 로그인 상태에 따라 다름) */

export type AccountKind = 'login' | 'register' | 'me';
export function accountRoute(url: string): AccountKind | null {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    const r = u.searchParams.get('r');
    return r === 'login' || r === 'register' || r === 'me' ? r : null;
  } catch { return null; }
}

interface Nav {
  close(): void;
  setUrl(u: string): void;
  setTitle(t: string): void;
  onMe(me: MeInfo): void;   // 닉네임·사진이 바뀌면 왼쪽 아래 내 정보 상자도
}

const toast = (m: string, ok?: boolean) => window.UI?.toast?.(m, ok);
const msgOf = (e: unknown) => String((e as Error).message || e);

export function AccountScreen({ url, api, nav }: { url: string; api: Api; nav: Nav }) {
  const kind = accountRoute(url)!;
  return (
    <div className="as-page acc-page">
      {kind === 'me' ? <Me api={api} nav={nav} /> : <Auth key={kind} kind={kind} api={api} nav={nav} />}
    </div>
  );
}

/** 로그인 · 가입 */
function Auth({ kind, api, nav }: { kind: 'login' | 'register'; api: Api; nav: Nav }) {
  const [info, setInfo] = useState<Any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    nav.setTitle(kind === 'login' ? '로그인' : '회원가입');
    api<Any>('account').then(setInfo).catch((e) => setErr(msgOf(e)));
  }, [kind]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (info && !info.user) form.current?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus(); }, [info]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !info) return;
    const fd = new FormData(form.current!);
    fd.set('csrf', info.csrf);
    setBusy(true); setErr('');
    try {
      const r = await api<Any>(kind, fd);
      if (kind === 'register' && r && r.pending) {
        toast('가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있습니다.', true);
        nav.setUrl(info.login);
        return;
      }
      toast(kind === 'login' ? '로그인했습니다.' : '가입을 환영합니다!', true);
      window.setTimeout(() => location.replace(location.pathname), 350);   // 로그인 상태로 홈을 다시 그림 (주소의 ?r=login 은 빼고)
    } catch (x) { setErr(msgOf(x)); setBusy(false); }
  };

  if (!info) return err ? <p className="flash">{err}</p> : null;
  if (info.user) return <div className="narrow"><p className="muted">이미 로그인되어 있습니다.</p></div>;
  if (kind === 'login') {
    return (
      <div className="narrow">
        <h1>로그인</h1>
        {err && <p className="error" role="alert">{err}</p>}
        <form ref={form} className="form" onSubmit={submit}>
          <label>아이디 <input name="username" autoComplete="username" required /></label>
          <label>비밀번호 <input type="password" name="password" autoComplete="current-password" required /></label>
          <input type="hidden" name="remember" value="0" />
          <label className="check"><input type="checkbox" name="remember" value="1" defaultChecked /> 로그인 유지 <small className="muted">(공용 컴퓨터에서는 끄기)</small></label>
          <button className="btn pt" type="submit" disabled={busy}><i className="ph ph-sign-in" />로그인</button>
        </form>
        {info.mode !== 'closed' && <p className="muted">계정이 없으십니까? <a href={info.register} onClick={(e) => { e.preventDefault(); nav.setUrl(info.register); }}>가입하기</a></p>}
      </div>
    );
  }
  return (
    <div className="narrow">
      <h1>회원가입</h1>
      {info.mode === 'closed' ? <p className="muted">지금은 가입을 받지 않습니다.</p> : (
        <>
          {info.mode === 'approve' && <p className="muted">가입을 신청하면 관리자가 승인한 뒤 로그인할 수 있습니다.</p>}
          {err && <p className="error" role="alert">{err}</p>}
          <form ref={form} className="form" onSubmit={submit}>
            <label>아이디 <small className="muted">영문 소문자·숫자·_ 3~20자</small>
              <input name="username" pattern="[a-z0-9_]{3,20}" autoComplete="username" required /></label>
            <label>닉네임 <input name="nickname" maxLength={20} required /></label>
            <label>이메일 <input type="email" name="email" maxLength={190} autoComplete="email" required /></label>
            <label>비밀번호 <small className="muted">8자 이상</small>
              <input type="password" name="password" minLength={8} autoComplete="new-password" required /></label>
            <label>비밀번호 확인 <input type="password" name="password2" minLength={8} autoComplete="new-password" required /></label>
            <div className="hp" aria-hidden="true"><label>웹사이트 <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <button className="btn pt" type="submit" disabled={busy}><i className="ph ph-user-plus" />가입</button>
          </form>
          <p className="muted">계정이 있으십니까? <a href={info.login} onClick={(e) => { e.preventDefault(); nav.setUrl(info.login); }}>로그인</a></p>
        </>
      )}
    </div>
  );
}

/** 내 정보: 프로필 사진 · 닉네임 · 비밀번호 (세 가지는 따로 저장) */
function Me({ api, nav }: { api: Api; nav: Nav }) {
  const [d, setD] = useState<Any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [pick, setPick] = useState<string | null>(null);   // 고른 새 사진 미리보기
  useEffect(() => {
    nav.setTitle('회원정보 수정');
    api<Any>('me').then(setD).catch((e) => setErr(msgOf(e)));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (pick) URL.revokeObjectURL(pick); }, [pick]);

  /** 폼 그대로 보내기 (닉네임 · 비밀번호) */
  const send = (f: HTMLFormElement, act: string) => sendFd(new FormData(f), act, f);
  /** 프로필 사진 (ImgField: 파일 · 바깥 주소 · 지우기) 은 폼 없이 */
  const sendFd = async (fd: FormData, act: string, f?: HTMLFormElement) => {
    if (busy) return;
    fd.set('do', act);
    setBusy(act); setErr('');
    try {
      const r = await api<Any>('me', fd);
      if (r.left) { toast('탈퇴했습니다.', true); window.setTimeout(() => location.replace(location.pathname), 600); return; }
      setD((x: Any) => ({ ...x, me: r.me }));
      nav.onMe(r.card);
      if (f && act !== 'nick' && act !== 'email') f.reset();
      if (act === 'avatar' || act === 'avatar_url' || act === 'avatar_del') setPick(null);
      toast(act === 'pw' ? '비밀번호를 바꿨습니다.' : act === 'nick' ? '닉네임을 바꿨습니다.' : act === 'email' ? '이메일을 바꿨습니다.' : act === 'avatar_del' ? '프로필 사진을 지웠습니다.' : '프로필 사진을 바꿨습니다.', true);
    } catch (x) { setErr(msgOf(x)); toast(msgOf(x), false); if (act === 'avatar') setPick(null); }
    setBusy('');
  };

  if (!d) return err ? <p className="flash">{err}</p> : null;
  const me = d.me;
  return (
    <section className="me-page">
      <header className="me-card">
        <span className="me-big" aria-hidden="true">{pick || me.avatar ? <img src={pick || me.avatar} alt="" /> : me.initial}</span>
        <span className="stack tight"><b className="me-name">{me.nickname}</b><span className="sub small">@{me.username} · {me.level_name}</span>
          <span className="lbl">POSTS {me.posts} · COMMENTS {me.comments}</span></span>
      </header>
      {err && <p className="error" role="alert">{err}</p>}

      <div className="me-sec">
        <h2 className="lbl"><i className="ph ph-image-square" /> 프로필 사진</h2>
        <div className="me-img">
          <ImgField value={me.avatar_name || ''} src={pick || me.avatar || ''} label="프로필 사진" empty="image-square" cover busy={busy === 'avatar' || busy === 'avatar_url'} disabled={!!busy}
            onFile={(f) => { setPick(URL.createObjectURL(f)); const fd = new FormData(); fd.set('avatar', f); void sendFd(fd, 'avatar'); }}
            onUrl={(u) => { const fd = new FormData(); fd.set('url', u); void sendFd(fd, 'avatar_url'); }}
            onDel={() => { if (confirm('프로필 사진을 지우시겠습니까?')) void sendFd(new FormData(), 'avatar_del'); }} />
          <span className="sub small">그림 칸을 눌러 고르면 바로 올라갑니다. 옆 칸에 바깥 그림 주소를 넣어도 됩니다. PNG · JPG · GIF · WebP, {d.avatar_kb}KB 이하</span>
        </div>
      </div>

      <form className="me-sec" onSubmit={(e) => { e.preventDefault(); void send(e.currentTarget, 'nick'); }}>
        <h2 className="lbl"><i className="ph ph-identification-badge" /> 닉네임</h2>
        <label className="field"><span>닉네임 (1~20자 · 지금까지 쓴 글과 덧글의 이름도 같이 바뀜)</span>
          <input name="nickname" defaultValue={me.nickname} key={me.nickname} maxLength={20} required autoComplete="nickname" /></label>
        <div className="me-acts"><span className="grow" /><button type="submit" className="pt" disabled={!!busy}><i className="ph ph-check" />바꾸기</button></div>
      </form>

      <form className="me-sec" onSubmit={(e) => { e.preventDefault(); void send(e.currentTarget, 'email'); }}>
        <h2 className="lbl"><i className="ph ph-envelope-simple" /> 이메일</h2>
        <label className="field"><span>이메일</span>
          <input type="email" name="email" defaultValue={me.email || ''} key={me.email || ''} maxLength={190} required autoComplete="email" /></label>
        <div className="me-acts"><span className="grow" /><button type="submit" className="pt" disabled={!!busy}><i className="ph ph-check" />바꾸기</button></div>
      </form>

      <form className="me-sec" onSubmit={(e) => { e.preventDefault(); void send(e.currentTarget, 'pw'); }}>
        <h2 className="lbl"><i className="ph ph-key" /> 비밀번호</h2>
        <label className="field"><span>지금 비밀번호</span><input type="password" name="current" required autoComplete="current-password" /></label>
        <label className="field"><span>새 비밀번호 (8자 이상)</span><input type="password" name="password" minLength={8} required autoComplete="new-password" /></label>
        <label className="field"><span>새 비밀번호 확인</span><input type="password" name="password2" minLength={8} required autoComplete="new-password" /></label>
        <div className="me-acts"><span className="grow" /><button type="submit" className="pt" disabled={!!busy}><i className="ph ph-lock-key" />바꾸기</button></div>
      </form>

      <details className="me-sec fold me-leave">
        <summary className="lbl"><i className="ph ph-sign-out" /> 탈퇴</summary>
        <form className="fold-body stack" onSubmit={(e) => { e.preventDefault(); if (confirm('정말 탈퇴하시겠습니까? 계정과 프로필 사진이 지워지고 되돌릴 수 없습니다.')) void send(e.currentTarget, 'leave'); }}>
          <p className="sub small">계정과 프로필 사진이 지워집니다. 쓴 글과 덧글은 이름만 남습니다.</p>
          <label className="field"><span>비밀번호 확인</span><input type="password" name="current" required autoComplete="current-password" /></label>
          <div className="me-acts"><span className="grow" /><button type="submit" className="danger" disabled={!!busy}><i className="ph ph-user-minus" />탈퇴하기</button></div>
        </form>
      </details>
    </section>
  );
}
