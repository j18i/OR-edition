import { useEffect, useMemo, useRef, useState } from 'react';
import type { Any } from '../boards/common';
import type { TabProps } from './tabs';
import { ImgField } from '../ImgField';

/** 그림 값 → 주소 (올린 파일은 assets/uploads/<폴더>/, 바깥 주소는 그대로) */
const imgSrc = (dir: string, v: string) => (!v ? '' : /^https:\/\//.test(v) ? v : 'assets/uploads/' + dir + '/' + v);

/** 커서 종류 [칸, 이름, 빈 칸 아이콘, 설명] — core/design.php DESIGN_CURSORS 와 같은 순서 */
const CURSORS: [string, string, string, string][] = [
  ['img', '기본', 'cursor', '평소 마우스 커서'],
  ['pointer', '누르는 곳', 'hand-pointing', '링크 · 단추 위 커서'],
  ['text', '글자 입력', 'cursor-text', '입력칸 위 커서'],
  ['grab', '잡기 · 옮기기', 'hand-grabbing', '끌어서 옮기는 곳의 커서'],
  ['wait', '기다림', 'hourglass', '불러오는 중의 커서'],
  ['deny', '안 됨', 'prohibit', '누를 수 없는 단추 위 커서'],
];

/** 커서 그림의 누르는 끝 찾기 (assets/cursor.js 와 같은 규칙): tip = 맨 위 첫 칠한 점, 아니면 칠한 부분의 가운데 */
function autoHot(im: HTMLImageElement, tip: boolean): [number, number] {
  try {
    const w = im.naturalWidth, h = im.naturalHeight;
    if (!w || !h) return tip ? [0, 0] : [0.5, 0.5];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, tx = -1, ty = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] < 128) continue;
      if (ty < 0) { tx = x; ty = y; }
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (ty < 0) return [0, 0];
    return tip ? [(tx + 0.5) / w, (ty + 0.5) / h] : [((x0 + x1 + 1) / 2) / w, ((y0 + y1 + 1) / 2) / h];
  } catch { return tip ? [0, 0] : [0.5, 0.5]; }
}
/** 커서 누르는 끝 정하기: 그림을 크게 보여 주고 누른 자리가 누르는 끝. '자동'이면 그림을 보고 찾은 자리 */
function CurHot({ src, tip, label, value, onChange }: { src: string; tip: boolean; label: string; value: string; onChange(v: string): void }) {
  const [auto, setAuto] = useState<[number, number] | null>(null);
  const set = value ? (value.split(',').map(Number) as [number, number]) : null;
  const p = set || auto || [0, 0];
  const pick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.querySelector('img')!.getBoundingClientRect();
    const fx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), fy = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    onChange(fx.toFixed(3).replace(/\.?0+$/, '') + ',' + fy.toFixed(3).replace(/\.?0+$/, ''));
  };
  return (
    <span className="cur-hot">
      <button type="button" className="cur-hot-pic" title={label + ': 눌러서 누르는 끝 정하기'} aria-label={label + ' 누르는 끝 정하기'} onClick={pick}>
        <img src={src} alt="" draggable={false} onLoad={(e) => setAuto(autoHot(e.currentTarget, tip))} />
        <i className="cur-hot-dot" style={{ left: p[0] * 100 + '%', top: p[1] * 100 + '%' }} aria-hidden="true" />
      </button>
      <span className="cur-hot-v lbl">{set ? '직접 정함' : '자동'}</span>
      {set && <button type="button" className="ghost cur-hot-r" onClick={() => onChange('')}>자동으로</button>}
    </span>
  );
}

/* 관리 > 디자인 (홈 앱). 디자인 값 전체를 상태로 들고, 미리보기·색 고르기·로고·버튼 반응을 그 상태에서 바로 계산.
   저장은 예전과 같은 이름의 칸(colors[…] · base[…] · fonts[…] · theme[…])으로 보내고 서버(design_normalize)가 검사함 */

