import { describe, expect, it } from 'vitest';
import { addDays, datesBetween } from '@/domain/date';
import { dietPlan, KCAL_FLOOR } from '@/domain/nutrition';
import { buildReview, decide, earlyDeload, kcalChange, offsetChange, reviewWeek, skipCut, withKcal, type Pick, type ReviewData } from '@/domain/review';
import { dueReport, monthReport, photoPair } from '@/domain/report';
import { phaseAt, seedPhases, weekPlans } from '@/domain/roadmap';
import { replayBase } from '@/domain/training';
import type { DailyLog, FoodLog, Phase, SkinPhoto, TapeLog } from '@/types';
import { data, main, perform, PROFILE } from './helpers';

const S = '2026-12-28';
const day = (date: string, x: Partial<DailyLog>): DailyLog => ({ date, doneTaskIds: [], updatedAt: '', ...x });
const weigh = (from: string, to: string, kg: (i: number) => number, sleep?: number) => new Map(datesBetween(from, to).map((x, i) => [x, day(x, { weightKg: kg(i), sleepHours: sleep })]));
const tape = (date: string, waistCm: number): TapeLog => ({ id: date, date, waistCm, updatedAt: '' }) as TapeLog;
const review = (over: Partial<ReviewData> = {}): ReviewData => ({ ...data(over), foodBy: new Map(), start: S, today: '2027-01-24', tapes: [], skinLogs: [], ...over }) as ReviewData;
const ALL: ReadonlySet<Pick> = new Set<Pick>(['squat', 'bench', 'kcal', 'offset', 'deload', 'skipCut']);
const semester = (over: Partial<ReviewData>) => review({ today: '2027-04-04', ...over });

describe('점검할 주', () => {
  const d = (today: string, reviews: ReviewData['reviews'] = []) => review({ today, reviews, dailyBy: weigh(S, '2027-01-10', () => 65) });
  it('일요일 18시부터 이번 주, 그 전에는 지난주', () => {
    expect(reviewWeek(d('2027-01-10'), 17)).toBe(S);
    expect(reviewWeek(d('2027-01-10'), 18)).toBe('2027-01-04');
    expect(reviewWeek(d('2027-01-10'), 2)).toBe('2027-01-04');
    expect(reviewWeek(d('2027-01-12'), 9)).toBe('2027-01-04');
  });
  it('승인하거나 보류한 주, 시작 전, 기록이 없는 주는 묻지 않는다', () => {
    const r = { id: 'week-2027-01-04', weekStartDate: '2027-01-04', approved: false, adjustments: {}, createdAt: '' };
    expect(reviewWeek(d('2027-01-12', [r]), 9)).toBeNull();
    expect(reviewWeek(d('2026-12-29'), 20)).toBeNull();
    expect(reviewWeek(d('2027-02-02'), 9)).toBeNull();
  });
});

