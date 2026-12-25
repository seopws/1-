import { getAll, patchRow, patchSettings, save, uid } from '@/db/storage';
import { addDays, isoLocal, logicalDate, mondayOf, startOfLogicalDay } from '@/domain/date';
import { accessoryTarget, workingSets } from '@/domain/training';
import { buildSession, restAfter, weekContext, type SessionExercise, type TrainingData } from '@/domain/schedule';
import type { Exercise, MaxTest, SetLog, WorkoutLog } from '@/types';
import { primeSound } from './sound';

export const activeWorkout = (ws: WorkoutLog[]) => ws.find((w) => !w.endedAt);

/** 지난 날짜로 기록할 때는 그날 저녁에 한 것으로 남긴다. */
const pastTime = (date: string, hour: number) => { const d = startOfLogicalDay(date); d.setHours(hour); return isoLocal(d); };

export async function startWorkout(d: TrainingData, routineId: string, date = logicalDate()): Promise<WorkoutLog> {
  const open = (await getAll('workouts')).find((w) => !w.endedAt);
  if (open) return open;
  const past = date !== logicalDate();
  const ctx = weekContext(d, date);
  const w: WorkoutLog = {
    id: uid(), date, routineId, phaseId: ctx?.phase.id ?? '', weekIndex: ctx?.week ?? 0, updatedAt: '',
    startedAt: past ? pastTime(date, 18) : isoLocal(), reopenedEnd: past ? pastTime(date, 19) : undefined,
    exercises: buildSession(d, date, routineId).exercises,
  };
  await save('workouts', w);
  return w;
}

const mapEx = (w: WorkoutLog, i: number, fn: (e: SessionExercise) => SessionExercise): WorkoutLog => ({ ...w, exercises: w.exercises.map((e, k) => (k === i ? fn(e) : e)) });
export const patchExercise = (id: string, i: number, fn: (e: SessionExercise) => SessionExercise) => patchRow('workouts', id, (w) => mapEx(w, i, fn));
export const patchSet = (id: string, i: number, s: number, patch: Partial<SetLog>) =>
  patchExercise(id, i, (e) => ({ ...e, sets: e.sets.map((x, k) => (k === s ? { ...x, ...patch } : x)) }));

/** 한 번 누르면 세트를 저장하고 바로 휴식 타이머를 시작한다. */
export async function completeSet(id: string, i: number, s: number, label: string, patch: Partial<SetLog> = {}) {
  primeSound();
  const w = await patchSet(id, i, s, { ...patch, done: true, completedAt: isoLocal() });
  if (!w) return;
  const seconds = restAfter(w.exercises, i, s);
  await patchSettings({ rest: seconds ? { startedAt: isoLocal(), seconds, label } : undefined });
}
export const undoSet = (id: string, i: number, s: number) => patchSet(id, i, s, { done: false, completedAt: undefined, rir: undefined });

export async function swapExercise(d: TrainingData, w: WorkoutLog, i: number, ex: Exercise) {
  await patchExercise(w.id, i, (e) => {
    const reps = e.plan?.startReps ?? (e.plan?.role === 'main' ? 8 : ex.startReps ?? 12);
    const t = accessoryTarget(ex, reps, d.workouts, w.date);
    const n = Math.max(1, workingSets(e).length);
    return {
      exerciseId: ex.id, groupId: e.groupId, plan: { role: 'accessory', counts: e.plan?.weekType === 'normal', startReps: reps, restSec: 90, weekType: e.plan?.weekType, replaced: e.exerciseId },
      sets: Array.from({ length: n }, () => ({ weightKg: t.kg, reps: t.reps, plannedWeightKg: t.kg, plannedReps: t.reps, done: false })),
    };
  });
}
export async function addExercise(d: TrainingData, w: WorkoutLog, ex: Exercise) {
  const reps = ex.startReps ?? 12;
  const t = accessoryTarget(ex, reps, d.workouts, w.date);
  await patchRow('workouts', w.id, (cur) => ({
    ...cur, exercises: [...cur.exercises, {
      exerciseId: ex.id, plan: { role: 'accessory', counts: true, startReps: reps, restSec: 90, weekType: 'normal' },
      sets: Array.from({ length: 3 }, () => ({ weightKg: t.kg, reps: t.reps, plannedWeightKg: t.kg, plannedReps: t.reps, done: false })),
    }],
  }));
}

