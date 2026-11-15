<?php
defined('APP') || exit;

/**
 * 메인 화면 — 원룸형(쿼터뷰 도트 방) / 그리드형(블록).
 * 원룸 데이터는 그대로 JSON 으로 내려보내고 assets/room.js 가 그림. 가구 하나하나가 메뉴.
 * 그리드 블록은 스킨의 block_<종류>.html 템플릿으로 출력.
 */

const ROOM_SIZE_MIN = 1;
const ROOM_SIZE_MAX = 16;
const ROOM_ITEM_MAX = 120;
const ROOM_CHAR_MAX = 8;    // 방 캐릭터 최대 마리 수
const ROOM_FLOORS = 'pdtkscgwonfbxh'; // 마루 짙은마루 타일 체크 돌 카펫 잔디 물 콘크리트 단색 꽃밭 빛나는물 독 온천
const ROOM_WALLS = 'abcdefghijkl'; // 단색 줄무늬 벽돌 나무판넬 돌 나무울타리 유리 블라인드유리 반벽 철제울타리 흰원목울타리 정원울타리
const ROOM_LEVELS = 3;
const ROOM_PACK_ID = '/^[a-z0-9_\-]{1,30}\/[a-z0-9\-]{1,60}$/';
const ROOM_OPTS = [
    'palette' => ['색', ['token' => '사이트 색 따라감', 'natural' => '내추럴 (나무·패브릭)'], 'natural'],
    'time'    => ['시간대', ['auto' => '방문자 시간 따라감', 'day' => '낮', 'evening' => '저녁', 'night' => '밤'], 'auto'],
    'weather' => ['날씨', ['clear' => '맑음', 'cloudy' => '흐림', 'rain' => '비', 'snow' => '눈'], 'clear'],
    'base'    => ['원본 칸', ['32' => '32 × 32', '64' => '64 × 64 (기본)'], '64'],
    'cell'    => ['화면 칸', ['32' => '32px', '64' => '64px', '128' => '128px'], '64'],
];

const GRID_BLOCKS = [
    'posts'  => ['최근 글', 'list-dashes'],
    'clock'  => ['시계', 'clock'],
    'gauge'  => ['게이지', 'chart-bar'],
    'image'  => ['이미지', 'image'],
    'text'   => ['텍스트', 'text-t'],
    'link'   => ['바로가기', 'arrow-up-right'],
    'shape'  => ['도형', 'asterisk'],
    'menu'   => ['메뉴', 'list'],
    'ticker' => ['흐르는 글', 'megaphone-simple'],
    'calendar' => ['캘린더', 'calendar-dots'],
    'profile' => ['로그인 · 프로필', 'user-circle'],
    'dday'   => ['디데이', 'hourglass-medium'],
    'slider' => ['이미지 슬라이더', 'slideshow'],
    'links'  => ['링크 모음', 'squares-four'],
    'music'  => ['뮤직 플레이어', 'music-notes'],
    'neighbors' => ['이웃 새 글', 'rss'],
    'nblinks' => ['이웃 목록', 'users-three'],
];
const GRID_BLOCK_MAX = 40;

/** 블록 종류 전부: 엔진 블록(GRID_BLOCKS) + 팩 블록 → type => [이름, 아이콘] */
function grid_block_types(): array
{
    $t = GRID_BLOCKS;
    foreach (grid_pack_blocks() as $k => $b) if (!isset($t[$k])) $t[$k] = [$b['name'], $b['icon']];
    return $t;
}
/** 팩 블록의 CSS · JS 태그 (그리드 · 방 위젯 화면에) */
function grid_pack_assets(): string
{
    $h = '';
    foreach (grid_pack_blocks() as $b) {
        foreach ($b['css'] as $u) $h .= '<link rel="stylesheet" href="' . h($u) . '">';
        foreach ($b['js'] as $u) $h .= '<script src="' . h($u) . '" defer></script>';
    }
    return $h;
}

/** 캘린더: 최근 400일 동안 글을 쓴 날 {Y-m-d: 글 수} — 지금 사람이 읽을 수 있는 게시판의 글만 */
function cal_written_days(): array
{
    $rows = qall('SELECT p.created_at FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE b.read_level <= ? AND p.created_at >= ? AND ' . post_listed_sql('p') . ' ORDER BY p.id DESC LIMIT 5000',
        [user_level(), time() - 400 * 86400]);
    $out = [];
    foreach ($rows as $r) { $d = date('Y-m-d', (int)$r['created_at']); $out[$d] = ($out[$d] ?? 0) + 1; }
    return $out;
}
/** 캘린더에서 날짜를 눌렀을 때: 그날 쓴 글 + 그날 끝낸 할 일 (일정 관리 팩이 있으면) */
function cal_day(string $d): array
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) throw new HttpError('날짜가 올바르지 않습니다.', 400);
    $t0 = strtotime($d . ' 00:00:00');
    $rows = qall('SELECT p.id, p.title, p.created_at, b.name AS board, b.type FROM {posts} p JOIN {boards} b ON b.id = p.board_id
                  WHERE b.read_level <= ? AND p.created_at >= ? AND p.created_at < ? AND ' . post_listed_sql('p') . ' ORDER BY p.created_at LIMIT 60', [user_level(), $t0, $t0 + 86400]);
    $posts = array_map(fn($r) => ['title' => (string)$r['title'], 'url' => url('post', ['id' => $r['id']]), 'board' => (string)$r['board'], 'time' => date('H:i', (int)$r['created_at'])], $rows);
    $done = function_exists('todo_done_on') ? todo_done_on($d) : [];
    return ['date' => $d, 'posts' => $posts, 'done' => $done];
}
/** 위젯 테마: 블록 모양만 바꿈 (색은 사이트 토큰을 그대로 씀) */
const GRID_THEMES = ['hud' => 'HUD (선·눈금)', 'glass' => '유리', 'win' => '윈도우'];
/** 테마마다 블록 제목(머리글)을 기본으로 보일지 */
const GRID_THEME_TITLES = ['hud' => true, 'glass' => false, 'win' => true];
/** 위젯 테마 전부: 엔진 것 + 디자인 팩 것. id => [이름, 제목 기본으로 보임, 팩 CSS 주소|null]. 팩 것의 판 클래스는 th-팩-key */
function grid_themes(): array
{
    static $t = null;
    if ($t !== null) return $t;
    $t = [];
    foreach (GRID_THEMES as $k => $n) $t[$k] = [$n, GRID_THEME_TITLES[$k] ?? true, null];
    foreach (packs('design') as $p) foreach ((array)($p['j']['grid_themes'] ?? []) as $x) {
        $key = (string)($x['key'] ?? '');
        if (!preg_match('/^[a-z0-9\-]{1,30}$/', $key)) continue;
        $t[$p['id'] . '.' . $key] = [str_opt($x['name'] ?? '', 30) ?: $key, ($x['titles'] ?? true) !== false, pack_file($p, $x['css'] ?? null)];
    }
    return $t;
}
/** 마우스를 올렸을 때 반응 */
const GRID_HOVERS = ['lift' => '떠오르기', 'heat' => '열 지도 (커서 주변이 포인트 색으로)', 'push' => '눌려 밀리기 (블록)', 'tilt' => '판 전체가 기울기', 'none' => '없음'];
/** 블록 옵션 중 여러 줄 글 (한 줄 = 항목 하나, 칸은 " | " 로 나눔) */
const GRID_LINES = ['events' => 2000, 'items' => 3000, 'srcs' => 3000];

