import { useState } from 'react';
import type { Any } from '../boards/common';
import type { TabProps } from './tabs';

/* 관리 > 메인 화면 (홈 앱): 메인 종류 · 가구 그림 올리기·고치기. 원룸·그리드 배치는 홈 화면의 편집기로 ('홈에서 편집') */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** 올린 그림을 보고 칸 수·보정을 짐작 (불투명 픽셀로만 — 반투명 그림자가 칸 수를 키우지 않게).
 *  보정: 그림의 아래 꼭짓점이 가구 칸의 맨 앞 모서리에 오도록 */
function analyse(file: File, mask: boolean, roomBase: number): Promise<{ w?: number; d?: number; ox?: number; oy?: number }> {
  return new Promise((ok) => {
    const im = new Image(), url = URL.createObjectURL(file);
    im.onload = () => {
      const w = mask ? Math.floor(im.width / 2) : im.width, hh = im.height;
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, w, hh).data;
      let mx = w, Mx = -1, My = -1, A = 9;
      [200, 9].some((a) => {   // 불투명한 곳이 없으면 반투명까지
        A = a;
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= a) { if (x < mx) mx = x; if (x > Mx) Mx = x; if (y > My) My = y; }
        return Mx >= 0;
      });
      URL.revokeObjectURL(url);
      if (Mx < 0) { ok({ w: 1, d: 1, ox: 0, oy: 0 }); return; }
      const xs: number[] = [];
      for (let y = Math.max(0, My - 1); y <= My; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= A) xs.push(x);
      const ax = Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), base = roomBase === 64 ? 64 : 32, half = base / 2, k = base === 64 ? 2 : 1;
      ok({ w: clamp(Math.round((ax - mx) / half), 1, 4), d: clamp(Math.round((Mx - ax) / half), 1, 4), ox: clamp(Math.round((w / 2 - ax) / k), -64, 64), oy: clamp(Math.round((hh - (My + 1)) / k), -64, 64) });
    };
    im.onerror = () => { URL.revokeObjectURL(url); ok({}); };
    im.src = url;
  });
}

