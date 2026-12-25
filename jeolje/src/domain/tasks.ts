import { addDays, weekday, type ISODate } from './date';
import { dayTarget, sumMeals } from './nutrition';
import { semesterRunMinutes, wasTrainingDay, weekContext, weekPlan, type ProgramState, type WeekContext, type WeekPlan } from './program';
import { isPhotoDay, routine } from './skin';
import { TEMPLATES } from './templates';
import type { DailyLog, MealLog, Product, SkinLog, TemplateId } from './types';

export type TaskId =
  | 'workout' | 'rest' | 'cardio' | 'run' | 'after-wash' | 'am' | 'pm' | 'skin-log' | 'photo' | 'pillow' | 'weight' | 'sleep' | 'protein'
  | 'w:derma' | 'w:measure' | 'w:review';

export interface Task {
  id: TaskId;
  label: string;
  note?: string;
  done: boolean;
  /** 하위 단계가 있는 루틴 */
  steps?: { id: string; label: string; note?: string; done: boolean }[];
  /** 기록하면 저절로 완료된다 */
  auto: boolean;
}

export interface TaskInput {
  s: ProgramState;
  date: ISODate;
  meals: readonly MealLog[];
  products: readonly Product[];
  skinLogs: readonly SkinLog[];
}

export interface DayTasks {
  daily: Task[];
  weekly: Task[];
  ctx: WeekContext | null;
  plan: WeekPlan | null;
  /** 오늘 할(한) 운동 */
  session: TemplateId | null;
  sessionDone: boolean;
}

export const emptyDay = (date: ISODate): DailyLog => ({ date, doneTaskIds: [], plannedTaskIds: [] });

export function dayTasks({ s, date, meals, products, skinLogs }: TaskInput): DayTasks {
  const log = s.dailyLogs.find((d) => d.date === date) ?? emptyDay(date);
  const ctx = weekContext(s, date);
  const plan = ctx ? weekPlan(s, ctx) : null;
  const has = (id: string) => log.doneTaskIds.includes(id);
  const past = date < s.today;
  const workout = s.workouts.find((w) => w.date === date && w.finishedAt);
  const active = s.workouts.find((w) => w.date === date && !w.finishedAt);
  const session = workout?.templateId ?? active?.templateId ?? (past ? null : plan?.byDate[date] ?? null);
  const daily: Task[] = [];

  if (ctx) {
    const wasPlanned = past && !log.postponed && wasTrainingDay(s, date);
    if (session || wasPlanned) {
      daily.push({ id: 'workout', label: session ? `${TEMPLATES[session].name} 운동` : '운동', done: !!workout, auto: true });
      const cardio = session ? TEMPLATES[session].cardio : undefined;
      if (cardio) {
        const minutes = cardio.min === cardio.max ? `${cardio.min}분` : `${cardio.min}~${cardio.max}분`;
        daily.push({ id: 'cardio', label: `${cardio.type === 'run' ? '러닝' : '천국의 계단'} ${minutes}`, note: cardio.note, done: !!workout?.cardio || has('cardio'), auto: false });
      }
    } else {
      daily.push({ id: 'rest', label: '휴식', note: log.postponed ? '운동을 하루 미뤘습니다' : ctx.pos.phase.kind === 'vacation' ? '가벼운 걷기만' : undefined, done: true, auto: true });
    }
    if (ctx.pos.phase.kind === 'semester' && !ctx.exam) {
      const ranOn = s.dailyLogs.find((d) => d.date >= ctx.weekStart && d.date <= addDays(ctx.weekStart, 6) && d.doneTaskIds.includes('run'))?.date;
      if (ranOn === date || (!ranOn && [1, 6].includes(weekday(date)))) {
        daily.push({ id: 'run', label: `러닝 ${semesterRunMinutes(s.phases, ctx.pos)}분`, note: '대화 가능한 속도', done: has('run'), auto: false });
      }
    }
    if (workout) daily.push({ id: 'after-wash', label: '10분 안에 세안이나 샤워', note: '얼굴 수건은 기구 닦는 수건과 따로', done: has('after-wash'), auto: false });
  }

  const r = routine(s.settings.skin, products, date);
  const steps = (list: typeof r.am) => list.map((x) => ({ ...x, done: has(x.id) }));
  const am = steps(r.am);
  const pm = steps(r.pm);
  daily.push({ id: 'am', label: '아침 피부 루틴', steps: am, done: am.every((x) => x.done), auto: false });
  const target = ctx ? s.plans.find((p) => p.id === ctx.pos.phase.id) : undefined;
  if (ctx && target) {
    const goal = dayTarget(target, ctx.pos.phase, date).proteinG;
    const eaten = sumMeals(meals.filter((m) => m.date === date)).proteinG;
    daily.push({ id: 'protein', label: `단백질 ${goal}g`, note: eaten < goal ? `${Math.round(goal - eaten)}g 남음` : '채움', done: eaten >= goal - 10, auto: true });
  }
  daily.push({ id: 'pm', label: '저녁 피부 루틴', steps: pm, done: pm.every((x) => x.done), auto: false });
  daily.push({ id: 'skin-log', label: '피부 상태 기록', done: skinLogs.some((l) => l.date === date), auto: true });
  if (isPhotoDay(date, ctx?.pos.phase.kind === 'semester')) daily.push({ id: 'photo', label: '피부 사진 3장', note: '정면, 왼쪽, 오른쪽', done: has('photo'), auto: true });
  if ([1, 4].includes(weekday(date))) daily.push({ id: 'pillow', label: '베갯잇 교체', done: has('pillow'), auto: false });
  daily.push({ id: 'weight', label: '체중 기록', done: log.weightKg !== undefined, auto: true });
  daily.push({ id: 'sleep', label: '수면 기록', done: log.sleepHours !== undefined, auto: true });

  return { daily, weekly: ctx && !past ? weeklyTasks(s, ctx, date) : [], ctx, plan, session, sessionDone: !!workout };
}

