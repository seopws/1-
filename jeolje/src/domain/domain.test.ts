import { describe, expect, it } from 'vitest';
import { addDays, diffDays, mondayOf, toISO, weekday } from './date';
import { createPlan, DEFAULT_PROFILE, emptyState } from './defaults';
import { ALL_EQUIPMENT, EXERCISES, isAvailable, resolveExercise } from './exercises';
import { CHARGE, dayCharges, DECAY, gauge } from './gauge';
import { buildIcs } from './ics';
import { clampKcal, dayTarget, KCAL_FLOOR, kcalAdvice, suggestMeal, PRESETS, type KcalInput } from './nutrition';
import { advancePhase, buildCycles, createPhases, phaseAt, phaseEnd, setPhaseStart, setPhaseWeeks, setPlanStart, totalWeeks } from './phases';
import { assignWeek, buildSession, estimateMinutes, repeatMissed, returnFactor, semesterRunMinutes, timeline, trimOrder, weekCompletion, weekContext, weekPlan, type ProgramState } from './program';
import { dueReview, weekReview } from './review';
import { decliningWeeks, overlaps, productWait, routine, stageGate, treatmentDue } from './skin';
import { e1rmSeries, lastingPain, plannedMuscleSets, stalls, weeklyBest } from './stats';
import { e1rm, liftResult, nextAccessory, nextAttempt, offsetAfter } from './strength';
import { goalProgress, targetPlan } from './targets';
import { dayTasks, snapshot, taskScore, weekStatus } from './tasks';
import { TEMPLATES, VACATION_6 } from './templates';
import type { DailyLog, EquipmentId, ExerciseId, ExerciseLog, SkinLog, TemplateId, WorkoutLog } from './types';

const PHASES = createPhases();
const st = (today: string, extra: Partial<ProgramState> = {}): ProgramState => ({ ...emptyState(today, PHASES), ...extra });
const day = (date: string, extra: Partial<DailyLog> = {}): DailyLog => ({ date, doneTaskIds: [], plannedTaskIds: [], ...extra });

/** 처방대로 수행한 운동 기록을 만든다 */
function perform(s: ProgramState, date: string, id: TemplateId, tweak: (x: ExerciseLog) => ExerciseLog = (x) => x): WorkoutLog {
  const at = { ...s, today: date };
  const session = buildSession(at, weekContext(at, date)!, id, date);
  return {
    id: `${date}-${id}`, date, templateId: id, finishedAt: 1,
    exercises: session.exercises.map((x) => tweak({
      exerciseId: x.exerciseId, plannedId: x.plannedId, role: x.role, target: { sets: x.sets, reps: x.reps, weightKg: x.weightKg },
      sets: Array.from({ length: x.sets }, () => ({ weightKg: x.weightKg ?? 0, reps: x.reps, rir: 1, depthOk: true, done: true })),
    })),
  };
}
const failOne = (lift: ExerciseId) => (x: ExerciseLog): ExerciseLog =>
  x.exerciseId === lift && x.role === 'main' ? { ...x, sets: x.sets.map((v, i) => (i === 0 ? { ...v, reps: v.reps - 1 } : v)) } : x;
const session = (s: ProgramState, date: string, id: TemplateId) => buildSession(s, weekContext(s, date)!, id, date);
const mainOf = (s: ProgramState, date: string, id: TemplateId, ex: ExerciseId) => {
  const x = session(s, date, id).exercises.find((e) => e.exerciseId === ex)!;
  return `${x.weightKg}kg ${x.sets}×${x.reps}`;
};

describe('날짜', () => {
  it('현지 시간 문자열을 쓴다', () => {
    expect(toISO(new Date(2026, 11, 28, 23, 59))).toBe('2026-12-28');
    expect(toISO(new Date(2026, 11, 28, 0, 0))).toBe('2026-12-28');
  });
  it('월말, 연말, 윤년을 넘는다', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(diffDays('2026-12-28', '2028-02-20')).toBe(60 * 7 - 1);
  });
  it('월요일을 0으로 센다', () => {
    expect(weekday('2026-12-28')).toBe(0);
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
  });
});

describe('구간', () => {
  it('60주를 빈틈없이 잇는다', () => {
    expect(totalWeeks(PHASES)).toBe(60);
    expect(PHASES.map((p) => p.startDate)).toEqual(['2026-12-28', '2027-02-22', '2027-03-08', '2027-06-28', '2027-07-05', '2027-08-30', '2027-09-06', '2027-12-27']);
    expect(phaseEnd(PHASES[7]!)).toBe('2028-02-20');
  });
  it('시험 주 초기값', () => {
    expect(PHASES[2]!.examWeeks).toEqual(['2027-04-19', '2027-06-14']);
    expect(PHASES[6]!.examWeeks).toEqual(['2027-10-18', '2027-12-13']);
  });
  it('한 주 늘리면 뒤 구간이 모두 한 주 밀린다', () => {
    const next = setPhaseWeeks(PHASES, 'p1-winter', 9);
    next.slice(1).forEach((p, i) => expect(p.startDate).toBe(addDays(PHASES[i + 1]!.startDate, 7)));
    expect(next[2]!.examWeeks).toEqual(['2027-04-26', '2027-06-21']);
  });
  it('구간 시작일을 옮기면 앞 구간 길이가 바뀐다', () => {
    const next = setPhaseStart(PHASES, 'p3-semester', '2027-03-01');
    expect(next[1]!.weeks).toBe(1);
    expect(next[2]!.startDate).toBe('2027-03-01');
  });
  it('시작일은 그 주 월요일로 맞춘다', () => {
    expect(setPlanStart(PHASES, '2027-01-06')[0]!.startDate).toBe('2027-01-04');
  });
  it('다음 구간으로 바로 넘어간다', () => {
    const next = advancePhase(PHASES, '2027-01-20');
    expect(phaseAt(next, '2027-01-20')!.phase.id).toBe('p2-transition');
  });
  it('학기를 네 주기로 나누고 마지막은 마무리 주기다', () => {
    expect(buildCycles(PHASES[2]!).map((c) => c.kind)).toEqual(['muscle', 'strength', 'muscle', 'final']);
    expect(buildCycles({ ...PHASES[2]!, weeks: 17 }).map((c) => [c.kind, c.weeks])).toEqual([['muscle', 4], ['strength', 4], ['muscle', 4], ['muscle', 1], ['final', 4]]);
  });
});

