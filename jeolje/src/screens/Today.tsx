import { useEffect, useMemo, useState } from 'react';
import { dismiss, patchDay, setTasks } from '../data/store';
import { addDays, diffDays, formatKo } from '../domain/date';
import { EXERCISES } from '../domain/exercises';
import { sumMeals, dayTarget } from '../domain/nutrition';
import { buildSession } from '../domain/program';
import { dueMonth, duePhase, dueReview } from '../domain/review';
import { clinicReasons, skinSeason } from '../domain/skin';
import { dayTasks, emptyDay, snapshot, taskScore, type Task } from '../domain/tasks';
import { TEMPLATES } from '../domain/templates';
import { go, useApp } from '../ui/app-context';
import { GaugePanel } from '../ui/GaugePanel';
import { Button, Check, CheckRow, cx, Icon, Notice, PageTitle, Section, Sheet, Stepper, toast } from '../ui/kit';
import { josa, rxText, weekLabel } from '../ui/labels';

export function Today() {
  const { s, data, today, hour, ctx, week } = useApp();
  const [viewing, setViewing] = useState(today);
  useEffect(() => setViewing(today), [today]);
  const isToday = viewing === today;
  const log = data.dailyLogs.find((d) => d.date === viewing) ?? emptyDay(viewing);
  const tasks = useMemo(() => dayTasks({ s, date: viewing, meals: data.meals, products: data.products, skinLogs: data.skinLogs }), [s, viewing, data]);
  const score = taskScore(tasks.daily);

  // 화면에 보인 할 일과 완료 상태를 그날 기록에 남긴다. 완료율과 게이지가 이 값을 쓴다.
  useEffect(() => {
    if (!ctx) return;
    const snap = snapshot(log, tasks.daily, tasks.weekly);
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
    if (!same(snap.plannedTaskIds, log.plannedTaskIds) || !same(snap.doneTaskIds, log.doneTaskIds)) void patchDay(viewing, (d) => snapshot(d, tasks.daily, tasks.weekly));
  }, [log, tasks, ctx, viewing]);

  const active = data.workouts.find((w) => w.date === today && !w.finishedAt);
  const cta = isToday && tasks.session && !tasks.sessionDone;

  return (
    <>
      <PageTitle
        sub={ctx ? weekLabel(ctx) : undefined}
        right={<a href="#/settings" aria-label="설정" className="-mr-3 grid size-12 place-items-center"><Icon name="settings" /></a>}
      >
        {isToday ? formatKo(today) : `어제, ${formatKo(viewing)}`}
      </PageTitle>

      {isToday ? (
        <>
          <Notices />
          <GaugePanel />
          {ctx ? <TodayWorkout /> : <OutsidePlan />}
        </>
      ) : null}

      <Section title="할 일" action={<span className="text-sub" data-testid="score">{score.done}/{score.total}</span>}>
        <div className="divide-y divide-line">
          {tasks.daily.map((t) => <TaskRow key={t.id} task={t} date={viewing} />)}
        </div>
        <button type="button" onClick={() => setViewing(isToday ? addDays(today, -1) : today)} className="mt-2 min-h-12 font-semibold text-accent">
          {isToday ? '어제 기록 채우기' : '오늘로 돌아가기'}
        </button>
      </Section>

      {isToday && tasks.weekly.length > 0 && (
        <Section title="이번 주 할 일">
          <div className="divide-y divide-line">{tasks.weekly.map((t) => <TaskRow key={t.id} task={t} date={viewing} />)}</div>
        </Section>
      )}

      {isToday && ctx && week && (
        <Section title="이번 주 운동" action={<span className="text-sub">{week.done.length}/{week.required}{week.done.length > week.required ? ` (추가 ${week.done.length - week.required})` : ''}</span>}>
          <WeekStrip />
        </Section>
      )}

      {isToday && (
        <Section title="이달의 피부">
          <p><b className="font-semibold">{skinSeason(today, data.settings.skin.treatment?.startDate).title}</b></p>
          <p className="text-sub">{skinSeason(today, data.settings.skin.treatment?.startDate).todo}</p>
        </Section>
      )}

      {cta && (
        <div className="above-nav sticky z-10 bg-page/95 px-5 py-3">
          <Button variant="primary" big className="w-full" onClick={() => go('workout')}>
            {active ? '운동 이어서 하기' : hour >= 21 ? '지금이라도 운동 시작' : '운동 시작'}
          </Button>
        </div>
      )}
    </>
  );
}

