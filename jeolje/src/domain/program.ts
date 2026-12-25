import { addDays, diffDays, mondayOf, weekday, type ISODate } from './date';
import { EXERCISES, PRIORITY, resolveExercise } from './exercises';
import { buildCycles, phaseAt, phaseEnd, type PhasePosition } from './phases';
import { bestE1rm, floorTo, liftResult, nextAccessory, offsetAfter, roundTo, type LiftResult } from './strength';
import {
  CYCLE_TABLE, FIRST_VACATION, LATER_VACATION, LIGHT_RX, SEMESTER, TEMPLATES, VACATION_5, VACATION_6, type MainRx, type TemplateItem, type WeekType,
} from './templates';
import type {
  Cycle, DailyLog, ExerciseId, ExerciseLog, ExercisePref, Lifts, MaxTest, Phase, Plan, Profile, Review, Role, Settings, TemplateId, WorkoutLog,
} from './types';

/** 계산에 필요한 기록 전체 */
export interface ProgramState {
  profile: Profile;
  settings: Settings;
  phases: Phase[];
  plans: Plan[];
  cycles: Cycle[];
  workouts: WorkoutLog[];
  maxTests: MaxTest[];
  dailyLogs: DailyLog[];
  prefs: ExercisePref[];
  reviews: Review[];
  today: ISODate;
}

export const START_MAX = { squat: 75, bench: 75, pullupReps: 8 };
export type Lift = keyof Lifts;
export const LIFTS: Lift[] = ['squat', 'bench'];
export const LIFT_KO: Record<Lift, string> = { squat: '스쿼트', bench: '벤치프레스' };

export interface Base extends Lifts {
  pullupReps: number;
  source: 'start' | 'test' | 'estimate' | 'cycle' | 'manual';
}

export type CycleOutcome = 'raised' | 'repeated' | 'none' | 'running';
export interface CycleState {
  cycle: ReturnType<typeof buildCycles>[number];
  index: number;
  base: Base;
  pullupTotal: number;
  results: Record<Lift, CycleOutcome>;
}

// ───────────────────────── 주차 배치

interface PlannedWeek {
  type: WeekType;
  exam: boolean;
  /** 표에서 몇 번째 주인지 (1부터) */
  table: number;
}

const isFirstVacation = (s: ProgramState, phase: Phase) => phase.kind === 'vacation' && s.phases.find((p) => p.kind === 'vacation')?.id === phase.id;

/** 8주가 아닌 방학은 측정 주를 끝에 두고, 짧으면 7주차부터 덜어 내고 길면 1주차를 더 한다. */
function vacationTable(weeks: number): PlannedWeek[] {
  const week = (table: number): PlannedWeek => ({ type: FIRST_VACATION[table - 1]!.type, exam: false, table });
  const extra = Math.max(0, weeks - 8);
  const body = [...Array<number>(extra).fill(1), 1, 2, 3, 4, 5, 6, 7].slice(0, weeks - 1);
  return [...body, 8].map(week);
}

/** 시험 주는 그 주기의 회복 주와 자리를 바꾼다. */
function cycleTable(kind: Cycle['kind'], start: ISODate, weeks: number, exams: readonly ISODate[]): PlannedWeek[] {
  const full = CYCLE_TABLE[kind].map((w, i): PlannedWeek => ({ type: w.type, exam: false, table: i + 1 }));
  const list = weeks >= 4 ? full : kind === 'final' ? full.slice(4 - weeks) : full.slice(0, weeks);
  const examAt = list.findIndex((_, i) => exams.includes(addDays(start, i * 7)));
  if (examAt >= 0) {
    const rec = list.findIndex((w) => w.type === 'recovery');
    if (rec >= 0 && rec !== examAt) [list[examAt], list[rec]] = [list[rec]!, list[examAt]!];
  }
  return list.map((w, i) => ({ ...w, exam: exams.includes(addDays(start, i * 7)) }));
}

/**
 * 쉰 주의 처방을 다음 주에 다시 한다. 밀린 만큼 다음 회복 주를 뺀다 (이미 쉬었으므로).
 * 측정 주와 시험 주는 날짜를 지킨다.
 */
