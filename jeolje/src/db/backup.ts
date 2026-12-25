import { strToU8, strFromU8, unzip, zip, type AsyncZippable } from 'fflate';
import { isoLocal } from '@/domain/date';
import type { BodyPhoto, SkinPhoto } from '@/types';
import { dumpJson, getAll, JSON_TABLES, loadJson, PHOTO_TABLES, patchSettings, saveMany, getOne, type Dump, type Stamped } from './storage';

const FORMAT = 'jeolje-backup';
const VERSION = 1;
interface JsonFile extends Dump { format: typeof FORMAT; version: number; exportedAt: string }

export async function exportJson(): Promise<Blob> {
  const file: JsonFile = { format: FORMAT, version: VERSION, exportedAt: isoLocal(), ...(await dumpJson()) };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export function parseBackup(text: string): JsonFile {
  let data: JsonFile;
  try { data = JSON.parse(text) as JsonFile; } catch { throw new Error('JSON 파일이 아님'); }
  if (data?.format !== FORMAT || typeof data.tables !== 'object' || !data.tables) throw new Error('절제 백업 파일이 아님');
  if (data.models != null && !Array.isArray(data.models)) throw new Error('백업의 models 항목이 손상됨');
  if (data.version > VERSION) throw new Error('더 새로운 버전의 백업이라 앱을 먼저 업데이트해야 함');
  for (const t of JSON_TABLES) if (data.tables[t] != null && !Array.isArray(data.tables[t])) throw new Error(`백업의 ${t} 항목이 손상됨`);
  return data;
}
export async function importJsonFile(file: Blob, mode: 'merge' | 'replace') {
  const data = parseBackup(await file.text());
  await loadJson(data, mode);
  // 방금 되살린 내용은 그 파일에 백업되어 있다.
  if (mode === 'replace') await patchSettings({ lastBackupAt: data.exportedAt });
}

// ── 사진 ZIP: manifest.json + photos/<표>/<id>.jpg ─────────
interface ManifestItem { table: (typeof PHOTO_TABLES)[number]; id: string; date: string; angle: string; file: string; updatedAt?: string }
interface Manifest { format: 'jeolje-photos'; version: number; exportedAt: string; photos: ManifestItem[] }

export async function exportPhotos(): Promise<{ blob: Blob; count: number }> {
  const photos: ManifestItem[] = [];
  const files: AsyncZippable = {};
  for (const table of PHOTO_TABLES) {
    for (const p of (await getAll(table)) as Stamped<BodyPhoto | SkinPhoto>[]) {
      const file = `photos/${table}/${p.date}_${p.angle}_${p.id}.jpg`;
      files[file] = [new Uint8Array(await p.blob.arrayBuffer()), { level: 0 }];
      photos.push({ table, id: p.id, date: p.date, angle: p.angle, file, updatedAt: p.updatedAt });
    }
  }
  const manifest: Manifest = { format: 'jeolje-photos', version: VERSION, exportedAt: isoLocal(), photos };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 1));
  const data = await new Promise<Uint8Array>((ok, no) => zip(files, (e, d) => (e ? no(e) : ok(d))));
  return { blob: new Blob([data as BlobPart], { type: 'application/zip' }), count: photos.length };
}

export async function importPhotos(file: Blob): Promise<number> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const files = await new Promise<Record<string, Uint8Array>>((ok, no) => unzip(raw, (e, d) => (e ? no(new Error('ZIP 파일을 열 수 없음')) : ok(d))));
  if (!files['manifest.json']) throw new Error('manifest.json이 없음. 절제에서 내보낸 ZIP이 아님');
  const m = JSON.parse(strFromU8(files['manifest.json'])) as Manifest;
  if (m.format !== 'jeolje-photos') throw new Error('절제에서 내보낸 ZIP이 아님');
  let n = 0;
  for (const p of m.photos) {
    const data = files[p.file];
    if (!data || !PHOTO_TABLES.includes(p.table)) continue;
    const cur = await getOne(p.table, p.id);
    if (cur && (cur.updatedAt ?? '') >= (p.updatedAt ?? '')) { n++; continue; }
    const row = { id: p.id, date: p.date, angle: p.angle, blob: new Blob([data as BlobPart], { type: 'image/jpeg' }) };
    await saveMany(p.table, [row as BodyPhoto & SkinPhoto]);
    n++;
  }
  return n;
}

export async function shareOrDownload(blob: Blob, name: string, preferShare = true): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], name, { type: blob.type });
  if (preferShare && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}