function TodayWorkout() {
  const { s, today, ctx, week } = useApp();
  if (!ctx || !week) return null;
  const id = s.workouts.find((w) => w.date === today)?.templateId ?? week.byDate[today];
  const done = s.workouts.some((w) => w.date === today && w.finishedAt);
  const postponed = s.dailyLogs.find((d) => d.date === today)?.postponed;

  if (!id) {
    return (
      <Section title="오늘은 쉬는 날">
        {week.next
          ? <p className="text-sub">다음 운동은 {formatKo(week.next.date)} <b className="text-ink">{TEMPLATES[week.next.templateId].name}</b>입니다.</p>
          : <p className="text-sub">이번 주 운동을 모두 마쳤습니다.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {week.next && <Button onClick={() => go('workout')}>오늘 하기</Button>}
          {postponed && <Button onClick={() => void patchDay(today, { postponed: false })}>미루기 취소</Button>}
        </div>
      </Section>
    );
  }
  const session = buildSession(s, ctx, id, today);
  const lead = session.exercises[0]!;
  const [name, rx] = [EX(lead.exerciseId), rxText(lead)];
  return (
    <Section title={session.name} action={done ? <span className="flex items-center gap-1 font-semibold text-accent"><Icon name="check" size={20} />완료</span> : undefined}>
      <a href="#/workout" className="block">
        <p className="text-sub">{name}</p>
        <p data-testid="lead" className="text-[40px] font-extrabold leading-tight">{rx}</p>
        <p className="mt-1 text-sub">{session.exercises.slice(1).map((x) => EX(x.exerciseId)).join(', ')}</p>
      </a>
      {ctx.repeated && !done && (
        <div className="mt-3 border-t border-line pt-3">
          <p>지난주를 쉬어 {ctx.tableWeek}주차 중량을 한 번 더 합니다.</p>
          <Button variant="quiet" className="-ml-4" onClick={() => void dismiss(`trained:${addDays(ctx.weekStart, -7)}`)}>쉬지 않았어요</Button>
        </div>
      )}
      {ctx.returnFactor < 1 && !done && <p className="mt-3 border-t border-line pt-3">2주 넘게 쉬어 메인 중량을 {Math.round(ctx.returnFactor * 100)}%로 낮췄습니다.</p>}
      {!done && !s.workouts.some((w) => w.date === today) && (
        <Button className="mt-3" onClick={() => {
          void patchDay(today, { postponed: true });
          toast('운동을 하루 미뤘습니다', () => void patchDay(today, { postponed: false }));
        }}>하루 미루기</Button>
      )}
    </Section>
  );
}

const EX = (id: keyof typeof EXERCISES) => EXERCISES[id].name;

function OutsidePlan() {
  const { s, today } = useApp();
  const start = s.phases[0]!.startDate;
  if (today < start) {
    return (
      <Section title={`시작까지 ${diffDays(today, start)}일`}>
        <p className="text-sub">{formatKo(start)}에 하체 강 운동으로 시작합니다. 첫 메인 종목은 스쿼트 60kg 4×5입니다. 그전에 피부 루틴과 체중 기록부터 해 보세요.</p>
        <a href="#/settings" className="mt-2 inline-flex min-h-12 items-center font-semibold text-accent">시작일 바꾸기</a>
      </Section>
    );
  }
  return (
    <Section title="계획을 모두 마쳤습니다">
      <p className="text-sub">기록 탭에서 1년 전과 비교해 보세요. 로드맵에서 마지막 구간을 늘리면 운동을 이어갈 수 있습니다.</p>
      <a href="#/roadmap" className="mt-2 inline-flex min-h-12 items-center font-semibold text-accent">로드맵 열기</a>
    </Section>
  );
}

function WeekStrip() {
  const { week, today } = useApp();
  if (!week) return null;
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i));
  return (
    <>
      <ol className="grid grid-cols-7 gap-1 text-center">
        {days.map((d, i) => {
          const done = week.done.find((x) => x.date === d);
          const id = done?.templateId ?? week.byDate[d];
          return (
            <li key={d} aria-current={d === today ? 'date' : undefined} className={cx('rounded-lg py-2', d === today && 'bg-accent-wash')}>
              <span className="block text-sm text-sub">{'월화수목금토일'[i]}</span>
              <span className={cx('mt-1 grid h-6 place-items-center text-sm', done && 'text-accent')}>
                {done ? <Icon name="check" size={20} /> : id ? <span className="size-2.5 rounded-full bg-accent" /> : <span className="text-sub">{d < today ? '' : '쉼'}</span>}
              </span>
              <span className="mt-1 block text-sm leading-tight">{id ? TEMPLATES[id].short : ''}</span>
            </li>
          );
        })}
      </ol>
      {week.dropped.length > 0 && <p className="mt-3 text-sub">이번 주에는 {josa(week.dropped.map((d) => TEMPLATES[d].short).join(', '), '을/를')} 뺐습니다. 다음 운동만 하면 됩니다.</p>}
    </>
  );
}

