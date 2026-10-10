<?php
defined('APP') || exit;

/**
 * 긴 글 분할 저장.
 * 본문은 post_chunks 테이블에 (post_id, seq) 순서로 나눠 저장된다.
 * content, content2, content3 ... 을 행(row)으로 둔 형태라 개수 제한이 없고,
 * 불러올 땐 seq 순으로 이어붙인다.
 *
 * 조각 크기 기본 512KB: 오래된 공유호스팅의 MySQL 패킷 제한(1MB)에도 안전.
 */
function chunk_bytes(): int
{
    return max(4096, (int)(config()['chunk_bytes'] ?? 524288));
}

function max_post_bytes(): int
{
    return (int)(config()['max_post_bytes'] ?? 16 * 1048576);
}

/** 바이트 단위로 자르되 한글 등 멀티바이트 글자는 쪼개지 않음 */
function content_split(string $text, int $size): array
{
    $len = strlen($text);
    if ($len === 0) return [''];
    $out = [];
    $off = 0;
    while ($off < $len) {
        $part = mb_strcut($text, $off, $size, 'UTF-8');
        if ($part === '') $part = substr($text, $off, $size); // 방어용
        $out[] = $part;
        $off += strlen($part);
    }
    return $out;
}

/** 트랜잭션 안에서 호출. 저장된 조각 수 반환 */
function content_save(int $postId, string $text): int
{
    q('DELETE FROM {post_chunks} WHERE post_id = ?', [$postId]);
    $parts = content_split($text, chunk_bytes());
    $st = db()->prepare(sql('INSERT INTO {post_chunks} (post_id, seq, body) VALUES (?, ?, ?)'));
    foreach ($parts as $i => $p) $st->execute([$postId, $i, $p]);
    return count($parts);
}

function content_load(int $postId): string
{
    $st = q('SELECT body FROM {post_chunks} WHERE post_id = ? ORDER BY seq', [$postId]);
    $out = '';
    while (($b = $st->fetchColumn()) !== false) $out .= $b;
    return $out;
}

function content_delete(int $postId): void
{
    q('DELETE FROM {post_chunks} WHERE post_id = ?', [$postId]);
}

function make_excerpt(string $text, int $len = 120): string
{
    $t = trim((string)preg_replace('/\s+/u', ' ', mb_substr($text, 0, $len * 4)));
    return mb_strlen($t) > $len ? mb_substr($t, 0, $len) . '…' : $t;
}

/**
 * 본문: 일반 텍스트 (전부 이스케이프, 줄바꿈 유지).
 * 한 줄에 [img:2] 만 쓰면 그 자리에 글의 2번째 이미지를 넣음.
 */
function render_body(string $text, array $images = []): Html
{
    $out = '';
    foreach (explode("\n", $text) as $i => $line) {
        if (preg_match('/^\s*\[img:(\d{1,2})\]\s*$/', $line, $m) && isset($images[$m[1] - 1])) {
            $im = $images[$m[1] - 1];
            $out .= '<figure class="pimg"><img src="' . h($im['src']) . '" alt="" loading="lazy"' . ($im['w'] ? ' width="' . (int)$im['w'] . '" height="' . (int)$im['h'] . '"' : '') . ' data-zoom></figure>';
            continue;
        }
        $out .= ($i ? "<br>\n" : '') . h($line);
    }
    return new Html($out);
}

/** 본문에 [img:n] 으로 이미 들어간 이미지 번호들 (나머지만 아래에 모아서 보여 주려고) */
function body_image_refs(string $text): array
{
    preg_match_all('/^\s*\[img:(\d{1,2})\]\s*$/m', $text, $m);
    return array_map('intval', $m[1]);
}