describe('첫 겨울방학 표', () => {
  it('1주차 월요일 스쿼트 60kg 4×5', () => expect(mainOf(st('2026-12-28'), '2026-12-28', 'v-legs-heavy', 'squat')).toBe('60kg 4×5'));
  it('7주차 화요일 벤치프레스 75kg 3×2', () => {
    const s = st('2027-02-09');
    const w = weekPlan({ ...s, today: '2027-02-08' }, weekContext(s, '2027-02-09')!);
    expect(w.byDate['2027-02-09']).toBe('v-push-heavy');
    expect(mainOf(s, '2027-02-09', 'v-push-heavy', 'bench')).toBe('75kg 3×2');
  });
  it('목요일 스쿼트와 금요일 벤치는 80%를 2.5kg 단위로 내린다', () => {
    const s = st('2027-01-04');
    expect(mainOf(s, '2027-01-07', 'v-legs-volume', 'squat')).toBe('50kg 4×6');
    expect(mainOf(st('2027-01-11'), '2027-01-15', 'v-push-volume', 'bench')).toBe('50kg 3×8');
  });
  it('5주차와 8주차는 보조 세트가 절반이고 8주차는 측정이다', () => {
    const five = session(st('2027-01-25'), '2027-01-25', 'v-legs-heavy');
    expect(five.exercises.map((x) => x.sets)).toEqual([3, 2, 2, 2, 2]);
    const eight = session(st('2027-02-15'), '2027-02-15', 'v-legs-heavy');
    expect(eight.exercises[0]!.test).toBe(true);
    expect(session(st('2027-02-17'), '2027-02-17', 'v-pull-heavy').exercises[0]!.test).toBe(true);
  });
  it('풀업 총 반복을 나눈다', () => {
    const x = session(st('2026-12-30'), '2026-12-30', 'v-pull-heavy').exercises[0]!;
    expect([x.totalReps, x.sets, x.reps]).toEqual([25, 5, 5]);
  });
  it('팔은 1~2주차 8세트, 3주차부터 10세트', () => {
    for (const [week, n] of [[2, 8], [3, 10]] as const) {
      const p = plannedMuscleSets(VACATION_6, { week });
      expect([p.biceps, p.triceps]).toEqual([n, n]);
    }
    expect(session(st('2027-01-09'), '2027-01-09', 'v-pull-volume').exercises.some((x) => x.exerciseId === 'dbCurl')).toBe(false);
    expect(session(st('2027-01-16'), '2027-01-16', 'v-pull-volume').exercises.some((x) => x.exerciseId === 'dbCurl')).toBe(true);
  });
  it('주간 세트가 우선순위 표와 같다', () => {
    const p = plannedMuscleSets(VACATION_6);
    expect([p.upperChest, p.chest, p.sideDelt, p.quads, p.hams]).toEqual([11, 20, 12, 14, 9]);
  });
});

describe('중량 자동 조절', () => {
  it('보정값 규칙', () => {
    expect(offsetAfter(0, ['easy'])).toBe(2.5);
    expect(offsetAfter(0, ['success'])).toBe(0);
    expect(offsetAfter(0, ['fail'])).toBe(-2.5);
    expect(offsetAfter(0, ['fail', 'fail'])).toBe(-7.5);
    expect(offsetAfter(0, ['fail', 'success', 'fail'])).toBe(-5);
    expect(offsetAfter(5, ['none', 'none'])).toBe(5);
  });
  it('1주차 벤치 한 세트를 실패하면 2주차는 60kg', () => {
    const s = st('2026-12-29');
    const failed = { ...s, workouts: [perform(s, '2026-12-29', 'v-push-heavy', failOne('bench'))], today: '2027-01-05' };
    expect(mainOf(failed, '2027-01-05', 'v-push-heavy', 'bench')).toBe('60kg 4×5');
    expect(mainOf(failed, '2027-01-04', 'v-legs-heavy', 'squat')).toBe('62.5kg 4×5');
  });
  it('마지막 세트에 3회 이상 남으면 +2.5kg, 회복 주는 보정값을 바꾸지 않는다', () => {
    const s = st('2027-01-18');
    const easy = perform(s, '2027-01-18', 'v-legs-heavy', (x) => ({ ...x, sets: x.sets.map((v) => ({ ...v, rir: 3 })) }));
    const s2 = { ...s, workouts: [easy], today: '2027-01-25' };
    expect(mainOf(s2, '2027-01-25', 'v-legs-heavy', 'squat')).toBe('57.5kg 3×5');
    const rec = perform(s2, '2027-01-25', 'v-legs-heavy', failOne('squat'));
    expect(mainOf({ ...s2, workouts: [easy, rec], today: '2027-02-01' }, '2027-02-01', 'v-legs-heavy', 'squat')).toBe('77.5kg 4×3');
  });
  it('깊이가 얕은 스쿼트와 가볍게 바꾼 세트는 성공이 아니다', () => {
    const base: ExerciseLog = { exerciseId: 'squat', role: 'main', target: { sets: 1, reps: 5, weightKg: 60 }, sets: [{ weightKg: 60, reps: 5, rir: 3, depthOk: true, done: true }] };
    expect(liftResult(base)).toBe('easy');
    expect(liftResult({ ...base, sets: [{ ...base.sets[0]!, depthOk: false }] })).toBe('fail');
    expect(liftResult({ ...base, sets: [{ ...base.sets[0]!, weightKg: 57.5 }] })).toBe('fail');
  });
  it('보조 종목은 모든 세트가 +2회일 때만 올리고 통증이 있으면 멈춘다', () => {
    const log = (reps: number[], pain?: 'mild'): ExerciseLog => ({ exerciseId: 'legCurl', target: { sets: 2, reps: 12, weightKg: 25 }, sets: reps.map((r) => ({ weightKg: 25, reps: r, done: true })), pain });
    expect(nextAccessory(log([14, 14]), 2.5, 0)).toMatchObject({ weightKg: 27.5, raised: true });
    expect(nextAccessory(log([14, 13]), 2.5, 0).weightKg).toBe(25);
    expect(nextAccessory(log([14, 14], 'mild'), 2.5, 0)).toMatchObject({ weightKg: 25, heldByPain: true });
  });
  it('1회 최대 추정은 두 식의 평균이고 10회까지만 쓴다', () => {
    expect(e1rm(70, 3)).toBeCloseTo((77 + 70 * 36 / 34) / 2);
    expect(e1rm(70, 11)).toBeNull();
  });
  it('측정은 성공하면 5kg, 힘들었으면 2.5kg, 실패하면 끝', () => {
    expect([nextAttempt(80, 'easy'), nextAttempt(80, 'hard'), nextAttempt(80, 'fail')]).toEqual([85, 82.5, null]);
  });
});

