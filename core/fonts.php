<?php
defined('APP') || exit;

/**
 * 폰트 — 라이브러리(내장·폴더·URL)와 역할별 언어 슬롯.
 *
 * 역할(본문·제목·디스플레이·고정폭)마다 영문/일문/한글 폰트를 따로 고름.
 * 내장·폴더 폰트는 글자 범위(unicode-range)로 잘라 하나의 가상 폰트(or-body 등)로 합치므로,
 * 한글 폰트에 영문이 들어 있어도 영문은 '영문 슬롯' 폰트로, 한자·가나는 일문 슬롯 폰트로 정확히 나뉨.
 * URL 폰트는 파일 구성을 알 수 없어 글꼴 목록 순서로만 이어 붙임.
 */
const FONT_LANGS = ['en' => '영문', 'ja' => '일문', 'ko' => '한글'];
const FONT_ROLES = [
    'body'    => ['본문', '--f-sans', '글자 대부분'],
    'head'    => ['제목', '--f-head', 'h3 이하 제목·강조'],
    'display' => ['디스플레이', '--f-display', '큰 제목·숫자 (h1, h2, .display)'],
    'mono'    => ['고정폭', '--f-mono', '코드 라벨·날짜·숫자'],
];
/** 기본 글꼴 (디자인 > 글꼴의 처음 값). 바꿀 때는 여기 한 곳만 — CSS 쪽 기본값은 assets/ui.css --f-base */
const FONT_DEFAULT = 'freesentation';
const FONT_CATS = ['sans' => '고딕', 'serif' => '명조', 'display' => '디스플레이', 'pixel' => '픽셀', 'script' => '손글씨', 'mono' => '고정폭', 'etc' => '기타'];

/** id => [이름, CSS 글꼴 이름, 지원 언어, 분류, CSS 파일, 라이선스] */
const FONTS_BUNDLED = [
    'pretendard'      => ['Pretendard', 'Pretendard Variable', ['ko', 'en'], 'sans', 'assets/vendor/pretendard/pretendard.css', 'OFL'],
    'freesentation'   => ['프리젠테이션', 'Freesentation', ['ko', 'en'], 'sans', 'assets/vendor/freesentation/font.css', 'OFL'],
    'paperlogy'       => ['페이퍼로지', 'Paperlogy', ['ko', 'en'], 'sans', 'assets/vendor/paperlogy/font.css', 'OFL'],
    'galmuri11'       => ['갈무리11', 'Galmuri11', ['ko', 'en', 'ja'], 'pixel', 'assets/vendor/galmuri/font.css', 'OFL'],
    'galmuri9'        => ['갈무리9', 'Galmuri9', ['ko', 'en', 'ja'], 'pixel', 'assets/vendor/galmuri/font.css', 'OFL'],
    'anton'           => ['Anton', 'Anton', ['en'], 'display', 'assets/vendor/anton/font.css', 'OFL'],
    'libre-caslon-c'  => ['Libre Caslon Condensed', 'Libre Caslon Condensed', ['en'], 'serif', 'assets/vendor/libre-caslon-condensed/font.css', 'OFL'],
    'petit-formal'    => ['Petit Formal Script', 'Petit Formal Script', ['en'], 'script', 'assets/vendor/petit-formal-script/font.css', 'OFL'],
    'unifraktur'      => ['UnifrakturMaguntia', 'UnifrakturMaguntia', ['en'], 'display', 'assets/vendor/unifrakturmaguntia/font.css', 'OFL'],
    'jetbrains-mono'  => ['JetBrains Mono', 'JetBrains Mono', ['en'], 'mono', 'assets/vendor/jetbrains-mono/font.css', 'OFL'],
    'dm-sans'         => ['DM Sans', 'DM Sans', ['en'], 'sans', 'assets/vendor/dm-sans/font.css', 'OFL'],
    'jersey-10'       => ['Jersey 10', 'Jersey 10', ['en'], 'pixel', 'assets/vendor/jersey-10/font.css', 'OFL'],
    'noto-sans-jp'    => ['Noto Sans JP', 'Noto Sans JP', ['ja', 'en'], 'sans', 'assets/vendor/noto-sans-jp/font.css', 'OFL'],
    'noto-serif-jp'   => ['Noto Serif JP', 'Noto Serif JP', ['ja', 'en'], 'serif', 'assets/vendor/noto-serif-jp/font.css', 'OFL'],
    'dela-gothic-one' => ['Dela Gothic One', 'Dela Gothic One', ['ja', 'en'], 'display', 'assets/vendor/dela-gothic-one/font.css', 'OFL'],
    'hachi-maru-pop'  => ['Hachi Maru Pop', 'Hachi Maru Pop', ['ja', 'en'], 'script', 'assets/vendor/hachi-maru-pop/font.css', 'OFL'],
    'hina-mincho'     => ['Hina Mincho', 'Hina Mincho', ['ja', 'en'], 'serif', 'assets/vendor/hina-mincho/font.css', 'OFL'],
];

