import { Download, ImageDown, ImageUp, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '@/components/toast';
import { Button, Notice, Row, Section, Sheet, SubHeader, TextInput } from '@/components/ui';
import { exportJson, exportPhotos, importJsonFile, importPhotos, parseBackup, shareOrDownload } from '@/db/backup';
import { isPersisted, patchSettings, requestPersist, storageEstimate, useKeys, wipeAll } from '@/db/storage';
import { diffDays, fmtDate, isoLocal, logicalDate } from '@/domain/date';
import { useApp } from '@/state/app';
import { go } from '@/state/router';

const mb = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))}KB` : `${(n / 1e6).toFixed(1)}MB`);
const when = (iso: string | undefined, today: string) => { if (!iso) return '없음'; const x = logicalDate(iso); const n = diffDays(x, today); return n <= 0 ? '오늘' : `${n}일 전`; };

export function BackupScreen() {
  const { settings, today } = useApp();
  const body = useKeys('bodyPhotos'); const skin = useKeys('skinPhotos');
  const photos = (body?.length ?? 0) + (skin?.length ?? 0);
  const [persisted, setPersisted] = useState<boolean>();
  const [used, setUsed] = useState<number>();
  const [busy, setBusy] = useState('');
  const [zip, setZip] = useState<{ blob: Blob; count: number } | null>(null);
  const [pick, setPick] = useState<{ file: File; at: string; n: number } | null>(null);
  const [wipe, setWipe] = useState(false); const [word, setWord] = useState('');
  const json = useRef<HTMLInputElement>(null); const zipIn = useRef<HTMLInputElement>(null);
  useEffect(() => { void isPersisted().then(setPersisted); void storageEstimate().then((e) => setUsed(e?.usage)); }, [photos]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try { await fn(); } catch (e) { toast((e as Error).message || '실패함. 다시 시도'); } finally { setBusy(''); }
  };
  const day = today;
  const saveJson = () => run('json', async () => {
    const r = await shareOrDownload(await exportJson(), `jeolje-${day}.json`);
    if (r === 'cancelled') return;
    await patchSettings({ lastBackupAt: isoLocal() });
    toast('기록을 내보냄. 파일 앱이나 클라우드에 보관하기');
  });
  const makeZip = () => run('zip', async () => { setZip(await exportPhotos()); });
  const saveZip = () => run('zip', async () => {
    const r = await shareOrDownload(zip!.blob, `jeolje-photos-${day}.zip`);
    if (r === 'cancelled') return;
    await patchSettings({ lastPhotoBackupAt: isoLocal() }); setZip(null);
    toast('사진을 내보냄');
  });
  const choose = (f?: File) => f && run('in', async () => {
    const d = parseBackup(await f.text());
    setPick({ file: f, at: d.exportedAt, n: Object.values(d.tables).reduce((a, t) => a + (t?.length ?? 0), 0) });
  });
  const load = (mode: 'merge' | 'replace') => run('in', async () => { await importJsonFile(pick!.file, mode); setPick(null); toast(mode === 'merge' ? '기록을 합침' : '백업으로 바꿈'); });
  const loadZip = (f?: File) => f && run('zip', async () => { const n = await importPhotos(f); toast(`사진 ${n}장을 가져옴`); });
  const input = (ref: typeof json, accept: string, on: (f?: File) => void, label: string) => <input ref={ref} type="file" aria-label={label} accept={accept} className="hidden" onChange={(e) => { on(e.target.files?.[0]); e.target.value = ''; }} />;
  const line = (label: string, v: ReactNode) => <div className="num flex justify-between border-b border-line py-3 last:border-0"><span className="text-sub">{label}</span><span>{v}</span></div>;
  return (
    <>
      <SubHeader title="백업" onBack={() => go('menu')} />
      <Section>
        {line('마지막 기록 백업', when(settings.lastBackupAt, today))}
        {line('마지막 사진 백업', when(settings.lastPhotoBackupAt, today))}
        {line('저장 공간', used == null ? '알 수 없음' : `${mb(used)} 사용 중`)}
        {line('기록 보호', persisted == null ? '확인할 수 없음' : persisted ? <span className="flex items-center gap-1.5"><ShieldCheck size={18} className="text-accent" />보호됨</span> : '보호 안 됨')}
        {persisted === false && <div className="mt-3"><Notice action={<Button onClick={() => void requestPersist().then((ok) => { setPersisted(ok); toast(ok ? '보호됨' : '브라우저가 아직 허락하지 않음'); })}>보호 요청</Button>}>기기 공간이 모자라면 기록이 지워질 수 있음. 홈 화면에 설치하고 자주 쓰면 보호될 가능성이 커짐</Notice></div>}
      </Section>
      <Section title="기록">
        <Button variant="primary" className="min-h-14 w-full text-lg" disabled={!!busy} onClick={() => void saveJson()}><Download size={20} />기록 내보내기</Button>
        <Button className="mt-2 w-full" disabled={!!busy} onClick={() => json.current?.click()}><Upload size={18} />기록 불러오기</Button>
        {input(json, '.json,application/json', (f) => void choose(f), '기록 백업 파일')}
        <p className="mt-3 text-sm text-sub">사진과 올린 3D 모델 파일을 뺀 모든 기록이 JSON 파일 하나에 들어감. 건강 정보가 들어 있으니 다른 사람에게 보내지 않기</p>
      </Section>
      <Section title={<span className="num">사진 {photos}장</span>}>
        {zip ? <Button variant="primary" className="min-h-14 w-full text-lg" disabled={!!busy} onClick={() => void saveZip()}><ImageDown size={20} />ZIP 저장 ({zip.count}장, {mb(zip.blob.size)})</Button>
          : <Button className="w-full" disabled={!!busy || !photos} onClick={() => void makeZip()}><ImageDown size={18} />{busy === 'zip' ? '묶는 중' : '사진 ZIP 만들기'}</Button>}
        <Button className="mt-2 w-full" disabled={!!busy} onClick={() => zipIn.current?.click()}><ImageUp size={18} />사진 ZIP 가져오기</Button>
        {input(zipIn, '.zip,application/zip', (f) => void loadZip(f), '사진 백업 파일')}
      </Section>
      <Section title="초기화"><Row icon={<Trash2 size={20} className="text-sub" />} title="모든 기록 지우기" sub="기록, 사진, 3D 모델이 모두 지워짐" onClick={() => { setWord(''); setWipe(true); }} /></Section>

      <Sheet open={!!pick} title="기록 불러오기" onClose={() => setPick(null)}>
        {pick && (
          <div className="pb-4">
            <p className="num">{fmtDate(logicalDate(pick.at))}에 만든 백업, {pick.n.toLocaleString()}건</p>
            <Button variant="primary" className="mt-5 min-h-14 w-full" disabled={!!busy} onClick={() => void load('merge')}>합치기</Button>
            <p className="mt-2 text-sm text-sub">같은 기록은 더 최근에 고친 쪽을 남김. 지웠던 기록은 다시 나타날 수 있음</p>
            <Button variant="warn" className="mt-5 min-h-14 w-full" disabled={!!busy} onClick={() => void load('replace')}>지금 기록을 지우고 바꾸기</Button>
            <p className="mt-2 text-sm text-sub">지금 이 기기의 기록은 되돌릴 수 없음. 사진은 그대로 둠</p>
          </div>
        )}
      </Sheet>
      <Sheet open={wipe} title="모든 기록 지우기" onClose={() => setWipe(false)} footer={<><Button className="flex-1" onClick={() => setWipe(false)}>그만두기</Button><Button variant="warn" className="flex-1" disabled={word.trim() !== '지우기'} onClick={() => void wipeAll().then(() => { setWipe(false); go('home', true); })}>모두 지우기</Button></>}>
        <p>되돌릴 수 없음. 필요하면 먼저 기록과 사진을 내보내기</p>
        <TextInput className="mt-4" label="확인을 위해 '지우기'를 입력" value={word} onChange={setWord} />
      </Sheet>
    </>
  );
}
