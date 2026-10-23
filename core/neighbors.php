<?php
defined('APP') || exit;

/**
 * 이웃 새 글 (RSS)
 * - 내보내기: ./?r=rss — 관리자가 고른 게시판(손님이 읽을 수 있는 것만)의 새 글 20개, RSS 2.0. 대문 비밀번호가 켜져 있으면 막힘(gate)
 * - 받아오기: setting neighbors = [{name, url(피드 주소)}] 최대 NB_MAX 곳. 받은 글은 data/cache/neighbors.json 에 모아 둠
 *   화면은 늘 캐시로 바로 그림(바깥으로 나가지 않음). 오래됐으면(NB_TTL) 화면이 ./?r=api&a=nb 로 새로 받기를 부탁
 *   → 한 요청만 받으러 감(잠금), 피드마다 4초 · 병렬(curl_multi), ETag · Last-Modified 로 바뀐 것만 내려받음
 * PHP 8.0
 */
const NB_MAX = 30;
const NB_TTL = 1800;     // 30분
const NB_KEEP = 5;       // 이웃마다 최근 글 수
const NB_BYTES = 524288;  // 피드 하나 앞 512KB 까지만 (앞쪽 글 몇 개면 충분)
const RSS_COUNT = 20;

/** 이웃 목록: [{name, feed(코드 없는 피드 주소), key(그 사이트의 16자 코드), open(코드 없는 피드), url(받을 때 쓰는 주소 = feed + key)}] */
function nb_list(): array
{
    $j = json_decode((string)setting('neighbors', '[]'), true);
    $out = [];
    foreach (is_array($j) ? $j : [] as $n) {
        if (!is_array($n) || !preg_match('~^https?://~i', (string)($n['url'] ?? ''))) continue;
        $key = preg_match('/^[A-Za-z0-9]{16}$/', (string)($n['key'] ?? '')) ? (string)$n['key'] : '';
        $open = !empty($n['open']);   // 코드 없는 피드 (블로그 등 바깥 RSS)
        $out[] = ['name' => mb_substr(trim((string)($n['name'] ?? '')), 0, 30), 'feed' => (string)$n['url'], 'key' => $open ? '' : $key, 'open' => $open,
                  'url' => $open ? (string)$n['url'] : nb_keyed((string)$n['url'], $key)];
    }
    return array_slice($out, 0, NB_MAX);
}

/** 피드 주소 + 코드 */
function nb_keyed(string $feed, string $key): string
{
    return $key === '' ? $feed : $feed . (str_contains($feed, '?') ? '&' : '?') . 'key=' . $key;
}

/* ---------- 내보내기 코드: 16자 무작위 (영문 대소문자 · 숫자). 이 코드를 아는 이웃만 RSS 를 받을 수 있음 ---------- */
function rss_key(bool $renew = false): string
{
    $k = (string)setting('rss_key', '');
    if ($renew || !preg_match('/^[A-Za-z0-9]{16}$/', $k)) {
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';   // 헷갈리는 글자(0 O 1 l I) 뺌
        $k = '';
        for ($i = 0; $i < 16; $i++) $k .= $abc[random_int(0, strlen($abc) - 1)];
        setting_set('rss_key', $k);
    }
    return $k;
}

/** 내보내는 게시판 slug 목록 (손님이 읽을 수 있는 것만 실제로 나감) */
function rss_boards(): array
{
    $j = json_decode((string)setting('rss_boards', '[]'), true);
    return array_values(array_filter(is_array($j) ? $j : [], fn($v) => is_string($v) && preg_match('/^[a-z0-9_-]{1,30}$/', $v)));
}

/** 이 사이트의 바깥 주소 (RSS 안의 링크는 절대 주소여야 함) */
function site_base(): string
{
    $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    if (!preg_match('/^[a-z0-9.\-]{1,253}(:\d{1,5})?$/', $host)) $host = 'localhost';
    return (is_https() ? 'https' : 'http') . '://' . $host . cookie_path();
}

/** 내 RSS 주소 (코드 없이) — 이웃은 이 주소와 코드를 함께 넣음 */
function rss_url(): string
{
    return site_base() . '?r=rss';
}

/** 홈 화면 머리의 RSS 알림: 코드가 있어야 열리므로 알리지 않음 (코드가 페이지에 드러나지 않게) */
function rss_link_tag(): string
{
    return '';
}