export function repeatMissed(planned: readonly PlannedWeek[], missed: readonly boolean[]): PlannedWeek[] {
  const fixed = (w: PlannedWeek) => w.type === 'test' || w.exam;
  const queue = planned.filter((w) => !fixed(w));
  let debt = 0;
  return planned.map((w, i) => {
    if (fixed(w)) return w;
    while (debt > 0 && queue.length > 1 && queue[0]!.type === 'recovery') {
      queue.shift();
      debt -= 1;
    }
    const cur = queue[0] ?? w;
    if (missed[i]) debt += 1;
    else queue.shift();
    return cur;
  });
}

/** 운동을 시작한 뒤 통째로 쉰 주. 기록이 하나도 없으면 쉰 것으로 보지 않는다. */
export function isMissedWeek(s: ProgramState, weekStart: ISODate): boolean {
  const end = addDays(weekStart, 6);
  if (end >= s.today || s.settings.dismissed.includes(`trained:${weekStart}`)) return false;
  return s.workouts.some((w) => w.date < weekStart) && !s.workouts.some((w) => w.date >= weekStart && w.date <= end);
}

interface PhaseWeeks { weeks: PlannedWeek[]; cycleOf: number[] }

function phaseWeeks(s: ProgramState, phase: Phase): PhaseWeeks {
  const starts = Array.from({ length: phase.weeks }, (_, i) => addDays(phase.startDate, i * 7));
  if (phase.kind === 'vacation') {
    return { weeks: repeatMissed(vacationTable(phase.weeks), starts.map((d) => isMissedWeek(s, d))), cycleOf: [] };
  }
  if (phase.kind === 'semester') {
    const weeks: PlannedWeek[] = [];
    const cycleOf: number[] = [];
    buildCycles(phase, s.cycles).forEach((c, ci) => {
      const table = cycleTable(c.kind, c.startDate, c.weeks, phase.examWeeks);
      weeks.push(...repeatMissed(table, table.map((_, i) => isMissedWeek(s, addDays(c.startDate, i * 7)))));
      cycleOf.push(...table.map(() => ci));
    });
    return { weeks, cycleOf };
  }
  return { weeks: starts.map((d) => ({ type: 'light', exam: phase.examWeeks.includes(d), table: 1 })), cycleOf: [] };
}

// ───────────────────────── 기준값

const inSpan = (d: ISODate, from: ISODate, to: ISODate) => d >= from && d <= to;

function mainLogs(s: ProgramState, lift: Lift, from: ISODate, to: ISODate, roles: Role[] = ['main']): ExerciseLog[] {
  return s.workouts
    .filter((w) => inSpan(w.date, from, to))
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((w) => w.exercises)
    .filter((x) => x.exerciseId === lift && x.role !== undefined && roles.includes(x.role) && x.sets.some((set) => set.done));
}

function cycleOutcome(s: ProgramState, lift: Lift, c: CycleState['cycle'], weeks: readonly PlannedWeek[], base: number): CycleOutcome {
  const end = addDays(c.startDate, c.weeks * 7 - 1);
  if (c.kind === 'final') {
    const tested = s.maxTests.filter((t) => inSpan(t.date, c.startDate, end)).map((t) => (lift === 'squat' ? t.squatKg : t.benchKg)).filter((v): v is number => v !== undefined);
    if (tested.length) return Math.max(...tested) > base ? 'raised' : 'repeated';
    return end < s.today ? 'none' : 'running';
  }
  if (end >= s.today) return 'running';
  const all = mainLogs(s, lift, c.startDate, end, ['main', 'secondary']);
  if (!all.length) return 'none';
  const needed = weeks.filter((w, i) => w.type === 'build' && !isMissedWeek(s, addDays(c.startDate, i * 7))).length;
  const mains = all.filter((x) => x.role === 'main').length;
  const clean = all.every((x) => ['easy', 'success'].includes(liftResult(x)));
  return clean && c.weeks === 4 && needed >= 2 && mains >= needed ? 'raised' : 'repeated';
}

export interface Timeline { phaseBase: Record<string, Base>; cycles: CycleState[] }