function room_default(): array
{
    return [
        'w' => 7, 'd' => 7, 'wh' => 32, 'floors' => 1, 'palette' => 'natural', 'time' => 'auto', 'weather' => 'clear', 'base' => 64, 'cell' => 64,
        'levels' => [['tiles' => array_fill(0, 7, str_repeat('p0', 7)), 'walls' => room_auto_walls(7, 7)]],
        'items' => [], // 가구는 관리자가 올린 그림(u:) 또는 에셋 팩(p:)으로만
    ];
}

function grid_default(): array
{
    return [
        'cols' => 4, 'row' => 120, 'gap' => 8, 'theme' => 'hud', 'square' => false, 'titles' => 'auto', 'pad' => 16, 'hover' => 'lift',
        'blocks' => [
            ['type' => 'text', 'x' => 1, 'y' => 1, 'w' => 2, 'h' => 2, 'opt' => ['title' => 'WELCOME', 'body' => "어서 오세요.\n관리자 > 메인 화면에서 블록을 바꿀 수 있습니다.", 'size' => 'l']],
            ['type' => 'clock', 'x' => 3, 'y' => 1, 'w' => 1, 'h' => 1, 'opt' => ['title' => 'LOCAL TIME']],
            ['type' => 'shape', 'x' => 4, 'y' => 1, 'w' => 1, 'h' => 1, 'opt' => ['kind' => 'blob', 'tone' => 'text-sub']],
            ['type' => 'gauge', 'x' => 3, 'y' => 2, 'w' => 2, 'h' => 1, 'opt' => ['title' => 'POSTS', 'mode' => 'posts', 'goal' => 100]],
            ['type' => 'posts', 'x' => 1, 'y' => 3, 'w' => 2, 'h' => 2, 'opt' => ['title' => '최근 글', 'board' => '', 'count' => 6]],
            ['type' => 'menu', 'x' => 3, 'y' => 3, 'w' => 1, 'h' => 2, 'opt' => ['title' => 'INDEX']],
            ['type' => 'shape', 'x' => 4, 'y' => 3, 'w' => 1, 'h' => 1, 'opt' => ['kind' => 'halftone', 'tone' => 'text']],
            ['type' => 'ticker', 'x' => 4, 'y' => 4, 'w' => 1, 'h' => 1, 'opt' => ['text' => 'NOW OPEN · 놀러 와 주셔서 고마워요 ·']],
        ],
    ];
}

/** 타일 뒤쪽 가장자리를 따라 세우는 기본 벽 */
function room_auto_walls(int $w, int $d, ?array $rows = null): array
{
    $has = function ($x, $y) use ($rows, $w, $d) {
        if ($x < 0 || $y < 0 || $x >= $w || $y >= $d) return false;
        return $rows === null || (isset($rows[$y][$x * 2]) && $rows[$y][$x * 2] !== '.');
    };
    $out = [];
    for ($y = 0; $y < $d; $y++) for ($x = 0; $x < $w; $x++) {
        if (!$has($x, $y)) continue;
        if (!$has($x - 1, $y)) $out[] = "$x,$y,l,a";
        if (!$has($x, $y - 1)) $out[] = "$x,$y,r,a";
    }
    return $out;
}

/** 링크: 내부 상대주소(./?…) 또는 http(s) 만 */
/** 블록·가구 링크: 내부 주소(./?…) 또는 http(s). 'naver.com' 처럼 주소만 적으면 https:// 를 붙여 바깥 주소로 */
function home_link($v): string
{
    $v = str_opt($v, 500);
    if ($v !== '' && !preg_match('~^(\./|/|\?|#|[a-z][a-z0-9+.\-]*:(?!\d))~i', $v) && preg_match('~^(www\.)?[a-z0-9\-]+(\.[a-z0-9\-]+)+(:\d+)?([/?#]\S*)?$~i', $v)) $v = 'https://' . $v;
    return $v !== '' && safe_url($v) !== '#' ? $v : '';
}

/** 바깥 주소인지 (새 탭으로 엶) */
function home_ext(string $u): bool
{
    return (bool)preg_match('~^https?://~i', $u);
}

