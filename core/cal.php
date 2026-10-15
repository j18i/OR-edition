<?php
defined('APP') || exit;

/**
 * 캘린더(다이어리) — 게시판 유형 'cal' 의 엔진 쪽 (화면은 게시판 팩이 그림: B 팩 캘린더)
 * 모두 그 게시판의 글로 저장 (지우기 · 백업 · 권한이 다른 글과 같음). meta.cal.k 로 종류를 나눔
 *   일정 ev: 제목 = 일정 이름, {k:'ev', s:시작일, e:끝일, c:색, memo}
 *   일기 dy: 본문 = 일기 글, {k:'dy', d:날짜}
 *   데코 dc: 쪽마다 한 글, {k:'dc', p:쪽 키(d:YYYY-MM-DD · w:YYYY-MM-DD(그 주 일요일) · m:YYYY-MM), items:[…]}
 *     항목 = {id, u(붙인 사람), k:'tx'|'im', x, y, w(쪽 너비에 대한 비율), r(기울기 °), z, tx · st · sz · c (글) / src · fr (그림)}
 *     저장할 때 다른 사람 항목은 서버 것을 그대로 둠 (관리자는 모두 고침)
 * 권한: 보기 = 읽기 등급, 일정 · 일기 · 데코 붙이기 = 글쓰기 등급, 고치기 · 지우기 = 자기 것(관리자는 모두)
 * API (core/app.php): cal_data · cal_ev · cal_ev_del · cal_dy · cal_dy_del · cal_deco · cal_up · cal_lib
 * PHP 8.0
 */

const CAL_COLORS = ['', 'point', 'point-sub', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];
const CAL_TEXT_ST = ['plain', 'note', 'tape', 'bubble', 'big'];
const CAL_FRAMES = ['none', 'polaroid', 'die'];
const CAL_DECO_MAX = 60;           // 한 쪽에 붙이는 것
const CAL_SPAN_MAX = 366;          // 일정 하나의 최대 날 수
const CAL_UP_DIR = 'assets/uploads/cal';

/** 목록 · 최근 글 · RSS 등에서 뺄 글: 캘린더 데코 저장용 글 (쪽마다 하나, 사람이 쓴 글이 아님). $a = posts 표 별칭 */
function post_listed_sql(string $a = 'p'): string
{
    $col = $a === '' ? 'meta' : "$a.meta";
    return "($col IS NULL OR $col NOT LIKE '%\"cal\":{\"k\":\"dc\"%')";
}

function cal_board(string $slug): array
{
    $b = board_by_slug($slug);
    if (board_type($b) !== 'cal') throw new HttpError('캘린더 게시판이 아닙니다.', 400);
    if (!can((int)$b['read_level'])) deny();
    return $b;
}

