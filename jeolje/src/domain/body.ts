// 몸 변화 예상: 지방·근육·일시적 수분. 기록에서 매번 다시 계산하고 저장하지 않는다.
import { MUSCLE_CM3, SIZED_MUSCLES } from '@/data/muscles';
import type { BodyEstimate, FoodLog, MuscleId } from '@/types';
import { addDays, datesBetween, diffDays, minDate, mondayOf } from './date';
import type { GaugeData } from './gauge';
import { clamp, dietPlan, offsetAt, slotPlan, SLOTS, sumIntake } from './nutrition';
import { phaseAt, phaseEnd } from './roadmap';
import { adherence, dayPlan, plannedWeekSets } from './schedule';
import { finished, muscleSets, stimulus, type MuscleSets } from './training';

export const KCAL_PER_G_FAT = 7.7;
export const MUSCLE_G_PER_DAY = 8;
export const MUSCLE_DENSITY = 1.06;
const SAFE_CAP = 500;
const DEFAULT_STORE = 0.85;

/** 추가 음식의 성분별 저장률. 성분을 모르는 칼로리와 알코올은 0.85로 본다. */
export function storeRate(extra: FoodLog[]): number {
  let sum = 0; let kcal = 0; let known = false;
  for (const f of extra) {
    if (f.kcal <= 0) continue;
    const cp = (f.carbG ?? 0) * 4 + (f.proteinG ?? 0) * 4;
    const fat = (f.fatG ?? 0) * 9;
    if (cp + fat > 0) known = true;
    const total = Math.max(f.kcal, cp + fat);
    sum += cp * 0.8 + fat * 0.93 + (total - cp - fat) * DEFAULT_STORE;
    kcal += total;
  }
  return known && kcal > 0 ? sum / kcal : DEFAULT_STORE;
}

export interface DayInput {
  kcal: number; maintenance: number; plannedDeficit: number; extra: FoodLog[];
  proteinG: number; bodyKg: number; plan: 0 | 1; avgBalance7: number;
  alcoholG: number; trained: boolean; extraCarbOverPlan: number; muscleBlocked?: boolean;
}
export interface DayChange { fatG: number; muscleG: number; waterG: number; balance: number; capped: boolean }

export function dayChange(i: DayInput): DayChange {
  const balance = i.kcal - i.maintenance;
  const cap = i.plannedDeficit > 0 ? i.plannedDeficit * 1.1 : SAFE_CAP;
  const capped = balance < 0 && -balance > cap + 1e-9;
  const fatG = balance < 0 ? -Math.min(-balance, cap) / KCAL_PER_G_FAT : (balance * storeRate(i.extra)) / KCAL_PER_G_FAT;
  const protein = Math.min(1, i.proteinG / (i.bodyKg * 1.6));
  const energy = clamp(0, 1, (500 + i.avgBalance7) / 500);
  const alcohol = i.trained && i.alcoholG >= i.bodyKg * 1.5 ? 0.76 : 1;
  const muscleG = i.muscleBlocked ? 0 : MUSCLE_G_PER_DAY * i.plan * protein * energy * alcohol;
  return { fatG, muscleG, waterG: clamp(0, 100, i.extraCarbOverPlan) * 4, balance, capped };
}

/** 하루 근육 증가량을 최근 7일 자극 세트로 나눈다. 합은 전체와 같다. */
export function distribute(muscleG: number, sets: MuscleSets): Partial<Record<MuscleId, number>> {
  const share = SIZED_MUSCLES.map((m) => { const s = stimulus(sets[m]); return (MUSCLE_CM3[m]! * s) / (s + 10); });
  const total = share.reduce((a, b) => a + b, 0);
  return Object.fromEntries(SIZED_MUSCLES.map((m, i) => [m, total ? (muscleG * share[i]) / total : 0]));
}
/** 증가율(0.01 = 1%) */
export const growthRate = (m: MuscleId, g: number) => (MUSCLE_CM3[m] ? g / (MUSCLE_CM3[m]! * MUSCLE_DENSITY) : 0);

export interface BodyData extends GaugeData { today: string }
export type DayKind = 'recorded' | 'today' | 'empty' | 'projected';
export interface BodyDay extends BodyEstimate {
  kind: DayKind; balance?: number; capped?: boolean; total: { fatG: number; muscleG: number; byPart: Partial<Record<MuscleId, number>> };
  /** 비어 있는 끼니를 계획대로 채워 계산했는지 */
  assumed?: boolean;
}

export function bodyKgOn(d: BodyData, date: string): number {
  let best: string | undefined;
  for (const [k, v] of d.dailyBy) if (v.weightKg && k <= date && (!best || k > best)) best = k;
  return (best && d.dailyBy.get(best)!.weightKg) || d.profile.weightKg;
}

