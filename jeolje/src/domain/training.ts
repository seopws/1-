// 기준값(baseKg) 조정, 보조 종목 이중 증량, 풀업, 워밍업, 볼륨, 최고 기록
import type { Exercise, MaxTest, MuscleId, Phase, SetLog, WeeklyReview, WorkoutLog } from '@/types';
import { addDays, diffDays, mondayOf } from './date';
import { est1Rm, roundTo2_5, validSet } from './oneRm';

export type Lift = 'squat' | 'bench';
export const LIFTS: Lift[] = ['squat', 'bench'];
export const LIFT_KO: Record<Lift, string> = { squat: '스쿼트', bench: '벤치프레스' };
const isLift = (id: string): id is Lift => id === 'squat' || id === 'bench';
type WExercise = WorkoutLog['exercises'][number];

export const finished = (w: WorkoutLog) => !!w.endedAt;
export const workingSets = (e: WExercise) => e.sets.filter((s) => !s.warmup);

/** 목표 중량 = roundToNearest2_5(baseKg × 비율) */
export const targetKg = (baseKg: number, pct: number) => roundTo2_5((baseKg * pct) / 100);

/** 빈 바 10회 → 본세트 50% 5회 → 70% 3회 → 85% 1회. 빈 바보다 가벼우면 빈 바로 올린다. */
export function warmupSets(workKg: number, barKg: number): SetLog[] {
  return ([[0, 10], [50, 5], [70, 3], [85, 1]] as const).map(([pct, reps]) => {
    const weightKg = Math.max(barKg, roundTo2_5((workKg * pct) / 100));
    return { weightKg, reps, plannedWeightKg: weightKg, plannedReps: reps, warmup: true, done: false };
  });
}

// ── 기준값 조정 ──────────────────────────────────────
export interface MainVerdict { miss: boolean; rirDiff?: number }
export function judgeMain(e: WExercise): MainVerdict | null {
  const sets = workingSets(e);
  if (!sets.some((s) => s.done)) return null;
  const miss = sets.some((s) => !s.done || s.reps < (s.plannedReps ?? 0) || s.weightKg < (s.plannedWeightKg ?? 0) - 0.01 || (e.exerciseId === 'squat' && s.depthOk === false));
  const rir = [...sets].reverse().find((s) => s.done)?.rir;
  return { miss, rirDiff: rir != null && e.plan?.rir != null ? rir - e.plan.rir : undefined };
}

export interface WeekAdjust { weekStart: string; lift: Lift; delta: number; reason: string; status: 'approved' | 'held' | 'auto' | 'pending' | 'open' }
export interface BaseData { phases: Phase[]; workouts: WorkoutLog[]; maxTests: MaxTest[]; reviews: WeeklyReview[] }
export interface BaseReplay { baseKg: Record<Lift, number>; adjusts: WeekAdjust[]; history: { date: string; lift: Lift; baseKg: number }[] }

/**
 * 첫 기준값부터 기록을 차례로 다시 계산해 date에 쓸 기준값을 구한다.
 * 한 주의 조정은 다음 월요일부터 적용한다. 내리는 조정은 바로 적용하고, 올리는 조정은 주간 점검에서 승인해야 적용한다.
 */
