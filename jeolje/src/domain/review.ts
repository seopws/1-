// 주간 점검: 한 주의 변화를 모으고 다음 주 중량·칼로리 조정안을 만든다. 승인 전에는 아무것도 바꾸지 않는다.
import type { Phase, SkinLog, TapeLog, WeeklyReview } from '@/types';
import { bodySeries, type BodyData } from './body';
import { addDays, datesBetween, diffDays, maxDate, mondayOf, weekday } from './date';
import { mean } from './group';
import { correctOffset } from './judge';
import { avgWeight7, dietPlan, KCAL_FLOOR, offsetAt } from './nutrition';
import { phaseAt, phaseEnd, shouldSkipCut, weekIndexOf, type WeekPlan } from './roadmap';
import { weekContext, weekProgress } from './schedule';
import { counted } from './skin';
import { finished, judgeMain, LIFT_KO, LIFTS, replayBase, targetKg, workingSets, type Lift, type WeekAdjust } from './training';

export interface ReviewData extends BodyData { start: string; tapes: TapeLog[]; skinLogs: SkinLog[] }
/** WeeklyReview.adjustments에 저장하는 모양. 값이 있으면 그 항목을 적용했다는 뜻이다. */
export interface Adjustments {
  holdLifts?: Lift[]; lifts?: Partial<Record<Lift, { from: number; to: number }>>;
  kcal?: { from: number; to: number; reason: string }; offset?: { from: number; to: number };
  deload?: string; skipCut?: { phaseId: string; applied: boolean }; stall?: { lift: Lift; step: number }[];
}
const adj = (r: WeeklyReview) => r.adjustments as Adjustments;
const weightMap = (d: BodyData) => new Map([...d.dailyBy.values()].filter((x) => x.weightKg).map((x) => [x.date, x.weightKg!]));
const avgAt = (w: Map<string, number>, date: string) => avgWeight7(w, date, addDays);

const inWeek = (wk: string) => { const end = addDays(wk, 6); return (x: string) => x >= wk && x <= end; };
function hasData(d: ReviewData, wk: string) {
  const f = inWeek(wk);
  return d.workouts.some((w) => finished(w) && f(w.date)) || [...d.foodBy.keys()].some(f) || d.skinLogs.some((s) => f(s.date)) || [...d.dailyBy.values()].some((x) => f(x.date) && (x.weightKg != null || x.sleepHours != null || x.doneTaskIds.length > 0));
}
/** 점검할 주의 월요일. 일요일 18시(자정이 지나도 새벽 4시까지)부터 이번 주, 그 전에는 지난주를 본다. */
export function reviewWeek(d: ReviewData, hour: number): string | null {
  const evening = weekday(d.today) === 6 && (hour >= 18 || hour < 4);
  const wk = evening ? mondayOf(d.today) : addDays(mondayOf(d.today), -7);
  if (addDays(wk, 6) < d.start || !phaseAt(d.phases, addDays(wk, 6))) return null;
  if (d.reviews.some((r) => r.weekStartDate === wk)) return null;
  const pending = replayBase(d, addDays(wk, 7)).adjusts.some((a) => a.status === 'pending');
  return hasData(d, wk) || pending ? wk : null;
}

// ── 칼로리 ──────────────────────────────────────────
export interface KcalChange { phaseId: string; fromWeek: number; from: number; to: number; maintain: boolean; reason: string }
/** 두 주 동안 이만큼도 변하지 않으면 변화 없음으로 본다. */
const STILL = { weightKg: 0.2, waistCm: 0.5 };
const lastTape = (tapes: TapeLog[], from: string, to: string) => tapes.filter((t) => t.waistCm != null && t.date >= from && t.date <= to).at(-1);
const nearTape = (tapes: TapeLog[], at: string, within: number) =>
  tapes.filter((t) => t.waistCm != null && Math.abs(diffDays(at, t.date)) <= within).sort((a, b) => Math.abs(diffDays(at, a.date)) - Math.abs(diffDays(at, b.date)))[0];

