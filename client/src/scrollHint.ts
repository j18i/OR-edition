/**
 * 가로로 넘기는 줄(관리 탭 · 디자인 목차 · 캐릭터 쪽 탭 · 캐릭터 줄 · 이모티콘 탭 …)에 '더 있음' 표시:
 * 왼쪽 · 오른쪽으로 더 넘길 것이 있으면 data-sl · data-sr = 1 → CSS 가 그쪽 끝을 흐리게 (app.css)
 */
const SEL = '.adm-tabs,.set-toc,.oc-tabs,.oc-chips,.emo-tabs,.as-tools,.be-cr';

function mark(el: HTMLElement) {
  const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  if ((el.dataset.sl === '1') !== l) el.dataset.sl = l ? '1' : '';
  if ((el.dataset.sr === '1') !== r) el.dataset.sr = r ? '1' : '';
}

export function scrollHints() {
  let raf = 0;
  const scan = () => { raf = 0; document.querySelectorAll<HTMLElement>(SEL).forEach(mark); };
  const later = () => { if (!raf) raf = requestAnimationFrame(scan); };
  document.addEventListener('scroll', (e) => { const t = e.target as HTMLElement; if (t instanceof HTMLElement && t.matches(SEL)) mark(t); }, true);
  addEventListener('resize', later);
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  later();
}
