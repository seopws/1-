// 근육 피로도 예상. 통증과 실제 수행 기록이 이 숫자보다 우선한다.
import { SIZED_MUSCLES } from '@/data/muscles';
import type { Exercise, MuscleId, WorkoutLog } from '@/types';
import { muscleSets, stimulus } from './training';

const HOUR = 3_600_000;
/** 직후 피로도(%) = 100 × (1 - e^(-자극 세트 ÷ 6)) */
export const freshFatigue = (stim: number) => 100 * (1 - Math.exp(-stim / 6));
export const tau = (rir = 2) => (rir <= 1 ? 36 : 24);
export const residual = (fresh: number, hours: number, rir?: number) => (hours < 0 ? 0 : fresh * Math.exp(-hours / tau(rir)));

/** 세션이 끝난 시각. 기록 중이면 마지막으로 끝낸 세트를 쓴다. */
export function sessionEnd(w: WorkoutLog): number | null {
  const fixed = w.endedAt ?? w.reopenedEnd;
  if (fixed) return Date.parse(fixed);
  const t = w.exercises.flatMap((e) => e.sets).map((s) => (s.done && s.completedAt ? Date.parse(s.completedAt) : 0));
  const last = Math.max(0, ...t);
  return last || null;
}

/** 시각 at의 부위별 잔여 피로도(0~100). 여러 세션을 더하고 100에서 멈춘다. */
export function fatigueAt(workouts: WorkoutLog[], exBy: Map<string, Exercise>, at: number): Partial<Record<MuscleId, number>> {
  const out: Partial<Record<MuscleId, number>> = {};
  for (const w of workouts) {
    const end = sessionEnd(w);
    if (end == null || end > at || at - end > 14 * 24 * HOUR) continue;
    const sets = muscleSets([w], exBy);
    // 같은 세션에서 그 부위를 쓴 종목 중 여유가 1회 이하였던 세트가 있으면 회복을 더 느리게 본다.
    const hard = new Set<MuscleId>();
    for (const e of w.exercises) {
      if (!e.sets.some((s) => s.done && !s.warmup && s.rir != null && s.rir <= 1)) continue;
      const ex = exBy.get(e.exerciseId);
      ex?.direct.forEach((m) => hard.add(m)); ex?.indirect.forEach((m) => hard.add(m));
    }
    for (const m of SIZED_MUSCLES) {
      const s = stimulus(sets[m]);
      if (s) out[m] = Math.min(100, (out[m] ?? 0) + residual(freshFatigue(s), (at - end) / HOUR, hard.has(m) ? 1 : 2));
    }
  }
  return out;
}

export type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
/** 곱하기로 섞을 색. 흰색이면 원래 흑백 그대로다. */
export const FATIGUE_COLORS: Rgb[] = [[1, 1, 1], hex('#FFC107'), hex('#FF7043'), hex('#FF3B30')];
export const FATIGUE_HEX = ['#D8D8DA', '#FFC107', '#FF7043', '#FF3B30'];
export const FATIGUE_BANDS = ['0~15%', '16~45%', '46~75%', '76~100%'];
const EDGES = [15, 45, 75];
const BLEND = 4;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** 경계 앞뒤 4%p에서 부드럽게 섞는다. */
export function fatigueColor(pct: number): Rgb {
  let c = FATIGUE_COLORS[0];
  EDGES.forEach((e, i) => {
    const k = smooth((pct - (e - BLEND)) / (BLEND * 2));
    if (k > 0) c = c.map((v, j) => v + (FATIGUE_COLORS[i + 1][j] - v) * k) as Rgb;
  });
  return c;
}
export const fatigueBand = (pct: number) => (pct <= 15 ? 0 : pct <= 45 ? 1 : pct <= 75 ? 2 : 3);
