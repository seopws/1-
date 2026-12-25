import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, HeartPulse, Pencil, Plus, Trash2, TriangleAlert, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Chip, IconButton, Notice, Sheet, Stepper, TextInput, Toggle } from '@/components/ui';
import { alternatives } from '@/data/exercises';
import { routineById } from '@/data/routines';
import { patchRow, patchSettings, remove, save } from '@/db/storage';
import { estimateMinutes, nextSet, trimToMinutes, type SessionExercise } from '@/domain/schedule';
import { finished, workingSets, workoutPrs } from '@/domain/training';
import { useApp } from '@/state/app';
import { keepAwake } from '@/state/platform';
import { go } from '@/state/router';
import { setSoundEnabled } from '@/state/sound';
import { activeWorkout, addExercise, completeSet, finishWorkout, painSpan, patchExercise, patchSet, swapExercise, undoSet } from '@/state/workout';
import type { Exercise, SetLog, WorkoutLog } from '@/types';
import { ExercisePicker } from '../menu/Settings';
import { RestBar, useRest } from './RestTimer';

const CARDIO_KO = { run: '러닝', stairs: '천국의 계단' } as const;
const kgText = (ex: Exercise | undefined, kg: number) => (ex?.loadType === 'bodyweight' ? (kg ? `+${kg}` : '맨몸') : String(kg));

