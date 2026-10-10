import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 홈 앱 빌드 → ../assets/app (PHP 가 manifest.json 을 읽어 <script type="module"> 로 넣음)
// 호스팅에는 Node 가 없으므로 이 결과 파일만 배포함. 원본(client/)은 배포하지 않음
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../assets/app',
    emptyOutDir: true,
    manifest: 'manifest.json',
    target: 'es2020',
    sourcemap: false,
    rollupOptions: { input: 'src/main.tsx' },
  },
});
