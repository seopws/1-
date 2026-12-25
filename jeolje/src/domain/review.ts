import { addDays, diffDays, monthOf, lastDayOfMonth, weekday, type ISODate } from './date';
import { avgWeight, dayTarget, kcalAdvice, latestMeasure, type KcalAdvice } from './nutrition';
import { phaseAt, phaseEnd } from './phases';
import { LIFTS, timeline, weekContext, weekPlan, weekSessions, type Lift, type Load, type ProgramState, type WeekContext } from './program';
import { weekStatus, type WeekStatus } from './tasks';
import { weeklyLesions } from './skin';
import { liftResult, type LiftResult } from './strength';
import type { MealLog, Phase, SkinLog } from './types';

export interface LiftReview { lift: Lift; result: LiftResult; done: Load | null; next: Load | null; change: number }
export interface WeekReview {
  weekStart: ISODate;
  ctx: WeekContext;
  weight: { now: number | null; before: number | null };
  lifts: LiftReview[];
  skin: { now: number | null; before: number | null };
  kcal: { current: number; advice: KcalAdvice };
  workouts: { done: number; required: number };
  status: WeekStatus;
  /** 이번 주로 구간이 끝난다 */
  lastWeek: boolean;
}

export function weekReview(s: ProgramState, meals: readonly MealLog[], skin: readonly SkinLog[], weekStart: ISODate, hold: Lift[] = []): WeekReview | null {
  const sunday = addDays(weekStart, 6);
  const withHold: ProgramState = hold.length
    ? { ...s, reviews: [...s.reviews.filter((r) => r.weekStart !== weekStart), { weekStart, approvedAt: s.today, kcalBefore: 0, kcalAfter: 0, holdLifts: hold }] }
    : s;
  const ctx = weekContext(s, weekStart);
  if (!ctx) return null;
  const { phase } = ctx.pos;
  const plan = s.plans.find((p) => p.id === phase.id);
  const nextStart = addDays(weekStart, 7);
  const next = weekContext(withHold, nextStart, timeline(withHold));
  const lastWeek = phaseEnd(phase) === sunday;

  const lifts = LIFTS.map((lift): LiftReview => {
    const log = s.workouts.filter((w) => w.date >= weekStart && w.date <= sunday).flatMap((w) => w.exercises).find((x) => x.exerciseId === lift && x.role === 'main');
    const same = next && next.pos.phase.id === phase.id && phase.kind === 'vacation';
    return { lift, result: liftResult(log), done: ctx.main[lift], next: next?.main[lift] ?? null, change: same ? next.offset[lift] - ctx.offset[lift] : 0 };
  });

  const target = plan ? dayTarget(plan, phase, sunday) : null;
  const span = target?.mode === 'bulk' ? 28 : 14;
  const lastChange = s.reviews.filter((r) => r.kcalAfter !== r.kcalBefore).map((r) => r.approvedAt).sort().pop();
  const segment = [...phase.nutrition].reverse().find((n) => ctx.pos.week >= n.fromWeek)?.fromWeek ?? 1;
  const since = [addDays(phase.startDate, (segment - 1) * 7), ...(lastChange ? [lastChange] : [])].map((d) => diffDays(d, sunday));
  const waistNow = latestMeasure(s.dailyLogs, 'waistCm', sunday, addDays(sunday, -13));
  const waistBefore = target?.mode === 'bulk'
    ? latestMeasure(s.dailyLogs, 'waistCm', addDays(phase.startDate, 13), addDays(phase.startDate, -14))
    : latestMeasure(s.dailyLogs, 'waistCm', addDays(sunday, -14), addDays(sunday, -34));
  const lesions = weeklyLesions(skin);
  const required = weekSessions(s, phase, ctx.exam).required;

  return {
    weekStart, ctx, lifts, lastWeek,
    weight: { now: avgWeight(s.dailyLogs, sunday), before: avgWeight(s.dailyLogs, addDays(sunday, -7)) },
    skin: { now: lesions.find((w) => w.week === weekStart)?.avg ?? null, before: lesions.find((w) => w.week === addDays(weekStart, -7))?.avg ?? null },
    kcal: {
      current: target?.kcal ?? 0,
      advice: lastWeek || !target
        ? { change: 0, toMaintenance: false, weeklyChange: null, reason: '다음 구간을 시작할 때 체중으로 다시 계산합니다.' }
        : kcalAdvice({
          mode: target.mode, currentKcal: target.kcal, avgNow: avgWeight(s.dailyLogs, sunday), avgBefore: avgWeight(s.dailyLogs, addDays(sunday, -span)),
          waistNow: waistNow?.value ?? null, waistBefore: waistBefore?.value ?? null, daysSinceChange: Math.min(...since),
        }),
    },
    workouts: { done: weekPlan(s, ctx).done.length, required },
    status: weekStatus(s, meals, weekStart, required),
  };
}

/** 지금 띄울 주간 점검. 일요일 18시부터, 놓치면 다음 주 수요일까지 */
export function dueReview(s: ProgramState, hour: number): ISODate | null {
  const wd = weekday(s.today);
  const weekStart = wd === 6 && hour >= 18 ? addDays(s.today, -6) : wd <= 2 ? addDays(s.today, -wd - 7) : null;
  if (!weekStart || !phaseAt(s.phases, weekStart) || s.reviews.some((r) => r.weekStart === weekStart)) return null;
  const active = s.dailyLogs.some((d) => d.date >= weekStart && d.date <= addDays(weekStart, 6)) || s.workouts.some((w) => w.date >= weekStart && w.date <= addDays(weekStart, 6));
  return active ? weekStart : null;
}

/** 설정을 승인받을 구간. 지금 구간이 미승인이면 지금 구간, 마지막 주 일요일부터는 다음 구간 */
export function duePhase(s: ProgramState): Phase | null {
  const pos = phaseAt(s.phases, s.today);
  if (!pos) return null;
  const approved = (p: Phase) => !!s.plans.find((x) => x.id === p.id)?.approvedAt;
  if (!approved(pos.phase)) return pos.phase;
  const next = s.phases[pos.index + 1];
  return next && !approved(next) && s.today === phaseEnd(pos.phase) ? next : null;
}

/** 월간 리포트를 보여줄 달. 말일이면 이번 달, 1~5일이면 지난달 */
export function dueMonth(s: ProgramState): string | null {
  const month = monthOf(s.today);
  const day = Number(s.today.slice(8));
  const target = s.today === lastDayOfMonth(month) ? month : day <= 5 ? monthOf(addDays(`${month}-01`, -1)) : null;
  if (!target || s.settings.dismissed.includes(`month:${target}`)) return null;
  return s.dailyLogs.some((d) => monthOf(d.date) === target) || s.workouts.some((w) => monthOf(w.date) === target) ? target : null;
}
