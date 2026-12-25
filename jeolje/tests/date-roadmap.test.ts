import { describe, expect, it } from 'vitest';
import { addDays, diffDays, isoLocal, logicalDate, weekday, fmtDate, lastDayOfMonth } from '@/domain/date';
import { buildCycles, phaseAt, phaseEnd, seedPhases, shiftPhases, weekPlans } from '@/domain/roadmap';
import { dietPlan, slotPlan } from '@/domain/nutrition';

const profile = { heightCm: 167, weightKg: 65, birthYear: 2001, sex: 'male' as const };
const phases = seedPhases(profile, { squat: 75, bench: 75 }, 8);

describe('날짜', () => {
  it('새벽 4시 이전은 전날로 본다', () => {
    expect(logicalDate('2026-12-29T02:30+09:00')).toBe('2026-12-28');
    expect(logicalDate('2026-12-29T03:59:59+09:00')).toBe('2026-12-28');
    expect(logicalDate('2026-12-29T04:00:00+09:00')).toBe('2026-12-29');
    expect(logicalDate(new Date('2026-12-28T17:30:00Z'))).toBe('2026-12-28');
    expect(logicalDate('2027-01-01T01:00:00+09:00')).toBe('2026-12-31');
  });
  it('날짜 계산과 표기', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(diffDays('2026-12-28', '2027-02-21')).toBe(55);
    expect(weekday('2026-12-28')).toBe(0);
    expect(fmtDate('2026-12-28')).toBe('2026년 12월 28일 (월)');
    expect(isoLocal(new Date('2026-12-28T00:00:00Z'))).toBe('2026-12-28T09:00:00+09:00');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
  });
});

describe('로드맵', () => {
  it('14개월 구간표와 날짜가 맞는다', () => {
    expect(phases.map((p) => [p.startDate, phaseEnd(p), p.kind])).toEqual([
      ['2026-12-28', '2027-02-21', 'vacation'], ['2027-02-22', '2027-03-07', 'transition'], ['2027-03-08', '2027-06-27', 'semester'],
      ['2027-06-28', '2027-07-04', 'rest'], ['2027-07-05', '2027-08-29', 'vacation'], ['2027-08-30', '2027-09-05', 'transition'],
      ['2027-09-06', '2027-12-26', 'semester'], ['2027-12-27', '2028-02-20', 'vacation'],
    ]);
    expect(phases[2].examWeeks).toEqual(['2027-04-19', '2027-06-14']);
    expect(phases[6].examWeeks).toEqual(['2027-10-18', '2027-12-13']);
    expect(phases.every((p) => weekday(p.startDate) === 0)).toBe(true);
  });
  it('구간을 1주 늘리면 뒤 구간과 시험 주가 함께 밀린다', () => {
    const s = shiftPhases(phases, 'phase-1', { weeks: 9 });
    expect(s[0].startDate).toBe('2026-12-28');
    expect(s[2].startDate).toBe('2027-03-15');
    expect(s[2].examWeeks).toEqual(['2027-04-26', '2027-06-21']);
    expect(s[7].startDate).toBe('2028-01-03');
    for (let i = 1; i < s.length; i++) expect(s[i].startDate).toBe(addDays(phaseEnd(s[i - 1]), 1));
    const moved = shiftPhases(phases, 'phase-3', { startDate: '2027-03-15' });
    expect(moved[1].startDate).toBe(phases[1].startDate);
    expect(moved[2].examWeeks[0]).toBe('2027-04-26');
    expect(moved[6].examWeeks[0]).toBe('2027-10-25');
  });
  it('방학 8주 처방', () => {
    expect(weekPlans(phases[0]).map((w) => `${w.type}:${w.pct}:${w.sets}x${w.reps}`)).toEqual([
      'normal:77.5:4x5', 'normal:80:4x5', 'normal:82.5:4x4', 'normal:87.5:4x3', 'deload:70:3x5', 'normal:87.5:4x3', 'normal:92.5:3x2', 'test:100:1x1',
    ]);
    const nine = weekPlans({ ...phases[0], weeks: 9 });
    expect(nine).toHaveLength(9);
    expect(nine[8].type).toBe('test');
    expect(weekPlans({ ...phases[0], weeks: 5 }).at(-1)?.type).toBe('test');
  });
  it('학기 주기: 시험 주는 그 주기의 회복 주와 자리를 바꾼다', () => {
    const plans = weekPlans(phases[2]);
    expect(buildCycles(phases[2]).map((c) => c.kind)).toEqual(['muscle', 'strength', 'muscle', 'final']);
    expect(plans.slice(0, 4).map((w) => w.pct)).toEqual([70, 72.5, 75, 65]);
    expect(plans.slice(4, 8).map((w) => [w.type, w.pct])).toEqual([['normal', 77.5], ['normal', 80], ['exam', 65], ['normal', 85]]);
    expect(plans.slice(12).map((w) => w.type)).toEqual(['normal', 'normal', 'exam', 'test']);
    expect(weekPlans({ ...phases[2], weeks: 17 })).toHaveLength(17);
    expect(weekPlans({ ...phases[2], weeks: 17 }).at(-1)?.type).toBe('test');
  });
  it('칼로리 계획: 유지 2,500 / 감량 2,200 / 증량 2,600', () => {
    expect(phases[0].maintenanceKcal).toBe(2500);
    expect(dietPlan(phases[0], '2027-01-10')).toMatchObject({ kcal: 2200, delta: -300, proteinG: 130, carbG: 295, fatG: 55 });
    expect(dietPlan(phases[2], '2027-03-08')).toMatchObject({ kcal: 2600, proteinG: 130, carbG: 360, fatG: 70 });
    expect(dietPlan(phases[1], '2027-02-22').delta).toBe(-150);
    expect(dietPlan(phases[1], '2027-03-01').delta).toBe(0);
    expect(dietPlan(phases[4], '2027-08-02').delta).toBe(0);
    const s = slotPlan(dietPlan(phases[0], '2027-01-10'));
    expect(s.reduce((a, x) => a + x.kcal, 0)).toBe(2200);
    expect(s.map((x) => x.proteinG)).toEqual([30, 35, 40, 25]);
    expect(phaseAt(phases, '2026-12-27')).toBeUndefined();
  });
  it('어떤 경우에도 1,900kcal 아래로 계획하지 않는다', () => {
    const p = { ...phases[0], nutrition: [{ fromWeek: 1, kcalDelta: -900 }] };
    expect(dietPlan(p, '2027-01-01').kcal).toBe(1900);
  });
});