interface Intake { kcal: number; proteinG: number; carbOver: number; alcoholG: number; extra: FoodLog[]; assumed: boolean }
/** 그날 먹은 양. 기록이 전혀 없으면 null이고 0kcal로 보지 않는다. */
export function intakeOf(d: BodyData, date: string, fillRest: boolean): Intake | null {
  const logs = d.foodBy.get(date) ?? [];
  const phase = phaseAt(d.phases, date);
  if (!phase) return null;
  const plan = dietPlan(phase, date);
  const extra = logs.filter((l) => l.kind === 'extra');
  const planned = logs.filter((l) => l.kind === 'planned');
  if (!logs.length && !fillRest) return null;
  const sum = sumIntake(logs);
  // 오늘은 남은 끼니를, 추가 음식만 적은 날은 모든 끼니를 계획대로 먹은 것으로 본다.
  // 끼니 구분 없이 하루치로 적은 기록이 있으면 그대로 하루 전체로 본다.
  const slots = planned.some((l) => !l.slot) ? [] : slotPlan(plan).filter((s) => !planned.some((l) => l.slot === s.id));
  const fill = fillRest || !planned.length ? slots : [];
  const add = (k: 'kcal' | 'proteinG' | 'carbG') => fill.reduce((a, s) => a + s[k], 0);
  const carbKnown = planned.every((l) => l.carbG != null);
  const extraCarb = extra.reduce((a, l) => a + (l.carbG ?? 0), 0);
  return {
    kcal: sum.kcal + add('kcal'), proteinG: sum.proteinG + add('proteinG'), alcoholG: sum.alcoholG, extra, assumed: fill.length > 0,
    carbOver: carbKnown ? sum.carbG + add('carbG') - plan.carbG : extraCarb,
  };
}

/** start부터 end까지 하루씩 계산한다. 오늘 이후는 계획을 100% 지킨 경우로 채운다. */
export function bodySeries(d: BodyData, start: string, end: string): BodyDay[] {
  const out: BodyDay[] = [];
  const balances = new Map<string, number>();
  const lifts = d.workouts.filter((w) => finished(w) && w.exercises.length);
  const liftDates = [...new Set(lifts.map((w) => w.date))].sort();
  const planCache = new Map<string, MuscleSets>();
  const total = { fatG: 0, muscleG: 0, byPart: {} as Partial<Record<MuscleId, number>> };
  let deepRun = 0;

  for (const date of datesBetween(start, end)) {
    const phase = phaseAt(d.phases, date);
    const future = date > d.today;
    const isToday = date === d.today;
    const push = (x: Partial<BodyDay> & { kind: DayKind }) => out.push({ date, recorded: x.kind === 'recorded', muscleByPart: {}, ...x, total: { ...total, byPart: { ...total.byPart } } });
    if (!phase) { push({ kind: 'empty' }); continue; }
    const plan = dietPlan(phase, date);
    const maintenance = plan.maintenance + offsetAt(d.profile, date);
    let input: Intake | null;
    if (future) input = { kcal: plan.kcal, proteinG: plan.proteinG, carbOver: 0, alcoholG: 0, extra: [], assumed: false };
    else input = intakeOf(d, date, isToday);
    if (!input) { deepRun = 0; push({ kind: 'empty' }); continue; }

    const balance = input.kcal - maintenance;
    balances.set(date, balance);
    deepRun = balance < -500 ? deepRun + 1 : 0;
    const last7: number[] = [];
    for (let i = 0; i < 7; i++) { const b = balances.get(addDays(date, -i)); if (b != null) last7.push(b); }
    const lastLift = liftDates.filter((x) => x <= date).pop();
    const idle = !future && diffDays(lastLift ?? start, date) > 21;
    const blocked = idle || deepRun >= 14;
    const ad = future ? null : adherence(d, date);
    const bodyKg = bodyKgOn(d, date);
    const c = dayChange({
      kcal: input.kcal, maintenance, plannedDeficit: Math.max(0, -plan.delta), extra: input.extra, proteinG: input.proteinG, bodyKg,
      plan: future || ad!.done ? 1 : 0, avgBalance7: last7.reduce((a, b) => a + b, 0) / last7.length, alcoholG: input.alcoholG,
      trained: !future && liftDates.includes(date), extraCarbOverPlan: input.carbOver, muscleBlocked: blocked,
    });
    let sets: MuscleSets;
    if (future) {
      const key = mondayOf(date);
      if (!planCache.has(key)) planCache.set(key, plannedWeekSets(d, date));
      sets = planCache.get(key)!;
    } else {
      const from = addDays(date, -6);
      sets = muscleSets(lifts.filter((w) => w.date >= from && w.date <= date), d.exerciseBy);
    }
    const byPart = distribute(c.muscleG, sets);
    // 오늘 기록이 하나도 없으면 누적에는 넣지 않고 하루 예상만 보여준다.
    const counts = !isToday || (d.foodBy.get(date)?.length ?? 0) > 0;
    if (counts) {
      total.fatG += c.fatG; total.muscleG += c.muscleG;
      for (const m of SIZED_MUSCLES) total.byPart[m] = (total.byPart[m] ?? 0) + (byPart[m] ?? 0);
    }
    const warning = blocked ? '줄었을 수 있음, 측정 필요' : c.capped ? '과도한 결손으로 표시 제한' : undefined;
    push({ kind: future ? 'projected' : isToday ? 'today' : 'recorded', recorded: !future && counts, fatG: c.fatG, muscleG: c.muscleG, waterG: c.waterG, balance, capped: c.capped, muscleByPart: byPart, warning, assumed: input.assumed });
  }
  return out;
}

