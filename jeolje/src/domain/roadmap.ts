import type { Cycle, Phase, Profile } from '@/types';
import { addDays, diffDays, isoLocal, mondayOf } from './date';
import { macrosFor, maintenanceFor } from './nutrition';

export const ROADMAP_START = '2026-12-28';
type Seed = Pick<Phase, 'name' | 'kind' | 'weeks' | 'weeklyLifts' | 'weeklyRuns' | 'nutrition'> & { exam?: number[] };
const SEEDS: Seed[] = [
  { name: '겨울방학', kind: 'vacation', weeks: 8, weeklyLifts: 6, weeklyRuns: 2, nutrition: [{ fromWeek: 1, kcalDelta: -300 }] },
  { name: '전환', kind: 'transition', weeks: 2, weeklyLifts: 3, weeklyRuns: 0, nutrition: [{ fromWeek: 1, kcalDelta: -150 }, { fromWeek: 2, kcalDelta: 0 }] },
  { name: '1학기', kind: 'semester', weeks: 16, weeklyLifts: 4, weeklyRuns: 1, nutrition: [{ fromWeek: 1, kcalDelta: 250 }], exam: [6, 14] },
  { name: '회복', kind: 'rest', weeks: 1, weeklyLifts: 2, weeklyRuns: 0, nutrition: [{ fromWeek: 1, kcalDelta: 0 }] },
  { name: '여름방학', kind: 'vacation', weeks: 8, weeklyLifts: 6, weeklyRuns: 2, nutrition: [{ fromWeek: 1, kcalDelta: -300 }, { fromWeek: 5, kcalDelta: 0 }] },
  { name: '전환', kind: 'transition', weeks: 1, weeklyLifts: 3, weeklyRuns: 0, nutrition: [{ fromWeek: 1, kcalDelta: 0 }] },
  { name: '2학기', kind: 'semester', weeks: 16, weeklyLifts: 4, weeklyRuns: 1, nutrition: [{ fromWeek: 1, kcalDelta: 250 }], exam: [6, 14] },
  { name: '겨울방학', kind: 'vacation', weeks: 8, weeklyLifts: 6, weeklyRuns: 2, nutrition: [{ fromWeek: 1, kcalDelta: -300 }, { fromWeek: 5, kcalDelta: 0 }] },
];

export function seedPhases(
  profile: Pick<Profile, 'heightCm' | 'weightKg' | 'birthYear' | 'sex'>,
  base: { squat: number; bench: number }, pullupMax: number, start = ROADMAP_START, now = isoLocal(),
): Phase[] {
  let at = start;
  return SEEDS.map(({ exam, ...s }, i) => {
    const maintenanceKcal = maintenanceFor(profile, profile.weightKg, at, s.kind);
    const delta = s.nutrition[0].kcalDelta;
    const phase: Phase = {
      id: `phase-${i + 1}`, ...s, startDate: at, nutrition: s.nutrition.map((n) => ({ ...n })),
      examWeeks: (exam ?? []).map((w) => addDays(at, w * 7)),
      maintenanceKcal, ...macrosFor(maintenanceKcal + delta, profile.weightKg, delta),
      baseKg: { ...base }, pullupMax, updatedAt: now,
    };
    at = addDays(at, s.weeks * 7);
    return phase;
  });
}

export const phaseEnd = (p: Phase) => addDays(p.startDate, p.weeks * 7 - 1);
export const sortPhases = (ps: Phase[]) => [...ps].sort((a, b) => a.startDate.localeCompare(b.startDate));
export const phaseAt = (ps: Phase[], date: string) => ps.find((p) => p.startDate <= date && date <= phaseEnd(p));
/** 0부터 세는 주차 */
export const weekIndexOf = (p: Phase, date: string) => Math.floor(diffDays(p.startDate, date) / 7);

/** 한 구간의 시작일·길이를 바꾸면 뒤 구간과 시험 주를 같은 일수만큼 민다. 시작일은 항상 월요일로 맞춘다. */
export function shiftPhases(phases: Phase[], id: string, change: { startDate?: string; weeks?: number }): Phase[] {
  const list = sortPhases(phases);
  const i = list.findIndex((p) => p.id === id);
  if (i < 0) return list;
  const target = list[i];
  const startDelta = change.startDate ? diffDays(target.startDate, mondayOf(change.startDate)) : 0;
  const weeks = Math.max(1, Math.round(change.weeks ?? target.weeks));
  const tailDelta = startDelta + (weeks - target.weeks) * 7;
  const move = (p: Phase, days: number): Phase => ({
    ...p, startDate: addDays(p.startDate, days), examWeeks: p.examWeeks.map((d) => addDays(d, days)),
    earlyDeloads: p.earlyDeloads?.map((d) => addDays(d, days)), baseEvents: p.baseEvents,
  });
  return list.map((p, k) => (k < i ? p : k === i ? { ...move(p, startDelta), weeks } : move(p, tailDelta)));
}

/** 학기를 4주 주기로 나눈다. 마지막 4주는 항상 마무리 주기이고, 남는 주는 그 앞에 짧은 주기로 넣는다. */
export function buildCycles(phase: Phase): Cycle[] {
  if (phase.kind !== 'semester') return [];
  const out: Cycle[] = [];
  const finalWeeks = Math.min(4, phase.weeks);
  let left = phase.weeks - finalWeeks;
  let at = 0;
  for (let n = 0; left > 0; n++) {
    const weeks = Math.min(4, left);
    out.push({ id: `${phase.id}-c${n + 1}`, phaseId: phase.id, kind: n % 2 === 0 ? 'muscle' : 'strength', startDate: addDays(phase.startDate, at * 7), weeks });
    at += weeks; left -= weeks;
  }
  out.push({ id: `${phase.id}-final`, phaseId: phase.id, kind: 'final', startDate: addDays(phase.startDate, at * 7), weeks: finalWeeks });
  return out;
}