/** 측정 주에 성공한 최고 기록을 측정값으로 남긴다. 다음 날부터 새 기준값이 된다. */
function maxTestFrom(w: WorkoutLog): MaxTest | null {
  const t: MaxTest = { id: `test-${w.date}`, date: w.date };
  for (const e of w.exercises) {
    if (e.plan?.weekType !== 'test') continue;
    const ok = workingSets(e).filter((s) => s.done && s.reps > 0 && s.depthOk !== false);
    if (!ok.length) continue;
    const top = Math.max(...ok.map((s) => s.weightKg));
    if (e.exerciseId === 'squat' && e.plan.role === 'main' && workingSets(e)[0].plannedReps === 1) t.squatKg = top;
    if (e.exerciseId === 'bench' && e.plan.role === 'main' && workingSets(e)[0].plannedReps === 1) t.benchKg = top;
    if (e.exerciseId === 'pullup' && e.plan.role === 'main') t.pullupReps = Math.max(...ok.map((s) => s.reps));
    if (e.exerciseId === 'incline_bench') {
      const eight = ok.filter((s) => s.reps >= 8).map((s) => s.weightKg);
      if (eight.length) t.incline8Kg = Math.max(...eight);
    }
  }
  return Object.keys(t).length > 2 ? t : null;
}
export async function finishWorkout(id: string) {
  const w = await patchRow('workouts', id, (x) => ({ ...x, endedAt: x.reopenedEnd ?? isoLocal(), reopenedEnd: undefined }));
  await patchSettings({ rest: undefined });
  const t = w && maxTestFrom(w);
  if (t) {
    const cur = (await getAll('maxTests')).find((x) => x.id === t.id);
    await save('maxTests', { ...cur, ...t });
  }
  return w;
}

/** 지난 기록을 고치려고 다시 연다. 끝내면 원래 종료 시각으로 돌아간다. */
export async function reopenWorkout(id: string): Promise<boolean> {
  if ((await getAll('workouts')).some((w) => !w.endedAt)) return false;
  await patchRow('workouts', id, (w) => ({ ...w, reopenedEnd: w.endedAt, endedAt: undefined }));
  return true;
}
export async function saveRun(date: string, cardio: NonNullable<WorkoutLog['cardio']>, run5kSec?: number) {
  const past = date !== logicalDate();
  const end = past ? pastTime(date, 19) : isoLocal();
  const startedAt = isoLocal(new Date(Date.parse(end) - cardio.minutes * 60_000));
  await save('workouts', { id: uid(), date, routineId: 'RUN', phaseId: '', weekIndex: 0, startedAt, endedAt: end, exercises: [], cardio, updatedAt: '' });
  if (run5kSec) await save('maxTests', { id: `run-${date}`, date, run5kSec });
}

/** 같은 종목의 통증 표시가 이어진 기간(일). 1주를 넘으면 진료를 권한다. */
export function painSpan(ws: WorkoutLog[], exerciseId: string, today: string): number {
  let since: string | undefined;
  for (const w of ws) for (const e of w.exercises) if (e.exerciseId === exerciseId && e.sets.some((s) => s.done)) since = e.pain ? (since ?? w.date) : undefined;
  return since ? Math.round((Date.parse(today) - Date.parse(since)) / 864e5) : 0;
}
export const weekRange = (date: string) => ({ from: mondayOf(date), to: addDays(mondayOf(date), 6) });
