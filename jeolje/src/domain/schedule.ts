// 오늘 무엇을 할지: 방학은 요일표, 학기·전환·회복은 순서표를 따른다.
import { alternatives, usable } from '@/data/exercises';
import { routineById, routineItems, SEQUENCE, VACATION_WEEK, type Cardio } from '@/data/routines';
import type { AppSettings, Cycle, DailyLog, Exercise, MuscleId, PausePeriod, Phase, Profile, RoutineItem, SetLog, WorkoutLog } from '@/types';
import { addDays, mondayOf, weekday } from './date';
import { phaseAt, weekIndexOf, weekPlans, type WeekPlan } from './roadmap';
import {
  accessoryTarget, addSets, comebackFactor, finished, pullupMaxAt, pullupTotal, replayBase, splitReps, targetKg, testAttempts, warmupSets, type BaseData, type MuscleSets,
} from './training';

export interface TrainingData extends BaseData {
  /** 지나간 주만 쉰 주로 세기 위한 기준일. 없으면 계산하는 날짜를 기준으로 본다. */
  today?: string;
  profile: Profile; settings: AppSettings; cycles: Cycle[]; dailyBy: Map<string, DailyLog>; pauses: PausePeriod[]; exerciseBy: Map<string, Exercise>;
}

export const MAX_PAUSE_DAYS = 7;
export const pauseEnd = (p: PausePeriod) => (p.endDate && p.endDate < addDays(p.startDate, MAX_PAUSE_DAYS - 1) ? p.endDate : addDays(p.startDate, MAX_PAUSE_DAYS - 1));
/** 멈춤은 한 번에 최대 7일이다. 끝내지 않아도 7일이 지나면 풀린다. */
export const isPaused = (pauses: PausePeriod[], date: string) => pauses.some((p) => p.startDate <= date && date <= pauseEnd(p) && !(p.endDate && p.endDate < p.startDate));

export const doneOn = (ws: WorkoutLog[], date: string) => ws.filter((w) => w.date === date && finished(w) && w.exercises.length > 0);
const REQUIRED: Record<Phase['kind'], number> = { vacation: 0, transition: 3, semester: 3, rest: 2 };

export interface WeekContext { phase: Phase; calWeek: number; week: number; plan: WeekPlan; types: string[]; repeated: number }
/** 달력 주차와 실제 처방 주차. 통째로 쉰 주가 있으면 하던 주차를 이어서 한다. 시험·측정 주는 달력을 따른다. */
export function weekContext(d: Pick<TrainingData, 'phases' | 'cycles' | 'workouts' | 'today'>, date: string): WeekContext | null {
  const phase = phaseAt(d.phases, date);
  if (!phase) return null;
  const plans = weekPlans(phase, d.cycles);
  const types = plans.map((p) => p.type);
  const calWeek = weekIndexOf(phase, date);
  let shift = 0;
  for (let i = 0; i < calWeek; i++) {
    const s = addDays(phase.startDate, i * 7);
    if (d.today && addDays(s, 6) >= d.today) break;
    if (!d.workouts.some((w) => finished(w) && w.exercises.length && w.date >= s && w.date < addDays(s, 7))) shift++;
  }
  const cal = plans[calWeek];
  if (cal.type === 'exam' || cal.type === 'test' || cal.type === 'light' || !shift) return { phase, calWeek, week: calWeek, plan: cal, types, repeated: 0 };
  const week = calWeek - shift;
  const p = plans[week];
  return { phase, calWeek, week, plan: p.type === 'exam' ? { ...p, type: 'deload', label: '회복' } : p, types, repeated: shift };
}

export interface DayPlan {
  date: string; kind: 'workout' | 'rest' | 'postponed' | 'paused' | 'none';
  /** 오늘 할 루틴. 쉬는 날에도 순서표에서는 다음 루틴을 담아 둔다. */
  routineId?: string; cardio?: Cardio; ctx: WeekContext | null; sequence: boolean;
  /** 순서표 구간에서 오늘 쉬어도 이번 주 필수 횟수를 채울 수 있는지 */
  canRest: boolean; weekDone: string[]; required: number;
}