function room_normalize($in): array
{
    $in = is_array($in) ? $in : [];
    $d = room_default();
    $out = ['items' => []];
    foreach (['w', 'd'] as $k) $out[$k] = isset($in[$k]) && is_numeric($in[$k]) ? clamp((int)$in[$k], ROOM_SIZE_MIN, ROOM_SIZE_MAX) : $d[$k];
    $out['wh'] = isset($in['wh']) && is_numeric($in['wh']) ? clamp((int)$in['wh'], 8, 64) : $d['wh'];
    foreach (ROOM_OPTS as $k => [, $opt, $def]) $out[$k] = isset($opt[(string)($in[$k] ?? '')]) ? (string)$in[$k] : $def;
    $out['base'] = (int)$out['base'];
    $out['cell'] = max($out['base'], (int)$out['cell']); // 화면 칸은 원본보다 작을 수 없음 (축소하면 픽셀이 깨짐)
    // 층마다 타일(줄마다 "재질+단차" 2글자, 빈 칸 "..") 과 벽("x,y,l|r,재질")
    $out['floors'] = isset($in['floors']) && is_numeric($in['floors']) ? clamp((int)$in['floors'], 1, ROOM_LEVELS) : 1;
    $levels = isset($in['levels']) && is_array($in['levels']) ? $in['levels'] : null;
    if ($levels === null) {
        // 예전 데이터: tiles 하나 + 벽 자동 → 1층으로
        $oldFloor = ['plank' => 'p', 'checker' => 'k', 'plain' => 'n', 'tile' => 't'][$in['floor'] ?? ''] ?? 'p';
        $tiles = isset($in['tiles']) && is_array($in['tiles']) ? $in['tiles'] : null;
        $levels = [['tiles' => $tiles ?? array_fill(0, $out['d'], str_repeat($oldFloor . '0', $out['w'])), 'walls' => null, 'auto' => $in['walls'] ?? 'both']];
    }
    // 팩 재질 목록 (타일·벽의 대문자 A~Z 가 이 목록의 순번)
    foreach (['mats', 'wmats'] as $k) {
        $out[$k] = [];
        foreach (array_slice(is_array($in[$k] ?? null) ? $in[$k] : [], 0, 26) as $id) {
            $out[$k][] = is_string($id) && preg_match(ROOM_PACK_ID, $id) ? $id : '';
        }
    }
    $out['levels'] = [];
    for ($L = 0; $L < $out['floors']; $L++) {
        $lv = is_array($levels[$L] ?? null) ? $levels[$L] : [];
        $rows = [];
        for ($y = 0; $y < $out['d']; $y++) {
            $src = isset($lv['tiles'][$y]) && is_string($lv['tiles'][$y]) ? $lv['tiles'][$y] : '';
            $row = '';
            for ($x = 0; $x < $out['w']; $x++) {
                $cell = substr($src, $x * 2, 2);
                if (preg_match('/^([' . ROOM_FLOORS . 'A-Z])([0-69])$/', $cell, $m)) $row .= $m[1] . ($m[2] === '9' ? '9' : min(2, (int)$m[2]));   // 9 = 납작하게 (평평보다 한 단 낮음)
                else $row .= '..';
            }
            $rows[] = $row;
        }
        $walls = [];
        if (isset($lv['walls']) && is_array($lv['walls'])) {
            foreach (array_slice($lv['walls'], 0, 600) as $w) {
                // 앞쪽 가장자리(x = w, y = d)에도 설 수 있음 (울타리 등)
                if (is_string($w) && preg_match('/^(\d{1,2}),(\d{1,2}),([lr]),([' . ROOM_WALLS . 'A-Z])$/', $w, $m) && $m[1] <= $out['w'] && $m[2] <= $out['d']) $walls[] = $w;
            }
        } elseif ($L === 0) {
            $mode = $lv['auto'] ?? 'both';
            foreach (room_auto_walls($out['w'], $out['d'], $rows) as $w) {
                $s = explode(',', $w)[2];
                if ($mode === 'both' || ($mode === 'left' && $s === 'l') || ($mode === 'right' && $s === 'r')) $walls[] = $w;
            }
        }
        $out['levels'][] = ['tiles' => $rows, 'walls' => array_values(array_unique($walls))];
    }
    // 캐릭터 목록 (예전 한 마리 char 는 목록의 첫 마리로)
    $list = is_array($in['chars'] ?? null) ? $in['chars'] : (is_array($in['char'] ?? null) ? [$in['char'] + ['id' => 'c0']] : []);
    $out['chars'] = [];
    foreach (array_slice($list, 0, ROOM_CHAR_MAX) as $c) if (is_array($c)) $out['chars'][] = room_char_clean($c);
    if (!isset($in['items']) || !is_array($in['items'])) return ['items' => $d['items']] + $out;
    foreach (array_slice($in['items'], 0, ROOM_ITEM_MAX) as $it) {
        // 코드로 그린 기본 가구는 빠짐 → 올린 그림(u:)·에셋 팩(p:)·계단(s:, 코드로 그림)만 남김
        if (!is_array($it) || !preg_match('/^(u:[a-z0-9\-]{1,30}|p:[a-z0-9_\-]{1,30}\/[a-z0-9\-]{1,60}|s:[fjkl])$/', (string)($it['m'] ?? ''))) continue;
        $o = ['m' => (string)$it['m'], 'label' => str_opt($it['label'] ?? '', 30), 'link' => home_link($it['link'] ?? '')];
        if (in_array($it['wall'] ?? '', ['l', 'r'], true)) {
            $o['wall'] = $it['wall'];
            $o['u'] = clamp((int)($it['u'] ?? 0), 0, ROOM_SIZE_MAX * 8);
            $o['v'] = clamp((int)($it['v'] ?? 0), 0, 64);
            $o['p'] = clamp((int)($it['p'] ?? 0), 0, ROOM_SIZE_MAX - 1); // 어느 줄의 벽인지
            $o['f'] = clamp((int)($it['f'] ?? 0), 0, ROOM_LEVELS - 1);
            if (!empty($it['k'])) $o['k'] = clamp((int)$it['k'], 0, 30); // 팩 가구의 모양 번호 (벽 가구는 v 가 높이라서 k)
        } else {
            // 소품은 칸에 맞추지 않고 1/8칸 단위로 놓임
            $o['x'] = clamp((int)round((float)($it['x'] ?? 0) * 8), 0, (ROOM_SIZE_MAX - 1) * 8) / 8;
            $o['y'] = clamp((int)round((float)($it['y'] ?? 0) * 8), 0, (ROOM_SIZE_MAX - 1) * 8) / 8;
            $o['lift'] = clamp((int)($it['lift'] ?? 0), 0, 40);
            // 층: 0 바닥재 / 1 가구 / 2 가구 위 (없으면 화면에서 가구 종류로 정함)
            if (isset($it['lv']) && is_numeric($it['lv'])) $o['lv'] = clamp((int)$it['lv'], 0, 2);
            elseif ($o['lift'] > 0) $o['lv'] = 1; // 예전 데이터: 높이만 있던 것은 층 1
            $o['f'] = clamp((int)($it['f'] ?? 0), 0, ROOM_LEVELS - 1); // 몇 층에 놓였는지
            if (!empty($it['v'])) $o['v'] = clamp((int)$it['v'], 0, 30); // 팩 가구의 모양·방향 번호
        }
        if (!empty($it['flip'])) $o['flip'] = true;
        if (isset($it['sh']) && in_array((string)$it['sh'], ['0', '1'], true)) $o['sh'] = (int)$it['sh'];   // 벽 그림 방향: 1 글자 방향 유지(기울기만) · 0 좌우 뒤집기 (없으면 자동)
        if (isset($it['music'])) $o['music'] = (bool)$it['music'];   // 뮤직 플레이어와 연결 (없으면 가구 이름으로 정함)
        $layer = (int)($it['layer'] ?? 0);
        if ($layer) $o['layer'] = clamp($layer, -5, 5);
        $tint = design_hex((string)($it['tint'] ?? ''));
        if ($tint) $o['tint'] = $tint;
        $out['items'][] = $o;
    }
    return $out;
}

/**
 * 방 캐릭터 한 마리 (혼자 돌아다님, 목록 chars 의 한 칸): id · name · on · 그림 12장 sp = {f 앞 · b 뒤 · l 왼쪽 · r 오른쪽: [서 있기, 걷기1, 걷기2]} · size(%) · speed(%)
 * 그림은 assets/uploads/char/ (room.js 가 그림)
 */
function room_char_clean($c): array
{
    $c = is_array($c) ? $c : [];
    $sp = [];
    foreach (['f', 'b', 'l', 'r'] as $d) {
        $row = [];
        for ($i = 0; $i < 3; $i++) {
            $f = (string)($c['sp'][$d][$i] ?? '');
            $row[] = preg_match('/^[a-f0-9]{12}\.(png|gif|webp)$/', $f) && is_file(ROOT . '/assets/uploads/char/' . $f) ? $f : '';
        }
        $sp[$d] = $row;
    }
    return ['id' => preg_match('/^[a-z0-9]{1,12}$/', (string)($c['id'] ?? '')) ? (string)$c['id'] : 'c' . bin2hex(random_bytes(3)),
        'name' => str_opt($c['name'] ?? '', 20), 'on' => ($c['on'] ?? '0') === '1' ? '1' : '0', 'sp' => $sp,
        'size' => clamp((int)($c['size'] ?? 100), 30, 300), 'speed' => clamp((int)($c['speed'] ?? 100), 20, 300)];
}

