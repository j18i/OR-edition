<?php
defined('APP') || exit;

/**
 * 디자인 설정 — 기본 화면 · 컬러 · 폰트 · 테마(메뉴/메인/애니메이션).
 * 저장 형태는 design_normalize() 가 정한 배열 하나. 출력은 ./?r=css 로 CSS 파일처럼 내보냄(캐시됨).
 * 스킨은 layout.html <head> 에 {{assets}} 만 넣으면 됨.
 */

// ---------- 컬러 ----------

const DESIGN_COLORS = [
    'base'      => ['메인 베이스', '패널·카드 면'],
    'base-sub'  => ['서브 베이스', '페이지 배경'],
    'text'      => ['메인 텍스트', '본문·제목'],
    'text-sub'  => ['서브 텍스트', '설명·날짜 등 보조 정보'],
    'point'     => ['메인 포인트', '버튼·강조·선택 상태'],
    'point-sub' => ['서브 포인트', '보조 강조·태그'],
    'base-op'   => ['불투명 베이스', '겹쳐 뜨는 패널·오버레이'],
    'text-op'   => ['불투명 텍스트', '선·구분선·옅은 면'],
];

/** 색 조합 (컬러 섹션 빠른 선택용) */
const DESIGN_PALETTES = [
    'mono' => ['MONO / HUD', [
        'base' => '#F5F5F5FF', 'base-sub' => '#DCDCDCFF', 'text' => '#0A0A0AFF', 'text-sub' => '#6F6F6FFF',
        'point' => '#0A0A0AFF', 'point-sub' => '#FFFFFFFF', 'base-op' => '#F5F5F5B3', 'text-op' => '#0A0A0A1A',
    ]],
    'cobalt' => ['PAPER / COBALT', [
        'base' => '#FAFAF7FF', 'base-sub' => '#E9E8E3FF', 'text' => '#121212FF', 'text-sub' => '#6E6D68FF',
        'point' => '#1D3BFFFF', 'point-sub' => '#C9F31DFF', 'base-op' => '#FAFAF7CC', 'text-op' => '#12121214',
    ]],
    'signal' => ['SIGNAL / LIME', [
        'base' => '#161616FF', 'base-sub' => '#0B0B0BFF', 'text' => '#EDEDE8FF', 'text-sub' => '#8A8A84FF',
        'point' => '#D2F22AFF', 'point-sub' => '#FF5A1FFF', 'base-op' => '#161616CC', 'text-op' => '#EDEDE81A',
    ]],
    'hazard' => ['HAZARD / ORANGE', [
        'base' => '#F4F2EEFF', 'base-sub' => '#E2DFD8FF', 'text' => '#1A1A1AFF', 'text-sub' => '#75716BFF',
        'point' => '#FF4F12FF', 'point-sub' => '#FFD400FF', 'base-op' => '#F4F2EECC', 'text-op' => '#1A1A1A14',
    ]],
    'library' => ['STICKER / LIBRARY', [
        'base' => '#FBFAF6FF', 'base-sub' => '#B7B6B0FF', 'text' => '#1B1B1BFF', 'text-sub' => '#6A6862FF',
        'point' => '#E8621EFF', 'point-sub' => '#2E54A8FF', 'base-op' => '#FBFAF6D9', 'text-op' => '#1B1B1B1F',
    ]],
    'cream' => ['CREAM / CAFE', [
        'base' => '#FFF9F0FF', 'base-sub' => '#F1E6D6FF', 'text' => '#3B2F2AFF', 'text-sub' => '#8C7B70FF',
        'point' => '#C8693AFF', 'point-sub' => '#7A9E7EFF', 'base-op' => '#FFF9F0CC', 'text-op' => '#3B2F2A14',
    ]],
    'neon' => ['NEON / NIGHT', [
        'base' => '#14121CFF', 'base-sub' => '#0A0910FF', 'text' => '#F2EEFFFF', 'text-sub' => '#8E89A6FF',
        'point' => '#FF3DCAFF', 'point-sub' => '#36E3F0FF', 'base-op' => '#14121CCC', 'text-op' => '#F2EEFF1A',
    ]],
    'pastel' => ['PASTEL / MACARON', [
        'base' => '#FFFFFFFF', 'base-sub' => '#F3EEFBFF', 'text' => '#3A3550FF', 'text-sub' => '#8D88A3FF',
        'point' => '#9C8CF0FF', 'point-sub' => '#FFB4C8FF', 'base-op' => '#FFFFFFCC', 'text-op' => '#3A355014',
    ]],
];

// ---------- 기본 화면 ----------

/** 키 => [이름, 설명, 종류, 옵션|[최소,최대,간격], 기본값, 단위] */
/** 여백 단계 → 배율 (지금 정해 둔 값들에 곱함: 하나로 맞추지 않고 비례해서) */
const DESIGN_PAD = ['xs' => 0.6, 's' => 0.8, 'm' => 1, 'l' => 1.3, 'xl' => 1.6];
const DESIGN_BASE = [
    'size'     => ['기본 글자 크기', '', 'range', [11, 16, 1], 13, 'px'],
    'lh'       => ['줄 간격', '', 'range', [1.2, 2.0, 0.05], 1.55, '×'],
    'ls'       => ['자간', '', 'range', [-0.05, 0.1, 0.005], 0, 'em'],
    'width'    => ['내용 최대 폭', '글 · 목록이 이보다 넓어지지 않음', 'range', [720, 1600, 20], 1080, 'px'],
    'appw'     => ['앱 화면 폭', '0이면 화면 폭 전체', 'range', [0, 960, 10], 480, 'px'],
    'radius'   => ['둥글기', '0이면 직각', 'range', [0, 20, 1], 8, 'px'],
    'pad'      => ['전체 여백', '글 · 목록 · 창 안쪽 여백 — 지금 값에 비례해서', 'choice', ['xs' => '꽤 작게', 's' => '작게', 'm' => '보통', 'l' => '크게', 'xl' => '꽤 크게'], 'm', ''],
    'wpad'     => ['위젯 · 블록 여백', '메인 화면 블록(그리드) · 방 위젯 안쪽 — 지금 값에 비례해서', 'choice', ['xs' => '꽤 작게', 's' => '작게', 'm' => '보통', 'l' => '크게', 'xl' => '꽤 크게'], 'm', ''],
    'line'     => ['선 두께', '', 'choice', ['1' => '1px 가늘게', '2' => '2px 두껍게'], '1', ''],
    'button'   => ['전송 버튼', '저장 · 전송 버튼을 눌렀을 때', 'choice', ['basic' => '기본', 'morph' => 'MORPH', 'bar' => '진행 막대', 'pulse' => '맥박', 'dots' => '점 세 개'], 'basic', ''],
    'hover'    => ['버튼 마우스오버', '', 'choice', ['lift' => '떠오름', 'fill' => '채움', 'scale' => '커짐', 'ring' => '테두리 빛', 'underline' => '밑줄', 'shine' => '반짝 스침', 'sink' => '눌려 들어감'], 'lift', ''],
    'bg_img'   => ['배경 이미지', '', 'image', null, '', ''],
    'bg_blend' => ['이미지 합성', '', 'choice', ['normal' => '보통', 'multiply' => '곱하기', 'screen' => '스크린', 'overlay' => '오버레이', 'soft-light' => '소프트 라이트',
                    'darken' => '어둡게', 'lighten' => '밝게', 'color-burn' => '번', 'difference' => '차이', 'luminosity' => '광도'], 'normal', ''],
    'bg_size'  => ['이미지 크기', '', 'choice', ['cover' => '화면 채우기', 'contain' => '전체 보이기', 'tile' => '바둑판 반복'], 'cover', ''],
    'bg_fixed' => ['이미지 고정', '', 'choice', ['scroll' => '같이 스크롤', 'fixed' => '고정'], 'fixed', ''],
    'bg'       => ['배경 무늬', '색 · 이미지 위에 겹침', 'choice', ['none' => '없음', 'grid' => '격자', 'dot' => '점', 'lines' => '줄', 'noise' => '노이즈', 'diag' => '사선', 'check' => '체크', 'wave' => '물결'], 'none', ''],
    'scroll'   => ['스크롤바', '', 'choice', ['thin' => '얇게', 'default' => '기본', 'hidden' => '숨김'], 'thin', ''],
    'icon'     => ['아이콘 굵기', '', 'choice', ['thin' => 'Thin', 'light' => 'Light', 'regular' => 'Regular', 'bold' => 'Bold', 'fill' => 'Fill'], 'regular', ''],
    'select'   => ['드래그 시 글자색', '', 'choice', ['point' => '메인 포인트', 'point-sub' => '서브 포인트', 'text' => '메인 텍스트'], 'point', ''],
];

