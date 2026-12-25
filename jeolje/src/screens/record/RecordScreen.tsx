import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DailyInputs } from '@/components/DailyInputs';
import { IconButton, ScreenTitle, Segmented, Sheet } from '@/components/ui';
import { addDays, diffDays, fmtShort, lastDayOfMonth, weekday } from '@/domain/date';
import { finished } from '@/domain/training';
import { useApp } from '@/state/app';
import { go } from '@/state/router';
import { SkinPanel } from '../skin/SkinPanel';
import { DietPanel } from './DietPanel';
import { WorkoutPanel } from './WorkoutPanel';

type Area = 'workout' | 'diet' | 'skin';
const AREAS: { value: Area; label: string }[] = [{ value: 'workout', label: '운동' }, { value: 'diet', label: '식단' }, { value: 'skin', label: '피부' }];

export function RecordScreen({ area }: { area?: string }) {
  const { today } = useApp();
  const [picked, setPicked] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  const date = picked ?? today;
  const cur: Area = area === 'diet' || area === 'skin' ? area : 'workout';
  const pick = (d: string) => setPicked(d === today ? null : d);
  return (
    <>
      <ScreenTitle title="기록" right={<IconButton label="월간 달력" onClick={() => setCal(true)}><CalendarDays size={24} /></IconButton>} />
      <div className="px-5">
        <Segmented label="기록 영역" value={cur} options={AREAS} onChange={(v) => go(`record/${v}`, true)} />
        <div className="mt-2 flex items-center justify-between">
          <IconButton label="전날" onClick={() => pick(addDays(date, -1))}><ChevronLeft size={22} /></IconButton>
          <button type="button" className="min-h-12 px-4 text-base font-semibold" onClick={() => setCal(true)}>{date === today ? `오늘, ${fmtShort(date)}` : fmtShort(date)}</button>
          <IconButton label="다음 날" disabled={date >= today} onClick={() => pick(addDays(date, 1))}><ChevronRight size={22} /></IconButton>
        </div>
        <div className="mt-1"><DailyInputs key={date} date={date} editable={date <= today && diffDays(date, today) <= 2} /></div>
      </div>
      {cur === 'workout' && <WorkoutPanel key={date} date={date} />}
      {cur === 'diet' && <DietPanel key={date} date={date} />}
      {cur === 'skin' && <SkinPanel key={date} date={date} />}
      <Sheet open={cal} title="월간 달력" onClose={() => setCal(false)}><Calendar date={date} onPick={(d) => { pick(d); setCal(false); }} /></Sheet>
    </>
  );
}

function Calendar({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const d = useApp();
  const [ym, setYm] = useState(date.slice(0, 7));
  const marks = useMemo(() => {
    const m = new Map<string, Set<Area>>();
    const add = (k: string, a: Area) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(a); };
    d.workouts.filter(finished).forEach((w) => add(w.date, 'workout'));
    d.foodLogs.forEach((f) => add(f.date, 'diet'));
    d.skinLogs.forEach((s) => add(s.date, 'skin'));
    d.daily.forEach((x) => { if (x.doneTaskIds.some((t) => t.startsWith('skin_'))) add(x.date, 'skin'); });
    return m;
  }, [d]);
  const first = `${ym}-01`;
  const n = Number(lastDayOfMonth(ym).slice(8));
  const [y, mo] = ym.split('-').map(Number);
  const move = (k: number) => { const t = new Date(Date.UTC(y, mo - 1 + k, 1)); setYm(t.toISOString().slice(0, 7)); };
  const tone: Record<Area, string> = { workout: 'bg-accent', diet: 'bg-ink', skin: 'bg-sub' };
  return (
    <div className="pb-4">
      <div className="mb-2 flex items-center justify-between">
        <IconButton label="이전 달" onClick={() => move(-1)}><ChevronLeft size={22} /></IconButton>
        <span className="num font-semibold">{y}년 {mo}월</span>
        <IconButton label="다음 달" onClick={() => move(1)}><ChevronRight size={22} /></IconButton>
      </div>
      <div className="grid grid-cols-7 text-center">
        {['월', '화', '수', '목', '금', '토', '일'].map((w) => <span key={w} className="py-1 text-sm text-sub">{w}</span>)}
        {Array.from({ length: weekday(first) }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const k = `${ym}-${String(i + 1).padStart(2, '0')}`;
          const s = marks.get(k);
          return (
            <button key={k} type="button" disabled={k > d.today} onClick={() => onPick(k)} aria-label={`${fmtShort(k)}${s ? `, ${AREAS.filter((a) => s.has(a.value)).map((a) => a.label).join(', ')} 기록 있음` : ''}`}
              className={`num flex h-13 flex-col items-center justify-center gap-1 rounded-xl disabled:opacity-30 ${k === date ? 'bg-line font-bold' : ''} ${k === d.today ? 'text-accent' : ''}`}>
              {i + 1}
              <span className="flex h-1.5 gap-0.5">{AREAS.filter((a) => s?.has(a.value)).map((a) => <i key={a.value} className={`size-1.5 rounded-full ${tone[a.value]}`} />)}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex justify-center gap-4 text-sm text-sub">{AREAS.map((a) => <span key={a.value} className="flex items-center gap-1.5"><i className={`size-2 rounded-full ${tone[a.value]}`} />{a.label}</span>)}</p>
    </div>
  );
}
