<?php
defined('APP') || exit;

/* ---------- 메신저 (1:1 · 단체방 · 사이트 공개 채팅방) ----------
   기록: 외부 서버(Supabase) DB 의 or_rooms · or_room_members · or_messages (관리 화면에 준비 SQL)
   보안: 브라우저는 Supabase DB 를 직접 만지지 않음 — 보내기 · 불러오기는 이 서버(PHP)가 회원을 확인한 뒤 관리 키(service_role · secret)로
   실시간: 새 메시지가 오면 PHP 가 Supabase Realtime 공개 채널로 '새 메시지 있음'(방 번호만)을 쏘고, 브라우저는 받으면 이 서버에 새 메시지를 물어봄
           채널 이름은 회원마다 서버 비밀값으로 만든 추측할 수 없는 값 (내용은 실리지 않음)
   켜짐: 관리 > 사이트 설정 > 외부 서버(라이브 기능)가 연결 + '메신저 쓰기' — 아니면 화면에 아예 나오지 않음
   한 Supabase 프로젝트를 여러 사이트가 같이 써도 섞이지 않게 모든 줄에 site(이 사이트의 고유 값) */

const MSG_PAGE = 30;          // 한 번에 불러오는 메시지 수 (공개방은 최근 이만큼만 · 개인방은 더보기로 이만큼씩)
const MSG_MAX = 1000;         // 메시지 최대 글자
const MSG_LINES = 40;         // 메시지 최대 줄 수
const MSG_SAME = 4;           // 같은 내용은 연달아 이만큼까지 (5번째부터 막음)
const MSG_GROUP_MAX = 30;     // 단체방 최대 인원

/** 메신저를 쓸 수 있는지 (외부 서버 연결 + 메신저 켬 + 관리 키 · 공개 키) */
function msg_enabled(): bool
{
    return setting('live_on', '0') === '1' && setting('msg_on', '0') === '1' && setting('live_url', '') !== ''
        && setting('live_key', '') !== '' && setting('live_anon', '') !== '';
}

/** 이 사이트의 고유 값 (Supabase 를 여러 사이트가 같이 쓸 때 구분) */
function msg_site(): string
{
    $s = (string)setting('msg_site', '');
    if (!preg_match('/^[a-f0-9]{16}$/', $s)) { $s = bin2hex(random_bytes(8)); setting_set('msg_site', $s); }
    return $s;
}

/** 실시간 채널 이름: 회원마다 · 공개방 (서버 비밀값으로 만들어 남이 추측하지 못함) */
function msg_topic(string $who): string
{
    return 'or-' . substr(hash_hmac('sha256', msg_site() . '|' . $who, auth_secret()), 0, 32);
}

/** Supabase 요청 하나의 curl 설정 (관리 키). 새 키(sb_secret_…)는 apikey 머리만, 예전 키(JWT)는 Authorization 도 */
function sb_opts(string $method, string $path, array $query, $body, string $prefer): array
{
    $key = (string)setting('live_key', '');
    $h = ['apikey: ' . $key, 'Accept: application/json', 'Content-Type: application/json'];
    if (strncmp($key, 'eyJ', 3) === 0) $h[] = 'Authorization: Bearer ' . $key;
    if ($prefer !== '') $h[] = 'Prefer: ' . $prefer;
    $o = [CURLOPT_URL => rtrim((string)setting('live_url', ''), '/') . '/' . ltrim($path, '/') . ($query ? '?' . http_build_query($query) : ''),
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $h,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS | CURLPROTO_HTTP, CURLOPT_TCP_KEEPALIVE => 1, CURLOPT_ENCODING => ''];
    if ($body !== null) $o[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE);
    return $o;
}

/** 응답 → 배열 (오류면 FormError) */
function sb_parse($r, int $code): array
{
    if ($r === false || $code === 0) throw new FormError('외부 서버에 닿지 못했습니다. 잠시 뒤 다시 시도해 주십시오.');
    $j = $r === '' ? [] : json_decode((string)$r, true);
    if ($code >= 400) {
        if (($code === 404 || $code === 400) && is_array($j) && str_contains((string)($j['message'] ?? ''), 'or_')) throw new FormError('외부 서버에 메신저 표가 없습니다. 관리 화면의 준비 SQL 을 Supabase 에 실행해 주십시오.');
        if ($code === 401 || $code === 403) throw new FormError('외부 서버의 관리 키가 맞지 않습니다.');
        throw new FormError('외부 서버가 요청을 받지 않았습니다. (HTTP ' . $code . ')');
    }
    return is_array($j) ? $j : [];
}

