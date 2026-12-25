// 음식 기록: 식약처 데이터 읽기, 검색, 저장
import { uid, getOne, remove, save } from '@/db/storage';
import { isoLocal, startOfLogicalDay } from '@/domain/date';
import type { SlotId } from '@/domain/nutrition';
import type { Food, FoodLog } from '@/types';

type Row = [string, string, number | null, number, number | null, number | null, number | null];
let mfds: Promise<Food[] | null> | undefined;
const opt = (v: number | null) => v ?? undefined;
const toFood = (r: Row): Food => ({ id: `mfds-${r[0]}`, name: r[1], servingG: opt(r[2]), kcal: r[3], carbG: opt(r[4]), proteinG: opt(r[5]), fatG: opt(r[6]), source: 'mfds' });
const getJson = async (f: string) => {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${f}?v=${__FOODS_V__}`);
  // 파일이 없을 때 index.html을 돌려주는 호스팅도 있어서 형식까지 확인한다.
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return null;
  return r.json();
};
/** 변환해 둔 식약처 파일이 있으면 읽는다. 없으면 null이고 나머지 입력은 그대로 쓴다. */
export function loadMfds(): Promise<Food[] | null> {
  mfds ??= (async () => {
    try {
      const index = (await getJson('foods.json')) as { chunks: string[] } | null;
      if (!index) return null;
      const parts = (await Promise.all(index.chunks.map(getJson))) as (Row[] | null)[];
      return parts.flatMap((p) => p ?? []).map(toFood);
    } catch {
      mfds = undefined; // 오프라인이면 다음에 다시 시도한다.
      return null;
    }
  })();
  return mfds;
}

const key = (s: string) => s.replace(/\s+/g, '').toLowerCase();
export function searchFoods(q: string, lists: Food[][], limit = 40): Food[] {
  const k = key(q);
  if (!k) return [];
  const out: Food[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    const hits = list.filter((f) => key(f.name).includes(k)).slice(0, limit * 3)
      .sort((a, b) => Number(key(b.name).startsWith(k)) - Number(key(a.name).startsWith(k)) || a.name.length - b.name.length);
    for (const f of hits) if (!seen.has(f.id) && out.length < limit) { seen.add(f.id); out.push(f); }
  }
  return out;
}

export interface Target { date: string; kind: 'planned' | 'extra'; slot?: SlotId }
const r1 = (v: number | undefined, k: number) => (v == null ? undefined : Math.round(v * k * 10) / 10);
/** 1인분 값에 양을 곱해 기록 한 줄을 만든다. 모르는 영양소는 비워 둔다. */
export function makeLog(t: Target, f: Omit<Food, 'id' | 'source'> & { id?: string; source?: Food['source'] }, servings: number, now = new Date()): FoodLog {
  const start = startOfLogicalDay(t.date).getTime();
  const at = now.getTime() >= start && now.getTime() < start + 86_400_000 ? now : new Date(start + 14 * 3_600_000);
  return {
    id: uid(), date: t.date, eatenAt: isoLocal(at), kind: t.kind, slot: t.slot, foodId: f.id, name: f.name, servings,
    kcal: Math.round(f.kcal * servings), carbG: r1(f.carbG, servings), proteinG: r1(f.proteinG, servings), fatG: r1(f.fatG, servings),
    approx: f.source === 'preset', updatedAt: '',
  };
}
export async function addFood(t: Target, f: Food, servings: number) {
  const log = makeLog(t, f, servings);
  await save('foodLogs', log);
  // 고른 음식은 최근 목록에 남긴다. 즐겨찾기 표시는 유지한다.
  await save('foods', { ...f, ...(await getOne('foods', f.id)), lastUsedAt: isoLocal() });
  return log;
}
export const addLog = (log: FoodLog) => save('foodLogs', log);
export const removeLog = (id: string) => remove('foodLogs', id);
