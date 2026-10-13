/*
 * 편집 중 끄는 것(위젯 · 스티커)이 위쪽 편집 도구 줄(.re-top + 열린 책갈피 서랍)과 겹치면 도구 줄 전체를 흐리게 (body.tb-fade)
 * 끄는 동안 tbFade(() => 끄는 요소) 를 부르고(화면이 새 자리로 그려진 다음 장면에 잼), 놓으면 tbFade(null)
 */
const ZONE = '.re-top, .st-drawer.open, .wd-drawer.open, .st-panel';
let raf = 0;

export function tbFade(get: (() => Element | null | undefined) | null) {
  cancelAnimationFrame(raf);
  if (!get) { document.body.classList.remove('tb-fade'); return; }
  raf = requestAnimationFrame(() => {
    const el = get();
    if (!el) return;
    const r = el.getBoundingClientRect();
    const hit = Array.from(document.querySelectorAll(ZONE)).some((z) => {
      const q = z.getBoundingClientRect();
      return q.width > 0 && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
    });
    document.body.classList.toggle('tb-fade', hit);
  });
}
