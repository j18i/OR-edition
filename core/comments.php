<?php
defined('APP') || exit;

/**
 * 덧글 · 답글.
 * - 누가 쓰나: 게시판 설정의 '댓글' 등급 (Guest 를 허용하면 손님은 이름 + 비밀번호)
 * - 답글은 끝없이 달 수 있음. 화면에서는 COMMENT_INDENT 단계까지만 들여 쓰고, 그보다 깊으면 '@이름' 으로 표시
 * - 지우기: 쓴 회원 · 관리자 · (손님 덧글은) 비밀번호를 아는 사람. 답글이 달린 덧글은 자리만 남김
 * - 스팸: 사람에게 안 보이는 함정 칸(homepage)을 채우면 받은 척만 함. 링크가 있는 손님 덧글은 승인 대기 (관리자만 보고 승인)
 */

const COMMENT_INDENT = 5;
const COMMENT_MAX = 2000;   // 글자
const COMMENT_PER_POST = 1000;

/** 경로 조각: id 를 8자리로 (문자열 정렬 = 트리 순서) */
function comment_seg(int $id): string
{
    return str_pad((string)$id, 8, '0', STR_PAD_LEFT);
}

function can_delete_comment(array $c): bool
{
    $u = current_user();
    if ($u && ($u['level'] >= LV_ADMIN || ($c['user_id'] && (int)$c['user_id'] === (int)$u['id']))) return true;
    return false;
}

/** 덧글 한 줄 → HTML: 글자는 모두 이스케이프하고 이모티콘 [emo:id] 그림 · https 주소 링크만 */
function comment_line_html(string $l): string
{
    $s = h($l);
    $s = preg_replace('~(?<![="\w])(https://[^\s<]{3,300})~u', '<a href="$1" rel="nofollow ugc noopener" target="_blank">$1</a>', $s);
    if (str_contains($s, '[emo:')) $s = preg_replace_callback('~\[emo:([a-f0-9]{12})\]~', function ($m) {
        $e = emo_map()[$m[1]] ?? null;
        return $e ? '<img class="b-emo b-emo-' . $e['size'] . '" src="' . h($e['src']) . '" alt="" loading="lazy">' : '';
    }, $s);
    return $s;
}

/** 글 화면에 넘길 덧글 목록과 입력 칸 정보 */
function comments_ctx(array $post, array $board, string $back = ''): array
{
    $admin = can(LV_ADMIN);
    $rows = qall('SELECT c.*, u.avatar FROM {comments} c LEFT JOIN {users} u ON u.id = c.user_id WHERE c.post_id = ?' . ($admin ? '' : ' AND c.pending = 0') . ' ORDER BY c.path LIMIT ' . COMMENT_PER_POST, [$post['id']]);
    $names = [];
    foreach ($rows as $r) $names[(int)$r['id']] = $r['author_name'];
    $list = [];
    foreach ($rows as $r) {
        $d = (int)$r['depth'];
        $del = (bool)$r['deleted'];
        $list[] = [
            'id' => (int)$r['id'],
            'author' => $del ? '' : $r['author_name'],
            'initial' => $del ? '·' : mb_strtoupper(mb_substr((string)$r['author_name'], 0, 1)),
            'avatar' => $del ? '' : avatar_url($r['avatar'] ?? null),
            'is_guest' => !$r['user_id'],
            'date' => fmt_time($r['created_at']),
            'lines' => $del ? [] : array_map(fn($l) => ['l' => $l, 'h' => new Html(comment_line_html($l))], explode("\n", (string)$r['body'])),
            'deleted' => $del,
            'indent' => min($d, COMMENT_INDENT),
            'deep' => $d > COMMENT_INDENT,
            'to' => $d > COMMENT_INDENT && isset($names[(int)$r['parent_id']]) ? $names[(int)$r['parent_id']] : '',
            'parent' => (int)$r['parent_id'],
            'can_del' => !$del && can_delete_comment($r),
            'need_pw' => !$del && !$r['user_id'] && !can_delete_comment($r),
            'pending' => !empty($r['pending']), 'can_ok' => $admin && !empty($r['pending']),
            'raw' => $del ? '' : (string)$r['body'],   // 고치기 칸에 넣을 원래 글
        ];
    }
    $level = (int)($board['comment_level'] ?? 1);
    $u = current_user();
    return [
        'list' => $list,
        'count' => count(array_filter($rows, fn($r) => !$r['deleted'] && empty($r['pending']))),
        'can_write' => can($level),
        'need_name' => !$u,
        'login_url' => url('login', ['next' => '?r=post&id=' . $post['id']]),
        'action' => url('comment', ['id' => $post['id']]),
        'pid' => (int)$post['id'],
        'anchor' => $back === '' ? 'comments' : 'cmt-' . (int)$post['id'],
        'back' => $back,
        'csrf' => csrf_token(),
        'max' => COMMENT_MAX,
    ];
}

