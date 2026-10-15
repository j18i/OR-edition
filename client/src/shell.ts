/* 홈 바깥 틀(머리글·메뉴·body 클래스·디자인 CSS)을 다시 받지 않고 새로 맞추기 + 열린 창에 맞춰 메뉴 활성 표시 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/** JS 가 붙이는 body 클래스 (서버 HTML 에는 없음) — 새로 맞출 때 그대로 둠 */
const RUNTIME = ['gz-wide', 'gz-narrow', 'grid-editing', 'or-editing', 're-sheet'];

/**
 * 관리 화면에서 저장한 뒤: 홈 HTML 을 받아 body 클래스 · 머리글(메뉴) · 디자인 CSS · 디자인 팩 CSS 를 바꿔 끼움.
 * 바꿔 끼울 수 없는 변경(화면 효과 · 메인 종류)이면 true → 창을 닫을 때 홈을 새로 그림
 */
export async function refreshShell(): Promise<boolean> {
  const html = await fetch(location.pathname, { credentials: 'same-origin' }).then((r) => r.text());
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nb = doc.body;
  if (!nb) return true;
  const cls = (b: Element) => (b.className.match(/\b(look-\S+|home-room|home-grid)\b/g) || []).sort().join(' ');
  const needReload = cls(nb) !== cls(document.body);

  // body 클래스 (메뉴 위치·모양 · 앱 기둥 등)
  const keep = RUNTIME.filter((c) => document.body.classList.contains(c));
  document.body.className = nb.className;
  keep.forEach((c) => document.body.classList.add(c));

  // 머리글(메뉴) — 메뉴 모양이 바뀌면 마크업도 바뀜
  const oldTop = document.querySelector('body > header.top'), newTop = nb.querySelector(':scope > header.top');
  if (oldTop && newTop) {
    const n = document.importNode(newTop, true);
    oldTop.replaceWith(n);
    n.querySelectorAll<HTMLElement>('[data-nav]').forEach((nav) => (window as Any).UI?.nav?.(nav));
  }

  // 디자인 CSS · 디자인 팩 CSS: 새 주소로 (불러온 뒤 옛 것을 지워 깜빡이지 않게)
  const swap = (sel: string) => {
    const olds = [...document.querySelectorAll<HTMLLinkElement>(sel)], news = [...doc.querySelectorAll<HTMLLinkElement>(sel)];
    news.forEach((nl) => {
      const href = nl.getAttribute('href') || '';
      if (olds.some((o) => o.getAttribute('href') === href)) return;
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
      l.onload = () => olds.forEach((o) => { if (!news.some((x) => x.getAttribute('href') === o.getAttribute('href'))) o.remove(); });
      const at = olds[olds.length - 1];
      if (at) at.after(l); else document.head.appendChild(l);
    });
    if (!news.length) olds.forEach((o) => o.remove());
  };
  swap('link[rel=stylesheet][href*="r=css"]');
  swap('link[rel=stylesheet][href*="assets/packs/"][href*=".css"]:not([href*="base-effects"])');
  const fl = nb.querySelector('footer.foot'), of = document.querySelector('body > footer.foot');
  if (fl && of) of.textContent = fl.textContent;
  return needReload;
}

/** 두 주소가 같은 화면인지 (r 과 대표 값 b · a · id 가 같음) */
function same(a: string, b: string) {
  try {
    const x = new URL(a, location.href), y = new URL(b, location.href);
    if (x.origin !== y.origin || (x.searchParams.get('r') || 'home') !== (y.searchParams.get('r') || 'home')) return false;
    return ['b', 'id', 'a'].every((k) => !x.searchParams.get(k) || x.searchParams.get(k) === y.searchParams.get(k));
  } catch { return false; }
}

/**
 * 메뉴 활성 표시: 열린 창(위에서부터)과 같은 주소의 메뉴 항목을 활성으로. 창이 없으면 처음(서버가 정한) 항목으로
 * urls = 열린 창 주소들 (아래 → 위)
 */
export function markNav(urls: string[]) {
  document.querySelectorAll<HTMLElement & { _home?: Element | null; _nav?: Any }>('body > header [data-nav], .menu[data-nav]').forEach((nav) => {
    if (nav.closest('.as-stack')) return;
    const items = [...nav.querySelectorAll<HTMLAnchorElement>('.nav-i')];
    if (nav._home === undefined) nav._home = items.find((i) => i.classList.contains('on')) || null;
    // 폴더(button.nav-fold): 안의 메뉴 주소들로 맞춤 (창이 body 로 옮겨져 있으면 _pop 으로)
    const hrefs = (i: Any): string[] => {
      if (!i.matches('[data-fold]')) return i.href ? [i.href] : [];
      const pop = i._pop || (i.nextElementSibling?.matches('.nav-pop') ? i.nextElementSibling : null);
      return pop ? [...pop.querySelectorAll('a[href]')].map((a: Any) => a.href) : [];
    };
    let el: Element | null = nav._home;
    for (let k = urls.length - 1; k >= 0; k--) {
      const m = items.find((a) => hrefs(a).some((h) => same(h, urls[k])));
      if (m) { el = m; break; }
    }
    nav._nav?.set?.(el);
  });
}