/** 새 칼로리를 시작할 월요일. 다음 월요일이 이미 지났으면 그다음 월요일 */
const kcalFrom = (d: ReviewData, end: string) => (d.today > addDays(end, 1) ? mondayOf(addDays(d.today, 6)) : addDays(end, 1));
/** 9장 표. 유지 전환과 1,900kcal 하한이 증감보다 먼저다. */
export function kcalChange(d: ReviewData, end: string): { change?: KcalChange; note?: string } {
  const next = kcalFrom(d, end);
  const phase = phaseAt(d.phases, end);
  if (!phase || phaseAt(d.phases, next)?.id !== phase.id) return {};
  const now = dietPlan(phase, end); const then = dietPlan(phase, next);
  if (now.delta === 0 || Math.sign(now.delta) !== Math.sign(then.delta)) return {};
  const cut = now.delta < 0;
  const w = weightMap(d);
  const avg = avgAt(w, end);
  const make = (to: number, reason: string, maintain = false): { change?: KcalChange; note?: string } => {
    const floored = Math.max(KCAL_FLOOR, to);
    if (floored === then.kcal) return to < KCAL_FLOOR ? { note: `${KCAL_FLOOR.toLocaleString()}kcal보다 줄이지 않음` } : {};
    return { change: { phaseId: phase.id, fromWeek: weekIndexOf(phase, next) + 1, from: then.kcal, to: floored, maintain, reason } };
  };
  const keep = (reason: string) => make(phase.maintenanceKcal, reason, true);

  const stopAt = d.profile.vacationGoal.weightKg - 1;
  if (cut && avg != null && avg <= stopAt + 1e-9) return keep(`7일 평균 체중이 ${stopAt}kg 이하`);
  if (!cut) {
    const w0 = nearTape(d.tapes, phase.startDate, 14); const w1 = lastTape(d.tapes, phase.startDate, end);
    if (w0 && w1 && w1.waistCm! - w0.waistCm! > 4) return keep('허리가 구간 시작보다 4cm 넘게 늘어남');
  }
  // 칼로리가 바뀐 지 얼마 안 됐으면 결과를 볼 때까지 기다린다.
  const span = cut ? 14 : 28;
  if (datesBetween(addDays(end, 1 - span), end).some((x) => { const p = phaseAt(d.phases, x); return !p || p.id !== phase.id || dietPlan(p, x).kcal !== now.kcal; })) return {};
  const before = avgAt(w, addDays(end, -span));
  if (avg == null || before == null) return { note: `${cut ? 2 : 4}주 비교에는 매주 4일 이상 체중 기록이 필요함` };
  const perWeek = (avg - before) / (span / 7);
  if (cut) {
    if (perWeek < -0.45 - 1e-9) return make(then.kcal + 150, `2주 동안 주당 ${Math.abs(perWeek).toFixed(2)}kg 빠져 속도가 빠름`);
    const a = lastTape(d.tapes, addDays(end, -10), end); const b = a && lastTape(d.tapes, addDays(end, -24), addDays(a.date, -10));
    if (Math.abs(avg - before) < STILL.weightKg) {
      if (!a || !b) return { note: '체중은 그대로. 2주마다 허리를 재면 조정할지 판단할 수 있음' };
      if (Math.abs(a.waistCm! - b.waistCm!) <= STILL.waistCm) return make(then.kcal - 100, '2주 동안 체중과 허리가 그대로');
    }
    return {};
  }
  if (perWeek < 0.1 - 1e-9) return make(then.kcal + 150, `4주 동안 주당 ${perWeek.toFixed(2)}kg로 느리게 늘어남`);
  if (perWeek > 0.3 + 1e-9) return make(then.kcal - 150, `4주 동안 주당 ${perWeek.toFixed(2)}kg로 빠르게 늘어남`);
  return {};
}
export function withKcal(p: Phase, c: KcalChange): Phase {
  const delta = c.to - p.maintenanceKcal;
  const later = p.nutrition.filter((n) => n.fromWeek > c.fromWeek).map((n) => (c.maintain ? { ...n, kcalDelta: 0 } : n));
  return { ...p, nutrition: [...p.nutrition.filter((n) => n.fromWeek < c.fromWeek), { fromWeek: c.fromWeek, kcalDelta: delta }, ...later] };
}

// ── 유지 칼로리 보정(몸 변화 계산 전용) ───────────────────────
export interface OffsetChange { from: number; to: number; actual: number; predicted: number }
export function offsetChange(d: ReviewData, end: string): OffsetChange | null {
  const last = [...(d.profile.offsetHistory ?? [])].map((h) => h.from).filter((x) => x <= end).sort().pop();
  const since = last && last > d.start ? last : d.start;
  if (diffDays(since, end) < 27) return null;
  const w = weightMap(d);
  const a = avgAt(w, addDays(end, -28));
  const b = avgAt(w, end);
  if (a == null || b == null) return null;
  const days = bodySeries({ ...d, today: end }, d.start, end).filter((x) => x.date > addDays(end, -28) && x.fatG != null);
  if (days.length < 20) return null;
  const predicted = (days.reduce((s, x) => s + x.fatG! + (x.muscleG ?? 0), 0) / 1000) * (28 / days.length);
  const from = offsetAt(d.profile, end);
  const to = correctOffset(from, b - a, predicted);
  return Math.abs(to - from) < 10 ? null : { from, to, actual: b - a, predicted };
}

