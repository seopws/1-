// 피부 루틴 단계, 새 제품 잠금, 안전 배너, 생활 요인 겹침
import type { AppSettings, DailyLog, Phase, Product, SkinLog } from '@/types';
import { addDays, diffDays, mondayOf, weekday } from './date';
import { mean } from './group';

export type Stage = 1 | 2 | 3;
export const STAGE_KO: Record<Stage, string> = { 1: '진정', 2: '치료', 3: '유지' };
export const LOCK_DAYS = 14;
export const PRODUCT_KIND: { value: NonNullable<Product['kind']>; label: string }[] = [
  { value: 'cleanser', label: '클렌저' }, { value: 'moisturizer', label: '수분크림' }, { value: 'sunscreen', label: '자외선차단제' }, { value: 'treatment', label: '치료 성분' },
  { value: 'vitaminC', label: '비타민C' }, { value: 'niacinamide', label: '나이아신아마이드' }, { value: 'other', label: '기타' },
];

export const activeProducts = (ps: Product[], date: string) => ps.filter((p) => p.startDate <= date && !(p.endDate && p.endDate < date));
/** 이름만 적은 제품도 성분을 알아본다. */
export function kindOf(p: Pick<Product, 'kind' | 'name'>): NonNullable<Product['kind']> {
  if (p.kind && p.kind !== 'other') return p.kind;
  if (/비타민\s*c|vitamin\s*c|아스코르/i.test(p.name)) return 'vitaminC';
  if (/나이아신|niacin/i.test(p.name)) return 'niacinamide';
  return p.kind ?? 'other';
}
const AMPOULE = ['vitaminC', 'niacinamide'];

export interface Step { id: string; name: string; note?: string; prescribed?: boolean }
export interface Routine { am: Step[]; pm: Step[]; /** 지금 단계에서 쉬는 제품 */ resting: Product[] }
/** 처방약 모드가 켜져 있으면 처방 제품이 일반약과 치료 성분보다 먼저다. */
export function skinRoutine(settings: Pick<AppSettings, 'skinStage' | 'prescribedSkinMode'>, products: Product[], date: string): Routine {
  const st = settings.skinStage ?? { stage: 1 as Stage, startedOn: date };
  const have = activeProducts(products, date);
  const rx = settings.prescribedSkinMode;
  const own = (k: Product['kind'], fallback: string, note?: string): Step => { const p = have.find((x) => kindOf(x) === k && !x.prescribed); return { id: k!, name: p?.name ?? fallback, note: p ? fallback : note }; };
  const cleanser = own('cleanser', '순한 클렌저'); const cream = own('moisturizer', '수분크림');
  const am: Step[] = [cleanser]; const pm: Step[] = [cleanser];
  const meds = have.filter((p) => p.prescribed);
  if (rx) {
    for (const p of meds) pm.push({ id: p.id, name: p.name, note: '처방받은 방법대로', prescribed: true });
    if (!meds.length) pm.push({ id: 'rx', name: '처방약', note: '처방받은 방법대로. 아침 약이면 아침에', prescribed: true });
  } else if (st.stage >= 2) {
    const t = have.find((p) => kindOf(p) === 'treatment' && !p.prescribed);
    const name = t?.name ?? st.treatment;
    if (name) pm.push({ id: 'treatment', name, note: '콩알만큼 얇게. 따가우면 하루 건너 쓰기' });
  }
  const ampoules = have.filter((p) => AMPOULE.includes(kindOf(p)) && !p.prescribed);
  const back = st.stage === 3 ? ampoules.filter((p) => p.startDate >= st.startedOn) : [];
  for (const p of back) pm.push({ id: p.id, name: p.name, note: diffDays(p.startDate, date) < 14 ? '주 2~3회만' : undefined });
  am.push(cream, own('sunscreen', '자외선차단제', 'SPF 30 이상'));
  pm.push(cream);
  return { am, pm, resting: ampoules.filter((p) => !back.includes(p)) };
}

/** 최근 2주 안에 시작한 다른 제품이 있으면 새 제품을 미룰 날짜를 돌려준다. */
export function lockUntil(products: Product[], date: string, exceptId?: string): string | null {
  const last = products.filter((p) => p.id !== exceptId && p.startDate <= date && diffDays(p.startDate, date) < LOCK_DAYS).map((p) => p.startDate).sort().pop();
  return last ? addDays(last, LOCK_DAYS) : null;
}

