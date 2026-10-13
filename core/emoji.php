<?php
/**
 * 이모티콘 팔레트 (setting emoticons = {packs: [...]})
 * - 팔레트 하나 = { id, name, kind(img 그림 · text 글자), size(s 글자 크기 · m 크게 · l 스티커), items }
 *   그림 팔레트의 항목 = { id(파일 이름 앞 12자), f(파일 이름) } → 본문 표기 [emo:id]
 *   글자 팔레트의 항목 = { t } → 에디터가 그 글자를 그대로 넣음 (표기 없음)
 *   항목마다 명령어 c (예: /아니) — 글쓰기에서 명령어를 치면 그 이모티콘이 들어감 (사이트 전체에서 하나씩만)
 * - 그림 파일: assets/uploads/emoticon/ (관리자 > 사이트 설정, 또는 글쓰기 에디터의 팔레트에서 관리자가 바로 등록)
 * - 쓰기는 누구나(글을 쓸 수 있는 사람), 등록 · 지우기는 관리자
 * PHP 8.0
 */

const EMO_DIR = 'assets/uploads/emoticon';
const EMO_PACKS = 30;
const EMO_ITEMS = 300;     // 팔레트 하나의 항목 수
const EMO_SIZES = ['s' => '글자 크기', 'm' => '크게 (2줄)', 'l' => '스티커 (96px)'];

function emo_packs(): array
{
    $j = json_decode((string)setting('emoticons', ''), true);
    return emo_clean(is_array($j) ? ($j['packs'] ?? []) : []);
}

function emo_clean($in): array
{
    $out = [];
    $seen = [];
    $cmds = [];
    foreach (array_slice(is_array($in) ? $in : [], 0, EMO_PACKS) as $p) {
        if (!is_array($p)) continue;
        $id = preg_match('/^[a-z0-9]{1,12}$/', (string)($p['id'] ?? '')) ? (string)$p['id'] : bin2hex(random_bytes(4));
        if (isset($seen[$id])) continue;
        $seen[$id] = true;
        $kind = ($p['kind'] ?? '') === 'text' ? 'text' : 'img';
        $items = [];
        foreach (array_slice((array)($p['items'] ?? []), 0, EMO_ITEMS) as $it) {
            $row = null;
            if ($kind === 'img') {
                $f = (string)($it['f'] ?? '');
                if (preg_match('/^([a-f0-9]{12})\.(png|jpg|gif|webp)$/', $f, $m) && is_file(ROOT . '/' . EMO_DIR . '/' . $f)) $row = ['id' => $m[1], 'f' => $f];
            } else {
                $t = trim(str_replace(["\r", "\n"], ' ', (string)($it['t'] ?? '')));
                if ($t !== '') $row = ['t' => mb_substr($t, 0, 60)];
            }
            if (!$row) continue;
            $c = emo_cmd_clean((string)($it['c'] ?? ''));
            if ($c !== '' && !isset($cmds[$c])) { $row['c'] = $c; $cmds[$c] = true; }
            $items[] = $row;
        }
        $out[] = ['id' => $id, 'name' => mb_substr(trim((string)($p['name'] ?? '')) ?: '팔레트', 0, 20), 'kind' => $kind,
            'size' => isset(EMO_SIZES[$p['size'] ?? '']) ? $p['size'] : 's', 'items' => $items];
    }
    return $out;
}

/** 명령어: / 로 시작, 띄어쓰기 · 대괄호 없이 1~20자 (예: /아니) */
function emo_cmd_clean(string $c): string
{
    $c = trim($c);
    if ($c !== '' && $c[0] !== '/') $c = '/' . $c;
    return preg_match('~^/[^\s/\[\]<>"\']{1,20}$~u', $c) ? $c : '';
}

