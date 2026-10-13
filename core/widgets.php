<?php
/**
 * 방(원룸) 위젯 — 그리드 블록을 방 위에 띄움 (setting home_widgets = {list: [...]})
 * - 위젯 하나 = { id, type(그리드 블록 종류 · 팩 블록), opt(그리드 블록과 같은 옵션), mode(panel 펼친 창 · icon 아이콘), x · y(무대에서 %), w · h(창 크기 px) }
 * - 내용은 그리드 블록과 같은 스킨 · 팩 템플릿, 옵션 검사도 grid_normalize 를 그대로 씀 (블록 종류가 늘면 위젯도 같이)
 * - 모바일(좁은 화면)에서는 앱이 모두 아이콘으로 줄 세우고, 펼치면 화면 안에 맞춤 (client/src/edit/Widgets.tsx)
 * PHP 8.0
 */

const WIDGET_MAX = 16;
const WIDGET_SKIP = ['menu', 'profile'];   // 방에는 따로 있는 것 (메뉴 = 가구 · 방 메뉴, 로그인 = 내 정보 상자)

function widget_types(): array
{
    return array_filter(grid_block_types(), fn($k) => !in_array($k, WIDGET_SKIP, true), ARRAY_FILTER_USE_KEY);
}

/** 위젯 목록 검사 (옵션은 그리드 블록과 같은 검사) */
function widgets_clean($in): array
{
    $in = is_array($in) ? $in : [];
    $out = [];
    $types = widget_types();
    foreach (array_slice($in, 0, WIDGET_MAX) as $w) {
        if (!is_array($w) || !isset($types[$w['type'] ?? ''])) continue;
        $g = grid_normalize(['cols' => 4, 'orient' => 'portrait', 'blocks' => [['type' => $w['type'], 'w' => 1, 'h' => 1, 'x' => 1, 'y' => 1, 'opt' => is_array($w['opt'] ?? null) ? $w['opt'] : []]]]);
        if (!$g['blocks']) continue;
        $num = fn($k, $mn, $mx, $d) => isset($w[$k]) && is_numeric($w[$k]) ? max($mn, min($mx, round((float)$w[$k], 2))) : $d;
        $out[] = [
            'id' => preg_match('/^[a-z0-9]{1,12}$/', (string)($w['id'] ?? '')) ? (string)$w['id'] : bin2hex(random_bytes(4)),
            'type' => $w['type'], 'opt' => $g['blocks'][0]['opt'],
            'mode' => ($w['mode'] ?? '') === 'icon' ? 'icon' : 'panel',
            'x' => $num('x', 0, 96, 4), 'y' => $num('y', 0, 96, 10),
            'w' => (int)$num('w', 140, 520, 240), 'h' => (int)$num('h', 100, 640, 220),
        ];
    }
    return $out;
}

function widgets_get(): array
{
    $j = json_decode((string)setting('home_widgets', ''), true);
    return widgets_clean(is_array($j) ? ($j['list'] ?? []) : []);
}

/** 위젯마다 안쪽 HTML (그리드 블록 템플릿) → { id: html } */
function widgets_html(array $list): array
{
    $T = new Tpl(skin_dirs());
    $ctx = common_ctx();
    $out = [];
    foreach ($list as $w) {
        $b = ['type' => $w['type'], 'opt' => $w['opt'], 'w' => 1, 'h' => 1, 'x' => 1, 'y' => 1];
        $inner = $T->render((isset(GRID_BLOCKS[$w['type']]) ? 'block_' : 'blocks/') . $w['type'], grid_block_ctx($b) + $ctx);
        $cls = $w['type'] === 'text' ? ' sz-' . ($w['opt']['size'] ?? 'm') . ' al-' . ($w['opt']['align'] ?? 'left') : '';
        if ($w['type'] === 'shape') $cls .= ' an-' . ($w['opt']['anim'] ?? 'none');
        if (!empty($w['opt']['clear'])) $cls .= ' blk-clear';   // 투명 블록 (그리드와 같은 옵션)
        $out[$w['id']] = '<article class="blk blk-' . $w['type'] . $cls . '">' . $inner . '</article>';
    }
    return $out;
}

/** 방 화면에 넘길 위젯 자료 (+ 편집용 블록 종류 · 칸) */
function widgets_boot(bool $edit): array
{
    $list = widgets_get();
    $o = ['list' => $list, 'html' => widgets_html($list)];
    // 종류 이름 · 아이콘 (아이콘 위젯 이름표), 관리자는 팩 블록의 편집 칸까지
    $types = [];
    foreach (widget_types() as $k => [$label, $icon]) {
        if (!$edit && !in_array($k, array_column($list, 'type'), true)) continue;
        $types[$k] = ['label' => $label, 'icon' => $icon] + ($edit && isset(grid_pack_blocks()[$k]) ? ['fields' => grid_pack_blocks()[$k]['fields']] : []);
    }
    $o['types'] = $types;
    if ($edit) {
        $o['boards'] = array_map(fn($r) => ['value' => $r['slug'], 'label' => $r['name']], qall('SELECT slug, name FROM {boards} ORDER BY sort, id'));
    }
    return $o;
}
