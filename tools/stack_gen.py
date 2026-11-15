# -*- coding: utf-8 -*-
"""
스택 가구 만들기 (base-stack 팩) — 스프라이트 스태킹으로 밑그림 → 그 위에 도트를 덧그려 그림 한 장으로

순서
 1. 모델: 위에서 본 2D 슬라이스를 층마다 한 장씩 (상자 · 원기둥 · 원뿔 · 앞면 칠하기)
 2. 굽기: 슬라이스를 1픽셀씩 쌓아 아이소 그림으로. 화면 픽셀마다 거꾸로 슬라이스 자리를 찾아 읽어 틈이 없음
    명암(윗면 · 오른쪽 앞면 · 왼쪽 앞면) + 앞 면이 뒤 면을 가리는 경계선
 3. 덧그리기: 가구마다 도트를 그림 (꽃 · 잎 · 가시 · 빛 · 무늬 · 반사). 모델 좌표 → 화면 좌표(proj)로 자리를 잡음
 4. 테두리: 바깥 한 겹 (덧그린 것까지 포함)
 → 그림 두 장: 앞좌측(-f, 정면이 왼쪽 아래) · 뒤좌측(-b, 뒷면이 왼쪽 아래). 나머지 두 방향은 방에서 좌우 반전 (pack mir)

좌표
- 슬라이스 한 칸 = 0.5 단위: 바닥 가구는 칸 수 × 16, 층 하나 = 화면 1픽셀 (높이 0.5 단위, 한 칸 높이 = 16층)
- x 는 화면 오른쪽 아래로, y 는 왼쪽 아래로 커짐. 가구의 정면은 y 끝 면, 등은 y = 0 (벽에 딱 붙도록 뒤쪽을 0 에 맞춤)

실행: python tools/stack_gen.py  →  assets/packs/base-stack/*-f.png · *-b.png + pack.json
"""
import json
import math
import os
import random

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'packs', 'base-stack')


def hx(s):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def sh(c, f):
    return tuple(max(0, min(255, int(round(v * f)))) for v in c)


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


# 재질 색 (따뜻한 도트 팔레트)
WOOD = hx('C8935A'); WOOD_D = hx('8E5C37'); WOOD_L = hx('DDB07A')
OAK = hx('B07A48')
CREAM = hx('EFE6D2'); WHITE = hx('F3F1EB'); LINEN = hx('E4DCCB')
BLUE = hx('5B8FC7'); BLUE_D = hx('41709F'); BLUE_L = hx('7DAADB')
RED = hx('C9514B'); MUSTARD = hx('E2B451'); SAGE = hx('8DB38A'); PINK = hx('E6A0A6'); TEAL = hx('4FA7A0')
METAL = hx('A2ABB6'); METAL_D = hx('6E7782'); BLACK = hx('2B2D38'); SCREEN = hx('31445C')
LEAF = hx('5FA35A'); LEAF_D = hx('3F7D45'); LEAF_L = hx('8CCB6A'); LEAF_DD = hx('2C5A34')
POT = hx('C46A45'); POT_L = hx('DB8A5E'); SOIL = hx('5B4130')
LAMP = hx('F6E3A6'); BULB = hx('FFF6CC'); GLOW = hx('FFE07A')
NAVY = hx('3E5296'); NAVY_L = hx('5E77C0'); NAVY_D = hx('28356A')
TERRA = hx('D58A4A'); TERRA_L = hx('EBA868')
OUTLINE = hx('2A2230')
KNOB = hx('D2A24C'); KNOB_D = hx('8E6A2C'); RED_L = hx('D76A63'); TEAL_L = hx('6FC0B8')
WATER = hx('9FD3E6'); WATER_L = hx('B9E3F0'); GASKET = hx('8E97A3'); PIANO_L = hx('3A3D4A')


# ---------------- 1. 모델 (슬라이스) ----------------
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
        """[x0, x1) × [y0, y1) × [z0, z1). top = 맨 윗층 색"""
        for z in range(z0, z1):
            for y in range(y0, y1):
                for x in range(x0, x1):
                    self.set(x, y, z, top if (top and z == z1 - 1) else c)

    def rbox(self, x0, y0, x1, y1, z0, z1, c, r=1, top=None):
        """위에서 봤을 때 네 모서리를 r 만큼 깎은 상자. c = None 이면 그 자리를 파냄 (욕조 속 · 개수대)"""
        for z in range(z0, z1):
            for y in range(y0, y1):
                for x in range(x0, x1):
                    if min(x - x0, x1 - 1 - x) + min(y - y0, y1 - 1 - y) < r:
                        continue
                    self.set(x, y, z, top if (top and z == z1 - 1 and c is not None) else c)

    def disk(self, cx, cy, r, z, c, ry=None):
        ry = ry or r
        for y in range(self.D):
            for x in range(self.W):
                if ((x + .5 - cx) / r) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1:
                    self.set(x, y, z, c)

    def cyl(self, cx, cy, r, z0, z1, c, top=None):
        for z in range(z0, z1):
            self.disk(cx, cy, r, z, top if (top and z == z1 - 1) else c)

    def cone(self, cx, cy, r0, r1, z0, z1, c, top=None):
        """아래 반지름 r0 → 위 r1"""
        for z in range(z0, z1):
            t = (z - z0) / max(1, z1 - z0 - 1)
            self.disk(cx, cy, r0 + (r1 - r0) * t, z, top if (top and z == z1 - 1) else c)

    def lathe(self, cx, cy, z0, z1, rf, c):
        """돌림체: 층마다 반지름 rf(t), t = 0 (아래) ~ 1 (위)"""
        for z in range(z0, z1):
            self.disk(cx, cy, rf((z - z0) / max(1, z1 - z0 - 1)), z, c)

    def oct(self, cx, cy, r0, r1, z0, z1, c, top=None):
        """팔각 기둥 (아래 r0 → 위 r1)"""
        for z in range(z0, z1):
            r = r0 + (r1 - r0) * (z - z0) / max(1, z1 - z0 - 1)
            for y in range(self.D):
                for x in range(self.W):
                    dx, dy = abs(x + .5 - cx), abs(y + .5 - cy)
                    if dx <= r and dy <= r and dx + dy <= r * 1.42:
                        self.set(x, y, z, top if (top and z == z1 - 1) else c)

    def blob(self, cx, cy, cz, rx, rz, c, ry=None):
        """타원체 (잎 덩어리 밑그림)"""
        ry = ry or rx
        for z in range(self.N):
            for y in range(self.D):
                for x in range(self.W):
                    if ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 + ((z + .5 - cz) / rz) ** 2 <= 1:
                        self.set(x, y, z, c)

    def front(self, x0, x1, z0, z1, c, y=None):
        """정면(y 끝 쪽)에 칠함: 그 열에서 가장 앞의 채워진 칸"""
        for z in range(z0, z1):
            for x in range(x0, x1):
                yy = self.D - 1 if y is None else y
                while yy >= 0 and self.get(x, yy, z) is None:
                    yy -= 1
                if yy >= 0:
                    self.set(x, yy, z, c)

    def grain(self, x0, y0, x1, y1, z, f=.9, step=4):
        """윗면 나뭇결: 줄마다 조금 어둡게"""
        for y in range(y0, y1):
            for x in range(x0, x1):
                c = self.get(x, y, z)
                if c and y % step == step - 1:
                    self.set(x, y, z, sh(c, f))


