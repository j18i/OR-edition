<?php
defined('APP') || exit;

/**
 * 게시판 유형 — 게시판 팩(kind=board)이 정함. 기본 5유형은 assets/packs/base-boards (BBS · 갤러리 · 로드비 · 아티클 · 짧은 글).
 * 화면은 유형마다 폴더: boards/<유형>/ list.html · post.html · style.css · script.js — 스킨에 있으면 스킨 것, 없으면 팩 것 (core/packs.php board_types)
 * (없는 파일은 boards/bbs/ 것을 씀. 유형 CSS·JS 는 그 유형 화면에서만 불러옴)
 * 글 이미지: posts.images = [{src, w, h}] (올린 파일 또는 https 주소), 추가 정보: posts.meta = {…}
 */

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
        'img_kb' => clamp((int)($o['img_kb'] ?? 4096), 100, 204800),   // 한 장 최대 (KB · 200MB 까지). 실제로는 서버 한도(upload_max_filesize)도 넘을 수 없음
        'fields' => array_slice($fields, 0, 12),
        // 로드비: 원본 가로가 '큰 그림 가로 기준' 이상인 그림은 가로를 꽉 채우고, 그보다 작으면 '옆 그림 가로' 폭으로 왼쪽에 붙고 본문은 오른쪽
        'tl_big' => clamp((int)($o['tl_big'] ?? 600), 100, 4000),
        // 이 게시판만 다른 글꼴 (디자인의 역할 × 언어 글꼴과 같은 구조, 비운 역할은 사이트 글꼴)
        'font' => ['on' => !empty($o['font']['on']), 'order' => in_array($o['font']['order'] ?? '', ['en-ja-ko', 'en-ko-ja'], true) ? $o['font']['order'] : 'en-ja-ko',
                   'roles' => font_roles_clean($o['font']['roles'] ?? [])],
        'tl_side' => clamp((int)($o['tl_side'] ?? 220), 80, 480),
        // HTML 작성: 이 등급 이상이 쓴 글의 [html] 은 iframe · video · audio 를 살림 (아래 등급의 글은 유튜브만 플레이어로, 나머지는 지움)
        'html_level' => clamp((int)($o['html_level'] ?? LV_ADMIN), 0, LV_ADMIN),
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
        'img_max' => (int)($in['img_max'] ?? 10), 'img_kb' => isset($in['img_mb']) ? (int)round((float)$in['img_mb'] * 1024) : (int)($in['img_kb'] ?? 4096), 'fields' => $fields,
        'tl_big' => (int)($in['tl_big'] ?? 600), 'tl_side' => (int)($in['tl_side'] ?? 220), 'html_level' => (int)($in['html_level'] ?? LV_ADMIN),
        'font' => ['on' => isset($in['font_on']), 'order' => (string)($in['font_order'] ?? ''), 'roles' => font_roles_clean($in['font'] ?? [])],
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
            $im = ['src' => (string)$i['src'], 'w' => (int)($i['w'] ?? 0), 'h' => (int)($i['h'] ?? 0)];
            // 갤러리: 한 장마다 이미지 제목 · 설명 (비워도 됨)
            if (($i['t'] ?? '') !== '') $im['t'] = (string)$i['t'];
            if (($i['d'] ?? '') !== '') $im['d'] = (string)$i['d'];
            $out[] = $im;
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
        $out[] = ['src' => $im['src'], 'thumb' => img_thumb($im['src'], $im['w'], $im['h']), 'no' => $i + 1, 'w' => $im['w'], 'h' => $im['h'],
                  't' => (string)($im['t'] ?? ''), 'd' => (string)($im['d'] ?? ''), 'cap' => ($im['t'] ?? '') !== '' || ($im['d'] ?? '') !== '',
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
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) { $error = "'$name' 이(가) 이 서버가 받는 한 장 크기(" . fmt_mb(upload_limits()[0]) . ')를 넘습니다.'; return null; }
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file((string)$f['tmp_name'])) { $error = "'$name' 을(를) 올리지 못했습니다."; return null; }
    if ($f['size'] > $opt['img_kb'] * 1024) { $error = "'$name' 은(는) " . fmt_mb($opt['img_kb'] * 1024) . ' 를 넘습니다.'; return null; }
    $info = @getimagesize($f['tmp_name']);
    $ext = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp'][$info[2] ?? 0] ?? null;
    if (!$ext) { $error = "'$name' 은(는) PNG·JPG·GIF·WebP 그림이 아닙니다."; return null; }
    $dir = ROOT . '/assets/uploads/post/' . date('Ym');
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) { $error = 'assets/uploads 폴더에 쓸 수 없습니다. 권한(707)을 확인해 주십시오.'; return null; }
    $ht = ROOT . '/assets/uploads/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .phar .cgi .pl\n<FilesMatch \"\\.(php\\d?|phtml|phar|cgi|pl)$\">\n  Require all denied\n</FilesMatch>\n");
    $file = bin2hex(random_bytes(6)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], "$dir/$file")) { $error = '파일을 저장하지 못했습니다.'; return null; }
    img_strip("$dir/$file");   // 촬영 위치 · 편집 기록 같은 부가 정보 (사진은 그대로)
    $src = 'assets/uploads/post/' . date('Ym') . '/' . $file;
    thumb_make($src, (int)$info[0], (int)$info[1]);   // 원본은 그대로, 목록 · 본문용 썸네일만 따로
    return ['src' => $src, 'w' => (int)$info[0], 'h' => (int)$info[1]];
}

