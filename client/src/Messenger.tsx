import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Api } from './api';
import './messenger.css';

/*
 * 메신저 (core/messenger.php): 1:1 · 단체방 · 사이트 공개 채팅방
 * - 단추: 왼쪽 아래 조작 줄(.room-zoom)의 내 정보 옆 (줄이 없으면 오른쪽 아래에 떠 있음) + 안 읽은 대화 수
 * - 실시간: 외부 서버(Supabase Realtime)의 공개 채널에서 '새 메시지 있음'(방 번호만)을 받으면 이 서버에 새로 물어봄
 *   연결이 끊기면 다시 잇고, 그동안은 주기적으로 물어봄
 */

interface Room { id: number; kind: 'dm' | 'group' | 'public'; name: string; avatar: string | null; last: string; at: string; unread: boolean }
interface Person { id: number; nick: string; avatar: string | null }
interface Msg { id: number; uid: number; nick: string; avatar: string | null; body: string; at: string; wait?: boolean }
interface MsgBoot { url: string; anon: string; me: number; topic: string; pub: string; rooms: Room[] }
interface RoomData { room: { id: number; kind: Room['kind']; name: string; members: Person[] }; me: number; more: boolean; list: Msg[] }

const KIND: Record<Room['kind'], [string, string]> = { dm: ['user', '1:1'], group: ['users-three', '단체'], public: ['globe-hemisphere-east', '공개'] };

/** 시각: 오늘이면 시:분, 아니면 월/일 */
function when(at: string, full = false) {
  const d = new Date(at);
  if (isNaN(+d)) return '';
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const today = new Date().toDateString() === d.toDateString();
  return today ? hm : `${d.getMonth() + 1}/${d.getDate()}${full ? ' ' + hm : ''}`;
}

/** 메시지 묶음용: 날짜 키 · 표시, 시:분 */
const day = (at: string) => new Date(at).toDateString();
/** 날짜 칸: 월/일, 연도가 바뀌는 곳(앞 메시지와 해가 다르거나 올해가 아님)에서만 연도까지 */
function dayLabel(at: string, prevAt?: string) {
  const d = new Date(at), y = d.getFullYear();
  const showY = y !== new Date().getFullYear() || (prevAt !== undefined && new Date(prevAt).getFullYear() !== y);
  return `${showY ? y + '/' : ''}${d.getMonth() + 1}/${d.getDate()}`;
}
const minute = (at: string) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

function Av({ src, name, cls = '' }: { src: string | null; name: string; cls?: string }) {
  return <span className={'msg-av ' + cls} aria-hidden="true">{src ? <img src={src} alt="" /> : (name || '?').slice(0, 1).toUpperCase()}</span>;
}

/** Supabase Realtime (Phoenix 웹소켓) — 공개 채널 몇 개만 듣는 아주 작은 연결 */
function useRealtime(b: MsgBoot | null, onSignal: (room: number) => void) {
  const [up, setUp] = useState(false);
  const sig = useRef(onSignal); sig.current = onSignal;
  useEffect(() => {
    if (!b) return;
    let ws: WebSocket | null = null, beat = 0, retry = 0, wait = 1000, ref = 0, dead = false;
    const topics = [b.topic, b.pub];
    const send = (topic: string, event: string, payload: object) => ws?.readyState === 1 && ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
    const open = () => {
      if (dead) return;
      const u = b.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(b.anon);
      try { ws = new WebSocket(u); } catch { return again(); }
      ws.onopen = () => {
        wait = 1000;
        topics.forEach((t) => send('realtime:' + t, 'phx_join', { config: { broadcast: { self: false }, presence: { key: '' }, private: false } }));
        beat = window.setInterval(() => send('phoenix', 'heartbeat', {}), 25000);
        setUp(true);
      };
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data);
          if (m.event === 'broadcast' && m.payload?.event === 'msg') sig.current(Number(m.payload.payload?.room) || 0);
        } catch { /* 무시 */ }
      };
      ws.onclose = () => { clearInterval(beat); setUp(false); again(); };
      ws.onerror = () => ws?.close();
    };
    const again = () => { if (dead) return; clearTimeout(retry); retry = window.setTimeout(open, wait); wait = Math.min(wait * 2, 60000); };
    open();
    return () => { dead = true; clearInterval(beat); clearTimeout(retry); if (ws) { ws.onclose = null; ws.close(); } };
  }, [b]);
  return up;
}

