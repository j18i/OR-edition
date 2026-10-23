/** PHP 가 홈 페이지에 넣어 주는 처음 데이터 (#or-app data-boot) — core/app.php app_boot() 와 같은 모양 */
export interface Boot {
  api: string;            // JSON API 주소 (./?r=api)
  csrf: string;           // 로그인한 사람의 CSRF 토큰 (손님은 빈 값)
  user: null | { nickname: string; level: number; levelName: string; avatar: string | null; admin: boolean; alerts?: { cmt: number; wait: number; join: number } | null };
  site: { title: string };
  home: 'oneroom' | 'grid';
  appw: number;           // 앱 화면 폭 (0 = 끔)
  music: MusicCfg | null; // 뮤직 플레이어 (꺼져 있으면 null)
  open: string | null;    // 주소창으로 들어온 페이지 → 홈 위 창으로
  msg?: boolean;   // 메신저 (외부 서버 연결 + 메신저 켬 + 회원) — 자세한 건 api msg
  live?: { url: string } | null;   // 외부 서버(라이브 기능, 선택 연결 · 관리자 > 사이트 설정). 키는 서버에만
  me: MeInfo;
  view?: 'room' | 'grid';
  room?: RoomBoot;
  grid?: { html: string; dock: string; edit: boolean };   // html = 판(.bento-wrap), dock = 왼쪽 아래 단추 줄, edit = 관리자 바로 편집
  stickers?: import('./edit/Stickers').Sticker[];         // 메인 화면 스티커 (core/stickers.php)
}

export interface MusicCfg {
  list: string; video: string; skin: string; corner: string; shuffle: string; ambient: string;
  js: string; ambientJs: string;
  amb?: { id: string; name: string; icon: string; src: string; v: number }[];
  save?: string; csrf?: string;   // 관리자만: 플레이어의 [설정에 적용]   // 환경음 (관리자가 정한 음량, 0 보다 큰 것만)
}

export type MeInfo =
  | { login: string; register: string | null }
  | { nickname: string; levelName: string; avatar: string | null; initial: string; me: string; logout: string; csrf: string };

export interface RoomBoot {
  data: unknown;            // room.js 가 읽는 방 데이터 (room · assets · packs · motion)
  menu: boolean;            // 원룸에서 메뉴 따로 출력
  links: { i: number; href: string; label: string }[];
  admin: null | { admin: string; edit: string; csrf: string };
  /** 방 위젯 (core/widgets.php): 목록 · 안쪽 HTML, 관리자면 블록 종류 · 게시판 · 그림 올릴 곳 */
  widgets?: import('./edit/Widgets').WidgetBoot;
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
  /** app = 앱 화면(게시판·글, React) · frame = 아직 옮기지 않은 페이지(글쓰기·관리·내 정보 등, iframe) */
  kind: 'app' | 'frame';
  /** 늘면 앱 화면이 데이터를 다시 받음 (위에서 글을 쓰거나 지웠을 때) */
  rev: number;
  /** 제목 막대 아래 도구 줄 (글쓰기 · 설정 등). 비었으면 줄을 그리지 않음 */
  tools?: SheetTool[];
  /** 이미 열린 창 위에서 연 화면: 새 창으로 쌓지 않고 같은 창 안에서 옆으로 넘어온 페이지 */
  nested?: boolean;
  /** 페이지(iframe) 안에서 다른 페이지로 간 횟수 — 뒤로 단추를 보일지 */
  hops?: number;
  /** 꽉 찬 창: 위 막대 · 도구 줄 없이 창이 화면을 채움 (팩 게시판 full — 닫기는 그 화면이 그림) */
  full?: boolean;
}
export interface SheetTool {
  icon: string; label: string; href: string; wide?: boolean;
  side?: 'left' | 'right';                                  // 도구 줄 왼쪽 · 오른쪽 (기본 오른쪽)
  run?: () => void;                                         // 주소를 여는 대신 이 동작 (목록 · 새로고침)
  menu?: { label: string; value: string; on: () => void }[]; // 눌러서 하나를 고르는 도구 (정렬)
  value?: string;                                           // menu 에서 지금 고른 값 · search 의 지금 검색어
  search?: (q: string) => void;                             // 눌러서 검색어를 넣는 도구 (게시판 목록)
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
    ORApp?: { boot?: Boot; [k: string]: unknown };
    ORMusic?: { cover?(on: boolean): void; gesture?(): void };
    OrRoom?: { mount(sec: HTMLElement): void };
    ORHome?: { init(root: ParentNode): void; flow?(): void };
    ORGridEdit?: { init(root: ParentNode): void };
    ORMusicBlocks?(root: ParentNode): void;
    UI?: { nav?(el: Element): void; toast?(m: string, ok?: boolean): void };
  }
}
