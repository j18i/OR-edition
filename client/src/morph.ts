import { animate } from 'motion/mini';
import { spring } from 'motion';

/*
 * 모핑 (컨테이너 변형): 누른 것(링크 · 블록 · 카드 · 방 가구)의 자리와 크기에서 창 · 상세 카드가 자라나고, 닫으면 그 자리로 줄어 들어감
 * - Motion 의 가벼운 애니메이션(motion/mini = 브라우저 WAAPI) + 스프링. 첫 화면 용량을 거의 늘리지 않음
 * - 겉 상자만 크기를 바꾸고(transform), 안의 내용은 늦게 나타나 찌그러져 보이지 않게
 * - '움직임 줄이기'면 하지 않음 → 원래 움직임(아래에서 올라옴 등)
 */

export interface Origin { x: number; y: number; w: number; h: number; r: string }
let last: (Origin & { t: number }) | null = null;

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ani')) === 0;

/** 누른 자리 기억: 링크 · 단추 · 블록 · 카드면 그 상자, 방 그림(캔버스)이면 손가락 둘레 작은 네모 */
function remember(e: PointerEvent) {
  const t = e.target as Element | null;
  if (!t || t.closest?.('.as-card, .cd-zoom')) { last = null; return; }   // 창 안에서 누른 것은 창이 바뀌는 것이라 모핑 없이
  const el = t.closest?.('a[href], button, .blk, .cd, [data-morph]') as HTMLElement | null;
  if (el && el.tagName !== 'CANVAS') {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) { last = { x: r.left, y: r.top, w: r.width, h: r.height, r: getComputedStyle(el).borderRadius || '0px', t: Date.now() }; return; }
  }
  last = { x: e.clientX - 28, y: e.clientY - 28, w: 56, h: 56, r: '28px', t: Date.now() };
}
document.addEventListener('pointerdown', remember, true);

/** 방금(1.2초 안) 누른 자리를 꺼냄 — 한 번만 */
export function takeOrigin(): Origin | null {
  const o = last; last = null;
  return o && Date.now() - o.t < 1200 ? o : null;
}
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