/** ./?r=rss */
function page_rss(): void
{
    // 코드가 맞아야 내보냄 (허락하지 않은 곳이 자꾸 받아 가 부하를 늘리지 않게)
    if (!hash_equals(rss_key(), (string)input_get('key'))) {
        http_response_code(403);
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-store');
        echo 'RSS 코드가 맞지 않습니다.';
        return;
    }
    $slugs = rss_boards();
    $rows = [];
    if ($slugs) {
        $in = implode(',', array_fill(0, count($slugs), '?'));
        $rows = qall("SELECT p.id, p.title, p.author_name, p.created_at, p.excerpt, b.name AS board_name FROM {posts} p JOIN {boards} b ON b.id = p.board_id
                      WHERE b.read_level = 0 AND b.slug IN ($in) AND " . post_listed_sql('p') . " ORDER BY p.id DESC LIMIT " . RSS_COUNT, $slugs);
    }
    $base = site_base();
    $x = fn($s) => htmlspecialchars((string)$s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    $last = $rows ? (int)$rows[0]['created_at'] : 0;
    $etag = '"' . md5(implode(',', $slugs) . '|' . ($rows ? $rows[0]['id'] : 0) . '|' . count($rows)) . '"';
    header('Content-Type: application/rss+xml; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    header('ETag: ' . $etag);
    if ($last) header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $last) . ' GMT');
    if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) { http_response_code(304); return; }
    $title = (string)setting('site_title', '내 홈페이지');
    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
        . '<rss version="2.0"><channel><title>' . $x($title) . '</title><link>' . $x($base) . '</link><description>' . $x($title . ' 새 글') . '</description><language>ko</language>'
        . ($last ? '<lastBuildDate>' . date(DATE_RSS, $last) . '</lastBuildDate>' : '');
    foreach ($rows as $r) {
        $link = $base . '?r=post&id=' . (int)$r['id'];
        echo '<item><title>' . $x($r['title']) . '</title><link>' . $x($link) . '</link><guid isPermaLink="true">' . $x($link) . '</guid>'
            . '<pubDate>' . date(DATE_RSS, (int)$r['created_at']) . '</pubDate><category>' . $x($r['board_name']) . '</category>'
            . '<description>' . $x($r['excerpt']) . '</description></item>';
    }
    echo '</channel></rss>';
}

/* ---------- 받아오기 ---------- */

function nb_cache_file(): string
{
    return DATA . '/cache/neighbors.json';
}

function nb_cache(): array
{
    $j = json_decode((string)@file_get_contents(nb_cache_file()), true);
    return is_array($j) ? $j + ['at' => 0, 'feeds' => []] : ['at' => 0, 'feeds' => []];
}

function nb_stale(): bool
{
    return nb_list() && nb_cache()['at'] < time() - NB_TTL;
}

/** 화면에 보일 이웃 글: 모든 이웃의 최근 글을 날짜순으로 → [{name, title, url, date, iso}] */
function nb_items(int $n): array
{
    $c = nb_cache();
    $all = [];
    foreach (nb_list() as $nb) {
        $f = $c['feeds'][$nb['url']] ?? null;
        if (!$f) continue;
        $name = $nb['name'] !== '' ? $nb['name'] : mb_substr((string)($f['title'] ?? ''), 0, 30);
        $fav = nb_fav((string)($f['site'] ?? '') ?: $nb['url']);
        foreach ((array)($f['items'] ?? []) as $it) $all[] = ['name' => $name, 'title' => $it['t'], 'url' => $it['u'], 'd' => (int)$it['d'], 'fav' => $fav];
    }
    usort($all, fn($a, $b) => $b['d'] <=> $a['d']);
    return array_map(fn($r) => $r + ['date' => $r['d'] ? date('m.d', $r['d']) : '', 'iso' => $r['d'] ? date('c', $r['d']) : ''], array_slice($all, 0, $n));
}

/** 사이트 아이콘 주소 (그 사이트의 /favicon.ico — 없으면 화면이 숨김) */
function nb_fav(string $u): string
{
    $p = parse_url($u);
    return isset($p['scheme'], $p['host']) && in_array(strtolower($p['scheme']), ['http', 'https'], true) ? 'https://' . $p['host'] . '/favicon.ico' : '';
}

