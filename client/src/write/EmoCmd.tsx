import { useEffect, useState } from 'react';
import type { Api } from '../api';
import { loadEmo, emoCmds, type EmoCmd, type EmoPack } from './Emoji';

/*
 * 이모티콘 명령어 (/아니 …) — 글쓰기 에디터 · 덧글 칸 공용
 * - 치는 동안 커서 앞이 /글자 면 맞는 명령어를 칸 아래에 띄움 (↑↓ 고르기 · Enter/Tab 넣기 · Esc 닫기)
 * - '/명령어 + 띄어쓰기' 가 정확히 맞으면 바로 바뀜
 * - 넣는 것: 그림 이모티콘 = [emo:id] 표기, 글자 이모티콘 = 그 글자
 */
type Pop = { el: HTMLTextAreaElement; start: number; end: number; list: EmoCmd[]; i: number; x: number; y: number };

export function useEmoCmd(api: Api) {
  const [cmds, setCmds] = useState<EmoCmd[]>([]);
  const [pop, setPop] = useState<Pop | null>(null);
  useEffect(() => { loadEmo(api).then((x) => setCmds(emoCmds(x.packs))).catch(() => { /* 이모티콘 없음 */ }); }, [api]);

  /** 글자를 칠 때마다 (input 이벤트) */
  const check = (el: HTMLTextAreaElement) => {
    if (!cmds.length) return;
    const pos = el.selectionStart, before = el.value.slice(0, pos);
    const done = before.match(/(^|\s)(\/[^\s/]{1,20})(\s)$/);
    if (done) {
      const hit = cmds.find((c) => c.c === done[2]);
      if (hit) {
        const a = pos - done[2].length - 1;
        el.setRangeText(hit.insert, a, pos - 1, 'end');
        el.setSelectionRange(a + hit.insert.length + 1, a + hit.insert.length + 1);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        setPop(null);
        return;
      }
    }
    const m = before.match(/(^|\s)(\/[^\s/]{0,20})$/);
    const list = m ? cmds.filter((c) => c.c.startsWith(m[2])).slice(0, 8) : [];
    if (!m || !list.length) { setPop(null); return; }
    const r = el.getBoundingClientRect();
    setPop({ el, start: pos - m[2].length, end: pos, list, i: 0, x: Math.max(8, Math.min(innerWidth - 288, r.left)), y: Math.min(innerHeight - 40, r.bottom + 4) });
  };
  const pick = (c: EmoCmd) => {
    if (!pop) return;
    pop.el.focus();
    pop.el.setRangeText(c.insert, pop.start, pop.end, 'end');
    pop.el.dispatchEvent(new Event('input', { bubbles: true }));
    setPop(null);
  };
  /** 키 누름: 고르기 창이 떠 있으면 그 키를 씀 → true */
  const keyDown = (e: React.KeyboardEvent) => {
    if (!pop) return false;
    const n = pop.list.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPop({ ...pop, i: (pop.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n }); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(pop.list[pop.i]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPop(null); return true; }
    return false;
  };
  const view = pop && (
    <div className="ed-cmd" role="listbox" aria-label="이모티콘 명령어" style={{ left: pop.x, top: pop.y }} onMouseDown={(e) => e.preventDefault()}>
      {pop.list.map((c, i) => (
        <button key={c.c} type="button" role="option" aria-selected={i === pop.i} className={i === pop.i ? 'on' : ''} onClick={() => pick(c)}>
          {c.src ? <img src={c.src} alt="" /> : null}<b>{c.c}</b>{c.t && <span>{c.t}</span>}
        </button>
      ))}
    </div>
  );
  return { check, keyDown, view, close: () => setPop(null), setPacks: (p: EmoPack[]) => setCmds(emoCmds(p)) };
}
