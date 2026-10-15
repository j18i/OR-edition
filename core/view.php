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

const MENU_FOLDER = '#folder';   // 폴더 메뉴의 url (안에 넣은 메뉴는 menus.parent = 폴더 id)

/** 메뉴: 위 줄 [{label, url, icon, on, folder, id, kids:[…]}] — 폴더는 보이는 메뉴가 하나라도 있을 때만, '현재 메뉴'가 폴더 안이면 폴더도 on */
function menu_items(): array
{
    static $memo = null;
    if ($memo !== null) return $memo;
    $lv = user_level();
    $rows = qall('SELECT id, label, url, min_level, icon, parent FROM {menus} ORDER BY sort, id');
    $folders = []; $allFolders = [];
    foreach ($rows as $m) if ($m['url'] === MENU_FOLDER) { $allFolders[(int)$m['id']] = true; if ($lv >= (int)$m['min_level']) $folders[(int)$m['id']] = true; }
    $flat = menu_rows(array_values(array_filter($rows, fn($m) => $m['url'] !== MENU_FOLDER)), $lv);   // 일반 메뉴 + 현재 표시
    $kids = []; $top = [];
    foreach ($flat as $it) {
        $p = (int)$it['parent'];
        if ($p && isset($folders[$p])) $kids[$p][] = $it;
        elseif (!$p || !isset($allFolders[$p])) $top[(int)$it['id']] = $it;   // 볼 수 없는 폴더 안의 것은 숨김, 없어진 폴더의 것은 위 줄로
    }
    $out = [];
    foreach ($rows as $m) {
        $id = (int)$m['id'];
        if ($m['url'] === MENU_FOLDER) {
            if (empty($folders[$id]) || empty($kids[$id]) || (int)$m['parent']) continue;
            $icon = (string)($m['icon'] ?? '');
            $out[] = ['id' => $id, 'label' => $m['label'], 'url' => '#', 'icon' => preg_match('/^[a-z0-9\-]{1,40}$/', $icon) ? $icon : 'folder-simple', 'folder' => true,
                      'kids' => $kids[$id], 'on' => (bool)array_filter($kids[$id], fn($k) => $k['on'])];
        } elseif (isset($top[$id])) $out[] = $top[$id] + ['folder' => false, 'kids' => []];
    }
    return $memo = $out;
}

/** 위 줄과 폴더 안을 한 줄로 (메뉴 블록 · 방 링크): 폴더는 머리(folder) 다음에 안의 메뉴(kid) */
function menu_flat(): array
{
    $out = [];
    foreach (menu_items() as $m) {
        $out[] = $m;
        foreach ($m['kids'] as $k) $out[] = $k + ['kid' => true, 'folder' => false];
    }
    return $out;
}

/** 일반 메뉴 줄 → 화면용 (등급 거름 · 지금 보는 페이지와 가장 많이 맞는 것을 '현재 메뉴'로) */
function menu_rows(array $rows, int $lv): array
{
    $out = [];
    $best = -1;
    $bestScore = 0;
    parse_str((string)($_SERVER['QUERY_STRING'] ?? ''), $cur);
    foreach ($rows as $m) {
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
        $out[] = ['id' => (int)$m['id'], 'parent' => (int)$m['parent'], 'label' => $m['label'], 'url' => $url, 'icon' => preg_match('/^[a-z0-9\-]{1,40}$/', $icon) ? $icon : 'dot-outline', 'on' => false];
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
        . (function () { [$e, $st] = design_tools_eff(); return ' tools-' . $e . ($st ? ' tools-stack' : ''); })()   // 툴바 자리 (assets/home.css)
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