describe('기구', () => {
  it('없는 기구의 종목은 나오지 않는다', () => {
    for (const missing of ALL_EQUIPMENT) {
      const equipment = ALL_EQUIPMENT.filter((e) => e !== missing) as EquipmentId[];
      for (const t of Object.values(TEMPLATES)) {
        const date = t.id.startsWith('v') ? '2027-01-16' : '2027-03-10';
        const s = st(date, { profile: { ...DEFAULT_PROFILE, equipment } });
        for (const x of session(s, date, t.id).exercises) expect(isAvailable(x.exerciseId, equipment)).toBe(true);
      }
    }
  });
  it('대체 종목 표를 따른다', () => {
    const without = (...m: EquipmentId[]) => ALL_EQUIPMENT.filter((e) => !m.includes(e));
    expect(resolveExercise('squat', without('rack'), [])).toBe('smithSquat');
    expect(resolveExercise('legCurl', without('legCurl'), [])).toBe('dbRdl');
    expect(resolveExercise('seatedRow', without('seatedRow'), [])).toBe('oneArmRow');
    expect(resolveExercise('latPulldown', without('latPulldown'), [])).toBe('pullup');
    expect(resolveExercise('legRaise', without('pullupBar'), [])).toBe('reverseCrunch');
    expect(resolveExercise('innerThigh', without('hipMachine'), [])).toBeNull();
  });
  it('목록에 없는 가슴 기구는 종목 자체가 없다', () => {
    expect(Object.values(EXERCISES).some((e) => /케이블 플라이|체스트프레스/.test(e.name))).toBe(false);
  });
});

describe('주간 배치', () => {
  const base = { ids: VACATION_6, required: 6, days: [0, 1, 2, 3, 4, 5], weekStart: '2026-12-28', postponed: [] as string[], done: [] as { date: string; templateId: TemplateId }[] };
  it('월요일을 놓치면 순서대로 밀고 일요일까지 쓴다', () => {
    const r = assignWeek({ ...base, today: '2026-12-29' });
    expect(r.byDate['2026-12-29']).toBe('v-legs-heavy');
    expect(r.byDate['2027-01-03']).toBe('v-pull-volume');
    expect(r.dropped).toEqual([]);
  });
  it('다 못 하면 볼륨 날부터 뺀다', () => {
    const r = assignWeek({ ...base, today: '2026-12-31' });
    expect(Object.values(r.byDate)).toEqual(['v-legs-heavy', 'v-push-heavy', 'v-pull-heavy', 'v-legs-volume']);
    expect(r.dropped).toEqual(['v-pull-volume', 'v-push-volume']);
  });
  it('하루 미루면 다음 날부터 배치한다', () => {
    expect(assignWeek({ ...base, today: '2026-12-28', postponed: ['2026-12-28'] }).byDate['2026-12-29']).toBe('v-legs-heavy');
  });
  it('학기는 D를 못 해도 A, B, C만 남긴다', () => {
    const r = assignWeek({ ids: ['s-a', 's-b', 's-c', 's-d'], required: 3, days: [0, 2, 4, 5], weekStart: '2027-03-08', today: '2027-03-09', done: [], postponed: [] });
    expect(r.byDate).toEqual({ '2027-03-10': 's-a', '2027-03-12': 's-b', '2027-03-13': 's-c' });
    expect(r.dropped).toEqual(['s-d']);
  });
});