export function MainTab({ d, post, toast, nav }: TabProps & { nav: TabProps['nav'] & { editHome?(type: string): void } }) {
  const [busy, setBusy] = useState('');
  const [hint, setHint] = useState<{ json: string; note: string }>({ json: '', note: '' });
  const [mask, setMask] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const cur = (k: string) => (d.main.find((m: Any) => m.key === k)?.options || []).find((o: Any) => o.checked)?.value;
  const [type, setType] = useState<string>(cur('type') || 'oneroom');
  const [roomMenu, setRoomMenu] = useState<string>(cur('room_menu') ?? '1');

  const send = async (act: string, fd: FormData, confirmMsg?: string) => {
    if (busy) return null;
    fd.set('do', act);
    setBusy(act);
    const r = await post(fd, confirmMsg);
    setBusy('');
    if (r) toast(r.msg || '저장했습니다.', true);
    return r;
  };
  const reHint = async (fs: File[], m: boolean) => {
    if (!fs.length) { setHint({ json: '', note: '' }); return; }
    const hs = await Promise.all(fs.map((f) => analyse(f, m, d.room_base)));
    setHint({ json: JSON.stringify(hs), note: `원본 칸 ${d.room_base} 기준 자동 계산: ` + fs.map((f, i) => f.name.replace(/\.[a-z0-9]+$/i, '') + ' ' + (hs[i].w || 1) + '×' + (hs[i].d || 1)).join(' · ') });
  };
  const Spin = ({ act, icon }: { act: string; icon: string }) => <i className={busy === act ? 'ph ph-circle-notch adm-spin' : 'ph ph-' + icon} />;

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><span className="no">A</span> 메인 종류 <span className="lbl">HOME TYPE</span></div>
        <form className="panel-body set-rows" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(); fd.set('theme[main][type]', type); fd.set('theme[main][room_menu]', roomMenu); void send('main_type', fd); }}>
          {d.main.map((m: Any) => (
            <div key={m.key} className="set-row"><div className="set-k"><b>{m.label}</b></div>
              <div className="set-v seg" role="radiogroup" aria-label={m.label}>
                {m.options.map((o: Any) => {
                  const v = m.key === 'type' ? type : roomMenu, setV = m.key === 'type' ? setType : setRoomMenu;
                  return <label key={o.value}><input type="radio" name={'main-' + m.key} value={o.value} checked={String(v) === String(o.value)} onChange={() => setV(String(o.value))} /><span>{o.label}</span></label>;
                })}
              </div></div>
          ))}
          <div className="split adm-actions">
            <p className="sub small set-note"><i className="ph ph-info" /> 원룸·그리드는 둘 다 저장되어 있어 언제든 바꿀 수 있습니다. 디자인 &gt; 테마 &gt; 메인 화면과 같은 설정입니다.</p>
            <span className="grow" />
            <button type="submit" className="pt" disabled={!!busy}><Spin act="main_type" icon="floppy-disk" />저장</button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><span className="no">B</span> 배치 편집 <span className="lbl">ON THE HOME SCREEN</span></div>
        <div className="panel-body stack">
          <p className="sub small set-note"><i className="ph ph-info" /> 원룸(가구·바닥·벽·층·방 설정)과 그리드(블록 옮기기·크기·내용·판 설정)는 홈 화면에서 바로 편집합니다. 되돌리기·다시 하기와 Ctrl+S 저장을 쓸 수 있습니다.</p>
          <div className="cluster">
            <button type="button" className="pt" onClick={() => nav.editHome?.(type)}><i className="ph ph-pencil-simple" />홈에서 {type === 'grid' ? '그리드' : '원룸'} 편집</button>
            {cur('type') !== type && <span className="sub small">메인 종류를 바꿨으면 먼저 저장하세요.</span>}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><span className="no">C</span> 가구 그림 올리기 <span className="lbl">CUSTOM SPRITE · PNG/GIF/WEBP</span></div>
        <div className="panel-body stack">
          <p className="sub small set-note"><i className="ph ph-info" /> 투명 배경의 도트 그림을 여러 장 한 번에 올릴 수 있습니다. 이름은 파일 이름, 칸 수와 보정은 지금 원본 칸 크기를 보고 자동으로 계산하며, 올린 뒤 아래 목록에서 고칠 수 있습니다. 그림의 <b>아래 가운데</b>가 가구 칸의 맨 앞 모서리에 맞춰집니다. <b>그대로 쓰기</b>는 그림 색 그대로, <b>색 입히기</b>는 왼쪽 절반(선·명암) + 오른쪽 절반(색 영역) 두 칸 그림이며 방에서 색을 바꿀 수 있습니다. 512KB 이하.</p>
          {d.room_assets.length > 0 && (
            <div className="as-grid">
              {d.room_assets.map((a: Any) => (
                <details key={a.key} className="as-card">
                  <summary><img src={a.src} alt="" loading="lazy" /><b>{a.name}</b><span className="lbl">{a.w}×{a.d}{a.wall && ' · 벽'}{a.mask && ' · 색'}</span></summary>
                  <form className="as-edit" onSubmit={(e) => {
                    e.preventDefault();
                    const b = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null, del = b?.dataset.do === 'del';
                    void send(del ? a.del : a.edit, new FormData(e.currentTarget), del ? '이 그림을 지울까요? 방에 놓인 것도 사라집니다.' : undefined);
                  }}>
                    <label className="field"><span>이름</span><input name={`ae[${a.key}][name]`} defaultValue={a.name} maxLength={30} /></label>
                    <label className="field"><span>기본 색</span><input name={`ae[${a.key}][tint]`} defaultValue={a.tint} placeholder="#E0866A" maxLength={9} /></label>
                    <label className="field"><span>가로 칸</span><input type="number" name={`ae[${a.key}][w]`} min={1} max={4} defaultValue={a.w} /></label>
                    <label className="field"><span>세로 칸</span><input type="number" name={`ae[${a.key}][d]`} min={1} max={4} defaultValue={a.d} /></label>
                    <label className="field"><span>X 보정</span><input type="number" name={`ae[${a.key}][ox]`} min={-64} max={64} defaultValue={a.ox} /></label>
                    <label className="field"><span>Y 보정</span><input type="number" name={`ae[${a.key}][oy]`} min={-64} max={64} defaultValue={a.oy} /></label>
                    <label className="check"><input type="checkbox" name={`ae[${a.key}][wall]`} defaultChecked={a.wall} /> 벽에 거는 것</label>
                    <div className="split">
                      <button type="submit" data-do="del" className="danger sq" title="지우기" disabled={!!busy}><i className="ph ph-trash" /><span className="sr">지우기</span></button>
                      <span className="grow" />
                      <button type="submit" disabled={!!busy}><Spin act={a.edit} icon="check" />저장</button>
                    </div>
                  </form>
                </details>
              ))}
            </div>
          )}
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            if (!files.length) { toast('그림 파일을 골라 주세요.', false); return; }
            const fd = new FormData(e.currentTarget);
            fd.delete('asset[]'); files.forEach((f) => fd.append('asset[]', f));
            fd.set('asset_hint', hint.json);
            void send('asset_upload', fd).then((r) => { if (r) { setFiles([]); setHint({ json: '', note: '' }); (e.target as HTMLFormElement).reset(); } });
          }}>
            <div className="fields" style={{ ['--col' as string]: '120px' }}>
              <div className="field as-kind"><span>종류</span><div className="seg" role="radiogroup" aria-label="그림 종류">
                <label><input type="radio" name="asset_kind" value="plain" checked={!mask} onChange={() => { setMask(false); void reHint(files, false); }} /><span>그대로 쓰기</span></label>
                <label><input type="radio" name="asset_kind" value="mask" checked={mask} onChange={() => { setMask(true); void reHint(files, true); }} /><span>색 입히기 (2칸 그림)</span></label></div></div>
              <label className="field as-file"><span>그림 파일 (여러 장)</span><input type="file" name="asset[]" accept="image/png,image/gif,image/webp" multiple
                onChange={(e) => { const fs = [...(e.target.files || [])]; setFiles(fs); void reHint(fs, mask); }} /></label>
              <label className="field"><span>기본 색 (색 입히기)</span><input name="asset_tint" placeholder="#E0866A" maxLength={9} /></label>
              <div className="field"><span>종류</span><label className="check"><input type="checkbox" name="asset_wall" /> 벽에 거는 것</label></div>
            </div>
            {hint.note && <p className="sub small as-auto">{hint.note}</p>}
            <div className="split"><span className="grow" /><button type="submit" disabled={!!busy}><Spin act="asset_upload" icon="upload-simple" />올리기</button></div>
          </form>
        </div>
      </section>
    </div>
  );
}
