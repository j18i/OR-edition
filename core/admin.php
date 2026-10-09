<?php
defined('APP') || exit;

/** 탭 => [이름, Phosphor 아이콘, 영문 코드] */
const ADMIN_TABS = [
    'users'    => ['회원', 'users-three', 'USERS'],
    'boards'   => ['게시판', 'squares-four', 'BOARDS'],
    'menus'    => ['메뉴', 'list-bullets', 'MENUS'],
    'design'   => ['디자인', 'palette', 'DESIGN'],
    'settings' => ['사이트 설정', 'gear-six', 'SETTINGS'],
];

/** 입력 오류. 메시지는 사용자에게 그대로 보여줌 */
final class FormError extends RuntimeException {}

/** fetch 로 보낸 요청이면 JSON 으로 답함 (전송 버튼 애니메이션용) */
function wants_json(): bool
{
    return ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'fetch';
}

function page_admin(): void
{
    require_level(LV_ADMIN);
    $a = input_get('a', 'users');
    if (!isset(ADMIN_TABS[$a])) throw new HttpError('없는 메뉴입니다.', 404);
    $self = url('admin', ['a' => $a] + (int_get('p') ? ['p' => int_get('p')] : []));

    if (is_post()) {
        csrf_check();
        try {
            $ok = true;
            $msg = ('admin_post_' . $a)();
        } catch (FormError $e) {
            $ok = false;
            $msg = $e->getMessage();
        }
        if (wants_json()) {
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['ok' => $ok, 'msg' => $msg], JSON_UNESCAPED_UNICODE);
            return;
        }
        flash_set($msg);
        redirect($self);
    }

    $tabs = [];
    $n = 0;
    foreach (ADMIN_TABS as $k => [$label, $icon, $code]) {
        $tabs[] = ['label' => $label, 'icon' => $icon, 'code' => $code, 'no' => sprintf('%02d', ++$n),
                   'url' => url('admin', ['a' => $k]), 'active' => $k === $a];
    }
    [$label, $icon, $code] = ADMIN_TABS[$a];
    $ctx = ('admin_ctx_' . $a)() + [
        'tabs' => $tabs, 'action' => $self, 'home_url' => './',
        'tab' => ['label' => $label, 'icon' => $icon, 'code' => $code, 'no' => sprintf('%02d', array_search($a, array_keys(ADMIN_TABS), true) + 1)],
    ];
    render_admin('admin_' . $a, $ctx, $label);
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
    $where = '';
    $params = [];
    if ($search !== '') {
        $where = 'WHERE username LIKE ? OR nickname LIKE ?';
        $like = '%' . addcslashes($search, '%_\\') . '%';
        $params = [$like, $like];
    }
    $total = (int)qval("SELECT COUNT(*) FROM {users} $where", $params);
    $last = max(1, (int)ceil($total / $per));
    $page = clamp(int_get('p', 1), 1, $last);
    $rows = qall("SELECT id, username, nickname, level, is_banned, created_at, last_login_at FROM {users} $where
                  ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $params);
    $me = (int)current_user()['id'];
    $users = [];
    foreach ($rows as $r) {
        $users[] = [
            'id' => $r['id'], 'username' => $r['username'], 'nickname' => $r['nickname'],
            'levels' => level_options((int)$r['level']),
            'banned' => (bool)$r['is_banned'], 'is_me' => (int)$r['id'] === $me,
            'joined' => fmt_time($r['created_at']), 'last_login' => fmt_time($r['last_login_at']),
        ];
    }
    return [
        'users' => $users, 'total' => $total, 'q' => $search,
        'pager' => pagination($page, $total, $per, ['admin', ['a' => 'users'] + ($search !== '' ? ['q' => $search] : [])]),
    ];
}

function admin_post_users(): string
{
    $id = post_int('id', 0, PHP_INT_MAX);
    $u = q1('SELECT id FROM {users} WHERE id = ?', [$id]);
    if (!$u) throw new FormError('회원을 찾을 수 없습니다.');
    if ($id === (int)current_user()['id']) throw new FormError('자기 자신의 등급·차단은 바꿀 수 없습니다.');
    $level = post_int('level', 1, 10, 1);
    $banned = isset($_POST['banned']) ? 1 : 0;
    q('UPDATE {users} SET level = ?, is_banned = ? WHERE id = ?', [$level, $banned, $id]);
    return '저장했습니다.';
}

// ---------- 게시판 ----------

function admin_ctx_boards(): array
{
    $boards = [];
    foreach (qall('SELECT * FROM {boards} ORDER BY sort, id') as $b) {
        $boards[] = [
            'id' => $b['id'], 'slug' => $b['slug'], 'name' => $b['name'], 'per_page' => $b['per_page'], 'sort' => $b['sort'],
            'read_levels' => level_options((int)$b['read_level']),
            'write_levels' => level_options((int)$b['write_level']),
            'comment_levels' => level_options((int)$b['comment_level']),
            'posts' => (int)qval('SELECT COUNT(*) FROM {posts} WHERE board_id = ?', [$b['id']]),
            'url' => url('board', ['b' => $b['slug']]),
        ];
    }
    return ['boards' => $boards, 'new_read' => level_options(0), 'new_write' => level_options(1), 'new_comment' => level_options(1)];
}