describe('학기', () => {
  const semester = (squat: number, bench: number, today: string, extra: Partial<ProgramState> = {}) =>
    st(today, { maxTests: [{ id: 't', date: '2027-02-16', squatKg: squat, benchKg: bench, pullupReps: 12 }], ...extra });

  it('기준값 82.5kg이면 1번째 주기 첫 주 벤치 57.5kg 4×8', () => expect(mainOf(semester(90, 82.5, '2027-03-10'), '2027-03-10', 's-b', 'bench')).toBe('57.5kg 4×8'));
  it('기준값 85kg이면 2번째 주기 3주차 처방 72.5kg 4×3. 시험 주와 자리를 바꿔 4월 26일 주에 뜬다', () => {
    const s = semester(90, 85, '2027-04-28');
    const ctx = weekContext(s, '2027-04-28')!;
    expect([ctx.cycle!.index, ctx.tableWeek]).toEqual([1, 3]);
    expect(mainOf(s, '2027-04-28', 's-b', 'bench')).toBe('72.5kg 4×3');
  });
  it('시험 주가 없으면 2번째 주기 3주차가 그대로 3주차에 뜬다', () => {
    const phases = PHASES.map((p) => ({ ...p, examWeeks: [] }));
    expect(mainOf({ ...semester(90, 85, '2027-04-21'), phases }, '2027-04-21', 's-b', 'bench')).toBe('72.5kg 4×3');
  });
  it('4월 19일 주는 시험 주이고 A와 B의 앞 세 종목만 40분 안에 한다', () => {
    const s = semester(90, 82.5, '2027-04-19');
    const ctx = weekContext(s, '2027-04-19')!;
    expect(ctx.exam).toBe(true);
    expect(weekPlan(s, ctx).sessions).toEqual(['s-a', 's-b']);
    for (const id of ['s-a', 's-b'] as const) {
      const x = session(s, '2027-04-19', id).exercises;
      expect(x).toHaveLength(3);
      expect(estimateMinutes(x)).toBeLessThanOrEqual(40);
    }
  });
  it('한 주기를 모두 성공하면 스쿼트 +5kg, 벤치 +2.5kg. 실패한 종목은 그대로', () => {
    let s = semester(90, 82.5, '2027-03-08');
    for (let w = 0; w < 4; w++) {
      for (const [d, id] of [[0, 's-a'], [2, 's-b'], [4, 's-c']] as const) {
        const date = addDays('2027-03-08', w * 7 + d);
        s = { ...s, workouts: [...s.workouts, perform(s, date, id, w === 1 ? failOne('bench') : undefined)] };
      }
    }
    s = { ...s, today: '2027-04-05' };
    const c = timeline(s).cycles;
    expect(c[0]!.results).toEqual({ squat: 'raised', bench: 'repeated' });
    expect([c[1]!.base.squat, c[1]!.base.bench]).toEqual([95, 82.5]);
  });
  it('회복 주에는 C의 스쿼트와 벤치를 60%로 낮춘다', () => {
    const s = semester(100, 80, '2027-04-02');
    expect(mainOf(s, '2027-04-02', 's-c', 'squat')).toBe('60kg 4×6');
    expect(mainOf(semester(100, 80, '2027-03-12'), '2027-03-12', 's-c', 'squat')).toBe('70kg 4×6');
  });
  it('측정값이 낮아도 새 기준값이 된다', () => {
    const s = semester(90, 82.5, '2027-07-05', {});
    const low = { ...s, maxTests: [...s.maxTests, { id: 'x', date: '2027-06-23', benchKg: 80, squatKg: 92.5, pullupReps: 13 }] };
    expect(timeline(low).phaseBase['p5-summer']).toMatchObject({ bench: 80, squat: 92.5, pullupReps: 13 });
  });
  it('부위별 주간 세트가 표와 같다', () => {
    const pick = (p: ReturnType<typeof plannedMuscleSets>) => [p.upperChest, p.chest, p.sideDelt, p.back, p.biceps, p.triceps, p.quads, p.hams];
    expect(pick(plannedMuscleSets(['s-a', 's-b', 's-c']))).toEqual([7, 14, 8, 11, 5, 5, 8, 6]);
    expect(pick(plannedMuscleSets(['s-a', 's-b', 's-c', 's-d']))).toEqual([11, 18, 12, 17, 8, 8, 11, 6]);
    expect(pick(plannedMuscleSets(['s-a', 's-b', 's-c', 's-d'], { growth: true }))).toEqual([14, 21, 12, 19, 10, 10, 11, 6]);
  });
  it('A, B, C면 100%, D는 추가 달성', () => {
    expect(weekCompletion(3, 3)).toEqual({ pct: 100, extra: 0 });
    expect(weekCompletion(4, 3)).toEqual({ pct: 100, extra: 1 });
    const s = semester(90, 82.5, '2027-03-13');
    const done = { ...s, workouts: ([['2027-03-08', 's-a'], ['2027-03-10', 's-b'], ['2027-03-12', 's-c']] as const).map(([d, id]) => perform(s, d, id)) };
    const w = weekPlan(done, weekContext(done, '2027-03-13')!);
    expect(weekCompletion(w.done.length, w.required).pct).toBe(100);
    const next = { ...done, today: '2027-03-15' };
    expect(weekPlan(next, weekContext(next, '2027-03-15')!).next).toEqual({ date: '2027-03-15', templateId: 's-a' });
  });
  it('러닝은 30분에서 4주마다 5분씩, 50분까지', () => {
    const at = (d: string) => semesterRunMinutes(PHASES, phaseAt(PHASES, d)!);
    expect([at('2027-03-08'), at('2027-04-05'), at('2027-06-21'), at('2027-09-06'), at('2027-12-20')]).toEqual([30, 35, 45, 50, 50]);
  });
  it('80분을 넘기면 마지막 종목부터 줄이고 메인은 넣지 않는다', () => {
    const x = session(semester(90, 82.5, '2027-03-10'), '2027-03-10', 's-b').exercises;
    const order = trimOrder(x, 'semester');
    expect(x[order[0]!]!.exerciseId).toBe('pushdown');
    expect(order.every((i) => x[i]!.role === 'accessory')).toBe(true);
  });
});

