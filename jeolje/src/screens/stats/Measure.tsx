import { Camera, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BlobImage } from '@/components/Photo';
import { toast } from '@/components/toast';
import { Button, IconButton, Notice, NumberInput, Row, Segmented, Sheet, TextInput } from '@/components/ui';
import { remove, save, uid, useRows } from '@/db/storage';
import { diffDays, fmtDate, fmtShort } from '@/domain/date';
import { navyBodyFat } from '@/domain/judge';
import { useApp } from '@/state/app';
import { toJpeg } from '@/state/photo';
import type { BodyPhoto, BodyScan, TapeLog } from '@/types';

export type MeasureKind = 'scan' | 'tape' | 'photo';
const KINDS: { value: MeasureKind; label: string }[] = [{ value: 'scan', label: '인바디' }, { value: 'tape', label: '둘레' }, { value: 'photo', label: '몸 사진' }];
export const ANGLES: { value: BodyPhoto['angle']; label: string }[] = [{ value: 'front', label: '정면' }, { value: 'side', label: '옆' }, { value: 'back', label: '뒤' }];

export function lastText(date: string | undefined, today: string, every: number) {
  if (!date) return '아직 없음';
  const n = diffDays(date, today);
  return `${n <= 0 ? '오늘' : `${n}일 전`}${n >= every ? ', 다시 잴 때' : ''}`;
}

export function MeasureSheet({ kind, onKind, onClose }: { kind: MeasureKind | null; onKind: (k: MeasureKind) => void; onClose: () => void }) {
  if (!kind) return null;
  return (
    <Sheet open title="측정 기록" onClose={onClose}>
      <Segmented label="측정 종류" value={kind} options={KINDS} onChange={onKind} className="mb-5 !bg-bg" />
      {kind === 'scan' ? <ScanForm /> : kind === 'tape' ? <TapeForm /> : <PhotoForm />}
    </Sheet>
  );
}

function DateField({ value, onChange, max }: { value: string; onChange: (v: string) => void; max: string }) {
  return <TextInput type="date" label="날짜" value={value} onChange={(v) => { if (v) onChange(v > max ? max : v); }} />;
}
function History<T extends { id: string; date: string }>({ rows, table, text, onEdit }: { rows: T[]; table: 'scans' | 'tapes'; text: (r: T) => string; onEdit: (r: T) => void }) {
  if (!rows.length) return null;
  return (
    <div className="mt-6">
      <h3 className="mb-1 font-semibold">지난 기록</h3>
      {[...rows].reverse().map((r) => (
        <div key={r.id} className="flex items-center border-b border-line last:border-0">
          <button type="button" className="min-h-14 flex-1 py-2 text-left active:opacity-60" onClick={() => onEdit(r)}><span className="block">{fmtShort(r.date)}</span><span className="num block text-sm text-sub">{text(r)}</span></button>
          <IconButton label={`${fmtShort(r.date)} 기록 삭제`} onClick={() => void remove(table, r.id).then((u) => toast('측정 기록을 삭제함', u))}><Trash2 size={18} className="text-sub" /></IconButton>
        </div>
      ))}
    </div>
  );
}
const join = (xs: (string | false | undefined)[]) => xs.filter(Boolean).join(', ');

function ScanForm() {
  const { today, scans } = useApp();
  const [x, setX] = useState<Partial<BodyScan>>({ date: today });
  const set = (k: keyof BodyScan) => (v: number | undefined) => setX((o) => ({ ...o, [k]: v }));
  // 체지방량과 체지방률 중 하나만 있어도 나머지를 채운다.
  const fatKg = x.fatKg ?? (x.weightKg && x.bodyFatPct ? Math.round(x.weightKg * x.bodyFatPct) / 100 : undefined);
  const ok = !!x.weightKg && !!fatKg && fatKg < x.weightKg;
  const near = scans.filter((s) => Math.abs(diffDays(s.date, x.date!)) < 7 && s.id !== x.id).length;
  return (
    <div className="pb-4">
      <DateField value={x.date!} max={today} onChange={(date) => setX((o) => ({ ...o, date }))} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <NumberInput label="체중" unit="kg" value={x.weightKg} onChange={set('weightKg')} />
        <NumberInput label="체지방량" unit="kg" value={x.fatKg} onChange={set('fatKg')} placeholder={fatKg && x.fatKg == null ? String(fatKg) : undefined} />
        <NumberInput label="골격근량(선택)" unit="kg" value={x.skeletalMuscleKg} onChange={set('skeletalMuscleKg')} />
        <NumberInput label="체지방률(선택)" unit="%" value={x.bodyFatPct} onChange={set('bodyFatPct')} />
      </div>
      <p className="mt-3 text-sm text-sub">4주마다 서로 다른 날 3번, 같은 기기로 공복에 재기{near ? `. 이번 주 ${near + 1}번째` : ''}</p>
      <Button variant="primary" className="mt-4 w-full" disabled={!ok} onClick={() => void save('scans', { ...x, id: x.id ?? uid(), fatKg: fatKg!, updatedAt: '' } as BodyScan).then(() => { toast('인바디를 기록함'); setX({ date: today }); })}>저장</Button>
      <History rows={scans} table="scans" onEdit={setX} text={(s) => join([`${s.weightKg}kg`, `체지방 ${s.fatKg}kg`, !!s.skeletalMuscleKg && `골격근 ${s.skeletalMuscleKg}kg`])} />
    </div>
  );
}

