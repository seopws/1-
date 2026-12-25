import { addDays, diffDays, mondayOf, type ISODate } from './date';
import type { Cycle, CycleKind, Phase, PhaseKind, PhaseTarget } from './types';

export const DEFAULT_START: ISODate = '2026-12-28';

interface PhaseSeed {
  id: string; name: string; kind: PhaseKind; weeks: number;
  nutrition: Phase['nutrition'];
  /** 시험이 있는 주차 */
  exams?: number[];
  target?: PhaseTarget;
}

const SEEDS: PhaseSeed[] = [
  { id: 'p1-winter', name: '겨울방학', kind: 'vacation', weeks: 8, nutrition: [{ fromWeek: 1, kcalDelta: -300 }], target: { weightKg: 63, benchKg: 82.5, squatKg: 90, incline8Kg: 52.5, pullupReps: 12 } },
  { id: 'p2-transition', name: '전환', kind: 'transition', weeks: 2, nutrition: [{ fromWeek: 1, kcalDelta: -150 }, { fromWeek: 2, kcalDelta: 0 }] },
  { id: 'p3-semester', name: '1학기', kind: 'semester', weeks: 16, nutrition: [{ fromWeek: 1, kcalDelta: 250 }], exams: [7, 15], target: { weightKg: 66.5, benchKg: 87.5, squatKg: 100, incline8Kg: 55, pullupReps: 13 } },
  { id: 'p4-rest', name: '회복', kind: 'rest', weeks: 1, nutrition: [{ fromWeek: 1, kcalDelta: 0 }] },
  { id: 'p5-summer', name: '여름방학', kind: 'vacation', weeks: 8, nutrition: [{ fromWeek: 1, kcalDelta: -300 }, { fromWeek: 5, kcalDelta: 0 }], target: { weightKg: 65.5, benchKg: 90, squatKg: 105, incline8Kg: 57.5, pullupReps: 15 } },
  { id: 'p6-transition', name: '전환', kind: 'transition', weeks: 1, nutrition: [{ fromWeek: 1, kcalDelta: 0 }] },
  { id: 'p7-semester', name: '2학기', kind: 'semester', weeks: 16, nutrition: [{ fromWeek: 1, kcalDelta: 250 }], exams: [7, 15], target: { weightKg: 69, benchKg: 95, squatKg: 115, incline8Kg: 60, pullupReps: 15 } },
  { id: 'p8-winter', name: '겨울방학', kind: 'vacation', weeks: 8, nutrition: [{ fromWeek: 1, kcalDelta: -300 }, { fromWeek: 5, kcalDelta: 0 }], target: { weightKg: 68, benchKg: 97.5, squatKg: 120, incline8Kg: 62.5, pullupReps: 17 } },
];

export const PHASE_REASON: Record<string, string> = {
  'p1-winter': '시간이 가장 많은 때라 스쿼트를 주 2회 하고, 근육을 지킬 만큼만 천천히 감량합니다.',
  'p2-transition': '8주 동안 쌓인 피로를 풀어야 학기 첫 주기의 중량이 제대로 올라갑니다.',
  'p3-semester': '주 3~4회로도 근육이 늘 수 있게 조금 더 먹고, 근육 주기와 근력 주기를 번갈아 합니다.',
  'p4-rest': '시험과 측정 뒤 한 주를 쉬어 여름 계획을 가볍게 시작합니다.',
  'p5-summer': '학기 중에 늘어난 체지방을 4주 동안 덜고, 남은 4주는 유지 칼로리로 중량을 올립니다.',
  'p6-transition': '학기 시간표에 몸을 맞추는 한 주입니다.',
  'p7-semester': '1학기와 같은 방식으로 새 기준값에서 다시 쌓습니다.',
  'p8-winter': '1년 동안 만든 근육을 지키면서 몸을 다듬고 최종 기록을 잽니다.',
};

/** 시작일은 그 주 월요일로 맞춘다. */
export function createPhases(start: ISODate = DEFAULT_START): Phase[] {
  let cursor = mondayOf(start);
  return SEEDS.map(({ exams = [], ...seed }) => {
    const startDate = cursor;
    cursor = addDays(cursor, seed.weeks * 7);
    return { ...seed, startDate, examWeeks: exams.map((w) => addDays(startDate, (w - 1) * 7)) };
  });
}

export const phaseEnd = (p: Phase): ISODate => addDays(p.startDate, p.weeks * 7 - 1);

