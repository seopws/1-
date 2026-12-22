import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { LIMITS } from '../../shared/constants';
import type { PolishResponse } from '../../shared/types';
import { Button, Card, CopyButton, ErrorCard, LoadingCards, PageHeader, TextArea } from '../components/ui';
import { useAction } from '../hooks/useRequest';
import { api } from '../lib/api';

const TONE_HINTS = {
  담백형: '군더더기를 덜었어요',
  친근형: '내 얘기를 한 스푼 더했어요',
  여유형: '미루거나 거절하기 쉬워요',
};

export function PolishPage() {
  const [draft, setDraft] = useState('');
  const [result, setResult] = useState<PolishResponse | null>(null);
  const polish = useAction(async (text: string) => {
    setResult(null);
    setResult(await api.polish(text));
  });

  return (
    <div className="px-5 pb-10">
      <PageHeader title="멘트 다듬기" description="하려던 말은 그대로 두고, 무게만 조금 덜어요." />

      <Card>
        <TextArea
          label="보내려는 카톡·DM"
          value={draft}
          onChange={setDraft}
          maxLength={LIMITS.polishMax}
          placeholder="죄송한데 혹시 바쁘지 않으시면 이번 주에 밥 한번 드실 수 있을까요? 안 되면 정말 괜찮아요ㅠㅠ"
          hint="초안은 저장하지 않아요."
        />
        <Button
          className="mt-4 w-full"
          disabled={polish.pending || draft.trim().length < LIMITS.polishMin}
          onClick={() => polish.run(draft)}
        >
          세 가지로 다듬기
        </Button>
      </Card>

      <div className="mt-6">
        {polish.pending && <LoadingCards count={3} label="부담스러운 부분을 덜어 내고 있어요." />}
        {polish.error && (
          <ErrorCard error={polish.error} onRetry={() => polish.run(draft)}>
            <p className="mt-4 text-[15px] font-semibold">그동안 직접 확인해 볼 수 있어요</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[15px] leading-relaxed text-slate">
              <li>잘못한 일이 없는데 사과로 시작하지 않았나요?</li>
              <li>질문이 두 개 이상이면 하나만 남겨 보세요.</li>
              <li>“바쁘면 다음에 봐요”처럼 거절할 자리가 있나요?</li>
            </ul>
          </ErrorCard>
        )}
        {result && (
          <ul className="space-y-3">
            {result.versions.map((version) => (
              <li key={version.tone}>
                <Card>
                  <div className="-mr-2.5 flex items-center justify-between">
                    <h2 className="text-[15px]">
                      <span className="font-bold">{version.tone}</span>
                      <span className="ml-2 text-[14px] text-slate">{TONE_HINTS[version.tone]}</span>
                    </h2>
                    <CopyButton text={version.text} />
                  </div>
                  <p className="mt-1 text-[17px] leading-relaxed whitespace-pre-wrap">{version.text}</p>
                  <p className="mt-3 border-t border-line pt-3 text-[14px] leading-relaxed text-slate">
                    {version.note}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FollowUps tailored={result?.followUps ?? null} />
    </div>
  );
}

const FOLLOW_UPS = {
  groupRedirect: ['좋아요, 다 같이 보면 더 편하죠. 날짜 정해지면 알려 주세요.', '오 좋네요. 그럼 그때 봐요!'],
  declined: [
    '네, 알겠어요. 편하게 말해 줘서 고마워요. 수업 때 봐요!',
    '괜찮아요. 그럼 전 혼자라도 다녀와서 후기 들려줄게요ㅎㅎ',
  ],
};

function FollowUps({ tailored }: { tailored: PolishResponse['followUps'] | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section className="mt-6 rounded-2xl border border-line bg-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-2xl p-5 text-left"
      >
        <span className="flex-1 text-[15px] leading-relaxed font-semibold">
          상대가 단체 자리로 돌리거나 거절했을 때, 자존심을 지키면서 자연스럽게 넘어가는 후속 멘트
        </span>
        <ChevronDown
          size={20}
          className={`shrink-0 text-slate transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      <div id={panelId} hidden={!open} className="border-t border-line px-5 pt-5 pb-5">
        <FollowUpGroup
          title="단체 자리로 돌렸을 때"
          tailored={tailored?.groupRedirect}
          examples={FOLLOW_UPS.groupRedirect}
        />
        <FollowUpGroup title="거절했을 때" tailored={tailored?.declined} examples={FOLLOW_UPS.declined} />
        <p className="mt-5 text-[14px] leading-relaxed text-slate">
          이유는 묻지 않는 편이 좋아요. 한 번 가볍게 받고 나면 다음에 마주쳤을 때 서로 편해요.
        </p>
      </div>
    </section>
  );
}

function FollowUpGroup({
  title,
  tailored,
  examples,
}: {
  title: string;
  tailored: string | undefined;
  examples: string[];
}) {
  return (
    <div className="not-first:mt-6">
      <h3 className="text-[14px] font-semibold text-sage">{title}</h3>
      <ul className="mt-2 space-y-2">
        {tailored && <FollowUp text={tailored} label="이번 초안에 맞춘 멘트" />}
        {examples.map((example) => (
          <FollowUp key={example} text={example} />
        ))}
      </ul>
    </div>
  );
}

function FollowUp({ text, label }: { text: string; label?: string }) {
  return (
    <li className={`flex items-center gap-2 rounded-xl py-2 pr-1 pl-4 ${label ? 'bg-sage-soft' : 'bg-paper'}`}>
      <p className="flex-1 py-1 text-[15px] leading-relaxed">
        {label && <span className="block text-[13px] font-semibold text-sage">{label}</span>}
        {text}
      </p>
      <CopyButton text={text} />
    </li>
  );
}
