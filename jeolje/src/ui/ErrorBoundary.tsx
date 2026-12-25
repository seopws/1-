import { Component, type ReactNode } from 'react';
import { exportJson } from '../data/backup';
import { todayISO } from '../domain/date';
import { Button, Section } from './kit';
import { saveFile } from './platform';

/** 한 화면에서 오류가 나도 나머지 탭과 기록 내보내기는 쓸 수 있게 한다. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Section title="이 화면을 열지 못했습니다">
        <p className="text-sub">기록은 그대로 남아 있습니다. 다시 열어 보고, 계속되면 기록을 먼저 내보내세요.</p>
        <p className="mt-2 text-sm text-sub">{this.state.error.message}</p>
        <div className="mt-4 grid gap-2">
          <Button variant="primary" onClick={() => location.reload()}>다시 열기</Button>
          <Button onClick={() => void exportJson().then((f) => saveFile(`jeolje-${todayISO()}.json`, JSON.stringify(f), 'application/json'))}>기록 내보내기 (JSON)</Button>
        </div>
      </Section>
    );
  }
}