describe('주간 칼로리 조정', () => {
  const end = '2027-01-24'; // 4주차 일요일
  it('감량: 7일 평균 62kg 이하면 유지로 바꾼다', () => {
    const d = review({ dailyBy: weigh('2027-01-04', end, (i) => 62.6 - i * 0.05) });
    const c = kcalChange(d, end).change!;
    expect(c).toMatchObject({ from: 2200, to: 2500, maintain: true, fromWeek: 5 });
    const p = withKcal(d.phases[0], c);
    expect(dietPlan(p, end).kcal).toBe(2200);
    expect(dietPlan(p, '2027-01-25').kcal).toBe(2500);
  });
  it('감량: 2주 동안 주당 0.45kg보다 빨리 빠지면 +150', () => {
    const fast = review({ dailyBy: weigh('2027-01-04', end, (i) => 65 - (i * 0.6) / 7) });
    expect(kcalChange(fast, end).change).toMatchObject({ from: 2200, to: 2350 });
    const ok = review({ dailyBy: weigh('2027-01-04', end, (i) => 65 - (i * 0.4) / 7) });
    expect(kcalChange(ok, end).change).toBeUndefined();
  });
  it('감량: 체중과 허리가 모두 그대로일 때만 -100, 허리 기록이 없으면 판단하지 않는다', () => {
    const dailyBy = weigh('2027-01-04', end, () => 64.5);
    expect(kcalChange(review({ dailyBy, tapes: [tape('2027-01-09', 80), tape('2027-01-23', 80)] }), end).change).toMatchObject({ from: 2200, to: 2100 });
    expect(kcalChange(review({ dailyBy, tapes: [tape('2027-01-09', 81), tape('2027-01-23', 80)] }), end).change).toBeUndefined();
    const none = kcalChange(review({ dailyBy }), end);
    expect(none.change).toBeUndefined();
    expect(none.note).toContain('허리');
  });
  it('어떤 조정도 1,900kcal 아래로 내리지 않는다', () => {
    const phases = seedPhases(PROFILE, { squat: 75, bench: 75 }, 8);
    const low = (delta: number): Phase[] => phases.map((p, i) => (i ? p : { ...p, nutrition: [{ fromWeek: 1, kcalDelta: delta }] }));
    const over = { dailyBy: weigh('2027-01-04', end, () => 64.5), tapes: [tape('2027-01-09', 80), tape('2027-01-23', 80)] };
    expect(kcalChange(review({ ...over, phases: low(-550) }), end).change).toMatchObject({ from: 1950, to: KCAL_FLOOR });
    const at = kcalChange(review({ ...over, phases: low(-600) }), end);
    expect(at.change).toBeUndefined();
    expect(at.note).toContain('1,900');
  });
  it('칼로리가 바뀐 지 2주가 안 됐으면 다시 제안하지 않는다', () => {
    const phases = seedPhases(PROFILE, { squat: 75, bench: 75 }, 8).map((p, i) => (i ? p : { ...p, nutrition: [{ fromWeek: 1, kcalDelta: -300 }, { fromWeek: 4, kcalDelta: -150 }] }));
    expect(kcalChange(review({ phases, dailyBy: weigh('2027-01-04', end, (i) => 65 - i * 0.1) }), end).change).toBeUndefined();
  });
  const sEnd = '2027-04-04'; // 1학기 4주차 일요일
  it('증량: 허리 +4cm 초과면 유지, 느리면 +150, 빠르면 -150', () => {
    const slow = weigh('2027-03-01', sEnd, () => 63);
    expect(kcalChange(semester({ dailyBy: slow }), sEnd).change).toMatchObject({ from: 2600, to: 2750 });
    expect(kcalChange(semester({ dailyBy: slow, tapes: [tape('2027-03-07', 78), tape('2027-04-03', 82.5)] }), sEnd).change).toMatchObject({ to: 2350, maintain: true });
    expect(kcalChange(semester({ dailyBy: slow, tapes: [tape('2027-03-07', 78), tape('2027-04-03', 82)] }), sEnd).change).toMatchObject({ to: 2750 });
    expect(kcalChange(semester({ dailyBy: weigh('2027-03-01', sEnd, (i) => 63 + (i * 0.4) / 7) }), sEnd).change).toMatchObject({ to: 2450 });
    expect(kcalChange(semester({ dailyBy: weigh('2027-03-01', sEnd, (i) => 63 + (i * 0.2) / 7) }), sEnd).change).toBeUndefined();
  });
});

describe('승인과 보류', () => {
  // 1주차 스쿼트를 예상보다 3회 여유 있게 성공, 벤치는 1세트 실패
  const base = review({ today: '2027-01-03', dailyBy: weigh(S, '2027-01-03', () => 65) });
  const w1 = perform(base, S, 'LEG1', (_, id, i) => (id === 'squat' && i === 3 ? { rir: 6 } : {}));
  const w2 = perform(base, '2026-12-29', 'PUSH1', (s, id, i) => (id === 'bench' && i === 3 ? { reps: s.reps - 1 } : {}));
  const d: ReviewData = { ...base, workouts: [w1, w2] };
  const r = buildReview(d, S);
  it('올리는 조정과 내리는 조정을 다음 주 처방과 함께 보여준다', () => {
    expect(r.lifts.map((l) => [l.lift, l.from, l.to])).toEqual([['squat', 75, 80], ['bench', 75, 72.5]]);
    expect(r.lifts[1].next).toBe('57.5kg 4×5');
    expect(r.workouts).toMatchObject({ done: 2, need: 6 });
  });
  it('승인하면 둘 다, 보류하면 아무것도 적용하지 않는다', () => {
    const yes = decide(d, r, true, ALL, 'now');
    expect(replayBase({ ...d, reviews: yes.reviews }, '2027-01-04').baseKg).toEqual({ squat: 80, bench: 72.5 });
    const no = decide(d, r, false, ALL, 'now');
    expect(no.reviews[0].approved).toBe(false);
    expect(replayBase({ ...d, reviews: no.reviews }, '2027-01-04').baseKg).toEqual({ squat: 75, bench: 75 });
    expect(reviewWeek({ ...d, reviews: no.reviews, today: '2027-01-04' }, 9)).toBeNull();
  });
  it('한 종목만 골라 승인할 수 있다', () => {
    const one = decide(d, r, true, new Set<Pick>(['bench']), 'now');
    expect(replayBase({ ...d, reviews: one.reviews }, '2027-01-04').baseKg).toEqual({ squat: 75, bench: 72.5 });
  });
  it('점검을 건너뛴 주의 올리는 조정도 다음 점검에서 한 번만 묻는다', () => {
    const later: ReviewData = { ...d, today: '2027-01-10', dailyBy: weigh(S, '2027-01-10', () => 65) };
    const r2 = buildReview(later, '2027-01-04');
    expect(r2.lifts[0]).toMatchObject({ from: 75, to: 80 });
    expect(r2.older).toEqual([{ week: S, lifts: ['squat'], drop: [] }]);
    const yes = decide(later, r2, true, ALL, 'now');
    expect(replayBase({ ...later, reviews: yes.reviews }, '2027-01-11').baseKg.squat).toBe(80);
    const no = decide(later, r2, false, ALL, 'now');
    const after = replayBase({ ...later, reviews: no.reviews }, '2027-01-11');
    expect(after.baseKg).toEqual({ squat: 75, bench: 72.5 });
    expect(after.adjusts.some((a) => a.status === 'pending')).toBe(false);
  });
});

