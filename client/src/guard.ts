/**
 * 저장하지 않은 내용 지키기: 편집 화면이 '고친 것 있음'을 걸어 두면, 창 닫기 · Esc · 뒤로 가기 · 페이지 떠나기 전에 물어봄
 * - guard.set(이름, 문구) 로 걸고 guard.set(이름, null) 로 풂 (팩 화면은 window.ORApp.guard)
 * - guard.ok(): 걸린 게 없으면 true, 있으면 물어보고 '닫기'를 고르면 모두 풀고 true
 */
const held = new Map<string, string>();

export const guard = {
  set(key: string, msg: string | null) { if (msg) held.set(key, msg); else held.delete(key); },
  active() { return held.size > 0; },
  ok(): boolean {
    if (!held.size) return true;
    const msg = [...held.values()][0];
    if (!window.confirm(msg + '\n저장하지 않고 닫으시겠습니까?')) return false;
    held.clear();
    return true;
  },
};

addEventListener('beforeunload', (e) => {
  if (!held.size) return;
  e.preventDefault();
  e.returnValue = '';
});
