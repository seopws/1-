import { Pencil, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Section, SubHeader } from '@/components/ui';
import { MUSCLE_KO, MUSCLE_ORDER } from '@/data/muscles';
import { routineById } from '@/data/routines';
import { toast } from '@/components/toast';
import { remove, setTask } from '@/db/storage';
import { diffDays, fmtShort } from '@/domain/date';
import { gaugeSeries, gaugeState } from '@/domain/gauge';
import { finished, muscleSets, stimulus, workingSets, workoutPrs, workoutVolume } from '@/domain/training';
import { bodyKgAt, useCalc } from '@/state/derived';
import { go } from '@/state/router';
import { reopenWorkout } from '@/state/workout';

/** from에서 to까지 1초 동안 올라간다. */
export function useCountUp(from: number, to: number, ms = 1000) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(to); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setV(from + (to - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms]);
  return v;
}

export function WorkoutSummary({ id }: { id: string }) {
  const d = useCalc();
  const w = d.workouts.find((x) => x.id === id);
  // 방금 끝낸 운동일 때만 충전 연출과 세안 안내를 보여준다.
  const [fresh] = useState(() => !!w?.endedAt && Date.now() - Date.parse(w.endedAt) < 120_000);
  const info = useMemo(() => {
    if (!w) return null;
    const prs = workoutPrs(w, d.workouts.filter((x) => finished(x) && x.id !== w.id && x.startedAt < w.startedAt), d.phases);
    const day = d.start <= w.date ? gaugeSeries(d, d.start, w.date).at(-1) : undefined;
    const gain = day ? day.charge.workout + day.charge.cardio : 0;
    return { prs, sets: muscleSets([w], d.exerciseBy), volume: workoutVolume(w, d.exerciseBy, bodyKgAt(d, w.date)), to: day?.close, from: day ? Math.max(0, day.close - gain) : undefined };
  }, [d, w]);
  const v = useCountUp(fresh ? (info?.from ?? 0) : (info?.to ?? 0), info?.to ?? 0);
  if (!w || !info) return <SubHeader title="기록 없음" onBack={() => go('record')} />;
  const min = w.endedAt ? Math.round((Date.parse(w.endedAt) - Date.parse(w.startedAt)) / 60000) : 0;
  const washed = d.dailyBy.get(w.date)?.doneTaskIds.includes('wash');
  return (
    <>
      <SubHeader title={routineById(w.routineId)?.name ?? '운동'} onBack={() => go('record')} />
      <Section>
        <p className="text-[15px] text-sub">{fmtShort(w.date)}</p>
        {info.to != null && (
          <div className="mt-4">
            <div className="flex items-baseline justify-between"><span className="font-semibold">실천 점수</span><span className="num text-[40px] leading-none font-bold text-accent">{Math.round(v)}%</span></div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${v}%` }} /></div>
            <p className="mt-2 text-[15px] text-sub">{gaugeState(info.to)}</p>
          </div>
        )}
        <dl className="mt-8 grid grid-cols-2 gap-y-6">
          <div><dt className="text-sm text-sub">운동 시간</dt><dd className="num text-[40px] leading-tight font-bold">{min}<span className="text-lg text-sub">분</span></dd></div>
          <div><dt className="text-sm text-sub">볼륨</dt><dd className="num text-[40px] leading-tight font-bold">{Math.round(info.volume).toLocaleString()}<span className="text-lg text-sub">kg</span></dd></div>
          {w.cardio && <div><dt className="text-sm text-sub">{w.cardio.type === 'run' ? '러닝' : '천국의 계단'}</dt><dd className="num text-[40px] leading-tight font-bold">{w.cardio.minutes}<span className="text-lg text-sub">분</span></dd></div>}
        </dl>
      </Section>
      {info.prs.length > 0 && (
        <Section title="최고 기록">
          {info.prs.map((p, i) => <p key={i} className="num flex items-center gap-2 border-b border-line py-3 last:border-0"><Trophy size={18} className="text-accent" />{d.exerciseBy.get(p.exerciseId)?.name} {p.set.weightKg}kg × {p.set.reps}<span className="ml-auto text-sm text-sub">{p.kind === '1RM' ? '예상 1RM' : '최다 반복'}</span></p>)}
        </Section>
      )}
      <Section title="부위별 세트">
        <p className="mb-2 text-sm text-sub">직접 1, 간접 0.5로 셈</p>
        <ul>
          {MUSCLE_ORDER.filter((m) => stimulus(info.sets[m]) > 0).map((m) => (
            <li key={m} className="num flex justify-between border-b border-line py-2.5 last:border-0"><span>{MUSCLE_KO[m]}</span><span>{stimulus(info.sets[m])}세트</span></li>
          ))}
        </ul>
      </Section>
      {fresh && (
        <Section title="땀 난 뒤 세안">
          <p className="text-[15px] text-sub">10분 안에 세안하거나 샤워. 얼굴 닦는 수건과 기구 닦는 수건은 따로 쓰기</p>
          <div className="mt-3 flex gap-2">
            <Button variant={washed ? 'secondary' : 'primary'} className="flex-1" onClick={() => void setTask(w.date, 'wash', !washed)}>{washed ? 'COMPLETE' : '세안·샤워 완료'}</Button>
            {washed && <Button className="flex-1" onClick={() => go('record/skin')}>저녁 루틴도 기록</Button>}
          </div>
        </Section>
      )}
      <Section title="세트 기록">
        {w.exercises.filter((e) => workingSets(e).some((s) => s.done)).map((e, i) => (
          <div key={i} className="border-b border-line py-3 last:border-0">
            <p className="font-semibold">{d.exerciseBy.get(e.exerciseId)?.name ?? '삭제한 종목'}</p>
            <p className="num mt-1 text-[15px] text-sub">{workingSets(e).filter((s) => s.done).map((s) => `${s.weightKg || '맨몸'}×${s.reps}`).join(', ')}{workingSets(e).at(-1)?.rir != null ? ` (여유 ${workingSets(e).at(-1)!.rir}회)` : ''}</p>
          </div>
        ))}
        {diffDays(w.date, d.today) <= 2 && (
          <div className="mt-4 flex gap-2">
            <Button className="flex-1" onClick={() => void reopenWorkout(w.id).then((ok) => (ok ? go('workout') : toast('기록 중인 운동을 먼저 끝내야 함')))}><Pencil size={18} />기록 수정</Button>
            <Button className="flex-1" onClick={() => void remove('workouts', w.id).then((undo) => { toast('운동 기록을 삭제함', undo); go('record', true); })}><Trash2 size={18} />삭제</Button>
          </div>
        )}
      </Section>
      <Section><Button variant="primary" className="w-full" onClick={() => go('home')}>홈으로</Button></Section>
    </>
  );
}
