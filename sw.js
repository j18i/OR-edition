/* OR-edition 서비스 워커 — 홈 화면에 설치하는 앱(PWA)
   - 정적 파일(assets/…?v=버전): 처음 받은 뒤로는 저장해 둔 것을 바로 씀 (주소에 버전이 있어 바뀌면 새로 받음)
   - 페이지·API·관리 화면·올린 파일: 항상 서버에서 (로그인 상태·글이 섞이지 않게 저장하지 않음)
   - 서버에 닿지 못하면 페이지 대신 짧은 오프라인 안내
   홈 앱(assets/app)이 등록함. 이 파일은 사이트 맨 위 폴더에 있어야 사이트 전체를 맡음 */
'use strict';
const V = 'or-1';
const STATIC = V + '-static';
const MAX = 400;   // 저장해 둘 정적 파일 수 (넘으면 오래된 것부터 지움)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!k.startsWith(V + '-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<title>오프라인</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;font:13px system-ui,sans-serif;text-align:center">'
  + '<p>지금은 인터넷에 연결되어 있지 않아요.<br>연결되면 다시 열어 주세요.</p></body>';

async function trim(c) {
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).catch(() => new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
    return;
  }
  // 버전이 붙은 정적 파일만 저장 (올린 파일·API·설정 CSS 주소 ./?r=css 는 서버가 따로 캐시)
  const isStatic = u.pathname.includes('/assets/') && !u.pathname.includes('/assets/uploads/') && (u.searchParams.has('v') || u.pathname.includes('/assets/app/assets/'));
  if (!isStatic) return;
  e.respondWith((async () => {
    const c = await caches.open(STATIC);
    const hit = await c.match(r);
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok && res.type === 'basic') { c.put(r, res.clone()); trim(c); }
    return res;
  })());
});
