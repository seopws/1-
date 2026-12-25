import type { ISODate } from './date';
import { ALL_EQUIPMENT } from './exercises';
import { startingNutrition } from './nutrition';
import type { ProgramState } from './program';
import { START_MAX } from './program';
import { START, DEFAULT_GOALS } from './targets';
import type { Phase, Plan, Product, Profile, Settings } from './types';

/** 머신컬은 기본 기구 목록에 없어 첫 실행에서 직접 켠다. */
export const DEFAULT_PROFILE: Profile = {
  id: 'me', heightCm: 167, birthYear: 2001, sex: 'male', trainingYears: 3, startWeightKg: START.weightKg, allergies: [], medications: [],
  equipment: ALL_EQUIPMENT.filter((e) => e !== 'curlMachine'),
};

export const defaultSettings = (today: ISODate, start: ISODate): Settings => ({
  id: 'app', createdAt: today, goals: DEFAULT_GOALS, skin: { stage: 1, stageStart: start }, alarms: { am: '07:30', workout: '18:00', pm: '22:30' },
  semesterDays: [0, 2, 4, 5], dismissed: [],
});

/** 3단계에서 다시 시도할 수 있게 목록에만 두고, 그 전에는 화면에 보이지 않는다. */
export const PAUSED_PRODUCTS: Pick<Product, 'id' | 'name'>[] = [
  { id: 'vitamin-c', name: '비타민C 앰플' },
  { id: 'niacinamide', name: '나이아신아마이드 10% 앰플' },
];

export function createPlan(phase: Phase, profile: Profile, weightKg: number, extra: Partial<Plan> = {}): Plan {
  const nutrition = startingNutrition(profile, phase, weightKg, extra.skipCut ? 0 : undefined);
  return {
    id: phase.id, mode: phase.kind === 'vacation' ? 'vacation' : 'semester', startDate: phase.startDate,
    weeklyLifts: ({ vacation: 6, semester: 4, transition: 3, rest: 2 } as const)[phase.kind],
    weeklyRuns: { vacation: 2, semester: 1, transition: 0, rest: 0 }[phase.kind],
    ...nutrition, baseMax: { ...START_MAX }, offsetKg: { squat: 0, bench: 0 }, ...extra,
  };
}

export const emptyState = (today: ISODate, phases: Phase[], profile = DEFAULT_PROFILE): ProgramState => ({
  profile, settings: defaultSettings(phases[0]!.startDate, phases[0]!.startDate), phases,
  plans: [createPlan(phases[0]!, profile, profile.startWeightKg, { approvedAt: phases[0]!.startDate })],
  cycles: [], workouts: [], maxTests: [], dailyLogs: [], prefs: [], reviews: [], today,
});
