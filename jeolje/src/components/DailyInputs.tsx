import { Moon, Scale } from 'lucide-react';
import { useState } from 'react';
import { patchDaily } from '@/db/storage';
import { fmtShort } from '@/domain/date';
import { useApp } from '@/state/app';
import { bodyKgAt } from '@/state/derived';
import { toast } from './toast';
import { Button, Sheet, Stepper } from './ui';

export type DailyField = 'weight' | 'sleep';
/** 체중과 수면 입력. 지난번 값에서 시작해 몇 번 눌러 맞춘다. */
export function DailySheet({ field, date, onClose }: { field: DailyField | null; date: string; onClose: () => void }) {
  return field ? <Form key={field + date} field={field} date={date} onClose={onClose} /> : null;
}
function Form({ field, date, onClose }: { field: DailyField; date: string; onClose: () => void }) {
  const d = useApp();
  const day = d.dailyBy.get(date);
  const weight = field === 'weight';
  const has = weight ? day?.weightKg : day?.sleepHours;
  const [v, setV] = useState<number>(has ?? (weight ? bodyKgAt(d, date) : 7));
  const save = (x: number | undefined) => { void patchDaily(date, weight ? { weightKg: x } : { sleepHours: x }).then(() => toast(x == null ? '지움' : weight ? '체중을 기록함' : '수면을 기록함')); onClose(); };
  return (
    <Sheet open title={weight ? '체중' : '수면'} onClose={onClose} footer={<>{has != null && <Button className="flex-1" onClick={() => save(undefined)}>지우기</Button>}<Button variant="primary" className="flex-1" disabled={weight ? !(v > 20 && v < 300) : !(v >= 0 && v <= 24)} onClick={() => save(v)}>저장</Button></>}>
      <p className="mb-3 text-[15px] text-sub">{fmtShort(date)}{weight ? ', 아침 공복에 잰 값' : ', 간밤에 잔 시간'}</p>
      <Stepper label={weight ? '체중' : '수면'} unit={weight ? 'kg' : '시간'} step={weight ? 0.1 : 0.5} value={v} onChange={(x) => setV(Math.round(x * 10) / 10)} />
      <p className="mt-4 text-sm text-sub">{weight ? '7일 중 4일 이상 적으면 평균 체중이 나옴' : '7시간 이상 +2, 6시간 이상 +1'}</p>
    </Sheet>
  );
}

export function DailyInputs({ date, editable = true }: { date: string; editable?: boolean }) {
  const { dailyBy } = useApp();
  const [open, setOpen] = useState<DailyField | null>(null);
  const day = dailyBy.get(date);
  const items = [{ id: 'weight' as const, label: '체중', Icon: Scale, v: day?.weightKg != null ? `${day.weightKg}kg` : null }, { id: 'sleep' as const, label: '수면', Icon: Moon, v: day?.sleepHours != null ? `${day.sleepHours}시간` : null }];
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map(({ id, label, Icon, v }) => (
        <button key={id} type="button" disabled={!editable} onClick={() => setOpen(id)} className="flex min-h-14 items-center gap-2.5 rounded-xl bg-panel px-4 text-left active:opacity-60 disabled:opacity-60">
          <Icon size={18} className="shrink-0 text-sub" aria-hidden /><span className="text-sub">{label}</span><span className={`num ml-auto ${v ? 'text-lg font-bold' : 'text-sub'}`}>{v ?? '입력'}</span>
        </button>
      ))}
      <DailySheet field={open} date={date} onClose={() => setOpen(null)} />
    </div>
  );
}
