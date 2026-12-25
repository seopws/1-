import { useEffect, useState } from 'react';
import { deleteWorkout, mergeMaxTest, patchDay, savePref, saveWorkout, setTasks } from '../data/store';
import { addDays, formatKo, formatShort } from '../domain/date';
import { alternativesFor, EXERCISES, isAvailable, MUSCLE_KO } from '../domain/exercises';
import { CHARGE, stageOf } from '../domain/gauge';
import { buildSession, estimateMinutes, lastLog, REST_ACCESSORY, REST_MAIN, trimOrder, type PlannedExercise } from '../domain/program';
import { lastingPain, plannedMuscleSets } from '../domain/stats';
import { floorTo, nextAccessory, nextAttempt, warmupSets } from '../domain/strength';
import { TEMPLATES } from '../domain/templates';
import type { ExerciseId, ExerciseLog, WorkoutLog } from '../domain/types';
import { useApp, useNow } from '../ui/app-context';
import { Bar, Button, CheckRow, cx, Icon, Notice, PageTitle, Section, Segmented, Sheet, Stepper, toast, Toggle } from '../ui/kit';
import { kgText, rxText, setsText, weekLabel } from '../ui/labels';
import { useWakeLock } from '../ui/platform';
import { startRest, stopRest } from '../ui/rest-timer';

export function Workout() {
  const { s, today, week } = useApp();
  const mine = s.workouts.filter((w) => w.date === today);
  const active = mine.find((w) => !w.finishedAt);
  if (active) return <Active w={active} />;
  const done = mine.find((w) => w.finishedAt);
  if (done) return <Finished w={done} />;
  const id = week?.byDate[today] ?? week?.next?.templateId;
  if (!id) {
    return (
      <>
        <PageTitle>운동</PageTitle>
        <Section title={week ? '이번 주 운동을 모두 마쳤습니다' : '아직 계획한 운동이 없습니다'}>
          <p className="text-sub">{week ? '월요일에 다음 주를 시작합니다. 오늘은 가볍게 걷기만 하세요.' : '계획이 시작되면 오늘 할 종목과 중량이 여기에 나옵니다.'}</p>
        </Section>
        <HistoryLink />
      </>
    );
  }
  return <Preview templateId={id} />;
}

const HistoryLink = () => (
  <Section><a href="#/history" className="flex min-h-12 items-center justify-between font-semibold">지난 운동 기록<Icon name="next" size={20} /></a></Section>
);

// ───────────────────────── 시작 전