export const counted = (logs: SkinLog[]) => logs.filter((l) => !l.uncounted);
const between = (logs: SkinLog[], from: string, to: string) => logs.filter((l) => l.date >= from && l.date <= to && !l.uncounted);
/** 시작 기준값: 첫 기록부터 7일 평균 */
export function baselineLesions(all: SkinLog[]): number | undefined {
  const logs = counted(all);
  if (!logs.length) return undefined;
  const first = logs.reduce((a, l) => (l.date < a ? l.date : a), logs[0].date);
  return mean(between(logs, first, addDays(first, 6)).map((l) => l.lesionCount));
}
export interface StageCheck { next: Stage | null; ready: boolean; manual: boolean; days: number; items: { text: string; ok: boolean }[] }
/** 다음 단계로 갈 조건. 넘어가는 것은 항상 사용자가 확인한다. */
export function stageCheck(st: { stage: Stage; startedOn: string }, logs: SkinLog[], today: string): StageCheck {
  const days = Math.max(0, diffDays(st.startedOn, today));
  if (st.stage === 1) {
    const last = [...logs].filter((l) => l.date <= today && l.date > addDays(today, -7) && !l.uncounted).sort((a, b) => a.date.localeCompare(b.date)).slice(-3);
    const sting = last.length === 3 ? mean(last.map((l) => l.sting))! : undefined;
    const items = [{ text: `2주 지남 (${Math.min(days, 14)}/14일)`, ok: days >= 14 }, { text: `따가움 최근 3일 평균 1점 이하${sting == null ? ' (3일 기록 필요)' : ` (${sting.toFixed(1)}점)`}`, ok: sting != null && sting <= 1 }];
    return { next: 2, ready: items.every((i) => i.ok), manual: false, days, items };
  }
  if (st.stage === 2) {
    const base = baselineLesions(logs);
    const now = mean(between(logs, addDays(today, -27), today).map((l) => l.lesionCount));
    const long = days >= 56;
    const manual = base === 0;
    const items = [{ text: `8주 지남 (${Math.min(days, 56)}/56일)`, ok: long }];
    if (manual) items.push({ text: '시작 기준값이 0개라 직접 판단', ok: true });
    else items.push({ text: `붉은 트러블 4주 평균이 시작의 절반 이하${base == null || now == null ? ' (기록 필요)' : ` (${now.toFixed(1)}개 / 시작 ${base.toFixed(1)}개)`}`, ok: base != null && now != null && now <= base / 2 });
    return { next: 3, ready: items.every((i) => i.ok), manual, days, items };
  }
  return { next: null, ready: false, manual: false, days, items: [] };
}

// ── 안전 배너 ────────────────────────────────────────
export const RED_FLAGS = [
  { id: 'nodule', text: '깊고 아픈 멍울' }, { id: 'scar', text: '패인 흉터가 생기기 시작' }, { id: 'worse', text: '진정 2주 뒤에도 늘어남' }, { id: 'rash', text: '비슷한 크기의 가려운 발진이 갑자기 늘어남' },
] as const;
export const EMERGENCY = [{ id: 'swelling', text: '사용 뒤 얼굴이나 입술이 부음' }, { id: 'breath', text: '숨쉬기 어려움' }] as const;
const EMERGENCY_IDS: string[] = EMERGENCY.map((e) => e.id);
export interface SafetyState { flags: string[]; emergency: boolean }
/** 날짜가 바뀌어도 사라지지 않고, '진료/조치 완료'를 누른 뒤에 새로 생긴 증상만 다시 띄운다. */
export function safetyState(logs: SkinLog[], dismissedAt?: string, worse = false, today = ''): SafetyState {
  const after = dismissedAt ? Date.parse(dismissedAt) : -Infinity;
  const live = logs.filter((l) => l.redFlags.length && Date.parse(l.flaggedAt ?? l.updatedAt) > after);
  const ids = new Set(live.flatMap((l) => l.redFlags));
  // 기록으로 찾은 악화는 조치 완료를 누른 뒤 4주 동안 다시 묻지 않는다.
  if (worse && !(dismissedAt && diffDays(dismissedAt.slice(0, 10), today) < 28)) ids.add('worse');
  return { flags: [...ids].filter((i) => !EMERGENCY_IDS.includes(i)), emergency: [...ids].some((i) => EMERGENCY_IDS.includes(i)) };
}
/** 진정 단계 2주가 지났는데 최근 7일 평균이 시작보다 늘었는지 기록으로 확인한다. */
export function worseAfterCalm(st: { stage: Stage; startedOn: string } | undefined, logs: SkinLog[], today: string): boolean {
  if (!st || st.stage !== 1 || diffDays(st.startedOn, today) < 14) return false;
  const recent = between(logs, addDays(today, -6), today);
  const base = baselineLesions(logs.filter((l) => l.date >= st.startedOn));
  return recent.length >= 3 && base != null && mean(recent.map((l) => l.lesionCount))! > base;
}

