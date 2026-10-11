import { useEffect, useMemo, useRef } from 'react';
import type { Screen, SheetTool } from './types';

interface Props {
  s: Screen;
  depth: number;
  onClose: () => void;
  onLoaded: (id: number, title: string, href: string) => void;
  /** 도구 줄의 버튼을 눌렀을 때 (새 창으로 엶) */
  onTool?: (t: SheetTool) => void;
  /** 앱 화면(게시판·글): 이 창 안에 그릴 것. 없으면 페이지(iframe) */
  children?: React.ReactNode;
}

/**
 * 창 한 장: 위 막대(제목 · 뒤로 · 닫기) + 도구 줄(폴더 창의 파일 · 편집 줄처럼 — 글쓰기 · 설정, 쓸 수 있는 버튼이 없으면 줄째 숨김) + 내용.
 * - 내용: 앱 화면(게시판·글 — React) 또는 아직 옮기지 않은 페이지(글쓰기·관리 등 — iframe)
 * - 아래에서 부드럽게 올라오고, 막대를 아래로 끌면 따라 내려가다 놓으면 닫힘(충분히 끌었거나 빠르게 내렸을 때) / 아니면 제자리로
 * - 내용이 뜰 때까지는 뼈대 모양만
 */
export function Sheet({ s, depth, onClose, onLoaded, onTool, children }: Props) {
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

  // 앱 화면은 새 내용으로 바뀌면 맨 위로
  useEffect(() => { if (s.kind === 'app' && body.current) body.current.scrollTop = 0; }, [s.url, s.kind]);

  const back = () => {
    if (s.kind === 'app') { onClose(); return; }
    try { frame.current?.contentWindow?.history.back(); } catch { /* 다른 사이트 */ }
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
    <div className={'as-sheet' + (s.wide ? ' wide' : '')} data-phase={s.phase} style={{ zIndex: 61 + depth }}
      role="dialog" aria-modal="true" aria-label={s.title} hidden={s.phase === 'pre'}>
      <div className="as-card" ref={card}>
        <div className="as-bar">
          <span className="as-grip" aria-hidden="true" />
          <i className={'ph ph-' + icon + ' as-ic'} aria-hidden="true" />
          <b className="as-t">{s.title}</b>
          <button type="button" className="sq as-b" title="뒤로" onClick={back}><i className="ph ph-arrow-left" /><span className="sr">뒤로</span></button>
          <button type="button" className="sq as-b" title="닫기 (Esc)" onClick={onClose}><i className="ph ph-x" /><span className="sr">닫기</span></button>
        </div>
        {!!s.tools?.length && (
          <div className="as-tools" role="toolbar" aria-label="도구">
            {s.tools.map((t) => (
              <button key={t.href} type="button" className="as-tool" title={t.label} onClick={() => onTool?.(t)}>
                <i className={'ph ph-' + t.icon} aria-hidden="true" /><span>{t.label}</span>
              </button>
            ))}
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