/** 단추를 조작 줄(.room-zoom)의 내 정보 옆에 꽂을 자리 (없으면 false → 화면에 띄움) */
function useDockSlot() {
  const [slot, setSlot] = useState<HTMLElement | null | false>(null);
  useEffect(() => {
    let el: HTMLElement | null = null, n = 0, t = 0;
    const look = () => {
      const bar = document.querySelector<HTMLElement>('.room-zoom');
      if (bar) {
        el = document.createElement('span');
        el.className = 'room-msg-slot';
        const me = bar.querySelector(':scope > .room-me-slot');
        if (me) me.after(el); else bar.prepend(el);
        setSlot(el);
        return;
      }
      if (++n < 80) t = window.setTimeout(look, 50); else setSlot(false);
    };
    look();
    return () => { clearTimeout(t); el?.remove(); };
  }, []);
  return slot;
}

export default function Messenger({ api }: { api: Api }) {
  const [b, setB] = useState<MsgBoot | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ v: 'list' } | { v: 'room'; id: number } | { v: 'new' }>({ v: 'list' });
  const [err, setErr] = useState('');
  const roomRef = useRef(0); roomRef.current = view.v === 'room' ? view.id : 0;
  const reloadRoom = useRef<() => void>(() => {});
  const slot = useDockSlot();

  const loadRooms = useCallback(() => api<{ rooms: Room[] }>('msg', null, { do: 'rooms' }).then((d) => setRooms(d.rooms)).catch(() => {}), [api]);
  useEffect(() => {
    api<MsgBoot>('msg', null, { do: 'boot' }).then((d) => { setB(d); setRooms(d.rooms); }).catch((e) => setErr(String(e.message || e)));
  }, [api]);

  const up = useRealtime(b, (room) => {
    if (room && room === roomRef.current) reloadRoom.current();
    loadRooms();
  });
  // 실시간이 끊겨 있으면 주기적으로 (창을 보고 있을 때만)
  useEffect(() => {
    if (!b || up) return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      if (roomRef.current) reloadRoom.current();
      loadRooms();
    }, open ? 6000 : 30000);
    return () => clearInterval(t);
  }, [b, up, open, loadRooms]);
  // Esc 로 닫기
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as Element)?.closest?.('input,textarea')) setOpen(false); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open]);

  if (!b && !err) return null;
  const unread = rooms.filter((r) => r.unread).length;
  const btn = (
    <button type="button" className={'ghost sq msg-btn' + (open ? ' on' : '')} aria-expanded={open} title={'메신저' + (unread ? ` · 안 읽은 대화 ${unread}` : '')} onClick={() => setOpen(!open)}>
      <i className="ph ph-chat-circle-dots" /><span className="sr">메신저</span>
      {unread > 0 && <b className="msg-badge" aria-label={`안 읽은 대화 ${unread}개`}>{unread > 99 ? '99+' : unread}</b>}
    </button>
  );
  const panel = open && (
    <section className="msg-panel" role="dialog" aria-label="메신저">
      {err ? <p className="msg-empty">{err}</p>
        : view.v === 'room' ? <RoomView key={view.id} id={view.id} api={api} reg={(f) => { reloadRoom.current = f; }} back={() => { setView({ v: 'list' }); loadRooms(); }} close={() => setOpen(false)} />
        : view.v === 'new' ? <NewView api={api} back={() => setView({ v: 'list' })} go={(id) => { setView({ v: 'room', id }); loadRooms(); }} />
        : <ListView rooms={rooms} up={up} go={(id) => setView({ v: 'room', id })} make={() => setView({ v: 'new' })} close={() => setOpen(false)} />}
    </section>
  );
  return (
    <>
      {slot ? createPortal(btn, slot) : slot === false ? <div className="msg-float">{btn}</div> : null}
      {panel && createPortal(panel, document.body)}
    </>
  );
}

