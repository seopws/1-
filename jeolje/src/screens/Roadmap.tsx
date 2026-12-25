import { useState } from 'react';
import { mergeMaxTest, savePhases } from '../data/store';
import { addDays, diffDays, formatKo, formatShort, mondayOf } from '../domain/date';
import { advancePhase, PHASE_REASON, phaseAt, phaseEnd, setPhaseStart, setPhaseWeeks, toggleExamWeek, totalWeeks } from '../domain/phases';
import { targetPlan, TARGET_KO, type Checkpoint, type TargetKey } from '../domain/targets';
import type { Phase } from '../domain/types';
import { useApp } from '../ui/app-context';
import { BackHeader, Button, cx, Field, inputClass, Section, Sheet, Stepper, toast } from '../ui/kit';
import { weekLabel } from '../ui/labels';

const span = (p: Phase) => `${formatShort(p.startDate)} ~ ${formatShort(phaseEnd(p))} (${p.weeks}주)`;

/** 60주를 가로 막대 하나로. 지금 구간만 강조색 */
export function RoadmapBar() {
  const { s, today, ctx } = useApp();
  const total = totalWeeks(s.phases);
  const start = s.phases[0]!.startDate;
  const pos = Math.max(0, Math.min(100, (diffDays(start, today) / (total * 7)) * 100));
  const next = targetPlan(s.phases, s.maxTests, s.workouts).checkpoints.find((c) => addDays(c.date, 6) >= today);
  const left = total - (phaseAt(s.phases, today)?.totalWeek ?? (today < start ? 0 : total));
  return (
    <div>
      <div className="relative pt-3">
        <div className="flex h-8 gap-0.5" role="img" aria-label={`${total}주 중 ${total - left}주차`}>
          {s.phases.map((p) => (
            <div key={p.id} title={`${p.name} ${span(p)}`} style={{ flexGrow: p.weeks }} className={cx('basis-0 rounded-sm', p.id === ctx?.pos.phase.id ? 'bg-accent' : phaseEnd(p) < today ? 'bg-accent/40' : 'bg-track')} />
          ))}
        </div>
        {today >= start && <div aria-hidden className="absolute top-0 h-11 w-1 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${pos}%` }} />}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        <div><dt className="text-sm text-sub">지금</dt><dd className="font-semibold">{ctx ? weekLabel(ctx) : today < start ? '시작 전' : '완료'}</dd></div>
        <div><dt className="text-sm text-sub">다음 측정</dt><dd className="font-semibold">{next ? formatKo(next.date, false) : '없음'}</dd></div>
        <div><dt className="text-sm text-sub">남은 기간</dt><dd className="font-semibold">{left}주</dd></div>
      </dl>
    </div>
  );
}

export function Roadmap() {
  const { s, today, ctx } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const plan = targetPlan(s.phases, s.maxTests, s.workouts);
  const phase = s.phases.find((p) => p.id === editing);
  const last = s.phases[s.phases.length - 1]!;
  return (
    <>
      <BackHeader title="60주 로드맵" to="#/records" />
      <Section><RoadmapBar /></Section>
      {plan.notes.length > 0 && <Section title="바뀐 중간 지점">{plan.notes.map((n) => <p key={n} className="py-1">{n}</p>)}</Section>}
      {s.phases.map((p) => {
        const c = plan.checkpoints.find((x) => x.phaseId === p.id);
        const now = p.id === ctx?.pos.phase.id;
        return (
          <Section key={p.id} className={cx(now && 'ring-2 ring-inset ring-accent')} title={p.name} action={<Button variant="quiet" className="-mr-4" onClick={() => setEditing(p.id)}>날짜 바꾸기</Button>}>
            <p className="text-sub">{span(p)}</p>
            <p className="mt-1">{PHASE_REASON[p.id]}</p>
            {p.examWeeks.length > 0 && <p className="mt-1 text-sub">시험 주: {p.examWeeks.map((w) => formatKo(w, false)).join(', ')} 시작</p>}
            {c && <CheckpointTable c={c} first={p.id === s.phases[0]!.id} />}
          </Section>
        );
      })}
      <Section title="측정값 직접 넣기"><p className="mb-3 text-sub">앱 밖에서 잰 1회 최대나 5km 기록을 넣으면 다음 기준값에 반영합니다.</p><Button onClick={() => setTesting(true)}>측정값 넣기</Button></Section>
      {ctx && ctx.pos.phase.id !== last.id && (
        <Section title="다음 구간으로 넘어가기">
          <p className="mb-3 text-sub">{ctx.pos.week === 1 ? '이번 주까지 하고 다음 주부터' : '지난주까지로 끝내고 이번 주부터'} 다음 구간을 시작합니다. 지금까지의 기록과 사진은 그대로 남습니다.</p>
          <Button onClick={() => { const before = s.phases; void savePhases(advancePhase(s.phases, today)); toast('다음 구간으로 넘어갔습니다', () => void savePhases(before)); }}>지금 구간 끝내기</Button>
        </Section>
      )}
      <Sheet open={!!phase} onClose={() => setEditing(null)} title={phase ? `${phase.name} 날짜` : ''}>{phase && <PhaseEditor phase={phase} />}</Sheet>
      <Sheet open={testing} onClose={() => setTesting(false)} title="측정값 넣기"><TestForm close={() => setTesting(false)} /></Sheet>
    </>
  );
}

const CHALLENGE: Partial<Record<TargetKey, number>> = { benchKg: 5, squatKg: 10, pullupReps: 3 };
function CheckpointTable({ c, first }: { c: Checkpoint; first: boolean }) {
  const { data } = useApp();
  const goals = data.settings.goals;
  const second = (k: TargetKey) => (first ? (k === 'incline8Kg' ? null : goals[k]) : CHALLENGE[k] ? c.target[k] + CHALLENGE[k]! : null);
  return (
    <table className="mt-3 w-full">
      <thead><tr className="text-left text-sm text-sub"><th className="font-normal">{formatKo(c.date, false)} 주</th><th className="text-right font-normal">중간 지점</th><th className="text-right font-normal">{first ? '방학 목표' : '도전'}</th><th className="text-right font-normal">실제</th></tr></thead>
      <tbody>
        <tr className="border-t border-line"><td className="py-2">체중</td><td className="py-2 text-right">{first ? goals.weightKg.join('~') : c.weightKg}kg</td><td /><td /></tr>
        {(Object.keys(TARGET_KO) as TargetKey[]).map((k) => {
          const b = second(k);
          return <tr key={k} className="border-t border-line"><td className="py-2">{TARGET_KO[k].name}</td><td className="py-2 text-right">{c.target[k]}{TARGET_KO[k].unit}</td><td className="py-2 text-right font-semibold">{b === null ? '' : `${b}${TARGET_KO[k].unit}`}</td><td className="py-2 text-right">{c.actual[k] === undefined ? <span className="text-sub">—</span> : `${c.actual[k]}${TARGET_KO[k].unit}`}</td></tr>;
        })}
      </tbody>
    </table>
  );
}

function PhaseEditor({ phase }: { phase: Phase }) {
  const { s } = useApp();
  const [exam, setExam] = useState('');
  return (
    <div className="space-y-5">
      <Field label="시작일" hint="고른 날이 있는 주의 월요일로 맞춥니다. 앞 구간 길이가 바뀌고 뒤 구간이 함께 밀립니다.">
        <input type="date" className={inputClass} value={phase.startDate} onChange={(e) => e.target.value && void savePhases(setPhaseStart(s.phases, phase.id, e.target.value))} />
      </Field>
      <div><p className="mb-1 font-semibold">길이</p><Stepper label="구간 길이" unit="주" step={1} min={1} max={30} value={phase.weeks} onChange={(w) => void savePhases(setPhaseWeeks(s.phases, phase.id, w))} /></div>
      {phase.kind === 'semester' && (
        <div>
          <p className="font-semibold">시험 주</p>
          <ul className="divide-y divide-line">{phase.examWeeks.map((w) => <li key={w} className="flex min-h-14 items-center justify-between">{formatKo(w)} 시작<Button onClick={() => void savePhases(toggleExamWeek(s.phases, phase.id, w))}>빼기</Button></li>)}</ul>
          <div className="mt-2 flex gap-2"><input type="date" aria-label="시험 주 추가" className={inputClass} value={exam} min={phase.startDate} max={phaseEnd(phase)} onChange={(e) => setExam(e.target.value)} /><Button disabled={!exam || phase.examWeeks.includes(mondayOf(exam))} onClick={() => { void savePhases(toggleExamWeek(s.phases, phase.id, exam)); setExam(''); }}>추가</Button></div>
        </div>
      )}
    </div>
  );
}

function TestForm({ close }: { close: () => void }) {
  const { today } = useApp();
  const [date, setDate] = useState(today);
  const [v, setV] = useState({ squatKg: '', benchKg: '', incline8Kg: '', pullupReps: '', run: '' });
  const n = (x: string) => { const f = parseFloat(x); return Number.isFinite(f) && f > 0 ? f : undefined; };
  const [m, sec] = v.run.split(':').map((x) => parseInt(x, 10));
  const run5kSec = m && Number.isFinite(sec ?? 0) ? m * 60 + (sec ?? 0) : undefined;
  const patch = Object.fromEntries(Object.entries({ squatKg: n(v.squatKg), benchKg: n(v.benchKg), incline8Kg: n(v.incline8Kg), pullupReps: n(v.pullupReps), run5kSec }).filter(([, x]) => x !== undefined));
  const rows = [['squatKg', '스쿼트 1회 최대 (kg)'], ['benchKg', '벤치 1회 최대 (kg)'], ['incline8Kg', '인클라인 8회 (kg)'], ['pullupReps', '풀업 연속 (회)'], ['run', '5km (분:초)']] as const;
  return (
    <div>
      <Field label="측정한 날"><input type="date" className={inputClass} value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
      {rows.map(([k, label]) => <Field key={k} label={label}><input className={inputClass} inputMode={k === 'run' ? 'text' : 'decimal'} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      <Button variant="primary" big className="mt-3 w-full" disabled={!Object.keys(patch).length} onClick={() => { void mergeMaxTest(date, patch); close(); toast('측정값을 저장했습니다'); }}>저장</Button>
    </div>
  );
}
