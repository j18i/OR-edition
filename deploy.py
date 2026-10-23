"""FTP 배포 — 바뀐 파일만 업로드.

  python deploy.py            바뀐 파일 업로드
  python deploy.py --dry-run  올라갈 목록만 표시
  python deploy.py --all      기록 무시하고 전부 다시 업로드
  python deploy.py --prune    로컬에서 지운 파일을 서버에서도 삭제

접속 정보는 .deploy.env, 업로드 기록은 .deploy-manifest.json (둘 다 git 제외).
data/ 는 서버 설정·DB 보호를 위해 절대 올리지 않음 (.htaccess, index.php 만 예외).
"""
import argparse
import ftplib
import hashlib
import io
import json
import os
import subprocess
import sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(ROOT, '.deploy.env')
MANIFEST_FILE = os.path.join(ROOT, '.deploy-manifest.json')

SKIP_DIRS = {'.git', '.claude', '__pycache__', 'node_modules', 'uploads', 'client', 'docs', 'tools'}  # docs = 팩 만들기 안내·견본 팩 (저장소에만)  # client = 홈 앱 원본 (빌드 결과 assets/app 만 올림)  # uploads = 서버에서 올린 파일
SKIP_FILES = {'.deploy.env', '.deploy-manifest.json', 'deploy.py', '.gitignore', '.gitattributes'}
SKIP_EXT = {'.md', '.zip'}
DATA_ALLOW = {'data/.htaccess', 'data/index.php'}

# 올릴 때 JS · CSS 최소화 (원본은 그대로, 서버에만 작게): 주석 · 공백 제거로 전송량을 줄임
#   대상: assets/ 아래 .js · .css (이미 줄여진 assets/app · assets/vendor · *.min.* 은 제외)
#   esbuild(client/node_modules) 가 없거나 실패하면 원본을 그대로 올림
MINIFY_VER = 'm1'
ESBUILD = os.path.join(ROOT, 'client', 'node_modules', '.bin', 'esbuild.cmd' if os.name == 'nt' else 'esbuild')


def should_minify(rel):
    return (rel.startswith('assets/') and rel.endswith(('.js', '.css')) and '.min.' not in rel
            and not rel.startswith(('assets/app/', 'assets/vendor/')))


def minify(path):
    if not os.path.isfile(ESBUILD):
        return None
    try:
        r = subprocess.run([ESBUILD, path, '--minify', '--charset=utf8', '--legal-comments=none', '--log-level=error'],
                           capture_output=True, timeout=60)
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0 or not r.stdout.strip():
        print('  ! 최소화 실패 — 원본으로:', os.path.relpath(path, ROOT), r.stderr.decode('utf-8', 'replace')[:200])
        return None
    return r.stdout


def load_env(target=None):
    # target 이 있으면 .deploy.<target>.env (다른 홈), 없으면 .deploy.env (testhome)
    path = ENV_FILE if not target else os.path.join(ROOT, f'.deploy.{target}.env')
    if target and not all(c.isalnum() or c in '-_' for c in target):
        sys.exit('대상 이름은 영문 · 숫자 · - · _ 만 됩니다.')
    if not os.path.isfile(path):
        sys.exit(os.path.basename(path) + ' 파일이 없습니다.')
    env = {}
    with open(path, encoding='utf-8-sig') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            # 값 뒤의 " # 주석" 제거 (비밀번호 안의 # 은 공백이 앞에 없으면 유지)
            for sep in (' #', '\t#'):
                if sep in v:
                    v = v.split(sep, 1)[0]
            env[k.strip()] = v.strip()
    for k in ('FTP_HOST', 'FTP_USER', 'FTP_PASS', 'FTP_ROOT'):
        if not env.get(k):
            sys.exit(f'.deploy.env 에 {k} 가 없습니다.')
    root = env['FTP_ROOT']
    if '://' in root:  # ftp://user@host/path 형식도 허용
        root = urlparse(root).path
    env['FTP_ROOT'] = '/' + root.strip('/')
    return env