/** 이웃 목록 (방문자에게 보이는 링크 모음): [{name, url, fav}] */
function nb_sites(): array
{
    $c = nb_cache();
    $out = [];
    foreach (nb_list() as $nb) {
        $f = $c['feeds'][$nb['url']] ?? [];
        $site = (string)($f['site'] ?? '');
        if ($site === '') { $p = parse_url($nb['url']); $site = $p['scheme'] . '://' . $p['host'] . '/'; }
        $name = $nb['name'] !== '' ? $nb['name'] : ((string)($f['title'] ?? '') ?: (string)parse_url($site, PHP_URL_HOST));
        $out[] = ['name' => mb_substr($name, 0, 20), 'url' => $site, 'fav' => nb_fav($site)];
    }
    return $out;
}

/** 바깥 주소 검사: http(s) + 공인 IP 로만 (서버 안쪽 주소로 요청을 보내지 못하게) */
/** 검사한 IP 로만 접속하게 cURL 에 넘길 'host:port:ip' (검사와 접속 사이에 DNS 가 바뀌어 내부망으로 새는 것을 막음) */
function nb_pin(string $u): ?string
{
    $p = parse_url($u);
    if (!$p || empty($p['host'])) return null;
    $ips = @gethostbynamel($p['host']) ?: [];
    foreach ($ips as $ip) if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return null;
    if (!$ips) return null;
    $port = (int)($p['port'] ?? (strtolower($p['scheme'] ?? '') === 'https' ? 443 : 80));
    return $p['host'] . ':' . $port . ':' . $ips[0];
}

function nb_url_ok(string $u): bool
{
    $p = parse_url($u);
    if (!$p || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true) || empty($p['host']) || isset($p['user'])) return false;
    $ips = @gethostbynamel($p['host']) ?: [];
    if (!$ips) return false;
    foreach ($ips as $ip) if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    return true;
}

/** 여러 주소를 한꺼번에 GET → url => [code, body, etag, lm, location]. $cond[url] = [etag, lm] 이면 바뀐 것만 */
function nb_fetch_many(array $urls, array $cond = [], int $timeout = 4): array
{
    $out = [];
    $ua = 'OR-edition/' . ENGINE_VERSION . ' (+neighbors)';
    $ok = array_values(array_filter($urls, 'nb_url_ok'));
    foreach (array_diff($urls, $ok) as $u) $out[$u] = [0, '', '', '', ''];
    if (function_exists('curl_multi_init')) {
        $mh = curl_multi_init();
        $hs = [];
        foreach ($ok as $u) {
            $hd = ['Accept: application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.5'];
            if (!empty($cond[$u][0])) $hd[] = 'If-None-Match: ' . $cond[$u][0];
            if (!empty($cond[$u][1])) $hd[] = 'If-Modified-Since: ' . $cond[$u][1];
            $pin = nb_pin($u);
            if ($pin === null) { $out[$u] = [0, '', '', '', '']; continue; }   // 검사 뒤 주소가 바뀜 → 받지 않음
            $ch = curl_init($u);
            curl_setopt_array($ch, [CURLOPT_RESOLVE => [$pin], CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4]);   // 검사한 IPv4 로만
            $meta = ['etag' => '', 'lm' => '', 'body' => '', 'loc' => ''];
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => false, CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 3,
                CURLOPT_USERAGENT => $ua, CURLOPT_HTTPHEADER => $hd, CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            ]);
            $hs[$u] = [$ch, &$meta];
            curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($c, $line) use (&$meta) {
                if (preg_match('/^etag:\s*(.+)$/i', trim($line), $m)) $meta['etag'] = substr($m[1], 0, 200);
                if (preg_match('/^last-modified:\s*(.+)$/i', trim($line), $m)) $meta['lm'] = substr($m[1], 0, 100);
                if (preg_match('/^location:\s*(.+)$/i', trim($line), $m)) $meta['loc'] = substr($m[1], 0, 500);
                return strlen($line);
            });
            curl_setopt($ch, CURLOPT_WRITEFUNCTION, function ($c, $data) use (&$meta) {
                $meta['body'] .= $data;
                return strlen($meta['body']) > NB_BYTES ? 0 : strlen($data);   // 너무 크면 끊음
            });
            curl_multi_add_handle($mh, $ch);
            unset($meta);
        }
        do { $st = curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1.0); } while ($run && $st === CURLM_OK);
        // 실패 이유 (CURLE_PEER_FAILED_VERIFICATION 60 · CURLE_SSL_CACERT_BADFILE 77 = 서버 curl 에 인증서 묶음이 없음 → 다른 방식으로 다시)
        $why = [];
        while ($info = curl_multi_info_read($mh)) $why[spl_object_id($info['handle'])] = (int)$info['result'];
        $retry = [];
        foreach ($hs as $u => [$ch, $meta]) {
            $out[$u] = [(int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $meta['body'], $meta['etag'], $meta['lm'], $meta['loc']];
            if (!$out[$u][0] && in_array($why[spl_object_id($ch)] ?? 0, [60, 77], true)) $retry[] = $u;
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
        }
        curl_multi_close($mh);
        return $retry ? nb_fetch_stream($retry, $cond, $timeout, $ua) + $out : $out;
    }
    return nb_fetch_stream($ok, $cond, $timeout, $ua) + $out;
}

