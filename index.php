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
require __DIR__ . '/core/comments.php';
require __DIR__ . '/core/account.php';

db_migrate();
require __DIR__ . '/core/admin.php';

send_security_headers();

const ROUTES = ['home', 'board', 'post', 'write', 'edit', 'delete', 'comment', 'preview', 'login', 'register', 'logout', 'me', 'admin', 'css'];

try {
    $r = input_get('r', 'home');
    if (!in_array($r, ROUTES, true)) throw new HttpError('페이지를 찾을 수 없습니다.', 404);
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
