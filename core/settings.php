<?php
defined('APP') || exit;

function &settings_cache(): array
{
    static $all = null;
    // 설치 전(설정 파일 없음): DB 를 찾지 않고 기본값으로 — 설치 화면이 디자인 기본값으로 그려짐 (저장하지 않으므로 설치 뒤에는 DB 에서 다시 읽음)
    if ($all === null && !is_file(DATA . '/config.php')) { $none = []; return $none; }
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

/**
 * 회원가입 방식: open = 바로 가입 · approve = 가입 신청 후 관리자 승인 · closed = 받지 않음
 * (예전 설정 registration_open 1/0 도 읽음). 승인 대기 회원은 users.is_banned = 2
 */
const REG_PENDING = 2;
function registration_mode(): string
{
    $m = (string)setting('registration', '');
    if (in_array($m, ['open', 'approve', 'closed'], true)) return $m;
    return setting('registration_open', '1') === '1' ? 'open' : 'closed';
}
