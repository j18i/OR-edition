<?php
/**
 * 캐릭터 시트 (게시판 유형 character — 화면 · 편집기는 B 팩 '추가 게시판 2종' 의 view.js)
 * 글 하나 = 캐릭터 한 명. 제목 = 이름, meta.oc = 시트, images = 올린 그림 (자리 = imgs 의 번호)
 *   oc = {
 *     en 영문 이름 · 부제, orig 원문 이름(표지 아래 줄), short 짧은 문구(한 자씩 꾸밈), long 긴 문구(코드네임 · 캐치프레이즈), quote 한마디(= lines 첫 줄),
 *     lines 대사 [] (표지에서 캐릭터를 누르면 다음 줄, 줄 끝 '/표정이름' 이면 그 표정 그림), exprs 표정 [{n 이름, k 그림 자리 e1~e8}],
 *     keywords [], fields {k: v} (게시판 설정의 '캐릭터 항목'), theme(noir · paper · mono · site), color(#RRGGBB), fx(전환 효과), deco(짧은 문구 꾸밈),
 *     imgs {full 전신 · bust 흉상 · head 두상 · i1 · i2 · i3 소지품 · e1~e8 표정 · g1~g24 관계도 사진 → images 번호},
 *     items [{n 이름, d 설명} × 3],
 *     pages [{id, layout(OC_LAYOUTS), t 제목, s 부제, paras [{t 제목, s 부제, b 내용}]}]   ← 긴 글: 쪽마다 레이아웃을 고르고 문단을 더함
 *     bgm 유튜브 영상 id (버전마다 — 보는 동안 사이트 음악 대신)
 *     stats {r 틀(OC_STAT_RULES 또는 p:프리셋), v {항목 키: 값}}   ← TRPG 스탯 (빈 값은 안 그림)
 *     cover 표지 모양(OC_COVERS), rdeco 오른쪽 장식(OC_RDECO), scan 인식 박스(bool)
 *     outfits [{k o1~o4, n 이름, cutpos}]   ← 옷장: 한 벌 = 그림 자리 o1_full · o1_bust · o1_head · o1_cut · o1_e1~e8 (표정마다), 없는 그림은 기본 옷 것
 *     vers [{k v1~v4, n 이름, sheet 시트 (name 이름 + 위 내용 전부, vers · imgs 는 없음)}]   ← 버전(AU): 그림 자리는 v1_full · v1_o2_cut 처럼 앞에 v1_
 *       관계도(board): + nodes [{ref 인용한 캐릭터 글 번호 · img 사진 자리(g…) · t 이름표 · s 메모}], links [{a, b 노드 번호, t 관계}]
 *       인적사항(profile): + rows [{k 항목, v 내용}], refs [인용한 캐릭터 글 번호]
 *   글 안의 [이름] 은 같은 게시판에 그 이름의 캐릭터가 있으면 링크 (화면이 처리)
 *   }
 * API: oc_data(b) · oc_save(b, id, sheet, 그림 파일 f_<자리>, del 자리들) · oc_del(id)
 * 예전 캐릭터 글(sub · quotes · tags · stand · face · fields)은 읽을 때 시트로 바꿔 보여 줌
 * PHP 8.0
 */

