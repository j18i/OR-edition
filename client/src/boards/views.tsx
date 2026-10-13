import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Html, Pager, WriteBtn, PostActions, Comments, type Any, type Nav } from './common';
import { grow, shrink, originOf, type Origin } from '../morph';

/*
 * 기본 게시판 스킨 6종 (기본 board 팩). 목록 = page_board 데이터, 글 = page_post 데이터.
 * 마크업·클래스는 스킨 템플릿(skins/default/boards/<유형>/) 과 같음 → 스킨 CSS 가 그대로 적용됨.
 * 판매용 게시판 팩도 같은 모양(List · Post 컴포넌트)으로 등록하면 됨 (5단계).
 */

export interface BoardView { List: (p: { c: Any; nav: Nav }) => React.ReactNode; Post: (p: { c: Any; nav: Nav }) => React.ReactNode }

/* ---------- 긴 글 (bbs): 소설 · 에세이. 목록 = 차례(번호 · 제목 · 첫 문단 발췌), 글 = 책처럼 읽는 화면 ---------- */
/** 글을 읽은 만큼 위쪽에 가는 선 */
function ReadBar({ box }: { box: React.RefObject<HTMLElement | null> }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const upd = () => { raf = 0; const el = box.current; if (!el) return; const r = el.getBoundingClientRect(), h = r.height - innerHeight; setP(h > 0 ? Math.min(1, Math.max(0, -r.top / h)) : 1); };
    const on = () => { if (!raf) raf = requestAnimationFrame(upd); };
    upd(); addEventListener('scroll', on, { passive: true, capture: true }); addEventListener('resize', on);
    return () => { removeEventListener('scroll', on, { capture: true }); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [box]);
  return <div className="lw-bar" aria-hidden="true"><i style={{ transform: `scaleX(${p})` }} /></div>;
}
function LongPost({ c, nav }: { c: Any; nav: Nav }) {
  const box = useRef<HTMLElement>(null), x = c.post;
  return (
    <>
      <ReadBar box={box} />
      <article className="post lw-post" ref={box}>
        <header className="lw-head">
          <span className="lbl lw-k">{c.board.name}</span>
          <h1>{x.title}</h1>
          <p className="lw-by">{x.author}{x.is_guest_post && ' (손님)'} <span aria-hidden="true">·</span> <time>{x.date}</time> <span aria-hidden="true">·</span> {x.read_min}분</p>
        </header>
        <Html className="body lw-body" html={x.body} />
        {x.rest_images.length > 0 && <div className="post-imgs">{x.rest_images.map((i: Any) => <figure className="pimg" key={i.no}><img src={i.src} alt="" loading="lazy" data-zoom="" /></figure>)}</div>}
        <p className="lw-end" aria-hidden="true">⁂</p>
        <p className="lw-meta lbl">{x.updated && `수정 ${x.updated} · `}조회 {x.views} · {x.size}</p>
      </article>
      <PostActions c={c} nav={nav} />
    </>
  );
}
const bbs: BoardView = {
  List: ({ c }) => (
    <>
      <div className="lw">
        <p className="lw-cap lbl" aria-hidden="true"><span>CONTENTS</span></p>
        {c.posts.length ? (
          <ol className="lw-toc">
            {c.posts.map((p: Any, i: number) => (
              <li key={p.id} className={'lw-i' + (i === 0 && !c.pager?.prev ? ' is-lead' : '')} style={{ ['--i' as string]: i }}>
                <a href={p.url} className="lw-a">
                  <span className="lw-no">{String(p.no).padStart(2, '0')}</span>
                  <span className="lw-main">
                    <b className="lw-t">{p.title}{p.img_count > 0 && <i className="ph ph-image lw-ic" title={`이미지 ${p.img_count}장`} />}</b>
                    {p.excerpt && <span className="lw-ex">{p.excerpt}</span>}
                    <span className="lw-m lbl">{p.author}{p.is_guest_post && ' (손님)'} · {p.date} · {p.read_min}분 · 조회 {p.views}</span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        ) : <p className="lw-empty sub">아직 쓴 글이 없어요. 첫 문장을 기다리고 있어요.</p>}
      </div>
      <Pager p={c.pager} />
      <WriteBtn c={c} />
    </>
  ),
  Post: ({ c, nav }) => <LongPost c={c} nav={nav} />,
};

/* ---------- 갤러리: 틈 없이 쌓기 / 슬라이드 ---------- */
function Slider({ posts }: { posts: Any[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [n, setN] = useState(1);
  useEffect(() => {
    const t = track.current; if (!t) return;
    const upd = () => { setN(Math.max(1, Math.ceil(t.scrollWidth / t.clientWidth))); setPage(Math.round(t.scrollLeft / t.clientWidth)); };
    upd(); t.addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd);
    return () => { t.removeEventListener('scroll', upd); removeEventListener('resize', upd); };
  }, []);
  const go = (i: number) => { const t = track.current; if (t) t.scrollTo({ left: Math.max(0, i) * t.clientWidth, behavior: 'smooth' }); };
  return (
    <div className={'gl-slide' + (posts.length ? '' : ' empty')} tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(page - 1); if (e.key === 'ArrowRight') go(page + 1); }}>
      <div className="gl-track" ref={track}>
        {posts.length ? posts.map((p) => (
          <a className="gl-s" href={p.url} key={p.id}>{p.thumb ? <img src={p.thumb} alt={p.title} loading="lazy" /> : <span className="gl-noimg">{p.title}</span>}
            <span className="gl-cap"><b>{p.title}</b><time>{p.date}</time></span></a>
        )) : <p className="empty">아직 글이 없어요.</p>}
      </div>
      <button type="button" className="sq gl-btn gl-prev" title="이전" onClick={() => go(page - 1)}><i className="ph ph-caret-left" /><span className="sr">이전</span></button>
      <button type="button" className="sq gl-btn gl-next" title="다음" onClick={() => go(page + 1 >= n ? 0 : page + 1)}><i className="ph ph-caret-right" /><span className="sr">다음</span></button>
      <div className="gl-dots" aria-hidden="true">{Array.from({ length: Math.min(n, 30) }, (_, i) => <i key={i} className={i === page ? 'on' : ''} />)}</div>
    </div>
  );
}
const gallery: BoardView = {
  List: ({ c }) => (
    <>
      {c.board.is_slide ? <Slider posts={c.posts} /> : (
        <div className="gl-masonry" style={{ ['--cols' as string]: c.board.cols }}>
          {c.posts.length ? c.posts.map((p: Any, i: number) => (
            <a className="gl-m reveal in" href={p.url} key={p.id} style={{ ['--i' as string]: i }}>
              {p.thumb ? <img src={p.thumb} alt={p.title} loading="lazy" /> : <span className="gl-noimg">{p.title}</span>}
              <span className="gl-cap"><b>{p.title}</b><time>{p.date}</time></span>
              {p.has_more_img && <span className="tag ink gl-n"><i className="ph ph-copy" />{p.img_count}</span>}
            </a>
          )) : <p className="empty">아직 글이 없어요.</p>}
        </div>
      )}
      <Pager p={c.pager} />
      <WriteBtn c={c} />
    </>
  ),
  Post: ({ c, nav }) => (
    <>
      <article className="post post-gl">
        <div className="gl-view">{c.post.rest_images.map((i: Any, n: number) => <figure className="pimg reveal in" key={i.no} style={{ ['--i' as string]: n }}><img src={i.src} alt="" data-zoom="" /></figure>)}</div>
        <h1>{c.post.title}</h1>
        <p className="meta muted">{c.post.author} · {c.post.date} · 조회 {c.post.views}</p>
        <Html className="body" html={c.post.body} />
      </article>
      <PostActions c={c} nav={nav} />
    </>
  ),
};

/* ---------- 로드비: 글이 흐르고 그 자리에서 읽고 덧글. 아래로 내리면 다음 쪽을 이어 붙임 ---------- */
function TimelineItem({ p, nav, b }: { p: Any; nav: Nav; b?: Any }) {
  const [open, setOpen] = useState(p.comments.count > 0);
  const del = async () => {
    if (!confirm('이 글을 삭제할까요?')) return;
    try { await nav.api('delete', { csrf: p.csrf }, { id: String(p.id) }); nav.reload(); }
    catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };
  return (
    <article className="tl-item tl-new" id={'tl-' + p.id}>
      <div className="tl-av" aria-hidden="true">{p.initial}</div>
      <div className="tl-main">
        <header className="tl-h"><b>{p.author}</b><time>{p.date}</time><a href={p.url} className="lbl tl-link" title="이 글만 보기">#{p.no}</a>
          {p.can_edit && <span className="tl-act"><a className="btn ghost sq" href={p.edit_url} title="수정"><i className="ph ph-pencil-simple" /><span className="sr">수정</span></a>
            <button className="ghost sq danger" type="button" title="삭제" onClick={del}><i className="ph ph-trash" /><span className="sr">삭제</span></button></span>}</header>
        {/* 그림 배치: 첫 그림의 원본 가로가 '큰 그림 가로 기준' 이상이면 본문 아래 가로를 꽉 채움, 작으면 '옆 그림 가로' 폭으로 왼쪽에 쌓고 본문은 오른쪽 */}
        {(() => {
          const imgs = p.rest_images as Any[], big = +(b?.tl_big || 600), w0 = +(imgs[0]?.w || 0);
          const side = imgs.length > 0 && w0 > 0 && w0 < big;
          const pics = imgs.length > 0 && <div className={'b-imgs' + (side ? ' tl-pics' : ' n' + p.img_n)}>{imgs.map((i: Any) => <img key={i.no} src={i.src} alt="" loading="lazy" data-zoom="" />)}</div>;
          return side
            ? <div className="tl-split" style={{ ['--tl-side' as string]: (+(b?.tl_side || 220)) + 'px' }}>{pics}<Html className="tl-body" html={p.body} /></div>
            : <><Html className="tl-body" html={p.body} />{pics}</>;
        })()}
        {p.is_long && <a href={p.url} className="btn ghost tl-full"><i className="ph ph-article" />전체 읽기</a>}
        <details className="tl-cmt" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary className="lbl"><i className="ph ph-chat-circle" /> 덧글 {p.comments.count}<i className="ph ph-caret-down tl-caret" aria-hidden="true" /></summary>
          {open && <Comments init={p.comments} nav={nav} compact />}
          <button type="button" className="ghost tl-cmt-x" onClick={() => setOpen(false)}><i className="ph ph-caret-up" />덧글 접기</button>
        </details>
      </div>
    </article>
  );
}
function TimelineList({ c, nav }: { c: Any; nav: Nav }) {
  const [posts, setPosts] = useState<Any[]>(c.posts);
  const [next, setNext] = useState<string>(c.next_url || '');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { setPosts(c.posts); setNext(c.next_url || ''); }, [c]);
  const more = async () => {
    if (!next || busy) return;
    setBusy(true);
    try {
      const u = new URL(next, location.href);
      const d = await nav.api<Any>('board', null, { b: u.searchParams.get('b') || '', p: u.searchParams.get('p') || '1' });
      setPosts((x) => [...x, ...d.ctx.posts]); setNext(d.ctx.next_url || '');
    } finally { setBusy(false); }
  };
  // 끝에 닿으면 저절로 다음 쪽
  useEffect(() => {
    const el = end.current; if (!el || !next) return;
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) more(); }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  });
  return (
    <>
      <div className="tl">{posts.length ? posts.map((p) => <TimelineItem key={p.id} p={p} nav={nav} b={c.board} />) : <p className="empty">아직 글이 없어요.</p>}</div>
      <div ref={end} />
      {next && <button type="button" className="tl-more" onClick={more} disabled={busy}><i className="ph ph-arrow-down" />더 보기</button>}
      <WriteBtn c={c} />
    </>
  );
}
const timeline: BoardView = { List: ({ c, nav }) => <TimelineList c={c} nav={nav} />, Post: bbs.Post };

