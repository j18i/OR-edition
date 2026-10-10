import type { Boot } from './types';

/** PHP JSON API (core/api.php). 실패하면 서버가 준 메시지로 오류를 던짐 */
export function makeApi(boot: Boot) {
  return async function api<T = unknown>(action: string, body?: Record<string, string>): Promise<T> {
    const u = new URL(boot.api, location.href);
    u.searchParams.set('a', action);
    const init: RequestInit = { credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch', 'X-CSRF': boot.csrf } };
    if (body) {
      const fd = new FormData();
      Object.entries(body).forEach(([k, v]) => fd.append(k, v));
      fd.append('csrf', boot.csrf);
      init.method = 'POST';
      init.body = fd;
    }
    const r = await fetch(u.href, init);
    const j = await r.json().catch(() => ({ ok: false, msg: '서버 응답을 읽지 못했어요.' }));
    if (!j.ok) throw new Error(j.msg || '요청이 실패했어요.');
    return j.data as T;
  };
}
