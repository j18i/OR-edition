import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Screen, SheetTool } from './types';

interface Props {
  s: Screen;
  depth: number;
  /** 한 단계 뒤로 (같은 창 안의 앞 페이지로 — 첫 페이지면 창을 닫음) */
  onBack: () => void;
  /** 창 전체 닫기 */
  onClose: () => void;
  /** 페이지(iframe) 안에서 한 칸 뒤로 갔음을 알림 */
  onFrameBack?: () => void;
  onLoaded: (id: number, title: string, href: string) => void;
  /** 도구 줄의 버튼을 눌렀을 때 (새 창으로 엶) */
  onTool?: (t: SheetTool) => void;
  /** 앱 화면(게시판·글): 이 창 안에 그릴 것. 없으면 페이지(iframe) */
  children?: React.ReactNode;
}

/**
 * 창 한 장: 위 막대(제목 · 뒤로 · 닫기) + 도구 줄(폴더 창의 파일 · 편집 줄처럼 — 글쓰기 · 설정, 쓸 수 있는 버튼이 없으면 줄째 숨김) + 내용.
 * - 이미 열린 창 위에서 연 화면(nested)은 같은 창 안의 다음 페이지: 오른쪽에서 밀려 들어오고 앞 페이지는 왼쪽으로 비킴
 * - 뒤로: 돌아갈 곳(앞 페이지 · 페이지 안 이동)이 있을 때만 보임. 닫기: 창 전체
 * - 넓은 화면(1024px~)에서는 오른쪽 패널 — 방을 보면서 읽음
 * - 내용: 앱 화면(게시판·글 — React) 또는 아직 옮기지 않은 페이지(글쓰기·관리 등 — iframe)
 * - 아래에서 부드럽게 올라오고, 막대를 아래로 끌면 따라 내려가다 놓으면 닫힘(충분히 끌었거나 빠르게 내렸을 때) / 아니면 제자리로
 * - 내용이 뜰 때까지는 뼈대 모양만
 */
export function Sheet({ s, depth, onBack, onClose, onFrameBack, onLoaded, onTool, children }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const icon = useMemo(() => iconFor(s.url), [s.url]);

  // 막대 끌어 닫기
  useEffect(() => {
    const el = card.current;
    const bar = el?.querySelector<HTMLElement>('.as-bar');
    if (!el || !bar) return;
    let y0 = 0, t0 = 0, dy = 0, id = -1;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button')) return;
      if (/sheet-(push|right)/.test(document.body.className) && window.matchMedia('(min-width:1024px)').matches) return;   // 오른쪽 패널은 끌어 닫지 않음
      id = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0;
      bar.setPointerCapture(id);
      el.classList.add('drag');
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - y0);
      el.style.transform = `translateY(${dy * 0.92}px)`;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      el.classList.remove('drag');
      el.style.transform = '';
      const v = dy / Math.max(1, performance.now() - t0);   // px/ms
      if (dy > 140 || (dy > 30 && v > 0.6)) onClose();
    };
    bar.addEventListener('pointerdown', down);
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
    return () => {
      bar.removeEventListener('pointerdown', down);
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
    };
  }, [onClose]);

  // 키보드 · 화면 낭독기: 창이 열리면 창으로 포커스, 닫히면 창을 연 자리로 되돌림
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = card.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => { if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  /** Tab 은 맨 위 창 안에서만 돎 (뒤의 방 · 다른 창으로 빠져나가지 않게) */
  const trap = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !card.current) return;
    const open = document.querySelectorAll('.as-sheet:not([hidden])');
    if (open[open.length - 1] !== e.currentTarget) return;
    const f = Array.from(card.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,iframe,[tabindex]:not([tabindex="-1"])'))
      .filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === card.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  };

  // 앱 화면은 새 내용으로 바뀌면 맨 위로
  useEffect(() => { if (s.kind === 'app' && body.current) body.current.scrollTop = 0; }, [s.url, s.kind]);

  const canFrameBack = s.kind === 'frame' && (s.hops || 0) > 0;
  const canBack = !!s.nested || canFrameBack;
  const back = () => {
    if (canFrameBack) {
      try { frame.current?.contentWindow?.history.back(); onFrameBack?.(); return; } catch { /* 다른 사이트 */ }
    }
    onBack();
  };
  const loaded = () => {
    const f = frame.current;
    let t = '', href = '';
    try {
      href = f?.contentWindow?.location.href || '';
      if (!f || href === 'about:blank') return;
      t = f.contentDocument?.title || '';
    } catch { /* 다른 사이트 */ }
    onLoaded(s.id, t, href);
  };

  return (
    <div className={'as-sheet' + (s.wide ? ' wide' : '') + (s.nested ? ' nest' : '') + (s.full ? ' full' : '')} data-phase={s.phase} style={{ zIndex: 61 + depth }}
      role="dialog" aria-modal="true" aria-label={s.title} hidden={s.phase === 'pre'} onKeyDown={trap}>
      <div className="as-card" ref={card} tabIndex={-1}>
        <div className="as-bar">
          <span className="as-grip" aria-hidden="true" />
          <i className={'ph ph-' + icon + ' as-ic'} aria-hidden="true" />
          <b className="as-t">{s.title}</b>
          {canBack && <button type="button" className="sq as-b" title="뒤로 (Esc)" onClick={back}><i className="ph ph-arrow-left" /><span className="sr">뒤로</span></button>}
          <button type="button" className="sq as-b" title={canBack ? '창 닫기' : '닫기 (Esc)'} onClick={onClose}><i className="ph ph-x" /><span className="sr">닫기</span></button>
        </div>
        {!!s.tools?.length && (
          <div className="as-tools" role="toolbar" aria-label="도구">
            {s.tools.filter((t) => t.side === 'left').map((t) => <Tool key={t.label} t={t} onTool={onTool} />)}
            <span className="as-tools-gap" aria-hidden="true" />
            {s.tools.filter((t) => t.side !== 'left').map((t) => <Tool key={t.label} t={t} onTool={onTool} />)}
          </div>
        )}
        <div className={'as-body' + (s.kind === 'app' ? ' as-scroll' : '')} data-loaded={s.loaded ? '1' : '0'} ref={body}>
          <div className="as-skel" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          {s.kind === 'app' ? children
            : <iframe ref={frame} className="as-f" data-sheet="" title={s.title || '창'} src={s.url} onLoad={loaded} />}
        </div>
      </div>
    </div>
  );
}