/** 언어별 글자 범위. cjk(한자·전각 기호)는 순서상 먼저 오는 일문/한글 슬롯이 가져감 */
const FONT_RANGES = [
    'en'  => [[0x0000, 0x04FF], [0x1E00, 0x1EFF], [0x2000, 0x2BFF], [0xFB00, 0xFB4F]],
    'ja'  => [[0x3040, 0x30FF], [0x31F0, 0x31FF], [0xFF61, 0xFF9F]],
    'ko'  => [[0x1100, 0x11FF], [0x3130, 0x318F], [0xA960, 0xA97F], [0xAC00, 0xD7FF], [0xFFA0, 0xFFDC]],
    'cjk' => [[0x2E80, 0x2FDF], [0x3000, 0x303F], [0x3190, 0x33FF], [0x3400, 0x4DBF], [0x4E00, 0x9FFF],
              [0xF900, 0xFAFF], [0xFE30, 0xFE4F], [0xFF00, 0xFF60], [0xFFE0, 0xFFEF], [0x20000, 0x2FFFF]],
];

const FONT_FALLBACK = [
    'body'    => 'system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Hiragino Sans","Yu Gothic",sans-serif',
    'head'    => 'system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Hiragino Sans","Yu Gothic",sans-serif',
    'display' => 'system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    'mono'    => 'ui-monospace,SFMono-Regular,Consolas,"D2Coding",monospace',
];

function font_name_ok(string $s): bool
{
    return (bool)preg_match('/^[\p{L}\p{N} _.\-]{1,60}$/u', $s);
}