# ---------------- 2. 굽기 ----------------
class Canvas:
    """구운 그림 + 덧그리기 도구. 좌표는 그림 픽셀"""

    def __init__(self, s, r):
        self.s, self.r = s, r
        SW, SD, n = s.W, s.D, s.N
        self.P, self.PT = 6, 10                     # 덧그린 것이 삐져나와도 되게 여유 (나중에 잘라 냄)
        self.w = SW + SD + 2 * self.P
        self.Y0 = n + self.PT
        self.h = self.Y0 + (SW + SD) // 2 + self.P
        self.Xb = SD + self.P
        self.px = [[None] * self.w for _ in range(self.h)]     # 색
        self.src = [[None] * self.w for _ in range(self.h)]    # 명암 넣기 전 재질 색 (재질로 골라 덧그리기)
        self.face = [[0] * self.w for _ in range(self.h)]      # 1 윗면 · 2 오른쪽 앞면 · 3 왼쪽 앞면
        self.dep = [[-9999] * self.w for _ in range(self.h)]
        self.lay = [[-1] * self.w for _ in range(self.h)]      # 보이는 픽셀의 층
        self.line = [[False] * self.w for _ in range(self.h)]  # 테두리 픽셀 (바깥 테두리를 두 겹으로 두르지 않게)
        self.ax, self.ay = self.Xb + SW - SD, self.Y0 + (SW + SD) // 2
        self._bake()

    # 돌린 자리 (u, v) → 원본 슬라이스 칸
    def at(self, u, v, l):
        s = self.s
        if u < 0 or v < 0 or u >= s.W or v >= s.D or l < 0 or l >= s.N:
            return None
        if self.r == 0:
            return s.L[l][v][u]
        return s.L[l][s.D - 1 - v][s.W - 1 - u]

    def uv(self, x, y):
        """모델 좌표(연속) → 돌린 좌표"""
        return (x, y) if self.r == 0 else (self.s.W - x, self.s.D - y)

    def proj(self, x, y, z):
        """모델 좌표 (x, y, 층 z) → 그림 픽셀 (정수)"""
        u, v = self.uv(x, y)
        return int(math.floor(self.Xb + u - v)), int(math.floor(self.Y0 + (u + v) / 2 - z))

    def depth(self, x, y, z):
        u, v = self.uv(x, y)
        return u + v + z

    def seen(self, x, y, z, tol=2.5):
        """그 점이 지금 보이는 면 위에 있는지 (가려졌으면 덧그리지 않음)"""
        X, Y = self.proj(x, y, z)
        if not (0 <= X < self.w and 0 <= Y < self.h) or self.px[Y][X] is None:
            return False
        return self.depth(x, y, z) >= self.dep[Y][X] - tol

    def _bake(self):
        s, n = self.s, self.s.N
        for y in range(self.h):
            for x in range(self.w):
                a = x + .5 - self.Xb
                for l in range(n - 1, -1, -1):
                    b = 2 * (y + .5 + l - self.Y0)
                    u, v = int(math.floor((a + b) / 2)), int(math.floor((b - a) / 2))
                    c = self.at(u, v, l)
                    if c is None:
                        continue
                    if self.at(u, v, l + 1) is not None:          # 옆면
                        ru, rv = self.at(u + 1, v, l) is None, self.at(u, v + 1, l) is None
                        if ru and rv:
                            f, fc = .96, 3                       # 앞 모서리 (두 면이 만나는 세로줄): 밝게
                        elif ru:
                            f, fc = .72, 2
                        elif rv:
                            f, fc = .87, 3
                        else:
                            f, fc = .8, 3
                        # 요철 그림자 (빛은 왼쪽 위): 바로 위에 튀어나온 것(문짝 · 상판 · 손잡이)의 아래, 왼쪽에 튀어나온 것의 오른쪽
                        if rv and (self.at(u, v + 1, l + 1) is not None or self.at(u - 1, v + 1, l) is not None):
                            f *= .8
                        elif ru and not rv and (self.at(u + 1, v, l + 1) is not None or self.at(u + 1, v + 1, l) is not None):
                            f *= .84
                    else:
                        fc = 1
                        f = 1.1 if (self.at(u + 1, v, l) is None or self.at(u, v + 1, l) is None) else 1
                        if self.at(u - 1, v, l + 1) is not None or (self.at(u, v - 1, l + 1) is not None and self.at(u - 1, v - 1, l + 1) is not None):
                            f = .9                                 # 윗면: 왼쪽 위에 선 벽 · 물건의 그늘
                    self.px[y][x] = sh(c, f)
                    self.src[y][x] = c
                    self.face[y][x] = fc
                    self.dep[y][x] = u + v + l
                    self.lay[y][x] = l
                    break
        # 앞 면이 뒤 면을 가리는 경계 → 진하게
        mark = []
        for y in range(self.h):
            for x in range(self.w):
                if self.px[y][x] is None:
                    continue
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    X, Y = x + dx, y + dy
                    if 0 <= X < self.w and 0 <= Y < self.h and self.px[Y][X] is not None and self.dep[y][x] - self.dep[Y][X] > 5:
                        mark.append((x, y))
                        break
        # 혼자 떨어진 점은 버림: 둥글게 넓어지는 면(화분 옆)의 계단 모서리에서 생기는 가짜 경계 → 검은 점으로 보임
        ms = set(mark)
        for x, y in mark:
            if not any((x + dx, y + dy) in ms for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy):
                continue
            self.px[y][x] = dark(self.px[y][x]); self.line[y][x] = True

    # ---- 덧그리기 도구 ----
    def get(self, x, y):
        return self.px[y][x] if 0 <= x < self.w and 0 <= y < self.h else None

    def put(self, x, y, c, line=False):
        if 0 <= x < self.w and 0 <= y < self.h and c is not None:
            self.px[y][x] = c
            self.line[y][x] = line
            if self.src[y][x] is None:
                self.src[y][x] = c

    def tone(self, x, y, f):
        c = self.get(x, y)
        if c is not None:
            self.px[y][x] = sh(c, f)

    def stamp(self, cx, cy, rows, pal, flip=False, on=None):
        """도트 조각 (rows: 글자 줄, pal: 글자 → 색, '.' 은 비움). (cx, cy) = 가운데. on = 이 재질 위에만"""
        hgt, wid = len(rows), max(len(r) for r in rows)
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch == '.' or ch not in pal:
                    continue
                ii = wid - 1 - i if flip else i
                X, Y = cx - wid // 2 + ii, cy - hgt // 2 + j
                if on is not None and (self.get(X, Y) is None or self.src[Y][X] not in on or self.line[Y][X]):
                    continue
                self.put(X, Y, pal[ch], line=(ch == 'o'))

    def seg(self, x0, y0, x1, y1, c):
        """도트 선 (브레젠험)"""
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        e = dx + dy
        while True:
            self.put(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * e
            if e2 >= dy:
                e += dy; x0 += sx
            if e2 <= dx:
                e += dx; y0 += sy

    def where(self, mat, fn):
        """재질 색이 mat 인 픽셀마다 fn(x, y, 면)"""
        for y in range(self.h):
            for x in range(self.w):
                if self.src[y][x] == mat and not self.line[y][x]:
                    fn(x, y, self.face[y][x])

    def span(self, y, mats=None):
        """그 줄에서 (재질이 mats 인) 픽셀의 왼쪽 · 오른쪽 끝"""
        xs = [x for x in range(self.w) if self.px[y][x] is not None and (mats is None or self.src[y][x] in mats)]
        return (xs[0], xs[-1]) if xs else None

    # ---- 4. 바깥 테두리 · 자르기 ----
    def finish(self):
        ring = []
        for y in range(self.h):
            for x in range(self.w):
                if self.px[y][x] is not None:
                    continue
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    X, Y = x + dx, y + dy
                    if 0 <= X < self.w and 0 <= Y < self.h and self.px[Y][X] is not None and not self.line[Y][X]:
                        ring.append((x, y, self.px[Y][X]))
                        break
        for x, y, c in ring:
            self.px[y][x] = dark(c)
        xs = [x for y in range(self.h) for x in range(self.w) if self.px[y][x] is not None]
        ys = [y for y in range(self.h) for x in range(self.w) if self.px[y][x] is not None]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        im = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1), (0, 0, 0, 0))
        p = im.load()
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                c = self.px[y][x]
                if c is not None:
                    p[x - x0, y - y0] = c + (255,)
        return im, self.ax - x0, self.ay - y0, self.ay - y0   # 그림, 앞 모서리 x · y, 바닥에서 맨 위까지 픽셀


