<?php
defined('APP') || exit;

final class HttpError extends RuntimeException {}

function config(?array $set = null): array
{
    static $c = null;
    if ($set !== null) $c = $set; // 설치 직후 갱신용
    if ($c === null) {
        $f = DATA . '/config.php';
        $c = is_file($f) ? (require $f) : [];
    }
    return $c;
}

function is_installed(): bool
{
    return is_file(DATA . '/config.php') && is_file(DATA . '/installed.lock');
}

function h($s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (string)($_SERVER['SERVER_PORT'] ?? '') === '443';
}

function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function is_post(): bool
{
    return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
}

/** 라우트 URL. rewrite 없이 어느 호스팅에서나 동작 */
function url(string $route = 'home', array $params = []): string
{
    if ($route === 'home' && !$params) return './';
    return './?' . http_build_query(['r' => $route] + $params);
}

/** @return never (PHP 8.0 호환을 위해 반환형은 void) */
function redirect(string $to): void
{
    header('Location: ' . $to, true, 303);
    exit;
}

/** 링크용 URL 검사: 상대경로 또는 http(s)만 허용 (javascript: 등 차단) */
function safe_url(string $u): string
{
    $u = trim($u);
    if ($u === '') return '#';
    if (preg_match('~^https?://~i', $u)) return $u;
    if (preg_match('~^(//|[a-z][a-z0-9+.\-]*:)~i', $u)) return '#';
    return $u;
}

/** POST 문자열 (배열 등 비정상 입력은 기본값) */
function input(string $k, string $default = ''): string
{
    $v = $_POST[$k] ?? $default;
    return is_string($v) ? trim($v) : $default;
}

/** 본문용: trim 없이, 줄바꿈 정규화 + 깨진 UTF-8 제거 */
function input_raw(string $k): string
{
    $v = $_POST[$k] ?? '';
    if (!is_string($v)) return '';
    return mb_scrub(str_replace("\r\n", "\n", $v), 'UTF-8');
}

function input_get(string $k, string $default = ''): string
{
    $v = $_GET[$k] ?? $default;
    return is_string($v) ? $v : $default;
}

function int_get(string $k, int $default = 0): int
{
    $v = $_GET[$k] ?? null;
    return (is_string($v) && ctype_digit($v)) ? (int)$v : $default;
}

function clamp(int $v, int $min, int $max): int
{
    return max($min, min($max, $v));
}

function fmt_time($t): string
{
    return $t ? date('Y-m-d H:i', (int)$t) : '';
}

function fmt_bytes(int $b): string
{
    if ($b < 1024) return $b . 'B';
    if ($b < 1048576) return round($b / 1024, 1) . 'KB';
    return round($b / 1048576, 2) . 'MB';
}

function send_security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: same-origin');
    // 스킨 JS는 파일로만 허용(인라인 스크립트 차단). Supabase 연동 시 connect-src에 추가 예정.
    // 폰트는 관리자가 URL로 연결할 수 있으므로 https 스타일시트·폰트 허용
    // blob: = 글쓰기·가구 올리기에서 고른 그림을 올리기 전에 미리 보여 줄 때
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; "
        . "style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; "
        . "script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
}

/** 짧은 글 옵션: 글자·숫자만, 앞뒤 공백 빼고 max 자까지 */
function str_opt($v, int $max): string
{
    return is_string($v) || is_numeric($v) ? mb_substr(trim((string)$v), 0, $max) : '';
}