function Preview({ templateId }: { templateId: WorkoutLog['templateId'] }) {
  const { s, today, ctx, week } = useApp();
  const [cut, setCut] = useState(false);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [safe, setSafe] = useState<string[]>([]);
  if (!ctx) return null;
  const session = buildSession(s, ctx, templateId, today, { cutAccessory: cut });
  const kept = session.exercises.filter((_, i) => !skipped.includes(i));
  const minutes = estimateMinutes(kept);
  const slept = s.dailyLogs.find((d) => d.date === today)?.sleepHours;
  const testing = session.exercises.some((x) => x.test && x.exerciseId !== 'pullup');
  const checks = ['안전바 높이를 맞췄거나 보조자가 있다', '관절 통증이 없고 준비 운동을 마쳤다'];
  const blocked = testing && safe.length < checks.length;
  const trim = trimOrder(session.exercises, ctx.pos.phase.kind).find((i) => !skipped.includes(i));

  const start = () => {
    void patchDay(today, { postponed: false });
    void saveWorkout({ id: `${today}-${templateId}`, date: today, templateId, startedAt: Date.now(), exercises: kept.map((x) => toLog(x, attemptStart(x))) });
  };
  const attemptStart = (x: PlannedExercise) => (x.test && x.exerciseId !== 'pullup' ? firstAttempt(x.exerciseId, s.workouts.filter((w) => w.date >= addDays(today, -28)), ctx.base[x.exerciseId as 'squat' | 'bench']) : undefined);

  return (
    <>
      <PageTitle sub={weekLabel(ctx)}>{session.name}</PageTitle>
      {week?.byDate[today] !== templateId && <Notice>오늘은 쉬는 날로 잡혀 있습니다. 다음 운동을 당겨서 합니다.</Notice>}
      {slept !== undefined && slept < 6 && !ctx.exam && (
        <Notice action={<Toggle on={cut} onChange={setCut}>한 세트씩 줄이기</Toggle>}>{slept}시간 잤습니다. 보조 종목을 한 세트씩 줄이는 편이 좋습니다.</Notice>
      )}
      {ctx.exam && <Notice>시험 주라 앞 세 종목만 40분 안에 끝냅니다. 빠진 운동은 보충하지 않습니다.</Notice>}
      {minutes > 80 && trim !== undefined && (
        <Notice action={<Button variant="primary" onClick={() => setSkipped([...skipped, trim])}>{EXERCISES[session.exercises[trim]!.exerciseId].name} 빼기</Button>}>예상 시간이 {minutes}분입니다. 80분을 넘으면 끝 종목부터 줄입니다.</Notice>
      )}

      <Section title="오늘 종목" action={<span className="text-sub">약 {minutes}분</span>}>
        <ul className="divide-y divide-line">
          {session.exercises.map((x, i) => {
            const last = lastLog(s, x.exerciseId, today);
            const ex = EXERCISES[x.exerciseId];
            if (skipped.includes(i)) return null;
            return (
              <li key={i} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{ex.name}{x.superset && <span className="text-sub"> · 묶음</span>}</span>
                  <span className={cx('text-right font-extrabold', x.role === 'main' && 'text-2xl')}>{rxText(x)}</span>
                </div>
                <p className="text-sm text-sub">
                  {last ? `지난번 ${formatShort(last.date)}: ${setsText(last.log.sets, ex.perSide)}` : x.estimated ? '추정 시작 중량입니다. 첫 세트에서 맞게 고치세요.' : '첫 기록'}
                </p>
                {x.raised && <p className="text-sm font-semibold text-accent">지난번 모든 세트를 2회씩 더 해서 {ex.step}kg 올렸습니다.</p>}
                {x.heldByPain && <p className="text-sm text-danger">지난번 통증이 있어 중량을 올리지 않습니다.</p>}
                {x.exerciseId !== x.plannedId && isAvailable(x.plannedId, s.profile.equipment) && <p className="text-sm text-sub">{EXERCISES[x.plannedId].name} 대신</p>}
              </li>
            );
          })}
        </ul>
        {session.cardio && <p className="mt-2 border-t border-line pt-3">웨이트 뒤에 {session.cardio.type === 'run' ? '러닝' : '천국의 계단'} {session.cardio.min === session.cardio.max ? session.cardio.min : `${session.cardio.min}~${session.cardio.max}`}분</p>}
      </Section>

      {templateId === 's-d' && <WhyD growth={ctx.cycle?.cycle.kind === 'muscle'} />}

      {testing && (
        <Section title="측정 전 확인">
          <p className="text-sub">두 가지를 확인해야 시작할 수 있습니다.</p>
          {checks.map((c) => <CheckRow key={c} label={c} on={safe.includes(c)} onChange={(v) => setSafe(v ? [...safe, c] : safe.filter((x) => x !== c))} />)}
        </Section>
      )}
      <Section title="준비물"><p>물, 기구 닦는 수건, 얼굴 닦는 수건(따로), 갈아입을 옷</p></Section>
      <HistoryLink />
      <div className="above-nav sticky z-10 bg-page/95 px-5 py-3">
        <Button variant="primary" big className="w-full" disabled={blocked} onClick={start}>{blocked ? '확인 항목을 먼저 체크하세요' : '시작'}</Button>
      </div>
    </>
  );
}

