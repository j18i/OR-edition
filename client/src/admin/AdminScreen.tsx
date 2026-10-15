import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../api';
import type { Any } from '../boards/common';
import { TABS, type TabProps } from './tabs';
import './legacy.css';   // 예전 관리 CSS 를 .adm-app 안으로 가둔 사본 (client/tools/scope-admin-css.py)
import './admin.css';

/* 홈 앱의 관리 화면 (관리자만 내려받는 별도 파일 — App 이 React.lazy 로 불러옴)
   보안: 이 코드는 누구나 읽을 수 있는 JS 이므로 비밀은 없음. 데이터·저장은 서버 API(?r=api&a=admin)가 관리자인지·CSRF 를 매번 확인하고,
   비밀값(라이브 서버 키 등)은 서버가 가린 값만 보냄. 화면을 조작해도 서버 검사를 넘지 못함 */

export function adminTab(url: string): string {
  try { return new URL(url, location.href).searchParams.get('a') || 'users'; } catch { return 'users'; }
}

interface Nav { setUrl(u: string): void; setTitle(t: string): void; open(u: string, t?: string): void; close(): void }

const toast = (m: string, ok?: boolean) => window.UI?.toast?.(m, ok);

export default function AdminScreen({ url, api, nav }: { url: string; api: Api; nav: Nav }) {
  const tab = adminTab(url);
  const [shell, setShell] = useState<Any>(null);
  const [box, setBox] = useState<{ tab: string; d: Any } | null>(null);   // 어느 탭의 데이터인지 같이 (탭을 바꾼 순간 이전 탭 데이터로 그리지 않게)
  const data = box && box.tab === tab ? box.d : null;
  const [ver, setVer] = useState(0);              // 저장할 때마다 늘림 → 입력 칸을 새 값으로 다시 그림
  // 주소의 v · f (예: 알림 배지 → 글 · 덧글 탭의 덧글 보기) 를 처음 값으로
  const [params, setParams] = useState<Record<string, string>>(() => {
    try { const u = new URL(url, location.href), o: Record<string, string> = {}; ['v', 'f'].forEach((k) => { const x = u.searchParams.get(k); if (x) o[k] = x; }); return o; } catch { return {}; }
  });
  const [err, setErr] = useState('');
  // 관리 화면 글꼴 (사이트 글꼴 설정을 따르지 않음) — 한 번만 붙임
  useEffect(() => {
    (shell?.css || []).forEach((href: string) => {
      if (document.querySelector(`link[data-or-css="${href}"]`)) return;
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = href; l.dataset.orCss = href;
      document.head.appendChild(l);
    });
  }, [shell]);

  useEffect(() => { api<Any>('admin', null, { t: 'shell' }).then(setShell).catch((e) => setErr(String(e.message || e))); }, [api]);
  useEffect(() => {
    let alive = true;
    setErr('');
    const info = shell?.tabs?.find((x: Any) => x.key === tab);
    if (info) nav.setTitle('관리 · ' + info.label);
    api<Any>('admin', null, { t: tab, ...params }).then((d) => { if (alive) setBox({ tab, d }); }).catch((e) => { if (alive) setErr(String(e.message || e)); });
    return () => { alive = false; };
  }, [tab, params, shell]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** 저장: 그 탭의 admin_post_<탭> 로. 성공하면 새 데이터로 다시 그림 */
  const post = useCallback(async (body: FormData | Record<string, string>, confirmMsg?: string, keep = false): Promise<Any | null> => {
    if (confirmMsg && !confirm(confirmMsg)) return null;
    try {
      const r = await api<Any>('admin', body, { t: tab, ...params });
      if (!keep) { setBox({ tab, d: r.ctx }); setVer((v) => v + 1); }   // keep = 저장하지 않는 동작(연결 확인) → 입력해 둔 칸 그대로
      try { localStorage.setItem('or-site-ver', String(Date.now())); } catch { /* 무시 */ }   // 다른 탭의 사이트 화면도 새로
      if (!keep) window.dispatchEvent(new Event('or-site-changed'));   // 이 화면 바깥(홈)도 바로
      return r;
    } catch (e) {
      toast(String((e as Error).message || e), false);
      // 실패하면(다른 관리자가 먼저 바꿈 등) 지금 서버 상태로 다시 받아 그림 — 잠금 · 목록이 바로 맞춰짐
      api<Any>('admin', null, { t: tab, ...params }).then((d) => setBox({ tab, d })).catch(() => {});
      return null;
    }
  }, [api, tab, params]);

  // 탭 줄: 고른 탭을 늘 가운데로 (좁은 화면에서 옆으로 넘친 탭 줄을 자동으로 굴림 — 처음엔 바로, 바꿀 때는 부드럽게)
  const tabsRef = useRef<HTMLElement>(null), tabsFirst = useRef(true);
  useEffect(() => {
    const n = tabsRef.current, b = n?.querySelector<HTMLElement>('.adm-tab.on');
    if (!n || !b) return;
    const left = b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2;
    n.scrollTo({ left: Math.max(0, left), behavior: tabsFirst.current ? 'auto' : 'smooth' });
    tabsFirst.current = false;
  }, [tab, shell?.tabs?.length]);
  if (!shell) return <div className="as-page">{err && <p className="flash">{err}</p>}</div>;
  const info = shell.tabs.find((x: Any) => x.key === tab) || shell.tabs[0];
  const no = String(shell.tabs.indexOf(info) + 1).padStart(2, '0');
  const C = TABS[tab];
  /** 메인 화면 탭의 '홈에서 편집': 지금 홈이 같은 종류면 창을 닫고 바로 편집, 아니면 홈을 새로 그린 뒤 (Home 이 or-edit 를 보고 켬) */
  const editHome = (type: string) => {
    const now = document.querySelector('section.room') ? 'oneroom' : document.querySelector('.bento-wrap') ? 'grid' : '';
    if (now !== type) { try { sessionStorage.setItem('or-edit', '1'); } catch { /* 무시 */ } location.replace(location.pathname); return; }
    nav.close();
    window.setTimeout(() => {
      if (type === 'grid') document.querySelector<HTMLElement>('[data-gz=edit]')?.click();
      else document.querySelector('section.room')?.dispatchEvent(new CustomEvent('room:edit', { bubbles: true }));
    }, 420);
  };
  const props: TabProps = { d: data, post, ver, params, setParams, nav: { ...nav, editHome }, api, toast, url };
  return (
    <div className="adm-app" style={shell.vars}>
      <nav className="adm-tabs" aria-label="관리 메뉴" ref={tabsRef}>
        {shell.tabs.map((x: Any) => (
          <button key={x.key} type="button" className={'adm-tab' + (x.key === tab ? ' on' : '')} aria-current={x.key === tab ? 'page' : undefined} title={x.label}
            onClick={() => { setParams({}); nav.setUrl('./?r=admin&a=' + x.key); }}>
            <i className={'ph ph-' + x.icon} /><span>{x.label}</span>
          </button>
        ))}
      </nav>
      <header className="adm-head">
        <span className="adm-no">{no}</span><h1>{info.code}</h1>
        <span className="adm-title"><i className={'ph ph-' + info.icon} /> {info.label}</span>
        <span className="lbl adm-meta">SEC.{no} / {info.code} · v{shell.version}</span>
        <span className="yarn adm-yarn" aria-hidden="true">GLG</span>
      </header>
      {err && <p className="flash">{err}</p>}
      {C ? (data ? <C key={tab + ':' + ver} {...props} /> : !err && <p className="lbl adm-load">LOADING<span className="blink">_</span></p>)
        : <p className="flash">없는 메뉴입니다.</p>}
    </div>
  );
}