// ── 중량 ───────────────────────────────────────────
export interface LiftReview { lift: Lift; name: string; from: number; to: number; heldTo: number; reasons: string[]; did?: { kg: number; sets: number; reps: number; ok: boolean }; next?: string }
export const planText = (p: WeekPlan, base: number) => (p.type === 'test' ? '1RM 측정' : `${targetKg(base, p.pct)}kg ${p.sets}×${p.reps}${p.label ? `, ${p.label}` : ''}`);
const hypo = (weekStartDate: string, approved: boolean): WeeklyReview => ({ id: `week-${weekStartDate}`, weekStartDate, approved, adjustments: {}, createdAt: '' });

function liftReviews(d: ReviewData, wk: string): { lifts: LiftReview[]; older: Review['older'] } {
  const next = addDays(wk, 7);
  const now = replayBase(d, next);
  // 건너뛴 점검의 증량이 한꺼번에 쌓이지 않게, 그 뒤 조정이 없는 종목만 최근 4주의 마지막 한 건을 제안하고 나머지는 없앤다.
  const pend = now.adjusts.filter((a) => a.status === 'pending' && a.weekStart < wk);
  const keep = (a: WeekAdjust) => a.weekStart >= addDays(wk, -28) && !now.adjusts.some((b) => b.lift === a.lift && b.weekStart > a.weekStart && b.weekStart <= wk);
  const older: Review['older'] = [...new Set(pend.map((a) => a.weekStart))].map((week) => {
    const mine = pend.filter((a) => a.weekStart === week);
    return { week, lifts: mine.filter(keep).map((a) => a.lift), drop: mine.filter((a) => !keep(a)).map((a) => a.lift) };
  });
  const yes = replayBase({ ...d, reviews: [...d.reviews, ...older.map((o) => ({ ...hypo(o.week, true), adjustments: { holdLifts: o.drop } })), hypo(wk, true)] }, next).baseKg;
  const no = replayBase({ ...d, reviews: [...d.reviews, hypo(wk, false)] }, next).baseKg;
  const used = replayBase(d, wk).baseKg;
  const ctx = weekContext(d, next);
  const f = inWeek(wk);
  const lifts = LIFTS.map((lift): LiftReview => {
    const mains = d.workouts.filter((w) => finished(w) && f(w.date)).flatMap((w) => w.exercises.filter((e) => e.exerciseId === lift && e.plan?.role === 'main' && (e.plan.rir != null || e.plan.weekType !== 'normal')));
    const e = mains[0]; const sets = e ? workingSets(e).filter((s) => s.done) : [];
    const mine = now.adjusts.filter((a) => a.lift === lift && (a.weekStart === wk || (a.status === 'pending' && a.weekStart < wk && keep(a))));
    const reasons = mine.map((a) => a.reason);
    if (!mine.length && no[lift] !== used[lift]) reasons.push('측정값을 새 기준값으로');
    return {
      lift, name: LIFT_KO[lift], from: used[lift], to: yes[lift], heldTo: no[lift], reasons,
      did: sets.length ? { kg: Math.max(...sets.map((s) => s.weightKg)), sets: sets.length, reps: Math.min(...sets.map((s) => s.reps)), ok: !judgeMain(e)?.miss } : undefined,
      next: ctx ? planText(ctx.plan, yes[lift]) : undefined,
    };
  });
  return { lifts, older };
}