/** curl 없이 하나씩 받기 (curl 이 없거나, curl 의 인증서 묶음이 없는 서버) */
function nb_fetch_stream(array $ok, array $cond, int $timeout, string $ua): array
{
    $out = [];
    // 전체 시간을 넘으면 나머지는 다음에
    $end = microtime(true) + 10;
    foreach ($ok as $u) {
        if (microtime(true) > $end) { $out[$u] = [0, '', '', '', '']; continue; }
        $hd = "User-Agent: $ua\r\n" . (!empty($cond[$u][0]) ? 'If-None-Match: ' . $cond[$u][0] . "\r\n" : '') . (!empty($cond[$u][1]) ? 'If-Modified-Since: ' . $cond[$u][1] . "\r\n" : '');
        $ctx = stream_context_create(['http' => ['timeout' => $timeout, 'follow_location' => 0, 'ignore_errors' => true, 'header' => $hd]]);
        $body = @file_get_contents($u, false, $ctx, 0, NB_BYTES);
        $code = 0; $etag = ''; $lm = ''; $loc = '';
        foreach ($http_response_header ?? [] as $l) {
            if (preg_match('~^HTTP/\S+\s+(\d{3})~', $l, $m)) $code = (int)$m[1];
            if (preg_match('/^etag:\s*(.+)$/i', $l, $m)) $etag = $m[1];
            if (preg_match('/^last-modified:\s*(.+)$/i', $l, $m)) $lm = $m[1];
            if (preg_match('/^location:\s*(.+)$/i', $l, $m)) $loc = trim($m[1]);
        }
        $out[$u] = [$code, $body === false ? '' : $body, $etag, $lm, $loc];
    }
    return $out;
}

/** RSS 2.0 · Atom → [제목, [{t, u, d}]] 또는 null
 *  앞에서부터 글 20개까지만 읽고 멈춤 (본문 전체를 담은 큰 피드도 잘린 앞부분으로 충분 · 메모리 적게) */
function nb_parse(string $xml): ?array
{
    if ($xml === '' || stripos(substr($xml, 0, 2000), '<!DOCTYPE') !== false) return null;   // DTD 가 있는 문서는 받지 않음
    $link = function (string $u): string { $u = trim($u); return preg_match('~^https?://~i', $u) && strlen($u) <= 500 ? $u : ''; };
    $clip = fn($s) => mb_substr(trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags((string)$s), ENT_QUOTES | ENT_HTML5, 'UTF-8'))), 0, 120);
    $prev = libxml_use_internal_errors(true);
    $r = new XMLReader();
    if (!$r->XML($xml, null, LIBXML_NONET | LIBXML_NOCDATA)) { libxml_use_internal_errors($prev); return null; }
    $kind = ''; $title = ''; $site = ''; $items = []; $depth = 0;
    try {
        $ok = @$r->read();
        for (; $ok; $ok = @$r->read()) {
            if ($r->nodeType !== XMLReader::ELEMENT) continue;
            $n = $r->localName;
            if ($kind === '') {
                if ($n === 'rss' || $n === 'RDF') { $kind = 'rss'; continue; }
                if ($n === 'feed') { $kind = 'atom'; $depth = $r->depth; continue; }
                break;   // 피드가 아님
            }
            // 사이트 이름: 글보다 앞의 첫 <title>
            if ($n === 'title' && $title === '' && !$items && ($kind === 'rss' || $r->depth === $depth + 1)) { $title = $clip($r->readString()); continue; }
            // 사이트 주소: RSS 는 channel 의 <link>, Atom 은 feed 의 <link rel=alternate>
            if ($n === 'link' && $site === '' && !$items && $r->namespaceURI === '' && $kind === 'rss' && $r->depth === 2) { $site = $link($r->readString()); continue; }
            if ($n === 'link' && $site === '' && !$items && $kind === 'atom' && $r->depth === $depth + 1 && in_array((string)$r->getAttribute('rel'), ['', 'alternate'], true)) { $site = $link((string)$r->getAttribute('href')); continue; }
            while ($ok && $r->nodeType === XMLReader::ELEMENT && (($kind === 'rss' && $r->localName === 'item') || ($kind === 'atom' && $r->localName === 'entry'))) {
                $node = @$r->expand();
                if (!$node) break 2;
                $dd = new DOMDocument();
                $dd->appendChild($dd->importNode($node, true));
                $x = simplexml_import_dom($dd);
                if (!$x) break 2;
                if ($kind === 'rss') {
                    $u = $link((string)$x->link) ?: $link((string)$x->guid);
                    $dc = $x->children('http://purl.org/dc/elements/1.1/');
                    $d = strtotime((string)$x->pubDate) ?: strtotime((string)$dc->date) ?: 0;
                } else {
                    $u = '';
                    foreach ($x->link as $l) { $a = $l->attributes(); if ((string)($a['rel'] ?? 'alternate') === 'alternate') { $u = $link((string)$a['href']); break; } }
                    $d = strtotime((string)($x->published ?: $x->updated)) ?: 0;
                }
                if ($u !== '') $items[] = ['t' => $clip($x->title) ?: '(제목 없음)', 'u' => $u, 'd' => $d];
                if (count($items) >= 20) break 2;
                // 다음 글로 (사이에 빈 글자 마디가 있으면 건너뜀)
                $ok = @$r->next();
                while ($ok && $r->nodeType !== XMLReader::ELEMENT && $r->nodeType !== XMLReader::END_ELEMENT) $ok = @$r->next();
            }
        }
    } finally {
        $r->close();
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
    }
    if ($kind === '' || (!$items && $title === '')) return null;
    usort($items, fn($a, $b) => $b['d'] <=> $a['d']);
    return [$title, array_slice($items, 0, NB_KEEP), $site];
}

