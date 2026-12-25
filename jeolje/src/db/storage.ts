// 저장소 접근은 모두 이 모듈을 거친다. 화면과 계산 코드는 Dexie를 직접 쓰지 않는다.
import Dexie, { type EntityTable, type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { EXERCISES } from '@/data/exercises';
import { FOOD_PRESETS } from '@/data/foods';
import { isoLocal } from '@/domain/date';
import { buildCycles } from '@/domain/roadmap';
import type {
  AppSettings, BodyModel, BodyPhoto, BodyScan, Cycle, DailyLog, Exercise, Food, FoodLog, MaxTest, PausePeriod, Phase, Product, Profile,
  SkinLog, SkinPhoto, TapeLog, WeeklyReview, WorkoutLog,
} from '@/types';

/** 합치기 복원에서 최신 기록을 고르기 위해 모든 행에 수정 시각을 남긴다. */
export type Stamped<T> = T & { updatedAt?: string };
interface Kv { key: 'profile' | 'settings'; value: unknown; updatedAt?: string }

export interface Rows {
  phases: Phase; cycles: Stamped<Cycle>; daily: DailyLog; pauses: Stamped<PausePeriod>; scans: BodyScan; tapes: TapeLog;
  exercises: Stamped<Exercise>; workouts: WorkoutLog; maxTests: Stamped<MaxTest>; foods: Stamped<Food>; foodLogs: FoodLog;
  skinLogs: SkinLog; products: Stamped<Product>; reviews: Stamped<WeeklyReview>;
  bodyPhotos: Stamped<BodyPhoto>; skinPhotos: Stamped<SkinPhoto>; models: BodyModel;
}
export type TableName = keyof Rows;
/** JSON 백업에 들어가는 표(사진과 3D 모델 파일은 따로 다룬다) */
export const JSON_TABLES = ['phases', 'cycles', 'daily', 'pauses', 'scans', 'tapes', 'exercises', 'workouts', 'maxTests', 'foods', 'foodLogs', 'skinLogs', 'products', 'reviews'] as const;
export const PHOTO_TABLES = ['bodyPhotos', 'skinPhotos'] as const;
const KEY: Record<TableName, string> = {
  phases: 'id', cycles: 'id', daily: 'date', pauses: 'id', scans: 'id', tapes: 'id', exercises: 'id', workouts: 'id', maxTests: 'id', foods: 'id',
  foodLogs: 'id', skinLogs: 'id', products: 'id', reviews: 'id', bodyPhotos: 'id', skinPhotos: 'id', models: 'id',
};
export const keyOf = <T extends TableName>(table: T, row: Rows[T]) => (row as unknown as Record<string, string>)[KEY[table]];

class JeoljeDb extends Dexie {
  kv!: EntityTable<Kv, 'key'>;
  constructor() {
    super('jeolje');
    // 스키마를 바꿀 때는 이 줄을 고치지 말고 this.version(2).stores(...).upgrade(...)를 아래에 추가한다.
    this.version(1).stores({
      kv: 'key', phases: 'id, startDate', cycles: 'id, phaseId', daily: 'date', pauses: 'id, startDate', scans: 'id, date', tapes: 'id, date',
      exercises: 'id', workouts: 'id, date', maxTests: 'id, date', foods: 'id, name', foodLogs: 'id, date', skinLogs: 'id, date',
      products: 'id', reviews: 'id, weekStartDate', bodyPhotos: 'id, date', skinPhotos: 'id, date', models: 'id',
    });
  }
}
const db = new JeoljeDb();
const tableOf = <T extends TableName>(name: T) => db.table(name) as Table<Rows[T], string>;

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export const DEFAULT_SETTINGS: AppSettings = {
  restTimerSound: false, prescribedSkinMode: false, notificationTimes: { skinAm: '08:00', workout: '18:00', skinPm: '23:00' },
};

// ── 읽기 ────────────────────────────────────────────
export const getAll = <T extends TableName>(t: T): Promise<Rows[T][]> => tableOf(t).toArray();
export const getOne = <T extends TableName>(t: T, key: string): Promise<Rows[T] | undefined> => tableOf(t).get(key);
export const getProfile = async () => (await db.kv.get('profile'))?.value as Profile | undefined;
export const getSettings = async () => ({ ...DEFAULT_SETTINGS, ...((await db.kv.get('settings'))?.value as AppSettings | undefined) });

export const useRows = <T extends TableName>(t: T): Rows[T][] | undefined => useLiveQuery(() => tableOf(t).toArray(), [t]);
/** 사진 본문을 읽지 않고 목록만 볼 때 쓴다. */
export const useKeys = (t: TableName): string[] | undefined => useLiveQuery(async () => (await tableOf(t).toCollection().primaryKeys()) as string[], [t]);
/** undefined: 읽는 중, null: 없음 */
export const useProfile = () => useLiveQuery(async () => (await getProfile()) ?? null, []);
export const useSettings = () => useLiveQuery(getSettings, []);

// ── 쓰기 ────────────────────────────────────────────
export async function save<T extends TableName>(t: T, row: Rows[T]): Promise<void> {
  await tableOf(t).put({ ...row, updatedAt: isoLocal() });
}
export async function saveMany<T extends TableName>(t: T, rows: Rows[T][]): Promise<void> {
  const updatedAt = isoLocal();
  await tableOf(t).bulkPut(rows.map((r) => ({ ...r, updatedAt })));
}
/** 저장된 최신 행을 읽어 고친다. 빠르게 연달아 눌러도 앞선 변경이 사라지지 않는다. */
export async function patchRow<T extends TableName>(t: T, key: string, fn: (row: Rows[T]) => Rows[T] | undefined): Promise<Rows[T] | undefined> {
  return db.transaction('rw', db.table(t), async () => {
    const cur = await tableOf(t).get(key);
    const next = cur && fn(cur);
    if (next) await tableOf(t).put({ ...next, updatedAt: isoLocal() });
    return next;
  });
}
/** 행이 없으면 blank에서 시작해 고친다. */
export async function upsertRow<T extends TableName>(t: T, key: string, blank: Rows[T], fn: (row: Rows[T]) => Rows[T]): Promise<void> {
  await db.transaction('rw', db.table(t), async () => {
    await tableOf(t).put({ ...fn((await tableOf(t).get(key)) ?? blank), updatedAt: isoLocal() });
  });
}
/** 주간 점검 결과를 한 번에 저장한다. 되돌리기 함수를 돌려준다. */
export async function applyReview(x: { reviews: WeeklyReview[]; phases: Phase[]; offset?: { from: string; kcal: number } }): Promise<() => Promise<void>> {
  const now = isoLocal();
  const old = { phases: await tableOf('phases').bulkGet(x.phases.map((p) => p.id)), profile: await getProfile() };
  await db.transaction('rw', db.table('reviews'), db.table('phases'), db.kv, async () => {
    await tableOf('reviews').bulkPut(x.reviews.map((r) => ({ ...r, updatedAt: now })));
    await tableOf('phases').bulkPut(x.phases.map((p) => ({ ...p, updatedAt: now })));
    if (x.offset && old.profile) {
      const value: Profile = { ...old.profile, maintenanceOffsetKcal: x.offset.kcal, offsetHistory: [...(old.profile.offsetHistory ?? []).filter((h) => h.from !== x.offset!.from), x.offset], updatedAt: now };
      await db.kv.put({ key: 'profile', value, updatedAt: now });
    }
  });
  return async () => {
    await db.transaction('rw', db.table('reviews'), db.table('phases'), db.kv, async () => {
      await tableOf('reviews').bulkDelete(x.reviews.map((r) => r.id));
      await tableOf('phases').bulkPut(old.phases.filter((p): p is Phase => !!p));
      if (x.offset && old.profile) await db.kv.put({ key: 'profile', value: old.profile, updatedAt: isoLocal() });
    });
  };
}
/** 삭제하고 되돌리기 함수를 돌려준다. */
export async function remove<T extends TableName>(t: T, key: string): Promise<() => Promise<void>> {
  const old = await tableOf(t).get(key);
  await tableOf(t).delete(key);
  return async () => { if (old) await tableOf(t).put(old); };
}
export async function saveProfile(p: Profile) {
  const updatedAt = isoLocal();
  await db.kv.put({ key: 'profile', value: { ...p, updatedAt }, updatedAt });
}
export async function patchSettings(patch: Partial<AppSettings>) {
  await db.transaction('rw', db.kv, async () => {
    await db.kv.put({ key: 'settings', value: { ...(await getSettings()), ...patch }, updatedAt: isoLocal() });
  });
}
export async function patchDaily(date: string, patch: Partial<DailyLog> | ((d: DailyLog) => Partial<DailyLog>)) {
  await db.transaction('rw', db.table('daily'), async () => {
    const cur: DailyLog = (await tableOf('daily').get(date)) ?? { date, doneTaskIds: [], updatedAt: '' };
    await tableOf('daily').put({ ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), updatedAt: isoLocal() });
  });
}
/** 같은 항목을 여러 번 눌러도 한 번만 남는다. */
export const setTask = (date: string, id: string, done: boolean) =>
  patchDaily(date, (d) => ({ doneTaskIds: done ? [...new Set([...d.doneTaskIds, id])] : d.doneTaskIds.filter((x) => x !== id) }));

