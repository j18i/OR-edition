<?php
defined('APP') || exit;

/**
 * 메인 화면 스티커 — 원룸 · 그리드 위에 붙이는 그림 (마우스를 받지 않는 꾸밈)
 *   설정 home_stickers = {"room": [스티커…], "grid": [스티커…]}
 *   스티커 = {id, f(파일 이름), x, y, w(너비), r(회전 °), z(겹침 순서), layer(front|back), fx(효과), mo(움직임)}
 *   좌표: 원룸 = 방 그림(캔버스) 픽셀 · 그리드 = 블록 판 가운데에서 가로 px, 맨 위에서 세로 px
 *   그림 파일: assets/uploads/sticker/ (여러 장 올리기 · 지우기)
 */
const STICKER_MAX = 60;
const STICKER_FX = ['none' => '없음', 'die' => '다이컷 (흰 테두리)', 'holo' => '홀로그램', 'paper' => '종이 (들뜬 모서리)'];
const STICKER_MO = ['none' => '없음', 'float' => '둥실', 'sway' => '흔들', 'pulse' => '숨쉬기', 'spin' => '빙글', 'jelly' => '말랑'];
const STICKER_DIR = 'assets/uploads/sticker';

function stickers_all(): array
{
    $j = json_decode((string)setting('home_stickers', ''), true);
    return ['room' => stickers_clean($j['room'] ?? []), 'grid' => stickers_clean($j['grid'] ?? [])];
}

/** 화면에 보낼 것: 파일 이름 → 주소 */
function stickers_for(string $kind): array
{
    return array_map(fn($s) => $s + ['src' => STICKER_DIR . '/' . $s['f']], stickers_all()[$kind] ?? []);
}

function stickers_clean($list): array
{
    $out = [];
    foreach (array_slice(is_array($list) ? $list : [], 0, STICKER_MAX) as $s) {
        $f = (string)($s['f'] ?? '');
        if (!preg_match('/^[a-f0-9]{12}\.(png|jpg|gif|webp)$/', $f) || !is_file(ROOT . '/' . STICKER_DIR . '/' . $f)) continue;
        $num = fn($k, $min, $max, $d) => is_numeric($s[$k] ?? null) ? max($min, min($max, round((float)$s[$k], 1))) : $d;
        $out[] = [
            'id' => preg_match('/^[a-z0-9]{1,16}$/', (string)($s['id'] ?? '')) ? (string)$s['id'] : bin2hex(random_bytes(4)),
            'f' => $f,
            'x' => $num('x', -4000, 8000, 0), 'y' => $num('y', -4000, 8000, 0),
            'w' => $num('w', 8, 2000, 120), 'r' => $num('r', -360, 360, 0), 'z' => (int)$num('z', 0, 999, 0),
            'layer' => ($s['layer'] ?? '') === 'back' ? 'back' : 'front',
            'fx' => isset(STICKER_FX[$s['fx'] ?? '']) ? $s['fx'] : 'die',
            'mo' => isset(STICKER_MO[$s['mo'] ?? '']) ? $s['mo'] : 'none',
        ];
    }
    return $out;
}

function stickers_save(string $kind, $list): array
{
    $all = stickers_all();
    $all[$kind === 'grid' ? 'grid' : 'room'] = stickers_clean($list);
    setting_set('home_stickers', json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return $all;
}

/** 올려 둔 스티커 그림 (새것부터) */
function sticker_files(): array
{
    $out = [];
    foreach (glob(ROOT . '/' . STICKER_DIR . '/*.{png,jpg,gif,webp}', GLOB_BRACE) ?: [] as $p) $out[filemtime($p) . basename($p)] = basename($p);
    krsort($out);
    return array_map(fn($f) => ['f' => $f, 'src' => STICKER_DIR . '/' . $f], array_values($out));
}

/** 여러 장 올리기 (files[]) → 올린 파일 이름들. 한 장이 잘못돼도 나머지는 올림 */
function sticker_upload(): array
{
    $F = $_FILES['files'] ?? null;
    if (!$F || !is_array($F['name'] ?? null)) throw new FormError('그림 파일을 골라 주십시오.');
    $done = []; $err = '';
    foreach (array_keys($F['name']) as $i) {
        if (count(sticker_files()) >= 200) { $err = '스티커 그림은 200장까지 올릴 수 있습니다.'; break; }
        try {
            $done[] = admin_upload_file(['name' => $F['name'][$i], 'tmp_name' => $F['tmp_name'][$i], 'error' => $F['error'][$i], 'size' => $F['size'][$i]],
                'sticker', 4096, 2048, [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
        } catch (FormError $e) { $err = "'" . str_opt($F['name'][$i], 40) . "': " . $e->getMessage(); }
    }
    if (!$done && $err) throw new FormError($err);
    return ['files' => $done, 'warn' => $err];
}

/** 그림 지우기: 붙여 둔 스티커에서도 빠짐 */
function sticker_file_del(string $f): void
{
    if (!preg_match('/^[a-f0-9]{12}\.(png|jpg|gif|webp)$/', $f)) throw new FormError('잘못된 파일입니다.');
    @unlink(ROOT . '/' . STICKER_DIR . '/' . $f);
    $all = stickers_all();
    foreach (['room', 'grid'] as $k) $all[$k] = array_values(array_filter($all[$k], fn($s) => $s['f'] !== $f));
    setting_set('home_stickers', json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}