/** 오늘 운동을 마쳤다고 가정했을 때의 근육 예상 */
export function muscleIfDone(day: BodyDay, d: BodyData): number | null {
  if (day.muscleG == null || day.muscleG > 0 || day.warning === '줄었을 수 있음, 측정 필요') return null;
  const plan = dayPlan(d, day.date);
  if (plan.kind !== 'workout' && plan.kind !== 'rest') return null;
  const i = intakeOf(d, day.date, true);
  if (!i || day.balance == null) return null;
  return dayChange({ kcal: i.kcal, maintenance: i.kcal - day.balance, plannedDeficit: 0, extra: [], proteinG: i.proteinG, bodyKg: bodyKgOn(d, day.date), plan: 1, avgBalance7: day.balance, alcoholG: 0, trained: false, extraCarbOverPlan: 0 }).muscleG;
}

/** 음식 하나를 더했을 때 그날 예상이 얼마나 바뀌는지와, 더한 뒤의 하루 합계 */
export function foodImpact(d: BodyData, date: string, log: FoodLog): { fatG: number; waterG: number; day: { fatG: number; waterG: number } } | null {
  const phase = phaseAt(d.phases, date);
  if (!phase) return null;
  const plan = dietPlan(phase, date);
  const maintenance = plan.maintenance + offsetAt(d.profile, date);
  const calc = (foodBy: Map<string, FoodLog[]>) => {
    const i = intakeOf({ ...d, foodBy }, date, true)!;
    return dayChange({ kcal: i.kcal, maintenance, plannedDeficit: Math.max(0, -plan.delta), extra: i.extra, proteinG: 0, bodyKg: 1, plan: 0, avgBalance7: 0, alcoholG: 0, trained: false, extraCarbOverPlan: i.carbOver });
  };
  const others = (d.foodBy.get(date) ?? []).filter((l) => l.id !== log.id);
  const a = calc(new Map([[date, others]]));
  const b = calc(new Map([[date, [...others, log]]]));
  return { fatG: b.fatG - a.fatG, waterG: b.waterG - a.waterG, day: { fatG: b.fatG, waterG: b.waterG } };
}

// ── 3D 뷰어용 두께 ────────────────────────────────────
export const bodySurfaceM2 = (heightCm: number, weightKg: number) => Math.sqrt((heightCm * weightKg) / 3600);
/** 지방 변화를 몸 전체에 고르게 편 두께(mm) */
export const fatThicknessMm = (fatKg: number, heightCm: number, weightKg: number) => ((fatKg * 1000) / 0.9 / (bodySurfaceM2(heightCm, weightKg) * 10000)) * 10;
export const anchorAreaCm2 = (r: number, heightCm: number) => Math.PI * (r * heightCm) ** 2;
export const muscleThicknessMm = (gainG: number, areaCm2: number) => (areaCm2 > 0 ? (gainG / MUSCLE_DENSITY / areaCm2) * 10 : 0);

/** 구간 끝(계획 100%)까지의 누적 예상 */
export function phaseGoalTotal(d: BodyData, start: string, date: string): BodyDay | undefined {
  const phase = phaseAt(d.phases, date) ?? d.phases[0];
  const planOnly: BodyData = { ...d, today: addDays(start, -1), foodBy: new Map(), workouts: [], pauses: [], dailyBy: new Map() };
  return bodySeries(planOnly, start, minDate(phaseEnd(phase), addDays(start, 600))).at(-1);
}
export { SLOTS };
