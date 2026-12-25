import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../domain/defaults';
import { exportJson, exportPhotosZip, importJson, importPhotosZip, parseBackup } from './backup';
import { db, RECORD_TABLES } from './db';
import * as store from './store';

const seed = () => store.initialize({ profile: DEFAULT_PROFILE, startDate: '2026-12-28', waistCm: 80, startMax: { squat: 75, bench: 75, pullupReps: 8 }, today: '2026-12-28' });

beforeEach(async () => {
  await store.wipe();
  await seed();
  await store.patchDay('2026-12-29', { weightKg: 64.8, sleepHours: 7 });
  await store.addMeals([{ id: 'm1', date: '2026-12-28', slot: 'lunch', name: '집밥', kcal: 650, proteinG: 35 }]);
  await store.saveWorkout({ id: 'w1', date: '2026-12-28', templateId: 'v-legs-heavy', exercises: [{ exerciseId: 'squat', sets: [{ weightKg: 60, reps: 5, done: true }] }], finishedAt: 1 });
  await store.saveSkinLog({ id: 's1', date: '2026-12-28', stage: 1, lesionCount: 7, oil: 1, sting: 0, itch: 0, shaved: true, dairy: false, whey: true, redFlags: [] });
  await store.mergeMaxTest('2027-02-15', { squatKg: 90 });
  await store.mergeMaxTest('2027-02-15', { benchKg: 82.5 });
});

describe('백업', () => {
  it('내보내고 지운 뒤 다시 불러오면 모든 기록이 돌아온다', async () => {
    const before = await exportJson();
    const text = JSON.stringify(before);
    await store.wipe();
    for (const t of RECORD_TABLES) expect(await db.table(t).count()).toBe(0);
    await importJson(parseBackup(text), 'replace');
    expect((await exportJson()).tables).toEqual(before.tables);
  });
  it('합치면 양쪽 기록이 모두 남는다', async () => {
    const file = parseBackup(JSON.stringify(await exportJson()));
    await store.addMeals([{ id: 'm2', date: '2026-12-29', slot: 'lunch', name: '국밥', kcal: 750, proteinG: 35 }]);
    await importJson(file, 'merge');
    expect(await db.meals.count()).toBe(2);
    await importJson(file, 'replace');
    expect(await db.meals.count()).toBe(1);
  });
  it('잘못된 파일은 기존 기록을 건드리지 않는다', async () => {
    expect(() => parseBackup('x')).toThrow('JSON');
    expect(() => parseBackup('{"app":"other"}')).toThrow('절제');
    const good = await exportJson();
    expect(() => parseBackup(JSON.stringify({ ...good, schema: 99 }))).toThrow('새로운 버전');
    expect(() => parseBackup(JSON.stringify({ ...good, tables: { ...good.tables, meals: [{ name: 'id 없음' }] } }))).toThrow('손상');
    expect(await db.meals.count()).toBe(1);
  });
  it('사진은 ZIP으로 내보내고 다시 불러온다', async () => {
    expect(await exportPhotosZip()).toBeNull();
    await store.addPhoto('skin', { date: '2026-12-30', angle: 'front', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) });
    const zip = (await exportPhotosZip())!;
    await store.wipe();
    expect(await importPhotosZip(zip)).toBe(1);
    const p = (await db.skinPhotos.toArray())[0]!;
    expect([p.date, p.angle, [...new Uint8Array(await p.blob.arrayBuffer())]]).toEqual(['2026-12-30', 'front', [1, 2, 3]]);
  });
});

describe('저장', () => {
  it('같은 날 측정은 한 줄로 합친다', async () => {
    expect(await db.maxTests.toArray()).toMatchObject([{ date: '2027-02-15', squatKg: 90, benchKg: 82.5 }]);
  });
  it('몸무게를 고치면 열량을 다시 계산하고 승인한 조정분은 남긴다', async () => {
    const phase = (await db.phases.get('p1-winter'))!;
    const plan = (await db.plans.get('p1-winter'))!;
    await store.savePlan({ ...plan, kcal: 2100 });
    await store.saveProfile({ ...DEFAULT_PROFILE, startWeightKg: 75 }, phase);
    expect((await db.plans.get('p1-winter'))!.kcal).toBe(2400 - 100);
  });
  it('주간 점검을 승인하면 열량이 바뀐다', async () => {
    await store.approveReview({ weekStart: '2027-01-11', today: '2027-01-17', phaseId: 'p1-winter', kcalBefore: 2200, kcalAfter: 2100, toMaintenance: false, nextStart: '2027-01-18', holdLifts: [] });
    expect((await db.plans.get('p1-winter'))!.kcal).toBe(2100);
    expect((await db.reviews.toArray())[0]).toMatchObject({ kcalBefore: 2200, kcalAfter: 2100 });
  });
});
