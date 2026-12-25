import { describe, expect, it } from 'vitest';
import { alternatives, EXERCISES } from '@/data/exercises';
import { addDays } from '@/domain/date';
import { achievement, est1Rm, roundTo2_5 } from '@/domain/oneRm';
import { adherence, buildSession, dayPlan, estimateMinutes, isPaused, nextSet, plannedWeekSets, restAfter, vacationWeek, weekContext, weekProgress } from '@/domain/schedule';
import { accessoryTarget, comebackFactor, pullupTotal, replayBase, splitReps, targetKg, warmupSets, workoutPrs, workoutVolume } from '@/domain/training';
import type { WeeklyReview, WorkoutLog } from '@/types';
import { data, main, perform } from './helpers';

const START = '2026-12-28';
const day = (week: number, wd: number) => addDays(START, week * 7 + wd);
const approve = (week: number, approved = true): WeeklyReview => ({ id: `r${week}`, weekStartDate: day(week, 0), approved, adjustments: {}, createdAt: '' });
const VAC = ['LEG1', 'PUSH1', 'PULL1', 'LEG2', 'PUSH2', 'PULL2'];

/** weeks주 동안 방학 루틴을 모두 수행한다 */
function run(weeks: number, o: { reviews?: boolean; edit?: Parameters<typeof perform>[3]; from?: number } = {}) {
  const d = data();
  for (let w = o.from ?? 0; w < weeks; w++) {
    VAC.forEach((r, i) => { d.workouts = [...d.workouts, perform(d, day(w, i), r, o.edit)]; });
    if (o.reviews !== false) d.reviews = [...d.reviews, approve(w)];
  }
  return d;
}

describe('1RM과 달성률', () => {
  it('70kg 3회는 약 75kg', () => {
    expect(roundTo2_5(est1Rm(70, 3)!)).toBe(75);
    expect(est1Rm(60, 11)).toBeUndefined();
    expect(est1Rm(100, 1)).toBe(100);
  });
  it('달성률은 감량 목표에도 같은 식을 쓴다', () => {
    expect(achievement(75, 100, 87.5)).toBe(50);
    expect(achievement(65, 63, 64)).toBe(50);
    expect(achievement(65, 63, 66)).toBe(0);
    expect(achievement(65, 65, 60)).toBe(100);
  });
});