/** Supabase 요청 하나. 한 번 맺은 연결(TLS)을 이 요청 안에서 계속 씀 → 두 번째부터 빠름 */
function sb_req(string $method, string $path, array $query = [], $body = null, string $prefer = ''): array
{
    static $c = null;
    if (!function_exists('curl_init')) throw new FormError('이 서버에는 cURL 이 없어 외부 서버에 연결할 수 없습니다.');
    if ($c === null) $c = curl_init(); else curl_reset($c);
    curl_setopt_array($c, sb_opts($method, $path, $query, $body, $prefer));
    $r = curl_exec($c);
    return sb_parse($r, (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE));
}

/** 서로 기다릴 필요가 없는 요청 여러 개를 동시에. 각 [method, path, query, body, prefer]. soft 면 실패한 것은 빈 배열 */
function sb_multi(array $reqs, bool $soft = false): array
{
    if (!function_exists('curl_multi_init')) return array_map(fn($q) => sb_req(...$q), $reqs);
    $m = curl_multi_init();
    $hs = [];
    foreach ($reqs as $i => $q) {
        $hs[$i] = curl_init();
        curl_setopt_array($hs[$i], sb_opts($q[0], $q[1], $q[2] ?? [], $q[3] ?? null, $q[4] ?? ''));
        curl_multi_add_handle($m, $hs[$i]);
    }
    do { $st = curl_multi_exec($m, $run); if ($run) curl_multi_select($m, 1.0); } while ($run && $st === CURLM_OK);
    $out = [];
    foreach ($hs as $i => $h) {
        $r = curl_multi_getcontent($h);
        $code = (int)curl_getinfo($h, CURLINFO_RESPONSE_CODE);
        curl_multi_remove_handle($m, $h);
        if ($soft) { try { $out[$i] = sb_parse($r, $code); } catch (FormError $e) { $out[$i] = []; } }
        else $out[$i] = sb_parse($r, $code);
    }
    curl_multi_close($m);
    return $out;
}

/** 실시간 신호 요청 (내용 없이 방 번호만) — sb_multi 에 같이 실어 보냄. 실패해도 메시지는 저장됐으므로 조용히 넘어감 */
function msg_signal_req(array $topics, int $room): ?array
{
    $msgs = [];
    foreach (array_unique($topics) as $t) $msgs[] = ['topic' => $t, 'event' => 'msg', 'payload' => ['room' => $room]];
    return $msgs ? ['POST', 'realtime/v1/api/broadcast', [], ['messages' => $msgs]] : null;
}

/** 지금 회원 (메신저는 회원만) */
function msg_me(): array
{
    if (!msg_enabled()) throw new FormError('메신저가 꺼져 있습니다.');
    $u = current_user();
    if (!$u) throw new FormError('로그인한 회원만 메신저를 쓸 수 있습니다.');
    return $u;
}

