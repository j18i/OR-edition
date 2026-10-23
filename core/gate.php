<?php
/**
 * 대문 비밀번호: 켜면 비밀번호를 넣어야 사이트에 들어옴 (로그인한 회원은 그냥 통과)
 * - setting gate = {on, hash(password_hash), hint}. 비밀번호 자체는 어디에도 저장하지 않고, 화면 · API 로도 보내지 않음
 *   (관리 화면에는 '저장됨' 여부만, 대문 화면은 서버가 그린 HTML 이라 앱 데이터에 없음)
 * - 통과 표시는 세션에 해시로부터 만든 값 → 비밀번호를 바꾸면 이미 들어온 사람도 다시 넣어야 함
 * - 브라우저를 닫아도 30일 동안은 다시 묻지 않음: 쿠키 HGATE = 만료.서명(만료 · 비밀번호 해시 · 사이트 비밀값). 만료는 넣은 때부터 30일 고정
 * - 대문은 스킨 · 앱을 거치지 않은 단독 화면 (메뉴 · 글 제목 등이 새어 나가지 않게). 회원 로그인도 대문 안에서
 * - 틀린 시도는 IP 마다 15분에 10번까지
 * PHP 8.0
 */

const GATE_OPEN_ROUTES = ['css', 'manifest', 'appicon', 'logout', 'rss'];   // rss: 대문이 있어도 이웃이 받아 감 (16자 코드가 맞아야 열림 — page_rss)
const GATE_COOKIE = 'HGATE';
const GATE_DAYS = 30;

