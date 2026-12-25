import { useMemo, useState } from 'react';
import { TrendChart } from '@/components/TrendChart';
import { Section, Segmented } from '@/components/ui';
import { addDays, fmtShort, maxDate } from '@/domain/date';
import { testSeries } from '@/domain/forecast';
import { gaugeSeries } from '@/domain/gauge';
import { phaseAt } from '@/domain/roadmap';
import { volumeSeries } from '@/domain/stats';
import { counted } from '@/domain/skin';
import { finished, oneRmSeries } from '@/domain/training';
import { bodyKgAt, useCalc, useForecasts } from '@/state/derived';

type M = 'oneRm' | 'top' | 'volume';
export function Growth({ range }: { range: [string, string] }) {
  const d = useCalc();
  const fc = useForecasts();
  const [ex, setEx] = useState('bench');
  const [m, setM] = useState<M>('oneRm');
  const done = useMemo(() => d.workouts.filter(finished), [d.workouts]);
  const names = useMemo(() => {
    const used = new Set(done.flatMap((w) => w.exercises.filter((e) => e.sets.some((s) => s.done)).map((e) => e.exerciseId)));
    ['bench', 'squat', 'pullup'].forEach((x) => used.delete(x));
    return ['bench', 'squat', 'pullup', ...used].flatMap((id) => { const e = d.exerciseBy.get(id); return e ? [e] : []; });
  }, [done, d.exerciseBy]);
  const body = d.exerciseBy.get(ex)?.loadType === 'bodyweight';
  const pull = ex === 'pullup';
  const history = useMemo(() => oneRmSeries(ex, done), [ex, done]);
  const points = m === 'volume' ? volumeSeries(ex, done, d.exerciseBy, (x) => bodyKgAt(d, x))
    : body ? history.map((h) => ({ date: h.date, value: h.reps }))
      : m === 'top' ? history.map((h) => ({ date: h.date, value: h.top })) : history.flatMap((h) => (h.oneRm == null ? [] : [{ date: h.date, value: Math.round(h.oneRm * 10) / 10 }]));
  const tests = m !== 'oneRm' ? [] : pull ? testSeries(d.maxTests, 'pullupReps') : ex === 'bench' ? testSeries(d.maxTests, 'benchKg') : ex === 'squat' ? testSeries(d.maxTests, 'squatKg') : [];
  const goalV = m === 'volume' ? undefined : { bench: d.profile.vacationGoal.benchKg, squat: d.profile.vacationGoal.squatKg, pullup: d.profile.vacationGoal.pullupReps }[ex];
  const vacation = phaseAt(d.phases, d.today)?.kind === 'vacation';
  const metric = ex === 'bench' || ex === 'squat' || ex === 'pullup' ? fc[ex] : undefined;
  const next = metric?.rows.find((r) => addDays(r.date, 6) >= d.today);
  const unit = m === 'volume' || !body ? 'kg' : '회';
  const label = m === 'volume' ? '세션 볼륨' : body ? '한 세트 최다 반복' : m === 'top' ? '최고 중량' : '예상 1RM';
  const n = (v: number) => (body ? Math.round(v) : Math.round(v * 2) / 2);

  const gauge = useMemo(() => (d.today < d.start ? [] : gaugeSeries(d, d.start, d.today).slice(-31).map((g) => ({ date: g.date, value: g.close }))), [d]);
  const lesions = useMemo(() => counted(d.skinLogs).map((s) => ({ date: s.date, value: s.lesionCount })), [d.skinLogs]);
  return (
    <Section title="성장">
      <label className="block"><span className="sr-only">종목</span>
        <select value={ex} onChange={(e) => setEx(e.target.value)} className="min-h-12 w-full rounded-xl bg-raised px-3">{names.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
      </label>
      <Segmented className="mt-3 mb-2" label="값" value={m} onChange={setM} options={body ? [{ value: 'oneRm', label: '최다 반복' }, { value: 'volume', label: '볼륨' }] : [{ value: 'oneRm', label: '예상 1RM' }, { value: 'top', label: '최고 중량' }, { value: 'volume', label: '볼륨' }]} />
      <TrendChart label={label} unit={unit} digits={m === 'volume' ? 0 : 1} range={range}
        goal={goalV && vacation ? { value: goalV, name: '방학 목표' } : undefined}
        series={[{ key: 'v', name: label, form: 'record', points }, { key: 't', name: '측정 주 기록', form: 'dot', points: tests }]}
        note={next && m !== 'volume' ? `${fmtShort(next.date)} 측정 예상 ${n(next.range[0])}~${n(next.range[1])}${unit}${next.adjusted && metric?.note ? `. ${metric.note}` : ''}` : undefined} />
      <TrendChart label="실천 점수, 최근 30일" unit="%" digits={0} domain={[0, 100]} height={160} range={[maxDate(d.start, addDays(d.today, -30)), d.today]} series={[{ key: 'g', name: '실천 점수', form: 'line', points: gauge }]} note="실제 호르몬 수치가 아니라 앱의 실천 점수" />
      <TrendChart label="붉은 트러블 수" unit="개" digits={0} height={160} range={range} series={[{ key: 'l', name: '붉은 트러블', form: 'record', points: lesions }]} />
    </Section>
  );
}