/** 회원 정보 묶음 (닉네임 · 사진) — 화면에는 늘 지금의 이름 · 사진으로 */
function msg_people(array $ids): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) return [];
    $out = [];
    foreach (qall('SELECT id, nickname, avatar FROM {users} WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids) as $r)
        $out[(int)$r['id']] = ['id' => (int)$r['id'], 'nick' => (string)$r['nickname'], 'avatar' => avatar_url($r['avatar'] ?? null) ?: null];
    return $out;
}

/** 방 하나 + 내 읽음 + 들어 있는 사람(최대 MSG_GROUP_MAX+1)을 한 번에. 내가 없으면 공개방만 (join 이면 들어감) */
function msg_room(int $id, int $uid, bool $join = false): array
{
    $site = msg_site();
    $r = sb_req('GET', 'rest/v1/or_rooms', ['id' => 'eq.' . $id, 'site' => 'eq.' . $site,
        'select' => '*,me:or_room_members(read_id),all:or_room_members(user_id)', 'me.user_id' => 'eq.' . $uid, 'all.limit' => MSG_GROUP_MAX + 1]);
    if (!$r) throw new FormError('대화방을 찾을 수 없습니다.');
    $room = $r[0];
    if (empty($room['me'])) {
        if ($room['kind'] !== 'public') throw new FormError('이 대화방에 들어갈 수 없습니다.');
        if ($join) sb_req('POST', 'rest/v1/or_room_members', [], [['room_id' => $id, 'user_id' => $uid, 'site' => $site, 'read_id' => 0]], 'resolution=ignore-duplicates');
    }
    $room['read_id'] = (int)($room['me'][0]['read_id'] ?? 0);
    $room['members'] = array_map(fn($m) => (int)$m['user_id'], $room['all'] ?? []);
    return $room;
}

/** 사이트 공개 채팅방 번호 (없으면 만듦 · 한 번 찾으면 설정에 기억 — 외부 서버 주소가 바뀌면 다시 찾음) */
function msg_public_id(): int
{
    $site = msg_site();
    $tag = $site . '@' . substr(md5((string)setting('live_url', '')), 0, 8);
    [$s, $id] = array_pad(explode(':', (string)setting('msg_pub', '')), 2, '0');
    if ($s === $tag && (int)$id > 0) return (int)$id;
    $r = sb_req('GET', 'rest/v1/or_rooms', ['site' => 'eq.' . $site, 'kind' => 'eq.public', 'select' => 'id', 'limit' => 1]);
    if (!$r) {
        $r = sb_req('POST', 'rest/v1/or_rooms', ['on_conflict' => 'site,dm_key'], [['site' => $site, 'kind' => 'public', 'name' => '공개 채팅방', 'dm_key' => 'public']], 'return=representation,resolution=ignore-duplicates');
        if (!$r) $r = sb_req('GET', 'rest/v1/or_rooms', ['site' => 'eq.' . $site, 'kind' => 'eq.public', 'select' => 'id', 'limit' => 1]);
    }
    $id = (int)$r[0]['id'];
    setting_set('msg_pub', $tag . ':' . $id);
    return $id;
}

/** 처음 데이터: 실시간 연결 정보 + 대화방 목록 */
function msg_boot(): array
{
    $u = msg_me();
    return ['url' => (string)setting('live_url', ''), 'anon' => (string)setting('live_anon', ''), 'me' => (int)$u['id'],
        'topic' => msg_topic('u' . $u['id']), 'pub' => msg_topic('public'), 'rooms' => msg_rooms_list()];
}

/** 내 대화방 목록 (최근 순): 내 방들(+1:1 상대)과 공개방을 동시에 받음 */
function msg_rooms_list(): array
{
    $u = msg_me();
    $uid = (int)$u['id'];
    $pub = msg_public_id();
    [$mem, $pr] = sb_multi([
        ['GET', 'rest/v1/or_room_members', ['site' => 'eq.' . msg_site(), 'user_id' => 'eq.' . $uid,
            'select' => 'read_id,room:or_rooms(*,others:or_room_members(user_id))', 'room.others.user_id' => 'neq.' . $uid, 'room.others.limit' => 1]],
        ['GET', 'rest/v1/or_rooms', ['id' => 'eq.' . $pub, 'select' => '*']],
    ]);
    $rooms = [];
    foreach ($mem as $m) if (!empty($m['room'])) $rooms[(int)$m['room']['id']] = $m['room'] + ['read_id' => (int)$m['read_id']];
    if ($pr && !isset($rooms[$pub])) $rooms[$pub] = $pr[0] + ['read_id' => 0, 'others' => []];
    $others = [];
    foreach ($rooms as $id => $r) if ($r['kind'] === 'dm' && !empty($r['others'])) $others[$id] = (int)$r['others'][0]['user_id'];
    $ppl = msg_people(array_values($others));
    usort($rooms, fn($a, $b) => strcmp((string)$b['last_at'], (string)$a['last_at']));
    $out = [];
    foreach ($rooms as $r) {
        $id = (int)$r['id'];
        $o = isset($others[$id]) ? ($ppl[$others[$id]] ?? null) : null;
        $out[] = ['id' => $id, 'kind' => $r['kind'], 'name' => $r['kind'] === 'dm' ? ($o['nick'] ?? '(떠난 회원)') : (string)$r['name'],
            'avatar' => $o['avatar'] ?? null, 'last' => (string)$r['last_text'], 'at' => (string)$r['last_at'],
            'unread' => (int)$r['last_id'] > $r['read_id'] && (int)($r['last_by'] ?? 0) !== $uid];
    }
    return $out;
}

/** 메시지 한 줄 → 화면용 */
function msg_row(array $m, array $ppl): array
{
    $p = $ppl[(int)$m['user_id']] ?? null;
    return ['id' => (int)$m['id'], 'uid' => (int)$m['user_id'], 'nick' => $p['nick'] ?? '(떠난 회원)', 'avatar' => $p['avatar'] ?? null,
        'body' => (string)$m['body'], 'at' => (string)$m['created_at']];
}

/** 메시지: after 가 있으면 그 뒤의 새 것만, 아니면 최근 MSG_PAGE 개(before 보다 앞) */
function msg_messages(int $room, int $before = 0, int $after = 0): array
{
    $u = msg_me();
    $r = msg_room($room, (int)$u['id'], true);
    $q = ['room_id' => 'eq.' . $room, 'select' => 'id,user_id,body,created_at'];
    if ($after > 0) $q += ['id' => 'gt.' . $after, 'order' => 'id.asc', 'limit' => 200];
    else { $q += ['order' => 'id.desc', 'limit' => MSG_PAGE]; if ($before > 0) $q['id'] = 'lt.' . $before; }
    $list = sb_req('GET', 'rest/v1/or_messages', $q);
    if ($after <= 0) $list = array_reverse($list);
    $pub = $r['kind'] === 'public';
    $ppl = msg_people(array_merge(array_column($list, 'user_id'), $pub ? [] : $r['members']));
    return ['room' => ['id' => (int)$r['id'], 'kind' => $r['kind'], 'name' => (string)$r['name'],
            'members' => $pub ? [] : array_values(array_filter(array_map(fn($x) => $ppl[$x] ?? null, $r['members'])))],
        'me' => (int)$u['id'], 'more' => !$pub && $after <= 0 && count($list) >= MSG_PAGE, 'list' => array_map(fn($m) => msg_row($m, $ppl), $list)];
}

/** 보내기 → 저장한 뒤, 방 마지막 줄 · 내 읽음 · 실시간 신호를 동시에. 저장된 메시지를 돌려줌 (화면이 다시 묻지 않게) */
function msg_send(int $room, string $body): array
{
    $u = msg_me();
    $uid = (int)$u['id'];
    $body = msg_clean($body);
    if ($body === '') throw new FormError('보낼 내용을 적어 주십시오.');
    if (mb_strlen($body) > MSG_MAX) throw new FormError('메시지는 ' . MSG_MAX . '자까지 보낼 수 있습니다.');
    if (substr_count($body, "\n") >= MSG_LINES) throw new FormError('메시지는 ' . MSG_LINES . '줄까지 보낼 수 있습니다.');
    msg_flood_check($uid, $body);
    $r = msg_room($room, $uid, true);
    if ($r['kind'] === 'public' && !rate_allow('msgpub:' . $uid, 1, 2)) throw new FormError('공개 채팅방은 2초에 한 번씩 보낼 수 있습니다.');
    $m = sb_req('POST', 'rest/v1/or_messages', [], [['room_id' => $room, 'site' => msg_site(), 'user_id' => $uid, 'body' => $body]], 'return=representation');
    if (!$m) throw new FormError('메시지를 저장하지 못했습니다.');
    $id = (int)$m[0]['id'];
    $reqs = [
        ['PATCH', 'rest/v1/or_rooms', ['id' => 'eq.' . $room], ['last_id' => $id, 'last_by' => $uid, 'last_at' => gmdate('c'), 'last_text' => mb_substr($body, 0, 80)]],
        ['PATCH', 'rest/v1/or_room_members', ['room_id' => 'eq.' . $room, 'user_id' => 'eq.' . $uid], ['read_id' => $id]],
    ];
    $sig = msg_signal_req($r['kind'] === 'public' ? [msg_topic('public')] : array_map(fn($x) => msg_topic('u' . $x), $r['members']), $room);
    if ($sig) $reqs[] = $sig;
    sb_multi($reqs, true);
    return ['msg' => msg_row($m[0], msg_people([$uid]))];
}

/** 보낼 글 다듬기: 줄바꿈 통일 · 보이지 않는 글자 제거 · 줄 끝 공백 · 빈 줄은 2줄까지 · 같은 글자가 20번 넘게 이어지면 20번으로 */
function msg_clean(string $b): string
{
    $b = str_replace(["\r\n", "\r"], "\n", $b);
    $b = (string)preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2064}\x{FEFF}\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $b);
    $b = (string)preg_replace('/[ \t]+$/m', '', $b);
    $b = (string)preg_replace('/\n{3,}/', "\n\n", $b);
    $b = (string)preg_replace_callback('/(.)\1{20,}/us', fn($m) => str_repeat($m[1], 20), $b);
    return trim($b);
}