function useElapsed(startedAt?: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!startedAt) return '';
  const s = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function WorkoutScreen() {
  const d = useApp();
  const w = activeWorkout(d.workouts);
  const elapsed = useElapsed(w?.startedAt);
  const left = useRest(d.settings.rest);
  const [edit, setEdit] = useState<{ ex: number; set: number } | null>(null);
  const [swap, setSwap] = useState<number | 'add' | null>(null);
  const [pain, setPain] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const [safe, setSafe] = useState(false);
  const [rirFor, setRirFor] = useState<number | null>(null);

  useEffect(() => { setSoundEnabled(d.settings.restTimerSound); }, [d.settings.restTimerSound]);
  useEffect(() => {
    void keepAwake(true);
    const back = () => { if (document.visibilityState === 'visible') void keepAwake(true); };
    document.addEventListener('visibilitychange', back);
    return () => { document.removeEventListener('visibilitychange', back); void keepAwake(false); };
  }, []);

  const earlier = useMemo(() => d.workouts.filter((x) => finished(x) && x.id !== w?.id), [d.workouts, w?.id]);
  const prs = useMemo(() => (w ? workoutPrs(w, earlier, d.phases) : []), [w, earlier, d.phases]);
  const next = w ? nextSet(w.exercises) : null;
  const at = next ? `${next.ex}-${next.set}` : '';
  // 다음 세트가 화면 밖이면 보이는 곳으로 옮긴다.
  useEffect(() => {
    const el = document.querySelector('[data-current]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 260) window.scrollBy({ top: r.top - window.innerHeight * 0.3, behavior: 'smooth' });
  }, [at]);
  useEffect(() => { if (!w) go('record', true); }, [w]);
  if (!w) return null;

  const routine = routineById(w.routineId);
  const nEx = next && w.exercises[next.ex];
  const nSet = nEx && next && nEx.sets[next.set];
  const nDef = nEx ? d.exerciseBy.get(nEx.exerciseId) : undefined;
  const isAttempt = (e?: SessionExercise | null) => !!e && e.plan?.weekType === 'test' && (e.exerciseId === 'squat' || e.exerciseId === 'bench') && workingSets(e)[0]?.plannedReps === 1;
  const blocked = isAttempt(nEx) && !nSet?.warmup && !safe;
  const undone = w.exercises.reduce((a, e) => a + workingSets(e).filter((s) => !s.done).length, 0);
  const doneCount = w.exercises.reduce((a, e) => a + workingSets(e).filter((s) => s.done).length, 0);

  const complete = async (ex: number, set: number, patch: Partial<SetLog> = {}) => {
    const e = w.exercises[ex];
    const name = d.exerciseBy.get(e.exerciseId)?.name ?? '';
    await completeSet(w.id, ex, set, name, patch);
    const lastSet = !e.sets[set].warmup && workingSets(e).filter((s) => !s.done).length === 1 && !e.sets[set].done;
    if (lastSet && e.plan?.role === 'main' && !isAttempt(e)) setRirFor(ex);
    if (patch.reps === 0 && isAttempt(e)) await patchExercise(w.id, ex, (x) => ({ ...x, sets: x.sets.filter((s) => s.done) }));
  };
  const end = async () => {
    if (!doneCount && !w.cardio) { const undo = await remove('workouts', w.id); await patchSettings({ rest: undefined }); toast('기록한 세트가 없어 저장하지 않음', undo); go('home', true); return; }
    await finishWorkout(w.id);
    go(`record/summary/${w.id}`, true);
  };

  return (
    <div className="pb-64">
      <header className="sticky top-0 z-20 flex h-16 items-center gap-1 border-b border-line bg-bg pr-3 pl-1">
        <IconButton label="운동을 켜 둔 채 나가기" onClick={() => go('home')}><ChevronLeft size={26} /></IconButton>
        <h1 className="flex-1 text-xl font-bold">{routine?.name ?? '운동'}</h1>
        <span className="num text-lg text-sub" aria-label="경과 시간">{elapsed}</span>
      </header>

      {w.exercises.map((e, i) => (
        <ExerciseBlock key={`${e.exerciseId}-${i}`} w={w} index={i} current={next?.ex === i ? next.set : null} safe={safe} setSafe={setSafe} attempt={isAttempt(e)}
          prs={prs.filter((p) => p.exerciseId === e.exerciseId)} earlier={earlier} askRir={rirFor === i}
          onComplete={(s) => void complete(i, s)} onEdit={(s) => setEdit({ ex: i, set: s })} onSwap={() => setSwap(i)} onPain={() => setPain(i)} onRirDone={() => setRirFor(null)} />
      ))}
      <div className="px-5 py-4"><Button className="w-full" onClick={() => setSwap('add')}><Plus size={18} />종목 추가</Button></div>

      {routine?.cardio && (
        <section className="border-t border-line px-5 py-6">
          <h2 className="text-lg font-bold">{CARDIO_KO[routine.cardio.type]}</h2>
          <p className="mt-1 mb-4 text-[15px] text-sub">웨이트 뒤 {routine.cardio.min === routine.cardio.max ? routine.cardio.min : `${routine.cardio.min}~${routine.cardio.max}`}분, 대화할 수 있는 속도</p>
          <Stepper label="유산소 시간" unit="분" step={5} value={w.cardio?.minutes ?? routine.cardio.min} onChange={(minutes) => void patchRow('workouts', w.id, (x) => ({ ...x, cardio: { type: routine.cardio!.type, ...x.cardio, minutes } }))} />
          <Button variant={w.cardio ? 'secondary' : 'primary'} className="mt-3 w-full" onClick={() => void patchRow('workouts', w.id, (x) => ({ ...x, cardio: x.cardio ? undefined : { type: routine.cardio!.type, minutes: routine.cardio!.min } }))}>
            {w.cardio ? <><Check size={18} />COMPLETE</> : '유산소 완료'}
          </Button>
        </section>
      )}
      {estimateMinutes(w.exercises) > 45 && undone > 3 && (
        <div className="px-5 pb-4">
          <Button variant="ghost" className="w-full text-sub" onClick={() => {
            const before = w.exercises;
            const cut = trimToMinutes(before, d.exerciseBy, estimateMinutes(before) - 10);
            void patchRow('workouts', w.id, (x) => ({ ...x, exercises: cut.exercises })).then(() => toast('보조 종목을 약 10분 줄임', async () => { await patchRow('workouts', w.id, (x) => ({ ...x, exercises: before })); }));
          }}>시간이 모자라면 보조 세트 줄이기</Button>
        </div>
      )}
      <div className="px-5 pb-6"><Button className="w-full" onClick={() => (undone ? setEnding(true) : void end())}>운동 끝내기</Button></div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[430px] border-t border-line bg-panel">
        {d.settings.rest && left != null && <RestBar rest={d.settings.rest} left={left} />}
        <div className="pb-safe px-5 pt-3">
          {nEx && nSet && next ? (
            <>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] text-sub">{nDef?.name}{nSet.warmup ? ' 워밍업' : ` ${nEx.sets.slice(0, next.set + 1).filter((s) => !s.warmup).length}/${workingSets(nEx).length}세트`}</p>
                  <button type="button" onClick={() => setEdit(next)} aria-label="다음 세트 중량과 횟수 바꾸기" className="num flex items-center gap-2 text-left text-[40px] leading-tight font-bold">
                    {nDef?.loadType === 'bodyweight' ? (nSet.weightKg ? `+${nSet.weightKg}kg` : '맨몸') : `${nSet.weightKg}kg`}<span className="text-2xl text-sub">×</span>{nSet.reps}
                    <Pencil size={18} className="text-sub" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                {isAttempt(nEx) && !nSet.warmup && <Button className="flex-1" disabled={blocked} onClick={() => void complete(next.ex, next.set, { reps: 0 })}>실패</Button>}
                <Button variant="primary" className="min-h-14 flex-[2] text-lg" disabled={blocked} onClick={() => void complete(next.ex, next.set)}><Check size={22} strokeWidth={3} />COMPLETE</Button>
              </div>
              {blocked && <p className="mt-2 text-sm text-warn">안전 확인을 켜야 측정할 수 있음</p>}
            </>
          ) : (
            <Button variant="primary" className="min-h-14 w-full text-lg" onClick={() => void end()}>운동 끝내기</Button>
          )}
        </div>
      </div>

      {edit && w.exercises[edit.ex]?.sets[edit.set] && (
        <SetEditor key={`${edit.ex}-${edit.set}`} w={w} at={edit} onClose={() => setEdit(null)} onComplete={(p) => { void complete(edit.ex, edit.set, p); setEdit(null); }} />
      )}
      <ExercisePicker open={swap !== null} onClose={() => setSwap(null)} first={typeof swap === 'number' ? alternatives(w.exercises[swap].exerciseId, d.exercises, d.profile.equipment, w.exercises.map((e) => e.exerciseId)) : []}
        onPick={(ex) => { void (swap === 'add' ? addExercise(d, w, ex) : swapExercise(d, w, swap as number, ex)); setSwap(null); }} />
      {pain !== null && <PainSheet w={w} index={pain} onClose={() => setPain(null)} onSwap={() => { setSwap(pain); setPain(null); }} />}
      <Sheet open={ending} title="운동 끝내기" onClose={() => setEnding(false)} footer={<><Button className="flex-1" onClick={() => setEnding(false)}>계속하기</Button><Button variant="primary" className="flex-1" onClick={() => void end()}>끝내기</Button></>}>
        <p className="pb-2">남은 {undone}세트는 하지 않은 것으로 저장함. 메인 종목에 남은 세트가 있으면 다음 중량을 정할 때 반복 미달로 계산함.</p>
      </Sheet>
    </div>
  );
}

