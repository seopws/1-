import { useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '../lib/storage';
import { Button, Card, PageHeader } from './ui';

const KEY = 'smallstep.aiConsent';

/**
 * Gemini API 약관이 만 18세 이상을 요구하고, 입력한 글이 외부로 나가므로 AI 기능 앞에서 한 번만 확인한다.
 */
export function useAiConsent(): [boolean, () => void] {
  const [agreed, setAgreed] = useState(() => readStorage(KEY) === 'yes');
  const agree = () => {
    writeStorage(KEY, 'yes');
    setAgreed(true);
  };
  return [agreed, agree];
}

export function AiConsent({ onAgree }: { onAgree: () => void }): ReactNode {
  return (
    <div className="px-5 pb-10">
      <PageHeader title="시작하기 전에 한 번만 확인할게요" />
      <Card>
        <ul className="space-y-4 text-[15px] leading-relaxed">
          <li>
            <strong className="block font-semibold">적은 내용은 Google Gemini로 전송돼요</strong>
            <span className="text-slate">
              연습, 시그널, 다듬기에 적은 글만 답을 만드는 데 쓰여요. 노트와 미션 소감은 보내지 않아요.
            </span>
          </li>
          <li>
            <strong className="block font-semibold">이름과 연락처는 빼고 적어 주세요</strong>
            <span className="text-slate">상대의 실명, 학번, 전화번호는 없어도 충분해요.</span>
          </li>
          <li>
            <strong className="block font-semibold">AI의 말은 참고용이에요</strong>
            <span className="text-slate">상대의 마음은 상대만 알아요. 판단은 직접 해 주세요.</span>
          </li>
        </ul>
        <Button className="mt-6 w-full" onClick={onAgree}>
          만 18세 이상이고, 동의해요
        </Button>
      </Card>
    </div>
  );
}