/** 폴더 폰트: assets/fonts/<폴더>/font.json 이 있으면 그 정보를, 없으면 파일 이름으로 추측 */
function fonts_folder(): array
{
    $out = [];
    $base = ROOT . '/assets/fonts';
    if (!is_dir($base)) return $out;
    $dirs = array_merge([$base], glob($base . '/*', GLOB_ONLYDIR) ?: []);
    foreach ($dirs as $dir) {
        $rel = 'assets/fonts' . ($dir === $base ? '' : '/' . basename($dir));
        if (!preg_match('~^assets/fonts(/[\w.\-]+)?$~', $rel)) continue;
        $man = is_file("$dir/font.json") ? json_decode((string)file_get_contents("$dir/font.json"), true) : null;
        if (is_array($man) && isset($man['fonts']) && is_array($man['fonts'])) {
            foreach ($man['fonts'] as $f) {
                $file = (string)($f['file'] ?? '');
                $fam = (string)($f['family'] ?? '');
                if (!preg_match('/^[\w.\-]+\.(woff2|woff|ttf|otf)$/i', $file) || !is_file("$dir/$file") || !font_name_ok($fam)) continue;
                $id = 'dir:' . preg_replace('/[^a-z0-9\-]/', '', strtolower((string)($f['id'] ?? $fam)));
                $out[$id] = [
                    'name' => mb_substr((string)($f['name'] ?? $fam), 0, 40), 'family' => $fam,
                    'langs' => array_values(array_intersect((array)($f['langs'] ?? []), array_keys(FONT_LANGS))) ?: ['ko', 'en', 'ja'],
                    'cat' => isset(FONT_CATS[$f['cat'] ?? '']) ? $f['cat'] : 'etc',
                    'source' => 'folder', 'license' => (string)($man['license'] ?? ''),
                    'faces' => [['url' => "$rel/$file", 'weight' => (string)($f['weight'] ?? '400'), 'style' => 'normal', 'range' => null]],
                ];
            }
            continue;
        }
        foreach (glob("$dir/*.{woff2,woff,ttf,otf}", GLOB_BRACE) ?: [] as $path) {
            $file = basename($path);
            if (!preg_match('/^[\w.\-]+$/', $file)) continue;
            $stem = pathinfo($file, PATHINFO_FILENAME);
            [$fam, $weight] = font_guess_weight($stem);
            $id = 'dir:' . preg_replace('/[^a-z0-9\-]/', '', strtolower($fam));
            $out[$id] ??= ['name' => $fam, 'family' => $fam, 'langs' => ['ko', 'en', 'ja'], 'cat' => 'etc', 'source' => 'folder', 'license' => '', 'faces' => []];
            $out[$id]['faces'][] = ['url' => "$rel/$file", 'weight' => $weight, 'style' => 'normal', 'range' => null];
        }
    }
    return $out;
}

/** "Paperlogy-7Bold" → ["Paperlogy", "700"] */
function font_guess_weight(string $stem): array
{
    $map = ['thin' => 100, 'hairline' => 100, 'extralight' => 200, 'ultralight' => 200, 'light' => 300, 'regular' => 400, 'normal' => 400,
            'medium' => 500, 'semibold' => 600, 'demibold' => 600, 'bold' => 700, 'extrabold' => 800, 'ultrabold' => 800, 'black' => 900, 'heavy' => 900];
    if (preg_match('/^(.+?)[-_ ]?\d?(thin|hairline|extralight|ultralight|light|regular|normal|medium|semibold|demibold|extrabold|ultrabold|bold|black|heavy)$/i', $stem, $m)) {
        return [trim($m[1], '-_ '), (string)$map[strtolower($m[2])]];
    }
    return [$stem, '400'];
}

/** 관리자가 URL로 연결한 폰트 */
function fonts_url(): array
{
    $out = [];
    $list = json_decode((string)setting('fonts_url', '[]'), true);
    foreach (is_array($list) ? $list : [] as $f) {
        if (!is_array($f) || !isset($f['id'], $f['url'], $f['family'])) continue;
        $out['url:' . $f['id']] = [
            'name' => (string)($f['name'] ?? $f['family']), 'family' => (string)$f['family'],
            'langs' => (array)($f['langs'] ?? ['en']), 'cat' => (string)($f['cat'] ?? 'etc'),
            'source' => 'url', 'license' => '', 'url' => (string)$f['url'],
            'kind' => preg_match('/\.(woff2?|ttf|otf)(\?.*)?$/i', (string)$f['url']) ? 'file' : 'css',
        ];
    }
    return $out;
}

/** 전체 폰트 목록 id => 정보 */
function font_library(): array
{
    static $lib = null;
    if ($lib !== null) return $lib;
    $lib = [];
    foreach (FONTS_BUNDLED as $id => [$name, $fam, $langs, $cat, $css, $lic]) {
        $lib[$id] = ['name' => $name, 'family' => $fam, 'langs' => $langs, 'cat' => $cat, 'source' => 'bundle', 'css' => $css, 'license' => $lic];
    }
    return $lib += fonts_folder() + fonts_url();
}

