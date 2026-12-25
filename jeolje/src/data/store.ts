/**
 * 화면이 쓰는 유일한 저장 창구. 나중에 Supabase 동기화를 붙일 때 이 파일의 함수만 바꾸면 된다.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { mondayOf, type ISODate } from '../domain/date';
import { createPlan, defaultSettings, PAUSED_PRODUCTS } from '../domain/defaults';
import { avgWeight, PRESETS } from '../domain/nutrition';
import { createPhases } from '../domain/phases';
import type { Lift, ProgramState } from '../domain/program';
import { emptyDay } from '../domain/tasks';
import type {
  BodyPhoto, Cycle, DailyLog, ExercisePref, MaxTest, MealLog, MealPreset, Phase, Plan, Product, Profile, Review, Settings, SkinLog, SkinPhoto, WorkoutLog,
} from '../domain/types';
import { db, RECORD_TABLES } from './db';

export interface AppData extends Omit<ProgramState, 'today'> {
  meals: MealLog[];
  presets: MealPreset[];
  skinLogs: SkinLog[];
  products: Product[];
}

export const newId = () => crypto.randomUUID();

async function readAll(): Promise<AppData | null> {
  const [profile, settings] = await Promise.all([db.profile.get('me'), db.settings.get('app')]);
  if (!profile || !settings) return null;
  const [phases, plans, cycles, workouts, maxTests, dailyLogs, prefs, reviews, meals, presets, skinLogs, products] = await Promise.all([
    db.phases.orderBy('startDate').toArray(), db.plans.toArray(), db.cycles.toArray(), db.workouts.orderBy('date').toArray(), db.maxTests.orderBy('date').toArray(),
    db.dailyLogs.toArray(), db.prefs.toArray(), db.reviews.toArray(), db.meals.toArray(), db.mealPresets.toArray(), db.skinLogs.orderBy('date').toArray(), db.products.toArray(),
  ]);
  return { profile, settings, phases, plans, cycles, workouts, maxTests, dailyLogs, prefs, reviews, meals, presets, skinLogs, products };
}

/** undefined: 읽는 중, null: 첫 실행 전 */
export const useAppData = () => useLiveQuery(readAll, []);

export interface Onboarding {
  profile: Profile;
  startDate: ISODate;
  waistCm?: number;
  startMax: { squat: number; bench: number; pullupReps: number };
  today: ISODate;
}

export async function initialize({ profile, startDate, waistCm, startMax, today }: Onboarding): Promise<void> {
  const phases = createPhases(startDate);
  const first = phases[0]!;
  await db.transaction('rw', RECORD_TABLES.map((t) => db.table(t)), async () => {
    await db.profile.put(profile);
    await db.settings.put(defaultSettings(today, first.startDate));
    await db.phases.bulkPut(phases);
    await db.plans.put(createPlan(first, profile, profile.startWeightKg, { baseMax: startMax, approvedAt: today }));
    await db.mealPresets.bulkPut(PRESETS);
    await db.dailyLogs.put({ ...emptyDay(today), weightKg: profile.startWeightKg, waistCm });
  });
}

export async function patchDay(date: ISODate, patch: Partial<DailyLog> | ((d: DailyLog) => Partial<DailyLog>)): Promise<void> {
  await db.transaction('rw', db.dailyLogs, async () => {
    const cur = (await db.dailyLogs.get(date)) ?? emptyDay(date);
    await db.dailyLogs.put({ ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) });
  });
}

export const setTasks = (date: ISODate, ids: readonly string[], done: boolean) =>
  patchDay(date, (d) => ({ doneTaskIds: done ? [...new Set([...d.doneTaskIds, ...ids])] : d.doneTaskIds.filter((x) => !ids.includes(x)) }));

export const saveWorkout = (w: WorkoutLog) => db.workouts.put(w);
export const deleteWorkout = (id: string) => db.workouts.delete(id);
export const savePref = async (p: ExercisePref) => {
  const cur = await db.prefs.get(p.exerciseId);
  await db.prefs.put({ ...cur, ...p });
};
export const saveMaxTest = (t: MaxTest) => db.maxTests.put(t);

/** 같은 날 측정은 한 줄에 모은다. */
export async function mergeMaxTest(date: ISODate, patch: Omit<MaxTest, 'id' | 'date'>): Promise<void> {
  await db.transaction('rw', db.maxTests, async () => {
    const cur = await db.maxTests.where('date').equals(date).first();
    await db.maxTests.put({ ...cur, ...patch, id: cur?.id ?? newId(), date });
  });
}
export const deleteMaxTest = (id: string) => db.maxTests.delete(id);

export const addMeals = (list: MealLog[]) => db.meals.bulkPut(list);
export const deleteMeal = (id: string) => db.meals.delete(id);
export const savePreset = (p: MealPreset) => db.mealPresets.put(p);
export const deletePreset = (id: string) => db.mealPresets.delete(id);