/** 창 왼쪽 위 아이콘: 같은 주소의 메뉴 아이콘이 있으면 그것, 없으면 화면 종류로 */
function iconFor(url: string): string {
  try {
    const u = new URL(url, location.href);
    for (const a of document.querySelectorAll<HTMLAnchorElement>('.nav-i[href]')) {
      if (new URL(a.href, location.href).href !== u.href) continue;
      const m = a.querySelector('i.ph')?.className.match(/\bph-([a-z0-9-]+)/);
      if (m) return m[1];
    }
    const r = u.searchParams.get('r') || '';
    return ({ board: 'note', post: 'article', write: 'pencil-simple-line', edit: 'pencil-simple-line', admin: 'gear-six', me: 'user-circle', account: 'user-circle',
      login: 'sign-in', register: 'user-plus' } as Record<string, string>)[r] || 'app-window';
  } catch { return 'app-window'; }
}

/** 도구 하나: 주소 열기 · 동작(run) · 하나 고르기(menu — 눌러서 펼친 목록에서) */
function Tool({ t, onTool }: { t: SheetTool; onTool?: (t: SheetTool) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const box = useRef<HTMLSpanElement>(null), pop = useRef<HTMLSpanElement>(null);
  // 펼친 목록은 도구 줄(옆으로 밀리는 줄) 밖으로 나와야 해서 화면 기준 자리로
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(r.left, innerWidth - 160)), top: r.bottom + 4 });
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { const n = e.target as Node; if (box.current?.contains(n) || pop.current?.contains(n)) return; setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (t.search) {
    const run = t.search;
    return (
      <span className="as-tool-m" ref={box}>
        <button type="button" className={'as-tool' + (t.value ? ' on' : '')} title={t.label} aria-expanded={open} onClick={toggle}>
          <i className={'ph ph-' + t.icon} aria-hidden="true" /><span>{t.value ? `“${t.value}”` : t.label}</span>
        </button>
        {open && createPortal(
          <span className="as-tool-pop as-search" ref={pop} style={{ left: pos.left, top: pos.top }}>
            <form role="search" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('q') || '').trim(); setOpen(false); run(v); }}>
              <input name="q" type="search" defaultValue={t.value} maxLength={50} placeholder="제목 · 내용 · 글쓴이" aria-label="검색어" autoFocus />
              <button type="submit" className="sq" title="찾기"><i className="ph ph-magnifying-glass" /><span className="sr">찾기</span></button>
              {t.value && <button type="button" className="sq ghost" title="검색 지우기" onClick={() => { setOpen(false); run(''); }}><i className="ph ph-x" /><span className="sr">검색 지우기</span></button>}
            </form>
          </span>, document.body)}
      </span>
    );
  }
  if (t.menu) {
    const cur = t.menu.find((m) => m.value === t.value) || t.menu[0];
    return (
      <span className="as-tool-m" ref={box}>
        <button type="button" className="as-tool" title={t.label + ': ' + cur.label} aria-haspopup="listbox" aria-expanded={open} onClick={toggle}>
          <i className={'ph ph-' + t.icon} aria-hidden="true" /><span>{cur.label}</span><i className="ph ph-caret-down as-tool-c" aria-hidden="true" />
        </button>
        {open && createPortal(
          // 문서 바로 아래에 그림: 창(.as-card)의 흐림 효과(backdrop-filter)가 fixed 의 기준을 창으로 바꿔 멀리 뜨던 것
          <span className="as-tool-pop" ref={pop} role="listbox" aria-label={t.label} style={{ left: pos.left, top: pos.top }}>
            {t.menu.map((m) => (
              <button key={m.value} type="button" role="option" aria-selected={m.value === cur.value} className={'as-tool-o' + (m.value === cur.value ? ' on' : '')}
                onClick={() => { setOpen(false); if (m.value !== cur.value) m.on(); }}>
                <i className={'ph ph-' + (m.value === cur.value ? 'check' : 'dot-outline')} aria-hidden="true" />{m.label}
              </button>
            ))}
          </span>, document.body)}
      </span>
    );
  }
  return (
    <button type="button" className="as-tool" title={t.label} onClick={() => (t.run ? t.run() : onTool?.(t))}>
      <i className={'ph ph-' + t.icon} aria-hidden="true" /><span>{t.label}</span>
    </button>
  );
}
