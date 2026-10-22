<?php
declare(strict_types=1);

// 이 파일은 PHP 7 에서도 읽힐 수 있게 씀 (fn · ??= · match · catch 변수 생략 같은 새 문법 없이) → 낡은 서버에서도 아래 안내가 보임
if (PHP_VERSION_ID < 80000 || !extension_loaded('mbstring') || !extension_loaded('pdo')) {
    header('Content-Type: text/html; charset=utf-8');
    $need = [];
    if (PHP_VERSION_ID < 80000) $need[] = 'PHP 버전이 ' . PHP_VERSION . ' 입니다. 8.0 이상이 필요합니다. 호스팅 관리 화면에서 PHP 버전을 8.0 이상(8.1 · 8.2 등)으로 바꿔 주세요.';
    if (!extension_loaded('mbstring')) $need[] = 'mbstring 확장이 꺼져 있습니다. 호스팅 관리 화면의 PHP 설정에서 mbstring 을 켜 주세요.';
    if (!extension_loaded('pdo')) $need[] = 'PDO 확장이 꺼져 있습니다. 호스팅 관리 화면의 PHP 설정에서 PDO 를 켜 주세요.';
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>설치할 수 없습니다</title>'
        . '<style>body{margin:0;padding:24px 16px;font:14px/1.6 system-ui,sans-serif;background:#f4f2ee;color:#1d1a17}main{max-width:560px;margin:0 auto;padding:20px;background:#fff;border:1px solid #1d1a17}'
        . 'h1{margin:0 0 8px;font-size:20px}li{margin:6px 0}small{color:#6b655e}</style></head><body><main><h1>서버 설정을 먼저 바꿔 주세요</h1><ul>';
    foreach ($need as $n) echo '<li>' . htmlspecialchars($n, ENT_QUOTES, 'UTF-8') . '</li>';
    echo '</ul><small>바꾼 뒤 이 페이지를 새로고침하면 설치 화면이 나옵니다.</small></main></body></html>';
    exit;
}

require __DIR__ . '/core/bootstrap.php';
send_security_headers();
header('Content-Type: text/html; charset=utf-8');

/* 화면 틀 (설치 · 이미 설치됨 · 완료가 같이 씀) */
function inst_open(string $title)
{
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>' . h($title) . '</title>' . head_assets(false)
        . '<link rel="stylesheet" href="' . h(asset_url('assets/admin.css')) . '"></head><body class="adm inst-body">'
        . '<header class="adm-bar"><span class="adm-logo"><span class="adm-mark">OR</span><span class="adm-logo-t"><b>INSTALL</b><span class="lbl">ENGINE v' . h(ENGINE_VERSION) . '</span></span></span></header>'
        . '<div class="ticks adm-ruler"></div><main class="adm-main inst">';
}
function inst_close() { echo '</main></body></html>'; }

if (is_installed()) {
    inst_open('이미 설치됨');
    echo '<section class="panel inst-done"><div class="panel-head"><span class="no"><i class="ph ph-check"></i></span> 이미 설치되어 있습니다 <span class="lbl">INSTALLED</span></div>'
        . '<div class="panel-body stack"><p>이 홈페이지는 설치가 끝났습니다. <a href="./">홈으로 가기</a></p>'
        . '<p class="sub small"><i class="ph ph-info"></i> 처음부터 다시 설치하려면 FTP 로 <code>data/installed.lock</code> 과 <code>data/config.php</code> 를 지운 뒤 이 주소를 다시 여세요. (DB 의 글은 지워지지 않습니다)</p></div></section>';
    inst_close();
    exit;
}