export type WeekType = 'normal' | 'deload' | 'light' | 'test' | 'exam';
export interface WeekPlan { type: WeekType; pct: number; sets: number; reps: number; rir?: number; cycle?: Cycle['kind']; label: string }
const w = (pct: number, sets: number, reps: number, rir: number): WeekPlan => ({ type: 'normal', pct, sets, reps, rir, label: '' });
const LIGHT: WeekPlan = { type: 'light', pct: 65, sets: 3, reps: 5, label: '가볍게' };
const TEST: WeekPlan = { type: 'test', pct: 100, sets: 1, reps: 1, label: '1RM 측정' };
const deload = (pct: number, type: WeekType = 'deload'): WeekPlan => ({ type, pct, sets: 3, reps: 5, label: type === 'exam' ? '시험·회복' : '회복' });

const VACATION: WeekPlan[] = [w(77.5, 4, 5, 3), w(80, 4, 5, 2), w(82.5, 4, 4, 2), w(87.5, 4, 3, 1), deload(70), w(87.5, 4, 3, 1), w(92.5, 3, 2, 1), TEST];
const CYCLE: Record<Cycle['kind'], WeekPlan[]> = {
  muscle: [w(70, 4, 8, 4), w(72.5, 4, 7, 4), w(75, 4, 6, 3), deload(65)],
  strength: [w(77.5, 4, 5, 3), w(80, 4, 4, 3), w(85, 4, 3, 2), deload(65)],
  final: [w(77.5, 4, 5, 3), w(82.5, 4, 3, 3), deload(65, 'exam'), TEST],
};

/** 앞당긴 회복 주. 같은 주기에 남은 회복 주가 있으면 자리를 바꾸고, 없으면 그 주만 회복 주로 바꾼다. */
function pullDeloads(phase: Phase, plans: WeekPlan[]): WeekPlan[] {
  const out = [...plans];
  for (const d of phase.earlyDeloads ?? []) {
    const i = weekIndexOf(phase, d);
    if (out[i]?.type !== 'normal') continue;
    const j = out.findIndex((p, k) => k > i && p.type === 'deload' && p.cycle === out[i].cycle && (phase.kind === 'vacation' || k - i < 4));
    if (j > 0) [out[i], out[j]] = [out[j], out[i]];
    else out[i] = { ...deload(phase.kind === 'vacation' ? 70 : 65), cycle: out[i].cycle };
  }
  return out;
}

/** 구간 전체의 주차별 메인 처방. 시험 주는 그 주기의 회복 주와 자리를 바꾼다. */
export const weekPlans = (phase: Phase, cycles: Cycle[] = buildCycles(phase)): WeekPlan[] => pullDeloads(phase, basePlans(phase, cycles));
function basePlans(phase: Phase, cycles: Cycle[]): WeekPlan[] {
  const n = phase.weeks;
  if (phase.kind === 'transition' || phase.kind === 'rest') return Array.from({ length: n }, () => LIGHT);
  if (phase.kind === 'vacation') {
    if (n === 1) return [TEST];
    const body = VACATION.slice(0, -1);
    // 길어지면 87.5% 주(6주차)를 반복하고, 짧아지면 뒤쪽부터 뺀다. 마지막 주는 항상 측정이다.
    const extra = Array.from({ length: Math.max(0, n - 8) }, () => VACATION[5]);
    const seq = [...body.slice(0, 6), ...extra, body[6]];
    const used = n >= 8 ? seq : [...seq.slice(0, n - 2), ...(n >= 2 ? [body[6]] : [])];
    return [...used.slice(0, n - 1), TEST];
  }
  const out: WeekPlan[] = [];
  const own = cycles.filter((c) => c.phaseId === phase.id).sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const c of own.length ? own : buildCycles(phase)) {
    const base = c.kind === 'final' ? CYCLE.final.slice(4 - c.weeks) : CYCLE[c.kind].slice(0, c.weeks);
    const plan = base.map((p) => ({ ...p, cycle: c.kind }));
    const examAt = phase.examWeeks.map((d) => diffDays(c.startDate, d) / 7).filter((i) => Number.isInteger(i) && i >= 0 && i < c.weeks);
    const easy = plan.findIndex((p) => p.type === 'deload' || p.type === 'exam');
    for (const [k, i] of examAt.entries()) {
      if (k === 0 && easy >= 0 && plan[i].type !== 'test') {
        [plan[i], plan[easy]] = [plan[easy], plan[i]];
        plan[i] = { ...plan[i], type: 'exam', label: '시험·회복' };
      } else plan[i] = { ...deload(65, 'exam'), cycle: c.kind };
    }
    // 시험이 다른 주로 옮겨 갔으면 남은 회복 주는 일반 회복으로 본다.
    out.push(...plan.map((p, i) => (p.type === 'exam' && !examAt.includes(i) ? { ...p, type: 'deload' as const, label: '회복' } : p)));
  }
  return Array.from({ length: n }, (_, i) => out[i] ?? LIGHT);
}

/** 다음 구간 표시용 */
export const KIND_KO: Record<Phase['kind'], string> = { vacation: '방학', transition: '전환', semester: '학기', rest: '회복' };

/** 학기 시작·끝 허리둘레 증가가 2cm 미만이면 다음 방학 감량을 건너뛰자고 제안한다. */
export function shouldSkipCut(startWaist: number | undefined, endWaist: number | undefined) {
  return startWaist != null && endWaist != null && endWaist - startWaist < 2;
}