/** URL 검사: https 이고 CSS 안에서 문제를 일으킬 문자가 없을 것 */
function font_url_ok(string $u): bool
{
    return strlen($u) <= 500 && (bool)preg_match('~^https://[^\s"\'()<>\\\\;{}]+$~', $u);
}

// ---------- 글자 범위 계산 ----------

/** "U+0000-00FF, U+0131" → [[0,255],[305,305]] */
function font_parse_range(string $s): array
{
    $out = [];
    foreach (explode(',', $s) as $p) {
        $p = strtoupper(trim(str_replace('U+', '', strtoupper(trim($p)))));
        if ($p === '') continue;
        if (strpos($p, '?') !== false) { $out[] = [hexdec(str_replace('?', '0', $p)), hexdec(str_replace('?', 'F', $p))]; continue; }
        $ab = explode('-', $p);
        $out[] = [hexdec($ab[0]), hexdec($ab[1] ?? $ab[0])];
    }
    return $out;
}

function font_intersect(array $a, array $b): array
{
    $out = [];
    foreach ($a as [$a1, $a2]) {
        foreach ($b as [$b1, $b2]) {
            $lo = max($a1, $b1);
            $hi = min($a2, $b2);
            if ($lo <= $hi) $out[] = [$lo, $hi];
        }
    }
    return $out;
}

function font_range_css(array $r): string
{
    return implode(',', array_map(fn($x) => $x[0] === $x[1] ? sprintf('U+%X', $x[0]) : sprintf('U+%X-%X', $x[0], $x[1]), $r));
}

/** 내장 폰트의 CSS 파일에서 @font-face 목록을 읽음 (경로는 사이트 기준으로 바꿈) */
function font_faces(string $id): array
{
    static $memo = [];
    if (isset($memo[$id])) return $memo[$id];
    $f = font_library()[$id] ?? null;
    if (!$f) return $memo[$id] = [];
    if (isset($f['faces'])) return $memo[$id] = $f['faces'];
    if (($f['source'] ?? '') !== 'bundle') return $memo[$id] = [];
    $css = @file_get_contents(ROOT . '/' . $f['css']);
    if ($css === false) return $memo[$id] = [];
    $dir = dirname($f['css']);
    $faces = [];
    preg_match_all('/@font-face\s*\{([^}]*)\}/', $css, $blocks);
    foreach ($blocks[1] as $b) {
        if (!preg_match('/font-family:\s*[\'"]?([^\'";]+)/', $b, $fm) || trim($fm[1]) !== $f['family']) continue;
        if (!preg_match('/url\(\s*[\'"]?\.?\/?([^\'")]+\.woff2?)[\'"]?\s*\)/', $b, $um)) continue;
        $w = preg_match('/font-weight:\s*([\d ]+)/', $b, $wm) ? trim($wm[1]) : '400';
        $st = preg_match('/font-style:\s*(\w+)/', $b, $sm) ? $sm[1] : 'normal';
        $faces[] = [
            'url' => $dir . '/' . $um[1], 'weight' => $w, 'style' => $st,
            'range' => preg_match('/unicode-range:\s*([^;]+)/', $b, $rm) ? font_parse_range($rm[1]) : null,
        ];
    }
    return $memo[$id] = $faces;
}

/**
 * 역할 하나의 글꼴 목록. 반환: [필요한 (폰트, 글자범위) 조합들, font-family 값]
 * 내장·폴더 폰트는 '폰트×글자범위' 마다 가상 글꼴(or-ko-pretendard 등)을 만들고, 여러 역할이 같이 씀.
 * $slots = ['en' => id, 'ja' => id, 'ko' => id], $order = ['en','ja','ko'] 등
 */
