import { Button, Icon } from '../ui/kit';
import { isInApp, isIOS, useInstallPrompt } from '../ui/platform';

/** 폰 브라우저로 열었을 때 기록 화면보다 먼저 보여준다. */
export function Install({ onSkip }: { onSkip: () => void }) {
  const install = useInstallPrompt();
  const steps = isInApp
    ? [isIOS ? '화면 구석의 메뉴에서 ‘Safari로 열기’를 누릅니다.' : '화면 구석의 메뉴에서 ‘다른 브라우저로 열기’를 누릅니다.', '열린 화면에서 안내를 따라 홈 화면에 추가합니다.']
    : isIOS
      ? ['Safari 아래쪽(또는 메뉴 안)의 공유 버튼을 누릅니다.', '목록을 내려 ‘홈 화면에 추가’를 누릅니다.', '오른쪽 위 ‘추가’를 누르고, 홈 화면의 절제 아이콘으로 엽니다.']
      : ['Chrome 오른쪽 위 메뉴(점 세 개)를 누릅니다.', '‘홈 화면에 추가’ 또는 ‘앱 설치’를 누릅니다.', '홈 화면의 절제 아이콘으로 엽니다.'];
  return (
    <main className="safe-top mx-auto flex min-h-dvh max-w-md flex-col px-6">
      <img src="/icon-192.png" alt="" className="mt-12 size-20 rounded-[18px]" />
      <h1 className="mt-6 text-3xl font-extrabold">절제를 홈 화면에 추가하세요</h1>
      <p className="mt-3 text-sub">브라우저에 적은 기록은 홈 화면 앱으로 옮겨지지 않습니다. 추가한 뒤에 기록을 시작하세요.</p>
      <ol className="mt-8 space-y-5">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-semibold text-on-accent">{i + 1}</span>
            <span className="pt-0.5">{s}{isIOS && !isInApp && i === 0 && <Icon name="share" size={20} className="ml-1 inline align-[-3px] text-accent" />}</span>
          </li>
        ))}
      </ol>
      <div className="mt-auto space-y-2 py-6">
        {install && <Button variant="primary" big className="w-full" onClick={install}>앱 설치</Button>}
        <Button variant="quiet" className="w-full" onClick={onSkip}>설치하지 않고 이 브라우저에 기록하기</Button>
      </div>
    </main>
  );
}