const OC_BASE = ['full', 'bust', 'head', 'i1', 'i2', 'i3', 'cut'];   // cut = 표지 왼쪽 위 스틸컷
const OC_EXPRS = 8;        // 표정 그림 e1~e8
const OC_NODES = 12;       // 관계도 한 쪽의 사진 수 (사진 자리 g1~g24 는 시트 전체에서 나눠 씀)
const OC_GALLERY = 24;
const OC_OUTFIT = ['full', 'bust', 'head', 'cut'];   // 옷 한 벌의 그림 (+ 표정 e1~e8)
const OC_OUTFITS = 4;      // 기본 옷 말고 더할 수 있는 벌 수 (o1~o4)
const OC_VERS = 4;         // 기본 말고 더할 수 있는 버전 수 (v1~v4)
// 시트 하나의 그림 자리 → 버전마다 앞에 v1_ … 를 붙여 전부
define('OC_SLOTS', (function () {
    $e = array_map(fn($i) => 'e' . $i, range(1, OC_EXPRS));
    $one = array_merge(OC_BASE, $e, array_map(fn($i) => 'g' . $i, range(1, OC_GALLERY)));
    foreach (range(1, OC_OUTFITS) as $o) foreach (array_merge(OC_OUTFIT, $e) as $k) $one[] = 'o' . $o . '_' . $k;
    $all = $one;
    foreach (range(1, OC_VERS) as $v) foreach ($one as $k) $all[] = 'v' . $v . '_' . $k;
    return $all;
})());
const OC_LAYOUTS = ['dossier', 'column', 'center', 'diagonal', 'grid', 'log', 'board', 'profile'];
const OC_THEMES = ['noir', 'paper', 'mono', 'site'];
const OC_FX = ['wipe', 'glitch', 'slide', 'fade'];
const OC_DECO = ['tile', 'ransom', 'tape', 'dots', 'chain', 'bracket'];   // 도장(stamp) · 말랑 스티커(bubble)도 뺌 → 칸   // 외곽선+번호(line) · 구름(cloud)은 뺌 → 칸으로. ransom = 사각
const OC_FONTS = ['gothic', 'serif', 'pixel'];   // 기본 글꼴 테마 (프리셋은 p:아이디)   // 짧은 문구 한 자씩 꾸밈
const OC_STAT_RULES = ['coc7', 'dx3', 'insane', 'dnd5'];   // 스탯 틀 (항목은 화면 view.js 가 앎) + 게시판 프리셋 p:아이디
// 표지(MAIN) 모양: 예전 4 + 전신 6 + 두상(흉상)만 있어도 되는 4
const OC_COVERS = ['slab', 'arch', 'poster', 'band', 'moon', 'scenario', 'magazine', 'os', 'zine', 'sticker', 'print', 'hud', 'dossier', 'locket', 'polaroid', 'frame'];
const OC_RDECO = ['nums', 'ruler', 'paren', 'dots', 'none'];   // 표지 오른쪽 장식
const OC_OVL = ['dots', 'film', 'screen', 'noise', 'paper', 'none'];   // 캐릭터 화면 전체에 덮는 효과
const OC_PAGES = 8;
const OC_PARAS = 16;

function oc_board(string $slug): array
{
    $b = board_by_slug($slug);
    if (board_type($b) !== 'character') throw new FormError('캐릭터 게시판이 아닙니다.');
    if (!can((int)$b['read_level'])) deny();
    return $b;
}

function oc_s($v, int $n): string
{
    return mb_substr(trim(str_replace("\0", '', is_scalar($v) ? (string)$v : '')), 0, $n);
}
/** 여러 줄 글 (줄바꿈은 남김) */
function oc_text($v, int $n): string
{
    $t = str_replace(["\r\n", "\r", "\0"], ["\n", "\n", ''], is_scalar($v) ? (string)$v : '');
    return mb_substr(rtrim(preg_replace("/\n{4,}/", "\n\n\n", $t)), 0, $n);
}