describe('방학 중량', () => {
  it('1주차 57.5kg 4×5, 2주차 60kg', () => {
    const d = data();
    expect(main(d, day(0, 0), 'LEG1', 'squat')).toEqual(Array(4).fill('57.5x5'));
    expect(main(d, day(0, 1), 'PUSH1', 'bench')).toEqual(Array(4).fill('57.5x5'));
    const d1 = run(1);
    expect(main(d1, day(1, 0), 'LEG1', 'squat')).toEqual(Array(4).fill('60x5'));
    expect(main(d1, day(1, 1), 'PUSH1', 'bench')).toEqual(Array(4).fill('60x5'));
  });
  it('1주차 벤치 한 세트를 실패하면 2주차는 57.5kg (승인 없이도 바로 내린다)', () => {
    const d = run(1, { reviews: false, edit: (_s, ex, i) => (ex === 'bench' && i === 3 ? { reps: 4 } : {}) });
    expect(replayBase(d, day(1, 0)).baseKg).toEqual({ squat: 75, bench: 72.5 });
    expect(main(d, day(1, 1), 'PUSH1', 'bench')[0]).toBe('57.5x5');
    expect(replayBase({ ...d, reviews: [approve(0, false)] }, day(1, 0)).baseKg.bench).toBe(75);
  });
  it('2회 연속 미달이면 누적 -7.5kg', () => {
    const d = run(2, { edit: (_s, ex, i) => (ex === 'bench' && i === 0 ? { reps: 1 } : {}) });
    expect(replayBase(d, day(2, 0)).baseKg.bench).toBe(67.5);
  });
  it('4주 무미달이면 7주차 벤치 72.5kg 3×2, 스쿼트 75kg 3×2', () => {
    const d = run(6);
    expect(replayBase(d, day(4, 0)).baseKg).toEqual({ squat: 80, bench: 77.5 });
    expect(main(d, day(6, 1), 'PUSH1', 'bench')).toEqual(Array(3).fill('72.5x2'));
    expect(main(d, day(6, 0), 'LEG1', 'squat')).toEqual(Array(3).fill('75x2'));
  });
  it('올리는 조정은 승인 전까지 적용하지 않는다', () => {
    const d = run(4, { reviews: false });
    const r = replayBase(d, day(4, 0));
    expect(r.baseKg).toEqual({ squat: 75, bench: 75 });
    expect(r.adjusts.filter((a) => a.status === 'pending')).toHaveLength(2);
  });
  it('RIR 여유가 2회면 +2.5kg, 3회면 +5kg. 통증이 있으면 올리지 않는다', () => {
    // 2주차 예상 RIR은 2회라 4회 남기면 +2.5kg
    const w0 = run(1);
    const d = { ...w0, workouts: [...w0.workouts, perform(w0, day(1, 1), 'PUSH1', (_s, _e, i) => (i === 3 ? { rir: 4 } : {}))], reviews: [approve(0), approve(1)] };
    expect(replayBase(d, day(2, 0)).baseKg.bench).toBe(77.5);
    const w3 = run(3);
    const e = perform(w3, day(3, 1), 'PUSH1', (_s, _e, i) => (i === 3 ? { rir: 4 } : {}));
    const d3 = { ...w3, workouts: [...w3.workouts, e], reviews: [...w3.reviews, approve(3)] };
    expect(replayBase(d3, day(4, 0)).baseKg.bench).toBe(80);
    const pain = { ...e, exercises: e.exercises.map((x) => ({ ...x, pain: 'mild' as const })) };
    expect(replayBase({ ...d3, workouts: [...w3.workouts, pain] }, day(4, 0)).adjusts.find((a) => a.lift === 'bench')?.delta).toBe(2.5); // 4주 무미달 기본 증가만
  });
  it('스쿼트 깊이 미달은 반복 미달과 같다', () => {
    const d = run(1, { edit: (_s, ex, i) => (ex === 'squat' && i === 1 ? { depthOk: false } : {}) });
    expect(replayBase(d, day(1, 0)).baseKg.squat).toBe(72.5);
  });
  it('1RM 측정값이 새 기준값이 되고 학기 첫 주 벤치는 82.5kg → 57.5kg 4×8', () => {
    const d = data({ maxTests: [{ id: 't', date: '2027-02-16', benchKg: 82.5, squatKg: 90, pullupReps: 11 }] });
    expect(replayBase(d, '2027-03-10').baseKg).toEqual({ squat: 90, bench: 82.5 });
    expect(main(d, '2027-03-10', 'FULLB', 'bench')).toEqual(Array(4).fill('57.5x8'));
    expect(targetKg(82.5, 70)).toBe(57.5);
  });
  it('회복 주: 보조 절반, 둘째 날 60%', () => {
    const d = run(4);
    const s = buildSession(d, day(4, 3), 'LEG2');
    expect(s.exercises[0].sets.filter((x) => !x.warmup)[0].weightKg).toBe(roundTo2_5(80 * 0.6));
    expect(s.exercises.find((e) => e.exerciseId === 'side_lateral')!.sets).toHaveLength(2);
    expect(s.exercises.find((e) => e.exerciseId === 'inner_thigh')!.sets).toHaveLength(1);
  });
  it('1주차 보조 1세트 감소, 3주차부터 PULL 2 묶음 추가', () => {
    expect(buildSession(data(), day(0, 1), 'PUSH1').exercises.map((e) => e.sets.filter((s) => !s.warmup).length)).toEqual([4, 3, 1, 2, 3]);
    expect(buildSession(run(1), day(1, 5), 'PULL2').exercises.some((e) => e.groupId)).toBe(false);
    expect(buildSession(run(2), day(2, 5), 'PULL2').exercises.filter((e) => e.groupId)).toHaveLength(2);
  });
});

