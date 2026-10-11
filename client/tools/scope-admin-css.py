"""assets/admin.css → client/src/admin/legacy.css
예전 관리 페이지의 CSS 를 홈 앱 관리 화면(.adm-app) 안에서만 쓰도록 모든 선택자 앞에 .adm-app 을 붙임.
옛 관리 페이지 틀(body · html · :root · .adm-*)의 규칙은 뺌 (앱 관리 화면은 admin.css 가 따로 그림).
@media / @supports 안도 같은 규칙, @keyframes 는 그대로.  사용: python client/tools/scope-admin-css.py
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'assets', 'admin.css')
DST = os.path.join(ROOT, 'client', 'src', 'admin', 'legacy.css')
DROP = re.compile(r'^(body|html|:root)\b|\.adm(-|\b)')


def strip_comments(s):
    return re.sub(r'/\*.*?\*/', '', s, flags=re.S)


def split_top(s):
    """최상위 규칙 목록 [(머리, 몸통)] — 몸통 안의 중괄호 짝을 맞춤"""
    out, i, n = [], 0, len(s)
    while i < n:
        j = s.find('{', i)
        if j < 0:
            break
        head = s[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            if s[k] == '{':
                depth += 1
            elif s[k] == '}':
                depth -= 1
            k += 1
        out.append((head, s[j + 1:k - 1]))
        i = k
    return out


def split_selectors(head):
    parts, depth, cur = [], 0, ''
    for ch in head:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur.strip())
            cur = ''
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    return parts


def scope(rules):
    out = []
    for head, body in rules:
        if head.startswith('@keyframes') or head.startswith('@font-face'):
            out.append(f'{head}{{{body}}}')
            continue
        if head.startswith('@media') or head.startswith('@supports'):
            inner = scope(split_top(body))
            if inner:
                out.append(f'{head}{{\n' + '\n'.join(inner) + '\n}')
            continue
        if head.startswith('@'):
            continue
        sels = [s for s in split_selectors(head) if not DROP.search(s)]
        if not sels:
            continue
        out.append(','.join('.adm-app ' + s for s in sels) + '{' + body.strip() + '}')
    return out


css = strip_comments(open(SRC, encoding='utf-8').read())
rules = scope(split_top(css))
head = '/* 자동 생성 — client/tools/scope-admin-css.py 가 assets/admin.css 에서 만듦. 직접 고치지 말 것 */\n'
open(DST, 'w', encoding='utf-8', newline='\n').write(head + '\n'.join(rules) + '\n')
print(len(rules), 'rules →', DST)
