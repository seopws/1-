// 테스토스테론 게이지: 실제 호르몬 수치가 아니라 앱의 실천 점수
import type { FoodLog } from '@/types';
import { addDays, datesBetween } from './date';
import { dietPlan, sumIntake } from './nutrition';
import { phaseAt } from './roadmap';
import { adherence, dayPlan, isPaused, type TrainingData } from './schedule';

export interface GaugeData extends TrainingData { foodBy: Map<string, FoodLog[]> }
export const DAILY_DROP = 12;
export const FIRST_VALUE = 50;

export interface Charge { workout: number; cardio: number; protein: number; kcal: number; sleep: number; skinAm: number; skinPm: number; total: number }
const ZERO: Charge = { workout: 0, cardio: 0, protein: 0, kcal: 0, sleep: 0, skinAm: 0, skinPm: 0, total: 0 };

/** 하루 충전량. 기록에서 매번 다시 계산하므로 완료를 여러 번 눌러도 중복되지 않는다. 최대 16. */
export function chargeOf(d: GaugeData, date: string): Charge {
  if (isPaused(d.pauses, date)) return ZERO;
  const phase = phaseAt(d.phases, date);
  if (!phase) return ZERO;
  const a = adherence(d, date);
  const log = d.dailyBy.get(date);
  const foods = d.foodBy.get(date) ?? [];
  const sum = sumIntake(foods);
  const plan = dietPlan(phase, date);
  const c = {
    workout: a.done ? (a.cardioPlanned ? 5 : 7) : 0,
    cardio: a.cardioPlanned && a.cardioDone ? 2 : 0,
    protein: sum.proteinG >= plan.proteinG * 0.9 ? 3 : 0,
    kcal: foods.length && Math.abs(sum.kcal - plan.kcal) <= plan.kcal * 0.1 ? 2 : 0,
    sleep: (log?.sleepHours ?? 0) >= 7 ? 2 : (log?.sleepHours ?? 0) >= 6 ? 1 : 0,
    skinAm: log?.doneTaskIds.includes('skin_am') ? 1 : 0,
    skinPm: log?.doneTaskIds.includes('skin_pm') ? 1 : 0,
  };
  return { ...c, total: Math.min(16, Object.values(c).reduce((x, y) => x + y, 0)) };
}

export interface GaugeDay { date: string; open: number; charge: Charge; close: number; paused: boolean }
/** 첫날 50에서 시작해 매일 04:00에 12를 뺀다. 멈춤 기간에는 수치를 고정한다. */
export function gaugeSeries(d: GaugeData, start: string, end: string): GaugeDay[] {
  const out: GaugeDay[] = [];
  let v = FIRST_VALUE;
  for (const date of datesBetween(start, end)) {
    const paused = isPaused(d.pauses, date);
    if (out.length && !paused) v = Math.max(0, v - DAILY_DROP);
    const charge = chargeOf(d, date);
    const open = v;
    v = Math.min(100, v + charge.total);
    out.push({ date, open, charge, close: v, paused });
  }
  return out;
}

const drop = (v: number) => Math.max(0, Math.min(100, v) - DAILY_DROP);
/** 운동하는 날에만 보여주는 내일 예상. 지금까지 기록한 다른 항목은 그대로 둔다. */
export function tomorrow(d: GaugeData, day: GaugeDay): { train: number; skip: number } | null {
  const plan = dayPlan(d, day.date);
  if (plan.kind !== 'workout' || isPaused(d.pauses, addDays(day.date, 1))) return null;
  const others = day.charge.total - day.charge.workout - day.charge.cardio;
  return { train: drop(day.open + Math.min(16, others + 7)), skip: drop(day.open + others) };
}

export const gaugeState = (v: number) => (v >= 80 ? '최고조' : v >= 60 ? '활성' : v >= 40 ? '보통' : v >= 20 ? '저하' : '방전');
export type TaskId = 'skin_am' | 'skin_pm' | 'sleep' | 'protein' | 'kcal' | 'workout';
/** 방전일 때 크게 보여줄 가장 쉬운 미완료 항목 */
export function easiest(c: Charge): TaskId | null {
  if (!c.skinAm) return 'skin_am';
  if (!c.skinPm) return 'skin_pm';
  if (!c.sleep) return 'sleep';
  if (!c.protein) return 'protein';
  if (!c.kcal) return 'kcal';
  if (!c.workout) return 'workout';
  return null;
}
