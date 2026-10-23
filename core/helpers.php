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
        || (string)($_SERVER['SERVER_PORT'] ?? '') === '443'
        || strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';   // 앞단 프록시가 https 를 받아 넘기는 호스팅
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

/**
 * http 로 들어온 요청을 https 로 넘김 — 비밀번호 · 로그인 쿠키가 평문으로 오가지 않게.
 * 인증서가 없는 호스팅에서 사이트가 깨지지 않도록, https 가 되는 것을 확인한 주소(호스트)에서만:
 *   - 관리자가 https 로 들어오면 그 주소를 기록
 *   - 관리자가 http 로 들어오면 서버가 같은 주소의 https(?r=hp)에 직접 접속해 보고, PHP 도 https 로 알아보면 기록 (실패하면 하루 뒤 다시)
 *   - 기록된 주소로 http 접속이 오면 누구든 https 로 (GET · HEAD 만, POST 는 내용이 사라지므로 그대로)
 * 확인 요청은 관리자 요청에서만 하므로 Host 헤더로 다른 서버에 요청을 보내게 만들 수 없음
 */
function https_upgrade(): void
{
    if (($_GET['r'] ?? '') === 'hp') {   // 확인용 응답: 이 요청을 https 로 알아보는지
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-store');
        echo is_https() ? 'or-https:1' : 'or-https:0';
        exit;
    }
    if (PHP_SAPI === 'cli' || PHP_SAPI === 'cli-server') return;
    $host = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    if (!preg_match('/^[a-z0-9.\-]{1,253}$/', $host) || preg_match('/^(localhost|127\.|0\.0\.0\.0)|\.(test|localhost)$/', $host)) return;
    $hosts = json_decode((string)setting('https_hosts', ''), true);
    $hosts = is_array($hosts) ? $hosts : [];
    $admin = function (): bool { $u = current_user(); return $u !== null && (int)$u['level'] >= LV_ADMIN; };
    if (is_https()) {
        if (in_array($host, $hosts, true)) header('Strict-Transport-Security: max-age=2592000');   // 30일 동안 브라우저가 스스로 https 로
        elseif ($admin()) setting_set('https_hosts', json_encode(array_slice(array_merge($hosts, [$host]), -5)));
        return;
    }
    if (!in_array($host, $hosts, true)) {
        if (!$admin() || (int)setting('https_fail', '0') > time() - 86400) return;
        if (https_probe('https://' . $host . cookie_path() . '?r=hp') !== 'or-https:1') { setting_set('https_fail', (string)time()); return; }
        $hosts[] = $host;
        setting_set('https_hosts', json_encode(array_slice($hosts, -5)));
    }
    $m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($m !== 'GET' && $m !== 'HEAD') return;
    header('Location: https://' . $host . (string)($_SERVER['REQUEST_URI'] ?? '/'), true, 302);
    exit;
}

/** https 주소에 직접 접속해 응답 본문 (인증서 검사함, 넘김 안 따라감, 4초) */
function https_probe(string $url): string
{
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 4, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_FOLLOWLOCATION => false, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2]);
        $r = curl_exec($c);
        curl_close($c);
        return is_string($r) ? trim($r) : '';
    }
    $r = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 4, 'follow_location' => 0], 'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]));
    return is_string($r) ? trim($r) : '';
}

/** CSP connect-src: 이 사이트 + 메신저가 켜져 있으면 외부 서버(Supabase)의 실시간 연결(wss)
 *  보안 머리글을 따로 보내는 곳(홈 화면 · 음악 틀)도 모두 이것을 씀 — 빠지면 실시간이 막혀 주기 확인으로만 돎 */
function csp_connect(): string
{
    $conn = "'self'";
    try {
        if (function_exists('msg_enabled') && msg_enabled()) {
            $u = parse_url((string)setting('live_url', ''));
            $h = (string)($u['host'] ?? '') . (isset($u['port']) ? ':' . (int)$u['port'] : '');
            if (preg_match('/^[a-z0-9.\-]+(:\d+)?$/i', $h)) $conn .= (($u['scheme'] ?? '') === 'http' ? ' ws://' : ' wss://') . $h;   // http 는 내 컴퓨터 시험(localhost)뿐
        }
    } catch (Throwable $e) { /* 설치 전 · DB 오류: 기본값 */ }
    return $conn;
}

function send_security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: same-origin');
    // 스킨 JS는 파일로만 허용(인라인 스크립트 차단)
    $conn = csp_connect();
    // 폰트는 관리자가 URL로 연결할 수 있으므로 https 스타일시트·폰트 허용
    // blob: = 글쓰기·가구 올리기에서 고른 그림을 올리기 전에 미리 보여 줄 때
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; "
        . "style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; "
        . "script-src 'self'; connect-src $conn; frame-src 'self' https:; media-src 'self' blob: https:; "   // 본문 [html] 의 iframe · 영상 (HTML 작성 등급 — core/content.php)
        . "frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
}

/** 짧은 글 옵션: 글자·숫자만, 앞뒤 공백 빼고 max 자까지 */
function str_opt($v, int $max): string
{
    return is_string($v) || is_numeric($v) ? mb_substr(trim((string)$v), 0, $max) : '';
}

/** php.ini 크기 값(2M · 1G · 512K) → 바이트. 0 = 한도 없음 */
function ini_bytes(string $k): int
{
    $v = trim((string)ini_get($k));
    if ($v === '' || $v === '-1') return 0;
    $n = (float)$v;
    $u = strtolower(substr($v, -1));
    return (int)($n * ($u === 'g' ? 1073741824 : ($u === 'm' ? 1048576 : ($u === 'k' ? 1024 : 1))));
}

/** 이 서버가 올린 파일을 받는 한도: [한 파일, 한 번에(모든 파일 + 글)] 바이트 (0 = 한도 없음) */
function upload_limits(): array
{
    return [ini_bytes('upload_max_filesize'), ini_bytes('post_max_size')];
}

/** 바이트 → '4MB' · '512KB' */
function fmt_mb(int $b): string
{
    if ($b >= 1048576) return rtrim(rtrim(number_format($b / 1048576, 1, '.', ''), '0'), '.') . 'MB';
    return (int)ceil($b / 1024) . 'KB';
}
