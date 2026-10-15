import { ErrCard, errOf, type ErrInfo } from './ErrCard';
import { useCallback, useEffect, useState } from 'react';
import type { Api } from './api';
import type { SheetTool } from './types';
import { cached, forget } from './api';
import { BOARDS } from './boards/views';
import { useCss, type Any, type Nav } from './boards/common';
import { PackHtml, usePackView } from './boards/packs';

/** 게시판별 글꼴: <style>(.bf-<주소> 안의 글꼴 변수 + @font-face) · URL 글꼴 <link> 를 한 번씩 (같은 게시판은 고쳐 쓰고) */
function useBoardFont(f?: { scope: string; css: string; links: string[] } | null) {
  useEffect(() => {
    if (!f) return;
    let st = document.getElementById('or-' + f.scope) as HTMLStyleElement | null;
    if (!st) { st = document.createElement('style'); st.id = 'or-' + f.scope; document.head.appendChild(st); }
    if (st.textContent !== f.css) st.textContent = f.css;
    (f.links || []).forEach((href) => {
      if (document.querySelector(`link[data-or-css="${CSS.escape(href)}"]`)) return;
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.dataset.orCss = href; document.head.appendChild(l);
    });
  }, [f?.scope, f?.css]);   // eslint-disable-line react-hooks/exhaustive-deps
}

/** 주소 → 게시판 화면 종류 (board / post) 와 API 요청값 */
export function boardRoute(url: string): null | { kind: 'board' | 'post'; params: Record<string, string> } {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return null;
    const r = u.searchParams.get('r');
    if (r === 'board' && u.searchParams.get('b')) {
      const s = u.searchParams.get('s'), q = (u.searchParams.get('q') || '').slice(0, 50);
      return { kind: 'board', params: { b: u.searchParams.get('b')!, p: u.searchParams.get('p') || '1', ...(s === 'old' || s === 'cmt' ? { s } : {}), ...(q ? { q } : {}) } };
    }
    if (r === 'post' && u.searchParams.get('id')) return { kind: 'post', params: { id: u.searchParams.get('id')! } };
  } catch { /* 무시 */ }
  return null;
}

/** 게시판·글 데이터 받기 (같은 주소는 잠깐 기억 — 누르는 순간 미리 받기와 함께 씀) */
export function loadBoard(api: Api, url: string, fresh = false) {
  const r = boardRoute(url);
  if (!r) return Promise.reject(new Error('게시판 주소가 아닙니다.'));
  const key = 'b:' + r.kind + ':' + JSON.stringify(r.params);
  if (fresh) forget(key);
  return cached(key, () => api<Any>(r.kind, null, r.params));
}

/** 게시판마다 마지막으로 고른 정렬 (글 보기에서 '목록'으로 돌아갈 때 그 정렬로) */
const lastSort: Record<string, string> = {};
const SORTS = [['new', '최신순'], ['old', '오래된순'], ['cmt', '덧글 많은 순']];
/** 목록 주소 (정렬 · 검색어 붙임) */
function listUrl(b: Any, sort: string, q = '') {
  const u = new URL(b.url, location.href);
  u.searchParams.delete('p');
  if (sort && sort !== 'new') u.searchParams.set('s', sort); else u.searchParams.delete('s');
  if (q) u.searchParams.set('q', q); else u.searchParams.delete('q');
  return u.pathname + u.search;
}
/** 창 도구 줄
 *  왼쪽: 목록(글 보기에서만) · 정렬(최신순 / 오래된순 / 덧글 많은 순) · 새로고침
 *  오른쪽: 글쓰기 · 설정 — 서버가 권한이 있을 때만 주소를 줌 (글쓰기 = 쓰기 등급 이상, 설정 = 관리자) */
