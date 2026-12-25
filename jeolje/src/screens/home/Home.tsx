import { Check, ChevronRight, Pause, Play, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DailySheet, type DailyField } from '@/components/DailyInputs';
import { SafetyBanner } from '@/components/Safety';
import { toast } from '@/components/toast';
import { Button, IconButton, Notice, Row, ScreenTitle, Section, Sheet } from '@/components/ui';
import { useGlide } from '@/components/useGlide';
import { routineById } from '@/data/routines';
import { patchDaily, patchSettings, saveMany, setTask, useKeys } from '@/db/storage';
import { bodySeries, muscleIfDone } from '@/domain/body';
import { addDays, datesBetween, diffDays, fmtShort, logicalDate, mondayOf } from '@/domain/date';
import { DAILY_DROP, easiest, gaugeSeries, gaugeState, tomorrow, type TaskId } from '@/domain/gauge';
import { dietPlan, slotPlan, sumIntake } from '@/domain/nutrition';
import { dueReport } from '@/domain/report';
import { phaseAt, weekIndexOf } from '@/domain/roadmap';
import { buildSession, dayPlan, doneOn } from '@/domain/schedule';
import { isPhotoDay } from '@/domain/skin';
import { useCalc } from '@/state/derived';
import { makeLog, type Target } from '@/state/food';
import { currentPause, endPause, pauseUntil, startPause } from '@/state/pause';
import { useReviewWeek } from '@/state/review';
import { go } from '@/state/router';
import { activeWorkout, startWorkout } from '@/state/workout';
import { FoodSheet, signed } from '../food/FoodSheet';
import { setText } from '../record/WorkoutPanel';
import { Before } from './Before';

export function Home() {
  const d = useCalc();
  const phase = phaseAt(d.phases, d.today);
  if (d.today < d.phases[0].startDate) return <Before />;
  if (!phase) return <><ScreenTitle title="홈" sub={fmtShort(d.today)} /><Due /><Section><Notice action={<Button onClick={() => go('stats')}>1년 변화 보기</Button>}>14개월 계획을 모두 마침. 이어서 하려면 메뉴의 로드맵에서 구간을 늘리기</Notice></Section></>;
  return <Active key={d.today} />;
}

