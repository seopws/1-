import { Check, ChevronDown, Play, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Empty, IconButton, Notice, NumberInput, Row, Section, Segmented, Sheet, Stepper } from '@/components/ui';
import { routineById, ROUTINES } from '@/data/routines';
import { remove, setTask } from '@/db/storage';
import { diffDays, fmtShort } from '@/domain/date';
import { buildSession, dayPlan, sequenceFor, weekProgress, type SessionExercise } from '@/domain/schedule';
import { finished, workingSets, workoutVolume } from '@/domain/training';
import { bodyKgAt, useCalc } from '@/state/derived';
import { go } from '@/state/router';
import { activeWorkout, saveRun, startWorkout } from '@/state/workout';
import type { Exercise } from '@/types';

export const runMinutesFor = (weekIdx: number) => Math.min(50, 30 + Math.floor(weekIdx / 4) * 5);

export function setText(e: SessionExercise, ex?: Exercise) {
  const s = workingSets(e);
  if (!s.length) return '';
  const kg = s[0].weightKg;
  const reps = s.map((x) => x.reps);
  const same = reps.every((r) => r === reps[0]);
  const weights = new Set(s.map((x) => x.weightKg));
  const w = weights.size > 1 ? [...weights].join(' → ') + 'kg' : ex?.loadType === 'bodyweight' ? (kg ? `+${kg}kg` : '맨몸') : `${ex?.loadType === 'perHand' ? '한쪽 ' : ''}${kg}kg`;
  return `${w} ${same ? `${s.length}×${reps[0]}` : `${reps.reduce((a, b) => a + b, 0)}회 (${reps.join('·')})`}`;
}

export function SessionPreview({ routineId, date }: { routineId: string; date: string }) {
  const d = useCalc();
  const s = useMemo(() => buildSession(d, date, routineId), [d, date, routineId]);
  return (
    <>
      <ul>
        {s.exercises.map((e, i) => (
          <li key={i} className="num flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
            <span>{d.exerciseBy.get(e.exerciseId)?.name}{e.groupId && <span className="text-sm text-sub"> 묶음</span>}</span>
            <span className={`text-right text-[15px] ${e.plan?.role === 'main' ? 'font-semibold' : 'text-sub'}`}>{setText(e, d.exerciseBy.get(e.exerciseId))}</span>
          </li>
        ))}
      </ul>
      <p className="num mt-3 text-[15px] text-sub">
        웨이트 약 {s.minutes}분{s.cardio ? `, ${s.cardio.type === 'run' ? '러닝' : '천국의 계단'} ${s.cardio.min === s.cardio.max ? s.cardio.min : `${s.cardio.min}~${s.cardio.max}`}분` : ''}
        {s.trimmed.length ? `. 80분을 넘지 않게 ${s.trimmed.map((x) => d.exerciseBy.get(x)?.name).join(', ')} 세트를 줄임` : ''}
      </p>
      {s.notes.map((n) => <p key={n} className="mt-1 text-[15px] text-sub">{n}</p>)}
    </>
  );
}