const KEYS = ['base', 'base-sub', 'text', 'text-sub', 'point', 'point-sub', 'base-op', 'text-op'];
const ROLES: Record<string, string> = { body: '--f-sans', head: '--f-head', display: '--f-display', mono: '--f-mono' };
const FALLBACK: Record<string, string> = { body: 'system-ui,sans-serif', head: 'system-ui,sans-serif', display: 'system-ui,sans-serif', mono: 'ui-monospace,monospace' };
const LANGS = ['en', 'ja', 'ko'];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* ---------- 색 계산 (#RRGGBBAA) ---------- */
function norm(v: string): string | null {
  v = String(v || '').trim().toUpperCase();
  if (v[0] !== '#') v = '#' + v;
  if (/^#[0-9A-F]{3}$/.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  if (/^#[0-9A-F]{6}$/.test(v)) v += 'FF';
  return /^#[0-9A-F]{8}$/.test(v) ? v : null;
}
const hx = (n: number) => ('0' + Math.round(n).toString(16)).slice(-2).toUpperCase();
const toRgba = (h: string) => [1, 3, 5, 7].map((i) => parseInt(h.substr(i, 2), 16));
const toHex = (r: number, g: number, b: number, a: number) => '#' + hx(r) + hx(g) + hx(b) + hx(a);
function rgbToHsv(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
function hsvToRgb(h: number, s: number, v: number) {
  const f = (n: number) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
  return [f(5), f(3), f(1)];
}
/** "--a:1;--b:2" → {--a:'1', --b:'2'} */
function styleOf(s: string): React.CSSProperties {
  const o: Record<string, string> = {};
  s.split(';').forEach((p) => { const i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return o as React.CSSProperties;
}

/** 붙일 CSS·JS (글꼴 미리보기 · 아이콘 굵기 · 뮤직 모양 · 화면 효과). 이미 있는 것은 다시 붙이지 않음 */
const loaded = new Set<string>();
function useHead(head: Any) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!head) return;
    const base = (u: string) => u.split('?')[0];
    const has = (sel: string, u: string) => [...document.querySelectorAll<HTMLElement>(sel)].some((e) => base(e.getAttribute('href') || e.getAttribute('src') || '') === base(u));
    (head.css || []).forEach((u: string) => {
      if (loaded.has(u) || has('link[rel=stylesheet]', u)) return;
      loaded.add(u);
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; document.head.appendChild(l);
    });
    if (head.style && !document.getElementById('adm-font-faces')) {
      const st = document.createElement('style'); st.id = 'adm-font-faces'; st.textContent = head.style; document.head.appendChild(st);
    }
    // 스크립트는 차례대로 (fx.js 다음에 효과 스크립트)
    let alive = true;
    (async () => {
      for (const u of head.js || []) {
        if (loaded.has(u) || has('script[src]', u)) continue;
        loaded.add(u);
        await new Promise<void>((ok) => { const s = document.createElement('script'); s.src = u; s.onload = s.onerror = () => ok(); document.head.appendChild(s); });
      }
      if (alive) setReady(true);
    })();
    return () => { alive = false; };
  }, [head]);
  return ready;
}

export function DesignTab({ d: ctx, post, toast, ver }: TabProps) {
  const [d, setD] = useState<Any>(() => clone(ctx.current));
  const [lists, setLists] = useState<Any>(ctx);           // 프리셋·폰트 목록 (저장 없이 바뀌는 것)
  const [musicSrc, setMusicSrc] = useState<string>(ctx.music.list_url);
  const [busy, setBusy] = useState('');
  const [pvOpen, setPvOpen] = useState(false);
  const [cp, setCp] = useState<null | { k: string; el: HTMLElement }>(null);
  const [themeOn, setThemeOn] = useState(-1);
  const [loadOpen, setLoadOpen] = useState(false);   // 아래 바의 '불러오기' 목록
  const loadBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!loadOpen) return;
    const away = (e: Event) => { if (!loadBox.current?.contains(e.target as Node)) setLoadOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setLoadOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [loadOpen]);
  const [sendPlay, setSendPlay] = useState(0);   // 전송 버튼 모양을 고르면 시험 단추가 한 번 움직임
  const form = useRef<HTMLFormElement>(null);
  const busyKey = useRef('');   // 같은 동작(커서 올리기)이 여러 칸일 때 어느 칸이 도는지
  const ready = useHead(ctx.head);
  const FAM: Record<string, string> = ctx.fams || {};
  // 폰트 id → 지원 언어 (라이브러리 'EN · KO' 표기에서)
  const langOf = useMemo(() => Object.fromEntries((lists.library || []).map((f: Any) => [f.id, String(f.langs).toLowerCase().split(/\s*·\s*/).filter(Boolean)])), [lists]);

  /** 경로로 값 바꾸기: set(['base','size'], 14) */
  const setFx = (look: string, key: string, v: string | number) => setD((x: Any) => {
    const n = clone(x), fo = n.theme.fx_opts && !Array.isArray(n.theme.fx_opts) ? n.theme.fx_opts : {};
    fo[look] = { ...(fo[look] && !Array.isArray(fo[look]) ? fo[look] : {}), [key]: v };
    n.theme.fx_opts = fo;
    return n;
  });
  const set = (path: (string | number)[], v: unknown) => setD((x: Any) => {
    const n = clone(x); let o = n;
    for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
    o[path[path.length - 1]] = v;
    return n;
  });

  /* ---------- 메뉴: 홈 배치 · 모양마다 어울리는 선택지 (core/design.php DESIGN_MENU_FIT 와 같은 규칙) ---------- */
  const fitRules = ctx.menu_fit?.rules || { dock: {}, style: {} }, fitDef = ctx.menu_fit?.def || {};
  const menuOk = (m: Any, k: string): string[] => {
    let ok: string[] = ((ctx.menu as Any[]).find((x) => x.key === k)?.options || []).map((o: Any) => String(o.value));
    const rules: Any[] = [fitRules.dock?.[m.dock] || {}];
    if (k === 'pos') rules.push(fitRules.style?.[m.style] || {});
    rules.forEach((r) => { if (r[k]) ok = ok.filter((v) => r[k].includes(v)); });
    return ok;
  };
  const menuFit = (m: Any) => {
    const n = { ...m };
    ['mode', 'style', 'pos'].forEach((k) => { const ok = menuOk(n, k); if (ok.length && !ok.includes(n[k])) n[k] = ok.includes(fitDef[k]) ? fitDef[k] : ok[0]; });
    return n;
  };
  const setMenu = (k: string, v: string) => setD((x: Any) => { const n = clone(x); n.theme.menu[k] = v; n.theme.menu = menuFit(n.theme.menu); return n; });

  /* ---------- 미리보기 값 ---------- */
  const stackOf = (role: string) => {
    const seen: Record<string, 1> = {}, out: string[] = [];
    String(d.fonts.order).split('-').forEach((l) => {
      const id = d.fonts.roles[role]?.[l];
      if (id && FAM[id] && !seen[FAM[id]]) { seen[FAM[id]] = 1; out.push('"' + FAM[id] + '"'); }
    });
    return out.length ? out.join(',') + ',' + FALLBACK[role] : '';
  };
  const pvStyle = useMemo(() => {
    const s: Record<string, string> = {};
    KEYS.forEach((k) => { s['--' + k] = norm(d.colors[k]) || '#00000000'; });
    s['--on-point'] = s['--base']; s['--line'] = s['--text-op'];
    const mo = ctx.motion_vars[d.theme.motion] || ctx.motion_vars.smooth;
    const ani = d.theme.motion === 'none' ? 0 : Math.round((parseInt(d.ani, 10) || 0) * parseFloat(mo['ani-k']));
    s['--ani'] = ani + 'ms'; s['--ani-fast'] = ani / 2 + 'ms'; s['--ani-slow'] = ani * 2 + 'ms';
    ['ease', 'ease-back', 'lift', 'press', 'hover-shadow', 'rise', 'grow'].forEach((k) => { s['--' + k] = mo[k]; });
    const fs = parseFloat(d.base.size) || 13;
    Object.assign(s, { '--fs-base': fs + 'px', '--fs': fs + 'px', '--fs-m': Math.max(10, fs * 0.923) + 'px', '--fs-s': Math.max(10, fs * 0.846) + 'px',
      '--fs-xs': Math.max(10, fs * 0.77) + 'px', '--fs-h3': fs * 1.23 + 'px', '--lh': String(d.base.lh), '--ls': d.base.ls + 'em' });
    const r = parseInt(d.base.radius, 10) || 0;
    Object.assign(s, { '--r-max': r + 'px', '--r1': r * 0.25 + 'px', '--r2': r * 0.5 + 'px', '--r3': r + 'px', '--bw': d.base.line + 'px',
      '--select': 'var(--' + d.base.select + ')', '--btn-style': String(d.base.button),
      '--nav-r': (['0px', 'calc(var(--r-max) * .5)', 'var(--r-max)', 'calc(var(--r-max) * 2.5)'][+(d.theme.menu.round ?? 3)] || 'calc(var(--r-max) * 2.5)') });
    Object.keys(ROLES).forEach((role) => { const st = stackOf(role); if (st) s[ROLES[role]] = st; });
    // 창 · 패널: 기본(유리) 위에 고른 것의 --pn-bg · --pn-blur
    s['--pn-bg'] = 'var(--base-op)'; s['--pn-blur'] = 'blur(10px)';
    Object.assign(s, styleOf((ctx.panels.find((p: Any) => p.key === d.theme.panel) || {}).vars || ''));
    return s as React.CSSProperties;
  }, [d]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pvMain = useMemo(() => {
    const pat = ({ grid: 'linear-gradient(var(--line) 1px,transparent 1px) 0 0/16px 16px,linear-gradient(90deg,var(--line) 1px,transparent 1px) 0 0/16px 16px',
      dot: 'radial-gradient(var(--line) 1px,transparent 1.3px) 0 0/8px 8px', lines: 'repeating-linear-gradient(var(--base-sub) 0 23px,var(--line) 23px 24px)',
      noise: 'repeating-radial-gradient(circle at 30% 40%,var(--line) 0 1px,transparent 1px 3px)',
      // 사이트(core/design.php design_css)와 같은 무늬
      diag: 'repeating-linear-gradient(45deg,var(--line) 0 1px,transparent 1px 10px)',
      check: 'conic-gradient(var(--line) 25%,transparent 0 50%,var(--line) 0 75%,transparent 0) 0 0/24px 24px',
      wave: 'radial-gradient(circle at 50% 0,transparent 7px,var(--line) 7px 8px,transparent 8px) 0 0/20px 10px', none: '' } as Record<string, string>)[d.base.bg] || '';
    const layers = pat ? [pat] : [], blends = pat ? pat.split('),').map(() => 'normal') : [];
    if (d.base.bg_img) {
      layers.push('url("' + imgSrc('bg', d.base.bg_img) + '") ' + ({ cover: 'center/cover no-repeat', contain: 'center/contain no-repeat', tile: '0 0/auto repeat' } as Record<string, string>)[d.base.bg_size]);
      blends.push(d.base.bg_blend);
    }
    return layers.length ? { background: layers.join(',') + ',var(--base-sub)', backgroundBlendMode: blends.concat('normal').join(',') } : {};
  }, [d.base]);
  const icoCls = d.base.icon === 'regular' ? 'ph' : 'ph-' + d.base.icon;
  const pvSend = useMemo(() => ({ __html: `<button type="button" class="btn-send pt" data-demo title="눌러서 전송 버튼 움직임 보기"><i class="${icoCls} ph-paper-plane-tilt"></i>전송</button>` }), [icoCls]);

  // 미리보기 메뉴: 모양·위치가 바뀌면 움직임을 다시 붙임 (ui.js)
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { const n = nav.current; if (n) requestAnimationFrame(() => window.UI?.nav?.(n)); }, [d.theme.menu.style, d.theme.menu.pos, d.theme.menu.mode]);

  // 화면 효과 미리보기: 효과 팩 스크립트가 다 실린 뒤 상자마다 한 번
  const lookBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready) return;
    lookBox.current?.querySelectorAll<HTMLElement & { _lk?: number }>('.lk-demo[data-look]').forEach((el) => {
      if (el._lk || el.dataset.look === 'none') return;
      el._lk = 1;
      (window as Any).ORFx?.preview(el, el.dataset.look, { bg: el.dataset.bg || '' });
    });
  }, [ready]);

  // 버튼 마우스오버 고른 것을 관리 화면 안 단추에 바로 (사이트에는 저장하면 design.php 가 같은 규칙)
  useEffect(() => {
    const B = '.adm-app .btn:not(.no-fill):not(.dz-preset):not(.dz-sw),.adm-app button:not(.no-fill):not(.dz-preset):not(.dz-sw)', H = B.split(',').map((x) => x + ':hover').join(',');
    const css = (mode: string) => {
      if (mode === 'scale') return '.adm-app{--bh-tf:scale(1.05);--bh-sh:none}';
      if (mode === 'underline') return '.adm-app{--bh-tf:none;--bh-sh:inset 0 -2px 0 var(--point)}';
      if (mode === 'sink') return '.adm-app{--bh-tf:translateY(1px);--bh-sh:inset 0 2px 5px color-mix(in srgb,var(--text) 24%,transparent)}';
      if (mode === 'shine') return '.adm-app{--bh-tf:none;--bh-sh:none}' + B + '{background-image:linear-gradient(110deg,transparent 35%,color-mix(in srgb,var(--base) 60%,transparent) 50%,transparent 65%);background-repeat:no-repeat;background-size:250% 100%;background-position:130% 0;transition:background-position calc(var(--ani) * 2.5) var(--ease)}' + H + '{background-position:-30% 0}';
      if (mode === 'ring') return '.adm-app{--bh-tf:none;--bh-sh:0 0 0 3px color-mix(in srgb,var(--point) 30%,transparent)}' + H + '{--bd:var(--point)}';
      if (mode === 'fill') return '.adm-app{--bh-tf:none;--bh-sh:none}' + B + '{background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)));background-repeat:no-repeat;background-position:0 0;background-size:0 100%;transition:background-size var(--ani) var(--ease),color var(--ani-fast),border-color var(--ani-fast),transform var(--ani-fast) var(--ease)}'
        + '.adm-app .btn.pt,.adm-app button.pt{--bh-fill:var(--text);--bh-on:var(--base)}.adm-app .btn.danger,.adm-app button.danger{--bh-fill:#D7261E;--bh-on:#fff}'
        + H + '{background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)))!important;background-repeat:no-repeat!important;background-size:100% 100%!important;--fg:var(--bh-on,var(--on-point));--bd:var(--bh-fill,var(--point));color:var(--bh-on,var(--on-point))!important}'
        + H.split(',').map((x) => x + ' *').join(',') + '{color:inherit!important}';
      return '';
    };
    let st = document.getElementById('adm-bh') as HTMLStyleElement | null;
    if (!st) { st = document.createElement('style'); st.id = 'adm-bh'; document.head.appendChild(st); }
    st.textContent = css(d.base.hover);
  }, [d.base.hover]);
  useEffect(() => () => { document.getElementById('adm-bh')?.remove(); }, []);

  /* ---------- 불러오기 · 되돌리기 ---------- */
  const fill = (x: Any) => setD((cur: Any) => {
    const n = clone(cur);
    if (x.colors) KEYS.forEach((k) => { if (x.colors[k]) n.colors[k] = x.colors[k]; });
    if (x.ani != null) n.ani = x.ani;
    if (x.base) Object.keys(x.base).forEach((k) => { if (k !== 'bg_img') n.base[k] = x.base[k]; });   // 배경 그림은 그대로 (올린 파일)
    if (x.fonts) { n.fonts.order = x.fonts.order; Object.keys(x.fonts.roles || {}).forEach((r) => { n.fonts.roles[r] = { ...n.fonts.roles[r], ...x.fonts.roles[r] }; }); }
    if (x.theme) {
      Object.assign(n.theme.menu, { round: '3', dock: 'basic' }, x.theme.menu || {});   // 메뉴 둥글기가 없는 예전 프리셋은 알약(3) Object.assign(n.theme.main, x.theme.main || {});
      n.theme.motion = x.theme.motion || n.theme.motion; n.theme.look = x.theme.look || 'none';
      if (x.theme.panel) n.theme.panel = x.theme.panel;
      n.theme.button = x.theme.button || 'basic';
      n.theme.pack = x.theme.pack || '';
    }
    return n;
  });

  /* ---------- 보내기 ---------- */
  const toForm = () => {
    const fd = new FormData();
    fd.set('ani', String(d.ani));
    KEYS.forEach((k) => fd.set(`colors[${k}]`, norm(d.colors[k]) || d.colors[k]));
    Object.keys(d.base).forEach((k) => fd.set(`base[${k}]`, String(d.base[k])));
    fd.set('fonts[order]', d.fonts.order);
    Object.keys(d.fonts.roles).forEach((r) => LANGS.forEach((l) => fd.set(`fonts[roles][${r}][${l}]`, d.fonts.roles[r][l] || '')));
    ['pos', 'mode', 'style', 'round', 'dock'].forEach((k) => fd.set(`theme[menu][${k}]`, d.theme.menu[k] ?? (k === 'dock' ? 'basic' : '3')));
    Object.keys(d.theme.main).forEach((k) => fd.set(`theme[main][${k}]`, String(d.theme.main[k])));
    ['motion', 'look', 'panel', 'button', 'pack', 'modal'].forEach((k) => fd.set(`theme[${k}]`, d.theme[k] || ''));
    CURSORS.forEach(([k]) => fd.set(`theme[cursor][${k}]`, (d.theme.cursor || {})[k] || '')); fd.set('theme[cursor][size]', String((d.theme.cursor || {}).size || 32));
    CURSORS.forEach(([k]) => fd.set(`theme[cursor][hot][${k}]`, ((d.theme.cursor || {}).hot || {})[k] || ''));
    const fo = d.theme.fx_opts || {};
    Object.keys(fo).forEach((id) => Object.keys(fo[id] || {}).forEach((k) => fd.set(`theme[fx_opts][${id}][${k}]`, String(fo[id][k]))));
    Object.keys(d.theme.logo).forEach((k) => fd.set(`theme[logo][${k}]`, String(d.theme.logo[k])));
    const mu = d.theme.music;
    fd.set('theme[music][on]', mu.on === '1' ? '1' : '0'); fd.set('theme[music][src]', musicSrc);
    fd.set('theme[music][ambient]', mu.ambient === '1' ? '1' : '0');
    Object.keys(mu.amb || {}).forEach((k) => fd.set(`theme[music][amb][${k}]`, String(mu.amb[k] || 0))); fd.set('theme[music][shuffle]', mu.shuffle === '1' ? '1' : '0');
    fd.set('theme[music][corner]', mu.corner); fd.set('theme[music][skin]', mu.skin);
    return fd;
  };
  /** act: save · preset_save · color_save · bg_upload … (keep = 디자인을 저장하지 않는 동작 → 고치던 칸 그대로, 목록만 새로) */
  const send = async (act: string, extra?: Record<string, string | Blob>, keep = false, confirmMsg?: string) => {
    if (busy) return;
    for (const k of KEYS) if (!norm(d.colors[k])) { toast(`--${k} 색이 올바르지 않습니다. (#RRGGBBAA)`, false); return; }
    const fd = toForm();
    fd.set('do', act);
    Object.entries(extra || {}).forEach(([k, v]) => fd.set(k, v));
    setBusy(act);
    const r = await post(fd, confirmMsg, keep);
    setBusy('');
    if (!r) return;
    toast(r.msg || '저장했습니다.', true);
    if (keep && r.ctx) setLists(r.ctx);
  };
  /** 그림 하나 (배경 · 커서 · 로고): 그림 칸을 누르면 고르고 바로 올림 · 옆 칸에 바깥 주소(또는 올린 파일 이름) · 지우기 */
  const pickImg = (o: { act: string; urlAct: string; delAct: string; delMsg: string; field: string; accept: string; label: string; value: string; dir: string;
    empty: string; extra?: Record<string, string>; cover?: boolean; pvCls?: string; pvStyle?: React.CSSProperties }) => {
    const key = JSON.stringify(o.extra || null), mine = (a: string) => busy === a && busyKey.current === key;
    const run = (a: string, ex: Record<string, string | Blob>, msg?: string) => { busyKey.current = key; void send(a, { ...ex, ...(o.extra || {}) }, false, msg); };
    return (
      <ImgField value={o.value} src={imgSrc(o.dir, o.value)} label={o.label} accept={o.accept} empty={o.empty} cover={o.cover} pvCls={o.pvCls} pvStyle={o.pvStyle}
        busy={mine(o.act) || mine(o.urlAct)} disabled={!!busy}
        onFile={(f) => run(o.act, { [o.field]: f })} onUrl={(u) => run(o.urlAct, { url: u })} onDel={() => run(o.delAct, {}, o.delMsg)} />
    );
  };

  const Btn = ({ act, children, cls = '', title, extra, keep, confirmMsg, onClick }: { act: string; children: React.ReactNode; cls?: string; title?: string; extra?: () => Record<string, string | Blob> | null; keep?: boolean; confirmMsg?: string; onClick?: () => void }) => (
    <button type="button" className={cls} title={title} disabled={!!busy} onClick={() => {
      if (onClick) { onClick(); return; }
      const ex = extra ? extra() : {};
      if (ex === null) return;
      void send(act, ex, keep, confirmMsg);
    }}>{busy === act ? <i className="ph ph-circle-notch adm-spin" /> : null}{children}</button>
  );

  /** 테마 · 프리셋 불러오기 (D 테마 카드 · 아래 바 목록 공용) */
  const loadTheme = (i: number) => {
    const t = lists.themes[i]; if (!t) return;
    fill(JSON.parse(t.json)); setThemeOn(i); setLoadOpen(false);
    toast(`"${t.name}" 을(를) 불러왔습니다. 저장해야 사이트에 적용됩니다.`);
  };

  /* ---------- 목차 ---------- */
  const TOC: [string, string, string, string?][] = [['d-base', 'frame-corners', '기본 화면', 'A'], ['d-theme', 'swatches', '테마', 'B'],
    ['d-color', 'palette', '컬러'], ['d-font', 'text-aa', '폰트'], ['d-theme-menu', 'sidebar-simple', '메뉴'],
    ['d-theme-motion', 'sparkle', '애니메이션'], ['d-theme-look', 'film-strip', '화면 효과'], ['d-theme-panel', 'app-window', '창 · 패널'], ['d-theme-button', 'cursor-click', '버튼 모양'],
    ['d-theme-cursor', 'cursor', '커서'], ['d-theme-logo', 'signature', '로고'], ['d-theme-music', 'music-notes', '뮤직 플레이어']];
  const [tocOn, setTocOn] = useState('d-base');
  useEffect(() => {
    const root = form.current; if (!root) return;
    const io = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setTocOn(v.target.id); },
      { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('.set-sec').forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  const go = (id: string) => { form.current?.querySelector('#' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTocOn(id); };

  const seg = (name: string, opts: Any[], cur: string, on: (v: string) => void, label: string, cls = '') => (
    <div className={'set-v seg ' + cls} role="radiogroup" aria-label={label}>
      {opts.map((o: Any) => <label key={o.value}><input type="radio" name={name} value={o.value} checked={String(cur) === String(o.value)} onChange={() => on(String(o.value))} /><span className={cls ? 'bh-' + o.value : undefined}>{o.label}</span></label>)}
    </div>
  );
  const rng = (label: string, path: (string | number)[], v: Any, min: number, max: number, step: number, unit: string) => (
    <div className="set-v rng"><input type="range" min={min} max={max} step={step} value={v} aria-label={label} onChange={(e) => set(path, e.target.value)} /><output className="mono">{v}{unit}</output></div>
  );

  const lg = d.theme.logo, logoImg = imgSrc('logo', lg.img || '');
  const cur = d.theme.cursor || { img: '', size: 32 };
  return (
    <form ref={form} className={'set dz' + (pvOpen ? ' pv-open' : '')} onSubmit={(e) => { e.preventDefault(); void send('save'); }} key={ver}>
      <nav className="set-toc" aria-label="디자인 목차">
        <span className="lbl set-toc-h">INDEX</span>
        {TOC.map(([id, ic, t, no]) => (
          <a key={id} href={'#' + id} className={'il' + (no ? '' : ' sub') + (tocOn === id ? ' on' : '')} onClick={(e) => { e.preventDefault(); go(id); }}>
            <i className={'ph ph-' + ic} /><span className="t">{no && <b>{no}</b>} {t}</span></a>
        ))}
      </nav>

      <div className="set-body">
        {/* A. 기본 화면 */}
        <section className="panel set-sec" id="d-base">
          <div className="panel-head"><span className="no">A</span> 기본 화면 <span className="lbl">BASE · TYPE · SURFACE</span></div>
          <div className="panel-body set-rows">
            {ctx.base_rows.map((row: Any) => (
              <div key={row.key} className="set-row">
                <div className="set-k"><b>{row.label}</b><span className="sub small">{row.hint}</span></div>
                {row.is_image ? (
                  <div className="set-v bgimg">
                    {pickImg({ act: 'bg_upload', urlAct: 'bg_url', delAct: 'bg_del', delMsg: '배경 이미지를 지우시겠습니까?', field: 'bg_file', accept: 'image/png,image/jpeg,image/gif,image/webp',
                      label: '배경 이미지', value: d.base.bg_img || '', dir: 'bg', empty: 'image', cover: true })}
                    <span className="sub small">PNG · JPG · GIF · WebP, 3MB 이하</span>
                  </div>
                ) : row.is_range ? rng(row.label, ['base', row.key], d.base[row.key], row.min, row.max, row.step, row.unit || '')
                  : seg(`base[${row.key}]`, row.options, d.base[row.key], (v) => set(['base', row.key], v), row.label)}
              </div>
            ))}
          </div>
        </section>

        {/* B. 테마 — 컬러 · 폰트 · 메뉴 … 를 한 번에 (아래 B1~ 은 따로) */}
        <section className="panel set-sec" id="d-theme">
          <div className="panel-head"><span className="no">B</span> 테마 <span className="lbl">FULL SET · CLICK TO LOAD</span></div>
          <div className="panel-body stack">
            <p className="sub small set-note"><i className="ph ph-info" /> 테마를 고르면 아래 설정이 한 번에 바뀝니다. 저장해야 사이트에 적용됩니다.</p>
            <div className="th-grid">
              {lists.themes.map((t: Any, i: number) => (
                <div key={t.name + i} className={'th-card' + (t.mine ? ' mine' : '')}>
                  <button type="button" className={'th-load' + (themeOn === i ? ' on' : '')} title={t.name + ' 불러오기'}
                    onClick={() => loadTheme(i)}>
                    <span className="dz-strip">{t.swatches.map((c: string, j: number) => <i key={j} style={{ ['--c' as string]: c }} />)}</span>
                    <b>{t.name}</b>{t.pack && <span className="pk-tag"><i aria-hidden="true">◆</i>{t.pack}</span>}<span className="sub small">{t.desc}</span>
                  </button>
                  {t.mine && <Btn act={t.del} cls="danger sq th-del" title="프리셋 삭제" keep confirmMsg="이 프리셋을 삭제하시겠습니까?"><i className="ph ph-trash" /><span className="sr">삭제</span></Btn>}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* B1. 컬러 */}
        <section className="panel set-sec" id="d-color">
          <div className="panel-head"><span className="no">B1</span> 컬러 <span className="lbl">8 TOKENS · #RRGGBBAA</span></div>
          <div className="panel-body stack">
            <div className="dz-presets">
              {lists.palettes.map((p: Any, i: number) => {
                const pc = JSON.parse(p.json), on = KEYS.every((k) => pc[k] === norm(d.colors[k]));
                return (
                  <div key={p.name + i} className={'th-card' + (p.mine ? ' mine' : '')}>
                    <button type="button" className={'dz-preset' + (on ? ' on' : '')} title={p.name + ' 색 불러오기'} onClick={() => fill({ colors: pc })}>
                      <span className="dz-strip">{p.swatches.map((c: string, j: number) => <i key={j} style={{ ['--c' as string]: c }} />)}</span>
                      <span className="split"><b>{p.name}</b><span className="lbl">{p.mine ? 'MY' : 'C-0' + (i + 1)}</span></span>
                    </button>
                    {p.mine && <Btn act={p.del} cls="danger sq th-del" title="색 프리셋 삭제" keep confirmMsg="이 색 프리셋을 삭제하시겠습니까?"><i className="ph ph-trash" /><span className="sr">삭제</span></Btn>}
                  </div>
                );
              })}
            </div>
            <div className="cluster cp-save">
              <label className="set-bar-name"><span className="sr">색 프리셋 이름</span><i className="ph ph-swatches" /><input name="color_name" maxLength={30} placeholder="색 프리셋 이름"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.closest('.cp-save')?.querySelector('button') as HTMLButtonElement)?.click(); } }} /></label>
              <Btn act="color_save" title="지금 8색을 이 이름으로 저장 (같은 이름이면 덮어씀)" keep extra={() => ({ color_name: (form.current?.elements.namedItem('color_name') as HTMLInputElement).value })}><i className="ph ph-plus" />색 프리셋 저장</Btn>
            </div>
            <div className="dz-colors">
              {ctx.colors.map((c: Any) => (
                <div key={c.key} className="dz-row" data-key={c.key}>
                  <span className="lbl dz-no">{c.no}</span>
                  <button type="button" className={'dz-sw' + (cp?.k === c.key ? ' on' : '')} style={{ ['--c' as string]: norm(d.colors[c.key]) || 'transparent' }} title={c.label + ' 고르기'}
                    onClick={(e) => { const el = e.currentTarget; setCp((x) => (x?.k === c.key ? null : { k: c.key, el })); }}><span className="sr">{c.label} 색 고르기</span></button>
                  <span className="dz-name"><b>{c.label}</b><span className="sub small">{c.hint}</span></span>
                  <code className="dz-var">--{c.key}</code>
                  <label className="dz-hex"><span className="sr">{c.label} 헥스</span>
                    <input value={d.colors[c.key]} maxLength={9} spellCheck={false} autoComplete="off" onChange={(e) => set(['colors', c.key], e.target.value)}
                      onBlur={(e) => { const v = norm(e.target.value); if (v) set(['colors', c.key], v); }} /></label>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* B2. 폰트 */}
        <section className="panel set-sec" id="d-font">
          <div className="panel-head"><span className="no">B2</span> 폰트 <span className="lbl">ROLE × LANGUAGE</span></div>
          <div className="panel-body stack">
            <p className="sub small set-note"><i className="ph ph-info" /> 언어마다 따로 고를 수 있습니다. 비워 둔 칸은 우선순위가 앞선 언어의 폰트를 씁니다.</p>
            <div className="set-row">
              <div className="set-k"><b>언어 우선순위</b><span className="sub small">한자·전각 기호에 쓸 폰트</span></div>
              {seg('fonts[order]', ctx.order_opts, d.fonts.order, (v) => set(['fonts', 'order'], v), '언어 우선순위')}
            </div>
            <div className="fr-table">
              <div className="fr-head lbl"><span>ROLE</span><span>EN 영문</span><span>JA 일문</span><span>KO 한글</span></div>
              <div className="fr-row fr-all">
                <div className="fr-k"><b>전체</b></div>
                {ctx.font_all.map((a: Any) => (
                  <label key={a.lang} className="field"><span>{a.lang_label}</span>
                    <select value="__keep" aria-label={'전체 ' + a.lang_label + ' 폰트'} onChange={(e) => {
                      const v = e.target.value; if (v === '__keep') return;
                      setD((x: Any) => { const n = clone(x); Object.keys(ROLES).forEach((r) => { n.fonts.roles[r][a.lang] = v; }); return n; });
                      toast('본문·제목·디스플레이·고정폭의 ' + a.lang_label + ' 폰트를 모두 바꿨습니다.');
                    }}><FontOptions opts={a.options} lang={a.lang} langOf={langOf} /></select></label>
                ))}
              </div>
              {ctx.roles.map((r: Any) => (
                <div key={r.key} className="fr-row" data-role={r.key}>
                  <div className="fr-k"><b>{r.label}</b><code className="dz-var">{r.var}</code><span className="sub small">{r.hint}</span></div>
                  {r.slots.map((sl: Any) => (
                    <label key={sl.lang} className="field"><span>{sl.lang_label}</span>
                      <select value={d.fonts.roles[r.key][sl.lang] || ''} onChange={(e) => set(['fonts', 'roles', r.key, sl.lang], e.target.value)}>
                        <FontOptions opts={sl.options} lang={sl.lang} langOf={langOf} /></select></label>
                  ))}
                  <div className="fr-sample" aria-hidden="true" style={{ fontFamily: stackOf(r.key) || undefined }}>Aa Quick 가나다 漢字 あア 0123</div>
                </div>
              ))}
            </div>
            <details className="fold">
              <summary><i className="ph ph-books" /> 폰트 라이브러리 <span className="lbl">LIBRARY · {lists.library_count}</span></summary>
              <div className="fold-body stack">
                <p className="sub small"><i className="ph ph-folder-simple" /> <code>assets/fonts/</code> 폴더에 올린 폰트 파일이 여기에 표시됩니다.</p>
                <div className="fl-grid">
                  {lists.library.map((f: Any) => (
                    <article key={f.id} className="fl-card">
                      <header className="split"><b>{f.name}</b><span className="tag">{f.source}</span></header>
                      <p className="fl-sample" style={{ fontFamily: `'${f.family}'` }}>다람쥐 헌 쳇바퀴 Quick Fox あいう 永</p>
                      <footer className="cluster lbl"><span>{f.cat}</span><span>{f.langs}</span>{f.license && <span title={f.license}><i className="ph ph-scales" /> {f.license}</span>}
                        {f.can_delete && <Btn act={f.del} cls="danger sq fl-del" title="연결 해제" keep confirmMsg={`'${f.name}' 폰트 연결을 해제하시겠습니까?`}><i className="ph ph-link-break" /><span className="sr">연결 해제</span></Btn>}</footer>
                    </article>
                  ))}
                </div>
              </div>
            </details>
            <details className="fold">
              <summary><i className="ph ph-link" /> URL로 폰트 연결 <span className="lbl">ADD WEB FONT</span></summary>
              <div className="fold-body stack nf">
                <p className="sub small">CSS 주소(Google Fonts 등) 또는 폰트 파일 주소와 글꼴 이름(font-family)을 입력합니다.</p>
                <div className="fields" style={{ ['--col' as string]: '160px' }}>
                  <label className="field"><span>표시 이름</span><input name="newfont[name]" placeholder="표시 이름" /></label>
                  <label className="field"><span>글꼴 이름 (font-family)</span><input name="newfont[family]" placeholder="Font Family" /></label>
                  <label className="field fl-url"><span>주소</span><input name="newfont[url]" placeholder="https://…" /></label>
                  <label className="field"><span>분류</span><select name="newfont[cat]" defaultValue="etc">{ctx.font_cats.map((o: Any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
                  <div className="field"><span>지원 언어</span><span className="cluster">{LANGS.map((l) => <label key={l} className="check"><input type="checkbox" name="newfont[langs][]" value={l} /> {l.toUpperCase()}</label>)}</span></div>
                </div>
                <div className="split"><span className="grow" />
                  <Btn act="font_add" keep extra={() => {
                    const box = form.current!.querySelector('.nf')!, ex: Record<string, string> = {};
                    box.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name^="newfont"]').forEach((i) => { if (i.name.endsWith('[]')) return; ex[i.name] = i.value; });
                    box.querySelectorAll<HTMLInputElement>('[name="newfont[langs][]"]:checked').forEach((i, n) => { ex[`newfont[langs][${n}]`] = i.value; });
                    return ex;
                  }}><i className="ph ph-plus" />연결</Btn></div>
              </div>
            </details>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-menu">
          <div className="panel-head"><span className="no">B3</span> 메뉴 테마 <span className="lbl">NAVIGATION</span></div>
          <div className="panel-body set-rows">
            <div className="mn-demo" aria-hidden="true" data-pos={d.theme.menu.pos} data-mode={d.theme.menu.mode} data-style={d.theme.menu.style}><span className="mn-bar"><i /><i /><i /></span><span className="mn-page" /></div>
            {ctx.menu.map((m: Any) => (
              <div key={m.key} className="set-row"><div className="set-k"><b>{m.label}</b></div>
                {m.key === 'round' ? (
                  <div className="set-v nav-r-meter">
                    <input type="range" min={0} max={3} step={1} value={+(d.theme.menu.round ?? 3)} aria-label="메뉴 둥글기 단계" onChange={(e) => set(['theme', 'menu', 'round'], e.target.value)} />
                    <span className="nav-r-ticks" aria-hidden="true">{['직각', '살짝', '둥글게', '알약'].map((t, i) => (
                      <button key={t} type="button" className={'ghost' + (+(d.theme.menu.round ?? 3) === i ? ' on' : '')} tabIndex={-1} onClick={() => set(['theme', 'menu', 'round'], String(i))}>
                        <i style={{ borderRadius: ['0', '3px', '6px', '99px'][i] }} />{i}</button>))}</span>
                  </div>
                ) : seg(`theme[menu][${m.key}]`, m.options.filter((o: Any) => menuOk(d.theme.menu, m.key).includes(String(o.value))), d.theme.menu[m.key], (v) => setMenu(m.key, v), '메뉴 ' + m.label)}</div>
            ))}
          </div>
        </section>


        <section className="panel set-sec" id="d-theme-motion">
          <div className="panel-head"><span className="no">B4</span> 애니메이션 테마 <span className="lbl">MOTION · HOVER TO TRY</span></div>
          <div className="panel-body mo-grid">
            {ctx.motions.map((m: Any) => (
              <label key={m.key} className="mo-card" style={styleOf(m.style)}>
                <input type="radio" name="theme[motion]" value={m.key} checked={d.theme.motion === m.key} onChange={() => set(['theme', 'motion'], m.key)} />
                <span className="mo-top"><b>{m.name}</b><span className="mo-check"><i className="ph ph-check" /></span></span>
                <span className="sub small">{m.desc}</span>
                <span className="mo-demo"><span className="btn pt">버튼</span><span className="mo-dot" /></span>
              </label>
            ))}
          </div>
          <div className="panel-body set-rows">
            <div className="set-row"><div className="set-k"><b>애니메이션 시간</b><span className="sub small">모든 움직임의 기준 시간</span></div>
              <div className="set-v ani-v">
                {/* 저장은 그대로 ms, 보이는 것과 고치는 것은 초 단위 */}
                <input type="range" min={0} max={1000} step={10} value={d.ani} aria-label="애니메이션 시간 (초)" onChange={(e) => set(['ani'], e.target.value)} />
                <label className="dz-hex"><span className="sr">애니메이션 시간(초)</span><input type="number" min={0} max={(ctx.ani_max || 2000) / 1000} step={0.01} value={(+d.ani / 1000).toFixed(2)}
                  onChange={(e) => set(['ani'], String(Math.round(Math.max(0, +e.target.value || 0) * 1000)))} /></label>
                <span className="lbl">초</span>
              </div></div>
            {ctx.btn_rows.map((b: Any) => (
              <div key={b.key} className="set-row"><div className="set-k"><b>{b.label}</b><span className="sub small">{b.hint}</span></div>
                {b.key === 'button' ? (
                  <div className="set-v send-v">
                    {seg(`base[${b.key}]`, b.options, d.base[b.key], (v) => { set(['base', b.key], v); setSendPlay((n) => n + 1); }, b.label, 'bh-seg')}
                    <SendDemo style={d.base.button} play={sendPlay} />
                  </div>
                ) : seg(`base[${b.key}]`, b.options, d.base[b.key], (v) => set(['base', b.key], v), b.label, 'bh-seg')}</div>
            ))}
            <p className="sub small set-note"><i className="ph ph-info" /> 선택지에 마우스를 올리면 효과를 미리 볼 수 있습니다.</p>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-look">
          <div className="panel-head"><span className="no">B5</span> 화면 효과 <span className="lbl">LOOK · OVERLAY LAYER</span></div>
          <div className="panel-body mo-grid" ref={lookBox}>
            {ctx.looks.map((l: Any) => (
              <label key={l.key} className="mo-card lk-card">
                <input type="radio" name="theme[look]" value={l.key} checked={d.theme.look === l.key} onChange={() => set(['theme', 'look'], l.key)} />
                <span className="mo-top"><b>{l.name}</b><span className="mo-check"><i className="ph ph-check" /></span></span>
                {l.pack && <span className="pk-tag"><i aria-hidden="true">◆</i>{l.pack}</span>}<span className="sub small">{l.desc}</span>
                <span className={'lk-demo lk-live lk-' + l.cls} data-look={l.key} data-bg={l.look_bg} aria-hidden="true"><i className="lk-page"><b /><b /><b /><b /></i></span>
              </label>
            ))}
            {(() => {
              const l = ctx.looks.find((x: Any) => x.key === d.theme.look);
              return l && l.options?.length && ready ? <FxTune key={l.key} look={l} vals={(d.theme.fx_opts || {})[l.key] || {}} onSet={(k, v) => setFx(l.key, k, v)} style={pvStyle} /> : null;
            })()}
            <p className="sub small set-note"><i className="ph ph-info" /> 방문자가 '움직임 줄이기'를 켜 두면 멈춘 채로 보입니다.</p>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-panel">
          <div className="panel-head"><span className="no">B6</span> 창 · 패널 <span className="lbl">MODAL · FLOATING SURFACES</span></div>
          <div className="panel-body set-rows">
            <div className="set-row"><div className="set-k"><b>모달</b><span className="sub small">넓은 화면에서 창이 열리는 방식</span></div>
              {seg('theme[modal]', ctx.modal || [], d.theme.modal || 'center', (v) => set(['theme', 'modal'], v), '모달')}</div>
          </div>
          <div className="panel-body mo-grid">
            {ctx.panels.map((p: Any) => (
              <label key={p.key} className="mo-card pn-card">
                <input type="radio" name="theme[panel]" value={p.key} checked={d.theme.panel === p.key} onChange={() => set(['theme', 'panel'], p.key)} />
                <span className="mo-top"><b>{p.name}</b><span className="mo-check"><i className="ph ph-check" /></span></span>
                {p.pack && <span className="pk-tag"><i aria-hidden="true">◆</i>{p.pack}</span>}<span className="sub small">{p.desc}</span>
                <span className={'pn-demo pn-' + (p.cls || p.key)} aria-hidden="true"><i className="pn-win"><b /><b /><b /></i></span>
              </label>
            ))}
            
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-button">
          <div className="panel-head"><span className="no">B7</span> 버튼 모양 <span className="lbl">BUTTON SKIN</span></div>
          <div className="panel-body mo-grid">
            {(ctx.buttons || []).map((b: Any) => (
              <label key={b.key} className="mo-card bk-card">
                <input type="radio" name="theme[button]" value={b.key} checked={(d.theme.button || 'basic') === b.key} onChange={() => set(['theme', 'button'], b.key)} />
                <span className="mo-top"><b>{b.name}</b><span className="mo-check"><i className="ph ph-check" /></span></span>
                {b.pack && <span className="pk-tag"><i aria-hidden="true">◆</i>{b.pack}</span>}<span className="sub small">{b.desc}</span>
                <span className={'bk-demo bt-' + b.cls} aria-hidden="true"><span className="btn" tabIndex={-1}>버튼</span><span className="btn pt" tabIndex={-1}>확인</span></span>
              </label>
            ))}
            <p className="sub small set-note"><i className="ph ph-info" /> 아이콘 단추와 관리 화면의 단추에는 적용되지 않습니다.</p>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-cursor">
          <div className="panel-head"><span className="no">B8</span> 커서 <span className="lbl">MOUSE POINTER · PNG · GIF</span></div>
          <div className="panel-body">
            <p className="sub small set-note"><i className="ph ph-info" /> 그림이 없는 종류는 기본 그림을 씁니다. 오른쪽 큰 그림에서 누르는 끝(빨간 점)을 눌러 정합니다. 정하지 않으면 자동으로 잡습니다. PNG · GIF · WebP, 512KB · 256×256 이하</p>
            {CURSORS.map(([k, label, icon, hint]) => {
              const f = cur[k] || '';
              return (
                <div key={k} className="set-row"><div className="set-k"><b>{label}</b><span className="sub small">{hint}</span></div>
                  <div className="set-v bgimg">
                    {pickImg({ act: 'cursor_upload', urlAct: 'cursor_url', delAct: 'cursor_del', delMsg: '커서 그림(' + label + ')을 지우시겠습니까?', field: 'cursor_file', accept: 'image/png,image/gif,image/webp',
                      label: '커서 그림 (' + label + ')', value: f, dir: 'cursor', empty: icon, extra: { kind: k }, pvCls: 'cur-pv', pvStyle: { width: (+cur.size || 32) + 'px' } })}
                    {f && <CurHot src={imgSrc('cursor', f)} tip={k === 'img' || k === 'pointer'} label={label} value={(cur.hot || {})[k] || ''}
                      onChange={(v) => set(['theme', 'cursor', 'hot'], { ...(cur.hot || {}), [k]: v })} />}
                  </div></div>
              );
            })}
            <div className="set-row"><div className="set-k"><b>크기</b></div>{rng('커서 크기', ['theme', 'cursor', 'size'], cur.size, 12, 96, 2, 'px')}</div>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-logo">
          <div className="panel-head"><span className="no">B9</span> 로고 <span className="lbl">IMAGE · OR STYLED TEXT</span></div>
          <div className="panel-body">
            <div className="set-row"><div className="set-k"><b>로고 이미지</b><span className="sub small">비워 두면 글자 로고를 사용합니다.</span></div>
              <div className="set-v bgimg">
                {pickImg({ act: 'logo_upload', urlAct: 'logo_url', delAct: 'logo_del', delMsg: '로고 이미지를 지우시겠습니까?', field: 'logo_file', accept: 'image/png,image/jpeg,image/gif,image/webp',
                  label: '로고 이미지', value: lg.img || '', dir: 'logo', empty: 'image', pvCls: 'contain' })}
                <span className="sub small">PNG · JPG · GIF · WebP, 1MB 이하</span>
              </div></div>
            <div className="set-row"><div className="set-k"><b>이미지 높이</b></div>{rng('로고 이미지 높이', ['theme', 'logo', 'img_h'], lg.img_h, 16, 96, 1, 'px')}</div>
            <div className="set-row"><div className="set-k"><b>글자 로고</b><span className="sub small">비워 두면 사이트 이름을 씁니다.</span></div>
              <div className="set-v"><textarea rows={2} maxLength={60} placeholder={ctx.site_title} value={lg.text} onChange={(e) => set(['theme', 'logo', 'text'], e.target.value)} /></div></div>
            <div className="set-row"><div className="set-k"><b>글꼴</b></div>
              <div className="set-v"><select aria-label="로고 글꼴" value={lg.font} onChange={(e) => set(['theme', 'logo', 'font'], e.target.value)}>
                <FontOptions opts={ctx.logo.fonts} langOf={langOf} /></select></div></div>
            <div className="set-row"><div className="set-k"><b>크기</b></div>{rng('로고 글자 크기', ['theme', 'logo', 'size'], lg.size, 10, 56, 1, 'px')}</div>
            <div className="set-row"><div className="set-k"><b>회전</b></div>{rng('로고 회전', ['theme', 'logo', 'rot'], lg.rot, -20, 20, 1, '°')}</div>
            <div className="set-row"><div className="set-k"><b>자간</b></div>{rng('로고 자간', ['theme', 'logo', 'ls'], lg.ls, -0.1, 0.4, 0.01, 'em')}</div>
            <div className="set-row"><div className="set-k"><b>줄 간격</b></div>{rng('로고 줄 간격', ['theme', 'logo', 'lh'], lg.lh, 0.7, 1.6, 0.05, '×')}</div>
            <div className="set-row"><div className="set-k"><b>미리보기</b><span className="sub small">로딩 화면 미리보기</span></div>
              <div className="set-v"><div className="logo-pv" aria-label="로고 미리보기" style={{ ['--lp-bg' as string]: norm(d.colors.point) || undefined, ['--lp-fg' as string]: norm(d.colors.base) || undefined }}>
                <span className="logo-pv-mark">{logoImg ? <img src={logoImg} alt="" style={{ height: (+lg.img_h || 32) + 'px' }} /> : (
                  <span className="logo-t" style={{ fontSize: (+lg.size || 18) + 'px', letterSpacing: (+lg.ls || 0) + 'em', lineHeight: +lg.lh || 1, fontFamily: FAM[lg.font] ? `"${FAM[lg.font]}"` : undefined, transform: +lg.rot ? `rotate(${lg.rot}deg)` : undefined }}>
                    {(String(lg.text).trim() || ctx.site_title).split(/\n/).map((x: string) => x.trim()).filter(Boolean).map((x: string, i: number) => <span key={i}>{x}</span>)}
                  </span>)}</span>
                <span className="logo-pv-bar"><i /></span></div></div></div>
          </div>
        </section>

        <section className="panel set-sec" id="d-theme-music">
          <div className="panel-head"><span className="no">B10</span> 뮤직 플레이어 <span className="lbl">YOUTUBE PLAYLIST · ALWAYS ON</span></div>
          <div className="panel-body">
            <div className="set-row"><div className="set-k"><b>켜기</b><span className="sub small">재생 목록이나 환경음이 있어야 켜집니다.</span></div>
              <div className="set-v"><label className="check"><input type="checkbox" checked={d.theme.music.on === '1'} onChange={(e) => set(['theme', 'music', 'on'], e.target.checked ? '1' : '0')} /> 사이트에서 음악을 틉니다</label></div></div>
            <div className="set-row"><div className="set-k"><b>유튜브 주소</b><span className="sub small">재생 목록 또는 곡 하나의 주소</span></div>
              <div className="set-v"><input value={musicSrc} onChange={(e) => setMusicSrc(e.target.value)} placeholder="https://www.youtube.com/playlist?list=… 또는 https://youtu.be/…" className="mono" maxLength={300} /></div></div>
            <div className="set-row"><div className="set-k"><b>환경음</b><span className="sub small">방문자가 처음 들어왔을 때의 음량입니다. 들어온 뒤에는 방문자마다 자기 플레이어에서 따로 바꿀 수 있습니다.</span></div>
              <div className="set-v"><label className="check"><input type="checkbox" checked={d.theme.music.ambient === '1'} onChange={(e) => set(['theme', 'music', 'ambient'], e.target.checked ? '1' : '0')} /> 환경음 쓰기</label></div></div>
            {d.theme.music.ambient === '1' && (
              <div className="amb-grid" role="group" aria-label="환경음 음량">
                {(ctx.music.ambs || []).map((s: Any) => {
                  const v = +((d.theme.music.amb || {})[s.id] || 0);
                  return (
                    <label key={s.id} className={'amb-row' + (v > 0 ? ' on' : '')}>
                      <i className={'ph ph-' + s.icon} /><span>{s.name}</span>
                      <input type="range" min={0} max={100} step={5} value={v} aria-label={s.name + ' 음량'}
                        onChange={(e) => { const n = +e.target.value; set(['theme', 'music', 'amb', s.id], n); (window as Any).ORAmbient?.set?.(s.id, n, s); }} />
                      <output>{v}</output>
                    </label>
                  );
                })}
                <p className="sub small amb-note"><i className="ph ph-info" /> 막대를 움직이면 바로 미리 들립니다. (플레이어가 켜진 사이트에서) 저장해야 방문자의 처음 음량이 바뀝니다.</p>
              </div>
            )}
            <div className="set-row"><div className="set-k"><b>섞어 재생</b></div>
              <div className="set-v"><label className="check"><input type="checkbox" checked={d.theme.music.shuffle === '1'} onChange={(e) => set(['theme', 'music', 'shuffle'], e.target.checked ? '1' : '0')} /> 처음 들어올 때 순서를 섞습니다</label></div></div>
            <div className="set-row"><div className="set-k"><b>위치</b></div>
              {seg('theme[music][corner]', ctx.music.corners, d.theme.music.corner, (v) => set(['theme', 'music', 'corner'], v), '플레이어 위치')}</div>
            <div className="mo-grid mu-grid">
              {ctx.music.skins.map((m: Any) => (
                <label key={m.key} className="mo-card mu-card">
                  <input type="radio" name="theme[music][skin]" value={m.key} checked={d.theme.music.skin === m.key} onChange={() => set(['theme', 'music', 'skin'], m.key)} />
                  <span className="mo-top"><b>{m.name}</b><span className="mo-check"><i className="ph ph-check" /></span></span>
                  <span className="sub small">{m.desc}</span>
                  {/* 엔진에 들어 있는 플레이어 모양(서버 상수 MUSIC_FACES) */}
                  <span className="mu-demo" data-state="playing" aria-hidden="true" dangerouslySetInnerHTML={{ __html: m.face }} />
                </label>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 미리보기 */}
      <aside className="panel set-pv" aria-label="미리보기">
        <div className="panel-head"><span className="no">PV</span> 미리보기 <span className="lbl">LIVE</span>
          <button type="button" className="ghost sq set-pv-x" title="미리보기 닫기" onClick={() => setPvOpen(false)}><i className="ph ph-x" /><span className="sr">닫기</span></button></div>
        <div className={'dz-pv pn-' + ((ctx.panels.find((p: Any) => p.key === d.theme.panel) || {}).cls || 'glass') + ' bt-' + ((ctx.buttons || []).find((b: Any) => b.key === d.theme.button) || { cls: 'basic' }).cls} style={pvStyle} data-pos={d.theme.menu.pos} data-mode={d.theme.menu.mode} data-style={d.theme.menu.style}>
          <div className="pv-shell">
            <div className="pv-menu"><b className="pv-logo">{ctx.site_title}</b>
              <nav ref={nav} key={d.theme.menu.style + d.theme.menu.pos + d.theme.menu.mode} className={'nav nav-' + String(d.theme.menu.style).replace('.', '-')} data-nav={d.theme.menu.style}>
                <span className="nav-ind" />
                {[['house', 'HOME'], ['note', 'BOARD'], ['chat-circle', 'CHAT'], ['bag', 'SHOP']].map(([ic, t], i) => (
                  <a key={t} className={'nav-i' + (i === 0 ? ' on' : '')} href="#" title={t} onClick={(e) => e.preventDefault()}><i className={icoCls + ' ph-' + ic} /><span className="t">{t}</span></a>))}
              </nav></div>
            <div className="pv-main" style={pvMain}>
              <div className="pv-hero">
                <span className="lbl">01 / SAMPLE · <b>PREVIEW</b></span>
                <span className="display pv-title">INTER—<br />STELLAR</span>
                <h3>제목 Heading 見出し</h3>
                <p>본문입니다. The quick brown fox. 日本語のテキスト。漢字 1234</p>
                <p className="sub small"><time>2026-10-10</time> · 서브 텍스트 · 조회 128</p>
              </div>
              <div className="panel glass pv-card">
                <div className="panel-head"><span className="no">!</span> MASTER CAUTION <span className="lbl">OP.LAYER</span></div>
                <div className="panel-body stack tight">
                  <span className="cluster"><span className="tag pt">POINT</span><span className="tag pv-sub">SUB</span><span className="tag">TAG</span></span>
                  <input placeholder="입력칸 Input" />
                  <span className="cluster"><span className="send-demo" dangerouslySetInnerHTML={pvSend} /><button type="button"><i className={icoCls + ' ph-x'} />취소</button></span>
                </div>
              </div>
              <div className="stripe" /><div className="barcode" />
            </div>
          </div>
        </div>
      </aside>

      {/* 따라오는 바: 프리셋 저장 · 미리보기 · 리셋 · 저장 */}
      <div className="set-bar">
        <label className="set-bar-name"><span className="sr">프리셋 이름</span><i className="ph ph-bookmark-simple" /><input name="preset_name" maxLength={30} placeholder="프리셋 이름"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.closest('.set-bar')?.querySelector('.bar-preset') as HTMLButtonElement)?.click(); } }} /></label>
        <Btn act="preset_save" cls="bar-preset" title="지금 설정을 이 이름으로 저장 (같은 이름이면 덮어씀)" keep extra={() => ({ preset_name: (form.current?.elements.namedItem('preset_name') as HTMLInputElement).value })}><i className="ph ph-plus" />프리셋 저장</Btn>
        <div className="set-load" ref={loadBox}>
          <button type="button" className={loadOpen ? 'on' : ''} aria-expanded={loadOpen} title="저장한 프리셋 · 테마 불러오기" onClick={() => setLoadOpen((x) => !x)}><i className="ph ph-folder-open" />불러오기</button>
          {loadOpen && (
            <div className="set-load-pop" role="menu">
              {[['내 프리셋', true], ['테마', false]].map(([label, mine]) => {
                const items = lists.themes.map((t: Any, i: number) => [t, i]).filter(([t]: Any) => !!t.mine === mine);
                return (
                  <div key={String(label)} className="set-load-grp">
                    <span className="lbl">{String(label)} · {items.length}</span>
                    {items.length ? items.map(([t, i]: Any) => (
                      <button key={i} type="button" role="menuitem" className={'ghost' + (themeOn === i ? ' on' : '')} onClick={() => loadTheme(i)}>
                        <span className="dz-strip">{t.swatches.map((c: string, j: number) => <i key={j} style={{ ['--c' as string]: c }} />)}</span>
                        <span className="set-load-n">{t.name}</span>
                      </button>
                    )) : <span className="sub small">저장한 프리셋이 없습니다.</span>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <span className="grow" />
        <button type="button" className="ghost set-pv-btn" title="미리보기" onClick={() => setPvOpen((x) => !x)}><i className="ph ph-eye" /><span className="sr">미리보기</span></button>
        <button type="button" className="ghost" title="마지막으로 저장한 상태로 되돌리기" onClick={() => { setD(clone(ctx.current)); setMusicSrc(ctx.music.list_url); setThemeOn(-1); toast('마지막으로 저장한 상태로 되돌렸습니다.'); }}><i className="ph ph-arrow-counter-clockwise" />리셋</button>
        <button type="submit" className="pt" disabled={!!busy}>{busy === 'save' ? <i className="ph ph-circle-notch adm-spin" /> : <i className="ph ph-floppy-disk" />}저장</button>
      </div>

      {cp && <ColorPicker k={cp.k} name={ctx.colors.find((c: Any) => c.key === cp.k)?.label || cp.k} anchor={cp.el} value={norm(d.colors[cp.k]) || '#000000FF'}
        all={Object.fromEntries(KEYS.map((k) => [k, norm(d.colors[k]) || '#00000000']))} onChange={(v) => set(['colors', cp.k], v)} onClose={() => setCp(null)} />}
    </form>
  );
}

/** 폰트 고르기 목록: 비움 → 글자별 묶음(이 칸의 언어 묶음이 먼저).
 *  한국어 = 한글이 있는 폰트 · 일본어 = 가나가 있는 폰트 · 영문 전용 · 한국어·일본어 = 둘 다 (영문은 대부분 같이 들어 있음) */
const LANG_GROUP: Record<string, string> = { ko: '한국어', ja: '일본어', en: '영문 전용', multi: '한국어 · 일본어' };
/** 고른 화면 효과의 조절 항목 (효과 팩 pack.json options) + 큰 미리보기: 값을 바꾸면 미리보기에 바로 (효과가 set 을 돌려줄 때) */
function FxTune({ look, vals, onSet, style }: { look: Any; vals: Any; onSet: (k: string, v: string | number) => void; style?: React.CSSProperties }) {
  const box = useRef<HTMLSpanElement>(null), h = useRef<Any>(null);
  const cur: Any = {};
  look.options.forEach((o: Any) => { cur[o.key] = vals[o.key] ?? o.default; });
  const json = JSON.stringify(cur);
  useEffect(() => {
    const el = box.current; if (!el) return;
    h.current = (window as Any).ORFx?.preview(el, look.key, { bg: look.look_bg || '', o: JSON.parse(json) });
    return () => { h.current = null; el.querySelectorAll('canvas').forEach((c) => c.remove()); };
  }, [look.key]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { h.current?.set?.(JSON.parse(json)); }, [json]);
  return (
    <div className="fx-tune">
      <div className="fx-tune-head"><span className="lbl">TUNE / {look.name}</span>
        <button type="button" className="ghost" onClick={() => look.options.forEach((o: Any) => onSet(o.key, o.default))}><i className="ph ph-arrow-counter-clockwise" />기본값</button></div>
      <span className={'lk-demo lk-live fx-tune-pv lk-' + look.cls} aria-hidden="true" ref={box} style={style} />
      <div className="fx-tune-list">
        {look.options.map((o: Any) => (
          <label key={o.key} className="field fx-opt" title={o.hint || undefined}>
            <span>{o.label}{o.type === 'range' && <output>{cur[o.key]}{o.unit}</output>}</span>
            {o.type === 'select'
              ? <select value={String(cur[o.key])} onChange={(e) => onSet(o.key, e.target.value)}>{Object.entries(o.options).map(([v, n]) => <option key={v} value={v}>{String(n)}</option>)}</select>
              : <input type="range" min={o.min} max={o.max} step={o.step} value={Number(cur[o.key])} onChange={(e) => onSet(o.key, Number(e.target.value))} />}
          </label>
        ))}
      </div>
    </div>
  );
}

export function FontOptions({ opts, lang, langOf }: { opts: Any[]; lang?: string; langOf: Record<string, string[]> }) {
  const plain = opts.filter((o) => !o.value || o.value === '__keep');
  const order = [lang || 'ko', ...['ko', 'ja', 'en'].filter((l) => l !== lang), 'multi'];
  const groupOf = (id: string) => {
    const L = langOf[id] || [], ko = L.includes('ko'), ja = L.includes('ja');
    return ko && ja ? 'multi' : ko ? 'ko' : ja ? 'ja' : 'en';
  };
  return (
    <>
      {plain.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      {order.map((g) => {
        const list = opts.filter((o) => o.value && o.value !== '__keep' && groupOf(o.value) === g);
        return list.length ? <optgroup key={g} label={LANG_GROUP[g]}>{list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : null;
      })}
    </>
  );
}

/** 전송 버튼 시험: 고른 모양(--btn-style)으로 눌렀을 때 움직임. 단추 안은 ui.js 가 다시 짜므로 React 가 건드리지 않는 HTML 로 */
function SendDemo({ style, play }: { style: string; play: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const html = useMemo(() => ({ __html: '<button type="button" class="btn-send pt" data-demo title="눌러서 전송 움직임 보기"><i class="ph ph-paper-plane-tilt"></i>전송</button>' }), []);
  useEffect(() => {
    if (!play) return;
    // 고른 모양이 CSS 에 적용된 뒤. 앞 시연이 아직 돌고 있으면 끝날 때까지 기다렸다가 (최대 4초)
    let n = 0, t = 0;
    const go = () => {
      const b = box.current?.querySelector<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.state && n++ < 40) { t = window.setTimeout(go, 100); return; }
      b.click();
    };
    t = window.setTimeout(go, 60);
    return () => window.clearTimeout(t);
  }, [play]);
  return <span ref={box} className="send-demo" style={{ ['--btn-style' as string]: style }} dangerouslySetInnerHTML={html} />;
}

/** 색 고르기: 채도·명도 판 · 색상 띠 · 투명도 띠 · 헥스 · 화면에서 따오기 · 다른 토큰 */
function ColorPicker({ k, name, anchor, value, all, onChange, onClose }: { k: string; name: string; anchor: HTMLElement; value: string; all: Record<string, string>; onChange(v: string): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [hsv, setHsv] = useState(() => { const c = toRgba(value), h = rgbToHsv(c[0], c[1], c[2]); return { h: h[0], s: h[1], v: h[2], a: c[3] }; });
  const [hexIn, setHexIn] = useState(value);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const st = useRef(hsv); st.current = hsv;
  const close = useRef(onClose); close.current = onClose;
  // 바깥에서 값이 바뀌면(헥스 칸·토큰 고르기) 따라감 — 무채색이면 색상 위치 유지
  useEffect(() => {
    const c = toRgba(value), h = rgbToHsv(c[0], c[1], c[2]);
    setHsv((o) => ({ h: h[1] > 0 && h[2] > 0 ? h[0] : o.h, s: h[1], v: h[2], a: c[3] }));
    if (document.activeElement !== box.current?.querySelector('.cp-hex')) setHexIn(value);
  }, [value]);
  useEffect(() => {
    const place = () => {
      if (window.innerWidth <= 720) { setPos({ position: 'fixed', left: 8, right: 8, bottom: 8, top: 'auto', width: 'auto' }); return; }
      const r = anchor.getBoundingClientRect(), bh = box.current?.offsetHeight || 320, bw = box.current?.offsetWidth || 236;
      const left = clamp(r.left, 8, window.innerWidth - bw - 8);
      const top = r.bottom + bh + 12 > window.innerHeight ? r.top - bh - 6 : r.bottom + 6;
      setPos({ position: 'fixed', left, top });
    };
    place();
    const down = (e: PointerEvent) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest('.dz-sw')) close.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key); window.addEventListener('resize', place);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', place); };
  }, [anchor]);
  const commit = (n: typeof hsv) => { setHsv(n); const rgb = hsvToRgb(n.h, n.s, n.v); onChange(toHex(rgb[0], rgb[1], rgb[2], n.a)); };
  const drag = (fn: (x: number, y: number) => Partial<typeof hsv>) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const t = e.currentTarget;
    try { t.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    const move = (ev: PointerEvent | React.PointerEvent) => { const r = t.getBoundingClientRect(); commit({ ...st.current, ...fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)) }); };
    move(e);
    t.onpointermove = move; t.onpointerup = t.onpointercancel = () => { t.onpointermove = null; };
  };
  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v), hex = toHex(rgb[0], rgb[1], rgb[2], hsv.a);
  const ED = (window as Any).EyeDropper;
  return (
    <div ref={box} className="cp" role="dialog" aria-label={name + ' 색 고르기'} style={{ ...pos, ['--h' as string]: Math.round(hsv.h) }}>
      <div className="cp-head"><span className="lbl cp-var">--{k}</span><b className="cp-name">{name}</b>
        <button type="button" className="ghost sq" title="닫기" onClick={onClose}><i className="ph ph-x" /></button></div>
      <div className="cp-sv" onPointerDown={drag((x, y) => ({ s: x, v: 1 - y }))}><span className="cp-dot" style={{ left: hsv.s * 100 + '%', top: (1 - hsv.v) * 100 + '%' }} /></div>
      <div className="cp-slider cp-hue" onPointerDown={drag((x) => ({ h: x * 359.9 }))}><span className="cp-knob" style={{ left: hsv.h / 360 * 100 + '%' }} /></div>
      <div className="cp-alpha-row lbl"><span>ALPHA</span><span className="cp-a-val">{Math.round(hsv.a / 2.55)}% · {hex.slice(7)}</span></div>
      <div className="cp-slider cp-alpha" style={{ ['--solid' as string]: hex.slice(0, 7) }} onPointerDown={drag((x) => ({ a: Math.round(x * 255) }))}><span className="cp-knob" style={{ left: hsv.a / 255 * 100 + '%' }} /></div>
      <div className="cp-row"><span className="cp-prev" style={{ ['--c' as string]: hex }} />
        <input className="cp-hex" maxLength={9} spellCheck={false} aria-label="헥스 코드" value={hexIn}
          onChange={(e) => { setHexIn(e.target.value); const v = norm(e.target.value); if (v) onChange(v); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onClose(); } }} />
        {ED && <button type="button" className="sq ghost cp-drop" title="화면에서 색 따오기" onClick={() => {
          new ED().open().then((r: Any) => { const c = toRgba(norm(r.sRGBHex)!); onChange(toHex(c[0], c[1], c[2], hsv.a)); }).catch(() => {});
        }}><i className="ph ph-eyedropper" /></button>}
      </div>
      <div className="lbl">다른 토큰에서 가져오기</div>
      <div className="cp-quick">{KEYS.map((t) => <button key={t} type="button" title={'--' + t + ' ' + all[t]} style={{ ['--c' as string]: all[t] }} onClick={() => onChange(all[t])} />)}</div>
    </div>
  );
}
