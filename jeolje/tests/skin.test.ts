import { describe, expect, it } from 'vitest';
import { addDays } from '@/domain/date';
import { baselineLesions, isPhotoDay, lifeFactors, lockUntil, safetyState, skinRoutine, stageCheck, worseAfterCalm } from '@/domain/skin';
import type { DailyLog, Product, SkinLog } from '@/types';

const D0 = '2026-12-28';
const log = (date: string, x: Partial<SkinLog> = {}): SkinLog => ({ id: date, date, stage: 1, lesionCount: 10, oil: 1, sting: 1, itch: 0, shaved: false, dairy: false, whey: false, newProductIds: [], redFlags: [], updatedAt: `${date}T21:00:00+09:00`, ...x });
const p = (id: string, startDate: string, x: Partial<Product> = {}): Product => ({ id, name: id, startDate, prescribed: false, ...x });
const OLD = [p('비타민C 앰플', '2026-01-01'), p('나이아신아마이드 10%', '2026-01-01', { kind: 'niacinamide' })];
const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe('피부 루틴', () => {
  it('1단계에서는 비타민C와 나이아신아마이드를 보여주지 않는다', () => {
    const r = skinRoutine({ skinStage: { stage: 1, startedOn: D0 }, prescribedSkinMode: false }, OLD, D0);
    expect(names(r.am)).toEqual(['순한 클렌저', '수분크림', '자외선차단제']); expect(names(r.pm)).toEqual(['순한 클렌저', '수분크림']);
    expect(r.resting).toHaveLength(2);
  });
  it('2단계는 저녁에 치료 성분 하나를 더하고 앰플은 계속 쉰다', () => {
    const r = skinRoutine({ skinStage: { stage: 2, startedOn: D0, treatment: '벤조일퍼옥사이드' }, prescribedSkinMode: false }, OLD, D0);
    expect(names(r.pm)).toEqual(['순한 클렌저', '벤조일퍼옥사이드', '수분크림']); expect(r.resting).toHaveLength(2);
  });
  it('처방약 모드에서는 처방 제품이 치료 성분을 대신한다', () => {
    const r = skinRoutine({ skinStage: { stage: 2, startedOn: D0, treatment: '벤조일퍼옥사이드' }, prescribedSkinMode: true }, [...OLD, p('처방 연고', D0, { prescribed: true })], D0);
    expect(names(r.pm)).toEqual(['순한 클렌저', '처방 연고', '수분크림']);
  });
  it('3단계는 다시 시작한 앰플만 보여준다', () => {
    const r = skinRoutine({ skinStage: { stage: 3, startedOn: '2027-04-01', treatment: '아젤라산' }, prescribedSkinMode: false }, [p('비타민C 앰플', '2027-04-02'), OLD[1]], '2027-04-05');
    expect(names(r.pm)).toEqual(['순한 클렌저', '아젤라산', '비타민C 앰플', '수분크림']); expect(names(r.resting)).toEqual(['나이아신아마이드 10%']);
  });
  it('새 제품은 2주 동안 잠근다', () => {
    expect(lockUntil([p('a', '2027-01-01')], '2027-01-14')).toBe('2027-01-15'); expect(lockUntil([p('a', '2027-01-01')], '2027-01-15')).toBeNull();
  });
});

