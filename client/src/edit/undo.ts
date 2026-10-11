/** 되돌리기 · 다시 하기 (편집기 공용). 상태는 문자열(JSON) 한 장으로 저장
 *  push(key): 고치기 직전에 부름. 같은 key 를 잇달아 부르면(끌기 · 슬라이더 · 글자 입력) 한 번으로 묶음
 *  prev 를 주면 지금 상태 대신 그것을 저장 (값이 이미 바뀐 뒤에 알게 되는 입력 칸) */
export class Undo<S> {
  private past: S[] = [];
  private future: S[] = [];
  private key = '';
  private t = 0;
  constructor(private get: () => S, private set: (s: S) => void, private max = 100) {}

  push(key = '', prev?: S) {
    const now = Date.now(), s = prev === undefined ? this.get() : prev;
    if (key && key === this.key && now - this.t < 1500) { this.t = now; return; }
    this.key = key; this.t = now;
    if (this.past[this.past.length - 1] === s) return;   // 바뀐 것 없이 또 부름
    this.past.push(s);
    if (this.past.length > this.max) this.past.shift();
    this.future = [];
  }
  back() {
    const cur = this.get();
    let s = this.past.pop();
    while (s !== undefined && s === cur) s = this.past.pop();
    if (s === undefined) return false;
    this.future.push(cur); this.key = '';
    this.set(s);
    return true;
  }
  fwd() {
    const s = this.future.pop();
    if (s === undefined) return false;
    this.past.push(this.get()); this.key = '';
    this.set(s);
    return true;
  }
  get canBack() { return this.past.length > 0; }
  get canFwd() { return this.future.length > 0; }
}
