<?php
defined('APP') || exit;

/**
 * 오류 화면 (404 · 403 · 500 …)
 * 호스팅(닷홈 등)은 4xx · 5xx 응답을 (fetch 의 JSON 까지) 자기 안내 페이지로 바꿔치기함 → 늘 200 으로 보내고
 * 진짜 코드는 X-OR-Status 머리글에. 검색 로봇은 담지 않게(noindex)
 */
const ERR_TITLES = [
    400 => ['잘못된 요청입니다', 'BAD REQUEST'],
    403 => ['볼 수 없는 페이지입니다', 'FORBIDDEN'],
    404 => ['페이지를 찾을 수 없습니다', 'NOT FOUND'],
    429 => ['잠시 뒤에 다시 시도해 주십시오', 'TOO MANY REQUESTS'],
    500 => ['서버에 문제가 생겼습니다', 'SERVER ERROR'],
];

function err_is_fetch(): bool
{
    return ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== '';
}

/** 오류 응답 머리글 */
function err_status(int $code): void
{
    if (headers_sent()) return;
    http_response_code(200);
    header('X-OR-Status: ' . $code);
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store');
}

/** 스킨 error.html 에 넘길 값 */
function err_ctx(int $code, string $message): array
{
    [$title, $label] = ERR_TITLES[$code] ?? ERR_TITLES[$code >= 500 ? 500 : 400];
    $msg = trim($message);
    if (rtrim($msg, '. ') === $title) $msg = '';   // 제목과 같은 말은 한 번만
    // 404 에 보이는 주소: .htaccess 로 옮겨 왔으면 원래 주소(p), 아니면 지금 주소
    $p = isset($_GET['p']) && is_string($_GET['p']) ? $_GET['p'] : (string)($_SERVER['REQUEST_URI'] ?? '/');
    return ['code' => $code, 'title' => $title, 'label' => $label, 'message' => $msg,
            'is_404' => $code === 404, 'is_500' => $code >= 500, 'path' => mb_substr($p, 0, 120)];
}

/** 스킨을 쓸 수 없을 때(500 · 치명 오류)의 단독 화면: 스킨 · DB 없이 그림 (ui.css 의 기본 토큰) */
function err_static(int $code = 500): void
{
    if (!headers_sent()) {
        err_status($code);
        header('Content-Type: text/html; charset=utf-8');
    }
    [$title, $label] = ERR_TITLES[$code] ?? ERR_TITLES[500];
    $css = 'assets/ui.css';   // 아이콘(Phosphor)도 함께
    $base = function_exists('url') ? (string)url('home') : './';
    echo '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>' . $code . ' · ' . htmlspecialchars($title, ENT_QUOTES) . '</title>'
        . '<link rel="stylesheet" href="assets/vendor/phosphor/regular/style.css"><link rel="stylesheet" href="' . $css . '"></head><body class="err-solo">'
        . '<main class="err"><div class="err-box"><span class="lbl err-lbl">ERR · ' . $code . ' / ' . $label . '</span>'
        . '<b class="err-code" aria-hidden="true">' . $code . '</b><h1 class="err-t">' . htmlspecialchars($title, ENT_QUOTES) . '</h1>'
        . '<p class="sub">' . ($code === 404 ? '주소가 바뀌었거나 없는 페이지입니다.' : ($code === 403 ? '볼 수 있는 권한이 없습니다.' : '잠시 뒤에 다시 열어 주십시오. 계속되면 관리자에게 알려 주십시오.')) . '</p><div class="ticks"></div>'
        . '<p class="err-acts"><a class="btn" href="' . htmlspecialchars($base, ENT_QUOTES) . '"><i class="ph ph-house"></i>홈으로</a></p>'
        . '<div class="barcode" aria-hidden="true"></div></div></main></body></html>';
}