// ── 회복·정체·감량 생략 ───────────────────────────────────
const sleepAvg = (d: ReviewData, wk: string) => {
  const f = inWeek(wk);
  const v = [...d.dailyBy.values()].filter((x) => f(x.date) && x.sleepHours != null).map((x) => x.sleepHours!);
  return v.length >= 3 ? mean(v) : undefined;
};
/** 2회 연속 미달, 평균 수면 6시간 미만, 관절 통증 중 2개 이상이면 다음 주를 회복 주로 제안한다. */
export function earlyDeload(d: ReviewData, wk: string): { date: string; reasons: string[] } | null {
  const next = addDays(wk, 7); const f = inWeek(wk);
  const reasons: string[] = [];
  if (replayBase(d, next).adjusts.some((a) => a.weekStart === wk && a.reason === '2회 연속 반복 미달')) reasons.push('메인 종목 2회 연속 미달');
  const s = sleepAvg(d, wk);
  if (s != null && s < 6) reasons.push(`평균 수면 ${s.toFixed(1)}시간`);
  if (d.workouts.some((w) => finished(w) && f(w.date) && w.exercises.some((e) => e.pain))) reasons.push('관절 통증');
  const ctx = weekContext(d, next);
  if (reasons.length < 2 || !ctx || ctx.phase.id !== phaseAt(d.phases, wk)?.id || ctx.plan.type !== 'normal') return null;
  return { date: addDays(ctx.phase.startDate, ctx.week * 7), reasons };
}
export const STALL_STEPS = ['수면과 식단 기록부터 확인', '이 종목을 주 2~3세트 늘리기', '다음 주기를 근육과 근력 중 다른 쪽으로 바꾸기', '보조 종목 하나 바꾸기'];
/** 8주(두 주기) 동안 기준값이 오르지 않은 종목. 한 번에 하나씩 순서대로 제안한다. */
export function stalls(d: ReviewData, wk: string): { lift: Lift; step: number }[] {
  const next = addDays(wk, 7); const phase = phaseAt(d.phases, wk);
  if (!phase || (phase.kind !== 'vacation' && phase.kind !== 'semester') || (weekIndexOf(phase, wk) + 1) % 4) return [];
  const from = addDays(next, -56); const mid = addDays(next, -28);
  if (from < mondayOf(d.start)) return [];
  const a = replayBase(d, from).baseKg; const b = replayBase({ ...d, reviews: [...d.reviews, hypo(wk, true)] }, next).baseKg;
  return LIFTS.flatMap((lift) => {
    const n = (lo: string, hi: string) => d.workouts.filter((w) => finished(w) && w.date >= lo && w.date < hi && w.exercises.some((e) => e.exerciseId === lift && e.plan?.counts)).length;
    if (b[lift] > a[lift] || n(from, mid) < 2 || n(mid, next) < 2) return [];
    const seen = d.reviews.filter((r) => r.weekStartDate < wk).flatMap((r) => adj(r).stall ?? []).filter((s) => s.lift === lift).length;
    return [{ lift, step: Math.min(STALL_STEPS.length - 1, seen) }];
  });
}
/** 학기 동안 허리가 2cm 미만으로 늘었으면 다음 방학 감량을 건너뛰자고 한 번만 제안한다. */
export function skipCut(d: ReviewData, wk: string): { phase: Phase; waist: number } | null {
  const next = addDays(wk, 7);
  const v = d.phases.find((p) => p.kind === 'vacation' && p.startDate >= next && diffDays(next, p.startDate) <= 7);
  const s = v && d.phases.filter((p) => p.kind === 'semester' && p.startDate < v.startDate).at(-1);
  if (!v || !s || !v.nutrition.some((n) => n.kcalDelta < 0) || d.reviews.some((r) => adj(r).skipCut?.phaseId === v.id)) return null;
  const a = nearTape(d.tapes, s.startDate, 14)?.waistCm; const b = lastTape(d.tapes, addDays(phaseEnd(s), -20), addDays(wk, 6))?.waistCm;
  return shouldSkipCut(a, b) ? { phase: v, waist: b! - a! } : null;
}

