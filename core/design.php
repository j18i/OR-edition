<?php
defined('APP') || exit;

/**
 * 디자인 토큰 — 색 8개 + 애니메이션 시간.
 * 스킨 CSS는 var(--base) var(--point) 처럼 이 이름만 씀. 값은 관리자 > 디자인에서 바꿈.
 * 색은 #RRGGBBAA (투명도 포함 8자리 헥스).
 */
const DESIGN_COLORS = [
    'base'      => ['메인 베이스', '패널·카드 면'],
    'base-sub'  => ['서브 베이스', '페이지 배경'],
    'text'      => ['메인 텍스트', '본문·제목'],
    'text-sub'  => ['서브 텍스트', '설명·날짜 등 보조 정보'],
    'point'     => ['메인 포인트', '버튼·강조·선택 상태'],
    'point-sub' => ['서브 포인트', '보조 강조·태그'],
    'base-op'   => ['불투명 베이스', '겹쳐 뜨는 패널·오버레이'],
    'text-op'   => ['불투명 텍스트', '선·구분선·옅은 면'],
];

const DESIGN_PRESETS = [
    'mono' => ['MONO / HUD', [
        'base' => '#F5F5F5FF', 'base-sub' => '#DCDCDCFF', 'text' => '#0A0A0AFF', 'text-sub' => '#6F6F6FFF',
        'point' => '#0A0A0AFF', 'point-sub' => '#FFFFFFFF', 'base-op' => '#F5F5F5B3', 'text-op' => '#0A0A0A1A',
    ]],
    'cobalt' => ['PAPER / COBALT', [
        'base' => '#FAFAF7FF', 'base-sub' => '#E9E8E3FF', 'text' => '#121212FF', 'text-sub' => '#6E6D68FF',
        'point' => '#1D3BFFFF', 'point-sub' => '#C9F31DFF', 'base-op' => '#FAFAF7CC', 'text-op' => '#12121214',
    ]],
    'signal' => ['SIGNAL / LIME', [
        'base' => '#161616FF', 'base-sub' => '#0B0B0BFF', 'text' => '#EDEDE8FF', 'text-sub' => '#8A8A84FF',
        'point' => '#D2F22AFF', 'point-sub' => '#FF5A1FFF', 'base-op' => '#161616CC', 'text-op' => '#EDEDE81A',
    ]],
    'hazard' => ['HAZARD / ORANGE', [
        'base' => '#F4F2EEFF', 'base-sub' => '#E2DFD8FF', 'text' => '#1A1A1AFF', 'text-sub' => '#75716BFF',
        'point' => '#FF4F12FF', 'point-sub' => '#FFD400FF', 'base-op' => '#F4F2EECC', 'text-op' => '#1A1A1A14',
    ]],
];

const DESIGN_ANI_DEFAULT = 240; // ms
const DESIGN_ANI_MAX = 2000;

/** #RGB, #RRGGBB, #RRGGBBAA → #RRGGBBAA (대문자). 잘못된 값은 null */
function design_hex(string $v): ?string
{
    $v = strtoupper(trim($v));
    if (preg_match('/^#([0-9A-F])([0-9A-F])([0-9A-F])$/', $v, $m)) $v = "#$m[1]$m[1]$m[2]$m[2]$m[3]$m[3]";
    if (preg_match('/^#[0-9A-F]{6}$/', $v)) $v .= 'FF';
    return preg_match('/^#[0-9A-F]{8}$/', $v) ? $v : null;
}

/** 현재 디자인 값 (저장 안 됐으면 기본 프리셋) */
function design_get(): array
{
    $d = json_decode((string)setting('design', ''), true);
    $d = is_array($d) ? $d : [];
    $colors = DESIGN_PRESETS['mono'][1];
    foreach ($colors as $k => $def) {
        $v = isset($d['colors'][$k]) && is_string($d['colors'][$k]) ? design_hex($d['colors'][$k]) : null;
        if ($v) $colors[$k] = $v;
    }
    $ani = isset($d['ani']) && is_int($d['ani']) ? clamp($d['ani'], 0, DESIGN_ANI_MAX) : DESIGN_ANI_DEFAULT;
    return ['colors' => $colors, 'ani' => $ani];
}

/** :root { --base: … } — 값은 위에서 검증된 헥스·정수만 들어가므로 그대로 출력해도 안전 */
function design_css(array $d): string
{
    $css = '';
    foreach ($d['colors'] as $k => $v) $css .= "--$k:$v;";
    return ':root{' . $css . '--ani:' . $d['ani'] . 'ms}';
}

/** 공용 CSS·JS·폰트·아이콘. 캐시가 길어서 파일 수정 시각을 버전으로 붙임 */
function asset_url(string $path): string
{
    $t = @filemtime(ROOT . '/' . $path);
    return $path . ($t ? '?v=' . base_convert((string)$t, 10, 36) : '');
}

/** <head> 안에 들어갈 공용 태그. $design = true 면 사이트 디자인 값까지 */
function head_assets(bool $design): Html
{
    $h = '';
    foreach (['assets/vendor/pretendard/pretendard.css', 'assets/vendor/fonts.css',
              'assets/vendor/phosphor/regular/style.css', 'assets/ui.css'] as $css) {
        $h .= '<link rel="stylesheet" href="' . h(asset_url($css)) . '">' . "\n";
    }
    $h .= '<script src="' . h(asset_url('assets/ui.js')) . '" defer></script>' . "\n";
    if ($design) $h .= '<style>' . design_css(design_get()) . "</style>\n";
    return new Html($h);
}