// ---------- 테마 ----------

const DESIGN_MENU = [
    'pos'   => ['위치', ['top' => '위', 'bottom' => '아래', 'left' => '왼쪽', 'right' => '오른쪽'], 'top'],
    'mode'  => ['붙임', ['attach' => '가장자리에 붙임', 'float' => '띄워서'], 'attach'],
    'dock'  => ['홈 배치', ['basic' => '기본', 'hud' => '바형', 'rail' => '사이드 레일'], 'basic'],   // 메뉴 · 조작 패널 · 플레이어 자리 (assets/docks.css)
    'round' => ['둥글기', ['0' => '0', '1' => '1', '2' => '2', '3' => '3'], '3'],   // 0 직각 · 1 살짝 · 2 둥글게 · 3 알약 (둥글기 최대값에 비례)
    'style' => ['모양', ['bar' => '바', 'tab' => '탭', 'dock' => '도크 (아이콘)', 'index' => '목차', 'pill' => '알약', 'line' => '라인 (대문자)', 'stamp' => '도장',
        'bracket' => '괄호', 'block' => '블록', 'marker' => '형광펜', 'slash' => '슬래시', 'tick' => '눈금자', 'file' => '파일 탭'], 'bar'],
    // 툴바(메인 화면의 프로필 · 로그아웃 · 확대 · 축소 · 편집 단추 줄) 자리 — 메뉴와 같은 쪽이면 화면에서는 반대쪽으로 비킴 (design_tools_eff)
    'tools' => ['툴바 위치', ['bl' => '왼쪽 아래', 'br' => '오른쪽 아래', 'tl' => '왼쪽 위', 'tr' => '오른쪽 위', 'ml' => '왼쪽', 'mr' => '오른쪽'], 'bl'],   // ml · mr = 옆 가운데 세로 줄
];
/**
 * 홈 배치 · 모양마다 어울리는 짝 (없는 키는 전부 됨). 고르는 차례는 DESIGN_MENU_ORDER(위치 → 붙임 → 홈 배치 → 둥글기 → 모양):
 * 위에서 고른 값과 어울리지 않는 아래 선택지는 숨기고, 저장 · 읽을 때 맞지 않는 아래 값은 기본값(안 되면 첫 값)으로
 * - 사이드 레일: 화면 왼쪽 · 오른쪽 가장자리에 붙는 세로 막대 → 위치 왼쪽 · 오른쪽, 붙임만, 아이콘 칸에서 살아나는 모양만
 * - 바형: 오른쪽은 조작 패널 자리 → 위 · 왼쪽. 칸이 각지게 바뀌어 알약 · 도장 · 도크 · 형광펜은 구별이 안 됨
 * - 라인 · 슬래시 · 눈금자 · 파일 탭은 가로로 늘어서는 모양이라 위 · 아래만, 파일 탭은 가장자리에 붙여야 탭이 바닥선에 닿음
 */
const DESIGN_MENU_ORDER = ['pos', 'mode', 'dock', 'round', 'style', 'tools'];
const DESIGN_MENU_FIT = [
    'dock' => [
        'hud'  => ['pos' => ['top', 'left'], 'style' => ['bar', 'tab', 'index', 'line', 'bracket', 'block', 'slash', 'tick', 'file'], 'tools' => ['bl']],   // 바형 · 레일은 툴바 자리가 정해져 있음
        'rail' => ['pos' => ['left', 'right'], 'mode' => ['attach'], 'style' => ['dock', 'pill', 'stamp', 'block'], 'tools' => ['bl']],
    ],
    'style' => [
        'line'  => ['pos' => ['top', 'bottom']],
        'slash' => ['pos' => ['top', 'bottom']],
        'tick'  => ['pos' => ['top', 'bottom']],
        'file'  => ['pos' => ['top', 'bottom'], 'mode' => ['attach']],
    ],
];
/** 메뉴 모양 전부: 엔진 것 + 디자인 팩 것(pack.json menus: [{key, name, desc, css}] → id 팩.key, 클래스 nav-팩-key) */
function design_menu_styles(): array
{
    $l = DESIGN_MENU['style'][1];
    foreach (pack_design_parts('menus') as $id => $x) $l[$id] = $x['name'];
    return $l;
}
/** 메뉴 모양 → 클래스에 쓰는 이름 (팩 것은 점 → 빼기: pack-a.desktop → pack-a-desktop) */
function design_menu_cls(string $style): string
{
    return effect_class($style);
}

/** 메뉴 값 $m 에서 $k 까지(DESIGN_MENU_ORDER 차례)만 보고 규칙에 맞는지 */
function design_menu_ok(array $m, string $k): bool
{
    $fixed = array_slice(DESIGN_MENU_ORDER, 0, array_search($k, DESIGN_MENU_ORDER, true) + 1);
    foreach (['dock', 'style'] as $g) {
        if (!in_array($g, $fixed, true)) continue;
        foreach (DESIGN_MENU_FIT[$g][$m[$g] ?? ''] ?? [] as $x => $vals) if (in_array($x, $fixed, true) && !in_array((string)($m[$x] ?? ''), $vals, true)) return false;
    }
    return true;
}
/** $k 에서 고를 수 있는 값 (위 칸 값은 그대로 두고) */
function design_menu_opts(array $m, string $k): array
{
    $all = array_map('strval', array_keys($k === 'style' ? design_menu_styles() : DESIGN_MENU[$k][1]));
    return array_values(array_filter($all, fn($v) => design_menu_ok([$k => $v] + $m, $k)));
}
/** 메뉴 설정을 어울리는 값으로 (위치 → 붙임 → 홈 배치 → 둥글기 → 모양 차례로, 위 칸이 이김) */
function design_menu_fit(array $m): array
{
    foreach (DESIGN_MENU_ORDER as $k) {
        $ok = design_menu_opts($m, $k);
        if ($ok && !in_array((string)($m[$k] ?? ''), $ok, true)) $m[$k] = in_array((string)DESIGN_MENU[$k][2], $ok, true) ? DESIGN_MENU[$k][2] : $ok[0];
    }
    return $m;
}
/** 모달: 넓은 화면(1024px~)에서 게시판 등 창이 열리는 방식 (client/src/app.css 의 body.sheet-*) */
const DESIGN_MODAL = ['center' => '가운데로 열림', 'push' => '밀어내며 열림', 'right' => '우측에 열림'];
const DESIGN_MAIN = [
    'type'      => ['메인 화면', ['oneroom' => '원룸형 (도트 방)', 'grid' => '그리드형 (블록)'], 'oneroom'],
    'room_menu' => ['원룸에서 메뉴', ['1' => '따로 출력', '0' => '출력 안 함 (가구가 메뉴)'], '1'],
];