/** 로드맵을 통째로 저장한다. 길이가 바뀐 학기는 주기를 다시 만들고, 바꾼 주기 종류는 가능한 한 유지한다. */
export async function savePhases(phases: Phase[]) {
  const updatedAt = isoLocal();
  await db.transaction('rw', db.table('phases'), db.table('cycles'), async () => {
    const old = await tableOf('cycles').toArray();
    const cycles = phases.flatMap(buildCycles).map((c) => ({ ...c, kind: old.find((o) => o.id === c.id)?.kind ?? c.kind, updatedAt }));
    await tableOf('phases').clear();
    await tableOf('phases').bulkPut(phases.map((p) => ({ ...p, updatedAt })));
    await tableOf('cycles').clear();
    await tableOf('cycles').bulkPut(cycles);
  });
}

export async function seedCatalog() {
  const updatedAt = isoLocal();
  const have = new Set((await tableOf('exercises').toArray()).map((e) => e.id));
  await tableOf('exercises').bulkPut(EXERCISES.filter((e) => !have.has(e.id)).map((e) => ({ ...e, updatedAt })));
  const foods = new Set((await tableOf('foods').toArray()).map((f) => f.id));
  await tableOf('foods').bulkPut(FOOD_PRESETS.filter((f) => !foods.has(f.id)).map((f) => ({ ...f, updatedAt })));
}

