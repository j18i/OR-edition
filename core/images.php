<?php
defined('APP') || exit;

/**
 * 그림 파일 다루기
 * - png_strip(): PNG 에 붙은 부가 정보(편집 기록 · 설명 글 · 색 프로필 · 해상도)를 지움. 그림 데이터는 그대로 (다시 압축하지 않음)
 *   (그림 프로그램이 넣은 iTXt 편집 기록 때문에 32×32 그림이 200KB 가 되기도 함)
 * - img_thumb(): 글 그림의 썸네일 주소. 원본은 그대로 두고 assets/uploads/post/<달>/t/<이름>.webp 를 따로 만듦
 *   목록 · 본문은 썸네일을, 크게 보기(data-zoom)는 원본을 씀. GD 가 없거나 만들 수 없으면 원본 주소
 * PHP 8.0
 */

const PNG_KEEP = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'gAMA', 'sRGB', 'cHRM', 'sBIT', 'acTL', 'fcTL', 'fdAT'];   // 그리는 데 필요한 것 + 움직이는 PNG
const THUMB_W = 960;          // 썸네일 가로 (본문 칸 폭 × 화면 배율을 생각한 값)
const THUMB_MIN_KB = 120;     // 이보다 작고 가로도 작은 그림은 원본을 그대로 씀
const THUMB_PER_REQ = 4;      // 한 번의 요청에서 새로 만드는 썸네일 수 (예전 글을 처음 열 때 몰리지 않게)

/** PNG 부가 정보 지우기 → 줄어든 바이트 수 (PNG 가 아니거나 줄일 게 없으면 0) */
function png_strip(string $path): int
{
    $d = @file_get_contents($path);
    if ($d === false || strlen($d) < 33 || substr($d, 0, 8) !== "\x89PNG\r\n\x1a\n") return 0;
    $out = substr($d, 0, 8);
    $i = 8;
    $n = strlen($d);
    while ($i + 12 <= $n) {
        $len = unpack('N', substr($d, $i, 4))[1];
        $type = substr($d, $i + 4, 4);
        if ($i + 12 + $len > $n) return 0;   // 깨진 파일은 손대지 않음
        if (in_array($type, PNG_KEEP, true)) $out .= substr($d, $i, 12 + $len);
        $i += 12 + $len;
        if ($type === 'IEND') break;
    }
    $saved = $n - strlen($out);
    if ($saved <= 0) return 0;
    $tmp = $path . '.tmp';
    if (@file_put_contents($tmp, $out) === false || !@rename($tmp, $path)) { @unlink($tmp); return 0; }
    return $saved;
}

/** 폴더 안의 PNG 를 모두 정리 → [파일 수, 줄인 바이트] */
function png_strip_dir(string $dir): array
{
    $files = 0; $saved = 0;
    if (!is_dir($dir)) return [0, 0];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        if (!$f->isFile() || strtolower($f->getExtension()) !== 'png') continue;
        $s = png_strip($f->getPathname());
        if ($s > 0) { $files++; $saved += $s; }
    }
    return [$files, $saved];
}

/** 이 서버에서 썸네일을 만들 수 있는지 (GD + WebP) */
function thumb_ok(): bool
{
    static $ok = null;
    return $ok ??= function_exists('imagecreatetruecolor') && function_exists('imagewebp');
}

/** 원본 주소 → 썸네일 파일 경로(상대). 우리 글 그림이 아니면 null */
function thumb_path(string $src): ?string
{
    if (!preg_match('~^(assets/uploads/post/\d{6})/([a-f0-9]{12})\.(png|jpe?g|webp)$~', $src, $m)) return null;
    return $m[1] . '/t/' . $m[2] . '.webp';
}

/** 글 그림의 썸네일 주소 (없으면 이번 요청에서 몇 장까지 만들어 봄, 안 되면 원본) */
function img_thumb(string $src, int $w = 0, int $h = 0): string
{
    $t = thumb_path($src);
    if ($t === null) return $src;
    if (is_file(ROOT . '/' . $t)) return $t;
    if ($w && $w <= THUMB_W && @filesize(ROOT . '/' . $src) <= THUMB_MIN_KB * 1024) return $src;   // 이미 가벼운 그림
    static $made = 0;
    if ($made >= THUMB_PER_REQ) return $src;
    $made++;
    return thumb_make($src, $w, $h) ? $t : $src;
}

/** 썸네일 만들기 → 썸네일을 쓸지 (작은 그림 · 움직이는 그림은 false = 원본을 씀) */
function thumb_make(string $src, int $w = 0, int $h = 0): bool
{
    $t = thumb_path($src);
    $file = ROOT . '/' . $src;
    if ($t === null || !thumb_ok() || !is_file($file)) return false;
    if (!$w || !$h) { $info = @getimagesize($file); if (!$info) return false; [$w, $h] = $info; }
    if ($w <= THUMB_W && filesize($file) <= THUMB_MIN_KB * 1024) return false;   // 이미 가벼움
    // 메모리: 원본 + 썸네일을 한꺼번에 펼치므로 한도를 넘을 것 같으면 그만둠
    $lim = ini_get('memory_limit');
    $limB = $lim === '-1' ? PHP_INT_MAX : (int)$lim * (stripos($lim, 'g') ? 1073741824 : (stripos($lim, 'm') ? 1048576 : (stripos($lim, 'k') ? 1024 : 1)));
    if ($w * $h * 5 + 8388608 > $limB - memory_get_usage()) return false;
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    $im = $ext === 'png' ? @imagecreatefrompng($file) : ($ext === 'webp' ? @imagecreatefromwebp($file) : @imagecreatefromjpeg($file));
    if (!$im) return false;
    if ($ext === 'jpg' || $ext === 'jpeg') $im = thumb_orient($im, $file);
    $sw = imagesx($im); $sh = imagesy($im);
    $tw = min(THUMB_W, $sw); $th = max(1, (int)round($sh * $tw / $sw));
    $out = imagecreatetruecolor($tw, $th);
    imagealphablending($out, false);
    imagesavealpha($out, true);
    imagecopyresampled($out, $im, 0, 0, 0, 0, $tw, $th, $sw, $sh);
    imagedestroy($im);
    $dir = dirname(ROOT . '/' . $t);
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $ok = @imagewebp($out, ROOT . '/' . $t, 80);
    imagedestroy($out);
    return $ok && is_file(ROOT . '/' . $t);
}

/** 휴대폰 사진의 회전 정보(EXIF)를 반영 (썸네일이 눕지 않게). 원본은 그대로 */
function thumb_orient($im, string $file)
{
    if (!function_exists('exif_read_data')) return $im;
    $o = (int)(@exif_read_data($file)['Orientation'] ?? 1);
    $deg = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
    if (!$deg) return $im;
    $r = imagerotate($im, $deg, 0);
    if ($r) { imagedestroy($im); return $r; }
    return $im;
}

/** 원본을 지울 때 썸네일도 */
function thumb_delete(string $src): void
{
    $t = thumb_path($src);
    if ($t !== null) @unlink(ROOT . '/' . $t);
}