function grid_normalize($in): array
{
    $in = is_array($in) ? $in : [];
    $d = grid_default();
    $out = [
        'cols' => isset($in['cols']) && is_numeric($in['cols']) ? clamp((int)$in['cols'], 2, 12) : $d['cols'],
        'row' => isset($in['row']) && is_numeric($in['row']) ? clamp((int)$in['row'], 60, 320) : $d['row'],
        'gap' => isset($in['gap']) && is_numeric($in['gap']) ? clamp((int)$in['gap'], 0, 16) : $d['gap'],
        // 엔진에 있던 윈도우 (98)은 A 팩으로 옮김 (pack-a.win98). 팩이 없거나 꺼졌으면 윈도우로
        'theme' => (function ($v) use ($d) { if ($v === 'win98') $v = isset(grid_themes()['pack-a.win98']) ? 'pack-a.win98' : 'win'; return isset(grid_themes()[$v]) ? $v : $d['theme']; })((string)($in['theme'] ?? '')),
        'square' => !empty($in['square']),
        'titles' => in_array($in['titles'] ?? '', ['auto', 'show', 'hide'], true) ? $in['titles'] : 'auto',
        'pad' => isset($in['pad']) && is_numeric($in['pad']) ? clamp((int)$in['pad'], 0, 40) : $d['pad'],
        'hover' => isset(GRID_HOVERS[$in['hover'] ?? '']) ? $in['hover'] : $d['hover'],
        // 방향: 세로형(모바일 기준, 열 4개까지) / 가로형(좁은 화면에서는 넘치는 블록이 아래로)
        // (방향 값이 없던 예전 그리드는 열이 5개 이상이면 가로형으로 → 배치가 깨지지 않게)
        'orient' => isset($in['orient']) ? ($in['orient'] === 'landscape' ? 'landscape' : 'portrait') : ((int)($in['cols'] ?? 4) > 4 ? 'landscape' : 'portrait'),
        'blocks' => [],
    ];
    if ($out['orient'] === 'portrait') $out['cols'] = min($out['cols'], 4);
    if (!isset($in['blocks']) || !is_array($in['blocks'])) return ['blocks' => $d['blocks']] + $out;
    foreach (array_slice($in['blocks'], 0, GRID_BLOCK_MAX) as $b) {
        // 예전 '히트맵' 블록 → 도형 블록의 히트맵 효과로
        if (is_array($b) && ($b['type'] ?? '') === 'heat') {
            $b['type'] = 'shape';
            $b['opt'] = ['kind' => 'asterisk', 'anim' => 'pulse'];
        }
        if (!is_array($b) || !isset(grid_block_types()[$b['type'] ?? ''])) continue;
        $w = clamp((int)($b['w'] ?? 1), 1, $out['cols']);
        $o = [
            'type' => $b['type'], 'w' => $w, 'h' => clamp((int)($b['h'] ?? 1), 1, 8),
            'x' => clamp((int)($b['x'] ?? 1), 1, $out['cols'] - $w + 1), 'y' => clamp((int)($b['y'] ?? 1), 1, 60),
            'opt' => [],
        ];
        // 칸은 그대로 두고 보이는 위치만 옮김(px) · 겹칠 때 앞뒤 순서. 0 이면 저장하지 않음
        foreach (['tx' => 600, 'ty' => 600, 'z' => 9] as $k => $lim) {
            $v = clamp((int)($b[$k] ?? 0), -$lim, $lim);
            if ($v) $o[$k] = $v;
        }
        $op = is_array($b['opt'] ?? null) ? $b['opt'] : [];
        foreach (['title' => 40, 'body' => 600, 'text' => 200, 'caption' => 80, 'label' => 40, 'sub' => 80, 'date' => 10] as $k => $max) {
            if (isset($op[$k])) $o['opt'][$k] = str_opt($op[$k], $max);
        }
        foreach (GRID_LINES as $k => $max) {
            if (!isset($op[$k])) continue;
            $lines = preg_split('/\r?\n/', str_opt($op[$k], $max));
            $o['opt'][$k] = implode("\n", array_slice(array_filter(array_map('trim', $lines), 'strlen'), 0, 40));
        }
        foreach (['url', 'link', 'src', 'img'] as $k) if (isset($op[$k])) $o['opt'][$k] = home_link($op[$k]);
        // 최근 글: 빼고 볼 게시판 (여러 개)
        if (isset($op['skip']) && is_array($op['skip'])) {
            $o['opt']['skip'] = array_values(array_slice(array_filter($op['skip'], fn($v) => is_string($v) && preg_match('/^[a-z0-9_-]{1,30}$/', $v)), 0, 30));
        }
        if (isset($op['icon']) && preg_match('/^[a-z0-9\-]{1,40}$/', (string)$op['icon'])) $o['opt']['icon'] = $op['icon'];
        if (!empty($op['clear'])) $o['opt']['clear'] = true; // 투명 블록: 바탕·테두리 없이 내용만
        if (isset($op['board']) && preg_match('/^[a-z0-9_-]{0,30}$/', (string)$op['board'])) $o['opt']['board'] = $op['board'];
        foreach (['count' => [1, 12], 'goal' => [1, 100000], 'value' => [0, 100], 'sec' => [2, 20]] as $k => [$mn, $mx]) {
            if (isset($op[$k]) && is_numeric($op[$k])) $o['opt'][$k] = clamp((int)$op[$k], $mn, $mx);
        }
        $enums = ['size' => ['s', 'm', 'l'], 'mode' => ['value', 'posts', 'members', 'days'], 'fx' => ['none', 'strips', 'halftone', 'dither', 'duotone'],
                  'kind' => ['blob', 'asterisk', 'halftone', 'ring', 'cross', 'rstar', 'flower'], 'tone' => ['text', 'text-sub', 'point', 'point-sub'], 'align' => ['left', 'center'],
                  'face' => ['ruler', 'analog', 'digital'], 'look' => ['fold', 'tiles'], 'ddimg' => ['side', 'full'],
                  'anim' => ['none', 'spin', 'bounce', 'squish', 'wobble', 'pulse'], 'fit' => ['cover', 'contain'],
                  'from' => ['block', 'board']];   // 캘린더 블록: 일정을 블록에 직접 적기 · 캘린더 게시판과 연결
        if (($op['anim'] ?? '') === 'heat') $op['anim'] = 'pulse'; // 히트맵은 도형에서 빠지고 그리드 마우스 반응으로 옮김
        // 팩 블록: 팩이 정한 칸만 (종류별 검사)
        if ($pb = grid_pack_blocks()[$b['type']] ?? null) {
            foreach ($pb['fields'] as $f) {
                [$k, , $kind] = $f;
                if (!array_key_exists($k, $op)) continue;
                $v = $op[$k];
                if ($kind === 'text') $o['opt'][$k] = str_opt((string)$v, 80);
                elseif ($kind === 'board' && preg_match('/^[a-z0-9_-]{0,30}$/', (string)$v)) $o['opt'][$k] = (string)$v;
                elseif ($kind === 'select' && is_array($f[3] ?? null) && array_key_exists((string)$v, $f[3])) $o['opt'][$k] = (string)$v;
                elseif ($kind === 'number' && is_numeric($v)) $o['opt'][$k] = clamp((int)$v, (int)($f[3] ?? 0), (int)($f[4] ?? 9999));
                elseif ($kind === 'check') $o['opt'][$k] = !empty($v) && $v !== '0';
            }
            $out['blocks'][] = $o;
            continue;
        }
        foreach ($enums as $k => $allowed) if (isset($op[$k]) && in_array($op[$k], $allowed, true)) $o['opt'][$k] = $op[$k];
        $out['blocks'][] = $o;
    }
    return $out;
}

function room_get(): array
{
    return room_normalize(json_decode((string)setting('home_room', ''), true) ?: null);
}

function grid_get(): array
{
    return grid_normalize(json_decode((string)setting('home_grid', ''), true) ?: null);
}

/** 업로드한 가구 그림 [{id, name, file, w, d, wall, ox, oy}] */
function room_assets(): array
{
    $list = json_decode((string)setting('room_assets', '[]'), true);
    $out = [];
    foreach (is_array($list) ? $list : [] as $a) {
        if (!is_array($a) || !preg_match('/^[a-f0-9]{12}\.(png|gif|webp)$/', (string)($a['file'] ?? ''))) continue;
        $out[] = [
            'id' => 'u:' . substr($a['file'], 0, 12), 'name' => str_opt($a['name'] ?? '', 30), 'src' => 'assets/uploads/room/' . $a['file'],
            'w' => clamp((int)($a['w'] ?? 1), 1, 4), 'd' => clamp((int)($a['d'] ?? 1), 1, 4),
            'wall' => !empty($a['wall']), 'ox' => clamp((int)($a['ox'] ?? 0), -64, 64), 'oy' => clamp((int)($a['oy'] ?? 0), -64, 64),
            'mask' => !empty($a['mask']), 'tint' => design_hex((string)($a['tint'] ?? '')) ?? '',
        ];
    }
    return $out;
}

/**
 * 에셋 팩 (assets/packs/<팩>/pack.json) — 구매한 도트 에셋을 원룸 가구·바닥·벽으로 씀.
 * 팩 폴더는 git·엔진 배포판에 넣지 않음 (재배포 금지 에셋). 반환: ['items' => [...], 'mats' => [...], 'walls' => [...], 'cats' => [...]]
 * $used 를 주면 그 가구 id 만 (방문자 화면은 놓인 것만 내려보냄)
 */
