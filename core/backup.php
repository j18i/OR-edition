<?php
defined('APP') || exit;

/**
 * 백업 · 복원 (관리 > 사이트 설정)
 * - 백업 파일 = zip: backup.json (모든 표의 줄, 표 이름은 앞붙이 없이) + (전체 백업이면) files/assets/uploads/…
 *   DB 종류(SQLite · MySQL)나 표 앞붙이가 달라도 복원됨. 서버 설정(data/config.php)은 넣지 않음 (DB 비밀번호가 있으므로)
 * - 복원: 지금 DB 를 먼저 data/backup/ 에 백업해 두고, 표마다 지우고 다시 채움 (트랜잭션). 올린 파일은 그림 확장자만 풂
 * - ./?r=backup (POST, 관리자 + CSRF) → 내려받기
 * PHP 8.0
 */

const BACKUP_FILE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
const BACKUP_SKIP = ['rate_events'];   // 잠깐 쓰는 기록 (빠르게 쓰기 막기)

/** 이 사이트의 표 (앞붙이 뺀 이름 => 실제 이름) */
function backup_tables(): array
{
    $pre = db_prefix();
    $names = db_driver() === 'sqlite'
        ? array_column(qall("SELECT name FROM sqlite_master WHERE type = 'table'"), 'name')
        : array_map(fn($r) => array_values($r)[0], qall('SHOW TABLES'));
    $out = [];
    foreach ($names as $n) if (strpos($n, $pre) === 0 && preg_match('/^[a-z0-9_]+$/i', $n)) $out[substr($n, strlen($pre))] = $n;
    ksort($out);
    return $out;
}

function backup_columns(string $table): array
{
    if (db_driver() === 'sqlite') return array_column(qall('PRAGMA table_info(' . $table . ')'), 'name');
    return array_column(qall('SHOW COLUMNS FROM `' . $table . '`'), 'Field');
}

/** 백업 zip 을 만들어 경로를 돌려줌 (부르는 쪽이 지움) */
function backup_make(bool $files): string
{
    if (!class_exists('ZipArchive')) throw new FormError('이 서버에는 zip 기능(ZipArchive)이 없어 백업 파일을 만들 수 없습니다.');
    @set_time_limit(300);
    $dir = DATA . '/backup';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    backup_prune();   // 예전에 끊겨 남은 파일까지 정리 (최근 5개만)
    $path = $dir . '/or-backup-' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.zip';
    $z = new ZipArchive();
    if ($z->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) throw new FormError('백업 파일을 만들지 못했습니다. (data 폴더 쓰기 권한)');
    $tables = [];
    foreach (backup_tables() as $short => $real) if (!in_array($short, BACKUP_SKIP, true)) $tables[$short] = qall('SELECT * FROM ' . (db_driver() === 'sqlite' ? $real : "`$real`"));
    $z->addFromString('backup.json', json_encode([
        'engine' => 'OR-edition', 'version' => ENGINE_VERSION, 'schema' => (int)setting('schema', '1'), 'driver' => db_driver(),
        'created' => date('c'), 'site' => (string)setting('site_title', ''), 'files' => $files, 'tables' => $tables,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE));
    if ($files && is_dir(ROOT . '/assets/uploads')) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(ROOT . '/assets/uploads', FilesystemIterator::SKIP_DOTS));
        foreach ($it as $f) {
            if (!$f->isFile() || !in_array(strtolower($f->getExtension()), BACKUP_FILE_EXT, true)) continue;
            $rel = 'assets/uploads/' . str_replace('\\', '/', substr($f->getPathname(), strlen(ROOT . '/assets/uploads/')));
            $z->addFile($f->getPathname(), 'files/' . $rel);
            $z->setCompressionName('files/' . $rel, ZipArchive::CM_STORE);   // 그림은 이미 압축돼 있음 → 빠르게
        }
    }
    $z->close();
    return $path;
}

/** ./?r=backup — 백업 내려받기 (POST: csrf, files=1 이면 올린 파일까지) */
function page_backup(): void
{
    require_level(LV_ADMIN);
    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
    csrf_check();
    try {
        $path = backup_make(!empty($_POST['files']));
    } catch (FormError $e) {
        throw new HttpError($e->getMessage(), 500);
    }
    $name = 'or-backup-' . date('Ymd-Hi') . (!empty($_POST['files']) ? '-full' : '') . '.zip';
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $name . '"');
    header('Content-Length: ' . filesize($path));
    header('Cache-Control: no-store');
    ignore_user_abort(true);   // 내려받다 끊겨도 아래 정리까지 (서버에 백업 파일이 남지 않게)
    readfile($path);
    @unlink($path);
}

