import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { BodyPhoto, SkinPhoto } from '../domain/types';
import { db, RECORD_TABLES, SCHEMA, type RecordTable } from './db';

export interface BackupFile {
  app: 'jeolje';
  schema: number;
  exportedAt: string;
  tables: Record<RecordTable, Record<string, unknown>[]>;
}

export async function exportJson(now = new Date()): Promise<BackupFile> {
  return db.transaction('r', RECORD_TABLES.map((t) => db.table(t)), async () => {
    const rows = await Promise.all(RECORD_TABLES.map((t) => db.table(t).toArray()));
    return { app: 'jeolje', schema: SCHEMA, exportedAt: now.toISOString(), tables: Object.fromEntries(RECORD_TABLES.map((t, i) => [t, rows[i]])) as BackupFile['tables'] };
  });
}

/** 잘못된 파일은 기존 기록을 건드리기 전에 걸러 낸다. */
export function parseBackup(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('JSON 파일이 아닙니다. 절제에서 내보낸 파일을 골라 주세요.');
  }
  const f = raw as Partial<BackupFile> | null;
  if (!f || typeof f !== 'object' || f.app !== 'jeolje' || !f.tables) throw new Error('절제 백업 파일이 아닙니다.');
  if (typeof f.schema !== 'number' || f.schema > SCHEMA) throw new Error('더 새로운 버전에서 만든 파일입니다. 앱을 업데이트한 뒤 불러와 주세요.');
  for (const t of RECORD_TABLES) {
    const rows = f.tables[t] ?? [];
    const key = db.table(t).schema.primKey.keyPath as string;
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || typeof r[key] !== 'string')) throw new Error(`파일이 손상됐습니다 (${t}).`);
  }
  if (!f.tables.profile?.length || !f.tables.settings?.length || !f.tables.phases?.length) throw new Error('파일에 기본 정보가 없습니다.');
  return f as BackupFile;
}

/** replace: 파일 내용으로 바꾼다. merge: 양쪽을 합치고 같은 항목은 파일을 따른다. */
export async function importJson(file: BackupFile, mode: 'replace' | 'merge'): Promise<void> {
  await db.transaction('rw', RECORD_TABLES.map((t) => db.table(t)), async () => {
    for (const t of RECORD_TABLES) {
      if (mode === 'replace') await db.table(t).clear();
      await db.table(t).bulkPut(file.tables[t] ?? []);
    }
  });
}

type PhotoMeta = { kind: 'skin' | 'body'; id: string; date: string; angle: string; file: string };

export async function exportPhotosZip(): Promise<Uint8Array | null> {
  const [skin, body] = await Promise.all([db.skinPhotos.toArray(), db.bodyPhotos.toArray()]);
  const files: Record<string, Uint8Array> = {};
  const meta: PhotoMeta[] = [];
  for (const [kind, list] of [['skin', skin], ['body', body]] as const) {
    for (const p of list) {
      const file = `${kind}/${p.date}_${p.angle}_${p.id}.jpg`;
      files[file] = new Uint8Array(await p.blob.arrayBuffer());
      meta.push({ kind, id: p.id, date: p.date, angle: p.angle, file });
    }
  }
  if (!meta.length) return null;
  files['manifest.json'] = strToU8(JSON.stringify({ app: 'jeolje-photos', photos: meta }));
  return zipSync(files, { level: 0 });
}

export async function importPhotosZip(bytes: Uint8Array): Promise<number> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ZIP 파일을 열 수 없습니다.');
  }
  const manifest = files['manifest.json'] ? (JSON.parse(strFromU8(files['manifest.json'])) as { app?: string; photos?: PhotoMeta[] }) : null;
  if (manifest?.app !== 'jeolje-photos' || !manifest.photos) throw new Error('절제에서 내보낸 사진 파일이 아닙니다.');
  const rows = manifest.photos.flatMap((m) => {
    const data = files[m.file];
    return data ? [{ kind: m.kind, row: { id: m.id, date: m.date, angle: m.angle, blob: new Blob([data as BlobPart], { type: 'image/jpeg' }) } }] : [];
  });
  await db.transaction('rw', db.skinPhotos, db.bodyPhotos, async () => {
    await db.skinPhotos.bulkPut(rows.filter((r) => r.kind === 'skin').map((r) => r.row as SkinPhoto));
    await db.bodyPhotos.bulkPut(rows.filter((r) => r.kind === 'body').map((r) => r.row as BodyPhoto));
  });
  return rows.length;
}