function Active() {
  const d = useCalc();
  const { today, settings } = d;
  const phase = phaseAt(d.phases, today)!;
  const week = weekIndexOf(phase, today);
  const [food, setFood] = useState<Target | null>(null);
  const [field, setField] = useState<DailyField | null>(null);
  const [pausing, setPausing] = useState(false);
  const pause = currentPause(d.pauses, today);
  const day = useMemo(() => gaugeSeries(d, d.start, today).at(-1)!, [d, today]);
  const ahead = useMemo(() => tomorrow(d, day), [d, day]);
  const plan = useMemo(() => dayPlan(d, today), [d, today]);
  const easy = !pause && day.close < 20 ? easiest(day.charge) : null;
  const openFood = () => setFood({ date: today, kind: 'extra' });
  const act: Record<TaskId, () => void> = {
    skin_am: () => void setTask(today, 'skin_am', true), skin_pm: () => void setTask(today, 'skin_pm', true), sleep: () => setField('sleep'),
    protein: () => go('record/diet'), kcal: () => go('record/diet'), workout: () => go('record/workout'),
  };
  return (
    <>
      <ScreenTitle title={fmtShort(today)} sub={<span className="num">{phase.name} {week + 1}주차 / {phase.weeks}주{plan.ctx?.plan.label ? `, ${plan.ctx.plan.label}` : ''}</span>}
        right={<IconButton label={pause ? '멈춤 끝내기' : '멈춤'} className={pause ? 'text-accent' : 'text-sub'} onClick={() => setPausing(true)}>{pause ? <Play size={22} /> : <Pause size={22} />}</IconButton>} />
      <SafetyBanner className="px-5 pt-3" />
      <Due />
      <Gauge day={day} ahead={ahead} paused={!!pause} />
      {pause && <Section className="!py-2"><Notice action={<Button onClick={() => void endPause(pause, today).then(() => toast('다시 시작함'))}><Play size={18} />다시 시작</Button>}>{pause.reason === 'sick' ? '아파서' : '부상으로'} 멈춤 중. {fmtShort(pauseUntil(pause))}까지 점수와 주차가 그대로 있음. 몸이 나으면 언제든 다시 시작</Notice></Section>}
      {easy && <Easiest id={easy} onDo={act[easy]} />}
      <BodyToday />
      <Today onPause={() => setPausing(true)} />
      <Section title="할 일">
        <Tasks act={act} onWeight={() => setField('weight')} />
        <Button variant="primary" className="mt-4 min-h-14 w-full text-lg" onClick={openFood}><Plus size={20} />음식 추가</Button>
      </Section>
      <Nudges />
      <FoodSheet target={food} onClose={() => setFood(null)} />
      <DailySheet field={field} date={today} onClose={() => setField(null)} />
      <PauseSheet open={pausing} onClose={() => setPausing(false)} />
      {settings.lastSeenGauge?.date !== today || settings.lastSeenGauge.value !== day.close ? <Seen date={today} value={day.close} /> : null}
    </>
  );
}
/** 주간 점검과 월간 리포트 알림 */
function Due() {
  const d = useCalc();
  const week = useReviewWeek();
  const ym = dueReport(d.start, d.today, d.settings.reportSeen);
  if (!week && !ym) return null;
  return (
    <div className="space-y-2 px-5 pt-3">
      {week && (
        <button type="button" onClick={() => go('home/review')} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-left text-black active:opacity-80">
          <span className="flex-1"><span className="block text-lg font-bold">주간 점검</span><span className="num block text-[15px]">{fmtShort(week)}~{fmtShort(addDays(week, 6))}, 다음 주 조정 확인</span></span><ChevronRight size={22} aria-hidden />
        </button>
      )}
      {ym && (
        <button type="button" onClick={() => go(`stats/report/${ym}`)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-panel px-4 py-3 text-left active:opacity-60">
          <span className="num flex-1 font-semibold">{Number(ym.slice(5))}월 리포트가 나옴</span><ChevronRight size={20} className="text-sub" aria-hidden />
        </button>
      )}
    </div>
  );
}
/** 마지막으로 본 점수를 남겨 다음에 열 때 내려간 만큼을 보여준다. */
function Seen({ date, value }: { date: string; value: number }) {
  useEffect(() => { const t = setTimeout(() => void patchSettings({ lastSeenGauge: { date, value } }), 1200); return () => clearTimeout(t); }, [date, value]);
  return null;
}

function Gauge({ day, ahead, paused }: { day: ReturnType<typeof gaugeSeries>[number]; ahead: { train: number; skip: number } | null; paused: boolean }) {
  const { settings, today } = useCalc();
  const [seen] = useState(settings.lastSeenGauge);
  const v = useGlide(day.close, seen?.value ?? day.close);
  const away = seen && seen.date < today ? seen.value - day.open : 0;
  return (
    <Section className="!pt-3 !pb-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-sub">테스토스테론 게이지</h2>
          <p className="num mt-1 text-[72px] leading-[0.95] font-bold tracking-tight">{Math.round(v)}<span className="text-3xl font-semibold text-sub">%</span></p>
        </div>
        <div className="pb-1 text-right">
          <p className="text-2xl font-bold text-accent">{gaugeState(day.close)}</p>
          <p className="num text-[15px] text-sub">{paused ? '멈춤' : `오늘 +${day.charge.total} / 16`}</p>
        </div>
      </div>
      <div role="meter" aria-label="테스토스테론 게이지" aria-valuenow={day.close} aria-valuemin={0} aria-valuemax={100} className="relative mt-3 h-4 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent" style={{ width: `${v}%` }} />
        {[20, 40, 60, 80].map((x) => <i key={x} className="absolute inset-y-0 w-0.5 bg-bg" style={{ left: `${x}%` }} />)}
      </div>
      {ahead && !paused && <p className="num mt-2.5 font-semibold">{ahead.train > ahead.skip ? `오늘 운동하면 내일 ${ahead.train}%, 쉬면 ${ahead.skip}%` : `오늘 할 일을 모두 마치면 내일 ${Math.max(0, Math.min(100, day.open + 16) - DAILY_DROP)}%`}</p>}
      {away > 0 && !paused && <p className="num mt-1 text-[15px] text-sub">마지막으로 본 뒤 {away} 내려감. 새벽 4시마다 12씩 내려감</p>}
      <p className="mt-1 text-sm text-sub">실제 호르몬 수치가 아니라 앱의 실천 점수</p>
    </Section>
  );
}

const EASY: Record<TaskId, { title: string; button: string }> = {
  skin_am: { title: '아침 세안과 보습부터', button: '아침 피부 루틴 완료' }, skin_pm: { title: '저녁 세안과 보습부터', button: '저녁 피부 루틴 완료' }, sleep: { title: '간밤에 잔 시간만 적기', button: '수면 입력' },
  protein: { title: '단백질 한 끼부터', button: '식단 열기' }, kcal: { title: '오늘 먹은 것만 적기', button: '식단 열기' }, workout: { title: '첫 종목 하나부터', button: '운동 열기' },
};
function Easiest({ id, onDo }: { id: TaskId; onDo: () => void }) {
  return (
    <Section className="!py-3">
      <div className="rounded-2xl bg-panel p-5">
        <p className="text-[15px] text-sub">지금 가장 쉬운 하나</p>
        <p className="mt-1 text-2xl font-bold">{EASY[id].title}</p>
        <Button variant="primary" className="mt-4 min-h-14 w-full text-lg" onClick={onDo}>{EASY[id].button}</Button>
      </div>
    </Section>
  );
}

function BodyToday() {
  const d = useCalc();
  const { day, ifDone } = useMemo(() => {
    const x = bodySeries(d, d.start, d.today).at(-1)!;
    return { day: x, ifDone: muscleIfDone(x, d) };
  }, [d]);
  if (day.fatG == null) return null;
  const water = Math.round(day.waterG ?? 0);
  const cell = (label: string, v: string, sub?: string) => (
    <div><p className="text-sm text-sub">{label}</p><p className="num mt-0.5 text-[44px] leading-tight font-bold">{v}<span className="ml-0.5 text-lg font-normal text-sub">g</span></p>{sub && <p className="num text-sm text-sub">{sub}</p>}</div>
  );
  return (
    <Section title="오늘 몸 변화" action={<button type="button" className="flex min-h-11 items-center text-[15px] text-sub" onClick={() => go('stats')}>누적 보기<ChevronRight size={16} /></button>} className="!py-2 [&>div:first-child]:mb-0">
      <div className="grid grid-cols-2 gap-3">
        {cell('예상 근육', signed(day.muscleG ?? 0), day.warning === '줄었을 수 있음, 측정 필요' ? day.warning : ifDone ? `오늘 계획을 마치면 ${signed(ifDone)}g` : undefined)}
        {cell('예상 체지방', signed(day.fatG), day.capped ? '과도한 결손으로 표시 제한' : water >= 50 ? `일시적 수분 +${water}g` : undefined)}
      </div>
      {day.assumed && <p className="mt-1 text-sm text-sub">비어 있는 끼니는 계획대로 먹는 것으로 계산</p>}
    </Section>
  );
}

function Today({ onPause }: { onPause: () => void }) {
  const d = useCalc();
  const { today } = d;
  const plan = useMemo(() => dayPlan(d, today), [d, today]);
  const active = activeWorkout(d.workouts);
  const done = doneOn(d.workouts, today);
  const rested = d.dailyBy.get(today)?.doneTaskIds.includes('rest');
  const session = useMemo(() => (plan.kind === 'workout' && plan.routineId ? buildSession(d, today, plan.routineId) : null), [d, plan, today]);
  const monday = mondayOf(today);
  const usedPostpone = datesBetween(monday, addDays(monday, 6)).some((x) => d.dailyBy.get(x)?.postponedWorkout);
  const begin = async () => { await startWorkout(d, plan.routineId!, today); go('workout'); };
  const postpone = async (on: boolean) => { await patchDaily(today, { postponedWorkout: on }); };
  if (plan.kind === 'paused' && !active && !done.length) return null;
  const big = (name: string, tag?: ReactNode) => <div className="flex items-baseline justify-between gap-3"><p className="text-[32px] leading-tight font-bold">{name}</p>{tag}</div>;
  const complete = <span className="flex items-center gap-1 font-bold text-accent"><Check size={18} strokeWidth={3} />COMPLETE</span>;
  return (
    <Section className="!pt-5 !pb-4">
      <h2 className="text-[15px] font-semibold text-sub">오늘의 루틴</h2>
      {active ? (
        <>{big(routineById(active.routineId)?.name ?? '운동', <span className="text-[15px] text-sub">기록 중</span>)}<Button variant="primary" className="mt-3 min-h-14 w-full text-lg" onClick={() => go('workout')}><Play size={20} />이어서 하기</Button></>
      ) : done.length ? (
        done.map((w) => <button key={w.id} type="button" className="block w-full text-left active:opacity-60" onClick={() => go(`record/summary/${w.id}`)}>{big(routineById(w.routineId)?.name ?? '운동', complete)}</button>)
      ) : plan.kind === 'workout' && session ? (
        <>
          {big(routineById(plan.routineId!)!.name, <span className="num text-[15px] text-sub">약 {session.minutes}분</span>)}
          <ul className="num mt-2 text-[15px]">{session.exercises.slice(0, 2).map((e, i) => <li key={i} className={`flex justify-between gap-3 py-0.5 ${i ? 'text-sub' : ''}`}><span>{d.exerciseBy.get(e.exerciseId)?.name}</span><span className={i ? '' : 'font-bold'}>{setText(e, d.exerciseBy.get(e.exerciseId))}</span></li>)}</ul>
          {session.exercises.length > 2 && <button type="button" className="min-h-11 text-[15px] text-sub" onClick={() => go('record/workout')}>외 {session.exercises.length - 2}종목{session.cardio ? `, ${session.cardio.type === 'run' ? '러닝' : '천국의 계단'}` : ''} 보기</button>}
          <Button variant="primary" className="mt-2 min-h-14 w-full text-lg" onClick={() => void begin()}><Play size={20} />운동 시작</Button>
          <div className="mt-2 flex gap-2">
            <Button variant="ghost" className="flex-1 !text-sub" disabled={usedPostpone} onClick={() => void postpone(true).then(() => toast('오늘 운동을 미룸', () => postpone(false)))}>{usedPostpone ? '이번 주 미루기 사용함' : '하루 미루기'}</Button>
            <Button variant="ghost" className="flex-1 !text-sub" onClick={onPause}>아프거나 다침</Button>
          </div>
        </>
      ) : plan.kind === 'postponed' ? (
        <>{big('REST', <span className="text-[15px] text-sub">미룬 날</span>)}<p className="mt-1 text-[15px] text-sub">남은 루틴을 하루씩 밀어 이번 주 쉬는 날에 이어서 함</p><Button variant="ghost" className="mt-1 w-full" onClick={() => void postpone(false)}>미루기 취소</Button></>
      ) : (
        <>
          {big('REST', rested ? complete : undefined)}
          {!rested && <p className="mt-1 text-[15px] text-sub">{plan.sequence && plan.routineId ? `다음은 ${routineById(plan.routineId)?.name}` : '회복하는 날'}</p>}
          <Button variant={rested ? 'secondary' : 'primary'} className="mt-3 min-h-14 w-full text-lg" onClick={() => void setTask(today, 'rest', !rested)}>{rested ? '휴식 COMPLETE' : '가벼운 걷기 / 휴식 확인'}</Button>
          {plan.sequence && plan.routineId && !rested && <Button className="mt-2 w-full" onClick={() => void begin()}>{routineById(plan.routineId)?.name} 하기</Button>}
        </>
      )}
    </Section>
  );
}

function Tasks({ act, onWeight }: { act: Record<TaskId, () => void>; onWeight: () => void }) {
  const d = useCalc();
  const { today, settings } = d;
  const phase = phaseAt(d.phases, today)!;
  const c = useMemo(() => gaugeSeries(d, d.start, today).at(-1)!.charge, [d, today]);
  const p = dietPlan(phase, today);
  const sum = sumIntake(d.foodBy.get(today) ?? []);
  const day = d.dailyBy.get(today);
  const tasks = day?.doneTaskIds ?? [];
  const photos = useKeys('skinPhotos');
  const plan = dayPlan(d, today);
  const flip = (id: string) => void setTask(today, id, !tasks.includes(id));
  const shotDone = photos?.some((k) => k.startsWith(`skin-${today}-`));
  const clinic = settings.prepDone?.includes('clinic');
  const rows: { id: string; title: string; right?: ReactNode; done: boolean; onClick: () => void; check?: boolean }[] = [
    ...(phase.id === d.phases[0].id && week0(d.phases[0].startDate, today) ? [{ id: 'clinic', title: '피부과 예약', done: !!clinic, check: true, onClick: () => void patchSettings({ prepDone: clinic ? (settings.prepDone ?? []).filter((x) => x !== 'clinic') : [...(settings.prepDone ?? []), 'clinic'] }) }] : []),
    ...(plan.kind === 'paused' ? [] : [{ id: 'workout', title: plan.kind === 'rest' ? '휴식 확인' : '운동', done: c.workout > 0, right: plan.kind === 'postponed' ? '미룸' : undefined, onClick: act.workout }]),
    { id: 'protein', title: '단백질', right: `${Math.round(sum.proteinG)} / ${p.proteinG}g`, done: c.protein > 0, onClick: act.protein },
    { id: 'kcal', title: '칼로리', right: `${sum.kcal.toLocaleString()} / ${p.kcal.toLocaleString()}kcal`, done: c.kcal > 0, onClick: act.kcal },
    { id: 'sleep', title: '수면', right: day?.sleepHours != null ? `${day.sleepHours}시간` : '입력', done: (day?.sleepHours ?? 0) >= 6, onClick: act.sleep },
    { id: 'weight', title: '체중', right: day?.weightKg != null ? `${day.weightKg}kg` : '입력', done: day?.weightKg != null, onClick: onWeight },
    { id: 'skin_am', title: '아침 피부 루틴', done: tasks.includes('skin_am'), check: true, onClick: () => flip('skin_am') },
    { id: 'skin_pm', title: '저녁 피부 루틴', done: tasks.includes('skin_pm'), check: true, onClick: () => flip('skin_pm') },
    ...(isPhotoDay(phase.kind, today) ? [{ id: 'photo', title: '피부 사진', right: '정면, 왼쪽, 오른쪽', done: !!shotDone, onClick: () => go('record/skin') }] : []),
  ];
  return (
    <div>
      {rows.map((r) => (
        <button key={r.id} type="button" onClick={r.onClick} {...(r.check ? { role: 'checkbox', 'aria-checked': r.done } : { 'aria-label': `${r.title}${r.done ? ', COMPLETE' : ''}${typeof r.right === 'string' ? `, ${r.right}` : ''}` })} className="flex min-h-14 w-full items-center gap-3 border-b border-line text-left last:border-0 active:opacity-60">
          <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${r.done ? 'border-accent bg-accent text-black' : 'border-sub'}`}>{r.done && <Check size={16} strokeWidth={3} />}</span>
          <span className={`flex-1 ${r.done ? 'text-sub' : 'font-semibold'}`}>{r.title}</span>
          <span className="num text-[15px] text-sub">{r.right ?? (r.done ? 'COMPLETE' : '')}</span>
          {!r.check && <ChevronRight size={18} className="shrink-0 text-sub" aria-hidden />}
        </button>
      ))}
    </div>
  );
}
const week0 = (start: string, today: string) => diffDays(start, today) < 7;

/** 어제 비어 있는 끼니, 오래된 백업 알림. 화면을 떠나기 전까지 닫아 둘 수 있다. */
function Nudges() {
  const d = useCalc();
  const { today, settings } = d;
  const [closed, setClosed] = useState<string[]>([]);
  const y = addDays(today, -1);
  const phase = phaseAt(d.phases, y);
  const logs = d.foodBy.get(y) ?? [];
  const empty = phase && y >= d.start && !currentPause(d.pauses, y) ? slotPlan(dietPlan(phase, y)).filter((s) => !logs.some((l) => l.slot === s.id)) : [];
  const partial = logs.some((l) => l.kind === 'planned');
  const fill = () => saveMany('foodLogs', empty.map((s) => ({ ...makeLog({ date: y, kind: 'planned', slot: s.id }, { name: '계획한 식사', kcal: s.kcal, proteinG: s.proteinG, carbG: s.carbG, fatG: s.fatG }, 1), approx: true })));
  const since = settings.lastBackupAt ? logicalDate(settings.lastBackupAt) : d.profile.startedOn;
  const old = diffDays(since, today) > 7;
  const show = [empty.length && !closed.includes('meal') && 'meal', old && !closed.includes('backup') && 'backup'].filter(Boolean);
  if (!show.length) return null;
  const x = (id: string) => <IconButton label="닫기" className="!-mt-3 !-mr-3" onClick={() => setClosed([...closed, id])}><X size={18} className="text-sub" /></IconButton>;
  return (
    <Section className="space-y-2 !pt-2">
      {show.includes('meal') && (
        <Notice action={<><Button onClick={() => void fill().then(() => toast('어제 끼니를 계획대로 기록함'))}>계획대로 먹음</Button><Button variant="ghost" onClick={() => go('record/diet')}>직접 기록</Button></>}>
          <span className="flex items-start justify-between gap-2"><span>{partial ? `어제 ${empty.map((s) => s.label).join('·')} 기록이 비어 있음` : logs.length ? '어제는 추가 음식만 적혀 있음. 끼니는 계획대로 먹은 것으로 계산 중' : '어제 식단 기록이 없어 누적에서 빠져 있음'}</span>{x('meal')}</span>
        </Notice>
      )}
      {show.includes('backup') && (
        <Notice action={<Button onClick={() => go('menu/backup')}>백업하기</Button>}>
          <span className="flex items-start justify-between gap-2"><span>{settings.lastBackupAt ? `마지막 백업이 ${diffDays(since, today)}일 전` : '아직 백업한 적이 없음'}. 기록은 이 기기에만 있음</span>{x('backup')}</span>
        </Notice>
      )}
    </Section>
  );
}

function PauseSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pauses, today } = useCalc();
  const p = currentPause(pauses, today);
  const begin = (reason: 'sick' | 'injury') => { void startPause(today, reason).then(() => toast('멈춤을 시작함')); onClose(); };
  return (
    <Sheet open={open} title="멈춤" onClose={onClose}>
      {p ? (
        <><p className="text-[15px] text-sub">{fmtShort(p.startDate)}부터 멈춤. 최대 {fmtShort(pauseUntil(p))}까지</p><Button variant="primary" className="my-4 min-h-14 w-full" onClick={() => { void endPause(p, today).then(() => toast('다시 시작함')); onClose(); }}>오늘부터 다시 시작</Button></>
      ) : (
        <>
          <p className="text-[15px] text-sub">한 번에 최대 7일. 점수가 내려가지 않고 하던 주차부터 이어서 함</p>
          <div className="mt-3"><Row title="아픔" sub="감기, 몸살" onClick={() => begin('sick')} /><Row title="부상" sub="날카로운 통증이 1주 넘으면 진료받기" onClick={() => begin('injury')} /></div>
        </>
      )}
    </Sheet>
  );
}