def dark(c):
    """테두리 색: 옆 색을 아주 어둡게 (검정이 아니라 그 색의 그림자)"""
    return (int(c[0] * .32 + 14), int(c[1] * .3 + 10), int(c[2] * .34 + 18))


# ---------------- 3. 덧그리기 조각 ----------------
def P(**kw):
    return kw


LEAF_PAL = {'o': LEAF_DD, 'd': LEAF_D, 'm': LEAF, 'l': LEAF_L}
LEAF_R = ['..ll.', '.lmmm', 'dmmd.', '.dd..']        # 오른쪽으로 뻗은 잎
LEAF_U = ['.l.', 'lm.', 'mmd', '.md', '.d.']          # 위로 선 잎
LEAF_S = ['.l.', 'lmd', '.d.']                        # 작은 잎
LEAF_LONG = ['...ll', '..lmd', '.lmd.', 'lmd..', 'md...']   # 길게 비스듬한 잎 (튤립 · 꽃 화분)
FLOWER_O = ['.lml.', 'lmmmd', 'mmcmd', 'dmmdd', '.ddd.']    # 둥근 다섯 잎 꽃
STAR = ['..l..', '.lml.', 'lmcmd', '.mdd.', '.d.d.']       # 별 모양 꽃
TULIP = ['l.m.d', 'lmmmd', 'lmmmd', '.mmd.']               # 튤립 머리 (위가 벌어진 컵)
SWIRL = ['.pp', 'p..', 'pp.']                              # 화분 무늬
SPINE = {'s': hx('F4EDC8')}


def foliage(c, cx, cy, cz, rx, rz, seed, pal=LEAF_PAL, n=34, small=False):
    """잎 덩어리 위에 잎을 하나씩 그려 붙임: 구 표면의 점 중 보이는 것만, 먼 것부터"""
    rnd = random.Random(seed)
    pts = []
    for i in range(n):
        t = math.acos(1 - 2 * (i + .5) / n)
        ph = math.pi * (1 + 5 ** .5) * i
        x = cx + rx * math.sin(t) * math.cos(ph) * .92
        y = cy + rx * math.sin(t) * math.sin(ph) * .92
        z = cz + rz * math.cos(t) * .92
        if c.seen(x, y, z, tol=4):
            pts.append((c.depth(x, y, z), x, y, z))
    pts.sort()
    X0, _ = c.proj(cx, cy, cz)
    for _, x, y, z in pts:
        X, Y = c.proj(x, y, z)
        if small:
            c.stamp(X, Y, LEAF_S, pal)
        elif abs(X - X0) < 2:
            c.stamp(X, Y, LEAF_U, pal, flip=rnd.random() < .5)
        else:
            c.stamp(X, Y, LEAF_R, pal, flip=X < X0)


def rim_light(c, mats, y0, y1, f=1.18, n=1):
    """둥근 것의 왼쪽 가장자리를 밝게 (빛이 왼쪽 위에서)"""
    for y in range(y0, y1 + 1):
        sp = c.span(y, mats)
        if sp:
            for k in range(n):
                if c.src[y][sp[0] + k] in mats and not c.line[y][sp[0] + k]:
                    c.tone(sp[0] + k, y, f)


def round_shade(c, mats, y0=0, y1=None):
    """둥근 것의 옆면: 줄마다 왼쪽(빛) → 오른쪽(그늘)로 네 단계 (가운데에서 딱 갈리는 3D 명암 대신 도트식 띠)"""
    y1 = c.h - 1 if y1 is None else y1
    for y in range(max(0, y0), min(c.h, y1 + 1)):
        xs = [x for x in range(c.w) if c.src[y][x] in mats and c.face[y][x] != 1 and not c.line[y][x]]
        if len(xs) < 2:
            continue
        a, b = xs[0], xs[-1]
        for x in xs:
            t = (x - a) / max(1, b - a)
            f = 1.14 if t < .16 else 1 if t < .5 else .86 if t < .8 else .74
            c.px[y][x] = sh(c.src[y][x], f)


def glow(c, X, Y):
    """전구: 밝은 두 점 + 둘레 옅은 빛"""
    for dx, dy in ((-1, 0), (2, 0), (0, 1), (1, 1)):
        g = c.get(X + dx, Y + dy)
        c.put(X + dx, Y + dy, mix(g, GLOW, .6) if g else GLOW)
    c.put(X, Y, BULB); c.put(X + 1, Y, BULB)


# ---------------- 가구 ----------------
ITEMS = []


def item(id, name, w, d, n, kind=None, small=None, paint=None):
    def deco(fn):
        W, D = (small if small else (w * 16, d * 16))
        s = Stack(W, D, n)
        fn(s)
        ITEMS.append(dict(id=id, name=name, w=w, d=d, kind=kind, s=s, small=small, paint=paint))
        return fn
    return deco


# --- 침실 ---
def p_bed(c, v):
    def fold(x, y, f):   # 이불 주름: 윗면에 옅은 사선
        if f == 1 and (x + 2 * y) % 9 == 0:
            c.tone(x, y, 1.1)
    c.where(BLUE, fold)
    c.where(WHITE, lambda x, y, f: c.tone(x, y, .95) if f == 1 and (x * 3 + y) % 11 == 0 else None)


