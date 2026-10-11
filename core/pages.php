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
        'excerpt' => $p['excerpt'],
        'size' => fmt_bytes((int)$p['content_bytes']),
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
        // 창 도구 줄 (글쓰기 · 게시판 설정): 권한이 없으면 빈 값 → 버튼을 숨김
        'tool_write' => isset($b['write_level']) && can((int)$b['write_level']) ? url('write', ['b' => $b['slug']]) : '',
        'tool_admin' => can(LV_ADMIN) ? url('admin', ['a' => 'boards', 'bo' => $b['slug']]) : '',
    ];
}

/** 목록 한 줄: 기본 정보 + 대표 이미지 + 유형별 꾸밈 */
function post_list_ctx(array $r, string $type, array $opt): array
{
    $imgs = post_images($r);
    $meta = post_meta($r);
    $c = post_row_ctx($r) + [
        'id' => (int)$r['id'], 'images' => images_ctx($imgs), 'thumb' => $imgs[0]['src'] ?? '', 'img_count' => count($imgs),
        'has_more_img' => count($imgs) > 1, 'initial' => mb_substr((string)$r['author_name'], 0, 1),
    ];
    if ($type === 'card') {
        // 카드: 글 보기 화면 없이 카드에 본문을 그대로 (아주 긴 글은 앞부분만), 그 자리에서 수정 · 삭제
        $c['card'] = card_look((int)$r['id'], $meta);
        $text = content_load((int)$r['id']);
        $c['body'] = render_body(strlen($text) > 3000 ? mb_strcut($text, 0, 3000, 'UTF-8') . '…' : $text, $imgs);
        $c['can_edit'] = can_edit_post($r);
        $c['edit_url'] = url('edit', ['id' => $r['id']]);
        $c['csrf'] = $c['can_edit'] ? csrf_token() : '';
    }
    if ($type === 'timeline') {
        // 로드비: 본문을 그 자리에서 읽음 (아주 긴 글은 앞부분만)
        $text = content_load((int)$r['id']);
        $long = strlen($text) > 6000;
        $c['body'] = render_body($long ? mb_strcut($text, 0, 6000, 'UTF-8') . '…' : $text, $imgs);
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
    if ($type === 'character') { page_character($b, null); return; }
    $opt = board_opt($b);
    $per = $type === 'timeline' ? min(10, (int)$b['per_page']) : clamp((int)$b['per_page'], 5, 100);
    $opt['_comment_level'] = (int)$b['comment_level']; $opt['_slug'] = $b['slug'];
    if ($type === 'gallery' || $type === 'card') $per = max($per, 24);
    $total = (int)qval('SELECT COUNT(*) FROM {posts} WHERE board_id = ?', [$b['id']]);
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes, images, meta
                  FROM {posts} WHERE board_id = ? ORDER BY id DESC LIMIT ' . $per . ' OFFSET ' . (($page - 1) * $per), [$b['id']]);
    $start = $total - ($page - 1) * $per;
    $posts = [];
    foreach ($rows as $i => $r) $posts[] = post_list_ctx($r, $type, $opt) + ['no' => $start - $i];
    render_page(board_tpl($type, 'list'), [
        'board' => board_ctx($b, $total),
        'posts' => $posts,
        'featured' => $type === 'article' && $page === 1 && $posts ? $posts[0] : null,
        'others' => $type === 'article' && $page === 1 ? array_slice($posts, 1) : $posts,
        'pager' => pagination($page, $total, $per, ['board', ['b' => $b['slug']]]),
        'next_url' => $page < $last ? url('board', ['b' => $b['slug'], 'p' => $page + 1]) : '',
        'can_write' => can((int)$b['write_level']),
        'write_url' => url('write', ['b' => $b['slug']]),
    ], $b['name']);
}

function page_post(): void
{
    $p = post_by_id(int_get('id'));
    if (!can((int)$p['read_level'])) deny();
    $b = ['id' => $p['board_id'], 'slug' => $p['board_slug'], 'name' => $p['board_name'], 'type' => $p['board_type'], 'opt' => $p['board_opt'],
          'read_level' => $p['read_level'], 'write_level' => $p['write_level']];
    $type = board_type($b);

    // 조회수: 세션 있는 사람은 글당 1회만 집계
    $count = true;
    if (session_boot(false)) {
        $seen = $_SESSION['seen'] ?? [];
        if (isset($seen[$p['id']])) $count = false;
        else { $seen[$p['id']] = 1; $_SESSION['seen'] = array_slice($seen, -200, null, true); }
    }
    if ($count) q('UPDATE {posts} SET views = views + 1 WHERE id = ?', [$p['id']]);
    if ($type === 'character') { page_character($b, $p); return; }

    $text = content_load((int)$p['id']);
    $imgs = post_images($p);
    $refs = body_image_refs($text);
    $all = images_ctx($imgs);
    render_page(board_tpl($type, 'post'), [
        'post' => post_row_ctx($p) + [
            'id' => (int)$p['id'],
            'body' => render_body($text, $imgs),
            'updated' => $p['updated_at'] != $p['created_at'] ? fmt_time($p['updated_at']) : '',
            'chunks' => (int)$p['chunk_count'],
            'images' => $all,
            'hero' => $all[0] ?? null,
            'rest_images' => array_values(array_filter($all, fn($i) => !in_array($i['no'], $refs, true))),
            'card' => $type === 'card' ? card_look((int)$p['id'], post_meta($p)) : null,
        ],
        'board' => board_ctx($b),
        'can_edit' => can_edit_post($p),
        'edit_url' => url('edit', ['id' => $p['id']]),
        'delete_url' => url('delete', ['id' => $p['id']]),
        'csrf' => can_edit_post($p) ? csrf_token() : '',
        'comments' => comments_ctx($p, ['comment_level' => $p['comment_level']]),
    ], $p['title']);
}

/** 캐릭터 게시판: 목록과 글 보기가 같은 화면 (비주얼노벨). $p 가 없으면 첫 캐릭터 */
function page_character(array $b, ?array $p): void
{
    $opt = board_opt($b);
    $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes, images, meta
                  FROM {posts} WHERE board_id = ? ORDER BY id ASC LIMIT 120', [$b['id']]);
    $chars = [];
    $cur = null;
    foreach ($rows as $n => $r) {
        $full = $p ? (int)$r['id'] === (int)$p['id'] : $cur === null;
        $c = character_ctx($r, $opt, $full);
        if ($full) $cur = $c + ['no' => sprintf('%02d', $n + 1)];
        $chars[] = ['id' => $c['id'], 'name' => $c['name'], 'sub' => $c['sub'], 'face' => $c['face'], 'url' => $c['url'], 'on' => $full, 'color' => $c['color']];
    }
    // 화면을 새로 고치지 않고 캐릭터를 바꿀 수 있게 전부 넘김 (소개는 요약만, 전체는 글 주소로)
    $js = [];
    foreach ($rows as $n => $r) {
        $c = character_ctx($r, $opt, false);
        $js[] = ['id' => $c['id'], 'name' => $c['name'], 'sub' => $c['sub'], 'quotes' => array_column($c['quotes'], 'q'), 'tags' => array_column($c['tags'], 't'),
                 'fields' => $c['fields'], 'stand' => $c['stand'], 'face' => $c['face'], 'color' => $c['color'], 'url' => $c['url'], 'excerpt' => $c['excerpt'],
                 'no' => sprintf('%02d', $n + 1), 'edit' => can_edit_post($r + ['user_id' => $r['user_id']]) ? url('edit', ['id' => $r['id']]) : '',
                 'del' => can_edit_post($r + ['user_id' => $r['user_id']]) ? url('delete', ['id' => $r['id']]) : ''];
    }
    render_page(board_tpl('character', 'list'), [
        'board' => board_ctx($b, count($rows)),
        'cur' => $cur,
        'chars' => $chars,
        'js_chars' => json_encode($js, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'posts' => [],
        'can_write' => can((int)$b['write_level']),
        'write_url' => url('write', ['b' => $b['slug']]),
        'can_edit' => $cur ? (bool)(array_values(array_filter($js, fn($x) => $x['id'] === $cur['id']))[0]['edit'] ?? '') : false,
        'edit_url' => $cur ? url('edit', ['id' => $cur['id']]) : '',
        'delete_url' => $cur ? url('delete', ['id' => $cur['id']]) : '',
        'csrf' => array_filter(array_column($js, 'edit')) ? csrf_token() : '',
    ], $cur ? $cur['name'] . ' · ' . $b['name'] : $b['name']);
}

/** 글 입력 검사. 문제 있으면 메시지 */
function post_validate(array $f, bool $guest): ?string
{
    $tl = mb_strlen($f['title']);
    if ($tl < 1 || $tl > 200) return '제목은 1~200자입니다.';
    if (trim($f['content']) === '') return '내용을 입력하세요.';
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
    $opt = board_opt($board);
    $f = ['title' => $post['title'] ?? '', 'content' => '', 'author_name' => ''];
    if ($post) $f['content'] = content_load((int)$post['id']);
    $old = $post ? post_images($post) : [];
    $images = $old;
    $meta = $post ? post_meta($post) : [];
    $error = '';
    if (is_post()) {
        csrf_check();
        $f = ['title' => input('title'), 'content' => input_raw('content'), 'author_name' => input('author_name')];
        // 로드비: 제목 없이 쓰고 저장한 날짜·시간을 제목으로
        if ($type === 'timeline' && $f['title'] === '') $f['title'] = date('Y.m.d H:i');
        $meta = post_meta_from_input($type, $opt);
        $error = post_validate($f, $guest && !$post) ?? '';
        // 도배 제한 (관리자는 제외)
        if (!$error && !can(LV_ADMIN) && !rate_allow('write:' . rate_actor(), 5, 60)) $error = '글을 너무 빠르게 쓰고 있습니다. 잠시 후 다시 시도하세요.';
        if (!$error) {
            $imgErr = null;
            $images = post_images_from_input($opt, $old, $imgErr);
            if ($imgErr) {
                $error = $imgErr;
                post_images_cleanup($images, $old); // 이번에 올라간 것만 지움
                $images = $old;
            }
        }
        if (!$error && in_array($type, ['gallery', 'character'], true) && !$images) $error = '이 게시판은 이미지가 한 장 이상 필요합니다.';
        if (!$error) {
            $id = post_save($post, $board, $f, $images, $meta);
            post_images_cleanup($old, $images);
            // 홈 앱 API: 이동하지 않고 저장한 글 번호만 돌려줌
            if (isset($GLOBALS['ctx_capture'])) { $GLOBALS['ctx_capture'] = ['saved' => $id]; return; }
            redirect(url('post', ['id' => $id]));
        }
    }
    $fields = [];
    foreach ($opt['fields'] as $fd) $fields[] = ['k' => $fd['k'], 'l' => $fd['l'], 'v' => (string)($meta['fields'][$fd['k']] ?? '')];
    $styles = [['value' => 'auto', 'label' => '자동 (글마다 다르게)', 'selected' => ($meta['style'] ?? 'auto') === 'auto']];
    foreach (CARD_STYLES as $k => $l) $styles[] = ['value' => $k, 'label' => $l, 'selected' => ($meta['style'] ?? '') === $k];
    $tones = [['value' => 'auto', 'label' => '자동', 'selected' => ($meta['tone'] ?? 'auto') === 'auto']];
    foreach (CARD_TONES as $k => $l) $tones[] = ['value' => $k, 'label' => $l, 'selected' => ($meta['tone'] ?? '') === $k];
    render_page('write', [
        'form' => $f,
        'error' => $error,
        'is_edit' => (bool)$post,
        'need_name' => $guest && !$post,
        'board' => board_ctx($board) + ['type_icon' => board_types()[$type][1]],
        'action' => $post ? url('edit', ['id' => $post['id']]) : url('write', ['b' => $board['slug']]),
        'max_size' => fmt_bytes(max_post_bytes()),
        'csrf' => csrf_token(),
        'allow_images' => $opt['img'], 'img_max' => $opt['img_max'], 'img_kb' => $opt['img_kb'],
        'images_required' => in_array($type, ['gallery', 'character'], true),
        'old_images' => images_ctx($images),
        'is_card' => $type === 'card', 'card_styles' => $styles, 'card_tones' => $tones,
        'is_character' => $type === 'character',
        'is_timeline' => $type === 'timeline',
        'js_fonts' => json_encode(array_values(array_map(fn($id, $f) => ['id' => $id, 'name' => $f['name'], 'family' => $f['family'], 'langs' => $f['langs'], 'cat' => $f['cat']], array_keys(font_library()), font_library())), JSON_UNESCAPED_UNICODE),
        // 에디터 글꼴 고르기 · 글 블록에서 글꼴이 바로 보이게: 모든 글꼴의 CSS (unicode-range 로 쓰는 글자만 받음)
        'font_assets' => (function () { [$l, $f] = font_preview_assets(); return ['links' => $l, 'faces' => $f]; })(),
        'preview_url' => url('preview'),
        'editor_js' => asset_url('assets/editor.js'),
        'ch' => [
            'sub' => (string)($meta['sub'] ?? ''), 'quotes' => implode("\n", $meta['quotes'] ?? []), 'tags' => implode(', ', $meta['tags'] ?? []),
            'stand' => (int)($meta['stand'] ?? 1), 'face' => (int)($meta['face'] ?? 2), 'color' => (string)($meta['color'] ?? ''), 'fields' => $fields,
        ],
    ], $post ? '글 수정' : '글쓰기');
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
    post_images_cleanup(post_images($p), []);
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
        $error = auth_login(input('username'), (string)($_POST['password'] ?? '')) ?? '';
        if (!$error) redirect(safe_next(input('next')));
        $next = input('next');
    }
    render_page('login', ['error' => $error, 'next' => $next, 'action' => url('login'), 'csrf' => csrf_token()], '로그인');
}

/** 가입 한 번 (페이지·홈 앱 API 공용) → 오류 문구 또는 null. 승인제가 아니면 바로 로그인까지 */
function register_do(array $f): ?string
{
    if (registration_mode() === 'closed') return '지금은 가입을 받지 않아요.';
    if (input('website') !== '') return '가입할 수 없습니다.'; // 봇 함정 칸
    $err = auth_register($f['username'], $f['nickname'], (string)($_POST['password'] ?? ''), (string)($_POST['password2'] ?? ''));
    if ($err) return $err;
    if (registration_mode() !== 'approve') auth_login($f['username'], (string)$_POST['password']);
    return null;
}

function page_register(): void
{
    if (current_user()) redirect('./');
    $error = '';
    $f = ['username' => '', 'nickname' => ''];
    if (is_post()) {
        csrf_check();
        $f = ['username' => input('username'), 'nickname' => input('nickname')];
        $error = register_do($f) ?? '';
        if (!$error) {
            if (registration_mode() === 'approve') {
                flash_set('가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있어요.');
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
    if (!rate_allow('pv:' . rate_actor(), 60, 60)) throw new HttpError('잠시 후 다시 시도하세요.', 429);
    $text = mb_substr(input_raw('content'), 0, 200000);
    $imgs = [];
    foreach (array_slice((array)json_decode((string)($_POST['images'] ?? '[]'), true), 0, 60) as $i => $src) {
        $src = (string)$src;
        $imgs[] = post_img_ok($src) ? ['src' => $src, 'w' => 0, 'h' => 0] : ['src' => 'data:image/gif;base64,R0lGODlhAQABAAAAACw=#new' . $i, 'w' => 0, 'h' => 0];
    }
    header('Content-Type: text/html; charset=utf-8');
    echo '<div class="body">' . render_body($text, $imgs) . '</div>';
}
