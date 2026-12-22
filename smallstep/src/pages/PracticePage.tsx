import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { PERSONAS, SCENARIOS, type PersonaId, type ScenarioId } from '../../shared/constants';
import { Button, ErrorCard, PageHeader, SectionTitle, Skeleton } from '../components/ui';
import { useAction, useResource } from '../hooks/useRequest';
import { api } from '../lib/api';
import { formatMoment } from '../lib/format';
import { hrefFor, navigate } from '../lib/router';
import { PracticeChat } from './PracticeChat';

export function PracticePage({ threadId }: { threadId: string | null }) {
  return threadId ? <PracticeChat key={threadId} threadId={threadId} /> : <PracticeSetup />;
}

const optionStyle =
  'flex min-h-14 cursor-pointer items-center gap-3 px-5 py-3 transition-colors has-checked:bg-sage-soft has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-sage';

function RadioMark() {
  return (
    <span
      aria-hidden
      className="size-5 shrink-0 rounded-full border-2 border-slate/50 bg-card peer-checked:border-6 peer-checked:border-sage"
    />
  );
}

function PracticeSetup() {
  const [scenario, setScenario] = useState<ScenarioId>(SCENARIOS[0].id);
  const [persona, setPersona] = useState<PersonaId>(PERSONAS[0].id);
  const start = useAction(async () => {
    const thread = await api.createThread(scenario, persona);
    navigate('practice', thread.id);
  });

  return (
    <div className="px-5 pb-10">
      <PageHeader title="대화 연습" description="실수해도 괜찮은 자리예요. 편하게 말해 보세요." />

      <fieldset>
        <legend className="mb-3 text-[17px] font-bold">어떤 상황인가요?</legend>
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {SCENARIOS.map((item) => (
            <label key={item.id} className={optionStyle}>
              <input
                type="radio"
                name="scenario"
                className="peer sr-only"
                checked={scenario === item.id}
                onChange={() => setScenario(item.id)}
              />
              <RadioMark />
              <span className="text-[15px] peer-checked:font-semibold">{item.title}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-8">
        <legend className="mb-3 text-[17px] font-bold">상대는 어떤 사람인가요?</legend>
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {PERSONAS.map((item) => (
            <label key={item.id} className={optionStyle}>
              <input
                type="radio"
                name="persona"
                className="peer sr-only"
                checked={persona === item.id}
                onChange={() => setPersona(item.id)}
              />
              <RadioMark />
              <span className="text-[15px] peer-checked:font-semibold">
                {item.label}
                <span className="block text-[14px] font-normal text-slate">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button className="mt-6 w-full" disabled={start.pending} onClick={() => start.run()}>
        {start.pending ? '자리를 준비하고 있어요' : '연습 시작'}
      </Button>
      {start.error && (
        <div className="mt-3">
          <ErrorCard error={start.error} onRetry={() => start.run()} />
        </div>
      )}

      <PastThreads />
    </div>
  );
}

function PastThreads() {
  const threads = useResource('threads', api.threads);
  if (threads.error) {
    return (
      <div className="mt-9">
        <ErrorCard error={threads.error} onRetry={threads.reload} />
      </div>
    );
  }
  if (!threads.data) return <Skeleton className="mt-9 h-16 w-full" />;
  if (threads.data.length === 0) return null;
  return (
    <section>
      <SectionTitle>지난 연습</SectionTitle>
      <ul className="divide-y divide-line border-y border-line">
        {threads.data.map((thread) => (
          <li key={thread.id}>
            <a href={hrefFor('practice', thread.id)} className="flex min-h-16 items-center gap-3 py-3">
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">
                  {SCENARIOS.find((item) => item.id === thread.scenario)?.title}
                </span>
                <span className="block text-[14px] text-slate">
                  {formatMoment(thread.createdAt)} · {thread.status === 'active' ? '진행 중' : '마침'}
                </span>
              </span>
              <ChevronRight size={18} className="text-slate" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
