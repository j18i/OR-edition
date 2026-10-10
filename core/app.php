<?php
defined('APP') || exit;

/**
 * 홈 앱 (React, client/ 에서 빌드 → assets/app/). 서버에는 빌드 결과만 올라감.
 * - app_shell(): 홈 화면에 앱 자리(#or-app)와 처음 데이터, 빌드한 JS·CSS 를 넣음. 빌드가 없으면 예전 창 스크립트(sheet.js)로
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
function app_boot(): array
{
    $u = current_user();
    $lv = user_level();
    return [
        'api' => url('api'),
        'csrf' => $u ? csrf_token() : '',
        'user' => $u ? ['nickname' => $u['nickname'], 'level' => $lv, 'levelName' => level_name($lv), 'avatar' => avatar_url($u['avatar'] ?? null) ?: null, 'admin' => $lv >= LV_ADMIN] : null,
        'site' => ['title' => (string)setting('site_title', '내 홈페이지')],
        'home' => design_get()['theme']['main']['type'] === 'grid' ? 'grid' : 'oneroom',
        'appw' => (int)design_get()['base']['appw'],
    ];
}

/** 홈 화면 끝에 붙는 앱 자리 + 스크립트 */
function app_shell(): string
{
    $b = app_build();
    if (!$b) return '<script src="' . h(asset_url('assets/sheet.js')) . '" defer></script>';
    $h = '';
    foreach ($b['css'] as $c) $h .= '<link rel="stylesheet" href="' . h($c) . '">';
    return $h . '<div id="or-app" data-boot="' . h(json_encode(app_boot(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '"></div>'
        . '<script type="module" src="' . h($b['js']) . '"></script>';
}

/** JSON API */
function page_api(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    $out = function (bool $ok, string $msg = '', $data = null): void {
        echo json_encode(['ok' => $ok, 'msg' => $msg, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    };
    $a = input_get('a', 'boot');
    try {
        switch ($a) {
            case 'boot':
                $out(true, '', app_boot());
                return;
            case 'login':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                $err = auth_login(input('username'), (string)($_POST['password'] ?? ''));
                if ($err) { http_response_code(400); $out(false, $err); return; }
                $out(true, '로그인했습니다.', app_boot());
                return;
            case 'logout':
                if (!is_post()) throw new HttpError('잘못된 요청입니다.', 405);
                csrf_check();
                auth_logout();
                $out(true, '로그아웃했습니다.', app_boot());
                return;
        }
        throw new HttpError('없는 요청입니다.', 404);
    } catch (HttpError $e) {
        http_response_code($e->getCode() ?: 400);
        $out(false, $e->getMessage());
    } catch (FormError $e) {
        http_response_code(400);
        $out(false, $e->getMessage());
    }
}
