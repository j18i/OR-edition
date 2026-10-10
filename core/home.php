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
const ROOM_FLOORS = 'pdtkscgwn'; // 마루 짙은마루 타일 체크 돌 카펫 잔디 물 단색
const ROOM_OPTS = [
    'palette' => ['색', ['token' => '사이트 색 따라감', 'natural' => '내추럴 (나무·패브릭)'], 'natural'],
    'walls'   => ['벽', ['both' => '양쪽', 'left' => '왼쪽만', 'right' => '오른쪽만', 'none' => '없음 (데크·야외)'], 'both'],
    'time'    => ['시간대', ['auto' => '방문자 시간 따라감', 'day' => '항상 낮', 'night' => '항상 밤'], 'auto'],
    'base'    => ['원본 칸', ['32' => '32 × 32 (기본)', '64' => '64 × 64'], '32'],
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
];
const GRID_BLOCK_MAX = 40;

function room_default(): array
{
    return [
        'w' => 7, 'd' => 7, 'wh' => 32, 'palette' => 'natural', 'walls' => 'both', 'time' => 'auto', 'base' => 32, 'cell' => 64,
        'tiles' => array_fill(0, 7, str_repeat('p0', 7)),
        'items' => [
            ['m' => 'window', 'wall' => 'r', 'u' => 2, 'v' => 6, 'label' => '', 'link' => ''],
            ['m' => 'poster', 'wall' => 'l', 'u' => 2, 'v' => 8, 'label' => '공지', 'link' => url('board', ['b' => 'notice'])],
            ['m' => 'bed', 'x' => 0, 'y' => 3, 'label' => '', 'link' => ''],
            ['m' => 'rug', 'x' => 2, 'y' => 2, 'label' => '', 'link' => ''],
            ['m' => 'bookshelf', 'x' => 3, 'y' => 0, 'label' => '자유게시판', 'link' => url('board', ['b' => 'free'])],
            ['m' => 'desk', 'x' => 5, 'y' => 1, 'flip' => true, 'label' => '', 'link' => ''],
            ['m' => 'pc', 'x' => 5, 'y' => 1, 'lv' => 2, 'flip' => true, 'label' => '공지', 'link' => url('board', ['b' => 'notice'])],
            ['m' => 'plant', 'x' => 6, 'y' => 0, 'label' => '', 'link' => ''],
            ['m' => 'lamp', 'x' => 0, 'y' => 1, 'label' => '', 'link' => ''],
            ['m' => 'table', 'x' => 4, 'y' => 4, 'label' => '', 'link' => ''],
        ],
    ];
}

