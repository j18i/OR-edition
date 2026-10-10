/* 원룸 기본 가구 — 작은 상자 부품을 겹쳐 그린 픽셀 그림.
   단위: 한 칸 = 8. 바닥 가구 parts = [x, y, z, 너비(x), 깊이(y), 높이(z), 재질, 효과?]
   x 는 오른쪽 아래로, y 는 왼쪽 아래로, z 는 위로. (0,0,0) = 가구 칸의 가장 안쪽 모서리.
   보이는 면은 윗면 · 왼쪽 앞(y 끝) · 오른쪽 앞(x 끝) 뿐이라, 디테일은 앞면과 윗면에 둠.
   벽 가구(wall)는 [벽을 따라, 벽에서 튀어나온 정도, 높이, …] 순서.
   효과(띄어 써서 여러 개): soft = 말랑하게(위 모서리 둥글게, 이음선 없음) · sway = 살랑 · blink = 깜빡 · glow = 밤에 빛
   kind: floor = 바닥에 까는 것(층 0) / furniture = 바닥에 놓는 가구(층 1) / small = 가구 위에 올리는 소품(층 2)
   cat: 편집기 분류. tint: 관리자가 색을 바꿀 때 바뀌는 재질. steam: 김이 나는 위치 */
window.ROOM_CATS = [
  { id: 'floor', name: '바닥재', icon: 'square-half' },
  { id: 'bed', name: '침대', icon: 'bed' },
  { id: 'desk', name: '책상·테이블', icon: 'desk' },
  { id: 'seat', name: '의자·소파', icon: 'armchair' },
  { id: 'storage', name: '수납', icon: 'books' },
  { id: 'device', name: '가전·조명', icon: 'lamp' },
  { id: 'deco', name: '소품', icon: 'plant' },
  { id: 'wall', name: '벽', icon: 'frame-corners' }
];
window.ROOM_MODELS = {
  // ---- 바닥재 (층 0) ----
  rug: { name: '러그', cat: 'floor', kind: 'floor', size: [2, 2], tint: 'fabric', parts: [
    [0, 0, 0, 16, 16, 1, 'fabric'], [1, 1, 1, 14, 14, 0, 'fabric2'], [3, 3, 1, 10, 10, 0, 'fabric'], [5, 5, 1, 6, 6, 0, 'fabric2'], [7, 7, 1, 2, 2, 0, 'sub'],
    [0, 16, 0, 1, 1, 0, 'fabric2'], [3, 16, 0, 1, 1, 0, 'fabric2'], [6, 16, 0, 1, 1, 0, 'fabric2'], [9, 16, 0, 1, 1, 0, 'fabric2'], [12, 16, 0, 1, 1, 0, 'fabric2'], [15, 16, 0, 1, 1, 0, 'fabric2']] },
  runner: { name: '긴 러그', cat: 'floor', kind: 'floor', size: [1, 3], tint: 'fabric', parts: [
    [0, 0, 0, 8, 24, 1, 'fabric'], [1, 1, 1, 6, 22, 0, 'fabric2'], [2, 2, 1, 4, 20, 0, 'fabric'], [3, 4, 1, 2, 2, 0, 'sub'], [3, 11, 1, 2, 2, 0, 'sub'], [3, 18, 1, 2, 2, 0, 'sub']] },
  roundrug: { name: '둥근 러그', cat: 'floor', kind: 'floor', size: [2, 2], tint: 'fabric', parts: [
    [4, 0, 0, 8, 16, 1, 'fabric'], [0, 4, 0, 16, 8, 1, 'fabric'], [2, 2, 0, 12, 12, 1, 'fabric'], [1, 3, 0, 14, 10, 1, 'fabric'], [3, 1, 0, 10, 14, 1, 'fabric'],
    [4, 4, 1, 8, 8, 0, 'fabric2'], [3, 5, 1, 10, 6, 0, 'fabric2'], [5, 3, 1, 6, 10, 0, 'fabric2'], [6, 6, 1, 4, 4, 0, 'sub']] },
  tatami: { name: '다다미', cat: 'floor', kind: 'floor', size: [2, 2], tint: 'straw', parts: [
    [0, 0, 0, 16, 16, 1, 'woodD'], [1, 1, 1, 14, 6, 0, 'straw'], [1, 8, 1, 6, 7, 0, 'straw'], [8, 8, 1, 7, 7, 0, 'straw']] },

  // ---- 침대 ----
  bed: { name: '싱글 침대', cat: 'bed', size: [2, 3], tint: 'fabric', fx: 'zzz', parts: [
    [0, 0, 0, 16, 2, 13, 'woodD'], [0, 0, 13, 16, 2, 1, 'wood'], [3, 1, 6, 10, 1, 5, 'wood'],
    [0, 2, 1, 16, 22, 3, 'woodD'], [0, 23, 0, 1, 1, 1, 'woodD'], [15, 23, 0, 1, 1, 1, 'woodD'],
    [1, 2, 4, 14, 21, 3, 'white', 'soft'],
    [3, 3, 7, 10, 5, 3, 'fabric2', 'soft'],
    [1, 10, 7, 14, 13, 2, 'fabric', 'soft'], [1, 9, 7, 14, 3, 3, 'fabric2', 'soft'],
    [1, 23, 3, 14, 1, 5, 'fabric'], [15, 10, 3, 1, 13, 5, 'fabric'], [4, 15, 9, 3, 3, 0, 'sub'], [10, 18, 9, 3, 3, 0, 'sub']] },
  'bed-double': { name: '더블 침대', cat: 'bed', size: [3, 3], tint: 'fabric', fx: 'zzz', parts: [
    [0, 0, 0, 24, 2, 15, 'woodD'], [0, 0, 15, 24, 2, 1, 'wood'], [3, 1, 6, 18, 1, 7, 'wood'],
    [0, 2, 1, 24, 22, 3, 'woodD'], [0, 23, 0, 1, 1, 1, 'woodD'], [23, 23, 0, 1, 1, 1, 'woodD'],
    [1, 2, 4, 22, 21, 3, 'white', 'soft'],
    [2, 3, 7, 9, 5, 3, 'fabric2', 'soft'], [13, 3, 7, 9, 5, 3, 'fabric2', 'soft'],
    [1, 10, 7, 22, 13, 2, 'fabric', 'soft'], [1, 9, 7, 22, 3, 3, 'fabric2', 'soft'],
    [1, 23, 3, 22, 1, 5, 'fabric'], [23, 10, 3, 1, 13, 5, 'fabric'], [6, 15, 9, 3, 3, 0, 'sub'], [15, 18, 9, 3, 3, 0, 'sub']] },
  futon: { name: '요', cat: 'bed', size: [2, 3], tint: 'fabric', fx: 'zzz', parts: [
    [1, 1, 0, 14, 22, 3, 'white', 'soft'], [3, 2, 3, 10, 5, 3, 'fabric2', 'soft'], [1, 9, 3, 14, 14, 2, 'fabric', 'soft'], [1, 8, 3, 14, 3, 3, 'fabric2', 'soft']] },

  // ---- 책상 · 테이블 ----
  desk: { name: '책상', cat: 'desk', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 2, 8, 10, 'woodD'], [9, 0, 0, 7, 8, 10, 'wood'],
    [10, 8, 6, 5, 0, 3, 'woodD'], [10, 8, 2, 5, 0, 3, 'woodD'], [12, 8, 7, 1, 1, 1, 'metal'], [12, 8, 3, 1, 1, 1, 'metal'],
    [0, 0, 10, 16, 8, 2, 'wood'], [0, 0, 12, 16, 1, 0, 'woodD'], [2, 2, 12, 4, 3, 0, 'paper'], [3, 3, 12, 1, 1, 1, 'point']] },
  lowtable: { name: '좌식 테이블', cat: 'desk', size: [2, 2], tint: 'wood', parts: [
    [1, 1, 0, 2, 2, 4, 'woodD'], [13, 1, 0, 2, 2, 4, 'woodD'], [1, 13, 0, 2, 2, 4, 'woodD'], [13, 13, 0, 2, 2, 4, 'woodD'],
    [0, 0, 4, 16, 16, 2, 'wood'], [1, 1, 6, 14, 14, 0, 'wood'], [9, 3, 6, 4, 4, 1, 'white'], [10, 4, 7, 2, 2, 0, 'fabric']] },
  dining: { name: '식탁', cat: 'desk', size: [2, 1], tint: 'fabric2', parts: [
    [1, 1, 0, 1, 1, 10, 'woodD'], [14, 1, 0, 1, 1, 10, 'woodD'], [1, 6, 0, 1, 1, 10, 'woodD'], [14, 6, 0, 1, 1, 10, 'woodD'],
    [0, 0, 10, 16, 8, 1, 'wood'], [1, 0, 11, 14, 8, 0, 'fabric2'], [1, 8, 8, 14, 0, 3, 'fabric2'], [5, 2, 11, 3, 3, 1, 'white'], [10, 3, 11, 2, 2, 3, 'glass']] },
  table: { name: '협탁', cat: 'desk', size: [1, 1], tint: 'wood', fx: 'steam', steam: [3, 3, 10], parts: [
    [1, 1, 0, 6, 6, 6, 'wood'], [2, 7, 2, 4, 0, 3, 'woodD'], [3, 7, 3, 2, 1, 1, 'metal'],
    [0, 0, 6, 8, 8, 1, 'woodD'], [2, 2, 7, 2, 2, 3, 'white'], [4, 2, 8, 1, 1, 1, 'white'], [4, 4, 7, 3, 3, 1, 'point']] },

  // ---- 의자 · 소파 ----
  chair: { name: '의자', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [1, 1, 0, 1, 1, 5, 'woodD'], [6, 1, 0, 1, 1, 5, 'woodD'], [1, 6, 0, 1, 1, 5, 'woodD'], [6, 6, 0, 1, 1, 5, 'woodD'],
    [1, 1, 5, 6, 6, 1, 'wood'], [1, 1, 6, 6, 1, 8, 'wood'], [2, 1, 9, 4, 1, 3, 'woodD'], [1, 2, 6, 6, 5, 2, 'fabric', 'soft']] },
  sofa: { name: '소파', cat: 'seat', size: [2, 1], tint: 'fabric', parts: [
    [0, 7, 0, 1, 1, 1, 'woodD'], [15, 7, 0, 1, 1, 1, 'woodD'],
    [0, 0, 1, 16, 3, 10, 'fabric', 'soft'], [0, 3, 1, 16, 5, 3, 'fabric'],
    [2, 2, 4, 6, 2, 5, 'fabric2', 'soft'], [8, 2, 4, 6, 2, 5, 'fabric2', 'soft'],
    [2, 3, 4, 6, 5, 2, 'fabric2', 'soft'], [8, 3, 4, 6, 5, 2, 'fabric2', 'soft'],
    [0, 1, 1, 2, 7, 7, 'fabric', 'soft'], [14, 1, 1, 2, 7, 7, 'fabric', 'soft'], [10, 4, 6, 3, 3, 2, 'sub', 'soft']] },
  armchair: { name: '1인 소파', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [0, 0, 1, 8, 3, 10, 'fabric', 'soft'], [0, 3, 1, 8, 5, 3, 'fabric'], [0, 7, 0, 1, 1, 1, 'woodD'], [7, 7, 0, 1, 1, 1, 'woodD'],
    [1, 3, 4, 6, 5, 2, 'fabric2', 'soft'], [0, 1, 1, 1, 7, 7, 'fabric'], [7, 1, 1, 1, 7, 7, 'fabric'], [2, 2, 6, 4, 2, 4, 'fabric2', 'soft']] },
  stool: { name: '스툴', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [2, 2, 0, 1, 1, 5, 'wood'], [5, 2, 0, 1, 1, 5, 'wood'], [2, 5, 0, 1, 1, 5, 'wood'], [5, 5, 0, 1, 1, 5, 'wood'], [2, 2, 2, 4, 4, 0, 'woodD'],
    [1, 1, 5, 6, 6, 3, 'fabric', 'soft']] },
  cushion: { name: '방석', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [1, 1, 0, 6, 6, 3, 'fabric', 'soft'], [3, 3, 3, 2, 2, 0, 'fabric2'], [0, 1, 0, 1, 1, 1, 'fabric2'], [7, 6, 0, 1, 1, 1, 'fabric2']] },

  // ---- 수납 ----
  bookshelf: { name: '책장', cat: 'storage', size: [2, 1], tint: 'woodD', parts: [
    [1, 0, 0, 14, 1, 26, 'woodD'], [0, 0, 0, 1, 7, 26, 'woodD'], [15, 0, 0, 1, 7, 26, 'woodD'],
    [1, 1, 0, 14, 6, 1, 'wood'], [1, 1, 9, 14, 6, 1, 'wood'], [1, 1, 18, 14, 6, 1, 'wood'],
    [2, 1, 1, 2, 5, 7, 'fabric'], [4, 1, 1, 1, 5, 6, 'point'], [5, 1, 1, 2, 5, 7, 'sub'], [7, 2, 1, 1, 4, 5, 'leaf'], [8, 1, 1, 1, 5, 6, 'fabric2'],
    [10, 2, 1, 4, 4, 2, 'paper'], [10, 2, 3, 3, 4, 2, 'fabric'], [11, 3, 5, 2, 2, 1, 'white'],
    [2, 1, 10, 1, 5, 6, 'sub'], [3, 1, 10, 2, 5, 7, 'fabric2'], [5, 1, 10, 1, 5, 7, 'point'], [6, 2, 10, 3, 4, 2, 'pot'], [6, 2, 12, 3, 4, 2, 'leaf'],
    [10, 1, 10, 1, 5, 7, 'leaf'], [11, 1, 10, 2, 5, 5, 'sub'], [13, 1, 10, 1, 5, 6, 'fabric'],
    [2, 2, 19, 3, 3, 3, 'pot'], [2, 2, 22, 3, 3, 3, 'leaf', 'soft sway'], [6, 1, 19, 1, 5, 7, 'fabric'], [7, 1, 19, 1, 5, 6, 'paper'], [8, 1, 19, 1, 5, 7, 'point'],
    [10, 2, 19, 4, 4, 5, 'white'], [11, 3, 24, 2, 2, 1, 'sub'],
    [0, 0, 26, 16, 7, 1, 'woodD']] },
  wardrobe: { name: '옷장', cat: 'storage', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 1, 16, 7, 27, 'wood'], [0, 0, 0, 1, 1, 1, 'woodD'], [15, 0, 0, 1, 1, 1, 'woodD'], [0, 6, 0, 1, 1, 1, 'woodD'], [15, 6, 0, 1, 1, 1, 'woodD'],
    [0, 0, 28, 16, 7, 1, 'woodD'], [1, 7, 3, 6, 0, 23, 'woodD'], [9, 7, 3, 6, 0, 23, 'woodD'], [2, 7, 4, 4, 0, 21, 'wood'], [10, 7, 4, 4, 0, 21, 'wood'],
    [7, 7, 13, 1, 1, 4, 'metal'], [8, 7, 13, 1, 1, 4, 'metal'], [16, 1, 3, 0, 5, 23, 'woodD'], [16, 2, 4, 0, 3, 21, 'wood']] },
  drawers: { name: '서랍장', cat: 'storage', size: [1, 1], tint: 'wood', parts: [
    [0, 0, 1, 8, 7, 15, 'wood'], [0, 6, 0, 1, 1, 1, 'woodD'], [7, 6, 0, 1, 1, 1, 'woodD'],
    [1, 7, 2, 6, 0, 4, 'woodD'], [1, 7, 7, 6, 0, 4, 'woodD'], [1, 7, 12, 6, 0, 3, 'woodD'],
    [3, 7, 3, 2, 1, 1, 'metal'], [3, 7, 8, 2, 1, 1, 'metal'], [3, 7, 13, 2, 1, 1, 'metal'],
    [0, 0, 16, 8, 7, 1, 'woodD'], [1, 1, 17, 3, 3, 2, 'white'], [5, 2, 17, 2, 2, 4, 'leaf', 'soft sway']] },
  cabinet: { name: '낮은 장', cat: 'storage', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 1, 16, 7, 8, 'wood'], [0, 6, 0, 1, 1, 1, 'woodD'], [15, 6, 0, 1, 1, 1, 'woodD'], [0, 0, 9, 16, 7, 1, 'woodD'],
    [1, 7, 2, 6, 0, 6, 'woodD'], [9, 7, 2, 6, 0, 6, 'woodD'], [2, 7, 3, 4, 0, 4, 'wood'], [10, 7, 3, 4, 0, 4, 'wood'],
    [6, 7, 4, 1, 1, 2, 'metal'], [9, 7, 4, 1, 1, 2, 'metal'], [2, 2, 10, 2, 4, 5, 'fabric'], [4, 2, 10, 1, 4, 4, 'sub'], [11, 2, 10, 3, 3, 3, 'pot']] },

  // ---- 가전 · 조명 ----
  pc: { name: '컴퓨터', cat: 'device', kind: 'small', size: [1, 1], tint: 'black', parts: [
    [3, 2, 0, 2, 2, 2, 'metal'], [1, 1, 2, 6, 2, 7, 'black'], [2, 3, 3, 4, 0, 5, 'screen', 'blink'], [2, 3, 7, 1, 0, 1, 'white'],
    [1, 5, 0, 6, 2, 1, 'white'], [2, 5, 1, 4, 1, 0, 'metal'], [7, 5, 0, 1, 2, 1, 'white']] },
  tv: { name: 'TV', cat: 'device', size: [2, 1], tint: 'woodD', parts: [
    [0, 1, 1, 16, 6, 4, 'woodD'], [0, 6, 0, 1, 1, 1, 'black'], [15, 6, 0, 1, 1, 1, 'black'], [2, 7, 2, 5, 0, 2, 'wood'], [9, 7, 2, 5, 0, 2, 'wood'],
    [7, 3, 5, 2, 2, 1, 'black'], [1, 3, 6, 14, 2, 10, 'black'], [2, 5, 7, 12, 0, 8, 'screen', 'blink'], [3, 5, 13, 3, 0, 1, 'white']] },
  lamp: { name: '스탠드', cat: 'device', size: [1, 1], tint: 'light', parts: [
    [2, 2, 0, 4, 4, 1, 'metal'], [3, 3, 1, 2, 2, 14, 'metal'], [1, 1, 15, 6, 6, 6, 'light', 'glow soft'], [2, 2, 21, 4, 4, 1, 'light']] },
  desklamp: { name: '탁상 조명', cat: 'device', kind: 'small', size: [1, 1], tint: 'light', parts: [
    [2, 3, 0, 3, 3, 1, 'metal'], [3, 4, 1, 1, 1, 5, 'metal'], [4, 3, 5, 1, 1, 2, 'metal'], [2, 1, 6, 4, 4, 3, 'light', 'glow soft']] },
  radio: { name: '라디오', cat: 'device', kind: 'small', size: [1, 1], tint: 'point', parts: [
    [1, 2, 0, 6, 4, 4, 'point', 'soft'], [2, 6, 1, 2, 0, 2, 'black'], [2, 6, 1, 1, 1, 1, 'metal'], [5, 6, 2, 1, 1, 1, 'white'], [7, 3, 1, 0, 2, 2, 'black'], [2, 3, 4, 4, 1, 1, 'black'], [6, 3, 4, 1, 1, 4, 'metal']] },

  // ---- 소품 ----
  plant: { name: '화분', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [2, 2, 0, 4, 4, 4, 'pot'], [1, 1, 4, 6, 6, 1, 'pot'], [2, 2, 5, 4, 4, 0, 'woodD'],
    [1, 2, 5, 5, 5, 4, 'leaf', 'soft sway'], [0, 3, 6, 2, 3, 3, 'leaf', 'sway'], [6, 1, 6, 2, 3, 4, 'leaf', 'sway'],
    [2, 1, 8, 4, 5, 4, 'leaf', 'soft sway'], [3, 3, 12, 3, 3, 3, 'leaf', 'soft sway'], [4, 2, 14, 1, 1, 1, 'fabric2']] },
  tree: { name: '큰 화분', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [1, 1, 0, 6, 6, 6, 'pot'], [0, 0, 6, 8, 8, 1, 'pot'], [3, 3, 7, 2, 2, 7, 'woodD'], [4, 2, 10, 1, 1, 3, 'woodD'],
    [0, 0, 13, 8, 8, 6, 'leaf', 'soft sway'], [1, 1, 19, 6, 6, 4, 'leaf', 'soft sway'], [2, 2, 23, 4, 4, 3, 'leaf', 'soft sway'], [6, 5, 14, 2, 2, 3, 'leaf', 'sway']] },
  boxes: { name: '상자', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [0, 1, 0, 7, 7, 6, 'pot'], [3, 1, 0, 1, 7, 6, 'fabric2'], [0, 1, 6, 7, 7, 0, 'pot'], [1, 2, 6, 5, 5, 4, 'paper'], [3, 2, 6, 1, 5, 4, 'sub'], [1, 3, 10, 5, 3, 0, 'paper']] },
  cat: { name: '고양이', cat: 'deco', size: [1, 1], tint: 'black', fx: 'zzz', parts: [
    [2, 3, 0, 4, 4, 3, 'black', 'soft'], [1, 3, 0, 2, 3, 4, 'black', 'soft'], [1, 3, 4, 1, 1, 1, 'black'], [1, 5, 4, 1, 1, 1, 'black'],
    [1, 6, 2, 1, 0, 1, 'light'], [6, 5, 0, 1, 1, 3, 'black', 'sway'], [6, 4, 3, 1, 1, 1, 'black', 'sway']] },
  mailbox: { name: '우체통', cat: 'deco', size: [1, 1], tint: 'point', parts: [
    [3, 3, 0, 2, 2, 8, 'woodD'], [1, 2, 8, 6, 4, 4, 'point', 'soft'], [2, 6, 9, 3, 0, 1, 'black'], [7, 3, 9, 1, 1, 5, 'sub'], [7, 3, 13, 2, 1, 1, 'sub']] },
  easel: { name: '게시판', cat: 'deco', size: [1, 1], tint: 'paper', parts: [
    [1, 2, 0, 1, 1, 15, 'woodD'], [6, 2, 0, 1, 1, 15, 'woodD'], [3, 1, 0, 1, 1, 13, 'woodD'], [0, 3, 5, 8, 1, 10, 'wood'], [1, 4, 6, 6, 0, 8, 'paper'],
    [2, 4, 10, 3, 1, 3, 'sub'], [4, 4, 7, 2, 1, 2, 'point'], [2, 4, 7, 1, 1, 1, 'fabric']] },
  mug: { name: '머그컵', cat: 'deco', kind: 'small', size: [1, 1], tint: 'white', fx: 'steam', steam: [4, 4, 4], parts: [
    [3, 3, 0, 3, 3, 3, 'white'], [6, 4, 1, 1, 1, 1, 'white'], [3, 3, 3, 3, 3, 0, 'woodD'], [3, 6, 1, 3, 0, 1, 'point']] },
  books: { name: '책 더미', cat: 'deco', kind: 'small', size: [1, 1], tint: 'point', parts: [
    [1, 1, 0, 6, 5, 1, 'fabric'], [1, 6, 0, 6, 0, 1, 'paper'], [2, 1, 1, 5, 5, 1, 'point'], [2, 6, 1, 5, 0, 1, 'paper'], [1, 2, 2, 5, 4, 1, 'sub'], [3, 3, 3, 2, 2, 1, 'fabric2']] },

  // ---- 벽 ----
  window: { name: '창문', cat: 'wall', wall: 16, tint: 'white', parts: [
    [0, 0, 0, 16, 1, 14, 'white'], [1, 1, 1, 6, 0, 12, 'glass'], [9, 1, 1, 6, 0, 12, 'glass'], [7, 1, 0, 2, 1, 14, 'white'],
    [0, 1, 0, 16, 2, 1, 'white'], [0, 1, 13, 16, 1, 1, 'white'], [0, 1, 12, 3, 1, 1, 'fabric2'], [13, 1, 12, 3, 1, 1, 'fabric2'],
    [0, 1, 1, 2, 1, 11, 'fabric2', 'sway'], [14, 1, 1, 2, 1, 11, 'fabric2', 'sway'], [11, 1, 1, 2, 2, 2, 'leaf', 'soft']] },
  poster: { name: '액자', cat: 'wall', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 11, 'woodD'], [1, 1, 1, 6, 0, 9, 'paper'], [1, 1, 1, 6, 0, 4, 'point'], [2, 1, 5, 2, 0, 2, 'sub'], [4, 1, 3, 3, 0, 3, 'fabric']] },
  clock: { name: '시계', cat: 'wall', wall: 6, tint: 'white', parts: [
    [1, 0, 0, 4, 1, 6, 'woodD'], [0, 0, 1, 6, 1, 4, 'woodD'], [1, 1, 1, 4, 0, 4, 'white'], [2, 1, 2, 1, 1, 2, 'black'], [3, 1, 2, 1, 1, 1, 'black'], [3, 1, 4, 1, 1, 0, 'point']] },
  shelf: { name: '벽 선반', cat: 'wall', wall: 16, tint: 'wood', parts: [
    [0, 0, 0, 16, 4, 1, 'wood'], [1, 0, -2, 1, 3, 2, 'woodD'], [14, 0, -2, 1, 3, 2, 'woodD'],
    [2, 0, 1, 3, 3, 2, 'pot'], [2, 0, 3, 3, 3, 3, 'leaf', 'soft sway'], [7, 0, 1, 1, 3, 5, 'fabric'], [8, 0, 1, 1, 3, 4, 'point'], [9, 0, 1, 1, 3, 5, 'sub'],
    [12, 1, 1, 2, 2, 2, 'white'], [12, 1, 3, 2, 2, 0, 'woodD']] },
  calendar: { name: '달력', cat: 'wall', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 10, 'paper'], [0, 1, 7, 8, 1, 3, 'point'], [2, 1, 10, 1, 1, 1, 'metal'], [5, 1, 10, 1, 1, 1, 'metal'],
    [1, 1, 5, 1, 0, 1, 'black'], [3, 1, 5, 1, 0, 1, 'black'], [5, 1, 5, 1, 0, 1, 'sub'], [1, 1, 3, 1, 0, 1, 'black'], [3, 1, 3, 1, 0, 1, 'black'], [5, 1, 1, 1, 0, 1, 'black']] },
  walllamp: { name: '벽 조명', cat: 'wall', wall: 6, tint: 'light', parts: [
    [2, 0, 4, 2, 2, 2, 'metal'], [1, 2, 1, 4, 3, 4, 'light', 'glow soft']] }
};
