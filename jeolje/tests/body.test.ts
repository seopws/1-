import { describe, expect, it } from 'vitest';
import { SIZED_MUSCLES } from '@/data/muscles';
import { bodySeries, dayChange, distribute, fatThicknessMm, foodImpact, growthRate, muscleThicknessMm, anchorAreaCm2, phaseGoalTotal, storeRate, type BodyData } from '@/domain/body';
import { addDays, datesBetween } from '@/domain/date';
import { forecast, measureWeeks } from '@/domain/forecast';
import { chargeOf, easiest, gaugeSeries, gaugeState, tomorrow } from '@/domain/gauge';
import { groupBy } from '@/domain/group';
import { combine, correctOffset, fourWeekSignals, judgeChange, navyBodyFat, scanPair, signalText } from '@/domain/judge';
import { alcoholGrams, dietPlan, slotPlan } from '@/domain/nutrition';
import { plannedWeekSets, type TrainingData } from '@/domain/schedule';
import type { BodyScan, DailyLog, FoodLog, WorkoutLog } from '@/types';
import { data, perform } from './helpers';

const START = '2026-12-28';
const VAC = ['LEG1', 'PUSH1', 'PULL1', 'LEG2', 'PUSH2', 'PULL2'];
const log = (date: string, kcal: number, o: Partial<FoodLog> = {}): FoodLog => ({ id: `${date}-${kcal}-${Math.random()}`, date, eatenAt: `${date}T12:00:00+09:00`, kind: 'planned', name: '', servings: 1, kcal, approx: false, updatedAt: '', ...o });
const RAMEN = (date: string) => log(date, 500, { kind: 'extra', carbG: 79, proteinG: 10, fatG: 16 });

function body(o: { days: number; food?: (date: string, i: number) => FoodLog[]; train?: boolean; weights?: number; workouts?: WorkoutLog[]; end?: string } & Partial<TrainingData>): BodyData {
  const { days, food, train = true, end, ...over } = o;
  const base = data(over);
  const today = end ?? addDays(START, days - 1);
  const dates = datesBetween(START, addDays(START, days - 1));
  const slots = slotPlan(dietPlan(base.phases[0], START));
  const daily = new Map<string, DailyLog>();
  for (const [i, date] of dates.entries()) {
    if (train && i % 7 < 6) base.workouts = [...base.workouts, perform(base, date, VAC[i % 7])];
    daily.set(date, { date, doneTaskIds: train && i % 7 === 6 ? ['rest'] : [], updatedAt: '' });
  }
  const logs = dates.flatMap((date, i) => food?.(date, i) ?? slots.map((s) => log(date, s.kcal, { slot: s.id, proteinG: s.proteinG, carbG: s.carbG, fatG: s.fatG })));
  return { ...base, dailyBy: daily, foodBy: groupBy(logs, (l) => l.date), today };
}
const last = (d: BodyData) => bodySeries(d, START, d.today).at(-1)!;
const planned = (date: string) => slotPlan(dietPlan(data().phases[0], date)).map((s) => log(date, s.kcal, { slot: s.id, proteinG: s.proteinG, carbG: s.carbG, fatG: s.fatG }));