/** 애니메이션 테마: 이름, 설명, CSS 변수 */
const DESIGN_MOTIONS = [
    'bounce' => ['BOUNCE', '통통 튀는 큰 반응', [
        'ani-k' => '1.25', 'ease' => 'cubic-bezier(.34,1.56,.64,1)', 'ease-back' => 'cubic-bezier(.3,2,.4,1)',
        'lift' => '-3px', 'press' => '.9', 'hover-shadow' => '0 3px 0 var(--text)', 'rise' => '16px', 'grow' => '.94'
    ]],
    'smooth' => ['SMOOTH', '적당하고 부드러운 반응', [
        'ani-k' => '1', 'ease' => 'cubic-bezier(.2,.8,.2,1)', 'ease-back' => 'cubic-bezier(.3,1.6,.5,1)',
        'lift' => '-1px', 'press' => '.97', 'hover-shadow' => '0 2px 0 var(--text)', 'rise' => '8px', 'grow' => '1'
    ]],
    'simple' => ['SIMPLE', '색과 투명도만 바뀌는 변화', [
        'ani-k' => '.8', 'ease' => 'ease', 'ease-back' => 'ease',
        'lift' => '0px', 'press' => '1', 'hover-shadow' => 'none', 'rise' => '0px', 'grow' => '1'
    ]],
    'elastic' => ['ELASTIC', '고무줄처럼 출렁이는 움직임', [
        'ani-k' => '1.4', 'ease' => 'cubic-bezier(.68,-.55,.27,1.55)', 'ease-back' => 'cubic-bezier(.5,2.2,.4,.9)',
        'lift' => '-4px', 'press' => '.88', 'hover-shadow' => '0 4px 0 var(--text)', 'rise' => '24px', 'grow' => '.9'
    ]],
    'snappy' => ['SNAPPY', '짧고 단단한 움직임', [
        'ani-k' => '.6', 'ease' => 'cubic-bezier(.2,0,0,1)', 'ease-back' => 'cubic-bezier(.2,1.2,.4,1)',
        'lift' => '-2px', 'press' => '.95', 'hover-shadow' => '0 2px 0 var(--text)', 'rise' => '6px', 'grow' => '1'
    ]],
    'float' => ['FLOAT', '느리고 부드러운 떠오름', [
        'ani-k' => '1.8', 'ease' => 'cubic-bezier(.4,0,.2,1)', 'ease-back' => 'cubic-bezier(.34,1.3,.64,1)',
        'lift' => '-4px', 'press' => '.98', 'hover-shadow' => '0 8px 16px var(--text-op)', 'rise' => '20px', 'grow' => '.98'
    ]],
    'none' => ['STILL', '애니메이션 없음', [
        'ani-k' => '0', 'ease' => 'linear', 'ease-back' => 'linear',
        'lift' => '0px', 'press' => '1', 'hover-shadow' => 'none', 'rise' => '0px', 'grow' => '1'
    ]],
];

/** 화면 효과: 효과 팩(kind=effect)이 정함 — id => [이름, 설명] (core/packs.php effect_list). 기본 효과는 assets/packs/base-effects */
function design_looks(): array
{
    $l = ['none' => ['NONE', '효과 없음']];
    foreach (effect_list() as $id => $e) $l[$id] = [$e['name'], $e['desc']];
    return $l;
}

/** 창 · 패널: 홈 위 창, 편집 줄, 옆 창, 말풍선, 알림, 플레이어 패널 같은 떠 있는 것들의 바탕 */
const DESIGN_PANELS = [
    'glass' => ['GLASS', '뒤가 흐리게 비치는 유리 (기본)', ':root{}'],
    'solid' => ['SOLID', '메인 베이스 색 그대로의 면', ':root{--pn-bg:var(--base);--pn-blur:none}'],
    'frost' => ['FROST', '짙게 흐린 서리 유리', ':root{--pn-bg:color-mix(in srgb,var(--base) 58%,transparent);--pn-blur:blur(22px) saturate(1.4)}'],
    'tint'  => ['TINT', '포인트 색이 섞인 유리', ':root{--pn-bg:color-mix(in srgb,var(--point) 14%,var(--base-op));--pn-blur:blur(12px)}'],
    'dots'  => ['DOTS', '작은 점 무늬의 모눈 종이', ':root{--pn-bg:radial-gradient(var(--line) 1px,transparent 1.4px) 0 0/8px 8px,var(--base);--pn-blur:none}'],
    'stripe' => ['STRIPE', '옅은 사선 줄무늬', ':root{--pn-bg:repeating-linear-gradient(-45deg,color-mix(in srgb,var(--text) 6%,transparent) 0 2px,transparent 2px 9px),var(--base);--pn-blur:none}'],
    'grid'  => ['GRID', '옅은 격자 무늬', ':root{--pn-bg:linear-gradient(var(--line) 1px,transparent 1px) 0 0/12px 12px,linear-gradient(90deg,var(--line) 1px,transparent 1px) 0 0/12px 12px,var(--base);--pn-blur:none}'],
];

/** 창 · 패널 전부: 엔진 것 + 디자인 팩 것. id => [이름, 설명, ':root{변수}', 덧입히는 CSS 주소|null] */
function design_panels(): array
{
    $l = [];
    foreach (DESIGN_PANELS as $k => [$n, $ds, $c]) $l[$k] = [$n, $ds, $c, null];
    foreach (pack_design_parts('panels') as $id => $x) $l[$id] = [$x['name'], $x['desc'], ':root{' . $x['vars'] . '}', $x['css']];
    return $l;
}

/** 버튼 모양: 엔진 기본 + 디자인 팩 것 (모양은 팩 CSS 가 .bt-<id> 아래에서 바꿈) */
function design_buttons(): array
{
    $l = ['basic' => ['BASIC', '선 · 둥글기 설정을 따르는 기본 버튼', ':root{}', null]];
    foreach (pack_design_parts('buttons') as $id => $x) $l[$id] = [$x['name'], $x['desc'], ':root{' . $x['vars'] . '}', $x['css']];
    return $l;
}

/** 색 조합 전부: 엔진 것 + 디자인 팩 것. id => [이름, 색] */
function design_palettes(): array
{
    $l = DESIGN_PALETTES;
    foreach (pack_design_parts('palettes') as $id => $x) $l[$id] = [$x['name'], $x['colors']];
    return $l;
}

/** 고른 창 · 패널 · 버튼 모양의 덧입히는 CSS 주소 (디자인 CSS 다음에 씀) */
function design_part_css(?array $d = null): array
{
    $d = $d ?? design_get();
    return array_values(array_filter([design_panels()[$d['theme']['panel']][3] ?? null, design_buttons()[$d['theme']['button']][3] ?? null,
        pack_design_parts('menus')[$d['theme']['menu']['style']]['css'] ?? null]));
}

/** 뮤직 플레이어 모양 (assets/music.css .mp-<키>) */
/** 환경음: id => [이름, 아이콘, 파일(assets/sounds/), 처음 음량] — 음량은 관리자가 사이트마다 정함 (모든 방문자에게 같게) */
const AMBIENT_SOUNDS = [
    'rain' => ['빗소리', 'cloud-rain', 'rain.mp3', 35],
    'thunder' => ['천둥', 'cloud-lightning', 'thunder.mp3', 0],
    'wind' => ['바람', 'wind', 'wind.mp3', 0],
    'pencil' => ['연필', 'pencil-simple-line', 'pencil.mp3', 0],
    'keys' => ['키보드', 'keyboard', 'keys.mp3', 0],
    'iphone' => ['아이폰', 'device-mobile', 'iphone.mp3', 0],
    'bell' => ['풍경', 'bell-simple', 'bell.mp3', 0],
    'coffee' => ['커피', 'coffee', 'coffee.mp3', 0],
    'cafe' => ['카페', 'storefront', 'cafe.mp3', 0],
];

const DESIGN_MUSIC = [
    'cd'     => ['CD', '재생 중 빙글빙글 도는 CD'],
    'lp'     => ['LP', '바늘이 내려오는 턴테이블'],
    'modern' => ['MODERN', '곡 그림과 진행 막대의 유리 카드'],
    'cassette' => ['CASSETTE', '릴이 도는 카세트 테이프'],
    'line' => ['LINE', '화면 끝에 붙는 한 줄 막대 (곡 이름 · 진행 · 단추)'],
    'mini' => ['MINI', '소리에 맞춰 출렁이는 막대'],
];
const DESIGN_MUSIC_CORNERS = ['br' => '오른쪽 아래', 'bl' => '왼쪽 아래', 'tr' => '오른쪽 위', 'tl' => '왼쪽 위'];

/**
 * 유튜브 주소 → ['list' => 재생목록 id, 'video' => 영상 id]. 둘 다 있으면 그 영상부터 목록 재생, 영상만 있으면 한 곡 반복.
 * 받는 꼴: …list=PL… · watch?v=… · youtu.be/… · shorts/… · embed/… · 목록 id(PL… 등 13자 이상) · 영상 id(11자)
 */
function music_source(string $v): array
{
    $v = trim($v);
    $out = ['list' => '', 'video' => ''];
    if (preg_match('/[?&]list=([A-Za-z0-9_-]{10,64})/', $v, $m)) $out['list'] = $m[1];
    if (preg_match('~(?:[?&]v=|youtu\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])~', $v, $m)) $out['video'] = $m[1];
    if ($out['list'] === '' && $out['video'] === '') {
        if (preg_match('/^[A-Za-z0-9_-]{11}$/', $v)) $out['video'] = $v;
        elseif (preg_match('/^[A-Za-z0-9_-]{12,64}$/', $v)) $out['list'] = $v;
    }
    return $out;
}