/** 복원: 올린 백업 zip → 표를 모두 바꿈. 돌려줌: 안내 문구 */
function backup_restore(array $f): string
{
    if (!class_exists('ZipArchive')) throw new FormError('이 서버에는 zip 기능(ZipArchive)이 없어 복원할 수 없습니다.');
    if (($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string)$f['tmp_name'])) {
        if (in_array($f['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) throw new FormError('백업 파일이 이 서버가 받는 크기(' . ini_get('upload_max_filesize') . ')보다 큽니다.');
        throw new FormError('백업 파일(.zip)을 골라 주십시오.');
    }
    @set_time_limit(300);
    $z = new ZipArchive();
    if ($z->open($f['tmp_name']) !== true) throw new FormError('zip 파일을 열지 못했습니다.');
    try {
        $j = json_decode((string)$z->getFromName('backup.json'), true);
        if (!is_array($j) || ($j['engine'] ?? '') !== 'OR-edition' || !is_array($j['tables'] ?? null)) throw new FormError('OR-edition 백업 파일이 아닙니다.');
        if ((int)($j['schema'] ?? 0) > SCHEMA_VERSION) throw new FormError('더 새 버전의 엔진에서 만든 백업입니다. 엔진을 먼저 업데이트해 주십시오.');
        if (!isset($j['tables']['users'], $j['tables']['settings'])) throw new FormError('백업에 회원 · 설정 표가 없습니다.');
        // 안전장치: 지금 상태를 먼저 백업 (data/backup/, 웹에서 접근 불가)
        $before = backup_make(false);
        $now = backup_tables();
        $skipped = [];
        db_tx(function () use ($j, $now, &$skipped) {
            foreach ($j['tables'] as $short => $rows) {
                if (!isset($now[$short]) || !is_array($rows)) { $skipped[] = $short; continue; }
                $real = $now[$short];
                $cols = backup_columns($real);
                $qt = db_driver() === 'sqlite' ? $real : "`$real`";
                q('DELETE FROM ' . $qt);
                foreach ($rows as $r) {
                    if (!is_array($r)) continue;
                    $r = array_intersect_key($r, array_flip($cols));
                    if (!$r) continue;
                    $ks = array_keys($r);
                    q('INSERT INTO ' . $qt . ' (' . implode(', ', array_map(fn($k) => db_driver() === 'sqlite' ? '"' . $k . '"' : "`$k`", $ks)) . ') VALUES (' . implode(',', array_fill(0, count($ks), '?')) . ')', array_values($r));
                }
            }
        });
        // 엔진이 더 새 버전이면 복원한 DB 를 지금 구조로 올림
        db_migrate();
        $n = 0;
        if (!empty($j['files'])) {
            for ($i = 0; $i < $z->numFiles; $i++) {
                $name = (string)$z->getNameIndex($i);
                if (!preg_match('~^files/(assets/uploads/[a-z0-9_\-/]+/[A-Za-z0-9_\-.]+)$~', $name, $m) || strpos($m[1], '..') !== false) continue;
                if (!in_array(strtolower(pathinfo($m[1], PATHINFO_EXTENSION)), BACKUP_FILE_EXT, true)) continue;
                $dst = ROOT . '/' . $m[1];
                if (!is_dir(dirname($dst))) @mkdir(dirname($dst), 0755, true);
                $data = $z->getFromIndex($i);
                if ($data !== false && @file_put_contents($dst, $data) !== false) $n++;
            }
        }
        design_get(true);
        return '복원했습니다.' . ($n ? " 올린 파일 {$n}개도 되돌렸습니다." : '') . ' 복원하기 전 상태는 서버의 data/backup/' . basename($before) . ' 에 남겨 두었습니다.'
            . ($skipped ? ' (이 엔진에 없는 표는 건너뜀: ' . implode(', ', $skipped) . ')' : '');
    } finally {
        $z->close();
    }
}

/** data/backup 의 오래된 자동 백업 정리 (최근 5개만) */
function backup_prune(): void
{
    $list = glob(DATA . '/backup/or-backup-*.zip') ?: [];
    rsort($list);
    foreach (array_slice($list, 5) as $p) @unlink($p);
}

/** 폴더 크기 (바이트) */
function dir_bytes(string $dir): int
{
    if (!is_dir($dir)) return 0;
    $n = 0;
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS)) as $f) if ($f->isFile()) $n += $f->getSize();
    return $n;
}