describe('몸 변화 검증 예시', () => {
  it('계획대로 2,200kcal: 지방 -39g, 근육 +3g, 수분 0g', () => {
    const x = last(body({ days: 7 }));
    expect([Math.round(x.fatG!), Math.round(x.muscleG!), Math.round(x.waterG!)]).toEqual([-39, 3, 0]);
  });
  it('라면 1개 추가: 지방 +22g, 근육 +4g, 수분 +316g', () => {
    const x = last(body({ days: 7, food: (date, i) => [...planned(date), ...(i === 6 ? [RAMEN(date)] : [])] }));
    expect([Math.round(x.fatG!), Math.round(x.muscleG!), Math.round(x.waterG!)]).toEqual([22, 4, 316]);
  });
  it('1,500kcal 7일 연속: 지방 -43g 제한, 근육 0g', () => {
    const x = last(body({ days: 7, food: (date) => [log(date, 1500, { proteinG: 130 })] }));
    expect([Math.round(x.fatG!), Math.round(x.muscleG!), Math.round(x.waterG!)]).toEqual([-43, 0, 0]);
    expect(x.warning).toBe('과도한 결손으로 표시 제한');
  });
  it('증량 2,750kcal: 지방 +28g, 근육 +8g', () => {
    const c = dayChange({ kcal: 2750, maintenance: 2500, plannedDeficit: 0, extra: [], proteinG: 130, bodyKg: 65, plan: 1, avgBalance7: 250, alcoholG: 0, trained: true, extraCarbOverPlan: 0 });
    expect([Math.round(c.fatG), Math.round(c.muscleG), c.waterG]).toEqual([28, 8, 0]);
  });
  it('유지·증량 구간은 500kcal를 안전 상한으로 쓴다', () => {
    const c = dayChange({ kcal: 1500, maintenance: 2500, plannedDeficit: 0, extra: [], proteinG: 0, bodyKg: 65, plan: 0, avgBalance7: -1000, alcoholG: 0, trained: false, extraCarbOverPlan: 0 });
    expect(c.fatG).toBeCloseTo(-500 / 7.7);
    expect(c.capped).toBe(true);
  });
  it('저장률: 성분이 없으면 0.85, 라면은 가중 평균', () => {
    expect(storeRate([])).toBe(0.85);
    expect(storeRate([log(START, 300, { kind: 'extra' })])).toBe(0.85);
    expect(storeRate([RAMEN(START)])).toBeCloseTo(0.8374, 3);
  });
  it('운동한 날 과음하면 근육 0.76배, 소주 16% 360ml는 약 45.4g', () => {
    expect(alcoholGrams(360, 16)).toBeCloseTo(45.4, 1);
    const base = { kcal: 2500, maintenance: 2500, plannedDeficit: 0, extra: [], proteinG: 130, bodyKg: 65, plan: 1 as const, avgBalance7: 0, trained: true, extraCarbOverPlan: 0 };
    expect(dayChange({ ...base, alcoholG: 98 }).muscleG).toBeCloseTo(8 * 0.76);
    expect(dayChange({ ...base, alcoholG: 97 }).muscleG).toBe(8);
    expect(dayChange({ ...base, alcoholG: 98, trained: false }).muscleG).toBe(8);
  });
});

describe('누적과 배분', () => {
  it('첫 8주를 모두 지키면 지방 -2.2kg, 근육 +0.2kg, 체중 약 63kg', () => {
    const t = phaseGoalTotal(body({ days: 1 }), START, START)!.total;
    expect(t.fatG / 1000).toBeCloseTo(-2.2, 1);
    expect(t.muscleG / 1000).toBeCloseTo(0.2, 1);
    expect(65 + (t.fatG + t.muscleG) / 1000).toBeCloseTo(63, 0);
  });
  it('방학 루틴 배분: 허벅지 앞 약 29%, 부위 합은 전체와 같다', () => {
    const d = data({ today: START });
    const parts = distribute(8, plannedWeekSets(d, '2027-01-04'));
    expect(parts.quads! / 8).toBeCloseTo(0.29, 1);
    expect(Math.round((parts.quads! / 8) * 100)).toBe(29);
    expect(SIZED_MUSCLES.reduce((a, m) => a + parts[m]!, 0)).toBeCloseTo(8, 9);
    expect(Object.values(distribute(8, {})).every((v) => v === 0)).toBe(true);
    expect(growthRate('quads', 38.16)).toBeCloseTo(0.01);
  });
  it('식단을 기록하지 않은 날은 누적에서 뺀다', () => {
    const d = body({ days: 7, food: (date, i) => (i % 2 ? [] : planned(date)) });
    const s = bodySeries(d, START, d.today);
    expect(s.map((x) => x.kind)).toEqual(['recorded', 'empty', 'recorded', 'empty', 'recorded', 'empty', 'today']);
    expect(s[1].fatG).toBeUndefined();
    expect(s[6].total.fatG).toBeCloseTo((-300 / 7.7) * 4);
  });
  it('추가 음식만 적은 날은 끼니를 계획대로 먹은 것으로 본다', () => {
    const d = body({ days: 2, end: addDays(START, 3), food: (date, i) => (i ? [RAMEN(date)] : planned(date)) });
    const s = bodySeries(d, START, d.today);
    expect(Math.round(s[1].fatG!)).toBe(22);
    expect(s[1].assumed).toBe(true);
    expect(Math.round(foodImpact(d, START, RAMEN(START))!.fatG)).toBe(61);
    expect(Math.round(foodImpact(d, START, RAMEN(START))!.day.fatG)).toBe(22);
  });
  it('운동 기록이 3주 넘게 없거나 500kcal 초과 부족이 2주 이어지면 근육은 0g이고 측정을 권한다', () => {
    const idle = body({ days: 24, train: false });
    for (const x of idle.dailyBy.values()) x.doneTaskIds = ['rest'];
    const s = bodySeries(idle, START, idle.today);
    expect(s.at(-1)!.warning).toBe('줄었을 수 있음, 측정 필요');
    expect(s.at(-1)!.muscleG).toBe(0);
    const deep = body({ days: 14, food: (date) => [log(date, 1900, { proteinG: 130 })] });
    expect(bodySeries(deep, START, deep.today)[13].warning).toBe('줄었을 수 있음, 측정 필요');
    expect(bodySeries(deep, START, deep.today)[12].warning).toBe('과도한 결손으로 표시 제한');
  });
  it('지방 두께: 65kg, 167cm, -2.2kg이면 약 -1.4mm', () => {
    expect(fatThicknessMm(-2.2, 167, 65)).toBeCloseTo(-1.4, 1);
    expect(muscleThicknessMm(100, anchorAreaCm2(0.075, 167) * 2)).toBeGreaterThan(0);
  });
});

