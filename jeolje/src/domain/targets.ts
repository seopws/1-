import { addDays, type ISODate } from './date';
import { phaseEnd } from './phases';
import { bestE1rm, roundTo } from './strength';
import type { DailyLog, Goals, MaxTest, Phase, WorkoutLog } from './types';

export const START = { weightKg: 65, benchKg: 75, squatKg: 75, incline8Kg: 45, pullupReps: 8 };
export const DEFAULT_GOALS: Goals = { benchKg: 100, squatKg: 120, pullupReps: 20, weightKg: [62.5, 63.5] };

export type TargetKey = 'benchKg' | 'squatKg' | 'incline8Kg' | 'pullupReps';
export const TARGET_KO: Record<TargetKey, { name: string; unit: string; step: number }> = {
  benchKg: { name: '벤치프레스', unit: 'kg', step: 2.5 },
  squatKg: { name: '스쿼트', unit: 'kg', step: 2.5 },
  incline8Kg: { name: '인클라인 벤치 8회', unit: 'kg', step: 2.5 },
  pullupReps: { name: '풀업', unit: '회', step: 1 },
};
const KEYS = Object.keys(TARGET_KO) as TargetKey[];

export interface Checkpoint {
  phaseId: string;
  /** 측정 주 월요일 */
  date: ISODate;
  weightKg: number;
  plan: Record<TargetKey, number>;
  /** 실제 증가 속도로 다시 계산한 값 */
  target: Record<TargetKey, number>;
  actual: Partial<Record<TargetKey, number>>;
}

/** 구간 안의 인클라인 8회 최고 중량 */
export function bestIncline8(workouts: readonly WorkoutLog[], from: ISODate, to: ISODate): number | undefined {
  const kgs = workouts.filter((w) => w.date >= from && w.date <= to).flatMap((w) => w.exercises)
    .filter((x) => x.exerciseId === 'inclineBench').flatMap((x) => x.sets).filter((s) => s.done && s.reps >= 8).map((s) => s.weightKg);
  return kgs.length ? Math.max(...kgs) : undefined;
}

export interface TargetPlan { checkpoints: Checkpoint[]; notes: string[] }

/**
 * 측정할 때마다 남은 중간 지점을 실제 증가 속도로 다시 계산한다.
 * 속도 비율 = 실제 증가 ÷ 계획 증가, 0.5~1.25 사이로 제한한다.
 */
export function targetPlan(phases: readonly Phase[], tests: readonly MaxTest[], workouts: readonly WorkoutLog[], start: Record<TargetKey, number> = START): TargetPlan {
  const list: Checkpoint[] = phases.filter((p) => p.target).map((p) => {
    const { weightKg, benchKg, squatKg, incline8Kg, pullupReps } = p.target!;
    const plan = { benchKg, squatKg, incline8Kg, pullupReps };
    const inPhase = tests.filter((t) => t.date >= p.startDate && t.date <= phaseEnd(p));
    const actual: Checkpoint['actual'] = {};
    for (const k of KEYS) {
      const v = inPhase.map((t) => t[k]).filter((x): x is number => x !== undefined);
      if (v.length) actual[k] = v[v.length - 1];
    }
    if (Object.keys(actual).length) actual.incline8Kg ??= bestIncline8(workouts, p.startDate, phaseEnd(p));
    return { phaseId: p.id, date: addDays(p.startDate, (p.weeks - 1) * 7), weightKg, plan, target: { ...plan }, actual };
  });
  const notes: string[] = [];
  for (const k of KEYS) {
    const { name, unit, step } = TARGET_KO[k];
    let last = -1;
    list.forEach((c, i) => { if (c.actual[k] !== undefined) last = i; });
    if (last < 0) continue;
    // 계획의 증가 폭은 표의 시작값부터 센다.
    let prevActual = start[k];
    let prevPlan = START[k];
    let ratio = 1;
    let gained = 0;
    let planned = 0;
    for (let i = 0; i <= last; i++) {
      const a = list[i]!.actual[k];
      if (a === undefined) continue;
      gained = a - prevActual;
      planned = list[i]!.plan[k] - prevPlan;
      ratio = planned > 0 ? Math.min(1.25, Math.max(0.5, gained / planned)) : 1;
      prevActual = a;
      prevPlan = list[i]!.plan[k];
    }
    if (last === list.length - 1) continue;
    let changed = false;
    for (let i = last + 1; i < list.length; i++) {
      const c = list[i]!;
      c.target[k] = roundTo(prevActual + (c.plan[k] - prevPlan) * ratio, step);
      if (c.target[k] !== c.plan[k]) changed = true;
    }
    if (changed) {
      const sign = gained >= 0 ? '+' : '';
      notes.push(`${name}: 계획 +${planned}${unit}, 실제 ${sign}${gained}${unit}. 남은 중간 지점을 측정값에서 다시 이었습니다.`);
    }
  }
  return { checkpoints: list, notes };
}