describe('워밍업·풀업·보조 종목', () => {
  it('워밍업 중량과 빈 바 하한', () => {
    expect(warmupSets(57.5, 20).map((s) => [s.weightKg, s.reps])).toEqual([[20, 10], [30, 5], [40, 3], [50, 1]]);
    expect(warmupSets(30, 20).map((s) => s.weightKg)).toEqual([20, 20, 20, 25]);
  });
  it('첫 겨울방학 풀업 총 반복', () => {
    const t = ['normal', 'normal', 'normal', 'normal', 'deload', 'normal', 'normal', 'test'];
    expect([0, 1, 2, 3, 4, 5, 6].map((w) => pullupTotal('vacation', t, w, 8, true))).toEqual([25, 28, 32, 36, 18, 40, 44]);
    const s = ['normal', 'normal', 'normal', 'deload'];
    expect([0, 1, 2, 3].map((w) => pullupTotal('semester', s, w, 10, false))).toEqual([30, 32, 34, 17]);
    expect(splitReps(25, 8)).toEqual([5, 5, 5, 5, 5]);
    expect(splitReps(44, 8).reduce((a, b) => a + b)).toBe(44);
  });
  it('이중 증량: 8→9→10회 성공 후 중량 한 단계', () => {
    const d = data();
    const ex = d.exerciseBy.get('incline_bench')!;
    let kg = 45; let reps = 8;
    const seen: string[] = [];
    for (let w = 0; w < 4; w++) {
      const t = accessoryTarget(ex, 8, d.workouts, day(w, 4));
      kg = t.kg; reps = t.reps; seen.push(`${kg}x${reps}`);
      d.workouts = [...d.workouts, perform(d, day(w, 4), 'PUSH2')];
    }
    expect(seen).toEqual(['45x8', '45x9', '45x10', '47.5x8']);
  });
  it('볼륨: 덤벨은 2배, 풀업은 체중 포함, 워밍업 제외', () => {
    const d = data();
    const set = (weightKg: number, reps: number, warmup = false) => ({ weightKg, reps, warmup, done: true });
    const w = { exercises: [
      { exerciseId: 'incline_dumbbell', sets: [set(16, 10)] }, { exerciseId: 'pullup', sets: [set(0, 5)] }, { exerciseId: 'bench', sets: [set(20, 10, true), set(60, 5)] },
    ] } as unknown as WorkoutLog;
    expect(workoutVolume(w, d.exerciseBy, 65)).toBe(320 + 325 + 300);
  });
  it('최고 기록에서 워밍업과 깊이 미달을 뺀다', () => {
    const d = data();
    const mk = (kg: number, reps: number, o = {}) => ({ exercises: [{ exerciseId: 'squat', sets: [{ weightKg: kg, reps, done: true, ...o }] }] }) as unknown as WorkoutLog;
    expect(workoutPrs(mk(80, 3), [mk(70, 3)], d.phases)).toHaveLength(1);
    expect(workoutPrs(mk(80, 3, { depthOk: false }), [mk(70, 3)], d.phases)).toHaveLength(0);
    expect(workoutPrs(mk(80, 3, { warmup: true }), [mk(70, 3)], d.phases)).toHaveLength(0);
    expect(workoutPrs(mk(50, 9), [mk(50, 8), mk(70, 3)], d.phases)[0].kind).toBe('반복');
  });
});

