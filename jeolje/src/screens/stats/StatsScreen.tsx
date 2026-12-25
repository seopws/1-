import { ChevronDown, Plus } from 'lucide-react';
import { lazy, Suspense, useDeferredValue, useMemo, useState } from 'react';
import { TrendChart, type Series } from '@/components/TrendChart';
import { Button, Row, ScreenTitle, Section, Segmented } from '@/components/ui';
import { MUSCLE_KO, MUSCLE_ORDER } from '@/data/muscles';
import { useRows } from '@/db/storage';
import { bodySeries, growthRate, phaseGoalTotal, type BodyDay } from '@/domain/body';
import { addDays, datesBetween, fmtDate, fmtHour, maxDate } from '@/domain/date';
import { FATIGUE_BANDS, FATIGUE_HEX, fatigueAt, fatigueBand } from '@/domain/fatigue';
import { nextMeasure } from '@/domain/forecast';
import { fourWeekSignals, judgeChange, scanPair } from '@/domain/judge';
import { phaseAt } from '@/domain/roadmap';
import { chartRange, tapeFat } from '@/domain/stats';
import { finished, muscleSets, stimulus } from '@/domain/training';
import { startWeight, useCalc } from '@/state/derived';
import { go } from '@/state/router';
import { Growth } from './Growth';
import { lastText, MeasureSheet, type MeasureKind } from './Measure';
import { SetsPanel } from './SetsPanel';

const BodyViewer = lazy(() => import('./BodyViewer'));

type Mode = 'body' | 'fatigue';
export const fmtKg = (g: number) => {
  const v = g / 1000; const a = Math.abs(v);
  const t = a.toFixed(a < 1 ? 2 : 1);
  return Number(t) === 0 ? '0' : `${v > 0 ? '+' : '−'}${t}`;
};
const HOURS = 72;

