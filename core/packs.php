<?php
defined('APP') || exit;

/**
 * 팩 — 판매·배포 단위. assets/packs/<id>/pack.json 하나로 설명함 (docs/PACKS.md)
 *   kind = room   원룸 가구·바닥·벽지 (items · mats · walls · cats)
 *          design 디자인 프리셋 + 덧입히는 CSS (presets · css) + 따로 고르는 컬러 조합 · 창/패널 · 버튼 모양 (palettes · panels · buttons) + 화면 효과 (effects)
 *          effect 화면 효과 (effects: [{key, name, desc, css, js}])
 *          board  게시판 유형 (boards: [{type, name, icon, desc}] + boards/<유형>/ list.html · post.html · style.css · script.js)
 * id 가 base- 로 시작하면 엔진 기본 팩 (지우지 못하고, 올려서 바꾸지도 못함)
 * 관리자 > 팩 에서 zip 으로 설치 · 켜기/끄기 · 삭제. 서버 실행 파일(.php 등)은 받지 않음
 */
const PACK_DIR = 'assets/packs';
const PACK_KINDS = [
    'room'   => ['원룸 가구', 'armchair'],
    'design' => ['디자인', 'palette'],
    'effect' => ['화면 효과', 'sparkle'],
    'board'  => ['게시판 스킨', 'squares-four'],
];
const PACK_ID = '/^[a-z0-9][a-z0-9_\-]{0,29}$/';
/** zip 안에 들어 있어도 되는 파일 (확장자). html 은 게시판 팩의 템플릿만 */
const PACK_EXT = ['json', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'css', 'js', 'html', 'txt', 'md', 'woff', 'woff2', 'mp3', 'ogg', 'wav'];
const PACK_MAX_FILES = 4000;
const PACK_MAX_BYTES = 80 * 1024 * 1024;   // 풀었을 때 합계
const PACK_MAX_FILE = 8 * 1024 * 1024;     // 파일 하나

/** 설치된 팩 전부 (기본 팩 먼저, 그다음 이름 순) */
function packs_all(): array
{
    static $all = null;
    if ($all !== null) return $all;
    $off = packs_off();
    $all = [];
    foreach (glob(ROOT . '/' . PACK_DIR . '/*/pack.json') ?: [] as $f) {
        $id = basename(dirname($f));
        if (!preg_match(PACK_ID, $id)) continue;
        $j = json_decode((string)file_get_contents($f), true);
        if (!is_array($j)) continue;
        $all[$id] = pack_meta($id, $j) + ['on' => !in_array($id, $off, true) || pack_locked($id)];
    }
    uasort($all, fn($a, $b) => [!$a['base'], $a['name']] <=> [!$b['base'], $b['name']]);
    return $all;
}

/** pack.json → 목록에 보여 줄 정보 (+ 원본 j) */
function pack_meta(string $id, array $j): array
{
    $kind = isset(PACK_KINDS[$j['kind'] ?? '']) ? $j['kind'] : 'room';   // kind 가 없던 예전 가구 팩은 room
    $url = (string)($j['url'] ?? '');
    return [
        'id' => $id, 'kind' => $kind, 'base' => strpos($id, 'base-') === 0,
        'name' => str_opt($j['name'] ?? '', 40) ?: $id,
        'version' => str_opt($j['version'] ?? '', 20), 'author' => str_opt($j['author'] ?? '', 40),
        'license' => str_opt($j['license'] ?? '', 200), 'desc' => str_opt($j['desc'] ?? '', 300),
        'url' => preg_match('~^https://[^\s"<>]{1,300}$~', $url) ? $url : '',
        'path' => PACK_DIR . '/' . $id, 'j' => $j,
        // 목록에 보이는 짧은 코드 (없으면 id) — 폴더 이름과 팩 이름이 다를 때 (pack-c → PACK-B)
        'code' => preg_match('/^[A-Za-z0-9 ._-]{1,20}$/', (string)($j['code'] ?? '')) ? (string)$j['code'] : $id,
    ];
}

/** 켜고 끌 수 없는 팩: 기본 게시판 (게시판이 있는 한 꺼지면 안 됨) */
function pack_locked(string $id): bool
{
    return $id === 'base-boards';
}

