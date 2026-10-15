<?php
defined('APP') || exit;

/**
 * 뮤직 플레이어 — 페이지를 옮겨도 노래가 끊기지 않게 '바깥 틀 + 안쪽 화면'.
 * 방문자가 주소창으로 들어오면(Sec-Fetch-Dest: document) 틀 페이지를 보내고, 틀 안의 iframe 이 실제 페이지를 띄움.
 * 안쪽 화면이 이동하면 틀이 주소창·제목을 그 페이지로 바꿔 둠 (주소 복사·새로고침이 그대로 됨).
 * 플레이어(유튜브 재생목록 + 환경음)는 틀에 있고, 안쪽 화면(원룸 가구·그리드 블록)은 window.parent.ORMusic 으로 조작함.
 */

/** 플레이어 모양 (assets/music.js FACE 와 같은 구조 — 관리자 미리보기용) */
const MUSIC_FACES = [
    'cd' => '<span class="cd-disc"><span class="cd-art mp-art"></span><i class="cd-hole"></i></span>',
    'lp' => '<span class="lp-base"><span class="lp-rec"><span class="lp-lbl mp-art"></span></span><span class="lp-arm"><i></i></span></span>',
    'modern' => '<span class="md-art mp-art"></span>',
    'cassette' => '<span class="cs-body"><span class="cs-lbl mp-art"></span><span class="cs-win"><i class="cs-reel"></i><i class="cs-reel"></i></span></span>',
    'radio' => '<span class="rd-body"><span class="rd-ant"></span><span class="rd-grill"></span><span class="rd-dial"><i></i></span></span>',
    'mini' => '<span class="mn-body"><i></i><i></i><i></i><i></i><i></i></span>',
];

/** 틀로 감싸는 화면 (관리자·글쓰기 등 작업 화면은 감싸지 않음 → 노래 없이 그대로) */
const MUSIC_WRAP_ROUTES = ['home', 'board', 'post', 'me', 'login', 'register'];

function music_should_wrap(string $route): bool
{
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') return false;
    if (($_SERVER['HTTP_SEC_FETCH_DEST'] ?? '') !== 'document') return false;   // 안쪽 iframe·fetch·옛 브라우저는 그대로
    if (input_get('frag') === '1' || input_get('nf') === '1') return false;
    if (!in_array($route, MUSIC_WRAP_ROUTES, true)) return false;
    return music_cfg()['active'];
}

/** 틀 페이지: 안쪽 화면(iframe) + 구석 플레이어 + 유튜브 플레이어(숨김) */
function page_frame(): void
{
    $m = music_cfg();
    // 유튜브 플레이어 스크립트·화면만 이 페이지에서 추가로 허용
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; "
        . "script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; "
        . "connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
    header('Content-Type: text/html; charset=utf-8');
    // 유튜브 삽입 플레이어는 출처(Referer)가 없으면 재생을 거부함 → 이 틀에서만 출처 주소를 보냄
    header('Referrer-Policy: strict-origin-when-cross-origin');
    $src = (string)($_SERVER['REQUEST_URI'] ?? './');
    $title = (string)setting('site_title', '내 홈페이지');
    // 틀에는 색·글꼴·아이콘만 (화면 효과·게시판 스크립트는 안쪽 화면에서만)
    $h = '';
    foreach (['assets/vendor/phosphor/regular/style.css', 'assets/ui.css'] as $c) $h .= '<link rel="stylesheet" href="' . h(asset_url($c)) . '">';
    [$links] = font_url_assets(design_font_ids(design_get()));
    foreach ($links as $l) $h .= '<link rel="stylesheet" href="' . h($l) . '">';
    $h .= '<link rel="stylesheet" href="' . h(design_css_url()) . '">';
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>' . h($title) . '</title>' . $h
        . '<link rel="stylesheet" href="' . h(asset_url('assets/music.css')) . '">'
        . '<script src="' . h(asset_url('assets/ambient.js')) . '" defer></script>'
        . '<script src="' . h(asset_url('assets/music.js')) . '" defer></script></head>'
        . '<body class="mf-body">'
        . '<iframe class="mf-site" id="mf-site" src="' . h($src) . '" title="' . h($title) . '"></iframe>'
        . '<div class="mp mp-' . h($m['skin']) . ' mp-' . h($m['corner']) . '" id="mp" data-list="' . h($m['list']) . '" data-video="' . h($m['video']) . '" data-shuffle="' . h($m['shuffle']) . '" data-ambient="' . h($m['ambient']) . '" data-amb="' . h(json_encode($m['amb_list'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '"'
        . (can(LV_ADMIN) && $m['amb_list'] ? ' data-save="' . h(url('api', ['a' => 'amb_save'])) . '" data-csrf="' . h(csrf_token()) . '"' : '')   // 관리자만: [설정에 적용]
        . ' data-skin="' . h($m['skin']) . '" hidden></div>'
        . '<div class="mp-yt" aria-hidden="true"><div id="mp-yt"></div></div>'
        . '</body></html>';
}