@item('bed-single', '침대 (스택)', 1, 2, 24, paint=p_bed)
def _(s):
    for x, y in ((0, 3), (14, 3), (0, 27), (14, 27)):
        s.box(x, y, x + 2, y + 2, 0, 3, WOOD_D)              # 다리
    s.box(0, 2, 16, 31, 3, 6, WOOD)                          # 틀
    s.rbox(1, 3, 15, 30, 6, 10, WHITE)                       # 매트리스 (모서리 둥글게)
    s.box(2, 4, 14, 29, 10, 11, WHITE)                       #   윗면은 한 칸 안으로 → 가장자리가 둥글어 보임
    s.rbox(3, 4, 13, 10, 11, 13, CREAM)                      # 베개 (두 층, 위는 더 작게 → 폭신)
    s.box(4, 5, 12, 9, 13, 14, WHITE)
    # 이불: 매트리스 위에 얹히고 양옆으로 흘러내림
    s.box(1, 14, 15, 30, 11, 12, BLUE)
    for y in range(15, 29):
        if (y - 15) % 5 != 4:                                # 누빔 골 (다섯 줄마다 한 줄 낮게)
            s.box(2, y, 14, y + 1, 12, 13, BLUE_L)
    for y in range(12, 30):
        col = LINEN if y < 14 else BLUE                      # 접어 넘긴 흰 깃 (베개 쪽 두 줄)
        hem = 4 + (1 if y % 4 < 2 else 0) + (1 if y % 7 == 3 else 0)   # 자락 끝이 물결 (주름)
        if y < 14:
            hem += 3
            s.box(1, y, 15, y + 1, 11, 13, LINEN)            # 깃은 한 층 더 두껍게
        for x in (0, 15):
            s.box(x, y, x + 1, y + 1, hem, 12, col)
            if y >= 14:
                s.set(x, y, hem, BLUE_D)                     # 자락 끝단
    # 머리판: 위가 둥글고 가운데가 한 칸 들어간 판
    s.box(0, 0, 16, 3, 0, 20, WOOD)
    s.box(1, 0, 15, 3, 20, 22, WOOD); s.box(3, 0, 13, 3, 22, 23, WOOD, top=WOOD_L)
    s.box(0, 0, 1, 3, 19, 20, WOOD_L); s.box(15, 0, 16, 3, 19, 20, WOOD_L)
    s.box(3, 2, 13, 3, 13, 20, None); s.box(3, 1, 13, 2, 13, 20, sh(WOOD, .82))
    # 발판: 낮고, 윗단이 살짝 나옴
    s.box(0, 30, 16, 32, 0, 11, WOOD)
    s.box(0, 29, 16, 32, 11, 12, WOOD, top=WOOD_L)
    s.box(3, 31, 13, 32, 4, 9, None); s.box(3, 30, 13, 31, 4, 9, sh(WOOD, .82))


@item('nightstand', '협탁 (스택)', 1, 1, 19)
def _(s):
    for x, y in ((2, 0), (12, 0), (2, 9), (12, 9)):
        s.box(x, y, x + 2, y + 2, 0, 3, WOOD_D)              # 다리
    s.box(2, 0, 14, 11, 3, 17, WOOD)                         # 몸통
    s.box(1, 0, 15, 13, 17, 19, WOOD, top=WOOD_L)            # 상판 (앞 · 옆으로 나옴)
    s.grain(1, 0, 15, 13, 18)
    for z0 in (4, 11):                                       # 서랍 앞판 (한 칸 튀어나옴) + 손잡이
        s.box(3, 11, 13, 12, z0, z0 + 5, sh(WOOD, 1.07))
        s.box(7, 12, 9, 13, z0 + 2, z0 + 3, KNOB)


