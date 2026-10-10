/** 홈 화면의 사이트 안 링크인지 (홈·로그아웃·새 창·내려받기·바깥 링크·같은 페이지 안 이동은 제외) */
export function sheetTarget(a: HTMLAnchorElement | null, e?: MouseEvent | PointerEvent): URL | null {
  if (!a || a.target || a.hasAttribute('download')) return null;
  if (e && (e.ctrlKey || e.metaKey || e.shiftKey || ('button' in e && e.button))) return null;
  if (a.closest('.as-stack')) return null;
  let u: URL;
  try { u = new URL(a.href, location.href); } catch { return null; }
  if (u.origin !== location.origin) return null;
  const r = u.searchParams.get('r');
  if (!r || r === 'home' || r === 'logout') return null;
  if (u.hash && u.pathname === location.pathname && u.search === location.search) return null;
  return u;
}

export function linkTitle(a: HTMLAnchorElement): string {
  return a.getAttribute('title') || (a.textContent || '').trim();
}