export default function StatsScreen() {
  const d = useCalc();
  const [mode, setMode] = useState<Mode>('body');
  const [measure, setMeasure] = useState<MeasureKind | null>(null);
  const [range, setRange] = useState<'1m' | '3m' | 'all'>('3m');
  const [parts, setParts] = useState(false);

  // 몸 변화
  const end = maxDate(maxDate(nextMeasure(d.phases, d.today) ?? d.today, d.today), d.start);
  const dates = useMemo(() => datesBetween(d.start, end), [d.start, end]);
  const series = useMemo(() => bodySeries(d, d.start, end), [d, end]);
  const [picked, setPicked] = useState<string | null>(null);
  const base = d.today < d.start ? d.start : d.today;
  const date = picked && picked >= d.start && picked <= end ? picked : base;
  const day = useDeferredValue(series[dates.indexOf(date)]) as BodyDay | undefined;

  // 피로도
  const [now] = useState(() => Date.now());
  const [hour, setHour] = useState(HOURS);
  const at = now - (HOURS - hour) * 3_600_000;
  const done = useMemo(() => d.workouts.filter((w) => w.exercises.length), [d.workouts]);
  const fatigue = useMemo(() => fatigueAt(done, d.exerciseBy, at), [done, d.exerciseBy, at]);
  const tired = MUSCLE_ORDER.filter((m) => (fatigue[m] ?? 0) > 0).sort((a, b) => fatigue[b]! - fatigue[a]!);

  const pair = useMemo(() => scanPair(d.scans), [d.scans]);
  // 날짜를 과거로 옮기면 실측도 그날까지의 기록으로 비교한다.
  const verdict = useMemo(() => { const p = scanPair(d.scans.filter((s) => s.date <= date)); return judgeChange(p.first, p.last, d.profile.detectKg); }, [d, date]);
  const tapes = useMemo(() => tapeFat(d.profile, d.tapes, d.daily, d.scans), [d]);
  const sig = useMemo(() => fourWeekSignals(d.daily, d.tapes, d.workouts.filter(finished), d.today), [d]);
  const goal = useMemo(() => phaseGoalTotal(d, d.phases[0].startDate, d.phases[0].startDate), [d]);
  const photos = useRows('bodyPhotos');
  const sets7 = useMemo(() => muscleSets(d.workouts.filter((w) => finished(w) && w.date > addDays(date, -7) && w.date <= date), d.exerciseBy), [d, date]);

  const span = chartRange(range, d.start, base, end);
  const charts = useMemo(() => {
    const cum = new Map(series.map((s) => [s.date, s.total]));
    const near = (x: string) => cum.get(x) ?? (x < d.start ? { fatG: 0, muscleG: 0 } : series.at(-1)?.total ?? { fatG: 0, muscleG: 0 });
    const est = (pick: (t: BodyDay['total']) => number): Series[] => [
      { key: 'est', name: '예상', form: 'line', points: series.filter((s) => s.date <= d.today).map((s) => ({ date: s.date, value: pick(s.total) })) },
      { key: 'plan', name: '계획대로 했을 때 예상', form: 'plan', points: series.filter((s) => s.date >= d.today).map((s) => ({ date: s.date, value: pick(s.total) })) },
    ];
    // 실측은 첫 측정을 그날의 예상 누적에 맞춰 놓고 이후 변화만 비교한다.
    const rel = <T extends { date: string }>(xs: T[], v: (x: T) => number, key: 'fatG' | 'muscleG', first?: number) => {
      if (!xs.length) return [];
      const zero = (first ?? v(xs[0])) - near(xs[0].date)[key] / 1000;
      return xs.map((x) => ({ date: x.date, value: v(x) - zero }));
    };
    const w0 = startWeight(d);
    return {
      muscle: [...est((t) => t.muscleG / 1000), { key: 'scan', name: '인바디 제지방', form: 'dot', points: rel(d.scans, (s) => s.weightKg - s.fatKg, 'muscleG', pair.first?.leanKg) }, { key: 'tape', name: '둘레로 추정한 제지방', form: 'ring', points: rel(tapes, (t) => t.leanKg, 'muscleG') }] as Series[],
      fat: [...est((t) => t.fatG / 1000), { key: 'scan', name: '인바디 체지방', form: 'dot', points: rel(d.scans, (s) => s.fatKg, 'fatG', pair.first?.fatKg) }, { key: 'tape', name: '둘레로 추정한 체지방', form: 'ring', points: rel(tapes, (t) => t.fatKg, 'fatG') }] as Series[],
      weight: [...est((t) => w0 + (t.fatG + t.muscleG) / 1000), { key: 'scan', name: '체중 기록', form: 'dot', points: d.daily.filter((x) => x.weightKg).map((x) => ({ date: x.date, value: x.weightKg! })) }] as Series[],
    };
  }, [series, d, tapes, pair.first]);

  const real = (k: 'fat' | 'lean') => {
    if (verdict) return <>실측 {k === 'lean' ? '제지방 ' : ''}{fmtKg(verdict[k] * 1000)}kg<br />{k === 'fat' ? verdict.fatVerdict : verdict.leanVerdict}</>;
    if (d.scans.length) return '실측 비교는 다음 측정 뒤에';
    if (tapes.length > 1) { const a = tapes[0]; const b = tapes[tapes.length - 1]; return `둘레 추정 ${fmtKg((k === 'fat' ? b.fatKg - a.fatKg : b.leanKg - a.leanKg) * 1000)}kg, 오차 큼`; }
    return '실측 없음';
  };
  const vacation = phaseAt(d.phases, d.today)?.kind === 'vacation';

  return (
    <>
      <ScreenTitle title="통계" sub={mode === 'body' ? '몸 변화' : '근육 피로도'} right={d.today >= d.start ? <Button variant="ghost" className="!px-0 !text-sub" onClick={() => go('stats/report')}>월간 리포트</Button> : undefined} />
      {mode === 'body' ? (
        <dl className="num grid grid-cols-2 gap-4 px-5 pt-3">
          {([['예상 근육', day?.total.muscleG ?? 0, real('lean')], ['예상 체지방', day?.total.fatG ?? 0, real('fat')]] as const).map(([k, g, r]) => (
            <div key={k}><dt className="text-[15px] text-sub">{k}</dt><dd className="text-[44px] leading-tight font-bold">{fmtKg(g)}<span className="text-lg text-sub">kg</span></dd><dd className="mt-1 text-sm text-sub">{r}</dd></div>
          ))}
        </dl>
      ) : (
        <div className="num px-5 pt-3">
          <p className="text-[15px] text-sub">예상 피로도가 가장 높은 부위</p>
          <p className="text-[44px] leading-tight font-bold">{tired[0] ? <>{MUSCLE_KO[tired[0]]} {Math.round(fatigue[tired[0]]!)}<span className="text-lg text-sub">%</span></> : '없음'}</p>
          <p className="mt-1 text-sm text-sub">통증이나 실제 수행 기록이 이 숫자보다 먼저</p>
        </div>
      )}

      <div className="px-5 pt-5"><Segmented label="보기" value={mode} onChange={setMode} options={[{ value: 'body', label: '몸 변화' }, { value: 'fatigue', label: '피로도' }]} /></div>
      <Suspense fallback={<div className="mt-4 h-[52dvh] min-h-[340px]" />}><BodyViewer mode={mode} day={day} fatigue={fatigue} sets7={sets7} /></Suspense>
      <div className="px-5 pt-4 text-center">
        {mode === 'body' ? (
          <>
            <p className="num font-semibold">{fmtDate(date)}</p>
            <p className="min-h-6 text-sm text-sub">{day?.kind === 'projected' ? '계획 100% 완수 시 예상' : day?.warning ?? (day?.kind === 'empty' ? '기록 없음, 누적에서 제외' : day?.kind === 'today' ? '오늘까지의 예상' : '')}</p>
            <input type="range" className="scrub" aria-label="날짜" aria-valuetext={fmtDate(date)} min={0} max={Math.max(1, dates.length - 1)} value={dates.indexOf(date)} onChange={(e) => setPicked(dates[Number(e.target.value)] ?? null)}
              style={{ '--fill': `${(dates.indexOf(date) / Math.max(1, dates.length - 1)) * 100}%` } as React.CSSProperties} />
          </>
        ) : (
          <>
            <p className="num font-semibold">{fmtHour(new Date(at))}</p>
            <p className="min-h-6 text-sm text-sub">최근 72시간</p>
            <input type="range" className="scrub" aria-label="시각" aria-valuetext={fmtHour(new Date(at))} min={0} max={HOURS} value={hour} onChange={(e) => setHour(Number(e.target.value))} style={{ '--fill': `${(hour / HOURS) * 100}%` } as React.CSSProperties} />
          </>
        )}
      </div>

      {mode === 'fatigue' ? (
        <Section title="부위별 예상 피로도">
          <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-sub">{FATIGUE_BANDS.map((b, i) => <span key={b} className="num flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: FATIGUE_HEX[i] }} />{b}</span>)}</p>
          {tired.length ? <ul>{tired.map((m) => (
            <li key={m} className="num grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 py-2"><span>{MUSCLE_KO[m]}</span>
              <span className="h-2 overflow-hidden rounded-r bg-line"><span className="block h-full rounded-r" style={{ width: `${fatigue[m]}%`, background: FATIGUE_HEX[fatigueBand(Math.round(fatigue[m]!))] }} /></span>
              <span className="text-right">{Math.round(fatigue[m]!)}%</span></li>
          ))}</ul> : <p className="text-[15px] text-sub">운동을 기록하면 부위별 예상 피로도가 나타남</p>}
        </Section>
      ) : (
        <>
          <Section>
            <Row title="부위별 예상 근육 변화" chevron={false} right={<ChevronDown size={18} className={parts ? 'rotate-180' : ''} />} onClick={() => setParts(!parts)} />
            {parts && (
              <table className="num w-full text-[15px]">
                <thead><tr className="text-sm text-sub"><th className="py-2 text-left font-normal">부위</th><th className="text-right font-normal">예상 변화</th><th className="text-right font-normal">증가율</th><th className="text-right font-normal">7일 자극</th></tr></thead>
                <tbody>{MUSCLE_ORDER.map((m) => { const g = day?.total.byPart[m] ?? 0; return <tr key={m} className="border-t border-line"><td className="py-2.5">{MUSCLE_KO[m]}</td><td className="text-right">+{g.toFixed(1)}g</td><td className="text-right">+{(growthRate(m, g) * 100).toFixed(1)}%</td><td className="text-right">{stimulus(sets7[m])}세트</td></tr>; })}</tbody>
              </table>
            )}
          </Section>
          <Section title="측정">
            <Row title="인바디" sub="4주마다 3번" right={lastText(d.scans.at(-1)?.date, d.today, 28)} onClick={() => setMeasure('scan')} />
            <Row title="둘레" sub="2주마다" right={lastText(d.tapes.at(-1)?.date, d.today, 14)} onClick={() => setMeasure('tape')} />
            <Row title="몸 사진" sub="4주마다 정면·옆·뒤" right={lastText((photos ?? []).map((p) => p.date).sort().at(-1), d.today, 28)} onClick={() => setMeasure('photo')} />
            <Button className="mt-4 w-full" onClick={() => setMeasure('scan')}><Plus size={18} />측정값 입력</Button>
          </Section>
          <Section title="4주 신호">
            <p className="font-semibold">{sig.text}</p>
            {sig.deltas.length > 0 ? <ul className="mt-2">{sig.deltas.map((x) => <li key={x.label} className="num flex justify-between border-b border-line py-2 text-[15px] last:border-0"><span>{x.label}</span><span className="text-sub">{x.delta > 0 ? '+' : x.delta < 0 ? '−' : ''}{Math.abs(x.delta).toFixed(1)}{x.unit}, {x.trend > 0 ? '증가' : x.trend < 0 ? '감소' : '그대로'}</span></li>)}</ul>
              : <p className="mt-1 text-[15px] text-sub">체중, 허리, 팔·어깨 둘레나 1RM이 8주쯤 쌓이면 최근 4주와 직전 4주를 비교함</p>}
            {goal && <p className="num mt-4 text-sm text-sub">인바디는 체지방 {d.profile.detectKg.fat}kg, 제지방 {d.profile.detectKg.lean}kg 이상 변해야 확인됨. 첫 방학을 계획대로 마쳤을 때 예상은 체지방 {fmtKg(goal.total.fatG)}kg, 근육 {fmtKg(goal.total.muscleG)}kg이라 {Math.abs(goal.total.fatG) / 1000 >= d.profile.detectKg.fat ? '지방은 기준을 겨우 넘고' : '지방은 기준에 못 미치고'} 근육은 인바디로 확인할 수 없음. 근육은 1년 실측과 4주 신호로 판단</p>}
          </Section>
        </>
      )}

      <Section title="그래프">
        <Segmented label="그래프 기간" value={range} onChange={setRange} options={[{ value: '1m', label: '1개월' }, { value: '3m', label: '3개월' }, { value: 'all', label: '전체' }]} />
        <TrendChart label="근육량 변화" unit="kg" digits={2} range={span} series={charts.muscle} />
        <TrendChart label="체지방량 변화" unit="kg" digits={2} range={span} series={charts.fat} />
        <TrendChart label="체중" unit="kg" range={span} series={charts.weight} goal={vacation ? { value: d.profile.vacationGoal.weightKg, name: '방학 목표' } : undefined} />
      </Section>
      <SetsPanel />
      <Growth range={span} />
      <MeasureSheet kind={measure} onKind={setMeasure} onClose={() => setMeasure(null)} />
    </>
  );
}
