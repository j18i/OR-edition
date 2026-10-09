<?php
defined('APP') || exit;

function rate_key(string $k): string
{
    return strlen($k) > 100 ? substr($k, 0, 58) . sha1($k) : $k;
}

function rate_count(string $key, int $window): int
{
    return (int)qval('SELECT COUNT(*) FROM {rate_events} WHERE rkey = ? AND at > ?', [rate_key($key), time() - $window]);
}

function rate_record(string $key): void
{
    q('INSERT INTO {rate_events} (rkey, at) VALUES (?, ?)', [rate_key($key), time()]);
    if (random_int(1, 100) === 1) q('DELETE FROM {rate_events} WHERE at < ?', [time() - 86400]);
}

/** $window초 안에 $limit회까지 허용. 허용되면 기록하고 true */
function rate_allow(string $key, int $limit, int $window): bool
{
    if (rate_count($key, $window) >= $limit) return false;
    rate_record($key);
    return true;
}

/** 로그인 회원은 회원 id, 손님은 IP 기준 */
function rate_actor(): string
{
    $u = current_user();
    return $u ? 'u' . $u['id'] : 'ip' . client_ip();
}