function boardTools(x: Any, go: (u: string) => void, reload: () => void): SheetTool[] {
  const b = x?.ctx?.board;
  if (!b) return [];
  const out: SheetTool[] = [];
  const isPost = x.kind === 'post', sort = isPost ? (lastSort[b.slug] || 'new') : (x.ctx.sort || 'new');
  if (!isPost) lastSort[b.slug] = sort;
  if (isPost && b.url) out.push({ icon: 'list', label: '목록', href: '', side: 'left', run: () => go(listUrl(b, lastSort[b.slug] || 'new')) });
  const own = b.type === 'todo' || b.type === 'character' || b.type === 'cal';   // 자기 화면이 따로 있는 유형: 정렬 · 검색 없음
  if (b.url && !own)
    out.push({ icon: 'sort-descending', label: '정렬', href: '', side: 'left', value: sort,
      menu: SORTS.map(([v, l]) => ({ value: v, label: l, on: () => { lastSort[b.slug] = v; go(listUrl(b, v, isPost ? '' : x.ctx.q || '')); } })) });
  // 검색 (목록에서만): 제목 · 요약 · 글쓴이
  if (!isPost && b.url && !own)
    out.push({ icon: 'magnifying-glass', label: '검색', href: '', side: 'left', value: x.ctx.q || '', search: (q: string) => go(listUrl(b, sort, q)) });
  out.push({ icon: 'arrow-clockwise', label: '새로고침', href: '', side: 'left', run: reload });
  if (b.tool_write && b.type !== 'todo') out.push({ icon: 'pencil-simple', label: '글쓰기', href: b.tool_write });   // 일정 관리는 화면 안의 '새 목표'로
  // 캘린더: 글쓰기 = 오늘 날짜 일기 (화면(팩 view.js)이 or-cal-write 를 받아 일간 · 오늘로 옮기고 일기 창을 엶)
  if (b.type === 'cal' && b.write_ok) out.push({ icon: 'pencil-simple', label: '오늘 일기 쓰기', href: '', run: () => window.dispatchEvent(new CustomEvent('or-cal-write', { detail: { b: b.slug } })) });
  if (b.tool_admin) out.push({ icon: 'gear-six', label: '설정', href: b.tool_admin, wide: true });
  return out;
}

interface Props {
  url: string;
  rev: number;                 // 바뀌면 다시 받음 (아래에서 글을 지웠을 때 등)
  api: Api;
  nav: Omit<Nav, 'goto' | 'reload' | 'api'> & { setUrl(url: string): void; setTitle(t: string): void; setTools?(t: SheetTool[]): void; setFull?(on: boolean): void };
}

/** 앱 안의 게시판 화면 한 장: 데이터를 받아 유형별 화면(기본 board 팩)으로 그림. 안의 링크는 앱이 받아 처리 */
export function BoardScreen({ url, rev, api, nav }: Props) {
  const [d, setD] = useState<Any>(null);
  const [err, setErr] = useState<ErrInfo | null>(null);
  const [r, setR] = useState(0);
  useEffect(() => {
    let alive = true;
    setErr(null);
    loadBoard(api, url, r > 0 || rev > 0)
      .then((x) => { if (alive) { setD(x); nav.setTitle(String(x.title || '').split(' · ')[0]); nav.setTools?.(boardTools(x, nav.setUrl, () => setR((v) => v + 1))); nav.setFull?.(!!x.full); } })
      .catch((e) => { if (alive) setErr(errOf(e)); });
    return () => { alive = false; };
  }, [url, rev, r]);   // eslint-disable-line react-hooks/exhaustive-deps
  useCss(d?.ctx?.board?.css);
  useBoardFont(d?.ctx?.board?.font);
  const packView = usePackView(d?.type || '', d?.view);

  const full: Nav = {
    ...nav,
    api,
    goto: (u: string) => nav.setUrl(u),
    reload: () => setR((x) => x + 1),
  };
  // 화면 안의 링크: 같은 게시판의 쪽 넘기기는 이 화면에서, 나머지는 위에 새 화면으로
  const onClick = useCallback((e: React.MouseEvent) => {
    const a = (e.target as Element).closest('a[href]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let u: URL;
    try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; return; }
    if (u.hash && u.pathname + u.search === location.pathname + location.search) return;
    e.preventDefault();
    const here = boardRoute(url), there = boardRoute(u.href);
    if (here && there && here.kind === 'board' && there.kind === 'board' && here.params.b === there.params.b) { nav.setUrl(u.href); return; }
    nav.open(u.href, a.getAttribute('title') || (a.textContent || '').trim());
  }, [url, nav]);

  if (err) return <div className="as-page"><ErrCard err={err} onClose={nav.close} /></div>;
  if (!d) return null;
  // 기본 유형은 앱 안의 React 화면, 팩 유형은 팩의 React 화면(view.js) 또는 서버 템플릿 HTML
  const view = BOARDS[d.type] || packView || (d.html ? null : BOARDS.bbs);
  const bf = d.ctx?.board?.font?.scope ? ' ' + d.ctx.board.font.scope : '';   // 이 게시판만 다른 글꼴
  if (!view) return <div className={'as-page bt-' + d.type + bf} onClick={onClick}><PackHtml html={d.html} /></div>;
  const C = d.kind === 'board' ? view.List : view.Post;
  return <div className={'as-page bt-' + d.type + bf} onClick={onClick}><C c={d.ctx} nav={full} /></div>;
}
