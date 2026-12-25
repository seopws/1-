import { addDays, diffDays, type ISODate } from './date';
import { phaseEnd } from './phases';
import { floorTo, roundTo } from './strength';
import type { DailyLog, MealLog, MealPreset, Phase, Plan, Profile } from './types';

/** 어떤 경우에도 이 아래를 제안하지 않는다. */
export const KCAL_FLOOR = 1900;
export const clampKcal = (kcal: number) => Math.max(KCAL_FLOOR, Math.round(kcal));

export function bmr(p: Pick<Profile, 'heightCm' | 'birthYear' | 'sex'>, weightKg: number, year: number): number {
  return 10 * weightKg + 6.25 * p.heightCm - 5 * (year - p.birthYear) + (p.sex === 'male' ? 5 : -161);
}

/** 방학은 1.6, 학기(전환·회복 포함)는 1.5 */
export const activityFactor = (kind: Phase['kind']) => (kind === 'vacation' ? 1.6 : 1.5);

export const deltaAt = (phase: Phase, week: number) =>
  [...phase.nutrition].reverse().find((n) => week >= n.fromWeek)?.kcalDelta ?? 0;

export interface Macros { proteinG: number; carbG: number; fatG: number }

/** 단백질 2g/kg(5g 올림), 지방은 감량 0.85·그 외 1.1g/kg, 나머지는 탄수화물 */
export function macros(kcal: number, weightKg: number, cutting: boolean): Macros {
  const proteinG = Math.ceil((weightKg * 2) / 5) * 5;
  const fatG = roundTo(weightKg * (cutting ? 0.85 : 1.1), 5);
  return { proteinG, fatG, carbG: carbsFor(kcal, proteinG, fatG) };
}
export const carbsFor = (kcal: number, proteinG: number, fatG: number) => Math.max(0, floorTo((kcal - proteinG * 4 - fatG * 9) / 4, 5));

export function startingNutrition(profile: Profile, phase: Phase, weightKg: number, firstWeekDelta = deltaAt(phase, 1)): Macros & { kcal: number } {
  const maintenance = bmr(profile, weightKg, Number(phase.startDate.slice(0, 4))) * activityFactor(phase.kind);
  const kcal = clampKcal(roundTo(maintenance + firstWeekDelta, 100));
  return { kcal, ...macros(kcal, weightKg, firstWeekDelta < 0) };
}

export interface DayTarget extends Macros { kcal: number; mode: 'cut' | 'bulk' | 'maintain' }

/** 그날의 목표. 구간 안에서 주차별 증감, 시험 주, 유지 전환을 반영한다. */
export function dayTarget(plan: Plan, phase: Phase, date: ISODate): DayTarget {
  const week = Math.floor(diffDays(phase.startDate, date) / 7) + 1;
  const first = plan.skipCut ? 0 : deltaAt(phase, 1);
  const exam = phase.examWeeks.some((w) => date >= w && date <= addDays(w, 6));
  const maintain = exam || (plan.maintenanceFrom !== undefined && date >= plan.maintenanceFrom);
  const delta = maintain || (plan.skipCut && deltaAt(phase, week) < 0) ? 0 : deltaAt(phase, week);
  const kcal = clampKcal(plan.kcal + delta - first);
  return {
    kcal, proteinG: plan.proteinG, fatG: plan.fatG, carbG: carbsFor(kcal, plan.proteinG, plan.fatG),
    mode: delta < 0 ? 'cut' : delta > 0 ? 'bulk' : 'maintain',
  };
}

/** 최근 7일 평균 체중. 4일 이상 기록이 있을 때만 */
export function avgWeight(logs: readonly DailyLog[], date: ISODate): number | null {
  const from = addDays(date, -6);
  const w = logs.filter((l) => l.date >= from && l.date <= date && l.weightKg !== undefined).map((l) => l.weightKg!);
  return w.length >= 4 ? w.reduce((a, b) => a + b, 0) / w.length : null;
}

