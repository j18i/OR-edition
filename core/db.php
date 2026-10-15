<?php
defined('APP') || exit;

/**
 * SQL 안의 {table} 은 접두어가 붙은 테이블명으로 바뀜. 예) {posts} → hp_posts
 * (그누보드 등과 같은 DB를 써도 충돌하지 않게)
 */
function db(?array $cfg = null): PDO
{
    static $pdo = null;
    if ($cfg === null && $pdo) return $pdo;
    $c = $cfg ?? (config()['db'] ?? []);
    $opt = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];
    if (($c['driver'] ?? '') === 'sqlite') {
        $p = new PDO('sqlite:' . DATA . '/' . basename((string)$c['file']), null, null, $opt);
        $p->exec('PRAGMA foreign_keys = ON');
        $p->exec('PRAGMA busy_timeout = 5000');
        try { $p->exec('PRAGMA journal_mode = WAL'); } catch (Throwable) {}
    } else {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], (int)($c['port'] ?? 3306), $c['name']);
        $p = new PDO($dsn, $c['user'], $c['pass'], $opt);
    }
    if ($cfg === null) $pdo = $p;
    return $p;
}

function db_driver(): string
{
    return (config()['db']['driver'] ?? 'mysql') === 'sqlite' ? 'sqlite' : 'mysql';
}

function db_prefix(): string
{
    return (string)(config()['db']['prefix'] ?? 'hp_');
}

function sql(string $s, ?string $prefix = null): string
{
    $p = $prefix ?? db_prefix();
    return preg_replace('/\{([a-z_]+)\}/', $p . '$1', $s);
}

function q(string $s, array $params = []): PDOStatement
{
    $st = db()->prepare(sql($s));
    $st->execute($params);
    return $st;
}

function q1(string $s, array $params = []): ?array
{
    $r = q($s, $params)->fetch();
    return $r === false ? null : $r;
}

function qall(string $s, array $params = []): array
{
    return q($s, $params)->fetchAll();
}

function qval(string $s, array $params = [])
{
    $v = q($s, $params)->fetchColumn();
    return $v === false ? null : $v;
}

function db_tx(callable $fn)
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $r = $fn();
        $pdo->commit();
        return $r;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** 테이블 정의. 시간은 모두 unix timestamp(INT) */
function db_schema(string $driver): array
{
    if ($driver === 'sqlite') {
        $id = 'INTEGER PRIMARY KEY AUTOINCREMENT';
        return [
            "CREATE TABLE {users} (id $id, username TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1, is_banned INTEGER NOT NULL DEFAULT 0,
                pw_ver INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_login_at INTEGER, avatar TEXT NULL, email TEXT NULL)",
            "CREATE TABLE {settings} (k TEXT PRIMARY KEY, v TEXT)",
            "CREATE TABLE {boards} (id $id, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
                read_level INTEGER NOT NULL DEFAULT 0, write_level INTEGER NOT NULL DEFAULT 1,
                comment_level INTEGER NOT NULL DEFAULT 1, per_page INTEGER NOT NULL DEFAULT 20, sort INTEGER NOT NULL DEFAULT 0,
                type TEXT NOT NULL DEFAULT 'bbs', opt TEXT NULL)",
            "CREATE TABLE {menus} (id $id, label TEXT NOT NULL, url TEXT NOT NULL,
                min_level INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, icon TEXT NOT NULL DEFAULT '', parent INTEGER NOT NULL DEFAULT 0)",
            "CREATE TABLE {posts} (id $id, board_id INTEGER NOT NULL, user_id INTEGER, author_name TEXT NOT NULL,
                title TEXT NOT NULL, excerpt TEXT NOT NULL DEFAULT '', content_bytes INTEGER NOT NULL DEFAULT 0,
                chunk_count INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, ip TEXT,
                created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, images TEXT NULL, meta TEXT NULL)",
            "CREATE INDEX {posts}_board ON {posts} (board_id, id)",
            "CREATE TABLE {post_chunks} (post_id INTEGER NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL,
                PRIMARY KEY (post_id, seq))",
            "CREATE TABLE {rate_events} (rkey TEXT NOT NULL, at INTEGER NOT NULL)",
            "CREATE INDEX {rate_events}_key ON {rate_events} (rkey, at)",
            ...comments_schema('sqlite'),
            ...visits_schema('sqlite'),
        ];
    }
    $t = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $id = 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    return [
        "CREATE TABLE {users} (id $id, username VARCHAR(20) NOT NULL UNIQUE, nickname VARCHAR(20) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL, level TINYINT NOT NULL DEFAULT 1, is_banned TINYINT NOT NULL DEFAULT 0,
            pw_ver INT NOT NULL DEFAULT 0, created_at INT NOT NULL, last_login_at INT NULL, avatar VARCHAR(500) NULL, email VARCHAR(190) NULL) $t",
        "CREATE TABLE {settings} (k VARCHAR(64) NOT NULL PRIMARY KEY, v MEDIUMTEXT NULL) $t",
        "CREATE TABLE {boards} (id $id, slug VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(60) NOT NULL,
            read_level TINYINT NOT NULL DEFAULT 0, write_level TINYINT NOT NULL DEFAULT 1,
            comment_level TINYINT NOT NULL DEFAULT 1, per_page SMALLINT NOT NULL DEFAULT 20, sort INT NOT NULL DEFAULT 0,
            type VARCHAR(20) NOT NULL DEFAULT 'bbs', opt TEXT NULL) $t",
        "CREATE TABLE {menus} (id $id, label VARCHAR(60) NOT NULL, url VARCHAR(500) NOT NULL,
            min_level TINYINT NOT NULL DEFAULT 0, sort INT NOT NULL DEFAULT 0, icon VARCHAR(40) NOT NULL DEFAULT '', parent INT NOT NULL DEFAULT 0) $t",
        "CREATE TABLE {posts} (id $id, board_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NULL, author_name VARCHAR(20) NOT NULL,
            title VARCHAR(200) NOT NULL, excerpt VARCHAR(300) NOT NULL DEFAULT '', content_bytes BIGINT NOT NULL DEFAULT 0,
            chunk_count INT NOT NULL DEFAULT 0, views INT UNSIGNED NOT NULL DEFAULT 0, ip VARCHAR(45) NULL,
            created_at INT NOT NULL, updated_at INT NOT NULL, images TEXT NULL, meta MEDIUMTEXT NULL, KEY {posts}_board (board_id, id)) $t",
        "CREATE TABLE {post_chunks} (post_id INT UNSIGNED NOT NULL, seq INT NOT NULL, body LONGTEXT NOT NULL,
            PRIMARY KEY (post_id, seq)) $t",
        "CREATE TABLE {rate_events} (rkey VARCHAR(100) NOT NULL, at INT NOT NULL, KEY {rate_events}_key (rkey, at)) $t",
        ...comments_schema('mysql'),
        ...visits_schema('mysql'),
    ];
}

