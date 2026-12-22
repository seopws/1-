import { Check, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LIMITS } from '../../shared/constants';
import type { TodayResponse } from '../../shared/types';
import { InstallHint } from '../components/InstallHint';
import { SettingsSheet } from '../components/SettingsSheet';
import { Button, Card, ErrorCard, LoadingCards, PageHeader, SectionTitle } from '../components/ui';
import { WeekSteps } from '../components/WeekSteps';
import { useAction, useResource } from '../hooks/useRequest';
import { useToday } from '../hooks/useToday';
import { api } from '../lib/api';
import { formatDay } from '../lib/format';

export function TodayPage() {
  const date = useToday();
  const session = useResource('session', api.session);
  const today = useResource(date, () => api.today(date));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const nickname = session.data?.nickname ?? null;

  return (
    <div className="px-5 pb-10">
      <PageHeader
        title={
          <>
            {nickname && `${nickname}님, `}오늘은
            <br />
            이것 하나면 돼요
          </>
        }
        description={formatDay(date)}
        action={
          <button
            type="button"
            aria-label="설정"
            onClick={() => setSettingsOpen(true)}
            className="-mr-2.5 grid size-11 shrink-0 place-items-center text-slate"
          >
            <Settings size={22} aria-hidden />
          </button>
        }
      />

      {today.data ? (
        <>
          {today.error && (
            <div className="mb-3">
              <ErrorCard error={today.error} onRetry={today.reload} />
            </div>
          )}
          <MissionCard key={date} date={date} today={today.data} onChange={today.reload} />
          <div className="mt-3">
            <WeekSteps today={today.data} />
          </div>
          <InstallHint />
          <RecentLogs today={today.data} />
        </>
      ) : today.error ? (
        <ErrorCard error={today.error} onRetry={today.reload} />
      ) : (
        <LoadingCards count={2} label="오늘의 미션을 가져오고 있어요." />
      )}

      {settingsOpen && (
        <SettingsSheet
          nickname={nickname}
          onNickname={(next) => session.setData((data) => ({ ...data, nickname: next }))}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

function MissionCard({
  date,
  today,
  onChange,
}: {
  date: string;
  today: TodayResponse;
  onChange: () => Promise<void>;
}) {
  const { mission, log } = today;
  const savedReflection = log?.reflection ?? '';
  const [reflection, setReflection] = useState(savedReflection);
  useEffect(() => setReflection(savedReflection), [savedReflection]);

  const save = useAction(async (text: string) => {
    await api.saveMission(date, text);
    await onChange();
  });
  const undo = useAction(async () => {
    await api.undoMission(date);
    await onChange();
  });
  const error = save.error ?? undo.error;
  const pending = save.pending || undo.pending;

  return (
    <Card>
      <p className="text-[14px] font-semibold text-sage">{mission.category}</p>
      <h2 className="mt-1.5 text-[21px] leading-[1.4] font-bold tracking-[-0.02em]">{mission.title}</h2>
      <p className="mt-3 text-[15px] leading-relaxed text-slate">{mission.tip}</p>

      {!log ? (
        <Button className="mt-6 w-full" disabled={pending} onClick={() => save.run('')}>
          해 봤어요
        </Button>
      ) : (
        <div className="mt-5 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-sage">
              <span className="grid size-6 place-items-center rounded-full bg-sage text-white">
                <Check size={15} strokeWidth={3} aria-hidden />
              </span>
              오늘 한 걸음 했어요
            </p>
            {!savedReflection && (
              <Button
                variant="quiet"
                className="-mr-3 min-h-11 px-3 text-[14px] font-medium"
                disabled={pending}
                onClick={() => undo.run()}
              >
                되돌리기
              </Button>
            )}
          </div>
          <form
            className="mt-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save.run(reflection);
            }}
          >
            <label htmlFor="reflection" className="text-[14px] text-slate">
              한 줄 소감 (안 적어도 돼요)
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="reflection"
                value={reflection}
                maxLength={LIMITS.reflection}
                placeholder="생각보다 별일 아니었다"
                autoComplete="off"
                onChange={(event) => setReflection(event.target.value)}
                className="h-12 w-full min-w-0 rounded-xl border border-line bg-paper px-4 text-base placeholder:text-slate/75 focus:border-sage focus:outline-none"
              />
              <Button
                type="submit"
                variant="secondary"
                className="shrink-0"
                disabled={pending || reflection.trim() === savedReflection}
              >
                {savedReflection && reflection.trim() === savedReflection ? '저장됨' : '저장'}
              </Button>
            </div>
          </form>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[14px] leading-relaxed">
          {error.message}
        </p>
      )}
    </Card>
  );
}

function RecentLogs({ today }: { today: TodayResponse }) {
  if (today.recent.length === 0) return null;
  return (
    <section>
      <SectionTitle>지난 걸음</SectionTitle>
      <ul className="divide-y divide-line border-y border-line">
        {today.recent.map((log) => (
          <li key={log.date} className="py-4">
            <p className="text-[13px] text-slate">{formatDay(log.date)}</p>
            <p className="mt-0.5 text-[15px] font-semibold">{log.title}</p>
            {log.reflection && <p className="mt-1 text-[15px] leading-relaxed text-slate">{log.reflection}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
