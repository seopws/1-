import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { LIMITS } from '../../shared/constants';
import type { SignalCheck, SignalResult } from '../../shared/types';
import {
  Button,
  Card,
  ConfirmButton,
  ErrorCard,
  FallbackNotice,
  LoadingCards,
  PageHeader,
  SectionTitle,
  TextArea,
} from '../components/ui';
import { useAction, useResource } from '../hooks/useRequest';
import { api } from '../lib/api';
import { formatMoment } from '../lib/format';

export function SignalPage() {
  const [text, setText] = useState('');
  const [latest, setLatest] = useState<SignalCheck | null>(null);
  const history = useResource('signals', api.signals);

  const check = useAction(async (input: string) => {
    setLatest(null);
    const result = await api.checkSignal(input);
    setLatest(result);
    if (result.id) history.setData((items) => [result, ...items]);
  });
  const remove = useAction(async (id: string) => {
    await api.deleteSignal(id);
    history.setData((items) => items.filter((item) => item.id !== id));
    setLatest((current) => (current?.id === id ? null : current));
  });

  const past = history.data?.filter((item) => item.id !== latest?.id) ?? [];

  return (
    <div className="px-5 pb-10">
      <PageHeader title="호감 시그널 체크" description="답을 정해 주지 않아요. 근거를 나눠서 같이 볼게요." />

      <Card>
        <TextArea
          label="상대의 말이나 행동"
          rows={6}
          value={text}
          onChange={setText}
          maxLength={LIMITS.signalMax}
          placeholder="지난주에 과제 얘기를 하다가 먼저 커피 마시자고 했어요. 그런데 카톡 답은 하루쯤 걸려요."
          hint="카톡을 붙여넣어도 돼요. 이름과 연락처는 지워 주세요."
        />
        <Button
          className="mt-4 w-full"
          disabled={check.pending || text.trim().length < LIMITS.signalMin}
          onClick={() => check.run(text)}
        >
          나눠서 보기
        </Button>
      </Card>

      <div className="mt-6">
        {check.pending && <LoadingCards count={4} label="근거를 양쪽으로 나눠 보고 있어요." />}
        {check.error && <ErrorCard error={check.error} onRetry={() => check.run(text)} />}
        {latest && !check.pending && (
          <div className="space-y-3">
            {latest.fallback && (
              <FallbackNotice onRetry={() => check.run(latest.inputText)}>
                AI 연결이 불안정해요. 아래는 적은 내용을 분석한 결과가 아니라 일반 기준이에요.
              </FallbackNotice>
            )}
            <SignalCards result={latest.result} />
          </div>
        )}
      </div>

      {history.error && (
        <div className="mt-9">
          <ErrorCard error={history.error} onRetry={history.reload} />
        </div>
      )}
      {past.length > 0 && (
        <section>
          <SectionTitle>지난 체크</SectionTitle>
          {remove.error && (
            <p role="alert" className="mb-2 text-[14px]">
              {remove.error.message}
            </p>
          )}
          <ul className="divide-y divide-line border-y border-line">
            {past.map((item) => (
              <PastCheck key={item.id} item={item} onDelete={() => remove.run(item.id!)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SignalCards({ result }: { result: SignalResult }) {
  return (
    <>
      <Card>
        <h3 className="text-[15px] font-bold">친절이나 예의로 볼 수 있는 근거</h3>
        <p className="mt-2 text-[15px] leading-relaxed">{result.friendly_probability_note}</p>
      </Card>
      <Card>
        <h3 className="text-[15px] font-bold">호감일 수 있는 근거</h3>
        <p className="mt-2 text-[15px] leading-relaxed">{result.romantic_signal_note}</p>
      </Card>
      <Card>
        <h3 className="text-[15px] font-bold">아직 단정하면 안 되는 것</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed marker:text-slate">
          {result.uncertain_points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </Card>
      <div className="rounded-2xl bg-sage p-5 text-white">
        <h3 className="text-[15px] font-bold">부담 없는 다음 한 걸음</h3>
        <p className="mt-2 text-[15px] leading-relaxed">{result.next_low_pressure_step}</p>
      </div>
    </>
  );
}

function PastCheck({ item, onDelete }: { item: SignalCheck; onDelete: () => Promise<unknown> }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">{item.inputText}</span>
            <span className="block text-[13px] text-slate">{formatMoment(item.createdAt)}</span>
          </span>
          <ChevronDown
            size={18}
            className="shrink-0 text-slate transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="space-y-3 pb-3">
          <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-slate">{item.inputText}</p>
          <SignalCards result={item.result} />
          <div className="flex justify-end">
            <ConfirmButton label="지우기" question="지울까요?" confirmLabel="지우기" onConfirm={onDelete} />
          </div>
        </div>
      </details>
    </li>
  );
}