function admin_post_boards(): string
{
    $id = post_int('id', 0, PHP_INT_MAX);
    if (input('do') === 'delete') {
        if (!isset($_POST['confirm'])) throw new FormError('삭제 확인에 체크해 주세요.');
        db_tx(function () use ($id) {
            foreach (qall('SELECT id FROM {posts} WHERE board_id = ?', [$id]) as $p) content_delete((int)$p['id']);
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
    $vals = [$slug, $name, post_int('read_level', 0, 10), post_int('write_level', 0, 10, 1),
        post_int('comment_level', 0, 10, 1), post_int('per_page', 5, 100, 20), post_int('sort', -9999, 9999)];
    if ($id) {
        q('UPDATE {boards} SET slug=?, name=?, read_level=?, write_level=?, comment_level=?, per_page=?, sort=? WHERE id=?', [...$vals, $id]);
    } else {
        q('INSERT INTO {boards} (slug, name, read_level, write_level, comment_level, per_page, sort) VALUES (?,?,?,?,?,?,?)', $vals);
    }
    return '저장했습니다.';
}

// ---------- 메뉴 ----------

function admin_ctx_menus(): array
{
    $menus = [];
    foreach (qall('SELECT * FROM {menus} ORDER BY sort, id') as $m) {
        $menus[] = ['id' => $m['id'], 'label' => $m['label'], 'url' => $m['url'], 'sort' => $m['sort'], 'levels' => level_options((int)$m['min_level'])];
    }
    $boards = [];
    foreach (qall('SELECT slug, name FROM {boards} ORDER BY sort, id') as $b) $boards[] = ['name' => $b['name'], 'url' => url('board', ['b' => $b['slug']])];
    return ['menus' => $menus, 'new_levels' => level_options(0), 'board_links' => $boards];
}

function admin_post_menus(): string
{
    $id = post_int('id', 0, PHP_INT_MAX);
    if (input('do') === 'delete') {
        q('DELETE FROM {menus} WHERE id = ?', [$id]);
        return '삭제했습니다.';
    }
    $label = input('label');
    $link = input('url');
    if ($label === '' || mb_strlen($label) > 60) throw new FormError('메뉴 이름은 1~60자입니다.');
    if ($link === '' || strlen($link) > 500 || safe_url($link) === '#') throw new FormError('링크는 ./ 로 시작하는 내부 주소나 http(s) 주소만 됩니다.');
    $vals = [$label, $link, post_int('min_level', 0, 10), post_int('sort', -9999, 9999)];
    if ($id) q('UPDATE {menus} SET label=?, url=?, min_level=?, sort=? WHERE id=?', [...$vals, $id]);
    else q('INSERT INTO {menus} (label, url, min_level, sort) VALUES (?,?,?,?)', $vals);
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
        'registration_open' => setting('registration_open', '1') === '1',
        'default_levels' => level_options(clamp((int)setting('default_level', '1'), 1, 9), 1, 9),
        'level_names' => $names,
        'skins' => $skins,
    ];
}

function admin_post_settings(): string
{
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
    setting_set('registration_open', isset($_POST['registration_open']) ? '1' : '0');
    setting_set('default_level', (string)post_int('default_level', 1, 9, 1));
    setting_set('level_names', json_encode($clean, JSON_UNESCAPED_UNICODE));
    setting_set('skin', $skin);
    return '저장했습니다.';
}

// ---------- 디자인 ----------

function admin_ctx_design(): array
{
    $d = design_get();
    $colors = [];
    $n = 0;
    foreach (DESIGN_COLORS as $k => [$label, $hint]) {
        $colors[] = ['key' => $k, 'label' => $label, 'hint' => $hint, 'value' => $d['colors'][$k], 'no' => sprintf('%02d', ++$n)];
    }
    $presets = [];
    foreach (DESIGN_PRESETS as $id => [$name, $c]) {
        $presets[] = ['id' => $id, 'name' => $name, 'json' => json_encode($c), 'swatches' => array_values($c),
                      'active' => $c === $d['colors']];
    }
    return ['colors' => $colors, 'presets' => $presets, 'ani' => $d['ani'], 'ani_max' => DESIGN_ANI_MAX];
}

function admin_post_design(): string
{
    $in = $_POST['c'] ?? [];
    $colors = [];
    foreach (DESIGN_COLORS as $k => [$label]) {
        $v = is_array($in) && isset($in[$k]) && is_string($in[$k]) ? design_hex($in[$k]) : null;
        if (!$v) throw new FormError("$label 색이 올바르지 않습니다. (#RRGGBBAA)");
        $colors[$k] = $v;
    }
    $ani = post_int('ani', 0, DESIGN_ANI_MAX, DESIGN_ANI_DEFAULT);
    setting_set('design', json_encode(['colors' => $colors, 'ani' => $ani]));
    return '디자인을 저장했습니다.';
}
