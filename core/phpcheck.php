<?php
// 서버 PHP 가 맞지 않을 때 보이는 안내 (index.php · install.php 가 엔진보다 먼저 부름)
// 이 파일은 PHP 4 · 5 에서도 읽히는 문법만 씀: [] · ?? · fn · 형 선언 · declare 없음
header('Content-Type: text/html; charset=utf-8');
$need = array();
if (version_compare(PHP_VERSION, '8.0.0', '<')) $need[] = '이 서버의 PHP 버전이 ' . PHP_VERSION . ' 입니다. 8.0 이상이 필요합니다. 호스팅 관리 화면에서 PHP 버전을 8.0 이상(8.1 · 8.2 등)으로 바꿔 주세요. (닷홈: 마이닷홈 › 호스팅 관리 › PHP 버전 변경)';
if (!extension_loaded('mbstring')) $need[] = 'mbstring 확장이 꺼져 있습니다. 호스팅 관리 화면의 PHP 설정에서 mbstring 을 켜 주세요.';
if (!extension_loaded('pdo')) $need[] = 'PDO 확장이 꺼져 있습니다. 호스팅 관리 화면의 PHP 설정에서 PDO 를 켜 주세요.';
echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>서버 설정을 바꿔 주세요</title>'
    . '<style>body{margin:0;padding:24px 16px;font:14px/1.6 system-ui,sans-serif;background:#f4f2ee;color:#1d1a17}main{max-width:560px;margin:0 auto;padding:20px;background:#fff;border:1px solid #1d1a17}'
    . 'h1{margin:0 0 8px;font-size:20px}li{margin:6px 0}small{color:#6b655e}</style></head><body><main><h1>서버 설정을 먼저 바꿔 주세요</h1><ul>';
foreach ($need as $n) echo '<li>' . htmlspecialchars($n, ENT_QUOTES, 'UTF-8') . '</li>';
echo '</ul><small>바꾼 뒤 이 페이지를 새로고침하면 설치 화면이 나옵니다.</small></main></body></html>';
