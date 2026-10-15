/** 창 안의 오류 화면: 사이트 404 · 500 화면(skins/default/error.html)과 같은 모양 (assets/ui.css .err-box) */
const TITLES: Record<number, [string, string]> = {
  400: ['잘못된 요청입니다', 'BAD REQUEST'], 403: ['볼 수 없는 페이지입니다', 'FORBIDDEN'], 404: ['페이지를 찾을 수 없습니다', 'NOT FOUND'],
  405: ['잘못된 요청입니다', 'BAD REQUEST'], 429: ['잠시 뒤에 다시 시도해 주십시오', 'TOO MANY REQUESTS'], 500: ['서버에 문제가 생겼습니다', 'SERVER ERROR'],
};

export type ErrInfo = { msg: string; code: number };
/** api() 오류 → 화면에 보일 값 (서버가 data.code 로 알려 줌, 없으면 500) */
export function errOf(e: unknown): ErrInfo {
  const x = e as { message?: string; data?: { code?: number } };
  return { msg: String(x?.message || e), code: Number(x?.data?.code) || 500 };
}

export function ErrCard({ err, onClose }: { err: ErrInfo; onClose?: () => void }) {
  const [title, label] = TITLES[err.code] || TITLES[err.code >= 500 ? 500 : 400];
  const msg = err.msg.replace(/[.\s]+$/, '') === title ? '' : err.msg;
  return (
    <div className="err">
      <section className="err-box">
        <span className="lbl err-lbl">ERR · {err.code} / {label}</span>
        <b className="err-code" aria-hidden="true">{err.code}</b>
        <h1 className="err-t">{title}</h1>
        {msg && <p className="sub">{msg}</p>}
        <div className="ticks" aria-hidden="true" />
        {onClose && <p className="err-acts"><button type="button" className="pt" onClick={onClose}><i className="ph ph-x" />닫기</button></p>}
        <div className="barcode" aria-hidden="true" />
      </section>
    </div>
  );
}
