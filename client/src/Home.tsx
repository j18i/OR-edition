import { useEffect, useRef } from 'react';
import type { Boot, MeInfo, RoomBoot } from './types';

/** 예전 스크립트가 아직 안 불렸으면 잠깐 기다렸다가 (defer 스크립트 → 앱 순서라 보통 바로 있음) */
function whenReady(test: () => boolean, run: () => void) {
  let n = 0;
  const tick = () => { if (test()) run(); else if (++n < 80) window.setTimeout(tick, 50); };
  tick();
}

/** 홈 화면: 원룸 또는 그리드 + 왼쪽 아래 내 정보 */
export function Home({ boot }: { boot: Boot }) {
  if (boot.view === 'room' && boot.room) return <RoomView room={boot.room} me={boot.me} />;
  if (boot.view === 'grid' && boot.grid) return <GridView html={boot.grid.html} />;
  return null;
}

/** 원룸: 방 그림·확대·편집은 room.js (캔버스 렌더러) 가 맡고, 자리와 데이터는 앱이 줌 */
function RoomView({ room, me }: { room: RoomBoot; me: MeInfo }) {
  const sec = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = sec.current;
    if (!el) return;
    whenReady(() => !!window.OrRoom?.mount, () => window.OrRoom!.mount(el));
  }, []);
  const a = room.admin;
  return (
    <section ref={sec} className={'room' + (room.menu ? '' : ' no-menu')} data-room={JSON.stringify(room.data)} aria-label="방"
      {...(a ? { 'data-admin': a.admin, 'data-edit': a.edit, 'data-csrf': a.csrf } : {})}>
      <div className="room-stage">
        <div className="room-view"><canvas className="room-cv" role="img" aria-label="픽셀아트로 그린 공간. 가구를 누르면 메뉴가 열립니다" /></div>
        <span className="room-tip" hidden />
        {/* 예전 팝업 자리 (room.js 가 찾음 — 지금은 홈 위 창을 씀) */}
        <div className="room-pop" hidden role="dialog" aria-modal="true">
          <div className="room-pop-bar"><span className="lbl room-pop-t" />
            <button type="button" className="sq room-pop-x" title="닫기 (Esc)"><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
          <div className="room-pop-body" />
        </div>
      </div>
      <MeCard me={me} />
      {room.links.length > 0 && (
        <nav className="room-list il-wrap" aria-label="방 메뉴">
          {room.links.map((l) => (
            <a key={l.i} className="room-link il" href={l.href} data-item={l.i}><i className="ph ph-arrow-elbow-down-right" /><span className="t">{l.label}</span></a>
          ))}
        </nav>
      )}
    </section>
  );
}

/** 그리드: 블록은 스킨 템플릿으로 서버가 만든 HTML 그대로 (판매 스킨이 그대로 적용되게), 움직임은 home.js · grid-edit.js */
function GridView({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    whenReady(() => !!window.ORHome, () => {
      window.ORHome!.init(el);
      window.ORGridEdit?.init(el);
      window.ORMusicBlocks?.(el);
      // 새로 들어온 블록의 '나타나기' (ui.js 는 처음 문서만 봄)
      el.querySelectorAll('.reveal').forEach((r) => r.classList.add('in'));
    });
  }, []);
  return <div ref={box} className="app-grid" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 내 정보 상자 (프사 · 이름 · 권한 · 로그아웃) / 손님은 로그인·가입 */
export function MeCard({ me }: { me: MeInfo }) {
  if ('login' in me) {
    return (
      <div className="room-me guest">
        <a className="btn ghost" href={me.login}><i className="ph ph-sign-in" />로그인</a>
        {me.register && <a className="btn ghost" href={me.register}>가입</a>}
      </div>
    );
  }
  return (
    <div className="room-me">
      <a className="room-me-a" href={me.me} title="회원정보 수정">
        <span className="room-me-av" aria-hidden="true">{me.avatar ? <img src={me.avatar} alt="" /> : me.initial}</span>
        <span className="room-me-t"><b>{me.nickname}</b><small className="lbl">{me.levelName}</small></span>
      </a>
      <form method="post" action={me.logout} className="inline">
        <input type="hidden" name="csrf" value={me.csrf} />
        <button type="submit" className="ghost sq" title="로그아웃"><i className="ph ph-sign-out" /><span className="sr">로그아웃</span></button>
      </form>
    </div>
  );
}
