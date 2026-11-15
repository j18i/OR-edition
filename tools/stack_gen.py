# -*- coding: utf-8 -*-
"""
스프라이트 스태킹 가구 만들기 (base-stack 팩)

- 가구 하나 = 위에서 본 2D 슬라이스를 층마다 한 장씩, 가로로 이어 붙인 PNG 띠 (맨 왼쪽이 바닥 층)
- 슬라이스 한 칸 = 0.5 단위: 바닥 가구는 칸 수 × 16, 층 하나 = 화면 1픽셀 (높이 0.5 단위, 한 칸 높이 = 16층)
- 좌표: x 는 화면 오른쪽 아래로, y 는 왼쪽 아래로 커짐. 기본 방향(r=0)에서 보이는 앞면 = x 끝 면 · y 끝 면
  가구의 '정면'(서랍 · 문 · 화면)은 y 끝 면에 그림
- 명암 · 테두리는 그리지 않음 (room.js stackFrame 이 쌓으면서 넣음). 여기서는 재질 색과 무늬만

실행: python tools/stack_gen.py  →  assets/packs/base-stack/*.png + pack.json
"""
import json
import math
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'packs', 'base-stack')


def hx(s):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def sh(c, f):
    return tuple(max(0, min(255, int(round(v * f)))) for v in c)


# 재질 색 (따뜻한 도트 팔레트)
WOOD = hx('C8935A'); WOOD_D = hx('8E5C37'); WOOD_L = hx('DDB07A')
OAK = hx('B07A48')
CREAM = hx('EFE6D2'); WHITE = hx('F3F1EB'); LINEN = hx('E4DCCB')
BLUE = hx('5B8FC7'); BLUE_D = hx('41709F')
RED = hx('C9514B'); MUSTARD = hx('E2B451'); SAGE = hx('8DB38A'); PINK = hx('E6A0A6'); TEAL = hx('4FA7A0')
METAL = hx('A2ABB6'); METAL_D = hx('6E7782'); BLACK = hx('2B2D38'); SCREEN = hx('31445C')
LEAF = hx('5FA35A'); LEAF_D = hx('3F7D45'); LEAF_L = hx('86C46F')
POT = hx('C46A45'); SOIL = hx('5B4130')
LAMP = hx('F6E3A6')


class Stack:
    def __init__(self, w, d, n):
        self.W, self.D, self.N = w, d, n
        self.L = [[[None] * w for _ in range(d)] for _ in range(n)]

    def set(self, x, y, z, c):
        if 0 <= x < self.W and 0 <= y < self.D and 0 <= z < self.N:
            self.L[z][y][x] = c

    def get(self, x, y, z):
        if 0 <= x < self.W and 0 <= y < self.D and 0 <= z < self.N:
            return self.L[z][y][x]
        return None

    def box(self, x0, y0, x1, y1, z0, z1, c, top=None):
        """[x0, x1) × [y0, y1) × [z0, z1). top = 맨 윗층 색 (없으면 c)"""
        for z in range(z0, z1):
            for y in range(y0, y1):
                for x in range(x0, x1):
                    self.set(x, y, z, top if (top and z == z1 - 1) else c)

    def cyl(self, cx, cy, r, z0, z1, c, top=None, ry=None):
        ry = ry or r
        for z in range(z0, z1):
            for y in range(self.D):
                for x in range(self.W):
                    if ((x + .5 - cx) / r) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1:
                        self.set(x, y, z, top if (top and z == z1 - 1) else c)

    def cone(self, cx, cy, r0, r1, z0, z1, c):
        """아래 반지름 r0 → 위 r1 (전등갓 · 화분)"""
        for z in range(z0, z1):
            t = (z - z0) / max(1, z1 - z0 - 1)
            r = r0 + (r1 - r0) * t
            for y in range(self.D):
                for x in range(self.W):
                    if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r:
                        self.set(x, y, z, c)

    def front(self, x0, x1, z0, z1, c, y=None):
        """정면(y 끝 면)에 칠함: 그 열에서 가장 앞의 채워진 칸"""
        for z in range(z0, z1):
            for x in range(x0, x1):
                yy = self.D - 1 if y is None else y
                while yy >= 0 and self.get(x, yy, z) is None:
                    yy -= 1
                if yy >= 0:
                    self.set(x, yy, z, c)

    def right(self, y0, y1, z0, z1, c):
        """오른쪽 면(x 끝 면)에 칠함"""
        for z in range(z0, z1):
            for y in range(y0, y1):
                xx = self.W - 1
                while xx >= 0 and self.get(xx, y, z) is None:
                    xx -= 1
                if xx >= 0:
                    self.set(xx, y, z, c)

    def grain(self, x0, y0, x1, y1, z, f=.9, step=4, along='x'):
        """윗면 나뭇결: 줄마다 조금 어둡게"""
        for y in range(y0, y1):
            for x in range(x0, x1):
                k = y if along == 'x' else x
                c = self.get(x, y, z)
                if c and k % step == step - 1:
                    self.set(x, y, z, sh(c, f))

    def png(self):
        im = Image.new('RGBA', (self.W * self.N, self.D), (0, 0, 0, 0))
        p = im.load()
        for z in range(self.N):
            for y in range(self.D):
                for x in range(self.W):
                    c = self.L[z][y][x]
                    if c:
                        p[z * self.W + x, y] = c + (255,)
        return im


