// 실측과 판정: 미 해군 둘레식, 오차 범위 판정, 4주 신호, 유지 칼로리 보정
import type { BodyScan, DailyLog, Profile, TapeLog, WorkoutLog } from '@/types';
import { addDays, diffDays } from './date';
import { mean } from './group';
import { clamp, MAX_OFFSET } from './nutrition';
import { oneRmSeries } from './training';

export type NavyResult = { ok: true; pct: number } | { ok: false; reason: string };
export function navyBodyFat(sex: Profile['sex'], heightCm: number, neck?: number, waist?: number, hip?: number): NavyResult {
  if (neck == null || waist == null) return { ok: false, reason: '목과 허리 둘레가 필요함' };
  const log = Math.log10;
  if (sex === 'female') {
    if (hip == null) return { ok: false, reason: '둘레 추정 생략: 엉덩이 둘레가 없음' };
    if (waist + hip <= neck) return { ok: false, reason: '허리와 엉덩이 합이 목보다 커야 함. 입력값 확인' };
    return { ok: true, pct: 495 / (1.29579 - 0.35004 * log(waist + hip - neck) + 0.221 * log(heightCm)) - 450 };
  }
  if (waist <= neck) return { ok: false, reason: '허리가 목보다 커야 함. 입력값 확인' };
  return { ok: true, pct: 495 / (1.0324 - 0.19077 * log(waist - neck) + 0.15456 * log(heightCm)) - 450 };
}

export interface Measured { date: string; fatKg: number; leanKg: number; weightKg: number; n: number }
const avgScan = (xs: BodyScan[]): Measured => {
  const weightKg = mean(xs.map((x) => x.weightKg))!;
  const fatKg = mean(xs.map((x) => x.fatKg))!;
  return { date: xs[xs.length - 1].date, fatKg, weightKg, leanKg: weightKg - fatKg, n: xs.length };
};
/** 첫 측정 뒤 7일과 마지막 측정 앞 7일을 각각 평균 낸다. */
export function scanPair(scans: BodyScan[]): { first?: Measured; last?: Measured } {
  const s = [...scans].sort((a, b) => a.date.localeCompare(b.date));
  if (!s.length) return {};
  const first = s.filter((x) => diffDays(s[0].date, x.date) < 7);
  const end = s[s.length - 1].date;
  const last = s.filter((x) => diffDays(x.date, end) < 7 && !first.includes(x));
  return { first: avgScan(first), last: last.length ? avgScan(last) : undefined };
}
export type Verdict = '확인됨' | '아직 오차 범위 안' | '측정이 더 필요함';
export function judgeChange(first: Measured | undefined, last: Measured | undefined, detect: Profile['detectKg']) {
  if (!first || !last) return null;
  const fat = last.fatKg - first.fatKg;
  const lean = last.leanKg - first.leanKg;
  const enough = first.n >= 3 && last.n >= 3;
  const v = (x: number, min: number): Verdict => (!enough ? '측정이 더 필요함' : Math.abs(x) + 1e-9 >= min ? '확인됨' : '아직 오차 범위 안');
  return { fat, lean, fatVerdict: v(fat, detect.fat), leanVerdict: v(lean, detect.lean), n: [first.n, last.n] as const };
}

export type Trend = -1 | 0 | 1;
export interface Signals { weight?: Trend; waist?: Trend; strength?: Trend; text: string; deltas: { label: string; delta: number; unit: string; trend: Trend }[] }
const trend = (d: number, t: number): Trend => (d >= t ? 1 : d <= -t ? -1 : 0);

/** 최근 4주와 직전 4주를 비교한다. */
export function fourWeekSignals(daily: DailyLog[], tapes: TapeLog[], workouts: WorkoutLog[], today: string): Signals {
  const mid = addDays(today, -28); const from = addDays(today, -56);
  const recent = (x: string) => x > mid && x <= today;
  const before = (x: string) => x > from && x <= mid;
  const deltas: Signals['deltas'] = [];
  const cmp = (label: string, unit: string, t: number, xs: { date: string; v?: number }[], pick: (v: number[]) => number | undefined = mean) => {
    const vals = (f: (x: string) => boolean) => xs.filter((x) => x.v != null && f(x.date)).map((x) => x.v!);
    const a = pick(vals(before)); const b = pick(vals(recent));
    if (a == null || b == null) return undefined;
    const r = { label, delta: b - a, unit, trend: trend(b - a, t) };
    deltas.push(r);
    return r.trend;
  };
  const top = (v: number[]) => (v.length ? Math.max(...v) : undefined);
  const weight = cmp('체중', 'kg', 0.5, daily.map((d) => ({ date: d.date, v: d.weightKg })));
  const waist = cmp('허리', 'cm', 1, tapes.map((t) => ({ date: t.date, v: t.waistCm })));
  const parts = [
    cmp('팔', 'cm', 1, tapes.map((t) => ({ date: t.date, v: t.armCm }))),
    cmp('어깨', 'cm', 1, tapes.map((t) => ({ date: t.date, v: t.shoulderCm }))),
    cmp('벤치 예상 1RM', 'kg', 2.5, oneRmSeries('bench', workouts).map((x) => ({ date: x.date, v: x.oneRm })), top),
    cmp('스쿼트 예상 1RM', 'kg', 2.5, oneRmSeries('squat', workouts).map((x) => ({ date: x.date, v: x.oneRm })), top),
  ].filter((x): x is Trend => x != null);
  const strength = parts.length ? combine(parts) : undefined;
  return { weight, waist, strength, text: signalText(weight, waist, strength), deltas };
}
/** 증가만 있으면 증가, 감소만 있으면 감소, 섞이거나 변동이 없으면 그대로 */
export const combine = (xs: Trend[]): Trend => (xs.includes(1) && !xs.includes(-1) ? 1 : xs.includes(-1) && !xs.includes(1) ? -1 : 0);
export function signalText(w?: Trend, waist?: Trend, s?: Trend): string {
  if (w == null || waist == null || s == null) return '판단하기에 이름';
  if (w === -1 && waist === -1 && s >= 0) return '지방 위주로 빠지고 근육은 지켜지는 중일 가능성이 큼';
  if (w === -1 && waist === 0 && s === -1) return '근육이 빠지고 있을 수 있음. 칼로리, 단백질, 수면 확인';
  if (w === 0 && waist === -1 && s === 1) return '지방이 줄고 근육이 늘고 있을 가능성이 큼';
  if (w === 1 && waist === 0 && s === 1) return '근육 위주로 늘고 있을 가능성이 큼';
  if (w === 1 && waist === 1 && s === 0) return '지방 위주로 늘고 있을 가능성이 큼. 칼로리 확인';
  return '판단하기에 이름';
}

/** 4주 실제 체중 변화와 예상 변화의 차이로 유지 칼로리 보정값을 고친다. */
export const correctOffset = (prev: number, actualKg: number, predictedKg: number) =>
  clamp(-MAX_OFFSET, MAX_OFFSET, Math.round(prev - clamp(-150, 150, ((actualKg - predictedKg) * 7700) / 28)));