/* ---------- 1. 서버 환경 ---------- */
$hasMy = extension_loaded('pdo_mysql');
$hasLite = extension_loaded('pdo_sqlite');
$up = ROOT . '/assets/uploads';
if (!is_dir($up)) @mkdir($up, 0755, true);
$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
// [이름, 통과, 꼭 필요?, 통과일 때 설명, 실패일 때 고치는 법]
$checks = [
    ['PHP 8.0 이상', true, true, 'PHP ' . PHP_VERSION, ''],
    ['DB 연결 (PDO MySQL 또는 SQLite)', $hasMy || $hasLite, true, implode(' · ', array_filter([$hasMy ? 'MySQL' : '', $hasLite ? 'SQLite' : ''])),
        '호스팅 관리 화면의 PHP 설정에서 pdo_mysql 을 켜 주세요.'],
    ['data 폴더 쓰기', is_writable(DATA), true, '설정 · 잠금 파일을 씁니다',
        'FTP 프로그램에서 data 폴더를 오른쪽 클릭 › 권한(퍼미션)을 707 또는 755 로 바꿔 주세요.'],
    ['업로드 폴더 쓰기 (assets/uploads)', is_dir($up) && is_writable($up), true, '그림 · 파일을 올립니다',
        'FTP 에서 assets 폴더 안에 uploads 폴더를 만들고 권한을 707 또는 755 로 바꿔 주세요.'],
    ['GD (그림 줄이기)', extension_loaded('gd'), false, '올린 그림을 알맞은 크기로 줄입니다', '없어도 설치됩니다. 큰 그림이 원래 크기 그대로 올라갑니다.'],
    ['ZipArchive (백업 · 에셋 팩)', class_exists('ZipArchive'), false, '백업 파일과 에셋 팩을 다룹니다', '없어도 설치됩니다. 백업 내려받기와 팩 올리기를 쓸 수 없습니다.'],
    ['cURL (외부 연결)', extension_loaded('curl'), false, '이웃 사이트 · 외부 서비스와 연결합니다', '없어도 설치됩니다. 이웃 · 외부 연동이 일부 동작하지 않습니다.'],
    ['HTTPS 보안 접속', $https, false, '주소가 https:// 로 열려 있습니다', '없어도 설치됩니다. 호스팅에서 무료 SSL 을 켜면 로그인이 더 안전해집니다.'],
];
$blocked = false;
foreach ($checks as $c) if ($c[2] && !$c[1]) $blocked = true;

/* ---------- 2 · 3. 입력 ---------- */
$errors = [];
$notice = '';
$f = [
    'driver' => $hasMy ? 'mysql' : 'sqlite', 'host' => 'localhost', 'port' => '3306', 'name' => '', 'user' => '', 'prefix' => 'hp_',
    'site_title' => '내 홈페이지', 'admin_user' => '', 'admin_nick' => '',
];

/** DB 연결 오류 → 알아듣기 쉬운 말 */
function inst_db_error(Throwable $e): string
{
    $m = $e->getMessage();
    if (strpos($m, '1045') !== false || stripos($m, 'Access denied') !== false) return 'DB 아이디나 비밀번호가 맞지 않습니다. 호스팅 관리 화면의 DB 정보를 다시 확인해 주세요.';
    if (strpos($m, '1049') !== false || stripos($m, 'Unknown database') !== false) return 'DB 이름을 찾을 수 없습니다. 호스팅에서 만든 DB 이름과 똑같이 적었는지 확인해 주세요.';
    if (strpos($m, '2002') !== false || strpos($m, '2005') !== false || stripos($m, 'getaddrinfo') !== false) return 'DB 서버에 닿지 않습니다. 호스트(대개 localhost)와 포트(대개 3306)를 확인해 주세요.';
    if (stripos($m, 'could not find driver') !== false) return '이 서버에서 고른 DB 종류를 쓸 수 없습니다. 다른 종류를 골라 주세요.';
    return 'DB 에 연결하지 못했습니다: ' . $m;
}
function inst_db_cfg(array $f, string $pass): array
{
    return $f['driver'] === 'sqlite'
        ? ['driver' => 'sqlite', 'file' => 'db_' . bin2hex(random_bytes(8)) . '.sqlite', 'prefix' => $f['prefix']]
        : ['driver' => 'mysql', 'host' => $f['host'], 'port' => (int)$f['port'], 'name' => $f['name'], 'user' => $f['user'], 'pass' => $pass, 'prefix' => $f['prefix']];
}

