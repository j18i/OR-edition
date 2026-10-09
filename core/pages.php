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
    $p = $id ? q1('SELECT p.*, b.slug AS board_slug, b.name AS board_name, b.read_level, b.write_level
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

function page_home(): void
{
    $lv = user_level();
    $boards = [];
    foreach (qall('SELECT * FROM {boards} WHERE read_level <= ? ORDER BY sort, id', [$lv]) as $b) {
        // 목록에는 본문을 절대 불러오지 않음 (트래픽)
        $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes
                      FROM {posts} WHERE board_id = ? ORDER BY id DESC LIMIT 5', [$b['id']]);
        $boards[] = ['name' => $b['name'], 'url' => url('board', ['b' => $b['slug']]), 'posts' => array_map('post_row_ctx', $rows)];
    }
    render_page('home', ['boards' => $boards], '홈');
}

function page_board(): void
{
    $b = board_by_slug(input_get('b'));
    if (!can((int)$b['read_level'])) deny();
    $per = clamp((int)$b['per_page'], 5, 100);
    $total = (int)qval('SELECT COUNT(*) FROM {posts} WHERE board_id = ?', [$b['id']]);
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes
                  FROM {posts} WHERE board_id = ? ORDER BY id DESC LIMIT ' . $per . ' OFFSET ' . (($page - 1) * $per), [$b['id']]);
    $start = $total - ($page - 1) * $per;
    $posts = [];
    foreach ($rows as $i => $r) $posts[] = post_row_ctx($r) + ['no' => $start - $i];
    render_page('board', [
        'board' => ['name' => $b['name'], 'slug' => $b['slug'], 'url' => url('board', ['b' => $b['slug']]), 'total' => $total],
        'posts' => $posts,
        'pager' => pagination($page, $total, $per, ['board', ['b' => $b['slug']]]),
        'can_write' => can((int)$b['write_level']),
        'write_url' => url('write', ['b' => $b['slug']]),
    ], $b['name']);
}

function page_post(): void
{
    $p = post_by_id(int_get('id'));
    if (!can((int)$p['read_level'])) deny();

    // 조회수: 세션 있는 사람은 글당 1회만 집계
    $count = true;
    if (session_boot(false)) {
        $seen = $_SESSION['seen'] ?? [];
        if (isset($seen[$p['id']])) $count = false;
        else { $seen[$p['id']] = 1; $_SESSION['seen'] = array_slice($seen, -200, null, true); }
    }
    if ($count) q('UPDATE {posts} SET views = views + 1 WHERE id = ?', [$p['id']]);

    $text = content_load((int)$p['id']);
    render_page('post', [
        'post' => post_row_ctx($p) + [
            'body' => render_body($text),
            'updated' => $p['updated_at'] != $p['created_at'] ? fmt_time($p['updated_at']) : '',
            'chunks' => (int)$p['chunk_count'],
        ],
        'board' => ['name' => $p['board_name'], 'url' => url('board', ['b' => $p['board_slug']])],
        'can_edit' => can_edit_post($p),
        'edit_url' => url('edit', ['id' => $p['id']]),
        'delete_url' => url('delete', ['id' => $p['id']]),
        'csrf' => can_edit_post($p) ? csrf_token() : '',
    ], $p['title']);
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

function post_save(?array $existing, array $board, array $f): int
{
    return db_tx(function () use ($existing, $board, $f) {
        $u = current_user();
        $now = time();
        $excerpt = make_excerpt($f['content']);
        if ($existing === null) {
            q('INSERT INTO {posts} (board_id, user_id, author_name, title, excerpt, ip, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [$board['id'], $u['id'] ?? null, $u['nickname'] ?? $f['author_name'], $f['title'], $excerpt, client_ip(), $now, $now]);
            $id = (int)db()->lastInsertId();
        } else {
            $id = (int)$existing['id'];
            q('UPDATE {posts} SET title = ?, excerpt = ?, updated_at = ? WHERE id = ?', [$f['title'], $excerpt, $now, $id]);
        }
        $chunks = content_save($id, $f['content']);
        q('UPDATE {posts} SET content_bytes = ?, chunk_count = ? WHERE id = ?', [strlen($f['content']), $chunks, $id]);
        return $id;
    });
}

function write_form(array $board, ?array $post): void
{
    $guest = !current_user();
    $f = ['title' => $post['title'] ?? '', 'content' => '', 'author_name' => ''];
    if ($post) $f['content'] = content_load((int)$post['id']);
    $error = '';
    if (is_post()) {
        csrf_check();
        $f = ['title' => input('title'), 'content' => input_raw('content'), 'author_name' => input('author_name')];
        $error = post_validate($f, $guest && !$post) ?? '';
        if (!$error && !rate_allow('write:' . rate_actor(), 5, 60)) $error = '글을 너무 빠르게 쓰고 있습니다. 잠시 후 다시 시도하세요.';
        if (!$error) {
            $id = post_save($post, $board, $f);
            redirect(url('post', ['id' => $id]));
        }
    }
    render_page('write', [
        'form' => $f,
        'error' => $error,
        'is_edit' => (bool)$post,
        'need_name' => $guest && !$post,
        'board' => ['name' => $board['name'], 'url' => url('board', ['b' => $board['slug']])],
        'action' => $post ? url('edit', ['id' => $post['id']]) : url('write', ['b' => $board['slug']]),
        'max_size' => fmt_bytes(max_post_bytes()),
        'csrf' => csrf_token(),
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

function page_delete(): void
{
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    $p = post_by_id(int_get('id'));
    if (!can_edit_post($p)) deny();
    db_tx(function () use ($p) {
        content_delete((int)$p['id']);
        q('DELETE FROM {posts} WHERE id = ?', [$p['id']]);
    });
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

function page_register(): void
{
    if (current_user()) redirect('./');
    $error = '';
    $f = ['username' => '', 'nickname' => ''];
    if (is_post()) {
        csrf_check();
        $f = ['username' => input('username'), 'nickname' => input('nickname')];
        if (input('website') !== '') {
            $error = '가입할 수 없습니다.'; // 봇 함정 칸
        } else {
            $error = auth_register($f['username'], $f['nickname'], (string)($_POST['password'] ?? ''), (string)($_POST['password2'] ?? '')) ?? '';
        }
        if (!$error) {
            auth_login($f['username'], (string)$_POST['password']);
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
