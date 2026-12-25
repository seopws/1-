import { addDays, type ISODate } from './date';
import { dayTarget, sumMeals } from './nutrition';
import { phaseAt, phaseEnd } from './phases';
import { wasTrainingDay, type ProgramState } from './program';
import type { MealLog } from './types';

/**
 * 테스토스테론 게이지 (0~100). 실제 호르몬 수치가 아니라 기록으로 계산하는 동기부여 점수다.
 * 자정마다 DECAY만큼 떨어지고, 그날 한 만큼 충전된다. 저장하지 않고 항상 기록에서 다시 계산한다.
 */
export const START_LEVEL = 50;
export const DECAY = 14;
export const CHARGE = { workout: 16, cardio: 2, rest: 14, protein: 4, kcal: 3, sleep: 3, shortSleep: -4, underEat: -4 } as const;
export type ChargeKey = keyof typeof CHARGE;

export const CHARGE_KO: Record<ChargeKey, string> = {
  workout: '운동 완료', cardio: '유산소', rest: '계획한 휴식', protein: '단백질 목표', kcal: '열량 목표 ±200kcal', sleep: '7시간 이상 수면',
  shortSleep: '6시간 미만 수면', underEat: '목표보다 500kcal 넘게 적게 먹음',
};

export const STAGES = [
  { from: 80, name: '최고조' },
  { from: 60, name: '높음' },
  { from: 40, name: '보통' },
  { from: 20, name: '낮음' },
  { from: 0, name: '충전 필요' },
] as const;
export const stageOf = (level: number) => STAGES.find((s) => level >= s.from)!.name;

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const sum = (keys: readonly ChargeKey[]) => keys.reduce((n, k) => n + CHARGE[k], 0);

/** 그날 받은 충전. closed는 하루가 끝났는지 (적게 먹은 날은 끝나야 알 수 있다) */
export function dayCharges(s: ProgramState, meals: readonly MealLog[], date: ISODate, closed: boolean): ChargeKey[] {
  const out: ChargeKey[] = [];
  const log = s.dailyLogs.find((d) => d.date === date);
  const workout = s.workouts.find((w) => w.date === date && w.finishedAt && w.exercises.some((x) => x.sets.some((set) => set.done)));
  if (workout) out.push('workout');
  else if (!wasTrainingDay(s, date)) out.push('rest');
  if (workout?.cardio || log?.doneTaskIds.some((id) => id === 'cardio' || id === 'run')) out.push('cardio');

  const pos = phaseAt(s.phases, date);
  const plan = s.plans.find((p) => p.id === pos?.phase.id);
  const eaten = meals.filter((m) => m.date === date);
  if (pos && plan && eaten.length) {
    const t = dayTarget(plan, pos.phase, date);
    const total = sumMeals(eaten);
    if (total.proteinG >= t.proteinG - 10) out.push('protein');
    if (Math.abs(total.kcal - t.kcal) <= 200) out.push('kcal');
    // 끼니를 덜 적은 날과 구분하려고 3건 이상 기록한 날만 본다.
    if (closed && eaten.length >= 3 && total.kcal < t.kcal - 500) out.push('underEat');
  }
  if (log?.sleepHours !== undefined) {
    if (log.sleepHours >= 7) out.push('sleep');
    else if (log.sleepHours < 6) out.push('shortSleep');
  }
  return out;
}

export interface GaugeDay { date: ISODate; level: number }
export interface Gauge {
  level: number;
  /** 오늘 아침 값 */
  morning: number;
  today: { key: ChargeKey; value: number }[];
  /** 지금 상태로 자정이 지나면 */
  ifStop: number;
  /** 오늘 운동을 끝내면. 이미 했거나 쉬는 날이면 null */
  ifWorkout: number | null;
  history: GaugeDay[];
}

export function gauge(s: ProgramState, meals: readonly MealLog[]): Gauge {
  const planStart = s.phases[0]!.startDate;
  const planEnd = phaseEnd(s.phases[s.phases.length - 1]!);
  const start = s.settings.createdAt > planStart ? s.settings.createdAt : planStart;
  const history: GaugeDay[] = [];
  let level = START_LEVEL;
  if (s.today < start) {
    return { level, morning: level, today: [], ifStop: level, ifWorkout: null, history: [{ date: s.today, level }] };
  }
  for (let d = start; d < s.today; d = addDays(d, 1)) {
    level = clamp(level + sum(dayCharges(s, meals, d, true)));
    history.push({ date: d, level });
    if (d <= planEnd) level = clamp(level - DECAY);
  }
  const morning = level;
  const keys = dayCharges(s, meals, s.today, false);
  level = clamp(morning + sum(keys));
  history.push({ date: s.today, level });
  const canTrain = !keys.includes('workout') && !keys.includes('rest');
  return {
    level, morning,
    today: keys.map((key) => ({ key, value: CHARGE[key] })),
    ifStop: clamp(level - DECAY),
    ifWorkout: canTrain ? clamp(level + CHARGE.workout) : null,
    history,
  };
}