/* ---------- 아티클 ---------- */
const article: BoardView = {
  List: ({ c }) => (
    <>
      {c.featured && (
        <a className="ar-feat reveal in" href={c.featured.url}>
          {c.featured.thumb && <span className="ar-feat-img"><img src={c.featured.thumb} alt="" /></span>}
          <span className="ar-feat-t"><span className="lbl">FEATURED · {c.featured.date}</span><h2>{c.featured.title}</h2><p>{c.featured.excerpt}</p><span className="sub small">by {c.featured.author}</span></span>
        </a>
      )}
      <div className="ar-grid">
        {c.others.length ? c.others.map((p: Any, i: number) => (
          <a className="ar-card reveal in" href={p.url} key={p.id} style={{ ['--i' as string]: i }}>
            {p.thumb && <span className="ar-img"><img src={p.thumb} alt="" loading="lazy" /></span>}
            <span className="lbl">No.{p.no} · {p.date}</span><h3>{p.title}</h3><p className="sub">{p.excerpt}</p>
          </a>
        )) : !c.featured && <p className="empty">아직 글이 없어요.</p>}
      </div>
      <Pager p={c.pager} />
      <WriteBtn c={c} />
    </>
  ),
  Post: ({ c, nav }) => (
    <>
      <article className="ar-post">
        <h1 className="ar-h">{c.post.title}</h1>
        <p className="ar-meta lbl">BY <b>{c.post.author}</b> · {c.post.date}{c.post.updated && ` · 수정 ${c.post.updated}`} · {c.post.views} VIEWS</p>
        {c.post.hero && <figure className="ar-hero"><img src={c.post.hero.src} alt="" data-zoom="" /></figure>}
        <Html className="ar-body" html={c.post.body} />
        {c.post.rest_images.length > 1 && <div className="post-imgs">{c.post.rest_images.slice(1).map((i: Any) => <figure className="pimg" key={i.no}><img src={i.src} alt="" loading="lazy" data-zoom="" /></figure>)}</div>}
      </article>
      <PostActions c={c} nav={nav} />
    </>
  ),
};