/** 측정값과 주기 결과를 날짜 순서로 따라가며 구간과 주기의 기준값을 구한다. */
export function timeline(s: ProgramState): Timeline {
  const phaseBase: Record<string, Base> = {};
  const cycles: CycleState[] = [];
  const tests = [...s.maxTests].sort((a, b) => a.date.localeCompare(b.date));
  let cur: Base = { ...START_MAX, ...s.plans.find((p) => p.id === s.phases[0]?.id)?.baseMax, source: 'start' };
  let ti = 0;
  const takeTests = (before: ISODate) => {
    for (; ti < tests.length && tests[ti]!.date < before; ti++) {
      const t = tests[ti]!;
      if (t.squatKg === undefined && t.benchKg === undefined && t.pullupReps === undefined) continue;
      cur = { squat: t.squatKg ?? cur.squat, bench: t.benchKg ?? cur.bench, pullupReps: t.pullupReps ?? cur.pullupReps, source: 'test' };
    }
  };

  for (const phase of s.phases) {
    takeTests(phase.startDate);
    const plan = s.plans.find((p) => p.id === phase.id);
    if (plan?.baseEdited) cur = { ...plan.baseMax, source: 'manual' };
    phaseBase[phase.id] = cur;

    if (phase.kind === 'vacation' && phaseEnd(phase) < s.today) {
      // 측정을 건너뛰었으면 마지막 4주 메인 세트의 추정값을 쓴다. 기존 기준값보다 낮추지는 않는다.
      const from = addDays(phaseEnd(phase), -27);
      const next = { ...cur };
      for (const lift of LIFTS) {
        const tested = tests.some((t) => inSpan(t.date, phase.startDate, phaseEnd(phase)) && (lift === 'squat' ? t.squatKg : t.benchKg) !== undefined);
        const best = bestE1rm(mainLogs(s, lift, from, phaseEnd(phase)).flatMap((x) => x.sets));
        if (!tested && best && floorTo(best) > cur[lift]) {
          next[lift] = floorTo(best);
          next.source = 'estimate';
        }
      }
      cur = next;
    }

    if (phase.kind === 'semester') {
      const pw = phaseWeeks(s, phase);
      buildCycles(phase, s.cycles).forEach((cycle, index) => {
        takeTests(cycle.startDate);
        if (cycle.baseKg) cur = { ...cur, ...cycle.baseKg, source: 'manual' };
        const weeks = pw.weeks.filter((_, i) => pw.cycleOf[i] === index);
        const results = { squat: cycleOutcome(s, 'squat', cycle, weeks, cur.squat), bench: cycleOutcome(s, 'bench', cycle, weeks, cur.bench) };
        cycles.push({ cycle, index, base: cur, pullupTotal: cur.pullupReps * 3, results });
        if (cycle.kind !== 'final') {
          const up = { squat: results.squat === 'raised' ? 5 : 0, bench: results.bench === 'raised' ? 2.5 : 0 };
          if (up.squat || up.bench) cur = { ...cur, squat: cur.squat + up.squat, bench: cur.bench + up.bench, source: 'cycle' };
        }
      });
    }
  }
  return { phaseBase, cycles };
}

// ───────────────────────── 이번 주

export interface Load { kg: number; sets: number; reps: number }
export interface WeekContext {
  pos: PhasePosition;
  weekStart: ISODate;
  type: WeekType;
  exam: boolean;
  /** 표에서 실제로 하는 주차. 쉰 주가 있으면 달력 주차와 다르다. */
  tableWeek: number;
  repeated: boolean;
  cycle?: CycleState;
  cycleWeek?: number;
  base: Base;
  main: Record<Lift, Load | null>;
  /** 보조 날(목·금) 80%를 계산하는 중량 */
  volumeFrom: Record<Lift, number>;
  offset: Lifts;
  pullupTotal: number | null;
  /** 2주 넘게 쉰 뒤 0.9 → 0.95 → 1 */
  returnFactor: number;
}

/** 2주 넘게 쉬었다가 돌아온 뒤 첫 주 90%, 둘째 주 95% */
export function returnFactor(workoutDates: readonly ISODate[], date: ISODate): number {
  const past = [...new Set(workoutDates)].filter((d) => d <= date).sort();
  const last = past[past.length - 1];
  if (!last) return 1;
  if (diffDays(last, date) > 14) return 0.9;
  for (let i = past.length - 1; i > 0; i--) {
    if (diffDays(past[i - 1]!, past[i]!) > 14) {
      const since = diffDays(past[i]!, date);
      return since < 7 ? 0.9 : since < 14 ? 0.95 : 1;
    }
  }
  return 1;
}

