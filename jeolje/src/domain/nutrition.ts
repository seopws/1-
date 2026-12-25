import type { FoodLog, Phase, Profile } from '@/types';
import { diffDays, weekday } from './date';

export const KCAL_FLOOR = 1900;
export const MAX_OFFSET = 300;
const r50 = (n: number) => Math.round(n / 50) * 50;
const f5 = (n: number) => Math.floor(n / 5) * 5;
export const clamp = (lo: number, hi: number, v: number) => Math.min(hi, Math.max(lo, v));

/** Mifflin-St Jeor */
export function bmr(p: Pick<Profile, 'heightCm' | 'birthYear' | 'sex'>, weightKg: number, date: string) {
  const age = Number(date.slice(0, 4)) - p.birthYear;
  return 10 * weightKg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161);
}

export const maintenanceFor = (p: Pick<Profile, 'heightCm' | 'birthYear' | 'sex'>, weightKg: number, date: string, kind: Phase['kind']) =>
  r50(bmr(p, weightKg, date) * (kind === 'vacation' ? 1.6 : 1.5));

export function macrosFor(kcal: number, weightKg: number, delta: number) {
  const proteinG = Math.round((weightKg * 2) / 5) * 5;
  const fatG = Math.round((kcal * (delta > 0 ? 0.24 : 0.225)) / 9 / 5) * 5;
  const carbG = Math.max(0, f5((kcal - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, carbG, fatG };
}

export interface DietPlan { kcal: number; delta: number; maintenance: number; proteinG: number; carbG: number; fatG: number }

/** 그날의 식단 계획. 구간의 주차별 칼로리 조정과 1,900kcal 하한을 적용한다. */
export function dietPlan(phase: Phase, date: string): DietPlan {
  const week = Math.max(1, Math.floor(diffDays(phase.startDate, date) / 7) + 1);
  const seg = [...phase.nutrition].sort((a, b) => a.fromWeek - b.fromWeek).filter((n) => n.fromWeek <= week).pop();
  const want = phase.maintenanceKcal + (seg?.kcalDelta ?? 0);
  const kcal = Math.max(KCAL_FLOOR, want);
  const delta = kcal - phase.maintenanceKcal;
  const m = macrosFor(kcal, phase.proteinG / 2, delta);
  return { kcal, delta, maintenance: phase.maintenanceKcal, proteinG: phase.proteinG, carbG: m.carbG, fatG: m.fatG };
}

/** 메뉴에서 초기화하거나 주간 점검에서 승인한 보정값을 날짜 기준으로 찾는다. */
export function offsetAt(p: Pick<Profile, 'offsetHistory'>, date: string): number {
  const hit = [...(p.offsetHistory ?? [])].sort((a, b) => a.from.localeCompare(b.from)).filter((h) => h.from <= date).pop();
  return clamp(-MAX_OFFSET, MAX_OFFSET, hit?.kcal ?? 0);
}

export interface IntakeSum {
  kcal: number; proteinG: number; carbG: number; fatG: number; alcoholG: number;
  missing: { protein: boolean; carb: boolean; fat: boolean };
}
/** 알려진 값만 더하고, 비어 있는 영양소가 있으면 표시한다. */
export function sumIntake(logs: FoodLog[]): IntakeSum {
  const s: IntakeSum = { kcal: 0, proteinG: 0, carbG: 0, fatG: 0, alcoholG: 0, missing: { protein: false, carb: false, fat: false } };
  for (const l of logs) {
    s.kcal += l.kcal;
    s.alcoholG += l.alcoholG ?? 0;
    if (l.proteinG == null) s.missing.protein = true; else s.proteinG += l.proteinG;
    if (l.carbG == null) s.missing.carb = true; else s.carbG += l.carbG;
    if (l.fatG == null) s.missing.fat = true; else s.fatG += l.fatG;
  }
  return s;
}

/** 알코올(g) = ml × (도수 ÷ 100) × 0.789 */
export const alcoholGrams = (ml: number, abvPct: number) => ml * (abvPct / 100) * 0.789;

export const SLOTS = [
  { id: 'breakfast', label: '아침', proteinG: 30, share: 0.25 },
  { id: 'lunch', label: '점심', proteinG: 35, share: 0.3 },
  { id: 'dinner', label: '저녁', proteinG: 40, share: 0.3 },
  { id: 'snack', label: '간식', proteinG: 25, share: 0.15 },
] as const;
export type SlotId = (typeof SLOTS)[number]['id'];

/** 하루 계획을 끼니 4개로 나눈다. 마지막 끼니가 반올림 차이를 가져가 합계가 계획과 같다. */
export function slotPlan(plan: DietPlan) {
  const pSum = SLOTS.reduce((a, s) => a + s.proteinG, 0);
  const acc = { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 };
  return SLOTS.map((s, i) => {
    const last = i === SLOTS.length - 1;
    const part = {
      kcal: last ? plan.kcal - acc.kcal : Math.round((plan.kcal * s.share) / 10) * 10,
      proteinG: last ? plan.proteinG - acc.proteinG : Math.round((plan.proteinG * s.proteinG) / pSum),
      carbG: last ? plan.carbG - acc.carbG : Math.round(plan.carbG * s.share),
      fatG: last ? plan.fatG - acc.fatG : Math.round(plan.fatG * s.share),
    };
    acc.kcal += part.kcal; acc.proteinG += part.proteinG; acc.carbG += part.carbG; acc.fatG += part.fatG;
    return { ...s, ...part, share: s.share };
  });
}

/** 최근 7일 중 4일 이상 기록했을 때만 평균 체중을 낸다. */
export function avgWeight7(weights: Map<string, number>, date: string, addDays: (d: string, n: number) => string): number | undefined {
  const v: number[] = [];
  for (let i = 0; i < 7; i++) { const w = weights.get(addDays(date, -i)); if (w != null) v.push(w); }
  return v.length >= 4 ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}

export const isSunday = (d: string) => weekday(d) === 6;

export const EATING_OUT = ['preset-hoedeopbap', 'preset-gukbap', 'preset-jeyuk', 'preset-fried-chicken'];
/** 저녁까지 기록했는데 단백질이 20g 넘게 모자라면 그 양을 돌려준다. 남은 간식은 계획대로 먹는 것으로 본다. */
export function proteinGap(logs: FoodLog[], plan: DietPlan): number {
  if (!logs.some((l) => l.slot === 'dinner')) return 0;
  const snack = slotPlan(plan).find((s) => s.id === 'snack')!;
  const left = plan.proteinG - sumIntake(logs).proteinG - (logs.some((l) => l.slot === 'snack') ? 0 : snack.proteinG);
  return left > 20 ? Math.round(left) : 0;
}
