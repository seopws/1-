import { addDays, addMonths, diffDays, lastDayOfMonth, mondayOf, monthOf, type ISODate } from './date';
import { EXERCISES, type Muscle } from './exercises';
import { avgWeight, dayTarget, latestMeasure, sumMeals } from './nutrition';
import { phaseAt } from './phases';
import { LIFT_KO, LIFTS, weekContext, type CycleState, type Lift, type ProgramState, type Timeline } from './program';
import { bestE1rm } from './strength';
import { TEMPLATES } from './templates';
import type { ExerciseId, MealLog, SkinLog, TemplateId, WorkoutLog } from './types';

/** 풀업 총 반복 채우기는 몇 세트로 나누든 5세트로 센다. */
const PULLUP_SETS = 5;

/** 부위별 세트 수 */
export function muscleSets(workouts: readonly WorkoutLog[]): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const x of workouts.flatMap((w) => w.exercises)) {
    const done = x.sets.filter((s) => s.done).length;
    const n = x.exerciseId === 'pullup' && x.role === 'main' ? Math.min(done, PULLUP_SETS) : done;
    if (n) for (const m of EXERCISES[x.exerciseId].muscles) out[m] = (out[m] ?? 0) + n;
  }
  return out;
}

/** 표에 적힌 부위별 세트 수 */
export function plannedMuscleSets(ids: readonly TemplateId[], opts: { growth?: boolean; week?: number } = {}): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const item of ids.flatMap((id) => TEMPLATES[id].items)) {
    if (item.fromWeek && (opts.week ?? 99) < item.fromWeek) continue;
    const n = item.sets + (opts.growth && item.growth ? 1 : 0);
    for (const m of EXERCISES[item.ex].muscles) out[m] = (out[m] ?? 0) + n;
  }
  return out;
}

export interface Point { date: ISODate; value: number }

export function e1rmSeries(workouts: readonly WorkoutLog[], id: ExerciseId): Point[] {
  return [...workouts].sort((a, b) => a.date.localeCompare(b.date)).flatMap((w) => {
    const best = bestE1rm(w.exercises.filter((x) => x.exerciseId === id).flatMap((x) => x.sets));
    return best === null ? [] : [{ date: w.date, value: Math.round(best * 10) / 10 }];
  });
}

export function pullupSeries(workouts: readonly WorkoutLog[]): Point[] {
  return [...workouts].sort((a, b) => a.date.localeCompare(b.date)).flatMap((w) => {
    const reps = w.exercises.filter((x) => x.exerciseId === 'pullup').flatMap((x) => x.sets).filter((x) => x.done).map((x) => x.reps);
    return reps.length ? [{ date: w.date, value: Math.max(...reps) }] : [];
  });
}

/**
 * 그래프용. 가벼운 날과 회복 주가 섞이면 톱니처럼 보여, 정상 훈련 주마다 가장 좋은 값 하나만 남긴다.
 * 최신 주는 아직 끝나지 않았어도 넣는다.
 */
export function weeklyBest(s: ProgramState, tl: Timeline, points: readonly Point[]): Point[] {
  const best = new Map<ISODate, Point>();
  for (const p of points) {
    const week = mondayOf(p.date);
    const cur = best.get(week);
    if (!cur || p.value > cur.value) best.set(week, p);
  }
  return [...best].filter(([week]) => !['recovery', 'light'].includes(weekContext(s, week, tl)?.type ?? 'build')).map(([, p]) => p);
}

const recentBest = (s: ProgramState, id: ExerciseId): number | null => {
  const v = e1rmSeries(s.workouts.filter((w) => w.date > addDays(s.today, -42)), id).map((p) => p.value);
  return v.length ? Math.max(...v) : null;
};

export interface Ratios { inclineFlat: number | null; squatBench: number | null; shoulderWaist: number | null }
export function ratios(s: ProgramState): Ratios {
  const div = (a: number | null | undefined, b: number | null | undefined) => (a && b ? a / b : null);
  return {
    inclineFlat: div(recentBest(s, 'inclineBench'), recentBest(s, 'bench')),
    squatBench: div(recentBest(s, 'squat'), recentBest(s, 'bench')),
    shoulderWaist: div(latestMeasure(s.dailyLogs, 'shoulderCm', s.today)?.value, latestMeasure(s.dailyLogs, 'waistCm', s.today)?.value),
  };
}

/** 같은 종목의 통증이 1주 넘게 이어졌는지. 중간에 통증 없이 한 날이 있으면 끊긴다. */
export function lastingPain(workouts: readonly WorkoutLog[], id: ExerciseId): boolean {
  const logs = workouts.filter((w) => w.exercises.some((x) => x.exerciseId === id)).sort((a, b) => b.date.localeCompare(a.date));
  const run: ISODate[] = [];
  for (const w of logs) {
    if (!w.exercises.some((x) => x.exerciseId === id && x.pain)) break;
    run.push(w.date);
  }
  return run.length >= 2 && diffDays(run[run.length - 1]!, run[0]!) >= 7;
}

// ───────────────────────── 정체

export interface Stall {
  lift: Lift;
  /** 연속으로 오르지 않은 주기 */
  cycles: number;
  step: 1 | 2 | 3 | 4;
  /** 바꿀 주기 */
  target?: CycleState;
}