describe('실측과 판정', () => {
  const scan = (date: string, fatKg: number, weightKg = 65): BodyScan => ({ id: date, date, weightKg, fatKg, updatedAt: '' });
  const trio = (from: string, fat: number, w?: number) => [0, 1, 2].map((i) => scan(addDays(from, i), fat + (i - 1) * 0.1, w));
  it('미 해군 추정식 15.1%와 입력 오류', () => {
    const r = navyBodyFat('male', 167, 37, 80);
    expect(r.ok && r.pct.toFixed(1)).toBe('15.1');
    expect(navyBodyFat('male', 167, 40, 40).ok).toBe(false);
    expect(navyBodyFat('female', 160, 32, 70)).toMatchObject({ ok: false, reason: expect.stringContaining('둘레 추정 생략') });
    expect(navyBodyFat('female', 160, 32, 70, 95).ok).toBe(true);
  });
  it('3회 평균 지방 1.5kg 감소는 오차 범위, 2.5kg 감소는 확인됨', () => {
    const detect = { fat: 2.1, lean: 2.3 };
    const j = (drop: number) => { const { first, last } = scanPair([...trio('2026-12-28', 12), ...trio('2027-02-15', 12 - drop, 63)]); return judgeChange(first, last, detect)!; };
    expect(j(1.5).fatVerdict).toBe('아직 오차 범위 안');
    expect(j(2.5).fatVerdict).toBe('확인됨');
    const { first, last } = scanPair([scan('2026-12-28', 12), scan('2027-02-15', 9)]);
    expect(judgeChange(first, last, detect)!.fatVerdict).toBe('측정이 더 필요함');
  });
  it('4주 신호 표', () => {
    expect(signalText(-1, -1, 0)).toContain('근육은 지켜지는 중');
    expect(signalText(-1, 0, -1)).toContain('근육이 빠지고');
    expect(signalText(0, -1, 1)).toContain('지방이 줄고');
    expect(signalText(1, 0, 1)).toContain('근육 위주');
    expect(signalText(1, 1, 0)).toContain('지방 위주로 늘고');
    expect(signalText(1, -1, 0)).toBe('판단하기에 이름');
    expect([combine([1, 0]), combine([-1, 0]), combine([1, -1]), combine([0])]).toEqual([1, -1, 0, 0]);
    const daily = [...Array(56)].map((_, i) => ({ date: addDays('2027-01-01', i), weightKg: i < 28 ? 65 : 64, doneTaskIds: [], updatedAt: '' }));
    const tape = (date: string, waistCm: number) => ({ id: date, date, waistCm, armCm: 33, updatedAt: '' });
    expect(fourWeekSignals(daily, [tape('2027-01-10', 80), tape('2027-02-10', 78)], [], '2027-02-25').text).toContain('지방 위주로 빠지고');
  });
  it('유지 칼로리 보정은 한 번에 ±150, 누적 ±300', () => {
    expect(correctOffset(0, -1.2, -1)).toBe(55);
    expect(correctOffset(0, -3, -1)).toBe(150);
    expect(correctOffset(250, -3, -1)).toBe(300);
    expect(correctOffset(0, 1, -1)).toBe(-150);
  });
});