/** 뮤직 플레이어 설정. active = 켜짐 + (재생목록이나 곡 또는 환경음) */
function music_cfg(): array
{
    $m = design_get()['theme']['music'];
    $m['amb_list'] = music_amb_list($m);
    return $m + ['active' => $m['on'] === '1' && ($m['list'] !== '' || $m['video'] !== '' || $m['amb_list'])];
}

/** 방문자에게 보낼 환경음: 모든 소리 [{id, name, icon, src, v}] — v = 관리자가 정한 처음 음량 (방문자는 자기 플레이어에서 따로 조절) */
function music_amb_list(array $m): array
{
    if (($m['ambient'] ?? '0') !== '1') return [];
    $out = [];
    foreach (AMBIENT_SOUNDS as $k => [$name, $icon, $file]) {
        $v = (int)($m['amb'][$k] ?? 0);
        if (is_file(ROOT . '/assets/sounds/' . $file)) $out[] = ['id' => $k, 'name' => $name, 'icon' => $icon, 'src' => asset_url('assets/sounds/' . $file), 'v' => $v];
    }
    return $out;
}

const DESIGN_ANI_DEFAULT = 240; // ms
const DESIGN_ANI_MAX = 2000;
const DESIGN_PRESET_MAX = 30;

/** 기본값 전체 */
function design_default(): array
{
    $base = [];
    foreach (DESIGN_BASE as $k => $d) $base[$k] = $d[4];
    return [
        'colors' => DESIGN_PALETTES['mono'][1],
        'ani' => DESIGN_ANI_DEFAULT,
        'base' => $base,
        'fonts' => [
            'order' => 'en-ja-ko',
            'roles' => [
                'body'    => ['en' => FONT_DEFAULT, 'ja' => 'noto-sans-jp', 'ko' => FONT_DEFAULT],   // 기본 글꼴 (core/fonts.php FONT_DEFAULT)
                'head'    => ['en' => FONT_DEFAULT, 'ja' => 'noto-sans-jp', 'ko' => FONT_DEFAULT],
                'display' => ['en' => 'anton', 'ja' => '', 'ko' => FONT_DEFAULT],
                'mono'    => ['en' => 'dm-sans', 'ja' => 'noto-sans-jp', 'ko' => FONT_DEFAULT],   // 라벨 · 숫자: 관리 화면과 같은 DM Sans
            ],
            'v' => 2,   // 2 = 기본 글꼴을 FONT_DEFAULT 로 바꾼 뒤 (예전 기본값 Pretendard 를 옮김)
        ],
        'theme' => [
            'menu' => ['pos' => 'top', 'mode' => 'attach', 'style' => 'bar', 'round' => '3', 'dock' => 'basic', 'tools' => 'bl'],
            'modal' => 'center',   // 넓은 화면의 창 열림 (DESIGN_MODAL)
            'cursor' => ['img' => '', 'size' => 32, 'pointer' => '', 'text' => '', 'grab' => '', 'wait' => '', 'deny' => '', 'hot' => []],   // hot = 종류마다 누르는 끝 "x,y" (그림 폭 · 높이 비율, 없으면 자동)   // 마우스 커서 그림 (PNG · GIF · WebP — GIF 는 움직임 그대로, assets/cursor.js)
            'main' => ['type' => 'oneroom', 'room_menu' => '1'],
            'motion' => 'smooth',
            'look' => 'none',
            'panel' => 'glass',
            'button' => 'basic',   // 버튼 모양 (디자인 팩이 더함)
            'pack' => '',   // 디자인 팩 id: 그 팩의 CSS 를 사이트에 덧입힘
            'fx_opts' => [],   // 화면 효과별 조절 값 {효과 id: {키: 값}} (효과 팩의 options)
            // 로고: 이미지가 있으면 이미지, 없으면 글자 로고 (글자·줄나눔·글꼴·크기·회전·자간·줄 간격)
            'logo' => ['img' => '', 'img_h' => 32, 'text' => '', 'font' => '', 'size' => 18, 'rot' => 0, 'ls' => 0, 'lh' => 1],
            // 뮤직 플레이어: 유튜브 재생목록을 사이트 바깥 틀에서 재생 (페이지를 옮겨도 끊기지 않음)
            'music' => ['on' => '0', 'list' => '', 'video' => '', 'skin' => 'modern', 'corner' => 'br', 'shuffle' => '0', 'ambient' => '1', 'amb' => array_map(fn($s) => $s[3], AMBIENT_SOUNDS)],
        ],
    ];
}

/** 전체 테마 (모든 설정을 한 번에 바꾸는 세트): 디자인 팩의 프리셋 — id => [이름, 설명, 디자인 값, 팩 id]. 기본 세트는 assets/packs/base-design */
function design_themes(): array
{
    return pack_design_themes();
}

/** #RGB, #RRGGBB, #RRGGBBAA → #RRGGBBAA (대문자). 잘못된 값은 null */
function design_hex(string $v): ?string
{
    $v = strtoupper(trim($v));
    if (preg_match('/^#([0-9A-F])([0-9A-F])([0-9A-F])$/', $v, $m)) $v = "#$m[1]$m[1]$m[2]$m[2]$m[3]$m[3]";
    if (preg_match('/^#[0-9A-F]{6}$/', $v)) $v .= 'FF';
    return preg_match('/^#[0-9A-F]{8}$/', $v) ? $v : null;
}