/**
 * 덧글. 답글은 끝없이 달 수 있고, 순서는 path(조상 id 를 8자리로 이어 붙인 것)로 정렬.
 * deleted = 1 이면 답글이 남아 있어서 자리만 남긴 덧글
 */
/** 방문자 기록 (core/visits.php) */
function visits_schema(string $driver): array
{
    if ($driver === 'sqlite') {
        return ["CREATE TABLE IF NOT EXISTS {visits} (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, ip TEXT NOT NULL, user_id INTEGER NULL,
                 nick TEXT NOT NULL DEFAULT '', ref_host TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', path TEXT NOT NULL DEFAULT '', ua TEXT NOT NULL DEFAULT '')",
                "CREATE INDEX IF NOT EXISTS {visits}_at ON {visits} (at)"];
    }
    return ["CREATE TABLE IF NOT EXISTS {visits} (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, at INT UNSIGNED NOT NULL, ip VARCHAR(45) NOT NULL, user_id INT UNSIGNED NULL,
             nick VARCHAR(40) NOT NULL DEFAULT '', ref_host VARCHAR(120) NOT NULL DEFAULT '', ref VARCHAR(300) NOT NULL DEFAULT '', path VARCHAR(200) NOT NULL DEFAULT '', ua VARCHAR(160) NOT NULL DEFAULT '',
             INDEX (at)) DEFAULT CHARSET=utf8mb4"];
}

function comments_schema(string $driver): array
{
    if ($driver === 'sqlite') {
        return [
            "CREATE TABLE {comments} (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, parent_id INTEGER NULL,
                depth INTEGER NOT NULL DEFAULT 0, path TEXT NOT NULL DEFAULT '', user_id INTEGER NULL, author_name TEXT NOT NULL,
                pw_hash TEXT NULL, body TEXT NOT NULL, ip TEXT, created_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, pending INTEGER NOT NULL DEFAULT 0)",
            "CREATE INDEX {comments}_post ON {comments} (post_id, path)",
        ];
    }
    return [
        "CREATE TABLE {comments} (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, post_id INT UNSIGNED NOT NULL, parent_id INT UNSIGNED NULL,
            depth INT NOT NULL DEFAULT 0, path VARCHAR(2000) NOT NULL DEFAULT '', user_id INT UNSIGNED NULL, author_name VARCHAR(20) NOT NULL,
            pw_hash VARCHAR(255) NULL, body TEXT NOT NULL, ip VARCHAR(45) NULL, created_at INT NOT NULL, deleted TINYINT NOT NULL DEFAULT 0, pending TINYINT NOT NULL DEFAULT 0,
            KEY {comments}_post (post_id, path(191))) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];
}

