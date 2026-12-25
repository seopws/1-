import { addDays, diffDays, mondayOf, weekday, type ISODate } from './date';
import type { DailyLog, Product, SkinLog, SkinStage, SkinState, TreatmentId } from './types';

export interface Treatment { id: TreatmentId; name: string; buy: string; good: string; caution: string; everyDays: 1 | 2 | 3; rx: boolean }
export const TREATMENTS: Treatment[] = [
  { id: 'benzoyl', name: '벤조일퍼옥사이드', buy: '약국 일반의약품', good: '붉은 트러블', caution: '낮은 농도로 이틀에 한 번부터. 수건과 베갯잇이 탈색됩니다.', everyDays: 2, rx: false },
  { id: 'salicylic', name: '살리실산 2%', buy: '약국 일반의약품', good: '블랙헤드, 막힌 모공', caution: '효과 근거는 더 약합니다. 건조하면 횟수를 줄이세요.', everyDays: 2, rx: false },
  { id: 'azelaic', name: '아젤라산', buy: '약국 일반의약품', good: '트러블과 자국', caution: '처음에 따가울 수 있습니다.', everyDays: 1, rx: false },
  { id: 'retinoid', name: '아다팔렌, 트레티노인', buy: '피부과 처방', good: '트러블과 막힌 모공', caution: '자극과 햇빛에 민감해집니다. 처방대로만 쓰세요.', everyDays: 1, rx: true },
];

export const RED_FLAGS = [
  { id: 'nodule', label: '깊고 아픈 멍울이 있다' },
  { id: 'scar', label: '패인 흉터가 생기기 시작했다' },
  { id: 'worse', label: '진정 2주 뒤에도 트러블이 늘었다' },
  { id: 'itchy-rash', label: '비슷한 크기의 가려운 발진이 한꺼번에 올라왔다' },
] as const;
export const EMERGENCY = 'emergency';

export interface RoutineStep { id: string; label: string; note?: string }

/** 오늘 바르는 날인지 */
export const treatmentDue = (t: NonNullable<SkinState['treatment']>, date: ISODate) =>
  date >= t.startDate && diffDays(t.startDate, date) % t.everyDays === 0;

/** 다시 시도하는 앰플은 처음 2주 동안 월·수·금만 */
const retryDue = (p: Product, date: ISODate) => date >= p.startDate && (diffDays(p.startDate, date) >= 14 || [0, 2, 4].includes(weekday(date)));

const active = (p: Product, date: ISODate) => p.startDate <= date && (!p.endDate || p.endDate >= date);

/** 단계별 아침·저녁 루틴. 처방이 있으면 처방이 치료 성분을 대신한다. */
export function routine(state: SkinState, products: readonly Product[], date: ISODate): { am: RoutineStep[]; pm: RoutineStep[] } {
  const rx = products.filter((p) => p.prescribed && active(p, date));
  const rxFor = (slot: 'am' | 'pm') => rx.filter((p) => (p.slot ?? 'pm') === slot || p.slot === 'both').map((p): RoutineStep => ({ id: `rx-${p.id}`, label: p.name, note: '처방대로' }));
  const am: RoutineStep[] = [
    { id: 'am-cleanse', label: '미온수 세안' },
    ...rxFor('am'),
    { id: 'am-moist', label: '수분크림' },
    { id: 'am-spf', label: '자외선차단제', note: 'SPF 30 이상' },
  ];
  const treat: RoutineStep[] = [];
  if (state.stage >= 2 && !rx.length && state.treatment && treatmentDue(state.treatment, date)) {
    treat.push({ id: 'pm-treat', label: TREATMENTS.find((t) => t.id === state.treatment!.id)!.name, note: '얇게 한 번' });
  }
  const retry = state.stage === 3 ? products.filter((p) => p.retry && active(p, date) && retryDue(p, date)).map((p): RoutineStep => ({ id: `retry-${p.id}`, label: p.name })) : [];
  return { am, pm: [{ id: 'pm-cleanse', label: '순한 클렌저 세안' }, ...rxFor('pm'), ...treat, ...retry, { id: 'pm-moist', label: '수분크림' }] };
}

/** 주별 평균 트러블 수. 기록이 있는 주만 */
export function weeklyLesions(logs: readonly SkinLog[]): { week: ISODate; avg: number; n: number }[] {
  const by = new Map<ISODate, number[]>();
  for (const l of logs) by.set(mondayOf(l.date), [...(by.get(mondayOf(l.date)) ?? []), l.lesionCount]);
  return [...by].map(([week, v]) => ({ week, avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length })).sort((a, b) => a.week.localeCompare(b.week));
}

export interface StageGate { next: SkinStage | null; ready: boolean; checks: { label: string; ok: boolean }[] }

export function stageGate(state: SkinState, logs: readonly SkinLog[], today: ISODate): StageGate {
  if (state.stage === 1) {
    const days = diffDays(state.stageStart, today);
    const recent = logs.filter((l) => l.date > addDays(today, -7) && l.date <= today);
    const checks = [
      { label: `2주 지남 (${Math.min(14, Math.max(0, days))}/14일)`, ok: days >= 14 },
      { label: '최근 7일 따가움이 0~1점', ok: recent.length > 0 && recent.every((l) => l.sting <= 1) },
    ];
    return { next: 2, ready: checks.every((c) => c.ok), checks };
  }
  if (state.stage === 2) {
    const run = decliningWeeks(weeklyLesions(logs.filter((l) => l.date >= addDays(mondayOf(state.stageStart), -7))), mondayOf(today));
    return { next: 3, ready: run >= 4, checks: [{ label: `붉은 트러블 수가 4주 연속 줄어듦 (${Math.min(4, run)}/4주)`, ok: run >= 4 }] };
  }
  return { next: null, ready: false, checks: [] };
}

