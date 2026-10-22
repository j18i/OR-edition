<?php
declare(strict_types=1);

// 낡은 PHP · 꺼진 확장: 엔진 파일을 읽기 전에 설치 화면의 안내로 (install.php 첫 부분은 PHP 7 에서도 읽힘)
if (PHP_VERSION_ID < 80000 || !extension_loaded('mbstring') || !extension_loaded('pdo')) { header('Location: install.php'); exit; }

require __DIR__ . '/core/bootstrap.php';
// 치명 오류(문법 · 메모리 등): 쓰던 화면을 버리고 단독 500 화면 (서버 경로는 보이지 않음 — 로그에만)
ob_start();
register_shutdown_function(function () {
    $e = error_get_last();
    if (!$e || !in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) return;
    while (ob_get_level()) ob_end_clean();
    err_static(500);
});

if (!is_installed()) {
    header('Location: install.php');
    exit;
}

require __DIR__ . '/core/boards.php';
require __DIR__ . '/core/pages.php';
require __DIR__ . '/core/home.php';
require __DIR__ . '/core/stickers.php';
require __DIR__ . '/core/todo.php';
require __DIR__ . '/core/cal.php';
require __DIR__ . '/core/oc.php';
require __DIR__ . '/core/widgets.php';
require __DIR__ . '/core/neighbors.php';
require __DIR__ . '/core/backup.php';
require __DIR__ . '/core/emoji.php';
require __DIR__ . '/core/gate.php';
require __DIR__ . '/core/comments.php';
require __DIR__ . '/core/account.php';
require __DIR__ . '/core/music.php';
require __DIR__ . '/core/visits.php';
require __DIR__ . '/core/app.php';

db_migrate();
require __DIR__ . '/core/admin.php';

send_security_headers();
// 검색 엔진: 기본은 색인 · 링크 따라가기를 막음 (관리 > 사이트 설정에서 풀 수 있음)
if (setting('allow_index', '0') !== '1') header('X-Robots-Tag: noindex, nofollow, noarchive');
https_upgrade();   // https 가 되는 것을 확인한 주소면 http 접속을 https 로

const ROUTES = ['home', 'board', 'post', 'write', 'edit', 'delete', 'comment', 'preview', 'login', 'register', 'logout', 'me', 'admin', 'css', 'api', 'manifest', 'appicon', 'rss', 'backup'];

// .htaccess 가 없는 파일 · 폴더 주소를 여기로 보냄 (?r=notfound) → 하위 경로였으면 설치 위치로 옮긴 뒤 404 화면
if (input_get('r') === 'notfound') {
    $base = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/index.php'))), '/') . '/';
    $path = (string)parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
    if ($path !== $base && $path !== $base . 'index.php' && !headers_sent()) {
        header('Location: ' . $base . '?r=notfound&p=' . rawurlencode(mb_substr($path, 0, 200)), true, 302);
        exit;
    }
}
try {
    $r = input_get('r', 'home');
    if (!in_array($r, ROUTES, true)) throw new HttpError('페이지를 찾을 수 없습니다.', 404);
    ip_gate();        // 차단한 IP: 접속 자체를 막음 (관리자는 통과)
    gate_check($r);   // 대문 비밀번호 (켜져 있고 아직 안 넣었으면 대문만 그리고 끝)
    if ($r === 'home' || $r === 'board' || $r === 'post') visit_log($r);   // 방문자 기록 (주소로 들어온 첫 화면만)
    // 뮤직 플레이어가 켜져 있으면 주소창으로 들어온 첫 화면을 바깥 틀로 감쌈 (노래가 끊기지 않게)
    if (app_should_host($r)) { $GLOBALS['app_open'] = (string)($_SERVER['REQUEST_URI'] ?? ''); $r = 'home'; }
    elseif (!app_build() && music_should_wrap($r)) { page_frame(); exit; }   // 홈 앱이 없을 때만 바깥 틀 (앱은 페이지를 옮기지 않으므로 노래가 이어짐)
    if ($r === 'home') app_home_headers();
    ('page_' . $r)();
} catch (HttpError $e) {
    $code = (int)$e->getCode() ?: 500;
    while (ob_get_level() > 1) ob_end_clean();
    if (ob_get_level()) ob_clean();
    err_status($code);
    try {
        // 대문 비밀번호를 아직 안 넣었으면 메뉴 · 사이트 모양 없이 (대문 너머가 보이지 않게)
        if (function_exists('gate_passed') && !gate_passed()) { err_static($code); exit; }
        $c = err_ctx($code, $e->getMessage());
        render_page('error', $c, $code . ' · ' . $c['title']);
    } catch (Throwable $e2) {
        err_static($code);
    }
} catch (TplError $e) {
    http_response_code(500);
    // 스킨 오류는 관리자에게만 자세히 보여줌
    echo can(LV_ADMIN) ? '스킨 오류: ' . h($e->getMessage()) : '페이지를 표시할 수 없습니다.';
} catch (Throwable $e) {
    error_log((string)$e);
    while (ob_get_level()) ob_end_clean();
    // 스킨으로 그려 보고, 그것도 안 되면 단독 화면
    ob_start();
    try { err_status(500); render_page('error', err_ctx(500, ''), '500 · 서버 오류'); ob_end_flush(); }
    catch (Throwable $e2) { ob_end_clean(); err_static(500); }
}
