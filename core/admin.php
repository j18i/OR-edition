<?php
defined('APP') || exit;

/** 탭 => [이름, Phosphor 아이콘, 영문 코드] */
/** 순서: 앞 = 회원 · 게시판 · 메뉴(게시판 바로 뒤) · 디자인, 뒤 = 팩 · 사이트 설정(맨 끝), 나머지는 그 사이 */
const ADMIN_TABS = [
    'users'    => ['회원', 'users-three', 'USERS'],
    'boards'   => ['게시판', 'squares-four', 'BOARDS'],
    'menus'    => ['메뉴', 'list-bullets', 'MENUS'],
    'design'   => ['디자인', 'palette', 'DESIGN'],
    'content'  => ['글 · 덧글', 'files', 'CONTENT'],
    'main'     => ['메인 화면', 'house-line', 'HOME'],
    'music'    => ['음악', 'music-notes', 'MUSIC'],
    'neighbors' => ['이웃', 'rss', 'NEIGHBORS'],
    'visitors' => ['방문자', 'footprints', 'VISITORS'],
    'packs'    => ['팩', 'package', 'PACKS'],
    'settings' => ['사이트 설정', 'gear-six', 'SETTINGS'],
];

/** 입력 오류. 메시지는 사용자에게 그대로 보여줌 */
final class FormError extends RuntimeException {}

