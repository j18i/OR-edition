<?php
defined('APP') || exit;

/**
 * 홈 앱 (React, client/ 에서 빌드 → assets/app/). 서버에는 빌드 결과만 올라감.
 * - app_shell(): 홈 화면에 앱 자리(#or-app)와 처음 데이터, 빌드한 JS·CSS 를 넣음. 빌드가 없으면 비움
 * - page_api(): 앱이 쓰는 JSON API (?r=api&a=…). 응답은 {ok, msg, data}
 */

/** 빌드 결과 (assets/app/manifest.json) → [js 파일, css 파일들] 또는 null */
function app_build(): ?array
{
    static $b = false;
    if ($b !== false) return $b;
    $m = json_decode((string)@file_get_contents(ROOT . '/assets/app/manifest.json'), true);
    $e = is_array($m) ? ($m['src/main.tsx'] ?? null) : null;
    $b = $e && !empty($e['file']) && is_file(ROOT . '/assets/app/' . $e['file'])
        ? ['js' => 'assets/app/' . $e['file'], 'css' => array_map(fn($c) => 'assets/app/' . $c, $e['css'] ?? [])]
        : null;
    return $b;
}

/** 앱이 처음 뜰 때 필요한 데이터 (client/src/types.ts Boot 와 같은 모양) */
function app_boot(array $extra = []): array
{
    $u = current_user();
    $lv = user_level();
    return [
        'api' => url('api'),
        'csrf' => $u ? csrf_token() : '',
        'user' => $u ? ['nickname' => $u['nickname'], 'level' => $lv, 'levelName' => level_name($lv), 'avatar' => avatar_url($u['avatar'] ?? null) ?: null, 'admin' => $lv >= LV_ADMIN,
                        'alerts' => $lv >= LV_ADMIN ? admin_alerts() : null] : null,
        'site' => ['title' => (string)setting('site_title', '내 홈페이지')],
        'home' => design_get()['theme']['main']['type'] === 'grid' ? 'grid' : 'oneroom',
        'appw' => (int)design_get()['base']['appw'],
        // 뮤직 플레이어 (앱 안에 상주 → 페이지를 옮겨도 이어짐). 스크립트는 앱이 필요할 때 불러옴
        'music' => (function () {
            $m = music_cfg();
            return $m['active'] ? ['list' => $m['list'], 'video' => $m['video'], 'skin' => $m['skin'], 'corner' => $m['corner'], 'shuffle' => $m['shuffle'], 'ambient' => $m['ambient'], 'amb' => $m['amb_list'],
                // 관리자만: 플레이어의 [설정에 적용] 이 보내는 곳
                'save' => can(LV_ADMIN) && $m['amb_list'] ? url('api', ['a' => 'amb_save']) : '', 'csrf' => can(LV_ADMIN) ? csrf_token() : '',
                'js' => asset_url('assets/music.js'), 'ambientJs' => asset_url('assets/ambient.js')] : null;
        })(),
        // 게시판 등 주소로 바로 들어왔을 때: 홈 위 창으로 그 페이지를 엶
        'open' => $GLOBALS['app_open'] ?? null,
        'me' => app_me(),
        // 외부 서버(라이브 기능, 선택 연결): 켜져 있으면 주소만 (키는 서버에만)
        'live' => setting('live_on', '0') === '1' && setting('live_url', '') !== '' ? ['url' => (string)setting('live_url', '')] : null,
        // 메신저 (외부 서버 연결 + 메신저 켬 + 회원): 단추만 띄우고, 자세한 건 열 때 api msg
        'msg' => $u && msg_enabled(),
    ] + $extra;
}

/** 왼쪽 아래 내 정보 상자 */
function app_me(): array
{
    $u = current_user();
    if (!$u) return ['login' => url('login'), 'register' => registration_mode() !== 'closed' ? url('register') : null];
    $lv = user_level();
    return ['nickname' => $u['nickname'], 'levelName' => level_name($lv), 'avatar' => avatar_url($u['avatar'] ?? null) ?: null,
        'initial' => mb_strtoupper(mb_substr((string)$u['nickname'], 0, 1)), 'me' => url('me'), 'logout' => url('logout'), 'csrf' => csrf_token()];
}

