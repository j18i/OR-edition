/* 원룸 기본 가구 — 상자(복셀) 묶음으로 정의.
   단위: 한 칸 = 8. 바닥 가구 parts = [x, y, z, 너비(x), 깊이(y), 높이(z), 재질, 효과?]
   x 는 오른쪽 아래로, y 는 왼쪽 아래로, z 는 위로. (0,0,0) = 가구 칸의 가장 안쪽 모서리.
   벽 가구(wall)는 [벽을 따라, 벽에서 튀어나온 정도, 높이, …] 순서.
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
    [0, 0, 0, 16, 16, 1, 'fabric'], [2, 2, 1, 12, 12, 0, 'fabric2'], [4, 4, 1, 8, 8, 0, 'fabric'], [6, 6, 1, 4, 4, 0, 'sub']] },
  runner: { name: '긴 러그', cat: 'floor', kind: 'floor', size: [1, 3], tint: 'fabric', parts: [
    [0, 0, 0, 8, 24, 1, 'fabric'], [1, 2, 1, 6, 20, 0, 'fabric2'], [3, 2, 1, 2, 20, 0, 'sub']] },
  roundrug: { name: '둥근 러그', cat: 'floor', kind: 'floor', size: [2, 2], tint: 'fabric', parts: [
    [4, 0, 0, 8, 16, 1, 'fabric'], [0, 4, 0, 16, 8, 1, 'fabric'], [2, 2, 0, 12, 12, 1, 'fabric'], [5, 5, 1, 6, 6, 0, 'fabric2'], [7, 7, 1, 2, 2, 0, 'sub']] },
  tatami: { name: '다다미', cat: 'floor', kind: 'floor', size: [2, 2], tint: 'straw', parts: [
    [0, 0, 0, 16, 16, 1, 'woodD'], [1, 1, 1, 14, 6, 0, 'straw'], [1, 8, 1, 14, 7, 0, 'straw']] },

  // ---- 침대 ----
  bed: { name: '싱글 침대', cat: 'bed', size: [2, 3], tint: 'fabric', fx: 'zzz', parts: [
    [0, 0, 0, 16, 2, 14, 'woodD'], [0, 2, 0, 16, 22, 4, 'woodD'], [1, 2, 4, 14, 21, 3, 'white'],
    [3, 3, 7, 10, 5, 2, 'fabric2'], [1, 10, 7, 14, 13, 1, 'fabric'], [1, 9, 7, 14, 1, 1, 'fabric2']] },
  'bed-double': { name: '더블 침대', cat: 'bed', size: [3, 3], tint: 'fabric', fx: 'zzz', parts: [
    [0, 0, 0, 24, 2, 15, 'woodD'], [0, 2, 0, 24, 22, 4, 'woodD'], [1, 2, 4, 22, 21, 3, 'white'],
    [2, 3, 7, 9, 5, 2, 'fabric2'], [13, 3, 7, 9, 5, 2, 'fabric2'], [1, 10, 7, 22, 13, 1, 'fabric'], [1, 9, 7, 22, 1, 1, 'fabric2']] },
  futon: { name: '요', cat: 'bed', size: [2, 3], tint: 'fabric', fx: 'zzz', parts: [
    [1, 1, 0, 14, 22, 3, 'white'], [3, 2, 3, 10, 5, 2, 'fabric2'], [1, 9, 3, 14, 14, 1, 'fabric']] },

  // ---- 책상 · 테이블 ----
  desk: { name: '책상', cat: 'desk', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 2, 8, 10, 'woodD'], [14, 0, 0, 2, 8, 10, 'woodD'], [9, 1, 3, 5, 6, 7, 'wood'], [11, 7, 7, 1, 1, 1, 'metal'],
    [0, 0, 10, 16, 8, 2, 'wood']] },
  lowtable: { name: '좌식 테이블', cat: 'desk', size: [2, 2], tint: 'wood', parts: [
    [1, 1, 0, 2, 2, 4, 'woodD'], [13, 1, 0, 2, 2, 4, 'woodD'], [1, 13, 0, 2, 2, 4, 'woodD'], [13, 13, 0, 2, 2, 4, 'woodD'], [0, 0, 4, 16, 16, 2, 'wood']] },
  dining: { name: '식탁', cat: 'desk', size: [2, 1], tint: 'fabric2', parts: [
    [1, 1, 0, 1, 1, 10, 'woodD'], [14, 1, 0, 1, 1, 10, 'woodD'], [1, 6, 0, 1, 1, 10, 'woodD'], [14, 6, 0, 1, 1, 10, 'woodD'],
    [0, 0, 10, 16, 8, 1, 'wood'], [2, 0, 11, 12, 8, 0, 'fabric2']] },
  table: { name: '협탁', cat: 'desk', size: [1, 1], tint: 'wood', fx: 'steam', steam: [3, 3, 9], parts: [
    [3, 3, 0, 2, 2, 6, 'woodD'], [1, 1, 6, 6, 6, 1, 'wood'], [2, 2, 7, 2, 2, 2, 'white'], [4, 3, 7, 3, 3, 1, 'point']] },

  // ---- 의자 · 소파 ----
  chair: { name: '의자', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [1, 1, 0, 1, 1, 5, 'woodD'], [6, 1, 0, 1, 1, 5, 'woodD'], [1, 6, 0, 1, 1, 5, 'woodD'], [6, 6, 0, 1, 1, 5, 'woodD'],
    [1, 1, 5, 6, 6, 1, 'wood'], [1, 1, 6, 6, 1, 7, 'wood'], [2, 2, 6, 4, 4, 1, 'fabric']] },
  sofa: { name: '소파', cat: 'seat', size: [2, 1], tint: 'fabric', parts: [
    [0, 0, 0, 16, 3, 10, 'fabric'], [0, 3, 0, 16, 5, 4, 'fabric'], [0, 3, 4, 2, 5, 3, 'fabric'], [14, 3, 4, 2, 5, 3, 'fabric'],
    [2, 3, 4, 6, 5, 1, 'fabric2'], [8, 3, 4, 6, 5, 1, 'fabric2']] },
  armchair: { name: '1인 소파', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [0, 0, 0, 8, 2, 10, 'fabric'], [0, 2, 0, 8, 6, 4, 'fabric'], [0, 2, 4, 1, 6, 3, 'fabric'], [7, 2, 4, 1, 6, 3, 'fabric'], [1, 2, 4, 6, 6, 1, 'fabric2']] },
  stool: { name: '스툴', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [2, 2, 0, 1, 1, 5, 'wood'], [5, 2, 0, 1, 1, 5, 'wood'], [2, 5, 0, 1, 1, 5, 'wood'], [5, 5, 0, 1, 1, 5, 'wood'], [1, 1, 5, 6, 6, 2, 'fabric']] },
  cushion: { name: '방석', cat: 'seat', size: [1, 1], tint: 'fabric', parts: [
    [1, 1, 0, 6, 6, 2, 'fabric'], [2, 2, 2, 4, 4, 1, 'fabric2']] },

  // ---- 수납 ----
  bookshelf: { name: '책장', cat: 'storage', size: [2, 1], tint: 'woodD', parts: [
    [1, 0, 0, 14, 1, 26, 'woodD'], [0, 0, 0, 1, 7, 26, 'woodD'], [15, 0, 0, 1, 7, 26, 'woodD'],
    [1, 1, 0, 14, 6, 1, 'wood'], [1, 1, 9, 14, 6, 1, 'wood'], [1, 1, 18, 14, 6, 1, 'wood'],
    [2, 1, 1, 2, 5, 7, 'fabric'], [4, 1, 1, 1, 5, 6, 'point'], [5, 1, 1, 2, 5, 7, 'sub'], [7, 1, 1, 1, 5, 5, 'leaf'],
    [9, 2, 1, 4, 4, 2, 'paper'], [9, 2, 3, 3, 4, 2, 'fabric'],
    [2, 1, 10, 1, 5, 6, 'sub'], [3, 1, 10, 2, 5, 7, 'fabric2'], [6, 1, 10, 1, 5, 7, 'point'], [7, 1, 10, 2, 5, 6, 'fabric'],
    [11, 1, 10, 1, 5, 7, 'leaf'], [12, 1, 10, 2, 5, 5, 'sub'],
    [2, 1, 19, 2, 5, 6, 'leaf'], [5, 1, 19, 1, 5, 7, 'fabric'], [6, 1, 19, 1, 5, 6, 'paper'], [9, 2, 19, 4, 4, 4, 'pot'], [13, 1, 19, 1, 5, 7, 'point'],
    [0, 0, 26, 16, 7, 1, 'woodD']] },
  wardrobe: { name: '옷장', cat: 'storage', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 16, 7, 28, 'wood'], [0, 0, 28, 16, 7, 1, 'woodD'], [7, 7, 12, 1, 1, 4, 'metal'], [8, 7, 12, 1, 1, 4, 'metal'],
    [1, 7, 1, 6, 1, 1, 'woodD'], [9, 7, 1, 6, 1, 1, 'woodD']] },
  drawers: { name: '서랍장', cat: 'storage', size: [1, 1], tint: 'wood', parts: [
    [0, 0, 0, 8, 7, 16, 'wood'], [1, 7, 1, 6, 1, 4, 'woodD'], [1, 7, 6, 6, 1, 4, 'woodD'], [1, 7, 11, 6, 1, 4, 'woodD'], [0, 0, 16, 8, 7, 1, 'woodD']] },
  cabinet: { name: '낮은 장', cat: 'storage', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 16, 7, 9, 'wood'], [0, 0, 9, 16, 7, 1, 'woodD'], [1, 7, 1, 6, 1, 7, 'wood'], [9, 7, 1, 6, 1, 7, 'wood'], [6, 8, 4, 1, 1, 2, 'metal'], [9, 8, 4, 1, 1, 2, 'metal']] },

  // ---- 가전 · 조명 ----
  pc: { name: '컴퓨터', cat: 'device', kind: 'small', size: [1, 1], tint: 'black', parts: [
    [3, 2, 0, 2, 2, 2, 'black'], [1, 1, 2, 6, 2, 7, 'black'], [2, 3, 3, 4, 1, 5, 'screen', 'blink'], [1, 5, 0, 6, 2, 1, 'white']] },
  tv: { name: 'TV', cat: 'device', size: [2, 1], tint: 'woodD', parts: [
    [0, 1, 0, 16, 6, 5, 'woodD'], [2, 2, 5, 12, 2, 9, 'black'], [3, 4, 6, 10, 1, 7, 'screen', 'blink']] },
  lamp: { name: '스탠드', cat: 'device', size: [1, 1], tint: 'light', parts: [
    [2, 2, 0, 4, 4, 1, 'metal'], [3, 3, 1, 2, 2, 15, 'metal'], [1, 1, 16, 6, 6, 5, 'light', 'glow']] },
  desklamp: { name: '탁상 조명', cat: 'device', kind: 'small', size: [1, 1], tint: 'light', parts: [
    [2, 3, 0, 3, 3, 1, 'metal'], [3, 4, 1, 1, 1, 6, 'metal'], [2, 2, 7, 4, 4, 2, 'light', 'glow']] },
  radio: { name: '라디오', cat: 'device', kind: 'small', size: [1, 1], tint: 'point', parts: [
    [1, 2, 0, 6, 4, 4, 'point'], [2, 6, 1, 2, 1, 2, 'black'], [5, 6, 2, 1, 1, 1, 'white'], [6, 3, 4, 1, 1, 4, 'metal']] },

  // ---- 소품 ----
  plant: { name: '화분', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [2, 2, 0, 4, 4, 5, 'pot'], [1, 1, 5, 6, 6, 3, 'leaf', 'sway'], [0, 3, 6, 1, 2, 2, 'leaf', 'sway'], [7, 2, 6, 1, 2, 3, 'leaf', 'sway'],
    [2, 2, 8, 4, 4, 3, 'leaf', 'sway'], [3, 3, 11, 2, 2, 3, 'leaf', 'sway']] },
  tree: { name: '큰 화분', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [1, 1, 0, 6, 6, 6, 'pot'], [3, 3, 6, 2, 2, 8, 'woodD'], [0, 0, 14, 8, 8, 6, 'leaf', 'sway'], [1, 1, 20, 6, 6, 4, 'leaf', 'sway'], [2, 2, 24, 4, 4, 2, 'leaf', 'sway']] },
  boxes: { name: '상자', cat: 'deco', size: [1, 1], tint: 'pot', parts: [
    [0, 0, 0, 8, 8, 6, 'pot'], [1, 1, 6, 6, 6, 5, 'paper'], [3, 0, 0, 2, 8, 6, 'fabric2']] },
  cat: { name: '고양이', cat: 'deco', size: [1, 1], tint: 'black', fx: 'zzz', parts: [
    [2, 3, 0, 4, 3, 3, 'black'], [0, 3, 0, 2, 3, 4, 'black'], [0, 3, 4, 1, 1, 1, 'black'], [0, 5, 4, 1, 1, 1, 'black'], [6, 4, 0, 1, 1, 4, 'black', 'sway']] },
  mailbox: { name: '우체통', cat: 'deco', size: [1, 1], tint: 'point', parts: [
    [3, 3, 0, 2, 2, 8, 'woodD'], [1, 2, 8, 6, 4, 4, 'point'], [7, 3, 9, 1, 1, 5, 'sub']] },
  easel: { name: '게시판', cat: 'deco', size: [1, 1], tint: 'paper', parts: [
    [1, 2, 0, 1, 1, 15, 'woodD'], [6, 2, 0, 1, 1, 15, 'woodD'], [0, 3, 5, 8, 1, 10, 'paper'], [2, 4, 9, 4, 1, 4, 'sub'], [1, 4, 6, 3, 1, 2, 'point']] },
  mug: { name: '머그컵', cat: 'deco', kind: 'small', size: [1, 1], tint: 'white', fx: 'steam', steam: [4, 4, 3], parts: [
    [3, 3, 0, 2, 2, 3, 'white'], [5, 4, 1, 1, 1, 1, 'white']] },
  books: { name: '책 더미', cat: 'deco', kind: 'small', size: [1, 1], tint: 'point', parts: [
    [1, 1, 0, 6, 5, 1, 'fabric'], [2, 1, 1, 5, 5, 1, 'point'], [1, 2, 2, 6, 4, 1, 'sub']] },

  // ---- 벽 ----
  window: { name: '창문', cat: 'wall', wall: 16, tint: 'white', parts: [
    [0, 0, 0, 16, 1, 14, 'white'], [1, 1, 1, 6, 1, 12, 'glass'], [9, 1, 1, 6, 1, 12, 'glass'], [0, 1, 0, 16, 2, 1, 'white']] },
  poster: { name: '액자', cat: 'wall', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 11, 'woodD'], [1, 1, 1, 6, 1, 9, 'point'], [2, 2, 3, 4, 1, 4, 'sub']] },
  clock: { name: '시계', cat: 'wall', wall: 6, tint: 'white', parts: [
    [0, 0, 0, 6, 1, 6, 'white'], [2, 1, 2, 1, 1, 3, 'black'], [3, 1, 2, 2, 1, 1, 'black']] },
  shelf: { name: '벽 선반', cat: 'wall', wall: 16, tint: 'wood', parts: [
    [0, 0, 0, 16, 4, 1, 'wood'], [2, 0, 1, 3, 3, 3, 'leaf'], [7, 0, 1, 1, 3, 5, 'fabric'], [8, 0, 1, 1, 3, 4, 'point'], [9, 0, 1, 1, 3, 5, 'sub'], [12, 1, 1, 2, 2, 2, 'white']] },
  calendar: { name: '달력', cat: 'wall', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 10, 'paper'], [0, 1, 7, 8, 1, 3, 'point'], [1, 1, 1, 1, 1, 1, 'black'], [3, 1, 1, 1, 1, 1, 'black'], [5, 1, 3, 1, 1, 1, 'sub'], [1, 1, 3, 1, 1, 1, 'black'], [3, 1, 5, 1, 1, 1, 'black']] },
  walllamp: { name: '벽 조명', cat: 'wall', wall: 6, tint: 'light', parts: [
    [2, 0, 4, 2, 2, 2, 'metal'], [1, 2, 2, 4, 3, 3, 'light', 'glow']] }
};