function packs_off(): array
{
    $l = json_decode((string)setting('packs_off', '[]'), true);
    return is_array($l) ? array_values(array_filter($l, 'is_string')) : [];
}

/** 한 종류의 켜진 팩 */
function packs(string $kind): array
{
    return array_filter(packs_all(), fn($p) => $p['kind'] === $kind && $p['on']);
}

function pack_get(string $id): ?array
{
    return packs_all()[$id] ?? null;
}

/** 팩 안 파일의 주소 (있는 파일만) */
function pack_file(array $p, $rel): ?string
{
    if (!is_string($rel) || !pack_path_ok($rel) || !is_file(ROOT . '/' . $p['path'] . '/' . $rel)) return null;
    return asset_url($p['path'] . '/' . $rel);
}

/** 팩 안 경로 검사: 상대 경로, '..' · 숨김 파일 · 이상한 글자 없음, 허용 확장자 */
function pack_path_ok(string $rel): bool
{
    if ($rel === '' || strlen($rel) > 200 || !preg_match('~^[A-Za-z0-9_\-. ()/]+$~', $rel)) return false;
    foreach (explode('/', $rel) as $seg) if ($seg === '' || $seg[0] === '.') return false;
    return in_array(strtolower(pathinfo($rel, PATHINFO_EXTENSION)), PACK_EXT, true);
}

/* ---------- 종류별 내용 ---------- */

/** 게시판 유형: type => [이름, 아이콘, 설명, 팩 id] (기본 팩 먼저, 같은 유형이 있으면 먼저 온 것) */
function board_types(): array
{
    static $t = null;
    if ($t !== null) return $t;
    $t = [];
    foreach (packs('board') as $p) {
        foreach ((array)($p['j']['boards'] ?? []) as $b) {
            $type = (string)($b['type'] ?? '');
            if (!preg_match('/^[a-z][a-z0-9_]{1,20}$/', $type) || isset($t[$type])) continue;
            $icon = preg_match('/^[a-z0-9\-]{1,40}$/', (string)($b['icon'] ?? '')) ? $b['icon'] : 'squares-four';
            $t[$type] = [str_opt($b['name'] ?? '', 20) ?: $type, $icon, str_opt($b['desc'] ?? '', 120), $p['id']];
        }
    }
    if (!$t) $t['bbs'] = ['긴 글', 'list-dashes', '', 'base-boards'];
    return $t;
}

/** 게시판 팩이 유형에 켠 설정 (pack.json boards[].<key>: true) */
function board_pack_flag(string $type, string $key): bool
{
    static $m = null;
    if ($m === null) {
        $m = [];
        foreach (packs('board') as $p) foreach ((array)($p['j']['boards'] ?? []) as $b) {
            if (!is_string($b['type'] ?? null)) continue;
            foreach ($b as $k => $v) if ($v === true) $m[$b['type']][$k] = true;
        }
    }
    return !empty($m[$type][$key]);
}
/** 팩이 자기 화면에서 글을 쓰는 유형인지 (own_write: 일반 글쓰기 단추 · 화면을 쓰지 않음) */
function board_own_write(string $type): bool
{
    return board_pack_flag($type, 'own_write');
}

/** 팩이 더하는 메인 화면 블록 (그리드 · 방 위젯): type => {name, icon, size[w,h], fields, css[], js[], data, pack}
    pack.json "blocks": [{ "type", "name", "icon", "size": [w, h], "fields": [[키, 이름, 종류(text·board·select·number·check), 옵션…]], "css": [], "js": [], "data": "todo" }]
    템플릿은 팩의 blocks/<type>.html (스킨 dirs 에 팩 폴더가 들어 있어 'blocks/<type>' 로 찾음) */