/** 이번 주를 뺀 최근 주부터 거슬러 몇 주 연속 줄었는지 */
export function decliningWeeks(weeks: readonly { week: ISODate; avg: number }[], currentWeek: ISODate): number {
  const w = weeks.filter((x) => x.week < currentWeek);
  let run = 0;
  for (let i = w.length - 1; i > 0; i--) {
    if (diffDays(w[i - 1]!.week, w[i]!.week) !== 7 || w[i]!.avg >= w[i - 1]!.avg) break;
    run += 1;
  }
  return run;
}

/** 직전 진정 기간 첫 주보다 트러블이 늘었는지 */
export function worseAfterCalm(state: SkinState, logs: readonly SkinLog[], today: ISODate): boolean {
  if (state.stage !== 1 || diffDays(state.stageStart, today) < 14) return false;
  const mean = (from: ISODate, to: ISODate) => {
    const v = logs.filter((l) => l.date >= from && l.date <= to).map((l) => l.lesionCount);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const first = mean(state.stageStart, addDays(state.stageStart, 6));
  const last = mean(addDays(today, -6), today);
  return first !== null && last !== null && last > first;
}

/** 진료 권장 이유. 가장 최근 피부 기록의 체크와 자동 판단을 합친다. */
export function clinicReasons(state: SkinState, logs: readonly SkinLog[], today: ISODate): string[] {
  const latest = [...logs].sort((a, b) => b.date.localeCompare(a.date))[0];
  const ids = new Set(latest?.redFlags ?? []);
  if (worseAfterCalm(state, logs, today)) ids.add('worse');
  return RED_FLAGS.filter((f) => ids.has(f.id)).map((f) => f.label);
}

/** 새 제품은 2주에 하나. 아직 이르면 다음 가능 날짜를 돌려준다. */
export function productWait(products: readonly Product[], date: ISODate): ISODate | null {
  const last = products.filter((p) => !p.prescribed && p.startDate <= date).map((p) => p.startDate).sort().pop();
  return last && diffDays(last, date) < 14 ? addDays(last, 14) : null;
}

export interface Overlap { label: string; withAvg: number; withoutAvg: number; days: number }

/** 요인이 있던 날부터 2일 뒤까지의 트러블 수를 요인이 없던 날과 비교한다. 3주 이상 쌓였을 때만 */
export function overlaps(logs: readonly SkinLog[], daily: readonly DailyLog[], products: readonly Product[]): Overlap[] {
  const days = [...new Set(logs.map((l) => l.date))].sort();
  if (days.length < 21) return [];
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const counts = new Map(days.map((d) => [d, logs.filter((l) => l.date === d).map((l) => l.lesionCount)]));
  const after = new Map(days.map((d) => [d, mean([0, 1, 2].flatMap((n) => counts.get(addDays(d, n)) ?? []))]));
  const sleep = new Map(daily.map((d) => [d.date, d.sleepHours]));
  const factors: [string, (l: SkinLog) => boolean][] = [
    ['면도한 날', (l) => l.shaved],
    ['유제품 먹은 날', (l) => l.dairy],
    ['유청 단백질 먹은 날', (l) => l.whey],
    ['6시간 미만 잔 날', (l) => (sleep.get(l.date) ?? 24) < 6],
    ['새 제품을 쓴 지 2주 안', (l) => products.some((p) => diffDays(p.startDate, l.date) >= 0 && diffDays(p.startDate, l.date) < 14)],
  ];
  return factors.flatMap(([label, test]) => {
    const yes = logs.filter(test).map((l) => after.get(l.date)!);
    const no = logs.filter((l) => !test(l)).map((l) => after.get(l.date)!);
    if (yes.length < 5 || no.length < 5) return [];
    const o = { label, withAvg: mean(yes), withoutAvg: mean(no), days: yes.length };
    return o.withAvg - o.withoutAvg >= Math.max(0.5, o.withoutAvg * 0.15) ? [o] : [];
  });
}

/** 사진 찍는 날. 방학은 수·일, 학기는 일요일만 */
export const isPhotoDay = (date: ISODate, semester: boolean) => (semester ? [6] : [2, 6]).includes(weekday(date));

export function skinSeason(date: ISODate, treatmentStart?: ISODate): { title: string; todo: string } {
  const month = Number(date.slice(5, 7));
  const year = Number(date.slice(0, 4));
  if (treatmentStart && diffDays(treatmentStart, date) >= 77 && diffDays(treatmentStart, date) <= 98) {
    return { title: '치료 12주째', todo: '피부과에 다시 가서 효과를 확인하세요.' };
  }
  if (year >= 2028) return { title: '1년 비교', todo: '1년 전 사진과 비교하고, 남은 자국과 흉터는 피부과에서 상담하세요.' };
  if (month >= 7 && month <= 8) return { title: '자외선과 땀 관리', todo: '야외에서는 자외선차단제를 2시간마다 덧바르고, 운동 직후 세안하세요.' };
  if (month >= 9 && year >= 2027) return { title: '건조함과 자극 막기', todo: '보습을 늘리고, 따가우면 치료 성분 횟수를 의사나 약사와 조절하세요.' };
  if (month >= 3 && month <= 6) return { title: '새 트러블 줄이기', todo: '치료를 유지하고, 시작 후 12주째에 피부과를 다시 방문하세요.' };
  return { title: '자극을 줄이고 치료 시작', todo: '피부과 진료를 받고 2주 진정한 뒤, 치료 성분을 하나만 더하세요.' };
}
