import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Screen } from './types';
import { takeOrigin, grow, shrink, type Origin } from './morph';

interface Props {
  s: Screen;
  depth: number;
  onClose: () => void;
  onLoaded: (id: number, title: string, href: string) => void;
  /** 앱 화면(게시판·글): 이 창 안에 그릴 것. 없으면 페이지(iframe) */
  children?: React.ReactNode;
}

/**
 * 창 한 장: 위 막대(제목 · 뒤로 · 닫기) + 내용.
 * - 내용: 앱 화면(게시판·글 — React) 또는 아직 옮기지 않은 페이지(글쓰기·관리 등 — iframe)
 * - 아래에서 부드럽게 올라오고, 막대를 아래로 끌면 따라 내려가다 놓으면 닫힘(충분히 끌었거나 빠르게 내렸을 때) / 아니면 제자리로
 * - 내용이 뜰 때까지는 뼈대 모양만
 * - 모핑: 누른 링크 · 블록 · 가구 자리에서 창이 자라나고, 닫으면 그 자리로 줄어 들어감 (morph.ts). 누른 자리가 없으면 아래에서 올라옴
 */
export function Sheet({ s, depth, onClose, onLoaded, children }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const origin = useRef<Origin | null | undefined>(undefined);   // 처음 그릴 때 누른 자리를 받아 둠
  if (origin.current === undefined) origin.current = takeOrigin();
  const grown = useRef(false);

  // 열릴 때: 그리기 전에 (첫 장면부터) 누른 자리 크기로 시작
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || grown.current || (s.phase !== 'in' && s.phase !== 'open')) return;
    grown.current = true;
    if (!origin.current) return;
    el.classList.add('as-morph');
    if (!grow(el, origin.current, el.children)) { el.classList.remove('as-morph'); return; }
    // 끝나면 원래 규칙(겹친 창 뒤로 물러나기 등)으로. 단계가 바로 in → open 으로 바뀌어도 취소되지 않게 정리 함수 없이
    window.setTimeout(() => { if (el.isConnected && !el.closest('[data-phase=out]')) el.classList.remove('as-morph'); }, 700);
  }, [s.phase]);
  // 닫힐 때: 누른 자리로 줄어 들어감
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || s.phase !== 'out' || !origin.current) return;
    el.classList.add('as-morph');
    shrink(el, origin.current, undefined, el.children);
  }, [s.phase]);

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
          <span className="as-dot" aria-hidden="true" />
          <b className="as-t">{s.title}</b>
          <button type="button" className="sq as-b" title="뒤로" onClick={back}><i className="ph ph-arrow-left" /><span className="sr">뒤로</span></button>
          <button type="button" className="sq as-b" title="닫기 (Esc)" onClick={onClose}><i className="ph ph-x" /><span className="sr">닫기</span></button>
        </div>
        <div className={'as-body' + (s.kind === 'app' ? ' as-scroll' : '')} data-loaded={s.loaded ? '1' : '0'} ref={body}>
          <div className="as-skel" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          {s.kind === 'app' ? children
            : <iframe ref={frame} className="as-f" data-sheet="" title={s.title || '창'} src={s.url} onLoad={loaded} />}
        </div>
      </div>
    </div>
  );
}