/** 앞에서부터 빈틈없이 다시 잇는다. 시험 주는 구간과 함께 움직인다. */
function chain(phases: readonly Phase[], start: ISODate): Phase[] {
  let cursor = start;
  return phases.map((p) => {
    const shift = diffDays(p.startDate, cursor);
    const next: Phase = shift === 0 ? p : { ...p, startDate: cursor, examWeeks: p.examWeeks.map((w) => addDays(w, shift)) };
    cursor = addDays(cursor, p.weeks * 7);
    const end = addDays(cursor, -1);
    const examWeeks = next.examWeeks.filter((w) => w >= next.startDate && w <= end);
    return examWeeks.length === next.examWeeks.length ? next : { ...next, examWeeks };
  });
}

export function setPlanStart(phases: readonly Phase[], start: ISODate): Phase[] {
  return chain(phases, mondayOf(start));
}

/** 구간 길이를 바꾸면 뒤 구간이 모두 함께 밀린다. */
export function setPhaseWeeks(phases: readonly Phase[], id: string, weeks: number): Phase[] {
  const w = Math.max(1, Math.min(30, Math.round(weeks)));
  return chain(phases.map((p) => (p.id === id ? { ...p, weeks: w } : p)), phases[0]!.startDate);
}

/** 구간 시작일을 옮기면 바로 앞 구간의 길이가 바뀐다. */
export function setPhaseStart(phases: readonly Phase[], id: string, start: ISODate): Phase[] {
  const i = phases.findIndex((p) => p.id === id);
  if (i < 0) return [...phases];
  if (i === 0) return setPlanStart(phases, start);
  const prev = phases[i - 1]!;
  return setPhaseWeeks(phases, prev.id, diffDays(prev.startDate, mondayOf(start)) / 7);
}

export function toggleExamWeek(phases: readonly Phase[], id: string, date: ISODate): Phase[] {
  const monday = mondayOf(date);
  return phases.map((p) => {
    if (p.id !== id || monday < p.startDate || monday > phaseEnd(p)) return p;
    const has = p.examWeeks.includes(monday);
    return { ...p, examWeeks: (has ? p.examWeeks.filter((w) => w !== monday) : [...p.examWeeks, monday]).sort() };
  });
}

/** 지금 구간을 이번 주 시작 전에 끝내고 다음 구간을 이번 주부터 시작한다. 첫 주라면 이번 주를 마치고 넘어간다. */
export function advancePhase(phases: readonly Phase[], today: ISODate): Phase[] {
  const cur = phaseAt(phases, today);
  if (!cur || cur.phase.id === phases[phases.length - 1]!.id) return [...phases];
  return setPhaseWeeks(phases, cur.phase.id, Math.max(1, cur.week - 1));
}

export interface PhasePosition { phase: Phase; index: number; week: number; totalWeek: number }

export function phaseAt(phases: readonly Phase[], date: ISODate): PhasePosition | null {
  const index = phases.findIndex((p) => date >= p.startDate && date <= phaseEnd(p));
  if (index < 0) return null;
  const phase = phases[index]!;
  return {
    phase, index,
    week: Math.floor(diffDays(phase.startDate, date) / 7) + 1,
    totalWeek: Math.floor(diffDays(phases[0]!.startDate, date) / 7) + 1,
  };
}

export const totalWeeks = (phases: readonly Phase[]) => phases.reduce((s, p) => s + p.weeks, 0);

/** 학기를 4주 주기로 나눈다. 마지막 4주는 항상 마무리 주기다. 4주로 떨어지지 않으면 마무리 앞에 짧은 근육 주기를 둔다. */
export function buildCycles(phase: Phase, overrides: readonly Cycle[] = []): (Cycle & { weeks: number })[] {
  if (phase.kind !== 'semester') return [];
  const lengths: number[] = [];
  let left = phase.weeks - Math.min(4, phase.weeks);
  while (left > 0) {
    lengths.push(Math.min(4, left));
    left -= 4;
  }
  lengths.push(Math.min(4, phase.weeks));
  let cursor = phase.startDate;
  return lengths.map((weeks, i) => {
    const last = i === lengths.length - 1;
    const kind: CycleKind = last ? 'final' : weeks < 4 || i % 2 === 0 ? 'muscle' : 'strength';
    const id = `${phase.id}-c${i + 1}`;
    const o = overrides.find((c) => c.id === id);
    const cycle = { id, phaseId: phase.id, kind: last ? kind : (o?.kind ?? kind), startDate: cursor, weeks, baseKg: o?.baseKg, extraSets: o?.extraSets };
    cursor = addDays(cursor, weeks * 7);
    return cycle;
  });
}
