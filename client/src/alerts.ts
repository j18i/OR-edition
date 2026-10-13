import { useEffect } from 'react';
import type { Api } from './api';

/*
 * 관리자 알림 배지: 새 덧글 · 승인 대기 덧글 · 가입 신청 수를 홈 화면의 '홈페이지 관리자' 단추(원룸 data-z · 그리드 data-gz)에 붙임
 * - 처음 숫자는 boot.user.alerts, 관리 화면에서 무언가 저장하면(or-site-changed) 다시 받음, 글 · 덧글 탭은 or-alerts 로 바로 알려 줌
 * - 알림이 있으면 단추를 눌렀을 때 그 목록으로 (가입 신청 → 회원 탭, 덧글 → 글 · 덧글 탭의 덧글 보기)
 * - 단추는 room.js · 서버 HTML 이 그리므로, 문서가 바뀔 때 다시 붙임 (잠깐 모아서 한 번)
 */
export interface Alerts { cmt: number; wait: number; join: number }

let cur: Alerts | null = null;
const SEL = '[data-z="admin"], [data-gz="admin"]';

function target(a: Alerts): string {
  if (a.join) return './?r=admin&a=users';
  if (a.wait) return './?r=admin&a=content&v=cmts&f=wait';
  if (a.cmt) return './?r=admin&a=content&v=cmts';
  return '';
}

function paint() {
  const a = cur;
  const n = a ? a.cmt + a.wait + a.join : 0;
  const t = a ? target(a) : '';
  document.querySelectorAll<HTMLElement>(SEL).forEach((b) => {
    let badge = b.querySelector<HTMLElement>(':scope > .al-badge');
    if (!n) { badge?.remove(); } else {
      if (!badge) { badge = document.createElement('b'); badge.className = 'al-badge'; badge.setAttribute('aria-hidden', 'true'); b.appendChild(badge); }
      const txt = n > 99 ? '99+' : String(n);
      if (badge.textContent !== txt) badge.textContent = txt;
    }
    const parts = a ? [a.join && `가입 신청 ${a.join}`, a.wait && `승인 대기 ${a.wait}`, a.cmt && `새 덧글 ${a.cmt}`].filter(Boolean).join(' · ') : '';
    b.setAttribute('aria-label', '홈페이지 관리자' + (parts ? ' (' + parts + ')' : ''));
    // 누르면 갈 곳: 그리드 단추는 data-href, 원룸은 방(section.room)의 data-admin
    const holder = b.dataset.gz ? b : b.closest<HTMLElement>('section.room');
    if (!holder) return;
    const k = b.dataset.gz ? 'href' : 'admin';
    if (holder.dataset[k + '0'] === undefined) holder.dataset[k + '0'] = holder.dataset[k] || '';
    const want = t || holder.dataset[k + '0'] || '';
    if (holder.dataset[k] !== want) holder.dataset[k] = want;
  });
}

export function useAdminAlerts(on: boolean, init: Alerts | null | undefined, api: Api) {
  useEffect(() => {
    if (!on) return;
    cur = init || null;
    let tm = 0;
    const later = () => { clearTimeout(tm); tm = window.setTimeout(paint, 60); };
    later();
    // 관리자 단추가 새로 그려졌을 때만 (시계처럼 매초 바뀌는 글자에는 반응하지 않게)
    const hit = (n: Node) => n instanceof Element && (n.matches(SEL) || !!n.querySelector(SEL));
    const mo = new MutationObserver((ms) => { if (ms.some((m) => Array.from(m.addedNodes).some(hit))) later(); });
    mo.observe(document.body, { childList: true, subtree: true });
    const set = (a: Alerts) => { cur = a; later(); };
    const onAl = (e: Event) => set((e as CustomEvent<Alerts>).detail);
    const refetch = () => { api<Alerts>('alerts').then(set).catch(() => { /* 다음에 */ }); };
    addEventListener('or-alerts', onAl);
    addEventListener('or-site-changed', refetch);
    return () => { mo.disconnect(); clearTimeout(tm); removeEventListener('or-alerts', onAl); removeEventListener('or-site-changed', refetch); };
  }, [on, init, api]);
}
