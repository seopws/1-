// 측정 시점별 예상 범위. 측정값이 들어오면 실제 속도로 남은 시점을 보정한다.
import type { MaxTest, Phase } from '@/types';
import { diffDays, mondayOf, addDays } from './date';
import { clamp } from './nutrition';
import { phaseEnd } from './roadmap';

export type Metric = 'weight' | 'bench' | 'squat' | 'incline8' | 'pullup';
export const METRIC_KO: Record<Metric, string> = { weight: '체중', bench: '벤치프레스', squat: '스쿼트', incline8: '인클라인 8회', pullup: '풀업' };
type Range = [number, number];
interface Row { weight: Range; bench: Range; squat: Range; incline8: Range; pullup: Range }
const TABLE: Row[] = [
  { weight: [63, 63], bench: [77.5, 82.5], squat: [82.5, 90], incline8: [50, 52.5], pullup: [10, 12] },
  { weight: [66.5, 66.5], bench: [82.5, 90], squat: [92.5, 105], incline8: [52.5, 57.5], pullup: [11, 14] },
  { weight: [65.5, 65.5], bench: [85, 92.5], squat: [97.5, 110], incline8: [55, 60], pullup: [12, 16] },
  { weight: [69, 69], bench: [90, 97.5], squat: [107.5, 120], incline8: [57.5, 62.5], pullup: [13, 18] },
  { weight: [68, 68], bench: [92.5, 100], squat: [112.5, 125], incline8: [60, 65], pullup: [15, 20] },
];
const REF: Record<Metric, number> = { weight: 65, bench: 75, squat: 75, incline8: 45, pullup: 8 };

/** 측정 주(방학·학기 구간의 마지막 주 월요일) */
export const measureWeeks = (phases: Phase[]) => phases.filter((p) => p.kind === 'vacation' || p.kind === 'semester').map((p) => mondayOf(phaseEnd(p)));

export interface ForecastRow { date: string; range: Range; adjusted: boolean }
export interface ForecastInput { phases: Phase[]; start: Record<Metric, number>; measured: Partial<Record<Metric, { date: string; value: number }[]>> }
export interface Forecast { rows: ForecastRow[]; note?: string }

export function forecast(metric: Metric, input: ForecastInput): Forecast {
  const weeks = measureWeeks(input.phases).slice(0, TABLE.length);
  const t0 = input.phases[0].startDate;
  // 예시와 다른 시작값이면 근력은 비율로, 체중과 풀업은 차이로 옮긴다.
  const s0 = input.start[metric];
  const move = (v: number) => (metric === 'bench' || metric === 'squat' || metric === 'incline8' ? (v * s0) / REF[metric] : v + (s0 - REF[metric]));
  const plan = [{ date: t0, lo: s0, hi: s0 }, ...weeks.map((date, i) => ({ date, lo: move(TABLE[i][metric][0]), hi: move(TABLE[i][metric][1]) }))];
  const mid = (p: { lo: number; hi: number }) => (p.lo + p.hi) / 2;
  /** 원 계획의 중앙값을 날짜로 선형 보간 */
  const planAt = (date: string) => {
    for (let i = 1; i < plan.length; i++) {
      if (date <= plan[i].date) {
        const span = diffDays(plan[i - 1].date, plan[i].date) || 1;
        return mid(plan[i - 1]) + ((mid(plan[i]) - mid(plan[i - 1])) * Math.max(0, diffDays(plan[i - 1].date, date))) / span;
      }
    }
    return mid(plan[plan.length - 1]);
  };
  const ms = [...(input.measured[metric] ?? [])].filter((m) => m.date > t0).sort((a, b) => a.date.localeCompare(b.date));
  const last = ms.at(-1);
  if (!last) return { rows: plan.slice(1).map((p) => ({ date: p.date, range: [p.lo, p.hi], adjusted: false })) };
  const prev = ms.at(-2) ?? { date: t0, value: s0 };
  const spanWeeks = Math.max(1, diffDays(prev.date, last.date)) / 7;
  const rate = (last.value - prev.value) / spanWeeks;
  let at = last.date; let center = last.value;
  const rows = plan.slice(1).map((p, i): ForecastRow => {
    if (p.date <= last.date) return { date: p.date, range: [p.lo, p.hi], adjusted: false };
    const w = diffDays(at, p.date) / 7;
    const planned = mid(p) - planAt(at);
    if (metric === 'weight') {
      // 감량과 증량이 번갈아 오므로 방향은 계획을 따르고, 계획 대비 진행 비율(0~1.5배)만 곱한다.
      const expected = planAt(last.date) - planAt(prev.date);
      center += planned * (Math.abs(expected) < 0.05 ? 1 : clamp(0, 1.5, (last.value - prev.value) / expected));
    } else center += clamp(0, (Math.max(0, planned / w) || 0) * 1.5, rate) * w;
    at = p.date;
    const half = (plan[i + 1].hi - plan[i + 1].lo) / 2;
    return { date: p.date, range: [center - half, center + half], adjusted: true };
  });
  return { rows, note: '이전 측정 대비 실제 속도로 보정함' };
}

export const testSeries = (tests: MaxTest[], key: 'benchKg' | 'squatKg' | 'incline8Kg' | 'pullupReps') =>
  tests.filter((t) => t[key] != null).map((t) => ({ date: t.date, value: t[key]! }));
export const nextMeasure = (phases: Phase[], date: string) => measureWeeks(phases).find((d) => addDays(d, 6) >= date);