/** 긴 글 옆 그림 → 템플릿용 (가로 그림은 돌려서 세로로: ar = 긴 변 / 짧은 변, 너무 길면 3 에서 자름) */
function side_ctx(?array $im): ?array
{
    if (!$im || empty($im['src'])) return null;
    $w = (int)($im['w'] ?? 0); $h = (int)($im['h'] ?? 0);
    $rot = $w > $h;
    $ar = $w && $h ? min(3, max(1, round(max($w, $h) / min($w, $h), 3))) : 1.5;
    return ['src' => $im['src'], 'thumb' => img_thumb($im['src'], $w, $h), 'rot' => $rot, 'ar' => $ar];
}

/** 글에 딸린 모든 그림 파일 (본문 그림 + 긴 글 옆 그림) — 글을 지울 때 정리용 */
function post_files(array $p): array
{
    $out = post_images($p);
    $side = post_meta($p)['side'] ?? null;
    if (is_array($side) && !empty($side['src'])) $out[] = $side;
    return $out;
}

/** 갤러리 글쓰기: 이미지마다 제목 · 설명 (img_info = 저장할 이미지 순서대로 [{t, d}]) */
function post_images_info(array $images): array
{
    $info = json_decode((string)($_POST['img_info'] ?? ''), true);
    if (!is_array($info)) return $images;
    foreach ($images as $i => $im) {
        unset($images[$i]['t'], $images[$i]['d']);
        $x = $info[$i] ?? null;
        if (!is_array($x)) continue;
        $t = trim(preg_replace('/\s+/u', ' ', (string)($x['t'] ?? '')));
        $d = trim(str_replace("\r", '', (string)($x['d'] ?? '')));
        if (!mb_check_encoding($t, 'UTF-8') || !mb_check_encoding($d, 'UTF-8')) continue;
        if ($t !== '') $images[$i]['t'] = mb_substr($t, 0, 80);
        if ($d !== '') $images[$i]['d'] = mb_substr($d, 0, 500);
    }
    return $images;
}

/** 지운 이미지 파일 정리 (우리 폴더의 것만) */
function post_images_cleanup(array $before, array $after): void
{
    $keep = array_column($after, 'src');
    foreach ($before as $im) {
        if (!in_array($im['src'], $keep, true) && strpos($im['src'], 'assets/uploads/post/') === 0) { @unlink(ROOT . '/' . $im['src']); thumb_delete($im['src']); }
    }
}

/** 글쓰기 폼 → 추가 정보 (유형별 항목) */
function post_meta_from_input(string $type, array $opt): array
{
    $m = [];
    // 긴 글: 본문 아래 추가 텍스트 (출처 · 저자 등)
    if ($type === 'bbs') { $src = trim(str_replace(["\r", "\n"], ' ', input('src'))); if ($src !== '') $m['src'] = mb_substr($src, 0, 120); }
    return $m;
}