/** 방학 한 주의 배치. 미룬 날부터 하루씩 밀어 다음 REST 자리를 쓴다. */
export function vacationWeek(phase: Phase, monday: string, dailyBy: Map<string, DailyLog>): (string | null | 'POSTPONED')[] {
  const slots: (string | null)[] = [...VACATION_WEEK[phase.weeklyLifts <= 5 ? 5 : 6]];
  for (let i = 0; i < 7; i++) {
    if (!dailyBy.get(addDays(monday, i))?.postponedWorkout || slots[i] == null || slots[i] === 'POSTPONED') continue;
    const rest = slots.findIndex((s, k) => k > i && s === null);
    if (rest < 0) { slots[i] = 'POSTPONED'; continue; }
    slots.splice(rest, 1);
    slots.splice(i, 0, 'POSTPONED');
  }
  return slots;
}

export function sequenceFor(phase: Phase, type?: string) {
  if (phase.kind === 'semester') return type === 'exam' ? SEQUENCE.slice(0, 2) : phase.weeklyLifts >= 4 ? SEQUENCE : SEQUENCE.slice(0, 3);
  return SEQUENCE.slice(0, phase.kind === 'rest' ? 2 : 3);
}

export function dayPlan(d: TrainingData, date: string): DayPlan {
  const ctx = weekContext(d, date);
  const base: DayPlan = { date, kind: 'none', ctx, sequence: false, canRest: false, weekDone: [], required: 0 };
  if (!ctx) return base;
  const { phase } = ctx;
  const monday = mondayOf(date);
  const before = d.workouts.filter((w) => finished(w) && w.exercises.length && w.date >= monday && w.date < date).map((w) => w.routineId);
  const paused = isPaused(d.pauses, date);
  if (phase.kind === 'vacation') {
    const slot = vacationWeek(phase, monday, d.dailyBy)[weekday(date)];
    if (paused) return { ...base, kind: 'paused', weekDone: before };
    if (slot === 'POSTPONED') return { ...base, kind: 'postponed', weekDone: before };
    if (!slot) return { ...base, kind: 'rest', canRest: true, weekDone: before };
    return { ...base, kind: 'workout', routineId: slot, cardio: routineById(slot)?.cardio, weekDone: before };
  }
  const seq = sequenceFor(phase, ctx.plan.type);
  const required = ctx.plan.type === 'exam' ? 2 : Math.min(REQUIRED[phase.kind], seq.length);
  const next = seq.find((id) => !before.includes(id));
  const left = Math.max(0, required - seq.slice(0, required).filter((id) => before.includes(id)).length);
  const daysAfter = 6 - weekday(date);
  const canRest = left <= daysAfter;
  const trainedYesterday = doneOn(d.workouts, addDays(date, -1)).length > 0;
  const s = { ...base, sequence: true, canRest, weekDone: before, required, routineId: next };
  if (paused) return { ...s, kind: 'paused' };
  if (d.dailyBy.get(date)?.postponedWorkout) return { ...s, kind: 'postponed' };
  // 전날 전신 운동을 했고 남은 날이 충분하면 오늘은 쉬는 날로 제안한다.
  return { ...s, kind: !next || (trainedYesterday && canRest) ? 'rest' : 'workout' };
}