/** 날짜 이전(포함) 가장 최근 둘레 */
export function latestMeasure(logs: readonly DailyLog[], key: 'waistCm' | 'shoulderCm' | 'chestCm' | 'armCm', date: ISODate, notBefore?: ISODate): { date: ISODate; value: number } | null {
  const hit = logs.filter((l) => l.date <= date && (!notBefore || l.date >= notBefore) && l[key] !== undefined).sort((a, b) => b.date.localeCompare(a.date))[0];
  return hit ? { date: hit.date, value: hit[key]! } : null;
}

export interface KcalAdvice {
  /** 매일 열량에 더할 값 */
  change: number;
  /** 유지 칼로리로 전환 */
  toMaintenance: boolean;
  reason: string;
  /** 주당 체중 변화(kg) */
  weeklyChange: number | null;
}

const keep = (reason: string, weeklyChange: number | null = null): KcalAdvice => ({ change: 0, toMaintenance: false, reason, weeklyChange });
const kg = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}kg`;

export interface KcalInput {
  mode: DayTarget['mode'];
  currentKcal: number;
  avgNow: number | null;
  /** 감량은 2주 전, 증량은 4주 전 7일 평균 */
  avgBefore: number | null;
  waistNow: number | null;
  /** 감량은 2주 전 허리, 증량은 구간 시작 허리 */
  waistBefore: number | null;
  /** 마지막으로 열량을 바꾼 뒤 지난 날 */
  daysSinceChange: number | null;
}

/** 체중 추세로 열량을 조정한다. 하한 1,900kcal를 넘어 내려가지 않는다. */
export function kcalAdvice(i: KcalInput): KcalAdvice {
  if (i.mode === 'maintain') return keep('유지 칼로리 기간이라 그대로 둡니다.');
  const weeks = i.mode === 'cut' ? 2 : 4;
  const weekly = i.avgNow !== null && i.avgBefore !== null ? (i.avgNow - i.avgBefore) / weeks : null;

  if (i.mode === 'cut' && i.avgNow !== null && i.avgNow <= 62) {
    return { change: 0, toMaintenance: true, reason: '7일 평균이 62kg에 도달했습니다. 감량을 끝내고 유지 칼로리로 바꿉니다.', weeklyChange: weekly };
  }
  if (i.mode === 'bulk' && i.waistNow !== null && i.waistBefore !== null && i.waistNow - i.waistBefore > 4) {
    return { change: 0, toMaintenance: true, reason: '허리둘레가 구간 시작보다 4cm 넘게 늘었습니다. 유지 칼로리로 바꿉니다.', weeklyChange: weekly };
  }
  if (weekly === null) return keep(`체중 기록이 ${weeks}주치 모이면 조정안을 보여줍니다.`);
  if (i.daysSinceChange !== null && i.daysSinceChange < weeks * 7) return keep(`열량을 바꾼 지 ${weeks}주가 지나야 효과를 판단할 수 있습니다.`, weekly);

  const propose = (change: number, reason: string): KcalAdvice => {
    const next = clampKcal(i.currentKcal + change);
    if (next === i.currentKcal) return keep(`이미 하한 ${KCAL_FLOOR.toLocaleString()}kcal입니다. 더 줄이지 않습니다.`, weekly);
    return { change: next - i.currentKcal, toMaintenance: false, reason, weeklyChange: weekly };
  };
  const w = Math.round(weekly * 1000) / 1000;

  if (i.mode === 'cut') {
    if (w < -0.45) return propose(150, `주당 ${kg(w)}로 빠릅니다. 근육을 지키려고 조금 더 먹습니다.`);
    const waistFlat = i.waistNow !== null && i.waistBefore !== null && Math.abs(i.waistNow - i.waistBefore) < 0.5;
    if (Math.abs(w) < 0.1) {
      if (waistFlat) return propose(-100, '2주 동안 체중과 허리둘레가 모두 그대로입니다.');
      return keep(i.waistNow === null || i.waistBefore === null ? '체중이 그대로입니다. 허리둘레까지 재면 조정할지 정할 수 있습니다.' : '체중은 그대로지만 허리둘레가 바뀌고 있습니다.', w);
    }
    return keep(`주당 ${kg(w)}. 계획한 속도 안에 있어 그대로 둡니다.`, w);
  }
  if (w < 0.1) return propose(150, `4주 동안 주당 ${kg(w)}로 거의 늘지 않았습니다.`);
  if (w > 0.3) return propose(-150, `4주 동안 주당 ${kg(w)}로 빠르게 늘었습니다.`);
  return keep(`주당 ${kg(w)}. 계획한 속도 안에 있어 그대로 둡니다.`, w);
}

export interface Totals { kcal: number; proteinG: number }
export const sumMeals = (meals: readonly Pick<MealLog, 'kcal' | 'proteinG'>[]): Totals =>
  meals.reduce((t, m) => ({ kcal: t.kcal + m.kcal, proteinG: t.proteinG + m.proteinG }), { kcal: 0, proteinG: 0 });

const conflicts = (name: string, allergies: readonly string[]) => allergies.some((a) => a.trim() && name.includes(a.trim()));

/** 모자란 단백질을 채울 수 있는 끼니 하나. 채울 수 있는 것 중 열량이 가장 낮은 것 */
/** 최근 4주 동안 그 끼니에 자주 먹은 것부터. 기록이 없으면 처음 목록 순서 */
export function orderPresets(presets: readonly MealPreset[], meals: readonly MealLog[], slot: MealLog['slot'], today: ISODate): MealPreset[] {
  const since = addDays(today, -28);
  const used = (id: string) => meals.filter((m) => m.presetId === id && m.slot === slot && m.date >= since).length;
  const base = (id: string) => { const i = PRESETS.findIndex((p) => p.id === id); return i < 0 ? PRESETS.length : i; };
  return [...presets].sort((a, b) => used(b.id) - used(a.id) || base(a.id) - base(b.id));
}

export function suggestMeal(presets: readonly MealPreset[], missingProtein: number, allergies: readonly string[]): MealPreset | null {
  if (missingProtein <= 20) return null;
  const ok = presets.filter((p) => p.proteinG > 0 && !conflicts(p.name, allergies));
  const enough = ok.filter((p) => p.proteinG >= missingProtein).sort((a, b) => a.kcal - b.kcal);
  return enough[0] ?? [...ok].sort((a, b) => b.proteinG - a.proteinG || a.kcal - b.kcal)[0] ?? null;
}

export const PRESETS: MealPreset[] = [
  { id: 'home', name: '집밥 (밥, 고기나 생선, 나물, 국)', kcal: 650, proteinG: 35, approx: true, kind: 'home' },
  { id: 'egg-yogurt', name: '계란 2개 + 그릭요거트', kcal: 300, proteinG: 25, approx: true, kind: 'home' },
  { id: 'chicken-breast', name: '닭가슴살 1팩 (100g)', kcal: 120, proteinG: 23, approx: true, kind: 'home' },
  { id: 'protein', name: '단백질 보충제 1스쿱', kcal: 120, proteinG: 24, approx: true, kind: 'supplement' },
  { id: 'hoedeopbap', name: '회덮밥', kcal: 600, proteinG: 30, approx: true, kind: 'out' },
  { id: 'gukbap', name: '국밥 (밥 포함)', kcal: 750, proteinG: 35, approx: true, kind: 'out' },
  { id: 'jeyuk', name: '제육덮밥', kcal: 850, proteinG: 30, approx: true, kind: 'out' },
  { id: 'chicken', name: '치킨 반 마리', kcal: 900, proteinG: 55, approx: true, kind: 'out' },
];

/** 다음 방학의 첫 4주 감량을 건너뛸지. 직전 학기 허리둘레가 2cm 미만으로 늘었을 때 */
export function canSkipCut(logs: readonly DailyLog[], semester: Phase): boolean {
  const start = latestMeasure(logs, 'waistCm', addDays(semester.startDate, 20), addDays(semester.startDate, -14));
  const end = latestMeasure(logs, 'waistCm', addDays(phaseEnd(semester), 7), addDays(phaseEnd(semester), -27));
  return !!start && !!end && end.value - start.value < 2;
}