const TAPE: [keyof TapeLog, string][] = [['neckCm', '목'], ['waistCm', '허리'], ['hipCm', '엉덩이'], ['shoulderCm', '어깨'], ['chestCm', '가슴'], ['armCm', '팔'], ['thighCm', '허벅지']];
function TapeForm() {
  const { today, tapes, profile } = useApp();
  const [x, setX] = useState<Partial<TapeLog>>({ date: today });
  const navy = navyBodyFat(profile.sex, profile.heightCm, x.neckCm, x.waistCm, x.hipCm);
  const any = TAPE.some(([k]) => x[k] != null);
  const bad = !navy.ok && navy.reason.includes('입력값 확인');
  return (
    <div className="pb-4">
      <DateField value={x.date!} max={today} onChange={(date) => setX((o) => ({ ...o, date }))} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        {TAPE.map(([k, label]) => <NumberInput key={k} label={label} unit="cm" value={x[k] as number | undefined} onChange={(v) => setX((o) => ({ ...o, [k]: v }))} />)}
      </div>
      <p className="mt-3 text-sm text-sub">2주마다 두 번 재서 평균을 적기. 허리는 배꼽 높이</p>
      {navy.ok ? <p className="num mt-3 text-[15px]">둘레로 추정한 체지방률 <b>{navy.pct.toFixed(1)}%</b> <span className="text-sub">오차 ±4%p, 값보다 추세 보기</span></p>
        : bad ? <div className="mt-3"><Notice tone="warn">{navy.reason}</Notice></div>
          : x.waistCm != null && <p className="mt-3 text-[15px] text-sub">{navy.reason}</p>}
      <Button variant="primary" className="mt-4 w-full" disabled={!any || bad} onClick={() => void save('tapes', { ...x, id: x.id ?? uid(), updatedAt: '' } as TapeLog).then(() => { toast('둘레를 기록함'); setX({ date: today }); })}>저장</Button>
      <History rows={tapes} table="tapes" onEdit={setX} text={(t) => join(TAPE.map(([k, l]) => (t[k] == null ? undefined : `${l} ${t[k]}`))) + 'cm'} />
    </div>
  );
}

function PhotoForm() {
  const { today } = useApp();
  const photos = useRows('bodyPhotos');
  const [angle, setAngle] = useState<BodyPhoto['angle']>('front');
  const [date, setDate] = useState(today);
  const file = useRef<HTMLInputElement>(null);
  const mine = useMemo(() => (photos ?? []).filter((p) => p.angle === angle).sort((a, b) => a.date.localeCompare(b.date)), [photos, angle]);
  const [left, setLeft] = useState<string>(); const [right, setRight] = useState<string>();
  useEffect(() => { setLeft(undefined); setRight(undefined); }, [angle]);
  const a = mine.find((p) => p.id === left) ?? mine[0];
  const b = mine.find((p) => p.id === right) ?? mine[mine.length - 1];
  const add = async (f: File | undefined) => {
    if (!f) return;
    try {
      await save('bodyPhotos', { id: `body-${date}-${angle}`, date, angle, blob: await toJpeg(f) });
      toast('사진을 저장함');
    } catch { toast('사진을 읽지 못함. 다른 사진으로 다시 시도'); }
  };
  return (
    <div className="pb-4">
      <Segmented label="각도" value={angle} options={ANGLES} onChange={setAngle} className="!bg-bg" />
      <div className="mt-4"><DateField value={date} max={today} onChange={setDate} /></div>
      <p className="mt-3 text-sm text-sub">4주마다 같은 자리, 같은 조명. 사진은 이 기기에만 저장됨</p>
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
      <Button variant="primary" className="mt-4 w-full" onClick={() => file.current?.click()}><Camera size={18} />사진 찍기 또는 고르기</Button>
      {a && b && (
        <div className="mt-6 grid grid-cols-2 gap-2">
          {[[a, setLeft], [b, setRight]].map(([p, set], i) => {
            const cur = p as BodyPhoto; const pick = set as (id: string) => void;
            return (
              <figure key={i}>
                <BlobImage blob={cur.blob} alt={`${fmtDate(cur.date)} ${ANGLES.find((x) => x.value === angle)!.label}`} className="aspect-[3/4] w-full rounded-xl bg-photo object-contain" />
                <select aria-label={i ? '비교할 사진' : '기준 사진'} value={cur.id} onChange={(e) => pick(e.target.value)} className="num mt-2 min-h-11 w-full rounded-lg bg-raised px-2 text-[15px]">
                  {mine.map((m) => <option key={m.id} value={m.id}>{fmtShort(m.date)}</option>)}
                </select>
              </figure>
            );
          })}
        </div>
      )}
      {mine.length > 0 && <div className="mt-4">{[...mine].reverse().map((p) => <Row key={p.id} title={fmtDate(p.date)} right={<IconButton label={`${fmtDate(p.date)} 사진 삭제`} onClick={() => void remove('bodyPhotos', p.id).then((u) => toast('사진을 삭제함', u))}><Trash2 size={18} /></IconButton>} />)}</div>}
    </div>
  );
}
