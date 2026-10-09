<?php
defined('APP') || exit;

function &settings_cache(): array
{
    static $all = null;
    if ($all === null) {
        $all = [];
        foreach (qall('SELECT k, v FROM {settings}') as $r) $all[$r['k']] = $r['v'];
    }
    return $all;
}

function setting(string $k, $default = null)
{
    $all = &settings_cache();
    return $all[$k] ?? $default;
}

function setting_set(string $k, string $v): void
{
    q('DELETE FROM {settings} WHERE k = ?', [$k]);
    q('INSERT INTO {settings} (k, v) VALUES (?, ?)', [$k, $v]);
    $all = &settings_cache();
    $all[$k] = $v;
}

/** 등급 이름 0~10. 0=손님, 10=관리자 */
function level_names(): array
{
    $def = ['Guest', 'Lv.1', 'Lv.2', 'Lv.3', 'Lv.4', 'Lv.5', 'Lv.6', 'Lv.7', 'Lv.8', 'Lv.9', 'Lv.10'];
    $n = json_decode((string)setting('level_names', ''), true);
    if (!is_array($n)) return $def;
    $out = [];
    for ($i = 0; $i <= 10; $i++) {
        $v = isset($n[$i]) && is_string($n[$i]) && $n[$i] !== '' ? $n[$i] : $def[$i];
        $out[$i] = $v;
    }
    return $out;
}

function level_name(int $lv): string
{
    return level_names()[clamp($lv, 0, 10)];
}

/** <select>용 옵션 목록 */
function level_options(int $selected, int $min = 0, int $max = 10): array
{
    $out = [];
    foreach (level_names() as $lv => $name) {
        if ($lv < $min || $lv > $max) continue;
        $out[] = ['value' => $lv, 'label' => "$lv · $name", 'selected' => $lv === $selected];
    }
    return $out;
}
