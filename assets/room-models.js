/* 원룸 기본 가구 — 상자(복셀) 묶음으로 정의.
   단위: 한 칸 = 8. 바닥 가구 parts = [x, y, z, 너비(x), 깊이(y), 높이(z), 재질, 효과?]
   x 는 오른쪽 아래로, y 는 왼쪽 아래로, z 는 위로. (0,0,0) = 가구 칸의 가장 안쪽 모서리.
   벽 가구(wall)는 [벽을 따라, 벽에서 튀어나온 정도, 높이, …] 순서.
   재질: wood woodD fabric fabric2 metal leaf pot glass light paper white black point sub screen
   tint: 관리자가 색을 바꿀 때 바뀌는 재질 */
window.ROOM_MODELS = {
  bed: { name: '침대', icon: 'bed', size: [2, 3], tint: 'fabric', fx: 'zzz', parts: [
    [0, 0, 0, 16, 2, 14, 'woodD'], [0, 2, 0, 16, 22, 4, 'woodD'], [1, 2, 4, 14, 21, 3, 'white'],
    [3, 3, 7, 10, 5, 2, 'fabric2'], [1, 10, 7, 14, 13, 1, 'fabric'], [1, 9, 7, 14, 1, 1, 'fabric2']] },
  desk: { name: '책상', icon: 'desk', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 2, 8, 10, 'woodD'], [14, 0, 0, 2, 8, 10, 'woodD'], [9, 1, 3, 5, 6, 7, 'wood'], [11, 7, 7, 1, 1, 1, 'metal'],
    [0, 0, 10, 16, 8, 2, 'wood']] },
  pc: { name: '컴퓨터', icon: 'desktop', size: [1, 1], tint: 'black', hint: '책상 위에 두려면 높이 12', parts: [
    [3, 2, 0, 2, 2, 2, 'black'], [1, 1, 2, 6, 2, 7, 'black'], [2, 3, 3, 4, 1, 5, 'screen', 'blink'], [1, 5, 0, 6, 2, 1, 'white']] },
  chair: { name: '의자', icon: 'chair', size: [1, 1], tint: 'fabric', parts: [
    [1, 1, 0, 1, 1, 5, 'woodD'], [6, 1, 0, 1, 1, 5, 'woodD'], [1, 6, 0, 1, 1, 5, 'woodD'], [6, 6, 0, 1, 1, 5, 'woodD'],
    [1, 1, 5, 6, 6, 1, 'wood'], [1, 1, 6, 6, 1, 7, 'wood'], [2, 2, 6, 4, 4, 1, 'fabric']] },
  bookshelf: { name: '책장', icon: 'books', size: [2, 1], tint: 'woodD', parts: [
    [1, 0, 0, 14, 1, 26, 'woodD'], [0, 0, 0, 1, 7, 26, 'woodD'], [15, 0, 0, 1, 7, 26, 'woodD'],
    [1, 1, 0, 14, 6, 1, 'wood'], [1, 1, 9, 14, 6, 1, 'wood'], [1, 1, 18, 14, 6, 1, 'wood'],
    [2, 1, 1, 2, 5, 7, 'fabric'], [4, 1, 1, 1, 5, 6, 'point'], [5, 1, 1, 2, 5, 7, 'sub'], [7, 1, 1, 1, 5, 5, 'leaf'],
    [9, 2, 1, 4, 4, 2, 'paper'], [9, 2, 3, 3, 4, 2, 'fabric'],
    [2, 1, 10, 1, 5, 6, 'sub'], [3, 1, 10, 2, 5, 7, 'fabric2'], [6, 1, 10, 1, 5, 7, 'point'], [7, 1, 10, 2, 5, 6, 'fabric'],
    [11, 1, 10, 1, 5, 7, 'leaf'], [12, 1, 10, 2, 5, 5, 'sub'],
    [2, 1, 19, 2, 5, 6, 'leaf'], [5, 1, 19, 1, 5, 7, 'fabric'], [6, 1, 19, 1, 5, 6, 'paper'], [9, 2, 19, 4, 4, 4, 'pot'], [13, 1, 19, 1, 5, 7, 'point'],
    [0, 0, 26, 16, 7, 1, 'woodD']] },
  plant: { name: '화분', icon: 'plant', size: [1, 1], tint: 'pot', parts: [
    [2, 2, 0, 4, 4, 5, 'pot'], [1, 1, 5, 6, 6, 3, 'leaf', 'sway'], [0, 3, 6, 1, 2, 2, 'leaf', 'sway'], [7, 2, 6, 1, 2, 3, 'leaf', 'sway'],
    [2, 2, 8, 4, 4, 3, 'leaf', 'sway'], [3, 3, 11, 2, 2, 3, 'leaf', 'sway']] },
  lamp: { name: '스탠드', icon: 'lamp', size: [1, 1], tint: 'light', parts: [
    [2, 2, 0, 4, 4, 1, 'metal'], [3, 3, 1, 2, 2, 15, 'metal'], [1, 1, 16, 6, 6, 5, 'light', 'glow']] },
  rug: { name: '러그', icon: 'square-half', size: [2, 2], tint: 'fabric', flat: true, parts: [
    [0, 0, 0, 16, 16, 1, 'fabric'], [2, 2, 1, 12, 12, 0, 'fabric2'], [4, 4, 1, 8, 8, 0, 'fabric'], [6, 6, 1, 4, 4, 0, 'sub']] },
  sofa: { name: '소파', icon: 'couch', size: [2, 1], tint: 'fabric', parts: [
    [0, 0, 0, 16, 3, 10, 'fabric'], [0, 3, 0, 16, 5, 4, 'fabric'], [0, 3, 4, 2, 5, 3, 'fabric'], [14, 3, 4, 2, 5, 3, 'fabric'],
    [2, 3, 4, 6, 5, 1, 'fabric2'], [8, 3, 4, 6, 5, 1, 'fabric2']] },
  wardrobe: { name: '옷장', icon: 'door', size: [2, 1], tint: 'wood', parts: [
    [0, 0, 0, 16, 7, 28, 'wood'], [0, 0, 28, 16, 7, 1, 'woodD'], [7, 7, 12, 1, 1, 4, 'metal'], [8, 7, 12, 1, 1, 4, 'metal'],
    [1, 7, 1, 6, 1, 1, 'woodD'], [9, 7, 1, 6, 1, 1, 'woodD']] },
  table: { name: '협탁', icon: 'coffee', size: [1, 1], tint: 'wood', fx: 'steam', parts: [
    [3, 3, 0, 2, 2, 6, 'woodD'], [1, 1, 6, 6, 6, 1, 'wood'], [2, 2, 7, 2, 2, 2, 'white'], [4, 3, 7, 3, 3, 1, 'point']] },
  tv: { name: 'TV', icon: 'television', size: [2, 1], tint: 'woodD', parts: [
    [0, 1, 0, 16, 6, 5, 'woodD'], [2, 2, 5, 12, 2, 9, 'black'], [3, 4, 6, 10, 1, 7, 'screen', 'blink']] },
  mailbox: { name: '우체통', icon: 'mailbox', size: [1, 1], tint: 'point', parts: [
    [3, 3, 0, 2, 2, 8, 'woodD'], [1, 2, 8, 6, 4, 4, 'point'], [7, 3, 9, 1, 1, 5, 'sub']] },
  easel: { name: '게시판', icon: 'presentation', size: [1, 1], tint: 'paper', parts: [
    [1, 2, 0, 1, 1, 15, 'woodD'], [6, 2, 0, 1, 1, 15, 'woodD'], [0, 3, 5, 8, 1, 10, 'paper'], [2, 4, 9, 4, 1, 4, 'sub'], [1, 4, 6, 3, 1, 2, 'point']] },
  cat: { name: '고양이', icon: 'cat', size: [1, 1], tint: 'black', fx: 'zzz', parts: [
    [2, 3, 0, 4, 3, 3, 'black'], [0, 3, 0, 2, 3, 4, 'black'], [0, 3, 4, 1, 1, 1, 'black'], [0, 5, 4, 1, 1, 1, 'black'], [6, 4, 0, 1, 1, 4, 'black', 'sway']] },
  boxes: { name: '상자', icon: 'package', size: [1, 1], tint: 'pot', parts: [
    [0, 0, 0, 8, 8, 6, 'pot'], [1, 1, 6, 6, 6, 5, 'paper'], [3, 0, 0, 2, 8, 6, 'fabric2']] },
  // ---- 벽 가구 ----
  window: { name: '창문', icon: 'frame-corners', wall: 16, tint: 'white', parts: [
    [0, 0, 0, 16, 1, 14, 'white'], [1, 1, 1, 6, 1, 12, 'glass'], [9, 1, 1, 6, 1, 12, 'glass'], [0, 1, 0, 16, 2, 1, 'white']] },
  poster: { name: '액자', icon: 'image-square', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 11, 'woodD'], [1, 1, 1, 6, 1, 9, 'point'], [2, 2, 3, 4, 1, 4, 'sub']] },
  clock: { name: '시계', icon: 'clock', wall: 6, tint: 'white', parts: [
    [0, 0, 0, 6, 1, 6, 'white'], [2, 1, 2, 1, 1, 3, 'black'], [3, 1, 2, 2, 1, 1, 'black']] },
  shelf: { name: '벽 선반', icon: 'rows', wall: 16, tint: 'wood', parts: [
    [0, 0, 0, 16, 4, 1, 'wood'], [2, 0, 1, 3, 3, 3, 'leaf'], [7, 0, 1, 1, 3, 5, 'fabric'], [8, 0, 1, 1, 3, 4, 'point'], [9, 0, 1, 1, 3, 5, 'sub'], [12, 1, 1, 2, 2, 2, 'white']] },
  calendar: { name: '달력', icon: 'calendar-blank', wall: 8, tint: 'point', parts: [
    [0, 0, 0, 8, 1, 10, 'paper'], [0, 1, 7, 8, 1, 3, 'point'], [1, 1, 1, 1, 1, 1, 'black'], [3, 1, 1, 1, 1, 1, 'black'], [5, 1, 3, 1, 1, 1, 'sub'], [1, 1, 3, 1, 1, 1, 'black'], [3, 1, 5, 1, 1, 1, 'black']] }
};
