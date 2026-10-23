import { useAdminAlerts } from './alerts';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { guard } from './guard';
import type { Boot, Screen } from './types';
import { Sheet } from './Sheet';
import { Home } from './Home';
import { Player } from './Player';
import { sheetTarget, linkTitle } from './links';
import { BoardScreen, boardRoute, loadBoard } from './BoardScreen';
import { writeRoute, accountRoute } from './routes';

/** 관리 화면 주소 (?r=admin) */
function adminRoute(u: string) {
  try { const x = new URL(u, location.href); return x.origin === location.origin && x.searchParams.get('r') === 'admin'; } catch { return false; }
}
/** 관리 화면 코드는 따로 나눈 파일 — 관리자가 관리 화면을 열 때만 내려받음 (손님·회원은 받지 않음).
 *  코드에는 비밀이 없고, 데이터·저장 권한은 서버 API 가 매번 확인함 */
const AdminScreen = lazy(() => import('./admin/AdminScreen'));
// 글쓰기 · 로그인 · 내 정보 화면은 열 때 받음 (첫 화면 묶음에서 뺌)
const WriteScreen = lazy(() => import('./WriteScreen').then((m) => ({ default: m.WriteScreen })));
const AccountScreen = lazy(() => import('./AccountScreen').then((m) => ({ default: m.AccountScreen })));
const Messenger = lazy(() => import('./Messenger'));   // 외부 서버 연결 + 메신저 켬 + 회원일 때만
const screenWait = <p className="lbl as-page">LOADING<span className="blink">_</span></p>;

/** 앱 화면으로 여는 주소 (게시판 · 글 · 글쓰기 · 수정 · 로그인 · 가입 · 내 정보 · 관리) */
const appRoute = (u: string) => !!(boardRoute(u) || writeRoute(u) || accountRoute(u) || adminRoute(u));
import { makeApi } from './api';
import { ErrorBoundary } from './ErrorBoundary';
import { refreshShell, markNav } from './shell';

/** 주소창에 그대로 보여 줄 페이지 (새로 고침하면 서버가 홈 앱 + 그 창으로 다시 엶 — core/app.php APP_HOSTED_ROUTES) */
const HOSTED = ['board', 'post', 'me', 'login', 'register'];
function shownUrl(url: string): string | null {
  try { const u = new URL(url, location.href); return u.origin === location.origin && HOSTED.includes(u.searchParams.get('r') || '') ? u.pathname + u.search : null; } catch { return null; }
}

/**
 * 홈 앱 뼈대 (1단계): 홈 화면 위에 창을 쌓아 보여 주는 화면 쌓기.
 * - 메뉴·가구·블록·내 정보 링크 → 창. 뒤로 가기·Esc·닫기·막대 끌어내리기로 닫힘
 * - 손가락(마우스)이 닿는 순간 그 페이지를 미리 받기 시작 → 놓으면 이미 받는 중이라 빨리 뜸
 * - 관리 화면에서 저장하면 디자인 CSS 는 바로 새로 받고, 나머지는 창을 닫을 때 홈을 새로 그림
 * 예전 스크립트(room.js · home.js · inpop.js)는 window.ORSheet 로 이 쌓기를 씀
 */