export function WorkoutPanel({ date }: { date: string }) {
  const d = useCalc();
  const [others, setOthers] = useState(false);
  const [run, setRun] = useState(false);
  const active = activeWorkout(d.workouts);
  const plan = useMemo(() => dayPlan(d, date), [d, date]);
  const progress = weekProgress(d, date);
  const logs = d.workouts.filter((w) => w.date === date && finished(w));
  const lifted = logs.some((w) => w.exercises.length);
  const editable = date <= d.today && diffDays(date, d.today) <= 2;
  const isToday = date === d.today;
  const begin = async (id: string) => { await startWorkout(d, id, date); go('workout'); };
  const restDone = d.dailyBy.get(date)?.doneTaskIds.includes('rest');
  const kind = plan.ctx?.phase.kind;
  const ids = kind === 'vacation' || !plan.ctx ? ROUTINES.slice(0, 7) : sequenceFor(plan.ctx.phase, plan.ctx.plan.type).map((id) => routineById(id)!);

  return (
    <>
      {active && (
        <Section>
          <Notice action={<Button variant="primary" onClick={() => go('workout')}><Play size={18} />이어서 하기</Button>}>
            {routineById(active.routineId)?.name} 기록 중{active.date !== d.today ? ` (${fmtShort(active.date)})` : ''}
          </Notice>
        </Section>
      )}
      {logs.length > 0 && (
        <Section title={isToday ? '오늘 한 운동' : '이날 한 운동'}>
          {logs.map((w) => (
            <Row key={w.id} title={w.routineId === 'RUN' ? '러닝' : routineById(w.routineId)?.name}
              sub={w.exercises.length ? `${w.exercises.reduce((a, e) => a + workingSets(e).filter((s) => s.done).length, 0)}세트, ${Math.round(workoutVolume(w, d.exerciseBy, bodyKgAt(d, w.date))).toLocaleString()}kg` : `${w.cardio?.minutes}분${w.cardio?.distanceKm ? `, ${w.cardio.distanceKm}km` : ''}`}
              onClick={w.exercises.length ? () => go(`record/summary/${w.id}`) : undefined}
              right={!w.exercises.length && editable ? <IconButton label="러닝 기록 삭제" onClick={() => void remove('workouts', w.id).then((u) => toast('러닝 기록을 삭제함', u))}><Trash2 size={18} /></IconButton> : undefined} />
          ))}
        </Section>
      )}
      {!active && !lifted && editable && plan.kind !== 'none' && (
        <Section title={plan.kind === 'rest' ? 'REST' : plan.kind === 'paused' ? '멈춤' : plan.kind === 'postponed' ? '미룬 날' : routineById(plan.routineId!)?.name}
          action={plan.ctx && <span className="num text-[15px] text-sub">{plan.ctx.week + 1}주차 {plan.ctx.plan.type === 'test' ? '1RM 측정' : plan.ctx.plan.label}</span>}>
          {(plan.kind === 'workout') && plan.routineId && (
            <>
              <SessionPreview routineId={plan.routineId} date={date} />
              <Button variant="primary" className="mt-4 min-h-14 w-full text-lg" onClick={() => void begin(plan.routineId!)}><Play size={20} />{isToday ? '운동 시작' : '이날 운동 기록'}</Button>
            </>
          )}
          {plan.kind === 'rest' && (
            <>
              <p className="text-[15px] text-sub">{plan.sequence && plan.routineId ? `어제 운동해서 오늘은 쉬는 날로 제안함. 다음은 ${routineById(plan.routineId)?.name}` : '계획된 쉬는 날. 가볍게 걸어도 좋음'}</p>
              <Button variant={restDone ? 'secondary' : 'primary'} className="mt-4 min-h-14 w-full text-lg" onClick={() => void setTask(date, 'rest', !restDone)}><Check size={20} />{restDone ? '휴식 COMPLETE' : '가벼운 걷기 / 휴식 확인'}</Button>
              {plan.sequence && plan.routineId && <Button className="mt-2 w-full" onClick={() => void begin(plan.routineId!)}>{routineById(plan.routineId)?.name} 하기</Button>}
            </>
          )}
          {plan.kind === 'postponed' && <p className="text-[15px] text-sub">남은 루틴을 하루씩 밀어 쉬는 날에 이어서 함</p>}
          {plan.kind === 'paused' && <p className="text-[15px] text-sub">회복이 먼저. 실천 점수와 주차가 멈춰 있음</p>}
        </Section>
      )}
      {!logs.length && !editable && <Section><Empty>{date > d.today ? '아직 오지 않은 날' : '운동 기록이 없음'}</Empty></Section>}
      {progress && (
        <Section title="이번 주" action={<span className="num text-lg font-bold">{progress.pct}%</span>}>
          <p className="num text-[15px] text-sub">{progress.need}회 중 {progress.done}회{plan.sequence && plan.ctx?.phase.kind === 'semester' && progress.pct === 100 ? (progress.extra ? ', PLUS까지 COMPLETE' : '. 가능하면 PLUS까지. 부위별 주 10세트에 가까워짐') : ''}</p>
        </Section>
      )}
      {editable && !active && (
        <Section>
          <Row title="다른 루틴 하기" chevron={false} right={<ChevronDown size={18} className={others ? 'rotate-180' : ''} />} onClick={() => setOthers(!others)} />
          {others && ids.map((r) => <Row key={r.id} title={r.name} sub={r.focus} onClick={() => void begin(r.id)} />)}
          <Row title="러닝만 기록" sub={kind === 'semester' && plan.ctx ? `이번 주 ${runMinutesFor(plan.ctx.calWeek)}분 1회${plan.ctx.plan.type === 'test' ? ', 5km 측정 주' : ''}` : undefined} onClick={() => setRun(true)} />
        </Section>
      )}
      <RunSheet open={run} date={date} minutes={kind === 'semester' && plan.ctx ? runMinutesFor(plan.ctx.calWeek) : 30} onClose={() => setRun(false)} />
    </>
  );
}

function RunSheet({ open, onClose, date, minutes }: { open: boolean; onClose: () => void; date: string; minutes: number }) {
  const [type, setType] = useState<'run' | 'stairs'>('run');
  const [min, setMin] = useState(minutes);
  const [km, setKm] = useState<number>();
  const [m5, setM5] = useState<number>();
  const [s5, setS5] = useState<number>();
  return (
    <Sheet open={open} title="유산소 기록" onClose={onClose} footer={<Button variant="primary" className="w-full" onClick={() => { void saveRun(date, { type, minutes: min, distanceKm: km }, m5 ? m5 * 60 + (s5 ?? 0) : undefined).then(() => toast('유산소를 기록함')); onClose(); }}>저장</Button>}>
      <div className="space-y-5">
        <Segmented label="종류" value={type} onChange={setType} options={[{ value: 'run', label: '러닝' }, { value: 'stairs', label: '천국의 계단' }]} />
        <Stepper label="시간" unit="분" step={5} value={min} onChange={setMin} />
        <NumberInput label="거리(선택)" unit="km" value={km} onChange={setKm} />
        <div><p className="mb-1.5 text-sm text-sub">5km 기록(측정 주에만)</p><div className="grid grid-cols-2 gap-3"><NumberInput hideLabel label="5km 분" unit="분" value={m5} onChange={setM5} /><NumberInput hideLabel label="5km 초" unit="초" value={s5} onChange={setS5} /></div></div>
      </div>
    </Sheet>
  );
}