function grid_pack_blocks(): array
{
    static $t = null;
    if ($t !== null) return $t;
    $t = [];
    foreach (packs('board') as $p) {
        foreach ((array)($p['j']['blocks'] ?? []) as $b) {
            $type = (string)($b['type'] ?? '');
            if (!preg_match('/^[a-z][a-z0-9_]{1,20}$/', $type) || isset($t[$type]) || !is_file(ROOT . '/' . $p['path'] . '/blocks/' . $type . '.html')) continue;
            $fields = [];
            foreach ((array)($b['fields'] ?? []) as $f) {
                if (!is_array($f) || !preg_match('/^[a-z][a-z0-9_]{0,19}$/', (string)($f[0] ?? '')) || !in_array($f[2] ?? '', ['text', 'board', 'select', 'number', 'check'], true)) continue;
                $fields[] = array_values($f);
            }
            $files = fn($k) => array_values(array_filter(array_map(fn($f) => pack_file($p, $f), (array)($b[$k] ?? [])), 'is_string'));
            $sz = (array)($b['size'] ?? [1, 1]);
            $t[$type] = ['name' => str_opt($b['name'] ?? '', 20) ?: $type, 'icon' => preg_match('/^[a-z0-9\-]{1,40}$/', (string)($b['icon'] ?? '')) ? $b['icon'] : 'squares-four',
                'size' => [clamp((int)($sz[0] ?? 1), 1, 4), clamp((int)($sz[1] ?? 1), 1, 8)], 'fields' => $fields,
                'css' => $files('css'), 'js' => $files('js'), 'data' => (string)($b['data'] ?? ''), 'pack' => $p['id']];
        }
    }
    return $t;
}

/** 게시판 팩 폴더 (템플릿·CSS·JS 를 찾는 자리 — 스킨 다음) */
function board_pack_dirs(): array
{
    return array_values(array_map(fn($p) => ROOT . '/' . $p['path'], packs('board')));
}

/** 화면 효과: 효과 id => {name, desc, css[], js[], pack}. 기본 팩은 key 그대로(snow), 다른 팩은 '팩.key' */
function effect_list(): array
{
    static $e = null;
    if ($e !== null) return $e;
    $e = [];
    foreach (array_merge(packs('effect'), packs('design')) as $p) {   // 디자인 팩도 화면 효과를 함께 담을 수 있음
        foreach ((array)($p['j']['effects'] ?? []) as $x) {
            $key = (string)($x['key'] ?? '');
            if (!preg_match('/^[a-z0-9\-]{1,30}$/', $key)) continue;
            $id = $p['base'] ? $key : $p['id'] . '.' . $key;
            if (isset($e[$id]) || $id === 'none') continue;
            $files = fn($k) => array_values(array_filter(array_map(fn($f) => pack_file($p, $f), (array)($x[$k] ?? [])), 'is_string'));
            $e[$id] = ['name' => str_opt($x['name'] ?? '', 30) ?: strtoupper($key), 'desc' => str_opt($x['desc'] ?? '', 120),
                'css' => $files('css'), 'js' => $files('js'), 'pack' => $p['id'], 'options' => effect_options($x['options'] ?? [])];
        }
    }
    return $e;
}

/**
 * 효과 조절 항목 (pack.json effects[].options): [{key, label, type: range|select, min, max, step, unit, default, options:{값:이름}, hint}]
 * 관리 > 디자인에서 슬라이더·선택으로 바꾸고, 사이트에서는 효과 스크립트의 opts.o 로 받음
 */
function effect_options($list): array
{
    $out = [];
    foreach (array_slice(is_array($list) ? $list : [], 0, 16) as $o) {
        $k = (string)($o['key'] ?? '');
        if (!preg_match('/^[a-z][a-z0-9_]{0,20}$/', $k)) continue;
        $type = ($o['type'] ?? '') === 'select' ? 'select' : 'range';
        $x = ['key' => $k, 'label' => str_opt($o['label'] ?? '', 24) ?: $k, 'type' => $type, 'hint' => str_opt($o['hint'] ?? '', 80)];
        if ($type === 'select') {
            $opts = [];
            foreach ((array)($o['options'] ?? []) as $v => $name) if (preg_match('/^[a-z0-9_\-]{1,20}$/', (string)$v)) $opts[(string)$v] = str_opt($name, 20);
            if (!$opts) continue;
            $x['options'] = $opts;
            $x['default'] = isset($opts[(string)($o['default'] ?? '')]) ? (string)$o['default'] : (string)array_key_first($opts);
        } else {
            $mn = (float)($o['min'] ?? 0); $mx = (float)($o['max'] ?? 100);
            if ($mx <= $mn) $mx = $mn + 1;
            $x += ['min' => $mn, 'max' => $mx, 'step' => max(0.001, (float)($o['step'] ?? 1)), 'unit' => str_opt($o['unit'] ?? '', 4)];
            $x['default'] = max($mn, min($mx, (float)($o['default'] ?? $mn)));
        }
        $out[] = $x;
    }
    return $out;
}