describe('오래 건너뛴 점검', () => {
  it('밀린 증량은 최근 한 건만 제안하고 나머지는 없앤다', () => {
    let d = review({ today: '2027-01-24' });
    for (const x of [S, '2027-01-04', '2027-01-11', '2027-01-18']) d = { ...d, workouts: [...d.workouts, perform(d, x, 'LEG1', (s, id, i) => (id === 'squat' && s.plannedReps && i >= 0 ? { rir: 6 } : {}))] };
    expect(replayBase(d, '2027-01-25').adjusts.filter((a) => a.lift === 'squat').length).toBe(4);
    const r = buildReview(d, '2027-01-18');
    expect(r.lifts[0]).toMatchObject({ from: 75, to: 80 });
    const yes = decide(d, r, true, ALL, 'now');
    expect(yes.reviews.length).toBe(4);
    const after = replayBase({ ...d, reviews: yes.reviews }, '2027-01-25');
    expect(after.baseKg.squat).toBe(80);
    expect(after.adjusts.some((a) => a.status === 'pending')).toBe(false);
  });
  it('늦게 승인하면 지난 날의 칼로리 목표는 바꾸지 않는다', () => {
    const d = review({ today: '2027-01-27', dailyBy: weigh('2027-01-04', '2027-01-24', () => 61.5) });
    const c = kcalChange(d, '2027-01-24').change!;
    const p = withKcal(d.phases[0], c);
    expect([dietPlan(p, '2027-01-31').kcal, dietPlan(p, '2027-02-01').kcal]).toEqual([2200, 2500]);
  });
});

describe('회복 주 앞당기기', () => {
  it('신호 2개면 제안하고, 받아들이면 회복 주와 자리를 바꾼다', () => {
    const wk = '2027-01-04';
    const base = review({ today: '2027-01-10', dailyBy: weigh(S, '2027-01-10', () => 65, 5.5) });
    const w = perform(base, '2027-01-05', 'PUSH1');
    w.exercises[0].pain = 'mild';
    const d = { ...base, workouts: [perform(base, S, 'LEG1'), w] };
    expect(earlyDeload(d, wk)).toEqual({ date: '2027-01-11', reasons: ['평균 수면 5.5시간', '관절 통증'] });
    const out = decide(d, buildReview(d, wk), true, ALL, 'now');
    const plans = weekPlans(out.phases[0]);
    expect(plans.map((p) => p.type)).toEqual(['normal', 'normal', 'deload', 'normal', 'normal', 'normal', 'normal', 'test']);
    expect(plans[4].pct).toBe(82.5);
    expect(main({ ...d, phases: [out.phases[0], ...d.phases.slice(1)] }, '2027-01-11', 'LEG1', 'squat')).toEqual(['52.5x5', '52.5x5', '52.5x5']);
    expect(earlyDeload({ ...d, dailyBy: weigh(S, '2027-01-10', () => 65, 7) }, wk)).toBeNull();
  });
  it('학기에서는 같은 주기의 회복 주와만 바꾼다', () => {
    const p = { ...seedPhases(PROFILE, { squat: 75, bench: 75 }, 8)[2], examWeeks: [], earlyDeloads: ['2027-03-15'] };
    expect(weekPlans(p).slice(0, 8).map((x) => x.type)).toEqual(['normal', 'deload', 'normal', 'normal', 'normal', 'normal', 'normal', 'deload']);
  });
});