/** 그날 운동 계획을 지켰는지. 쉬는 날은 직접 확인을 눌러야 지킨 것으로 본다. */
export function adherence(d: TrainingData, date: string): { done: boolean; cardioPlanned: boolean; cardioDone: boolean; restConfirmed: boolean } {
  const plan = dayPlan(d, date);
  const ws = doneOn(d.workouts, date);
  const rest = !!d.dailyBy.get(date)?.doneTaskIds.includes('rest');
  const cardioDone = d.workouts.some((w) => w.date === date && finished(w) && (w.cardio?.minutes ?? 0) > 0);
  const cardioPlanned = plan.kind === 'workout' && !!plan.cardio;
  const none = { done: false, cardioPlanned, cardioDone, restConfirmed: false };
  if (plan.kind === 'none' || plan.kind === 'paused' || plan.kind === 'postponed') return none;
  if (plan.sequence) {
    const planned = sequenceFor(plan.ctx!.phase, plan.ctx!.plan.type);
    // 계획에 남은 루틴을 했을 때만 인정한다(주 5번째 운동 등 계획 밖 운동은 제외).
    if (ws.some((w) => planned.includes(w.routineId) && !plan.weekDone.includes(w.routineId))) return { ...none, done: true };
    return rest && plan.canRest ? { ...none, done: true, restConfirmed: true } : none;
  }
  if (plan.kind === 'workout') return { ...none, done: ws.length > 0 };
  const slots = vacationWeek(plan.ctx!.phase, mondayOf(date), d.dailyBy);
  const makeup = ws.some((w) => slots.includes(w.routineId) && !plan.weekDone.includes(w.routineId));
  return { ...none, done: makeup || rest, restConfirmed: rest && !makeup };
}

export function weekProgress(d: TrainingData, date: string) {
  const plan = dayPlan(d, date);
  if (!plan.ctx) return null;
  const monday = mondayOf(date);
  const done = d.workouts.filter((w) => finished(w) && w.exercises.length && w.date >= monday && w.date <= addDays(monday, 6)).map((w) => w.routineId);
  const need = plan.sequence ? sequenceFor(plan.ctx.phase, plan.ctx.plan.type).slice(0, plan.required) : VACATION_WEEK[plan.ctx.phase.weeklyLifts <= 5 ? 5 : 6].filter((x): x is string => !!x);
  const hit = need.filter((id) => done.includes(id)).length;
  return { done: hit, need: need.length, pct: Math.min(100, Math.round((hit / need.length) * 100)), extra: done.filter((id) => !need.includes(id)).length };
}

// ── 세션 만들기 ──────────────────────────────────────
export type SessionExercise = WorkoutLog['exercises'][number];
export interface Session { exercises: SessionExercise[]; minutes: number; cardio?: Cardio; trimmed: string[]; notes: string[]; isTest: boolean }

const PRIORITY: MuscleId[] = ['chest_upper', 'delt_side', 'lats', 'biceps', 'triceps', 'quads', 'glutes', 'hamstrings', 'adductors', 'abductors'];
export const MAX_MINUTES = 80;

export function estimateMinutes(xs: SessionExercise[]): number {
  let sec = 6 * 60;
  const seen = new Set<string>();
  for (const e of xs) {
    sec += 60;
    sec += e.sets.filter((s) => s.warmup).length * 60;
    const n = e.sets.filter((s) => !s.warmup).length;
    const rest = e.groupId && seen.has(e.groupId) ? 0 : (e.plan?.restSec ?? 90);
    if (e.groupId) seen.add(e.groupId);
    sec += n * (40 + rest);
  }
  return Math.round(sec / 60);
}

/** 마지막 보조 종목부터 한 세트씩 줄인다. 우선 부위는 가장 나중에 줄인다. */
export function trimToMinutes(xs: SessionExercise[], exBy: Map<string, Exercise>, limit = MAX_MINUTES): { exercises: SessionExercise[]; trimmed: string[] } {
  const out = xs.map((e) => ({ ...e, sets: [...e.sets] }));
  const trimmed = new Set<string>();
  const isPriority = (e: SessionExercise) => !!exBy.get(e.exerciseId)?.direct.some((m) => PRIORITY.includes(m));
  while (estimateMinutes(out) > limit) {
    const cand = (p: boolean) => [...out].reverse().find((e) => e.plan?.role === 'accessory' && isPriority(e) === p && e.sets.filter((s) => !s.warmup && !s.done).length > 1);
    const e = cand(false) ?? cand(true);
    if (!e) break;
    e.sets.pop();
    trimmed.add(e.exerciseId);
  }
  return { exercises: out, trimmed: [...trimmed] };
}