/** 저장할 효과 설정 값: 정의에 있는 것만, 범위 안으로 */
function effect_opts_clean(string $id, $in): array
{
    $def = effect_list()[$id]['options'] ?? [];
    $in = is_array($in) ? $in : [];
    $out = [];
    foreach ($def as $o) {
        $v = $in[$o['key']] ?? $o['default'];
        if ($o['type'] === 'select') $out[$o['key']] = isset($o['options'][(string)$v]) ? (string)$v : $o['default'];
        else $out[$o['key']] = is_numeric($v) ? max($o['min'], min($o['max'], (float)$v)) : $o['default'];
    }
    return $out;
}

/** body 클래스·미리보기 클래스에 쓰는 효과 이름 (점 → 빼기): look-<이것> · lk-<이것> */
function effect_class(string $id): string
{
    return str_replace('.', '-', $id);
}

/** 디자인 프리셋 (전체 테마 세트): id => [이름, 설명, 디자인 값, 팩 id]. 팩에 css 가 있으면 고를 때 theme.pack 도 같이 */
function pack_design_themes(): array
{
    $t = [];
    foreach (packs('design') as $p) {
        $css = pack_file($p, $p['j']['css'] ?? null) ? $p['id'] : '';
        foreach ((array)($p['j']['presets'] ?? []) as $x) {
            $key = (string)($x['key'] ?? '');
            if (!preg_match('/^[a-z0-9\-]{1,30}$/', $key) || !is_array($x['design'] ?? null)) continue;
            $id = $p['base'] ? $key : $p['id'] . '.' . $key;
            $data = $x['design'];
            $data['theme']['pack'] = $css;
            $t[$id] = [str_opt($x['name'] ?? '', 40) ?: $key, str_opt($x['desc'] ?? '', 120), design_normalize($data), $p['id']];
        }
    }
    return $t;
}

/**
 * 디자인 팩이 따로 더하는 것 (프리셋과 별개로 골라 씀). id = 팩id.key
 *   palettes: [{key, name, colors:{8색 #RRGGBBAA}}]  → 컬러 > 색 조합
 *   panels:   [{key, name, desc, vars, css}]          → 테마 > 창 · 패널 (vars = --pn-bg 같은 변수 선언, css = 모양을 더 바꾸는 파일. 선택자는 .pn-<id> 아래)
 *   buttons:  [{key, name, desc, vars, css}]          → 테마 > 버튼 모양 (선택자는 .bt-<id> 아래)
 * <id> 는 effect_class() 처럼 점을 빼기로 바꾼 것 (pack-a.pixel → pack-a-pixel)
 */
function pack_design_parts(string $part): array
{
    static $cache = [];
    if (isset($cache[$part])) return $cache[$part];
    $out = [];
    foreach (packs('design') as $p) {
        foreach ((array)($p['j'][$part] ?? []) as $x) {
            $key = (string)($x['key'] ?? '');
            if (!preg_match('/^[a-z0-9\-]{1,30}$/', $key)) continue;
            $e = ['name' => str_opt($x['name'] ?? '', 40) ?: strtoupper($key), 'desc' => str_opt($x['desc'] ?? '', 120), 'pack' => $p['id']];
            if ($part === 'palettes') {
                $c = [];
                foreach (array_keys(DESIGN_COLORS) as $k) {
                    $v = (string)($x['colors'][$k] ?? '');
                    if (!preg_match('/^#[0-9A-Fa-f]{8}$/', $v)) continue 2;
                    $c[$k] = strtoupper($v);
                }
                $e['colors'] = $c;
            } else {
                $vars = (string)($x['vars'] ?? '');
                $e['vars'] = preg_match('/^[^<>{}\\\\]*$/', $vars) ? $vars : '';   // 변수 선언만 (블록·태그 없이)
                $e['css'] = pack_file($p, $x['css'] ?? null);
            }
            $out[$p['id'] . '.' . $key] = $e;
        }
    }
    return $cache[$part] = $out;
}