export interface GoalProgress { key: 'benchKg' | 'squatKg' | 'pullupReps'; name: string; unit: string; start: number; now: number; goal: number; pct: number; measured: boolean }

/** 현재 실력. 측정값과 최근 6주 추정값 중 높은 쪽 */
export function currentLevel(tests: readonly MaxTest[], workouts: readonly WorkoutLog[], start: { benchKg: number; squatKg: number; pullupReps: number }, today: ISODate) {
  const from = addDays(today, -41);
  const recent = workouts.filter((w) => w.date >= from && w.date <= today);
  const est = (id: 'bench' | 'squat') => bestE1rm(recent.flatMap((w) => w.exercises).filter((x) => x.exerciseId === id).flatMap((x) => x.sets)) ?? 0;
  const reps = recent.flatMap((w) => w.exercises).filter((x) => x.exerciseId === 'pullup').flatMap((x) => x.sets).filter((s) => s.done).map((s) => s.reps);
  const last = (k: 'benchKg' | 'squatKg' | 'pullupReps') => [...tests].sort((a, b) => a.date.localeCompare(b.date)).map((t) => t[k]).filter((x): x is number => x !== undefined).pop();
  const pick = (measured: number | undefined, estimate: number, fallback: number) => {
    const base = measured ?? fallback;
    return estimate > base ? { value: estimate, measured: false } : { value: base, measured: measured !== undefined };
  };
  return {
    benchKg: pick(last('benchKg'), est('bench'), start.benchKg),
    squatKg: pick(last('squatKg'), est('squat'), start.squatKg),
    pullupReps: pick(last('pullupReps'), Math.max(0, ...reps), start.pullupReps),
  };
}

export function goalProgress(goals: Goals, tests: readonly MaxTest[], workouts: readonly WorkoutLog[], start: { benchKg: number; squatKg: number; pullupReps: number }, today: ISODate): GoalProgress[] {
  const now = currentLevel(tests, workouts, start, today);
  return (['benchKg', 'squatKg', 'pullupReps'] as const).map((key) => {
    const { name, unit } = TARGET_KO[key];
    const span = goals[key] - start[key];
    const pct = span <= 0 ? 100 : Math.max(0, Math.min(100, ((now[key].value - start[key]) / span) * 100));
    return { key, name, unit, start: start[key], now: now[key].value, goal: goals[key], pct: Math.floor(pct), measured: now[key].measured };
  });
}

/** 감량 중에는 근육 둘레가 유지되면 정상이다. */
export function girthStatus(before: number, now: number, cutting: boolean): '늘어남' | '정상' | '줄어듦' {
  if (now - before >= 0.5) return '늘어남';
  if (cutting ? now - before >= -1 : now - before > -0.5) return '정상';
  return '줄어듦';
}

/** 구간 시작·끝 체중 */
export function phaseWeight(logs: readonly DailyLog[], from: ISODate, to: ISODate): number | undefined {
  const w = logs.filter((l) => l.date >= from && l.date <= to && l.weightKg !== undefined).sort((a, b) => a.date.localeCompare(b.date)).slice(-7).map((l) => l.weightKg!);
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : undefined;
}