function gate_sig(string $hash, int $exp): string
{
    return hash_hmac('sha256', 'gate|' . $exp . '|' . $hash, auth_secret());
}
/** 비밀번호를 맞게 넣었을 때: 30일짜리 통과 쿠키 */
function gate_remember(string $hash): void
{
    if (headers_sent()) return;
    $exp = time() + 86400 * GATE_DAYS;
    setcookie(GATE_COOKIE, $exp . '.' . gate_sig($hash, $exp), ['expires' => $exp, 'path' => cookie_path(), 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Lax']);
}
/** 통과 쿠키가 맞는지 (만료 전 · 지금 비밀번호로 만든 것) */
function gate_cookie_ok(string $hash): bool
{
    $c = (string)($_COOKIE[GATE_COOKIE] ?? '');
    return (bool)preg_match('/^(\d{10})\.([a-f0-9]{64})$/', $c, $m) && (int)$m[1] >= time() && hash_equals(gate_sig($hash, (int)$m[1]), $m[2]);
}

function gate_get(): array
{
    $j = json_decode((string)setting('gate', ''), true);
    $j = is_array($j) ? $j : [];
    return ['on' => !empty($j['on']) && !empty($j['hash']), 'hash' => (string)($j['hash'] ?? ''), 'hint' => (string)($j['hint'] ?? '')];
}

function gate_set(array $g): void
{
    setting_set('gate', json_encode(['on' => !empty($g['on']), 'hash' => (string)$g['hash'], 'hint' => mb_substr((string)$g['hint'], 0, 100)], JSON_UNESCAPED_UNICODE));
}

/** 세션에 넣는 통과 표시 (해시에서 만든 값, 비밀번호를 바꾸면 달라짐) */
function gate_token(string $hash): string
{
    return hash_hmac('sha256', 'or-gate', $hash);
}

function gate_passed(): bool
{
    $g = gate_get();
    if (!$g['on'] || current_user()) return true;   // 로그인한 회원(승인 · 차단 아닌)은 통과
    if (session_boot(false) && is_string($_SESSION['gate'] ?? null) && hash_equals(gate_token($g['hash']), $_SESSION['gate'])) return true;
    // 브라우저를 닫았다 열었어도 통과 쿠키가 맞으면 통과 (세션에도 다시 표시)
    if (gate_cookie_ok($g['hash'])) { session_boot(true); $_SESSION['gate'] = gate_token($g['hash']); return true; }
    return false;
}

/** 라우터 맨 앞에서: 막혀 있으면 대문을 그리고 끝냄 */
function gate_check(string $r): void
{
    if (in_array($r, GATE_OPEN_ROUTES, true) || gate_passed()) return;
    if ($r === 'upf') { http_response_code(403); header('Cache-Control: no-store'); exit; }   // 대문 앞에서 파일을 바로 열면 내용 없이 막음
    if ($r === 'api') {
        http_response_code(200);   // 호스팅이 4xx 를 자기 페이지로 바꿔치기하므로 200 + ok:false (앱이 gate 를 보고 대문으로)
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'msg' => '비밀번호를 입력해야 볼 수 있습니다.', 'gate' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    page_gate();
    exit;
}

function page_gate(): void
{
    $g = gate_get();
    $err = '';
    $mode = input_get('mode') === 'login' ? 'login' : 'gate';
    if (is_post()) {
        csrf_check();
        if ($mode === 'login') {
            $err = auth_login(input('username'), (string)($_POST['password'] ?? '')) ?? '';
        } else {
            $key = 'gate:ip:' . client_ip();
            if (rate_count($key, 900) >= 10) $err = '시도가 너무 많습니다. 15분 뒤에 다시 시도해 주십시오.';
            elseif (password_verify((string)($_POST['gate_pw'] ?? ''), $g['hash'])) {
                session_boot(true);
                session_regenerate_id(true);
                $_SESSION['gate'] = gate_token($g['hash']);
                gate_remember($g['hash']);
            } else { rate_record($key); usleep(300000); $err = '비밀번호가 맞지 않습니다.'; }
        }
        if (!$err) {
            // 처음 열려던 주소로 (같은 사이트 안의 ?… 만)
            $back = (string)($_POST['back'] ?? '');
            redirect(preg_match('/^\?[^\s<>"\\\\]{0,500}$/', $back) && !str_contains($back, '//') ? './' . $back : './');
        }
    }
    $L = design_logo_ctx();
    $lf = design_get()['theme']['logo']['font'] ?? '';
    if ($lf !== '') body_font_css((string)$lf);
    $logo = $L['img'] !== '' ? '<img src="' . h($L['img']) . '" alt="' . h((string)setting('site_title', '')) . '" style="' . h($L['style']) . '">'
        : '<span class="gate-logo-t" style="' . h($L['style']) . '">' . implode('<br>', array_map(fn($l) => h($l['t']), $L['lines'])) . '</span>';
    $q = (string)($_SERVER['QUERY_STRING'] ?? '');
    $back = is_post() ? (string)($_POST['back'] ?? '') : ($q !== '' ? '?' . $q : '');
    $csrf = csrf_token();
    http_response_code(is_post() && $err ? 403 : 200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    $title = h((string)setting('site_title', '내 홈페이지'));
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">'
        . '<title>' . $title . '</title>' . head_assets(true)->html() . '<link rel="stylesheet" href="' . h(asset_url('assets/gate.css')) . '">' . body_font_css() . '</head>'
        . '<body class="gate-page"><main class="gate">'
        . '<h1 class="gate-logo">' . $logo . '</h1>'
        . ($mode === 'gate' ? (
            '<form class="gate-f" method="post" action="' . h(url('home')) . '">'
            . '<input type="hidden" name="csrf" value="' . h($csrf) . '"><input type="hidden" name="back" value="' . h($back) . '">'
            . '<label class="gate-pw"><span class="sr">비밀번호</span><input type="password" name="gate_pw" autocomplete="current-password" required autofocus placeholder="비밀번호" aria-label="비밀번호"'
            . ($err ? ' aria-invalid="true"' : '') . '>'
            . '<button class="pt sq" title="들어가기"><i class="ph ph-arrow-right"></i><span class="sr">들어가기</span></button></label>'
            . ($g['hint'] !== '' ? '<p class="gate-hint"><i class="ph ph-lightbulb"></i> ' . h($g['hint']) . '</p>' : '')
            . ($err ? '<p class="gate-err" role="alert">' . h($err) . '</p>' : '')
            . '</form>'
            . '<a class="gate-adm lbl" href="' . h(url('home', ['mode' => 'login'])) . '">회원 로그인</a>'
        ) : (
            '<form class="gate-f gate-login" method="post" action="' . h(url('home', ['mode' => 'login'])) . '">'
            . '<input type="hidden" name="csrf" value="' . h($csrf) . '"><input type="hidden" name="back" value="">'
            . '<input name="username" autocomplete="username" required autofocus placeholder="아이디" aria-label="아이디">'
            . '<input type="password" name="password" autocomplete="current-password" required placeholder="비밀번호" aria-label="비밀번호">'
            . '<button class="pt"><i class="ph ph-sign-in"></i>로그인</button>'
            . ($err ? '<p class="gate-err" role="alert">' . h($err) . '</p>' : '')
            . '</form>'
            . '<a class="gate-adm lbl" href="' . h(url('home')) . '">대문으로</a>'
        ))
        . '</main></body></html>';
}

/* ---------- 대문이 켜져 있을 때 올린 파일도 막기 ----------
   assets/uploads/.htaccess 에 '이 폴더의 파일은 index.php?r=upf 로' 규칙을 넣고 빼서, 대문을 통과한 사람만 파일을 받게 함.
   사이트 모양에 쓰는 것(앱 아이콘 · 로고 · 배경 · 커서)은 대문 화면에도 필요하므로 그대로 공개 */
const UPF_PUBLIC = ['app', 'logo', 'bg', 'cursor'];
const UPF_TYPES = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp', 'svg' => 'image/svg+xml',
    'ico' => 'image/x-icon', 'mp3' => 'audio/mpeg', 'ogg' => 'audio/ogg', 'wav' => 'audio/wav', 'm4a' => 'audio/mp4', 'mp4' => 'video/mp4', 'webm' => 'video/webm',
    'woff2' => 'font/woff2', 'woff' => 'font/woff', 'ttf' => 'font/ttf', 'otf' => 'font/otf', 'json' => 'application/json'];

function upf_htaccess(bool $gated): string
{
    $s = "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .phar .cgi .pl\n<FilesMatch \"\.(php\d?|phtml|phar|cgi|pl)$\">\n  Require all denied\n</FilesMatch>\n";
    if (!$gated) return $s;
    return $s . "# OR-GATE: 대문을 통과한 사람만 (core/gate.php upf_sync — 직접 고치지 마세요)\n<IfModule mod_rewrite.c>\n  RewriteEngine On\n"
        . '  RewriteCond $1 !^(' . implode('|', UPF_PUBLIC) . ")/\n"
        . '  RewriteRule ^(.+)$ ' . cookie_path() . "index.php?r=upf&p=$1 [L,QSA]\n</IfModule>\n";
}

/** 대문 켜짐 · 꺼짐 · 사이트 주소가 바뀌면 규칙을 다시 씀 (바뀌었을 때만 파일을 건드림) */
function upf_sync(): void
{
    $want = upf_htaccess(gate_get()['on']);
    $key = substr(md5($want), 0, 12);
    if (setting('upf_rule', '') === $key && is_file(ROOT . '/assets/uploads/.htaccess')) return;
    $dir = ROOT . '/assets/uploads';
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) return;
    if (@file_put_contents($dir . '/.htaccess', $want, LOCK_EX) !== false) setting_set('upf_rule', $key);
}

/** r=upf: 대문을 통과한 사람에게 올린 파일을 내보냄 (gate_check 를 지난 뒤에만 옴) */
function page_upf(): void
{
    $p = (string)($_GET['p'] ?? '');
    $ext = strtolower(pathinfo($p, PATHINFO_EXTENSION));
    $base = realpath(ROOT . '/assets/uploads');
    $file = $base && preg_match('~^[A-Za-z0-9_\-]+(/[A-Za-z0-9_\-.]+)+$~', $p) && strpos($p, '..') === false ? realpath($base . '/' . $p) : false;
    if (!$file || !isset(UPF_TYPES[$ext]) || strpos($file, $base . DIRECTORY_SEPARATOR) !== 0 || !is_file($file)) throw new HttpError('파일을 찾을 수 없습니다.', 404);
    while (ob_get_level()) ob_end_clean();
    $mt = filemtime($file); $size = filesize($file);
    $etag = '"' . dechex($mt) . '-' . dechex($size) . '"';
    header('Cache-Control: private, max-age=86400');   // 대문 뒤 파일: 공용 캐시에는 남기지 않음
    header('ETag: ' . $etag);
    header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mt) . ' GMT');
    if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) { http_response_code(304); exit; }
    header('Content-Type: ' . UPF_TYPES[$ext]);
    header('Content-Length: ' . $size);
    if ($ext === 'svg') header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox");
    readfile($file);
    exit;
}
