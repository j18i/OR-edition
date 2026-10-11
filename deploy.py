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
import json
import os
import sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(ROOT, '.deploy.env')
MANIFEST_FILE = os.path.join(ROOT, '.deploy-manifest.json')

SKIP_DIRS = {'.git', '.claude', '__pycache__', 'node_modules', 'uploads', 'client', 'docs'}  # docs = 팩 만들기 안내·견본 팩 (저장소에만)  # client = 홈 앱 원본 (빌드 결과 assets/app 만 올림)  # uploads = 서버에서 올린 파일
SKIP_FILES = {'.deploy.env', '.deploy-manifest.json', 'deploy.py', '.gitignore', '.gitattributes'}
SKIP_EXT = {'.md', '.zip'}
DATA_ALLOW = {'data/.htaccess', 'data/index.php'}


def load_env():
    if not os.path.isfile(ENV_FILE):
        sys.exit('.deploy.env 파일이 없습니다.')
    env = {}
    with open(ENV_FILE, encoding='utf-8-sig') as f:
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
                    out[rel] = hashlib.sha1(f.read()).hexdigest()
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
    args = ap.parse_args()

    env = load_env()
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
