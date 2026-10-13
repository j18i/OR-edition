<?php
declare(strict_types=1);

if (defined('APP')) return;
define('APP', true);
define('ROOT', dirname(__DIR__));
define('DATA', ROOT . '/data');
define('ENGINE_VERSION', '0.1.0');

mb_internal_encoding('UTF-8');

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

date_default_timezone_set((string)(config()['timezone'] ?? 'Asia/Seoul'));