function cal_date_ok(string $d): bool
{
    return (bool)preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

/** 쪽 키 → [키, 시작일, 끝일] (주는 일요일 시작, 달은 그 달 달력 6주) */
function cal_page(string $p): array
{
    if (preg_match('/^m:(\d{4})-(\d{2})$/', $p, $m) && checkdate((int)$m[2], 1, (int)$m[1])) {
        $first = strtotime("$m[1]-$m[2]-01");
        $start = $first - (int)date('w', $first) * 86400;
        return ["m:$m[1]-$m[2]", date('Y-m-d', $start), date('Y-m-d', $start + 41 * 86400)];
    }
    if (preg_match('/^w:(\d{4}-\d{2}-\d{2})$/', $p, $m) && cal_date_ok($m[1])) {
        $t = strtotime($m[1]); $t -= (int)date('w', $t) * 86400;
        return ['w:' . date('Y-m-d', $t), date('Y-m-d', $t), date('Y-m-d', $t + 6 * 86400)];
    }
    $d = preg_match('/^d:(\d{4}-\d{2}-\d{2})$/', $p, $m) && cal_date_ok($m[1]) ? $m[1] : date('Y-m-d');
    return ["d:$d", $d, $d];
}

function cal_meta(array $r): array
{
    $m = post_meta($r)['cal'] ?? [];
    return is_array($m) ? $m : [];
}

/** 데코 항목 하나 검사 (u 는 부르는 쪽이 정함) */
function cal_clean_item($it): ?array
{
    if (!is_array($it)) return null;
    $k = (string)($it['k'] ?? '');
    $num = fn($v, $min, $max, $def) => is_numeric($v) ? max($min, min($max, round((float)$v, 4))) : $def;
    $o = ['id' => preg_match('/^[a-z0-9]{4,12}$/', (string)($it['id'] ?? '')) ? (string)$it['id'] : bin2hex(random_bytes(4)),
          'k' => $k, 'x' => $num($it['x'] ?? 0, -0.2, 1.2, 0.1), 'y' => $num($it['y'] ?? 0, -0.2, 6, 0.1), 'w' => $num($it['w'] ?? 0.2, 0.03, 1.2, 0.2),
          'r' => $num($it['r'] ?? 0, -180, 180, 0), 'z' => (int)$num($it['z'] ?? 1, 1, 999, 1)];
    if ($k === 'tx') {
        $tx = trim(str_replace("\r", '', (string)($it['tx'] ?? '')));
        if ($tx === '' || !mb_check_encoding($tx, 'UTF-8')) return null;
        $o['tx'] = mb_substr($tx, 0, 300);
        $o['st'] = in_array($it['st'] ?? '', CAL_TEXT_ST, true) ? $it['st'] : 'plain';
        $o['c'] = in_array($it['c'] ?? '', CAL_COLORS, true) ? $it['c'] : '';
        return $o;
    }
    if ($k === 'im') {
        $src = (string)($it['src'] ?? '');
        // 우리 서버에 올린 그림만 (스티커 보관함 · 캘린더에 올린 것)
        if ((!preg_match('~^assets/uploads/(cal|sticker)/[A-Za-z0-9_./-]{1,120}\.(png|jpe?g|gif|webp)$~', $src)
             && !preg_match('~^assets/packs/[a-z0-9-]{1,40}/boards/cal/img/[a-z0-9_-]{1,40}\.(png|webp)$~', $src)) || str_contains($src, '..')) return null;   // 올린 그림 · 팩의 기본 스티커
        $o['src'] = $src;
        $o['fr'] = in_array($it['fr'] ?? '', CAL_FRAMES, true) ? $it['fr'] : 'none';
        return $o;
    }
    return null;
}

/** 메인 화면 캘린더 블록 · 위젯이 연결한 게시판의 일정: [{d: 시작, e: 끝(여러 날이면), t: 제목, c: 색}] — 못 읽거나 캘린더가 아니면 빈 목록 */
function cal_block_events(string $slug): array
{
    $b = $slug !== '' ? q1('SELECT * FROM {boards} WHERE slug = ?', [$slug]) : null;
    if (!$b || board_type($b) !== 'cal' || !can((int)$b['read_level'])) return [];
    $lo = date('Y-m-d', strtotime('-1 year')); $hi = date('Y-m-d', strtotime('+2 years'));
    $out = [];
    foreach (qall('SELECT title, meta FROM {posts} WHERE board_id = ? ORDER BY id LIMIT 3000', [$b['id']]) as $r) {
        $m = cal_meta($r);
        if (($m['k'] ?? '') !== 'ev') continue;
        $s = (string)($m['s'] ?? ''); $e = (string)($m['e'] ?? $s);
        if (!cal_date_ok($s) || !cal_date_ok($e) || $e < $lo || $s > $hi) continue;
        $x = ['d' => $s, 't' => mb_substr((string)$r['title'], 0, 40), 'c' => (string)($m['c'] ?? '')];
        if ($e > $s) $x['e'] = $e;
        $out[] = $x;
        if (count($out) >= 400) break;
    }
    usort($out, fn($a, $b2) => strcmp($a['d'], $b2['d']));
    return $out;
}

/** 쪽 자료: 그 기간에 걸친 일정 · (일간이면) 그날 일기 · 그 쪽의 데코 · 작은 달력 표시 */
function cal_data(string $slug, string $page, string $mm = ''): array
{
    $b = cal_board($slug);
    [$key, $from, $to] = cal_page($page);
    $u = current_user();
    $uid = $u ? (int)$u['id'] : 0;
    $rows = qall('SELECT id, user_id, author_name, title, meta, created_at, updated_at FROM {posts} WHERE board_id = ? ORDER BY id LIMIT 3000', [$b['id']]);
    $evs = $dys = []; $deco = null; $marks = [];
    if (!preg_match('/^\d{4}-\d{2}$/', $mm)) $mm = substr($key[0] === 'm' ? substr($key, 2) : substr($from, 0, 7), 0, 7);
    foreach ($rows as $r) {
        $m = cal_meta($r);
        $k = (string)($m['k'] ?? '');
        if ($k === 'ev') {
            $s = (string)($m['s'] ?? ''); $e = (string)($m['e'] ?? $s);
            if (!cal_date_ok($s) || !cal_date_ok($e)) continue;
            if ($s <= $to && $e >= $from) $evs[] = ['id' => (int)$r['id'], 't' => (string)$r['title'], 's' => $s, 'e' => $e, 'c' => (string)($m['c'] ?? ''),
                'memo' => (string)($m['memo'] ?? ''), 'by' => (string)$r['author_name'], 'can' => can_edit_post($r)];
            // 작은 달력: 그 달에 걸친 날 표시
            if (substr($s, 0, 7) <= $mm && substr($e, 0, 7) >= $mm) {
                for ($t = max(strtotime($s), strtotime("$mm-01")), $end = min(strtotime($e), strtotime(date('Y-m-t', strtotime("$mm-01")))); $t <= $end; $t += 86400) $marks[date('Y-m-d', $t)] = 1;
            }
        } elseif ($k === 'dy') {
            $d = (string)($m['d'] ?? '');
            if (substr($d, 0, 7) === $mm) $marks[$d] = 1;
            if ($key[0] === 'd' && $d === $from) {
                $text = content_load((int)$r['id']);
                $dys[] = ['id' => (int)$r['id'], 'd' => $d, 'by' => (string)$r['author_name'], 'body' => (string)render_body($text), 'can' => can_edit_post($r),
                          'text' => can_edit_post($r) ? $text : '', 'at' => fmt_time((int)$r['created_at'])];
            }
        } elseif ($k === 'dc' && ($m['p'] ?? '') === $key) {
            $deco = $m['items'] ?? [];
        }
    }
    usort($evs, fn($a, $b2) => [$a['s'], $b2['e']] <=> [$b2['s'], $a['e']]);
    $isAdmin = can(LV_ADMIN);
    $items = [];
    foreach ((array)$deco as $it) if ($c = cal_clean_item($it)) $items[] = $c + ['u' => (int)($it['u'] ?? 0), 'can' => $isAdmin || ($uid && (int)($it['u'] ?? 0) === $uid)];
    return ['board' => ['slug' => $b['slug'], 'name' => $b['name']], 'page' => $key, 'from' => $from, 'to' => $to, 'mm' => $mm,
            'events' => $evs, 'diaries' => $dys, 'deco' => $items, 'marks' => array_keys($marks),
            'can_write' => can((int)$b['write_level']), 'me' => $uid, 'today' => date('Y-m-d'), 'colors' => CAL_COLORS];
}

/** 일정 저장 (새로 / 고침) */
function cal_ev_save(string $slug, int $id, $ev): int
{
    $b = cal_board($slug);
    $e = is_array($ev) ? $ev : [];
    $t = str_opt((string)($e['t'] ?? ''), 60);
    if ($t === '') throw new FormError('일정 이름을 입력해 주십시오.');
    $s = (string)($e['s'] ?? ''); $en = (string)($e['e'] ?? $s);
    if (!cal_date_ok($s)) throw new FormError('시작 날짜가 올바르지 않습니다.');
    if (!cal_date_ok($en) || $en < $s) $en = $s;
    if ((strtotime($en) - strtotime($s)) / 86400 > CAL_SPAN_MAX) throw new FormError('일정은 ' . CAL_SPAN_MAX . '일까지 이어질 수 있습니다.');
    $existing = null;
    if ($id) {
        $existing = post_by_id($id);
        if ((int)$existing['board_id'] !== (int)$b['id'] || (cal_meta($existing)['k'] ?? '') !== 'ev' || !can_edit_post($existing)) deny();
    } elseif (!can((int)$b['write_level'])) deny();
    if ($m = ip_block_msg()) throw new FormError($m);
    $meta = ['cal' => ['k' => 'ev', 's' => $s, 'e' => $en, 'c' => in_array($e['c'] ?? '', CAL_COLORS, true) ? $e['c'] : '',
                       'memo' => mb_substr(trim(str_replace("\r", '', (string)($e['memo'] ?? ''))), 0, 500)]];
    return post_save($existing, $b, ['title' => $t, 'content' => '', 'author_name' => ''], [], $meta);
}

/** 일기 저장 (새로 / 고침) */
function cal_dy_save(string $slug, int $id, string $d, string $text): int
{
    $b = cal_board($slug);
    if (!cal_date_ok($d)) throw new FormError('날짜가 올바르지 않습니다.');
    $text = trim(str_replace("\r\n", "\n", $text));
    if ($text === '') throw new FormError('일기 내용을 입력해 주십시오.');
    if (!mb_check_encoding($text, 'UTF-8')) throw new FormError('글자를 읽지 못했습니다.');
    if (strlen($text) > 60000) throw new FormError('일기가 너무 깁니다.');
    $existing = null;
    if ($id) {
        $existing = post_by_id($id);
        if ((int)$existing['board_id'] !== (int)$b['id'] || (cal_meta($existing)['k'] ?? '') !== 'dy' || !can_edit_post($existing)) deny();
    } elseif (!can((int)$b['write_level'])) deny();
    if ($m = ip_block_msg()) throw new FormError($m);
    $title = (int)substr($d, 5, 2) . '월 ' . (int)substr($d, 8, 2) . '일';
    return post_save($existing, $b, ['title' => $title, 'content' => $text, 'author_name' => ''], [], ['cal' => ['k' => 'dy', 'd' => $d]]);
}

/** 일정 · 일기 지우기 (자기 것 · 관리자) */
function cal_del(int $id, string $kind): string
{
    $p = post_by_id($id);
    if (($p['board_type'] ?? '') !== 'cal' || (cal_meta($p)['k'] ?? '') !== $kind || !can_edit_post($p)) deny();
    post_delete($p);
    return (string)$p['board_slug'];
}

/** 데코 저장: 보낸 목록 중 자기 것(관리자는 모두)만 반영, 다른 사람 것은 서버에 있던 그대로 */
function cal_deco_save(string $slug, string $page, $items): void
{
    $b = cal_board($slug);
    if (!can((int)$b['write_level'])) deny();
    if ($m = ip_block_msg()) throw new FormError($m);
    [$key] = cal_page($page);
    $u = current_user();
    $uid = $u ? (int)$u['id'] : 0;
    $admin = can(LV_ADMIN);
    $row = null;
    foreach (qall('SELECT id, user_id, meta FROM {posts} WHERE board_id = ? ORDER BY id', [$b['id']]) as $r) {
        $m = cal_meta($r);
        if (($m['k'] ?? '') === 'dc' && ($m['p'] ?? '') === $key) { $row = $r; break; }
    }
    $old = $row ? (array)(cal_meta($row)['items'] ?? []) : [];
    $mine = fn($it) => $admin || ($uid && (int)($it['u'] ?? 0) === $uid);
    $out = [];
    foreach ($old as $it) if (is_array($it) && !$mine($it)) $out[$it['id'] ?? ''] = $it;   // 남의 것은 그대로
    $oldById = [];
    foreach ($old as $it) if (is_array($it) && isset($it['id'])) $oldById[$it['id']] = $it;
    foreach (is_array($items) ? $items : [] as $it) {
        $c = cal_clean_item($it);
        if (!$c) continue;
        $prev = $oldById[$c['id']] ?? null;
        if ($prev && !$mine($prev)) continue;               // 남의 것을 고치려 함 → 무시
        $c['u'] = $prev ? (int)($prev['u'] ?? 0) : $uid;   // 붙인 사람은 처음 그대로
        $out[$c['id']] = $c;
    }
    $out = array_slice(array_values($out), 0, CAL_DECO_MAX);
    $meta = ['cal' => ['k' => 'dc', 'p' => $key, 'items' => $out]];
    $mj = json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($row) q('UPDATE {posts} SET meta = ?, updated_at = ? WHERE id = ?', [$mj, time(), $row['id']]);
    else post_save(null, $b, ['title' => 'deco ' . $key, 'content' => '', 'author_name' => $u ? '' : '손님'], [], $meta);
}

/** 그림 올리기 (데코 · 낙서) → {src, w, h} */
function cal_upload(string $slug): array
{
    $b = cal_board($slug);
    if (!can((int)$b['write_level'])) deny();
    if ($m = ip_block_msg()) throw new FormError($m);
    if (!rate_allow('calup:' . rate_actor(), 30, 600)) throw new FormError('그림을 너무 많이 올리고 있습니다. 잠시 후 다시 시도해 주십시오.');
    $opt = board_opt($b);
    $err = null;
    $im = post_image_store($_FILES['file'] ?? [], ['img_kb' => max(1024, (int)$opt['img_kb'])] + $opt, $err);
    if ($err) throw new FormError($err);
    if (!$im) throw new FormError('그림을 골라 주십시오.');
    // 글 그림 폴더에 저장됨 → 캘린더 폴더로 옮김 (보관함에서 다시 쓰게)
    $dir = ROOT . '/' . CAL_UP_DIR;
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $name = basename($im['src']);
    if (@rename(ROOT . '/' . $im['src'], "$dir/$name")) { thumb_delete($im['src']); $im['src'] = CAL_UP_DIR . '/' . $name; }
    return $im;
}

/** 스티커 보관함: 메인 화면 스티커 + 캘린더에 올린 그림 (최근 것부터) */
function cal_lib(string $slug): array
{
    $b = cal_board($slug);
    if (!can((int)$b['write_level'])) deny();
    $list = [];
    // 팩의 기본 스티커 (반짝이 등): 캘린더 화면을 준 팩의 boards/cal/img 의 png
    $pk = board_types()['cal'][3] ?? '';
    if ($pk !== '' && preg_match('/^[a-z0-9-]{1,40}$/', $pk)) {
        foreach (glob(ROOT . '/' . PACK_DIR . "/$pk/boards/cal/img/*.png") ?: [] as $f) $list[] = [PACK_DIR . "/$pk/boards/cal/img/" . basename($f), PHP_INT_MAX, 'pack'];
    }
    foreach ([STICKER_DIR, CAL_UP_DIR] as $dir) {
        foreach (glob(ROOT . '/' . $dir . '/*') ?: [] as $f) if (preg_match('/\.(png|jpe?g|gif|webp)$/i', $f)) $list[] = [$dir . '/' . basename($f), (int)@filemtime($f), $dir === STICKER_DIR ? 'sticker' : 'cal'];
    }
    usort($list, fn($a, $c) => $c[1] <=> $a[1]);
    return ['files' => array_map(fn($x) => ['src' => $x[0], 'from' => $x[2]], array_slice($list, 0, 300))];
}
