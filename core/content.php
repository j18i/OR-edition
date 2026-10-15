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

/** 글의 첫 조각만 (목록 발췌용 — 글 전체를 읽지 않음) */
function content_head(int $postId): string
{
    return (string)qval('SELECT body FROM {post_chunks} WHERE post_id = ? AND seq = 0', [$postId]);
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
 * 본문 표기 (글쓰기 에디터가 만들어 줌). 모든 글자는 먼저 이스케이프하고, 아래 표기만 HTML 로 바꿈.
 *  줄 단위
 *   [img:2]                한 줄에 이것만 → 2번 이미지
 *   [imgs:1,2,3]           한 줄에 이것만 → 이미지 묶음 (트위터처럼 1~4장 배치, 더 많으면 격자)
 *   [fold=제목] … [/fold]   접기·펼치기 (안에 무엇이든, 겹쳐도 됨)
 *   [html] … [/html]       HTML (허용한 태그·속성만 남김)
 *   [cols=1:2] … [col] … [/cols]   가로로 나눈 단 (2~3단, 숫자 = 폭 비율). 단 안에는 글 · 이미지 (단 안에 단은 없음)
 *   - 항목 / * 항목         글머리 목록      1. 항목  번호 목록
 *   > 인용                  인용             # 제목 · ## 소제목 · ### 작은 제목     --- 구분선
 *  글자 단위: [b]굵게[/b] (**굵게**) [i]기울임[/i] [u]밑줄[/u] [s]취소선[/s] (~~취소선~~) [hl]형광펜[/hl] (==형광펜==) [u2]빨간 두 줄[/u2] [pa]괄호[/pa] [sq]대괄호[/sq] [font=글꼴id]…[/font] (겹쳐도 됨), [emo:id] 이모티콘, https:// 주소는 자동 링크
 */
function render_body(string $text, array $images = [], bool $raw = false): Html
{
    body_raw($raw);   // [html] 에서 iframe · video · audio 를 살릴지 (HTML 작성 등급 — post_html_ok)
    $out = body_blocks($text, $images, true);
    body_raw(false);
    // 짝이 맞지 않은 접기는 닫아 줌
    $open = substr_count($out, '<details class="b-fold">') - substr_count($out, '</div></details>');
    for ($i = 0; $i < $open; $i++) $out .= '</div></details>';
    return new Html(body_font_css() . $out);
}

/** [cols=…] 의 비율 → [1, 2] (2~3단, 칸마다 1~100 — 에디터에서 경계를 끌면 퍼센트로 저장, 예전 1:2 도 그대로) */
function body_cols_ratio(string $s): array
{
    if (preg_match('/^\d{1,3}(?::\d{1,3}){1,2}$/', $s)) return array_map(fn($x) => max(1, min(100, (int)$x)), explode(':', $s));
    return array_fill(0, max(2, min(3, (int)$s ?: 2)), 1);
}

/** 줄 단위 표기 → HTML ($cols: 단 나누기를 받을지 — 단 안에서는 다시 나누지 않음) */
function body_blocks(string $text, array $images, bool $cols): string
{
    $lines = explode("\n", str_replace("\r\n", "\n", $text));
    $out = '';
    $list = null;      // 'ul' | 'ol' — 열려 있는 목록
    $quote = false;
    $html = null;      // [html] 안의 줄
    $close = function () use (&$out, &$list, &$quote) {
        if ($list) { $out .= "</$list>"; $list = null; }
        if ($quote) { $out .= '</blockquote>'; $quote = false; }
    };
    $para = false;     // 바로 앞이 글 줄이면 <br>
    $colBuf = null;    // [cols] 안의 줄
    $ratio = [];
    $colH = 0;         // [cols … h=] 최소 높이
    foreach ($lines as $line) {
        if ($colBuf !== null) {
            if (trim($line) !== '[/cols]') { $colBuf[] = $line; continue; }
            $cells = preg_split('/^\s*\[col\]\s*$/m', implode("\n", $colBuf));
            $cells = array_slice(array_pad($cells, count($ratio), ''), 0, count($ratio));
            $out .= '<div class="b-cols n' . count($ratio) . ($colH ? ' has-h' : '') . '" style="grid-template-columns:' . implode(' ', array_map(fn($r) => 'minmax(0,' . $r . 'fr)', $ratio)) . ($colH ? ';--ch:' . $colH . 'px' : '') . '">';
            // 이미지 하나만 든 칸 (세로 비율을 정하지 않은 것): 옆 칸 글 높이에 맞춰 꽉 채움 (cover)
            foreach ($cells as $c) {
                $fill = preg_match('/^\[img:\d{1,2}((?:\s+[wa]=[a-z0-9]{1,6}){0,2})\]$/', trim($c)) ? ' b-fill' : '';
                $out .= '<div class="b-col' . $fill . '">' . body_blocks(trim($c, "\n"), $images, false) . '</div>';
            }
            $out .= '</div>';
            $colBuf = null;
            continue;
        }
        if ($html !== null) {
            if (trim($line) === '[/html]') { $out .= body_html_clean(implode("\n", $html)); $html = null; continue; }
            $html[] = $line; continue;
        }
        $t = trim($line);
        if ($t === '[html]') { $close(); $html = []; $para = false; continue; }
        // [cols=40:60 h=320] — h = 단의 최소 높이(px, 넓은 화면에서). 글이 더 길면 늘어남
        if ($cols && preg_match('/^\[cols(?:=(\d{1,3}(?::\d{1,3}){0,2}))?(?:\s+h=(\d{2,4}))?\]$/', $t, $m)) { $close(); $para = false; $ratio = body_cols_ratio(($m[1] ?? '') !== '' ? $m[1] : '2'); $colH = !empty($m[2]) ? max(60, min(2000, (int)$m[2])) : 0; $colBuf = []; continue; }
        // [img:n] 또는 [img:n w=60 a=left r=56] — w 너비(%), a 정렬 center · left · right · wl · wr(글 감싸기 왼쪽 · 오른쪽), r 세로 = 가로의 r% (틀을 채우게 잘림)
        if (preg_match('/^\[img:(\d{1,2})((?:\s+[war]=[a-z0-9]{1,6}){0,3})\]$/', $t, $m)) {
            $close(); $para = false;
            if (isset($images[$m[1] - 1])) $out .= body_figure($images[$m[1] - 1], body_img_opts($m[2] ?? ''));
            continue;
        }
        if (preg_match('/^\[imgs:([\d,\s]{1,80})\]$/', $t, $m)) {
            $close(); $para = false;
            $pick = [];
            foreach (preg_split('/[,\s]+/', trim($m[1])) as $n) if ($n !== '' && isset($images[(int)$n - 1])) $pick[] = $images[(int)$n - 1];
            $out .= body_gallery($pick);
            continue;
        }
        if (preg_match('/^\[fold(?:=(.{0,80}))?\]$/u', $t, $m)) {
            $close(); $para = false;
            $title = trim($m[1] ?? '');
            $out .= '<details class="b-fold"><summary>' . ($title !== '' ? body_inline($title) : '펼치기') . '</summary><div class="b-fold-in">';
            continue;
        }
        if ($t === '[/fold]') { $close(); $para = false; $out .= '</div></details>'; continue; }
        $kind = null;
        if (preg_match('/^[-*•]\s+(.*)$/u', $t, $m)) { $kind = 'ul'; $body = $m[1]; }
        elseif (preg_match('/^\d{1,3}[.)]\s+(.*)$/u', $t, $m)) { $kind = 'ol'; $body = $m[1]; }
        if ($kind) {
            if ($quote) { $out .= '</blockquote>'; $quote = false; }
            if ($list !== $kind) { if ($list) $out .= "</$list>"; $out .= "<$kind class=\"b-list\">"; $list = $kind; }
            $out .= '<li>' . body_inline($body) . '</li>';
            $para = false;
            continue;
        }
        if (preg_match('/^>\s?(.*)$/u', $t, $m)) {
            if ($list) { $out .= "</$list>"; $list = null; }
            if (!$quote) { $out .= '<blockquote class="b-quote">'; $quote = true; $para = false; }
            $out .= ($para ? '<br>' : '') . body_inline($m[1] ?? ''); $para = true;
            continue;
        }
        // 마크다운 제목: # = h2, ## = h3, ### = h4
        if (preg_match('/^(#{1,3})\s+(.*)$/u', $t, $m)) { $close(); $para = false; $n = strlen($m[1]); $out .= '<h' . ($n + 1) . ' class="b-h b-h' . $n . '">' . body_inline($m[2]) . '</h' . ($n + 1) . '>'; continue; }
        if (preg_match('/^(-{3,}|\*{3,})$/', $t)) { $close(); $para = false; $out .= '<hr class="b-hr">'; continue; }
        $close();
        if ($t === '') { if ($para) $out .= '<br>'; continue; } // 빈 줄: 글 사이면 한 줄 띄움
        $out .= ($para ? '<br>' : '') . body_inline($line);
        $para = true;
    }
    if ($html !== null) $out .= body_html_clean(implode("\n", $html));
    if ($colBuf !== null) { $colBuf[] = '[/cols]'; return $out . body_blocks(implode("\n", array_merge(['[cols=' . implode(':', $ratio) . ']'], $colBuf)), $images, $cols); }
    $close();
    return $out;
}

/** 이미지 줄의 꾸밈 (w=10~100 너비 %, a=정렬) → ['w' => int|null, 'a' => string] */
function body_img_opts(string $s): array
{
    $o = ['w' => null, 'a' => 'center', 'r' => null];
    if (preg_match('/\bw=(\d{1,3})\b/', $s, $m)) $o['w'] = max(10, min(100, (int)$m[1]));
    if (preg_match('/\br=(\d{2,3})\b/', $s, $m)) $o['r'] = max(10, min(400, (int)$m[1]));
    if (preg_match('/\ba=(center|left|right|wl|wr)\b/', $s, $m)) $o['a'] = $m[1];
    return $o;
}

function body_figure(array $im, array $o = []): string
{
    $a = $o['a'] ?? 'center';
    $style = !empty($o['w']) ? ' style="width:' . (int)$o['w'] . '%"' : '';
    // 세로 비율을 정했으면 그 틀을 그림이 채움 (cover)
    $fit = !empty($o['r']) ? ' style="aspect-ratio:100/' . (int)$o['r'] . ';object-fit:cover;width:100%"' : '';
    // 폭을 정해도(w%) 원본보다 크게 늘리지 않음 (작은 그림이 흐려지지 않게) — 원본 가로를 아는 그림만
    if ($fit === '' && !empty($im['w'])) $fit = ' style="max-width:min(100%,' . (int)$im['w'] . 'px)"';
    // 보이는 그림은 썸네일, 누르면 원본 (data-zoom)
    return '<figure class="pimg al-' . $a . '"' . $style . '><img src="' . h(img_thumb($im['src'], (int)($im['w'] ?? 0), (int)($im['h'] ?? 0))) . '" alt="" loading="lazy"' . (!empty($im['w']) ? ' width="' . (int)$im['w'] . '" height="' . (int)$im['h'] . '"' : '') . $fit . ' data-zoom="' . h($im['src']) . '"></figure>';
}

/** 이미지 묶음: 1장 크게, 2장 반반, 3장 큰 것 하나 + 작은 둘, 4장 2×2, 그 이상은 격자 */
function body_gallery(array $pick): string
{
    if (!$pick) return '';
    if (count($pick) === 1) return body_figure($pick[0]);
    $n = count($pick);
    $h = '<div class="b-imgs n' . min($n, 5) . '">';
    foreach ($pick as $im) $h .= '<img src="' . h(img_thumb($im['src'], (int)($im['w'] ?? 0), (int)($im['h'] ?? 0))) . '" alt="" loading="lazy" data-zoom="' . h($im['src']) . '">';
    return $h . '</div>';
}

/** 글자 단위 표기 → HTML (이스케이프한 뒤 바꿈) */
function body_inline(string $s): string
{
    $s = h($s);
    // 마크다운 글자 표기: **굵게** ~~취소선~~ (주소 링크보다 먼저 — 주소 안에서 짝이 맞지 않게)
    $s = preg_replace('~\*\*(?=\S)(.+?)(?<=\S)\*\*~u', '<strong>$1</strong>', $s);
    $s = preg_replace('/~~(?=\S)(.+?)(?<=\S)~~/u', '<s>$1</s>', $s);
    $s = preg_replace('/==(?=\S)(.+?)(?<=\S)==/u', '<mark class="b-hl">$1</mark>', $s);   // ==형광펜==
    // 주소 자동 링크 (이미 이스케이프되어 " 가 없음)
    $s = preg_replace('~(?<![="\w])(https://[^\s<]{3,300})~u', '<a href="$1" rel="nofollow noopener" target="_blank">$1</a>', $s);
    // 이모티콘 [emo:id]
    if (str_contains($s, '[emo:')) $s = preg_replace_callback('~\[emo:([a-f0-9]{12})\]~', function ($m) {
        $e = emo_map()[$m[1]] ?? null;
        return $e ? '<img class="b-emo b-emo-' . $e['size'] . '" src="' . h($e['src']) . '" alt="" loading="lazy">' : '';
    }, $s);
    // 겹친 표기: 안쪽(같은 표기가 다시 열리지 않는 것)부터 차례로 → [font=a]…[font=b]…[/font]…[/font] 도 짝이 맞음
    // 밑줄 효과: [hl] 형광펜 · [u2] 빨간 두 줄 · [pa] ( 괄호 ) · [sq] [ 대괄호 ] — 괄호 둘은 포인트색 펜 그림 (글자 폭을 차지하지 않음)
    $pairs = ['b' => 'strong', 'i' => 'em', 'u' => 'u', 's' => 's', 'hl' => 'mark class="b-hl"', 'u2' => 'span class="b-u2"', 'pa' => 'span class="b-pa"', 'sq' => 'span class="b-sq"'];
    for ($k = 0; $k < 8; $k++) {
        $before = $s;
        foreach ($pairs as $tag => $el) $s = preg_replace('~\[' . $tag . '\]((?:(?!\[' . $tag . '\]).)*?)\[/' . $tag . '\]~su', "<$el>$1</" . strtok($el, ' ') . '>', $s);
        $s = preg_replace_callback('~\[font=([a-z0-9_:\-]{1,40})\]((?:(?!\[font=).)*?)\[/font\]~su', function ($m) {
            $f = font_library()[$m[1]] ?? null;
            if (!$f || !font_name_ok((string)$f['family'])) return $m[2];
            body_font_css($m[1]);
            // 글꼴에 없는 글자(영문 글꼴의 한글 등)는 본문 글꼴로. inherit 는 목록 안에 쓸 수 없어 선언 전체가 무시되므로 변수로
            return '<span class="b-font" style="font-family:&quot;' . $f['family'] . '&quot;,var(--f-sans)">' . $m[2] . '</span>';
        }, $s);
        if ($s === $before) break;
    }
    return $s;
}

/**
 * 본문에서 쓴 글꼴의 CSS. 인자 있으면 기록만, 없으면 아직 내보내지 않은 것을 <link>/<style> 로 돌려줌
 * (한 화면에서 한 번씩만)
 */
function body_font_css(?string $id = null): string
{
    static $want = [], $done = [];
    if ($id !== null) { $want[$id] = true; return ''; }
    $h = ''; $faces = '';
    foreach (array_keys($want) as $fid) {
        if (isset($done[$fid])) continue;
        $done[$fid] = true;
        $f = font_library()[$fid] ?? null;
        if (!$f) continue;
        if ($f['source'] === 'bundle') $h .= '<link rel="stylesheet" href="' . h(asset_url($f['css'])) . '">';
        elseif ($f['source'] === 'folder') foreach ($f['faces'] as $fc) $faces .= '@font-face{font-family:"' . $f['family'] . '";src:url("' . $fc['url'] . '");font-weight:' . $fc['weight'] . ';font-display:swap}';
        else { [$l, $ff] = font_url_assets([$fid]); foreach ($l as $u) $h .= '<link rel="stylesheet" href="' . h($u) . '">'; $faces .= $ff; }
    }
    return $h . ($faces !== '' ? '<style>' . $faces . '</style>' : '');
}

/** 지금 그리는 본문이 HTML 작성 권한이 있는 사람의 글인지 (render_body 가 정하고 body_html_clean 이 봄) */
function body_raw(?bool $set = null): bool
{
    static $on = false;
    if ($set !== null) $on = $set;
    return $on;
}

/** 글쓴이의 지금 등급이 그 게시판의 'HTML 작성' 등급 이상인지 (손님 글은 0) */
function post_html_ok(array $r, array $opt): bool
{
    static $lv = [];
    $need = (int)($opt['html_level'] ?? LV_ADMIN);
    if ($need <= 0) return true;
    $uid = (int)($r['user_id'] ?? 0);
    if (!$uid) return false;
    if (!isset($lv[$uid])) { $u = q1('SELECT level, is_banned FROM {users} WHERE id = ?', [$uid]); $lv[$uid] = $u && !(int)$u['is_banned'] ? (int)$u['level'] : 0; }
    return $lv[$uid] >= $need;
}

/** https 주소만 (따옴표 · 공백 · 꺾쇠 없이) */
function body_https_ok(string $v): bool
{
    return (bool)preg_match('~^https://[^\s"\'<>]{3,1000}$~i', $v);
}

/** 유튜브 주소(embed · watch · youtu.be · shorts) → 개인정보 보호 모드 embed 주소. 아니면 null */
function body_youtube_embed(string $src): ?string
{
    if (!preg_match('~^https?://(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com/(?:embed/|shorts/|watch\?(?:.*&)?v=)|youtu\.be/)([A-Za-z0-9_-]{11})~', $src, $m)) return null;
    $q = [];
    parse_str((string)parse_url(html_entity_decode($src), PHP_URL_QUERY), $p);
    $t = $p['start'] ?? $p['t'] ?? '';
    if (is_string($t) && preg_match('/^(\d{1,6})s?$/', $t, $tm)) $q['start'] = $tm[1];
    if (isset($p['list']) && is_string($p['list']) && preg_match('/^[A-Za-z0-9_-]{10,64}$/', $p['list'])) $q['list'] = $p['list'];
    return 'https://www.youtube-nocookie.com/embed/' . $m[1] . ($q ? '?' . http_build_query($q) : '');
}

/** [html] 블록: 허용한 태그·속성만 남기고 나머지는 글자로 (DOM 이 없으면 전부 글자로) */
function body_html_clean(string $src): string
{
    if (!class_exists('DOMDocument')) return nl2br(h($src));
    $allow = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'small', 'sub', 'sup', 'mark', 'span', 'div', 'h2', 'h3', 'h4', 'ul', 'ol', 'li',
              'blockquote', 'hr', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'code', 'pre', 'figure', 'figcaption', 'ruby', 'rt'];
    $styleOk = ['color', 'background-color', 'text-align', 'font-weight', 'font-style', 'font-size', 'font-family', 'text-decoration', 'letter-spacing', 'line-height', 'margin', 'padding', 'border', 'border-radius', 'width', 'max-width', 'opacity'];
    $doc = new DOMDocument();
    $prev = libxml_use_internal_errors(true);
    $doc->loadHTML('<?xml encoding="UTF-8"><div id="__r">' . $src . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD | LIBXML_NONET);
    libxml_clear_errors(); libxml_use_internal_errors($prev);
    $root = $doc->getElementById('__r');
    if (!$root) return nl2br(h($src));
    $raw = body_raw();
    $walk = function (DOMNode $n) use (&$walk, $allow, $styleOk, $doc, $raw) {
        for ($c = $n->firstChild; $c; $c = $next) {
            $next = $c->nextSibling;
            if ($c instanceof DOMComment || $c instanceof DOMProcessingInstruction) { $n->removeChild($c); continue; }
            if (!($c instanceof DOMElement)) continue;
            $tag = strtolower($c->nodeName);
            // 유튜브 영상 iframe 만: 붙여 넣은 속성은 버리고 영상 ID · 시작 시각 · 재생 목록만 뽑아 우리가 만든 플레이어로 (그 밖의 iframe 은 아래에서 지움)
            if ($raw && in_array($tag, ['iframe', 'video', 'audio', 'source'], true)) {
                // HTML 작성 권한이 있는 글: 그대로 살리되 주소는 https 만, 속성은 정해 둔 것만 (on… 이벤트 · javascript: 등은 지움)
                $okA = ['iframe' => ['src', 'width', 'height', 'title', 'allow', 'allowfullscreen', 'frameborder', 'referrerpolicy', 'loading', 'style', 'scrolling'],
                        'video' => ['src', 'width', 'height', 'controls', 'loop', 'muted', 'playsinline', 'poster', 'preload', 'style'],
                        'audio' => ['src', 'controls', 'loop', 'muted', 'preload'], 'source' => ['src', 'type']][$tag];
                foreach (iterator_to_array($c->attributes) as $a) {
                    $an = strtolower($a->nodeName); $v = trim($a->nodeValue);
                    if (!in_array($an, $okA, true) || (in_array($an, ['src', 'poster'], true) && !body_https_ok($v))
                        || ($an === 'style' && preg_match('/url|expression|javascript|@|\\\\|<|>/i', $v)) || strlen($v) > 1000) $c->removeAttribute($a->nodeName);
                }
                if ($tag === 'iframe') {
                    if (!$c->hasAttribute('src')) { $n->removeChild($c); continue; }
                    $c->setAttribute('loading', 'lazy');
                    $c->setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation allow-forms');   // 이 사이트를 건드리지 못하게 (위 창 이동 막음)
                }
                $walk($c);
                continue;
            }
            if ($tag === 'iframe' && ($yt = body_youtube_embed((string)$c->getAttribute('src')))) {
                $box = $doc->createElement('div');
                $box->setAttribute('class', 'b-video');
                $f = $doc->createElement('iframe');
                foreach (['src' => $yt, 'title' => 'YouTube 영상', 'loading' => 'lazy', 'referrerpolicy' => 'strict-origin-when-cross-origin',
                          'allow' => 'encrypted-media; picture-in-picture; fullscreen', 'allowfullscreen' => ''] as $k => $v) $f->setAttribute($k, $v);
                $box->appendChild($f);
                $n->replaceChild($box, $c);
                continue;
            }
            if (!in_array($tag, $allow, true)) {
                if (in_array($tag, ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'svg', 'math', 'link', 'meta', 'base'], true)) { $n->removeChild($c); continue; }
                // 모르는 태그는 껍데기만 벗기고 안의 내용은 살림
                $walk($c);
                while ($c->firstChild) $n->insertBefore($c->firstChild, $c);
                $n->removeChild($c);
                continue;
            }
            foreach (iterator_to_array($c->attributes) as $a) {
                $an = strtolower($a->nodeName); $v = trim($a->nodeValue);
                $keep = false;
                if ($an === 'href' && $tag === 'a') $keep = preg_match('~^(https?://|\./\?|#)~i', $v) && !preg_match('~[\s"\'<>]~', $v);
                elseif ($an === 'src' && $tag === 'img') $keep = post_img_ok($v);
                elseif (in_array($an, ['alt', 'title', 'colspan', 'rowspan', 'width', 'height', 'open'], true)) $keep = strlen($v) <= 200;
                elseif ($an === 'style') {
                    $clean = [];
                    foreach (explode(';', $v) as $decl) {
                        if (!preg_match('/^\s*([a-z\-]+)\s*:\s*([^;]+?)\s*$/i', $decl, $m)) continue;
                        $prop = strtolower($m[1]); $val = $m[2];
                        if (in_array($prop, $styleOk, true) && !preg_match('/url|expression|javascript|@|\\\\|<|>/i', $val)) $clean[] = "$prop:$val";
                    }
                    if ($clean) { $c->setAttribute('style', implode(';', $clean)); continue; }
                }
                if (!$keep) $c->removeAttribute($a->nodeName);
            }
            if ($tag === 'a') { $c->setAttribute('rel', 'nofollow noopener'); $c->setAttribute('target', '_blank'); }
            if ($tag === 'img') { $c->setAttribute('loading', 'lazy'); if (!$c->hasAttribute('src')) { $n->removeChild($c); continue; } }
            $walk($c);
        }
    };
    $walk($root);
    $out = '';
    foreach ($root->childNodes as $c) $out .= $doc->saveHTML($c);
    return '<div class="b-html">' . $out . '</div>';
}