ITEMS = []


def item(id, name, cat, w, d, n, kind=None, small=None):
    def deco(fn):
        W, D = (small if small else (w * 16, d * 16))
        s = Stack(W, D, n)
        fn(s)
        ITEMS.append((id, name, cat, w, d, kind, s, small))
        return fn
    return deco


# ---------------- 침실 ----------------
@item('bed-single', '침대 (스택)', 'stack', 1, 2, 22)
def _(s):
    s.box(0, 0, 16, 32, 0, 3, WOOD_D)                       # 받침
    s.box(1, 3, 15, 31, 3, 9, WHITE, top=WHITE)             # 매트리스
    s.box(1, 12, 15, 31, 9, 10, BLUE, top=BLUE)             # 이불
    s.box(1, 12, 15, 13, 9, 11, BLUE_D)                     # 이불 접힌 끝
    for y in range(14, 31, 4):
        s.box(1, y, 15, y + 1, 9, 10, BLUE_D)
    s.box(3, 4, 13, 9, 9, 11, CREAM, top=WHITE)             # 베개
    s.box(0, 0, 16, 3, 3, 22, WOOD, top=WOOD_L)             # 머리판
    s.box(0, 29, 16, 32, 3, 12, WOOD, top=WOOD_L)           # 발판
    s.front(2, 14, 6, 7, WOOD_D)


@item('nightstand', '협탁 (스택)', 'stack', 1, 1, 18)
def _(s):
    s.box(2, 2, 14, 14, 0, 18, WOOD, top=WOOD_L)
    s.grain(2, 2, 14, 14, 17)
    s.front(2, 14, 8, 9, WOOD_D); s.front(2, 14, 1, 2, WOOD_D)
    s.front(7, 9, 12, 14, METAL_D); s.front(7, 9, 4, 6, METAL_D)


@item('wardrobe', '옷장 (스택)', 'stack', 2, 1, 46)
def _(s):
    s.box(0, 2, 32, 16, 0, 46, OAK, top=WOOD_L)
    s.box(0, 2, 32, 16, 0, 2, WOOD_D)
    s.front(15, 17, 2, 45, WOOD_D)                          # 가운데 문틈
    s.front(13, 14, 20, 26, METAL); s.front(18, 19, 20, 26, METAL)   # 손잡이
    s.front(1, 31, 44, 45, WOOD_D)


@item('dresser', '서랍장 (스택)', 'stack', 2, 1, 22)
def _(s):
    s.box(1, 3, 31, 15, 0, 22, MUSTARD, top=hx('EDC871'))
    for z in (6, 12, 18):
        s.front(1, 31, z, z + 1, sh(MUSTARD, .7))
    for z in (2, 8, 14):
        s.front(8, 10, z + 1, z + 3, WHITE); s.front(22, 24, z + 1, z + 3, WHITE)
    s.box(1, 3, 31, 15, 0, 1, WOOD_D)


@item('rug-round', '둥근 러그 (스택)', 'stack', 2, 2, 1, kind='floor')
def _(s):
    s.cyl(16, 16, 15, 0, 1, PINK)
    s.cyl(16, 16, 11, 0, 1, CREAM)
    s.cyl(16, 16, 7, 0, 1, PINK)


