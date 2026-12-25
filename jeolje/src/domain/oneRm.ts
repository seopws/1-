import type { SetLog } from '@/types';

export const roundTo2_5 = (x: number) => Math.round(x / 2.5) * 2.5;

/** 추정 1RM = (Epley + Brzycki) ÷ 2. 10회 이하 세트만 쓴다. */
export function est1Rm(kg: number, reps: number): number | undefined {
  if (!(kg > 0) || reps < 1 || reps > 10) return undefined;
  if (reps === 1) return kg;
  return (kg * (1 + reps / 30) + (kg * 36) / (37 - reps)) / 2;
}

/** 기록으로 인정하는 세트: 완료했고 워밍업이 아니며 깊이 미달로 표시하지 않은 세트 */
export const validSet = (s: SetLog) => s.done && !s.warmup && s.depthOk !== false && s.reps > 0;

/** 달성률. 목표가 시작보다 낮은 경우(감량)도 같은 식으로 0~100이 나온다. */
export function achievement(start: number, goal: number, now: number) {
  if (goal === start) return 100;
  return Math.min(100, Math.max(0, ((now - start) / (goal - start)) * 100));
}