function grid_default(): array
{
    return [
        'cols' => 4, 'row' => 120, 'gap' => 8,
        'blocks' => [
            ['type' => 'text', 'x' => 1, 'y' => 1, 'w' => 2, 'h' => 2, 'opt' => ['title' => 'WELCOME', 'body' => "어서 오세요.\n관리자 > 메인 화면에서 블록을 바꿀 수 있어요.", 'size' => 'l']],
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

function str_opt($v, int $max): string
{
    return is_string($v) || is_numeric($v) ? mb_substr(trim((string)$v), 0, $max) : '';
}

/** 링크: 내부 상대주소(./?…) 또는 http(s) 만 */
function home_link($v): string
{
    $v = str_opt($v, 500);
    return $v !== '' && safe_url($v) !== '#' ? $v : '';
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
    // 타일: 줄마다 "재질+높이" 2글자씩, 빈 칸 ".."
    $oldFloor = ['plank' => 'p', 'checker' => 'k', 'plain' => 'n', 'tile' => 't'][$in['floor'] ?? ''] ?? 'p';
    $rows = [];
    for ($y = 0; $y < $out['d']; $y++) {
        $src = isset($in['tiles'][$y]) && is_string($in['tiles'][$y]) ? $in['tiles'][$y] : null;
        $row = '';
        for ($x = 0; $x < $out['w']; $x++) {
            $cell = $src === null ? $oldFloor . '0' : substr($src, $x * 2, 2);
            if ($src !== null && strlen($cell) < 2) $cell = '..';
            $row .= preg_match('/^[' . ROOM_FLOORS . '][0-6]$/', $cell) ? $cell : '..';
        }
        $rows[] = $row;
    }
    $out['tiles'] = $rows;
    if (!isset($in['items']) || !is_array($in['items'])) return ['items' => $d['items']] + $out;
    foreach (array_slice($in['items'], 0, ROOM_ITEM_MAX) as $it) {
        if (!is_array($it) || !preg_match('/^(u:)?[a-z0-9\-]{1,30}$/', (string)($it['m'] ?? ''))) continue;
        $o = ['m' => (string)$it['m'], 'label' => str_opt($it['label'] ?? '', 30), 'link' => home_link($it['link'] ?? '')];
        if (in_array($it['wall'] ?? '', ['l', 'r'], true)) {
            $o['wall'] = $it['wall'];
            $o['u'] = clamp((int)($it['u'] ?? 0), 0, ROOM_SIZE_MAX * 8);
            $o['v'] = clamp((int)($it['v'] ?? 0), 0, 64);
            $o['p'] = clamp((int)($it['p'] ?? 0), 0, ROOM_SIZE_MAX - 1); // 어느 줄의 벽인지
        } else {
            $o['x'] = clamp((int)($it['x'] ?? 0), 0, ROOM_SIZE_MAX - 1);
            $o['y'] = clamp((int)($it['y'] ?? 0), 0, ROOM_SIZE_MAX - 1);
            $o['lift'] = clamp((int)($it['lift'] ?? 0), 0, 40);
            // 층: 0 바닥재 / 1 가구 / 2 가구 위 (없으면 화면에서 가구 종류로 정함)
            if (isset($it['lv']) && is_numeric($it['lv'])) $o['lv'] = clamp((int)$it['lv'], 0, 2);
            elseif ($o['lift'] > 0) $o['lv'] = 1; // 예전 데이터: 높이만 있던 것은 층 1
        }
        if (!empty($it['flip'])) $o['flip'] = true;
        $layer = (int)($it['layer'] ?? 0);
        if ($layer) $o['layer'] = clamp($layer, -5, 5);
        $tint = design_hex((string)($it['tint'] ?? ''));
        if ($tint) $o['tint'] = $tint;
        $out['items'][] = $o;
    }
    return $out;
}

function grid_normalize($in): array
{
    $in = is_array($in) ? $in : [];
    $d = grid_default();
    $out = [
        'cols' => isset($in['cols']) && is_numeric($in['cols']) ? clamp((int)$in['cols'], 2, 12) : $d['cols'],
        'row' => isset($in['row']) && is_numeric($in['row']) ? clamp((int)$in['row'], 60, 320) : $d['row'],
        'gap' => isset($in['gap']) && is_numeric($in['gap']) ? clamp((int)$in['gap'], 0, 16) : $d['gap'],
        'blocks' => [],
    ];
    if (!isset($in['blocks']) || !is_array($in['blocks'])) return ['blocks' => $d['blocks']] + $out;
    foreach (array_slice($in['blocks'], 0, GRID_BLOCK_MAX) as $b) {
        if (!is_array($b) || !isset(GRID_BLOCKS[$b['type'] ?? ''])) continue;
        $w = clamp((int)($b['w'] ?? 1), 1, $out['cols']);
        $o = [
            'type' => $b['type'], 'w' => $w, 'h' => clamp((int)($b['h'] ?? 1), 1, 8),
            'x' => clamp((int)($b['x'] ?? 1), 1, $out['cols'] - $w + 1), 'y' => clamp((int)($b['y'] ?? 1), 1, 60),
            'opt' => [],
        ];
        $op = is_array($b['opt'] ?? null) ? $b['opt'] : [];
        foreach (['title' => 40, 'body' => 600, 'text' => 200, 'caption' => 80, 'label' => 40, 'sub' => 80, 'date' => 10] as $k => $max) {
            if (isset($op[$k])) $o['opt'][$k] = str_opt($op[$k], $max);
        }
        foreach (['url', 'link', 'src'] as $k) if (isset($op[$k])) $o['opt'][$k] = home_link($op[$k]);
        if (isset($op['icon']) && preg_match('/^[a-z0-9\-]{1,40}$/', (string)$op['icon'])) $o['opt']['icon'] = $op['icon'];
        if (isset($op['board']) && preg_match('/^[a-z0-9_-]{0,30}$/', (string)$op['board'])) $o['opt']['board'] = $op['board'];
        foreach (['count' => [1, 12], 'goal' => [1, 100000], 'value' => [0, 100]] as $k => [$mn, $mx]) {
            if (isset($op[$k]) && is_numeric($op[$k])) $o['opt'][$k] = clamp((int)$op[$k], $mn, $mx);
        }
        $enums = ['size' => ['s', 'm', 'l'], 'mode' => ['value', 'posts', 'members', 'days'], 'fx' => ['none', 'strips', 'halftone', 'dither', 'duotone'],
                  'kind' => ['blob', 'asterisk', 'halftone', 'ring', 'cross'], 'tone' => ['text', 'text-sub', 'point', 'point-sub'], 'align' => ['left', 'center']];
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
        ];
    }
    return $out;
}

/** 원룸 HTML. 가구 링크는 목록으로도 내보냄 (스크립트가 없어도, 화면 낭독기로도 이동 가능) */
function room_html(array $room, bool $menu): Html
{
    $json = json_encode(['room' => $room, 'assets' => room_assets(), 'motion' => design_get()['theme']['motion']], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $list = '';
    foreach ($room['items'] as $i => $it) {
        if ($it['link'] === '') continue;
        $label = $it['label'] !== '' ? $it['label'] : $it['m'];
        $list .= '<a class="room-link il" href="' . h($it['link']) . '" data-item="' . $i . '"><i class="ph ph-arrow-elbow-down-right"></i><span class="t">' . h($label) . '</span></a>';
    }
    $h = '<section class="room' . ($menu ? '' : ' no-menu') . '" data-room="' . h($json) . '" aria-label="방">'
        . '<div class="room-stage"><div class="room-view"><canvas class="room-cv" role="img" aria-label="픽셀아트로 그린 공간. 가구를 누르면 메뉴가 열립니다"></canvas></div>'
        . '<span class="room-tip" hidden></span>'
        . '<div class="room-pop" hidden role="dialog" aria-modal="true"><div class="room-pop-bar"><span class="lbl room-pop-t"></span>'
        . '<button type="button" class="sq room-pop-x" title="닫기 (Esc)"><i class="ph ph-x"></i><span class="sr">닫기</span></button></div>'
        . '<div class="room-pop-body"></div></div></div>'
        . ($list !== '' ? '<nav class="room-list il-wrap" aria-label="방 메뉴">' . $list . '</nav>' : '')
        . '</section>'
        . '<script src="' . h(asset_url('assets/room-models.js')) . '" defer></script>'
        . '<script src="' . h(asset_url('assets/room.js')) . '" defer></script>';
    return new Html($h);
}

/** 그리드 블록 하나의 데이터 (스킨 템플릿 block_<type>.html 에 들어감) */
function grid_block_ctx(array $b): array
{
    $o = $b['opt'] + ['title' => '', 'body' => '', 'text' => '', 'caption' => '', 'label' => '', 'sub' => '', 'url' => '', 'link' => '', 'src' => '',
        'icon' => 'arrow-up-right', 'kind' => 'blob', 'tone' => 'text', 'fx' => 'none', 'size' => 'm', 'align' => 'left'];
    $c = ['type' => $b['type'], 'opt' => $o, 'is_strips' => $o['fx'] === 'strips'];
    switch ($b['type']) {
        case 'posts':
            $lv = user_level();
            $params = [$lv];
            $where = 'b.read_level <= ?';
            if (($o['board'] ?? '') !== '') { $where .= ' AND b.slug = ?'; $params[] = $o['board']; }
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
        case 'menu':
            $c['menus'] = menu_items();
            break;
        case 'text':
            $c['lines'] = array_map(fn($l) => ['line' => $l], explode("\n", (string)$o['body']));
            break;
        case 'clock':
            $c['ticks'] = array_map(fn($i) => ['i' => $i, 'major' => $i % 6 === 0], range(0, 48));
            break;
    }
    return $c;
}

/** 그리드 HTML: 각 블록은 스킨 템플릿으로, 감싸는 틀은 엔진이 만듦 */
function grid_html(Tpl $T, array $grid, array $ctx): Html
{
    $blocks = $grid['blocks'];
    usort($blocks, fn($a, $b) => [$a['y'], $a['x']] <=> [$b['y'], $b['x']]); // 모바일 순서 = 위→아래, 왼→오른
    $h = '<section class="bento" style="--cols:' . $grid['cols'] . ';--row:' . $grid['row'] . 'px;--gap:' . $grid['gap'] . 'px">';
    foreach ($blocks as $i => $b) {
        $inner = $T->render('block_' . $b['type'], grid_block_ctx($b) + $ctx);
        $cls = $b['type'] === 'text' ? ' sz-' . ($b['opt']['size'] ?? 'm') . ' al-' . ($b['opt']['align'] ?? 'left') : '';
        $h .= '<article class="blk blk-' . $b['type'] . $cls . ' reveal" data-tilt="2" style="--x:' . $b['x'] . ';--y:' . $b['y'] . ';--w:' . $b['w'] . ';--h:' . $b['h']
            . ';--mw:' . min($b['w'], 2) . ';--i:' . $i . '">' . $inner . '</article>';
    }
    $h .= '</section><script src="' . h(asset_url('assets/home.js')) . '" defer></script>';
    return new Html($h);
}

function page_home(): void
{
    $main = design_theme_ctx()['main'];
    $lv = user_level();
    $boards = [];
    foreach (qall('SELECT * FROM {boards} WHERE read_level <= ? ORDER BY sort, id', [$lv]) as $b) {
        $rows = qall('SELECT id, title, author_name, user_id, created_at, views, excerpt, content_bytes
                      FROM {posts} WHERE board_id = ? ORDER BY id DESC LIMIT 5', [$b['id']]);
        $boards[] = ['name' => $b['name'], 'url' => url('board', ['b' => $b['slug']]), 'posts' => array_map('post_row_ctx', $rows)];
    }
    $isRoom = $main['type'] === 'oneroom';
    render_page('home', [
        'boards' => $boards,
        'home' => ['is_room' => $isRoom, 'is_grid' => !$isRoom],
        'body_class' => $isRoom ? ('home-room' . ($main['room_menu'] ? '' : ' room-nomenu')) : 'home-grid',
    ], '홈', function (Tpl $T, array $ctx) use ($isRoom, $main) {
        return ['home' => $ctx['home'] + ($isRoom
            ? ['room' => room_html(room_get(), $main['room_menu'])]
            : ['grid' => grid_html($T, grid_get(), $ctx)])];
    });
}