# ---------------- 거실 ----------------
@item('sofa', '소파 (스택)', 'stack', 2, 1, 18)
def _(s):
    s.box(0, 1, 32, 15, 0, 2, WOOD_D)                       # 다리 받침
    s.box(0, 1, 32, 15, 2, 8, BLUE, top=BLUE)               # 앉는 곳
    s.box(3, 4, 15, 15, 8, 9, hx('6C9FD3')); s.box(17, 4, 29, 15, 8, 9, hx('6C9FD3'))   # 방석
    s.box(0, 1, 32, 5, 8, 18, BLUE, top=hx('6C9FD3'))       # 등받이
    s.box(0, 1, 3, 15, 8, 13, BLUE_D, top=BLUE); s.box(29, 1, 32, 15, 8, 13, BLUE_D, top=BLUE)   # 팔걸이
    s.front(15, 17, 8, 9, BLUE_D)


@item('armchair', '안락의자 (스택)', 'stack', 1, 1, 18)
def _(s):
    s.box(1, 1, 15, 15, 0, 2, WOOD_D)
    s.box(1, 1, 15, 15, 2, 8, RED, top=RED)
    s.box(4, 4, 12, 14, 8, 9, hx('D76A63'))
    s.box(1, 1, 15, 5, 8, 18, RED, top=hx('D76A63'))
    s.box(1, 1, 4, 15, 8, 12, sh(RED, .85), top=RED); s.box(12, 1, 15, 15, 8, 12, sh(RED, .85), top=RED)


@item('coffee-table', '둥근 탁자 (스택)', 'stack', 1, 1, 10)
def _(s):
    s.cyl(8, 8, 2, 0, 8, WOOD_D)
    s.cyl(8, 8, 4, 0, 1, WOOD_D)
    s.cyl(8, 8, 7.5, 8, 10, WOOD, top=WOOD_L)


@item('tv-stand', 'TV 장 (스택)', 'stack', 2, 1, 32)
def _(s):
    s.box(0, 6, 32, 16, 0, 10, WOOD, top=WOOD_L)
    s.grain(0, 6, 32, 16, 9)
    s.front(1, 15, 2, 8, WOOD_D); s.front(17, 31, 2, 8, WOOD_D)
    s.front(2, 14, 3, 7, sh(WOOD, .8)); s.front(18, 30, 3, 7, sh(WOOD, .8))
    s.box(13, 9, 19, 12, 10, 12, BLACK)                     # 받침
    s.box(15, 10, 17, 11, 12, 14, BLACK)
    s.box(3, 9, 29, 11, 14, 32, BLACK, top=BLACK)           # 화면
    s.front(4, 28, 15, 31, SCREEN, y=10)


@item('bookshelf', '책장 (스택)', 'stack', 1, 1, 40)
def _(s):
    s.box(0, 6, 1, 16, 0, 40, WOOD, top=WOOD_L)             # 옆판 (뒤)
    s.box(15, 6, 16, 16, 0, 40, WOOD, top=WOOD_L)           # 옆판 (앞 오른쪽)
    s.box(0, 6, 16, 16, 38, 40, WOOD, top=WOOD_L)           # 지붕
    s.box(0, 6, 16, 16, 0, 2, WOOD_D)                       # 바닥
    s.box(1, 6, 15, 7, 2, 38, WOOD)                         # 뒤판 바깥
    s.box(1, 7, 15, 8, 2, 38, sh(WOOD, .5))                 # 뒤판 안쪽 (어둡게)
    cols = [RED, MUSTARD, TEAL, BLUE, PINK, SAGE, CREAM, BLUE_D]
    for i, z in enumerate((2, 14, 26)):
        if i:
            s.box(1, 6, 15, 16, z - 1, z, WOOD, top=WOOD_L)  # 칸 판
        x, j = 1, i * 3
        while x < 15:
            bw = 2 if (x + j) % 3 else 1
            hgt = 9 if (x + j) % 2 else 7
            if (x + j) % 7 != 5:                            # 가끔 빈 자리
                s.box(x, 8, min(15, x + bw), 15, z, z + hgt, cols[(x + j) % len(cols)])
            x += bw


@item('floor-lamp', '스탠드 (스택)', 'stack', 1, 1, 38)
def _(s):
    s.cyl(8, 8, 4, 0, 2, METAL_D)
    s.cyl(8, 8, 1, 2, 28, METAL_D)
    s.cone(8, 8, 6.5, 4, 28, 38, LAMP)