/** 도배 · 과부하 막기 (보내기 전에): 짧은 시간 연속 · 1분 · 1시간 횟수, 같은 내용 연달아 */
function msg_flood_check(int $uid, string $body): void
{
    if (!rate_allow('msgb:' . $uid, 3, 3)) throw new FormError('너무 빨리 보내고 있습니다. 잠깐 쉬었다 보내 주십시오.');
    if (!rate_allow('msgm:' . $uid, 20, 60)) throw new FormError('1분에 20개까지 보낼 수 있습니다. 잠시 뒤에 보내 주십시오.');
    if (!rate_allow('msgh:' . $uid, 300, 3600)) throw new FormError('1시간에 보낼 수 있는 메시지 수를 넘었습니다. 나중에 다시 보내 주십시오.');
    // 같은 내용 연달아 (공백 · 대소문자 무시, 방에 상관없이 직전 메시지와 비교)
    $h = md5(mb_strtolower((string)preg_replace('/\s+/u', '', $body)));
    $last = $_SESSION['msg_same'] ?? ['h' => '', 'n' => 0];
    $n = $last['h'] === $h ? (int)$last['n'] + 1 : 1;
    if ($n > MSG_SAME) throw new FormError('같은 내용을 연달아 ' . (MSG_SAME + 1) . '번 보낼 수 없습니다.');
    // 창을 여러 개 열어도: 같은 내용은 10분에 8번까지
    if (!rate_allow('msgd:' . $uid . ':' . $h, 8, 600)) throw new FormError('같은 내용을 너무 여러 번 보냈습니다.');
    $_SESSION['msg_same'] = ['h' => $h, 'n' => $n];
}

