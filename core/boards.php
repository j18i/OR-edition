<?php
defined('APP') || exit;

/**
 * 게시판 유형 — BBS · 갤러리 · 로드비(타임라인) · 아티클 · 카드스티커 · 캐릭터.
 * 화면은 유형마다 폴더로 나뉨: skins/<스킨>/boards/<유형>/ list.html · post.html · style.css · script.js
 * (없는 파일은 boards/bbs/ 것을 씀. 유형 CSS·JS 는 그 유형 화면에서만 불러옴)
 * 글 이미지: posts.images = [{src, w, h}] (올린 파일 또는 https 주소), 추가 정보: posts.meta = {…}
 */
const BOARD_TYPES = [
    'bbs'       => ['BBS', 'list-dashes', '번호·제목·글쓴이가 줄지어 나오는 표 목록'],
    'gallery'   => ['갤러리', 'images-square', '이미지 중심. 틈 없이 쌓기(메이슨리) 또는 슬라이드'],
    'timeline'  => ['로드비', 'chats-teardrop', '글이 흐르듯 이어지고 그 자리에서 읽음 (타임라인)'],
    'article'   => ['아티클', 'newspaper', '잡지처럼 큰 대표 글과 칼럼'],
    'card'      => ['카드스티커', 'sticker', '글마다 다른 모양의 스티커 카드'],
    'character' => ['캐릭터', 'user-circle', '모바일 게임 메인 화면처럼 캐릭터(OC) 소개'],
];
const CARD_STYLES = ['ticket' => '티켓', 'label' => '라벨', 'round' => '동그라미', 'receipt' => '영수증', 'polaroid' => '폴라로이드', 'note' => '메모지', 'tag' => '꼬리표', 'stamp' => '우표'];
const CARD_TONES = ['point' => '메인 포인트', 'sub' => '서브 포인트', 'paper' => '종이', 'ink' => '먹색'];

/** 게시판 옵션 (유형에 따라 쓰는 것만) */
function board_opt(array $b): array
{
    $o = json_decode((string)($b['opt'] ?? ''), true);
    $o = is_array($o) ? $o : [];
    $fields = [];
    foreach ((array)($o['fields'] ?? [['k' => 'age', 'l' => '나이'], ['k' => 'height', 'l' => '키'], ['k' => 'birthday', 'l' => '생일']]) as $f) {
        if (is_array($f) && isset($f['k'], $f['l']) && preg_match('/^[a-z0-9_]{1,20}$/', (string)$f['k'])) $fields[] = ['k' => (string)$f['k'], 'l' => mb_substr((string)$f['l'], 0, 20)];
    }
    return [
        'mode' => in_array($o['mode'] ?? '', ['masonry', 'slide'], true) ? $o['mode'] : 'masonry',
        'cols' => clamp((int)($o['cols'] ?? 3), 2, 6),
        'img' => isset($o['img']) ? (bool)$o['img'] : true,
        'img_max' => clamp((int)($o['img_max'] ?? 10), 1, 30),
        'img_kb' => clamp((int)($o['img_kb'] ?? 4096), 100, 20480),
        'fields' => array_slice($fields, 0, 12),
    ];
}

/** 관리자 폼 → 옵션 JSON */
function board_opt_from_post(): string
{
    $in = $_POST['bo'] ?? [];
    $in = is_array($in) ? $in : [];
    $fields = [];
    $n = 0;
    foreach (preg_split('/\r?\n/', (string)($in['fields'] ?? '')) as $line) {
        $line = trim($line);
        if ($line === '') continue;
        $fields[] = ['k' => 'f' . (++$n), 'l' => mb_substr($line, 0, 20)];
    }
    return json_encode([
        'mode' => $in['mode'] ?? 'masonry', 'cols' => (int)($in['cols'] ?? 3), 'img' => isset($in['img']),
        'img_max' => (int)($in['img_max'] ?? 10), 'img_kb' => (int)($in['img_kb'] ?? 4096), 'fields' => $fields,
    ], JSON_UNESCAPED_UNICODE);
}

function board_type(array $b): string
{
    return isset(BOARD_TYPES[$b['type'] ?? '']) ? $b['type'] : 'bbs';
}

