import type { Boot } from './types';

export type Api = <T = unknown>(action: string, body?: Record<string, string> | FormData | null, params?: Record<string, string>) => Promise<T>;

/** PHP JSON API (core/app.php page_api). body 가 있으면 POST (csrf 는 body.csrf 가 있으면 그것, 없으면 처음 데이터의 것). 실패하면 서버 메시지로 오류 */
export function makeApi(boot: Boot): Api {
  return async function api<T = unknown>(action: string, body?: Record<string, string> | FormData | null, params?: Record<string, string>): Promise<T> {
    const u = new URL(boot.api, location.href);
    u.searchParams.set('a', action);
    if (params) Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    const init: RequestInit = { credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } };
    if (body) {
      let fd: FormData;
      if (body instanceof FormData) fd = body;
      else { fd = new FormData(); Object.entries(body).forEach(([k, v]) => fd.append(k, v)); }
      if (!fd.get('csrf')) fd.set('csrf', boot.csrf);
      init.method = 'POST';
      init.body = fd;
    }
    const r = await fetch(u.href, init);
    const j = await r.json().catch(() => ({ ok: false, msg: '서버 응답을 읽지 못했습니다.' }));
    if (!j.ok) throw Object.assign(new Error(j.msg || '요청이 실패했습니다.'), { data: j.data });
    return j.data as T;
  };
}

/** 같은 주소를 짧은 시간에 여러 번 받지 않게 (누르는 순간 미리 받기 → 열 때 그대로 씀) */
const cache = new Map<string, { t: number; p: Promise<unknown> }>();
export function cached<T>(key: string, load: () => Promise<T>, fresh = 15000): Promise<T> {
  const c = cache.get(key);
  if (c && Date.now() - c.t < fresh) return c.p as Promise<T>;
  const p = load();
  cache.set(key, { t: Date.now(), p });
  p.catch(() => cache.delete(key));
  return p;
}
export function forget(prefix = '') { [...cache.keys()].forEach((k) => { if (k.startsWith(prefix)) cache.delete(k); }); }