function weekResult(s: ProgramState, lift: Lift, weekStart: ISODate): LiftResult {
  const log = mainLogs(s, lift, weekStart, addDays(weekStart, 6))[0];
  const r = liftResult(log);
  if (r !== 'easy') return r;
  const held = s.reviews.find((v) => v.weekStart === weekStart)?.holdLifts.includes(lift);
  return held || log?.pain ? 'success' : r;
}

export function weekContext(s: ProgramState, date: ISODate, tl: Timeline = timeline(s)): WeekContext | null {
  const pos = phaseAt(s.phases, date);
  if (!pos) return null;
  const { phase, week } = pos;
  const weekStart = addDays(phase.startDate, (week - 1) * 7);
  const pw = phaseWeeks(s, phase);
  const planned = pw.weeks[week - 1]!;
  const factor = returnFactor(s.workouts.map((w) => w.date), date);
  const cycle = phase.kind === 'semester' ? tl.cycles.find((c) => c.cycle.phaseId === phase.id && c.index === pw.cycleOf[week - 1]) : undefined;
  const base = cycle?.base ?? tl.phaseBase[phase.id]!;
  const first = isFirstVacation(s, phase);

  const offset: Lifts = { squat: 0, bench: 0 };
  if (phase.kind === 'vacation') {
    const start = s.plans.find((p) => p.id === phase.id)?.offsetKg;
    for (const lift of LIFTS) {
      const results = pw.weeks.slice(0, week - 1).map((w, i) => (w.type === 'build' ? weekResult(s, lift, addDays(phase.startDate, i * 7)) : 'none'));
      offset[lift] = offsetAfter(start?.[lift] ?? 0, results);
    }
  }

  const rxOf = (p: PlannedWeek, lift: Lift): MainRx | undefined => {
    if (phase.kind === 'vacation') return first ? FIRST_VACATION[p.table - 1]![lift] : LATER_VACATION[p.table - 1]!.rx;
    if (cycle) return CYCLE_TABLE[cycle.cycle.kind][p.table - 1]!.rx;
    return LIGHT_RX;
  };
  const load = (p: PlannedWeek, lift: Lift): Load | null => {
    const rx = rxOf(p, lift);
    if (!rx) return null;
    const table = rx.kg ?? roundTo((base[lift] * rx.pct!) / 100);
    const kg = Math.max(20, table + offset[lift]);
    const extra = cycle?.cycle.extraSets?.[lift] && p.type === 'build' ? 1 : 0;
    return { kg: factor < 1 && p.type !== 'light' ? Math.max(20, floorTo(kg * factor)) : kg, sets: rx.sets + extra, reps: rx.reps };
  };
  const main = { squat: load(planned, 'squat'), bench: load(planned, 'bench') };
  const before = pw.weeks.slice(0, week - 1).reverse().find((w) => w.type !== 'test') ?? { type: 'build', exam: false, table: 7 };
  const volumeFrom = {
    squat: main.squat?.kg ?? load(before, 'squat')?.kg ?? base.squat * 0.8,
    bench: main.bench?.kg ?? load(before, 'bench')?.kg ?? base.bench * 0.8,
  };

  let pullupTotal: number | null = null;
  if (planned.type !== 'test') {
    if (first) pullupTotal = FIRST_VACATION[planned.table - 1]!.pullupTotal!;
    else {
      const full = base.pullupReps * 3 + (phase.kind === 'vacation' ? 3 * (planned.table - 1) : 0);
      pullupTotal = planned.type === 'build' ? full : Math.ceil(full / 2);
    }
  }

  return {
    pos, weekStart, type: planned.type, exam: planned.exam, tableWeek: planned.table,
    repeated: week > 1 && isMissedWeek(s, addDays(weekStart, -7)) && planned.type === 'build',
    cycle, cycleWeek: cycle ? Math.floor(diffDays(cycle.cycle.startDate, weekStart) / 7) + 1 : undefined,
    base, main, volumeFrom, offset, pullupTotal, returnFactor: factor,
  };
}

// ───────────────────────── 하루 운동

export interface PlannedExercise {
  exerciseId: ExerciseId;
  plannedId: ExerciseId;
  role: Role;
  sets: number;
  reps: number;
  weightKg: number | null;
  /** 나눠서 채울 총 반복 */
  totalReps?: number;
  /** 1회 최대 또는 최대 반복 측정 */
  test?: boolean;
  superset?: string;
  restSec: number;
  raised?: boolean;
  heldByPain?: boolean;
  /** 기록이 없어 추정 시작 중량을 쓴다 */
  estimated?: boolean;
}

