"""Phosphor 아이콘 글꼴 나누기 — 자주 쓰는 아이콘만 담은 작은 파일(Phosphor-core.woff2) + 나머지는 원래 파일

  python tools/phosphor_subset.py

엔진 · 스킨 · 팩 · 홈 앱 코드에 이름이 나오는 아이콘을 모아 작은 글꼴로 만들고, style.css 의 @font-face 를 둘로 나눔:
  - 작은 글꼴: 모은 아이콘의 글자 범위만 (먼저 받음)
  - 원래 글꼴: 나머지 범위만 → 관리자가 메뉴 · 캐릭터에 고른 드문 아이콘이 화면에 실제로 나올 때만 받음
코드에 아이콘을 새로 쓰면 이 스크립트를 다시 돌리면 됨 (안 돌려도 원래 글꼴로 보이므로 깨지지는 않음).
필요: pip install fonttools brotli
"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'assets', 'vendor', 'phosphor', 'regular')
CSS = os.path.join(DIR, 'style.css')
SCAN = ['core', 'skins', 'assets', 'client/src', 'index.php', 'install.php']
SKIP = ('assets/vendor', 'assets/app', 'assets/uploads', 'assets/packs/tinyhouse', 'node_modules')
EXT = ('.php', '.html', '.js', '.ts', '.tsx', '.css', '.json')
START, END = '/* OR-SUBSET-START', '/* OR-SUBSET-END */'

css = open(CSS, encoding='utf-8').read()
names = {m.group(1): int(m.group(2), 16) for m in re.finditer(r'\.ph\.ph-([a-z0-9-]+):before\s*\{\s*content:\s*"\\([0-9a-f]+)"', css)}
if not names: sys.exit('style.css 에서 아이콘 이름을 읽지 못했습니다.')

used = set()
tok = re.compile(r'(?:ph-|[\'"`])([a-z0-9]+(?:-[a-z0-9]+)*)')
for top in SCAN:
    base = os.path.join(ROOT, top)
    files = [base] if os.path.isfile(base) else [os.path.join(dp, f) for dp, dn, fs in os.walk(base) for f in fs]
    for p in files:
        rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        if not rel.endswith(EXT) or rel.startswith(SKIP) or '/node_modules/' in rel:
            continue
        try:
            t = open(p, encoding='utf-8', errors='ignore').read()
        except OSError:
            continue
        for m in tok.finditer(t):
            if m.group(1) in names:
                used.add(m.group(1))

cps = sorted({names[n] for n in used})
# 띄어쓰기(U+0020)도 작은 글꼴에 넣음: 브라우저는 띄어쓰기를 가진 첫 글꼴로 줄 높이 · 기준선을 정하므로,
#   빠지면 시스템 기본 글꼴의 수치로 줄이 잡혀 아이콘이 위아래로 어긋남 (PC 마다 다르게)
SPACE = [0x20]
tmp = os.path.join(DIR, 'Phosphor-core.tmp.woff2')
subprocess.run([sys.executable, '-m', 'fontTools.subset', os.path.join(DIR, 'Phosphor.woff2'), '--unicodes=' + ','.join('U+%X' % c for c in SPACE + cps),
                '--flavor=woff2', '--layout-features=', '--no-hinting', '--output-file=' + tmp], check=True)
# 파일 이름에 내용 해시: 글꼴은 브라우저가 1년 동안 저장해 두므로, 바뀌면 새 이름이어야 예전 파일(빠진 아이콘)을 쓰지 않음
import hashlib, glob
hsh = hashlib.sha1(open(tmp, 'rb').read()).hexdigest()[:8]
core = 'Phosphor-core.' + hsh + '.woff2'
out = os.path.join(DIR, core)
for old in glob.glob(os.path.join(DIR, 'Phosphor-core*.woff2')):
    if os.path.abspath(old) not in (os.path.abspath(out), os.path.abspath(tmp)): os.remove(old)
os.replace(tmp, out)


def ranges(nums):
    r, s, p = [], None, None
    for n in nums:
        if s is None: s = p = n
        elif n == p + 1: p = n
        else: r.append((s, p)); s = p = n
    if s is not None: r.append((s, p))
    return ','.join('U+%X' % a if a == b else 'U+%X-%X' % (a, b) for a, b in r)


allc = sorted(set(names.values()))
rest = [c for c in allc if c not in set(cps)]
face = (START + ' — tools/phosphor_subset.py 가 만듦: 자주 쓰는 아이콘은 작은 파일, 나머지는 쓸 때만 원래 파일 */\n'
        '@font-face {\n  font-family: "Phosphor";\n  src: url("./Phosphor.woff2") format("woff2");\n  font-weight: normal;\n  font-style: normal;\n  font-display: block;\n'
        '  unicode-range: ' + ranges(rest) + ';\n}\n'
        '@font-face {\n  font-family: "Phosphor";\n  src: url("./' + core + '") format("woff2");\n  font-weight: normal;\n  font-style: normal;\n  font-display: block;\n'
        '  unicode-range: ' + ranges(SPACE + cps) + ';\n}\n' + END)
if START in css:
    css = css[:css.index(START)] + face + css[css.index(END) + len(END):]
else:
    m = re.search(r'@font-face\s*\{[^}]*\}', css)
    css = css[:m.start()] + face + css[m.end():]
open(CSS, 'w', encoding='utf-8', newline='').write(css)
print(f'아이콘 {len(names)}개 중 {len(cps)}개를 작은 글꼴로: {os.path.getsize(out) // 1024}KB (원래 {os.path.getsize(os.path.join(DIR, "Phosphor.woff2")) // 1024}KB)')
