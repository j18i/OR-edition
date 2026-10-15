<?php
/**
 * 일정 관리(할 일) — 게시판 유형 'todo' 의 엔진 쪽 (화면은 게시판 팩이 그림: B 팩 체크리스트)
 * - 글 하나 = 큰 목표. 제목 = 목표 이름, meta.todo = { icon, color, due, repeat, items: [ … ] }
 * - 항목은 목표 아래 두 단계까지: 목표 > 세부 > 더 세부. 항목마다 기한(due) · 반복(repeat) · 끝낸 날(done) · 끝낸 날 기록(log)
 * - 반복 항목은 '이번 기간(그날 · 그 주 · 그 달)'에 끝냈으면 끝남 — 날짜는 방문자 기기의 오늘(d)로 받음
 * - API (core/app.php): todo_data(목록) · todo_save(목표 저장) · todo_check(체크) · todo_del(목표 삭제)
 * PHP 8.0
 */

const TODO_REPEATS = ['', 'day', 'week', 'month'];
const TODO_COLORS = ['', 'point', 'point-sub', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];
const TODO_DEPTH = 2;          // 목표 아래 두 단계
const TODO_ITEMS = 40;         // 한 단계에 항목 수
const TODO_LOG = 120;          // 끝낸 날 기록 (캘린더 · 반복)

