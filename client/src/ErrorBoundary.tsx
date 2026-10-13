import { Component, type ReactNode } from 'react';

/** 창 하나의 화면에서 오류가 나도 앱 전체(홈·다른 창)가 멈추지 않게: 그 창에만 안내 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error(err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="as-page">
        <p className="flash"><i className="ph ph-warning" /> 화면을 표시하지 못했습니다. 닫았다가 다시 열어 주십시오.</p>
        <button type="button" className="ghost" onClick={() => this.setState({ err: null })}><i className="ph ph-arrow-clockwise" />다시 그리기</button>
      </div>
    );
  }
}
