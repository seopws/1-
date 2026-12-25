import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportJson, exportPhotos, importJsonFile, importPhotos, parseBackup } from '@/db/backup';
import { getAll, getOne, getProfile, getSettings, patchSettings, remove, save, saveMany, savePhases, saveProfile, seedCatalog, wipeAll } from '@/db/storage';
import { seedPhases } from '@/domain/roadmap';
import type { BodyModel, BodyPhoto, SkinPhoto, WorkoutLog } from '@/types';
import { PROFILE } from './helpers';

const jpg = (...b: number[]) => new Blob([new Uint8Array([0xff, 0xd8, ...b, 0xff, 0xd9])], { type: 'image/jpeg' });
const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
const strip = (x: unknown) => JSON.parse(JSON.stringify(x));
const workout = (id: string, note: string) => ({ id, date: '2026-12-28', routineId: 'push1', startedAt: '2026-12-28T18:00:00+09:00', exercises: [], note } as unknown as WorkoutLog);

async function fill() {
  await saveProfile(PROFILE);
  await savePhases(seedPhases(PROFILE, { squat: 75, bench: 75 }, 8));
  await seedCatalog();
  await patchSettings({ restTimerSound: true, activeModelId: 'm1' });
  await save('daily', { date: '2026-12-28', doneTaskIds: ['a'], weightKg: 65, updatedAt: '' });
  await save('workouts', workout('w1', '첫날'));
  await save('models', { id: 'm1', name: 'my', blob: new Blob([new Uint8Array(9)]), yawDeg: 90, mode: 'anchor', anchors: [{ muscleId: 'chest', x: 0.1, y: 0.7, z: 0.2, radius: 0.1 }], active: true, updatedAt: '' } as unknown as BodyModel);
  await saveMany('bodyPhotos', [{ id: 'b1', date: '2026-12-28', angle: 'front', blob: jpg(1, 2, 3) } as BodyPhoto]);
  await saveMany('skinPhotos', [{ id: 's1', date: '2026-12-28', angle: 'left', blob: jpg(9, 8) } as SkinPhoto]);
}
beforeEach(async () => { await wipeAll(); });

describe('백업', () => {
  it('내보내기 → 초기화 → 가져오기로 기록과 사진이 그대로 돌아온다', async () => {
    await fill();
    const before = strip({ p: await getProfile(), d: await getAll('daily'), w: await getAll('workouts'), ph: await getAll('phases'), c: await getAll('cycles'), e: await getAll('exercises'), f: await getAll('foods') });
    const json = await exportJson(); const zip = await exportPhotos();
    expect(zip.count).toBe(2);
    await wipeAll();
    expect(await getAll('workouts')).toHaveLength(0); expect(await getProfile()).toBeUndefined();
    await importJsonFile(json, 'replace');
    expect(await importPhotos(zip.blob)).toBe(2);
    expect(strip({ p: await getProfile(), d: await getAll('daily'), w: await getAll('workouts'), ph: await getAll('phases'), c: await getAll('cycles'), e: await getAll('exercises'), f: await getAll('foods') })).toEqual(before);
    expect((await getSettings()).restTimerSound).toBe(true);
    expect(await bytes((await getOne('bodyPhotos', 'b1'))!.blob)).toEqual(await bytes(jpg(1, 2, 3)));
    expect(await bytes((await getOne('skinPhotos', 's1'))!.blob)).toEqual(await bytes(jpg(9, 8)));
  });
  it('3D 모델은 파일을 빼고 방향·방식·부위 위치만 담는다', async () => {
    await fill();
    const data = parseBackup(await (await exportJson()).text());
    expect(data.models).toHaveLength(1);
    expect(data.models![0]).toMatchObject({ id: 'm1', yawDeg: 90, mode: 'anchor', anchors: [{ muscleId: 'chest', x: 0.1 }] });
    expect(data.models![0]).not.toHaveProperty('blob');
    // 파일이 남아 있는 기기에서는 파일을 지우지 않는다
    await importJsonFile(await exportJson(), 'replace');
    expect((await getOne('models', 'm1'))!.blob.size).toBe(9);
    const json = await exportJson(); await wipeAll(); await importJsonFile(json, 'replace');
    expect((await getOne('models', 'm1'))).toMatchObject({ yawDeg: 90, mode: 'anchor' });
  });
  it('합치기는 최근에 고친 쪽을, 바꾸기는 백업을 남긴다', async () => {
    await fill();
    const json = await exportJson();
    await new Promise((r) => setTimeout(r, 1100));
    await save('workouts', workout('w1', '고침')); await save('workouts', workout('w2', '새 기록'));
    await importJsonFile(json, 'merge');
    const m = new Map((await getAll('workouts')).map((w) => [w.id, (w as unknown as { note: string }).note]));
    expect(m.get('w1')).toBe('고침'); expect(m.get('w2')).toBe('새 기록');
    await importJsonFile(json, 'replace');
    const r = await getAll('workouts');
    expect(r).toHaveLength(1); expect((r[0] as unknown as { note: string }).note).toBe('첫날');
  });
  it('손상된 파일은 기록을 건드리지 않고 거절한다', async () => {
    await fill();
    for (const t of ['{', '{"a":1}', '{"format":"jeolje-backup","version":1,"tables":{"workouts":3}}', '{"format":"jeolje-backup","version":99,"tables":{}}'])
      await expect(importJsonFile(new Blob([t]), 'replace')).rejects.toThrow();
    await expect(importPhotos(new Blob(['nope']))).rejects.toThrow();
    expect(await getAll('workouts')).toHaveLength(1);
  });
  it('삭제는 되돌릴 수 있다', async () => {
    await fill();
    const undo = await remove('workouts', 'w1');
    expect(await getAll('workouts')).toHaveLength(0);
    await undo(); expect(await getAll('workouts')).toHaveLength(1);
  });
});