if (is_post() && !$blocked) {
    csrf_check();
    foreach ($f as $k => $_) $f[$k] = trim((string)input($k, $f[$k]));
    $pass = (string)($_POST['admin_pass'] ?? '');
    $pass2 = (string)($_POST['admin_pass2'] ?? '');
    $dbpass = (string)($_POST['pass'] ?? '');
    $f['admin_user'] = normalize_username($f['admin_user']);
    $test = ($_POST['do'] ?? '') === 'test';

    if (!in_array($f['driver'], ['mysql', 'sqlite'], true) || ($f['driver'] === 'mysql' && !$hasMy) || ($f['driver'] === 'sqlite' && !$hasLite)) $errors[] = '이 서버에서 쓸 수 있는 DB 종류를 골라 주세요.';
    if (!preg_match('/^[a-z][a-z0-9_]{0,15}$/', $f['prefix'])) $errors[] = '테이블 접두어는 영문 소문자로 시작하는 16자 이내여야 합니다. (모르면 hp_ 그대로 두세요)';
    if ($f['driver'] === 'mysql' && ($f['name'] === '' || $f['user'] === '')) $errors[] = 'DB 이름과 DB 아이디를 적어 주세요.';

    if ($test) {
        // 연결 확인만 (설치하지 않음) — SQLite 는 파일을 만들지 않고 쓰기 권한만 봄
        if (!$errors) {
            if ($f['driver'] === 'sqlite') $notice = is_writable(DATA) ? 'SQLite 를 쓸 수 있습니다. 아래 사이트 · 관리자 정보를 채우고 설치하세요.' : '';
            else {
                try {
                    $pdo = db(inst_db_cfg($f, $dbpass));
                    $has = false;
                    try { $pdo->query(sql('SELECT 1 FROM {users} LIMIT 1', $f['prefix'])); $has = true; } catch (Throwable $e2) { $has = false; }
                    $notice = $has ? '연결은 됩니다. 다만 접두어 ' . $f['prefix'] . ' 로 이미 설치된 표가 있습니다 — 고급 설정에서 접두어를 바꿔 주세요.' : 'DB 에 잘 연결됩니다. 아래 사이트 · 관리자 정보를 채우고 설치하세요.';
                } catch (Throwable $e) {
                    $errors[] = inst_db_error($e);
                }
            }
        }
    } else {
        if ($e = validate_account($f['admin_user'], $f['admin_nick'], $pass)) $errors[] = '관리자 계정: ' . $e;
        if ($pass !== $pass2) $errors[] = '관리자 비밀번호 확인이 다릅니다. 같은 비밀번호를 두 번 적어 주세요.';
        if ($f['site_title'] === '') $errors[] = '사이트 이름을 적어 주세요.';

        if (!$errors) {
            $db = inst_db_cfg($f, $dbpass);
            try {
                try { $pdo = db($db); } catch (Throwable $e) { throw new RuntimeException(inst_db_error($e)); }
                $exists = false;
                try { $pdo->query(sql('SELECT 1 FROM {users} LIMIT 1', $f['prefix'])); $exists = true; } catch (Throwable $e2) { $exists = false; }
                if ($exists) throw new RuntimeException('접두어 ' . $f['prefix'] . ' 로 이미 설치된 표가 있습니다. 고급 설정에서 다른 접두어(예: hp2_)를 적어 주세요.');
                foreach (db_schema($db['driver']) as $s) $pdo->exec(sql($s, $f['prefix']));

                $config = [
                    'db' => $db,
                    'timezone' => 'Asia/Seoul',
                    'chunk_bytes' => 524288,        // 본문 조각 크기 (512KB)
                    'max_post_bytes' => 16777216,   // 글 하나 최대 크기 (16MB)
                ];
                $php = "<?php\n// 자동 생성됨. 외부에 노출되지 않게 주의.\ndefined('APP') || exit;\nreturn " . var_export($config, true) . ";\n";
                if (file_put_contents(DATA . '/config.php', $php, LOCK_EX) === false) throw new RuntimeException('설정 파일을 쓸 수 없습니다. data 폴더 권한을 확인해 주세요.');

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

                // 완료 화면: 다음에 할 일
                inst_open('설치 완료');
                echo '<section class="panel inst-done"><div class="panel-head"><span class="no"><i class="ph ph-check"></i></span> 설치가 끝났습니다 <span class="lbl">DONE</span></div>'
                    . '<div class="panel-body stack"><p><b>' . h($f['site_title']) . '</b> 이(가) 준비되었습니다. 관리자 <b>' . h($f['admin_nick']) . '</b> 계정으로 로그인되어 있습니다.</p>'
                    . '<ol class="inst-next"><li><b>디자인</b> — 관리 › 디자인에서 색 · 글꼴 · 메뉴 모양을 고릅니다.</li><li><b>메인 화면</b> — 관리 › 메인 화면에서 원룸 · 그리드를 꾸밉니다.</li>'
                    . '<li><b>게시판 · 메뉴</b> — 공지 · 자유게시판이 만들어져 있습니다. 필요한 게시판을 더 만드세요.</li></ol>'
                    . '<div class="split inst-acts"><a class="btn ghost" href="./"><i class="ph ph-house"></i>홈으로</a><a class="btn pt" href="' . h(url('admin')) . '"><i class="ph ph-gear-six"></i>관리 화면 열기</a></div></div></section>';
                inst_close();
                exit;
            } catch (Throwable $e) {
                @unlink(DATA . '/config.php');
                $errors[] = '설치하지 못했습니다: ' . $e->getMessage();
            }
        }
    }
}

