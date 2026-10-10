<?php
defined('APP') || exit;

/**
 * 템플릿 엔진 — 스킨/편집기용. PHP 실행 불가, 출력은 자동 이스케이프.
 *
 *   {{site.title}}                 값 (자동 이스케이프)
 *   {{menu}}                       컴포넌트 (엔진이 만든 HTML은 그대로 출력)
 *   {{#each menus}} … {{/each}}    반복. 안에서 {{label}} {{url}} {{@index}} {{@number}} {{@first}} {{@last}} {{this}}
 *   {{#each posts}} … {{else}} 비었을 때 {{/each}}
 *   {{#if user}} … {{else}} … {{/if}}   {{#if !user}} 부정
 *   {{> header}}                   다른 템플릿 끼워넣기
 *   {{! 주석 }}
 */

final class Html
{
    // readonly 는 PHP 8.1 문법이라 private + 읽기 전용 접근자로 대체
    public function __construct(private string $html) {}
    public function html(): string { return $this->html; }
    public function __toString(): string { return $this->html; }
}

final class TplError extends RuntimeException {}

final class Tpl
{
    private const MAX_DEPTH = 8;
    private const MAX_LOOP = 2000;
    private int $depth = 0;
    private array $memo = [];

    /** @param string[] $dirs 앞에서부터 찾음 (스킨 → 기본 스킨) */
    public function __construct(private array $dirs) {}

    public function render(string $name, array $ctx): string
    {
        return $this->renderFile($name, [$ctx]);
    }

    /** 편집기 미리보기용: 저장 전 문자열을 바로 렌더 */
    public function renderString(string $src, array $ctx): string
    {
        return $this->exec(self::parse($src), [$ctx]);
    }

    private function renderFile(string $name, array $scopes): string
    {
        // 하위 폴더는 두 단계까지 (예: boards/gallery/list). '..' 같은 이름은 정규식에서 걸러짐
        if (!preg_match('~^[a-z0-9_-]{1,40}(/[a-z0-9_-]{1,40}){0,2}$~', $name)) throw new TplError("잘못된 템플릿 이름: $name");
        if (!isset($this->memo[$name])) {
            $src = null;
            foreach ($this->dirs as $d) {
                if (is_file("$d/$name.html")) { $src = file_get_contents("$d/$name.html"); break; }
            }
            if ($src === null) throw new TplError("템플릿 파일 없음: $name.html");
            try {
                $this->memo[$name] = self::parse($src);
            } catch (TplError $e) {
                throw new TplError("$name.html: " . $e->getMessage());
            }
        }
        if (++$this->depth > self::MAX_DEPTH) throw new TplError('{{> }} 중첩이 너무 깊습니다 (순환 포함 여부 확인)');
        try {
            return $this->exec($this->memo[$name], $scopes);
        } finally {
            $this->depth--;
        }
    }

    // ---------- 파서 ----------

    public static function parse(string $src): array
    {
        $tokens = preg_split('/(\{\{.*?\}\})/s', $src, -1, PREG_SPLIT_DELIM_CAPTURE);
        $i = 0;
        [$nodes] = self::parseBlock($tokens, $i, null);
        return $nodes;
    }

    /** @return array{0: array, 1: array} [본문, else 부분] */
    private static function parseBlock(array $t, int &$i, ?string $closing): array
    {
        $main = [];
        $else = [];
        $inElse = false;
        $n = count($t);
        while ($i < $n) {
            $isTag = ($i % 2) === 1; // preg_split: 짝수=텍스트, 홀수=태그
            $tok = $t[$i++];
            if (!$isTag) {
                if ($tok !== '') { if ($inElse) $else[] = ['t', $tok]; else $main[] = ['t', $tok]; }
                continue;
            }
            $in = trim(substr($tok, 2, -2));
            $node = null;

            if ($in !== '' && $in[0] === '!') continue;
            if ($in === 'else') {
                if ($closing === null || $inElse) throw new TplError('{{else}} 위치가 잘못되었습니다');
                $inElse = true;
                continue;
            }
            if (preg_match('#^/(each|if)$#', $in, $m)) {
                if ($m[1] !== $closing) throw new TplError("{{/{$m[1]}}} 의 짝이 맞지 않습니다");
                return [$main, $else];
            }
            if (preg_match('/^#each\s+([\w.@]+)$/', $in, $m)) {
                [$body, $empty] = self::parseBlock($t, $i, 'each');
                $node = ['each', $m[1], $body, $empty];
            } elseif (preg_match('/^#if\s+(!?)\s*([\w.@]+)$/', $in, $m)) {
                [$body, $alt] = self::parseBlock($t, $i, 'if');
                $node = ['if', $m[1] === '!', $m[2], $body, $alt];
            } elseif (preg_match('/^>\s*([a-z0-9_-]+)$/', $in, $m)) {
                $node = ['inc', $m[1]];
            } elseif (preg_match('/^[\w@][\w.@]*$/', $in)) {
                $node = ['v', $in];
            } else {
                throw new TplError('알 수 없는 태그: {{' . $in . '}}');
            }
            if ($inElse) $else[] = $node; else $main[] = $node;
        }
        if ($closing !== null) throw new TplError("{{#$closing}} 가 닫히지 않았습니다");
        return [$main, $else];
    }

    // ---------- 실행 ----------

    private function exec(array $nodes, array $scopes): string
    {
        $out = '';
        foreach ($nodes as $n) {
            switch ($n[0]) {
                case 't':
                    $out .= $n[1];
                    break;
                case 'v':
                    $out .= self::out(self::lookup($n[1], $scopes));
                    break;
                case 'if':
                    $ok = self::truthy(self::lookup($n[2], $scopes));
                    if ($n[1]) $ok = !$ok;
                    $out .= $this->exec($ok ? $n[3] : $n[4], $scopes);
                    break;
                case 'each':
                    $list = self::lookup($n[1], $scopes);
                    if (!is_array($list) || !$list) { $out .= $this->exec($n[3], $scopes); break; }
                    $c = min(count($list), self::MAX_LOOP);
                    $k = 0;
                    foreach ($list as $item) {
                        if ($k >= $c) break;
                        $local = ['@index' => $k, '@number' => $k + 1, '@first' => $k === 0, '@last' => $k === $c - 1, 'this' => $item];
                        if (is_array($item)) $local += $item;
                        $inner = $scopes;
                        $inner[] = $local;
                        $out .= $this->exec($n[2], $inner);
                        $k++;
                    }
                    break;
                case 'inc':
                    $out .= $this->renderFile($n[1], $scopes);
                    break;
            }
        }
        return $out;
    }

    private static function lookup(string $path, array $scopes)
    {
        $seg = explode('.', $path);
        $first = array_shift($seg);
        $val = null;
        $found = false;
        for ($i = count($scopes) - 1; $i >= 0; $i--) {
            if (is_array($scopes[$i]) && array_key_exists($first, $scopes[$i])) {
                $val = $scopes[$i][$first];
                $found = true;
                break;
            }
        }
        if (!$found) return null;
        foreach ($seg as $s) {
            if (is_array($val) && array_key_exists($s, $val)) $val = $val[$s];
            else return null;
        }
        return $val;
    }

    private static function out($v): string
    {
        if ($v instanceof Html) return $v->html();
        if ($v === null || is_bool($v) || is_array($v) || is_object($v)) return '';
        return h($v);
    }

    private static function truthy($v): bool
    {
        if ($v instanceof Html) return $v->html() !== '';
        if (is_array($v)) return count($v) > 0;
        return !($v === null || $v === false || $v === '' || $v === 0 || $v === '0');
    }
}