/** 이미지 주소 검사: 우리 업로드 폴더 또는 https */
function post_img_ok(string $s): bool
{
    return (bool)preg_match('~^assets/uploads/post/\d{6}/[a-f0-9]{12}\.(png|jpe?g|gif|webp)$~', $s) || (strlen($s) <= 500 && (bool)preg_match('~^https://[^\s"\'<>()\\\\]+$~', $s));
}

function post_images(array $p): array
{
    $list = json_decode((string)($p['images'] ?? ''), true);
    $out = [];
    foreach (is_array($list) ? $list : [] as $i) {
        if (is_array($i) && isset($i['src']) && post_img_ok((string)$i['src'])) {
            $out[] = ['src' => (string)$i['src'], 'w' => (int)($i['w'] ?? 0), 'h' => (int)($i['h'] ?? 0)];
        }
    }
    return $out;
}

function post_meta(array $p): array
{
    $m = json_decode((string)($p['meta'] ?? ''), true);
    return is_array($m) ? $m : [];
}

/** 이미지 목록 → 템플릿용 (번호·비율) */
function images_ctx(array $imgs): array
{
    $out = [];
    foreach ($imgs as $i => $im) {
        $out[] = ['src' => $im['src'], 'no' => $i + 1, 'w' => $im['w'], 'h' => $im['h'],
                  'ratio' => $im['w'] && $im['h'] ? round($im['w'] / $im['h'], 3) : 1, 'wide' => $im['w'] > $im['h'] * 1.2];
    }
    return $out;
}

/**
 * 글쓰기 폼 → 이미지 목록. 남길 기존 이미지 + 새로 올린 파일 + 주소.
 * 개수·용량은 게시판 옵션을 따름. 문제가 있으면 FormError 대신 문자열 오류를 돌려줌.
 */
function post_images_from_input(array $opt, array $existing, ?string &$error): array
{
    $error = null;
    $keep = array_map('intval', (array)($_POST['img_keep'] ?? []));
    $out = [];
    foreach ($existing as $i => $im) if (in_array($i, $keep, true)) $out[] = $im;
    if (!$opt['img']) return $out;

    // 주소
    foreach (preg_split('/\s+/', trim((string)($_POST['img_urls'] ?? ''))) as $u) {
        if ($u === '') continue;
        if (!post_img_ok($u)) { $error = '이미지 주소는 https:// 로 시작해야 합니다: ' . mb_substr($u, 0, 60); return $out; }
        $out[] = ['src' => $u, 'w' => 0, 'h' => 0];
    }
    // 파일
    $f = $_FILES['img_files'] ?? null;
    if ($f && is_array($f['name'] ?? null)) {
        $types = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp'];
        foreach ($f['name'] as $i => $name) {
            $err = $f['error'][$i] ?? UPLOAD_ERR_NO_FILE;
            if ($err === UPLOAD_ERR_NO_FILE) continue;
            if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) { $error = "'$name' 이(가) 너무 큽니다."; return $out; }
            if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'][$i])) { $error = "'$name' 을(를) 올리지 못했습니다."; return $out; }
            if ($f['size'][$i] > $opt['img_kb'] * 1024) { $error = "'$name' 은(는) {$opt['img_kb']}KB 를 넘습니다."; return $out; }
            $info = @getimagesize($f['tmp_name'][$i]);
            $ext = $types[$info[2] ?? 0] ?? null;
            if (!$ext) { $error = "'$name' 은(는) PNG·JPG·GIF·WebP 그림이 아닙니다."; return $out; }
            $dir = ROOT . '/assets/uploads/post/' . date('Ym');
            if (!is_dir($dir) && !@mkdir($dir, 0755, true)) { $error = 'assets/uploads 폴더에 쓸 수 없습니다. 권한(707)을 확인해 주세요.'; return $out; }
            $ht = ROOT . '/assets/uploads/.htaccess';
            if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .phar .cgi .pl\n<FilesMatch \"\\.(php\\d?|phtml|phar|cgi|pl)$\">\n  Require all denied\n</FilesMatch>\n");
            $file = bin2hex(random_bytes(6)) . '.' . $ext;
            if (!move_uploaded_file($f['tmp_name'][$i], "$dir/$file")) { $error = '파일을 저장하지 못했습니다.'; return $out; }
            $out[] = ['src' => 'assets/uploads/post/' . date('Ym') . '/' . $file, 'w' => (int)$info[0], 'h' => (int)$info[1]];
        }
    }
    if (count($out) > $opt['img_max']) { $error = "이미지는 {$opt['img_max']}장까지 넣을 수 있습니다."; return array_slice($out, 0, $opt['img_max']); }
    return $out;
}