function weeklyTasks(s: ProgramState, ctx: WeekContext, date: ISODate): Task[] {
  const out: Task[] = [];
  const doneOn = (id: string, from: ISODate) => s.dailyLogs.find((d) => d.date >= from && d.date <= date && d.doneTaskIds.includes(id))?.date;
  const derma = doneOn('w:derma', s.phases[0]!.startDate);
  if (!derma || derma === date) out.push({ id: 'w:derma', label: '피부과 예약', note: '처방을 받으면 처방이 루틴보다 우선합니다', done: !!derma, auto: false });
  if (ctx.pos.totalWeek % 2 === 1) {
    const m = s.dailyLogs.find((d) => d.date >= ctx.weekStart && d.date <= date && d.waistCm !== undefined)?.date;
    if (!m || m === date) out.push({ id: 'w:measure', label: '둘레 재기', note: '2주에 한 번, 같은 시간에', done: !!m, auto: true });
  }
  return out;
}

export interface TaskScore { done: number; total: number; pct: number }
export const taskScore = (daily: readonly Task[]): TaskScore => {
  const done = daily.filter((q) => q.done).length;
  return { done, total: daily.length, pct: daily.length ? Math.round((done / daily.length) * 100) : 100 };
};

/** 화면에 보인 할 일와 완료 상태를 그날 기록에 남길 값으로 바꾼다. 하위 단계 체크는 그대로 둔다. */
export function snapshot(log: DailyLog, daily: readonly Task[], weekly: readonly Task[]): Pick<DailyLog, 'plannedTaskIds' | 'doneTaskIds'> {
  const shown = new Set<string>([...daily, ...weekly].map((q) => q.id));
  const done = [...daily, ...weekly].filter((q) => q.done).map((q) => q.id as string);
  // 운동하는 날과 쉬는 날은 서로 바뀔 수 있어 둘 중 하나만 남긴다.
  const stale = new Set<string>(['workout', 'rest', 'cardio', 'after-wash', 'run'].filter((id) => !shown.has(id)));
  return {
    plannedTaskIds: daily.map((q) => q.id),
    doneTaskIds: [...new Set([...log.doneTaskIds.filter((id) => !shown.has(id) && !stale.has(id)), ...done])],
  };
}

export type WeekStatus = 'complete' | 'maintained' | 'partial';
/** 바쁜 주 최소 기준: 운동 2회, 기록한 날 평균 단백질 100g, 저녁 세안과 보습 5일 */
export function weekStatus(s: ProgramState, meals: readonly MealLog[], weekStart: ISODate, required: number): WeekStatus {
  const end = addDays(weekStart, 6);
  const inWeek = (d: ISODate) => d >= weekStart && d <= end;
  const workouts = s.workouts.filter((w) => w.finishedAt && inWeek(w.date)).length;
  if (workouts >= required) return 'complete';
  const byDay = new Map<ISODate, number>();
  for (const m of meals.filter((x) => inWeek(x.date))) byDay.set(m.date, (byDay.get(m.date) ?? 0) + m.proteinG);
  const protein = byDay.size >= 4 ? [...byDay.values()].reduce((a, b) => a + b, 0) / byDay.size : 0;
  const nights = s.dailyLogs.filter((d) => inWeek(d.date) && (d.doneTaskIds.includes('pm') || (d.doneTaskIds.includes('pm-cleanse') && d.doneTaskIds.includes('pm-moist')))).length;
  return workouts >= 2 && protein >= 100 && nights >= 5 ? 'maintained' : 'partial';
}

