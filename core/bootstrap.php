<?php
declare(strict_types=1);

if (defined('APP')) return;
define('APP', true);
define('ROOT', dirname(__DIR__));
define('DATA', ROOT . '/data');
define('ENGINE_VERSION', '0.1.0');

mb_internal_encoding('UTF-8');
// 오류는 화면에 내보내지 않고 data/php-errors.log 에 (서버 경로 · 코드가 방문자에게 보이지 않게). 내 컴퓨터(php -S)에서만 화면에
if (PHP_SAPI !== 'cli-server' && PHP_SAPI !== 'cli') {
    ini_set('display_errors', '0');
    ini_set('log_errors', '1');
    if (is_dir(DATA) && is_writable(DATA)) {
        ini_set('error_log', DATA . '/php-errors.log');
        // 오류 기록이 2MB 를 넘으면 한 벌만 남기고 새로 (공유 호스팅 용량 보호) — 요청 200번에 한 번만 크기를 봄
        if (mt_rand(1, 200) === 1 && @filesize(DATA . '/php-errors.log') > 2097152) @rename(DATA . '/php-errors.log', DATA . '/php-errors.old.log');
    }
}

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';
require __DIR__ . '/session.php';
require __DIR__ . '/settings.php';
require __DIR__ . '/ratelimit.php';
require __DIR__ . '/auth.php';
require __DIR__ . '/content.php';
require __DIR__ . '/images.php';
require __DIR__ . '/template.php';
require __DIR__ . '/fonts.php';
require __DIR__ . '/design.php';
require __DIR__ . '/packs.php';
require __DIR__ . '/view.php';
require __DIR__ . '/errpage.php';

date_default_timezone_set((string)(config()['timezone'] ?? 'Asia/Seoul'));