// ── 한 주 요약 ────────────────────────────────────────
export interface Change { now?: number; before?: number }
export interface Review {
  week: string; end: string; next: string; phaseName: string; lastWeek: boolean; nextPhase?: Phase;
  weight: Change; lesions: Change; sleep: Change; workouts?: { done: number; need: number; extra: number };
  food: { days: number; kcal?: number; proteinG?: number; planKcal: number };
  lifts: LiftReview[]; older: { week: string; lifts: Lift[]; drop: Lift[] }[];
  /** 칼로리·계산 보정이 바뀌는 날. 늦게 승인하면 지난 날의 목표는 건드리지 않는다. */
  kcalFrom: string; offsetFrom: string;
  kcal?: KcalChange; kcalNote?: string; offset: OffsetChange | null; deload: { date: string; reasons: string[] } | null;
  skipCut: { phase: Phase; waist: number } | null; stall: { lift: Lift; step: number }[];
}
export function buildReview(d: ReviewData, wk: string): Review {
  const end = addDays(wk, 6); const next = addDays(wk, 7); const prev = addDays(wk, -7);
  const phase = phaseAt(d.phases, end)!;
  const nextPhase = phaseAt(d.phases, next);
  const w = weightMap(d);
  const skin = (x: string) => { const f = inWeek(x); return mean(counted(d.skinLogs).filter((l) => f(l.date)).map((l) => l.lesionCount)); };
  const eaten = datesBetween(wk, end).map((x) => d.foodBy.get(x)).filter((l) => l?.length);
  const total = (k: 'kcal' | 'proteinG') => (eaten.length ? eaten.reduce((a, l) => a + l!.reduce((b, y) => b + (y[k] ?? 0), 0), 0) / eaten.length : undefined);
  const k = kcalChange(d, end);
  const p = weekProgress(d, wk > d.phases[0].startDate ? wk : d.phases[0].startDate);
  return {
    week: wk, end, next, phaseName: phase.name, lastWeek: !nextPhase, nextPhase: nextPhase && nextPhase.id !== phase.id ? nextPhase : undefined,
    weight: { now: avgAt(w, end), before: avgAt(w, addDays(end, -7)) }, lesions: { now: skin(wk), before: skin(prev) }, sleep: { now: sleepAvg(d, wk), before: sleepAvg(d, prev) },
    workouts: p ? { done: p.done, need: p.need, extra: p.extra } : undefined,
    food: { days: eaten.length, kcal: total('kcal'), proteinG: total('proteinG'), planKcal: dietPlan(phase, end).kcal },
    ...liftReviews(d, wk), kcalFrom: kcalFrom(d, end), offsetFrom: maxDate(next, d.today), kcal: k.change, kcalNote: k.note, offset: offsetChange(d, end), deload: earlyDeload(d, wk), skipCut: skipCut(d, wk), stall: stalls(d, wk),
  };
}

// ── 결정 저장 ────────────────────────────────────────
export type Pick = Lift | 'kcal' | 'offset' | 'deload' | 'skipCut';
export interface Decision { reviews: WeeklyReview[]; phases: Phase[]; offset?: { from: string; kcal: number } }
/** 승인하거나 보류한 결과를 저장할 행으로 바꾼다. picks에 없는 항목은 그대로 둔다. */
export function decide(d: ReviewData, r: Review, approve: boolean, picks: ReadonlySet<Pick>, now: string): Decision {
  const on = (x: Pick) => approve && picks.has(x);
  const changed = r.lifts.filter((l) => l.to !== l.heldTo);
  const holdLifts = changed.filter((l) => !on(l.lift)).map((l) => l.lift);
  const a: Adjustments = { ...(holdLifts.length ? { holdLifts } : {}) };
  const lifts = Object.fromEntries(changed.filter((l) => on(l.lift)).map((l) => [l.lift, { from: l.from, to: l.to }]));
  if (Object.keys(lifts).length) a.lifts = lifts;
  if (r.stall.length) a.stall = r.stall;
  const phases = new Map<string, Phase>();
  const edit = (id: string, fn: (p: Phase) => Phase) => phases.set(id, fn(phases.get(id) ?? d.phases.find((p) => p.id === id)!));
  if (r.kcal && on('kcal')) { a.kcal = { from: r.kcal.from, to: r.kcal.to, reason: r.kcal.reason }; edit(r.kcal.phaseId, (p) => withKcal(p, r.kcal!)); }
  if (r.deload && on('deload')) { a.deload = r.deload.date; edit(phaseAt(d.phases, r.deload.date)!.id, (p) => ({ ...p, earlyDeloads: [...(p.earlyDeloads ?? []), r.deload!.date] })); }
  if (r.skipCut) {
    a.skipCut = { phaseId: r.skipCut.phase.id, applied: on('skipCut') };
    if (on('skipCut')) edit(r.skipCut.phase.id, (p) => ({ ...p, nutrition: p.nutrition.map((n) => ({ ...n, kcalDelta: Math.max(0, n.kcalDelta) })) }));
  }
  if (r.offset && on('offset')) a.offset = { from: r.offset.from, to: r.offset.to };
  const row = (week: string, adjustments: Adjustments): WeeklyReview => ({ id: `week-${week}`, weekStartDate: week, approved: approve, adjustments: adjustments as Record<string, unknown>, createdAt: now });
  return {
    // 점검을 건너뛴 지난주들의 올리는 조정도 같은 결정으로 마무리한다.
    reviews: [row(r.week, a), ...r.older.map((o) => row(o.week, { holdLifts: [...o.drop, ...o.lifts.filter((l) => !on(l))] }))],
    phases: [...phases.values()], offset: a.offset ? { from: r.offsetFrom, kcal: a.offset.to } : undefined,
  };
}
