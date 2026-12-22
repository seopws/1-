import { X } from 'lucide-react';
import { useState } from 'react';
import { readStorage, writeStorage } from '../lib/storage';

const KEY = 'smallstep.installHintClosed';

function isIosBrowser(): boolean {
  const isIos =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}

/** iOS에는 설치 버튼이 없어 방법을 글로 알려 준다. */
export function InstallHint() {
  const [visible, setVisible] = useState(() => isIosBrowser() && readStorage(KEY) !== 'yes');
  if (!visible) return null;
  return (
    <aside className="mt-3 flex items-start gap-2 rounded-2xl border border-line py-3 pr-2 pl-5">
      <p className="flex-1 py-1 text-[14px] leading-relaxed text-slate">
        Safari의 공유 버튼에서 <strong className="font-semibold text-ink">홈 화면에 추가</strong>를 누르면 앱처럼 쓸 수
        있어요. 기록은 따로 시작되니, 이어 쓰려면 설정에서 기록 코드를 옮겨 주세요.
      </p>
      <button
        type="button"
        aria-label="안내 닫기"
        onClick={() => {
          writeStorage(KEY, 'yes');
          setVisible(false);
        }}
        className="grid size-11 shrink-0 place-items-center text-slate"
      >
        <X size={18} aria-hidden />
      </button>
    </aside>
  );
}
