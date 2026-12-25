import type { ExerciseLog, SetLog } from './types';

export const roundTo = (kg: number, step = 2.5) => Math.round((kg + 1e-9) / step) * step;
export const floorTo = (kg: number, step = 2.5) => Math.floor((kg + 1e-9) / step) * step;

/** Epley와 Brzycki의 평균. 10회 이하 세트만 쓴다. */
export function e1rm(weightKg: number, reps: number): number | null {
  if (weightKg <= 0 || reps < 1 || reps > 10) return null;
  if (reps === 1) return weightKg;
  const epley = weightKg * (1 + reps / 30);
  const brzycki = (weightKg * 36) / (37 - reps);
  return (epley + brzycki) / 2;
}

export function bestE1rm(sets: readonly SetLog[]): number | null {
  const all = sets.filter((s) => s.done && s.depthOk !== false).map((s) => e1rm(s.weightKg, s.reps)).filter((v): v is number => v !== null);
  return all.length ? Math.max(...all) : null;
}

export type LiftResult = 'easy' | 'success' | 'fail' | 'none';

/** 메인 종목 한 번의 결과. 깊이가 얕은 세트와 표보다 가벼운 세트는 성공으로 세지 않는다. */
export function liftResult(log: ExerciseLog | undefined): LiftResult {
  if (!log?.target || log.target.weightKg === null || !log.sets.some((s) => s.done)) return 'none';
  const { sets, reps, weightKg } = log.target;
  const done = log.sets.filter((s) => s.done);
  const ok = done.filter((s) => s.reps >= reps && s.weightKg >= weightKg && s.depthOk !== false);
  if (ok.length < sets || ok.length < done.length) return 'fail';
  return (done[done.length - 1]!.rir ?? 0) >= 3 ? 'easy' : 'success';
}

/**
 * 보정값. 결과를 주차 순서대로 넣는다.
 * 회복 주와 기록이 없는 주는 'none'으로 넣으며, 보정값도 연속 미달 횟수도 바꾸지 않는다.
 */
export function offsetAfter(start: number, results: readonly LiftResult[]): number {
  let offset = start;
  let misses = 0;
  for (const r of results) {
    if (r === 'none') continue;
    if (r === 'fail') {
      misses += 1;
      offset += misses >= 2 ? -5 : -2.5;
    } else {
      misses = 0;
      if (r === 'easy') offset += 2.5;
    }
  }
  return offset;
}

export interface AccessoryNext { weightKg: number; raised: boolean; heldByPain: boolean }

/** 모든 세트에서 목표보다 2회씩 더 했으면 한 단계 무겁게. 통증이 있던 종목은 올리지 않는다. */
export function nextAccessory(last: ExerciseLog | undefined, step: number, startKg: number): AccessoryNext {
  const done = last?.sets.filter((s) => s.done) ?? [];
  if (!last || !done.length) return { weightKg: startKg, raised: false, heldByPain: false };
  const weightKg = done[done.length - 1]!.weightKg;
  const target = last.target;
  const earned = !!target && done.length >= target.sets && done.every((s) => s.reps >= target.reps + 2 && s.weightKg >= weightKg);
  if (last.pain) return { weightKg, raised: false, heldByPain: earned };
  return { weightKg: earned ? weightKg + step : weightKg, raised: earned, heldByPain: false };
}

/** 1회 최대 측정에서 다음 시도 중량. null이면 끝낸다. */
export function nextAttempt(lastKg: number, outcome: 'easy' | 'hard' | 'fail'): number | null {
  if (outcome === 'fail') return null;
  return lastKg + (outcome === 'easy' ? 5 : 2.5);
}

/** 메인 종목 준비 세트 */
export function warmupSets(kg: number): { weightKg: number; reps: number }[] {
  if (kg < 40) return [{ weightKg: 20, reps: 10 }];
  return [
    { weightKg: 20, reps: 10 },
    { weightKg: Math.max(20, floorTo(kg * 0.5)), reps: 5 },
    { weightKg: floorTo(kg * 0.75), reps: 3 },
  ];
}
