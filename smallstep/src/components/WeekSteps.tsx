import { Check } from 'lucide-react';
import { WEEKLY_GOAL } from '../../shared/constants';
import type { TodayResponse } from '../../shared/types';
import { formatWeekday } from '../lib/format';

function message(weekDone: number): string {
  if (weekDone === 0) return `일주일에 ${WEEKLY_GOAL}번이면 충분해요. 쉬는 날은 세지 않아요.`;
  if (weekDone < WEEKLY_GOAL) return `이번 주는 ${WEEKLY_GOAL - weekDone}번 더 하면 충분해요.`;
  return '이번 주는 충분히 했어요. 나머지는 덤이에요.';
}

/** 이번 주 기록을 월요일부터 올라가는 일곱 계단으로 보여 준다. */
export function WeekSteps({ today }: { today: TodayResponse }) {
  return (
    <section aria-label="이번 주 기록" className="rounded-2xl border border-line bg-card p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">이번 주</h2>
        <p className="text-[15px] font-semibold text-sage tabular-nums">
          {WEEKLY_GOAL}번 중 {today.weekDone}번 · {today.weekRate}%
        </p>
      </div>

      <ol className="mt-5 flex items-end">
        {today.week.map((day, index) => (
          <li key={day.date} className="flex-1 text-center">
            <div
              style={{ height: 20 + index * 7 }}
              className={`flex justify-center border-t-2 pt-1 ${
                day.done ? 'border-sage bg-sage-soft text-sage' : 'border-line bg-paper'
              }`}
            >
              {day.done && <Check size={14} strokeWidth={3} aria-hidden />}
            </div>
            <span
              className={`mt-2 block text-[13px] ${
                day.date === today.date ? 'font-bold text-ink' : 'text-slate'
              }`}
            >
              {formatWeekday(day.date)}
              <span className="sr-only">{day.done ? ' 완료' : ' 기록 없음'}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="mt-4 text-[14px] leading-relaxed text-slate">
        {message(today.weekDone)}
        {today.streak >= 2 && ` 지금 ${today.streak}일째 이어지고 있어요.`}
      </p>
    </section>
  );
}