function Head({ children, back, close, lbl }: { children: React.ReactNode; back?: () => void; close?: () => void; lbl?: string }) {
  return (
    <header className="msg-h">
      {back && <button type="button" className="ghost sq" title="뒤로" onClick={back}><i className="ph ph-caret-left" /><span className="sr">뒤로</span></button>}
      <div className="msg-h-t">{lbl && <span className="lbl">{lbl}</span>}{children}</div>
      {close && <button type="button" className="ghost sq" title="닫기" onClick={close}><i className="ph ph-x" /><span className="sr">닫기</span></button>}
    </header>
  );
}

function ListView({ rooms, up, go, make, close }: { rooms: Room[]; up: boolean; go: (id: number) => void; make: () => void; close: () => void }) {
  // 공개 채팅방은 늘 맨 위
  const list = [...rooms.filter((r) => r.kind === 'public'), ...rooms.filter((r) => r.kind !== 'public')];
  return (
    <>
      <Head lbl={'MSG · ' + (up ? 'LIVE' : 'SYNC')} close={close}>
        <b>메신저</b><i className={'msg-live' + (up ? ' on' : '')} title={up ? '실시간 연결됨' : '실시간 연결 중 · 잠시 동안은 주기적으로 확인합니다'} />
      </Head>
      <ul className="msg-rooms">
        {list.map((r, i) => (
          <li key={r.id}>
            <button type="button" className={'msg-room' + (r.unread ? ' is-new' : '')} onClick={() => go(r.id)}>
              <span className="msg-no">{String(i + 1).padStart(2, '0')}</span>
              {r.kind === 'dm' ? <Av src={r.avatar} name={r.name} /> : <span className="msg-av is-ic" aria-hidden="true"><i className={'ph ph-' + KIND[r.kind][0]} /></span>}
              <span className="msg-room-t">
                <b>{r.name}</b>
                <small>{r.last || (r.kind === 'public' ? '이 사이트 회원 누구나 함께하는 방' : '아직 대화가 없습니다')}</small>
              </span>
              <span className="msg-room-m"><span className="lbl">{r.unread && <i className="msg-dot" aria-label="안 읽음" />}{KIND[r.kind][1]}</span><time>{r.last ? when(r.at) : ''}</time></span>
            </button>
          </li>
        ))}
      </ul>
      <footer className="msg-f"><button type="button" className="pt" onClick={make}><i className="ph ph-plus" /> 새 대화</button></footer>
    </>
  );
}

