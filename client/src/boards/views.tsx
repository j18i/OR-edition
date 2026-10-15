import { useEffect, useRef, useState } from 'react';
import { Html, Pager, WriteBtn, PostActions, Comments, type Any, type Nav } from './common';

/*
 * 기본 게시판 스킨 4종 (기본 board 팩). 목록 = page_board 데이터, 글 = page_post 데이터.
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
        {/* 넓은 바깥 여백: 번호 · 날짜 · 글자 수 */}
        <aside className="lw-side">
          <span className="lw-n">{x.id}</span>
          <time className="lbl">{x.ymd}</time>
          <span className="lbl">{x.chars}자</span>
        </aside>
        {/* 옆 그림: 왼쪽 칸 아래 끝, 글 길이에 맞춰 높이 약 45% (가로 그림은 90도 돌려서) */}
        {x.side && <figure className={'lw-fig' + (x.side.rot ? ' rot' : '')} style={{ ['--ar' as string]: x.side.ar }}><img src={x.side.thumb} alt="" loading="lazy" data-zoom={x.side.src} /></figure>}
        <div className="lw-main">
          <header className="lw-head">
            <h1>{x.title}</h1>
            <p className="lw-by">{x.author}{x.is_guest_post && ' (손님)'}</p>
          </header>
          <Html className="body lw-body" html={x.body} />
          {x.rest_images.length > 0 && <div className="post-imgs">{x.rest_images.map((i: Any) => <figure className="pimg" key={i.no}><img src={i.thumb || i.src} alt="" loading="lazy" data-zoom={i.src} /></figure>)}</div>}
          {x.src && <p className="lw-end"><span aria-hidden="true" />{x.src}</p>}
          <p className="lw-meta lbl">{x.updated && `수정 ${x.updated} · `}조회 {x.views} · {x.size}</p>
        </div>
      </article>
      <PostActions c={c} nav={nav} />
    </>
  );
}
/* ---------- 긴 글: 여백과 밑줄 — 펼친 글은 늘 하나(아코디언), 나머지는 제목 한 줄 ---------- */
/** 긴 글 목록 아코디언: 펼친 글은 늘 하나 — 처음엔 맨 위 글(정렬을 바꿔도 맨 위), 커서가 다른 글에 잠깐 머물면 그 글로, 키보드로 고르면 바로.
    목록 밖으로 나가도 마지막 글은 열린 채 (서버 화면은 boards/bbs/script.js) */
