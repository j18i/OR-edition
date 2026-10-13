import { createRoot } from 'react-dom/client';
import { App } from './App';
import type { Boot } from './types';
import './app.css';
import { exposeForPacks } from './boards/packs';
import { scrollHints } from './scrollHint';

/* OR-edition 홈 앱 진입점. PHP 가 홈 화면에 <div id="or-app" data-boot="{…}"> 를 넣어 줌 (core/app.php) */
const el = document.getElementById('or-app');
if (el) {
  // 홈 앱이 떠 있음 → 위에 덮는 화면 효과는 창 아래로 (app.css --fx-z), 팩 스크립트가 쓸 것들을 window.ORApp 에
  document.documentElement.classList.add('or-app');
  exposeForPacks();
  scrollHints();   // 가로로 넘기는 줄에 '더 있음' 흐림
  // 홈 화면에 설치하는 앱 (PWA): 서비스 워커는 https(또는 로컬 시험)에서만
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* 설치 앱 기능만 빠짐 */ }); });
  }
  let boot: Boot;
  try { boot = JSON.parse(el.dataset.boot || '{}'); } catch { boot = { api: './?r=api', csrf: '', user: null, site: { title: '' }, home: 'oneroom', appw: 480, music: null, open: null, me: { login: './?r=login', register: null } }; }
  createRoot(el).render(<App boot={boot} />);
}