export interface Session {
  templateId: TemplateId;
  name: string;
  exercises: PlannedExercise[];
  /** 기구가 없고 대체 종목도 없어 뺀 종목 */
  removed: ExerciseId[];
  cardio?: { type: 'run' | 'stairs'; min: number; max: number; note: string };
}

export const halfSets = (n: number) => Math.ceil(n / 2);
export const REST_MAIN = 180;
export const REST_ACCESSORY = 90;

export function lastLog(s: ProgramState, id: ExerciseId, before: ISODate): { date: ISODate; log: ExerciseLog } | null {
  let best: { date: ISODate; log: ExerciseLog } | null = null;
  for (const w of s.workouts) {
    if (w.date >= before || (best && w.date <= best.date)) continue;
    const log = w.exercises.find((x) => x.exerciseId === id && x.sets.some((set) => set.done));
    if (log) best = { date: w.date, log };
  }
  return best;
}

/** 가장 최근에 이 종목을 하려던 날 통증을 표시했는지. 세트를 하나도 못 한 날도 본다. */
function lastPain(s: ProgramState, id: ExerciseId, before: ISODate): ExerciseLog['pain'] {
  let at = '';
  let pain: ExerciseLog['pain'];
  for (const w of s.workouts) {
    const x = w.date < before && w.date > at ? w.exercises.find((e) => e.exerciseId === id) : undefined;
    if (x) [at, pain] = [w.date, x.pain];
  }
  return pain;
}

function bestPullup(s: ProgramState, base: Base, from: ISODate): number {
  const reps = s.workouts.filter((w) => w.date >= from).flatMap((w) => w.exercises).filter((x) => x.exerciseId === 'pullup')
    .flatMap((x) => x.sets).filter((x) => x.done && x.weightKg === 0).map((x) => x.reps);
  return Math.max(base.pullupReps, ...reps);
}

export function buildSession(s: ProgramState, ctx: WeekContext, templateId: TemplateId, date: ISODate, opts: { cutAccessory?: boolean } = {}): Session {
  const t = TEMPLATES[templateId];
  const used: ExerciseId[] = [];
  const removed: ExerciseId[] = [];
  const exercises: PlannedExercise[] = [];
  const reduced = ctx.type !== 'build';
  const items = ctx.exam ? t.items.slice(0, 3) : t.items;

  for (const item of items) {
    if (item.fromWeek && ctx.pos.phase.kind === 'vacation' && ctx.pos.week < item.fromWeek) continue;
    const pref = s.prefs.find((p) => p.exerciseId === item.ex);
    const id = resolveExercise(item.ex, s.profile.equipment, used, item.role === 'main' ? undefined : pref?.swapTo);
    if (!id) {
      removed.push(item.ex);
      continue;
    }
    used.push(id);
    exercises.push(planItem(s, ctx, item, id, date, reduced, !!opts.cutAccessory));
  }
  return { templateId, name: t.name, exercises, removed, cardio: t.cardio };
}