function LwList({ c }: { c: Any }) {
  const [on, setOn] = useState(0);
  const t = useRef(0);
  const first = c.posts[0]?.id;
  useEffect(() => { setOn(0); }, [first, c.posts.length]);   // 쪽 · 정렬 · 검색이 바뀌면 다시 맨 위 글
  useEffect(() => () => clearTimeout(t.current), []);
  const enter = (i: number) => (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') return; clearTimeout(t.current); t.current = window.setTimeout(() => setOn(i), 90); };
  return (
    <ol className="lw-toc" onPointerLeave={() => clearTimeout(t.current)}>
      {c.posts.map((p: Any, i: number) => (
        <li key={p.id} className={'lw-i' + (i === on ? ' on' : '')} style={{ ['--i' as string]: i }} onPointerEnter={enter(i)} onFocus={() => setOn(i)}>
          <a href={p.url} className="lw-a">
            {/* 접힌 줄: 제목 ··· 날짜 / 펼친 내용: 번호 · 날짜, 발췌(밑줄 효과 그대로), 제목 · 글쓴이 */}
            <span className="lw-sum"><span className="lw-row"><b className="lw-t">{p.title}{p.img_count > 0 && <i className="ph ph-image lw-ic" title={`이미지 ${p.img_count}장`} />}</b><time className="lw-d">{p.md}</time></span></span>
            <span className="lw-more"><span className="lw-in">
              <span className="lw-k lbl">{p.no3} · {p.ymd}</span>
              {p.ex_html ? <Html tag="span" className="lw-ex" html={p.ex_html} /> : <span className="lw-ex">{p.excerpt}</span>}
              <span className="lw-by"><b>{p.title}</b> · {p.author}{p.is_guest_post && ' (손님)'} · {p.chars}자</span>
            </span></span>
          </a>
        </li>
      ))}
    </ol>
  );
}
const bbs: BoardView = {
  List: ({ c }) => (
    <>
      <div className="lw">
        <p className="lw-cap"><b>{c.board.name}</b><span className="lbl">{c.board.total}편</span></p>
        {c.posts.length ? (
          <LwList c={c} />
        ) : <p className="lw-empty sub">{c.q ? '찾은 글이 없습니다.' : '아직 쓴 글이 없습니다.'}</p>}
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
        )) : <p className="empty">아직 글이 없습니다.</p>}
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
          )) : <p className="empty">아직 글이 없습니다.</p>}
        </div>
      )}
      <Pager p={c.pager} />
      <WriteBtn c={c} />
    </>
  ),
  Post: ({ c, nav }) => <GalleryPost c={c} nav={nav} />,
};
/** 갤러리 글: 위 = 제목 한 줄, 왼쪽 = 이미지 목록(번호), 오른쪽 = 큰 슬라이드 + 이미지 제목 · 설명, 글은 아래 */
function GalleryPost({ c, nav }: { c: Any; nav: Nav }) {
  const x = c.post, ims: Any[] = x.images || [], n = ims.length;
  const [cur, setCur] = useState(0);
  const track = useRef<HTMLDivElement>(null), list = useRef<HTMLOListElement>(null);
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = (i: number) => { const t = track.current; if (!t || !n) return; t.scrollTo({ left: ((i + n) % n) * t.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); };
  const raf = useRef(0);
  const onScroll = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => { raf.current = 0; const t = track.current; if (t) setCur(Math.round(t.scrollLeft / Math.max(1, t.clientWidth))); });
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // 지금 보는 그림이 목록 밖이면 목록을 그쪽으로
  useEffect(() => {
    const b = list.current?.children[cur]?.firstElementChild as HTMLElement | undefined, l = list.current;
    if (!b || !l) return;
    const r = b.getBoundingClientRect(), q = l.getBoundingClientRect();
    if (r.top < q.top || r.bottom > q.bottom || r.left < q.left || r.right > q.right) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [cur]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <article className="post post-gl gp-post">
        <header className="gp-head"><h1>{x.title}</h1><p className="lbl">{x.author} · {x.date} · 조회 {x.views} · {n}장</p></header>
        {n > 0 && (
          <div className={'gp' + (n < 2 ? ' one' : '')}>
            <ol className="gp-nav" ref={list} aria-label="이미지 목록">
              {ims.map((im, i) => (
                <li key={im.no}><button type="button" className={'gp-b' + (i === cur ? ' on' : '')} aria-current={i === cur || undefined} title={im.t || `${im.no}번 이미지`} onClick={() => go(i)}>
                  <img src={im.thumb || im.src} alt="" loading="lazy" /><span className="gp-no">{im.no}</span></button></li>
              ))}
            </ol>
            <div className="gp-stage" tabIndex={0} aria-label="이미지 슬라이드 (← → 로 넘김)"
              onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); } }}>
              <div className="gp-track" ref={track} onScroll={onScroll}>
                {ims.map((im, i) => (
                  <figure className="gp-s" key={im.no}>
                    <div className="gp-img"><img src={im.thumb || im.src} alt={im.t || ''} data-zoom={im.src} loading={i ? 'lazy' : undefined} /></div>
                    {im.cap && <figcaption>{im.t && <b>{im.t}</b>}{im.d && <span>{im.d}</span>}</figcaption>}
                  </figure>
                ))}
              </div>
              <button type="button" className="sq gp-arrow gp-prev" title="이전" onClick={() => go(cur - 1)}><i className="ph ph-caret-left" /><span className="sr">이전</span></button>
              <button type="button" className="sq gp-arrow gp-next" title="다음" onClick={() => go(cur + 1)}><i className="ph ph-caret-right" /><span className="sr">다음</span></button>
              <p className="gp-count lbl"><b>{cur + 1}</b> / {n}</p>
            </div>
          </div>
        )}
        {x.has_body && <Html className="body gp-body" html={x.body} />}
      </article>
      <PostActions c={c} nav={nav} />
      {/* 덧글 아래: 같은 게시판의 다른 글 (이 글 앞뒤로) — 눌러서 바로 이동 */}
      {(c.more || []).length > 0 && (
        <section className="gp-more" aria-label="다른 글">
          <div className="gp-more-h"><span className="lbl">MORE · {c.board.name}</span><a className="lbl" href={c.board.url}>목록 <i className="ph ph-arrow-right" /></a></div>
          <div className="gp-more-g">
            {c.more.map((p: Any) => (
              <a className="gp-mi" href={p.url} key={p.id} title={p.title}>
                {p.thumb ? <img src={p.thumb} alt="" loading="lazy" /> : <span className="gl-noimg">{p.title}</span>}
                <span className="gp-mi-t"><b>{p.title}</b><time>{p.date}</time></span>
                {p.has_more_img && <span className="tag ink gp-mi-n"><i className="ph ph-copy" />{p.img_count}</span>}
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- 로드비: 글이 흐르고 그 자리에서 읽고 덧글. 아래로 내리면 다음 쪽을 이어 붙임 ---------- */
function TimelineItem({ p, nav, b }: { p: Any; nav: Nav; b?: Any }) {
  const [open, setOpen] = useState(p.comments.count > 0);
  const [nw, setNw] = useState(0);   // 원본 가로를 모르는 그림(주소로 넣은 것 등): 불러온 뒤 실제 가로
  const del = async () => {
    if (!confirm('이 글을 삭제하시겠습니까?')) return;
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
        {/* 그림 배치: 두 장 이상이면 늘 왼쪽('옆 그림 가로' 폭)에 쌓고 본문은 오른쪽.
            한 장이면 원본 가로가 '큰 그림 가로 기준' 이상일 때만 본문 아래를 꽉 채움 — 가로를 모르면 왼쪽으로 두고, 불러와 보고 기준 이상이면 꽉 채움 */}
        {(() => {
          const imgs = p.rest_images as Any[], big = +(b?.tl_big || 600), w0 = +(imgs[0]?.w || 0);
          const wk = w0 || nw;
          const side = imgs.length >= 2 || (imgs.length === 1 && (wk > 0 ? wk < big : true));
          // 4장까지 미리보기, 더 있으면 넷째 칸 오른쪽 아래에 '+남은 수' — 숨긴 그림도 크게 보기 슬라이드에는 들어감 (assets/board.js)
          const shown = Math.min(4, imgs.length), more = imgs.length - shown;
          const pics = imgs.length > 0 && <div className={'b-imgs' + (side ? ' tl-pics' : '') + ' n' + shown}>{imgs.map((i: Any, k: number) => {
            const im = <img key={i.no} src={i.thumb || i.src} alt="" loading="lazy" data-zoom={i.src} hidden={k >= shown}
              onLoad={k === 0 && !w0 && imgs.length === 1 ? (e) => setNw((e.target as HTMLImageElement).naturalWidth) : undefined} />;
            return more > 0 && k === shown - 1 ? <span key={i.no} className="b-more" data-more={'+' + more}>{im}</span> : im;
          })}</div>;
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
      <div className="tl">{posts.length ? posts.map((p) => <TimelineItem key={p.id} p={p} nav={nav} b={c.board} />) : <p className="empty">아직 글이 없습니다.</p>}</div>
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
        )) : !c.featured && <p className="empty">아직 글이 없습니다.</p>}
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
        {c.post.hero && <figure className="ar-hero"><img src={c.post.hero.thumb || c.post.hero.src} alt="" data-zoom={c.post.hero.src} /></figure>}
        <Html className="ar-body" html={c.post.body} />
        {c.post.rest_images.length > 1 && <div className="post-imgs">{c.post.rest_images.slice(1).map((i: Any) => <figure className="pimg" key={i.no}><img src={i.thumb || i.src} alt="" loading="lazy" data-zoom={i.src} /></figure>)}</div>}
      </article>
      <PostActions c={c} nav={nav} />
    </>
  ),
};


/** 기본 board 팩 등록부 (유형 → 화면). 없는 유형은 BBS 로 */
export const BOARDS: Record<string, BoardView> = { bbs, gallery, timeline, article };   // 캐릭터 시트는 D 팩