/** 번호 붙은 자리 이름(e1 · o1 · v1 …): 같은 것이 겹치거나 틀리면 비어 있는 다음 번호로 */
function oc_key($k, string $pre, int $max, array &$taken): string
{
    $k = is_scalar($k) ? (string)$k : '';
    if (!preg_match('/^' . $pre . '[1-9]$/', $k) || (int)substr($k, 1) > $max || isset($taken[$k])) {
        $k = '';
        for ($i = 1; $i <= $max; $i++) if (!isset($taken[$pre . $i])) { $k = $pre . $i; break; }
    }
    if ($k !== '') $taken[$k] = true;
    return $k;
}
/** 스탯: 틀 + 값 (키는 영문 소문자 · 숫자, 값은 글자 — 비우면 버림) */
function oc_stats($in): array
{
    $in = is_array($in) ? $in : [];
    $r = (string)($in['r'] ?? '');
    $o = ['r' => in_array($r, OC_STAT_RULES, true) || preg_match('/^p:[a-z0-9]{1,12}$/', $r) ? $r : '', 'v' => []];
    if ($o['r'] === '') return $o;
    foreach (array_slice(is_array($in['v'] ?? null) ? $in['v'] : [], 0, 32, true) as $k => $v) {
        if (preg_match('/^[a-z0-9]{1,12}$/', (string)$k) && ($v = oc_s($v, 200)) !== '') $o['v'][(string)$k] = $v;
    }
    return $o;
}
/** 인식 박스 자리 {f 얼굴, b 몸: {x, y 가운데 %, s 크기 %}} (키를 그대로 지킴) */
function oc_scanbox($in): array
{
    $out = [];
    foreach (['f' => [50, 12, 40], 'b' => [26, 50, 28]] as $k => $d) {
        $b = is_array($in) && is_array($in[$k] ?? null) ? $in[$k] : [];
        $num = fn($n, $i) => is_numeric($b[$n] ?? null) ? (float)$b[$n] : $d[$i];
        $out[$k] = ['x' => max(0, min(100, round($num('x', 0), 1))), 'y' => max(0, min(100, round($num('y', 1), 1))), 's' => max(5, min(100, round($num('s', 2), 1)))];
    }
    return $out;
}
/** 유튜브 주소 · id → 영상 id (11자), 아니면 '' */
function oc_ytid($v): string
{
    $v = is_scalar($v) ? trim((string)$v) : '';
    if (preg_match('/^[\w-]{11}$/', $v)) return $v;
    return preg_match('~(?:youtu\.be/|[?&]v=|/shorts/|/embed/|/live/)([\w-]{11})~', $v, $m) ? $m[1] : '';
}
/** 스틸컷이 보이는 부분: 초점 x · y (%) · 확대(1~3) */
function oc_cutpos($c): array
{
    $c = is_array($c) ? $c : [];
    return ['x' => max(0, min(100, (int)($c['x'] ?? 50))), 'y' => max(0, min(100, (int)($c['y'] ?? 25))), 'z' => max(1, min(3, round((float)($c['z'] ?? 1), 2)))];
}