describe('예상 범위 보정', () => {
  const d = data();
  const input = { phases: d.phases, start: { weight: 65, bench: 75, squat: 75, incline8: 45, pullup: 8 } };
  it('측정 주와 원래 표', () => {
    expect(measureWeeks(d.phases)).toEqual(['2027-02-15', '2027-06-21', '2027-08-23', '2027-12-20', '2028-02-14']);
    expect(forecast('bench', { ...input, measured: {} }).rows[4].range).toEqual([92.5, 100]);
  });
  it('실제 속도로 보정하되 하한 0, 상한 계획 속도 1.5배', () => {
    const at = (value: number) => forecast('bench', { ...input, measured: { bench: [{ date: '2027-02-16', value }] } });
    const flat = at(74);
    expect(flat.rows[1].range).toEqual([74 - 3.75, 74 + 3.75]);
    const fast = at(90);
    const planned = (92.5 + 100) / 2 - 80;
    expect((fast.rows[4].range[0] + fast.rows[4].range[1]) / 2 - 90).toBeLessThanOrEqual(planned * 1.5 + 0.5);
    expect(fast.note).toContain('실제 속도로 보정함');
    expect(fast.rows[0].adjusted).toBe(false);
  });
  it('체중은 계획 방향을 따르고 진행 비율만 곱한다', () => {
    const r = forecast('weight', { ...input, measured: { weight: [{ date: '2027-02-15', value: 63 }] } });
    expect(r.rows[1].range[0]).toBeCloseTo(66.5, 1);
    expect(r.rows[4].range[0]).toBeCloseTo(68, 1);
  });
});

describe('게이지', () => {
  const full = (days: number) => {
    const d = body({ days });
    for (const [k, v] of d.dailyBy) d.dailyBy.set(k, { ...v, sleepHours: 7.5, doneTaskIds: [...v.doneTaskIds, 'skin_am', 'skin_pm'] });
    return d;
  };
  it('모두 COMPLETE면 다음 날 54, 아무것도 안 하면 38', () => {
    const d = full(1);
    expect(chargeOf(d, START)).toMatchObject({ workout: 7, protein: 3, kcal: 2, sleep: 2, skinAm: 1, skinPm: 1, total: 16 });
    expect(gaugeSeries(d, START, addDays(START, 1))[1].open).toBe(54);
    const none = body({ days: 0 });
    expect(gaugeSeries(none, START, addDays(START, 1))[1].open).toBe(38);
    expect(gaugeSeries(none, START, addDays(START, 3)).map((x) => x.open)).toEqual([50, 38, 26, 14]);
  });
  it('유산소가 있는 날은 웨이트 5와 유산소 2로 나눈다', () => {
    const d = full(2);
    expect(chargeOf(d, addDays(START, 1))).toMatchObject({ workout: 5, cardio: 2, total: 16 });
    d.workouts = d.workouts.map((w) => ({ ...w, cardio: undefined }));
    expect(chargeOf(d, addDays(START, 1))).toMatchObject({ workout: 5, cardio: 0, total: 14 });
  });
  it('REST는 확인해야 충전되고 완료를 반복해도 한 번만 충전된다', () => {
    const d = full(7);
    const sun = addDays(START, 6);
    expect(chargeOf(d, sun).workout).toBe(7);
    d.dailyBy.set(sun, { ...d.dailyBy.get(sun)!, doneTaskIds: ['rest', 'rest', 'skin_am', 'skin_am'] });
    expect(chargeOf(d, sun)).toMatchObject({ workout: 7, skinAm: 1 });
    d.dailyBy.set(sun, { ...d.dailyBy.get(sun)!, doneTaskIds: [] });
    expect(chargeOf(d, sun).workout).toBe(0);
  });
  it('미룬 날과 계획 밖 운동은 충전하지 않는다', () => {
    const d = body({ days: 1 });
    d.dailyBy.set(START, { date: START, doneTaskIds: [], postponedWorkout: true, updatedAt: '' });
    expect(chargeOf(d, START).workout).toBe(0);
    const week = full(6);
    const sun = addDays(START, 6);
    week.workouts = [...week.workouts, perform(week, sun, 'LEG1')];
    expect(chargeOf(week, sun).workout).toBe(0);
  });
  it('멈춤 기간에는 수치를 고정한다', () => {
    const d = body({ days: 0, pauses: [{ id: 'p', startDate: addDays(START, 1), endDate: addDays(START, 3), reason: 'sick' }] });
    expect(gaugeSeries(d, START, addDays(START, 4)).map((x) => x.close)).toEqual([50, 50, 50, 50, 38]);
  });
  it('내일 예상과 상태', () => {
    const d = body({ days: 0 });
    const day = gaugeSeries(d, START, START)[0];
    expect(tomorrow(d, day)).toEqual({ train: 45, skip: 38 });
    expect(['방전', '저하', '보통', '활성', '최고조']).toEqual([10, 20, 40, 60, 80].map(gaugeState));
    expect(easiest(day.charge)).toBe('skin_am');
  });
});