function NewView({ api, back, go }: { api: Api; back: () => void; go: (id: number) => void }) {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [pick, setPick] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => { api<{ users: Person[] }>('msg', null, { do: 'users', q }).then((d) => setPeople(d.users)).catch(() => {}); }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [api, q]);
  const has = (p: Person) => pick.some((x) => x.id === p.id);
  const start = async () => {
    if (!pick.length || busy) return;
    setBusy(true);
    try {
      const d = pick.length === 1
        ? await api<{ id: number }>('msg', { user: String(pick[0].id) }, { do: 'dm' })
        : await api<{ id: number }>('msg', { name, users: pick.map((p) => p.id).join(',') }, { do: 'group' });
      go(d.id);
    } catch (e) { window.UI?.toast?.(String((e as Error).message), false); setBusy(false); }
  };
  return (
    <>
      <Head lbl="NEW · 대화 상대" back={back}><b>새 대화</b></Head>
      <div className="msg-new">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="닉네임 · 아이디로 찾기" aria-label="회원 찾기" autoFocus />
        {pick.length > 0 && (
          <div className="msg-picked">
            {pick.map((p) => <button type="button" key={p.id} className="msg-chip" title="빼기" onClick={() => setPick(pick.filter((x) => x.id !== p.id))}>{p.nick}<i className="ph ph-x" /></button>)}
          </div>
        )}
        <ul className="msg-people">
          {people.map((p) => (
            <li key={p.id}>
              <label className={'msg-person' + (has(p) ? ' on' : '')}>
                <input type="checkbox" checked={has(p)} onChange={() => setPick(has(p) ? pick.filter((x) => x.id !== p.id) : [...pick, p])} />
                <Av src={p.avatar} name={p.nick} /><b>{p.nick}</b>
              </label>
            </li>
          ))}
          {!people.length && <li className="msg-empty">찾는 회원이 없습니다.</li>}
        </ul>
      </div>
      <footer className="msg-f">
        {pick.length > 1 && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="방 이름 (비우면 자동)" aria-label="단체방 이름" />}
        <button type="button" className="pt" disabled={!pick.length || busy} onClick={start}>
          <i className={'ph ph-' + (pick.length > 1 ? 'users-three' : 'chat-circle')} /> {pick.length > 1 ? `단체방 만들기 (${pick.length + 1}명)` : '1:1 대화'}
        </button>
      </footer>
    </>
  );
}