function Notices() {
  const { s, data, today, hour, ctx } = useApp();
  const review = dueReview(s, hour);
  const phase = duePhase(s);
  const month = dueMonth(s);
  const last = data.settings.lastBackupAt ?? data.settings.createdAt;
  const clinic = clinicReasons(data.settings.skin, data.skinLogs, today);
  const link = (to: string, label: string) => <a href={to} className="inline-flex min-h-12 items-center rounded-xl bg-accent px-4 font-semibold text-on-accent">{label}</a>;
  const plan = s.plans.find((p) => p.id === ctx?.pos.phase.id);
  const yesterday = addDays(today, -1);
  const ate = sumMeals(data.meals.filter((m) => m.date === yesterday)).kcal;
  const over = ctx && plan && yesterday >= ctx.pos.phase.startDate && ate > dayTarget(plan, ctx.pos.phase, yesterday).kcal + 400;
  return (
    <>
      {clinic.length > 0 && <Notice medical action={<a href="#/skin" className="inline-flex min-h-12 items-center font-semibold underline">자세히</a>}><b>피부과 진료 권장</b><br />{clinic[0]}</Notice>}
      {phase && <Notice action={link(`#/phase/${phase.id}`, '설정 확인')}><b>{phase.name} 구간</b> 목표와 열량을 확인하고 시작하세요.</Notice>}
      {review && <Notice action={link(`#/review/${review}`, '점검하기')}><b>주간 점검</b> 다음 주 중량과 열량을 정합니다.</Notice>}
      {month && <Notice action={link(`#/month/${month}`, '열기')}><b>{Number(month.slice(5))}월 리포트</b>가 준비됐습니다.</Notice>}
      {diffDays(last, today) > 7 && <Notice action={link('#/settings/backup', '백업하기')}>{data.settings.lastBackupAt ? `마지막 백업이 ${diffDays(last, today)}일 전입니다.` : '아직 백업한 적이 없습니다.'}</Notice>}
      {over && <Notice>어제 넉넉히 먹었어도 오늘 줄이지 않습니다. 다음 끼니부터 원래 계획대로 드세요.</Notice>}
    </>
  );
}