export const saveSkinLog = (l: SkinLog) => db.skinLogs.put(l);
export const saveProduct = (p: Product) => db.products.put(p);
export const deleteProduct = (id: string) => db.products.delete(id);

/** 3단계에 들어가면 쉬던 앰플을 2주 간격으로 하나씩 다시 시도한다. */
export async function retryProduct(id: string, date: ISODate): Promise<void> {
  const p = PAUSED_PRODUCTS.find((x) => x.id === id);
  if (p) await db.products.put({ ...p, startDate: date, prescribed: false, retry: true, slot: 'pm' });
}

export async function patchSettings(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const cur = await db.settings.get('app');
    if (cur) await db.settings.put({ ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) });
  });
}
export const dismiss = (key: string) => patchSettings((s) => ({ dismissed: [...new Set([...s.dismissed, key])] }));

export const savePhases = (phases: Phase[]) =>
  db.transaction('rw', db.phases, db.plans, async () => {
    await db.phases.bulkPut(phases);
    for (const plan of await db.plans.toArray()) {
      const p = phases.find((x) => x.id === plan.id);
      if (p && p.startDate !== plan.startDate) await db.plans.put({ ...plan, startDate: p.startDate });
    }
  });
export const savePlan = (p: Plan) => db.plans.put(p);
export const saveCycle = (c: Cycle) => db.cycles.put(c);

/** 체격 정보를 고치면 첫 구간 열량을 다시 계산한다. 이미 승인한 조정분은 남긴다. */
export async function saveProfile(profile: Profile, phase: Phase | undefined): Promise<void> {
  await db.transaction('rw', db.profile, db.plans, db.dailyLogs, async () => {
    const before = await db.profile.get('me');
    await db.profile.put(profile);
    const plan = phase && (await db.plans.get(phase.id));
    if (!phase || !plan || !before) return;
    const logs = await db.dailyLogs.toArray();
    const weight = (p: Profile) => (p.startWeightKg !== before.startWeightKg ? p.startWeightKg : avgWeight(logs, phase.startDate) ?? p.startWeightKg);
    const old = createPlan(phase, before, weight(before), { skipCut: plan.skipCut });
    const next = createPlan(phase, profile, weight(profile), { skipCut: plan.skipCut });
    if (old.kcal === next.kcal && old.proteinG === next.proteinG && old.fatG === next.fatG) return;
    await db.plans.put({ ...plan, kcal: next.kcal + (plan.kcal - old.kcal), proteinG: next.proteinG, fatG: next.fatG, carbG: next.carbG });
  });
}

export interface Approval { weekStart: ISODate; today: ISODate; phaseId: string; kcalBefore: number; kcalAfter: number; toMaintenance: boolean; nextStart: ISODate; holdLifts: Lift[] }

export async function approveReview(a: Approval): Promise<void> {
  await db.transaction('rw', db.reviews, db.plans, async () => {
    const plan = await db.plans.get(a.phaseId);
    if (plan && a.toMaintenance) await db.plans.put({ ...plan, maintenanceFrom: a.nextStart });
    else if (plan) await db.plans.put({ ...plan, kcal: plan.kcal + a.kcalAfter - a.kcalBefore });
    const review: Review = { weekStart: mondayOf(a.weekStart), approvedAt: a.today, kcalBefore: a.kcalBefore, kcalAfter: a.kcalAfter, holdLifts: a.holdLifts };
    await db.reviews.put(review);
  });
}

// ───────────────────────── 사진 (기기 안에만 저장)

export type PhotoKind = 'skin' | 'body';
const photoTable = (k: PhotoKind) => (k === 'skin' ? db.skinPhotos : db.bodyPhotos);

/** 같은 날 같은 각도는 새 사진으로 바꾼다. */
export async function addPhoto(kind: PhotoKind, p: Omit<SkinPhoto, 'id'> | Omit<BodyPhoto, 'id'>): Promise<void> {
  const t = photoTable(kind);
  await db.transaction('rw', t, async () => {
    const old = (await t.where('date').equals(p.date).toArray()).find((x) => x.angle === p.angle);
    await t.put({ ...p, id: old?.id ?? newId() } as never);
  });
}
export const deletePhoto = (kind: PhotoKind, id: string) => photoTable(kind).delete(id);
export const usePhotos = (kind: PhotoKind) =>
  useLiveQuery(async () => (await photoTable(kind).orderBy('date').toArray()) as (SkinPhoto | BodyPhoto)[], [kind]);

export async function photoCount(): Promise<number> {
  return (await db.skinPhotos.count()) + (await db.bodyPhotos.count());
}

/** 앱 데이터를 모두 지운다. 설정 화면에서 두 번 확인한 뒤에만 부른다. */
export async function wipe(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