def p_wood_front(c, v):
    """정면 나뭇결: 세로로 옅은 줄"""
    c.where(OAK, lambda x, y, f: c.tone(x, y, .93) if f == 3 and (x * 7 + y // 6) % 5 == 0 else None)


@item('wardrobe', '옷장 (스택)', 2, 1, 48, paint=p_wood_front)
def _(s):
    s.box(1, 0, 31, 11, 0, 3, WOOD_D)                        # 받침 (안으로 들어감)
    s.box(0, 0, 32, 12, 3, 44, OAK)                          # 몸통
    s.box(15, 11, 17, 12, 4, 43, WOOD_D)                     # 문 사이 틈 (어두운 속)
    for x0, x1 in ((1, 15), (17, 31)):
        s.box(x0, 12, x1, 13, 4, 43, OAK)                    # 문짝 (한 칸 튀어나옴)
        s.box(x0, 13, x1, 14, 4, 43, OAK)                    # 문틀 (한 칸 더) …
        s.box(x0 + 2, 13, x1 - 2, 14, 7, 22, None)           #   … 안쪽 판 두 칸은 들어감
        s.box(x0 + 2, 13, x1 - 2, 14, 25, 40, None)
    for x in (12, 18):                                       # 손잡이: 문틀에서 한 칸 더 나온 놋쇠 막대
        s.box(x, 14, x + 2, 15, 21, 27, KNOB)
        s.box(x, 14, x + 2, 15, 21, 22, KNOB_D)
    s.box(0, 0, 32, 15, 44, 46, WOOD)                        # 위 돌림띠 (두 단)
    s.box(0, 0, 32, 14, 46, 48, WOOD, top=WOOD_L)


@item('dresser', '서랍장 (스택)', 2, 1, 23)
def _(s):
    for x, y in ((1, 0), (29, 0), (1, 9), (29, 9)):
        s.box(x, y, x + 2, y + 2, 0, 3, WOOD_D)
    s.box(1, 0, 31, 11, 3, 21, MUSTARD)
    s.box(0, 0, 32, 13, 21, 23, MUSTARD, top=hx('EDC871'))   # 상판
    for z0, z1 in ((4, 9), (10, 15), (16, 20)):              # 서랍 3단 × 2열: 앞판이 튀어나오고 사이가 골
        for x0, x1 in ((2, 15), (17, 30)):
            s.box(x0, 11, x1, 12, z0, z1, hx('EDC871'))
            xm = (x0 + x1) // 2
            s.box(xm - 1, 12, xm + 1, 13, (z0 + z1) // 2, (z0 + z1) // 2 + 1, WHITE)   # 손잡이


def p_rug(c, v):
    c.where(PINK, lambda x, y, f: c.tone(x, y, .92) if (x + y) % 4 == 0 else None)


@item('rug-round', '둥근 러그 (스택)', 2, 2, 1, kind='floor', paint=p_rug)
def _(s):
    s.cyl(16, 16, 15, 0, 1, PINK)
    s.cyl(16, 16, 11, 0, 1, CREAM)
    s.cyl(16, 16, 7, 0, 1, PINK)


# --- 거실 ---
def p_sofa(c, v):
    c.where(BLUE_L, lambda x, y, f: c.tone(x, y, 1.08) if f == 1 and (x + y) % 5 == 0 else None)


@item('sofa', '소파 (스택)', 2, 1, 19, paint=p_sofa)
def _(s):
    for x, y in ((1, 1), (29, 1), (1, 11), (29, 11)):
        s.box(x, y, x + 2, y + 2, 0, 2, WOOD_D)              # 다리
    s.rbox(0, 0, 32, 14, 2, 7, BLUE)                         # 밑판
    s.box(0, 0, 32, 3, 7, 17, BLUE)                          # 등판
    s.box(1, 0, 31, 2, 17, 18, BLUE, top=BLUE_L)
    for x0 in (3, 16):                                       # 방석 두 개: 밑판보다 앞으로 나오고, 윗면 가장자리는 둥글게
        s.rbox(x0, 3, x0 + 13, 15, 7, 9, BLUE)
        s.rbox(x0, 3, x0 + 13, 14, 9, 10, BLUE_L)
        s.rbox(x0, 3, x0 + 13, 6, 10, 16, BLUE)              # 등 쿠션
        s.rbox(x0 + 1, 3, x0 + 12, 5, 16, 17, BLUE_L)
    s.box(16, 3, 17, 15, 9, 17, None)                        # 방석 · 등 쿠션 사이 골
    for x0 in (0, 29):                                       # 팔걸이: 위가 둥근 덩어리
        s.box(x0, 0, x0 + 3, 15, 2, 12, BLUE_D)
        s.box(x0, 1, x0 + 3, 14, 12, 13, BLUE, top=BLUE)
    s.rbox(4, 7, 10, 11, 10, 14, MUSTARD)                    # 쿠션 하나 (등 쿠션에 기대어)
    s.box(5, 7, 9, 10, 14, 15, hx('EDC871'))


@item('armchair', '안락의자 (스택)', 1, 1, 19)
def _(s):
    for x, y in ((2, 1), (12, 1), (2, 11), (12, 11)):
        s.box(x, y, x + 2, y + 2, 0, 2, WOOD_D)
    s.rbox(1, 0, 15, 13, 2, 7, RED)
    s.box(1, 0, 15, 3, 7, 17, RED)                           # 등판
    s.box(2, 0, 14, 2, 17, 18, RED, top=RED_L)
    s.rbox(4, 3, 12, 14, 7, 9, RED); s.rbox(4, 3, 12, 13, 9, 10, RED_L)   # 방석
    s.rbox(4, 3, 12, 6, 10, 16, RED); s.rbox(5, 3, 11, 5, 16, 17, RED_L)  # 등 쿠션
    for x0 in (1, 12):
        s.box(x0, 0, x0 + 3, 14, 2, 12, sh(RED, .85))
        s.box(x0, 1, x0 + 3, 13, 12, 13, RED)


@item('coffee-table', '둥근 탁자 (스택)', 1, 1, 11)
def _(s):
    s.lathe(8, 8, 0, 3, lambda t: 4.6 - 2.4 * t, WOOD_D)     # 퍼진 발
    s.cyl(8, 8, 1.6, 3, 8, WOOD_D)                           # 기둥
    s.cyl(8, 8, 3, 7, 8, WOOD_D)                             # 상판 받침
    s.cyl(8, 8, 7.5, 8, 10, WOOD)
    s.disk(8, 8, 7.5, 10, WOOD_L); s.disk(8, 8, 5.5, 10, sh(WOOD_L, .95))   # 상판: 테 + 안쪽 판


def p_tv(c, v):
    # 화면 반사: 사선 두 줄
    c.where(SCREEN, lambda x, y, f: c.tone(x, y, 1.35) if (x + y) % 9 in (0, 1) or (x + y) % 9 == 4 else None)


@item('tv-stand', 'TV 장 (스택)', 2, 1, 34, paint=p_tv)
def _(s):
    for x, y in ((1, 0), (29, 0), (1, 8), (29, 8)):
        s.box(x, y, x + 2, y + 2, 0, 2, WOOD_D)
    s.box(0, 0, 32, 10, 2, 11, WOOD)                         # 장
    s.box(0, 0, 32, 11, 11, 12, WOOD_L)                      # 상판 (앞으로 한 칸)
    s.grain(0, 0, 32, 11, 11)
    for x0, x1, kx in ((1, 10, 8), (22, 31, 23)):            # 양쪽 문짝 + 손잡이
        s.box(x0, 10, x1, 11, 3, 10, sh(WOOD, 1.07))
        s.box(kx, 11, kx + 1, 12, 6, 8, METAL_D)
    s.box(11, 3, 21, 10, 3, 10, None)                        # 가운데 열린 칸 (파냄)
    s.box(11, 2, 21, 3, 3, 10, sh(WOOD, .5))                 #   안쪽 벽
    s.box(11, 3, 21, 10, 6, 7, WOOD)                         #   선반
    s.box(12, 4, 20, 9, 3, 5, BLACK); s.set(18, 8, 4, hx('7BE08A'))   # 기기 + 불빛
    s.box(11, 2, 21, 7, 12, 13, BLACK)                       # TV 받침
    s.box(15, 3, 17, 5, 13, 15, BLACK)
    s.box(3, 3, 29, 5, 15, 33, BLACK)                        # TV 몸
    s.front(4, 28, 16, 32, SCREEN, y=4)                      # 화면
    s.box(3, 5, 29, 6, 15, 33, BLACK); s.box(4, 5, 28, 6, 16, 32, None)   # 테두리(베젤)가 화면보다 한 칸 나옴


@item('bookshelf', '책장 (스택)', 1, 1, 40)
def _(s):
    s.box(0, 0, 1, 10, 0, 40, WOOD, top=WOOD_L)             # 옆판
    s.box(15, 0, 16, 10, 0, 40, WOOD, top=WOOD_L)
    s.box(0, 0, 16, 11, 38, 40, WOOD, top=WOOD_L)           # 지붕 (앞으로 한 칸)
    s.box(0, 0, 16, 10, 0, 2, WOOD_D)                       # 바닥
    s.box(1, 0, 15, 1, 2, 38, WOOD)                         # 뒤판 바깥 (벽에 붙음)
    s.box(1, 1, 15, 2, 2, 38, sh(WOOD, .5))                 # 뒤판 안쪽
    cols = [RED, MUSTARD, TEAL, BLUE, PINK, SAGE, CREAM, BLUE_D]
    for i, z in enumerate((2, 14, 26)):
        if i:
            s.box(1, 0, 15, 10, z - 1, z, WOOD, top=WOOD_L)
        x, j = 1, i * 3
        while x < 15:
            bw = 2 if (x + j) % 3 else 1
            hgt = 9 if (x + j) % 2 else 7
            if (x + j) % 7 != 5:
                s.box(x, 2, min(15, x + bw), 9 if (x + j) % 4 else 8, z, z + hgt, cols[(x + j) % len(cols)])   # 책마다 깊이가 다름
            x += bw


SHADE = hx('F8E9C6'); TRIM = hx('DE8F8C'); BRASS = hx('D2A24C'); BRASS_D = hx('8E6A2C')
SHADE_Z0, SHADE_Z1 = 31, 44                                  # 갓 아래 · 위 층


def shade_r(t):
    """종 모양 갓: 위는 좁고 아래로 오목하게 퍼짐"""
    return 2.9 + 3.9 * (1 - t) ** 1.25


def tone_seg(c, p, q, f, mats):
    """두 점 사이 선을 따라 (그 재질 위에서만) 명암을 바꿈 — 갓 주름"""
    (x0, y0), (x1, y1) = p, q
    n = max(abs(x1 - x0), abs(y1 - y0), 1)
    seen = set()
    for i in range(n + 1):
        X, Y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
        if (X, Y) in seen or c.get(X, Y) is None or c.src[Y][X] not in mats or c.line[Y][X]:
            continue
        seen.add((X, Y)); c.tone(X, Y, f)


def p_floor_lamp(c, v):
    """갓은 구운 모양(화면 픽셀)을 2D 그림처럼 다시 칠함: 줄마다 띠 명암 · 고른 주름 · 아래 띠와 물결 · 위 띠 · 뚫린 입구"""
    round_shade(c, (BRASS, BRASS_D))
    mouth = {(x, y) for y in range(c.h) for x in range(c.w)
             if c.src[y][x] == SHADE and c.face[y][x] == 1 and c.lay[y][x] == SHADE_Z1 - 1}
    body = {(x, y) for y in range(c.h) for x in range(c.w)
            if c.src[y][x] == SHADE and (x, y) not in mouth and not c.line[y][x]}
    rows, lo, hi = {}, {}, {}
    for x, y in body:
        a, b = rows.get(y, (x, x)); rows[y] = (min(a, x), max(b, x))
        lo[x] = max(lo.get(x, y), y); hi[x] = min(hi.get(x, y), y)
    ytop = min(rows) if rows else 0
    for x, y in body:
        a, b = rows[y]
        t = (x - a) / max(1, b - a)
        f = 1.06 if t < .14 else 1 if t < .5 else .9 if t < .8 else .8
        if b - a > 5 and min(abs(x - (a + k * (b - a))) for k in (.2, .4, .6, .8)) < .5:
            f *= .87                                            # 주름 (아래로 갈수록 벌어짐)
        if b - a > 5 and x == a + 1:
            f = 1.16                                            # 왼쪽 빛줄기
        near = any((x + dx, y + dy) in mouth for dx, dy in ((0, -1), (-1, 0), (1, 0)))
        col = TRIM if (y >= lo[x] - 1 or y == ytop or near) else SHADE   # 아래 띠 두 줄 · 위 띠 (입구 둘레)
        c.px[y][x] = sh(col, f)
    # 아래 물결: 띠 바로 아래에 2칸 매달고 1칸 비우기
    xs = sorted(lo)
    for x in xs:
        if (x - xs[0]) % 3 != 2:
            t = (x - xs[0]) / max(1, xs[-1] - xs[0])
            c.put(x, lo[x] + 1, sh(TRIM, .95 if t < .5 else .78))
    # 뚫린 입구: 둘레는 위 띠, 안은 어두운 안감 + 전구
    for x, y in mouth:
        edge = any((x + dx, y + dy) not in mouth for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)))
        c.px[y][x] = sh(TRIM, 1.05) if edge else hx('A97F5A')
    if mouth:
        X = round(sum(p[0] for p in mouth) / len(mouth)); Y = round(sum(p[1] for p in mouth) / len(mouth))
        c.put(X, Y, hx('FFE9A8'))
    # 갓 아래 전구 빛 · 기둥 마디 빛
    X, Y = c.proj(8, 8, SHADE_Z0)
    glow(c, X - 1, Y + 3)
    X, Y = c.proj(8, 8, 16)
    c.put(X - 1, Y, sh(BRASS, 1.25))


@item('floor-lamp', '스탠드 (스택)', 1, 1, 46, paint=p_floor_lamp)
def _(s):
    s.lathe(8, 8, 0, 3, lambda t: 4.4 - 1.4 * t, BRASS_D)      # 받침 (두 단)
    s.cyl(8, 8, 2.6, 3, 4, BRASS)
    s.cyl(8, 8, 1, 4, SHADE_Z0 + 1, BRASS)                     # 기둥
    s.cyl(8, 8, 1.9, 15, 18, BRASS, top=sh(BRASS, 1.1))        # 기둥 가운데 마디
    s.lathe(8, 8, SHADE_Z0, SHADE_Z1, shade_r, SHADE)          # 종 모양 갓
    s.disk(8, 8, .9, SHADE_Z1 + 1, BRASS_D)                    # 꼭지


def p_plant_big(c, v):
    round_shade(c, (POT, POT_L))
    foliage(c, 8, 8, 26, 6.5, 8, seed=3, n=42)


@item('plant-big', '큰 화분 (스택)', 1, 1, 36, paint=p_plant_big)
def _(s):
    s.cone(8, 8, 4.5, 5.8, 0, 11, POT)
    s.cyl(8, 8, 6.2, 11, 13, POT_L)
    s.disk(8, 8, 5.5, 13, SOIL)
    s.cyl(8, 8, 1, 13, 18, LEAF_DD)
    s.blob(8, 8, 26, 6.5, 8, LEAF)


def p_bench(c, v):
    c.where(WOOD_L, lambda x, y, f: c.tone(x, y, .9) if (x + 2 * y) % 7 == 0 else None)


@item('bench', '벤치 (스택)', 2, 1, 10, paint=p_bench)
def _(s):
    for x in (2, 28):
        s.box(x, 4, x + 2, 6, 0, 8, WOOD_D); s.box(x, 11, x + 2, 13, 0, 8, WOOD_D)   # 다리
        s.box(x, 6, x + 2, 11, 5, 7, WOOD_D)                                           # 다리 사이 가로대
    s.box(4, 8, 28, 9, 3, 5, WOOD_D)                         # 긴 가로대
    for y0 in (3, 7, 11):                                    # 널 세 장 (사이가 떠 있음)
        s.box(0, y0, 32, y0 + 3, 8, 10, WOOD, top=WOOD_L)


# --- 서재 ---
@item('desk', '책상 (스택)', 2, 1, 16)
def _(s):
    s.box(1, 0, 12, 13, 0, 14, OAK)                          # 서랍 쪽 몸통
    s.box(1, 0, 12, 13, 0, 1, WOOD_D)
    for z0 in (2, 8):                                        # 서랍 앞판 + 손잡이
        s.box(2, 13, 11, 14, z0, z0 + 5, sh(OAK, 1.1))
        s.box(5, 14, 8, 15, z0 + 2, z0 + 3, METAL)
    for y in (1, 11):
        s.box(29, y, 31, y + 2, 0, 14, WOOD_D)               # 오른쪽 다리
    s.box(29, 3, 31, 11, 3, 5, WOOD_D)                       # 다리 가로대
    s.box(12, 0, 31, 1, 6, 14, WOOD_D)                       # 뒤 가림판
    s.box(0, 0, 32, 15, 14, 16, OAK, top=WOOD_L)             # 상판 (사방으로 나옴)
    s.grain(0, 0, 32, 15, 15)


@item('chair', '의자 (스택)', 1, 1, 24)
def _(s):
    for x, y in ((2, 2), (12, 2), (2, 12), (12, 12)):
        s.box(x, y, x + 2, y + 2, 0, 8, WOOD_D)              # 다리
    s.box(3, 12, 13, 13, 4, 5, WOOD_D); s.box(2, 4, 3, 12, 4, 5, WOOD_D); s.box(13, 4, 14, 12, 4, 5, WOOD_D)   # 가로대
    s.box(2, 2, 14, 14, 8, 10, WOOD, top=WOOD_L)             # 앉는 판
    s.rbox(3, 4, 13, 14, 10, 11, TEAL); s.rbox(4, 5, 12, 13, 11, 12, TEAL_L)   # 방석
    for x in (2, 12):
        s.box(x, 2, x + 2, 4, 10, 23, WOOD)                  # 등받이 기둥
    s.box(2, 2, 14, 4, 20, 23, WOOD, top=WOOD_L)             # 윗 가로대
    s.box(4, 2, 12, 4, 13, 14, WOOD)                         # 아랫 가로대
    for x in (5, 8, 10):
        s.box(x, 2, x + 1, 3, 14, 20, sh(WOOD, .9))          # 살 (사이가 뚫림)


def p_piano(c, v):
    c.where(BLACK, lambda x, y, f: c.tone(x, y, 1.6) if f == 3 and (x + y) % 13 == 0 else None)   # 광택


@item('piano', '피아노 (스택)', 2, 1, 31, paint=p_piano)
def _(s):
    s.box(0, 0, 32, 7, 0, 29, BLACK)                         # 몸통
    s.box(0, 0, 32, 8, 29, 30, BLACK, top=PIANO_L)           # 뚜껑 (앞으로 한 칸)
    for x in (0, 30):
        s.box(x, 7, x + 2, 12, 10, 19, BLACK)                # 건반 옆 턱
        s.box(x, 10, x + 2, 12, 0, 10, BLACK)                # 앞다리
    s.box(2, 7, 30, 12, 14, 17, BLACK)                       # 건반 받침
    s.box(2, 7, 30, 12, 17, 18, WHITE)                       # 흰 건반
    for i, x in enumerate(range(3, 29, 2)):
        if i % 7 not in (2, 6):                              # 검은 건반 (2 · 3개씩 묶음)
            s.box(x, 7, x + 1, 10, 18, 19, BLACK)
    s.box(8, 7, 24, 8, 21, 27, BLACK)                        # 악보대 (튀어나옴)
    s.box(11, 8, 21, 9, 22, 26, CREAM)                       # 악보
    for x in (13, 16, 19):
        s.box(x, 7, x + 1, 10, 0, 1, KNOB)                   # 페달
    s.box(2, 6, 30, 7, 2, 12, PIANO_L)                       # 아래판 (살짝 밝은 판)


# --- 부엌 · 욕실 ---
@item('fridge', '냉장고 (스택)', 1, 1, 44)
def _(s):
    for x, y in ((2, 1), (12, 1), (2, 10), (12, 10)):
        s.box(x, y, x + 2, y + 2, 0, 1, BLACK)               # 발
    s.rbox(1, 0, 15, 13, 1, 43, WHITE)                       # 몸통 (세로 모서리 둥글게)
    s.box(2, 1, 14, 12, 43, 44, WHITE)                       # 윗면 한 칸 안으로
    s.box(2, 12, 14, 13, 1, 3, METAL_D)                      # 아래 걸레받이 (들어감)
    s.box(2, 12, 14, 13, 26, 28, GASKET)                     # 문 사이 틈
    s.box(2, 13, 14, 14, 3, 26, WHITE)                       # 아래 문 (한 칸 튀어나옴)
    s.box(2, 13, 14, 14, 28, 42, WHITE)                      # 위 문
    for z0, z1 in ((16, 25), (29, 36)):                      # 손잡이: 문에서 한 칸 더 나온 세로 막대
        s.box(10, 14, 12, 15, z0, z1, hx('5A626C'))
        s.box(10, 14, 12, 15, z1 - 1, z1, METAL)
    s.box(4, 13, 6, 14, 38, 39, hx('7EB6CF'))                # 표시등
    for z in range(8, 34, 3):
        s.box(3, 0, 13, 1, z, z + 1, METAL_D)                # 뒤 방열판


@item('counter', '조리대 (스택)', 1, 1, 22)
def _(s):
    s.box(0, 0, 16, 13, 0, 2, sh(SAGE, .55))                 # 걸레받이 (들어감)
    s.box(0, 0, 16, 14, 2, 16, SAGE)                         # 몸통
    for x0, x1, kx in ((1, 8, 6), (8, 15, 9)):               # 문 두 짝 + 세로 손잡이
        s.box(x0, 14, x1, 15, 3, 15, hx('A3C79F'))
        s.box(kx, 15, kx + 1, 16, 9, 13, METAL)
    s.box(8, 14, 9, 15, 3, 15, None)                         # 문 사이 틈
    s.box(0, 0, 16, 16, 16, 18, LINEN, top=WHITE)            # 상판
    s.rbox(4, 4, 12, 11, 16, 18, None)                       # 개수대 (파냄)
    s.rbox(4, 4, 12, 11, 15, 16, METAL)
    s.set(8, 7, 15, METAL_D)                                 # 배수구
    s.box(7, 1, 9, 3, 18, 21, METAL); s.box(7, 3, 9, 6, 20, 21, METAL)   # 수도꼭지


def p_tub(c, v):
    c.where(WATER_L, lambda x, y, f: c.tone(x, y, 1.1) if (x + 2 * y) % 8 == 0 else None)   # 잔물결


@item('bathtub', '욕조 (스택)', 2, 1, 18, paint=p_tub)
def _(s):
    for x, y in ((2, 1), (27, 1), (2, 11), (27, 11)):
        s.box(x, y, x + 3, y + 2, 0, 2, KNOB)                # 발
    s.rbox(1, 1, 31, 13, 2, 12, WHITE, r=2)                  # 몸통
    s.rbox(0, 0, 32, 14, 12, 14, WHITE, r=2)                 # 테 (밖으로 한 칸)
    s.rbox(2, 2, 30, 12, 4, 14, None, r=2)                   # 속을 파냄
    s.rbox(2, 2, 30, 12, 4, 9, WATER, r=2, top=WATER_L)      # 물: 테보다 다섯 칸 낮게 → 안쪽 벽이 보임
    s.box(15, 0, 17, 2, 14, 17, METAL); s.box(15, 2, 17, 5, 16, 17, METAL)   # 수도꼭지
    s.box(12, 0, 13, 1, 14, 15, METAL_D); s.box(19, 0, 20, 1, 14, 15, METAL_D)   # 손잡이 둘


@item('washer', '세탁기 (스택)', 1, 1, 23)
def _(s):
    for x, y in ((2, 1), (12, 1), (2, 10), (12, 10)):
        s.box(x, y, x + 2, y + 2, 0, 1, BLACK)
    s.rbox(1, 0, 15, 13, 1, 22, WHITE)
    s.box(2, 1, 14, 12, 22, 23, WHITE)
    s.box(2, 12, 14, 13, 17, 18, METAL)                      # 조작부 아래 줄
    s.box(3, 12, 8, 13, 19, 21, BLACK)                       # 표시창
    s.box(11, 13, 13, 14, 19, 21, RED)                       # 다이얼 (튀어나옴)
    for z in range(3, 17):                                   # 둥근 문: 테는 튀어나오고 유리는 그 안
        for x in range(2, 14):
            d = math.hypot(x + .5 - 8, z + .5 - 10)
            if d < 3.2:
                s.set(x, 12, z, hx('7EB6CF') if (x - z) % 5 else hx('A9D3E4'))
            elif d < 5.2:
                s.set(x, 13, z, METAL)


# --- 소품 (가구 위에 올라감) ---
@item('mug', '머그컵 (스택)', 1, 1, 6, kind='small', small=(8, 6))
def _(s):
    s.cyl(3, 3, 2.6, 0, 6, RED)
    s.cyl(3, 3, 1.7, 2, 6, None)                             # 속을 파냄
    s.disk(3, 3, 1.7, 4, hx('6B4430'))                       # 커피 (가장자리보다 한 칸 낮게)
    s.box(6, 2, 7, 4, 1, 5, RED); s.box(5, 2, 6, 4, 1, 2, RED); s.box(5, 2, 6, 4, 4, 5, RED)


@item('books', '책 더미 (스택)', 1, 1, 6, kind='small', small=(8, 6))
def _(s):
    s.box(0, 0, 8, 6, 0, 2, BLUE, top=BLUE)
    s.box(1, 0, 7, 5, 2, 4, MUSTARD, top=MUSTARD)
    s.box(0, 1, 7, 6, 4, 6, RED, top=RED)
    for z in (1, 3, 5):
        s.front(1, 7, z, z + 1, CREAM)


def p_cactus(c, v):
    round_shade(c, (POT, POT_L, LEAF))
    # 몸통: 세로 골(어두운 줄) + 가시(밝은 점, 엇갈리게)
    def rib(x, y, f):
        if f != 1 and x % 2 == 0:
            c.tone(x, y, .84)
    c.where(LEAF, rib)
    def spine(x, y, f):
        if f != 1 and x % 2 == 1 and (y + (x // 2) * 2) % 4 == 0:
            c.put(x, y, SPINE['s'])
    c.where(LEAF, spine)
    # 꼭대기 꽃
    X, Y = c.proj(4, 4, 21)
    c.stamp(X, Y - 1, ['.p.', 'pyp', '.p.'], {'p': hx('F08AB0'), 'y': hx('FFE27A')})
    c.put(X - 1, Y - 2, hx('FFC2D8'))


@item('cactus', '선인장 (스택)', 1, 1, 22, kind='small', small=(8, 8), paint=p_cactus)
def _(s):
    s.cone(4, 4, 2.8, 3.3, 0, 6, POT)
    s.cyl(4, 4, 3.7, 6, 8, POT_L)
    s.disk(4, 4, 3, 7, SOIL)
    s.cyl(4, 4, 1.9, 8, 19, LEAF)
    s.cone(4, 4, 1.9, .9, 19, 21, LEAF)
    s.box(5, 3, 7, 5, 11, 13, LEAF)             # 팔
    s.box(6, 3, 8, 5, 11, 17, LEAF)


def p_desk_lamp(c, v):
    round_shade(c, (MUSTARD,)); round_shade(c, (METAL_D,))
    c.where(MUSTARD, lambda x, y, f: c.tone(x, y, .92) if f != 1 and x % 3 == 1 else None)
    X, Y = c.proj(4, 4, 11)
    glow(c, X - 1, Y + 1)


@item('desk-lamp', '탁상 조명 (스택)', 1, 1, 18, kind='small', small=(8, 8), paint=p_desk_lamp)
def _(s):
    s.cyl(4, 4, 3, 0, 1, METAL_D)
    s.cyl(4, 4, 1, 1, 11, METAL_D)
    s.cone(4, 4, 3.8, 2, 11, 17, MUSTARD)
    s.disk(4, 4, 1.2, 17, METAL_D)


# --- 꽃 화분 3종 (첨부 그림 참고: 스태킹으로 화분 · 잎 덩어리 → 잎 · 꽃 · 무늬를 덧그림) ---
def stems(c, base, tips, col=LEAF_DD):
    bx, by = c.proj(*base)
    for t in tips:
        if c.seen(*t, tol=6) or True:
            X, Y = c.proj(*t)
            c.seg(bx + (1 if X > bx else -1 if X < bx else 0), by, X, Y, col)


def draw_heads(c, pts, rows, pal):
    """꽃 머리: 먼 것부터, 가려지지 않은 것만"""
    for d, x, y, z in sorted((c.depth(*p), *p) for p in pts):
        X, Y = c.proj(x, y, z)
        c.stamp(X, Y, rows, pal)


ORANGE = {'o': hx('8A3E12'), 'd': hx('D07020'), 'm': hx('F5A23C'), 'l': hx('FFD27A'), 'c': hx('9A4A10')}
YELLOW = {'d': hx('A7B23A'), 'm': hx('E4EC72'), 'l': hx('FBFFC4')}
REDS = {'d': hx('A3292A'), 'm': hx('E2483E'), 'l': hx('FF8577'), 'c': hx('6E1717')}


def p_flower_orange(c, v):
    round_shade(c, (NAVY, NAVY_L))
    # 팔각 화분: 면 경계마다 밝은 세로줄
    c.where(NAVY, lambda x, y, f: c.tone(x, y, 1.18) if f == 3 and c.src[y][x - 1] == NAVY and c.face[y][x - 1] == 2 else None)
    tips = [(3, 4, 27), (8, 3, 30), (9, 8, 26), (4, 9, 24), (6, 6, 32), (10, 5, 22)]
    stems(c, (6, 6, 15), tips)
    foliage(c, 6, 6, 19, 4.6, 4.5, seed=11, n=22)
    draw_heads(c, tips, FLOWER_O, ORANGE)


@item('flower-orange', '꽃 화분 · 주황 (스택)', 1, 1, 34, kind='small', small=(12, 12), paint=p_flower_orange)
def _(s):
    s.oct(6, 6, 4.3, 5.3, 0, 12, NAVY)
    s.oct(6, 6, 5.7, 5.7, 12, 14, NAVY_L)
    s.oct(6, 6, 4.8, 4.8, 13, 14, SOIL)
    s.blob(6, 6, 19, 4.2, 4.5, LEAF_D)


def p_flower_tulip(c, v):
    rnd = random.Random(5 + v)
    round_shade(c, (CREAM,))
    # 화분 무늬: 보이는 둘레에 분홍 소용돌이
    for a in range(0, 360, 50):
        for z in (3, 7):
            x, y = 5 + 4.3 * math.cos(math.radians(a + z * 9)), 5 + 4.3 * math.sin(math.radians(a + z * 9))
            if c.seen(x, y, z, tol=1.5):
                X, Y = c.proj(x, y, z)
                c.stamp(X, Y, SWIRL, {'p': hx('E07AA8')}, flip=rnd.random() < .5, on=(CREAM,))
    # 긴 잎 (화분 위에서 비스듬히)
    bx, by = c.proj(5, 5, 11)
    for dx, fl in ((-4, True), (-2, True), (3, False), (5, False)):
        c.stamp(bx + dx, by - 3, LEAF_LONG, LEAF_PAL, flip=fl)
    tips = [(3, 4, 25), (6, 3, 28), (8, 6, 24), (4, 8, 22), (6, 7, 26)]
    stems(c, (5, 5, 11), tips, col=hx('4E8A3A'))
    draw_heads(c, tips, TULIP, YELLOW)


@item('flower-tulip', '꽃 화분 · 튤립 (스택)', 1, 1, 28, kind='small', small=(10, 10), paint=p_flower_tulip)
def _(s):
    s.cone(5, 5, 3.8, 4.5, 0, 11, CREAM)
    s.disk(5, 5, 3.7, 10, SOIL)


def p_flower_red(c, v):
    round_shade(c, (TERRA, TERRA_L))
    foliage(c, 7, 7, 13, 6.4, 5.5, seed=21, n=40)
    pts = [(3, 5, 17), (7, 3, 18), (10, 6, 17), (5, 10, 15), (9, 10, 15), (7, 7, 19), (12, 9, 13), (2, 9, 13)]
    draw_heads(c, [p for p in pts if c.seen(*p, tol=5)], STAR, REDS)


@item('flower-red', '꽃 화분 · 빨강 (스택)', 1, 1, 20, kind='small', small=(14, 14), paint=p_flower_red)
def _(s):
    s.cone(7, 7, 4.4, 6.3, 0, 9, TERRA)
    s.cyl(7, 7, 6.8, 9, 10, TERRA_L)
    s.blob(7, 7, 13, 6.4, 6, LEAF)


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):            # 예전 슬라이스 띠 · 그림 지우기
        if f.endswith('.png'):
            os.remove(os.path.join(OUT, f))
    items = []
    for it in ITEMS:
        s = it['s']
        vars = []
        for v, (r, tag) in enumerate(((0, 'f'), (2, 'b'))):      # 앞좌측 · 뒤좌측
            c = Canvas(s, r)
            if it['paint']:
                it['paint'](c, v)
            im, ax, ay, top = c.finish()
            name = '%s-%s.png' % (it['id'], tag)
            im.save(os.path.join(OUT, name))
            e = {'f': [[name]], 'ax': ax, 'ay': ay, 'hh': max(1, math.ceil(s.N / 2)), 'w': it['w'], 'd': it['d']}
            if it['small']:
                e['wu'], e['du'] = max(1, it['small'][0] // 2), max(1, it['small'][1] // 2)
            vars.append(e)
        e = {'id': 'p:base-stack/' + it['id'], 'name': it['name'], 'cat': 'stack', 'w': it['w'], 'd': it['d'], 'rot': True, 'mir': True, 'vars': vars}
        if it['kind']:
            e['kind'] = it['kind']
        items.append(e)
    pack = {
        'id': 'base-stack', 'kind': 'room', 'name': '스택 가구 (시험)', 'version': '0.2.0', 'author': 'OR-edition',
        'license': '엔진 기본 팩', 'desc': '스프라이트 스태킹으로 밑그림을 만들고 도트를 덧그린 가구. 앞 · 뒤 두 장 + 좌우 반전으로 네 방향',
        'base': 32, 'cats': [{'id': 'stack', 'name': '스택', 'icon': 'stack'}], 'items': items,
    }
    with open(os.path.join(OUT, 'pack.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(pack, f, ensure_ascii=False, indent=1)
    print(len(items), 'items')


if __name__ == '__main__':
    main()