/** 사이트 주소를 넣었으면 그 페이지의 RSS 알림(<link rel=alternate>)을 찾아 피드 주소로. 피드면 그대로 */
function nb_discover(string $u): ?string
{
    $u = trim($u);
    if (!preg_match('~^https?://~i', $u)) $u = 'https://' . $u;
    for ($hop = 0; $hop < 5; $hop++) {
        [$code, $body, , , $loc] = nb_fetch_many([$u], [], 6)[$u];
        if ($code >= 300 && $code < 400 && $loc !== '') { $u = nb_abs($loc, $u); continue; }   // 옮겨진 주소 (https 로 등) → 따라감 (매번 다시 검사)
        if ($code !== 200) return null;
        if (nb_parse($body)) return $u;
        if (!preg_match_all('~<link\b[^>]*>~i', $body, $m)) return null;
        $next = '';
        foreach ($m[0] as $tag) {
            if (!preg_match('~\brel=["\']?alternate~i', $tag) || !preg_match('~\btype=["\']?application/(rss|atom)\+xml~i', $tag)) continue;
            if (preg_match('~\bhref=["\']([^"\']+)["\']~i', $tag, $h)) { $next = html_entity_decode($h[1], ENT_QUOTES, 'UTF-8'); break; }
        }
        if ($next === '') return nb_guess($u);
        $u = nb_abs($next, $u);
    }
    return null;
}

/** 알림이 없는 페이지: 흔한 피드 자리를 차례로 (네이버 블로그 · 티스토리 · OR-edition · 워드프레스 등) */
function nb_guess(string $page): ?string
{
    $p = parse_url($page);
    $root = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    $try = [];
    if (preg_match('~^(m\.)?blog\.naver\.com$~i', $p['host']) && preg_match('~^/([A-Za-z0-9_-]{2,40})~', $p['path'] ?? '', $m)) $try[] = 'https://rss.blog.naver.com/' . $m[1] . '.xml';
    $dir = rtrim(preg_replace('~/[^/]*$~', '/', $p['path'] ?? '/'), '/') . '/';
    $try[] = $root . $dir . '?r=rss';
    foreach (['rss', 'feed', 'rss.xml', 'atom.xml', 'feed.xml', 'index.xml'] as $f) $try[] = $root . '/' . $f;
    foreach (array_chunk(array_unique($try), 4) as $chunk) {
        $res = nb_fetch_many($chunk, [], 4);
        foreach ($chunk as $u) if (($res[$u][0] ?? 0) === 200 && nb_parse($res[$u][1])) return $u;
    }
    return null;
}