function planItem(s: ProgramState, ctx: WeekContext, item: TemplateItem, id: ExerciseId, date: ISODate, reduced: boolean, cut: boolean): PlannedExercise {
  const ex = EXERCISES[id];
  const same = id === item.ex;
  const lift = same && (id === 'squat' || id === 'bench') ? id : null;
  const common = { exerciseId: id, plannedId: item.ex, superset: item.superset };

  if (lift && item.load?.kind === 'table') {
    const m = ctx.main[lift];
    if (!m) return { ...common, role: 'main', sets: 1, reps: 1, weightKg: null, test: true, restSec: REST_MAIN };
    return { ...common, role: 'main', sets: m.sets, reps: m.reps, weightKg: m.kg, restSec: REST_MAIN };
  }
  if (lift && (item.load?.kind === 'ofMain' || item.load?.kind === 'ofBase')) {
    const pct = item.load.kind === 'ofBase' && reduced ? 60 : item.load.pct!;
    const kg = item.load.kind === 'ofMain'
      ? floorTo((ctx.volumeFrom[lift] * pct) / 100)
      : roundTo((ctx.base[lift] * pct * (reduced ? 1 : ctx.returnFactor)) / 100);
    const sets = item.load.kind === 'ofMain' && reduced ? halfSets(item.sets) : item.sets + (ctx.cycle?.cycle.extraSets?.[lift] && !reduced ? 1 : 0);
    return { ...common, role: 'secondary', sets, reps: item.reps, weightKg: Math.max(20, kg), restSec: REST_MAIN };
  }
  if (id === 'pullup' && item.load?.kind === 'total') {
    if (ctx.pullupTotal === null) return { ...common, role: 'main', sets: 1, reps: ctx.base.pullupReps, weightKg: 0, test: true, restSec: REST_MAIN };
    const perSet = Math.max(1, bestPullup(s, ctx.base, ctx.pos.phase.startDate) - 2);
    const sets = Math.ceil(ctx.pullupTotal / perSet);
    return { ...common, role: 'main', sets, reps: Math.ceil(ctx.pullupTotal / sets), weightKg: 0, totalReps: ctx.pullupTotal, restSec: REST_MAIN };
  }

  let sets = item.sets;
  if (item.growth && ctx.cycle?.cycle.kind === 'muscle' && !reduced) sets += 1;
  if (reduced) sets = halfSets(sets);
  if (cut) sets = Math.max(1, sets - 1);
  let reps = item.reps;
  if (id === 'pullup') reps = item.load?.kind === 'halfMax' ? Math.max(1, Math.floor(ctx.base.pullupReps / 2)) : Math.max(1, ctx.base.pullupReps - 2);

  const last = lastLog(s, id, date);
  const start = s.prefs.find((p) => p.exerciseId === id)?.startKg ?? ex.startKg;
  const rest = { ...common, role: 'accessory' as const, sets, reps, restSec: item.role === 'main' ? REST_MAIN : REST_ACCESSORY };
  if (ex.startKg === null) return { ...rest, weightKg: 0 };
  const next = nextAccessory(last ? { ...last.log, pain: lastPain(s, id, date) } : undefined, ex.step, start ?? 0);
  return { ...rest, weightKg: next.weightKg, raised: next.raised, heldByPain: next.heldByPain, estimated: !last };
}

/** 예상 소요 시간(분). 준비 운동 8분, 종목마다 준비 2분, 세트당 45초로 잡는다. */
export function estimateMinutes(exercises: readonly Pick<PlannedExercise, 'sets' | 'restSec' | 'superset'>[]): number {
  let sec = 8 * 60;
  const seen = new Set<string>();
  for (const x of exercises) {
    sec += 120 + x.sets * 45;
    if (!x.superset || !seen.has(x.superset)) sec += x.sets * x.restSec;
    if (x.superset) seen.add(x.superset);
  }
  return Math.round(sec / 60);
}

// ───────────────────────── 주간 배치

export interface WeekPlan {
  weekStart: ISODate;
  sessions: TemplateId[];
  /** 100%로 치는 횟수 */
  required: number;
  byDate: Record<ISODate, TemplateId>;
  done: { date: ISODate; templateId: TemplateId }[];
  dropped: TemplateId[];
  next: { date: ISODate; templateId: TemplateId } | null;
}

export function weekSessions(s: Pick<ProgramState, 'plans' | 'settings'>, phase: Phase, exam: boolean): { ids: TemplateId[]; required: number; days: number[] } {
  const plan = s.plans.find((p) => p.id === phase.id);
  if (exam) return { ids: ['s-a', 's-b'], required: 2, days: [1, 4] };
  switch (phase.kind) {
    case 'vacation': {
      const ids = (plan?.weeklyLifts ?? 6) >= 6 ? VACATION_6 : VACATION_5;
      return { ids, required: ids.length, days: ids.map((_, i) => i) };
    }
    case 'semester': return { ids: plan?.weeklyLifts === 3 ? SEMESTER.slice(0, 3) : SEMESTER, required: 3, days: s.settings.semesterDays };
    case 'transition': return { ids: ['s-a', 's-b', 's-c'], required: 3, days: [0, 2, 4] };
    case 'rest': return { ids: ['s-a', 's-b'], required: 2, days: [1, 4] };
  }
}