@item('plant-big', '큰 화분 (스택)', 'stack', 1, 1, 30)
def _(s):
    s.cone(8, 8, 4.5, 6, 0, 10, POT)
    s.cyl(8, 8, 5.2, 9, 10, SOIL)
    import random
    rnd = random.Random(7)
    for z in range(10, 30):
        t = (z - 10) / 20
        r = 7 * math.sin(math.pi * (0.15 + 0.85 * t)) + .5
        for y in range(16):
            for x in range(16):
                dx, dy = x + .5 - 8, y + .5 - 8
                if dx * dx + dy * dy <= r * r and rnd.random() < .82:
                    c = LEAF_L if (z > 22 and rnd.random() < .4) else LEAF_D if rnd.random() < .3 else LEAF
                    s.set(x, y, z, c)
    s.cyl(8, 8, 1, 10, 16, LEAF_D)


@item('bench', '벤치 (스택)', 'stack', 2, 1, 10)
def _(s):
    for x in (2, 27):
        s.box(x, 4, x + 3, 12, 0, 8, WOOD_D)
    s.box(0, 3, 32, 13, 8, 10, WOOD, top=WOOD_L)
    s.grain(0, 3, 32, 13, 9, step=3)


# ---------------- 서재 ----------------
@item('desk', '책상 (스택)', 'stack', 2, 1, 16)
def _(s):
    s.box(0, 1, 32, 15, 14, 16, OAK, top=WOOD_L)
    s.grain(0, 1, 32, 15, 15)
    for x, y in ((0, 1), (30, 1), (30, 13)):
        s.box(x, y, x + 2, y + 2, 0, 14, WOOD_D)
    s.box(0, 1, 12, 15, 0, 14, OAK, top=OAK)                # 서랍 쪽
    for z in (4, 9):
        s.front(0, 12, z, z + 1, WOOD_D)
    for z in (1, 6, 11):
        s.front(5, 7, z + 1, z + 2, METAL)


@item('chair', '의자 (스택)', 'stack', 1, 1, 22)
def _(s):
    for x, y in ((3, 3), (11, 3), (3, 11), (11, 11)):
        s.box(x, y, x + 2, y + 2, 0, 8, WOOD_D)
    s.box(2, 2, 14, 14, 8, 10, WOOD, top=WOOD_L)
    s.box(3, 4, 13, 13, 10, 11, TEAL)                       # 방석
    s.box(2, 2, 14, 4, 10, 22, WOOD, top=WOOD_L)            # 등받이
    s.box(4, 2, 12, 4, 13, 19, sh(WOOD, .8))


@item('piano', '피아노 (스택)', 'stack', 2, 1, 30)
def _(s):
    s.box(0, 1, 32, 8, 0, 30, BLACK, top=hx('3A3D4A'))
    s.box(0, 8, 32, 13, 14, 17, BLACK, top=BLACK)           # 건반 받침
    s.box(1, 8, 31, 12, 17, 18, WHITE)                      # 흰 건반
    for x in range(2, 31, 3):
        s.box(x, 8, x + 1, 10, 17, 19, BLACK)               # 검은 건반
    for x in (1, 29):
        s.box(x, 9, x + 2, 12, 0, 14, BLACK)
    s.box(10, 7, 22, 8, 22, 28, CREAM)                      # 악보


# ---------------- 부엌 · 욕실 ----------------
@item('fridge', '냉장고 (스택)', 'stack', 1, 1, 42)
def _(s):
    s.box(1, 1, 15, 15, 0, 42, WHITE, top=WHITE)
    s.front(1, 15, 26, 27, METAL)
    s.front(11, 12, 29, 38, METAL_D); s.front(11, 12, 16, 24, METAL_D)
    s.box(1, 1, 15, 15, 0, 1, METAL_D)


@item('counter', '조리대 (스택)', 'stack', 1, 1, 18)
def _(s):
    s.box(0, 1, 16, 16, 0, 16, SAGE, top=SAGE)
    s.box(0, 1, 16, 16, 16, 18, LINEN, top=WHITE)
    s.front(1, 15, 10, 11, sh(SAGE, .7))
    s.front(6, 10, 12, 13, METAL)
    s.front(1, 15, 1, 2, sh(SAGE, .6))
    s.box(4, 4, 12, 11, 17, 18, METAL_D)                    # 개수대