/* ---------- 카드스티커: 글 보기 화면 없이 카드에 본문까지. 메이슨리 배치(카드 높이대로 빈틈 없이 쌓되 순서는 왼→오), 마우스를 올리면 수정 · 삭제 ---------- */
function CardBoard({ c, nav }: { c: Any; nav: Nav }) {
  const box = useRef<HTMLDivElement>(null);
  // 메이슨리: 격자 한 줄 = 4px, 카드마다 자기 높이만큼 줄을 차지 (그림이 늦게 실려도 다시 잼)
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => {
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      el.querySelectorAll<HTMLElement>(':scope > .cd-cell').forEach((x) => {
        const h = ((x.firstElementChild as HTMLElement | null)?.offsetHeight || 0) + 12;   // 카드 + 칸 안 여백(위아래 6px)
        x.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((h + gap) / (4 + gap)));
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    el.querySelectorAll(':scope > .cd-cell > .cd').forEach((x) => ro.observe(x));
    return () => ro.disconnect();
  }, [c.posts]);
  const del = async (p: Any) => {
    if (!confirm('이 글을 삭제할까요?')) return;
    try { await nav.api('delete', { csrf: p.csrf }, { id: String(p.id) }); window.UI?.toast?.('글을 삭제했습니다.', true); setZoom(null); nav.reload(); }
    catch (e) { window.UI?.toast?.(String((e as Error).message), false); }
  };
  // 카드 상세: 누른 카드가 그 자리에서 커지며 가운데로 (닫으면 제자리로 줄어 들어감). 원래 카드는 그동안 비워 둠
  const [zoom, setZoom] = useState<{ p: Any; o: Origin; el: HTMLElement } | null>(null);
  const open = (p: Any, el: HTMLElement) => { el.style.visibility = 'hidden'; setZoom({ p, o: originOf(el), el }); };
  const closed = () => { if (zoom) zoom.el.style.visibility = ''; setZoom(null); };
  return (
    <>
      <div className="cd-board" ref={box}>
        {c.posts.length ? c.posts.map((p: Any, i: number) => (
          <div className="cd-cell" key={p.id} style={{ ['--i' as string]: i }}>
            <article className={`cd cd-in cd-${p.card.style} tone-${p.card.tone}`} style={{ ['--rot' as string]: p.card.rot + 'deg' }}
              tabIndex={0} aria-label={p.title + ' 크게 보기'}
              onClick={(e) => { if (!(e.target as Element).closest('a, button')) open(p, e.currentTarget); }}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); open(p, e.currentTarget); } }}>
              <span className="cd-code lbl">No.{p.card.code}</span>
              {p.thumb && <span className="cd-img"><img src={p.thumb} alt="" loading="lazy" /></span>}
              <b className="cd-t">{p.title}</b>
              {p.body ? <Html className="cd-x body" html={p.body} /> : <span className="cd-x">{p.excerpt}</span>}
              <span className="cd-f"><time>{p.date}</time><span>{p.author}</span></span><span className="cd-bar" aria-hidden="true" />
              {p.can_edit && (
                <span className="cd-act">
                  <a className="btn sq" href={p.edit_url} title="수정"><i className="ph ph-pencil-simple" /><span className="sr">수정</span></a>
                  <button type="button" className="sq danger" title="삭제" onClick={() => del(p)}><i className="ph ph-trash" /><span className="sr">삭제</span></button>
                </span>
              )}
            </article>
          </div>
        )) : <p className="empty">아직 글이 없어요.</p>}
      </div>
      <Pager p={c.pager} />
      <WriteBtn c={c} />
      {zoom && <CardZoom z={zoom} onClosed={closed} onDel={del} />}
    </>
  );
}

