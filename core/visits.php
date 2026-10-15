<?php
defined('APP') || exit;

/*
 * 방문자 기록 · IP 차단
 * - 방문: 주소로 처음 들어온 화면(홈 · 게시판 · 글)만 한 줄씩 — 30분 안에 다시 오면 다른 사이트에서 넘어온 때만 새로 적음 (쿠키 or_vs).
 *   관리자 · 검색 로봇 · 앱 안의 이동(fetch) · 창 조각(frag)은 적지 않음. 30일이 지난 기록은 가끔 지움
 * - 경로: 넘어온 사이트(Referer 의 호스트). x.com 의 짧은 주소(t.co)는 x.com 으로
 * - IP 차단: settings.ip_bans [{ip, at, note}] — 사이트 접속 자체를 막음 (ip_gate). 관리자는 막지 않음
 */

const VISIT_KEEP_DAYS = 30;
const IP_BAN_MAX = 500;

/** 넘어온 사이트 이름 (같은 사이트 · 없으면 빈 값) */
function visit_ref_host(string $ref): string
{
    $h = strtolower((string)parse_url($ref, PHP_URL_HOST));
    if ($h === '') return '';
    $me = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    if ($h === $me) return '';
    $h = preg_replace('/^(www|m|mobile)\./', '', $h);
    return ['t.co' => 'x.com', 'twitter.com' => 'x.com', 'l.facebook.com' => 'facebook.com', 'lm.facebook.com' => 'facebook.com', 'l.instagram.com' => 'instagram.com', 'out.reddit.com' => 'reddit.com'][$h] ?? $h;
}

/** 주소로 들어온 화면 하나를 적음 */
function visit_log(string $route): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET' || input_get('frag') !== '' || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== '') return;
    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    if ($ua === '' || preg_match('/bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|discordbot|python|curl|wget|headless/i', $ua)) return;
    try {
        if (can(LV_ADMIN)) return;
        $ref = (string)($_SERVER['HTTP_REFERER'] ?? '');
        $host = visit_ref_host($ref);
        $again = isset($_COOKIE['or_vs']);
        setcookie('or_vs', '1', ['expires' => time() + 1800, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS'])]);
        if ($again && $host === '') return;   // 30분 안의 같은 방문
        $u = current_user();
        q('INSERT INTO {visits} (at, ip, user_id, nick, ref_host, ref, path, ua) VALUES (?,?,?,?,?,?,?,?)', [
            time(), client_ip(), $u ? (int)$u['id'] : null, $u ? mb_substr((string)$u['nickname'], 0, 40) : '',
            mb_substr($host, 0, 120), $host === '' ? '' : mb_substr($ref, 0, 300), mb_substr((string)($_SERVER['REQUEST_URI'] ?? ''), 0, 200), mb_substr($ua, 0, 160),
        ]);
        if (random_int(1, 50) === 1) q('DELETE FROM {visits} WHERE at < ?', [time() - VISIT_KEEP_DAYS * 86400]);
    } catch (Throwable $e) { /* 기록 실패는 화면에 영향 없음 */ }
}

/** 브라우저 이름만 짧게 (목록 표시용) */
function visit_ua(string $ua): string
{
    $os = preg_match('/iPhone|iPad/', $ua) ? 'iOS' : (preg_match('/Android/', $ua) ? 'Android' : (preg_match('/Windows/', $ua) ? 'Windows' : (preg_match('/Mac OS X/', $ua) ? 'macOS' : (preg_match('/Linux/', $ua) ? 'Linux' : ''))));
    $br = preg_match('/Edg\//', $ua) ? 'Edge' : (preg_match('/SamsungBrowser/', $ua) ? 'Samsung' : (preg_match('/Whale/', $ua) ? 'Whale' : (preg_match('/Chrome\//', $ua) ? 'Chrome' : (preg_match('/Firefox\//', $ua) ? 'Firefox' : (preg_match('/Safari\//', $ua) ? 'Safari' : '')))));
    return trim($br . ($os ? ' · ' . $os : ''), ' ·');
}

/* ---------- IP 차단 ---------- */
function ip_bans(): array
{
    $l = json_decode((string)setting('ip_bans', '[]'), true);
    return is_array($l) ? array_values(array_filter($l, fn($b) => is_array($b) && isset($b['ip']) && filter_var($b['ip'], FILTER_VALIDATE_IP))) : [];
}

function ip_banned(string $ip): bool
{
    return in_array($ip, array_column(ip_bans(), 'ip'), true);
}

/** 차단 · 풀기. 돌려줌: 안내 문구 (자기 IP 는 막지 않음) */
function ip_ban_set(string $ip, bool $on, string $note = ''): string
{
    $ip = trim($ip);
    if (!filter_var($ip, FILTER_VALIDATE_IP)) throw new FormError('IP 주소가 올바르지 않습니다.');
    $l = array_values(array_filter(ip_bans(), fn($b) => $b['ip'] !== $ip));
    if ($on) {
        if ($ip === client_ip()) throw new FormError('지금 접속한 관리자 자신의 IP 는 차단할 수 없습니다.');
        array_unshift($l, ['ip' => $ip, 'at' => time(), 'note' => mb_substr(trim($note), 0, 60)]);
        $l = array_slice($l, 0, IP_BAN_MAX);
    }
    setting_set('ip_bans', json_encode($l, JSON_UNESCAPED_UNICODE));
    return $on ? "$ip 를 차단했습니다. (사이트 접속을 막음)" : "$ip 차단을 풀었습니다.";
}

/** 차단한 IP 의 접속을 막음 — 모든 화면 · API (관리자로 로그인해 있으면 통과) */
function ip_gate(): void
{
    if (!ip_bans() || !ip_banned(client_ip()) || can(LV_ADMIN)) return;
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>접속 차단</title></head>'
        . '<body style="margin:0;display:grid;place-items:center;min-height:100vh;font:13px/1.6 system-ui,sans-serif;background:#f5f5f5;color:#111"><p>이 IP 에서는 이 사이트에 접속할 수 없습니다.</p></body></html>';
    exit;
}

/** 글쓰기 · 덧글 · 가입 전에: 차단된 IP 면 안내 문구 (관리자는 통과) */
function ip_block_msg(): ?string
{
    return !can(LV_ADMIN) && ip_banned(client_ip()) ? '이 IP 에서는 글을 쓰거나 가입할 수 없습니다.' : null;
}
