/* 원룸 가구 분류. 가구 그림은 관리자 > 메인 화면 > 가구 그림 올리기 (또는 assets/packs 의 에셋 팩)로만 넣음.
   (예전에 코드로 그린 기본 가구는 빠짐 — 놓여 있던 것은 화면에서 사라지고 저장하면 지워짐) */
window.ROOM_CATS = [
  { id: 'floor', name: '바닥재', icon: 'square-half' },
  { id: 'bed', name: '침대', icon: 'bed' },
  { id: 'desk', name: '책상·테이블', icon: 'desk' },
  { id: 'seat', name: '의자·소파', icon: 'armchair' },
  { id: 'storage', name: '수납', icon: 'books' },
  { id: 'device', name: '가전·조명', icon: 'lamp' },
  { id: 'deco', name: '소품', icon: 'plant' },
  { id: 'stair', name: '계단', icon: 'stairs' },
  { id: 'wall', name: '벽', icon: 'frame-corners' }
];
window.ROOM_MODELS = {};
