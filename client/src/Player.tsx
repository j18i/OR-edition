import { useEffect } from 'react';
import type { MusicCfg } from './types';

/** 스크립트 하나 불러오기 (한 번만) */
function load(src: string): Promise<void> {
  return new Promise((ok) => {
    if (document.querySelector(`script[data-or-src="${src}"]`)) { ok(); return; }
    const s = document.createElement('script');
    s.src = src; s.dataset.orSrc = src; s.onload = () => ok(); s.onerror = () => ok();
    document.head.appendChild(s);
  });
}

/**
 * 뮤직 플레이어 + 환경음: 홈 앱 안에 상주 (앱은 페이지를 옮기지 않으므로 노래가 끊기지 않음 — 예전 바깥 틀이 필요 없음).
 * 플레이어 모양·조작은 assets/music.js, 환경음 합성은 assets/ambient.js 가 이 자리(#mp)에 그대로 그림
 */
export function Player({ m }: { m: MusicCfg }) {
  useEffect(() => {
    let alive = true;
    (async () => {
      if (m.ambient === '1') await load(m.ambientJs);
      if (alive) await load(m.js);
    })();
    return () => { alive = false; };
  }, [m]);
  return (
    <>
      <div className={`mp mp-${m.skin} mp-${m.corner}`} id="mp" data-list={m.list} data-video={m.video} data-shuffle={m.shuffle}
        data-ambient={m.ambient} data-amb={JSON.stringify(m.amb || [])} data-save={m.save || undefined} data-csrf={m.csrf || undefined} data-skin={m.skin} hidden />
      <div className="mp-yt" aria-hidden="true"><div id="mp-yt" /></div>
    </>
  );
}