/** 시트 검사 (모르는 키는 버림, 길이 제한). $nimg = 이 글의 그림 수, $top = 맨 위 시트(버전 목록 · 그림 번호를 가짐) */
function oc_clean($in, array $opt, int $nimg, bool $top = true): array
{
    $in = is_array($in) ? $in : [];
    $o = [
        'en' => oc_s($in['en'] ?? '', 60), 'orig' => oc_s($in['orig'] ?? '', 60), 'short' => oc_s($in['short'] ?? '', 24), 'long' => oc_s($in['long'] ?? '', 200), 'quote' => oc_s($in['quote'] ?? '', 200),
        'keywords' => array_values(array_filter(array_map(fn($k) => oc_s($k, 20), array_slice((array)($in['keywords'] ?? []), 0, 6)), 'strlen')),
        'theme' => in_array($in['theme'] ?? '', OC_THEMES, true) || preg_match('/^p:[a-z0-9]{1,12}$/', (string)($in['theme'] ?? '')) ? $in['theme'] : 'noir',
        'color' => design_hex((string)($in['color'] ?? '')) ?? '',
        'fx' => in_array($in['fx'] ?? '', OC_FX, true) ? $in['fx'] : 'wipe',
        'deco' => in_array($in['deco'] ?? '', OC_DECO, true) ? $in['deco'] : 'tile',
        'orn' => !isset($in['orn']) || !empty($in['orn']),   // 표지 장식(톱니별 · 반짝이 · 바코드 스티커), 기본 켬
        // 톱니별 안 아이콘 3개 (Phosphor 이름, 비우면 캐릭터마다 정해지는 무작위)
        'icons' => array_map(fn($i) => preg_match('/^[a-z0-9-]{1,40}$/', (string)($in['icons'][$i] ?? '')) ? (string)$in['icons'][$i] : '', [0, 1, 2]),
        // 스틸컷이 보이는 부분: 초점 x · y (%) · 확대(1~3)
        'cutpos' => oc_cutpos($in['cutpos'] ?? null),
        'bgm' => oc_ytid($in['bgm'] ?? ''),   // 이 버전을 보는 동안 사이트 음악 대신 나오는 곡
        'stats' => oc_stats($in['stats'] ?? null),
        'cover' => in_array($in['cover'] ?? '', OC_COVERS, true) ? $in['cover'] : 'slab',
        // 영문 이름 표시: below 이름 아래에 따로(기본) · top / mid / bottom 이름 위 · 가운데 · 아래쪽에 필기체로 겹침
        'enpos' => in_array($in['enpos'] ?? '', ['below', 'top', 'mid', 'bottom'], true) ? $in['enpos'] : 'below',
        'rdeco' => in_array($in['rdeco'] ?? '', OC_RDECO, true) ? $in['rdeco'] : 'nums',
        'scan' => !empty($in['scan']),
        'ovl' => in_array($in['ovl'] ?? '', OC_OVL, true) ? $in['ovl'] : 'dots',
        // 인식 박스 자리: 전신 그림 안에서 가운데 x · y (%) 와 크기 s (그림 폭에 대한 %) — f 얼굴 · b 몸
        'scanbox' => oc_scanbox($in['scanbox'] ?? null),
        // 글꼴 테마: 고딕 · 명조 · 픽셀 (색 테마 theme 과 따로)
        'font' => in_array($in['font'] ?? '', OC_FONTS, true) || preg_match('/^p:[a-z0-9]{1,12}$/', (string)($in['font'] ?? '')) ? $in['font'] : 'gothic',
        'fields' => [], 'info' => null, 'no' => '', 'imgs' => [], 'items' => [], 'pages' => [], 'lines' => [], 'exprs' => [], 'outfits' => [],
    ];
    // 옷장: 기본 옷(B 그림) 말고 더한 벌 — 이름 · 스틸컷 보이는 부분 (그림은 o1_… 자리)
    $taken = [];
    foreach (array_slice((array)($in['outfits'] ?? []), 0, OC_OUTFITS) as $w) {
        if (!is_array($w)) continue;
        $o['outfits'][] = ['k' => oc_key($w['k'] ?? '', 'o', OC_OUTFITS, $taken), 'n' => oc_s($w['n'] ?? '', 12), 'cutpos' => oc_cutpos($w['cutpos'] ?? null)];
    }
    foreach (array_slice((array)($in['lines'] ?? []), 0, 30) as $l) if (($l = oc_s($l, 200)) !== '') $o['lines'][] = $l;
    if (!$o['lines'] && $o['quote'] !== '') $o['lines'] = [$o['quote']];
    $o['quote'] = $o['lines'][0] ?? '';   // 예전 화면 · 목록이 쓰는 한마디 = 첫 대사
    // 표정: 이름 + 그림 자리(e1~e8, 표정마다 고정 — 중간 것을 지워도 다른 표정의 그림이 밀리지 않게)
    $taken = [];
    foreach (array_slice((array)($in['exprs'] ?? []), 0, OC_EXPRS) as $e) {
        $o['exprs'][] = ['n' => oc_s(is_array($e) ? ($e['n'] ?? '') : $e, 12), 'k' => oc_key(is_array($e) ? ($e['k'] ?? '') : '', 'e', OC_EXPRS, $taken)];
    }
    foreach ($opt['fields'] as $f) $o['fields'][$f['k']] = oc_s($in['fields'][$f['k']] ?? '', 60);
    // 캐릭터 번호 (직접 정함, 비우면 등록 순서) · 추가 정보 [{k, v}] (항목을 더하고 뺄 수 있음, 20개까지)
    $o['no'] = oc_s($in['no'] ?? '', 8);
    if (isset($in['info']) && is_array($in['info'])) {
        $o['info'] = [];
        foreach (array_slice($in['info'], 0, 20) as $r) {
            if (!is_array($r)) continue;
            $k = oc_s($r['k'] ?? '', 20); $v = oc_s($r['v'] ?? '', 60);
            if ($k !== '' || $v !== '') $o['info'][] = ['k' => $k, 'v' => $v];
        }
    }
    if ($top) foreach (OC_SLOTS as $k) {
        $v = $in['imgs'][$k] ?? null;
        if (is_int($v) || (is_string($v) && ctype_digit($v))) { $v = (int)$v; if ($v >= 0 && $v < $nimg) $o['imgs'][$k] = $v; }
    }
    else { unset($o['imgs']); $o = ['name' => oc_s($in['name'] ?? '', 60)] + $o; }   // 버전 시트: 이름(비우면 글 제목)이 따로
    for ($i = 0; $i < 3; $i++) {
        $it = $in['items'][$i] ?? [];
        $o['items'][] = ['n' => oc_s($it['n'] ?? '', 40), 'd' => oc_text($it['d'] ?? '', 400)]
            // 소지품 쪽에서 끌어 놓은 자리 · 크기 (무대에 대한 %: 왼쪽 위 x · y, 폭 w)
            + (isset($it['x'], $it['y']) && is_numeric($it['x']) && is_numeric($it['y']) ? ['x' => max(-10, min(100, round((float)$it['x'], 1))), 'y' => max(-10, min(100, round((float)$it['y'], 1)))] : [])
            + (isset($it['w']) && is_numeric($it['w']) ? ['w' => max(8, min(90, round((float)$it['w'], 1)))] : []);
    }
    foreach (array_slice((array)($in['pages'] ?? []), 0, OC_PAGES) as $pg) {
        if (!is_array($pg)) continue;
        $paras = [];
        foreach (array_slice((array)($pg['paras'] ?? []), 0, OC_PARAS) as $p) {
            if (!is_array($p)) continue;
            $paras[] = ['t' => oc_s($p['t'] ?? '', 80), 's' => oc_s($p['s'] ?? '', 120), 'b' => oc_text($p['b'] ?? '', 8000)];
        }
        $page = [
            'id' => preg_match('/^[a-z0-9]{1,12}$/', (string)($pg['id'] ?? '')) ? $pg['id'] : bin2hex(random_bytes(4)),
            'layout' => in_array($pg['layout'] ?? '', OC_LAYOUTS, true) ? $pg['layout'] : 'column',
            't' => oc_s($pg['t'] ?? '', 60), 's' => oc_s($pg['s'] ?? '', 120), 'paras' => $paras,
        ];
        if ($page['layout'] === 'board') {
            $page['me'] = oc_text($pg['me'] ?? '', 300);   // 가운데(이 캐릭터) 사진의 설명
            if (isset($pg['mx'], $pg['my']) && is_numeric($pg['mx']) && is_numeric($pg['my'])) { $page['mx'] = max(0, min(100, round((float)$pg['mx'], 1))); $page['my'] = max(0, min(100, round((float)$pg['my'], 1))); }
            $page['nodes'] = [];
            foreach (array_slice((array)($pg['nodes'] ?? []), 0, OC_NODES) as $n) {
                if (!is_array($n)) continue;
                $img = (string)($n['img'] ?? '');
                $page['nodes'][] = ['ref' => max(0, (int)($n['ref'] ?? 0)), 'img' => preg_match('/^g([1-9]|1\d|2[0-4])$/', $img) ? $img : '',
                    't' => oc_s($n['t'] ?? '', 30), 's' => oc_s($n['s'] ?? '', 80), 'r' => oc_s($n['r'] ?? '', 20), 'd' => oc_text($n['d'] ?? '', 300)]   // d = 사진에 마우스를 올리면 뜨는 설명
                    + (isset($n['x'], $n['y']) && is_numeric($n['x']) && is_numeric($n['y']) ? ['x' => max(0, min(100, round((float)$n['x'], 1))), 'y' => max(0, min(100, round((float)$n['y'], 1)))] : []);   // 끌어 놓은 자리 (%)   // r = 가운데 캐릭터와의 관계 (끈 위)
            }
            $page['links'] = [];
            $nn = count($page['nodes']);
            foreach (array_slice((array)($pg['links'] ?? []), 0, 24) as $l) {
                $a = (int)($l['a'] ?? -1); $b = (int)($l['b'] ?? -1);
                if ($a >= 0 && $b >= 0 && $a < $nn && $b < $nn && $a !== $b) $page['links'][] = ['a' => $a, 'b' => $b, 't' => oc_s($l['t'] ?? '', 20)];
            }
        }
        if ($page['layout'] === 'profile') {
            $page['rows'] = [];
            foreach (array_slice((array)($pg['rows'] ?? []), 0, 20) as $r) if (is_array($r)) $page['rows'][] = ['k' => oc_s($r['k'] ?? '', 20), 'v' => oc_s($r['v'] ?? '', 200)];
            $page['refs'] = array_values(array_unique(array_filter(array_map('intval', array_slice((array)($pg['refs'] ?? []), 0, 12)), fn($x) => $x > 0)));
        }
        $o['pages'][] = $page;
    }
    // 버전(AU): 전부 따로인 시트 (맨 위 시트에만)
    if ($top) {
        $o['vers'] = [];
        $taken = [];
        foreach (array_slice((array)($in['vers'] ?? []), 0, OC_VERS) as $v) {
            if (!is_array($v)) continue;
            $o['vers'][] = ['k' => oc_key($v['k'] ?? '', 'v', OC_VERS, $taken), 'n' => oc_s($v['n'] ?? '', 12), 'sheet' => oc_clean($v['sheet'] ?? [], $opt, 0, false)];
        }
    }
    return $o;
}

