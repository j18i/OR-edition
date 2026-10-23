<?php
// 입구: 아주 오래된 PHP 에서도 읽히는 문법만 씀 → 서버가 맞지 않으면 안내(core/phpcheck.php), 맞으면 엔진(install-main.php)
if (version_compare(PHP_VERSION, '8.0.0', '<') || !extension_loaded('mbstring') || !extension_loaded('pdo')) {
    require dirname(__FILE__) . '/core/phpcheck.php';
    exit;
}
require dirname(__FILE__) . '/install-main.php';