$csrf = csrf_token();
$okN = 0;
foreach ($checks as $c) if ($c[1]) $okN++;
inst_open('설치');
?>
<div class="adm-head"><span class="adm-no">00</span><h1>SETUP</h1><span class="adm-title"><i class="ph ph-download-simple"></i> 홈페이지 설치</span></div>
<p class="inst-lead">세 단계만 채우면 됩니다. 모르는 칸은 기본값 그대로 두어도 대부분 괜찮습니다.</p>
<ol class="inst-steps" aria-label="설치 단계"><li><b>1</b> 서버 확인</li><li><b>2</b> DB 연결</li><li><b>3</b> 사이트 · 관리자</li></ol>
<?php foreach ($errors as $e): ?><p class="flash" role="alert"><i class="ph ph-warning"></i><?= h($e) ?></p><?php endforeach ?>
<?php if ($notice): ?><p class="flash inst-ok" role="status"><i class="ph ph-check-circle"></i><?= h($notice) ?></p><?php endif ?>

<section class="panel">
  <div class="panel-head"><span class="no">1</span> 서버 확인 <span class="lbl"><?= $okN ?> / <?= count($checks) ?> OK</span></div>
  <div class="panel-body">
    <ul class="inst-checks">
      <?php foreach ($checks as $c): ?>
      <li class="<?= $c[1] ? 'is-ok' : ($c[2] ? 'is-bad' : 'is-warn') ?>">
        <i class="ph <?= $c[1] ? 'ph-check-circle' : ($c[2] ? 'ph-x-circle' : 'ph-warning-circle') ?>" aria-hidden="true"></i>
        <span><span class="inst-ct"><b><?= h($c[0]) ?></b><?= $c[2] ? '' : '<span class="inst-opt">권장</span>' ?></span><small><?= h($c[1] ? $c[3] : $c[4]) ?></small></span>
      </li>
      <?php endforeach ?>
    </ul>
    <?php if ($blocked): ?><p class="flash" role="alert"><i class="ph ph-warning"></i>빨간 항목을 고친 뒤 이 페이지를 새로고침해 주세요. 고치기 전에는 설치할 수 없습니다.</p><?php endif ?>
  </div>
</section>