/** 카드 크게 보기: 화면 위에 띄움 (창 안의 transform 에 갇히지 않게 body 로). 바깥 · Esc · 닫기 단추로 닫으면 원래 카드 자리로 줄어 들어감 */
function CardZoom({ z, onClosed, onDel }: { z: { p: Any; o: Origin }; onClosed(): void; onDel(p: Any): void }) {
  const card = useRef<HTMLElement>(null), back = useRef<HTMLDivElement>(null), p = z.p;
  const closing = useRef(false);
  useLayoutEffect(() => { if (card.current) grow(card.current, z.o, card.current.children); card.current?.focus(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    back.current?.classList.add('out');
    if (card.current) shrink(card.current, z.o, onClosed, card.current.children); else onClosed();
  };
  useEffect(() => {
    // 창(Sheet)의 Esc 보다 먼저: 카드만 닫음
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  });
  return createPortal(
    <div className="cd-zoom" ref={back} role="dialog" aria-modal="true" aria-label={p.title} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <article ref={card} tabIndex={-1} className={`cd cd-big cd-${p.card.style} tone-${p.card.tone}`}>
        <span className="cd-code lbl">No.{p.card.code}</span>
        {p.thumb && <span className="cd-img"><img src={p.thumb} alt="" data-zoom="" /></span>}
        <b className="cd-t">{p.title}</b>
        {p.body ? <Html className="cd-x body" html={p.body} /> : <span className="cd-x">{p.excerpt}</span>}
        <span className="cd-f"><time>{p.date}</time><span>{p.author}</span></span><span className="cd-bar" aria-hidden="true" />
        <span className="cd-zact">
          {p.can_edit && <>
            <a className="btn sq" href={p.edit_url} title="수정" onClick={() => close()}><i className="ph ph-pencil-simple" /><span className="sr">수정</span></a>
            <button type="button" className="sq danger" title="삭제" onClick={() => onDel(p)}><i className="ph ph-trash" /><span className="sr">삭제</span></button>
          </>}
          <button type="button" className="sq" title="닫기 (Esc)" onClick={close}><i className="ph ph-x" /><span className="sr">닫기</span></button>
        </span>
      </article>
    </div>,
    document.body,
  );
}
const card: BoardView = {
  List: ({ c, nav }) => <CardBoard c={c} nav={nav} />,
  Post: ({ c, nav }) => (
    <>
      <div className="cd-post">
        <div className={`cd cd-big cd-${c.post.card.style} tone-${c.post.card.tone}`} style={{ ['--rot' as string]: c.post.card.rot + 'deg' }}>
          <span className="cd-code lbl">No.{c.post.card.code}</span>
          {c.post.hero && <span className="cd-img"><img src={c.post.hero.src} alt="" data-zoom="" /></span>}
          <b className="cd-t">{c.post.title}</b><span className="cd-f"><time>{c.post.date}</time><span>{c.post.author}</span></span><span className="cd-bar" aria-hidden="true" />
        </div>
        <article className="post">
          <Html className="body" html={c.post.body} />
          {c.post.rest_images.length > 1 && <div className="post-imgs">{c.post.rest_images.slice(1).map((i: Any) => <figure className="pimg" key={i.no}><img src={i.src} alt="" loading="lazy" data-zoom="" /></figure>)}</div>}
        </article>
      </div>
      <PostActions c={c} nav={nav} />
    </>
  ),
};


/** 기본 board 팩 등록부 (유형 → 화면). 없는 유형은 BBS 로 */
export const BOARDS: Record<string, BoardView> = { bbs, gallery, timeline, article, card };   // 캐릭터 시트는 D 팩