function room_packs(?array $used = null): array
{
    static $all = null;
    if ($all === null) {
        $all = ['items' => [], 'mats' => [], 'walls' => [], 'cats' => []];
        foreach (packs('room') as $pid => $pk) {   // 켜진 원룸 팩만 (core/packs.php)
            $p = $pk['j'];
            $base = 'assets/packs/' . $pid . '/';
            $tile = (int)($p['tile'] ?? 32) === 64 ? 64 : 32; // 바닥·벽 타일 그림 크기
            $path = function ($s) use ($base) { return is_string($s) && preg_match('~^[\w .()\-/]+\.png(#\d+@\d+)?$~', $s) && strpos($s, '..') === false ? $base . $s : null; };
            foreach ((array)($p['items'] ?? []) as $it) {
                if (!is_array($it) || !preg_match('/^p:' . preg_quote($pid, '/') . '\/[a-z0-9\-]{1,60}$/', (string)($it['id'] ?? ''))) continue;
                $vars = [];
                foreach ((array)($it['vars'] ?? []) as $v) {
                    $fr = fn($list) => array_values(array_filter(array_map(fn($look) => array_values(array_filter(array_map($path, (array)$look))), (array)$list)));
                    $e = ['f' => $fr($v['f'] ?? []), 'ax' => (int)($v['ax'] ?? 0), 'ay' => (int)($v['ay'] ?? 0)];
                    if (!empty($v['h'])) $e['h'] = $fr($v['h']);
                    if (isset($v['side'])) $e['side'] = $v['side'] === 'r' ? 'r' : 'l';
                    foreach (['hh', 'span'] as $k) if (isset($v[$k])) $e[$k] = clamp((int)$v[$k], 1, 200); // 높이·벽 폭 (단위)
                    foreach (['w', 'd'] as $k) if (isset($v[$k])) $e[$k] = clamp((int)$v[$k], 1, 4);       // 이 모양(방향)의 칸 수
                    foreach (['wu', 'du'] as $k) if (isset($v[$k])) $e[$k] = clamp((int)$v[$k], 1, 32);   // 소품의 실제 크기 (1/8칸)
                    if ($e['f']) $vars[] = $e;
                }
                // 스프라이트 스태킹 가구 (base-stack): stack = {src: 슬라이스 띠 PNG, n: 층 수}. 네 방향 모양을 여기서 만듦 (그림은 room.js 가 쌓아 그림)
                //   슬라이스 한 칸 = 0.5 단위, 바닥 가구는 칸 × 16, 소품(kind small)은 실제 크기 (wu · du = 슬라이스 ÷ 2)
                $stk = is_array($it['stack'] ?? null) ? $it['stack'] : null;
                if ($stk && ($st = $path($stk['src'] ?? null))) {
                    $n = clamp((int)($stk['n'] ?? 1), 1, 120);
                    $w0 = clamp((int)($it['w'] ?? 1), 1, 4); $d0 = clamp((int)($it['d'] ?? 1), 1, 4);
                    $su = isset($stk['wu']) ? clamp((int)$stk['wu'], 1, 32) : null; $sv = isset($stk['du']) ? clamp((int)$stk['du'], 1, 32) : null;
                    $vars = [];
                    for ($r = 0; $r < 4; $r++) {
                        $odd = $r % 2 === 1;
                        $e = ['f' => [], 'ax' => 0, 'ay' => 0, 'st' => $st, 'n' => $n, 'r' => $r, 'hh' => max(1, (int)ceil($n / 2)), 'w' => $odd ? $d0 : $w0, 'd' => $odd ? $w0 : $d0];
                        if ($su && $sv) { $e['wu'] = $odd ? $sv : $su; $e['du'] = $odd ? $su : $sv; }
                        $vars[] = $e;
                    }
                    $it['rot'] = true; $it['dirs'] = 4;
                }
                if (!$vars) continue;
                $all['items'][] = ['id' => $it['id'], 'name' => str_opt($it['name'] ?? '', 30), 'cat' => preg_replace('/[^a-z]/', '', (string)($it['cat'] ?? 'deco')),
                    'w' => clamp((int)($it['w'] ?? 1), 1, 4), 'd' => clamp((int)($it['d'] ?? 1), 1, 4), 'wall' => !empty($it['wall']),
                    'kind' => in_array($it['kind'] ?? '', ['floor', 'small', 'hang'], true) ? $it['kind'] : null, 'fps' => clamp((int)($it['fps'] ?? 0), 0, 24),
                    'rot' => !empty($it['rot']), 'mir' => !empty($it['mir']), 'door' => !empty($it['door']), 'glow' => !empty($it['glow']), 'dirs' => clamp((int)($it['dirs'] ?? 0), 0, 8),
                    'base' => (int)($p['base'] ?? 32) === 64 ? 64 : 32, 'pack' => $pid, 'vars' => $vars];
            }
            foreach ((array)($p['mats'] ?? []) as $m) {
                if (is_array($m) && preg_match(ROOM_PACK_ID, (string)($m['id'] ?? '')) && ($src = $path($m['src'] ?? null))) {
                    $e = ['id' => $m['id'], 'name' => str_opt($m['name'] ?? '', 30), 'src' => $src, 'tile' => $tile];
                    // 섞을 타일: 칸마다 altRate 확률로 다른 그림 (Old = Bone 에 Old 가 몇 칸)
                    if ($alt = $path($m['alt'] ?? null)) { $e['alt'] = $alt; $e['altRate'] = max(0, min(1, (float)($m['altRate'] ?? 0.3))); }
                    $all['mats'][] = $e;
                }
            }
            foreach ((array)($p['walls'] ?? []) as $m) {
                if (is_array($m) && preg_match(ROOM_PACK_ID, (string)($m['id'] ?? '')) && ($l = $path($m['l'] ?? null)) && ($r = $path($m['r'] ?? null))) $all['walls'][] = ['id' => $m['id'], 'name' => str_opt($m['name'] ?? '', 30), 'l' => $l, 'r' => $r, 'tile' => $tile];
            }
            foreach ((array)($p['cats'] ?? []) as $c) {
                if (is_array($c) && preg_match('/^[a-z]{1,20}$/', (string)($c['id'] ?? ''))) $all['cats'][$c['id']] = ['id' => $c['id'], 'name' => str_opt($c['name'] ?? '', 20), 'icon' => preg_replace('/[^a-z0-9\-]/', '', (string)($c['icon'] ?? 'package'))];
            }
        }
        $all['cats'] = array_values($all['cats']);
    }
    if ($used === null) return $all;
    return ['items' => array_values(array_filter($all['items'], fn($i) => in_array($i['id'], $used, true))), 'mats' => $all['mats'], 'walls' => $all['walls'], 'cats' => []];
}

/** 방에 놓인 팩 가구 그림을 미리 받으라고 브라우저에 알림 (Link 머리글) — 앱 JS 를 받는 동안 그림도 같이 받음.
    주소는 room.js 가 쓰는 것(encodeURI)과 똑같이 만들어야 두 번 받지 않음 */
function room_preload(array $packs): void
{
    if (headers_sent()) return;
    $seen = [];
    foreach ($packs['items'] as $e) foreach ($e['vars'] as $v) foreach (array_merge(isset($v['st']) ? [[$v['st']]] : [], $v['f']) as $look) foreach ($look as $p) {
        $p = explode('#', $p)[0];
        if (isset($seen[$p]) || count($seen) >= 60) continue;
        $seen[$p] = 1;
    }
    if (!$seen) return;
    $enc = fn($p) => preg_replace_callback("%[^A-Za-z0-9\\-_.!~*'();/?:@&=+\$,#\\[\\]]%", fn($m) => rawurlencode($m[0]), $p);   // JS encodeURI 와 같게 (그 밖의 글자만 %XX)
    header('Link: ' . implode(', ', array_map(fn($p) => '<' . cookie_path() . $enc($p) . '>; rel=preload; as=image', array_keys($seen))), false);
}

