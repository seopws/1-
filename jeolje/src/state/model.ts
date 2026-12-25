// 3D 모델 설정. 기본 모델은 파일 없이 방향·방식·앵커만 저장한다.
import { getAll, getOne, patchSettings, remove, save, uid, useRows } from '@/db/storage';
import type { BodyModel } from '@/types';
import { DEFAULT_ANCHORS } from '@/three/anchors';
import { useApp } from './app';

export const DEFAULT_ID = 'default';
export const blankModel = (): BodyModel => ({ id: DEFAULT_ID, name: '기본 해부도 모델', blob: new Blob([]), yawDeg: 0, mode: 'auto', anchors: DEFAULT_ANCHORS, active: true, updatedAt: '' });

/** undefined: 읽는 중 */
export function useModels(): { list: BodyModel[]; missing: BodyModel[]; active: BodyModel } | undefined {
  const { settings } = useApp();
  const rows = useRows('models');
  if (!rows) return undefined;
  const base = rows.find((r) => r.id === DEFAULT_ID) ?? blankModel();
  const mine = rows.filter((r) => r.id !== DEFAULT_ID);
  const list = [base, ...mine.filter((r) => r.blob.size > 0)];
  return { list, missing: mine.filter((r) => !r.blob.size), active: list.find((m) => m.id === settings.activeModelId) ?? base };
}
export async function patchModel(id: string, patch: Partial<BodyModel>) {
  const cur = (await getOne('models', id)) ?? (id === DEFAULT_ID ? blankModel() : undefined);
  if (cur) await save('models', { ...cur, ...patch });
}
/** 올린 파일을 확인하고 저장한 뒤 바로 쓴다. */
export async function importModel(file: File): Promise<BodyModel> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...head) !== 'glTF') throw new Error('GLB 파일이 아님. 확장자가 .glb인 파일을 골라야 함');
  const name = file.name.replace(/\.glb$/i, '');
  const blob = new Blob([await file.arrayBuffer()], { type: 'model/gltf-binary' });
  // 백업에서 설정만 돌아온 모델과 이름이 같으면 방향과 부위 위치를 이어 쓴다.
  const waiting = (await getAll('models')).find((r) => r.id !== DEFAULT_ID && !r.blob.size && r.name === name);
  const m: BodyModel = waiting ? { ...waiting, blob } : { id: uid(), name, blob, yawDeg: 0, mode: 'auto', anchors: DEFAULT_ANCHORS, active: true, updatedAt: '' };
  await save('models', m);
  await patchSettings({ activeModelId: m.id });
  return m;
}
export const pickModel = (id: string) => patchSettings({ activeModelId: id });
/** 쓰고 있던 모델을 지우면 기본 모델로 돌아간다. */
export async function deleteModel(m: BodyModel): Promise<() => Promise<void>> {
  const undo = await remove('models', m.id);
  return async () => { await undo(); };
}