describe('여름과 다음 겨울방학', () => {
  const s = st('2027-07-05', { maxTests: [{ id: 't', date: '2027-06-23', squatKg: 100, benchKg: 87.5, pullupReps: 13 }] });
  it('기준값의 비율을 쓴다', () => {
    expect(mainOf(s, '2027-07-05', 'v-legs-heavy', 'squat')).toBe('77.5kg 4×5');
    expect(mainOf({ ...s, today: '2027-08-16' }, '2027-08-17', 'v-push-heavy', 'bench')).toBe('80kg 3×2');
  });
  it('풀업은 최대의 3배에서 매주 3회씩, 5주차는 절반', () => {
    const total = (d: string) => weekContext({ ...s, today: d }, d)!.pullupTotal;
    expect([total('2027-07-05'), total('2027-07-12'), total('2027-08-02'), total('2027-08-09')]).toEqual([39, 42, 26, 54]);
  });
});

describe('정체와 공백', () => {
  const w = (type: 'build' | 'recovery' | 'test', table: number, exam = false) => ({ type, table, exam });
  it('일주일 쉬면 그 주를 다시 하고 회복 주를 뺀다', () => {
    const r = repeatMissed([w('build', 1), w('build', 2), w('build', 3), w('recovery', 4)], [false, true, false, false]);
    expect(r.map((x) => x.table)).toEqual([1, 2, 2, 3]);
  });
  it('측정 주와 시험 주는 날짜를 지킨다', () => {
    const r = repeatMissed([w('build', 1), w('build', 2), w('recovery', 3, true), w('test', 4)], [true, false, false, false]);
    expect(r.map((x) => x.table)).toEqual([1, 1, 3, 4]);
  });
  it('방학 2주차를 통째로 쉬면 3주차 달력에 2주차 표가 뜬다', () => {
    const s = st('2026-12-28');
    const rested = { ...s, workouts: [perform(s, '2026-12-28', 'v-legs-heavy')], today: '2027-01-11' };
    expect(mainOf(rested, '2027-01-11', 'v-legs-heavy', 'squat')).toBe('62.5kg 4×5');
    expect(weekContext(rested, '2027-01-11')!.repeated).toBe(true);
  });
  it('2주 넘게 쉬면 90%, 95%, 100%', () => {
    const d = ['2027-01-01', '2027-01-20', '2027-01-22'];
    expect(returnFactor(['2027-01-01'], '2027-01-15')).toBe(1);
    expect(returnFactor(['2027-01-01'], '2027-01-16')).toBe(0.9);
    expect(returnFactor(d, '2027-01-26')).toBe(0.9);
    expect(returnFactor(d, '2027-01-28')).toBe(0.95);
    expect(returnFactor(d, '2027-02-03')).toBe(1);
  });
  it('두 주기 연속 오르지 않으면 정체로 보고 한 단계씩 올린다', () => {
    const c = (squat: 'raised' | 'repeated' | 'running') => ({ results: { squat, bench: 'raised' } }) as never;
    expect(stalls({ phaseBase: {}, cycles: [c('repeated')] })).toEqual([]);
    expect(stalls({ phaseBase: {}, cycles: [c('repeated'), c('repeated'), c('running')] })[0]).toMatchObject({ lift: 'squat', step: 1 });
    expect(stalls({ phaseBase: {}, cycles: [c('repeated'), c('repeated'), c('repeated')] })[0]!.step).toBe(2);
    expect(stalls({ phaseBase: {}, cycles: [c('repeated'), c('raised'), c('repeated')] })).toEqual([]);
  });
  it('세트를 못 하고 통증만 표시한 날도 다음 증량을 멈춘다', () => {
    let s = st('2026-12-28');
    s = { ...s, workouts: [perform(s, '2026-12-28', 'v-legs-heavy', (x) => ({ ...x, sets: x.sets.map((v) => ({ ...v, reps: v.reps + 2 })) }))] };
    const curl = (state: ProgramState) => session(state, '2027-01-04', 'v-legs-heavy').exercises.find((x) => x.exerciseId === 'legCurl')!;
    expect([curl(s).raised, curl(s).weightKg]).toEqual([true, 27.5]);
    const hurt: WorkoutLog = { id: 'p', date: '2026-12-31', templateId: 'v-legs-volume', finishedAt: 1, exercises: [{ exerciseId: 'legCurl', role: 'accessory', sets: [], pain: 'sharp' }] };
    const after = curl({ ...s, workouts: [...s.workouts, hurt] });
    expect([after.raised, after.weightKg, after.heldByPain]).toEqual([false, 25, true]);
  });
  it('통증이 1주 넘게 이어지면 알린다', () => {
    const p = (date: string, pain?: 'mild'): WorkoutLog => ({ id: date, date, templateId: 's-a', exercises: [{ exerciseId: 'squat', sets: [], pain }] });
    expect(lastingPain([p('2027-01-04', 'mild'), p('2027-01-11', 'mild')], 'squat')).toBe(true);
    expect(lastingPain([p('2027-01-04', 'mild'), p('2027-01-07'), p('2027-01-11', 'mild')], 'squat')).toBe(false);
  });
});