function emo_store(array $packs): array
{
    $packs = emo_clean($packs);
    setting_set('emoticons', json_encode(['packs' => $packs], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return $packs;
}

/** 화면에 넘길 팔레트 (그림 주소 포함) */
function emo_public(): array
{
    return array_map(function ($p) {
        if ($p['kind'] === 'img') $p['items'] = array_map(fn($it) => $it + ['src' => EMO_DIR . '/' . $it['f']], $p['items']);
        return $p;
    }, emo_packs());
}

/** [emo:id] → 그림 · 크기 */
function emo_map(): array
{
    static $m = null;
    if ($m !== null) return $m;
    $m = [];
    foreach (emo_packs() as $p) if ($p['kind'] === 'img') foreach ($p['items'] as $it) $m[$it['id']] = ['src' => EMO_DIR . '/' . $it['f'], 'size' => $p['size']];
    return $m;
}

function emo_find(array $packs, string $id): int
{
    foreach ($packs as $i => $p) if ($p['id'] === $id) return $i;
    throw new FormError('팔레트를 찾을 수 없습니다.');
}

/** 관리자 API: emo_pack · emo_pack_del · emo_upload · emo_text · emo_item_del · emo_move */
function emo_api(string $a): array
{
    $packs = emo_packs();
    switch ($a) {
        case 'emo_pack':   // 새 팔레트 또는 이름 · 크기 바꾸기
            $id = input('id');
            $p = ['name' => input('name'), 'kind' => input('kind') === 'text' ? 'text' : 'img', 'size' => input('size')];
            if ($id !== '') { $i = emo_find($packs, $id); $packs[$i] = ['id' => $id, 'kind' => $packs[$i]['kind'], 'items' => $packs[$i]['items']] + $p; $msg = '팔레트를 고쳤습니다.'; }
            else {
                if (count($packs) >= EMO_PACKS) throw new FormError('팔레트는 ' . EMO_PACKS . '개까지 만들 수 있습니다.');
                $packs[] = ['id' => bin2hex(random_bytes(4)), 'items' => []] + $p; $msg = '팔레트를 만들었습니다.';
            }
            break;
        case 'emo_pack_del':
            $i = emo_find($packs, input('id'));
            foreach ($packs[$i]['items'] as $it) if (isset($it['f'])) @unlink(ROOT . '/' . EMO_DIR . '/' . $it['f']);
            array_splice($packs, $i, 1); $msg = '팔레트를 지웠습니다.';
            break;
        case 'emo_upload':  // 그림 여러 장 (files[])
            $i = emo_find($packs, input('id'));
            if ($packs[$i]['kind'] !== 'img') throw new FormError('글자 팔레트에는 그림을 넣을 수 없습니다.');
            $F = $_FILES['files'] ?? null;
            if (!$F || !is_array($F['name'] ?? null)) throw new FormError('그림 파일을 골라 주십시오.');
            $n = 0; $err = '';
            foreach (array_keys($F['name']) as $k) {
                if (count($packs[$i]['items']) >= EMO_ITEMS) { $err = '팔레트 하나에 ' . EMO_ITEMS . '개까지 넣을 수 있습니다.'; break; }
                try {
                    $f = admin_upload_file(['name' => $F['name'][$k], 'tmp_name' => $F['tmp_name'][$k], 'error' => $F['error'][$k], 'size' => $F['size'][$k]],
                        'emoticon', 512, 512, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
                    $packs[$i]['items'][] = ['id' => substr($f, 0, 12), 'f' => $f]; $n++;
                } catch (FormError $e) { $err = "'" . str_opt($F['name'][$k], 40) . "': " . $e->getMessage(); }
            }
            if (!$n && $err) throw new FormError($err);
            $msg = $err ?: $n . '개를 넣었습니다.';
            break;
        case 'emo_text':    // 글자 이모티콘: 한 줄에 하나
            $i = emo_find($packs, input('id'));
            if ($packs[$i]['kind'] !== 'text') throw new FormError('그림 팔레트에는 글자를 넣을 수 없습니다.');
            $n = 0;
            foreach (preg_split('/\R/u', (string)($_POST['lines'] ?? '')) as $l) {
                if (trim($l) === '' || count($packs[$i]['items']) >= EMO_ITEMS) continue;
                $packs[$i]['items'][] = ['t' => $l]; $n++;
            }
            if (!$n) throw new FormError('넣을 글자를 한 줄에 하나씩 입력해 주십시오.');
            $msg = $n . '개를 넣었습니다.';
            break;
        case 'emo_cmd':     // 항목 하나의 명령어 (비우면 없앰)
            $i = emo_find($packs, input('id'));
            $k = (int)input('n');
            if (!isset($packs[$i]['items'][$k])) throw new FormError('항목을 찾을 수 없습니다.');
            $raw = trim(input('c'));
            $c = emo_cmd_clean($raw);
            if ($raw !== '' && $c === '') throw new FormError('명령어는 / 다음에 띄어쓰기 없이 1~20자입니다. (예: /아니)');
            foreach ($packs as $pi => $pp) foreach ($pp['items'] as $ki => $it) {
                if ($c !== '' && ($it['c'] ?? '') === $c && !($pi === $i && $ki === $k)) throw new FormError("'$c' 는 이미 다른 이모티콘의 명령어입니다.");
            }
            if ($c === '') unset($packs[$i]['items'][$k]['c']); else $packs[$i]['items'][$k]['c'] = $c;
            $msg = $c === '' ? '명령어를 지웠습니다.' : "명령어를 $c 로 정했습니다.";
            break;
        case 'emo_item_del':
            $i = emo_find($packs, input('id'));
            $k = (int)input('n');
            if (!isset($packs[$i]['items'][$k])) throw new FormError('항목을 찾을 수 없습니다.');
            if (isset($packs[$i]['items'][$k]['f'])) @unlink(ROOT . '/' . EMO_DIR . '/' . $packs[$i]['items'][$k]['f']);
            array_splice($packs[$i]['items'], $k, 1); $msg = '지웠습니다.';
            break;
        case 'emo_move':    // 팔레트 순서 (dir = -1 · 1)
            $i = emo_find($packs, input('id'));
            $j = $i + (input('dir') === '-1' ? -1 : 1);
            if (isset($packs[$j])) [$packs[$i], $packs[$j]] = [$packs[$j], $packs[$i]];
            $msg = '';
            break;
        default:
            throw new FormError('알 수 없는 요청입니다.');
    }
    emo_store($packs);
    return ['msg' => $msg, 'packs' => emo_public()];
}