/**
 * 덧글 쓰기(do=add) · 지우기(do=del). 화면(page_comment)과 홈 앱 API 가 같이 씀.
 * 돌려줌: ['ok' => bool, 'msg' => 알림, 'id' => 새 덧글 / 관련 덧글, 'denied' => 권한 없음]
 */
function comment_do(array $p, array $in): array
{
    $board = q1('SELECT comment_level FROM {boards} WHERE id = ?', [$p['board_id']]);
    $do = (string)($in['do'] ?? 'add');
    if ($do === 'approve') {
        if (!can(LV_ADMIN)) return ['ok' => false, 'msg' => '승인할 권한이 없습니다.', 'id' => null, 'denied' => true];
        q('UPDATE {comments} SET pending = 0 WHERE id = ? AND post_id = ?', [(int)($in['cid'] ?? 0), $p['id']]);
        return ['ok' => true, 'msg' => '덧글을 승인했습니다.', 'id' => (int)($in['cid'] ?? 0)];
    }
    if ($do === 'edit') {
        // 고치기: 쓴 회원 · 관리자, 손님 덧글은 비밀번호
        $c = q1('SELECT * FROM {comments} WHERE id = ? AND post_id = ?', [(int)($in['cid'] ?? 0), $p['id']]);
        if (!$c || $c['deleted']) return ['ok' => false, 'msg' => '지워진 덧글입니다.', 'id' => null];
        $ok = can_delete_comment($c);
        if (!$ok && !$c['user_id'] && $c['pw_hash']) {
            if (!rate_allow('cpw:' . client_ip(), 10, 600)) return ['ok' => false, 'msg' => '비밀번호를 너무 많이 틀렸습니다. 잠시 후 다시 시도해 주십시오.', 'id' => (int)$c['id']];
            $ok = password_verify((string)($in['pw'] ?? ''), $c['pw_hash']);
            if (!$ok) return ['ok' => false, 'msg' => '비밀번호가 맞지 않습니다.', 'id' => (int)$c['id']];
        }
        if (!$ok) return ['ok' => false, 'msg' => '고칠 권한이 없습니다.', 'id' => null, 'denied' => true];
        $body = trim(str_replace("\r\n", "\n", (string)($in['body'] ?? '')));
        if (!mb_check_encoding($body, 'UTF-8')) return ['ok' => false, 'msg' => '글자를 읽지 못했습니다. (UTF-8 이 아님)', 'id' => (int)$c['id']];
        if ($body === '') return ['ok' => false, 'msg' => '덧글 내용을 입력해 주십시오.', 'id' => (int)$c['id']];
        if (mb_strlen($body) > COMMENT_MAX) return ['ok' => false, 'msg' => '덧글은 ' . COMMENT_MAX . '자까지입니다.', 'id' => (int)$c['id']];
        // 손님 덧글에 링크를 새로 넣으면 다시 승인 대기
        $pending = !$c['user_id'] && !can(LV_ADMIN) && preg_match('~(https?://|www\.|\b[a-z0-9-]+\.(com|net|org|kr|io|xyz|top|info|shop|site)\b)~i', $body) ? 1 : (int)$c['pending'];
        q('UPDATE {comments} SET body = ?, pending = ? WHERE id = ?', [$body, $pending, $c['id']]);
        return ['ok' => true, 'msg' => $pending && !$c['pending'] ? '링크가 있는 손님 덧글은 관리자가 확인한 뒤 보입니다.' : '덧글을 고쳤습니다.', 'id' => (int)$c['id']];
    }
    if ($do === 'del') {
        $c = q1('SELECT * FROM {comments} WHERE id = ? AND post_id = ?', [(int)($in['cid'] ?? 0), $p['id']]);
        if (!$c || $c['deleted']) return ['ok' => false, 'msg' => '이미 지워진 덧글입니다.', 'id' => null];
        $ok = can_delete_comment($c);
        if (!$ok && !$c['user_id'] && $c['pw_hash']) {
            if (!rate_allow('cpw:' . client_ip(), 10, 600)) return ['ok' => false, 'msg' => '비밀번호를 너무 많이 틀렸습니다. 잠시 후 다시 시도해 주십시오.', 'id' => (int)$c['id']];
            $ok = password_verify((string)($in['pw'] ?? ''), $c['pw_hash']);
            if (!$ok) return ['ok' => false, 'msg' => '비밀번호가 맞지 않습니다.', 'id' => (int)$c['id']];
        }
        if (!$ok) return ['ok' => false, 'msg' => '지울 권한이 없습니다.', 'id' => null, 'denied' => true];
        db_tx(function () use ($c) {
            $kids = (int)qval('SELECT COUNT(*) FROM {comments} WHERE parent_id = ?', [$c['id']]);
            if ($kids) q("UPDATE {comments} SET deleted = 1, body = '', pw_hash = NULL WHERE id = ?", [$c['id']]);
            else {
                q('DELETE FROM {comments} WHERE id = ?', [$c['id']]);
                // 자리만 남아 있던 부모도 이제 답글이 없으면 지움
                $pid = (int)$c['parent_id'];
                while ($pid) {
                    $pr = q1('SELECT id, parent_id, deleted FROM {comments} WHERE id = ?', [$pid]);
                    if (!$pr || !$pr['deleted'] || qval('SELECT COUNT(*) FROM {comments} WHERE parent_id = ?', [$pid])) break;
                    q('DELETE FROM {comments} WHERE id = ?', [$pid]);
                    $pid = (int)$pr['parent_id'];
                }
            }
        });
        return ['ok' => true, 'msg' => '덧글을 지웠습니다.', 'id' => null];
    }

    if (!can((int)($board['comment_level'] ?? 1))) return ['ok' => false, 'msg' => '덧글을 쓸 수 없는 등급입니다.', 'id' => null, 'denied' => true];
    if ($bm = ip_block_msg()) return ['ok' => false, 'msg' => $bm, 'id' => null];   // 차단된 IP
    $u = current_user();
    // 함정 칸: 사람은 보지 못하는 칸을 채웠으면 프로그램 → 받은 척만 함
    if (!$u && trim((string)($in['homepage'] ?? '')) !== '') return ['ok' => true, 'msg' => '', 'id' => null];
    $body = trim(str_replace("\r\n", "\n", (string)($in['body'] ?? '')));
    $name = $u ? (string)$u['nickname'] : trim((string)($in['author_name'] ?? ''));
    $pw = (string)($in['pw'] ?? '');
    $err = '';
    if (!mb_check_encoding($body . $name, 'UTF-8')) $err = '글자를 읽지 못했습니다. (UTF-8 이 아님)';
    elseif ($body === '') $err = '덧글 내용을 입력해 주십시오.';
    elseif (mb_strlen($body) > COMMENT_MAX) $err = '덧글은 ' . COMMENT_MAX . '자까지입니다.';
    elseif (!$u) {
        $nl = mb_strlen($name);
        if ($nl < 1 || $nl > 20) $err = '이름은 1~20자입니다.';
        elseif (q1('SELECT id FROM {users} WHERE nickname = ?', [$name])) $err = '회원 닉네임과 같은 이름은 쓸 수 없습니다.';
        elseif (strlen($pw) < 4 || strlen($pw) > 100) $err = '비밀번호는 4자 이상입니다. (덧글을 지울 때 씀)';
    }
    if (!$err && (int)qval('SELECT COUNT(*) FROM {comments} WHERE post_id = ?', [$p['id']]) >= COMMENT_PER_POST) $err = '이 글에는 덧글을 더 달 수 없습니다.';
    if (!$err && !can(LV_ADMIN) && !rate_allow('comment:' . rate_actor(), 6, 60)) $err = '덧글을 너무 빠르게 쓰고 있습니다. 잠시 후 다시 시도해 주십시오.';
    $parent = null;
    $pid = max(0, (int)($in['parent'] ?? 0));
    if (!$err && $pid) {
        $parent = q1('SELECT id, depth, path FROM {comments} WHERE id = ? AND post_id = ?', [$pid, $p['id']]);
        if (!$parent) $err = '답글을 달 덧글이 없습니다.';
    }
    if ($err) return ['ok' => false, 'msg' => $err, 'id' => $pid ?: null];

    // 링크가 있는 손님 덧글은 관리자가 승인한 뒤 보임
    $pending = !$u && preg_match('~(https?://|www\.|\b[a-z0-9-]+\.(com|net|org|kr|io|xyz|top|info|shop|site)\b)~i', $body) ? 1 : 0;
    $id = db_tx(function () use ($p, $u, $name, $pw, $body, $parent, $pending) {
        q('INSERT INTO {comments} (post_id, parent_id, depth, path, user_id, author_name, pw_hash, body, ip, created_at, pending) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [
            $p['id'], $parent['id'] ?? null, $parent ? (int)$parent['depth'] + 1 : 0, '', $u['id'] ?? null, $name,
            $u ? null : password_hash($pw, PASSWORD_DEFAULT), $body, client_ip(), time(), $pending,
        ]);
        $id = (int)db()->lastInsertId();
        $path = ($parent ? $parent['path'] . '.' : '') . comment_seg($id);
        q('UPDATE {comments} SET path = ? WHERE id = ?', [$path, $id]);
        return $id;
    });
    if ($pending) return ['ok' => true, 'msg' => '링크가 있는 손님 덧글은 관리자가 확인한 뒤 보입니다.', 'id' => null];
    return ['ok' => true, 'msg' => '', 'id' => $id];
}

