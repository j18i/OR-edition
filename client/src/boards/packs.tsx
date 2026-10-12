import * as React from 'react';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Html, Pager, WriteBtn, PostActions, Comments, useInner, type Nav, type Any } from './common';
import type { BoardView } from './views';
import { guard } from '../guard';

/* 게시판 팩(kind=board)이 더한 유형을 앱에서 그리기
   1) 팩에 view.js 가 있으면: 그 스크립트가 window.ORApp.boards.register('유형', { List, Post }) 로 React 화면을 등록
      (React · 공용 조각은 window.ORApp.React · window.ORApp.ui 로 받음 — 팩은 따로 React 를 싣지 않음)
   2) 없으면: 서버가 팩의 템플릿(list.html · post.html)으로 그린 HTML 을 그대로 보여 주고, 팩의 script.js 는 board.js 가 붙임 */

const views: Record<string, BoardView> = {};
const subs = new Set<() => void>();
let ver = 0;
const loading = new Set<string>();

export const packBoards = {
  register(type: string, view: BoardView) {
    if (!/^[a-z][a-z0-9_]{1,20}$/.test(type) || !view || typeof view.List !== 'function' || typeof view.Post !== 'function') return;
    views[type] = view; ver++;
    subs.forEach((f) => f());
  },
};

/** 팩 view.js 를 한 번만 불러옴 (등록되면 다시 그림) */
export function usePackView(type: string, src?: string | null): BoardView | undefined {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ver);
  useEffect(() => {
    if (!src || views[type] || loading.has(src)) return;
    loading.add(src);
    const s = document.createElement('script');
    s.src = src; s.async = true;
    document.head.appendChild(s);
  }, [type, src]);
  return views[type];
}

/** 서버 템플릿으로 그린 팩 게시판 화면 (팩 script.js 는 board.js 가 frag:load 로 붙임) */
export function PackHtml({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useInner(html);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.querySelectorAll('.reveal').forEach((r) => r.classList.add('in'));
    document.dispatchEvent(new CustomEvent('frag:load', { detail: el }));
  }, [html]);
  return <div ref={box} className="pk-board" dangerouslySetInnerHTML={inner} />;
}

/** 팩 view.js 가 쓰는 것들 (window.ORApp) */
export function exposeForPacks() {
  const w = window as Any;
  w.ORApp = Object.assign(w.ORApp || {}, {
    React,
    boards: packBoards,
    ui: { Html, Pager, WriteBtn, PostActions, Comments },
    guard,   // 팩 편집 화면: 고친 것이 있으면 닫기 전에 물어보게
    portal: createPortal,   // 팩 화면의 모달 · 팝업: 창 안의 컨테이너(container query)를 벗어나 화면 전체에 띄울 때
  });
}
export type { Nav };
