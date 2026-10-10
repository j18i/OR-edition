import { createRoot } from 'react-dom/client';
import { App } from './App';
import type { Boot } from './types';
import './app.css';

/* OR-edition 홈 앱 진입점. PHP 가 홈 화면에 <div id="or-app" data-boot="{…}"> 를 넣어 줌 (core/app.php) */
const el = document.getElementById('or-app');
if (el) {
  let boot: Boot;
  try { boot = JSON.parse(el.dataset.boot || '{}'); } catch { boot = { api: './?r=api', csrf: '', user: null, site: { title: '' }, home: 'oneroom', appw: 480, music: null, open: null, me: { login: './?r=login', register: null } }; }
  createRoot(el).render(<App boot={boot} />);
}
