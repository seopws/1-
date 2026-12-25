// 통계 화면 집계: 부위별 세트, 종목별 볼륨, 실측 시리즈
import type { BodyScan, DailyLog, Exercise, Phase, Profile, TapeLog, WorkoutLog } from '@/types';
import { addDays, diffDays, lastDayOfMonth, maxDate, minDate, mondayOf } from './date';
import { navyBodyFat } from './judge';
import { phaseEnd } from './roadmap';
import { plannedWeekSets, type TrainingData } from './schedule';
import { finished, muscleSets, setVolume, type MuscleSets } from './training';

export interface SetSummary { from: string; to: string; done: MuscleSets; plan: MuscleSets; doneTotal: number; planTotal: number }
const total = (m: MuscleSets) => Object.values(m).reduce((a, s) => a + s.direct, 0);
const inPlan = (phases: Phase[], d: string) => d >= mondayOf(phases[0].startDate) && d <= phaseEnd(phases[phases.length - 1]);

function summary(d: TrainingData, from: string, to: string, mondays: string[]): SetSummary {
  const done = muscleSets(d.workouts.filter((w) => finished(w) && w.date >= from && w.date <= to), d.exerciseBy);
  const plan: MuscleSets = {};
  for (const m of mondays) if (inPlan(d.phases, addDays(m, 6))) for (const [k, s] of Object.entries(plannedWeekSets(d, maxDate(m, d.phases[0].startDate))) as [keyof MuscleSets, { direct: number; indirect: number }][]) {
    const t = (plan[k] ??= { direct: 0, indirect: 0 });
    t.direct += s.direct; t.indirect += s.indirect;
  }
  return { from, to, done, plan, doneTotal: total(done), planTotal: total(plan) };
}
export const weekSummary = (d: TrainingData, date: string) => { const m = mondayOf(date); return summary(d, m, addDays(m, 6), [m]); };
/** 월별 계획은 그 달에 월요일이 있는 주를 더한다. 기록도 같은 주 범위로 센다. */
export function monthSummary(d: TrainingData, ym: string) {
  const first = `${ym}-01`; const last = lastDayOfMonth(ym);
  const mondays: string[] = [];
  for (let m = mondayOf(addDays(first, 6)); m <= last; m = addDays(m, 7)) mondays.push(m);
  return summary(d, mondays[0], addDays(mondays[mondays.length - 1], 6), mondays);
}

export interface Point { date: string; value: number }
export function volumeSeries(exerciseId: string, workouts: WorkoutLog[], exBy: Map<string, Exercise>, bodyKg: (date: string) => number): Point[] {
  const by = new Map<string, number>();
  for (const w of workouts) if (finished(w)) for (const e of w.exercises) if (e.exerciseId === exerciseId) {
    const v = e.sets.reduce((a, s) => a + setVolume(exBy.get(exerciseId), s, bodyKg(w.date)), 0);
    if (v) by.set(w.date, (by.get(w.date) ?? 0) + v);
  }
  return [...by].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

/** 둘레로 추정한 체지방. 체중은 그날부터 7일 안의 가장 가까운 기록을 쓴다. */
export interface TapeFat { date: string; pct: number; weightKg: number; fatKg: number; leanKg: number }
export function tapeFat(p: Profile, tapes: TapeLog[], daily: DailyLog[], scans: BodyScan[]): TapeFat[] {
  const weights = [...daily.filter((x) => x.weightKg).map((x) => ({ date: x.date, kg: x.weightKg! })), ...scans.map((s) => ({ date: s.date, kg: s.weightKg })), { date: p.startedOn, kg: p.weightKg }];
  return tapes.flatMap((t) => {
    const r = navyBodyFat(p.sex, p.heightCm, t.neckCm, t.waistCm, t.hipCm);
    if (!r.ok) return [];
    const near = [...weights].sort((a, b) => Math.abs(diffDays(a.date, t.date)) - Math.abs(diffDays(b.date, t.date)))[0];
    if (Math.abs(diffDays(near.date, t.date)) > 7) return [];
    const fatKg = (near.kg * r.pct) / 100;
    return [{ date: t.date, pct: r.pct, weightKg: near.kg, fatKg, leanKg: near.kg - fatKg }];
  });
}

/** 그래프 범위. 짧은 범위는 시작 직후에도 한 달·석 달 폭을 유지한다. */
export function chartRange(range: '1m' | '3m' | 'all', start: string, today: string, end: string): [string, string] {
  if (range === 'all') return [start, end];
  const n = range === '1m' ? 30 : 91;
  const from = maxDate(start, addDays(today, -n));
  return [from, minDate(maxDate(end, today), maxDate(today, addDays(from, n)))];
}
