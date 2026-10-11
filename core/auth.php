<?php
defined('APP') || exit;

const LV_GUEST = 0;
const LV_MEMBER = 1;
const LV_ADMIN = 10;
// 없는 아이디로 로그인해도 같은 시간이 걸리게 하는 더미 해시
const DUMMY_HASH = '$2y$10$5bs3..0xiM1n1GpgkIAmZOiV9nJBAdO1vtowg5vjdoYIYV4p2Ix/2';

function current_user(bool $reload = false): ?array
{
    static $u = false;
    if ($u !== false && !$reload) return $u;
    $u = null;
    if (session_boot(false) && !empty($_SESSION['uid'])) {
        $row = q1('SELECT id, username, nickname, level, is_banned, pw_ver, avatar FROM {users} WHERE id = ?', [(int)$_SESSION['uid']]);
        // 차단되었거나 비밀번호가 바뀌었으면 기존 세션 무효
        if ($row && !(int)$row['is_banned'] && (int)$row['pw_ver'] === (int)($_SESSION['pw_ver'] ?? -1)) {
            $row['level'] = (int)$row['level'];
            $u = $row;
        } else {
            unset($_SESSION['uid'], $_SESSION['pw_ver']);
        }
    }
    return $u;
}

function user_level(): int
{
    return current_user()['level'] ?? LV_GUEST;
}

function can(int $required): bool
{
    return user_level() >= $required;
}

/**
 * 권한 없음: 손님이면 로그인으로, 회원이면 403
 * @return never (PHP 8.0 호환을 위해 반환형은 void)
 */
function deny(): void
{
    // 홈 앱 API 는 이동 대신 오류로 (앱이 로그인 창을 띄움)
    // API 는 403 하나로 (일부 호스팅은 401 응답 내용을 자기 오류 페이지로 바꿔 버려 앱이 문구를 읽지 못함)
    if (input_get('r') === 'api') throw new HttpError(current_user() ? '권한이 없습니다.' : '로그인이 필요합니다.', 403);
    if (!current_user()) {
        flash_set('로그인이 필요합니다.');
        redirect(url('login', ['next' => '?' . (string)($_SERVER['QUERY_STRING'] ?? '')]));
    }
    throw new HttpError('권한이 없습니다.', 403);
}

function require_level(int $lv): void
{
    if (!can($lv)) deny();
}

function normalize_username(string $s): string
{
    return strtolower(trim($s));
}

/** 성공하면 null, 실패하면 오류 메시지 */
function auth_login(string $username, string $password): ?string
{
    $username = normalize_username($username);
    $ipKey = 'lf:ip:' . client_ip();
    $uKey = 'lf:u:' . sha1($username);
    if (rate_count($ipKey, 900) >= 10 || rate_count($uKey, 900) >= 5) {
        return '로그인 시도가 너무 많습니다. 15분 뒤에 다시 시도하세요.';
    }
    $row = q1('SELECT * FROM {users} WHERE username = ?', [$username]);
    $ok = password_verify($password, $row['password_hash'] ?? DUMMY_HASH);
    if (!$row || !$ok) {
        rate_record($ipKey);
        rate_record($uKey);
        return '아이디 또는 비밀번호가 올바르지 않습니다.';
    }
    if ((int)$row['is_banned'] === REG_PENDING) return '가입 승인을 기다리는 중입니다. 관리자가 승인하면 로그인할 수 있어요.';
    if ((int)$row['is_banned']) return '이용이 제한된 계정입니다.';
    if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE {users} SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $row['id']]);
    }
    session_boot(true);
    session_regenerate_id(true); // 세션 고정 공격 방지
    $_SESSION['uid'] = (int)$row['id'];
    $_SESSION['pw_ver'] = (int)$row['pw_ver'];
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    q('UPDATE {users} SET last_login_at = ? WHERE id = ?', [time(), $row['id']]);
    current_user(true);
    return null;
}

function auth_logout(): void
{
    if (!session_boot(false)) return;
    $_SESSION = [];
    $p = session_get_cookie_params();
    setcookie(SESSION_NAME, '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
    session_destroy();
}

/** 가입 입력 검사. 문제 있으면 메시지 */
function validate_account(string $username, string $nickname, string $password): ?string
{
    if (!preg_match('/^[a-z0-9_]{3,20}$/', $username)) return '아이디는 영문 소문자·숫자·_ 3~20자입니다.';
    $nl = mb_strlen($nickname);
    if ($nl < 1 || $nl > 20) return '닉네임은 1~20자입니다.';
    if (preg_match('/[\x00-\x1F\x7F<>]/u', $nickname)) return '닉네임에 쓸 수 없는 문자가 있습니다.';
    if (strlen($password) < 8 || strlen($password) > 200) return '비밀번호는 8자 이상입니다.';
    return null;
}

function create_user(string $username, string $nickname, string $password, int $level): int
{
    q('INSERT INTO {users} (username, nickname, password_hash, level, created_at) VALUES (?, ?, ?, ?, ?)',
        [$username, $nickname, password_hash($password, PASSWORD_DEFAULT), $level, time()]);
    return (int)db()->lastInsertId();
}

function auth_register(string $username, string $nickname, string $password, string $password2): ?string
{
    if (registration_mode() === 'closed') return '현재 회원가입을 받지 않습니다.';
    $username = normalize_username($username);
    $nickname = trim($nickname);
    if ($e = validate_account($username, $nickname, $password)) return $e;
    if (!hash_equals($password, $password2)) return '비밀번호 확인이 일치하지 않습니다.';
    if (q1('SELECT id FROM {users} WHERE username = ?', [$username])) return '이미 사용 중인 아이디입니다.';
    if (q1('SELECT id FROM {users} WHERE nickname = ?', [$nickname])) return '이미 사용 중인 닉네임입니다.';
    if (!rate_allow('reg:ip:' . client_ip(), 3, 3600)) return '가입 시도가 너무 많습니다. 잠시 후 다시 시도하세요.';
    $level = clamp((int)setting('default_level', '1'), 1, 9);
    $id = create_user($username, $nickname, $password, $level);
    if (registration_mode() === 'approve') q('UPDATE {users} SET is_banned = ? WHERE id = ?', [REG_PENDING, $id]);
    return null;
}
