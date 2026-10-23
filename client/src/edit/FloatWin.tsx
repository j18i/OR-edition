import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/*
 * 편집용 떠 있는 창 (스티커 · 위젯 편집이 같이 씀)
 * - 화면을 막지 않음: 창 밖의 방 · 가구 · 스티커를 그대로 누르고 끌 수 있음
 * - 제목 줄을 끌어 옮김 (화면 밖으로 나가지 않게). 자리는 창마다 이 브라우저에 기억
 * - 접기(제목 줄만) · 닫기. 모양은 디자인 > 창 · 패널 테마를 따름 (.fw — 팩 테마의 창 목록에도 들어 있음)
 * - 좁은 화면(640px 이하): 화면 아래에 붙는 시트 (옮기지 않음)
 */
type Pos = { x: number; y: number };
const KEY = 'or-fw:';
const clampPos = (p: Pos, w: number, h: number): Pos => ({
  x: Math.max(8, Math.min(innerWidth - Math.min(w, innerWidth - 16) - 8, p.x)),
  y: Math.max(8, Math.min(innerHeight - Math.min(h, 40) - 8, p.y)),
});

export function FloatWin({ id, title, icon, lbl, onClose, children, width = 320, side = 'left' }: {
  id: string; title: string; icon: string; lbl?: string; onClose(): void; children: ReactNode; width?: number; side?: 'left' | 'right';
}) {
  const box = useRef<HTMLElement>(null);
  const [fold, setFold] = useState(false);
  const [pos, setPos] = useState<Pos>(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY + id) || 'null'); if (s && typeof s.x === 'number') return s; } catch { /* 없음 */ }
    return { x: side === 'right' ? innerWidth - width - 16 : 16, y: 132 };
  });
  // 화면 크기가 바뀌면 안으로
  useEffect(() => {
    const f = () => { const el = box.current; if (el) setPos((p) => clampPos(p, el.offsetWidth, el.offsetHeight)); };
    f(); addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button') || matchMedia('(max-width:640px)').matches) return;
    e.preventDefault();
    const el = box.current!, sx = e.clientX - pos.x, sy = e.clientY - pos.y;
    el.classList.add('is-drag');
    const mv = (ev: PointerEvent) => setPos(clampPos({ x: ev.clientX - sx, y: ev.clientY - sy }, el.offsetWidth, el.offsetHeight));
    const up = () => {
      el.classList.remove('is-drag');
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      setPos((p) => { try { localStorage.setItem(KEY + id, JSON.stringify(p)); } catch { /* 무시 */ } return p; });
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  return createPortal(
    <section ref={box} className={'fw' + (fold ? ' is-fold' : '')} role="dialog" aria-label={title} style={{ left: pos.x, top: pos.y, width }}
      onPointerDown={(e) => e.stopPropagation()}>
      <header className="fw-h" onPointerDown={drag} onDoubleClick={() => setFold(!fold)}>
        <i className={'ph ph-' + icon} aria-hidden="true" />
        <b className="fw-t">{title}</b>
        {lbl && <span className="lbl fw-l">{lbl}</span>}
        <button type="button" className="sq ghost fw-b" title={fold ? '펼치기' : '접기 (제목 줄만)'} aria-expanded={!fold} onClick={() => setFold(!fold)}>
          <i className={'ph ph-' + (fold ? 'caret-down' : 'minus')} /><span className="sr">{fold ? '펼치기' : '접기'}</span></button>
        <button type="button" className="sq ghost fw-b" title="닫기" onClick={onClose}><i className="ph ph-x" /><span className="sr">닫기</span></button>
      </header>
      {!fold && <div className="fw-body">{children}</div>}
    </section>, document.body);
}

/** 확인 창 (alert · confirm 대신): 화면 가운데, 뒤를 옅게 막음. 버튼은 [이름, 종류, 할 일] */
export function AskModal({ title, text, buttons, onCancel }: { title: string; text: ReactNode; buttons: [string, 'pt' | 'ghost' | 'danger', () => void][]; onCancel(): void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  }, [onCancel]);
  return createPortal(
    <div className="fw-ask-bg" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onCancel(); }}>
      <section className="fw fw-ask" role="alertdialog" aria-modal="true" aria-label={title}>
        <header className="fw-h"><i className="ph ph-warning-circle" aria-hidden="true" /><b className="fw-t">{title}</b></header>
        <div className="fw-body">
          <p className="fw-ask-t">{text}</p>
          <div className="fw-ask-b">
            {buttons.map(([t, k, f], i) => <button key={t} ref={i === 0 ? first : undefined} type="button" className={k === 'danger' ? 'ghost danger' : k} onClick={f}>{t}</button>)}
          </div>
        </div>
      </section>
    </div>, document.body);
}