/** 원룸 HTML. 가구 링크는 목록으로도 내보냄 (스크립트가 없어도, 화면 낭독기로도 이동 가능) */
function room_html(array $room, bool $menu): Html
{
    $packs = room_packs(array_values(array_unique(array_column($room['items'], 'm'))));
    $packs['mats'] = array_values(array_filter($packs['mats'], fn($m) => in_array($m['id'], $room['mats'], true)));
    $packs['walls'] = array_values(array_filter($packs['walls'], fn($m) => in_array($m['id'], $room['wmats'], true)));
    $data = ['room' => $room, 'assets' => room_assets(), 'packs' => $packs, 'motion' => design_get()['theme']['motion']];
    room_preload($packs);
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $list = '';
    foreach ($room['items'] as $i => $it) {
        if ($it['link'] === '') continue;
        $label = $it['label'] !== '' ? $it['label'] : $it['m'];
        $list .= '<a class="room-link il" href="' . h($it['link']) . '" data-item="' . $i . '"><i class="ph ph-arrow-elbow-down-right"></i><span class="t">' . h($label) . '</span></a>';
    }
    $wg = function_exists('widgets_boot') ? widgets_boot(can(LV_ADMIN)) : ['list' => [], 'html' => []];
    $scripts = '<script src="' . h(asset_url('assets/room-models.js')) . '" defer></script>'
        . '<script src="' . h(asset_url('assets/room.js')) . '" defer></script>'
        // 방 위젯: 그리드 블록과 같은 움직임(home.js) · 팩 블록 스크립트, 관리자는 편집 칸(grid-fields.js)
        . ($wg['list'] || can(LV_ADMIN) ? '<script src="' . h(asset_url('assets/home.js')) . '" defer></script>' . grid_pack_assets() : '')
        . (can(LV_ADMIN) ? '<script src="' . h(asset_url('assets/grid-fields.js')) . '" defer></script>' : '')
        . (can(LV_ADMIN) ? '<link rel="stylesheet" href="' . h(asset_url('assets/room-edit.css')) . '">' : '');   // 편집 위 줄 모양 (편집기는 홈 앱)
    // 홈 앱(React)이 있으면 방은 앱이 그림 (처음 데이터로 넘김). 편집도 앱이 맡음
    if (app_build()) {
        $links = [];
        foreach ($room['items'] as $i => $it) if ($it['link'] !== '') $links[] = ['i' => $i, 'href' => $it['link'], 'label' => $it['label'] !== '' ? $it['label'] : $it['m']];
        return new Html($scripts . app_shell(['view' => 'room', 'stickers' => stickers_for('room'), 'room' => [
            'data' => $data, 'menu' => $menu, 'links' => $links, 'widgets' => $wg + ['upload' => url('admin', ['a' => 'main'])],
            'admin' => can(LV_ADMIN) ? ['admin' => url('admin'), 'edit' => url('admin', ['a' => 'main']), 'csrf' => csrf_token()] : null,
        ]]));
    }
    // 관리자면 확대 단추 줄 오른쪽에 관리 단추 (관리 페이지 · 메인 화면 편집)
    $admin = can(LV_ADMIN) ? ' data-admin="' . h(url('admin')) . '" data-edit="' . h(url('admin', ['a' => 'main'])) . '" data-csrf="' . h(csrf_token()) . '"' : '';
    $h = '<section class="room' . ($menu ? '' : ' no-menu') . '" data-room="' . h($json) . '"' . $admin . ' aria-label="방">'
        . '<div class="room-stage"><div class="room-view"><canvas class="room-cv" role="img" aria-label="픽셀아트로 그린 공간. 가구를 누르면 메뉴가 열립니다"></canvas></div>'
        . '<span class="room-tip" hidden></span>'
        . '<div class="room-pop" hidden role="dialog" aria-modal="true"><div class="room-pop-bar"><span class="lbl room-pop-t"></span>'
        . '<button type="button" class="sq room-pop-x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button></div>'
        . '<div class="room-pop-body"></div></div></div>'
        . room_me_html()
        . ($list !== '' ? '<nav class="room-list il-wrap" aria-label="방 메뉴">' . $list . '</nav>' : '')
        . '</section>'
        . '<script src="' . h(asset_url('assets/room-models.js')) . '" defer></script>'
        . app_shell()   // 홈 앱 (React: 창 쌓기·전환). 빌드가 있어야 함
        . '<script src="' . h(asset_url('assets/room.js')) . '" defer></script>'
        ;   // (예전: 홈 앱이 없을 때 방 바로 편집 room-edit.js — 지움, 편집은 홈 앱에서만)
    return new Html($h);
}

/** 원룸 홈: 확대·축소 단추 위 내 정보 상자 (프사 · 이름 · 권한 · 로그아웃). 손님은 로그인·가입 */
function room_me_html(): string
{
    $u = current_user();
    if (!$u) {
        return '<div class="room-me guest"><a class="btn ghost" href="' . h(url('login')) . '" title="로그인"><i class="ph ph-sign-in"></i><span class="t">로그인</span></a>'
            . (registration_mode() !== 'closed' ? '<a class="btn ghost" href="' . h(url('register')) . '" title="가입"><i class="ph ph-user-plus"></i><span class="t">가입</span></a>' : '') . '</div>';
    }
    $lv = user_level();
    $av = avatar_url($u['avatar'] ?? null);
    return '<div class="room-me"><a class="room-me-a" href="' . h(url('me')) . '" title="회원정보 수정">'
        . '<span class="room-me-av" aria-hidden="true">' . ($av ? '<img src="' . h($av) . '" alt="">' : h(mb_strtoupper(mb_substr((string)$u['nickname'], 0, 1)))) . '</span>'
        . '<span class="room-me-t"><b>' . h($u['nickname']) . '</b><small class="lbl">' . h(level_name($lv)) . '</small></span></a>'
        . '<form method="post" action="' . h(url('logout')) . '" class="inline"><input type="hidden" name="csrf" value="' . h(csrf_token()) . '">'
        . '<button type="submit" class="ghost sq" title="로그아웃"><i class="ph ph-sign-out"></i><span class="sr">로그아웃</span></button></form></div>';
}