/** 읽음 표시 (내 줄만 바뀌므로 방 확인 없이 한 번에) */
function msg_read(int $room, int $id): void
{
    $u = msg_me();
    sb_req('PATCH', 'rest/v1/or_room_members', ['room_id' => 'eq.' . $room, 'user_id' => 'eq.' . (int)$u['id'], 'read_id' => 'lt.' . $id], ['read_id' => $id]);
}

/** 1:1 대화방 열기 (없으면 만듦) */
function msg_open_dm(int $other): array
{
    $u = msg_me();
    $uid = (int)$u['id'];
    if (!rate_allow('msgdm:' . $uid, 30, 3600)) throw new FormError('새 1:1 대화를 너무 많이 열었습니다. 잠시 뒤에 다시 시도해 주십시오.');
    if ($other === $uid || !q1('SELECT id FROM {users} WHERE id = ? AND is_banned = 0', [$other])) throw new FormError('대화할 회원을 찾을 수 없습니다.');
    $key = min($uid, $other) . '-' . max($uid, $other);
    $site = msg_site();
    $r = sb_req('GET', 'rest/v1/or_rooms', ['site' => 'eq.' . $site, 'dm_key' => 'eq.' . $key, 'select' => 'id']);
    if (!$r) {
        $r = sb_req('POST', 'rest/v1/or_rooms', ['on_conflict' => 'site,dm_key'], [['site' => $site, 'kind' => 'dm', 'dm_key' => $key, 'created_by' => $uid]], 'return=representation,resolution=ignore-duplicates');
        if (!$r) $r = sb_req('GET', 'rest/v1/or_rooms', ['site' => 'eq.' . $site, 'dm_key' => 'eq.' . $key, 'select' => 'id']);
        sb_req('POST', 'rest/v1/or_room_members', [], [['room_id' => (int)$r[0]['id'], 'user_id' => $uid, 'site' => $site], ['room_id' => (int)$r[0]['id'], 'user_id' => $other, 'site' => $site]], 'resolution=ignore-duplicates');
    }
    return ['id' => (int)$r[0]['id']];
}