describe('유지 칼로리 보정과 감량 생략', () => {
  it('4주 실제 변화가 예상보다 크게 빠지면 유지 칼로리를 올린다', () => {
    const end = '2027-01-31';
    const foodBy = new Map(datesBetween(S, end).map((x) => [x, [{ id: x, date: x, eatenAt: x, kind: 'planned', name: '하루', portions: 1, kcal: 2200, proteinG: 130, carbG: 295, fatG: 55, updatedAt: '' } as unknown as FoodLog]]));
    const d = review({ today: end, foodBy, dailyBy: weigh(S, end, (i) => 65 - (i * 0.4) / 7) });
    const o = offsetChange(d, end)!;
    expect(o.predicted).toBeCloseTo(-1.1, 1);
    expect(o.actual).toBeCloseTo(-1.6, 1);
    expect(o.to).toBeGreaterThan(100);
    expect(o.to).toBeLessThanOrEqual(150);
    const out = decide(d, buildReview(d, '2027-01-25'), true, ALL, 'now');
    expect(out.offset).toEqual({ from: '2027-02-01', kcal: o.to });
    expect(offsetChange({ ...d, profile: { ...PROFILE, offsetHistory: [{ from: '2027-01-18', kcal: 50 }] } }, end)).toBeNull();
  });
  it('학기 동안 허리가 2cm 미만 늘었으면 방학 직전에 한 번만 제안한다', () => {
    const phases = seedPhases(PROFILE, { squat: 75, bench: 75 }, 8);
    const sem = phases[2]; const vac = phases[4];
    const wk = addDays(vac.startDate, -7);
    const d = review({ phases, today: addDays(wk, 6), tapes: [tape(sem.startDate, 78), tape(addDays(wk, 1), 79.5)], dailyBy: weigh(wk, addDays(wk, 6), () => 66) });
    expect(skipCut(d, wk)?.phase.id).toBe(vac.id);
    expect(skipCut({ ...d, tapes: [tape(sem.startDate, 78), tape(addDays(wk, 1), 80)] }, wk)).toBeNull();
    const out = decide(d, buildReview(d, wk), true, ALL, 'now');
    const p = out.phases.find((x) => x.id === vac.id)!;
    expect(dietPlan(p, vac.startDate).delta).toBe(0);
    expect(skipCut({ ...d, reviews: out.reviews }, wk)).toBeNull();
    expect(phaseAt(phases, wk)!.kind).toBe('rest');
  });
});

describe('월간 리포트', () => {
  it('말일부터 열흘 동안, 열어 보기 전까지 알린다', () => {
    expect(dueReport(S, '2026-12-31')).toBeNull();
    expect(dueReport(S, '2027-01-30')).toBeNull();
    expect(dueReport(S, '2027-01-31')).toBe('2027-01');
    expect(dueReport(S, '2027-02-05')).toBe('2027-01');
    expect(dueReport(S, '2027-02-05', '2027-01')).toBeNull();
    expect(dueReport(S, '2027-02-15')).toBeNull();
  });
  it('첫 달은 시작값과 비교한다', () => {
    const base = review({ today: '2027-01-31', dailyBy: weigh(S, '2027-01-31', (i) => 65 - i * 0.03), tapes: [tape('2026-12-28', 80), tape('2027-01-25', 78.5)] });
    const d = { ...base, workouts: [perform(base, '2027-01-04', 'LEG1')] };
    const r = monthReport(d, '2027-01');
    expect(r.workouts).toBe(1);
    expect(r.lifts[1]).toMatchObject({ label: '스쿼트', before: 75 });
    expect(r.lifts[1].now).toBeGreaterThan(60);
    expect(r.lifts[0].now).toBeUndefined();
    expect(r.body[0].now).toBeCloseTo(64.07, 1);
    expect(r.body[1]).toMatchObject({ label: '허리', now: 78.5, before: 80 });
  });
  it('석 달 전 사진이 없으면 시작 사진과 비교한다', () => {
    const p = (date: string, angle: SkinPhoto['angle'] = 'front') => ({ id: `${date}-${angle}`, date, angle, blob: new Blob() }) as SkinPhoto;
    const xs = [p('2026-12-30'), p('2027-01-27'), p('2027-02-28'), p('2027-04-25')];
    expect(photoPair(xs, 'front', '2027-02')).toMatchObject({ before: { date: '2026-12-30' }, from: '시작' });
    expect(photoPair(xs, 'front', '2027-04')).toMatchObject({ before: { date: '2027-01-27' }, from: '3개월 전' });
    expect(photoPair(xs, 'left', '2027-04')).toBeNull();
    expect(photoPair([p('2026-12-30')], 'front', '2026-12')).toMatchObject({ before: undefined });
  });
});