const SCHEMA_VERSION = 12;

/**
 * 설치된 DB를 새 버전에 맞게 고침. 한 번 끝나면 settings.schema 로 기록되어 다시 하지 않음.
 * 2: 메뉴 아이콘 칸
 * 3: 게시판 유형·옵션, 글 이미지·추가 정보
 * 4: 덧글
 * 5: 회원 프로필 사진
 * 6: 프로필 사진에 바깥 주소 (칸 넓힘)
 * 7: 회원 이메일
 * 8: 카드스티커 유형 없앰 → 그 게시판은 BBS
 * 9: 덧글 승인 대기 (링크가 있는 손님 덧글)
 * 10: 글 발췌를 새 표기(밑줄 효과 · 마크다운 · 이미지 꾸밈)를 뺀 글자로 다시 만듦
 * 11: 방문자 기록 (core/visits.php)
 * 12: 메뉴 폴더 (menus.parent — 폴더는 url '#folder')
 */
function db_migrate(): void
{
    $v = (int)setting('schema', '1');
    if ($v >= SCHEMA_VERSION) return;
    if ($v < 2) {
        $type = db_driver() === 'sqlite' ? "TEXT NOT NULL DEFAULT ''" : "VARCHAR(40) NOT NULL DEFAULT ''";
        try { db()->exec(sql("ALTER TABLE {menus} ADD COLUMN icon $type")); } catch (Throwable $e) { /* 이미 있음 */ }
        foreach (['홈' => 'house', '공지' => 'megaphone-simple', '자유게시판' => 'chats-circle'] as $label => $icon) {
            q("UPDATE {menus} SET icon = ? WHERE label = ? AND icon = ''", [$icon, $label]);
        }
    }
    if ($v < 3) {
        $sqlite = db_driver() === 'sqlite';
        $adds = [
            "ALTER TABLE {boards} ADD COLUMN type " . ($sqlite ? "TEXT NOT NULL DEFAULT 'bbs'" : "VARCHAR(20) NOT NULL DEFAULT 'bbs'"),
            "ALTER TABLE {boards} ADD COLUMN opt TEXT NULL",
            "ALTER TABLE {posts} ADD COLUMN images TEXT NULL",
            "ALTER TABLE {posts} ADD COLUMN meta " . ($sqlite ? "TEXT NULL" : "MEDIUMTEXT NULL"),
        ];
        foreach ($adds as $s) { try { db()->exec(sql($s)); } catch (Throwable $e) { /* 이미 있음 */ } }
    }
    if ($v < 4) {
        foreach (comments_schema(db_driver()) as $s) { try { db()->exec(sql($s)); } catch (Throwable $e) { /* 이미 있음 */ } }
    }
    if ($v < 5) {
        try { db()->exec(sql('ALTER TABLE {users} ADD COLUMN avatar ' . (db_driver() === 'sqlite' ? 'TEXT NULL' : 'VARCHAR(80) NULL'))); } catch (Throwable $e) { /* 이미 있음 */ }
    }
    if ($v < 7) {
        try { db()->exec(sql('ALTER TABLE {users} ADD COLUMN email ' . (db_driver() === 'sqlite' ? 'TEXT NULL' : 'VARCHAR(190) NULL'))); } catch (Throwable $e) { /* 이미 있음 */ }
    }
    if ($v < 6 && db_driver() !== 'sqlite') {
        try { db()->exec(sql('ALTER TABLE {users} MODIFY avatar VARCHAR(500) NULL')); } catch (Throwable $e) { /* 그대로 */ }
    }
    if ($v < 8) q("UPDATE {boards} SET type = 'bbs' WHERE type = 'card'");
    if ($v < 9) { try { db()->exec(sql('ALTER TABLE {comments} ADD COLUMN pending ' . (db_driver() === 'sqlite' ? 'INTEGER NOT NULL DEFAULT 0' : 'TINYINT NOT NULL DEFAULT 0'))); } catch (Throwable $e) { /* 이미 있음 */ } }
    if ($v < 10) foreach (qall('SELECT id FROM {posts}') as $r) q('UPDATE {posts} SET excerpt = ? WHERE id = ?', [make_excerpt(body_plain(content_load((int)$r['id']))), $r['id']]);
    if ($v < 11) foreach (visits_schema(db_driver()) as $s) { try { db()->exec(sql($s)); } catch (Throwable $e) { /* 이미 있음 */ } }
    if ($v < 12) { try { db()->exec(sql('ALTER TABLE {menus} ADD COLUMN parent ' . (db_driver() === 'sqlite' ? 'INTEGER NOT NULL DEFAULT 0' : 'INT NOT NULL DEFAULT 0'))); } catch (Throwable $e) { /* 이미 있음 */ } }
    setting_set('schema', (string)SCHEMA_VERSION);
}