/** 아무 배열이나 받아서 올바른 디자인 값만 남김. $strict = true 면 틀린 색에서 오류 */
function design_normalize($in, bool $strict = false): array
{
    $in = is_array($in) ? $in : [];
    // B 팩(레트로)은 A 팩으로 합쳐짐: 예전에 고른 pack-b.<키>(창 · 버튼 · 효과 · 효과 설정) → pack-a.<키>
    $js = json_encode($in, JSON_UNESCAPED_UNICODE);
    if ($js !== false && strpos($js, '"pack-b.') !== false) $in = json_decode(str_replace('"pack-b.', '"pack-a.', $js), true) ?: $in;
    $d = design_default();

    foreach (DESIGN_COLORS as $k => [$label]) {
        $v = isset($in['colors'][$k]) && is_string($in['colors'][$k]) ? design_hex($in['colors'][$k]) : null;
        if ($v) $d['colors'][$k] = $v;
        elseif ($strict) throw new FormError("$label 색이 올바르지 않습니다. (#RRGGBBAA)");
    }
    if (isset($in['ani']) && is_numeric($in['ani'])) $d['ani'] = clamp((int)$in['ani'], 0, DESIGN_ANI_MAX);

    foreach (DESIGN_BASE as $k => [, , $type, $opt]) {
        $v = $in['base'][$k] ?? null;
        if ($v === null || is_array($v)) continue;
        if ($type === 'range' && is_numeric($v)) {
            $n = max($opt[0], min($opt[1], (float)$v));
            $d['base'][$k] = is_int($opt[2]) ? (int)round($n) : round($n, 3);
        } elseif ($type === 'choice' && isset($opt[(string)$v])) {
            $d['base'][$k] = (string)$v;
        } elseif ($type === 'image') {
            $d['base'][$k] = design_bg_ok((string)$v) ? (string)$v : '';
        }
    }

    $lib = font_library();
    $order = (string)($in['fonts']['order'] ?? '');
    if (in_array($order, ['en-ja-ko', 'en-ko-ja'], true)) $d['fonts']['order'] = $order;
    foreach (FONT_ROLES as $r => $_) {
        foreach (FONT_LANGS as $l => $_l) {
            if (!isset($in['fonts']['roles'][$r][$l])) continue;
            $v = $in['fonts']['roles'][$r][$l];
            if (is_string($v) && ($v === '' || isset($lib[$v]))) $d['fonts']['roles'][$r][$l] = $v;
        }
    }
    // 예전 기본 글꼴(Pretendard)이 그대로 남은 칸은 지금 기본 글꼴로 (한 번 저장하면 v = 2 — 그 뒤에 일부러 고른 것은 그대로)
    if ((int)($in['fonts']['v'] ?? 1) < 2) {
        foreach ($d['fonts']['roles'] as $r => $slots) foreach ($slots as $l => $id) if ($id === 'pretendard') $d['fonts']['roles'][$r][$l] = FONT_DEFAULT;
    }

    // 예전 '위치: 없음' → 위 + 원룸에서 메뉴 출력 안 함 (메뉴 숨김은 메인 화면 설정이 맡음)
    if (($in['theme']['menu']['pos'] ?? '') === 'none') { $in['theme']['menu']['pos'] = 'top'; $in['theme']['main']['room_menu'] = '0'; }
    foreach (DESIGN_MENU as $k => [, $opt]) {
        if ($k === 'style') $opt = design_menu_styles();
        $v = (string)($in['theme']['menu'][$k] ?? '');
        if (isset($opt[$v])) $d['theme']['menu'][$k] = $v;
    }
    $d['theme']['menu'] = design_menu_fit($d['theme']['menu']);
    foreach (DESIGN_MAIN as $k => [, $opt]) {
        $v = (string)($in['theme']['main'][$k] ?? '');
        if (isset($opt[$v])) $d['theme']['main'][$k] = $v;
    }
    $m = (string)($in['theme']['motion'] ?? '');
    if ($m === 'retro') $m = 'snappy';   // RETRO 는 없어짐 (끊겨 보임) → 가장 비슷한 SNAPPY
    if (isset(DESIGN_MOTIONS[$m])) $d['theme']['motion'] = $m;
    $l = (string)($in['theme']['look'] ?? '');
    // 예전 글로우 셋(pack-a.glow-peach · blush · sky)은 하나(pack-a.glow)로 합쳐짐 → 색 테마로 옮김
    if (preg_match('/^pack-a\.glow-(peach|blush|sky)$/', $l, $gm)) {
        $l = 'pack-a.glow';
        $old = is_array($in['theme']['fx_opts'][$gm[0]] ?? null) ? $in['theme']['fx_opts'][$gm[0]] : [];
        $in['theme']['fx_opts']['pack-a.glow'] = ['palette' => $gm[1]] + $old;
    }
    if (isset(design_looks()[$l])) $d['theme']['look'] = $l;
    // 디자인 팩의 CSS (그 팩의 프리셋을 고르면 함께 정해짐)
    $pk = (string)($in['theme']['pack'] ?? '');
    if ($pk !== '' && ($p = pack_get($pk)) && $p['kind'] === 'design') $d['theme']['pack'] = $pk;
    // 효과 조절 값: 조절 항목이 있는 효과만, 정의대로 검사
    $fo = is_array($in['theme']['fx_opts'] ?? null) ? $in['theme']['fx_opts'] : [];
    foreach (effect_list() as $id => $e) if ($e['options'] && isset($fo[$id])) $d['theme']['fx_opts'][$id] = effect_opts_clean($id, $fo[$id]);
    $md = (string)($in['theme']['modal'] ?? '');
    if (isset(DESIGN_MODAL[$md])) $d['theme']['modal'] = $md;
    elseif (($in['theme']['menu']['sheet'] ?? '') === 'right') $d['theme']['modal'] = 'push';   // 예전 메뉴 설정 '넓은 화면 창: 우측' → 밀어내며
    $cu = is_array($in['theme']['cursor'] ?? null) ? $in['theme']['cursor'] : [];
    foreach (DESIGN_CURSORS as $ck => $_) if (isset($cu[$ck]) && ($cu[$ck] === '' || design_cursor_ok((string)$cu[$ck]))) $d['theme']['cursor'][$ck] = (string)$cu[$ck];
    if (isset($cu['size']) && is_numeric($cu['size'])) $d['theme']['cursor']['size'] = (int)max(12, min(96, (int)$cu['size']));
    if (isset($cu['hot']) && is_array($cu['hot'])) {
        $hot = [];
        foreach (DESIGN_CURSORS as $ck => $_) {
            $v = (string)($cu['hot'][$ck] ?? '');
            if (preg_match('/^(0(?:\.\d{1,3})?|1(?:\.0{1,3})?),(0(?:\.\d{1,3})?|1(?:\.0{1,3})?)$/', $v)) $hot[$ck] = $v;
        }
        $d['theme']['cursor']['hot'] = $hot;
    }
    $pn = (string)($in['theme']['panel'] ?? '');
    if ($pn === 'none') $pn = 'glass';   // CLEAR(투명 창)는 없어짐 → 기본 유리
    if (isset(design_panels()[$pn])) $d['theme']['panel'] = $pn;
    $bt = (string)($in['theme']['button'] ?? '');
    if (isset(design_buttons()[$bt])) $d['theme']['button'] = $bt;
    $lg = is_array($in['theme']['logo'] ?? null) ? $in['theme']['logo'] : [];
    $L = &$d['theme']['logo'];
    if (isset($lg['img']) && ($lg['img'] === '' || design_logo_ok((string)$lg['img']))) $L['img'] = (string)$lg['img'];
    if (isset($lg['text'])) $L['text'] = mb_substr(str_replace("\r", '', (string)$lg['text']), 0, 60);
    if (isset($lg['font']) && ((string)$lg['font'] === '' || isset($lib[(string)$lg['font']]))) $L['font'] = (string)$lg['font'];
    foreach (['img_h' => [16, 96], 'size' => [10, 56], 'rot' => [-20, 20]] as $k => [$mn, $mx]) if (isset($lg[$k]) && is_numeric($lg[$k])) $L[$k] = (int)max($mn, min($mx, (int)$lg[$k]));
    foreach (['ls' => [-0.1, 0.4], 'lh' => [0.7, 1.6]] as $k => [$mn, $mx]) if (isset($lg[$k]) && is_numeric($lg[$k])) $L[$k] = round(max($mn, min($mx, (float)$lg[$k])), 2);
    unset($L);
    $mu = is_array($in['theme']['music'] ?? null) ? $in['theme']['music'] : [];
    $d['theme']['music']['on'] = !empty($mu['on']) && $mu['on'] !== '0' ? '1' : '0';
    $d['theme']['music']['shuffle'] = !empty($mu['shuffle']) && $mu['shuffle'] !== '0' ? '1' : '0';
    // 환경음(빗소리·바람·연필·키보드·조약돌): 저장된 적이 없으면 켬
    $d['theme']['music']['ambient'] = !array_key_exists('ambient', $mu) || ($mu['ambient'] !== '0' && $mu['ambient'] !== 0 && $mu['ambient'] !== false) ? '1' : '0';
    // 환경음 음량 (소리마다 0~100, 사이트 공통). 저장된 적이 없는 소리는 처음 음량
    $am = is_array($mu['amb'] ?? null) ? $mu['amb'] : [];
    $d['theme']['music']['amb'] = [];
    foreach (AMBIENT_SOUNDS as $k => $s) $d['theme']['music']['amb'][$k] = isset($am[$k]) && is_numeric($am[$k]) ? (int)max(0, min(100, (int)$am[$k])) : $s[3];
    // 관리자 폼은 유튜브 주소 한 칸(src) → 목록·영상 id 로 나눔. 저장된 값(list·video)은 형식만 검사
    if (isset($mu['src'])) $src = music_source((string)$mu['src']);
    else $src = [
        'list' => preg_match('/^[A-Za-z0-9_-]{10,64}$/', (string)($mu['list'] ?? '')) ? (string)$mu['list'] : '',
        'video' => preg_match('/^[A-Za-z0-9_-]{11}$/', (string)($mu['video'] ?? '')) ? (string)$mu['video'] : '',
    ];
    $d['theme']['music']['list'] = $src['list'];
    $d['theme']['music']['video'] = $src['video'];
    if (isset(DESIGN_MUSIC[$mu['skin'] ?? ''])) $d['theme']['music']['skin'] = $mu['skin'];
    if (isset(DESIGN_MUSIC_CORNERS[$mu['corner'] ?? ''])) $d['theme']['music']['corner'] = $mu['corner'];
    return $d;
}

/** 커서 종류: 칸 이름 => 이름. img = 기본(나머지 종류에 그림이 없으면 이것) */
const DESIGN_CURSORS = ['img' => '기본', 'pointer' => '누르는 곳 (링크 · 단추)', 'text' => '글자 입력', 'grab' => '잡기 · 옮기기', 'wait' => '기다림', 'deny' => '안 됨'];