// ── 백업·초기화 ──────────────────────────────────────
/** 3D 모델은 파일을 빼고 방향·방식·부위 위치만 백업한다. */
export type ModelMeta = Omit<BodyModel, 'blob'>;
export interface Dump { profile?: Profile; settings?: AppSettings; models?: ModelMeta[]; tables: { [K in (typeof JSON_TABLES)[number]]?: Rows[K][] } }
export async function dumpJson(): Promise<Dump> {
  const tables: Record<string, unknown[]> = {};
  for (const t of JSON_TABLES) tables[t] = await getAll(t);
  const models = (await getAll('models')).map(({ blob: _, ...m }): ModelMeta => m);
  return { profile: await getProfile(), settings: await getSettings(), models, tables: tables as Dump['tables'] };
}
const newer = (a?: string, b?: string) => Date.parse(a ?? '') > Date.parse(b ?? '') || (!!a && !b);
/** merge: 행마다 updatedAt이 최신인 쪽을 남긴다. replace: 전체를 바꾼다. */
export async function loadJson(dump: Dump, mode: 'merge' | 'replace') {
  await db.transaction('rw', [db.kv, db.table('models'), ...JSON_TABLES.map((t) => db.table(t))], async () => {
    for (const t of JSON_TABLES) {
      const rows = (dump.tables[t] ?? []) as Rows[typeof t][];
      const table = tableOf(t) as Table<Rows[typeof t], string>;
      if (mode === 'replace') { await table.clear(); await table.bulkPut(rows); continue; }
      for (const row of rows) {
        const cur = await table.get(keyOf(t, row));
        if (!cur || newer(row.updatedAt, cur.updatedAt)) await table.put(row);
      }
    }
    // 모델 파일은 이 기기에 있는 것을 그대로 두고 설정만 옮긴다. 파일이 없으면 빈 행으로 남겨 같은 파일을 다시 올리면 이어 쓴다.
    for (const m of dump.models ?? []) {
      const cur = await tableOf('models').get(m.id);
      if (mode === 'replace' || !cur || newer(m.updatedAt, cur.updatedAt)) await tableOf('models').put({ ...m, blob: cur?.blob ?? new Blob([]) });
    }
    const curProfile = await db.kv.get('profile');
    if (dump.profile && (mode === 'replace' || !curProfile || newer(dump.profile.updatedAt, curProfile.updatedAt)))
      await db.kv.put({ key: 'profile', value: dump.profile, updatedAt: dump.profile.updatedAt });
    const curSettings = await db.kv.get('settings');
    if (dump.settings && (mode === 'replace' || !curSettings)) await db.kv.put({ key: 'settings', value: dump.settings, updatedAt: isoLocal() });
  });
  await seedCatalog();
}
export async function wipeAll() {
  await Promise.all(db.tables.map((t) => t.clear()));
}

// ── 저장소 보존 상태 ──────────────────────────────────
export const requestPersist = async () => (await navigator.storage?.persist?.()) ?? false;
export const isPersisted = async () => navigator.storage?.persisted?.();
export const storageEstimate = async () => navigator.storage?.estimate?.();

// 설치 안내를 넘긴 기록은 온보딩보다 먼저 필요해서 동기 저장소에 둔다.
const FLAG = 'jeolje:browser-ok';
export const browserAccepted = () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } };
export const acceptBrowser = () => { try { localStorage.setItem(FLAG, '1'); } catch { /* 비공개 모드 */ } };