function TaskRow({ task, date }: { task: Task; date: string }) {
  const { data, today } = useApp();
  const [open, setOpen] = useState(false);
  const log = data.dailyLogs.find((d) => d.date === date);

  if (task.steps) {
    const ids = task.steps.map((x) => x.id);
    return (
      <div>
        <CheckRow on={task.done} label={task.label} note={task.steps.map((x) => x.label).join(' → ')} onChange={(v) => void setTasks(date, ids, v)}
          right={<button type="button" aria-label={`${task.label} 단계 보기`} aria-expanded={open} onClick={() => setOpen(!open)} className="-mr-3 grid size-12 place-items-center"><Icon name="down" size={20} className={cx(open && 'rotate-180')} /></button>} />
        {open && (
          <div className="pb-2 pl-10">
            {task.steps.map((x) => <CheckRow key={x.id} on={x.done} label={x.label} note={x.note} onChange={(v) => void setTasks(date, [x.id], v)} />)}
          </div>
        )}
      </div>
    );
  }
  if (task.id === 'weight' || task.id === 'sleep' || task.id === 'w:measure') {
    const value = task.id === 'weight' ? log?.weightKg && `${log.weightKg}kg` : task.id === 'sleep' ? log?.sleepHours !== undefined && `${log.sleepHours}시간` : null;
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-3 text-left">
          <Check on={task.done} />
          <span className="flex-1"><span className={cx('block', task.done && 'text-sub')}>{task.label}</span>{task.note && <span className="block text-sm text-sub">{task.note}</span>}</span>
          {value ? <span className="font-semibold">{value}</span> : <Icon name="next" size={20} className="text-sub" />}
        </button>
        <Sheet open={open} onClose={() => setOpen(false)} title={task.id === 'weight' ? '체중' : task.id === 'sleep' ? '지난밤 수면' : '둘레 재기'}>
          {task.id === 'weight' ? <WeightForm date={date} close={() => setOpen(false)} /> : task.id === 'sleep' ? <SleepForm date={date} close={() => setOpen(false)} /> : <GirthForm date={date} close={() => setOpen(false)} />}
        </Sheet>
      </>
    );
  }
  const link: Partial<Record<Task['id'], string>> = { workout: '#/workout', protein: '#/meals', 'skin-log': '#/skin', photo: '#/skin' };
  if (link[task.id] && date === today) {
    return (
      <a href={link[task.id]} className="flex min-h-14 items-center gap-3">
        <Check on={task.done} />
        <span className="flex-1"><span className={cx('block', task.done && 'text-sub')}>{task.label}</span>{task.note && <span className="block text-sm text-sub">{task.note}</span>}</span>
        <Icon name="next" size={20} className="text-sub" />
      </a>
    );
  }
  return <CheckRow on={task.done} label={task.label} note={task.note} disabled={task.auto} onChange={(v) => void setTasks(date, [task.id], v)} />;
}

function WeightForm({ date, close }: { date: string; close: () => void }) {
  const { data } = useApp();
  const last = [...data.dailyLogs].filter((d) => d.weightKg !== undefined && d.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg ?? data.profile.startWeightKg;
  const [v, setV] = useState(last);
  return (
    <div className="space-y-5">
      <Stepper big label="체중" unit="kg" step={0.1} min={30} max={250} decimals={1} value={v} onChange={setV} />
      <Button variant="primary" big className="w-full" onClick={() => { void patchDay(date, { weightKg: v }); close(); }}>저장</Button>
    </div>
  );
}

function SleepForm({ date, close }: { date: string; close: () => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {[4, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10, 11].map((h) => (
        <Button key={h} onClick={() => { void patchDay(date, { sleepHours: h }); close(); }}>{h}시간</Button>
      ))}
    </div>
  );
}

export function GirthForm({ date, close }: { date: string; close: () => void }) {
  const { data } = useApp();
  const [v, setV] = useState<Partial<Record<GirthKey, number>>>({});
  const last = (k: GirthKey) => [...data.dailyLogs].filter((d) => d[k] !== undefined && d.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0]?.[k];
  return (
    <div>
      <div className="divide-y divide-line">
        {GIRTHS.map(({ key, name, how, start }) => (
          <div key={key} className="grid min-h-20 grid-cols-[6rem_1fr] items-center">
            <span><b className="font-semibold">{name}</b><span className="block text-sm text-sub">{how}</span></span>
            {v[key] === undefined
              ? <Button onClick={() => setV({ ...v, [key]: last(key) ?? start })}>{last(key) ? `지난번 ${last(key)}cm` : '입력'}</Button>
              : <Stepper label={`${name}둘레`} unit="cm" step={0.5} min={15} max={200} value={v[key]} onChange={(n) => setV({ ...v, [key]: n })} />}
          </div>
        ))}
      </div>
      <Button variant="primary" big className="mt-4 w-full" disabled={!Object.keys(v).length} onClick={() => { void patchDay(date, v); close(); }}>저장</Button>
    </div>
  );
}

type GirthKey = 'waistCm' | 'shoulderCm' | 'chestCm' | 'armCm';
const GIRTHS: { key: GirthKey; name: string; how: string; start: number }[] = [
  { key: 'waistCm', name: '허리', how: '배꼽 높이', start: 80 },
  { key: 'shoulderCm', name: '어깨', how: '가장 넓은 곳', start: 110 },
  { key: 'chestCm', name: '가슴', how: '젖꼭지 높이', start: 95 },
  { key: 'armCm', name: '팔', how: '힘 준 상태', start: 33 },
];
