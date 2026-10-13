<?php
defined('APP') || exit;

/**
 * 게시판 유형 — 게시판 팩(kind=board)이 정함. 기본 6유형은 assets/packs/base-boards (BBS · 갤러리 · 로드비 · 아티클 · 카드스티커 · 캐릭터).
 * 화면은 유형마다 폴더: boards/<유형>/ list.html · post.html · style.css · script.js — 스킨에 있으면 스킨 것, 없으면 팩 것 (core/packs.php board_types)
 * (없는 파일은 boards/bbs/ 것을 씀. 유형 CSS·JS 는 그 유형 화면에서만 불러옴)
 * 글 이미지: posts.images = [{src, w, h}] (올린 파일 또는 https 주소), 추가 정보: posts.meta = {…}
 */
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
        // 로드비: 원본 가로가 '큰 그림 가로 기준' 이상인 그림은 가로를 꽉 채우고, 그보다 작으면 '옆 그림 가로' 폭으로 왼쪽에 붙고 본문은 오른쪽
        'tl_big' => clamp((int)($o['tl_big'] ?? 600), 100, 4000),
        'tl_side' => clamp((int)($o['tl_side'] ?? 220), 80, 480),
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
        'tl_big' => (int)($in['tl_big'] ?? 600), 'tl_side' => (int)($in['tl_side'] ?? 220),
    ], JSON_UNESCAPED_UNICODE);
}

function board_type(array $b): string
{
    return isset(board_types()[$b['type'] ?? '']) ? $b['type'] : 'bbs';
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
        foreach ($f['name'] as $i => $name) {
            $im = post_image_store(['name' => $name, 'tmp_name' => $f['tmp_name'][$i] ?? '', 'error' => $f['error'][$i] ?? UPLOAD_ERR_NO_FILE, 'size' => $f['size'][$i] ?? 0], $opt, $error);
            if ($error) return $out;
            if ($im) $out[] = $im;
        }
    }
    if (count($out) > $opt['img_max']) { $error = "이미지는 {$opt['img_max']}장까지 넣을 수 있습니다."; return array_slice($out, 0, $opt['img_max']); }
    return $out;
}

/** 올린 그림 한 장 저장 → ['src','w','h'] (파일이 없으면 null, 문제가 있으면 $error) — 글쓰기 · 캐릭터 시트 공용 */
function post_image_store(array $f, array $opt, ?string &$error): ?array
{
    $error = null;
    $name = str_opt((string)($f['name'] ?? ''), 60);
    $err = $f['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($err === UPLOAD_ERR_NO_FILE) return null;
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) { $error = "'$name' 이(가) 너무 큽니다."; return null; }
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file((string)$f['tmp_name'])) { $error = "'$name' 을(를) 올리지 못했습니다."; return null; }
    if ($f['size'] > $opt['img_kb'] * 1024) { $error = "'$name' 은(는) {$opt['img_kb']}KB 를 넘습니다."; return null; }
    $info = @getimagesize($f['tmp_name']);
    $ext = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp'][$info[2] ?? 0] ?? null;
    if (!$ext) { $error = "'$name' 은(는) PNG·JPG·GIF·WebP 그림이 아닙니다."; return null; }
    $dir = ROOT . '/assets/uploads/post/' . date('Ym');
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) { $error = 'assets/uploads 폴더에 쓸 수 없습니다. 권한(707)을 확인해 주십시오.'; return null; }
    $ht = ROOT . '/assets/uploads/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .phar .cgi .pl\n<FilesMatch \"\\.(php\\d?|phtml|phar|cgi|pl)$\">\n  Require all denied\n</FilesMatch>\n");
    $file = bin2hex(random_bytes(6)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], "$dir/$file")) { $error = '파일을 저장하지 못했습니다.'; return null; }
    return ['src' => 'assets/uploads/post/' . date('Ym') . '/' . $file, 'w' => (int)$info[0], 'h' => (int)$info[1]];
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