/** 단체방 만들기 (나 + 고른 회원) */
function msg_group(string $name, array $ids): array
{
    $u = msg_me();
    $uid = (int)$u['id'];
    if (!rate_allow('msggrp:' . $uid, 5, 3600)) throw new FormError('단체방은 1시간에 5개까지 만들 수 있습니다.');
    $name = trim(mb_substr(msg_clean($name), 0, 40));
    $ids = array_values(array_diff(array_unique(array_map('intval', $ids)), [$uid, 0]));
    if (!$ids) throw new FormError('함께 대화할 회원을 한 명 이상 골라 주십시오.');
    if (count($ids) + 1 > MSG_GROUP_MAX) throw new FormError('단체방은 ' . MSG_GROUP_MAX . '명까지 만들 수 있습니다.');
    $ok = array_keys(msg_people($ids));
    if ($name === '') $name = implode(', ', array_slice(array_column(msg_people($ok), 'nick'), 0, 3)) . (count($ok) > 3 ? ' 외' : '');
    $site = msg_site();
    $r = sb_req('POST', 'rest/v1/or_rooms', [], [['site' => $site, 'kind' => 'group', 'name' => $name, 'created_by' => $uid]], 'return=representation');
    $room = (int)$r[0]['id'];
    sb_req('POST', 'rest/v1/or_room_members', [], array_map(fn($x) => ['room_id' => $room, 'user_id' => $x, 'site' => $site], array_merge([$uid], $ok)), 'resolution=ignore-duplicates');
    if ($sig = msg_signal_req(array_map(fn($x) => msg_topic('u' . $x), $ok), $room)) sb_multi([$sig], true);
    return ['id' => $room];
}

/** 단체방 나가기 */
function msg_leave(int $room): void
{
    $u = msg_me();
    $r = msg_room($room, (int)$u['id']);
    if ($r['kind'] !== 'group') throw new FormError('단체방만 나갈 수 있습니다.');
    sb_req('DELETE', 'rest/v1/or_room_members', ['room_id' => 'eq.' . $room, 'user_id' => 'eq.' . (int)$u['id']]);
}

/** 대화 상대 찾기 (닉네임 · 아이디 일부) */
function msg_users(string $q): array
{
    $u = msg_me();
    $q = trim(mb_substr($q, 0, 20));
    $rows = $q === ''
        ? qall('SELECT id, nickname, avatar FROM {users} WHERE id <> ? AND is_banned = 0 ORDER BY last_login_at DESC LIMIT 20', [(int)$u['id']])
        : qall('SELECT id, nickname, avatar FROM {users} WHERE id <> ? AND is_banned = 0 AND (nickname LIKE ? OR username LIKE ?) ORDER BY nickname LIMIT 20', [(int)$u['id'], '%' . $q . '%', '%' . $q . '%']);
    return array_map(fn($r) => ['id' => (int)$r['id'], 'nick' => (string)$r['nickname'], 'avatar' => avatar_url($r['avatar'] ?? null) ?: null], $rows);
}

/** Supabase 에서 한 번 실행할 준비 SQL (관리 화면에서 복사) */
function msg_setup_sql(): string
{
    return <<<'SQL'
-- OR-edition 메신저: Supabase › SQL Editor 에서 한 번 실행
create table if not exists or_rooms (
  id bigint generated always as identity primary key,
  site text not null,
  kind text not null check (kind in ('dm', 'group', 'public')),
  name text not null default '',
  dm_key text,
  created_by bigint,
  created_at timestamptz not null default now(),
  last_id bigint not null default 0,
  last_by bigint not null default 0,
  last_at timestamptz not null default now(),
  last_text text not null default ''
);
create unique index if not exists or_rooms_key on or_rooms (site, dm_key);
create table if not exists or_room_members (
  room_id bigint not null references or_rooms (id) on delete cascade,
  user_id bigint not null,
  site text not null,
  read_id bigint not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists or_room_members_user on or_room_members (site, user_id);
create table if not exists or_messages (
  id bigint generated always as identity primary key,
  room_id bigint not null references or_rooms (id) on delete cascade,
  site text not null,
  user_id bigint not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists or_messages_room on or_messages (room_id, id);
-- 브라우저(공개 키)는 표를 읽고 쓰지 못하게: 홈페이지 서버만 관리 키로
alter table or_rooms enable row level security;
alter table or_room_members enable row level security;
alter table or_messages enable row level security;
-- 관리 키(service_role)에만 권한 ('새 표 자동 공개'를 꺼 둔 프로젝트에서도 되게)
grant select, insert, update, delete on or_rooms, or_room_members, or_messages to service_role;
revoke all on or_rooms, or_room_members, or_messages from anon, authenticated;
SQL;
}