describe('식단', () => {
  it('시작값 2,200kcal / 130 / 295 / 55', () => {
    expect(createPlan(PHASES[0]!, DEFAULT_PROFILE, 65)).toMatchObject({ kcal: 2200, proteinG: 130, carbG: 295, fatG: 55 });
  });
  it('1학기 시작값 2,600kcal / 130 / 360 / 70', () => {
    expect(createPlan(PHASES[2]!, DEFAULT_PROFILE, 63)).toMatchObject({ kcal: 2600, proteinG: 130, carbG: 360, fatG: 70 });
  });
  it('전환 2주차, 여름 5주차, 시험 주는 유지 칼로리다', () => {
    const t = createPlan(PHASES[1]!, DEFAULT_PROFILE, 63);
    expect(dayTarget(t, PHASES[1]!, '2027-03-01').kcal - dayTarget(t, PHASES[1]!, '2027-02-22').kcal).toBe(150);
    const sem = createPlan(PHASES[2]!, DEFAULT_PROFILE, 63);
    expect(dayTarget(sem, PHASES[2]!, '2027-04-20')).toMatchObject({ kcal: 2350, mode: 'maintain' });
    const sum = createPlan(PHASES[4]!, DEFAULT_PROFILE, 66.5);
    expect(dayTarget(sum, PHASES[4]!, '2027-08-02').kcal - sum.kcal).toBe(300);
  });
  const cut: KcalInput = { mode: 'cut', currentKcal: 2200, avgNow: 64, avgBefore: 64.6, waistNow: 80, waistBefore: 81, daysSinceChange: 20 };
  it('감량 조정표', () => {
    expect(kcalAdvice(cut).change).toBe(0);
    expect(kcalAdvice({ ...cut, avgBefore: 65 }).change).toBe(150);
    expect(kcalAdvice({ ...cut, avgBefore: 64, waistBefore: 80 }).change).toBe(-100);
    expect(kcalAdvice({ ...cut, avgBefore: 64, waistBefore: 81 }).change).toBe(0);
    expect(kcalAdvice({ ...cut, avgNow: 62, avgBefore: 62.5 }).toMaintenance).toBe(true);
  });
  it('증량 조정표', () => {
    const bulk: KcalInput = { ...cut, mode: 'bulk', currentKcal: 2600, waistNow: 80, waistBefore: 79, daysSinceChange: 40 };
    expect(kcalAdvice({ ...bulk, avgBefore: 63.8 }).change).toBe(150);
    expect(kcalAdvice({ ...bulk, avgBefore: 63.2 }).change).toBe(0);
    expect(kcalAdvice({ ...bulk, avgBefore: 62.4 }).change).toBe(-150);
    expect(kcalAdvice({ ...bulk, waistNow: 83.5 }).toMaintenance).toBe(true);
  });
  it('어떤 입력에서도 1,900kcal 아래로 내려가지 않는다', () => {
    const vals = [null, 40, 55, 61.9, 62, 62.1, 64, 70, 120];
    for (const mode of ['cut', 'bulk', 'maintain'] as const) for (const currentKcal of [1900, 1901, 1950, 1999, 2000, 2600])
      for (const avgNow of vals) for (const avgBefore of vals) for (const waistNow of [null, 70, 80]) for (const waistBefore of [null, 70, 80]) for (const daysSinceChange of [null, 3, 40]) {
        const a = kcalAdvice({ mode, currentKcal, avgNow, avgBefore, waistNow, waistBefore, daysSinceChange });
        expect(currentKcal + a.change).toBeGreaterThanOrEqual(KCAL_FLOOR);
      }
    expect(clampKcal(-5)).toBe(1900);
    const tiny = createPlan(PHASES[0]!, { ...DEFAULT_PROFILE, sex: 'female', birthYear: 1950, heightCm: 140 }, 40);
    expect(tiny.kcal).toBe(1900);
    for (const p of PHASES) for (let w = 0; w < p.weeks; w++) expect(dayTarget({ ...tiny, kcal: 1500 }, p, addDays(p.startDate, w * 7)).kcal).toBeGreaterThanOrEqual(1900);
  });
  it('모자란 단백질을 채울 끼니를 하나 고르고 알레르기는 뺀다', () => {
    expect(suggestMeal(PRESETS, 20, [])).toBeNull();
    expect(suggestMeal(PRESETS, 24, [])!.id).toBe('protein');
    expect(suggestMeal(PRESETS, 25, ['계란'])!.id).toBe('hoedeopbap');
  });
});