const planned = (n: number, kg: number, reps: number | number[]): SetLog[] =>
  Array.from({ length: n }, (_, i) => { const r = Array.isArray(reps) ? reps[i] : reps; return { weightKg: kg, reps: r, plannedWeightKg: kg, plannedReps: r, done: false }; });

export function buildSession(d: TrainingData, date: string, routineId: string): Session {
  const ctx = weekContext(d, date);
  const plan: WeekPlan = ctx?.plan ?? { type: 'light', pct: 65, sets: 3, reps: 5, label: '가볍게' };
  const type = plan.type;
  const week = ctx?.week ?? 0;
  const easy = type !== 'normal';
  const factor = comebackFactor(d.workouts, date);
  const { baseKg } = replayBase(d, date);
  const base = { squat: baseKg.squat * factor, bench: baseKg.bench * factor };
  const pullMax = pullupMaxAt(d, date);
  const notes: string[] = [];
  if (factor < 1) notes.push('2주 넘게 쉬어서 기준값의 90%로 계산함');
  if (ctx?.repeated) notes.push(`운동하지 않은 주가 있어 ${week + 1}주차 처방을 이어서 함`);
  let items: RoutineItem[] = routineItems(routineId, d.settings.routineOverrides).filter((it) => !it.fromWeek || (ctx?.phase.kind === 'vacation' && week + 1 >= it.fromWeek));
  if (type === 'exam') items = items.slice(0, 3);
  const all = [...d.exerciseBy.values()];
  const used = new Set<string>();

  const exercises = items.flatMap((it): SessionExercise[] => {
    let ex = d.exerciseBy.get(it.exerciseId);
    let role = it.role;
    let replaced: string | undefined;
    if (!ex) return [];
    if (!usable(ex, d.profile.equipment)) {
      const alt = alternatives(ex.id, all, d.profile.equipment, [...used, ...items.map((x) => x.exerciseId)])[0];
      if (!alt) return [];
      replaced = ex.id; ex = alt;
      if (role !== 'accessory') role = 'accessory';
    }
    used.add(ex.id);
    const common = { exerciseId: ex.id, groupId: it.group ? `${routineId}-${it.group}` : undefined };
    const lift = ex.id === 'squat' || ex.id === 'bench' ? ex.id : null;

    if (lift && role === 'main') {
      if (type === 'test') {
        const tries = testAttempts(lift, d.workouts.filter((w) => w.date < date && finished(w)), base[lift]);
        return [{ ...common, plan: { role: 'main', counts: false, restSec: 180, weekType: type }, sets: [...warmupSets(tries[0], d.profile.barWeightKg), ...tries.map((kg) => planned(1, kg, 1)[0])] }];
      }
      const kg = targetKg(base[lift], plan.pct);
      return [{
        ...common, plan: { role: 'main', counts: type === 'normal' && factor === 1, rir: plan.rir, restSec: 180, weekType: type },
        sets: [...warmupSets(kg, d.profile.barWeightKg), ...planned(plan.sets, kg, plan.reps)],
      }];
    }
    if (lift && role === 'second') {
      const [pct, sets, reps] = type === 'light' ? [65, 3, 5] : [type === 'normal' ? 70 : 60, it.sets, it.reps];
      const kg = targetKg(base[lift], pct);
      return [{ ...common, plan: { role: 'main', counts: false, restSec: 180, weekType: type }, sets: [...warmupSets(kg, d.profile.barWeightKg), ...planned(sets, kg, reps)] }];
    }
    if (ex.id === 'pullup' && role === 'main') {
      const p = { role: 'main' as const, counts: false, restSec: 180, weekType: type };
      if (type === 'test') return [{ ...common, plan: p, sets: planned(1, 0, pullMax + 1) }];
      const start = ctx ? pullupMaxAt(d, ctx.phase.startDate) : pullMax;
      const total = ctx ? pullupTotal(ctx.phase.kind, ctx.types, week, start, ctx.phase.id === d.phases[0].id) : start * 2;
      const reps = splitReps(total, pullMax);
      if (pullMax > 15) notes.push('풀업이 연속 15회를 넘어 2.5kg을 달고 해도 됨');
      return [{ ...common, plan: p, sets: planned(reps.length, 0, reps) }];
    }
    let sets = it.sets;
    if (plan.cycle === 'muscle' && it.priority) sets += 1;
    if (easy) sets = Math.max(1, Math.ceil(sets / 2));
    else if (ctx?.phase.kind === 'vacation' && week === 0) sets = Math.max(1, sets - 1);
    const p = { role: 'accessory' as const, counts: !easy, startReps: it.reps, restSec: 90, weekType: type, replaced };
    if (ex.id === 'pullup' && role === 'half') return [{ ...common, plan: { ...p, counts: false }, sets: planned(sets, 0, Math.max(1, Math.round(pullMax / 2))) }];
    const t = accessoryTarget(ex, it.reps, d.workouts.filter((w) => w.date < date), date);
    return [{ ...common, plan: p, sets: planned(sets, t.kg, t.reps) }];
  });

  const fit = ctx && ctx.phase.kind !== 'vacation' ? trimToMinutes(exercises, d.exerciseBy, type === 'exam' ? 40 : MAX_MINUTES) : { exercises, trimmed: [] };
  return { exercises: fit.exercises, trimmed: fit.trimmed, minutes: estimateMinutes(fit.exercises), cardio: routineById(routineId)?.cardio, notes, isTest: type === 'test' };
}