/** 그리드 블록 하나의 데이터 (스킨 템플릿 block_<type>.html 에 들어감) */
function grid_block_ctx(array $b): array
{
    $o = $b['opt'] + ['title' => '', 'body' => '', 'text' => '', 'caption' => '', 'label' => '', 'sub' => '', 'url' => '', 'link' => '', 'src' => '',
        'icon' => 'arrow-up-right', 'kind' => 'blob', 'tone' => 'text', 'fx' => 'none', 'size' => 'm', 'align' => 'left', 'img' => '', 'fit' => 'cover'];
    $o['url'] = home_link($o['url']);   // 예전에 'naver.com' 처럼 저장된 것도 바깥 주소로
    $c = ['type' => $b['type'], 'opt' => $o, 'is_strips' => $o['fx'] === 'strips', 'anim' => $o['anim'] ?? 'none', 'ext' => home_ext($o['url'])];
    // 팩 블록: 자료 종류(data)에 따라 엔진이 자료를 붙여 줌 (예: todo = 일정 관리 게시판의 목표 전부)
    if ($pb = grid_pack_blocks()[$b['type']] ?? null) {
        $c['pack_json'] = '{}';
        if ($pb['data'] === 'todo' && ($o['board'] ?? '') !== '' && function_exists('todo_data')) {
            try { $c['pack_json'] = json_encode(todo_data((string)$o['board']), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); } catch (Throwable $e) { /* 읽을 수 없는 게시판 */ }
        }
        return $c;
    }
    switch ($b['type']) {
        case 'music':
            if ($o['title'] === '') $c['opt']['title'] = 'NOW PLAYING';
            break;
        case 'posts':
            $lv = user_level();
            $params = [$lv];
            $where = 'b.read_level <= ? AND ' . post_listed_sql('p');
            if (($o['board'] ?? '') !== '') { $where .= ' AND b.slug = ?'; $params[] = $o['board']; }
            if (!empty($o['skip'])) { $where .= ' AND b.slug NOT IN (' . implode(',', array_fill(0, count($o['skip']), '?')) . ')'; array_push($params, ...$o['skip']); }
            $rows = qall("SELECT p.id, p.title, p.author_name, p.user_id, p.created_at, p.views, p.excerpt, p.content_bytes, b.name AS board_name
                          FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE $where ORDER BY p.id DESC LIMIT " . (int)($o['count'] ?? 6), $params);
            $c['posts'] = array_map(fn($r) => post_row_ctx($r) + ['board' => $r['board_name']], $rows);
            break;
        case 'gauge':
            $mode = $o['mode'] ?? 'posts';
            $goal = (int)($o['goal'] ?? 100);
            if ($mode === 'value') $val = (int)($o['value'] ?? 50);
            elseif ($mode === 'members') $val = (int)qval('SELECT COUNT(*) FROM {users}');
            elseif ($mode === 'days') {
                $t = strtotime((string)($o['date'] ?? '')) ?: time();
                $val = (int)floor((time() - $t) / 86400);
            } else $val = (int)qval('SELECT COUNT(*) FROM {posts}');
            $pct = $mode === 'value' ? $val : (int)min(100, round($val / max(1, $goal) * 100));
            $bars = [];
            for ($i = 0; $i < 24; $i++) {
                // 막대 높이: 완만한 물결 + 진행률 이전 막대는 진하게
                $bars[] = ['h' => (int)(55 + 35 * sin($i / 3.2) * cos($i / 7.1)), 'on' => $i < round($pct / 100 * 24), 'i' => $i];
            }
            $c += ['value' => $mode === 'value' ? $val : $val, 'pct' => $pct, 'bars' => $bars, 'unit' => $mode === 'value' ? '%' : ($mode === 'days' ? 'DAYS' : '')];
            break;
        case 'neighbors':
            // 늘 모아 둔 것(캐시)으로 바로 그림. 오래됐으면 화면(home.js)이 새로 받기를 부탁
            $c['items'] = nb_items((int)($o['count'] ?? 6));
            $c['stale'] = nb_stale();
            $c['has_nb'] = (bool)nb_list();
            $c['count'] = (int)($o['count'] ?? 6);
            break;
        case 'nblinks':
            $c['sites'] = nb_sites();
            break;
        case 'menu':
            $c['menus'] = menu_flat();   // 폴더는 머리(folder) + 안의 메뉴(kid)
            $c['is_tiles'] = ($o['look'] ?? 'fold') === 'tiles';
            break;
        case 'text':
            $c['lines'] = array_map(fn($l) => ['line' => $l], explode("\n", (string)$o['body']));
            break;
        case 'clock':
            $face = $o['face'] ?? 'ruler';
            $c += ['is_ruler' => $face === 'ruler', 'is_analog' => $face === 'analog', 'is_digital' => $face === 'digital'];
            $c['ticks'] = array_map(fn($i) => ['i' => $i, 'major' => $i % 6 === 0], range(0, 48));
            // 아날로그 눈금 60개 (5분마다 굵게)
            $c['marks'] = array_map(fn($i) => ['deg' => $i * 6, 'major' => $i % 5 === 0], range(0, 59));
            break;
        case 'calendar':
            $ev = [];
            if (($o['from'] ?? 'block') === 'board') {
                // 캘린더 게시판과 연결: 그 게시판의 일정만 (스티커 · 일기 · 데코는 빼고). 여러 날 일정은 d ~ e
                $ev = function_exists('cal_block_events') ? cal_block_events((string)($o['board'] ?? '')) : [];
                $c['cal_url'] = ($o['board'] ?? '') !== '' ? url('board', ['b' => (string)$o['board']]) : '';
            } else {
                // 한 줄 = "2026-10-12 | 내용" (그날 한 번) 또는 "10-12 | 내용" (매년). 예전 "2026-10-12 내용" 도 읽음
                foreach (grid_lines($o['events'] ?? '') as $l) {
                    if (preg_match('/^((?:\d{4}-)?\d{1,2}-\d{1,2})\s*(?:\|\s*)?(.+)$/u', $l, $m)) $ev[] = ['d' => $m[1], 't' => mb_substr(trim($m[2]), 0, 40)];
                }
            }
            $c['events_json'] = json_encode($ev, JSON_UNESCAPED_UNICODE);
            $c['days_json'] = json_encode(cal_written_days(), JSON_UNESCAPED_UNICODE);   // 글을 쓴 날 {Y-m-d: 글 수} (읽을 수 있는 게시판만)
            $c['month'] = date('Y. m');
            $c['weekdays'] = array_map(fn($d) => ['d' => $d], ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
            break;
        case 'dday':
            // 한 줄 = "2026-12-24 | 이름 | 이미지" — 모두 같은 크기의 칸으로 (어느 것이 먼저랄 것 없이). 예전 데이터(이름·날짜 하나)도 읽음
            $rows = grid_lines($o['items'] ?? '');
            if (!$rows && ($o['date'] ?? '') !== '') $rows = [$o['date'] . ' | ' . $o['title']];
            $list = [];
            foreach ($rows as $l) {
                $p = array_map('trim', explode('|', $l));
                $t = preg_match('/^\d{4}-\d{2}-\d{2}$/', $p[0] ?? '') ? strtotime($p[0]) : false;
                if (!$t) continue;
                $diff = (int)round(($t - strtotime('today')) / 86400);
                $list[] = ['dd' => $diff === 0 ? 'D-DAY' : ($diff > 0 ? 'D-' . $diff : 'D+' . -$diff), 'ymd' => date('Y.m.d', $t), 'iso' => date('Y-m-d', $t),
                           'past' => $diff < 0, 'name' => mb_substr($p[1] ?? '', 0, 30), 'img' => home_link($p[2] ?? '')];
            }
            $c['all'] = $list;
            $c['n'] = min(count($list), 6);   // 칸 수에 따라 숫자 크기 (home.css .dd-g[data-n])
            $c['look'] = ($o['ddimg'] ?? 'side') === 'full' ? 'full' : 'side';   // 이미지 배치 (home.css .dd-side · .dd-full)
            break;
        case 'profile':
            $u = current_user();
            if (!$u) $c['login_csrf'] = csrf_token(); // 손님도 이 블록에서 바로 로그인할 수 있게
            if ($u) {
                $c['me'] = [
                    'avatar' => avatar_url($u['avatar'] ?? null),
                    'initial' => mb_strtoupper(mb_substr((string)$u['nickname'], 0, 1)),
                    'posts' => (int)qval('SELECT COUNT(*) FROM {posts} WHERE user_id = ?', [$u['id']]),
                ];
            }
            break;
        case 'slider':
            $srcs = array_values(array_filter(array_map('home_link', grid_lines($o['srcs'] ?? '')), 'strlen'));
            $c['slides'] = array_map(fn($s, $i) => ['src' => $s, 'i' => $i], $srcs, array_keys($srcs));
            $c['sec'] = (int)($o['sec'] ?? 5);
            break;
        case 'links':
            // "이름 | 주소 | 아이콘 | self" — 넷째 칸이 self 면 이 창, 아니면 새 창 (기본)
            $c['links'] = [];
            foreach (grid_lines($o['items'] ?? '') as $l) {
                $p = array_map('trim', explode('|', $l));
                $u2 = home_link($p[1] ?? '');
                if ($u2 === '') continue;
                $ic = preg_match('/^[a-z0-9\-]{1,40}$/', $p[2] ?? '') ? $p[2] : 'arrow-up-right';
                $c['links'][] = ['label' => mb_substr($p[0], 0, 20), 'url' => $u2, 'icon' => $ic, 'ext' => ($p[3] ?? '') !== 'self'];
            }
            break;
    }
    return $c;
}

function grid_lines(string $s): array
{
    return $s === '' ? [] : explode("\n", $s);
}

/** 그리드 판(.bento-wrap): 각 블록은 스킨 템플릿으로, 감싸는 틀은 엔진이 만듦. data-bi = 저장된 순서 (바로 편집용) */
function grid_bento(Tpl $T, array $grid, array $ctx, string $attr = ''): string
{
    $blocks = $grid['blocks'];
    foreach ($blocks as $k => &$b) $b['_i'] = $k;
    unset($b);
    usort($blocks, fn($a, $b) => [$a['y'], $a['x'], $a['_i']] <=> [$b['y'], $b['x'], $b['_i']]); // 모바일 순서 = 위→아래, 왼→오른
    $titles = $grid['titles'] === 'auto' ? (grid_themes()[$grid['theme']][1] ?? true) : $grid['titles'] === 'show';
    $h = '<div class="bento-wrap th-' . effect_class($grid['theme']) . ($grid['square'] ? ' sq-cells' : '') . ($titles ? '' : ' no-h') . ' hv-' . $grid['hover'] . ' or-' . $grid['orient'] . '"' . $attr
        . '><section class="bento" style="--cols:' . $grid['cols'] . ';--row:' . $grid['row'] . 'px;--gap:' . $grid['gap'] . 'px;--bpad:' . $grid['pad'] . 'px">';
    foreach ($blocks as $i => $b) {
        $inner = $T->render((isset(GRID_BLOCKS[$b['type']]) ? 'block_' : 'blocks/') . $b['type'], grid_block_ctx($b) + $ctx);
        $cls = $b['type'] === 'text' ? ' sz-' . ($b['opt']['size'] ?? 'm') . ' al-' . ($b['opt']['align'] ?? 'left') : '';
        if ($b['type'] === 'shape') $cls .= ' an-' . ($b['opt']['anim'] ?? 'none');
        if (!empty($b['opt']['clear'])) $cls .= ' blk-clear';
        $mv = (!empty($b['tx']) ? ';--tx:' . (int)$b['tx'] : '') . (!empty($b['ty']) ? ';--ty:' . (int)$b['ty'] : '') . (!empty($b['z']) ? ';--z:' . (int)$b['z'] : '');
        if (!empty($b['z'])) $cls .= ' has-z';
        $h .= '<article class="blk blk-' . $b['type'] . $cls . ' reveal"' . ($grid['hover'] === 'lift' ? ' data-tilt="2"' : '') . ' data-bi="' . $b['_i'] . '" style="--x:' . $b['x'] . ';--y:' . $b['y'] . ';--w:' . $b['w'] . ';--h:' . $b['h']
            . ';--mw:' . min($b['w'], 2) . ';--i:' . $i . $mv . '">' . $inner . '</article>';
    }
    return $h . '</section></div>';
}

/** 홈 앱 API: 스킨 템플릿으로 그리드 판만 다시 그림 (바로 편집 미리보기 · 저장 뒤) */
function grid_bento_html(array $grid): string
{
    return grid_bento(new Tpl(skin_dirs()), $grid, common_ctx());
}

/** 그리드 HTML: 판 + 왼쪽 아래 단추 줄 */
function grid_html(Tpl $T, array $grid, array $ctx): Html
{
    $edit = can(LV_ADMIN) && !isset($GLOBALS['home_preview']);
    $app = app_build() && !isset($GLOBALS['home_preview']);
    $bento = grid_bento($T, $grid, $ctx);
    // 왼쪽 아래: 내 정보 상자 + 단추 줄 (확대 = 가로로 펼침 · 축소 = 모바일처럼 좁게 · 처음 / 관리자: 블록 편집 · 관리)
    $dock = '';
    if (!isset($GLOBALS['home_preview'])) {
        $b = fn($z, $ic, $t) => '<button type="button" class="sq" data-gz="' . $z . '" title="' . $t . '"><i class="ph ph-' . $ic . '"></i><span class="sr">' . $t . '</span></button>';
        $dock = '<div class="room-zoom gz-bar" role="toolbar" aria-label="그리드 보기">'
            . $b('in', 'plus', '펼치기') . $b('out', 'minus', '모으기') . $b('home', 'arrow-clockwise', '기본')
            . ($edit ? '<span class="room-zoom-sep" aria-hidden="true"></span>' . $b('edit', 'pencil-simple', '메인 화면 편집')
                . '<button type="button" class="sq" data-gz="admin" data-href="' . h(url('admin', ['a' => 'main'])) . '" title="홈페이지 관리자"><i class="ph ph-gear-six"></i><span class="sr">홈페이지 관리자</span></button>' : '')
            . '</div>';
        if (!$app) $dock = '<div class="gz-dock">' . room_me_html() . $dock . '</div>';   // 홈 앱은 내 정보 상자를 앱이 그림 (닉네임·사진을 바꾸면 바로)
    }
    $scripts = '<script src="' . h(asset_url('assets/home.js')) . '" defer></script>' . grid_pack_assets()
        . ($edit ? '<script src="' . h(asset_url('assets/grid-fields.js')) . '" defer></script>'
            . ($app ? '<link rel="stylesheet" href="' . h(asset_url('assets/room-edit.css')) . '">' : '') : '');
    // 홈 앱(React)이 있으면: 판(스킨 템플릿으로 서버가 만든 HTML)과 단추 줄을 앱이 받아 띄움. 편집도 앱이 맡음
    if ($app) return new Html($scripts . app_shell(['view' => 'grid', 'stickers' => stickers_for('grid'), 'grid' => ['html' => $bento, 'dock' => $dock, 'edit' => $edit]]));
    return new Html($bento . $dock . $scripts . app_shell());
}

function page_home(): void
{
    $main = design_theme_ctx()['main'];
    $lv = user_level();
    $boards = [];
    foreach (qall('SELECT * FROM {boards} WHERE read_level <= ? ORDER BY sort, id', [$lv]) as $b) {
        $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes
                      FROM {posts} WHERE board_id = ? AND ' . post_listed_sql('') . ' ORDER BY id DESC LIMIT 5', [$b['id']]);
        $boards[] = ['name' => $b['name'], 'url' => url('board', ['b' => $b['slug']]), 'posts' => array_map('post_row_ctx', $rows)];
    }
    $preview = $GLOBALS['home_preview'] ?? null; // 관리자 그리드 미리보기 (저장 전)
    $isRoom = !$preview && $main['type'] === 'oneroom';
    render_page('home', [
        'boards' => $boards,
        'home' => ['is_room' => $isRoom, 'is_grid' => !$isRoom],
        'body_class' => $isRoom ? ('home-room' . ($main['room_menu'] ? '' : ' room-nomenu')) : 'home-grid' . ($preview ? ' is-preview' : ''),
    ], '홈', function (Tpl $T, array $ctx) use ($isRoom, $main, $preview) {
        return ['home' => $ctx['home'] + ($isRoom
            ? ['room' => room_html(room_get(), $main['room_menu'])]
            : ['grid' => grid_html($T, $preview ?? grid_get(), $ctx)])];
    });
}