describe('단계 전환', () => {
  const st = { stage: 1 as const, startedOn: D0 };
  it('2주와 따가움 3일 평균 1점 이하를 모두 채워야 한다', () => {
    const day = addDays(D0, 14); const last3 = (s: 0 | 1 | 2 | 3) => [0, 1, 2].map((i) => log(addDays(day, -i), { sting: s }));
    expect(stageCheck(st, last3(1), day).ready).toBe(true); expect(stageCheck(st, last3(2), day).ready).toBe(false);
    expect(stageCheck(st, last3(1).slice(1), day).ready).toBe(false); expect(stageCheck(st, last3(1), addDays(D0, 13)).ready).toBe(false);
  });
  it('치료에서 유지는 8주와 절반 이하, 시작값 0은 직접 판단', () => {
    const s2 = { stage: 2 as const, startedOn: '2027-01-11' }; const day = addDays(s2.startedOn, 56);
    const start = [0, 1, 2].map((i) => log(addDays(D0, i), { lesionCount: 10 })); const now = (n: number) => [0, 7, 14].map((i) => log(addDays(day, -i), { lesionCount: n }));
    expect(baselineLesions(start)).toBe(10);
    expect(stageCheck(s2, [...start, ...now(5)], day).ready).toBe(true); expect(stageCheck(s2, [...start, ...now(6)], day).ready).toBe(false);
    const zero = stageCheck(s2, [log(D0, { lesionCount: 0 }), ...now(1)], day); expect(zero.manual).toBe(true); expect(zero.ready).toBe(true);
  });
  it('진정 2주 뒤 기록이 늘면 알린다', () => {
    const base = [0, 1, 2].map((i) => log(addDays(D0, i), { lesionCount: 5 })); const more = [14, 15, 16].map((i) => log(addDays(D0, i), { lesionCount: 8 }));
    expect(worseAfterCalm(st, [...base, ...more], addDays(D0, 16))).toBe(true); expect(worseAfterCalm(st, base, addDays(D0, 10))).toBe(false);
  });
});

describe('안전 배너', () => {
  const flagged = log('2027-01-05', { redFlags: ['nodule'], flaggedAt: '2027-01-05T21:00:00+09:00' });
  it('날짜가 바뀌어도 남고 조치 완료 뒤에만 사라진다', () => {
    expect(safetyState([flagged, log('2027-01-20')]).flags).toEqual(['nodule']);
    expect(safetyState([flagged], '2027-01-06T10:00:00+09:00').flags).toEqual([]);
    // 해제한 뒤 같은 기록의 다른 항목을 고쳐도 다시 뜨지 않는다.
    expect(safetyState([{ ...flagged, sting: 2, updatedAt: '2027-01-07T10:00:00+09:00' }], '2027-01-06T10:00:00+09:00').flags).toEqual([]);
  });
  it('기록으로 찾은 악화는 조치 완료 뒤 4주 동안 다시 묻지 않는다', () => {
    expect(safetyState([], undefined, true, '2027-01-15').flags).toEqual(['worse']);
    expect(safetyState([], '2027-01-15T10:00:00+09:00', true, '2027-01-20').flags).toEqual([]);
    expect(safetyState([], '2027-01-15T10:00:00+09:00', true, '2027-02-12').flags).toEqual(['worse']);
  });
  it('부종과 호흡곤란은 응급으로 본다', () => {
    expect(safetyState([log(D0, { redFlags: ['swelling'], flaggedAt: `${D0}T21:00:00+09:00` })])).toEqual({ flags: [], emergency: true });
  });
});

describe('생활 요인', () => {
  const daily = new Map<string, DailyLog>();
  const series = (n: number) => Array.from({ length: n }, (_, i) => log(addDays(D0, i), { dairy: i % 8 === 0, lesionCount: i % 8 >= 1 && i % 8 <= 3 ? 12 : 8 }));
  it('3주와 각 3일이 차야 차이를 보여준다', () => {
    const f = (n: number) => lifeFactors(series(n), daily, []).factors.find((x) => x.id === 'dairy')!;
    expect(f(20).diff).toBeUndefined(); expect(f(16).withN).toBeLessThan(3);
    const x = f(28); expect(x.withN).toBeGreaterThanOrEqual(3); expect(x.diff!).toBeGreaterThan(1);
  });
  it('면도한 적이 없으면 비교하지 않는다', () => expect(lifeFactors(series(28), daily, []).factors.find((x) => x.id === 'shaved')!.diff).toBeUndefined());
  it('사진은 방학 수·일, 학기 일요일', () => {
    expect(isPhotoDay('vacation', '2026-12-30')).toBe(true); expect(isPhotoDay('semester', '2027-03-10')).toBe(false); expect(isPhotoDay('semester', '2027-03-14')).toBe(true);
  });
});
