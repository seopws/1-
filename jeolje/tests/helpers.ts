import { ALL_EQUIPMENT, EXERCISES } from '@/data/exercises';
import { DEFAULT_SETTINGS_FOR_TEST } from './settings';
import { buildCycles, seedPhases } from '@/domain/roadmap';
import { buildSession, type TrainingData } from '@/domain/schedule';
import type { DailyLog, Profile, SetLog, WorkoutLog } from '@/types';

export const PROFILE: Profile = {
  heightCm: 167, weightKg: 65, birthYear: 2001, sex: 'male', allergies: [], medications: [], equipment: ALL_EQUIPMENT, barWeightKg: 20, smithBarKg: 15,
  detectKg: { fat: 2.1, lean: 2.3 }, maintenanceOffsetKcal: 0, vacationGoal: { benchKg: 100, squatKg: 120, pullupReps: 20, weightKg: 63 }, startedOn: '2026-12-28', updatedAt: '',
};
export function data(over: Partial<TrainingData> = {}): TrainingData {
  const phases = over.phases ?? seedPhases(PROFILE, { squat: 75, bench: 75 }, 8);
  return {
    profile: PROFILE, settings: DEFAULT_SETTINGS_FOR_TEST, phases, cycles: phases.flatMap(buildCycles), workouts: [], maxTests: [], reviews: [], pauses: [],
    dailyBy: new Map<string, DailyLog>(), exerciseBy: new Map(EXERCISES.map((e) => [e.id, e])), ...over,
  };
}
let n = 0;
/** 계획된 세션을 만들어 전부 수행한 기록으로 바꾼다. */
export function perform(d: TrainingData, date: string, routineId: string, edit?: (s: SetLog, exerciseId: string, i: number) => Partial<SetLog>, hour = 19): WorkoutLog {
  const s = buildSession(d, date, routineId);
  return {
    id: `w${n++}`, date, routineId, phaseId: '', weekIndex: 0, startedAt: `${date}T${hour}:00:00+09:00`, endedAt: `${date}T${hour + 1}:00:00+09:00`, updatedAt: '',
    cardio: s.cardio ? { type: s.cardio.type, minutes: s.cardio.min } : undefined,
    exercises: s.exercises.map((e) => {
      const work = e.sets.filter((x) => !x.warmup).length;
      let k = 0;
      return { ...e, sets: e.sets.map((x) => {
        const i = x.warmup ? -1 : k++;
        const last = i === work - 1;
        return { ...x, done: true, completedAt: `${date}T${hour}:30:00+09:00`, ...(last && e.plan?.rir != null ? { rir: e.plan.rir } : {}), ...(x.warmup ? {} : edit?.(x, e.exerciseId, i)) };
      }) };
    }),
  };
}
export const main = (d: TrainingData, date: string, routine: string, ex: string) =>
  buildSession(d, date, routine).exercises.find((e) => e.exerciseId === ex)!.sets.filter((s) => !s.warmup).map((s) => `${s.weightKg}x${s.reps}`);