function RoomView({ id, api, reg, back, close }: { id: number; api: Api; reg: (f: () => void) => void; back: () => void; close: () => void }) {
  const [d, setD] = useState<RoomData | null>(null);
  const [list, setList] = useState<Msg[]>([]);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);       // 맨 아래를 보고 있으면 새 메시지에 따라 내려감
  const readId = useRef(0);
  const same = useRef({ k: '', n: 0 });   // 방금 보낸 내용 · 연달아 보낸 수

  const lastId = useRef(0);   // 받은 것 중 마지막 번호 → 새 메시지는 그 뒤의 것만 받음
  const merge = useCallback((add: Msg[]) => setList((old) => {
    const m = new Map(old.filter((x) => !x.wait).map((x) => [x.id, x]));
    add.forEach((x) => m.set(x.id, x));
    const out = [...m.values()].sort((a, b) => a.id - b.id);
    lastId.current = out[out.length - 1]?.id || 0;
    return [...out, ...old.filter((x) => x.wait)];
  }), []);
  const load = useCallback((fresh = false) => api<RoomData>('msg', null, { do: 'list', room: String(id), ...(!fresh && lastId.current ? { after: String(lastId.current) } : {}) }).then((r) => {
    setD(r); merge(r.list);
    if (fresh) setMore(r.more);
  }).catch((e) => { if (fresh) setErr(String(e.message || e)); }), [api, id, merge]);   // 새 메시지 확인이 잠깐 실패해도 대화는 그대로
  useEffect(() => { reg(() => load()); load(true); return () => reg(() => {}); }, [load, reg]);

  // 맨 아래로 · 읽음 표시
  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
    const last = lastId.current;
    if (last > readId.current && !document.hidden) { readId.current = last; api('msg', { id: String(last) }, { do: 'read', room: String(id) }).catch(() => {}); }
  }, [list, api, id]);

  const older = async () => {
    const el = box.current, h = el?.scrollHeight || 0;
    try {
      const r = await api<RoomData>('msg', null, { do: 'list', room: String(id), before: String(list[0]?.id || 0) });
      stick.current = false;
      merge(r.list);
      setMore(r.more);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - h; });
    } catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    // 같은 내용 연달아 5번째는 서버에 묻기 전에 막음 (서버도 막음)
    const key = body.replace(/\s+/g, '').toLowerCase();
    if (same.current.k === key && same.current.n >= 4) { window.UI?.toast?.('같은 내용을 연달아 5번 보낼 수 없습니다.', false); return; }
    // 누르자마자 보낸 것처럼 보이고(흐리게), 저장되면 진짜 메시지로 바뀜
    const tmp: Msg = { id: -Date.now(), uid: d?.me || 0, nick: '', avatar: null, body, at: new Date().toISOString(), wait: true };
    setBusy(true); setText(''); stick.current = true;
    setList((old) => [...old, tmp]);
    try {
      const r = await api<{ msg: Msg }>('msg', { body }, { do: 'send', room: String(id) });
      same.current = same.current.k === key ? { k: key, n: same.current.n + 1 } : { k: key, n: 1 };
      setList((old) => old.filter((x) => x.id !== tmp.id));
      merge([r.msg]);
    } catch (e) {
      setList((old) => old.filter((x) => x.id !== tmp.id));
      setText(body);
      window.UI?.toast?.(String((e as Error).message), false);
    }
    setBusy(false);
  };
  const leave = async () => {
    if (!confirm('이 단체방에서 나갈까요? 다시 들어오려면 남은 사람이 새로 초대해야 합니다.')) return;
    try { await api('msg', {}, { do: 'leave', room: String(id) }); back(); } catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };

  const r = d?.room, me = d?.me || 0;
  const shown = r?.kind === 'public' ? list.slice(-30) : list;   // 공개 채팅방은 최근 30개만
  const title = r ? (r.kind === 'dm' ? r.members.find((m) => m.id !== me)?.nick || '(떠난 회원)' : r.name) : '…';
  return (
    <>
      <Head lbl={r ? KIND[r.kind][1] + (r.kind === 'group' ? ` · ${r.members.length}명` : '') : 'ROOM'} back={back} close={close}>
        <b title={r?.kind === 'group' ? r.members.map((m) => m.nick).join(', ') : undefined}>{title}</b>
        {r?.kind === 'group' && <button type="button" className="ghost sq" title="방 나가기" onClick={leave}><i className="ph ph-sign-out" /><span className="sr">방 나가기</span></button>}
      </Head>
      <div className="msg-log" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {err && <p className="msg-empty">{err}</p>}
        {more && <button type="button" className="ghost msg-more" onClick={older}><i className="ph ph-caret-up" /> 더보기 (30개씩)</button>}
        {d && !list.length && <p className="msg-empty">첫 메시지를 보내 보십시오.</p>}
        {shown.map((m, i) => {
          // 날짜가 바뀌면 [ 10 / 22 ], 같은 사람이 이어 보내면 이름은 한 번, 시각은 같은 분끼리 묶어 마지막 것에만
          const mine = m.uid === me, prev = shown[i - 1], next = shown[i + 1];
          const newDay = !prev || day(prev.at) !== day(m.at);
          const head = !mine && (newDay || !prev || prev.uid !== m.uid || +new Date(m.at) - +new Date(prev.at) > 300000);
          const showTime = !next || next.uid !== m.uid || !!next.wait !== !!m.wait || minute(next.at) !== minute(m.at) || day(next.at) !== day(m.at);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="msg-day" role="separator"><span>{dayLabel(m.at, prev?.at)}</span></div>}
              {head && <div className="msg-who"><Av src={m.avatar} name={m.nick} /><b>{m.nick}</b></div>}
              <div className={'msg-m' + (mine ? ' is-me' : '') + (head ? ' is-first' : '') + (m.wait ? ' is-wait' : '')}>
                <p>{m.body}</p>
                {showTime && <time dateTime={m.at} title={new Date(m.at).toLocaleString('ko-KR')}>{m.wait ? '…' : minute(m.at)}</time>}
              </div>
            </Fragment>
          );
        })}
      </div>
      <form className="msg-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1000} placeholder="메시지 (Enter 보내기 · Shift+Enter 줄바꿈)" aria-label="메시지"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button type="submit" className="pt sq" disabled={busy || !text.trim()} title="보내기"><i className="ph ph-paper-plane-right" /><span className="sr">보내기</span></button>
      </form>
    </>
  );
}