/** 그날 운동이 계획돼 있었는지. 앱을 열지 않은 날은 요일로 판단하고, 미룬 날은 운동하는 날로 센다. */
export function wasTrainingDay(s: ProgramState, date: ISODate): boolean {
  const log = s.dailyLogs.find((d) => d.date === date);
  if (log?.plannedTaskIds.includes('workout') || log?.postponed) return true;
  if (log?.plannedTaskIds.includes('rest')) return false;
  const phase = phaseAt(s.phases, date)?.phase;
  return !!phase && weekSessions(s, phase, phase.examWeeks.includes(mondayOf(date))).days.includes(weekday(date));
}

export interface AssignInput {
  ids: readonly TemplateId[];
  required: number;
  days: readonly number[];
  weekStart: ISODate;
  today: ISODate;
  done: readonly { date: ISODate; templateId: TemplateId }[];
  postponed: readonly ISODate[];
}

/** 못 한 운동은 순서대로 뒤로 민다. 남은 날보다 많으면 볼륨 날부터 뺀다. */
export function assignWeek({ ids, required, days, weekStart, today, done, postponed }: AssignInput): Pick<WeekPlan, 'byDate' | 'dropped'> {
  const doneIds = done.map((d) => d.templateId);
  let remaining = ids.filter((id) => !doneIds.includes(id));
  const free = Array.from({ length: 7 }, (_, i) => i).filter((i) => {
    const d = addDays(weekStart, i);
    return d >= today && !postponed.includes(d) && !done.some((x) => x.date === d);
  });
  const preferred = free.filter((i) => days.includes(i));
  const dropped: TemplateId[] = [];
  const drop = () => {
    const victim = [...remaining].sort((a, b) => TEMPLATES[a].dropRank - TEMPLATES[b].dropRank)[0]!;
    remaining = remaining.filter((id) => id !== victim);
    dropped.push(victim);
  };
  // 선택 운동(D)은 정한 요일에 자리가 있을 때만 넣는다.
  while (remaining.length > preferred.length && doneIds.length + remaining.length > required) drop();
  while (remaining.length > free.length) drop();
  const slots = [...preferred, ...free.filter((i) => !preferred.includes(i))].slice(0, remaining.length).sort((a, b) => a - b);
  return { byDate: Object.fromEntries(slots.map((i, k) => [addDays(weekStart, i), remaining[k]!])), dropped };
}

export function weekPlan(s: ProgramState, ctx: WeekContext): WeekPlan {
  const { ids, required, days } = weekSessions(s, ctx.pos.phase, ctx.exam);
  const end = addDays(ctx.weekStart, 6);
  const done = s.workouts.filter((w) => w.finishedAt && inSpan(w.date, ctx.weekStart, end)).map((w) => ({ date: w.date, templateId: w.templateId }));
  const { byDate, dropped } = assignWeek({
    ids, required, days, weekStart: ctx.weekStart, today: s.today, done,
    postponed: s.dailyLogs.filter((d) => d.postponed).map((d) => d.date),
  });
  const first = Object.keys(byDate).sort()[0];
  return { weekStart: ctx.weekStart, sessions: ids, required, byDate, done, dropped, next: first ? { date: first, templateId: byDate[first]! } : null };
}

/** 구간에서 정한 횟수 기준 완료율. 학기에는 주 3회면 100%, 그 이상은 추가 달성이다. */
export function weekCompletion(doneCount: number, required: number): { pct: number; extra: number } {
  return { pct: Math.min(100, Math.round((doneCount / required) * 100)), extra: Math.max(0, doneCount - required) };
}

/** 학기 러닝 시간. 30분에서 시작해 4주마다 5분씩, 50분까지. 1학기와 2학기를 이어서 센다. */
export function semesterRunMinutes(phases: readonly Phase[], pos: PhasePosition): number {
  const before = phases.slice(0, pos.index).filter((p) => p.kind === 'semester').reduce((n, p) => n + p.weeks, 0);
  return Math.min(50, 30 + 5 * Math.floor((before + pos.week - 1) / 4));
}

/** 80분을 넘을 때 줄일 종목 순서. 메인 종목은 넣지 않는다. */
export function trimOrder(exercises: readonly PlannedExercise[], kind: Phase['kind']): number[] {
  const idx = exercises.map((_, i) => i).filter((i) => exercises[i]!.role === 'accessory').reverse();
  if (kind !== 'vacation') return idx;
  const priority = (i: number) => EXERCISES[exercises[i]!.exerciseId].muscles.some((m) => PRIORITY.includes(m));
  return [...idx.filter((i) => !priority(i)), ...idx.filter(priority)];
}
