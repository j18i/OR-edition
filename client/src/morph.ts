import { animate } from 'motion/mini';
import { spring } from 'motion';

/*
 * 모핑 (컨테이너 변형): 누른 카드 자리와 크기에서 상세 카드가 자라나고, 닫으면 그 자리로 줄어 들어감 (카드 게시판 크게 보기)
 * (창은 아래에서 올라오는 원래 움직임 — 2026-10-11 사용자 요청으로 창 모핑은 뺌)
 * - Motion 의 가벼운 애니메이션(motion/mini = 브라우저 WAAPI) + 스프링. 첫 화면 용량을 거의 늘리지 않음
 * - 겉 상자만 크기를 바꾸고(transform), 안의 내용은 늦게 나타나 찌그러져 보이지 않게
 * - '움직임 줄이기'면 하지 않음 (그냥 나타나고 사라짐)
 */

export interface Origin { x: number; y: number; w: number; h: number; r: string }

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')) === 0;

export function originOf(el: Element): Origin {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, r: getComputedStyle(el).borderRadius || '0px' };
}

/** el 이 지금 자리에 있다고 보고, o 자리 · 크기에서 지금으로 자라나게. 안쪽(kids)은 조금 늦게 나타남 */
export function grow(el: HTMLElement, o: Origin | null, kids?: ArrayLike<Element>): boolean {
  if (!o || still()) return false;
  const f = el.getBoundingClientRect();
  if (!f.width || !f.height) return false;
  const dx = o.x - f.left, dy = o.y - f.top, sx = o.w / f.width, sy = o.h / f.height, r = getComputedStyle(el).borderRadius;
  el.style.transformOrigin = '0 0';
  animate(el, { transform: [`translate(${dx}px,${dy}px) scale(${sx},${sy})`, 'translate(0px,0px) scale(1,1)'], borderRadius: [o.r, r], opacity: [0.5, 1] },
    { type: spring, bounce: 0.16, visualDuration: 0.42 });
  if (kids) animate(Array.from(kids), { opacity: [0, 1] }, { delay: 0.1, duration: 0.22 });
  return true;
}

/** grow 의 반대: 지금 자리에서 o 자리로 줄어 들어감 (끝나면 done) */
export function shrink(el: HTMLElement, o: Origin | null, done?: () => void, kids?: ArrayLike<Element>): boolean {
  if (!o || still()) { done?.(); return false; }
  const f = el.getBoundingClientRect();
  if (!f.width || !f.height) { done?.(); return false; }
  const dx = o.x - f.left, dy = o.y - f.top, sx = o.w / f.width, sy = o.h / f.height;
  el.style.transformOrigin = '0 0';
  if (kids) animate(Array.from(kids), { opacity: [1, 0] }, { duration: 0.12 });
  const a = animate(el, { transform: ['translate(0px,0px) scale(1,1)', `translate(${dx}px,${dy}px) scale(${sx},${sy})`], borderRadius: [getComputedStyle(el).borderRadius, o.r], opacity: [1, 0.3] },
    { duration: 0.28, ease: [0.4, 0, 0.7, 0.2] });
  const end = () => { el.style.visibility = 'hidden'; done?.(); };   // 끝난 자리에 그대로 (없어지기 전에 원래 자리로 튀어 보이지 않게)
  a.finished.then(end, end);
  return true;
}