@item('bathtub', '욕조 (스택)', 'stack', 2, 1, 12)
def _(s):
    s.box(0, 1, 32, 15, 0, 12, WHITE, top=WHITE)
    s.box(3, 3, 29, 13, 3, 12, hx('9FD3E6'), top=hx('B9E3F0'))   # 물
    for x, y in ((1, 2), (29, 2), (1, 12), (29, 12)):
        s.box(x, y, x + 2, y + 2, 0, 1, METAL_D)


@item('washer', '세탁기 (스택)', 'stack', 1, 1, 22)
def _(s):
    s.box(1, 1, 15, 15, 0, 22, WHITE, top=WHITE)
    s.front(1, 15, 18, 19, METAL)
    for z in range(5, 15):
        r = 5 - abs(z - 9.5) * .9
        if r > 0:
            s.front(int(8 - r), int(8 + r), z, z + 1, METAL_D)
            if r > 1.5:
                s.front(int(8 - r + 1), int(8 + r - 1), z, z + 1, hx('7EB6CF'))
    s.front(11, 13, 19, 21, RED)


# ---------------- 소품 (가구 위에 올라감) ----------------
@item('mug', '머그컵 (스택)', 'stack', 1, 1, 6, kind='small', small=(8, 6))
def _(s):
    s.cyl(3, 3, 2.6, 0, 6, RED)
    s.cyl(3, 3, 1.6, 5, 6, hx('6B4430'))
    s.box(6, 2, 7, 4, 1, 5, RED); s.box(5, 2, 6, 4, 1, 2, RED); s.box(5, 2, 6, 4, 4, 5, RED)   # 손잡이


@item('books', '책 더미 (스택)', 'stack', 1, 1, 6, kind='small', small=(8, 6))
def _(s):
    s.box(0, 0, 8, 6, 0, 2, BLUE, top=BLUE)
    s.box(1, 0, 7, 5, 2, 4, MUSTARD, top=MUSTARD)
    s.box(0, 1, 7, 6, 4, 6, RED, top=RED)
    for z, c in ((1, BLUE), (3, MUSTARD), (5, RED)):
        s.front(1, 7, z, z + 1, CREAM)


@item('cactus', '선인장 (스택)', 'stack', 1, 1, 14, kind='small', small=(6, 6))
def _(s):
    s.cone(3, 3, 2.2, 3, 0, 5, POT)
    s.cyl(3, 3, 1.6, 5, 13, LEAF)
    s.cyl(3, 3, .8, 13, 14, PINK)
    s.box(4, 2, 6, 3, 8, 9, LEAF); s.box(5, 2, 6, 3, 9, 11, LEAF)


@item('desk-lamp', '탁상 조명 (스택)', 'stack', 1, 1, 14, kind='small', small=(6, 6))
def _(s):
    s.cyl(3, 3, 2.6, 0, 1, METAL_D)
    s.cyl(3, 3, 1, 1, 9, METAL_D)
    s.cone(3, 3, 3, 1.5, 9, 14, MUSTARD)


def main():
    os.makedirs(OUT, exist_ok=True)
    items = []
    for id, name, cat, w, d, kind, s, small in ITEMS:
        s.png().save(os.path.join(OUT, id + '.png'))
        e = {'id': 'p:base-stack/' + id, 'name': name, 'cat': cat, 'w': w, 'd': d, 'stack': {'src': id + '.png', 'n': s.N}}
        if kind:
            e['kind'] = kind
        if small:
            e['stack']['wu'], e['stack']['du'] = max(1, small[0] // 2), max(1, small[1] // 2)
        items.append(e)
    pack = {
        'id': 'base-stack', 'kind': 'room', 'name': '스프라이트 스택 가구 (시험)', 'version': '0.1.0', 'author': 'OR-edition',
        'license': '엔진 기본 팩', 'desc': '위에서 본 2D 슬라이스를 쌓아 그리는 가구. 네 방향으로 돌릴 수 있음',
        'base': 32, 'cats': [{'id': 'stack', 'name': '스택', 'icon': 'stack'}], 'items': items,
    }
    with open(os.path.join(OUT, 'pack.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(pack, f, ensure_ascii=False, indent=1)
    print(len(items), 'items')


if __name__ == '__main__':
    main()
