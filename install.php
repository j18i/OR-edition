<?php
declare(strict_types=1);

require __DIR__ . '/core/bootstrap.php';
send_security_headers();
header('Content-Type: text/html; charset=utf-8');

if (is_installed()) {
    exit('이미 설치되어 있습니다. 다시 설치하려면 data/installed.lock 과 data/config.php 를 지우세요.');
}

$errors = [];
$f = [
    'driver' => 'mysql', 'host' => 'localhost', 'port' => '3306', 'name' => '', 'user' => '', 'prefix' => 'hp_',
    'site_title' => '내 홈페이지', 'admin_user' => '', 'admin_nick' => '',
];

if (!is_writable(DATA)) $errors[] = 'data 폴더에 쓰기 권한이 없습니다. (권한 707 또는 755로 설정)';
if (!extension_loaded('pdo_mysql') && !extension_loaded('pdo_sqlite')) $errors[] = 'PDO MySQL/SQLite 확장이 없습니다.';

if (is_post() && !$errors) {
    csrf_check();
    foreach ($f as $k => $_) $f[$k] = input($k, $f[$k]);
    $pass = (string)($_POST['admin_pass'] ?? '');
    $dbpass = (string)($_POST['pass'] ?? '');
    $f['admin_user'] = normalize_username($f['admin_user']);

    if (!in_array($f['driver'], ['mysql', 'sqlite'], true)) $errors[] = 'DB 종류가 잘못되었습니다.';
    if (!preg_match('/^[a-z][a-z0-9_]{0,15}$/', $f['prefix'])) $errors[] = '테이블 접두어는 영문 소문자로 시작, 16자 이내.';
    if ($e = validate_account($f['admin_user'], $f['admin_nick'], $pass)) $errors[] = '관리자 계정: ' . $e;
    if ($f['site_title'] === '') $errors[] = '사이트 이름을 입력하세요.';

    if (!$errors) {
        $db = $f['driver'] === 'sqlite'
            ? ['driver' => 'sqlite', 'file' => 'db_' . bin2hex(random_bytes(8)) . '.sqlite', 'prefix' => $f['prefix']]
            : ['driver' => 'mysql', 'host' => $f['host'], 'port' => (int)$f['port'], 'name' => $f['name'],
               'user' => $f['user'], 'pass' => $dbpass, 'prefix' => $f['prefix']];
        try {
            $pdo = db($db);
            $exists = false;
            try { $pdo->query(sql('SELECT 1 FROM {users} LIMIT 1', $f['prefix'])); $exists = true; } catch (Throwable) {}
            if ($exists) throw new RuntimeException("테이블 '{$f['prefix']}users' 가 이미 있습니다. 다른 접두어를 쓰세요.");
            foreach (db_schema($db['driver']) as $s) $pdo->exec(sql($s, $f['prefix']));

            $config = [
                'db' => $db,
                'timezone' => 'Asia/Seoul',
                'chunk_bytes' => 524288,        // 본문 조각 크기 (512KB)
                'max_post_bytes' => 16777216,   // 글 하나 최대 크기 (16MB)
            ];
            $php = "<?php\n// 자동 생성됨. 외부에 노출되지 않게 주의.\ndefined('APP') || exit;\nreturn " . var_export($config, true) . ";\n";
            if (file_put_contents(DATA . '/config.php', $php, LOCK_EX) === false) throw new RuntimeException('설정 파일을 쓸 수 없습니다.');

            $seed = function () use ($f, $pass) {
                $ins = 'INSERT INTO {settings} (k, v) VALUES (?, ?)';
                q($ins, ['site_title', $f['site_title']]);
                q($ins, ['registration_open', '1']);
                q($ins, ['default_level', '1']);
                q($ins, ['skin', 'default']);
                q($ins, ['engine_version', ENGINE_VERSION]);
                q($ins, ['schema', (string)SCHEMA_VERSION]);
                q('INSERT INTO {boards} (slug, name, read_level, write_level, comment_level, per_page, sort) VALUES (?,?,?,?,?,?,?)', ['notice', '공지', 0, 10, 1, 20, 0]);
                q('INSERT INTO {boards} (slug, name, read_level, write_level, comment_level, per_page, sort) VALUES (?,?,?,?,?,?,?)', ['free', '자유게시판', 0, 1, 1, 20, 1]);
                q('INSERT INTO {menus} (label, url, min_level, sort, icon) VALUES (?,?,?,?,?)', ['홈', './', 0, 0, 'house']);
                q('INSERT INTO {menus} (label, url, min_level, sort, icon) VALUES (?,?,?,?,?)', ['공지', url('board', ['b' => 'notice']), 0, 1, 'megaphone-simple']);
                q('INSERT INTO {menus} (label, url, min_level, sort, icon) VALUES (?,?,?,?,?)', ['자유게시판', url('board', ['b' => 'free']), 0, 2, 'chats-circle']);
                create_user($f['admin_user'], $f['admin_nick'], $pass, LV_ADMIN);
            };
            config(require DATA . '/config.php');
            db_tx($seed);

            file_put_contents(DATA . '/installed.lock', date('c'));
            auth_login($f['admin_user'], $pass);
            redirect('./');
        } catch (Throwable $e) {
            @unlink(DATA . '/config.php');
            $errors[] = '설치 실패: ' . $e->getMessage();
        }
    }
}

