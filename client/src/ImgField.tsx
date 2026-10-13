import { useEffect, useState } from 'react';

/*
 * 그림 하나 고르기 (단일 업로드 공용): [그림 칸 — 누르면 파일 고르기, 고르면 바로 올림] [바깥 주소 칸] [지우기]
 * - 바깥 주소 칸: 이미 올린 파일이 있으면 서버에 저장된 파일 이름, 바깥 주소면 그 주소가 보임. 주소를 넣고 Enter(또는 칸을 벗어나면) 그 주소로 정함
 * - onUrl 이 없으면 주소 칸은 읽기만 (파일 이름 보기)
 * - keepFile: 폼과 함께 보내는 경우(앱 아이콘) — 고른 파일을 칸에 남겨 둠 (name = fileName)
 */
const isUrl = (v: string) => /^https:\/\//.test(v);
const toast = (m: string, ok: boolean) => (window as unknown as { UI?: { toast?: (m: string, ok: boolean) => void } }).UI?.toast?.(m, ok);

export function ImgField(p: {
  value: string; src: string; label: string; accept?: string; busy?: boolean; disabled?: boolean; empty?: string;
  cover?: boolean; pvCls?: string; pvStyle?: React.CSSProperties; fileName?: string; keepFile?: boolean;
  onFile(f: File): void; onUrl?(u: string): void; onDel?(): void;
}) {
  const show = p.value ? (isUrl(p.value) ? p.value : p.value.split('/').pop() || p.value) : '';
  const [t, setT] = useState(show);
  useEffect(() => setT(show), [show]);
  const commit = () => {
    const v = t.trim();
    if (v === show) return;
    if (!v || !p.onUrl) { setT(show); return; }
    if (!isUrl(v)) { toast('https:// 로 시작하는 그림 주소를 입력해 주십시오.', false); setT(show); return; }
    p.onUrl(v);
  };
  return (
    <span className="imgf">
      <label className={'imgf-pv' + (p.src ? '' : ' empty') + (p.pvCls ? ' ' + p.pvCls : '')} tabIndex={0} role="button"
        aria-label={p.label + ' 고르기 (고르면 바로 올라갑니다)'} title="눌러서 그림 고르기 — 고르면 바로 올라갑니다"
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.click(); } }}>
        {p.busy ? <i className="ph ph-circle-notch adm-spin" /> : (
          <>
            {p.src ? (p.cover ? <span className="imgf-img" style={{ backgroundImage: `url("${p.src}")` }} /> : <img src={p.src} alt="" style={p.pvStyle} />)
              : <i className={'ph ph-' + (p.empty || 'image')} />}
            <span className="pick-ov" aria-hidden="true"><i className="ph ph-upload-simple" /></span>
          </>
        )}
        <input type="file" hidden name={p.fileName} accept={p.accept || 'image/png,image/jpeg,image/gif,image/webp'} disabled={p.disabled}
          onChange={(e) => { const f = e.target.files?.[0]; if (!p.keepFile) e.target.value = ''; if (f) p.onFile(f); }} />
      </label>
      <input type="text" className="imgf-in" value={t} readOnly={!p.onUrl} disabled={p.disabled} spellCheck={false}
        placeholder={p.onUrl ? '바깥 그림 주소 (https://…)' : '올린 파일 없음'} aria-label={p.label + (p.onUrl ? ' — 바깥 그림 주소 또는 올린 파일 이름' : ' — 올린 파일 이름')}
        title={show || undefined} onChange={(e) => setT(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') setT(show); }} />
      {p.onDel && (p.value || p.src) ? (
        <button type="button" className="ghost sq danger imgf-x" title={p.label + ' 지우기'} disabled={p.disabled} onClick={p.onDel}>
          <i className="ph ph-trash" /><span className="sr">{p.label} 지우기</span>
        </button>
      ) : null}
    </span>
  );
}