def is_deployable(rel):
    parts = rel.split('/')
    if any(p in SKIP_DIRS for p in parts[:-1]):
        return False
    name = parts[-1]
    if name.startswith('.deploy') and name.endswith('.env'):
        return False
    if name in SKIP_FILES or os.path.splitext(name)[1].lower() in SKIP_EXT:
        return False
    if parts[0] == 'data':
        return rel in DATA_ALLOW
    return True


def local_files():
    out = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, ROOT).replace(os.sep, '/')
            if is_deployable(rel):
                with open(full, 'rb') as f:
                    h = hashlib.sha1(f.read()).hexdigest()
                out[rel] = (MINIFY_VER + ':' + h) if should_minify(rel) else h   # 최소화 방식이 바뀌면 다시 올림
    return out


def load_manifest(key):
    try:
        with open(MANIFEST_FILE, encoding='utf-8') as f:
            return json.load(f).get(key, {})
    except (OSError, ValueError):
        return {}


def save_manifest(key, files):
    try:
        with open(MANIFEST_FILE, encoding='utf-8') as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    data[key] = dict(sorted(files.items()))
    with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)


def connect(env):
    tls = env.get('FTP_TLS', '0') == '1'
    ftp = ftplib.FTP_TLS() if tls else ftplib.FTP()
    ftp.encoding = 'utf-8'
    ftp.connect(env['FTP_HOST'], int(env.get('FTP_PORT') or 21), timeout=30)
    ftp.login(env['FTP_USER'], env['FTP_PASS'])
    if tls:
        ftp.prot_p()
    ftp.set_pasv(True)
    return ftp


def ensure_dir(ftp, path, made):
    cur = ''
    for p in path.strip('/').split('/'):
        cur += '/' + p
        if cur in made:
            continue
        try:
            ftp.mkd(cur)
        except ftplib.error_perm:
            pass  # 이미 있음
        made.add(cur)


def upload(ftp, rel, remote_root, made):
    remote = f'{remote_root}/{rel}'
    ensure_dir(ftp, os.path.dirname(remote), made)
    tmp = remote + '.uploading'
    data = minify(os.path.join(ROOT, rel)) if should_minify(rel) else None
    if data is not None:
        ftp.storbinary(f'STOR {tmp}', io.BytesIO(data))
    else:
        with open(os.path.join(ROOT, rel), 'rb') as f:
            ftp.storbinary(f'STOR {tmp}', f)
    # 임시 이름으로 올린 뒤 교체 → 업로드 도중 반쪽짜리 PHP가 실행되지 않게
    try:
        ftp.rename(tmp, remote)
    except ftplib.error_perm:
        try:
            ftp.delete(remote)
        except ftplib.error_perm:
            pass
        ftp.rename(tmp, remote)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--prune', action='store_true')
    ap.add_argument('--target', default=None, help='다른 홈: .deploy.<이름>.env 로 접속')
    args = ap.parse_args()

    env = load_env(args.target)
    key = f"{env['FTP_HOST']}{env['FTP_ROOT']}"
    current = local_files()
    done = {} if args.all else load_manifest(key)
    changed = sorted(r for r, h in current.items() if done.get(r) != h)
    removed = sorted(r for r in done if r not in current)

    print(f'대상: {key}')
    print(f'업로드 {len(changed)}개' + (f', 서버 삭제 {len(removed)}개' if args.prune else ''))
    for r in changed:
        print('  +', r)
    if args.prune:
        for r in removed:
            print('  -', r)
    elif removed:
        print(f'  (로컬에서 지운 파일 {len(removed)}개는 서버에 남아 있음. --prune 으로 삭제)')

    if args.dry_run or (not changed and not (args.prune and removed)):
        return

    ftp = connect(env)
    made = set()
    try:
        for r in changed:
            upload(ftp, r, env['FTP_ROOT'], made)
            done[r] = current[r]
            save_manifest(key, done)  # 중간에 끊겨도 다음 실행 때 이어서
        if args.prune:
            for r in removed:
                try:
                    ftp.delete(f"{env['FTP_ROOT']}/{r}")
                except ftplib.error_perm:
                    pass
                done.pop(r, None)
                save_manifest(key, done)
    finally:
        try:
            ftp.quit()
        except Exception:
            ftp.close()
    print('완료')


if __name__ == '__main__':
    main()