/** 그림 값이 바깥 주소(https)인지 — 배경 · 로고 · 커서는 올린 파일 이름 또는 바깥 주소 */
function design_is_url(string $v): bool
{
    return (bool)preg_match('~^https://[^\s"\'<>()\\\\]{1,490}$~', $v);
}
/** 그림 값 → 화면에 쓰는 주소 (올린 파일은 assets/uploads/<폴더>/) */
function design_img_src(string $dir, string $v): string
{
    return $v === '' ? '' : (design_is_url($v) ? $v : 'assets/uploads/' . $dir . '/' . $v);
}
/** 올린 그림 파일 지우기 (바깥 주소면 아무것도 안 함) */
function design_img_unlink(string $dir, string $v): void
{
    if ($v !== '' && !design_is_url($v) && preg_match('/^[a-f0-9]{12}\.[a-z]{3,4}$/', $v)) @unlink(ROOT . '/assets/uploads/' . $dir . '/' . $v);
}
/** 커서 그림 검사 (assets/uploads/cursor/ 안에 실제로 있거나 https 주소) */
function design_cursor_ok(string $f): bool
{
    return design_is_url($f) || ((bool)preg_match('/^[a-f0-9]{12}\.(png|gif|webp)$/', $f) && is_file(ROOT . '/assets/uploads/cursor/' . $f));
}
/** 넓은 화면의 창 열림 */
function design_modal(): string
{
    $m = (string)(design_get()['theme']['modal'] ?? '');
    return isset(DESIGN_MODAL[$m]) ? $m : 'center';
}

/** 로고 이미지 파일 이름 검사 (assets/uploads/logo/ 안에 실제로 있어야 함) */
function design_logo_ok(string $f): bool
{
    return design_is_url($f) || ((bool)preg_match('/^[a-f0-9]{12}\.(png|jpe?g|gif|webp|svg)$/', $f) && is_file(ROOT . '/assets/uploads/logo/' . $f));
}

/** 머리글 로고: 이미지 주소 또는 글자 줄 목록 + 꾸밈 스타일 */
function design_logo_ctx(): array
{
    $L = design_get()['theme']['logo'];
    if ($L['img'] !== '' && design_logo_ok($L['img'])) return ['img' => design_img_src('logo', $L['img']), 'style' => 'height:' . (int)$L['img_h'] . 'px'];
    $text = trim($L['text']) !== '' ? $L['text'] : (string)setting('site_title', '내 홈페이지');
    $lines = array_map(fn($t) => ['t' => $t], array_values(array_filter(array_map('trim', explode("\n", $text)), 'strlen')));
    $fam = $L['font'] !== '' ? (font_library()[$L['font']]['family'] ?? '') : '';
    $style = 'font-size:' . (int)$L['size'] . 'px;letter-spacing:' . $L['ls'] . 'em;line-height:' . $L['lh']
        . ($fam !== '' ? ';font-family:"' . str_replace('"', '', $fam) . '",var(--f-display)' : '')
        . ((int)$L['rot'] !== 0 ? ';transform:rotate(' . (int)$L['rot'] . 'deg)' : '');
    return ['img' => '', 'lines' => $lines, 'multi' => count($lines) > 1, 'style' => $style];
}

/** 배경 이미지 파일 이름 검사 (assets/uploads/bg/ 안에 실제로 있어야 함) */
function design_bg_ok(string $f): bool
{
    return design_is_url($f) || ((bool)preg_match('/^[a-f0-9]{12}\.(png|jpe?g|gif|webp)$/', $f) && is_file(ROOT . '/assets/uploads/bg/' . $f));
}

/** 사용자 색 프리셋 [{id, name, colors}] */
function color_presets(): array
{
    $list = json_decode((string)setting('color_presets', '[]'), true);
    $out = [];
    foreach (is_array($list) ? $list : [] as $p) {
        if (!is_array($p) || !preg_match('/^[a-f0-9]{8}$/', (string)($p['id'] ?? ''))) continue;
        $c = design_normalize(['colors' => $p['colors'] ?? []])['colors'];
        $out[] = ['id' => $p['id'], 'name' => mb_substr((string)($p['name'] ?? ''), 0, 30), 'colors' => $c];
    }
    return $out;
}

/** 현재 디자인 */
function design_get(bool $fresh = false): array
{
    static $d = null;
    if ($fresh) $d = null;   // 저장한 뒤 같은 요청에서 다시 읽을 때 (홈 앱 관리 API)
    return $d ??= design_normalize(json_decode((string)setting('design', ''), true));
}

/** 사용자 프리셋 [{id, name, data}] */
function design_presets(): array
{
    $list = json_decode((string)setting('design_presets', '[]'), true);
    $out = [];
    foreach (is_array($list) ? $list : [] as $p) {
        if (is_array($p) && isset($p['id'], $p['name']) && preg_match('/^[a-z0-9]{6,16}$/', (string)$p['id'])) {
            $out[] = ['id' => (string)$p['id'], 'name' => mb_substr((string)$p['name'], 0, 30), 'data' => design_normalize($p['data'] ?? [])];
        }
    }
    return $out;
}

// ---------- CSS 생성 ----------

function design_num(float $v): string
{
    return rtrim(rtrim(number_format($v, 3, '.', ''), '0'), '.') ?: '0';
}