function font_role_stack(string $role, array $slots, array $order): array
{
    $lib = font_library();
    $set = array_filter($slots, fn($id) => $id !== '' && isset($lib[$id]));
    if (!$set) return [[], ''];

    // 각 글자 범위를 맡을 폰트: 자기 슬롯이 비었으면 순서상 처음 채워진 슬롯
    $first = null;
    foreach ($order as $l) if (isset($set[$l])) { $first = $set[$l]; break; }
    $cjkOwner = null;
    foreach ($order as $l) if ($l !== 'en' && isset($set[$l])) { $cjkOwner = $set[$l]; break; }
    $owner = ['en' => $set['en'] ?? $first, 'ja' => $set['ja'] ?? $first, 'ko' => $set['ko'] ?? $first, 'cjk' => $cjkOwner ?? $first];

    $pairs = [];
    $fam = [];
    foreach ($owner as $group => $id) {
        $f = $lib[$id];
        if ($f['source'] === 'url') { $fam[] = '"' . $f['family'] . '"'; continue; }
        $pairs[] = [$id, $group];
        $fam[] = '"' . font_alias($id, $group) . '"';
    }
    return [$pairs, implode(',', array_unique($fam)) . ',' . FONT_FALLBACK[$role]];
}

function font_alias(string $id, string $group): string
{
    return 'or-' . $group . '-' . preg_replace('/[^a-z0-9]/', '', strtolower($id));
}

/** (폰트, 글자범위) 조합의 @font-face 들 */
function font_alias_css(string $id, string $group): string
{
    $alias = font_alias($id, $group);
    $out = '';
    foreach (font_faces($id) as $face) {
        $r = $face['range'] === null ? FONT_RANGES[$group] : font_intersect($face['range'], FONT_RANGES[$group]);
        if (!$r) continue;
        $fmt = preg_match('/\.woff2$/i', $face['url']) ? 'woff2' : (preg_match('/\.woff$/i', $face['url']) ? 'woff' : (preg_match('/\.otf$/i', $face['url']) ? 'opentype' : 'truetype'));
        $out .= '@font-face{font-family:"' . $alias . '";src:url("' . $face['url'] . '") format("' . $fmt . '");font-weight:' . $face['weight']
            . ';font-style:' . $face['style'] . ';font-display:swap;unicode-range:' . font_range_css($r) . "}\n";
    }
    return $out;
}

/** URL 폰트 중 지금 쓰는 것: <link> 할 CSS 주소와 파일형 @font-face */
function font_url_assets(array $ids): array
{
    $lib = font_library();
    $links = [];
    $faces = '';
    foreach (array_unique($ids) as $id) {
        $f = $lib[$id] ?? null;
        if (!$f || $f['source'] !== 'url' || !font_url_ok($f['url'])) continue;
        if ($f['kind'] === 'css') $links[] = $f['url'];
        else $faces .= '@font-face{font-family:"' . $f['family'] . '";src:url("' . $f['url'] . '");font-display:swap}' . "\n";
    }
    return [$links, $faces];
}

/** 관리자 미리보기용: 모든 폰트를 원래 이름으로 불러오는 CSS·링크 */
function font_preview_assets(): array
{
    $links = [];
    $faces = '';
    foreach (font_library() as $id => $f) {
        if ($f['source'] === 'bundle') $links[$f['css']] = asset_url($f['css']);
        elseif ($f['source'] === 'folder') {
            foreach ($f['faces'] as $face) $faces .= '@font-face{font-family:"' . $f['family'] . '";src:url("' . $face['url'] . '");font-weight:' . $face['weight'] . ";font-display:swap}\n";
        }
    }
    [$ul, $uf] = font_url_assets(array_keys(array_filter(font_library(), fn($f) => $f['source'] === 'url')));
    return [array_merge(array_values($links), $ul), $faces . $uf];
}

