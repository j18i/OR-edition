<?php
defined('APP') || exit;

function skin_name(): string
{
    $s = (string)setting('skin', 'default');
    return (preg_match('/^[a-z0-9_-]{1,40}$/', $s) && is_dir(ROOT . "/skins/$s")) ? $s : 'default';
}

function skin_dirs(): array
{
    $s = skin_name();
    // 게시판 팩 폴더도 뒤에 (팩에는 boards/<유형>/ 만 들어 있음 — zip 설치에서 검사)
    return array_merge($s === 'default' ? [ROOT . '/skins/default'] : [ROOT . "/skins/$s", ROOT . '/skins/default'], board_pack_dirs());
}

function menu_items(): array
{
    $lv = user_level();
    $out = [];
    $best = -1;
    $bestScore = 0;
    parse_str((string)($_SERVER['QUERY_STRING'] ?? ''), $cur);
    foreach (qall('SELECT label, url, min_level, icon FROM {menus} ORDER BY sort, id') as $m) {
        if ($lv < (int)$m['min_level']) continue;
        $url = safe_url($m['url']);
        // 지금 보는 페이지와 가장 많이 맞는 메뉴를 '현재 메뉴' 로
        $score = 0;
        if (strpos($url, './') === 0) {
            parse_str((string)parse_url($url, PHP_URL_QUERY), $q);
            $q += ['r' => 'home'];
            $score = count($q);
            foreach ($q as $k => $v) if ((string)($cur[$k] ?? ($k === 'r' ? 'home' : '')) !== (string)$v) { $score = 0; break; }
        }
        if ($score > $bestScore) { $bestScore = $score; $best = count($out); }
        $icon = (string)($m['icon'] ?? '');
        $out[] = ['label' => $m['label'], 'url' => $url, 'icon' => preg_match('/^[a-z0-9\-]{1,40}$/', $icon) ? $icon : 'dot-outline', 'on' => false];
    }
    if ($best >= 0) $out[$best]['on'] = true;
    return $out;
}

/** 모든 템플릿에서 쓸 수 있는 공통 변수 */
function common_ctx(): array
{
    $u = current_user();
    $lv = user_level();
    return [
        'site' => [
            'title' => (string)setting('site_title', '내 홈페이지'),
            'skin_url' => 'skins/' . skin_name() . '/',
            // 스킨 style.css: 고칠 때마다 주소가 바뀌어 브라우저가 옛 파일을 쓰지 않게
            'skin_css' => asset_url('skins/' . skin_name() . '/style.css'),
            'logo' => design_logo_ctx(),   // 관리자 > 디자인 > 로고 (이미지 또는 꾸민 글자)
        ],
        'user' => $u ? [
            'nickname' => $u['nickname'],
            'username' => $u['username'],
            'level' => $lv,
            'level_name' => level_name($lv),
            'avatar' => avatar_url($u['avatar'] ?? null),
            'initial' => mb_strtoupper(mb_substr((string)$u['nickname'], 0, 1)),
        ] : null,
        'is_admin' => $lv >= LV_ADMIN,
        'menus' => menu_items(),
        'urls' => [
            'home' => './', 'login' => url('login'), 'register' => url('register'),
            'logout' => url('logout'), 'admin' => url('admin'), 'me' => url('me'),
        ],
        'registration_open' => registration_mode() !== 'closed',
        'registration_approve' => registration_mode() === 'approve',
        'csrf' => $u ? csrf_token() : '',
        'flash' => flash_take(),
        'assets' => head_assets(true),
        // 스킨에서 <body class="menu-{{theme.menu.pos}} …"> 처럼 사용
        'theme' => design_theme_ctx(),
    ];
}

/**
 * 스킨으로 페이지 출력.
 * layout.html 안의 {{header}} {{content}}, header.html 안의 {{menu}} 가 여기서 채워짐.
 */
function render_page(string $tpl, array $ctx, string $title, ?callable $extra = null): void
{
    // 홈 앱 API: 같은 페이지 함수를 돌려 화면에 넘길 데이터만 받아 감 (core/app.php api_capture)
    if (isset($GLOBALS['ctx_capture'])) { $GLOBALS['ctx_capture'] = ['tpl' => $tpl, 'ctx' => $ctx, 'title' => $title]; return; }
    $T = new Tpl(skin_dirs());
    $ctx = $ctx + common_ctx();
    $ctx['page_title'] = $title;
    // 화면 효과(관리자 > 디자인 > 테마)는 스킨과 상관없이 엔진이 붙임
    $ctx['body_class'] = trim(($ctx['body_class'] ?? '') . ' look-' . effect_class(design_get()['theme']['look'])
        . ' dock-' . (design_get()['theme']['menu']['dock'] ?? 'basic')   // 홈 배치 (assets/docks.css)
        . ' sheet-' . design_modal()   // 넓은 화면의 창 열림: 가운데 · 밀어내며 · 우측 (client/src/app.css)
        . ' pn-' . effect_class(design_get()['theme']['panel']) . ' bt-' . effect_class(design_get()['theme']['button'])   // 팩 창 · 버튼 모양이 이 아래에서 바뀜
        . ' bh-' . design_get()['base']['hover']   // 버튼 마우스오버 종류 (팩 버튼 모양이 여기에 맞춰 움직임)
        . ((int)design_get()['base']['appw'] > 0 ? ' app-col' : ''));   // 앱 화면 폭: 모든 화면을 가운데 좁은 기둥에
    if ($extra) $ctx = $extra($T, $ctx) + $ctx;
    header('Content-Type: text/html; charset=utf-8');

    // ?frag=1 : 본문 조각만 (원룸 팝업 안에 게시판을 띄울 때)
    if (input_get('frag') === '1') {
        header('X-Page-Title: ' . rawurlencode($title));
        echo '<div class="frag">' . ($ctx['flash'] !== '' ? '<p class="flash">' . h($ctx['flash']) . '</p>' : '') . $T->render($tpl, $ctx) . '</div>';
        return;
    }
    $ctx['menu'] = new Html($T->render('menu', $ctx));
    $ctx['header'] = new Html($T->render('header', $ctx));
    $ctx['content'] = new Html($T->render($tpl, $ctx));
    echo $T->render('layout', $ctx);
}

/** 관리자 화면은 스킨을 쓰지 않음 (스킨 코드가 관리자 화면에 끼어들지 못하게) */
function render_admin(string $tpl, array $ctx, string $title): void
{
    $T = new Tpl([ROOT . '/core/views']);
    $u = current_user();
    $ctx += [
        'site' => ['title' => (string)setting('site_title', '내 홈페이지')],
        'user' => ['nickname' => $u['nickname'] ?? ''],
        'flash' => flash_take(),
        'csrf' => csrf_token(),
        'page_title' => $title,
        // 관리자 화면은 사이트 색을 따르지 않음 (색을 잘못 골라도 관리자 화면은 항상 읽을 수 있게)
        'assets' => head_assets(false),
        'admin_css' => asset_url('assets/admin.css'),
        'admin_js' => asset_url('assets/admin.js'),
        'version' => ENGINE_VERSION,
    ];
    $ctx['content'] = new Html($T->render($tpl, $ctx));
    header('Content-Type: text/html; charset=utf-8');
    echo $T->render('admin_layout', $ctx);
}