$csrf = csrf_token();
?>
<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>설치</title>
<?= head_assets(false) ?>
<link rel="stylesheet" href="<?= h(asset_url('assets/admin.css')) ?>">
</head>
<body class="adm">
<header class="adm-bar"><span class="adm-logo"><span class="adm-mark">OR</span><span class="adm-logo-t"><b>INSTALL</b><span class="lbl">ENGINE v<?= h(ENGINE_VERSION) ?></span></span></span></header>
<div class="ticks adm-ruler"></div>
<main class="adm-main inst">
<div class="adm-head"><span class="adm-no">00</span><h1>SETUP</h1><span class="adm-title"><i class="ph ph-download-simple"></i> 홈페이지 설치</span></div>
<?php foreach ($errors as $e): ?><p class="flash"><i class="ph ph-warning"></i><?= h($e) ?></p><?php endforeach ?>
<form method="post" class="stack">
  <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
  <section class="panel">
    <div class="panel-head"><span class="no">A</span> 데이터베이스 <span class="lbl">DATABASE</span></div>
    <div class="panel-body stack">
      <div class="fields">
        <label class="field"><span>종류</span><select name="driver">
          <option value="mysql"<?= $f['driver'] === 'mysql' ? ' selected' : '' ?>>MySQL / MariaDB (일반 호스팅)</option>
          <option value="sqlite"<?= $f['driver'] === 'sqlite' ? ' selected' : '' ?>>SQLite (DB 없이 파일로)</option>
        </select></label>
        <label class="field"><span>테이블 접두어</span><input name="prefix" value="<?= h($f['prefix']) ?>"></label>
        <label class="field"><span>호스트</span><input name="host" value="<?= h($f['host']) ?>"></label>
        <label class="field"><span>포트</span><input name="port" value="<?= h($f['port']) ?>"></label>
        <label class="field"><span>DB 이름</span><input name="name" value="<?= h($f['name']) ?>"></label>
        <label class="field"><span>DB 아이디</span><input name="user" value="<?= h($f['user']) ?>"></label>
        <label class="field"><span>DB 비밀번호</span><input type="password" name="pass"></label>
      </div>
      <p class="sub small"><i class="ph ph-info"></i> SQLite를 고르면 호스트~비밀번호는 비워두세요.</p>
    </div>
  </section>
  <section class="panel">
    <div class="panel-head"><span class="no">B</span> 사이트 / 관리자 <span class="lbl">SITE · ADMIN</span></div>
    <div class="panel-body fields">
      <label class="field"><span>사이트 이름</span><input name="site_title" value="<?= h($f['site_title']) ?>" required></label>
      <label class="field"><span>관리자 아이디</span><input name="admin_user" value="<?= h($f['admin_user']) ?>" required></label>
      <label class="field"><span>관리자 닉네임</span><input name="admin_nick" value="<?= h($f['admin_nick']) ?>" required></label>
      <label class="field"><span>관리자 비밀번호</span><input type="password" name="admin_pass" minlength="8" required></label>
    </div>
  </section>
  <div class="split adm-actions"><span class="grow"></span><button class="btn-send pt"><i class="ph ph-download-simple"></i>설치</button></div>
</form>
</main>
</body>
</html>
