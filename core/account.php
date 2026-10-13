<?php
defined('APP') || exit;

/**
 * 회원정보 수정 (./?r=me) — 프로필 사진 · 닉네임 · 비밀번호.
 * 프로필 사진은 assets/uploads/avatar/<무작위>.<확장자>, 이름만 users.avatar 에 저장.
 */

const AVATAR_KB = 1024;
const AVATAR_PX = 1024;

/** 저장된 이름 → 주소 (없거나 이상하면 '') */
function avatar_url(?string $name): string
{
    if ($name && preg_match('~^https://[^\s"\'<>()\\\\]{1,490}$~', $name)) return $name;   // 바깥 주소
    return $name && preg_match('/^[a-f0-9]{12}\.(png|jpe?g|gif|webp)$/', $name) ? 'assets/uploads/avatar/' . $name : '';
}

function avatar_delete(?string $name): void
{
    if ($name && preg_match('/^[a-f0-9]{12}\.(png|jpe?g|gif|webp)$/', $name)) @unlink(ROOT . '/assets/uploads/avatar/' . $name);   // 올린 파일만
}

/** 회원정보 고치기 한 가지 (do = avatar · avatar_del · nick · pw · leave) → 알림 문구. 틀리면 FormError (페이지·홈 앱 API 공용) */
function me_do(array $u, string $do): string
{
    if ($do === 'avatar') {
        if (!rate_allow('avatar:' . $u['id'], 10, 600)) throw new FormError('잠시 후 다시 시도해 주십시오.');
        $name = admin_upload_image('avatar', 'avatar', AVATAR_KB, AVATAR_PX, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        q('UPDATE {users} SET avatar = ? WHERE id = ?', [$name, $u['id']]);
        avatar_delete($u['avatar'] ?? null);
        return '프로필 사진을 바꿨습니다.';
    }
    if ($do === 'avatar_url') {
        $url = trim((string)($_POST['url'] ?? ''));
        if (!preg_match('~^https://[^\s"\'<>()\\\\]{1,490}$~', $url)) throw new FormError('https:// 로 시작하는 그림 주소를 입력해 주십시오.');
        q('UPDATE {users} SET avatar = ? WHERE id = ?', [$url, $u['id']]);
        avatar_delete($u['avatar'] ?? null);
        return '프로필 사진을 바꿨습니다.';
    }
    if ($do === 'avatar_del') {
        q('UPDATE {users} SET avatar = NULL WHERE id = ?', [$u['id']]);
        avatar_delete($u['avatar'] ?? null);
        return '프로필 사진을 지웠습니다.';
    }
    if ($do === 'email') {
        $e = email_norm(input('email'));
        if ($e === (string)($u['email'] ?? '')) throw new FormError('지금과 같은 이메일입니다.');
        if ($err = email_error($e, (int)$u['id'])) throw new FormError($err);
        q('UPDATE {users} SET email = ? WHERE id = ?', [$e, $u['id']]);
        return '이메일을 바꿨습니다.';
    }
    if ($do === 'nick') {
        $nick = trim(input('nickname'));
        if ($nick === $u['nickname']) throw new FormError('지금과 같은 닉네임입니다.');
        if ($e = validate_account('valid_id', $nick, '12345678')) throw new FormError($e);
        if (q1('SELECT id FROM {users} WHERE nickname = ? AND id <> ?', [$nick, $u['id']])) throw new FormError('이미 사용 중인 닉네임입니다.');
        if (q1('SELECT id FROM {posts} WHERE user_id IS NULL AND author_name = ? LIMIT 1', [$nick])) throw new FormError('손님 글에 쓰인 이름이라 쓸 수 없습니다.');
        if (!rate_allow('nick:' . $u['id'], 5, 3600)) throw new FormError('닉네임은 한 시간에 다섯 번까지 바꿀 수 있습니다.');
        db_tx(function () use ($u, $nick) {
            q('UPDATE {users} SET nickname = ? WHERE id = ?', [$nick, $u['id']]);
            // 지금까지 쓴 글·덧글의 글쓴이 이름도 같이
            q('UPDATE {posts} SET author_name = ? WHERE user_id = ?', [$nick, $u['id']]);
            q('UPDATE {comments} SET author_name = ? WHERE user_id = ?', [$nick, $u['id']]);
        });
        return '닉네임을 바꿨습니다.';
    }
    if ($do === 'pw') {
        $row = q1('SELECT password_hash, pw_ver FROM {users} WHERE id = ?', [$u['id']]);
        if (!rate_allow('pwchk:' . $u['id'], 6, 900)) throw new FormError('너무 많이 시도했습니다. 15분 뒤에 다시 시도해 주십시오.');
        if (!password_verify((string)($_POST['current'] ?? ''), $row['password_hash'])) throw new FormError('지금 비밀번호가 맞지 않습니다.');
        $new = (string)($_POST['password'] ?? '');
        if (strlen($new) < 8 || strlen($new) > 200) throw new FormError('새 비밀번호는 8자 이상입니다.');
        if (!hash_equals($new, (string)($_POST['password2'] ?? ''))) throw new FormError('새 비밀번호 확인이 일치하지 않습니다.');
        $ver = (int)$row['pw_ver'] + 1;
        $hash = password_hash($new, PASSWORD_DEFAULT);
        q('UPDATE {users} SET password_hash = ?, pw_ver = ? WHERE id = ?', [$hash, $ver, $u['id']]);
        // 다른 기기의 로그인 (유지 쿠키 포함)은 끊기고, 지금 화면은 그대로 — 이 기기의 유지 쿠키는 새로
        $_SESSION['pw_ver'] = $ver;
        remember_set(['id' => $u['id'], 'pw_ver' => $ver, 'password_hash' => $hash], (int)($_SESSION['rem_exp'] ?? 0));
        session_regenerate_id(true);
        return '비밀번호를 바꿨습니다. 다른 기기에서는 다시 로그인해야 합니다.';
    }
    if ($do === 'leave') {
        // 탈퇴: 비밀번호 확인 → 계정 · 프로필 사진을 지우고 쓴 글 · 덧글은 이름만 남김 (관리자가 지울 때와 같음). 하나뿐인 최고 관리자는 못 함
        if (!rate_allow('pwchk:' . $u['id'], 6, 900)) throw new FormError('너무 많이 시도했습니다. 15분 뒤에 다시 시도해 주십시오.');
        $row = q1('SELECT password_hash FROM {users} WHERE id = ?', [$u['id']]);
        if (!password_verify((string)($_POST['current'] ?? ''), (string)$row['password_hash'])) throw new FormError('비밀번호가 맞지 않습니다.');
        if ((int)$u['level'] >= LV_ADMIN && admin_count() <= 1) throw new FormError('하나뿐인 최고 관리자는 탈퇴할 수 없습니다. 다른 회원을 최고 관리자로 올린 뒤 탈퇴해 주십시오.');
        db_tx(function () use ($u) {
            q('UPDATE {posts} SET user_id = NULL WHERE user_id = ?', [$u['id']]);
            q('UPDATE {comments} SET user_id = NULL WHERE user_id = ?', [$u['id']]);
            q('DELETE FROM {users} WHERE id = ?', [$u['id']]);
        });
        avatar_delete($u['avatar'] ?? null);
        auth_logout();
        return '탈퇴했습니다. 그동안 고마웠습니다.';
    }
    throw new FormError('잘못된 요청입니다.');
}

/** 회원정보 화면 데이터 */
function me_ctx(array $u): array
{
    return [
        'nickname' => (string)$u['nickname'], 'username' => $u['username'], 'level_name' => level_name((int)$u['level']),
        'avatar' => avatar_url($u['avatar'] ?? null), 'avatar_name' => avatar_url($u['avatar'] ?? null) !== '' ? (string)$u['avatar'] : '', 'email' => (string)($u['email'] ?? ''), 'initial' => mb_strtoupper(mb_substr((string)$u['nickname'], 0, 1)),
        'posts' => (int)qval('SELECT COUNT(*) FROM {posts} WHERE user_id = ?', [$u['id']]),
        'comments' => (int)qval('SELECT COUNT(*) FROM {comments} WHERE user_id = ? AND deleted = 0', [$u['id']]),
    ];
}

function page_me(): void
{
    $u = current_user();
    if (!$u) deny();
    $error = '';
    $nick = (string)$u['nickname'];
    if (is_post()) {
        csrf_check();
        try {
            $msg = me_do($u, input('do'));
            if (input('do') === 'leave') redirect('./');   // 탈퇴하면 로그아웃된 채로 홈
            flash_set($msg);
            redirect(url('me'));
        } catch (FormError $e) {
            $error = $e->getMessage();
            if (input('do') === 'nick') $nick = trim(input('nickname'));
        }
    }
    $u = current_user(true);
    render_page('me', [
        'error' => $error,
        'me' => ['nickname' => $nick] + me_ctx($u),
        'action' => url('me'),
        'csrf' => csrf_token(),
        'avatar_kb' => AVATAR_KB,
    ], '회원정보 수정');
}