describe('피부', () => {
  const log = (date: string, lesionCount: number, sting: 0 | 1 | 2 = 0): SkinLog => ({ id: date, date, stage: 1, lesionCount, oil: 0, sting, itch: 0, shaved: false, dairy: false, whey: false, redFlags: [] });
  const paused = [{ id: 'v', name: '비타민C 앰플', startDate: '2026-12-28', prescribed: false, retry: true }, { id: 'n', name: '나이아신아마이드 10% 앰플', startDate: '2026-12-28', prescribed: false, retry: true }];
  it('1·2단계에는 비타민C와 나이아신아마이드가 나오지 않는다', () => {
    for (const stage of [1, 2] as const) {
      const r = routine({ stage, stageStart: '2026-12-28' }, paused, '2026-12-28');
      expect([...r.am, ...r.pm].map((x) => x.label).join()).not.toMatch(/비타민|나이아신/);
    }
    expect(routine({ stage: 3, stageStart: '2026-12-28' }, paused, '2026-12-28').pm.map((x) => x.label)).toContain('비타민C 앰플');
  });
  it('2주가 지나고 따가움이 0~1점이면 2단계로 갈 수 있다', () => {
    const state = { stage: 1 as const, stageStart: '2026-12-28' };
    expect(stageGate(state, [log('2027-01-10', 5)], '2027-01-10').ready).toBe(false);
    expect(stageGate(state, [log('2027-01-10', 5)], '2027-01-11').ready).toBe(true);
    expect(stageGate(state, [log('2027-01-10', 5, 2)], '2027-01-11').ready).toBe(false);
  });
  it('4주 연속 줄어야 3단계', () => {
    const weeks = [10, 9, 8, 7, 6].map((avg, i) => ({ week: addDays('2027-01-18', i * 7), avg }));
    expect(decliningWeeks(weeks, '2027-02-22')).toBe(4);
    expect(decliningWeeks([...weeks.slice(0, 4), { week: weeks[4]!.week, avg: 7 }], '2027-02-22')).toBe(0);
  });
  it('치료 성분은 이틀에 한 번, 처방이 있으면 처방만', () => {
    const t = { id: 'benzoyl' as const, startDate: '2027-01-11', everyDays: 2 as const };
    expect([treatmentDue(t, '2027-01-11'), treatmentDue(t, '2027-01-12')]).toEqual([true, false]);
    const r = routine({ stage: 2, stageStart: '2027-01-11', treatment: t }, [{ id: 'rx', name: '처방 연고', startDate: '2027-01-11', prescribed: true, slot: 'pm' }], '2027-01-11');
    expect(r.pm.map((x) => x.label)).toEqual(['순한 클렌저 세안', '처방 연고', '수분크림']);
  });
  it('3주 이상 쌓이면 트러블이 많던 때와 겹친 항목만 보여준다', () => {
    // 6일마다 유제품을 먹고 그날부터 사흘 동안 트러블이 는다. 면도는 이틀에 한 번으로 트러블과 무관하다.
    const logs = Array.from({ length: 36 }, (_, i): SkinLog => ({
      id: String(i), date: addDays('2027-01-04', i), stage: 1, lesionCount: i % 6 < 3 ? 12 : 6, oil: 0, sting: 0, itch: 0, shaved: i % 2 === 0, dairy: i % 6 === 0, whey: false, redFlags: [],
    }));
    expect(overlaps(logs.slice(0, 20), [], [])).toEqual([]);
    const found = overlaps(logs, [], []);
    expect(found.map((o) => o.label)).toEqual(['유제품 먹은 날']);
    expect([found[0]!.withAvg, found[0]!.days]).toEqual([12, 6]);
  });
  it('새 제품은 2주에 하나', () => {
    const p = [{ id: 'a', name: 'a', startDate: '2027-01-11', prescribed: false }];
    expect(productWait(p, '2027-01-20')).toBe('2027-01-25');
    expect(productWait(p, '2027-01-25')).toBeNull();
  });
});

describe('오늘 할 일과 완료율', () => {
  const input = (s: ProgramState, date = s.today) => ({ s, date, meals: [], products: [], skinLogs: [] });
  it('휴식일은 쉰 것도 완료로 센다', () => {
    const t = dayTasks(input(st('2027-01-03', { dailyLogs: [], workouts: VACATION_6.map((id, i) => ({ id: String(i), date: addDays('2026-12-28', i), templateId: id, exercises: [], finishedAt: 1 })) })));
    expect(t.daily[0]).toMatchObject({ id: 'rest', done: true });
  });
  it('운동 날에는 유산소가 함께 나오고 하체 날에는 없다', () => {
    expect(dayTasks(input(st('2026-12-28'))).daily.map((x) => x.id)).not.toContain('cardio');
    const s = st('2026-12-29');
    expect(dayTasks(input({ ...s, workouts: [perform(s, '2026-12-28', 'v-legs-heavy')] })).daily.map((x) => x.id)).toContain('cardio');
  });
  it('완료율은 그날 계획된 항목만으로 계산하고 저장해도 하위 체크가 남는다', () => {
    const s = st('2026-12-28', { dailyLogs: [day('2026-12-28', { doneTaskIds: ['am-cleanse', 'am-moist', 'am-spf', 'pm-moist'], weightKg: 65 })] });
    const t = dayTasks(input(s));
    const score = taskScore(t.daily);
    expect(score.done).toBe(2);
    const snap = snapshot(s.dailyLogs[0]!, t.daily, t.weekly);
    expect(snap.doneTaskIds).toEqual(expect.arrayContaining(['am-cleanse', 'pm-moist', 'am', 'weight']));
    expect(snap.plannedTaskIds).toHaveLength(score.total);
  });
  it('바쁜 주 최소 기준을 지키면 유지 성공', () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays('2027-03-08', i));
    const s = st('2027-03-14', {
      workouts: ['2027-03-08', '2027-03-10'].map((d) => ({ id: d, date: d, templateId: 's-a', exercises: [], finishedAt: 1 })),
      dailyLogs: days.map((d) => day(d, { doneTaskIds: ['pm-cleanse', 'pm-moist'] })),
    });
    const meals = days.map((d) => ({ id: d, date: d, slot: 'lunch' as const, name: 'x', kcal: 1, proteinG: 100 }));
    expect(weekStatus(s, meals, '2027-03-08', 3)).toBe('maintained');
    expect(weekStatus(s, [], '2027-03-08', 3)).toBe('partial');
  });
});

describe('주간 점검', () => {
  it('일요일 저녁에 뜨고 승인하면 사라진다', () => {
    const s = st('2027-01-03', { dailyLogs: [day('2026-12-30')] });
    expect(dueReview(s, 17)).toBeNull();
    expect(dueReview(s, 18)).toBe('2026-12-28');
    const review = { weekStart: '2026-12-28', approvedAt: '2027-01-03', kcalBefore: 2200, kcalAfter: 2200, holdLifts: [] };
    expect(dueReview({ ...s, reviews: [review] }, 18)).toBeNull();
  });
  it('다음 주 중량을 보여주고, 증량을 보류할 수 있다', () => {
    const s = st('2026-12-28');
    const easy = perform(s, '2026-12-28', 'v-legs-heavy', (x) => ({ ...x, sets: x.sets.map((v) => ({ ...v, rir: 3 })) }));
    const now = { ...s, workouts: [easy], today: '2027-01-03' };
    expect(weekReview(now, [], [], '2026-12-28')!.lifts[0]).toMatchObject({ result: 'easy', change: 2.5, next: { kg: 65 } });
    expect(weekReview(now, [], [], '2026-12-28', ['squat'])!.lifts[0]).toMatchObject({ change: 0, next: { kg: 62.5 } });
  });
});