function nb_abs(string $rel, string $base): string
{
    if (preg_match('~^https?://~i', $rel)) return $rel;
    $p = parse_url($base);
    $root = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    if (strpos($rel, '//') === 0) return $p['scheme'] . ':' . $rel;
    if (strpos($rel, '/') === 0) return $root . $rel;
    $dir = preg_replace('~/[^/]*$~', '/', $p['path'] ?? '/');
    if (strpos($rel, '?') === 0) return $root . ($p['path'] ?? '/') . $rel;
    return $root . $dir . preg_replace('~^\./~', '', $rel);
}

/** 이웃 피드 새로 받기. 다른 요청이 받는 중이면 건너뜀. $force = 관리자 '지금 받기' */
function nb_refresh(bool $force = false): bool
{
    $list = nb_list();
    if (!$list || (!$force && !nb_stale())) return false;
    @mkdir(DATA . '/cache', 0755, true);
    $lock = @fopen(DATA . '/cache/neighbors.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return false;
    try {
        $c = nb_cache();
        if (!$force && $c['at'] >= time() - NB_TTL) return false;   // 기다리는 사이 다른 요청이 받음
        $urls = array_values(array_unique(array_column($list, 'url')));
        $cond = [];
        foreach ($urls as $u) if (isset($c['feeds'][$u])) $cond[$u] = [$c['feeds'][$u]['etag'] ?? '', $c['feeds'][$u]['lm'] ?? ''];
        $res = nb_fetch_many($urls, $force ? [] : $cond);
        $feeds = [];
        foreach ($urls as $u) {
            $old = $c['feeds'][$u] ?? ['title' => '', 'items' => []];
            [$code, $body, $etag, $lm] = $res[$u] ?? [0, '', '', '', ''];
            if ($code === 304) { $feeds[$u] = $old + ['ok' => true, 'err' => '']; continue; }
            $p = $code === 200 ? nb_parse($body) : null;
            if ($p) $feeds[$u] = ['title' => $p[0], 'items' => $p[1], 'site' => $p[2] ?? '', 'etag' => $etag, 'lm' => $lm, 'ok' => true, 'err' => ''];
            else $feeds[$u] = ['title' => $old['title'] ?? '', 'items' => $old['items'] ?? [], 'site' => $old['site'] ?? '', 'etag' => '', 'lm' => '', 'ok' => false,
                               'err' => $code === 0 ? '연결 실패' : ($code === 403 ? '코드가 맞지 않음' : ($code === 200 ? '피드가 아님' : ($code >= 300 && $code < 400 ? '주소가 옮겨짐 (다시 등록)' : 'HTTP ' . $code)))];   // 실패하면 예전 글은 그대로 둠
        }
        $tmp = nb_cache_file() . '.tmp';
        file_put_contents($tmp, json_encode(['at' => time(), 'feeds' => $feeds], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        rename($tmp, nb_cache_file());
        return true;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/** 링크 미리보기(Open Graph) 머리 태그. 글 화면이면 $GLOBALS['og'] (page_post), 아니면 사이트 이름 + 앱 아이콘 */
function og_tags(): string
{
    $site = (string)setting('site_title', '내 홈페이지');
    $o = $GLOBALS['og'] ?? [];
    $abs = fn($u) => $u === '' || preg_match('~^https?://~i', $u) ? $u : site_base() . ltrim(preg_replace('~^\./~', '', $u), '/');
    $img = $abs((string)($o['img'] ?? ''));
    if ($img === '' && ($f = (string)setting('app_icon', '')) !== '') $img = $abs('assets/uploads/app/' . $f);
    $m = ['og:site_name' => $site, 'og:title' => (string)($o['title'] ?? $site), 'og:type' => (string)($o['type'] ?? 'website'), 'og:url' => (string)($o['url'] ?? site_base())];
    if (!empty($o['desc'])) $m['og:description'] = mb_substr((string)$o['desc'], 0, 200);
    if ($img !== '') $m['og:image'] = $img;
    $h = '';
    foreach ($m as $k => $v) $h .= '<meta property="' . $k . '" content="' . h($v) . '">' . "\n";
    if (!empty($o['desc'])) $h .= '<meta name="description" content="' . h(mb_substr((string)$o['desc'], 0, 200)) . '">' . "\n";
    $h .= '<meta name="twitter:card" content="' . ($img !== '' && !empty($o['img']) ? 'summary_large_image' : 'summary') . '">' . "\n";
    return $h;
}
