/* 창 화면 주소 판별 — 화면 코드(WriteScreen · AccountScreen)와 따로 두어, 화면은 열 때만 받게 함 (App.tsx lazy) */

/** 주소 → 글쓰기(write: b) / 수정(edit: id) */
export function writeRoute(url: string): null | { kind: 'write' | 'edit'; params: Record<string, string> } {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    const r = u.searchParams.get('r');
    if (r === 'write' && u.searchParams.get('b')) return { kind: 'write', params: { b: u.searchParams.get('b')! } };
    if (r === 'edit' && u.searchParams.get('id')) return { kind: 'edit', params: { id: u.searchParams.get('id')! } };
  } catch { /* 무시 */ }
  return null;
}

export type AccountKind = 'login' | 'register' | 'me';
export function accountRoute(url: string): AccountKind | null {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    const r = u.searchParams.get('r');
    return r === 'login' || r === 'register' || r === 'me' ? r : null;
  } catch { return null; }
}