export function App({ boot }: { boot: Boot }) {
  const [stack, setStack] = useState<Screen[]>([]);
  const [me, setMe] = useState(boot.me);   // 왼쪽 아래 내 정보 상자 (내 정보 화면에서 바꾸면 바로)
  const api = useRef(makeApi(boot)).current;
  useAdminAlerts(!!boot.user?.admin, boot.user?.alerts, api);   // 관리자: 새 덧글 · 승인 대기 · 가입 신청 배지
  const homeUrl = useRef(location.pathname).current;   // 홈 주소 (주소로 바로 들어왔으면 PHP 가 boot.open 으로 알려 주고 아래에서 홈으로 바꿈)
  const seq = useRef(1);
  const pushed = useRef(0);          // 우리가 넣은 history 항목 수
  const dirty = useRef(false);       // 창 안에서 무언가 저장됨 → 닫을 때 홈 새로 고침
  const firstTitle = useRef<Record<number, { url: string; title: string }>>({});
  const live = stack.filter((s) => s.phase !== 'pre');

  const ms = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')) || 240;

  /** 창 열기 (미리 받던 것이 있으면 그것을 그대로 보여 줌) */
  const open = useCallback((url: string, title = '', wide = false) => {
    const abs = new URL(url, location.href).href;
    if (adminRoute(abs)) wide = true;   // 관리 화면은 넓게
    setStack((st) => {
      const pre = st.find((s) => s.phase === 'pre' && s.url === abs);
      if (pre) {
        firstTitle.current[pre.id] = { url: abs, title };
        const nested = st.some((s) => s.phase === 'in' || s.phase === 'open');
        return st.map((s) => (s === pre ? { ...s, title: title || s.title, wide, nested, phase: 'in' as const } : s)).filter((s) => s.phase !== 'pre' || s === pre);
      }
      const id = seq.current++, nested = st.some((s) => s.phase === 'in' || s.phase === 'open');
      firstTitle.current[id] = { url: abs, title };
      return [...st.filter((s) => s.phase !== 'pre'), { id, url: abs, title, wide, nested, phase: 'in', loaded: false, kind: appRoute(abs) ? 'app' : 'frame', rev: 0 }];
    });
    try { history.pushState({ orSheet: 1 }, '', shownUrl(abs) || undefined); pushed.current++; } catch { /* 무시 */ }
  }, []);

  // 게시판 등 주소로 바로 들어왔으면: 주소를 홈으로 바꿔 두고(닫으면 홈) 그 페이지를 창으로
  useEffect(() => {
    if (!boot.open) return;
    try { history.replaceState(null, '', location.pathname); } catch { /* 무시 */ }
    open(boot.open);
  }, [boot.open, open]);

  /** 맨 위 창 닫기 (history 와 맞춤) */
  // 단추·끌기·Esc 로 닫기: 화면은 바로 닫고, 열 때 넣은 history 항목은 뒤로 가기로 소비 (그때 오는 popstate 는 무시).
  // (창 안 페이지가 스스로 이동하며 남긴 항목 때문에 popstate 가 안 와도 창은 이미 닫혀 있음)
  const ignorePop = useRef(0);
  const closeTop = useCallback((reload = false) => {
    if (!guard.ok()) return;   // 고치던 것이 있으면 물어봄
    if (reload) dirty.current = true;
    setStack((st) => {
      const next = pop(st);
      const left = next.filter((s) => s.phase === 'in' || s.phase === 'open').length;
      if (!left && dirty.current) { dirty.current = false; window.setTimeout(() => location.reload(), ms()); }
      // 창이 다 닫히면 주소창은 홈 (창 안 페이지가 남긴 history 때문에 뒤로 가기가 덜 돌아가도)
      if (!left) window.setTimeout(() => { try { history.replaceState(null, '', homeUrl); } catch { /* 무시 */ } }, 650);
      return next;
    });
    if (pushed.current > 0) { pushed.current--; ignorePop.current++; history.back(); window.setTimeout(() => { ignorePop.current = 0; }, 600); }
  }, []);

  /** 창 전체 닫기 (닫기 단추 · 창 바깥): 쌓인 페이지를 한 번에 내리고 history 도 한 번에 */
  const closeAll = useCallback((reload = false) => {
    if (!guard.ok()) return;
    if (reload) dirty.current = true;
    setStack((st) => {
      const ids = st.filter((s) => s.phase === 'in' || s.phase === 'open').map((s) => s.id);
      if (!ids.length) return st;
      if (dirty.current) { dirty.current = false; window.setTimeout(() => location.reload(), ms()); }
      window.setTimeout(() => { try { history.replaceState(null, '', homeUrl); } catch { /* 무시 */ } }, 650);
      window.setTimeout(() => setStack((x) => x.filter((s) => !ids.includes(s.id))), ms() * 1.6);
      return st.map((s) => (ids.includes(s.id) ? { ...s, phase: 'out' as const } : s));
    });
    if (pushed.current > 0) { const n = pushed.current; pushed.current = 0; ignorePop.current++; history.go(-n); window.setTimeout(() => { ignorePop.current = 0; }, 600); }
  }, []);

  const pop = (st: Screen[]): Screen[] => {
    const top = [...st].reverse().find((s) => s.phase === 'in' || s.phase === 'open');
    if (!top) return st;
    window.setTimeout(() => setStack((x) => x.filter((s) => s.id !== top.id)), ms() * 1.6);
    return st.map((s) => (s.id === top.id ? { ...s, phase: 'out' } : s));
  };

  // 들어오는 창: 다음 그림에서 open 으로 (아래에서 올라오는 움직임)
  useEffect(() => {
    if (!stack.some((s) => s.phase === 'in')) return;
    // 처음 자리(아래)가 한 번 그려진 뒤에 바꿔야 올라오는 움직임이 보임. 화면이 가려져 그림이 멈춰도 열리게 시간으로
    const t = window.setTimeout(() => setStack((st) => st.map((s) => (s.phase === 'in' ? { ...s, phase: 'open' } : s))), 34);
    return () => clearTimeout(t);
  }, [stack]);

  // 뒤로 가기 = 맨 위 창 닫기. 창이 다 닫혔는데 저장한 것이 있으면 홈을 새로 고침
  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current > 0) { ignorePop.current--; return; }
      // 고치던 것이 있는데 그대로 두기로 하면: 뒤로 간 걸 되돌려 놓음 (창은 그대로)
      if (!guard.ok()) { try { history.pushState({ orSheet: 1 }, '', location.href); } catch { /* 무시 */ } return; }
      if (pushed.current > 0) pushed.current--;
      setStack((st) => {
        const next = pop(st);
        const left = next.filter((s) => s.phase === 'in' || s.phase === 'open').length;
        if (!left && dirty.current) { dirty.current = false; window.setTimeout(() => location.reload(), ms()); }
        return next;
      });
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  // Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && live.length) closeTop(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [live.length, closeTop]);

  // 열린 창이 있는 동안: 뒤 화면 스크롤 막기 · 뮤직 플레이어는 창 뒤로
  const anyOpen = live.some((s) => s.phase !== 'out');
  useEffect(() => {
    document.documentElement.classList.toggle('sheet-open', anyOpen);
    try { (window.ORMusic || (window.parent !== window ? window.parent.ORMusic : undefined))?.cover?.(anyOpen); } catch { /* 무시 */ }
  }, [anyOpen]);

  // 홈 화면의 링크: 누르는 순간 미리 받기, 클릭에 열기
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      // 앱 화면(게시판·글)은 데이터만 미리 받음 — 창 안의 링크도 포함
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (a && boardRoute(a.href)) { loadBoard(api, a.href).catch(() => {}); return; }
      if (a && appRoute(a.href)) return;   // 글쓰기·계정 화면도 앱 화면 (iframe 으로 미리 받지 않음)
      const u = sheetTarget(a, e);
      if (!u) return;
      setStack((st) => (st.some((s) => s.url === u.href) ? st : [...st.filter((s) => s.phase !== 'pre'), { id: seq.current++, url: u.href, title: '', wide: false, phase: 'pre', loaded: false, kind: 'frame', rev: 0 }]));
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      const u = sheetTarget(a, e);
      if (!u || !a) return;
      e.preventDefault();
      open(u.href, linkTitle(a), u.searchParams.get('r') === 'admin');
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('click', onClick); };
  }, [open]);

  // 관리 화면(다른 탭 포함)에서 저장 → 디자인 CSS 즉시 새로 받기, 창이 없으면 바로 새로 고침
  const restyle = () => {
    document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet][href*="r=css"]').forEach((l) => {
      const u = new URL(l.href, location.href); u.searchParams.set('v', Date.now().toString(36));
      const n = l.cloneNode() as HTMLLinkElement; n.href = u.href; n.onload = () => l.remove(); l.after(n);
    });
  };
  const openRef = useRef(anyOpen); openRef.current = anyOpen;
  // 관리 화면에서 저장하면: 바깥 홈(머리글·메뉴·색·글꼴…)을 바로 새로 맞춤. 바꿔 끼울 수 없는 변경(효과·메인 종류)은 창을 닫을 때 새로 그림
  // 같은 화면의 관리 창 → 'or-site-changed', 다른 브라우저 탭 → storage 'or-site-ver'
  useEffect(() => {
    const apply = () => {
      if (!openRef.current) { location.reload(); return; }
      refreshShell().then((reload) => { if (reload) dirty.current = true; markNav(stackRef.current.filter((s) => s.phase !== 'pre' && s.phase !== 'out').map((s) => s.url)); })
        .catch(() => { dirty.current = true; restyle(); });
    };
    const onStore = (e: StorageEvent) => { if (e.key === 'or-site-ver') apply(); };
    addEventListener('storage', onStore);
    addEventListener('or-site-changed', apply);
    return () => { removeEventListener('storage', onStore); removeEventListener('or-site-changed', apply); };
  }, []);
  // 메뉴로 연 창이 떠 있는 동안 그 메뉴를 활성으로 (닫으면 처음 항목으로)
  const stackRef = useRef(stack); stackRef.current = stack;
  const navKey = live.filter((s) => s.phase !== 'out').map((s) => s.url).join('|');
  useEffect(() => { markNav(navKey ? navKey.split('|') : []); }, [navKey]);

  // 예전 스크립트용 창 API
  useEffect(() => {
    window.ORSheet = {
      open,
      close: (reload?: boolean) => closeTop(!!reload),
      changed: () => { dirty.current = true; restyle(); },
      title: () => { /* 제목은 페이지가 뜰 때(onLoaded) 정함 */ },
    };
    window.ORApp = Object.assign(window.ORApp || {}, { boot });   // 팩 스크립트용 React·boards 는 main.tsx 가 먼저 넣어 둠
  }, [open, closeTop, boot]);

  // 처음 연 페이지는 누른 메뉴 이름 그대로, 창 안에서 다른 페이지로 가면 그 페이지 제목
  const skipHop = useRef<Record<number, boolean>>({});
  const onLoaded = useCallback((id: number, t: string, href: string) => {
    setStack((st) => st.map((s) => {
      if (s.id !== id) return s;
      // 페이지 안에서 다른 페이지로 감 → 뒤로 단추가 그 안에서 한 칸 돌아감 (뒤로 단추로 돌아온 것은 세지 않음)
      const hops = skipHop.current[id] ? (s.hops || 0) : s.loaded && s.kind === 'frame' ? (s.hops || 0) + 1 : (s.hops || 0);
      delete skipHop.current[id];
      s = { ...s, hops };
      const f = firstTitle.current[id];
      const title = f && f.title && (!href || href === f.url) ? f.title : (String(t).split(' · ')[0] || s.title);
      // 글쓰기·수정을 마치고 글·게시판 화면으로 오면 → 앱 화면으로 바꾸고, 아래 목록은 다시 받게
      if (s.kind === 'frame' && href && boardRoute(href)) {
        window.setTimeout(() => setStack((x) => { const i = x.findIndex((y) => y.id === id); return x.map((y, j) => (j < i && y.kind === 'app' ? { ...y, rev: y.rev + 1 } : y)); }), 0);
        return { ...s, kind: 'app' as const, url: href, title: '', loaded: false };
      }
      // 창 안에서 다른 페이지로 가면 주소창도 그 페이지로 (맨 위 창일 때)
      const su = href && shownUrl(href);
      if (su && st[st.length - 1]?.id === id && history.state?.orSheet) { try { history.replaceState(history.state, '', su); } catch { /* 무시 */ } }
      return { ...s, loaded: true, title };
    }));
  }, []);

  // 미리 받던 창을 3초 안에 열지 않으면 버림
  useEffect(() => {
    if (!stack.some((s) => s.phase === 'pre')) return;
    const t = window.setTimeout(() => setStack((st) => st.filter((s) => s.phase !== 'pre')), 3000);
    return () => clearTimeout(t);
  }, [stack]);

  return (
    <>
    <Home boot={boot} api={api} me={me} />
    {boot.music && <Player m={boot.music} />}
    {boot.msg && <Suspense fallback={null}><ErrorBoundary><Messenger api={api} /></ErrorBoundary></Suspense>}
    <div className="as-stack">
      <div className="as-scrim" data-on={anyOpen ? '1' : '0'} onClick={() => closeAll()} />
      {stack.map((s, i) => (
        <Sheet key={s.id} s={s} depth={i} onBack={() => closeTop()} onClose={() => closeAll()} onLoaded={onLoaded} onTool={(t) => open(t.href, t.label, !!t.wide)}
          onFrameBack={() => { skipHop.current[s.id] = true; setStack((x) => x.map((y) => (y.id === s.id ? { ...y, hops: Math.max(0, (y.hops || 0) - 1) } : y))); }}><ErrorBoundary>
          {s.kind === 'app' && writeRoute(s.url) && <Suspense fallback={screenWait}><WriteScreen key={s.url} url={s.url} api={api} nav={{
            close: () => closeTop(),
            refreshBelow: () => setStack((x) => { const k = x.findIndex((y) => y.id === s.id); return x.map((y, j) => (j < k && y.kind === 'app' ? { ...y, rev: y.rev + 1 } : y)); }),
            setUrl: (u) => {
              const abs = new URL(u, location.href).href;
              setStack((x) => x.map((y) => (y.id === s.id ? { ...y, url: abs, loaded: false } : y)));
              const su = shownUrl(abs); if (su && history.state?.orSheet) { try { history.replaceState(history.state, '', su); } catch { /* 무시 */ } }
            },
            setTitle: (t) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, loaded: true, title: t || y.title } : y))),
          }} /></Suspense>}
          {s.kind === 'app' && accountRoute(s.url) && <Suspense fallback={screenWait}><AccountScreen key={s.url} url={s.url} api={api} nav={{
            close: () => closeTop(),
            setUrl: (u) => {
              const abs = new URL(u, location.href).href;
              setStack((x) => x.map((y) => (y.id === s.id ? { ...y, url: abs } : y)));
              const su = shownUrl(abs); if (su && history.state?.orSheet) { try { history.replaceState(history.state, '', su); } catch { /* 무시 */ } }
            },
            setTitle: (t) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, loaded: true, title: t || y.title } : y))),
            onMe: setMe,
          }} /></Suspense>}
          {s.kind === 'app' && adminRoute(s.url) && (boot.user?.admin ? (
            <Suspense fallback={<p className="lbl as-page">LOADING<span className="blink">_</span></p>}>
              <AdminScreen url={s.url} api={api} nav={{
                open: (u, t) => open(u, t || ''),
                close: () => closeTop(),
                setUrl: (u) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, url: new URL(u, location.href).href } : y))),
                setTitle: (t) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, loaded: true, title: t || y.title } : y))),
              }} />
            </Suspense>
          ) : <div className="as-page"><p className="flash">관리자만 볼 수 있습니다.</p></div>)}
          {s.kind === 'app' && !writeRoute(s.url) && !accountRoute(s.url) && !adminRoute(s.url) && <BoardScreen url={s.url} rev={s.rev} api={api} nav={{
            open: (u, t) => open(u, t || ''),
            close: () => closeTop(),
            refreshBelow: () => setStack((x) => { const k = x.findIndex((y) => y.id === s.id); return x.map((y, j) => (j < k && y.kind === 'app' ? { ...y, rev: y.rev + 1 } : y)); }),
            setUrl: (u) => {
              const abs = new URL(u, location.href).href;
              setStack((x) => x.map((y) => (y.id === s.id ? { ...y, url: abs } : y)));
              const su = shownUrl(abs); if (su && history.state?.orSheet) { try { history.replaceState(history.state, '', su); } catch { /* 무시 */ } }
            },
            setTitle: (t) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, loaded: true, title: t || y.title } : y))),   // 앱 화면은 받은 데이터의 제목 (글 제목 · 게시판 이름)
            setTools: (tools) => setStack((x) => x.map((y) => (y.id === s.id ? { ...y, tools } : y))),
            setFull: (full) => setStack((x) => x.map((y) => (y.id === s.id && !!y.full !== full ? { ...y, full } : y))),
          }} />}
          </ErrorBoundary>
        </Sheet>
      ))}
    </div>
    </>
  );
}