describe('목표', () => {
  it('방학 목표 100/120/20으로 달성률을 계산한다', () => {
    const start = { benchKg: 75, squatKg: 75, pullupReps: 8 };
    const goals = st('2027-02-20').settings.goals;
    expect(goals).toMatchObject({ benchKg: 100, squatKg: 120, pullupReps: 20 });
    expect(goalProgress(goals, [], [], start, '2026-12-28').map((g) => g.pct)).toEqual([0, 0, 0]);
    const p = goalProgress(goals, [{ id: 'a', date: '2027-02-16', benchKg: 82.5, squatKg: 90, pullupReps: 12 }], [], start, '2027-02-20');
    expect(p.map((g) => g.pct)).toEqual([30, 33, 33]);
  });
  it('측정하면 남은 중간 지점을 실제 속도로 다시 계산한다', () => {
    const t = targetPlan(PHASES, [{ id: 'a', date: '2027-02-16', benchKg: 78.75 }], []);
    expect(t.checkpoints[1]!.target.benchKg).toBe(82.5);
    expect(t.checkpoints[1]!.target.squatKg).toBe(100);
    expect(t.notes).toHaveLength(1);
  });
});

describe('그래프', () => {
  it('가벼운 날과 회복 주를 빼고 한 주에 한 점만 남긴다', () => {
    let s = st('2026-12-28');
    for (const [d, id] of [['2026-12-28', 'v-legs-heavy'], ['2026-12-31', 'v-legs-volume'], ['2027-01-04', 'v-legs-heavy'], ['2027-01-11', 'v-legs-heavy'], ['2027-01-18', 'v-legs-heavy'], ['2027-01-25', 'v-legs-heavy'], ['2027-02-01', 'v-legs-heavy']] as const) {
      s = { ...s, today: d };
      s = { ...s, workouts: [...s.workouts, perform(s, d, id)] };
    }
    const points = weeklyBest(s, timeline(s), e1rmSeries(s.workouts, 'squat'));
    expect(points.map((p) => p.date)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-02-01']);
    expect(points.every((p, i) => i === 0 || p.value > points[i - 1]!.value)).toBe(true);
  });
});

describe('테스토스테론 게이지', () => {
  const sum = (k: (keyof typeof CHARGE)[]) => k.reduce((n, x) => n + CHARGE[x], 0);
  it('다 지키면 오르고, 운동만 빼먹으면 내려가고, 휴식일에는 떨어지지 않는다', () => {
    expect(sum(['workout', 'cardio', 'protein', 'kcal', 'sleep']) - DECAY).toBe(14);
    expect(sum(['protein', 'kcal', 'sleep']) - DECAY).toBeLessThan(0);
    expect(sum(['rest']) - DECAY).toBe(0);
  });
  it('운동하면 충전되고 안 하면 떨어진다', () => {
    const s = st('2026-12-28', { dailyLogs: [day('2026-12-28', { plannedTaskIds: ['workout'] })] });
    const before = gauge(s, []);
    expect([before.level, before.ifWorkout, before.ifStop]).toEqual([50, 66, 36]);
    const after = gauge({ ...s, workouts: [perform(s, '2026-12-28', 'v-legs-heavy')] }, []);
    expect([after.level, after.ifWorkout, after.ifStop]).toEqual([66, null, 52]);
    expect(gauge({ ...s, today: '2026-12-29', dailyLogs: [...s.dailyLogs, day('2026-12-29', { plannedTaskIds: ['workout'] })] }, []).level).toBe(36);
  });
  it('0과 100 사이를 벗어나지 않는다', () => {
    expect(gauge(st('2027-02-20'), []).level).toBeGreaterThanOrEqual(0);
    const history = gauge(st('2027-02-20'), []).history.map((h) => h.level);
    expect(Math.min(...history)).toBeGreaterThanOrEqual(0);
  });
  it('굶은 날은 오르지 않고 떨어진다', () => {
    const s = st('2026-12-29');
    const meals = ['a', 'b', 'c'].map((id) => ({ id, date: '2026-12-28', slot: 'lunch' as const, name: id, kcal: 400, proteinG: 50 }));
    expect(dayCharges(s, meals, '2026-12-28', true)).toEqual(['protein', 'underEat']);
  });
  it('미룬 날은 휴식으로 치지 않는다', () => {
    const s = st('2026-12-28', { dailyLogs: [day('2026-12-28', { plannedTaskIds: ['rest'], postponed: true })] });
    expect(dayCharges(s, [], '2026-12-28', false)).toEqual([]);
  });
});

describe('캘린더 파일', () => {
  it('줄 길이와 끝을 지키고 구간별 운동 요일을 넣는다', () => {
    const ics = buildIcs({ phases: PHASES, alarms: { am: '07:30', workout: '18:00', pm: '22:30' }, daysOf: (p) => (p.kind === 'vacation' ? [0, 1, 2, 3, 4, 5] : [0, 2, 4]), from: '2026-12-25', stampUtc: '20261225T000000Z' });
    const lines = ics.split('\r\n');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics).toContain('DTSTART:20261228T073000');
    expect(ics.replaceAll('\r\n ', '')).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA;UNTIL=20270221T235900');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10);
  });
});