/** 사이트용 CSS 전체. 값은 모두 위에서 검증된 것만 들어감 */
function design_css(array $d): string
{
    $b = $d['base'];
    $mo = DESIGN_MOTIONS[$d['theme']['motion']][2];
    $css = "/* OR-edition design — 관리자 > 디자인에서 생성 */\n:root{";
    foreach ($d['colors'] as $k => $v) $css .= "--$k:$v;";
    $ani = $d['theme']['motion'] === 'none' ? 0 : (int)round($d['ani'] * (float)$mo['ani-k']);
    $css .= '--ani:' . $ani . 'ms;';
    $css .= '--fs-base:' . (int)$b['size'] . 'px;--lh:' . design_num((float)$b['lh']) . ';--ls:' . design_num((float)$b['ls']) . 'em;'
        . '--wrap:' . ((int)$b['appw'] > 0 ? min((int)$b['width'], (int)$b['appw']) : (int)$b['width']) . 'px;--appw:' . ((int)$b['appw'] > 0 ? (int)$b['appw'] . 'px' : 'none') . ';--appw-c:' . ((int)$b['appw'] > 0 ? (int)$b['appw'] . 'px' : '100vw') . ';--r-max:' . (int)$b['radius'] . 'px;--bw:' . $b['line'] . 'px;'
        . '--select:var(--' . $b['select'] . ');--btn-style:' . $b['button'] . ';'
        . '--pad-k:' . design_num(DESIGN_PAD[$b['pad']] ?? 1) . ';--blk-k:' . design_num(DESIGN_PAD[$b['wpad']] ?? 1) . ';'
        . '--nav-r:' . ['0' => '0px', '1' => 'calc(var(--r-max) * .5)', '2' => 'var(--r-max)', '3' => 'calc(var(--r-max) * 2.5)'][$d['theme']['menu']['round'] ?? '3'] . ';';   // 메뉴 둥글기
    foreach (['ease', 'ease-back', 'lift', 'press', 'hover-shadow', 'rise', 'grow'] as $k) $css .= "--$k:{$mo[$k]};";

    $order = explode('-', $d['fonts']['order']);
    $need = [];
    foreach (FONT_ROLES as $r => [, $var]) {
        [$pairs, $fam] = font_role_stack($r, $d['fonts']['roles'][$r], $order);
        foreach ($pairs as [$id, $g]) $need["$id|$g"] = [$id, $g];
        if ($fam !== '') $css .= "$var:$fam;";
    }
    $css .= "}\n";
    $faces = '';
    foreach ($need as [$id, $g]) $faces .= font_alias_css($id, $g);

    [, $urlFaces] = font_url_assets(design_font_ids($d));
    $css .= $urlFaces . $faces;

    // 배경: 색(맨 아래) → 이미지 → 무늬(맨 위)
    $bg = [
        'grid' => 'linear-gradient(var(--line) 1px,transparent 1px) 0 0/16px 16px,linear-gradient(90deg,var(--line) 1px,transparent 1px) 0 0/16px 16px',
        'dot' => 'radial-gradient(var(--line) 1px,transparent 1.3px) 0 0/8px 8px',
        'lines' => 'repeating-linear-gradient(var(--base-sub) 0 23px,var(--line) 23px 24px)',
        'diag' => 'repeating-linear-gradient(45deg,var(--line) 0 1px,transparent 1px 10px)',
        'check' => 'conic-gradient(var(--line) 25%,transparent 0 50%,var(--line) 0 75%,transparent 0) 0 0/24px 24px',
        'wave' => 'radial-gradient(circle at 50% 0,transparent 7px,var(--line) 7px 8px,transparent 8px) 0 0/20px 10px',
        'noise' => 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27120%27 height=%27120%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence baseFrequency=%27.9%27 numOctaves=%272%27/%3E%3CfeColorMatrix values=%270 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .09 0%27/%3E%3C/filter%3E%3Crect width=%27120%27 height=%27120%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")',
    ][$b['bg']] ?? '';
    $layers = $bg !== '' ? [$bg] : [];
    $blend = array_fill(0, $b['bg'] === 'grid' ? 2 : count($layers), 'normal');
    if ($b['bg_img'] !== '') {
        $size = ['cover' => 'center/cover no-repeat', 'contain' => 'center/contain no-repeat', 'tile' => '0 0/auto repeat'][$b['bg_size']];
        $layers[] = 'url("' . design_img_src('bg', $b['bg_img']) . '") ' . $size . ($b['bg_fixed'] === 'fixed' ? ' fixed' : '');
        $blend[] = $b['bg_blend'];
    }
    if ($layers) {
        $blend[] = 'normal';
        $css .= 'body{background:' . implode(',', $layers) . ',var(--base-sub);background-blend-mode:' . implode(',', $blend) . "}\n";
    }
    $css .= (design_panels()[$d['theme']['panel']] ?? DESIGN_PANELS['glass'])[2] . (design_buttons()[$d['theme']['button']] ?? ['', '', ''])[2] . "\n";
    // 버튼 마우스오버 (애니메이션 설정): 모든 버튼이 같은 변수를 씀. 떠오름은 ui.css 기본 그대로
    if ($b['hover'] === 'underline') $css .= ':root{--bh-tf:none;--bh-sh:inset 0 -2px 0 var(--point)}' . "\n";
    if ($b['hover'] === 'sink') $css .= ':root{--bh-tf:translateY(1px);--bh-sh:inset 0 2px 5px color-mix(in srgb,var(--text) 24%,transparent)}' . "\n";
    if ($b['hover'] === 'shine') $css .= ':root{--bh-tf:none;--bh-sh:none}'
        . '.btn:not(.no-fill),button:not(.no-fill){background-image:linear-gradient(110deg,transparent 35%,color-mix(in srgb,var(--base) 60%,transparent) 50%,transparent 65%);background-repeat:no-repeat;background-size:250% 100%;background-position:130% 0;'
        . 'transition:background-position calc(var(--ani) * 2.5) var(--ease),color var(--ani-fast),border-color var(--ani-fast)}'
        . '.btn:not(.no-fill):hover,button:not(.no-fill):hover{background-position:-30% 0}' . "\n";
    // 전송 버튼 진행 막대 · 맥박 · 점 세 개는 ui.css 가 그림 (버튼의 data-keep = 모양 이름). 관리 미리보기에서도 저장 전에 보이게
    if ($b['hover'] === 'scale') $css .= ':root{--bh-tf:scale(1.05);--bh-sh:none}' . "\n";
    if ($b['hover'] === 'ring') $css .= ':root{--bh-tf:none;--bh-sh:0 0 0 3px color-mix(in srgb,var(--point) 30%,transparent)}.btn:hover,button:hover{--bd:var(--point)}' . "\n";
    if ($b['hover'] === 'fill') $css .= ':root{--bh-tf:none;--bh-sh:none}'
        // 채움: 왼쪽부터 색이 차오르고 글자색도 함께 바뀜 (보통 버튼 = 포인트 면 + 포인트 위 글자, 포인트 버튼 = 글자색 면 + 바탕색 글자)
        . '.btn:not(.no-fill),button:not(.no-fill){background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)));background-repeat:no-repeat;background-position:0 0;background-size:0 100%;'
        . 'transition:background-size var(--ani) var(--ease),color var(--ani-fast),border-color var(--ani-fast),transform var(--ani-fast) var(--ease)}'
        . '.btn.pt,button.pt{--bh-fill:var(--text);--bh-on:var(--base)}.btn.danger,button.danger{--bh-fill:#D7261E;--bh-on:#fff}'
        // 화면마다 따로 정한 마우스오버 색(아이콘 단추 등)보다 앞서야 글자·아이콘이 채운 색에 묻히지 않음 → !important. 그림이 들어간 단추는 .no-fill
        . '.btn:not(.no-fill):hover,button:not(.no-fill):hover{background-image:linear-gradient(var(--bh-fill,var(--point)),var(--bh-fill,var(--point)))!important;background-repeat:no-repeat!important;'
        . 'background-size:100% 100%!important;--fg:var(--bh-on,var(--on-point));--bd:var(--bh-fill,var(--point));color:var(--bh-on,var(--on-point))!important}'
        . '.btn:not(.no-fill):hover *,button:not(.no-fill):hover *{color:inherit!important}' . "\n";
    if ($b['scroll'] === 'thin') $css .= 'html{scrollbar-width:thin;scrollbar-color:var(--text-sub) transparent}' . "\n";
    if ($b['scroll'] === 'hidden') $css .= 'html{scrollbar-width:none}html::-webkit-scrollbar{display:none}' . "\n";
    if ($b['icon'] !== 'regular') {
        $file = ['thin' => 'thin/Phosphor-Thin', 'light' => 'light/Phosphor-Light', 'bold' => 'bold/Phosphor-Bold', 'fill' => 'fill/Phosphor-Fill'][$b['icon']];
        $css .= '@font-face{font-family:"Phosphor";src:url("assets/vendor/phosphor/' . $file . '.woff2") format("woff2");font-display:block}' . "\n";
    }
    return $css;
}

/** 디자인이 쓰는 폰트 id 목록 */
function design_font_ids(array $d): array
{
    $ids = [];
    foreach ($d['fonts']['roles'] as $slots) foreach ($slots as $id) if ($id !== '') $ids[] = $id;
    if (($d['theme']['logo']['font'] ?? '') !== '') $ids[] = $d['theme']['logo']['font'];   // 글자 로고 글꼴도 불러옴
    return array_values(array_unique($ids));
}

/** 공용 CSS·JS 주소에 파일 수정 시각을 버전으로 붙임 (캐시가 길어서) */
function asset_url(string $path): string
{
    $t = @filemtime(ROOT . '/' . $path);
    return $path . ($t ? '?v=' . base_convert((string)$t, 10, 36) : '');
}

/** 창이 떠 있을 때 메인 화면 멈춤: cover = 창이 거의 다 덮었을 때만(기본) · open = 창이 뜨면 늘 · never = 멈추지 않음 */
const PERF_PAUSE = ['cover' => '창이 거의 다 덮었을 때만 멈춤 (기본)', 'open' => '창이 뜨면 늘 멈춤', 'never' => '멈추지 않음'];
function perf_pause(): string
{
    $v = (string)setting('perf_pause', 'cover');
    return isset(PERF_PAUSE[$v]) ? $v : 'cover';
}

/** 화면에 쓰는 툴바 자리: 메뉴가 왼쪽 · 오른쪽이고 툴바가 같은 쪽이면 반대쪽으로 (저장된 값은 그대로 — 메뉴를 다시 옮기면 돌아옴)
    + 뮤직 플레이어와 같은 구석이면 'stack' (플레이어 위 · 아래로 쌓음) */