describe('일정', () => {
  it('방학은 요일표를 따른다', () => {
    const d = data();
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => dayPlan(d, day(0, i)).routineId ?? 'REST')).toEqual([...VAC, 'REST']);
  });
  it('하루 미루면 남은 루틴이 밀려 REST 자리를 쓴다', () => {
    const d = data({ dailyBy: new Map([[day(0, 2), { date: day(0, 2), doneTaskIds: [], postponedWorkout: true, updatedAt: '' }]]) });
    expect(vacationWeek(d.phases[0], START, d.dailyBy)).toEqual(['LEG1', 'PUSH1', 'POSTPONED', 'PULL1', 'LEG2', 'PUSH2', 'PULL2']);
    expect(dayPlan(d, day(0, 6)).routineId).toBe('PULL2');
    expect(dayPlan(d, day(1, 0)).routineId).toBe('LEG1');
  });
  it('학기: FULL A·B·C를 마치면 100%, 다음 주는 FULL A부터', () => {
    const d = data();
    const mon = '2027-03-08';
    expect(dayPlan(d, mon).routineId).toBe('FULLA');
    for (const [i, r] of [[0, 'FULLA'], [2, 'FULLB'], [4, 'FULLC']] as const) {
      expect(dayPlan(d, addDays(mon, i)).routineId).toBe(r);
      d.workouts = [...d.workouts, perform(d, addDays(mon, i), r)];
    }
    expect(weekProgress(d, addDays(mon, 5))?.pct).toBe(100);
    expect(dayPlan(d, addDays(mon, 6)).routineId).toBe('PLUS');
    expect(dayPlan(d, addDays(mon, 7)).routineId).toBe('FULLA');
  });
  it('학기 휴식은 남은 날로 필수 횟수를 채울 수 있을 때만 인정한다', () => {
    const mon = '2027-03-08';
    const rest = (date: string) => data({ dailyBy: new Map([[date, { date, doneTaskIds: ['rest'], updatedAt: '' }]]) });
    expect(adherence(rest(addDays(mon, 1)), addDays(mon, 1)).done).toBe(true);
    expect(adherence(rest(addDays(mon, 5)), addDays(mon, 5)).done).toBe(false);
  });
  it('시험 주는 FULL A·B 앞 3종목만 40분 안에', () => {
    const d = data({ maxTests: [] });
    const s = buildSession(d, '2027-04-19', 'FULLA');
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['squat', 'incline_bench', 'barbell_row']);
    expect(s.minutes).toBeLessThanOrEqual(40);
    expect(weekProgress(d, '2027-04-19')?.need).toBe(2);
  });
  it('근육 주기 우선 부위 +1세트이고 80분을 넘지 않는다', () => {
    const d = data();
    const c = buildSession(d, '2027-03-12', 'FULLC');
    expect(c.exercises.find((e) => e.exerciseId === 'incline_dumbbell')!.sets).toHaveLength(4);
    for (const r of ['FULLA', 'FULLB', 'FULLC', 'PLUS']) expect(estimateMinutes(buildSession(d, '2027-03-12', r).exercises)).toBeLessThanOrEqual(80);
  });
  it('통째로 쉰 주가 있으면 하던 주차를 반복한다', () => {
    const d = run(2);
    expect(weekContext(d, day(3, 0))).toMatchObject({ calWeek: 3, week: 2, repeated: 1 });
    expect(weekContext(d, day(7, 0))?.plan.type).toBe('test');
  });
  it('2주 넘게 쉬면 90%로 돌아온다', () => {
    const d = run(1);
    expect(comebackFactor(d.workouts, day(1, 0))).toBe(1);
    expect(comebackFactor(d.workouts, addDays(day(0, 5), 15))).toBe(0.9);
    const back = [...d.workouts, perform(d, day(3, 0), 'LEG1')];
    expect(comebackFactor(back, day(4, 6))).toBe(0.9);
    expect(comebackFactor(back, day(5, 0))).toBe(1);
  });
  it('멈춤은 최대 7일', () => {
    const p = [{ id: 'p', startDate: START, reason: 'sick' as const }];
    expect(isPaused(p, day(0, 6))).toBe(true);
    expect(isPaused(p, day(1, 0))).toBe(false);
  });
  it('묶음 세트는 번갈아 하고 둘 다 끝난 뒤 쉰다', () => {
    const d = data();
    const ex = buildSession(d, '2027-03-10', 'FULLB').exercises.filter((e) => e.groupId);
    expect(nextSet(ex)).toEqual({ ex: 0, set: 0 });
    ex[0].sets[0].done = true;
    expect(restAfter(ex, 0, 0)).toBe(0);
    expect(nextSet(ex)).toEqual({ ex: 1, set: 0 });
    ex[1].sets[0].done = true;
    expect(restAfter(ex, 1, 0)).toBe(90);
    expect(nextSet(ex)).toEqual({ ex: 0, set: 1 });
  });
  it('방학 한 주 계획 세트: 윗가슴 11, 측면 어깨 12, 허벅지 앞 14', () => {
    const s = plannedWeekSets(run(1), day(1, 0));
    expect(s.chest_upper?.direct).toBe(11);
    expect(s.delt_side?.direct).toBe(12);
    expect(s.quads?.direct).toBe(14);
    expect(s.hamstrings?.direct).toBe(9);
  });
});

describe('기구', () => {
  it('미보유 기구 종목은 후보와 세션에 나오지 않는다', () => {
    const owned = data().profile.equipment.filter((e) => e !== 'smith' && e !== 'cable');
    expect(alternatives('incline_bench', EXERCISES, owned).map((e) => e.id)).not.toContain('incline_smith');
    expect(alternatives('bench', EXERCISES, owned).map((e) => e.id).slice(0, 2)).toEqual(['dumbbell_press', 'dips']);
    const d = data({ profile: { ...data().profile, equipment: owned } });
    const ids = buildSession(d, day(0, 1), 'PUSH1').exercises.map((e) => e.exerciseId);
    expect(ids).not.toContain('incline_smith');
    expect(ids).not.toContain('cable_pushdown');
    expect(ids).toHaveLength(5);
  });
});