/** 시트가 쓰는 그림 자리 (버전 시트는 앞에 v1_ …) */
function oc_used(array $s, string $pre, array &$used): void
{
    foreach (OC_BASE as $k) $used[$pre . $k] = true;
    foreach ($s['exprs'] as $e) $used[$pre . $e['k']] = true;
    foreach ($s['pages'] as $pg) foreach ($pg['nodes'] ?? [] as $n) if ($n['img'] !== '') $used[$pre . $n['img']] = true;
    foreach ($s['outfits'] as $w) {
        foreach (OC_OUTFIT as $k) $used[$pre . $w['k'] . '_' . $k] = true;
        foreach ($s['exprs'] as $e) $used[$pre . $w['k'] . '_' . $e['k']] = true;
    }
}

/** 글 → 시트 (예전 캐릭터 글은 바꿔서) */
function oc_sheet(array $p, array $opt): array
{
    $m = post_meta($p);
    $n = count(post_images($p));
    if (isset($m['oc'])) return oc_clean($m['oc'], $opt, $n);
    $q = (array)($m['quotes'] ?? []);
    $body = trim(body_plain(content_load((int)$p['id'])));
    return oc_clean([
        'en' => $m['sub'] ?? '', 'quote' => $q[0] ?? '', 'long' => $q[1] ?? '', 'keywords' => $m['tags'] ?? [], 'fields' => $m['fields'] ?? [],
        'color' => $m['color'] ?? '', 'theme' => 'site',
        'imgs' => ['full' => max(0, (int)($m['stand'] ?? 1) - 1), 'head' => max(0, (int)($m['face'] ?? 2) - 1), 'bust' => max(0, (int)($m['stand'] ?? 1) - 1)],
        'pages' => $body !== '' ? [['layout' => 'column', 't' => '소개', 'paras' => [['b' => $body]]]] : [],
    ], $opt, $n);
}

