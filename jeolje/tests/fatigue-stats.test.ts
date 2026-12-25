import { describe, expect, it } from 'vitest';
import { fatigueAt, fatigueBand, fatigueColor, freshFatigue, residual } from '@/domain/fatigue';
import { chartRange, monthSummary, tapeFat, volumeSeries, weekSummary } from '@/domain/stats';
import { niceTicks } from '@/components/TrendChart';
import { data, perform, PROFILE } from './helpers';

const H = 3_600_000;
describe('피로도', () => {
  it('직후와 잔여', () => {
    expect(Math.round(freshFatigue(6))).toBe(63);
    expect(Math.round(freshFatigue(10))).toBe(81);
    expect(residual(63, 24)).toBeCloseTo(63 / Math.E, 5);
    expect(residual(63, 36, 1)).toBeCloseTo(63 / Math.E, 5);
    expect(residual(63, -1)).toBe(0);
  });
  it('세션이 끝나기 전에는 0, 끝난 뒤 줄어들고 합은 100에서 멈춘다', () => {
    const d = data();
    const w = perform(d, '2026-12-28', 'PUSH1');
    const end = Date.parse(w.endedAt!);
    expect(fatigueAt([w], d.exerciseBy, end - 1)).toEqual({});
    const a = fatigueAt([w], d.exerciseBy, end); const b = fatigueAt([w], d.exerciseBy, end + 24 * H);
    expect(a.chest!).toBeGreaterThan(b.chest!);
    expect(b.chest! / a.chest!).toBeCloseTo(1 / Math.E, 2);
    expect(a.quads ?? 0).toBe(0);
    expect(fatigueAt([w, w, w, w], d.exerciseBy, end).chest).toBe(100);
  });
  it('여유 1회 이하면 회복을 느리게 본다', () => {
    const d = data();
    const w = perform(d, '2026-12-28', 'PUSH1', (_, id) => (id === 'bench' ? { rir: 1 } : {}));
    const end = Date.parse(w.endedAt!);
    const at = (h: number) => fatigueAt([w], d.exerciseBy, end + h * H).chest!;
    expect(at(36) / at(0)).toBeCloseTo(1 / Math.E, 5);
  });
  it('색 경계는 앞뒤 4%p에서 섞는다', () => {
    expect(fatigueColor(10)).toEqual([1, 1, 1]);
    expect(fatigueColor(30)[2]).toBeCloseTo(7 / 255, 5);
    const mid = fatigueColor(15);
    expect(mid[2]).toBeCloseTo((1 + 7 / 255) / 2, 5);
    expect([15, 16, 45, 46, 75, 76].map(fatigueBand)).toEqual([0, 1, 1, 2, 2, 3]);
  });
});

describe('통계 집계', () => {
  it('주간 세트를 계획과 비교한다', () => {
    const d = data();
    d.workouts = [perform(d, '2026-12-28', 'LEG1'), perform(d, '2026-12-29', 'PUSH1')];
    const s = weekSummary(d, '2026-12-30');
    expect([s.from, s.to]).toEqual(['2026-12-28', '2027-01-03']);
    expect(s.done.quads!.direct).toBeGreaterThan(0);
    expect(s.planTotal).toBeGreaterThan(s.doneTotal);
    expect(monthSummary(d, '2027-01').from).toBe('2027-01-04');
    expect(weekSummary(d, '2026-12-20').planTotal).toBe(0);
  });
  it('볼륨은 풀업 체중과 덤벨 두 개를 반영한다', () => {
    const d = data();
    const w = perform(d, '2026-12-28', 'PULL1');
    const reps = w.exercises.find((e) => e.exerciseId === 'pullup')!.sets.reduce((a, s) => a + s.reps, 0);
    expect(volumeSeries('pullup', [w], d.exerciseBy, () => 65)[0].value).toBe(65 * reps);
  });
  it('둘레 추정은 가까운 체중이 있을 때만', () => {
    const t = { id: 't', date: '2027-01-02', neckCm: 37, waistCm: 80, updatedAt: '' };
    expect(tapeFat(PROFILE, [t], [], [])[0].pct).toBeCloseTo(15.1, 1);
    expect(tapeFat(PROFILE, [{ ...t, date: '2027-03-02' }], [], [])).toEqual([]);
    expect(tapeFat(PROFILE, [{ ...t, waistCm: 36 }], [], [])).toEqual([]);
  });
  it('그래프 범위', () => {
    expect(chartRange('1m', '2026-12-28', '2026-12-30', '2027-02-15')).toEqual(['2026-12-28', '2027-01-27']);
    expect(chartRange('1m', '2026-12-28', '2027-06-30', '2027-08-23')).toEqual(['2027-05-31', '2027-06-30']);
  });
});

describe('그래프 눈금', () => {
  it.each([[-0.5, 0.5, 0.05], [62.8, 65.6, 0.5], [0, 100, 25], [53, 100, 0.5], [7, 7, 1], [-2.2, 0, 0.05], [1200, 5400, 1]])('%f~%f', (lo, hi, min) => {
    const t = niceTicks(lo, hi, min);
    expect(t[0]).toBeLessThanOrEqual(lo); expect(t.at(-1)!).toBeGreaterThanOrEqual(hi);
    expect(t.length).toBeGreaterThanOrEqual(2); expect(t.length).toBeLessThanOrEqual(6);
    const gaps = t.slice(1).map((x, i) => Math.round((x - t[i]) * 1e6));
    expect(new Set(gaps).size).toBe(1);
  });
});
