<?php
defined('APP') || exit;

// ---------- 공통 ----------

function board_by_slug(string $slug): array
{
    $b = $slug !== '' ? q1('SELECT * FROM {boards} WHERE slug = ?', [$slug]) : null;
    if (!$b) throw new HttpError('게시판을 찾을 수 없습니다.', 404);
    return $b;
}

function post_by_id(int $id): array
{
    $p = $id ? q1('SELECT p.*, b.slug AS board_slug, b.name AS board_name, b.read_level, b.write_level, b.comment_level, b.type AS board_type, b.opt AS board_opt
                   FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE p.id = ?', [$id]) : null;
    if (!$p) throw new HttpError('글을 찾을 수 없습니다.', 404);
    return $p;
}

function can_edit_post(array $p): bool
{
    $u = current_user();
    if (!$u) return false; // 손님 글은 관리자만 수정 (손님 비밀번호 기능은 추후)
    return $u['level'] >= LV_ADMIN || ((int)$p['user_id'] === (int)$u['id']);
}

function post_row_ctx(array $p): array
{
    return [
        'title' => $p['title'],
        'url' => url('post', ['id' => $p['id']]),
        'author' => $p['author_name'],
        'is_guest_post' => !$p['user_id'],
        'date' => fmt_time($p['created_at']),
        'views' => (int)$p['views'],
        'excerpt' => trim((string)preg_replace('~\[/?(?:hl|u2|pa|sq)\]|==~u', '', (string)$p['excerpt'])),   // 예전에 저장된 발췌의 밑줄 효과 표기
        'size' => fmt_bytes((int)$p['content_bytes']),
        'ymd' => date('Y.m.d', (int)$p['created_at']), 'md' => date('m.d', (int)$p['created_at']),
        'no3' => sprintf('%03d', (int)$p['id'] % 1000),
    ];
}

/** 쪽 번호 (최대 10개씩) */
function pagination(int $page, int $total, int $per, array $base): array
{
    $last = max(1, (int)ceil($total / $per));
    $start = (int)(floor(($page - 1) / 10) * 10) + 1;
    $end = min($last, $start + 9);
    $pages = [];
    for ($i = $start; $i <= $end; $i++) {
        $pages[] = ['number' => $i, 'url' => url($base[0], $base[1] + ['p' => $i]), 'current' => $i === $page];
    }
    return [
        'pages' => $pages,
        'prev' => $start > 1 ? url($base[0], $base[1] + ['p' => $start - 1]) : '',
        'next' => $end < $last ? url($base[0], $base[1] + ['p' => $end + 1]) : '',
        'show' => $last > 1,
    ];
}

/** 로그인 후 돌아갈 주소: 내부 쿼리스트링만 허용 (외부 이동 차단) */
function safe_next(string $n): string
{
    return preg_match('~^\?[\w=&%.\-]*$~', $n) ? './' . $n : './';
}

// ---------- 페이지 ----------

// page_home 은 core/home.php

/** 스킨에 board_<유형>.html 같은 템플릿이 있는지 */
function skin_has(string $tpl): bool
{
    foreach (skin_dirs() as $d) if (is_file("$d/$tpl.html")) return true;
    return false;
}

/**
 * 게시판 유형별 화면: 스킨의 boards/<유형>/list.html · post.html.
 * 그 유형에 파일이 없으면 boards/bbs/ 것을 씀 (스킨에 없으면 기본 스킨 것)
 */
function board_tpl(string $type, string $kind): string
{
    foreach ([$type, 'bbs'] as $t) if (skin_has("boards/$t/$kind")) return "boards/$t/$kind";
    return "boards/bbs/$kind";
}

/** 유형별 style.css·script.js 를 붙이는 태그. 스크립트는 assets/board.js 가 [data-board-js] 를 보고 한 번만 불러옴 */
function board_assets(string $type): Html
{
    $h = '';
    foreach (['style.css', 'script.js'] as $f) {
        foreach (skin_dirs() as $d) {
            if (!is_file("$d/boards/$type/$f")) continue;
            $rel = substr($d, strlen(ROOT) + 1) . "/boards/$type/$f";
            $u = h(asset_url($rel));
            $h .= $f === 'style.css' ? '<link rel="stylesheet" href="' . $u . '">' : '<i hidden data-board-js="' . $u . '"></i>';
            break;
        }
    }
    return new Html($h);
}

/** 목록·화면에 공통으로 넘기는 게시판 정보 */
/** 게시판 글꼴: 화면 바깥 틀(.bf-<주소>) 안에서만 글꼴 변수를 덮어씀 → {scope, css, links} 또는 null */
function board_font_ctx(array $b, array $opt): ?array
{
    if (empty($opt['font']['on'])) return null;
    [$vars, $faces, $links] = font_vars($opt['font']['roles'], $opt['font']['order']);
    if ($vars === '') return null;
    $scope = 'bf-' . preg_replace('/[^a-z0-9_-]/', '', (string)$b['slug']);
    // 본문 글꼴은 body 에서 이미 정해져 물려받으므로, 틀에서 다시 정해 줌
    return ['scope' => $scope, 'css' => '.' . $scope . '{' . $vars . 'font-family:var(--f-sans)}' . "\n" . $faces, 'links' => $links];
}

function board_ctx(array $b, int $total = 0): array
{
    $type = board_type($b);
    $opt = board_opt($b);
    return [
        'assets' => board_assets($type),
        'name' => $b['name'], 'slug' => $b['slug'], 'url' => url('board', ['b' => $b['slug']]), 'total' => $total,
        'type' => $type, 'type_name' => board_types()[$type][0], 'mode' => $opt['mode'], 'cols' => $opt['cols'],
        'is_slide' => $opt['mode'] === 'slide',
        'tl_big' => $opt['tl_big'], 'tl_side' => $opt['tl_side'],   // 로드비 그림 배치
        'font' => board_font_ctx($b, $opt),   // 이 게시판만 다른 글꼴 (없으면 null)
        // 창 도구 줄 (글쓰기 · 게시판 설정): 권한이 없으면 빈 값 → 버튼을 숨김
        'write_ok' => isset($b['write_level']) && can((int)$b['write_level']),
        // 팩이 자기 화면에서 쓰게 한 유형(own_write: 일정 관리 · 캐릭터 시트)은 도구 줄 글쓰기를 숨김
        'tool_write' => isset($b['write_level']) && can((int)$b['write_level']) && !board_own_write($type) ? url('write', ['b' => $b['slug']]) : '',
        'tool_admin' => can(LV_ADMIN) ? url('admin', ['a' => 'boards', 'bo' => $b['slug']]) : '',
    ];
}

/** 목록 한 줄: 기본 정보 + 대표 이미지 + 유형별 꾸밈 */
function post_list_ctx(array $r, string $type, array $opt): array
{
    $imgs = post_images($r);
    $meta = post_meta($r);
    $c = post_row_ctx($r) + [
        'id' => (int)$r['id'], 'images' => images_ctx($imgs), 'thumb' => $imgs ? img_thumb($imgs[0]['src'], $imgs[0]['w'], $imgs[0]['h']) : '', 'img_count' => count($imgs),
        'has_more_img' => count($imgs) > 1, 'initial' => mb_substr((string)$r['author_name'], 0, 1),
    ];
    // 팩이 목록에서 본문까지 보여 주는 유형(list_body: 메모 · 방명록 등): 본문을 그대로 (아주 긴 글은 앞부분만)
    if (board_pack_flag($type, 'list_body')) {
        $text = content_load((int)$r['id']);
        $c['body'] = render_body(strlen($text) > 3000 ? mb_strcut($text, 0, 3000, 'UTF-8') . '…' : $text, $imgs, post_html_ok($r, $opt));
        $c['can_edit'] = can_edit_post($r);
        $c['cmt_n'] = (int)qval('SELECT COUNT(*) FROM {comments} WHERE post_id = ? AND deleted = 0', [$r['id']]);   // 카드 모서리의 덧글 수
        // 그 자리에서 펼치는 덧글 (목록 화면으로 돌아오게)
        $c['comments'] = comments_ctx($r, ['comment_level' => $opt['_comment_level'] ?? 1], url('board', ['b' => $opt['_slug'] ?? '']) . '#' . $type . '-' . (int)$r['id']);
        $c['len'] = mb_strlen(trim(preg_replace('/\s+/u', ' ', strip_tags((string)$c['body']))));   // 글 길이 (일기장: 긴 글은 넓은 칸)
        $c['can_edit_url'] = $c['can_edit'] ? url('edit', ['id' => $r['id']]) : '';
        $c['rest_images'] = array_values(array_filter(images_ctx($imgs), fn($i) => !in_array($i['no'], body_image_refs($text), true)));   // 본문에 넣지 않은 사진
    }
    if ($type === 'timeline') {
        // 로드비: 본문을 그 자리에서 읽음 (아주 긴 글은 앞부분만)
        $text = content_load((int)$r['id']);
        $long = strlen($text) > 6000;
        $c['body'] = render_body($long ? mb_strcut($text, 0, 6000, 'UTF-8') . '…' : $text, $imgs, post_html_ok($r, $opt));
        $c['is_long'] = $long;
        $refs = body_image_refs($text);
        $c['rest_images'] = array_values(array_filter(images_ctx($imgs), fn($i) => !in_array($i['no'], $refs, true)));
        $c['img_n'] = min(5, count($c['rest_images']));
        // 그 자리에서 덧글: 목록 화면으로 돌아오게
        $c['comments'] = comments_ctx($r, ['comment_level' => $opt['_comment_level'] ?? 1], url('board', ['b' => $opt['_slug'] ?? '']) . '#tl-' . (int)$r['id']);
        // 그 자리에서 수정·삭제
        $c['can_edit'] = can_edit_post($r);
        $c['edit_url'] = url('edit', ['id' => $r['id']]);
        $c['delete_url'] = url('delete', ['id' => $r['id']]);
        $c['csrf'] = $c['can_edit'] ? csrf_token() : '';
    }
    return $c;
}

function page_board(): void
{
    $b = board_by_slug(input_get('b'));
    if (!can((int)$b['read_level'])) deny();
    $type = board_type($b);
    $opt = board_opt($b);
    $per = $type === 'timeline' ? min(10, (int)$b['per_page']) : clamp((int)$b['per_page'], 5, 100);
    $opt['_comment_level'] = (int)$b['comment_level']; $opt['_slug'] = $b['slug'];
    if ($type === 'gallery') $per = max($per, 24);
    // 검색: 제목 · 요약(본문 앞부분) · 글쓴이
    $q = mb_substr(trim(input_get('q')), 0, 50);
    $where = 'board_id = ?'; $wp = [$b['id']];
    if ($q !== '') {
        $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
        $esc = db_driver() === 'sqlite' ? " ESCAPE '\\'" : '';
        $where .= " AND (title LIKE ?$esc OR excerpt LIKE ?$esc OR author_name LIKE ?$esc)";
        array_push($wp, $like, $like, $like);
    }
    $total = (int)qval("SELECT COUNT(*) FROM {posts} WHERE $where", $wp);
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    // 정렬: 최신순(기본) · 오래된순 · 덧글 많은 순. 쪽 넘김 주소에도 이어 붙임
    $sort = in_array(input_get('s'), ['old', 'cmt'], true) ? input_get('s') : 'new';
    $order = ['new' => 'id DESC', 'old' => 'id ASC',
        'cmt' => '(SELECT COUNT(*) FROM {comments} c WHERE c.post_id = {posts}.id AND c.deleted = 0) DESC, id DESC'][$sort];
    $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes, images, meta
                  FROM {posts} WHERE ' . $where . ' ORDER BY ' . $order . ' LIMIT ' . $per . ' OFFSET ' . (($page - 1) * $per), $wp);
    $off = ($page - 1) * $per;
    $posts = [];
    // 번호: 최신순은 글 번호처럼 큰 수부터, 나머지는 보이는 차례대로
    foreach ($rows as $i => $r) $posts[] = post_list_ctx($r, $type, $opt) + ['no' => $sort === 'new' ? $total - $off - $i : $off + $i + 1];
    $base = ['b' => $b['slug']] + ($sort !== 'new' ? ['s' => $sort] : []) + ($q !== '' ? ['q' => $q] : []);
    // 긴 글: 글마다 발췌를 크게 — 글쓴이가 넣은 밑줄 효과(형광펜 · 괄호 …)만 그대로 보임 (글의 첫 조각만 읽음)
    if ($type === 'bbs') foreach ($posts as $i => $pp) {
        $posts[$i]['ex_html'] = new Html(excerpt_html(content_head((int)$rows[$i]['id'])));
        $posts[$i]['chars'] = number_format(post_chars($rows[$i]));   // 총 글자 수
    }
    render_page(board_tpl($type, 'list'), [
        'board' => board_ctx($b, $total),
        'posts' => $posts,
        'featured' => $type === 'article' && $page === 1 && $posts ? $posts[0] : null,
        'others' => $type === 'article' && $page === 1 ? array_slice($posts, 1) : $posts,
        'pager' => pagination($page, $total, $per, ['board', $base]),
        'next_url' => $page < $last ? url('board', $base + ['p' => $page + 1]) : '',
        'sort' => $sort,
        'q' => $q,
        'can_write' => can((int)$b['write_level']),
        'write_url' => url('write', ['b' => $b['slug']]),
    ], $b['name']);
}

/** 갤러리 글 아래 '다른 글': 이 글보다 앞(오래된) 글 · 뒤(새) 글을 반씩, 모자라면 다른 쪽으로 채워 최신순 */
function gallery_more(array $b, int $id, int $n = 12): array
{
    $cols = 'id, title, author_name, user_id, created_at, views, excerpt, content_bytes, images, meta';
    $old = qall("SELECT $cols FROM {posts} WHERE board_id = ? AND id < ? ORDER BY id DESC LIMIT $n", [$b['id'], $id]);
    $new = qall("SELECT $cols FROM {posts} WHERE board_id = ? AND id > ? ORDER BY id ASC LIMIT $n", [$b['id'], $id]);
    $h = intdiv($n, 2);
    $takeNew = min(count($new), max($h, $n - count($old)));
    $rows = array_merge(array_slice($new, 0, $takeNew), array_slice($old, 0, $n - $takeNew));
    usort($rows, fn($x, $y) => (int)$y['id'] <=> (int)$x['id']);
    $opt = board_opt($b);
    return array_map(fn($r) => post_list_ctx($r, 'gallery', $opt), $rows);
}

/** 본문 글자 수 (표기 글자를 뺀 글, 줄바꿈 제외 · 공백 포함 — 글쓰기 화면의 '공백 포함'과 같음) */
function text_chars(string $text): int
{
    return mb_strlen(str_replace(["\r", "\n"], '', body_plain($text)));
}

/** 글의 글자 수: 저장할 때 meta.chars 에 넣어 둠. 예전 글은 처음 볼 때 한 번 세어 넣음 ($text 를 주면 그걸로) */
function post_chars(array $p, ?string $text = null): int
{
    $m = post_meta($p);
    if (isset($m['chars']) && is_int($m['chars'])) return $m['chars'];
    $m['chars'] = text_chars($text ?? content_load((int)$p['id']));
    q('UPDATE {posts} SET meta = ? WHERE id = ?', [json_encode($m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (int)$p['id']]);
    return $m['chars'];
}

function page_post(): void
{
    $p = post_by_id(int_get('id'));
    if (!can((int)$p['read_level'])) deny();
    $b = ['id' => $p['board_id'], 'slug' => $p['board_slug'], 'name' => $p['board_name'], 'type' => $p['board_type'], 'opt' => $p['board_opt'],
          'read_level' => $p['read_level'], 'write_level' => $p['write_level']];
    $type = board_type($b);
    // 링크 미리보기(OG): 손님도 읽을 수 있는 글만 제목 · 요약 · 대표 그림. 대문 비밀번호가 켜져 있으면 사이트 이름만
    if ((int)$p['read_level'] === 0 && !gate_get()['on']) {
        $im = post_images($p)[0] ?? null;
        $GLOBALS['og'] = ['title' => (string)$p['title'], 'desc' => (string)$p['excerpt'], 'type' => 'article',
                          'img' => $im ? img_thumb($im['src'], $im['w'], $im['h']) : '', 'url' => site_base() . '?r=post&id=' . (int)$p['id']];
    }

    // 조회수: 세션 있는 사람은 글당 1회만 집계
    $count = true;
    if (session_boot(false)) {
        $seen = $_SESSION['seen'] ?? [];
        if (isset($seen[$p['id']])) $count = false;
        else { $seen[$p['id']] = 1; $_SESSION['seen'] = array_slice($seen, -200, null, true); }
    }
    if ($count) q('UPDATE {posts} SET views = views + 1 WHERE id = ?', [$p['id']]);

    $text = content_load((int)$p['id']);
    $imgs = post_images($p);
    $refs = body_image_refs($text);
    $all = images_ctx($imgs);
    render_page(board_tpl($type, 'post'), [
        'post' => post_row_ctx($p) + [
            'id' => (int)$p['id'],
            'src' => (string)(post_meta($p)['src'] ?? ''),   // 긴 글: 본문 아래 추가 텍스트 (출처 · 저자 등)
            'side' => $type === 'bbs' ? side_ctx(post_meta($p)['side'] ?? null) : null,   // 긴 글: 왼쪽 아래 옆 그림
            'chars' => $type === 'bbs' ? number_format(post_chars($p, $text)) : '',   // 긴 글: 총 글자 수
            'body' => render_body($text, $imgs, post_html_ok($p, board_opt($b))),
            'updated' => $p['updated_at'] != $p['created_at'] ? fmt_time($p['updated_at']) : '',
            'chunks' => (int)$p['chunk_count'],
            'images' => $all,
            'has_body' => trim($text) !== '',
            'rest_images' => $rest = array_values(array_filter($all, fn($i) => !in_array($i['no'], $refs, true))),
            'hero' => $rest[0] ?? null,   // 아티클 대표 그림: 본문에 넣지 않은 첫 그림 (본문 그림과 겹치지 않게)
        ],
        'board' => board_ctx($b),
        'can_edit' => can_edit_post($p),
        'edit_url' => url('edit', ['id' => $p['id']]),
        'delete_url' => url('delete', ['id' => $p['id']]),
        'csrf' => can_edit_post($p) ? csrf_token() : '',
        'comments' => comments_ctx($p, ['comment_level' => $p['comment_level']]),
        'more' => $type === 'gallery' ? gallery_more($b, (int)$p['id']) : [],   // 갤러리: 덧글 아래 다른 글
    ], $p['title']);
}

/** 글 입력 검사. 문제 있으면 메시지 */
function post_validate(array $f, bool $guest, bool $emptyOk = false): ?string
{
    $tl = mb_strlen($f['title']);
    if ($tl < 1 || $tl > 200) return '제목은 1~200자입니다.';
    if (!$emptyOk && trim($f['content']) === '') return '내용을 입력해 주십시오.';
    if (strlen($f['content']) > max_post_bytes()) return '글이 너무 깁니다. (최대 ' . fmt_bytes(max_post_bytes()) . ')';
    if ($guest) {
        $nl = mb_strlen($f['author_name']);
        if ($nl < 1 || $nl > 20) return '이름은 1~20자입니다.';
        if (q1('SELECT id FROM {users} WHERE nickname = ?', [$f['author_name']])) return '회원 닉네임과 같은 이름은 쓸 수 없습니다.';
    }
    return null;
}

function post_save(?array $existing, array $board, array $f, array $images = [], array $meta = []): int
{
    return db_tx(function () use ($existing, $board, $f, $images, $meta) {
        $u = current_user();
        $now = time();
        $excerpt = make_excerpt(body_plain($f['content']));
        $ij = json_encode($images, JSON_UNESCAPED_SLASHES);
        $meta['chars'] = text_chars($f['content']);   // 총 글자 수 (긴 글 목록 · 글 보기)
        $mj = json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($existing === null) {
            q('INSERT INTO {posts} (board_id, user_id, author_name, title, excerpt, ip, created_at, updated_at, images, meta)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$board['id'], $u['id'] ?? null, $u['nickname'] ?? $f['author_name'], $f['title'], $excerpt, client_ip(), $now, $now, $ij, $mj]);
            $id = (int)db()->lastInsertId();
        } else {
            $id = (int)$existing['id'];
            q('UPDATE {posts} SET title = ?, excerpt = ?, updated_at = ?, images = ?, meta = ? WHERE id = ?', [$f['title'], $excerpt, $now, $ij, $mj, $id]);
        }
        $chunks = content_save($id, $f['content']);
        q('UPDATE {posts} SET content_bytes = ?, chunk_count = ? WHERE id = ?', [strlen($f['content']), $chunks, $id]);
        return $id;
    });
}

function write_form(array $board, ?array $post): void
{
    $guest = !current_user();
    $type = board_type($board);
    // 팩이 자기 화면에서 쓰는 유형(일정 관리 · 캐릭터 시트): 일반 글쓰기로 고치면 팩 자료(meta)가 지워지므로 막음
    if (board_own_write($type)) throw new HttpError('이 게시판은 게시판 화면 안에서 씁니다.', 400);
    $opt = board_opt($board);
    $f = ['title' => $post['title'] ?? '', 'content' => '', 'author_name' => ''];
    if ($post) $f['content'] = content_load((int)$post['id']);
    $old = $post ? post_images($post) : [];
    $images = $old;
    $meta = $post ? post_meta($post) : [];
    $oldSide = is_array($meta['side'] ?? null) ? $meta['side'] : null;   // 긴 글 옆 그림 (고치기 전)
    $side = $oldSide;
    $error = '';
    if (is_post()) {
        csrf_check();
        $f = ['title' => input('title'), 'content' => input_raw('content'), 'author_name' => input('author_name')];
        // 로드비: 제목 없이 쓰고 저장한 날짜·시간을 제목으로
        if ($type === 'timeline' && $f['title'] === '') $f['title'] = date('Y.m.d H:i');
        $meta = post_meta_from_input($type, $opt);
        $error = ip_block_msg() ?? post_validate($f, $guest && !$post, $type === 'gallery' || $type === 'timeline') ?? '';   // 갤러리 · 로드비: 글 없이 이미지만 가능
        // 도배 제한 (관리자는 제외)
        if (!$error && !can(LV_ADMIN) && !rate_allow('write:' . rate_actor(), 5, 60)) $error = '글을 너무 빠르게 쓰고 있습니다. 잠시 후 다시 시도해 주십시오.';
        if (!$error) {
            $imgErr = null;
            $images = post_images_from_input($opt, $old, $imgErr);
            if ($imgErr) {
                $error = $imgErr;
                post_images_cleanup($images, $old); // 이번에 올라간 것만 지움
                $images = $old;
            }
        }
        // 긴 글 옆 그림: 새로 올리면 바꾸고, '지우기'면 없앰, 아니면 그대로
        if (!$error && $type === 'bbs') {
            $sideErr = null;
            $new = post_image_store($_FILES['side_file'] ?? [], $opt, $sideErr);
            if ($sideErr) $error = $sideErr;
            elseif ($new) $side = $new;
            elseif (input('side_del') === '1') $side = null;
        }
        if ($side) $meta['side'] = $side;
        if (!$error && $type === 'gallery') $images = post_images_info($images);
        if (!$error && $type === 'gallery' && !$images) $error = '이 게시판은 이미지가 한 장 이상 필요합니다.';
        if (!$error) {
            $id = post_save($post, $board, $f, $images, $meta);
            post_images_cleanup($old, $images);
            if ($oldSide) post_images_cleanup([$oldSide], $side ? [$side] : []);
            // 홈 앱 API: 이동하지 않고 저장한 글 번호만 돌려줌
            if (isset($GLOBALS['ctx_capture'])) { $GLOBALS['ctx_capture'] = ['saved' => $id]; return; }
            redirect(url('post', ['id' => $id]));
        }
        if ($side && $side !== $oldSide) { post_images_cleanup([$side], []); $side = $oldSide; }   // 저장 못 함: 이번에 올린 옆 그림은 지움
    }
    render_page('write', [
        'form' => $f + ['src' => (string)($meta['src'] ?? ''), 'side' => side_ctx($oldSide)],
        'is_bbs' => $type === 'bbs',
        'error' => $error,
        'is_edit' => (bool)$post,
        'need_name' => $guest && !$post,
        'board' => board_ctx($board) + ['type_icon' => board_types()[$type][1]],
        'action' => $post ? url('edit', ['id' => $post['id']]) : url('write', ['b' => $board['slug']]),
        'max_size' => fmt_bytes(max_post_bytes()),
        'csrf' => csrf_token(),
        'allow_images' => $opt['img'], 'img_max' => $opt['img_max'], 'img_kb' => $opt['img_kb'],
        // 한 장 = 게시판 설정과 서버 한도 중 작은 쪽, 한 번에 = 서버가 한 요청에 받는 크기 (모든 그림 + 글)
        'img_bytes' => (function () use ($opt) { [$f] = upload_limits(); $b = $opt['img_kb'] * 1024; return $f ? min($b, $f) : $b; })(),
        'post_bytes' => upload_limits()[1],
        'img_size' => fmt_mb((function () use ($opt) { [$f] = upload_limits(); $b = $opt['img_kb'] * 1024; return $f ? min($b, $f) : $b; })()),
        'images_required' => $type === 'gallery',
        'is_gallery' => $type === 'gallery',
        'old_images' => images_ctx($images),
        'is_timeline' => $type === 'timeline',
        'js_fonts' => json_encode(array_values(array_map(fn($id, $f) => ['id' => $id, 'name' => $f['name'], 'family' => $f['family'], 'langs' => $f['langs'], 'cat' => $f['cat']], array_keys(font_library()), font_library())), JSON_UNESCAPED_UNICODE),
        // 에디터 글꼴 고르기 · 글 블록에서 글꼴이 바로 보이게: 모든 글꼴의 CSS (unicode-range 로 쓰는 글자만 받음)
        'font_assets' => (function () { [$l, $f] = font_preview_assets(); return ['links' => $l, 'faces' => $f]; })(),
        'preview_url' => url('preview', ['b' => $board['slug']]),
        'html_ok' => can((int)($opt['html_level'] ?? LV_ADMIN)),   // 에디터 HTML 탭에서 고칠 수 있는지 (게시판 'HTML 작성' 등급)
        'editor_js' => asset_url('assets/editor.js'),
    ],$post ? '글 수정' : '글쓰기');
}
function page_write(): void
{
    $b = board_by_slug(input_get('b'));
    if (!can((int)$b['read_level']) || !can((int)$b['write_level'])) deny();
    write_form($b, null);
}

function page_edit(): void
{
    $p = post_by_id(int_get('id'));
    if (!can_edit_post($p)) deny();
    $b = board_by_slug($p['board_slug']);
    write_form($b, $p);
}

/** 글 지우기 (내용 조각 · 덧글 · 그림 파일까지) */
function post_delete(array $p): void
{
    db_tx(function () use ($p) {
        content_delete((int)$p['id']);
        comments_delete_post((int)$p['id']);
        q('DELETE FROM {posts} WHERE id = ?', [$p['id']]);
    });
    post_images_cleanup(post_files($p), []);
}

function page_delete(): void
{
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    $p = post_by_id(int_get('id'));
    if (!can_edit_post($p)) deny();
    post_delete($p);
    flash_set('글을 삭제했습니다.');
    redirect(url('board', ['b' => $p['board_slug']]));
}

function page_login(): void
{
    if (current_user()) redirect('./');
    $error = '';
    $next = input_get('next');
    if (is_post()) {
        csrf_check();
        $error = auth_login(input('username'), (string)($_POST['password'] ?? ''), login_remember_input()) ?? '';
        if (!$error) redirect(safe_next(input('next')));
        $next = input('next');
    }
    render_page('login', ['error' => $error, 'next' => $next, 'action' => url('login'), 'csrf' => csrf_token()], '로그인');
}

/** 가입 한 번 (페이지·홈 앱 API 공용) → 오류 문구 또는 null. 승인제가 아니면 바로 로그인까지 */
function register_do(array $f): ?string
{
    if (registration_mode() === 'closed') return '지금은 가입을 받지 않습니다.';
    if (input('website') !== '') return '가입할 수 없습니다.'; // 봇 함정 칸
    $err = ip_block_msg() ?? auth_register($f['username'], $f['nickname'], (string)($_POST['password'] ?? ''), (string)($_POST['password2'] ?? ''), (string)($_POST['email'] ?? ''));
    if ($err) return $err;
    if (registration_mode() !== 'approve') auth_login($f['username'], (string)$_POST['password']);
    return null;
}

function page_register(): void
{
    if (current_user()) redirect('./');
    $error = '';
    $f = ['username' => '', 'nickname' => '', 'email' => ''];
    if (is_post()) {
        csrf_check();
        $f = ['username' => input('username'), 'nickname' => input('nickname'), 'email' => input('email')];
        $error = register_do($f) ?? '';
        if (!$error) {
            if (registration_mode() === 'approve') {
                flash_set('가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있습니다.');
                redirect(url('login'));
            }
            flash_set('가입을 환영합니다!');
            redirect('./');
        }
    }
    render_page('register', ['error' => $error, 'form' => $f, 'action' => url('register'), 'csrf' => csrf_token()], '회원가입');
}

function page_logout(): void
{
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    auth_logout();
    redirect('./');
}

/**
 * ./?r=preview — 글쓰기 미리보기 (에디터의 '미리보기'). 본문 표기를 서버와 똑같이 그려서 돌려줌.
 * images = 이미지 주소 목록 (아직 안 올린 새 그림은 'new:번호' → 빈 그림으로 두고 화면에서 바꿔 끼움)
 */
function page_preview(): void
{
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    if (!rate_allow('pv:' . rate_actor(), 60, 60)) throw new HttpError('잠시 후 다시 시도해 주십시오.', 429);
    $text = mb_substr(input_raw('content'), 0, 200000);
    $imgs = [];
    foreach (array_slice((array)json_decode((string)($_POST['images'] ?? '[]'), true), 0, 60) as $i => $src) {
        $src = (string)$src;
        $imgs[] = post_img_ok($src) ? ['src' => $src, 'w' => 0, 'h' => 0] : ['src' => 'data:image/gif;base64,R0lGODlhAQABAAAAACw=#new' . $i, 'w' => 0, 'h' => 0];
    }
    header('Content-Type: text/html; charset=utf-8');
    // 미리보기: 지금 쓰는 사람의 등급이 그 게시판의 HTML 작성 등급 이상인지
    $pb = input_get('b') !== '' ? q1('SELECT * FROM {boards} WHERE slug = ?', [input_get('b')]) : null;
    echo '<div class="body">' . render_body($text, $imgs, can((int)board_opt($pb ?: [])['html_level'])) . '</div>';
}