/* ---------- 게시판마다 글꼴 · 색 프리셋 (setting oc_presets = {게시판 slug: {fonts: [], colors: []}}) ---------- */
function oc_presets_all(): array
{
    $j = json_decode((string)setting('oc_presets', ''), true);
    return is_array($j) ? $j : [];
}
function oc_presets(string $slug): array
{
    $p = oc_presets_all()[$slug] ?? [];
    $lib = font_library();
    $fonts = [];
    foreach (array_slice((array)($p['fonts'] ?? []), 0, 30) as $f) {
        if (!is_array($f) || !preg_match('/^[a-z0-9]{1,12}$/', (string)($f['id'] ?? ''))) continue;
        $ok = fn($k) => isset($lib[(string)($f[$k] ?? '')]) ? (string)$f[$k] : '';
        $fonts[] = ['id' => $f['id'], 'n' => oc_s($f['n'] ?? '', 20) ?: '글꼴', 't' => $ok('t'), 'b' => $ok('b'), 'j' => $ok('j')];
    }
    $colors = [];
    foreach (array_slice((array)($p['colors'] ?? []), 0, 30) as $c) {
        if (!is_array($c) || !preg_match('/^[a-z0-9]{1,12}$/', (string)($c['id'] ?? ''))) continue;
        $hx = fn($k, $d) => design_hex((string)($c[$k] ?? '')) ?? $d;
        $colors[] = ['id' => $c['id'], 'n' => oc_s($c['n'] ?? '', 20) ?: '색', 'bg' => $hx('bg', '#111111'), 'ink' => $hx('ink', '#f2f2f2'), 'acc' => $hx('acc', '#d4141c'), 'paper' => $hx('paper', '#ece6dc')];
    }
    // 스탯 틀: 이름 + 항목 이름들 (키는 s1~s20 으로 정해짐)
    $stats = [];
    foreach (array_slice((array)($p['stats'] ?? []), 0, 30) as $s) {
        if (!is_array($s) || !preg_match('/^[a-z0-9]{1,12}$/', (string)($s['id'] ?? ''))) continue;
        $f = [];
        foreach (array_slice((array)($s['f'] ?? []), 0, 20) as $i => $x) if (($l = oc_s(is_array($x) ? ($x['l'] ?? '') : $x, 12)) !== '') $f[] = ['k' => 's' . ($i + 1), 'l' => $l];
        if ($f) $stats[] = ['id' => $s['id'], 'n' => oc_s($s['n'] ?? '', 20) ?: '스탯', 'f' => $f];
    }
    return ['fonts' => $fonts, 'colors' => $colors, 'stats' => $stats];
}
/** 프리셋 더하기 · 지우기 (그 게시판에 글을 쓸 수 있는 사람) */
function oc_preset_save(string $slug, string $kind, string $do, $data): array
{
    $b = oc_board($slug);
    if (!can((int)$b['write_level'])) deny();
    if (!in_array($kind, ['fonts', 'colors', 'stats'], true)) throw new FormError('잘못된 요청입니다.');
    $all = oc_presets_all();
    $cur = oc_presets($slug);
    if ($do === 'del') $cur[$kind] = array_values(array_filter($cur[$kind], fn($x) => $x['id'] !== (string)$data));
    else {
        if (count($cur[$kind]) >= 30) throw new FormError('프리셋은 30개까지 만들 수 있습니다.');
        $d = is_array($data) ? $data : [];
        $d['id'] = bin2hex(random_bytes(4));
        $cur[$kind][] = $d;
        $all[$slug] = $cur;
        setting_set('oc_presets', json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        $cur = oc_presets($slug);   // 검사한 값으로
    }
    $all[$slug] = $cur;
    setting_set('oc_presets', json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return oc_data($slug) + ['added' => $do === 'del' ? '' : (string)(end($cur[$kind])['id'] ?? '')];
}

function oc_data(string $slug): array
{
    $b = oc_board($slug);
    $opt = board_opt($b);
    $rows = qall('SELECT p.*, b.slug AS board_slug FROM {posts} p JOIN {boards} b ON b.id = p.board_id WHERE p.board_id = ? ORDER BY p.id ASC LIMIT 200', [$b['id']]);
    $chars = [];
    foreach ($rows as $r) {
        $imgs = post_images($r);
        $chars[] = [
            'id' => (int)$r['id'], 'name' => $r['title'], 'author' => $r['author_name'], 'at' => fmt_time($r['created_at']), 'ts' => date('Ymd His', (int)$r['created_at']),
            'sheet' => oc_sheet($r, $opt), 'srcs' => array_column($imgs, 'src'),
            'edit' => can_edit_post($r), 'url' => url('post', ['id' => $r['id']]),
        ];
    }
    return [
        'board' => ['slug' => $b['slug'], 'name' => $b['name'], 'fields' => $opt['fields'], 'img_kb' => $opt['img_kb']],
        'write' => can((int)$b['write_level']), 'chars' => $chars,
        'layouts' => OC_LAYOUTS, 'themes' => OC_THEMES, 'fx' => OC_FX,
        'presets' => oc_presets($b['slug']),
        // 연결된 글꼴 (관리 > 디자인의 글꼴 목록): 이름 · 글꼴 이름 · 언어 + 불러올 CSS
        'fonts' => array_values(array_map(fn($id, $f) => ['id' => $id, 'name' => $f['name'], 'family' => $f['family'], 'langs' => $f['langs'], 'cat' => $f['cat']], array_keys(font_library()), font_library())),
        'font_assets' => (function () { [$l, $f] = font_preview_assets(); return ['links' => $l, 'faces' => $f]; })(),
    ];
}

/** 저장: 새 캐릭터(id 0) 또는 고치기. 그림은 자리마다 f_<자리> 로 새로 올리거나 del 로 빼기 */
function oc_save(string $slug, int $id, $sheet, string $name): array
{
    $b = oc_board($slug);
    $opt = board_opt($b);
    $existing = null;
    if ($id) {
        $existing = post_by_id($id);
        if ((int)$existing['board_id'] !== (int)$b['id'] || !can_edit_post($existing)) deny();
    } elseif (!can((int)$b['write_level'])) deny();
    if (!can(LV_ADMIN) && !rate_allow('write:' . rate_actor(), 10, 60)) throw new FormError('너무 빠르게 저장하고 있습니다. 잠시 후 다시 시도해 주십시오.');
    $name = oc_s($name, 60);
    if ($name === '') throw new FormError('캐릭터 이름을 입력해 주십시오.');

    // 그림: 지금 있는 것 → 자리별로 남기기 · 바꾸기 · 빼기 (자리가 없는 그림은 정리)
    $before = $existing ? post_images($existing) : [];
    $old = $existing ? oc_sheet($existing, $opt)['imgs'] : [];
    $del = array_flip(array_filter(explode(',', (string)($_POST['del'] ?? ''))));
    // 쓰이는 자리: 기본 7 + 표정 수만큼 + 관계도 사진이 가리키는 것 + 옷장 · 버전마다 같은 것 (나머지 그림은 정리됨)
    $pre = oc_clean(is_array($sheet) ? $sheet : [], $opt, 0);
    $used = [];
    oc_used($pre, '', $used);
    foreach ($pre['vers'] as $v) oc_used($v['sheet'], $v['k'] . '_', $used);
    // 버전 복제: 새 자리 → 원래 자리 (원래 자리의 그림을 같이 씀)
    $copy = json_decode((string)($_POST['copy'] ?? ''), true);
    $copy = is_array($copy) ? $copy : [];
    $images = [];
    $slots = [];
    foreach (OC_SLOTS as $k) {
        if (!isset($used[$k])) continue;
        $im = null;
        $f = $_FILES['f_' . $k] ?? null;
        if (is_array($f) && !is_array($f['name'] ?? null)) {
            $err = null;
            $im = post_image_store($f, $opt, $err);
            if ($err) { post_images_cleanup(array_merge($before, $images), array_merge($before)); throw new FormError($err); }
        }
        // 바깥 주소로 정한 그림 (https)
        $uu = trim((string)($_POST['u_' . $k] ?? ''));
        if (!$im && $uu !== '' && post_img_ok($uu) && strpos($uu, 'https://') === 0) $im = ['src' => $uu, 'w' => 0, 'h' => 0];
        // 복제: 원래 자리가 이번에 정해졌으면(앞 버전에 새로 올린 그림 등) 그것, 아니면 예전 그림 (원래 자리를 뺐으면 안 따라옴)
        $from = is_string($copy[$k] ?? null) && !isset($del[$copy[$k]]) ? $copy[$k] : '';
        if (!$im && $from !== '' && isset($slots[$from])) $im = $images[$slots[$from]];
        elseif (!$im && $from !== '' && isset($old[$from], $before[$old[$from]])) $im = $before[$old[$from]];
        elseif (!$im && !isset($del[$k]) && isset($old[$k], $before[$old[$k]])) $im = $before[$old[$k]];
        if ($im) {
            $at = array_search($im['src'], array_column($images, 'src'), true);
            if ($at === false) { $images[] = $im; $at = count($images) - 1; }
            $slots[$k] = $at;
        }
    }
    $in = is_array($sheet) ? $sheet : [];
    $in['imgs'] = $slots;
    $oc = oc_clean($in, $opt, count($images));
    // 검색 · 요약용 본문: 문구 + 문단 글
    $plain = [];
    foreach (['short', 'long', 'quote'] as $k) if ($oc[$k] !== '') $plain[] = $oc[$k];
    foreach (array_merge([$oc], array_column($oc['vers'], 'sheet')) as $i => $s) {
        if ($i) foreach (['short', 'long', 'quote'] as $k) if ($s[$k] !== '') $plain[] = $s[$k];
        foreach ($s['pages'] as $pg) foreach ($pg['paras'] as $p) $plain[] = trim($p['t'] . ' ' . $p['b']);
    }
    $content = mb_substr(implode("\n", array_filter($plain, 'strlen')), 0, 60000);
    $meta = $existing ? post_meta($existing) : [];
    foreach (['sub', 'quotes', 'tags', 'stand', 'face', 'color', 'fields'] as $k) unset($meta[$k]);   // 예전 형식은 시트로 옮겨짐
    $meta['oc'] = $oc;
    $pid = post_save($existing, $b, ['title' => $name, 'content' => $content, 'author_name' => ''], $images, $meta);
    post_images_cleanup($before, $images);
    return oc_data($slug) + ['saved' => $pid];
}