/** 지운 이미지 파일 정리 (우리 폴더의 것만) */
function post_images_cleanup(array $before, array $after): void
{
    $keep = array_column($after, 'src');
    foreach ($before as $im) {
        if (!in_array($im['src'], $keep, true) && strpos($im['src'], 'assets/uploads/post/') === 0) @unlink(ROOT . '/' . $im['src']);
    }
}

/** 글쓰기 폼 → 추가 정보 (카드 모양, 캐릭터 항목 등) */
function post_meta_from_input(string $type, array $opt): array
{
    $m = [];
    if ($type === 'card') {
        $m['style'] = isset(CARD_STYLES[$_POST['card_style'] ?? '']) ? $_POST['card_style'] : 'auto';
        $m['tone'] = isset(CARD_TONES[$_POST['card_tone'] ?? '']) ? $_POST['card_tone'] : 'auto';
    }
    if ($type === 'character') {
        $m['sub'] = mb_substr(input('ch_sub'), 0, 60);
        $m['quotes'] = array_values(array_filter(array_map(fn($l) => mb_substr(trim($l), 0, 200), preg_split('/\r?\n/', (string)($_POST['ch_quotes'] ?? ''))), fn($l) => $l !== ''));
        $m['quotes'] = array_slice($m['quotes'], 0, 20);
        $m['tags'] = array_slice(array_values(array_filter(array_map(fn($t) => mb_substr(trim($t), 0, 20), explode(',', (string)($_POST['ch_tags'] ?? ''))), fn($t) => $t !== '')), 0, 12);
        $m['stand'] = clamp((int)($_POST['ch_stand'] ?? 1), 1, 30);
        $m['face'] = clamp((int)($_POST['ch_face'] ?? 2), 1, 30);
        $m['color'] = design_hex((string)($_POST['ch_color'] ?? '')) ?? '';
        $fields = [];
        $in = (array)($_POST['ch_f'] ?? []);
        foreach ($opt['fields'] as $f) $fields[$f['k']] = mb_substr(trim((string)($in[$f['k']] ?? '')), 0, 60);
        $m['fields'] = $fields;
    }
    return $m;
}

/** 카드스티커: 글마다 모양·색·기울기 (직접 고른 게 없으면 글 번호로 정해짐 → 새로고침해도 같음) */
function card_look(int $id, array $meta): array
{
    $styles = array_keys(CARD_STYLES);
    $tones = array_keys(CARD_TONES);
    $style = isset(CARD_STYLES[$meta['style'] ?? '']) ? $meta['style'] : $styles[($id * 7 + 3) % count($styles)];
    $tone = isset(CARD_TONES[$meta['tone'] ?? '']) ? $meta['tone'] : $tones[($id * 5 + 1) % count($tones)];
    return ['style' => $style, 'tone' => $tone, 'rot' => (($id * 37) % 9) - 4, 'code' => sprintf('%03d', $id % 1000)];
}

/** 캐릭터 한 명 → 화면용 */
function character_ctx(array $p, array $opt, bool $full): array
{
    $m = post_meta($p);
    $imgs = post_images($p);
    $stand = $imgs[($m['stand'] ?? 1) - 1] ?? $imgs[0] ?? null;
    $face = $imgs[($m['face'] ?? 2) - 1] ?? $stand;
    $fields = [];
    foreach ($opt['fields'] as $f) {
        $v = (string)($m['fields'][$f['k']] ?? '');
        if ($v !== '') $fields[] = ['label' => $f['l'], 'value' => $v];
    }
    $c = [
        'id' => (int)$p['id'], 'name' => $p['title'], 'sub' => (string)($m['sub'] ?? ''),
        'quotes' => array_map(fn($q) => ['q' => $q], $m['quotes'] ?? []) ?: [['q' => '…']],
        'tags' => array_map(fn($t) => ['t' => $t], $m['tags'] ?? []), 'fields' => $fields,
        'stand' => $stand['src'] ?? '', 'face' => $face['src'] ?? '', 'color' => (string)($m['color'] ?? '') ?: 'var(--point)',
        'url' => url('post', ['id' => $p['id']]), 'excerpt' => $p['excerpt'],
    ];
    if ($full) $c['intro'] = render_body(content_load((int)$p['id']), $imgs);
    return $c;
}