export function replayBase(d: BaseData, date: string): BaseReplay {
  const first = d.phases[0];
  const out: BaseReplay = { baseKg: { squat: first.baseKg.squat, bench: first.baseKg.bench }, adjusts: [], history: [] };
  const done = d.workouts.filter((w) => finished(w) && w.date < date);
  const tests = d.maxTests.filter((t) => t.date < date);
  const manual = d.phases.flatMap((p) => p.baseEvents ?? []).filter((e) => e.date <= date).sort((a, b) => a.date.localeCompare(b.date));
  const from = mondayOf([first.startDate, ...done.map((w) => w.date), ...tests.map((t) => t.date), ...manual.map((m) => m.date)].sort()[0]);
  const reviewBy = new Map(d.reviews.map((r) => [r.weekStartDate, r]));
  const lastMonday = mondayOf(date);

  for (const lift of LIFTS) {
    let base = out.baseKg[lift];
    let streak = 0; let clean = 0; let bonus = false;
    const set = (at: string, v: number) => { base = v; out.history.push({ date: at, lift, baseKg: v }); };
    for (let wk = from; wk <= lastMonday; wk = addDays(wk, 7)) {
      const end = addDays(wk, 7);
      let delta = 0; let reason = '';
      let missed = false; let trained = false; let reset = false;
      const events = [
        ...done.filter((w) => w.date >= wk && w.date < end).map((w) => ({ date: w.date, order: 1, w })),
        ...tests.filter((t) => t.date >= wk && t.date < end).map((t) => ({ date: t.date, order: 2, kg: lift === 'squat' ? t.squatKg : t.benchKg })),
        ...manual.filter((m) => m.date >= wk && m.date < end).map((m) => ({ date: m.date, order: 0, kg: m[lift] })),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
      for (const ev of events) {
        if (!('w' in ev)) {
          if (ev.kg) { set(ev.date, ev.kg); delta = 0; reason = ''; streak = 0; clean = 0; bonus = false; reset = true; }
          continue;
        }
        for (const e of ev.w.exercises) {
          if (e.exerciseId !== lift || e.plan?.role !== 'main') continue;
          const type = e.plan.weekType;
          const v = judgeMain(e);
          if (!v || type === 'light' || type === 'test') continue;
          if (!e.plan.counts) { if (e.plan.rir == null && (type === 'deload' || type === 'exam')) trained = true; continue; }
          trained = true;
          if (v.miss) {
            missed = true; streak += 1;
            if (streak >= 2) { delta -= 5; reason = '2회 연속 반복 미달'; streak = 0; } else { delta -= 2.5; reason = '반복 미달'; }
          } else {
            streak = 0;
            const up = e.pain ? 0 : (v.rirDiff ?? 0) >= 3 ? 5 : (v.rirDiff ?? 0) >= 2 ? 2.5 : 0;
            if (up) { delta += up; bonus = true; reason = `예상보다 ${v.rirDiff}회 여유 있게 성공`; }
          }
        }
      }
      if (missed) { clean = 0; bonus = false; }
      else if (trained && !reset) {
        clean += 1;
        if (clean === 4) {
          if (!bonus) { delta += lift === 'bench' ? 2.5 : 5; reason = '4주 동안 반복 미달 없음'; }
          clean = 0; bonus = false;
        }
      }
      if (!delta) continue;
      const review = reviewBy.get(wk);
      const holds = review?.adjustments.holdLifts as Lift[] | undefined;
      const status = wk === lastMonday ? 'open' : review ? ((holds ? !holds.includes(lift) : review.approved) ? 'approved' : 'held') : delta < 0 ? 'auto' : 'pending';
      out.adjusts.push({ weekStart: wk, lift, delta, reason, status });
      if (status === 'approved' || status === 'auto') set(end, base + delta);
    }
    out.baseKg[lift] = base;
  }
  return out;
}

/** 2주 넘게 쉬었으면 돌아온 날부터 2주 동안 기준값의 90%로 훈련한다. */
export function comebackFactor(workouts: WorkoutLog[], date: string): number {
  const days = [...new Set(workouts.filter((w) => finished(w) && w.exercises.length && w.date < date).map((w) => w.date))].sort();
  if (!days.length) return 1;
  if (diffDays(days[days.length - 1], date) > 14) return 0.9;
  for (let i = days.length - 1; i > 0; i--) {
    if (diffDays(days[i], date) >= 14) break;
    if (diffDays(days[i - 1], days[i]) > 14) return 0.9;
  }
  return 1;
}

// ── 보조 종목 이중 증량 ─────────────────────────────────
/** 전 세트 성공 → 다음 목표 +1회. startReps+2회를 성공하면 중량 한 단계 올리고 startReps로 돌아간다. */
export function accessoryTarget(ex: Exercise, startReps: number, workouts: WorkoutLog[], before: string): { kg: number; reps: number; pain?: 'mild' | 'sharp' } {
  let kg = ex.startKg ?? 0; let extra = 0; let pain: 'mild' | 'sharp' | undefined;
  const cap = ex.stepKg > 0 ? 2 : 8;
  for (const w of workouts) {
    if (!finished(w) || w.date > before) continue;
    for (const e of w.exercises) {
      if (e.exerciseId !== ex.id || e.plan?.role === 'main') continue;
      const sets = workingSets(e);
      const last = [...sets].reverse().find((s) => s.done);
      if (!last) continue;
      pain = e.pain;
      if (e.plan && !e.plan.counts) continue;
      kg = last.weightKg;
      extra = Math.min(cap, Math.max(0, (last.plannedReps ?? startReps) - (e.plan?.startReps ?? startReps)));
      const ok = !e.pain && sets.every((s) => s.done && s.reps >= (s.plannedReps ?? startReps) && s.weightKg >= kg - 0.01);
      if (!ok) continue;
      if (extra >= cap && ex.stepKg > 0) { kg = Math.round((kg + ex.stepKg) * 100) / 100; extra = 0; } else extra = Math.min(cap, extra + 1);
    }
  }
  return { kg, reps: startReps + extra, pain };
}

// ── 풀업 ───────────────────────────────────────────
/** 가장 최근 측정값, 그 뒤에 기록한 최고 연속 횟수 중 큰 값 */
export function pullupMaxAt(d: Pick<BaseData, 'phases' | 'workouts' | 'maxTests'>, date: string): number {
  const test = d.maxTests.filter((t) => t.pullupReps != null && t.date < date).sort((a, b) => a.date.localeCompare(b.date)).pop();
  let max = test?.pullupReps ?? d.phases[0].pullupMax;
  for (const w of d.workouts) {
    if (!finished(w) || w.date >= date || (test && w.date <= test.date)) continue;
    for (const e of w.exercises) if (e.exerciseId === 'pullup') for (const s of workingSets(e)) if (validSet(s) && s.reps > max) max = s.reps;
  }
  return max;
}
const VAC_STEP = [0, 3, 7, 11, 15, 19];
/** 그 주의 풀업 총 반복. 회복 주는 직전 주의 절반이다. */
export function pullupTotal(kind: Phase['kind'], types: string[], week: number, max: number, isFirst: boolean): number {
  const start = max * 3 + (isFirst ? 1 : 0);
  if (kind === 'transition' || kind === 'rest') return Math.round((max * 3) / 2);
  const nth = types.slice(0, week + 1).filter((t) => t === 'normal').length - 1;
  const at = (n: number) => start + (kind === 'vacation' ? (VAC_STEP[n] ?? 19 + (n - 5) * 4) : n * 2);
  return types[week] === 'normal' ? at(nth) : Math.round(at(Math.max(0, nth)) / 2);
}
export function splitReps(total: number, max: number): number[] {
  const per = Math.max(1, Math.floor(max * 0.7));
  const n = Math.min(total, Math.max(5, Math.ceil(total / per)));
  return Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
}

// ── 볼륨·세트 집계 ────────────────────────────────────
export function setVolume(ex: Pick<Exercise, 'loadType'> | undefined, s: SetLog, bodyKg: number) {
  if (!s.done || s.warmup) return 0;
  const kg = ex?.loadType === 'perHand' ? s.weightKg * 2 : ex?.loadType === 'bodyweight' ? bodyKg + s.weightKg : s.weightKg;
  return kg * s.reps;
}
export const workoutVolume = (w: WorkoutLog, exBy: Map<string, Exercise>, bodyKg: number) =>
  w.exercises.reduce((a, e) => a + e.sets.reduce((b, s) => b + setVolume(exBy.get(e.exerciseId), s, bodyKg), 0), 0);

export type MuscleSets = Partial<Record<MuscleId, { direct: number; indirect: number }>>;
export function addSets(into: MuscleSets, ex: Pick<Exercise, 'direct' | 'indirect'>, n: number) {
  for (const m of ex.direct) (into[m] ??= { direct: 0, indirect: 0 }).direct += n;
  for (const m of ex.indirect) (into[m] ??= { direct: 0, indirect: 0 }).indirect += n;
}
/** 자극 세트 = 직접 × 1 + 간접 × 0.5 */
export const stimulus = (s?: { direct: number; indirect: number }) => (s ? s.direct + s.indirect * 0.5 : 0);
export function muscleSets(workouts: WorkoutLog[], exBy: Map<string, Exercise>): MuscleSets {
  const out: MuscleSets = {};
  for (const w of workouts) for (const e of w.exercises) {
    const ex = exBy.get(e.exerciseId);
    const n = workingSets(e).filter((s) => s.done).length;
    if (ex && n) addSets(out, ex, n);
  }
  return out;
}

// ── 최고 기록 ────────────────────────────────────────
export interface PrBase { oneRm: number; repsAt: Map<number, number>; any: boolean }
export function prBaseline(exerciseId: string, workouts: WorkoutLog[], seedOneRm = 0): PrBase {
  const b: PrBase = { oneRm: seedOneRm, repsAt: new Map(), any: seedOneRm > 0 };
  for (const w of workouts) for (const e of w.exercises) if (e.exerciseId === exerciseId) for (const s of e.sets) addToBaseline(b, s);
  return b;
}
export function addToBaseline(b: PrBase, s: SetLog) {
  if (!validSet(s)) return;
  b.any = true;
  b.oneRm = Math.max(b.oneRm, est1Rm(s.weightKg, s.reps) ?? 0);
  b.repsAt.set(s.weightKg, Math.max(b.repsAt.get(s.weightKg) ?? 0, s.reps));
}
/** 추정 1RM 경신 또는 같은 중량 최다 반복 경신. 첫 기록은 비교 대상이 없어 표시하지 않는다. */
export function isPr(b: PrBase, s: SetLog): '1RM' | '반복' | null {
  if (!validSet(s) || !b.any) return null;
  if (s.weightKg > 0 && (est1Rm(s.weightKg, s.reps) ?? 0) > b.oneRm + 0.01) return '1RM';
  const at = b.repsAt.get(s.weightKg);
  return at != null && s.reps > at ? '반복' : null;
}
export function workoutPrs(w: WorkoutLog, earlier: WorkoutLog[], phases: Phase[]): { exerciseId: string; set: SetLog; kind: '1RM' | '반복' }[] {
  const out: { exerciseId: string; set: SetLog; kind: '1RM' | '반복' }[] = [];
  for (const e of w.exercises) {
    const b = prBaseline(e.exerciseId, earlier, isLift(e.exerciseId) ? phases[0].baseKg[e.exerciseId] : 0);
    for (const s of e.sets) {
      const kind = isPr(b, s);
      if (kind) out.push({ exerciseId: e.exerciseId, set: s, kind });
      addToBaseline(b, s);
    }
  }
  return out;
}
/** 날짜별 최고 추정 1RM(성장 차트용) */
export function oneRmSeries(exerciseId: string, workouts: WorkoutLog[]) {
  const by = new Map<string, { oneRm?: number; top: number; reps: number }>();
  for (const w of workouts) for (const e of w.exercises) if (e.exerciseId === exerciseId) for (const s of e.sets) if (validSet(s)) {
    const cur = by.get(w.date) ?? { top: 0, reps: 0 };
    const r = est1Rm(s.weightKg, s.reps);
    by.set(w.date, { oneRm: r != null ? Math.max(cur.oneRm ?? 0, r) : cur.oneRm, top: Math.max(cur.top, s.weightKg), reps: Math.max(cur.reps, s.reps) });
  }
  return [...by].map(([date, v]) => ({ date, ...v })).sort((a, b) => a.date.localeCompare(b.date));
}

/** 직전 성공 최대 중량 + 5kg에서 시작해 5kg씩 올린다. */
export function testAttempts(exerciseId: string, workouts: WorkoutLog[], fallbackKg: number): number[] {
  let best = 0;
  for (const w of workouts) for (const e of w.exercises) if (e.exerciseId === exerciseId) for (const s of e.sets) if (validSet(s) && s.reps >= (s.plannedReps ?? 1)) best = Math.max(best, s.weightKg);
  const start = roundTo2_5((best || targetKg(fallbackKg, 92.5)) + 5);
  return [start, start + 5, start + 10];
}
