import { useEffect, useRef } from 'react';
import type { Screen } from './types';

interface Props {
  s: Screen;
  depth: number;
  onClose: () => void;
  onLoaded: (id: number, title: string, href: string) => void;
}

/**
 * 창 한 장: 위 막대(제목 · 뒤로 · 닫기) + 페이지.
 * - 아래에서 스프링처럼 올라오고, 막대를 아래로 끌면 따라 내려가다 놓으면 닫힘(충분히 끌었거나 빠르게 내렸을 때) / 아니면 제자리로
 * - 페이지가 다 뜰 때까지는 뼈대 모양만 (전 페이지가 비치지 않음)
 */
export function Sheet({ s, depth, onClose, onLoaded }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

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

  const back = () => { try { frame.current?.contentWindow?.history.back(); } catch { /* 다른 사이트 */ } };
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
        <div className="as-body" data-loaded={s.loaded ? '1' : '0'}>
          <div className="as-skel" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          <iframe ref={frame} className="as-f" data-sheet="" title={s.title || '창'} src={s.url} onLoad={loaded} />
        </div>
      </div>
    </div>
  );
}