// ── 사진·습관·일정 ───────────────────────────────────
/** 방학은 수·일, 나머지는 일요일에 찍는다. */
export const isPhotoDay = (kind: Phase['kind'] | undefined, date: string) => weekday(date) === 6 || (kind === 'vacation' && weekday(date) === 2);
export const pillowCount = (dailyBy: Map<string, DailyLog>, date: string) => {
  const m = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => addDays(m, i)).filter((x) => dailyBy.get(x)?.doneTaskIds.includes('pillow')).length;
};
export const SCHEDULE = [
  { from: '2027-01', to: '2027-02', text: '진료, 진정, 치료 시작' }, { from: '2027-03', to: '2027-06', text: '유지, 12주 뒤 재방문' }, { from: '2027-07', to: '2027-08', text: '자외선차단제 2시간마다 덧바르기' },
  { from: '2027-09', to: '2027-12', text: '보습 늘리기, 따가움 조절' }, { from: '2028-01', to: '2028-02', text: '1년 비교, 자국과 흉터 상담' },
];

// ── 생활 요인 겹침 ───────────────────────────────────
export interface Factor { id: string; label: string; withN: number; withoutN: number; diff?: number }
export interface FactorReport { spanDays: number; enough: boolean; factors: Factor[] }
/**
 * 요인이 있던 날과 없던 날의 1~3일 뒤 붉은 트러블 수 평균을 비교한다.
 * 3주 이상 기록하고 양쪽이 각 3일 이상일 때만 차이를 낸다. 원인을 뜻하지 않는다.
 */
export function lifeFactors(all: SkinLog[], dailyBy: Map<string, DailyLog>, products: Product[]): FactorReport {
  const logs = counted(all);
  const by = new Map(logs.map((l) => [l.date, l]));
  const dates = [...by.keys()].sort();
  const spanDays = dates.length ? diffDays(dates[0], dates[dates.length - 1]) + 1 : 0;
  const later = (d: string) => mean([1, 2, 3].map((n) => by.get(addDays(d, n))?.lesionCount).filter((x): x is number => x != null));
  const sleep = (l: SkinLog) => dailyBy.get(l.date)?.sleepHours;
  const defs: { id: string; label: string; on: (l: SkinLog) => boolean | undefined }[] = [
    { id: 'sleep', label: '수면 7시간 미만', on: (l) => (sleep(l) == null ? undefined : sleep(l)! < 7) },
    { id: 'shaved', label: '면도', on: (l) => l.shaved }, { id: 'dairy', label: '유제품', on: (l) => l.dairy }, { id: 'whey', label: '유청 단백질', on: (l) => l.whey },
    { id: 'product', label: '새 제품 2주 안', on: (l) => l.newProductIds.length > 0 || products.some((p) => p.startDate <= l.date && diffDays(p.startDate, l.date) < LOCK_DAYS) },
  ];
  const enough = spanDays >= 21;
  const factors = defs.map(({ id, label, on }) => {
    const a: number[] = []; const b: number[] = [];
    for (const l of logs) { const v = on(l); const y = later(l.date); if (v == null || y == null) continue; (v ? a : b).push(y); }
    return { id, label, withN: a.length, withoutN: b.length, diff: enough && a.length >= 3 && b.length >= 3 ? mean(a)! - mean(b)! : undefined };
  });
  return { spanDays, enough, factors };
}

