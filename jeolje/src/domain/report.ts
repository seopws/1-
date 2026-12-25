// 월간 리포트: 이번 달을 지난달(없으면 시작값)과 비교한다.
import type { BodyPhoto, MaxTest, SkinLog, SkinPhoto, TapeLog } from '@/types';
import { addDays, diffDays, lastDayOfMonth, minDate } from './date';
import { mean } from './group';
import { avgWeight7 } from './nutrition';
import type { TrainingData } from './schedule';
import { counted } from './skin';
import { monthSummary, type SetSummary } from './stats';
import { finished, oneRmSeries } from './training';

export interface ReportData extends TrainingData { start: string; today: string; tapes: TapeLog[]; skinLogs: SkinLog[]; maxTests: MaxTest[] }
export interface Compare { label: string; unit: string; digits: number; now?: number; before?: number; beforeLabel: string }
export interface MonthReport { ym: string; from: string; to: string; partial: boolean; lifts: Compare[]; body: Compare[]; lesions: Compare; sets: SetSummary; workouts: number }

export const monthOf = (d: string) => d.slice(0, 7);
export const prevMonth = (ym: string) => monthOf(addDays(`${ym}-01`, -1));
export const monthKo = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
export function reportMonths(start: string, today: string): string[] {
  const out: string[] = [];
  for (let m = monthOf(today); m >= monthOf(start); m = prevMonth(m)) out.push(m);
  return out;
}
/** 그 달의 마지막 날부터 다음 달 10일까지, 아직 열어 보지 않은 리포트를 알린다. */
export function dueReport(start: string, today: string, seen?: string): string | null {
  const ym = today === lastDayOfMonth(monthOf(today)) ? monthOf(today) : prevMonth(monthOf(today));
  if (ym < monthOf(start) || (seen && seen >= ym)) return null;
  // 월말에 막 시작해 볼 내용이 거의 없는 달은 건너뛴다.
  if (diffDays(start, lastDayOfMonth(ym)) < 6) return null;
  return diffDays(lastDayOfMonth(ym), today) <= 10 ? ym : null;
}

const TAPE = [['waistCm', '허리'], ['shoulderCm', '어깨'], ['chestCm', '가슴'], ['armCm', '팔'], ['thighCm', '허벅지'], ['neckCm', '목'], ['hipCm', '엉덩이']] as const;
export function monthReport(d: ReportData, ym: string): MonthReport {
  const from = `${ym}-01`; const last = lastDayOfMonth(ym); const to = minDate(last, d.today);
  const inM = (x: string) => x >= from && x <= to;
  const pm = prevMonth(ym);
  const inP = (x: string) => monthOf(x) === pm;
  const first = diffDays(d.start, lastDayOfMonth(pm)) < 6;
  const pmLabel = `${Number(pm.slice(5))}월`;
  /** 지난달 기록이 없으면 시작값과 비교한다. */
  const versus = (prev: number | undefined, start: number) => (first || prev == null ? { before: start, beforeLabel: '시작' } : { before: prev, beforeLabel: pmLabel });
  const done = d.workouts.filter((w) => finished(w) && w.exercises.length);
  const top = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.max(...v) : undefined; };

  const p0 = d.phases[0];
  const lift = (id: 'bench' | 'squat', label: string): Compare => {
    const s = oneRmSeries(id, done);
    const best = (f: (x: string) => boolean) => top([...s.filter((x) => f(x.date)).map((x) => x.oneRm), ...d.maxTests.filter((t) => f(t.date)).map((t) => (id === 'bench' ? t.benchKg : t.squatKg))]);
    return { label, unit: 'kg', digits: 1, now: best(inM), ...versus(best(inP), p0.baseKg[id]) };
  };
  const pull = oneRmSeries('pullup', done);
  const pulls = (f: (x: string) => boolean) => top([...pull.filter((x) => f(x.date)).map((x) => x.reps), ...d.maxTests.filter((t) => f(t.date)).map((t) => t.pullupReps)]);

  const weights = new Map([...d.dailyBy.values()].filter((x) => x.weightKg).map((x) => [x.date, x.weightKg!]));
  const weightAt = (end: string, f: (x: string) => boolean) => avgWeight7(weights, end, addDays) ?? [...weights].filter(([x]) => f(x)).sort(([a], [b]) => a.localeCompare(b)).at(-1)?.[1];
  const tapeOf = (k: (typeof TAPE)[number][0]) => {
    const xs = d.tapes.filter((t) => t[k] != null);
    const now = xs.filter((t) => inM(t.date)).at(-1); const before = xs.filter((t) => t.date < from).at(-1) ?? xs.filter((t) => inM(t.date) && t !== now)[0];
    return { now: now?.[k], before: before?.[k], beforeLabel: before ? `${Number(before.date.slice(5, 7))}월 ${Number(before.date.slice(8))}일` : pmLabel };
  };
  const lesion = (f: (x: string) => boolean) => mean(counted(d.skinLogs).filter((l) => f(l.date)).map((l) => l.lesionCount));
  return {
    ym, from, to, partial: to < last, workouts: done.filter((w) => inM(w.date)).length,
    lifts: [lift('bench', '벤치프레스'), lift('squat', '스쿼트'), { label: '풀업 연속', unit: '회', digits: 0, now: pulls(inM), ...versus(pulls(inP), p0.pullupMax) }],
    body: [{ label: '체중', unit: 'kg', digits: 1, now: weightAt(to, inM), ...versus(weightAt(lastDayOfMonth(pm), inP), d.profile.weightKg) }, ...TAPE.map(([k, label]) => ({ label, unit: 'cm', digits: 1, ...tapeOf(k) })).filter((x) => x.now != null)],
    lesions: { label: '붉은 트러블', unit: '개', digits: 1, now: lesion(inM), before: lesion(inP), beforeLabel: pmLabel },
    sets: monthSummary(d, ym),
  };
}

/** 같은 각도에서 이달 마지막 사진과 석 달 전(±3주) 사진. 없으면 시작 사진과 비교한다. */
export function photoPair<T extends BodyPhoto | SkinPhoto>(photos: T[], angle: T['angle'], ym: string): { now: T; before?: T; from: '3개월 전' | '시작' } | null {
  const mine = photos.filter((p) => p.angle === angle).sort((a, b) => a.date.localeCompare(b.date));
  const now = mine.filter((p) => monthOf(p.date) === ym).at(-1);
  if (!now) return null;
  const want = addDays(now.date, -91);
  const near = mine.filter((p) => Math.abs(diffDays(want, p.date)) <= 21).sort((a, b) => Math.abs(diffDays(want, a.date)) - Math.abs(diffDays(want, b.date)))[0];
  if (near) return { now, before: near, from: '3개월 전' };
  return { now, before: mine[0].id === now.id ? undefined : mine[0], from: '시작' };
}