function todo_date_ok(string $d): bool
{
    return (bool)preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

/** 항목 하나(와 아래) 검사 */
function todo_clean_item($it, int $depth): ?array
{
    if (!is_array($it)) return null;
    $t = str_opt((string)($it['t'] ?? ''), 80);
    if ($t === '') return null;
    $id = preg_match('/^[a-z0-9]{1,12}$/', (string)($it['id'] ?? '')) ? (string)$it['id'] : bin2hex(random_bytes(4));
    $o = ['id' => $id, 't' => $t];
    $due = (string)($it['due'] ?? '');
    if ($due !== '' && todo_date_ok($due)) $o['due'] = $due;
    $rep = (string)($it['repeat'] ?? '');
    if ($rep !== '' && in_array($rep, TODO_REPEATS, true)) $o['repeat'] = $rep;
    $done = (string)($it['done'] ?? '');
    if ($done !== '' && todo_date_ok($done)) $o['done'] = $done;
    $log = array_values(array_filter((array)($it['log'] ?? []), fn($d) => is_string($d) && todo_date_ok($d)));
    if ($log) $o['log'] = array_slice(array_values(array_unique($log)), -TODO_LOG);
    if (isset($it['n']) && is_numeric($it['n']) && (int)$it['n'] > 0) $o['n'] = min(99999, (int)$it['n']);   // 반복: 지금까지 끝낸 횟수
    if ($depth < TODO_DEPTH && is_array($it['items'] ?? null)) {
        $kids = [];
        foreach (array_slice($it['items'], 0, TODO_ITEMS) as $k) if ($c = todo_clean_item($k, $depth + 1)) $kids[] = $c;
        if ($kids) $o['items'] = $kids;
    }
    return $o;
}

/** 목표(글 하나의 meta.todo) 검사 */
function todo_clean_goal($g): array
{
    $g = is_array($g) ? $g : [];
    $o = [
        'icon' => preg_match('/^[a-z0-9\-]{1,40}$/', (string)($g['icon'] ?? '')) ? (string)$g['icon'] : 'target',
        'color' => in_array((string)($g['color'] ?? ''), TODO_COLORS, true) ? (string)$g['color'] : '',
        'items' => [],
    ];
    $due = (string)($g['due'] ?? '');
    if ($due !== '' && todo_date_ok($due)) $o['due'] = $due;
    $rep = (string)($g['repeat'] ?? '');
    if ($rep !== '' && in_array($rep, TODO_REPEATS, true)) $o['repeat'] = $rep;
    $done = (string)($g['done'] ?? '');
    if ($done !== '' && todo_date_ok($done)) $o['done'] = $done;
    $log = array_values(array_filter((array)($g['log'] ?? []), fn($d) => is_string($d) && todo_date_ok($d)));
    if ($log) $o['log'] = array_slice(array_values(array_unique($log)), -TODO_LOG);
    if (isset($g['n']) && is_numeric($g['n']) && (int)$g['n'] > 0) $o['n'] = min(99999, (int)$g['n']);
    foreach (array_slice((array)($g['items'] ?? []), 0, TODO_ITEMS) as $it) if ($c = todo_clean_item($it, 1)) $o['items'][] = $c;
    return $o;
}

/** 일정 관리 게시판 (읽기 권한 · 유형 확인) */
function todo_board(string $slug): array
{
    $b = board_by_slug($slug);
    if (board_type($b) !== 'todo') throw new HttpError('체크리스트 게시판이 아닙니다.', 400);
    if (!can((int)$b['read_level'])) deny();
    return $b;
}

/** 게시판의 목표 전부 (앱 화면 · 그리드 블록) */
function todo_goals(array $b): array
{
    $rows = qall('SELECT id, user_id, title, meta, created_at FROM {posts} WHERE board_id = ? ORDER BY id LIMIT 300', [$b['id']]);
    $out = [];
    foreach ($rows as $r) {
        $m = post_meta($r);
        $out[] = ['id' => (int)$r['id'], 'title' => (string)$r['title'], 'url' => url('post', ['id' => $r['id']]),
                  'can_edit' => can_edit_post($r)] + todo_clean_goal($m['todo'] ?? []);
    }
    return $out;
}

function todo_data(string $slug): array
{
    $b = todo_board($slug);
    return ['board' => ['slug' => $b['slug'], 'name' => $b['name']], 'goals' => todo_goals($b),
            'can_write' => can((int)$b['write_level']), 'csrf' => csrf_token(), 'colors' => TODO_COLORS];
}

/** 목표 저장 (새로 / 고침) */
function todo_save(string $slug, int $id, $goal): array
{
    $b = todo_board($slug);
    $g = is_array($goal) ? $goal : [];
    $title = str_opt((string)($g['title'] ?? ''), 60);
    if ($title === '') throw new FormError('목표 이름을 입력해 주십시오.');
    $existing = null;
    if ($id) {
        $existing = post_by_id($id);
        if ((int)$existing['board_id'] !== (int)$b['id'] || !can_edit_post($existing)) deny();
    } elseif (!can((int)$b['write_level'])) deny();
    $meta = $existing ? post_meta($existing) : [];
    $meta['todo'] = todo_clean_goal($g);
    $pid = post_save($existing, $b, ['title' => $title, 'content' => '', 'author_name' => ''], [], $meta);
    return todo_data($slug) + ['saved' => $pid];
}

/** 체크: 목표(path 비움) 또는 항목(id) 하나를 끝냄 / 되돌림. d = 방문자 기기의 오늘 */
function todo_check(int $id, string $item, bool $done, string $d): array
{
    $p = post_by_id($id);
    if (($p['board_type'] ?? '') !== 'todo' || !can_edit_post($p)) deny();
    if (!todo_date_ok($d)) $d = date('Y-m-d');
    $meta = post_meta($p);
    $g = todo_clean_goal($meta['todo'] ?? []);
    $hit = false;
    $mark = function (array &$n) use ($done, $d, &$hit) {
        $hit = true;
        $log = $n['log'] ?? [];
        $cnt = (int)($n['n'] ?? count($log));   // 누적 횟수가 없던 항목은 남은 기록 수부터
        if ($done) { if (!in_array($d, $log, true)) { $cnt++; $log[] = $d; } }
        else { if (in_array($d, $log, true)) $cnt--; $log = array_values(array_filter($log, fn($x) => $x !== $d)); }
        if ($cnt > 0) $n['n'] = $cnt; else unset($n['n']);
        sort($log);
        $log = array_slice(array_values(array_unique($log)), -TODO_LOG);
        if ($log) $n['log'] = $log; else unset($n['log']);
        // 끝낸 날: 반복은 기록 중 가장 늦은 날 (지난 날짜를 체크해도 오늘 상태를 덮지 않음), 반복 없음은 체크한 날
        if (!empty($n['repeat'])) { if ($log) $n['done'] = end($log); else unset($n['done']); }
        elseif ($done) $n['done'] = $d; else unset($n['done']);
    };
    if ($item === '') $mark($g);
    else {
        $walk = function (array &$list) use (&$walk, $item, $mark) {
            foreach ($list as &$n) {
                if ($n['id'] === $item) { $mark($n); return true; }
                if (isset($n['items']) && $walk($n['items'])) return true;
            }
            return false;
        };
        $walk($g['items']);
    }
    if (!$hit) throw new FormError('항목을 찾을 수 없습니다. 새로고침한 뒤 다시 시도해 주십시오.');
    $meta['todo'] = $g;
    q('UPDATE {posts} SET meta = ?, updated_at = ? WHERE id = ?', [json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), time(), $id]);
    return ['goal' => ['id' => $id, 'title' => (string)$p['title']] + $g];
}

/** 캘린더: 그날 끝낸 할 일 [{t, path, url}] — 읽을 수 있는 일정 관리 게시판만 */
function todo_done_on(string $d): array
{
    if (!todo_date_ok($d)) return [];
    $rows = qall("SELECT p.id, p.title, p.meta FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE b.type = 'todo' AND b.read_level <= ? ORDER BY p.id LIMIT 300", [user_level()]);
    $out = [];
    foreach ($rows as $r) {
        $g = todo_clean_goal(post_meta($r)['todo'] ?? []);
        $url = url('post', ['id' => $r['id']]);
        if (in_array($d, $g['log'] ?? [], true)) $out[] = ['t' => (string)$r['title'], 'path' => '', 'url' => $url];
        $walk = function (array $list, array $path) use (&$walk, &$out, $d, $url) {
            foreach ($list as $n) {
                if (in_array($d, $n['log'] ?? [], true)) $out[] = ['t' => $n['t'], 'path' => implode(' › ', $path), 'url' => $url];
                if (isset($n['items'])) $walk($n['items'], array_merge($path, [$n['t']]));
            }
        };
        $walk($g['items'], [(string)$r['title']]);
        if (count($out) >= 60) break;
    }
    return array_slice($out, 0, 60);
}