/** ./?r=comment&id=글 — 화면에서 보낸 덧글 (끝나면 글로 돌아감) */
function page_comment(): void
{
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    $p = post_by_id(int_get('id'));
    if (!can((int)$p['read_level'])) deny();
    $back = url('post', ['id' => $p['id']]);
    $ret = (string)($_POST['back'] ?? '');
    if (preg_match('~^\./\?r=board&b=[a-z0-9_-]{1,30}(&p=\d{1,5})?#tl-\d{1,10}$~', $ret)) $back = $ret; // 로드비 목록에서 단 덧글
    $in = ['do' => input('do', 'add'), 'cid' => post_int('cid', 0, PHP_INT_MAX), 'pw' => (string)($_POST['pw'] ?? ''),
        'body' => input_raw('body'), 'author_name' => input('author_name'), 'parent' => post_int('parent', 0, PHP_INT_MAX), 'homepage' => (string)($_POST['homepage'] ?? '')];
    $r = comment_do($p, $in);
    if (!empty($r['denied'])) deny();
    if ($r['msg'] !== '') flash_set($r['msg']);
    $hash = strpos($back, '#') !== false ? '' : ($r['id'] ? '#c' . $r['id'] : '#comments');
    redirect($back . $hash);
}

/** 글을 지울 때 덧글도 */
function comments_delete_post(int $postId): void
{
    q('DELETE FROM {comments} WHERE post_id = ?', [$postId]);
}