/** 주소창으로 들어온 게시판·글·내 정보 등 → 홈 앱을 띄우고 그 페이지를 창으로 (앱 밖으로 나가지 않게) */
const APP_HOSTED_ROUTES = ['board', 'post', 'me', 'login', 'register', 'admin'];
function app_should_host(string $route): bool
{
    if (!app_build() || !in_array($route, APP_HOSTED_ROUTES, true)) return false;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') return false;
    if (($_SERVER['HTTP_SEC_FETCH_DEST'] ?? '') !== 'document') return false;   // 창 안(iframe)·fetch·옛 브라우저는 그대로
    if (input_get('frag') === '1' || input_get('nf') === '1') return false;
    return true;
}

/** 홈 화면 보안 머리글: 뮤직 플레이어가 있으면 유튜브 플레이어를 허용 (유튜브는 출처가 있어야 재생됨) */
function app_home_headers(): void
{
    if (!app_build() || !music_cfg()['active']) return;
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; "
        . "script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; "
        . "connect-src " . csp_connect() . "; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
}

/** 홈 화면 끝에 붙는 앱 자리 + 스크립트. $extra = 홈 화면 내용 (원룸 데이터 · 그리드 HTML) */
function app_shell(array $extra = []): string
{
    $b = app_build();
    if (!$b) return '';
    $h = '';
    foreach ($b['css'] as $c) $h .= '<link rel="stylesheet" href="' . h($c) . '">';
    return $h . '<div id="or-app" data-boot="' . h(json_encode(app_boot($extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '"></div>'
        . '<script type="module" src="' . h($b['js']) . '"></script>';
}

/** 화면 데이터 → JSON 으로 보낼 수 있게 (Html 은 문자열로) */
function api_plain($v)
{
    if ($v instanceof Html) return $v->html();
    if (is_array($v)) { foreach ($v as $k => $x) $v[$k] = api_plain($x); return $v; }
    return $v;
}

/** 게시판 유형의 CSS 주소 (스킨에 있으면) */
function board_css_url(string $type): ?string
{
    foreach (skin_dirs() as $d) {
        if (is_file("$d/boards/$type/style.css")) return asset_url(substr($d, strlen(ROOT) + 1) . "/boards/$type/style.css");
    }
    return null;
}

/** 관리자만 (post = POST + CSRF 확인까지) */
function api_admin(bool $post): void
{
    if (!can(LV_ADMIN)) deny();
    if ($post) {
        if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
        csrf_check();
    }
}

/** JSON API */
function page_api(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    // 오류도 HTTP 200 + {ok:false, msg} 로 답함: 일부 호스팅(닷홈 등)은 4xx 응답 내용을 자기 안내 페이지로 바꿔 버려 앱이 문구를 읽지 못함
    $out = function (bool $ok, string $msg = '', $data = null): void {
        echo json_encode(['ok' => $ok, 'msg' => $msg, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    };
    $a = input_get('a', 'boot');
    try {
        switch ($a) {
            case 'alerts':
                // 관리자 알림 숫자 (새 덧글 · 승인 대기 · 가입 신청)
                $out(true, '', admin_alerts());
                return;
            case 'nb':
                // 이웃 새 글: 오래됐으면 새로 받고(한 요청만 · 잠금) 지금 목록을 돌려줌
                nb_refresh();
                $out(true, '', ['items' => nb_items(clamp(int_get('n', 6), 1, 12))]);
                return;
            case 'boot':
                $out(true, '', app_boot());
                return;
            case 'account':
                // 로그인·가입 화면을 열 때: 손님에게도 CSRF 토큰 (이때만 세션을 씀)
                $out(true, '', ['csrf' => csrf_token(), 'user' => (bool)current_user(), 'mode' => registration_mode(),
                    'login' => url('login'), 'register' => url('register')]);
                return;
            case 'register':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $err = register_do(['username' => input('username'), 'nickname' => input('nickname')]);
                if ($err) { $out(false, $err); return; }
                $pending = registration_mode() === 'approve';
                $out(true, $pending ? '가입 신청을 받았습니다. 관리자가 승인하면 로그인할 수 있습니다.' : '가입을 환영합니다!', ['pending' => $pending]);
                return;
            case 'me':
                // 회원정보: GET = 화면 데이터, POST = 고치기 한 가지 (do)
                $u = current_user();
                if (!$u) deny();
                if (is_post()) {
                    csrf_check();
                    $msg = me_do($u, input('do'));
                    if (input('do') === 'leave') { $out(true, $msg, ['left' => true]); return; }   // 탈퇴: 계정이 없어짐
                    $out(true, $msg, ['me' => me_ctx(current_user(true)), 'card' => app_me()]);
                    return;
                }
                $out(true, '', ['me' => me_ctx($u), 'avatar_kb' => AVATAR_KB]);
                return;
            case 'login':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $err = auth_login(input('username'), (string)($_POST['password'] ?? ''), login_remember_input());
                if ($err) { $out(false, $err); return; }
                $out(true, '로그인했습니다.', app_boot());
                return;
            case 'emo_data':
                // 이모티콘 팔레트 (글쓰기 에디터)
                $out(true, '', ['packs' => emo_public(), 'sizes' => EMO_SIZES, 'admin' => can(LV_ADMIN)]);
                return;
            case 'emo_pack':
            case 'emo_cmd':
            case 'emo_pack_del':
            case 'emo_upload':
            case 'emo_text':
            case 'emo_item_del':
            case 'emo_move':
                api_admin(true);
                $r = emo_api($a);
                $out(true, $r['msg'], ['packs' => $r['packs']]);
                return;
            case 'amb_save':
                // 플레이어의 [설정에 적용] (관리자): 지금 듣는 환경음 음량을 사이트 처음 음량으로
                api_admin(true);
                $d = design_get(true);
                $in = is_array($_POST['amb'] ?? null) ? $_POST['amb'] : [];
                foreach (AMBIENT_SOUNDS as $k => $s) if (isset($in[$k]) && is_numeric($in[$k])) $d['theme']['music']['amb'][$k] = (int)max(0, min(100, (int)$in[$k]));
                setting_set('design', json_encode($d));
                $out(true, '이 설정으로 함께 듣습니다.');
                return;
            case 'widget_save':
            case 'widget_render':
                // 방 위젯: 저장(widget_save) 또는 미리 그리기(widget_render) → 목록 · 안쪽 HTML
                api_admin(true);
                $list = widgets_clean(json_decode((string)($_POST['list'] ?? ''), true));
                if ($a === 'widget_save') setting_set('home_widgets', json_encode(['list' => $list], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                $out(true, $a === 'widget_save' ? '위젯을 저장했습니다.' : '', ['list' => $list, 'html' => widgets_html($list)]);
                return;
            case 'oc_data':
                // 캐릭터 시트 (D 팩 화면)
                $out(true, '', oc_data((string)input_get('b')));
                return;
            case 'oc_preset':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $out(true, ($_POST['do'] ?? '') === 'del' ? '프리셋을 지웠습니다.' : '프리셋을 만들었습니다.',
                    oc_preset_save((string)($_POST['b'] ?? ''), (string)($_POST['kind'] ?? ''), (string)($_POST['do'] ?? 'add'), ($_POST['do'] ?? '') === 'del' ? (string)($_POST['id'] ?? '') : json_decode((string)($_POST['data'] ?? ''), true)));
                return;
            case 'oc_save':
            case 'oc_del':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                if ($a === 'oc_save') { $out(true, '저장했습니다.', oc_save((string)($_POST['b'] ?? ''), (int)($_POST['id'] ?? 0), json_decode((string)($_POST['sheet'] ?? ''), true), (string)($_POST['name'] ?? ''))); return; }
                $p = post_by_id((int)($_POST['id'] ?? 0));
                if (($p['board_type'] ?? '') !== 'character' || !can_edit_post($p)) deny();
                post_delete($p);
                $out(true, '캐릭터를 지웠습니다.', oc_data((string)$p['board_slug']));
                return;
            case 'cal_data':
                // 캘린더 게시판: 쪽(일간 · 주간 · 월간) 자료
                $out(true, '', cal_data((string)input_get('b'), (string)input_get('p'), (string)input_get('mm')));
                return;
            case 'cal_lib':
                $out(true, '', cal_lib((string)input_get('b')));
                return;
            case 'cal_ev':
            case 'cal_ev_del':
            case 'cal_dy':
            case 'cal_dy_del':
            case 'cal_deco':
            case 'cal_up':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $b = (string)($_POST['b'] ?? '');
                try {
                    if ($a === 'cal_ev') { cal_ev_save($b, (int)($_POST['id'] ?? 0), json_decode((string)($_POST['ev'] ?? ''), true)); $out(true, '일정을 저장했습니다.'); }
                    elseif ($a === 'cal_ev_del') { cal_del((int)($_POST['id'] ?? 0), 'ev'); $out(true, '일정을 지웠습니다.'); }
                    elseif ($a === 'cal_dy') { cal_dy_save($b, (int)($_POST['id'] ?? 0), (string)($_POST['d'] ?? ''), (string)($_POST['text'] ?? '')); $out(true, '일기를 저장했습니다.'); }
                    elseif ($a === 'cal_dy_del') { cal_del((int)($_POST['id'] ?? 0), 'dy'); $out(true, '일기를 지웠습니다.'); }
                    elseif ($a === 'cal_deco') { cal_deco_save($b, (string)($_POST['p'] ?? ''), json_decode((string)($_POST['items'] ?? ''), true)); $out(true, '데코를 저장했습니다.'); }
                    else $out(true, '', cal_upload($b));
                } catch (FormError $e) { $out(false, $e->getMessage()); }
                return;
            case 'todo_data':
                // 일정 관리 게시판: 목표 전부 (게시판 팩의 화면 · 그리드 체크리스트 블록)
                $out(true, '', todo_data((string)input_get('b')));
                return;
            case 'todo_save':
            case 'todo_check':
            case 'todo_del':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                if ($a === 'todo_save') $out(true, '목표를 저장했습니다.', todo_save((string)($_POST['b'] ?? ''), (int)($_POST['id'] ?? 0), json_decode((string)($_POST['goal'] ?? ''), true)));
                elseif ($a === 'todo_check') $out(true, '', todo_check((int)($_POST['id'] ?? 0), (string)($_POST['item'] ?? ''), ($_POST['done'] ?? '') === '1', (string)($_POST['d'] ?? '')));
                else {
                    $p = post_by_id((int)($_POST['id'] ?? 0));
                    if (($p['board_type'] ?? '') !== 'todo' || !can_edit_post($p)) deny();
                    post_delete($p);
                    $out(true, '목표를 지웠습니다.', todo_data((string)$p['board_slug']));
                }
                return;
            case 'cal_day':
                // 캘린더 블록에서 날짜를 누름: 그날 쓴 글 · 끝낸 할 일
                $out(true, '', cal_day((string)input_get('d')));
                return;
            case 'board':
            case 'post':
                // 같은 페이지 함수(page_board · page_post)를 돌려 화면 데이터를 받음 → 앱의 게시판 화면이 그대로 씀
                $GLOBALS['ctx_capture'] = true;
                if ($a === 'board') page_board(); else page_post();
                $cap = $GLOBALS['ctx_capture'];
                unset($GLOBALS['ctx_capture']);
                if (!is_array($cap)) throw new HttpError('화면을 만들지 못했습니다.', 500);
                $ctx = api_plain($cap['ctx']);
                unset($ctx['assets']);
                $type = $ctx['board']['type'] ?? 'bbs';
                $ctx['board']['css'] = board_css_url($type);
                $data = ['title' => $cap['title'], 'kind' => $a, 'type' => $type, 'ctx' => $ctx];
                // 팩이 더한 게시판 유형: 앱에 그 유형의 React 화면이 없으므로 서버 템플릿으로 그린 HTML(+ 팩의 view.js 가 있으면 그 주소)
                $bt = board_types()[$type] ?? null;
                // (기본 팩이라도 홈 앱에 React 화면이 없는 유형 — 메모 — 은 같은 방식)
                if ($bt && ($bt[3] !== 'base-boards' || !in_array($type, ['bbs', 'gallery', 'timeline', 'article'], true))) {
                    $data['html'] = (new Tpl(skin_dirs()))->render($cap['tpl'], $cap['ctx'] + common_ctx());
                    $pk = pack_get($bt[3]);
                    foreach ((array)($pk['j']['boards'] ?? []) as $b) {
                        if (($b['type'] ?? '') !== $type) continue;
                        if (!empty($b['view'])) $data['view'] = pack_file($pk, $b['view']);
                        if (!empty($b['full'])) $data['full'] = true;   // 꽉 찬 창 (위 막대 없이)
                    }
                }
                $out(true, '', $data);
                return;
            case 'write':
            case 'edit':
                // 글쓰기·수정 (write_form): GET = 입력 칸 데이터, POST = 저장 (이미지 파일도 같이)
                $GLOBALS['ctx_capture'] = true;
                if ($a === 'write') page_write(); else page_edit();
                $cap = $GLOBALS['ctx_capture'];
                unset($GLOBALS['ctx_capture']);
                if (is_array($cap) && isset($cap['saved'])) {
                    $out(true, '저장했습니다.', ['id' => (int)$cap['saved'], 'url' => url('post', ['id' => (int)$cap['saved']])]);
                    return;
                }
                if (!is_array($cap)) throw new HttpError('화면을 만들지 못했습니다.', 500);
                $ctx = api_plain($cap['ctx']);
                unset($ctx['board']['assets']);
                if (is_post() && ($ctx['error'] ?? '') !== '') { $out(false, $ctx['error'], ['title' => $cap['title'], 'ctx' => $ctx]); return; }
                $out(true, '', ['title' => $cap['title'], 'kind' => $a, 'ctx' => $ctx]);
                return;
            case 'comment':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $p = post_by_id(int_get('id'));
                if (!can((int)$p['read_level'])) deny();
                $r = comment_do($p, $_POST + ['body' => input_raw('body')]);
                $back = (string)($_POST['back'] ?? '');
                $data = ['id' => $r['id'], 'comments' => api_plain(comments_ctx($p, ['comment_level' => $p['comment_level']], $back))];
                if (!$r['ok']) { $out(false, $r['msg'], $data); return; }
                $out(true, $r['msg'], $data);
                return;
            case 'delete':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $p = post_by_id(int_get('id'));
                if (!can_edit_post($p)) deny();
                post_delete($p);
                $out(true, '글을 삭제했습니다.', ['board' => url('board', ['b' => $p['board_slug']])]);
                return;
            case 'admin':
                // 관리 화면 (React): GET = 틀(t=shell) 또는 탭 데이터, POST = 그 탭의 저장 (기존 admin_post_<탭>)
                api_admin(is_post());
                $t = input_get('t', 'shell');
                if ($t === 'shell') { $out(true, '', admin_shell()); return; }
                if (!isset(ADMIN_TABS[$t])) throw new HttpError('없는 메뉴입니다.', 404);
                if (is_post()) {
                    $msg = ('admin_post_' . $t)();   // FormError → 아래에서 ok:false
                    design_get(true);   // 저장한 디자인을 새로 읽어 화면 데이터에 (기억해 둔 옛 값이 나가지 않게)
                    $out(true, $msg, ['msg' => $msg, 'ctx' => admin_tab_data($t), 'extra' => $GLOBALS['admin_json'] ?? null]);
                    return;
                }
                $out(true, '', admin_tab_data($t));
                return;
            /* ---------- 메인 화면 바로 편집 (관리자) ---------- */
            case 'room_data':
                // 원룸 편집에 필요한 자료: 전체 팩 가구·재질·연결할 곳·방 설정 선택지 (처음 한 번)
                api_admin(false);
                $opts = [];
                foreach (ROOM_OPTS as $k => [$label, $opt]) $opts[$k] = ['label' => $label, 'opt' => $opt];
                $out(true, '', ['packs' => room_packs(), 'links' => room_links(), 'assets' => room_assets(), 'opts' => $opts]);
                return;
            case 'sticker_data':
                // 스티커 편집: 붙인 스티커(원룸 · 그리드) + 올려 둔 그림 + 효과 · 움직임 선택지
                api_admin(false);
                $out(true, '', ['stickers' => stickers_all(), 'files' => sticker_files(), 'fx' => STICKER_FX, 'mo' => STICKER_MO, 'dir' => STICKER_DIR]);
                return;
            case 'sticker_upload':
                api_admin(true);
                $r = sticker_upload();
                $out(true, $r['warn'] ?: count($r['files']) . '장을 올렸습니다.', ['files' => sticker_files(), 'added' => $r['files']]);
                return;
            case 'sticker_save':
                api_admin(true);
                $all = stickers_save(input('kind'), json_decode((string)($_POST['list'] ?? ''), true));
                $out(true, '', ['stickers' => $all]);
                return;
            case 'sticker_del':
                api_admin(true);
                sticker_file_del(input('f'));
                $out(true, '그림을 지웠습니다.', ['files' => sticker_files(), 'stickers' => stickers_all()]);
                return;
            case 'char_upload':
                // 방 캐릭터 그림 한 장 (편집기의 칸마다)
                api_admin(true);
                $name = admin_upload_file($_FILES['file'] ?? null, 'char', 1024, 1024, [IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp']);
                $out(true, '', ['file' => $name, 'src' => 'assets/uploads/char/' . $name]);
                return;
            case 'room_save':
                api_admin(true);
                $room = room_normalize(json_decode((string)($_POST['room_json'] ?? ''), true));
                setting_set('home_room', json_encode($room, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                $links = [];
                foreach ($room['items'] as $i => $it) if ($it['link'] !== '') $links[] = ['i' => $i, 'href' => $it['link'], 'label' => $it['label'] !== '' ? $it['label'] : $it['m']];
                $out(true, '방을 저장했습니다.', ['links' => $links]);
                return;
            case 'grid_data':
                // 그리드 편집 자료: 지금 그리드 · 블록 종류 · 게시판 · 테마 · 그림 올릴 곳
                api_admin(false);
                $blocks = [];
                foreach (grid_block_types() as $k => [$label, $icon]) $blocks[$k] = ['label' => $label, 'icon' => $icon] + (isset(grid_pack_blocks()[$k]) ? ['fields' => grid_pack_blocks()[$k]['fields'], 'size' => grid_pack_blocks()[$k]['size']] : []);
                $out(true, '', [
                    'grid' => grid_get(), 'blocks' => $blocks, 'themes' => array_map(fn($t) => $t[0], grid_themes()), 'hovers' => GRID_HOVERS, 'max' => GRID_BLOCK_MAX,
                    'boards' => array_map(fn($r) => ['value' => $r['slug'], 'label' => $r['name'], 'type' => board_type($r)], qall('SELECT * FROM {boards} ORDER BY sort, id')),
                    'upload' => url('admin', ['a' => 'main']),
                ]);
                return;
            case 'grid_render':
            case 'grid_save':
                // 편집 중인 그리드를 스킨 템플릿으로 다시 그림 (저장은 grid_save 만)
                api_admin(true);
                $grid = grid_normalize(json_decode((string)($_POST['grid_json'] ?? ''), true));
                if ($a === 'grid_save') setting_set('home_grid', json_encode($grid, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                $out(true, $a === 'grid_save' ? '메인 화면을 저장했습니다.' : '', ['grid' => $grid, 'html' => grid_bento_html($grid)]);
                return;
            case 'block_save':
                // 편집을 켜지 않고 바로: 할 일 끝냄·추가, 일정 추가 (블록 하나의 옵션만)
                api_admin(true);
                $grid = grid_get();
                $bi = post_int('bi', 0, GRID_BLOCK_MAX, -1);
                if (!isset($grid['blocks'][$bi])) throw new FormError('블록을 찾을 수 없습니다. 새로고침한 뒤 다시 시도해 주십시오.');
                $opt = json_decode((string)($_POST['opt'] ?? ''), true);
                if (!is_array($opt)) throw new FormError('내용이 올바르지 않습니다.');
                $grid['blocks'][$bi]['opt'] = $opt;
                $grid = grid_normalize($grid);
                setting_set('home_grid', json_encode($grid, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                $out(true, '블록을 저장했습니다.', ['grid' => $grid, 'html' => grid_bento_html($grid)]);
                return;
            case 'msg':
                // 메신저: GET = boot · rooms · list · users, POST(+CSRF) = send · read · dm · group · leave
                $do = (string)input_get('do', 'boot');
                if (in_array($do, ['send', 'read', 'dm', 'group', 'leave'], true)) {
                    if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                    csrf_check();
                }
                $room = int_get('room', 0);
                // 과부하 막기: 회원마다 1분에 묻기 120번 · 읽음 60번 · 찾기 40번 (실시간 신호 · 주기 확인에는 넉넉한 수)
                if ($u = current_user()) {
                    $lim = ['read' => [60, 'msgr'], 'users' => [40, 'msgq'], 'boot' => [120, 'msgg'], 'rooms' => [120, 'msgg'], 'list' => [120, 'msgg']][$do] ?? null;
                    if ($lim && !rate_allow($lim[1] . ':' . $u['id'], $lim[0], 60)) throw new FormError('요청이 너무 잦습니다. 잠시 뒤에 다시 시도해 주십시오.');
                }
                switch ($do) {
                    case 'boot': $out(true, '', msg_boot()); return;
                    case 'rooms': $out(true, '', ['rooms' => msg_rooms_list()]); return;
                    case 'list': $out(true, '', msg_messages($room, int_get('before', 0), int_get('after', 0))); return;
                    case 'users': $out(true, '', ['users' => msg_users((string)input_get('q', ''))]); return;
                    case 'send': $out(true, '', msg_send($room, (string)input('body'))); return;
                    case 'read': msg_read($room, (int)input('id')); $out(true); return;
                    case 'dm': $out(true, '', msg_open_dm((int)input('user'))); return;
                    case 'group': $out(true, '', msg_group((string)input('name'), array_map('intval', explode(',', (string)input('users'))))); return;
                    case 'leave': msg_leave($room); $out(true, '대화방에서 나왔습니다.'); return;
                }
                break;
            case 'logout':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                auth_logout();
                $out(true, '로그아웃했습니다.', app_boot());
                return;
        }
        throw new HttpError('없는 요청입니다.', 404);
    } catch (HttpError $e) {
        $out(false, $e->getMessage(), ['code' => (int)$e->getCode()]);   // 앱 창의 오류 화면 (404 · 403 …)
    } catch (FormError $e) {
        $out(false, $e->getMessage());
    }
}

/* ---------- 앱 설치 (PWA) ---------- */

/** 앱 아이콘 주소: 관리자가 올린 PNG, 없으면 자동 아이콘(SVG) */
function app_icon_url(): string
{
    $f = (string)setting('app_icon', '');
    return $f !== '' && is_file(ROOT . '/assets/uploads/app/' . $f) ? asset_url('assets/uploads/app/' . $f) : url('appicon');
}

/** #RRGGBBAA → #RRGGBB */
function app_hex6(string $c): string
{
    return substr($c, 0, 7);
}

/** ./?r=manifest — 홈 화면에 설치하는 앱 정보 */
function page_manifest(): void
{
    $d = design_get();
    $title = (string)setting('site_title', '내 홈페이지');
    $short = (string)setting('app_short', '') ?: mb_substr($title, 0, 12);
    $icons = [['src' => url('appicon'), 'sizes' => 'any', 'type' => 'image/svg+xml', 'purpose' => 'any']];
    $f = (string)setting('app_icon', '');
    if ($f !== '' && ($sz = @getimagesize(ROOT . '/assets/uploads/app/' . $f))) {
        array_unshift($icons, ['src' => asset_url('assets/uploads/app/' . $f), 'sizes' => $sz[0] . 'x' . $sz[1], 'type' => 'image/png', 'purpose' => 'any']);
    }
    header('Content-Type: application/manifest+json; charset=utf-8');
    header('Cache-Control: no-cache');
    echo json_encode([
        'name' => $title, 'short_name' => $short, 'lang' => 'ko',
        'start_url' => './', 'scope' => './', 'display' => 'standalone', 'orientation' => 'any',
        'background_color' => app_hex6($d['colors']['base-sub']), 'theme_color' => app_hex6($d['colors']['base']),
        'icons' => $icons,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/** ./?r=appicon — 자동 앱 아이콘: 포인트 색 바탕 + 사이트 이름 첫 글자 */
function page_appicon(): void
{
    $d = design_get();
    $t = (string)setting('site_title', 'OR');
    $ch = mb_strtoupper(mb_substr(trim($t) ?: 'O', 0, 1));
    header('Content-Type: image/svg+xml; charset=utf-8');
    header('Cache-Control: public, max-age=86400');
    echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="' . h(app_hex6($d['colors']['point'])) . '"/>'
        . '<text x="256" y="256" dy=".35em" text-anchor="middle" font-family="Pretendard,system-ui,sans-serif" font-weight="800" font-size="280" fill="' . h(app_hex6($d['colors']['base'])) . '">' . h($ch) . '</text></svg>';
}

/** <head> 에 넣는 앱 설치 태그 */
function app_head_tags(): string
{
    $d = design_get();
    return '<link rel="manifest" href="' . h(url('manifest')) . '">' . "\n"
        . '<meta name="theme-color" content="' . h(app_hex6($d['colors']['base'])) . '">' . "\n"
        . '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">' . "\n"
        . '<meta name="apple-mobile-web-app-title" content="' . h((string)setting('app_short', '') ?: (string)setting('site_title', '')) . '">' . "\n"
        . '<link rel="apple-touch-icon" href="' . h(app_icon_url()) . '">' . "\n";
}

/* ---------- 외부 서버 (라이브 기능, 선택 연결) ----------
   관리자 > 사이트 설정에서 주소 + API 키. 키는 서버에만 두고 방문자에게는 주소만 알림(app_boot live).
   실제 실시간 기능(채팅·접속자)은 이 연결 위에 나중에 붙임 */

/** 주소 검사: https (로컬 시험은 http://localhost · 127.0.0.1). 끝의 / 는 뺌. 틀리면 null */
function live_url_clean(string $u): ?string
{
    $u = rtrim(trim($u), '/');
    if (strlen($u) > 300 || !preg_match('#^(https://[a-z0-9.\-]+(:\d+)?|http://(localhost|127\.0\.0\.1)(:\d+)?)(/[\w\-./~%]*)?$#i', $u)) return null;
    return $u;
}

/** 관리 화면에 보여 줄 가린 키 (앞 4 · 뒤 4) */
function live_key_mask(): string
{
    $k = (string)setting('live_key', '');
    return $k === '' ? '' : (strlen($k) <= 10 ? str_repeat('•', strlen($k)) : substr($k, 0, 4) . '••••' . substr($k, -4));
}

/** Supabase 프로젝트 주소인지 (https://<id>.supabase.co) */
function live_is_supabase(string $url): bool
{
    return (bool)preg_match('#^https://[a-z0-9-]+\.supabase\.(co|in)$#i', $url);
}

/** Supabase 연결 확인: 관리 키로 메신저 표를 읽어 봄 → 결과 문구 (실패하면 FormError) */
function live_ping_supabase(string $url, string $key): string
{
    if ($key === '') throw new FormError('관리 키(service_role · secret)를 넣어 주십시오.');
    if (!function_exists('curl_init')) throw new FormError('이 서버에는 cURL 이 없어 외부 서버에 연결할 수 없습니다.');
    $h = ['apikey: ' . $key, 'Accept: application/json'];
    if (strncmp($key, 'eyJ', 3) === 0) $h[] = 'Authorization: Bearer ' . $key;
    $t = microtime(true);
    $c = curl_init($url . '/rest/v1/or_rooms?select=id&limit=1');
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_HTTPHEADER => $h, CURLOPT_FOLLOWLOCATION => false]);
    $r = (string)curl_exec($c);
    $code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $err = curl_error($c);
    curl_close($c);
    $ms = (int)round((microtime(true) - $t) * 1000);
    if ($code === 200) return "Supabase 에 연결됐고 메신저 표도 있습니다. ({$ms}ms)";
    if ($code === 404 || ($code === 400 && str_contains($r, 'or_rooms'))) return "Supabase 에 연결됐습니다. 메신저를 쓰려면 아래 준비 SQL 을 Supabase 에서 한 번 실행해 주십시오. ({$ms}ms)";
    if ($code === 401 || $code === 403) throw new FormError("Supabase 에는 닿았지만 관리 키가 맞지 않습니다. (HTTP $code)");
    if ($code > 0) throw new FormError("Supabase 가 HTTP $code 로 답했습니다.");
    throw new FormError('Supabase 에 닿지 못했습니다.' . ($err !== '' ? " ($err)" : ''));
}

/** 연결 확인: GET <주소>/health, Authorization: Bearer <키> → 결과 문구 (실패하면 FormError) */
function live_ping(string $url, string $key): string
{
    $t = microtime(true);
    $headers = ['Accept: application/json', 'User-Agent: OR-edition/' . ENGINE_VERSION];
    if ($key !== '') $headers[] = 'Authorization: Bearer ' . $key;
    $code = 0; $err = '';
    if (function_exists('curl_init')) {
        $c = curl_init($url . '/health');
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false]);
        curl_exec($c);
        $code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        $err = curl_error($c);
        curl_close($c);
    } else {
        $ctx = stream_context_create(['http' => ['method' => 'GET', 'header' => implode("\r\n", $headers), 'timeout' => 6, 'ignore_errors' => true, 'follow_location' => 0]]);
        $r = @file_get_contents($url . '/health', false, $ctx);
        if ($r === false) $err = '응답 없음';
        foreach ($http_response_header ?? [] as $hl) if (preg_match('~^HTTP/\S+\s+(\d{3})~', $hl, $m)) $code = (int)$m[1];
    }
    $ms = (int)round((microtime(true) - $t) * 1000);
    if ($code >= 200 && $code < 300) return "연결됐습니다. (HTTP $code · {$ms}ms)";
    if ($code === 401 || $code === 403) throw new FormError("서버에는 닿았지만 키가 맞지 않습니다. (HTTP $code)");
    if ($code > 0) throw new FormError("서버가 HTTP $code 로 답했습니다. 주소/health 를 확인해 주십시오.");
    throw new FormError('서버에 닿지 못했습니다.' . ($err !== '' ? " ($err)" : ''));
}