/** 근육을 키우려면 부위마다 주 10세트 이상이 유리하다. 네 번째 운동이 채우는 만큼을 보여준다. */
function WhyD({ growth }: { growth: boolean }) {
  const three = plannedMuscleSets(['s-a', 's-b', 's-c'], { growth });
  const four = plannedMuscleSets(['s-a', 's-b', 's-c', 's-d'], { growth });
  return (
    <Section title="네 번째 운동을 하면">
      <p className="mb-2 text-sub">안 해도 이번 주는 100%입니다. 하면 윗가슴과 팔이 주 10세트에 가까워집니다.</p>
      <table className="w-full">
        <thead><tr className="text-left text-sm text-sub"><th className="font-normal">주간 세트</th><th className="text-right font-normal">3회</th><th className="text-right font-normal">4회</th></tr></thead>
        <tbody>{(['upperChest', 'chest', 'sideDelt', 'back', 'biceps', 'triceps', 'quads', 'hams'] as const).map((m) => <tr key={m} className="border-t border-line"><td className="py-2">{MUSCLE_KO[m]}</td><td className="py-2 text-right text-sub">{three[m]}</td><td className="py-2 text-right font-semibold">{four[m]}</td></tr>)}</tbody>
      </table>
    </Section>
  );
}

/** 최근 4주 안에 성공한 가장 무거운 메인 세트보다 5kg 무겁게. 기록이 없으면 기준값의 90% */
function firstAttempt(id: ExerciseId, workouts: readonly WorkoutLog[], base: number): number {
  const best = Math.max(0, ...workouts.flatMap((w) => w.exercises)
    .filter((x) => x.exerciseId === id && x.role === 'main' && x.target?.weightKg)
    .flatMap((x) => x.sets.filter((t) => t.done && t.depthOk !== false && t.reps >= x.target!.reps).map((t) => t.weightKg)));
  return best ? best + 5 : floorTo(base * 0.9);
}

function toLog(x: PlannedExercise, attemptKg?: number): ExerciseLog {
  const kg = attemptKg ?? x.weightKg ?? 0;
  return {
    exerciseId: x.exerciseId, plannedId: x.plannedId, role: x.role, superset: x.superset,
    target: { sets: x.sets, reps: x.reps, weightKg: x.test ? null : x.weightKg },
    sets: Array.from({ length: x.sets }, () => ({ weightKg: kg, reps: x.reps, done: false })),
  };
}

// ───────────────────────── 운동 중

/** 통증으로 멈춘 종목은 남은 세트가 없어도 끝난 것으로 본다. */
const finishedEx = (x: ExerciseLog) => (x.sets.length > 0 || !!x.pain) && x.sets.every((t) => t.done);

/** 묶음이면 두 종목을 번갈아, 아니면 순서대로 */
function nextIndex(list: readonly ExerciseLog[], supersets: readonly (string | undefined)[], cur: number): number {
  const group = supersets[cur];
  if (group) {
    const mates = list.map((_, i) => i).filter((i) => supersets[i] === group && !finishedEx(list[i]!));
    if (mates.length) return mates.sort((a, b) => list[a]!.sets.filter((t) => t.done).length - list[b]!.sets.filter((t) => t.done).length || a - b)[0]!;
  }
  if (!finishedEx(list[cur]!)) return cur;
  const after = list.findIndex((x, i) => i > cur && !finishedEx(x));
  return after >= 0 ? after : Math.max(0, list.findIndex((x) => !finishedEx(x)));
}

/** 시작하거나 끝낸 뒤에는 화면 맨 위의 중량과 결과부터 보인다. */
const toTop = () => { window.scrollTo(0, 0); };