/** 지금 디자인이 쓰는 디자인 팩 CSS 주소 */
function design_pack_css(): ?string
{
    $id = design_get()['theme']['pack'] ?? '';
    $p = $id !== '' ? pack_get($id) : null;
    return $p && $p['on'] && $p['kind'] === 'design' ? pack_file($p, $p['j']['css'] ?? null) : null;
}

/* ---------- 설치 · 삭제 · 켜기 ---------- */

/** zip 파일로 설치 (같은 id 가 있으면 새 버전으로 바꿈). 설치한 팩 정보를 돌려줌 */
function pack_install_zip(string $tmp, bool $trustCode = false): array
{
    if (!class_exists('ZipArchive')) throw new FormError('이 서버에는 zip 기능(ZipArchive)이 없어 팩을 설치할 수 없습니다.');
    $z = new ZipArchive();
    if ($z->open($tmp) !== true) throw new FormError('zip 파일을 열 수 없습니다.');
    try {
        if ($z->numFiles > PACK_MAX_FILES) throw new FormError('파일이 너무 많습니다. (최대 ' . PACK_MAX_FILES . '개)');
        // pack.json 은 zip 맨 위 또는 폴더 하나 안
        $prefix = null;
        if ($z->locateName('pack.json') !== false) $prefix = '';
        else {
            for ($i = 0; $i < $z->numFiles; $i++) {
                $n = (string)$z->getNameIndex($i);
                if (preg_match('~^([^/]+)/pack\.json$~', $n, $m) && strpos($n, '__MACOSX') !== 0) { $prefix = $m[1] . '/'; break; }
            }
        }
        if ($prefix === null) throw new FormError('zip 안에 pack.json 이 없습니다.');
        $j = json_decode((string)$z->getFromName($prefix . 'pack.json'), true);
        if (!is_array($j)) throw new FormError('pack.json 을 읽을 수 없습니다. (JSON 형식 확인)');
        $id = (string)($j['id'] ?? '');
        if (!preg_match(PACK_ID, $id)) throw new FormError('pack.json 의 id 는 소문자·숫자·-·_ 로 30자까지입니다.');
        if (strpos($id, 'base-') === 0) throw new FormError('base- 로 시작하는 id 는 엔진 기본 팩만 씁니다.');
        if (!isset(PACK_KINDS[$j['kind'] ?? ''])) throw new FormError('pack.json 의 kind 는 room · design · effect · board 중 하나여야 합니다.');
        $kind = $j['kind'];
        $types = array_map(fn($b) => (string)($b['type'] ?? ''), (array)($j['boards'] ?? []));

        // 파일 목록 검사 (풀기 전에 전부)
        $files = [];
        $total = 0;
        for ($i = 0; $i < $z->numFiles; $i++) {
            $st = $z->statIndex($i);
            $n = (string)$st['name'];
            if (substr($n, -1) === '/' || strpos($n, '__MACOSX/') === 0 || basename($n) === '.DS_Store' || basename($n) === 'Thumbs.db') continue;
            if ($prefix !== '' && strpos($n, $prefix) !== 0) throw new FormError("팩 폴더 밖의 파일이 있습니다: $n");
            $rel = substr($n, strlen($prefix));
            if (!pack_path_ok($rel)) throw new FormError("받을 수 없는 파일입니다: $rel (서버 실행 파일·숨김 파일·이상한 이름은 안 됨)");
            $ext = strtolower(pathinfo($rel, PATHINFO_EXTENSION));
            // 게시판 팩만 템플릿(html)을 쓰고, 그것도 boards/<자기 유형>/ 안에서만
            $btypes = array_map(fn($b) => (string)($b['type'] ?? ''), (array)($j['blocks'] ?? []));   // 메인 화면 블록 (blocks/<종류>.html)
            if ($ext === 'html' && !($kind === 'board' && ((preg_match('~^boards/([a-z][a-z0-9_]{1,20})/[a-z0-9_-]{1,40}\.html$~', $rel, $m) && in_array($m[1], $types, true))
                    || (preg_match('~^blocks/([a-z][a-z0-9_]{1,20})\.html$~', $rel, $m) && in_array($m[1], $btypes, true))))) {
                throw new FormError("html 파일은 게시판 팩의 boards/<스킨>/ 또는 blocks/<블록 종류>.html 로만 둘 수 있습니다: $rel");
            }
            if ($st['size'] > PACK_MAX_FILE) throw new FormError("파일이 너무 큽니다 (8MB 까지): $rel");
            $total += $st['size'];
            if ($total > PACK_MAX_BYTES) throw new FormError('팩이 너무 큽니다. (풀었을 때 80MB 까지)');
            $files[$i] = $rel;
        }

        // 방문자 브라우저에서 돌아가는 코드(JS · 게시판 템플릿 HTML)가 든 팩: 관리자가 '믿고 설치'를 고른 때만
        //   (팩의 JS 는 사이트의 모든 방문자 화면에서 실행되므로, 출처를 모르는 zip 하나로 사이트 전체가 넘어갈 수 있음)
        $code = array_values(array_filter($files, fn($rel) => in_array(strtolower(pathinfo($rel, PATHINFO_EXTENSION)), ['js', 'html'], true)));
        if ($code && !$trustCode) {
            $nj = count(array_filter($code, fn($r) => substr(strtolower($r), -3) === '.js'));
            throw new FormError('이 팩에는 방문자 화면에서 실행되는 코드가 들어 있습니다 (JS ' . $nj . '개 · HTML ' . (count($code) - $nj) . '개: '
                . implode(', ', array_slice($code, 0, 4)) . (count($code) > 4 ? ' …' : '') . '). 만든 사람을 믿을 수 있을 때만 「코드가 든 팩도 설치」에 체크하고 다시 올려 주십시오.');
        }

        // 임시 폴더에 풀고 → 검사가 끝나면 바꿔 끼움 (중간에 실패해도 예전 팩은 그대로)
        $root = ROOT . '/' . PACK_DIR;
        if (!is_dir($root) && !@mkdir($root, 0755, true)) throw new FormError('팩 폴더를 만들 수 없습니다. (assets/packs 쓰기 권한)');
        $tmpDir = $root . '/.tmp-' . bin2hex(random_bytes(4));
        foreach ($files as $i => $rel) {
            $dst = $tmpDir . '/' . $rel;
            if (!is_dir(dirname($dst)) && !@mkdir(dirname($dst), 0755, true)) { rrmdir($tmpDir); throw new FormError('팩을 풀 수 없습니다. (쓰기 권한)'); }
            $data = $z->getFromIndex($i);
            if ($data === false || file_put_contents($dst, $data) === false) { rrmdir($tmpDir); throw new FormError("파일을 풀지 못했습니다: $rel"); }
            if (strtolower(substr($rel, -4)) === '.png') png_strip($dst);   // 그림 프로그램이 붙인 부가 정보 정리
        }
    } finally {
        $z->close();
    }
    $dst = $root . '/' . $id;
    $old = is_dir($dst) ? $root . '/.old-' . bin2hex(random_bytes(4)) : null;
    if ($old && !@rename($dst, $old)) { rrmdir($tmpDir); throw new FormError('예전 팩을 바꿀 수 없습니다. (쓰기 권한)'); }
    if (!@rename($tmpDir, $dst)) { if ($old) @rename($old, $dst); rrmdir($tmpDir); throw new FormError('팩을 설치하지 못했습니다. (쓰기 권한)'); }
    if ($old) rrmdir($old);
    return pack_meta($id, $j);
}

function pack_delete(string $id): void
{
    $p = pack_get($id);
    if (!$p) throw new FormError('없는 팩입니다.');
    if ($p['base']) throw new FormError('엔진 기본 팩은 지울 수 없습니다. (끄기만 가능)');
    rrmdir(ROOT . '/' . $p['path']);
    pack_set_on($id, true);   // 꺼짐 목록에서도 뺌
}

function pack_set_on(string $id, bool $on): void
{
    if (pack_locked($id) && !$on) throw new FormError('기본 게시판 팩은 끌 수 없습니다.');
    $off = array_values(array_diff(packs_off(), [$id]));
    if (!$on) $off[] = $id;
    setting_set('packs_off', json_encode($off));
}

/** 폴더 통째로 지우기 (팩 폴더 안에서만) */
function rrmdir(string $dir): void
{
    $root = realpath(ROOT . '/' . PACK_DIR);
    $real = realpath($dir);
    if (!$root || !$real || strpos($real, $root . DIRECTORY_SEPARATOR) !== 0) return;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($real, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    @rmdir($real);
}