/** 본문에 [img:n] · [imgs:…] 로 이미 들어간 이미지 번호들 (나머지만 아래에 모아서 보여 주려고) */
function body_image_refs(string $text): array
{
    $out = [];
    preg_match_all('/^\s*\[img:(\d{1,2})(?:\s+[wa]=[a-z0-9]{1,6}){0,2}\]\s*$/m', $text, $m);
    foreach ($m[1] as $n) $out[] = (int)$n;
    preg_match_all('/^\s*\[imgs:([\d,\s]{1,80})\]\s*$/m', $text, $m);
    foreach ($m[1] as $list) foreach (preg_split('/[,\s]+/', trim($list)) as $n) if ($n !== '') $out[] = (int)$n;
    return array_values(array_unique($out));
}

/** 목록·요약용: 표기를 지운 글 */
function body_plain(string $text, bool $keepMarks = false): string
{
    // $keepMarks: 밑줄 효과 [hl] [u2] [pa] [sq] 는 남김 (목록 발췌에서 그 효과를 그대로 보이려고)
    $tags = 'b|i|u|s' . ($keepMarks ? '' : '|hl|u2|pa|sq');
    $t = preg_replace('~\[(?:/?(?:' . $tags . '|font(?:=[a-z0-9_:\-]+)?|fold(?:=[^\]]*)?|html|cols(?:=[^\]]*)?|col)|imgs?:[^\]]*|emo:[a-f0-9]{12})\]~u', '', $text);
    $t = preg_replace('/^\s*(?:#{1,3}\s+|[-*•]\s+|\d{1,3}[.)]\s+|>\s?)/mu', '', (string)$t);   // 줄 머리 표기 (제목 · 목록 · 인용)
    $t = preg_replace('/^\s*(?:-{3,}|\*{3,})\s*$/mu', '', (string)$t);                          // 구분선
    $t = preg_replace('/\*\*(?=\S)(.+?)(?<=\S)\*\*|~~(?=\S)(.+?)(?<=\S)~~/u', '$1$2', (string)$t);
    $t = preg_replace('/==(?=\S)(.+?)(?<=\S)==/u', $keepMarks ? '[hl]$1[/hl]' : '$1', (string)$t);
    return (string)preg_replace('~<[^>]*>~', '', (string)$t);
}