/** 관리 저장 (POST): 홈 앱의 관리 화면 · 그리드 편집 칸이 fetch 로 보냄. 화면은 홈 앱이 그림 (주소창 ?r=admin 도 앱이 띄움) */
function page_admin(): void
{
    require_level(LV_ADMIN);
    $a = input_get('a', 'users');
    if (!isset(ADMIN_TABS[$a])) throw new HttpError('없는 메뉴입니다.', 404);
    if (!is_post()) redirect('./');
    csrf_check();
    try {
        $ok = true;
        $msg = ('admin_post_' . $a)();
    } catch (FormError $e) {
        $ok = false;
        $msg = $e->getMessage();
    }
    header('Content-Type: application/json; charset=utf-8');
    // 처리 함수가 더 돌려줄 값이 있으면 $GLOBALS['admin_json'] 에 담음 (예: 올린 그림 주소)
    echo json_encode(['ok' => $ok, 'msg' => $msg] + ($ok ? ($GLOBALS['admin_json'] ?? []) : []), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/* ---------- 홈 앱의 관리 화면 (React) 이 쓰는 JSON API: ./?r=api&a=admin&t=<탭> ----------
   권한·검사는 위의 페이지와 같은 함수(admin_ctx_* · admin_post_*)를 그대로 씀 — 관리자만, 저장은 CSRF 까지.
   비밀값(외부 서버 키 등)은 ctx 에 원문이 없음 (가린 값만) */

/** 관리 화면 틀: 탭 · 기본 토큰(사이트 색을 따르지 않음) · 글꼴 CSS */
function admin_shell(): array
{
    $tabs = [];
    foreach (ADMIN_TABS as $k => [$label, $icon, $code]) $tabs[] = ['key' => $k, 'label' => $label, 'icon' => $icon, 'code' => $code];
    $vars = [];
    foreach (design_default()['colors'] as $k => $v) $vars['--' . $k] = $v;
    return [
        'tabs' => $tabs, 'vars' => $vars, 'version' => ENGINE_VERSION,
        'css' => array_map('asset_url', [FONTS_BUNDLED[FONT_DEFAULT][4], 'assets/vendor/anton/font.css', 'assets/vendor/jetbrains-mono/font.css', 'assets/vendor/dm-sans/font.css']),   // Jersey 10 · Yarndings 12 는 head_assets 가 늘 넣음
        'legacy' => url('admin'),
    ];
}

/** 한 탭의 화면 데이터 (Html 은 글자로) */
function admin_tab_data(string $t): array
{
    $ctx = ('admin_ctx_' . $t)();
    unset($ctx['extra_head']);
    if ($t === 'main') {
        // 앱의 메인 화면 탭은 종류 · 가구 그림만 (배치 편집은 홈 화면에서) → 큰 편집기 자료는 보내지 않음
        foreach (array_keys($ctx) as $k) if (strpos($k, 'js_') === 0) unset($ctx[$k]);
        $ctx['room_base'] = room_get()['base'];
    }
    return api_plain($ctx);
}

function post_int(string $k, int $min, int $max, int $default = 0): int
{
    $v = $_POST[$k] ?? null;
    return is_string($v) && preg_match('/^-?\d+$/', $v) ? clamp((int)$v, $min, $max) : $default;
}

// ---------- 회원 ----------

function admin_ctx_users(): array
{
    $per = 50;
    $search = trim(input_get('q'));
    // 가입 신청(승인 대기)은 위의 따로 칸에, 목록에는 나머지
    $where = 'WHERE is_banned <> ?';
    $params = [REG_PENDING];
    if ($search !== '') {
        $where .= ' AND (username LIKE ? OR nickname LIKE ? OR email LIKE ?)';
        $like = '%' . addcslashes($search, '%_\\') . '%';
        $params = [REG_PENDING, $like, $like, $like];
    }
    $total = (int)qval("SELECT COUNT(*) FROM {users} $where", $params);
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    $rows = qall("SELECT id, username, nickname, email, level, is_banned, created_at, last_login_at FROM {users} $where
                  ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $params);
    $me = (int)current_user()['id'];
    $admins = admin_count();
    // 쓴 글 수: 이 쪽의 회원들만 한 번에 (회원마다 따로 세지 않게)
    $ids = array_map(fn($r) => (int)$r['id'], $rows);
    $posts = [];
    if ($ids) foreach (qall('SELECT user_id, COUNT(*) AS n FROM {posts} WHERE user_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ') GROUP BY user_id', $ids) as $r) $posts[(int)$r['user_id']] = (int)$r['n'];
    $users = [];
    foreach ($rows as $r) {
        $super = (int)$r['level'] >= LV_ADMIN;
        $last = $super && $admins <= 1;   // 하나뿐인 최고 관리자: 고칠 수는 있어도 지우기 · 등급 내리기 · 차단은 못 함
        $users[] = [
            'id' => $r['id'], 'username' => $r['username'], 'nickname' => $r['nickname'], 'email' => (string)($r['email'] ?? ''), 'level' => (int)$r['level'],
            'levels' => level_options((int)$r['level']), 'level_name' => level_name((int)$r['level']),
            'banned' => (int)$r['is_banned'] === 1, 'is_me' => (int)$r['id'] === $me, 'super' => $super, 'last_admin' => $last,
            'lock' => $last ? '최고 관리자가 한 명뿐이라 지울 수 없습니다' : ((int)$r['id'] === $me ? '자기 계정은 여기서 지울 수 없습니다' : ''),
            'joined' => fmt_time($r['created_at']), 'last_login' => fmt_time($r['last_login_at']),
            'posts' => $posts[(int)$r['id']] ?? 0,
        ];
    }
    $pending = array_map(fn($r) => ['id' => $r['id'], 'username' => $r['username'], 'nickname' => $r['nickname'], 'email' => (string)($r['email'] ?? ''), 'joined' => fmt_time($r['created_at'])],
        qall('SELECT id, username, nickname, email, created_at FROM {users} WHERE is_banned = ? ORDER BY id LIMIT 200', [REG_PENDING]));
    return [
        'users' => $users, 'total' => $total, 'q' => $search, 'admins' => $admins, 'levels' => level_options(1),
        'pending' => $pending, 'pending_n' => (int)qval('SELECT COUNT(*) FROM {users} WHERE is_banned = ?', [REG_PENDING]),
        'reg_mode' => registration_mode(), 'reg_label' => ['open' => '무조건 가입', 'approve' => '가입 신청 후 승인', 'closed' => '받지 않음'][registration_mode()] ?? '',
        'pager' => pagination($page, $total, $per, ['admin', ['a' => 'users'] + ($search !== '' ? ['q' => $search] : [])]),
    ];
}

/** 최고 관리자(등급 10, 차단 안 됨) 수 */
function admin_count(): int
{
    return (int)qval('SELECT COUNT(*) FROM {users} WHERE level >= ? AND is_banned = 0', [LV_ADMIN]);
}

function admin_post_users(): string
{
    $do = input('do', 'save');
    // 가입 신청 한꺼번에
    if ($do === 'approve_all') { q('UPDATE {users} SET is_banned = 0 WHERE is_banned = ?', [REG_PENDING]); return '가입 신청을 모두 승인했습니다.'; }
    // 고른 회원 한꺼번에: 등급 바꾸기 · 차단 · 차단 풀기 · 삭제 (본인 · 하나뿐인 최고 관리자는 건너뜀)
    if ($do === 'bulk') {
        $ids = array_values(array_unique(array_filter(array_map('intval', (array)($_POST['ids'] ?? [])))));
        if (!$ids) throw new FormError('고른 회원이 없습니다.');
        $op = input('op');
        if (!in_array($op, ['level', 'ban', 'unban', 'delete'], true)) throw new FormError('할 일을 골라 주십시오.');
        $lv = $op === 'level' ? post_int('level', 1, 10, 0) : 0;
        if ($op === 'level' && !$lv) throw new FormError('등급을 골라 주십시오.');
        $meId = (int)current_user()['id'];
        $n = $skip = 0;
        foreach ($ids as $uid) {
            $u = q1('SELECT id, level, is_banned, avatar FROM {users} WHERE id = ?', [$uid]);
            if (!$u || (int)$u['is_banned'] === REG_PENDING) continue;
            $lastAdmin = (int)$u['level'] >= LV_ADMIN && (int)$u['is_banned'] === 0 && admin_count() <= 1;
            if ($uid === $meId || ($lastAdmin && ($op !== 'level' || $lv < LV_ADMIN) && $op !== 'unban')) { $skip++; continue; }
            // 바꾼 '뒤에' 최고 관리자가 남는지 다시 셈 (동시에 다른 관리자가 바꿔도 마지막 한 명은 남게) — 안 남으면 되돌리고 건너뜀
            try {
                db_tx(function () use ($op, $lv, $uid) {
                    if ($op === 'level') q('UPDATE {users} SET level = ? WHERE id = ?', [$lv, $uid]);
                    elseif ($op === 'ban') q('UPDATE {users} SET is_banned = 1 WHERE id = ?', [$uid]);
                    elseif ($op === 'unban') q('UPDATE {users} SET is_banned = 0 WHERE id = ?', [$uid]);
                    else {
                        q('UPDATE {posts} SET user_id = NULL WHERE user_id = ?', [$uid]);
                        q('UPDATE {comments} SET user_id = NULL WHERE user_id = ?', [$uid]);
                        q('DELETE FROM {users} WHERE id = ?', [$uid]);
                    }
                    if (admin_count() < 1) throw new FormError('last');
                });
            } catch (FormError $e) { $skip++; continue; }
            if ($op === 'delete') avatar_delete($u['avatar']);
            $n++;
        }
        $msg = ['level' => "회원 {$n}명의 등급을 바꿨습니다.", 'ban' => "회원 {$n}명을 차단했습니다.", 'unban' => "회원 {$n}명의 차단을 풀었습니다.", 'delete' => "회원 {$n}명을 지웠습니다."][$op];
        return $msg . ($skip ? " (본인 · 하나뿐인 최고 관리자 {$skip}명은 건너뛰었습니다.)" : '');
    }
    $id = post_int('id', 0, PHP_INT_MAX);
    $u = q1('SELECT id, nickname, email, level, is_banned, pw_ver, avatar FROM {users} WHERE id = ?', [$id]);
    if (!$u) throw new FormError('회원을 찾을 수 없습니다.');
    $me = $id === (int)current_user()['id'];
    $last = (int)$u['level'] >= LV_ADMIN && admin_count() <= 1;
    if ($do === 'approve') { q('UPDATE {users} SET is_banned = 0 WHERE id = ? AND is_banned = ?', [$id, REG_PENDING]); return '가입을 승인했습니다.'; }
    if ($do === 'reject') {
        if (!q1('SELECT id FROM {users} WHERE id = ? AND is_banned = ?', [$id, REG_PENDING])) throw new FormError('승인 대기 회원만 거절할 수 있습니다.');
        q('DELETE FROM {users} WHERE id = ?', [$id]);
        return '가입 신청을 거절했습니다.';
    }
    if ($do === 'delete') {
        if ($me) throw new FormError('자기 계정은 여기서 지울 수 없습니다.');
        if ($last) throw new FormError('최고 관리자가 한 명뿐이라 지울 수 없습니다. 다른 회원을 최고 관리자로 올린 뒤 지워 주십시오.');
        // 쓴 글 · 댓글은 남기고(이름 그대로) 계정과의 연결만 끊음.
        // 지운 '뒤에' 최고 관리자가 남는지 다시 셈 — 두 관리자가 거의 동시에 서로를 지워도(화면이 새로고침 전이라 잠금이 안 보여도) 마지막 한 명은 남음
        db_tx(function () use ($id) {
            q('UPDATE {posts} SET user_id = NULL WHERE user_id = ?', [$id]);
            q('UPDATE {comments} SET user_id = NULL WHERE user_id = ?', [$id]);
            q('DELETE FROM {users} WHERE id = ?', [$id]);
            if (admin_count() < 1) throw new FormError('최고 관리자가 한 명뿐이라 지울 수 없습니다. 다른 회원을 최고 관리자로 올린 뒤 지워 주십시오.');
        });
        avatar_delete($u['avatar']);
        return '회원을 지웠습니다. 쓴 글과 댓글은 이름만 남습니다.';
    }
    // 고치기: 닉네임 · 등급 · 차단 · 새 비밀번호 (자기 등급 · 차단은 그대로)
    $nick = input('nickname');
    if ($nick !== '' && $nick !== $u['nickname']) {
        if ($e = validate_account('valid_name', $nick, str_repeat('x', 8))) throw new FormError($e);
        if (q1('SELECT id FROM {users} WHERE nickname = ? AND id <> ?', [$nick, $id])) throw new FormError('이미 쓰는 닉네임입니다.');
        q('UPDATE {users} SET nickname = ? WHERE id = ?', [$nick, $id]);
    }
    if (isset($_POST['email'])) {
        $em = email_norm(input('email'));
        if ($em !== (string)($u['email'] ?? '')) {
            if ($em !== '' && ($e = email_error($em, $id))) throw new FormError($e);
            q('UPDATE {users} SET email = ? WHERE id = ?', [$em !== '' ? $em : null, $id]);
        }
    }
    if (!$me) {
        $level = post_int('level', 1, 10, (int)$u['level']);
        $banned = isset($_POST['banned']) ? 1 : 0;
        if ($last && ($level < LV_ADMIN || $banned)) throw new FormError('하나뿐인 최고 관리자의 등급을 내리거나 차단할 수 없습니다.');
        q('UPDATE {users} SET level = ?, is_banned = ? WHERE id = ?', [$level, $banned, $id]);
    }
    $pw = (string)($_POST['new_pw'] ?? '');
    if ($pw !== '') {
        if (strlen($pw) < 8 || strlen($pw) > 200) throw new FormError('새 비밀번호는 8자 이상입니다.');
        $ver = (int)$u['pw_ver'] + 1;   // 바꾸면 그 회원의 다른 로그인은 풀림
        $hash = password_hash($pw, PASSWORD_DEFAULT);
        q('UPDATE {users} SET password_hash = ?, pw_ver = ? WHERE id = ?', [$hash, $ver, $id]);
        if ($me) { $_SESSION['pw_ver'] = $ver; remember_set(['id' => $id, 'pw_ver' => $ver, 'password_hash' => $hash], (int)($_SESSION['rem_exp'] ?? 0)); }
        return '저장했습니다. 새 비밀번호를 그 회원에게 알려 주십시오.';
    }
    return '저장했습니다.';
}

// ---------- 게시판 ----------

function admin_ctx_boards(): array
{
    $boards = [];
    foreach (qall('SELECT * FROM {boards} ORDER BY sort, id') as $b) {
        $type = board_type($b);
        $opt = board_opt($b);
        $boards[] = [
            'id' => $b['id'], 'slug' => $b['slug'], 'name' => $b['name'], 'per_page' => $b['per_page'], 'sort' => $b['sort'],
            'types' => board_type_opts($type), 'type_name' => board_types()[$type][0], 'type_icon' => board_types()[$type][1],
            'opt' => $opt + ['fields_text' => implode("\n", array_column($opt['fields'], 'l')), 'is_masonry' => $opt['mode'] === 'masonry'],
            'font' => ['on' => $opt['font']['on']] + font_pick_ctx($opt['font']['roles'], $opt['font']['order']),
            'read_levels' => level_options((int)$b['read_level']),
            'write_levels' => level_options((int)$b['write_level']),
            'comment_levels' => level_options((int)$b['comment_level']),
            'html_levels' => level_options(board_opt($b)['html_level']),
            'posts' => (int)qval('SELECT COUNT(*) FROM {posts} WHERE board_id = ?', [$b['id']]),
            'url' => url('board', ['b' => $b['slug']]),
        ];
    }
    [$upF, $upP] = upload_limits();
    $langOf = array_map(fn($f) => $f['langs'], font_library());   // 글꼴 → 지원 언어 (고르기 목록을 언어별로 묶음)
    [$fl, $ff] = font_preview_assets();   // 글꼴 견본: 모든 글꼴을 원래 이름으로 (디자인 탭과 같은 것)
    return ['font_langs' => $langOf, 'font_fams' => array_map(fn($f) => $f['family'], font_library()), 'font_head' => ['css' => $fl, 'style' => $ff], 'new_font' => ['on' => false] + font_pick_ctx([], 'en-ja-ko'),
        'upload' => ($upF ? fmt_mb($upF) : '제한 없음') . ' · 한 번에 ' . ($upP ? fmt_mb($upP) : '제한 없음'), 'boards' => $boards, 'new_read' => level_options(0), 'new_write' => level_options(1), 'new_comment' => level_options(1), 'new_html' => level_options(LV_ADMIN), 'new_wrap' => [['types' => board_type_opts('bbs'), 'opt' => board_opt([]) + ['fields_text' => implode("\n", array_column(board_opt([])['fields'], 'l')), 'is_masonry' => true]]], 'new_types' => board_type_opts('bbs'), 'new_opt' => board_opt([]) + ['fields_text' => implode("\n", array_column(board_opt([])['fields'], 'l')), 'is_masonry' => true]];
}

function admin_post_boards(): string
{
    // 고른 게시판 한꺼번에: 읽기 · 쓰기 · 덧글 등급 (비운 것은 그대로) · 삭제(글까지)
    if (input('do') === 'bulk') {
        $ids = array_values(array_unique(array_filter(array_map('intval', (array)($_POST['ids'] ?? [])))));
        if (!$ids) throw new FormError('고른 게시판이 없습니다.');
        if (input('op') === 'delete') {
            if (!isset($_POST['confirm'])) throw new FormError('삭제 확인에 체크해 주십시오.');
            db_tx(function () use ($ids) {
                foreach ($ids as $bid) {
                    foreach (qall('SELECT id, images, meta FROM {posts} WHERE board_id = ?', [$bid]) as $p) { content_delete((int)$p['id']); post_images_cleanup(post_files($p), []); }
                    q('DELETE FROM {posts} WHERE board_id = ?', [$bid]);
                    q('DELETE FROM {boards} WHERE id = ?', [$bid]);
                }
            });
            return '게시판 ' . count($ids) . '개와 글을 모두 삭제했습니다.';
        }
        $set = [];
        foreach (['read_level', 'write_level', 'comment_level'] as $k) {
            $v = $_POST[$k] ?? '';
            if (is_string($v) && preg_match('/^\d{1,2}$/', $v)) $set[$k] = clamp((int)$v, 0, 10);
        }
        if (!$set) throw new FormError('바꿀 등급을 골라 주십시오.');
        foreach ($ids as $bid) q('UPDATE {boards} SET ' . implode(', ', array_map(fn($k) => "$k = ?", array_keys($set))) . ' WHERE id = ?', array_merge(array_values($set), [$bid]));
        return '게시판 ' . count($ids) . '개의 등급을 바꿨습니다.';
    }
    $id = post_int('id', 0, PHP_INT_MAX);
    if (input('do') === 'delete') {
        if (!isset($_POST['confirm'])) throw new FormError('삭제 확인에 체크해 주십시오.');
        db_tx(function () use ($id) {
            foreach (qall('SELECT id, images, meta FROM {posts} WHERE board_id = ?', [$id]) as $p) { content_delete((int)$p['id']); post_images_cleanup(post_files($p), []); }
            q('DELETE FROM {posts} WHERE board_id = ?', [$id]);
            q('DELETE FROM {boards} WHERE id = ?', [$id]);
        });
        return '게시판과 글을 모두 삭제했습니다.';
    }
    $slug = strtolower(input('slug'));
    $name = input('name');
    if (!preg_match('/^[a-z0-9_-]{1,30}$/', $slug)) throw new FormError('주소(slug)는 영문 소문자·숫자·-·_ 1~30자입니다.');
    if ($name === '' || mb_strlen($name) > 60) throw new FormError('이름은 1~60자입니다.');
    $dup = q1('SELECT id FROM {boards} WHERE slug = ? AND id <> ?', [$slug, $id]);
    if ($dup) throw new FormError('이미 있는 주소입니다.');
    $type = isset(board_types()[input('type')]) ? input('type') : 'bbs';
    $vals = [$slug, $name, post_int('read_level', 0, 10), post_int('write_level', 0, 10, 1),
        post_int('comment_level', 0, 10, 1), post_int('per_page', 5, 100, 20), post_int('sort', -9999, 9999), $type, board_opt_from_post()];
    if ($id) {
        q('UPDATE {boards} SET slug=?, name=?, read_level=?, write_level=?, comment_level=?, per_page=?, sort=?, type=?, opt=? WHERE id=?', [...$vals, $id]);
    } else {
        q('INSERT INTO {boards} (slug, name, read_level, write_level, comment_level, per_page, sort, type, opt) VALUES (?,?,?,?,?,?,?,?,?)', $vals);
    }
    return '저장했습니다.';
}

function board_type_opts(string $cur): array
{
    $out = [];
    foreach (board_types() as $k => [$name, $icon, $desc, $pack]) $out[] = ['value' => $k, 'label' => $name, 'icon' => $icon, 'desc' => $desc, 'checked' => $k === $cur];
    return $out;
}

// ---------- 메뉴 ----------

function admin_ctx_menus(): array
{
    $menus = [];
    foreach (qall('SELECT * FROM {menus} ORDER BY sort, id') as $m) {
        $menus[] = ['id' => (int)$m['id'], 'label' => $m['label'], 'url' => $m['url'], 'sort' => (int)$m['sort'], 'icon' => (string)($m['icon'] ?? ''), 'min_level' => (int)$m['min_level'],
                    'parent' => (int)($m['parent'] ?? 0), 'folder' => $m['url'] === MENU_FOLDER];
    }
    $boards = [];
    foreach (qall('SELECT slug, name, type FROM {boards} ORDER BY sort, id') as $b) $boards[] = ['name' => $b['name'], 'url' => url('board', ['b' => $b['slug']]), 'icon' => board_types()[board_type($b)][1]];
    return ['menus' => $menus, 'new_levels' => level_options(0), 'board_links' => $boards];
}

/** 메뉴 한 줄 검사 → [label, url, min_level, sort, icon] */
function menu_clean(string $label, string $link, int $lv, int $sort, string $icon): array
{
    $label = trim($label);
    $link = trim($link);
    $icon = strtolower(trim($icon));
    $who = $label !== '' ? "'" . mb_substr($label, 0, 20) . "': " : '';
    if ($label === '' || mb_strlen($label) > 60) throw new FormError('메뉴 이름은 1~60자입니다.');
    if ($link !== MENU_FOLDER && ($link === '' || strlen($link) > 500 || safe_url($link) === '#')) throw new FormError($who . '링크는 ./ 로 시작하는 내부 주소나 http(s) 주소만 됩니다.');
    if ($icon !== '' && !preg_match('/^[a-z0-9\-]{1,40}$/', $icon)) throw new FormError($who . '아이콘 이름은 영문 소문자·숫자·- 만 됩니다. (예: house)');
    return [$label, $link, clamp($lv, 0, 10), clamp($sort, -9999, 9999), $icon];
}

function admin_post_menus(): string
{
    // 모두 저장: 목록 전체(items) + 지울 것(del) 을 한 번에. 고른 메뉴 일괄 수정 · 삭제도 이 길로
    if (input('do') === 'save_all') {
        $items = json_decode((string)($_POST['items'] ?? ''), true);
        if (!is_array($items) || count($items) > 500) throw new FormError('저장할 메뉴를 읽지 못했습니다.');
        $del = array_values(array_unique(array_filter(array_map('intval', (array)($_POST['del'] ?? [])))));
        $rows = []; $parents = [];
        $isFolder = [];
        foreach (qall('SELECT id, url FROM {menus}') as $m) $isFolder[(int)$m['id']] = $m['url'] === MENU_FOLDER;
        foreach ($items as $it) {
            if (!is_array($it)) continue;
            $id = (int)($it['id'] ?? 0);
            if ($id <= 0 || in_array($id, $del, true) || !isset($isFolder[$id])) continue;
            $url = $isFolder[$id] ? MENU_FOLDER : (string)($it['url'] ?? '');   // 폴더는 폴더 그대로
            $rows[$id] = menu_clean((string)($it['label'] ?? ''), $url, (int)($it['min_level'] ?? 0), (int)($it['sort'] ?? 0), (string)($it['icon'] ?? ''));
            $p = (int)($it['parent'] ?? 0);
            $parents[$id] = !$isFolder[$id] && $p && !empty($isFolder[$p]) && !in_array($p, $del, true) ? $p : 0;   // 폴더 안에 폴더는 안 됨
        }
        db_tx(function () use ($rows, $del, $parents) {
            foreach ($del as $id) { q('DELETE FROM {menus} WHERE id = ?', [$id]); q('UPDATE {menus} SET parent = 0 WHERE parent = ?', [$id]); }   // 지운 폴더 안의 메뉴는 위 줄로
            foreach ($rows as $id => $v) q('UPDATE {menus} SET label=?, url=?, min_level=?, sort=?, icon=?, parent=? WHERE id=?', [...$v, $parents[$id], $id]);
        });
        return $del ? '메뉴 ' . count($del) . '개를 삭제하고 저장했습니다.' : '메뉴를 모두 저장했습니다.';
    }
    // 새 폴더: 링크 없이 이름 · 아이콘만 (안에 넣는 것은 목록에서 '폴더' 칸으로)
    if (input('do') === 'add_folder') {
        $vals = menu_clean(input('label'), MENU_FOLDER, post_int('min_level', 0, 10), (int)qval('SELECT COALESCE(MAX(sort), 0) + 1 FROM {menus}'), input('icon') !== '' ? input('icon') : 'folder-simple');
        q('INSERT INTO {menus} (label, url, min_level, sort, icon) VALUES (?,?,?,?,?)', $vals);
        return '폴더를 만들었습니다. 목록의 \'폴더\' 칸에서 안에 넣을 메뉴를 고르십시오.';
    }
    $vals = menu_clean(input('label'), input('url'), post_int('min_level', 0, 10), post_int('sort', -9999, 9999), input('icon'));
    q('INSERT INTO {menus} (label, url, min_level, sort, icon) VALUES (?,?,?,?,?)', $vals);
    return '추가했습니다.';
}

// ---------- 글 · 덧글 (검색 · 한꺼번에 지우기 · 덧글 승인) ----------

/** 관리자 알림: 마지막으로 덧글 목록을 본 뒤 새 덧글 · 승인 대기 덧글 · 가입 신청 */
function admin_alerts(): array
{
    $u = current_user();
    if (!$u || user_level() < LV_ADMIN) return [];
    $key = 'seen_cmt_' . (int)$u['id'];
    $seen = (int)setting($key, '0');
    if (!$seen) { $seen = (int)qval('SELECT MAX(id) FROM {comments}'); if ($seen) setting_set($key, (string)$seen); }   // 처음에는 지금부터 셈
    return [
        'cmt' => (int)qval('SELECT COUNT(*) FROM {comments} WHERE id > ? AND deleted = 0 AND pending = 0 AND (user_id IS NULL OR user_id <> ?)', [$seen, $u['id']]),
        'wait' => (int)qval('SELECT COUNT(*) FROM {comments} WHERE pending = 1'),
        'join' => (int)qval('SELECT COUNT(*) FROM {users} WHERE is_banned = ?', [REG_PENDING]),
    ];
}

function admin_ctx_content(): array
{
    $v = input_get('v') === 'cmts' ? 'cmts' : 'posts';
    $q = mb_substr(trim(input_get('q')), 0, 50);
    $per = 30;
    $boards = array_map(fn($b) => ['value' => $b['slug'], 'label' => $b['name']], qall('SELECT slug, name FROM {boards} ORDER BY sort, id'));
    $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
    $esc = db_driver() === 'sqlite' ? " ESCAPE '\\'" : '';
    $out = ['v' => $v, 'q' => $q, 'boards' => $boards];
    if ($v === 'posts') {
        $where = post_listed_sql('p'); $params = [];   // 캘린더 데코 저장용 글은 빼고
        if ($q !== '') { $where .= " AND (p.title LIKE ?$esc OR p.author_name LIKE ?$esc)"; array_push($params, $like, $like); }
        $b = input_get('b');
        if ($b !== '' && preg_match('/^[a-z0-9_-]{1,30}$/', $b)) { $where .= ' AND b.slug = ?'; $params[] = $b; }
        $total = (int)qval("SELECT COUNT(*) FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE $where", $params);
        $last = max(1, (int)ceil($total / $per));
        $page = clamp(int_get('p', 1), 1, $last);
        $bans = array_column(ip_bans(), 'ip');
        $rows = qall("SELECT p.id, p.title, p.author_name, p.created_at, p.views, p.ip, b.name AS board, (SELECT COUNT(*) FROM {comments} c WHERE c.post_id = p.id AND c.deleted = 0) AS cmts
                      FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE $where ORDER BY p.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $params);
        $out += ['b' => $b, 'total' => $total, 'page' => $page, 'last' => $last, 'posts' => array_map(fn($r) => [
            'id' => (int)$r['id'], 'title' => $r['title'], 'author' => $r['author_name'], 'board' => $r['board'], 'date' => fmt_time($r['created_at']),
            'views' => (int)$r['views'], 'cmts' => (int)$r['cmts'], 'url' => url('post', ['id' => $r['id']]), 'edit' => url('edit', ['id' => $r['id']]),
            'ip' => (string)$r['ip'], 'banned' => in_array((string)$r['ip'], $bans, true),
        ], $rows)];
    } else {
        $u = current_user();
        $key = 'seen_cmt_' . (int)$u['id'];
        $seen = (int)setting($key, '0');
        $where = 'c.deleted = 0'; $params = [];
        if (input_get('f') === 'wait') $where .= ' AND c.pending = 1';
        if ($q !== '') { $where .= " AND (c.body LIKE ?$esc OR c.author_name LIKE ?$esc)"; array_push($params, $like, $like); }
        $total = (int)qval("SELECT COUNT(*) FROM {comments} c WHERE $where", $params);
        $last = max(1, (int)ceil($total / $per));
        $page = clamp(int_get('p', 1), 1, $last);
        $bans = array_column(ip_bans(), 'ip');
        $rows = qall("SELECT c.id, c.post_id, c.author_name, c.user_id, c.body, c.created_at, c.pending, c.ip, p.title FROM {comments} c LEFT JOIN {posts} p ON p.id = c.post_id
                      WHERE $where ORDER BY c.pending DESC, c.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $params);
        $out += ['f' => input_get('f') === 'wait' ? 'wait' : '', 'total' => $total, 'page' => $page, 'last' => $last, 'cmts' => array_map(fn($r) => [
            'id' => (int)$r['id'], 'author' => $r['author_name'], 'guest' => !$r['user_id'], 'body' => mb_substr(preg_replace('/\s+/u', ' ', (string)$r['body']), 0, 120),
            'date' => fmt_time($r['created_at']), 'pending' => (bool)$r['pending'], 'new' => (int)$r['id'] > $seen,
            'post' => (string)($r['title'] ?? ''), 'url' => url('post', ['id' => $r['post_id']]) . '#c' . (int)$r['id'],
            'ip' => (string)$r['ip'], 'banned' => in_array((string)$r['ip'], $bans, true),
        ], $rows)];
        // 덧글 목록을 봤으면 '새 덧글' 알림은 여기까지 읽은 것으로
        $max = (int)qval('SELECT MAX(id) FROM {comments}');
        if ($max > $seen) setting_set($key, (string)$max);
    }
    $out['alerts'] = admin_alerts();
    return $out;
}

function admin_post_content(): string
{
    // 글 · 덧글의 ⋯ 메뉴: 이 IP 차단하기 / 풀기
    if (input('do') === 'ip_ban') return ip_ban_set(input('ip'), true, input('note'));
    if (input('do') === 'ip_unban') return ip_ban_set(input('ip'), false);
    $ids = array_values(array_unique(array_filter(array_map('intval', (array)($_POST['ids'] ?? [])))));
    if (!$ids) throw new FormError('고른 것이 없습니다.');
    $do = input('do');
    if ($do === 'posts_del') {
        if (!isset($_POST['confirm'])) throw new FormError('삭제 확인에 체크해 주십시오.');
        $n = 0;
        foreach ($ids as $id) { try { post_delete(post_by_id($id)); $n++; } catch (HttpError $e) { /* 이미 없음 */ } }
        return "글 {$n}개를 삭제했습니다.";
    }
    if ($do === 'cmts_ok') {
        q('UPDATE {comments} SET pending = 0 WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids);
        return '덧글 ' . count($ids) . '개를 승인했습니다.';
    }
    if ($do === 'cmts_del') {
        $n = 0;
        foreach ($ids as $id) {
            $c = q1('SELECT post_id FROM {comments} WHERE id = ?', [$id]);
            if (!$c) continue;
            try { if (comment_do(post_by_id((int)$c['post_id']), ['do' => 'del', 'cid' => $id])['ok']) $n++; } catch (HttpError $e) { /* 글이 없음 */ }
        }
        return "덧글 {$n}개를 지웠습니다.";
    }
    throw new FormError('알 수 없는 동작입니다.');
}

// ---------- 방문자 (누가 · 어디서 넘어왔는지) · IP 차단 목록 ----------
function admin_ctx_visitors(): array
{
    $per = 100;
    $f = input_get('f');   // 거르기: '' 모두 · 'ext' 다른 사이트에서 넘어온 것만 · 'm' 회원만
    $where = '1 = 1';
    if ($f === 'ext') $where = "ref_host <> ''";
    elseif ($f === 'm') $where = 'user_id IS NOT NULL';
    $total = (int)qval("SELECT COUNT(*) FROM {visits} WHERE $where");
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    $bans = ip_bans();
    $banned = array_column($bans, 'ip');
    $rows = qall("SELECT id, at, ip, user_id, nick, ref_host, ref, path, ua FROM {visits} WHERE $where ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per));
    $day = strtotime('today');
    $top = qall("SELECT ref_host, COUNT(*) AS n FROM {visits} WHERE at >= ? AND ref_host <> '' GROUP BY ref_host ORDER BY n DESC LIMIT 8", [time() - 7 * 86400]);
    return [
        'f' => in_array($f, ['ext', 'm'], true) ? $f : '', 'total' => $total, 'page' => $page, 'last' => $last, 'keep' => VISIT_KEEP_DAYS, 'me' => client_ip(),
        // 방문자 = 같은 사람(같은 IP)은 여러 번 들어와도 1명
        'today' => (int)qval('SELECT COUNT(DISTINCT ip) FROM {visits} WHERE at >= ?', [$day]),
        'yday' => (int)qval('SELECT COUNT(DISTINCT ip) FROM {visits} WHERE at >= ? AND at < ?', [$day - 86400, $day]),
        'week' => (int)qval('SELECT COUNT(DISTINCT ip) FROM {visits} WHERE at >= ?', [$day - 6 * 86400]),
        'top' => array_map(fn($r) => ['host' => $r['ref_host'], 'n' => (int)$r['n']], $top),
        'rows' => array_map(fn($r) => [
            'id' => (int)$r['id'], 'date' => date('m.d H:i', (int)$r['at']), 'ip' => $r['ip'], 'nick' => (string)$r['nick'], 'member' => $r['user_id'] !== null,
            'host' => (string)$r['ref_host'], 'ref' => (string)$r['ref'], 'path' => (string)$r['path'], 'ua' => visit_ua((string)$r['ua']), 'banned' => in_array($r['ip'], $banned, true),
        ], $rows),
        'bans' => array_map(fn($b) => ['ip' => $b['ip'], 'date' => date('Y.m.d', (int)($b['at'] ?? 0)), 'note' => (string)($b['note'] ?? '')], $bans),
    ];
}

function admin_post_visitors(): string
{
    $do = input('do');
    if ($do === 'ip_ban') return ip_ban_set(input('ip'), true, input('note'));
    if ($do === 'ip_unban') return ip_ban_set(input('ip'), false);
    if ($do === 'clear') { q('DELETE FROM {visits}'); return '방문 기록을 모두 지웠습니다.'; }
    throw new FormError('알 수 없는 동작입니다.');
}

// ---------- 이웃 (RSS 내보내기 · 받아오기) ----------

function admin_ctx_neighbors(): array
{
    $on = rss_boards();
    $boards = [];
    foreach (qall('SELECT slug, name, read_level FROM {boards} ORDER BY sort, id') as $b) {
        $boards[] = ['slug' => $b['slug'], 'name' => $b['name'], 'guest' => (int)$b['read_level'] === 0, 'on' => in_array($b['slug'], $on, true)];
    }
    $c = nb_cache();
    $list = [];
    foreach (nb_list() as $n) {
        $f = $c['feeds'][$n['url']] ?? null;
        $list[] = ['name' => $n['name'], 'url' => $n['feed'], 'key' => $n['key'], 'open' => $n['open']] + ['title' => (string)($f['title'] ?? ''), 'ok' => $f ? (bool)$f['ok'] : null, 'err' => (string)($f['err'] ?? ''), 'count' => count((array)($f['items'] ?? []))];
    }
    return ['rss' => rss_url(), 'key' => rss_key(), 'boards' => $boards, 'gate' => gate_get()['on'], 'list' => $list, 'max' => NB_MAX,
            'at' => $c['at'] ? fmt_time($c['at']) : '', 'ttl' => (int)(NB_TTL / 60)];
}

function admin_post_neighbors(): string
{
    if (input('do') === 'refresh') {
        nb_refresh(true);
        return '이웃 새 글을 다시 받았습니다.';
    }
    if (input('do') === 'rekey') {
        rss_key(true);
        return '새 코드를 만들었습니다. 이웃들에게 새 코드를 알려 주어야 계속 받아 갈 수 있습니다.';
    }
    // 내보낼 게시판
    $slugs = array_column(qall('SELECT slug FROM {boards}'), 'slug');
    $pick = array_values(array_intersect($slugs, array_map('strval', (array)($_POST['boards'] ?? []))));
    setting_set('rss_boards', json_encode($pick));
    // 이웃 목록: 주소 + 그 사이트의 16자 코드 (코드가 맞아야 받아 옴). 사이트 주소를 넣으면 그 사이트의 ?r=rss 로
    $items = json_decode((string)($_POST['items'] ?? '[]'), true);
    if (!is_array($items)) throw new FormError('이웃 목록을 읽지 못했습니다.');
    $old = array_column(nb_list(), 'url');
    $out = [];
    foreach (array_slice($items, 0, NB_MAX) as $it) {
        if (!is_array($it)) continue;
        $name = mb_substr(trim((string)($it['name'] ?? '')), 0, 30);
        $who = $name !== '' ? "'$name': " : '';
        $u = trim((string)($it['url'] ?? ''));
        $key = trim((string)($it['key'] ?? ''));
        if ($u === '') continue;
        if (strlen($u) > 500) throw new FormError('주소가 너무 깁니다.');
        if (!preg_match('~^https?://~i', $u)) $u = 'https://' . $u;
        // 코드 없는 피드 (블로그 · 바깥 RSS): 사이트 주소를 넣어도 피드를 찾아서
        if (!empty($it['open'])) {
            if (!in_array($u, $old, true)) {
                $feed = nb_discover($u);
                if ($feed === null) throw new FormError($who . '피드를 찾지 못했습니다. RSS 주소를 직접 넣어 주십시오.');
                $u = $feed;
            }
            if (!in_array($u, array_column($out, 'url'), true)) $out[] = ['name' => $name, 'url' => $u, 'open' => true];
            continue;
        }
        // 코드가 붙은 주소를 통째로 넣었으면 떼어 냄
        if (preg_match('~[?&]key=([A-Za-z0-9]{16})~', $u, $km)) { if ($key === '') $key = $km[1]; $u = preg_replace('~([?&])key=[A-Za-z0-9]*&?~', '$1', $u); $u = rtrim($u, '?&'); }
        if (!preg_match('/^[A-Za-z0-9]{16}$/', $key)) throw new FormError($who . '이웃 사이트의 16자 코드를 넣어 주십시오. (그 사이트의 관리 > 이웃 > 내보내기에 있음)');
        if (!str_contains($u, 'r=rss')) { $p = parse_url($u); $u = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . rtrim(preg_replace('~/[^/]*$~', '/', $p['path'] ?? '/'), '/') . '/?r=rss'; }
        $full = nb_keyed($u, $key);
        if (!in_array($full, $old, true)) {   // 새로 넣거나 바꾼 것만 확인
            if (!nb_url_ok($u)) throw new FormError($who . '주소가 올바르지 않습니다.');
            [$code, $body] = nb_fetch_many([$full], [], 6)[$full];
            if ($code === 403) throw new FormError($who . '코드가 맞지 않습니다. 그 사이트의 코드를 다시 확인해 주십시오.');
            if ($code !== 200 || !nb_parse($body)) throw new FormError($who . '피드를 받지 못했습니다. (HTTP ' . $code . ') 주소를 확인해 주십시오.');
        }
        if (in_array($full, array_map(fn($o) => nb_keyed($o['url'], $o['key'] ?? ''), $out), true)) continue;
        $out[] = ['name' => $name, 'url' => $u, 'key' => $key];
    }
    setting_set('neighbors', json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    if ($out) nb_refresh(true);
    return '저장했습니다.';
}

// ---------- 사이트 설정 ----------

function admin_ctx_settings(): array
{
    $names = [];
    foreach (level_names() as $lv => $n) $names[] = ['level' => $lv, 'name' => $n];
    $skins = [];
    foreach (glob(ROOT . '/skins/*', GLOB_ONLYDIR) ?: [] as $d) {
        $s = basename($d);
        if (preg_match('/^[a-z0-9_-]{1,40}$/', $s)) $skins[] = ['value' => $s, 'label' => $s, 'selected' => $s === skin_name()];
    }
    return [
        'site_title' => setting('site_title', ''),
        'allow_index' => setting('allow_index', '0') === '1',
        'perf_pause' => choice_opts(PERF_PAUSE, perf_pause()),
        'reg_opts' => choice_opts(['open' => '무조건 가입', 'approve' => '가입 신청 후 승인', 'closed' => '받지 않음'], registration_mode()),
        'default_levels' => level_options(clamp((int)setting('default_level', '1'), 1, 9), 1, 9),
        'level_names' => $names,
        'skins' => $skins,
        'app_icon' => setting('app_icon', '') !== '', 'app_icon_name' => (string)setting('app_icon', ''), 'app_icon_url' => app_icon_url(), 'app_short' => setting('app_short', ''),
        'live_on' => setting('live_on', '0') === '1', 'live_url' => setting('live_url', ''),
        'live_key_set' => setting('live_key', '') !== '', 'live_key_mask' => live_key_mask(),
        'live_anon' => (string)setting('live_anon', ''), 'msg_on' => setting('msg_on', '0') === '1', 'msg_sql' => msg_setup_sql(),
        // 대문 비밀번호: 비밀번호(해시도)는 보내지 않고 정해져 있는지만
        'gate_on' => gate_get()['on'], 'gate_set' => gate_get()['hash'] !== '', 'gate_hint' => gate_get()['hint'],
        'backup' => ['zip' => class_exists('ZipArchive'), 'url' => url('backup'), 'csrf' => csrf_token(), 'max' => ini_get('upload_max_filesize'),
                     'uploads' => fmt_bytes(dir_bytes(ROOT . '/assets/uploads'))],
    ];
}

function admin_post_settings(): string
{
    // 백업 복원: 지금 상태를 먼저 data/backup 에 남기고 표를 모두 바꿈
    if (input('do') === 'restore') {
        if (!isset($_POST['confirm'])) throw new FormError('복원 확인에 체크해 주십시오.');
        $msg = backup_restore($_FILES['backup'] ?? []);
        backup_prune();
        return $msg;
    }
    // 올린 그림 정리 (촬영 위치 · 그림 프로그램이 붙인 부가 정보)
    if (input('do') === 'png_clean') {
        [$n, $b] = png_strip_dir(ROOT . '/assets/uploads');
        return $n ? "그림 {$n}개에서 " . fmt_bytes($b) . '를 줄였습니다. (촬영 위치 등 부가 정보)' : '정리할 그림이 없습니다.';
    }
    // 외부 서버(라이브 기능) 연결 확인: 저장하지 않고 지금 칸의 주소·키(비우면 저장된 키)로
    if (input('do') === 'live_test') {
        $url = live_url_clean(input('live_url'));
        if ($url === null) throw new FormError('서버 주소를 https://… 로 입력해 주십시오.');
        $key = (string)($_POST['live_key'] ?? '') !== '' ? (string)$_POST['live_key'] : (string)setting('live_key', '');
        return live_is_supabase($url) ? live_ping_supabase($url, $key) : live_ping($url, $key);
    }
    $title = input('site_title');
    if ($title === '' || mb_strlen($title) > 100) throw new FormError('사이트 이름은 1~100자입니다.');
    $names = $_POST['level_names'] ?? [];
    $clean = [];
    for ($i = 0; $i <= 10; $i++) {
        $v = is_array($names) && isset($names[$i]) && is_string($names[$i]) ? trim($names[$i]) : '';
        $clean[$i] = mb_substr($v, 0, 20);
    }
    $skin = input('skin');
    if (!preg_match('/^[a-z0-9_-]{1,40}$/', $skin) || !is_dir(ROOT . "/skins/$skin")) $skin = 'default';
    setting_set('site_title', $title);
    $reg = input('registration');
    if (in_array($reg, ['open', 'approve', 'closed'], true)) setting_set('registration', $reg);
    setting_set('default_level', (string)post_int('default_level', 1, 9, 1));
    setting_set('level_names', json_encode($clean, JSON_UNESCAPED_UNICODE));
    setting_set('skin', $skin);
    setting_set('allow_index', ($_POST['allow_index'] ?? '') === '1' ? '1' : '0');   // 검색 엔진에 보이기 (기본 끔)
    if (isset(PERF_PAUSE[input('perf_pause')])) setting_set('perf_pause', input('perf_pause'));   // 성능: 창이 떠 있을 때 메인 화면 멈춤

    // 앱 설치 (PWA): 아이콘 · 짧은 이름
    if (!empty($_POST['app_icon_del'])) setting_set('app_icon', '');
    $ic = $_FILES['app_icon'] ?? null;
    if ($ic && ($ic['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
        $info = @getimagesize($ic['tmp_name']);
        if (!$info || $info[0] !== $info[1] || $info[0] < 192) throw new FormError('앱 아이콘은 정사각형 PNG, 192px 이상이어야 합니다.');
        setting_set('app_icon', admin_upload_file($ic, 'app', 1024, 1024, [IMAGETYPE_PNG => 'png']));
    }
    setting_set('app_short', mb_substr(input('app_short'), 0, 12));

    // 외부 서버(라이브 기능, 선택): 키는 비워 두면 그대로
    $lu = trim(input('live_url'));
    $clean = $lu === '' ? '' : live_url_clean($lu);
    if ($clean === null) throw new FormError('외부 서버 주소를 https://… 로 입력해 주십시오.');
    setting_set('live_url', $clean);
    if (!empty($_POST['live_key_del'])) setting_set('live_key', '');
    $key = (string)($_POST['live_key'] ?? '');
    if ($key !== '') {
        if (strlen($key) > 500 || preg_match('/\s/', $key)) throw new FormError('API 키에 공백이 있거나 너무 깁니다.');
        setting_set('live_key', $key);
    }
    $anon = trim(input('live_anon'));
    if (strlen($anon) > 500 || preg_match('/\s/', $anon)) throw new FormError('공개 키에 공백이 있거나 너무 깁니다.');
    if ($anon !== '' && (str_starts_with($anon, 'sb_secret_') || $anon === (string)setting('live_key', ''))) throw new FormError('공개 키 칸에는 관리 키가 아닌 공개 키(anon · publishable)를 넣어 주십시오. 공개 키는 방문자 브라우저에 보입니다.');
    setting_set('live_anon', $anon);
    setting_set('live_on', !empty($_POST['live_on']) && $clean !== '' ? '1' : '0');
    setting_set('msg_on', !empty($_POST['msg_on']) ? '1' : '0');

    // 대문 비밀번호: 새로 넣을 때만 바뀜 (비우면 그대로)
    $g = gate_get();
    $gp = (string)($_POST['gate_pw'] ?? '');
    if ($gp !== '') {
        if (mb_strlen($gp) < 4 || strlen($gp) > 200) throw new FormError('대문 비밀번호는 4자 이상입니다.');
        if ($gp !== (string)($_POST['gate_pw2'] ?? '')) throw new FormError('대문 비밀번호 확인이 맞지 않습니다.');
        $g['hash'] = password_hash($gp, PASSWORD_DEFAULT);
    }
    $g['on'] = !empty($_POST['gate_on']);
    if ($g['on'] && $g['hash'] === '') throw new FormError('대문 비밀번호를 켜려면 비밀번호를 정해 주십시오.');
    $g['hint'] = trim(str_replace(["\r", "\n"], ' ', input('gate_hint')));
    gate_set($g);
    return '저장했습니다.';
}

// ---------- 디자인 ----------

/** 라디오 묶음용 옵션 */
function choice_opts(array $opts, string $cur): array
{
    $out = [];
    foreach ($opts as $v => $label) $out[] = ['value' => (string)$v, 'label' => $label, 'checked' => (string)$v === $cur];
    return $out;
}

function admin_ctx_design(): array
{
    $d = design_get();
    $lib = font_library();

    $base = [];
    $btnRows = [];
    foreach (DESIGN_BASE as $k => [$label, $hint, $type, $opt, , $unit]) {
        // 버튼 반응(마우스오버·전송)은 애니메이션 칸에서
        if ($k === 'button' || $k === 'hover') { $btnRows[] = ['key' => $k, 'label' => $label, 'hint' => $hint, 'options' => choice_opts($opt, (string)$d['base'][$k])]; continue; }
        $row = ['key' => $k, 'label' => $label, 'hint' => $hint, 'unit' => $unit, 'value' => (string)$d['base'][$k], 'is_range' => $type === 'range'];
        $row['is_image'] = $type === 'image';
        if ($type === 'range') $row += ['min' => $opt[0], 'max' => $opt[1], 'step' => $opt[2]];
        elseif ($type === 'image') $row['src'] = design_img_src('bg', $d['base'][$k]);
        else $row['options'] = choice_opts($opt, (string)$d['base'][$k]);
        $base[] = $row;
    }

    $colors = [];
    $n = 0;
    foreach (DESIGN_COLORS as $k => [$label, $hint]) {
        $colors[] = ['key' => $k, 'label' => $label, 'hint' => $hint, 'value' => $d['colors'][$k], 'no' => sprintf('%02d', ++$n)];
    }
    $palettes = [];
    foreach (design_palettes() as $id => [$name, $c]) {
        $palettes[] = ['name' => $name, 'json' => json_encode($c), 'swatches' => array_values($c), 'mine' => false];
    }
    foreach (color_presets() as $p) {
        $palettes[] = ['name' => $p['name'], 'json' => json_encode($p['colors']), 'swatches' => array_values($p['colors']), 'mine' => true, 'del' => 'color_del:' . $p['id']];
    }

    // 폰트 선택지: 출처 → 이름 순
    $srcLabel = ['bundle' => '내장', 'folder' => '폴더', 'url' => 'URL'];
    $sorted = $lib;
    uasort($sorted, fn($a, $b) => [array_search($a['source'], array_keys($srcLabel)), $a['name']] <=> [array_search($b['source'], array_keys($srcLabel)), $b['name']]);
    $roles = [];
    foreach (FONT_ROLES as $r => [$label, $var, $hint]) {
        $slots = [];
        foreach (FONT_LANGS as $l => $ll) {
            $cur = $d['fonts']['roles'][$r][$l];
            $opts = [['value' => '', 'label' => '— 비움 (다른 언어 폰트 사용)', 'selected' => $cur === '']];
            foreach ($sorted as $id => $f) {
                $mark = in_array($l, $f['langs'], true) ? '' : ' (글자 없음 주의)';
                $opts[] = ['value' => $id, 'label' => "[{$srcLabel[$f['source']]}] {$f['name']}$mark", 'selected' => $id === $cur];
            }
            $slots[] = ['lang' => $l, 'lang_label' => $ll, 'role' => $r, 'options' => $opts];
        }
        $roles[] = ['key' => $r, 'label' => $label, 'var' => $var, 'hint' => $hint, 'slots' => $slots];
    }
    // '전체' 줄: 고르면 네 역할의 같은 언어 칸이 한 번에 바뀜 (화면에서만 쓰는 값)
    $all = [];
    foreach (FONT_LANGS as $l => $ll) {
        $opts = [['value' => '__keep', 'label' => '— 역할별로 따로', 'selected' => true], ['value' => '', 'label' => '— 비움 (다른 언어 폰트 사용)', 'selected' => false]];
        foreach ($sorted as $id => $f) {
            $mark = in_array($l, $f['langs'], true) ? '' : ' (글자 없음 주의)';
            $opts[] = ['value' => $id, 'label' => "[{$srcLabel[$f['source']]}] {$f['name']}$mark", 'selected' => false];
        }
        $all[] = ['lang' => $l, 'lang_label' => $ll, 'options' => $opts];
    }
    $library = [];
    foreach ($sorted as $id => $f) {
        $library[] = [
            'id' => $id, 'name' => $f['name'], 'family' => $f['family'], 'source' => $srcLabel[$f['source']],
            'langs' => strtoupper(implode(' · ', $f['langs'])), 'cat' => FONT_CATS[$f['cat']] ?? '기타',
            'license' => $f['license'], 'can_delete' => $f['source'] === 'url', 'del' => 'font_del:' . substr($id, 4),
        ];
    }

    $themes = [];
    foreach (design_themes() as $id => [$name, $desc, $data, $packId]) {
        $pkName = $packId !== 'base-design' && ($pk = pack_get($packId)) ? $pk['name'] : '';   // 팩 이름은 설명 위에 따로 (◆ A 팩: …)
        unset($data['theme']['music']);   // 테마 세트를 적용해도 뮤직 플레이어 설정은 그대로
        $themes[] = ['name' => $name, 'desc' => $desc, 'pack' => $pkName, 'json' => json_encode($data), 'swatches' => array_values($data['colors']), 'mine' => false];
    }
    foreach (design_presets() as $p) {
        $themes[] = ['name' => $p['name'], 'desc' => '내 프리셋', 'json' => json_encode($p['data']), 'swatches' => array_values($p['data']['colors']),
                     'mine' => true, 'del' => 'preset_del:' . $p['id']];
    }

    $menu = [];
    foreach (DESIGN_MENU as $k => [$label, $opt]) $menu[] = ['key' => $k, 'label' => $label, 'options' => choice_opts($k === 'style' ? design_menu_styles() : $opt, $d['theme']['menu'][$k])];
    $modal = choice_opts(DESIGN_MODAL, design_modal());
    $main = [];
    foreach (DESIGN_MAIN as $k => [$label, $opt]) $main[] = ['key' => $k, 'label' => $label, 'options' => choice_opts($opt, $d['theme']['main'][$k])];
    $motions = [];
    foreach (DESIGN_MOTIONS as $k => [$name, $desc, $vars]) {
        $style = '';
        foreach ($vars as $vk => $vv) if ($vk !== 'ani-k') $style .= "--$vk:$vv;";
        $motions[] = ['key' => $k, 'name' => $name, 'desc' => $desc, 'style' => $style, 'checked' => $k === $d['theme']['motion']];
    }

    $looks = [];
    $panels = [];
    $partCss = array_values(array_filter(array_map(fn($x) => $x['css'], pack_design_parts('menus'))));   // 팩 메뉴 모양 미리보기
    foreach (design_panels() as $k => [$name, $desc, $pcss, $pu]) {
        $panels[] = ['key' => $k, 'cls' => effect_class($k), 'name' => $name, 'desc' => $desc, 'pack' => strpos($k, '.') ? (pack_get(explode('.', $k)[0])['name'] ?? '') : '', 'checked' => $k === $d['theme']['panel'],
            'vars' => preg_match('/\{(.*)\}/s', $pcss, $pm) ? $pm[1] : ''];   // 미리보기에 그대로 (--pn-bg · --pn-blur)
        if ($pu) $partCss[] = $pu;
    }
    $buttons = [];
    foreach (design_buttons() as $k => [$name, $desc, $bcss, $bu]) {
        $buttons[] = ['key' => $k, 'cls' => effect_class($k), 'name' => $name, 'desc' => $desc, 'pack' => strpos($k, '.') ? (pack_get(explode('.', $k)[0])['name'] ?? '') : '', 'checked' => $k === $d['theme']['button'],
            'vars' => preg_match('/\{(.*)\}/s', $bcss, $pm) ? $pm[1] : ''];
        if ($bu) $partCss[] = $bu;
    }
    $lookBg = design_img_src('bg', $d['base']['bg_img']);
    $fxl = effect_list();
    foreach (design_looks() as $k => [$name, $desc]) {
        $pk = isset($fxl[$k]) && $fxl[$k]['pack'] !== 'base-effects' ? pack_get($fxl[$k]['pack']) : null;
        $looks[] = ['key' => $k, 'cls' => effect_class($k), 'name' => $name, 'desc' => $desc, 'pack' => $pk ? $pk['name'] : '', 'checked' => $k === $d['theme']['look'], 'look_bg' => $lookBg,
            'options' => $fxl[$k]['options'] ?? []];
    }
    $mu = $d['theme']['music'];
    $music = [
        'on' => $mu['on'] === '1', 'shuffle' => $mu['shuffle'] === '1', 'ambient' => $mu['ambient'] === '1',
        // 환경음: 소리마다 이름 · 아이콘 · 파일 (음량 막대 + 미리 듣기)
        'ambs' => array_map(fn($k, $s) => ['id' => $k, 'name' => $s[0], 'icon' => $s[1], 'src' => asset_url('assets/sounds/' . $s[2])], array_keys(AMBIENT_SOUNDS), AMBIENT_SOUNDS),
        'list_url' => $mu['video'] !== '' ? 'https://www.youtube.com/watch?v=' . $mu['video'] . ($mu['list'] !== '' ? '&list=' . $mu['list'] : '')
            : ($mu['list'] !== '' ? 'https://www.youtube.com/playlist?list=' . $mu['list'] : ''),
        'corners' => choice_opts(DESIGN_MUSIC_CORNERS, $mu['corner']),
        'skins' => array_map(fn($k) => ['key' => $k, 'name' => DESIGN_MUSIC[$k][0], 'desc' => DESIGN_MUSIC[$k][1], 'checked' => $k === $mu['skin'], 'face' => new Html(MUSIC_FACES[$k])], array_keys(DESIGN_MUSIC)),
    ];
    $extra_music = '<link rel="stylesheet" href="' . h(asset_url('assets/music.css')) . '">'
        // 화면 효과 미리보기: 사이트와 같은 효과(켜진 효과 팩 전부)를 작은 상자 안에서 실제로 돌림
        . (function () {
            $css = $js = [];
            foreach (effect_list() as $e) { $css = array_merge($css, $e['css']); $js = array_merge($js, $e['js']); }
            return implode('', array_map(fn($u) => '<link rel="stylesheet" href="' . h($u) . '">', array_unique($css)))
                . '<script src="' . h(asset_url('assets/fx.js')) . '" defer></script>'
                . implode('', array_map(fn($u) => '<script src="' . h($u) . '" defer></script>', array_unique($js)));
        })();
    // 로고 (이미지 또는 꾸민 글자)
    $lg = $d['theme']['logo'];
    $logo = $lg + [
        'src' => $lg['img'] !== '' && design_logo_ok($lg['img']) ? design_img_src('logo', $lg['img']) : '',
        'fonts' => array_merge([['value' => '', 'label' => '제목 글꼴 그대로', 'selected' => $lg['font'] === '']],
            array_map(fn($id) => ['value' => $id, 'label' => $lib[$id]['name'], 'selected' => $lg['font'] === $id], array_keys($lib))),
        'preview' => new Html('<span class="logo-t" style="' . h(design_logo_ctx()['style'] ?? '') . '">'
            . implode('', array_map(fn($x) => '<span>' . h($x['t']) . '</span>', design_logo_ctx()['lines'] ?? [])) . '</span>'),
    ];

    $fam = [];
    foreach ($lib as $id => $f) $fam[$id] = $f['family'];
    $mv = [];
    foreach (DESIGN_MOTIONS as $k => [, , $vars]) $mv[$k] = $vars;
    [$links, $faces] = font_preview_assets();
    // 홈 앱 관리 화면(React)이 붙일 것들: 글꼴 미리보기 · 아이콘 굵기 · 뮤직 플레이어 모양 · 화면 효과 미리보기
    $fxCss = $fxJs = [];
    foreach (effect_list() as $e) { $fxCss = array_merge($fxCss, $e['css']); $fxJs = array_merge($fxJs, $e['js']); }
    $head = [
        'css' => array_values(array_unique(array_merge($links, array_map(fn($w) => asset_url("assets/vendor/phosphor/$w/style.css"), ['thin', 'light', 'bold', 'fill']),
            [asset_url('assets/music.css')], $fxCss, $partCss))),
        'js' => array_values(array_unique(array_merge([asset_url('assets/fx.js')], $fxJs))),
        'style' => $faces,
    ];
    $extra = '';
    foreach ($links as $l) $extra .= '<link rel="stylesheet" href="' . h($l) . '">' . "\n";
    foreach (['light', 'bold', 'fill'] as $w) $extra .= '<link rel="stylesheet" href="' . h(asset_url("assets/vendor/phosphor/$w/style.css")) . '">' . "\n";
    if ($faces !== '') $extra .= "<style>$faces</style>\n";
    $extra .= $extra_music . "\n";

    return [
        'base_rows' => $base, 'btn_rows' => array_reverse($btnRows), 'colors' => $colors, 'palettes' => $palettes, 'ani' => $d['ani'], 'ani_max' => DESIGN_ANI_MAX,
        'order_opts' => choice_opts(['en-ja-ko' => '영문 → 일문 → 한글', 'en-ko-ja' => '영문 → 한글 → 일문'], $d['fonts']['order']),
        'roles' => $roles, 'font_all' => $all, 'library' => $library, 'library_count' => count($library),
        'font_cats' => choice_opts(FONT_CATS, 'etc'),
        'design_pack' => $d['theme']['pack'],
        'themes' => $themes, 'menu' => $menu, 'menu_fit' => ['rules' => DESIGN_MENU_FIT, 'order' => DESIGN_MENU_ORDER, 'def' => array_map(fn($x) => $x[2], DESIGN_MENU)], 'main' => $main, 'motions' => $motions, 'looks' => $looks, 'panels' => $panels, 'buttons' => $buttons, 'music' => $music, 'logo' => $logo, 'modal' => $modal,
        'js_current' => json_encode($d), 'js_fonts' => json_encode($fam), 'js_motions' => json_encode($mv),
        'current' => $d, 'fams' => $fam, 'motion_vars' => $mv, 'head' => $head, 'site_title' => (string)setting('site_title', ''),
        'extra_head' => new Html($extra),
        'preset_max' => DESIGN_PRESET_MAX,
    ];
}

/** 폼 값 → 디자인 배열 */
function design_from_post(bool $strict): array
{
    $p = fn($k) => isset($_POST[$k]) && is_array($_POST[$k]) ? $_POST[$k] : [];
    $d = design_normalize([
        'colors' => $p('colors'), 'ani' => $_POST['ani'] ?? null, 'base' => $p('base'),
        'fonts' => $p('fonts'), 'theme' => $p('theme'),
    ], $strict);
    // 디자인 탭은 플레이어의 모양 · 위치만 고침 — 켜기 · 재생 목록 · 환경음은 음악 탭의 값 그대로
    $d['theme']['music'] = ['skin' => $d['theme']['music']['skin'], 'corner' => $d['theme']['music']['corner']] + design_get(true)['theme']['music'];
    return $d;
}

/* ---------- 음악: 켜기 · 유튜브 재생 목록 · 섞어 재생 · 환경음(처음 음량) — 모양 · 위치는 디자인 탭 ---------- */
function admin_ctx_music(): array
{
    $mu = design_get(true)['theme']['music'];
    return [
        'on' => $mu['on'] === '1', 'shuffle' => $mu['shuffle'] === '1', 'ambient' => $mu['ambient'] === '1',
        'list_url' => $mu['video'] !== '' ? 'https://www.youtube.com/watch?v=' . $mu['video'] . ($mu['list'] !== '' ? '&list=' . $mu['list'] : '')
            : ($mu['list'] !== '' ? 'https://www.youtube.com/playlist?list=' . $mu['list'] : ''),
        'amb' => $mu['amb'],
        'ambs' => array_map(fn($k, $s) => ['id' => $k, 'name' => $s[0], 'icon' => $s[1], 'src' => asset_url('assets/sounds/' . $s[2])], array_keys(AMBIENT_SOUNDS), AMBIENT_SOUNDS),
    ];
}

function admin_post_music(): string
{
    $d = design_get(true);
    $mu = $d['theme']['music'];
    $src = trim((string)($_POST['src'] ?? ''));
    if ($src !== '' && music_source($src) === ['list' => '', 'video' => '']) throw new FormError('유튜브 재생 목록이나 곡 주소가 아닙니다.');
    $in = $d;
    $in['theme']['music'] = [
        'on' => ($_POST['on'] ?? '') === '1' ? '1' : '0', 'shuffle' => ($_POST['shuffle'] ?? '') === '1' ? '1' : '0',
        'ambient' => ($_POST['ambient'] ?? '') === '1' ? '1' : '0', 'src' => $src,
        'amb' => is_array($_POST['amb'] ?? null) ? $_POST['amb'] : $mu['amb'],
        'skin' => $mu['skin'], 'corner' => $mu['corner'],
    ];
    setting_set('design', json_encode(design_normalize($in, true)));
    return '음악 설정을 저장했습니다.';
}

function admin_post_design(): string
{
    $do = input('do', 'save');

    if ($do === 'save') {
        setting_set('design', json_encode(design_from_post(true)));
        return '디자인을 저장했습니다.';
    }

    if ($do === 'preset_save') {
        $name = input('preset_name');
        if ($name === '' || mb_strlen($name) > 30) throw new FormError('프리셋 이름을 1~30자로 입력해 주십시오.');
        $list = design_presets();
        $data = design_from_post(true);
        $found = false;
        foreach ($list as &$p) {
            if ($p['name'] === $name) { $p['data'] = $data; $found = true; }
        }
        unset($p);
        if (!$found) {
            if (count($list) >= DESIGN_PRESET_MAX) throw new FormError('프리셋은 ' . DESIGN_PRESET_MAX . '개까지 저장할 수 있습니다.');
            $list[] = ['id' => bin2hex(random_bytes(4)), 'name' => $name, 'data' => $data];
        }
        setting_set('design_presets', json_encode($list, JSON_UNESCAPED_UNICODE));
        return $found ? "프리셋 '$name' 을(를) 덮어썼습니다." : "프리셋 '$name' 을(를) 추가했습니다.";
    }

    if (strpos($do, 'preset_del:') === 0) {
        $id = substr($do, 11);
        $list = array_values(array_filter(design_presets(), fn($p) => $p['id'] !== $id));
        setting_set('design_presets', json_encode($list, JSON_UNESCAPED_UNICODE));
        return '프리셋을 삭제했습니다.';
    }

    if ($do === 'font_add') {
        $f = $_POST['newfont'] ?? [];
        $f = is_array($f) ? $f : [];
        $name = trim((string)($f['name'] ?? ''));
        $family = trim((string)($f['family'] ?? ''));
        $url = trim((string)($f['url'] ?? ''));
        $langs = array_values(array_intersect((array)($f['langs'] ?? []), array_keys(FONT_LANGS)));
        $cat = isset(FONT_CATS[$f['cat'] ?? '']) ? (string)$f['cat'] : 'etc';
        if (!font_name_ok($family)) throw new FormError('글꼴 이름(font-family)은 글자·숫자·공백·-·_ 만 1~60자입니다.');
        if (!font_url_ok($url)) throw new FormError('주소는 https:// 로 시작해야 하고 따옴표·괄호·공백이 없어야 합니다.');
        if (!$langs) throw new FormError('지원 언어를 하나 이상 골라 주십시오.');
        $list = json_decode((string)setting('fonts_url', '[]'), true);
        $list = is_array($list) ? $list : [];
        if (count($list) >= 50) throw new FormError('URL 폰트는 50개까지 연결할 수 있습니다.');
        $list[] = ['id' => bin2hex(random_bytes(4)), 'name' => mb_substr($name !== '' ? $name : $family, 0, 40), 'family' => $family,
                   'url' => $url, 'langs' => $langs, 'cat' => $cat];
        setting_set('fonts_url', json_encode($list, JSON_UNESCAPED_UNICODE));
        return "폰트 '$family' 을(를) 연결했습니다.";
    }

    if (strpos($do, 'font_del:') === 0) {
        $id = substr($do, 9);
        $list = json_decode((string)setting('fonts_url', '[]'), true);
        $list = array_values(array_filter(is_array($list) ? $list : [], fn($f) => ($f['id'] ?? '') !== $id));
        setting_set('fonts_url', json_encode($list, JSON_UNESCAPED_UNICODE));
        return '폰트 연결을 해제했습니다.';
    }

    if ($do === 'color_save') {
        $name = input('color_name');
        if ($name === '' || mb_strlen($name) > 30) throw new FormError('색 프리셋 이름을 1~30자로 입력해 주십시오.');
        $colors = design_from_post(true)['colors'];
        $list = array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'colors' => $p['colors']], color_presets());
        $found = false;
        foreach ($list as &$p) if ($p['name'] === $name) { $p['colors'] = $colors; $found = true; }
        unset($p);
        if (!$found) {
            if (count($list) >= DESIGN_PRESET_MAX) throw new FormError('색 프리셋은 ' . DESIGN_PRESET_MAX . '개까지 저장할 수 있습니다.');
            $list[] = ['id' => bin2hex(random_bytes(4)), 'name' => $name, 'colors' => $colors];
        }
        setting_set('color_presets', json_encode($list, JSON_UNESCAPED_UNICODE));
        return $found ? "색 프리셋 '$name' 을(를) 덮어썼습니다." : "색 프리셋 '$name' 을(를) 추가했습니다.";
    }

    if (strpos($do, 'color_del:') === 0) {
        $id = substr($do, 10);
        $list = array_values(array_filter(color_presets(), fn($p) => $p['id'] !== $id));
        setting_set('color_presets', json_encode($list, JSON_UNESCAPED_UNICODE));
        return '색 프리셋을 삭제했습니다.';
    }

    if ($do === 'bg_upload') {
        $name = admin_upload_image('bg_file', 'bg', 3 * 1024, 4096, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        $d = design_from_post(false);
        $old = $d['base']['bg_img'];
        $d['base']['bg_img'] = $name;
        setting_set('design', json_encode($d));
        if ($old !== '' && design_bg_ok($old)) design_img_unlink('bg', $old);
        return '배경 이미지를 올리고 저장했습니다.';
    }

    // 로고 이미지: 올리면 지금 설정과 함께 저장, 예전 그림은 지움
    if ($do === 'logo_upload') {
        $name = admin_upload_image('logo_file', 'logo', 1024, 2000, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        $d = design_from_post(false);
        $old = $d['theme']['logo']['img'];
        $d['theme']['logo']['img'] = $name;
        setting_set('design', json_encode($d));
        if ($old !== '' && design_logo_ok($old)) design_img_unlink('logo', $old);
        return '로고를 올리고 저장했습니다.';
    }
    // 커서 그림: 올리면 지금 설정과 함께 저장, 예전 그림은 지움. 파일을 그대로 두므로 GIF 의 움직임도 그대로
    // 바깥 주소(https)로 정하기: 배경 · 로고 · 커서. 예전에 올린 파일은 지움 (지금 설정과 함께 저장)
    if (in_array($do, ['bg_url', 'logo_url', 'cursor_url'], true)) {
        $u = trim((string)($_POST['url'] ?? ''));
        if (!design_is_url($u)) throw new FormError('https:// 로 시작하는 그림 주소를 입력해 주십시오.');
        $d = design_from_post(false);
        if ($do === 'bg_url') { $old = $d['base']['bg_img']; $d['base']['bg_img'] = $u; $dir = 'bg'; }
        elseif ($do === 'logo_url') { $old = $d['theme']['logo']['img']; $d['theme']['logo']['img'] = $u; $dir = 'logo'; }
        else { $ck = isset(DESIGN_CURSORS[$_POST['kind'] ?? '']) ? (string)$_POST['kind'] : 'img'; $old = $d['theme']['cursor'][$ck] ?? ''; $d['theme']['cursor'][$ck] = $u; unset($d['theme']['cursor']['hot'][$ck]); $dir = 'cursor'; }
        setting_set('design', json_encode($d));
        if ($old !== $u && !($dir === 'cursor' && in_array($old, $d['theme']['cursor'], true))) design_img_unlink($dir, (string)$old);
        return '그림 주소를 넣고 저장했습니다.';
    }
    // kind = 커서 종류 (img 기본 · pointer · text · grab · wait · deny)
    if ($do === 'cursor_upload') {
        $ck = isset(DESIGN_CURSORS[$_POST['kind'] ?? '']) ? (string)$_POST['kind'] : 'img';
        $name = admin_upload_image('cursor_file', 'cursor', 512, 256, [IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        $d = design_from_post(false);
        $old = $d['theme']['cursor'][$ck] ?? '';
        $d['theme']['cursor'][$ck] = $name;
        unset($d['theme']['cursor']['hot'][$ck]);   // 새 그림: 누르는 끝은 자동으로
        setting_set('design', json_encode($d));
        if ($old !== '' && $old !== $name && design_cursor_ok($old) && !in_array($old, $d['theme']['cursor'], true)) design_img_unlink('cursor', $old);
        return '커서(' . DESIGN_CURSORS[$ck] . ')를 올리고 저장했습니다.';
    }
    if ($do === 'cursor_del') {
        $ck = isset(DESIGN_CURSORS[$_POST['kind'] ?? '']) ? (string)$_POST['kind'] : 'img';
        $d = design_get();
        $old = (string)($d['theme']['cursor'][$ck] ?? '');
        $d['theme']['cursor'][$ck] = '';
        unset($d['theme']['cursor']['hot'][$ck]);
        setting_set('design', json_encode($d));
        if ($old !== '' && design_cursor_ok($old) && !in_array($old, $d['theme']['cursor'], true)) design_img_unlink('cursor', $old);
        return '커서 그림(' . DESIGN_CURSORS[$ck] . ')을 지웠습니다.';
    }
    if ($do === 'logo_del') {
        $d = design_get();
        if ($d['theme']['logo']['img'] !== '' && design_logo_ok($d['theme']['logo']['img'])) design_img_unlink('logo', $d['theme']['logo']['img']);
        $d['theme']['logo']['img'] = '';
        setting_set('design', json_encode($d));
        return '로고 이미지를 지웠습니다. 이제 글자 로고가 보입니다.';
    }

    if ($do === 'bg_del') {
        $d = design_get();
        if ($d['base']['bg_img'] !== '' && design_bg_ok($d['base']['bg_img'])) design_img_unlink('bg', $d['base']['bg_img']);
        $d['base']['bg_img'] = '';
        setting_set('design', json_encode($d));
        return '배경 이미지를 지웠습니다.';
    }

    throw new FormError('알 수 없는 요청입니다.');
}

/**
 * 그림 올리기 → assets/uploads/<폴더>/<무작위>.<확장자>. 반환: 파일 이름
 * 실제 그림 형식을 검사하고, 올린 폴더에서는 스크립트가 실행되지 않게 막음.
 */
function admin_upload_image(string $field, string $sub, int $maxKB, int $maxPx, array $types): string
{
    return admin_upload_file($_FILES[$field] ?? null, $sub, $maxKB, $maxPx, $types);
}

/** 파일 하나(['name','tmp_name','error','size']) 저장 → 파일 이름 */
function admin_upload_file(?array $f, string $sub, int $maxKB, int $maxPx, array $types): string
{
    if (!$f || !is_array($f) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
        if (($f['error'] ?? 0) === UPLOAD_ERR_INI_SIZE || ($f['error'] ?? 0) === UPLOAD_ERR_FORM_SIZE) throw new FormError('파일이 너무 큽니다.');
        throw new FormError('그림 파일을 골라 주십시오.');
    }
    if ($f['size'] > $maxKB * 1024) throw new FormError("그림은 {$maxKB}KB 이하만 올릴 수 있습니다.");
    $info = @getimagesize($f['tmp_name']);
    $ext = $types[$info[2] ?? 0] ?? null;
    if (!$ext) throw new FormError(strtoupper(implode(' · ', array_unique($types))) . ' 그림만 올릴 수 있습니다.');
    if ($info[0] > $maxPx || $info[1] > $maxPx) throw new FormError("그림 크기는 {$maxPx}×{$maxPx} 픽셀 이하여야 합니다.");
    $dir = ROOT . '/assets/uploads/' . $sub;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) throw new FormError('assets/uploads 폴더를 만들 수 없습니다. 쓰기 권한(707)을 확인해 주십시오.');
    $ht = ROOT . '/assets/uploads/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .phar .cgi .pl\n<FilesMatch \"\\.(php\\d?|phtml|phar|cgi|pl)$\">\n  Require all denied\n</FilesMatch>\n");
    $name = bin2hex(random_bytes(6)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) throw new FormError('파일을 저장하지 못했습니다.');
    img_strip("$dir/$name");   // 촬영 위치 · 그림 프로그램이 붙인 부가 정보 (그림은 그대로)
    return $name;
}

// ---------- 팩 ----------

function admin_ctx_packs(): array
{
    $kinds = [];
    $n = 0;
    $codes = ['room' => 'ROOM', 'design' => 'DESIGN', 'effect' => 'EFFECT', 'board' => 'BOARD'];
    foreach (PACK_KINDS as $k => [$label, $icon]) {
        $list = [];
        foreach (packs_all() as $p) {
            if ($p['kind'] !== $k) continue;
            $j = $p['j'];
            $summary = match ($k) {
                'room' => count((array)($j['items'] ?? [])) . '개 가구 · 바닥 ' . count((array)($j['mats'] ?? [])) . ' · 벽지 ' . count((array)($j['walls'] ?? [])),
                'design' => count((array)($j['presets'] ?? [])) . '개 프리셋' . (!empty($j['css']) ? ' + CSS' : ''),
                'effect' => count((array)($j['effects'] ?? [])) . '개 효과',
                default => count((array)($j['boards'] ?? [])) . '종: ' . implode(' · ', array_map(fn($b) => (string)($b['name'] ?? $b['type'] ?? ''), (array)($j['boards'] ?? []))),
            };
            $list[] = ['id' => $p['id'], 'code' => $p['code'], 'name' => $p['name'], 'version' => $p['version'], 'author' => $p['author'], 'license' => $p['license'], 'desc' => $p['desc'],
                'url' => $p['url'], 'base' => $p['base'], 'on' => $p['on'], 'locked' => pack_locked($p['id']), 'summary' => $summary];
        }
        $kinds[] = ['no' => chr(65 + $n++), 'label' => $label, 'icon' => $icon, 'code' => $codes[$k], 'count' => count($list), 'packs' => $list];
    }
    $ini = fn($k) => (string)ini_get($k);
    return ['kinds' => $kinds, 'zip' => class_exists('ZipArchive'), 'upload_max' => $ini('upload_max_filesize') . ' (한 번에 ' . $ini('post_max_size') . ')'];
}

function admin_post_packs(): string
{
    $do = input('do');
    if ($do === 'install') {
        $f = $_FILES['pack'] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
            if (in_array($f['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) throw new FormError('파일이 서버 업로드 한도보다 큽니다. FTP 로 assets/packs/ 에 폴더째 올려도 됩니다.');
            throw new FormError('팩 zip 파일을 골라 주십시오.');
        }
        $p = pack_install_zip($f['tmp_name'], ($_POST['trust_code'] ?? '') === '1');   // 코드(JS · HTML)가 든 팩은 체크해야 설치
        return "'{$p['name']}' 팩을 설치했습니다." . ($p['version'] !== '' ? " (v{$p['version']})" : '');
    }
    $id = input('id');
    if (!pack_get($id)) throw new FormError('없는 팩입니다.');
    if ($do === 'on' || $do === 'off') { pack_set_on($id, $do === 'on'); return $do === 'on' ? '팩을 켰습니다.' : '팩을 껐습니다.'; }
    if ($do === 'delete') { pack_delete($id); return '팩을 지웠습니다.'; }
    throw new FormError('알 수 없는 요청입니다.');
}

// ---------- 메인 화면 ----------

/** 원룸 가구에 연결할 곳: 게시판·메뉴. name = 앞말 없는 이름 (가구 이름 자동 채우기용) */
function room_links(): array
{
    $links = [['label' => '— 메뉴 없음 (장식)', 'url' => '', 'name' => '']];
    foreach (qall('SELECT slug, name FROM {boards} ORDER BY sort, id') as $b) $links[] = ['label' => '게시판 · ' . $b['name'], 'url' => url('board', ['b' => $b['slug']]), 'name' => $b['name']];
    foreach (qall("SELECT label, url FROM {menus} WHERE url <> '#folder' ORDER BY sort, id") as $m) $links[] = ['label' => '메뉴 · ' . $m['label'], 'url' => $m['url'], 'name' => $m['label']];
    return $links;
}

function admin_ctx_main(): array
{
    $d = design_get();
    $links = room_links();
    $boards = [['value' => '', 'label' => '전체 게시판']];
    foreach (qall('SELECT slug, name FROM {boards} ORDER BY sort, id') as $b) $boards[] = ['value' => $b['slug'], 'label' => $b['name']];
    $blocks = [];
    foreach (grid_block_types() as $k => [$label, $icon]) $blocks[$k] = ['label' => $label, 'icon' => $icon] + (isset(grid_pack_blocks()[$k]) ? ['fields' => grid_pack_blocks()[$k]['fields'], 'size' => grid_pack_blocks()[$k]['size']] : []);
    $roomOpts = [];
    foreach (ROOM_OPTS as $k => [$label, $opt]) $roomOpts[$k] = ['label' => $label, 'opt' => $opt];

    $main = [];
    foreach (DESIGN_MAIN as $k => [$label, $opt]) $main[] = ['key' => $k, 'label' => $label, 'options' => choice_opts($opt, $d['theme']['main'][$k])];
    $assets = room_assets();
    $extra = '<link rel="stylesheet" href="' . h(asset_url('assets/home.css')) . '">' . "\n"
        . '<script src="' . h(asset_url('assets/room-models.js')) . '" defer></script>' . "\n"
        . '<script src="' . h(asset_url('assets/room.js')) . '" defer></script>' . "\n"
        . '<script src="' . h(asset_url('assets/grid-fields.js')) . '" defer></script>' . "\n";   // (예전 PHP 관리 화면의 방 편집기 admin-main.js 는 지움 — 편집은 홈 앱)

    return [
        'main' => $main,
        'js_room' => json_encode(room_get(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'js_grid' => json_encode(grid_get(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'js_assets' => json_encode($assets, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'js_packs' => json_encode(room_packs(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'js_links' => json_encode($links, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'js_boards' => json_encode($boards, JSON_UNESCAPED_UNICODE),
        'js_blocks' => json_encode($blocks, JSON_UNESCAPED_UNICODE),
        'js_room_opts' => json_encode($roomOpts, JSON_UNESCAPED_UNICODE),
        'js_grid_themes' => json_encode(array_map(fn($t) => $t[0], grid_themes()), JSON_UNESCAPED_UNICODE),
        'js_colors' => json_encode($d['colors']),
        'room_assets' => array_map(fn($a) => $a + ['del' => 'asset_del:' . substr($a['id'], 2), 'edit' => 'asset_edit:' . substr($a['id'], 2), 'key' => substr($a['id'], 2)], $assets),
        'extra_head' => new Html($extra),
        'motion' => $d['theme']['motion'],
    ];
}

function admin_post_main(): string
{
    $do = input('do', 'save');

    // 그리드 블록 그림 올리기 (관리자 편집기 · 메인 화면 바로 편집 둘 다) → 주소를 돌려줌
    if ($do === 'grid_upload') {
        $name = admin_upload_image('gfile', 'grid', 3072, 4000, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        $GLOBALS['admin_json'] = ['url' => 'assets/uploads/grid/' . $name];
        return '그림을 올렸습니다.';
    }

    // 메인 화면 종류만 저장 (홈 앱 관리 화면): 원룸 / 그리드 · 원룸 메뉴 따로 출력
    if ($do === 'main_type') {
        $d = design_get();
        $d['theme']['main'] = (is_array($_POST['theme']['main'] ?? null) ? $_POST['theme']['main'] : []) + $d['theme']['main'];
        setting_set('design', json_encode(design_normalize($d)));
        return '메인 화면 종류를 저장했습니다.';
    }

    // 메인 화면 원룸 바로 편집: 필요한 자료(전체 팩 가구·연결할 곳·분류)를 처음 한 번 받아 감
    if ($do === 'room_data') {
        $opts = [];
        foreach (ROOM_OPTS as $k => [$label, $opt]) $opts[$k] = ['label' => $label, 'opt' => $opt];
        $GLOBALS['admin_json'] = ['packs' => room_packs(), 'links' => room_links(), 'assets' => room_assets(), 'opts' => $opts];
        return '';
    }
    // 메인 화면 원룸 바로 편집: 방만 저장
    if ($do === 'room_save') {
        $room = room_normalize(json_decode((string)($_POST['room_json'] ?? ''), true));
        setting_set('home_room', json_encode($room, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        return '방을 저장했습니다.';
    }

    // 메인 화면에서 블록 하나만 고치기: bi = 저장된 순서의 번호, opt = 그 블록 옵션 전체
    if ($do === 'block_save') {
        $grid = grid_get();
        $bi = post_int('bi', 0, GRID_BLOCK_MAX, -1);
        if (!isset($grid['blocks'][$bi])) throw new FormError('블록을 찾을 수 없습니다. 새로고침한 뒤 다시 시도해 주십시오.');
        $opt = json_decode((string)($_POST['opt'] ?? ''), true);
        if (!is_array($opt)) throw new FormError('내용이 올바르지 않습니다.');
        $grid['blocks'][$bi]['opt'] = $opt;
        setting_set('home_grid', json_encode(grid_normalize($grid), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        return '블록을 저장했습니다.';
    }

    // 미리보기: 저장하지 않고 지금 편집 중인 그리드로 메인 화면을 그려서 iframe 에 보냄
    if ($do === 'preview') {
        $GLOBALS['home_preview'] = grid_normalize(json_decode((string)($_POST['grid_json'] ?? ''), true));
        page_home();
        exit;
    }

    if ($do === 'save') {
        $room = room_normalize(json_decode((string)($_POST['room_json'] ?? ''), true));
        $grid = grid_normalize(json_decode((string)($_POST['grid_json'] ?? ''), true));
        setting_set('home_room', json_encode($room, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        setting_set('home_grid', json_encode($grid, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        $d = design_get();
        $d['theme']['main'] = (is_array($_POST['theme']['main'] ?? null) ? $_POST['theme']['main'] : []) + $d['theme']['main'];
        setting_set('design', json_encode(design_normalize($d)));
        return '메인 화면을 저장했습니다.';
    }

    // 가구 그림 여러 장: 이름 = 파일 이름, 칸·보정은 브라우저가 그림을 보고 계산해 보낸 값(asset_hint) 또는 그림 크기로 짐작
    if ($do === 'asset_upload') {
        $mask = input('asset_kind') === 'mask';
        $f = $_FILES['asset'] ?? null;
        if (!$f || !is_array($f['name'] ?? null)) throw new FormError('그림 파일을 골라 주십시오.');
        $base = room_get()['base'] === 64 ? 64 : 32;
        $hints = json_decode((string)($_POST['asset_hint'] ?? ''), true);
        $list = json_decode((string)setting('room_assets', '[]'), true);
        $list = is_array($list) ? $list : [];
        $n = 0; $errs = [];
        foreach ($f['name'] as $i => $orig) {
            if (($f['error'][$i] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) continue;
            $one = ['name' => $orig, 'type' => $f['type'][$i] ?? '', 'tmp_name' => $f['tmp_name'][$i], 'error' => $f['error'][$i], 'size' => $f['size'][$i]];
            try {
                $name = admin_upload_file($one, 'room', 512, $mask ? 1024 : 512, [IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
                $sz = @getimagesize(ROOT . '/assets/uploads/room/' . $name);
                if ($mask && (!$sz || $sz[0] % 2)) { @unlink(ROOT . '/assets/uploads/room/' . $name); throw new FormError("'$orig': 색 입히기 그림은 가로가 짝수(그림 두 칸)여야 합니다."); }
                $h = is_array($hints[$i] ?? null) ? $hints[$i] : [];
                $cells = max(1, min(4, (int)round((($sz[0] ?? $base) / ($mask ? 2 : 1)) / $base)));
                $list[] = [
                    'file' => $name, 'name' => mb_substr(preg_replace('/\.[a-z0-9]+$/i', '', $orig) ?: '내 가구', 0, 30),
                    'w' => clamp((int)($h['w'] ?? $cells), 1, 4), 'd' => clamp((int)($h['d'] ?? $cells), 1, 4), 'wall' => isset($_POST['asset_wall']),
                    'ox' => clamp((int)($h['ox'] ?? 0), -64, 64), 'oy' => clamp((int)($h['oy'] ?? 0), -64, 64),
                    'mask' => $mask, 'tint' => design_hex(input('asset_tint')) ?? '',
                ];
                $n++;
            } catch (FormError $e) { $errs[] = $e->getMessage(); }
        }
        setting_set('room_assets', json_encode($list, JSON_UNESCAPED_UNICODE));
        if (!$n) throw new FormError($errs ? implode(' / ', $errs) : '그림 파일을 골라 주십시오.');
        return "가구 그림 {$n}개를 올렸습니다." . ($errs ? ' (못 올린 것: ' . implode(' / ', $errs) . ')' : '');
    }

    // 올린 가구 고치기: 이름 · 기본 색 · 칸 수 · 보정 · 벽에 거는 것
    if (strpos($do, 'asset_edit:') === 0) {
        $id = substr($do, 11);
        $e = $_POST['ae'][$id] ?? null;
        if (!is_array($e)) throw new FormError('고칠 내용이 없습니다.');
        $list = json_decode((string)setting('room_assets', '[]'), true);
        $hit = false;
        foreach ($list as &$a) {
            if (substr((string)($a['file'] ?? ''), 0, 12) !== $id) continue;
            $a['name'] = mb_substr(trim((string)($e['name'] ?? '')) ?: $a['name'], 0, 30);
            foreach (['w' => [1, 4], 'd' => [1, 4], 'ox' => [-64, 64], 'oy' => [-64, 64]] as $k => [$mn, $mx]) {
                if (isset($e[$k]) && is_numeric($e[$k])) $a[$k] = clamp((int)$e[$k], $mn, $mx);
            }
            $a['tint'] = design_hex((string)($e['tint'] ?? '')) ?? '';
            $a['wall'] = !empty($e['wall']);
            $hit = true;
        }
        unset($a);
        if (!$hit) throw new FormError('가구 그림을 찾을 수 없습니다.');
        setting_set('room_assets', json_encode($list, JSON_UNESCAPED_UNICODE));
        return '가구 그림 설정을 저장했습니다.';
    }

    if (strpos($do, 'asset_del:') === 0) {
        $id = substr($do, 10);
        $list = json_decode((string)setting('room_assets', '[]'), true);
        $keep = [];
        foreach (is_array($list) ? $list : [] as $a) {
            if (substr((string)($a['file'] ?? ''), 0, 12) === $id && preg_match('/^[a-f0-9]{12}\.(png|gif|webp)$/', (string)$a['file'])) {
                @unlink(ROOT . '/assets/uploads/room/' . $a['file']);
                continue;
            }
            $keep[] = $a;
        }
        setting_set('room_assets', json_encode($keep, JSON_UNESCAPED_UNICODE));
        return '가구 그림을 지웠습니다. (방에 놓인 것도 사라집니다)';
    }

    throw new FormError('알 수 없는 요청입니다.');
}