/** 이번 주 계획을 모두 했을 때의 부위별 세트 */
export function plannedWeekSets(d: TrainingData, date: string): MuscleSets {
  const ctx = weekContext(d, date);
  const out: MuscleSets = {};
  if (!ctx) return out;
  const ids = ctx.phase.kind === 'vacation' ? VACATION_WEEK[ctx.phase.weeklyLifts <= 5 ? 5 : 6].filter((x): x is string => !!x) : sequenceFor(ctx.phase, ctx.plan.type);
  const monday = mondayOf(date);
  for (const id of ids) for (const e of buildSession(d, monday > ctx.phase.startDate ? monday : ctx.phase.startDate, id).exercises) {
    const ex = d.exerciseBy.get(e.exerciseId);
    if (ex) addSets(out, ex, e.sets.filter((s) => !s.warmup).length);
  }
  return out;
}

/** 다음에 할 세트. 묶음은 번갈아 진행한다. */
export function nextSet(xs: SessionExercise[]): { ex: number; set: number } | null {
  for (let i = 0; i < xs.length; i++) {
    const g = xs[i].groupId;
    if (!g) {
      const s = xs[i].sets.findIndex((x) => !x.done);
      if (s >= 0) return { ex: i, set: s };
      continue;
    }
    const members = xs.map((e, k) => ({ e, k })).filter((x) => x.e.groupId === g);
    if (members[0].k !== i) continue;
    const rounds = Math.max(...members.map((m) => m.e.sets.length));
    for (let r = 0; r < rounds; r++) for (const m of members) if (m.e.sets[r] && !m.e.sets[r].done) return { ex: m.k, set: r };
  }
  return null;
}
/** 묶음에서는 그 차례를 모두 끝냈을 때만 쉰다. */
export function restAfter(xs: SessionExercise[], ex: number, set: number): number {
  const e = xs[ex];
  if (e.sets[set].warmup) return 0;
  if (e.groupId && xs.some((o, k) => k !== ex && o.groupId === e.groupId && o.sets[set] && !o.sets[set].done)) return 0;
  return e.plan?.restSec ?? 90;
}