/** 기준값이 두 주기 연속 오르지 않으면 정체. 주기마다 한 단계씩 넘어간다. */
export function stalls(tl: Timeline): Stall[] {
  return LIFTS.flatMap((lift) => {
    const closed = tl.cycles.filter((c) => !['running', 'none'].includes(c.results[lift]));
    let n = 0;
    for (let i = closed.length - 1; i >= 0 && closed[i]!.results[lift] === 'repeated'; i--) n += 1;
    if (n < 2) return [];
    return [{ lift, cycles: n, step: Math.min(4, n - 1) as Stall['step'], target: tl.cycles.find((c) => c.results[lift] === 'running') }];
  });
}

export const STALL_TEXT: Record<Stall['step'], (lift: Lift) => string> = {
  1: () => '먼저 잠과 식사를 확인하세요. 수면 평균 6시간 30분, 열량과 단백질 목표가 기준입니다.',
  2: (l) => `${LIFT_KO[l]}를 주 2세트 늘립니다. 메인 날과 보조 날에 한 세트씩입니다.`,
  3: () => '이번 주기를 지난 주기와 다른 방식으로 바꿉니다.',
  4: () => '보조 종목을 바꿀 차례입니다. 운동 화면에서 종목을 교체하세요.',
};

export interface Recovery { sleepAvg: number | null; proteinDays: number; kcalDays: number; days: number }
/** 최근 4주 수면과 식사 */
export function recoveryCheck(s: ProgramState, meals: readonly MealLog[]): Recovery {
  const from = addDays(s.today, -27);
  const sleep = s.dailyLogs.filter((d) => d.date >= from && d.sleepHours !== undefined).map((d) => d.sleepHours!);
  const days = [...new Set(meals.filter((m) => m.date >= from && m.date < s.today).map((m) => m.date))];
  let proteinDays = 0;
  let kcalDays = 0;
  for (const d of days) {
    const pos = phaseAt(s.phases, d);
    const plan = s.plans.find((p) => p.id === pos?.phase.id);
    if (!pos || !plan) continue;
    const t = dayTarget(plan, pos.phase, d);
    const sum = sumMeals(meals.filter((m) => m.date === d));
    if (sum.proteinG >= t.proteinG - 10) proteinDays += 1;
    if (Math.abs(sum.kcal - t.kcal) <= 200) kcalDays += 1;
  }
  return { sleepAvg: sleep.length ? sleep.reduce((a, b) => a + b, 0) / sleep.length : null, proteinDays, kcalDays, days: days.length };
}

// ───────────────────────── 월간 리포트

export interface MonthRow { label: string; unit: string; now: number | null; before: number | null; digits: number }
export interface MonthReport { month: string; compare: string; rows: MonthRow[]; sets: { muscle: Muscle; now: number | null; before: number | null }[] }

export function monthReport(s: ProgramState, skin: readonly SkinLog[], month: string): MonthReport {
  const compare = addMonths(month, -3);
  const inMonth = (m: string) => (x: { date: ISODate }) => monthOf(x.date) === m;
  const max = (v: number[]) => (v.length ? Math.max(...v) : null);
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const row = (label: string, unit: string, digits: number, f: (m: string) => number | null): MonthRow => ({ label, unit, digits, now: f(month), before: f(compare) });
  const lift = (id: ExerciseId) => (m: string) => max(e1rmSeries(s.workouts.filter(inMonth(m)), id).map((p) => p.value));
  const girth = (key: 'waistCm' | 'shoulderCm' | 'chestCm' | 'armCm') => (m: string) => latestMeasure(s.dailyLogs, key, lastDayOfMonth(m), `${m}-01`)?.value ?? null;
  const weekly = (m: string) => {
    const from = s.workouts.filter(inMonth(m)).map((w) => w.date).sort()[0];
    if (!from) return null;
    const to = lastDayOfMonth(m) < s.today ? lastDayOfMonth(m) : s.today;
    const weeks = Math.max(1, (diffDays(from, to) + 1) / 7);
    return Object.fromEntries(Object.entries(muscleSets(s.workouts.filter(inMonth(m)))).map(([k, v]) => [k, v / weeks])) as Partial<Record<Muscle, number>>;
  };
  const a = weekly(month);
  const b = weekly(compare);
  const shown: Muscle[] = ['upperChest', 'chest', 'sideDelt', 'back', 'biceps', 'triceps', 'quads', 'hams'];
  return {
    month, compare,
    rows: [
      row('벤치 추정 1회 최대', 'kg', 1, lift('bench')),
      row('스쿼트 추정 1회 최대', 'kg', 1, lift('squat')),
      row('풀업 한 세트 최다', '회', 0, (m) => max(pullupSeries(s.workouts.filter(inMonth(m))).map((p) => p.value))),
      row('체중 평균', 'kg', 1, (m) => avgWeight(s.dailyLogs, lastDayOfMonth(m) < s.today ? lastDayOfMonth(m) : s.today) ?? mean(s.dailyLogs.filter(inMonth(m)).flatMap((d) => d.weightKg ?? []))),
      row('허리둘레', 'cm', 1, girth('waistCm')),
      row('어깨둘레', 'cm', 1, girth('shoulderCm')),
      row('가슴둘레', 'cm', 1, girth('chestCm')),
      row('팔둘레', 'cm', 1, girth('armCm')),
      row('붉은 트러블 평균', '개', 1, (m) => mean(skin.filter(inMonth(m)).map((l) => l.lesionCount))),
    ],
    sets: shown.map((muscle) => ({ muscle, now: a && (a[muscle] ?? 0), before: b && (b[muscle] ?? 0) })),
  };
}