function Active({ w }: { w: WorkoutLog }) {
  useEffect(toTop, []);
  const { s, today, ctx } = useApp();
  const supersets = w.exercises.map((x) => x.superset);
  const [cur, setCur] = useState(() => Math.max(0, w.exercises.findIndex((x) => !finishedEx(x))));
  const [sheet, setSheet] = useState<'swap' | 'pain' | 'finish' | null>(null);
  const now = useNow(30_000).getTime();
  useWakeLock(true);

  const i = Math.min(cur, w.exercises.length - 1);
  const x = w.exercises[i]!;
  const ex = EXERCISES[x.exerciseId];
  const setIdx = x.sets.findIndex((t) => !t.done);
  const allDone = w.exercises.every(finishedEx);
  const isTest = x.target?.weightKg === null && x.role === 'main';
  const last = lastLog(s, x.exerciseId, today);
  const update = (exercises: ExerciseLog[]) => saveWorkout({ ...w, exercises });
  const replace = (next: ExerciseLog, at = i) => w.exercises.map((o, k) => (k === at ? next : o));

  const elapsed = Math.round((now - (w.startedAt ?? now)) / 60_000);
  const left = estimateMinutes(w.exercises.map((o, k) => ({ sets: o.sets.filter((t) => !t.done).length, restSec: o.role === 'accessory' ? REST_ACCESSORY : REST_MAIN, superset: supersets[k] })).filter((o) => o.sets > 0)) - (elapsed > 5 ? 8 : 0);
  const late = !allDone && elapsed + left > 80;
  const trim = late ? trimOrder(w.exercises.map((o) => ({ ...o, role: o.role ?? 'accessory' }) as unknown as PlannedExercise), ctx?.pos.phase.kind ?? 'semester').find((k) => !w.exercises[k]!.sets.some((t) => t.done)) : undefined;

  const completeSet = (patch: Partial<ExerciseLog['sets'][number]>) => {
    if (setIdx < 0) return;
    const sets = x.sets.map((t, k) => (k === setIdx ? { ...t, ...patch, done: true } : k > setIdx && !t.done ? { ...t, weightKg: patch.weightKg ?? t.weightKg } : t));
    const list = replace({ ...x, sets });
    void update(list);
    const to = nextIndex(list, supersets, i);
    const pairFirst = supersets[i] && to !== i && supersets[to] === supersets[i] && list[to]!.sets.filter((t) => t.done).length < sets.filter((t) => t.done).length;
    if (!pairFirst && !list.every(finishedEx)) startRest(x.role === 'accessory' ? REST_ACCESSORY : REST_MAIN);
    setCur(to);
  };

  const finish = async () => {
    stopRest();
    await saveWorkout({ ...w, exercises: w.exercises.filter((o) => o.pain || o.sets.some((t) => t.done)).map((o) => ({ ...o, sets: o.sets.filter((t) => t.done) })), finishedAt: Date.now() });
  };

  return (
    <>
      <header className="flex items-center justify-between px-5 pt-3">
        <h1 className="text-xl font-extrabold">{TEMPLATES[w.templateId].name}</h1>
        <span className="text-sub">{elapsed}분째{!allDone && `, 약 ${left}분 남음`}</span>
      </header>

      {trim !== undefined && (
        <Notice action={<Button variant="primary" onClick={() => { void update(w.exercises.filter((_, k) => k !== trim)); setCur(0); }}>{EXERCISES[w.exercises[trim]!.exerciseId].name} 빼기</Button>}>이대로면 80분을 넘깁니다. 끝 종목부터 줄이세요.</Notice>
      )}

      <section className="bg-surface px-5 pb-5 pt-4 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold">{ex.name}</h2>
            <p className="text-sub">{isTest ? (x.exerciseId === 'pullup' ? '한 번에 할 수 있는 만큼' : '1회 최대 측정') : `목표 ${kgText(x.target?.weightKg ?? 0, ex.perSide)} ${x.target?.sets}×${x.target?.reps}`}</p>
          </div>
          {supersets[i] && <span className="shrink-0 rounded-lg bg-track px-3 py-1 font-semibold">묶음</span>}
        </div>
        <p className="mt-1 text-sub">{last ? `지난번 ${setsText(last.log.sets, ex.perSide)}` : '첫 기록입니다'}</p>
        {x.pain && <p role="alert" className="mt-2 rounded-xl bg-danger-wash p-3 text-danger">{x.pain === 'sharp' ? '날카로운 통증입니다. 이 종목을 바로 멈추세요.' : '통증을 표시했습니다. 다음번에 중량을 올리지 않습니다.'}{lastingPain([...s.workouts], x.exerciseId) && ' 통증이 1주 넘게 이어지고 있습니다. 진료를 받아 보세요.'}</p>}

        {isTest && x.exerciseId !== 'pullup'
          ? <MaxAttempt key={i} x={x} onChange={(next) => void update(replace(next))} onDone={(best) => {
              if (best) void mergeMaxTest(today, x.exerciseId === 'squat' ? { squatKg: best } : { benchKg: best });
              setCur(nextIndex(replace({ ...x, sets: x.sets.map((t) => ({ ...t, done: true })) }), supersets, i));
            }} />
          : x.pain === 'sharp' && setIdx >= 0
            ? <div className="mt-5 grid gap-2">
                <Button big variant="primary" onClick={() => setSheet('swap')}>다른 종목으로 바꾸기</Button>
                <Button big onClick={() => {
                  const list = replace({ ...x, sets: x.sets.filter((t) => t.done) });
                  stopRest();
                  void update(list);
                  setCur(nextIndex(list, supersets, i));
                }}>이 종목 그만하고 다음으로</Button>
              </div>
          : setIdx >= 0
            ? <SetEditor key={`${i}-${setIdx}-${x.exerciseId}`} x={x} setIdx={setIdx} test={isTest} onComplete={(p) => {
                if (isTest) void mergeMaxTest(today, { pullupReps: p.reps });
                completeSet(p);
              }} />
            : <p className="py-8 text-center text-lg font-semibold">이 종목을 마쳤습니다</p>}

        <div className="mt-4 flex gap-2">
          <Button className="flex-1" onClick={() => setSheet('swap')}>종목 교체</Button>
          <Button className="flex-1" onClick={() => setSheet('pain')}>통증</Button>
          {!isTest && <Button className="flex-1" onClick={() => void update(replace({ ...x, sets: [...x.sets, { ...x.sets[x.sets.length - 1]!, done: false }] }))}>세트 추가</Button>}
        </div>
        {ex.tip && <p className="mt-4 text-sub">{ex.tip}</p>}
        {x.role === 'main' && x.target?.weightKg ? setIdx === 0 && <p className="mt-3 text-sub">준비 세트: {warmupSets(x.target.weightKg).map((t) => `${t.weightKg}kg ${t.reps}회`).join(', ')}</p> : null}
      </section>

      <Section title="전체 종목">
        <ol className="divide-y divide-line">
          {w.exercises.map((o, k) => (
            <li key={k}>
              <button type="button" onClick={() => { setCur(k); toTop(); }} aria-current={k === i} className="flex min-h-14 w-full items-center justify-between gap-3 text-left">
                <span className={cx(k === i && 'font-extrabold')}>{EXERCISES[o.exerciseId].name}<span className="block text-sm font-normal text-sub">{setsText(o.sets, EXERCISES[o.exerciseId].perSide)}</span></span>
                <span className="flex shrink-0 gap-1" aria-label={`${o.sets.filter((t) => t.done).length}/${o.sets.length} 세트`}>
                  {o.sets.map((t, n) => <span key={n} className={cx('h-5 w-2 rounded-sm', t.done ? 'bg-accent' : 'bg-track')} />)}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {x.sets.some((t) => t.done) && <Button className="mt-3" onClick={() => {
          const k = x.sets.map((t) => t.done).lastIndexOf(true);
          void update(replace({ ...x, sets: x.sets.map((t, n) => (n === k ? { ...t, done: false } : t)) }));
        }}>{ex.name} 마지막 세트 고치기</Button>}
      </Section>

      <div className="px-5 pb-4">
        <Button variant={allDone ? 'primary' : 'plain'} big className="w-full" onClick={() => (allDone ? void finish() : setSheet('finish'))}>운동 끝내기</Button>
      </div>

      <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} title="여기서 끝낼까요?">
        <p className="text-sub">지금까지 한 세트만 저장합니다. 남은 종목은 다음에 이 운동을 할 때 다시 나옵니다.</p>
        <div className="mt-4 grid gap-2">
          <Button variant="primary" big disabled={!w.exercises.some((o) => o.sets.some((t) => t.done))} onClick={() => void finish()}>끝내고 저장</Button>
          <Button onClick={() => { stopRest(); void deleteWorkout(w.id); }}>저장하지 않고 취소</Button>
        </div>
      </Sheet>
      <Sheet open={sheet === 'swap'} onClose={() => setSheet(null)} title={`${ex.name} 대신`}>
        <Swap x={x} used={w.exercises.map((o) => o.exerciseId)} onPick={(next, always) => {
          // 통증 때문에 바꾸면 원래 종목의 통증 기록을 남기고 그 뒤에 새 종목을 넣는다.
          const list = x.pain ? w.exercises.flatMap((o, k) => (k === i ? [{ ...x, sets: x.sets.filter((t) => t.done) }, next] : [o])) : replace(next);
          void update(list);
          if (x.pain) setCur(i + 1);
          if (always) void savePref({ exerciseId: x.plannedId ?? x.exerciseId, swapTo: next.exerciseId });
          setSheet(null);
        }} />
      </Sheet>
      <Sheet open={sheet === 'pain'} onClose={() => setSheet(null)} title="관절 통증">
        <div className="grid gap-2">
          <Button big onClick={() => { void update(replace({ ...x, pain: 'mild' })); setSheet('swap'); }}>뻐근하거나 약한 통증</Button>
          <Button big variant="danger" onClick={() => { void update(replace({ ...x, pain: 'sharp' })); setSheet('swap'); }}>날카로운 통증</Button>
          {x.pain && <Button onClick={() => { void update(replace({ ...x, pain: undefined })); setSheet(null); }}>표시 지우기</Button>}
        </div>
        <p className="mt-4 text-sub">날카로운 통증이면 그 종목을 바로 멈추세요. 1주 넘게 이어지면 진료를 받으세요.</p>
      </Sheet>
    </>
  );
}

function SetEditor({ x, setIdx, test, onComplete }: { x: ExerciseLog; setIdx: number; test: boolean; onComplete: (p: { weightKg: number; reps: number; rir?: number; depthOk?: boolean }) => void }) {
  const t = x.sets[setIdx]!;
  const ex = EXERCISES[x.exerciseId];
  const prev = x.sets[setIdx - 1];
  const [kg, setKg] = useState(prev?.done ? prev.weightKg : t.weightKg);
  const [reps, setReps] = useState(t.reps);
  const [rir, setRir] = useState(2);
  const squat = x.exerciseId === 'squat' || x.exerciseId === 'smithSquat';
  const weighted = ex.startKg !== null || (x.exerciseId === 'pullup' && kg > 0) || x.exerciseId === 'dips';
  const out = { weightKg: kg, reps, rir: test ? 0 : rir };
  return (
    <div className="mt-5">
      <p className="mb-3 text-center font-semibold">{test ? '측정' : `${setIdx + 1} / ${x.sets.length} 세트`}</p>
      <div className="space-y-4">
        {weighted && <Stepper big label="중량" unit="kg" step={2.5} max={400} value={kg} onChange={setKg} />}
        <Stepper big label="반복" unit="회" step={1} min={0} max={60} value={reps} onChange={setReps} />
        {!test && (
          <div>
            <p className="mb-1 text-sub">몇 회 더 할 수 있었나요?</p>
            <Segmented label="남은 횟수" value={rir} onChange={setRir} options={[{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3 이상' }]} />
          </div>
        )}
      </div>
      {squat ? (
        <div className="mt-5 grid grid-cols-[1fr_2fr] gap-2">
          <Button big className="!px-2 !text-base" onClick={() => onComplete({ ...out, depthOk: false })}>얕았음</Button>
          <Button big variant="primary" onClick={() => onComplete({ ...out, depthOk: true })}>수평까지 앉음, 완료</Button>
        </div>
      ) : (
        <Button big variant="primary" className="mt-5 w-full" onClick={() => onComplete(out)}>세트 완료</Button>
      )}
    </div>
  );
}

/** 성공하면 5kg, 힘들었으면 2.5kg 올리고, 실패하면 끝낸다. */
function MaxAttempt({ x, onChange, onDone }: { x: ExerciseLog; onChange: (x: ExerciseLog) => void; onDone: (best: number | null) => void }) {
  const done = x.sets.filter((t) => t.done);
  const good = done.filter((t) => t.reps >= 1).map((t) => t.weightKg);
  const best = good.length ? Math.max(...good) : null;
  const open = x.sets.find((t) => !t.done);
  const [kg, setKg] = useState(open?.weightKg ?? 0);
  if (!open) return <p className="py-8 text-center text-2xl font-extrabold">{best ? `측정 완료: ${best}kg` : '오늘은 성공한 중량이 없습니다'}</p>;

  const record = (outcome: 'easy' | 'hard' | 'fail') => {
    const attempt = { weightKg: kg, reps: outcome === 'fail' ? 0 : 1, rir: outcome === 'easy' ? 1 : 0, depthOk: x.exerciseId === 'squat' ? outcome !== 'fail' : undefined, done: true };
    const next = nextAttempt(kg, outcome);
    if (next === null) {
      onChange({ ...x, sets: [...done, attempt] });
      onDone(best);
      return;
    }
    onChange({ ...x, sets: [...done, attempt, { weightKg: next, reps: 1, done: false }] });
    setKg(next);
    startRest(REST_MAIN);
  };
  return (
    <div className="mt-5 space-y-4">
      <p className="text-center font-semibold">{done.length + 1}번째 시도{best && `, 최고 ${best}kg`}</p>
      <Stepper big label="시도 중량" unit="kg" step={2.5} max={400} value={kg} onChange={setKg} />
      {done.length === 0 && <p className="text-sub">준비 세트: {warmupSets(kg).map((t) => `${t.weightKg}kg ${t.reps}회`).join(', ')}, {floorTo(kg * 0.9)}kg 1회</p>}
      <div className="grid gap-2">
        <Button big variant="primary" onClick={() => record('easy')}>성공 (다음 {kg + 5}kg)</Button>
        <Button big onClick={() => record('hard')}>힘들게 성공 (다음 {kg + 2.5}kg)</Button>
        <Button big onClick={() => record('fail')}>실패, 측정 끝내기</Button>
        {best !== null && <Button onClick={() => { onChange({ ...x, sets: done }); onDone(best); }}>{best}kg으로 여기서 끝내기</Button>}
      </div>
    </div>
  );
}

function Swap({ x, used, onPick }: { x: ExerciseLog; used: ExerciseId[]; onPick: (next: ExerciseLog, always: boolean) => void }) {
  const { s, today } = useApp();
  const [always, setAlways] = useState(false);
  const planned = x.plannedId ?? x.exerciseId;
  const list = [...new Set([...(planned !== x.exerciseId ? [planned] : []), ...alternativesFor(x.exerciseId, s.profile.equipment, used)])].filter((id) => id !== x.exerciseId);
  const done = x.sets.filter((t) => t.done);
  if (!list.length) return <p className="text-sub">지금 있는 기구로 바꿀 종목이 없습니다. 통증이 있으면 이 종목을 건너뛰고 다음 종목으로 넘어가세요.</p>;
  if (done.length && !x.pain) return <p className="text-sub">이미 기록한 세트가 있습니다. 바꾸려면 먼저 ‘마지막 세트 고치기’로 세트를 되돌려 주세요. 통증 때문이라면 ‘통증’을 먼저 누르세요.</p>;
  const left = x.sets.filter((t) => !t.done);
  return (
    <div>
      <ul className="divide-y divide-line">
        {list.map((id) => {
          const ex = EXERCISES[id];
          const next = nextAccessory(lastLog(s, id, today)?.log, ex.step, s.prefs.find((p) => p.exerciseId === id)?.startKg ?? ex.startKg ?? 0);
          return (
            <li key={id}>
              <button type="button" className="flex min-h-16 w-full items-center justify-between gap-3 text-left" onClick={() => onPick({
                exerciseId: id, plannedId: planned, role: 'accessory', superset: x.superset, target: { sets: left.length, reps: x.target?.reps ?? 10, weightKg: next.weightKg },
                sets: left.map((t) => ({ weightKg: next.weightKg, reps: x.target?.reps ?? t.reps, done: false })),
              }, always)}>
                <span className="font-semibold">{ex.name}</span><span className="text-sub">{kgText(next.weightKg, ex.perSide)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {x.role === 'accessory' && <CheckRow on={always} onChange={setAlways} label="앞으로도 이 종목으로" note="세트 수는 그대로 둡니다" />}
    </div>
  );
}

// ───────────────────────── 끝난 뒤

function Finished({ w }: { w: WorkoutLog }) {
  useEffect(toTop, []);
  const { s, today, gauge: g } = useApp();
  const t = TEMPLATES[w.templateId];
  const log = s.dailyLogs.find((d) => d.date === today);
  const done = (id: string) => !!log?.doneTaskIds.includes(id);
  const [minutes, setMinutes] = useState(w.cardio?.minutes ?? t.cardio?.min ?? 20);
  const [km, setKm] = useState(w.cardio?.distanceKm ?? 0);
  const sets = w.exercises.reduce((n, x) => n + x.sets.length, 0);
  const took = w.startedAt && w.finishedAt ? Math.round((w.finishedAt - w.startedAt) / 60_000) : null;
  return (
    <>
      <PageTitle sub={formatKo(w.date)}>{t.name} 완료</PageTitle>
      <Section>
        <p className="font-semibold text-sub">테스토스테론 게이지</p>
        <p className="mt-1 flex items-baseline gap-3"><span className="text-6xl font-extrabold leading-none">{g.level}</span><span className="text-lg font-semibold">{stageOf(g.level)}</span><span className="text-lg font-semibold text-accent">운동 +{CHARGE.workout}</span></p>
        <div className="mt-4"><Bar label="테스토스테론 게이지" pct={g.level} /></div>
        <p className="mt-3 text-sub">{sets}세트{took !== null && `, ${took}분`}</p>
      </Section>
      <Section title="마무리">
        <CheckRow on={done('after-wash')} label="10분 안에 세안이나 샤워" note="얼굴 수건은 기구 닦는 수건과 따로" onChange={(v) => void setTasks(today, ['after-wash'], v)} />
        {done('after-wash') && <CheckRow on={done('pm-cleanse')} label="이 세안을 저녁 세안으로 처리" onChange={(v) => void setTasks(today, ['pm-cleanse'], v)} />}
      </Section>
      {t.cardio && (
        <Section title={t.cardio.type === 'run' ? '러닝' : '천국의 계단'} action={w.cardio && <span className="flex items-center gap-1 font-semibold text-accent"><Icon name="check" size={20} />기록함</span>}>
          <p className="mb-3 text-sub">{t.cardio.min === t.cardio.max ? t.cardio.min : `${t.cardio.min}~${t.cardio.max}`}분, {t.cardio.note}</p>
          <div className="space-y-3">
            <Stepper label="유산소 시간" unit="분" step={5} min={5} max={180} value={minutes} onChange={setMinutes} />
            {t.cardio.type === 'run' && <Stepper label="거리" unit="km" step={0.5} max={50} value={km} onChange={setKm} />}
          </div>
          <Button variant="primary" className="mt-4 w-full" onClick={() => { void saveWorkout({ ...w, cardio: { type: t.cardio!.type, minutes, distanceKm: km || undefined } }); toast('유산소를 기록했습니다'); }}>{w.cardio ? '다시 저장' : '유산소 저장'}</Button>
        </Section>
      )}
      <Section title="오늘 기록">
        <SetTable w={w} />
        <Button className="mt-3" onClick={() => void saveWorkout({ ...w, finishedAt: undefined })}>다시 열어 고치기</Button>
      </Section>
      <HistoryLink />
    </>
  );
}

export function SetTable({ w }: { w: WorkoutLog }) {
  return (
    <ul className="divide-y divide-line">
      {w.exercises.map((x, i) => (
        <li key={i} className="flex justify-between gap-4 py-2"><span>{EXERCISES[x.exerciseId].name}{x.pain && <span className="text-danger"> · 통증</span>}</span><span className="text-right text-sub">{setsText(x.sets, EXERCISES[x.exerciseId].perSide)}</span></li>
      ))}
    </ul>
  );
}
