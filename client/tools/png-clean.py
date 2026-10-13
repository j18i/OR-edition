"""PNG 부가 정보 정리 — core/images.php png_strip() 과 같은 규칙 (그림 데이터는 그대로, 다시 압축하지 않음)

  python client/tools/png-clean.py [폴더 …]     (기본: assets/packs)

그림 프로그램이 붙인 편집 기록(iTXt) · 설명 글 · 색 프로필 · 해상도 정보를 지움.
"""
import os
import struct
import sys

KEEP = {b'IHDR', b'PLTE', b'tRNS', b'IDAT', b'IEND', b'gAMA', b'sRGB', b'cHRM', b'sBIT', b'acTL', b'fcTL', b'fdAT'}
SIG = b'\x89PNG\r\n\x1a\n'


def strip(path):
    with open(path, 'rb') as f:
        d = f.read()
    if not d.startswith(SIG):
        return 0
    out, i = bytearray(SIG), 8
    while i + 12 <= len(d):
        n, = struct.unpack('>I', d[i:i + 4])
        t = d[i + 4:i + 8]
        if i + 12 + n > len(d):
            return 0  # 깨진 파일은 손대지 않음
        if t in KEEP:
            out += d[i:i + 12 + n]
        i += 12 + n
        if t == b'IEND':
            break
    saved = len(d) - len(out)
    if saved <= 0:
        return 0
    with open(path + '.tmp', 'wb') as f:
        f.write(out)
    os.replace(path + '.tmp', path)
    return saved


def main():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    dirs = sys.argv[1:] or [os.path.join(root, 'assets', 'packs')]
    files = total = 0
    for d in dirs:
        for base, _, names in os.walk(d):
            for n in names:
                if n.lower().endswith('.png'):
                    s = strip(os.path.join(base, n))
                    if s:
                        files += 1
                        total += s
    print(f'{files}개 파일 · {total / 1024:.0f}KB 줄임')


if __name__ == '__main__':
    main()