function design_tools_eff(?array $d = null): array
{
    $d = $d ?? design_get();
    $m = $d['theme']['menu'];
    $t = (string)($m['tools'] ?? 'bl');
    if (!isset(DESIGN_MENU['tools'][1][$t])) $t = 'bl';
    $v = $t[0]; $h = $t[1];
    if (($m['pos'] ?? '') === 'left' && $h === 'l') $h = 'r';
    if (($m['pos'] ?? '') === 'right' && $h === 'r') $h = 'l';
    $eff = $v . $h;
    // 뮤직 플레이어와 겹치면 'stack': 아래 구석은 툴바가 밑 · 플레이어가 그 위, 위 구석은 플레이어가 위 · 툴바가 그 밑 (home.css)
    // 한 줄 막대(line)는 폭 전체라 같은 높이(위 · 아래)면 겹침. 바형 · 레일은 툴바 자리를 docks.css 가 정하므로 제외
    $mu = $d['theme']['music']; $cn = (string)($mu['corner'] ?? 'br');
    $stack = ($m['dock'] ?? 'basic') === 'basic' && function_exists('music_cfg') && music_cfg()['active']
        && ($cn === $eff || (($mu['skin'] ?? '') === 'line' && $v !== 'm' && $cn[0] === $v));
    return [$eff, $stack, $eff !== $t];
}

/** 디자인 CSS 주소: 설정이나 폰트 엔진이 바뀌면 주소도 바뀜 */
function design_css_url(): string
{
    $v = substr(md5(json_encode(design_get()) . setting('fonts_url', '') . @filemtime(__FILE__) . @filemtime(__DIR__ . '/fonts.php')), 0, 10);
    return './?r=css&v=' . $v;
}

/** <head> 안에 들어갈 공용 태그. $site = true 면 사이트 디자인까지 */
function head_assets(bool $site): Html
{
    $h = '';
    $css = ['assets/vendor/phosphor/regular/style.css', FONTS_BUNDLED[FONT_DEFAULT][4], 'assets/vendor/jersey-10/font.css', 'assets/vendor/dm-sans/font.css', 'assets/vendor/yarndings-12/font.css', 'assets/ui.css', 'assets/docks.css'];   // docks = 홈 배치 테마 · Jersey 10 = 숫자(--f-num), Yarndings 12 = 장식(.yarn) — 쓰는 화면에서만 받아짐
    if ($site) { $css[] = 'assets/home.css'; $css[] = 'assets/board.css'; }
    $fx = $site ? (effect_list()[design_get()['theme']['look']] ?? null) : null;
    if (!$site) array_unshift($css, 'assets/vendor/anton/font.css');
    foreach ($css as $c) $h .= '<link rel="stylesheet" href="' . h(asset_url($c)) . '">' . "\n";
    if ($site) {
        [$links] = font_url_assets(design_font_ids(design_get()));
        foreach ($links as $l) $h .= '<link rel="stylesheet" href="' . h($l) . '">' . "\n";
        $h .= '<link rel="stylesheet" href="' . h(design_css_url()) . '">' . "\n";
        if ($pc = design_pack_css()) $h .= '<link rel="stylesheet" href="' . h($pc) . '">' . "\n";   // 디자인 팩 CSS (디자인 CSS 다음)
        foreach (design_part_css() as $u) $h .= '<link rel="stylesheet" href="' . h($u) . '">' . "\n";   // 팩의 창 · 패널 · 버튼 · 메뉴 모양
        if (function_exists('grid_themes')) foreach (grid_themes() as $gt) if ($gt[2]) $h .= '<link rel="stylesheet" href="' . h($gt[2]) . '">' . "\n";   // 팩의 그리드 위젯 테마
        foreach (array_unique($fx['css'] ?? []) as $u) $h .= '<link rel="stylesheet" href="' . h($u) . '">' . "\n";   // 화면 효과 팩 CSS
    }
    if ($site) $h .= app_head_tags();
    if ($site && function_exists('rss_link_tag')) $h .= rss_link_tag();   // 이웃에게 내보내는 RSS
    if ($site && function_exists('og_tags')) $h .= og_tags();   // 메신저 · SNS 링크 미리보기   // 홈 화면에 설치하는 앱 (PWA): manifest · 아이콘 · 색
    // 첫 접속 로딩 화면 (사이트만): 내용이 그려지기 전에 가림 → 로고·로딩 막대
    // 홈이면 홈 앱이 방 · 판을 다 그릴 때(room:ready / or-home-ready)까지 기다림 (data-wait)
    // data-pause: 창(게시판 등)이 떠 있을 때 메인 화면(방 · 화면 효과)을 멈추는 방식 (관리 > 사이트 설정 > 성능)
    if ($site) $h .= '<script src="' . h(asset_url('assets/boot.js')) . '" data-logo="' . h(json_encode(design_logo_ctx(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '"'
        . ((($GLOBALS['r'] ?? '') === 'home') ? ' data-wait="home"' : '') . ' data-pause="' . h(perf_pause()) . '"></script>' . "\n";
    // 홈 위 창 안에서 열렸으면 머리글·바닥글을 숨기고 홈 링크는 창 닫기 (깜빡임 없게 defer 없이)
    $h .= '<script src="' . h(asset_url('assets/inpop.js')) . '"></script>' . "\n";
    $h .= '<script src="' . h(asset_url('assets/ui.js')) . '" defer></script>' . "\n";
    $h .= '<script src="' . h(asset_url('assets/imgfit.js')) . '" defer></script>' . "\n";   // 작게 보이는 큰 그림이 깨지지 않게
    if ($site) $h .= '<script src="' . h(asset_url('assets/board.js')) . '" defer></script>' . "\n";
    // 마우스 커서 그림: 그림 하나를 마우스에 붙여 따라다니게 (CSS cursor 는 GIF 를 움직이지 않으므로)
    // 종류마다 그림 (data-img 기본 · data-pointer · data-text …) — 하나라도 있으면 켬
    $cur = design_get()['theme']['cursor'] ?? [];
    $ca = '';
    foreach (DESIGN_CURSORS as $ck => $_) if (($cur[$ck] ?? '') !== '' && design_cursor_ok((string)$cur[$ck])) {
        $ca .= ' data-' . $ck . '="' . h(design_is_url((string)$cur[$ck]) ? (string)$cur[$ck] : asset_url('assets/uploads/cursor/' . $cur[$ck])) . '"';
        if (!empty($cur['hot'][$ck])) $ca .= ' data-hot-' . $ck . '="' . h($cur['hot'][$ck]) . '"';   // 누르는 끝 (없으면 cursor.js 가 그림을 보고 자동)
    }
    if ($site && $ca !== '')
        $h .= '<script src="' . h(asset_url('assets/cursor.js')) . '"' . $ca . ' data-size="' . (int)$cur['size'] . '" defer></script>' . "\n";
    // 뮤직 플레이어가 켜져 있으면 안쪽 화면에서 틀의 플레이어와 이어 주는 스크립트 (그리드 블록·원룸 가구·바깥 링크)
    if ($site && music_cfg()['active']) $h .= '<link rel="stylesheet" href="' . h(asset_url('assets/music.css')) . '">' . "\n"
        . '<script src="' . h(asset_url('assets/music-in.js')) . '" defer></script>' . "\n";
    // 화면 효과: fx.js 다음에 효과 팩 스크립트 → 등록되는 즉시 띄움 (홈 위 창 안의 페이지에는 없음)
    if ($fx && $fx['js']) {
        $bgi = design_get()['base']['bg_img'];
        $look = design_get()['theme']['look'];
        $fo = $fx['options'] ? effect_opts_clean($look, design_get()['theme']['fx_opts'][$look] ?? []) : [];   // 조절 값 (없으면 기본값)
        $h .= '<script src="' . h(asset_url('assets/fx.js')) . '" defer data-auto="' . h($look) . '" data-bg="' . h(design_img_src('bg', $bgi)) . '"'
            . ($fo ? ' data-opts="' . h(json_encode($fo)) . '"' : '') . '></script>' . "\n";
        foreach (array_unique($fx['js']) as $u) $h .= '<script src="' . h($u) . '" defer></script>' . "\n";
    }
    return new Html($h);
}

/** 스킨이 쓸 수 있는 테마 값 (메뉴 위치 등) */
function design_theme_ctx(): array
{
    $t = design_get()['theme'];
    return ['menu' => $t['menu'] + ['cls' => design_menu_cls($t['menu']['style'])], 'main' => $t['main'] + ['room_menu' => $t['main']['room_menu'] === '1'], 'motion' => $t['motion'], 'look' => $t['look']];
}

/** ./?r=css — 디자인 CSS. 세션·DB 쓰기 없음, 주소에 버전이 있어 오래 캐시 */
function page_css(): void
{
    header('Content-Type: text/css; charset=utf-8');
    header('Cache-Control: public, max-age=31536000, immutable');
    echo design_css(design_get());
}
