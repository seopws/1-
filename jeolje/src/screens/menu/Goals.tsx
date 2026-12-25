import { useMemo, useState } from 'react';
import { NumberInput, Progress, Section, Segmented, SubHeader } from '@/components/ui';
import { saveProfile } from '@/db/storage';
import { addDays, fmtDate, fmtShort } from '@/domain/date';
import { METRIC_KO, type Metric } from '@/domain/forecast';
import { avgWeight7 } from '@/domain/nutrition';
import { achievement } from '@/domain/oneRm';
import { phaseAt } from '@/domain/roadmap';
import { pullupMaxAt, replayBase } from '@/domain/training';
import { bodyKgAt, startWeight, useCalc, useForecasts } from '@/state/derived';
import { go } from '@/state/router';
import type { Profile } from '@/types';

type GoalKey = keyof Profile['vacationGoal'];
const UNIT: Record<Metric, string> = { weight: 'kg', bench: 'kg', squat: 'kg', incline8: 'kg', pullup: '회' };

export function GoalsScreen() {
  const d = useCalc();
  const fc = useForecasts();
  const [m, setM] = useState<Metric>('bench');
  const now = useMemo(() => {
    const t = addDays(d.today, 1); const base = replayBase(d, t).baseKg;
    const w = new Map(d.daily.filter((x) => x.weightKg).map((x) => [x.date, x.weightKg!]));
    return { bench: base.bench, squat: base.squat, pullup: pullupMaxAt(d, t), weight: avgWeight7(w, d.today, addDays) ?? bodyKgAt(d, d.today) };
  }, [d]);
  const p0 = d.phases[0]; const g = d.profile.vacationGoal;
  const set = (k: GoalKey, v?: number) => { if (v) void saveProfile({ ...d.profile, vacationGoal: { ...g, [k]: v } }); };
  const next = (x: Metric) => fc[x].rows.find((r) => addDays(r.date, 6) >= d.today);
  const n = (v: number, x: Metric) => (x === 'pullup' ? Math.round(v) : x === 'weight' ? Math.round(v * 10) / 10 : Math.round(v * 2) / 2);
  const span = (r: [number, number], x: Metric) => { const [a, b] = [n(r[0], x), n(r[1], x)]; return `${a === b ? a : `${a}~${b}`}${UNIT[x]}`; };
  const items = [
    { id: 'bench' as const, label: '벤치프레스 예상 1RM', key: 'benchKg' as const, start: p0.baseKg.bench }, { id: 'squat' as const, label: '스쿼트 예상 1RM', key: 'squatKg' as const, start: p0.baseKg.squat },
    { id: 'pullup' as const, label: '풀업 연속', key: 'pullupReps' as const, start: p0.pullupMax }, { id: 'weight' as const, label: '체중', key: 'weightKg' as const, start: startWeight(d) },
  ];
  const vacation = phaseAt(d.phases, d.today)?.kind === 'vacation';
  return (
    <>
      <SubHeader title="목표" onBack={() => go('menu')} />
      <Section title="방학 목표">
        {!vacation && <p className="mb-2 text-[15px] text-sub">아직 못 닿은 목표는 다음 구간으로 이어짐</p>}
        {items.map((x) => {
          const pct = Math.round(achievement(x.start, g[x.key], now[x.id])); const r = next(x.id);
          return (
            <div key={x.id} className="border-b border-line py-5 last:border-0">
              <div className="flex items-end justify-between gap-3">
                <div><p className="text-[15px] text-sub">{x.label}</p><p className="num text-[40px] leading-tight font-bold">{n(now[x.id], x.id)}<span className="text-lg font-normal text-sub"> / {g[x.key]}{UNIT[x.id]}</span></p></div>
                <p className="num pb-1.5 text-2xl font-bold text-accent">{pct}%</p>
              </div>
              <div className="mt-2"><Progress value={pct} label={`${x.label} 달성률`} /></div>
              <p className="num mt-2 text-sm text-sub">시작 {n(x.start, x.id)}{UNIT[x.id]}{r ? `. ${fmtShort(r.date)} 측정 예상 ${span(r.range, x.id)}` : ''}</p>
            </div>
          );
        })}
      </Section>
      <Section title="목표 바꾸기">
        <div className="grid grid-cols-2 gap-3">{items.map((x) => <NumberInput key={x.id} label={x.label.replace('예상 ', '')} unit={UNIT[x.id]} value={g[x.key]} onChange={(v) => set(x.key, v)} />)}</div>
        <p className="mt-3 text-sm text-sub">훈련 중량은 목표가 아니라 지금 기준값으로 계산함</p>
      </Section>
      <Section title="측정 주 예상">
        <Segmented label="항목" value={m} onChange={setM} options={(Object.keys(METRIC_KO) as Metric[]).map((x) => ({ value: x, label: { weight: '체중', bench: '벤치', squat: '스쿼트', incline8: '인클라인', pullup: '풀업' }[x] }))} />
        <p className="mt-4 font-semibold">{METRIC_KO[m]}</p>
        <ul>{fc[m].rows.map((r) => (
          <li key={r.date} className="num flex items-baseline justify-between border-b border-line py-3 last:border-0"><span className={addDays(r.date, 6) < d.today ? 'text-sub' : ''}>{fmtDate(r.date)}</span>
            <span className="font-bold">{span(r.range, m)}</span></li>
        ))}</ul>
        {fc[m].note && <p className="mt-2 text-sm text-sub">{fc[m].note}</p>}
      </Section>
    </>
  );
}
