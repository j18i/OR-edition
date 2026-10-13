<?php
defined('APP') || exit;

const SESSION_NAME = 'HSID';

/**
 * 세션은 필요할 때만 시작 (트래픽 절약).
 * 그냥 구경하는 손님에겐 쿠키도, 세션 파일도 만들지 않음.
 */
function session_boot(bool $create = false): bool
{
    if (session_status() === PHP_SESSION_ACTIVE) return true;
    if (!$create && empty($_COOKIE[SESSION_NAME])) return false;
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name(SESSION_NAME);
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => cookie_path(),
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
    return true;
}

function cookie_path(): string
{
    $d = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
    return $d . '/';
}

function csrf_token(): string
{
    session_boot(true);
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}

function csrf_check(): void
{
    // 다른 사이트에서 보낸 요청 차단
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && $origin !== 'null') {
        $host = parse_url($origin, PHP_URL_HOST);
        $self = preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? ''));
        if (!$host || strcasecmp($host, $self) !== 0) throw new HttpError('잘못된 요청입니다.', 400);
    }
    session_boot(false);
    $t = $_POST['csrf'] ?? '';
    // 보낸 크기가 서버의 '한 번에' 한도를 넘으면 PHP 가 내용을 모두 버림 (csrf 도 없어짐) → 만료가 아니라 크기 안내
    $max = ini_bytes('post_max_size');
    if ($t === '' && !$_POST && $max && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $max) {
        throw new HttpError('보낸 내용(그림 포함)이 이 서버가 한 번에 받는 크기(' . fmt_mb($max) . ')를 넘습니다. 그림 수를 줄이거나 나눠서 올려 주십시오.', 413);
    }
    if (!is_string($t) || empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $t)) {
        throw new HttpError('요청이 만료되었습니다. 새로고침 후 다시 시도해 주십시오.', 400);
    }
}

function flash_set(string $msg): void
{
    session_boot(true);
    $_SESSION['flash'] = $msg;
}

function flash_take(): string
{
    if (!session_boot(false) || empty($_SESSION['flash'])) return '';
    $m = (string)$_SESSION['flash'];
    unset($_SESSION['flash']);
    return $m;
}
