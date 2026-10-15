<?php
declare(strict_types=1);

require __DIR__ . '/core/bootstrap.php';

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
    http_response_code($e->getCode());
    try {
        render_page('error', ['message' => $e->getMessage(), 'code' => $e->getCode()], '오류');
    } catch (Throwable $e2) {
        echo h($e->getMessage());
    }
} catch (TplError $e) {
    http_response_code(500);
    // 스킨 오류는 관리자에게만 자세히 보여줌
    echo can(LV_ADMIN) ? '스킨 오류: ' . h($e->getMessage()) : '페이지를 표시할 수 없습니다.';
} catch (Throwable $e) {
    error_log((string)$e);
    http_response_code(500);
    echo '서버 오류가 발생했습니다.';
}
