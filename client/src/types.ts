/** PHP 가 홈 페이지에 넣어 주는 처음 데이터 (#or-app data-boot) — core/app.php app_boot() 와 같은 모양 */
export interface Boot {
  api: string;            // JSON API 주소 (./?r=api)
  csrf: string;           // 로그인한 사람의 CSRF 토큰 (손님은 빈 값)
  user: null | { nickname: string; level: number; levelName: string; avatar: string | null; admin: boolean };
  site: { title: string };
  home: 'oneroom' | 'grid';
  appw: number;           // 앱 화면 폭 (0 = 끔)
}

/** 화면 쌓기의 한 장 (지금은 PHP 페이지를 창 안에 띄움 — 3단계에서 React 화면으로 바뀜) */
export interface Screen {
  id: number;
  url: string;
  title: string;
  wide: boolean;
  /** pre = 누르기 전에 미리 받는 중(안 보임) · in = 들어오는 중 · open · out = 나가는 중 */
  phase: 'pre' | 'in' | 'open' | 'out';
  loaded: boolean;
}

/** 예전 스크립트(room.js · home.js · inpop.js)가 부르는 창 API — window.ORSheet */
export interface SheetApi {
  open(url: string, title?: string, wide?: boolean): void;
  close(reload?: boolean): void;
  changed(): void;
  title(t: string): void;
}

declare global {
  interface Window {
    ORSheet?: SheetApi;
    ORApp?: { boot: Boot };
    ORMusic?: { cover?(on: boolean): void };
  }
}