/** 역할 × 언어 글꼴 → [CSS 변수 선언(--f-sans:…;), @font-face, <link> 주소들] — 게시판별 글꼴 (사이트 디자인과 같은 규칙) */
function font_vars(array $roles, string $order): array
{
    $ord = explode('-', in_array($order, ['en-ja-ko', 'en-ko-ja'], true) ? $order : 'en-ja-ko');
    $vars = ''; $need = []; $ids = [];
    foreach (FONT_ROLES as $r => [, $var]) {
        $slots = is_array($roles[$r] ?? null) ? $roles[$r] : [];
        foreach ($slots as $id) if ($id !== '') $ids[] = $id;
        [$pairs, $fam] = font_role_stack($r, $slots, $ord);
        if ($fam === '') continue;   // 다 비운 역할은 사이트 글꼴 그대로
        foreach ($pairs as [$id, $g]) $need["$id|$g"] = [$id, $g];
        $vars .= "$var:$fam;";
    }
    $faces = '';
    foreach ($need as [$id, $g]) $faces .= font_alias_css($id, $g);
    [$links, $urlFaces] = font_url_assets($ids);
    return [$vars, $urlFaces . $faces, $links];
}

/** 역할 × 언어 칸 검사 (글꼴 라이브러리에 있는 것만) */
function font_roles_clean($in): array
{
    $lib = font_library();
    $out = [];
    foreach (FONT_ROLES as $r => $_) foreach (FONT_LANGS as $l => $_l) {
        $v = is_array($in) && is_array($in[$r] ?? null) ? (string)($in[$r][$l] ?? '') : '';
        $out[$r][$l] = $v !== '' && isset($lib[$v]) ? $v : '';
    }
    return $out;
}

/** 관리 화면 글꼴 고르기 자료 (디자인 탭과 같은 모양): 역할 줄 · '전체' 줄 · 언어 우선순위 */
function font_pick_ctx(array $roles, string $order): array
{
    $lib = font_library();
    $srcLabel = ['bundle' => '내장', 'folder' => '폴더', 'url' => 'URL'];
    $sorted = $lib;
    uasort($sorted, fn($a, $b) => [array_search($a['source'], array_keys($srcLabel)), $a['name']] <=> [array_search($b['source'], array_keys($srcLabel)), $b['name']]);
    $opt = function (string $l, string $cur, bool $keep = false) use ($sorted, $srcLabel) {
        $o = $keep ? [['value' => '__keep', 'label' => '— 역할별로 따로', 'selected' => true]] : [];
        $o[] = ['value' => '', 'label' => $keep ? '— 비움 (다른 언어 폰트 사용)' : '— 비움 (사이트 글꼴 · 다른 언어 폰트)', 'selected' => !$keep && $cur === ''];
        foreach ($sorted as $id => $f) $o[] = ['value' => $id, 'label' => "[{$srcLabel[$f['source']]}] {$f['name']}" . (in_array($l, $f['langs'], true) ? '' : ' (글자 없음 주의)'), 'selected' => !$keep && $id === $cur];
        return $o;
    };
    $rows = [];
    foreach (FONT_ROLES as $r => [$label, $var, $hint]) {
        $slots = [];
        foreach (FONT_LANGS as $l => $ll) $slots[] = ['lang' => $l, 'lang_label' => $ll, 'options' => $opt($l, (string)($roles[$r][$l] ?? ''))];
        $rows[] = ['key' => $r, 'label' => $label, 'var' => $var, 'hint' => $hint, 'slots' => $slots];
    }
    $all = [];
    foreach (FONT_LANGS as $l => $ll) $all[] = ['lang' => $l, 'lang_label' => $ll, 'options' => $opt($l, '', true)];
    return ['roles' => $rows, 'font_all' => $all,
        'order_opts' => choice_opts(['en-ja-ko' => '영문 → 일문 → 한글', 'en-ko-ja' => '영문 → 한글 → 일문'], in_array($order, ['en-ja-ko', 'en-ko-ja'], true) ? $order : 'en-ja-ko')];
}