<form method="post" class="stack inst-form"<?= $blocked ? ' inert' : '' ?>>
  <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
  <button name="do" value="install" class="sr" tabindex="-1" aria-hidden="true">설치</button>
  <section class="panel">
    <div class="panel-head"><span class="no">2</span> DB 연결 <span class="lbl">DATABASE</span></div>
    <div class="panel-body stack">
      <div class="inst-pick" role="radiogroup" aria-label="DB 종류">
        <label class="inst-card"><input type="radio" name="driver" value="mysql"<?= $f['driver'] === 'mysql' ? ' checked' : '' ?><?= $hasMy ? '' : ' disabled' ?>>
          <span><b><i class="ph ph-database"></i> MySQL · MariaDB</b><small>닷홈 · 카페24 · 가비아 같은 일반 웹호스팅이면 이것을 고르세요. 호스팅에서 만든 DB 정보가 필요합니다.<?= $hasMy ? '' : ' (이 서버에서는 쓸 수 없음)' ?></small></span></label>
        <label class="inst-card"><input type="radio" name="driver" value="sqlite"<?= $f['driver'] === 'sqlite' ? ' checked' : '' ?><?= $hasLite ? '' : ' disabled' ?>>
          <span><b><i class="ph ph-file"></i> SQLite</b><small>DB 를 따로 만들 필요 없이 data 폴더에 파일 하나로 저장합니다. 개인 서버 · 시험용에 알맞습니다.<?= $hasLite ? '' : ' (이 서버에서는 쓸 수 없음)' ?></small></span></label>
      </div>
      <div class="inst-my stack">
        <p class="sub small"><i class="ph ph-info"></i> DB 정보는 호스팅 관리 화면(예: 닷홈 › 마이닷홈 › 호스팅 관리 › DB 정보)에 있습니다. 대부분 호스트는 <code>localhost</code>, DB 이름과 아이디는 호스팅 아이디와 같습니다.</p>
        <div class="fields" style="--col:200px">
          <label class="field"><span>DB 이름</span><input name="name" value="<?= h($f['name']) ?>" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span>DB 아이디</span><input name="user" value="<?= h($f['user']) ?>" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span>DB 비밀번호</span><input type="password" name="pass" autocomplete="new-password"></label>
          <label class="field"><span>호스트</span><input name="host" value="<?= h($f['host']) ?>" spellcheck="false"></label>
          <label class="field"><span>포트</span><input name="port" value="<?= h($f['port']) ?>" inputmode="numeric"></label>
        </div>
      </div>
      <details class="fold inst-adv"><summary>고급 설정</summary><div class="fold-body">
        <label class="field" style="max-width:240px"><span>테이블 접두어</span><input name="prefix" value="<?= h($f['prefix']) ?>" spellcheck="false"></label>
        <p class="sub small">한 DB 에 홈페이지를 여러 개 설치할 때만 바꿉니다. (예: hp2_)</p>
      </div></details>
      <div class="split"><span class="grow"></span><button name="do" value="test" class="ghost" formnovalidate><i class="ph ph-plugs-connected"></i>연결 확인</button></div>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head"><span class="no">3</span> 사이트 · 관리자 <span class="lbl">SITE · ADMIN</span></div>
    <div class="panel-body stack">
      <div class="fields" style="--col:220px">
        <label class="field"><span>사이트 이름</span><input name="site_title" value="<?= h($f['site_title']) ?>" required maxlength="60"><small class="sub small">나중에 관리 화면에서 바꿀 수 있습니다.</small></label>
      </div>
      <div class="fields" style="--col:220px">
        <label class="field"><span>관리자 아이디</span><input name="admin_user" value="<?= h($f['admin_user']) ?>" required pattern="[a-z0-9_]{3,20}" autocomplete="username" spellcheck="false"><small class="sub small">영문 소문자 · 숫자 · _ 3~20자</small></label>
        <label class="field"><span>관리자 닉네임</span><input name="admin_nick" value="<?= h($f['admin_nick']) ?>" required maxlength="20"><small class="sub small">화면에 보이는 이름 (1~20자)</small></label>
        <label class="field"><span>관리자 비밀번호</span><input type="password" name="admin_pass" minlength="8" required autocomplete="new-password"><small class="sub small">8자 이상</small></label>
        <label class="field"><span>비밀번호 확인</span><input type="password" name="admin_pass2" minlength="8" required autocomplete="new-password"><small class="sub small">한 번 더 적어 주세요</small></label>
      </div>
      <p class="sub small"><i class="ph ph-lock-simple"></i> 이 아이디 · 비밀번호는 잊지 않게 따로 적어 두세요. 관리 화면에 들어갈 때 씁니다.</p>
    </div>
  </section>
  <div class="split adm-actions"><span class="grow"></span><button name="do" value="install" class="btn-send pt" data-main><i class="ph ph-download-simple"></i>설치하기</button></div>
</form>
<?php inst_close(); ?>