function ExerciseBlock({ w, index, current, prs, earlier, askRir, attempt, safe, setSafe, onComplete, onEdit, onSwap, onPain, onRirDone }: {
  w: WorkoutLog; index: number; current: number | null; prs: { set: SetLog; kind: string }[]; earlier: WorkoutLog[]; askRir: boolean; attempt: boolean; safe: boolean; setSafe: (v: boolean) => void;
  onComplete: (s: number) => void; onEdit: (s: number) => void; onSwap: () => void; onPain: () => void; onRirDone: () => void;
}) {
  const d = useApp();
  const e = w.exercises[index];
  const ex = d.exerciseBy.get(e.exerciseId);
  const [open, setOpen] = useState(false);
  const [memo, setMemo] = useState<string | null>(null);
  const prev = useMemo(() => [...earlier].reverse().find((x) => x.exercises.some((y) => y.exerciseId === e.exerciseId))?.exercises.find((y) => y.exerciseId === e.exerciseId), [earlier, e.exerciseId]);
  const prevSets = prev ? workingSets(prev).filter((s) => s.done) : [];
  const groupFirst = e.groupId && w.exercises[index - 1]?.groupId !== e.groupId;
  const lastWork = [...e.sets].reverse().find((s) => !s.warmup);
  const span = e.pain ? painSpan([...earlier, w], e.exerciseId, w.date) : 0;
  const barKg = ex?.equipment.includes('smith') ? d.profile.smithBarKg : ex?.equipment.includes('barbell') ? d.profile.barWeightKg : null;
  const work = e.sets.find((s) => !s.warmup);
  let n = 0;
  return (
    <section className="border-t border-line px-5 pt-5 pb-4 first:border-t-0" aria-label={ex?.name}>
      {groupFirst && <p className="mb-2 text-sm font-semibold text-accent">묶음 세트: 번갈아 하고 둘 다 끝나면 휴식</p>}
      <div className="flex items-start">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-12 min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5 text-lg leading-snug font-bold">{ex?.name}<ChevronDown size={18} className={`text-sub transition-transform ${open ? 'rotate-180' : ''}`} /></span>
          <span className="num block text-sm text-sub">
            {[barKg != null && work && work.weightKg > barKg && `한쪽 원판 ${(work.weightKg - barKg) / 2}kg`, ex?.loadType === 'perHand' && '한쪽 무게', e.plan?.replaced && `${d.exerciseBy.get(e.plan.replaced)?.name} 대신`, e.plan?.rir != null && `예상 여유 ${e.plan.rir}회`].filter(Boolean).join(' · ')}
          </span>
        </button>
        <IconButton label={`${ex?.name} 통증 표시`} onClick={onPain} className={e.pain ? 'text-warn' : 'text-sub'}><HeartPulse size={20} /></IconButton>
        <IconButton label={`${ex?.name} 종목 바꾸기`} onClick={onSwap} className="text-sub"><ArrowLeftRight size={20} /></IconButton>
      </div>
      {ex?.memo && !open && <p className="mb-2 text-[15px]">{ex.memo}</p>}
      {open && ex && (
        <div className="mb-3 rounded-xl bg-panel p-4">
          {ex.cues.length > 0 && <ul className="space-y-1 text-[15px]">{ex.cues.map((c) => <li key={c}>{c}</li>)}</ul>}
          <button type="button" className="mt-2 flex min-h-12 w-full items-center gap-2 text-left text-[15px] text-sub" onClick={() => setMemo(ex.memo ?? '')}><Pencil size={16} />{ex.memo || '다음에도 보일 한 줄 메모'}</button>
        </div>
      )}
      {e.pain && (
        <p className="mb-3 flex gap-2 text-[15px] text-warn"><TriangleAlert size={18} className="mt-0.5 shrink-0" />
          {e.pain === 'sharp' ? '날카로운 통증: 이 종목은 오늘 여기까지' : '관절 통증: 중량을 올리지 않음. 다른 종목으로 바꿀 수 있음'}{span > 7 ? '. 1주 넘게 이어져 진료를 권함' : ''}
        </p>
      )}
      {attempt && (
        <div className="mb-3">
          <Toggle label="안전바를 걸었거나 보조자가 있음" sub="1RM 측정 전에 확인" checked={safe} onChange={setSafe} />
          <div className="mt-2 flex gap-2">
            <Button className="flex-1" onClick={() => void patchExercise(w.id, index, (x) => {
              const ok = [...x.sets].reverse().find((s) => s.done && !s.warmup && s.reps > 0);
              const k = x.sets.findIndex((s) => !s.done && !s.warmup);
              if (!ok || k < 0) return x;
              return { ...x, sets: x.sets.map((s, j) => (j < k ? s : { ...s, weightKg: ok.weightKg + 2.5 + (j - k) * 2.5, plannedWeightKg: ok.weightKg + 2.5 + (j - k) * 2.5 })) };
            })}>힘들면 +2.5kg만</Button>
            <Button className="flex-1" onClick={() => void patchExercise(w.id, index, (x) => ({ ...x, sets: x.sets.filter((s) => s.done) }))}>측정 종료</Button>
          </div>
        </div>
      )}
      <div className="num grid grid-cols-[2.5rem_1fr_4.5rem_3rem_3.5rem] items-center text-sm text-sub"><span>세트</span><span>지난번</span><span className="text-center">kg</span><span className="text-center">횟수</span><span className="text-center">완료</span></div>
      {e.sets.map((s, k) => {
        const idx = s.warmup ? -1 : n++;
        const last = idx >= 0 ? prevSets[idx] : undefined;
        const pr = prs.find((p) => p.set === s);
        const cur = current === k;
        return (
          <div key={k}>
            <div data-current={cur || undefined} className={`num grid grid-cols-[2.5rem_1fr_4.5rem_3rem_3.5rem] items-center rounded-lg ${cur ? 'bg-panel' : ''} ${s.done ? 'text-sub' : ''}`}>
              <span className={`pl-1 ${s.warmup ? 'text-sm text-sub' : 'font-semibold'}`}>{s.warmup ? '준비' : idx + 1}</span>
              <span className="text-[15px] text-sub">{last ? `${kgText(ex, last.weightKg)}×${last.reps}` : '-'}</span>
              <button type="button" className="col-span-2 grid min-h-12 grid-cols-[4.5rem_3rem] items-center text-center text-lg font-semibold active:opacity-60" onClick={() => onEdit(k)} aria-label={`${s.warmup ? '준비' : `${idx + 1}세트`} ${kgText(ex, s.weightKg)}kg ${s.reps}회 바꾸기`}>
                <span>{kgText(ex, s.weightKg)}</span><span>{s.reps}</span>
              </button>
              <button type="button" disabled={attempt && !s.warmup && !safe && !s.done} aria-pressed={s.done} aria-label={`${ex?.name} ${s.warmup ? '준비 ' : ''}${idx >= 0 ? `${idx + 1}세트 ` : ''}${s.done ? '완료 취소' : '완료'}`}
                onClick={() => (s.done ? void undoSet(w.id, index, k) : onComplete(k))} className="grid min-h-12 place-items-center disabled:opacity-30">
                <span className={`grid size-9 place-items-center rounded-lg ${s.done ? 'bg-raised text-accent' : 'border border-line text-sub'}`}><Check size={20} strokeWidth={3} /></span>
              </button>
            </div>
            {pr && <p className="flex items-center gap-1.5 pb-1 pl-11 text-sm font-semibold text-accent"><Trophy size={15} />최고 기록 {pr.kind === '1RM' ? '(예상 1RM)' : '(같은 중량 최다 반복)'}</p>}
          </div>
        );
      })}
      {(askRir || (lastWork?.done && e.plan?.role === 'main' && !attempt && lastWork.rir != null)) && lastWork && (
        <div className="mt-3 rounded-xl bg-panel p-4">
          <p className="mb-3 text-[15px]">마지막 세트에서 몇 번 더 할 수 있었나</p>
          <div className="flex gap-2">
            {[0, 1, 2, 3, 4].map((r) => (
              <button key={r} type="button" aria-pressed={lastWork.rir === r} className={`num min-h-12 flex-1 rounded-xl text-lg font-bold ${lastWork.rir === r ? 'bg-accent text-black' : 'bg-line'}`}
                onClick={() => { void patchSet(w.id, index, e.sets.lastIndexOf(lastWork), { rir: r }); onRirDone(); }}>{r === 4 ? '4+' : r}</button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-1 flex">
        <Button variant="ghost" className="px-2 text-[15px] text-sub" onClick={() => void patchExercise(w.id, index, (x) => {
          const l = [...x.sets].reverse().find((s) => !s.warmup);
          return { ...x, sets: [...x.sets, { weightKg: l?.weightKg ?? ex?.startKg ?? 0, reps: l?.reps ?? 10, plannedWeightKg: l?.plannedWeightKg, plannedReps: l?.plannedReps, done: false }] };
        })}><Plus size={16} />세트 추가</Button>
      </div>
      <Sheet open={memo !== null} title={`${ex?.name} 메모`} onClose={() => setMemo(null)} footer={<Button variant="primary" className="w-full" onClick={() => { if (ex) void save('exercises', { ...ex, memo: memo?.trim() || undefined }); setMemo(null); }}>저장</Button>}>
        <TextInput label="다음번에도 유지되는 한 줄" value={memo ?? ''} onChange={setMemo} />
      </Sheet>
    </section>
  );
}

function SetEditor({ w, at, onClose, onComplete }: { w: WorkoutLog; at: { ex: number; set: number }; onClose: () => void; onComplete: (p: Partial<SetLog>) => void }) {
  const { exerciseBy } = useApp();
  const e = w.exercises[at.ex];
  const s = e.sets[at.set];
  const ex = exerciseBy.get(e.exerciseId);
  const [kg, setKg] = useState(s.weightKg);
  const [reps, setReps] = useState(s.reps);
  const [depthOk, setDepth] = useState(s.depthOk !== false);
  const patch: Partial<SetLog> = { weightKg: kg, reps, ...(e.exerciseId === 'squat' && !s.warmup ? { depthOk } : {}) };
  const saveAll = async () => {
    // 바꾼 중량은 아직 하지 않은 뒤 세트에도 채워 둔다.
    await patchExercise(w.id, at.ex, (x) => ({ ...x, sets: x.sets.map((y, k) => (k === at.set ? { ...y, ...patch } : k > at.set && !y.done && !y.warmup && !s.warmup && kg !== s.weightKg ? { ...y, weightKg: kg } : y)) }));
    onClose();
  };
  return (
    <Sheet open title={`${ex?.name} ${s.warmup ? '워밍업' : ''}`} onClose={onClose} footer={
      <><Button className="flex-1" onClick={() => void saveAll()}>저장</Button>{!s.done && <Button variant="primary" className="flex-[2]" onClick={() => onComplete(patch)}><Check size={20} strokeWidth={3} />COMPLETE</Button>}</>
    }>
      <div className="space-y-5">
        <div><p className="mb-2 text-sm text-sub">{ex?.loadType === 'perHand' ? '한쪽 중량' : ex?.loadType === 'bodyweight' ? '추가 중량' : '중량'}</p><Stepper label="중량" unit="kg" step={ex?.loadType === 'perHand' ? ex.stepKg : 2.5} value={kg} onChange={setKg} /></div>
        <div><p className="mb-2 text-sm text-sub">횟수</p><Stepper label="횟수" unit="회" step={1} value={reps} onChange={(v) => setReps(Math.round(v))} /></div>
        {e.exerciseId === 'squat' && !s.warmup && <Toggle label="허벅지가 평행까지 내려감" sub="끄면 기록과 증량 계산에서 빠짐" checked={depthOk} onChange={setDepth} />}
        <Button variant="ghost" className="text-sub" onClick={() => {
          const before = e.sets;
          void patchExercise(w.id, at.ex, (x) => ({ ...x, sets: x.sets.filter((_, k) => k !== at.set) })).then(() => toast('세트를 삭제함', async () => { await patchExercise(w.id, at.ex, (x) => ({ ...x, sets: before })); }));
          onClose();
        }}><Trash2 size={18} />이 세트 삭제</Button>
      </div>
    </Sheet>
  );
}

function PainSheet({ w, index, onClose, onSwap }: { w: WorkoutLog; index: number; onClose: () => void; onSwap: () => void }) {
  const { exerciseBy } = useApp();
  const e = w.exercises[index];
  const set = (pain?: 'mild' | 'sharp') => patchExercise(w.id, index, (x) => ({ ...x, pain, sets: pain === 'sharp' ? x.sets.filter((s) => s.done) : x.sets }));
  return (
    <Sheet open title={`${exerciseBy.get(e.exerciseId)?.name} 통증`} onClose={onClose} footer={<Button className="w-full" onClick={onSwap}><ArrowLeftRight size={18} />다른 종목으로 바꾸기</Button>}>
      <div className="flex flex-wrap gap-2">
        <Chip active={!e.pain} onClick={() => void set()}>없음</Chip>
        <Chip active={e.pain === 'mild'} onClick={() => void set('mild')}>관절이 불편함</Chip>
        <Chip active={e.pain === 'sharp'} onClick={() => void set('sharp')}>날카로운 통증</Chip>
      </div>
      <div className="mt-4">
        {e.pain === 'sharp' ? <Notice tone="warn">이 종목은 바로 멈춤. 남은 세트는 지웠음. 1주 넘게 이어지면 진료를 권함</Notice>
          : e.pain === 'mild' ? <Notice tone="warn">이 종목은 중량을 올리지 않음. 통증이 없는 종목으로 바꿀 수 있음</Notice>
            : <p className="text-[15px] text-sub">통증은 계산값보다 우선함. 근육통이 아니라 관절이 아플 때 표시</p>}
      </div>
    </Sheet>
  );
}