/** 글자만 남긴 발췌 HTML: 밑줄 효과(형광펜 · 빨간 두 줄 · 괄호 · 대괄호)는 그대로 — 긴 글 목록 맨 위 글 */
function excerpt_html(string $text, int $len = 140): string
{
    $t = trim((string)preg_replace('/\s+/u', ' ', body_plain(mb_substr($text, 0, $len * 6), true)));
    // 보이는 글자 수로 자름 (표기는 세지 않음)
    $out = ''; $n = 0;
    foreach (preg_split('~(\[/?(?:hl|u2|pa|sq)\])~u', $t, -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY) as $part) {
        if (preg_match('~^\[/?(?:hl|u2|pa|sq)\]$~', $part)) { $out .= $part; continue; }
        $left = $len - $n;
        if ($left <= 0) break;
        $cut = mb_substr($part, 0, $left);
        $out .= $cut; $n += mb_strlen($cut);
        if (mb_strlen($part) > $left) { $out .= '…'; break; }
    }
    $s = h($out);
    $map = ['hl' => 'mark class="b-hl"', 'u2' => 'span class="b-u2"', 'pa' => 'span class="b-pa"', 'sq' => 'span class="b-sq"'];
    for ($k = 0; $k < 4; $k++) foreach ($map as $tag => $el) $s = preg_replace('~\[' . $tag . '\]((?:(?!\[' . $tag . '\]).)*?)\[/' . $tag . '\]~su', "<$el>$1</" . strtok($el, ' ') . '>', $s);
    return (string)preg_replace('~\[/?(?:hl|u2|pa|sq)\]~', '', $s);   // 잘려서 짝이 없는 표기
}
