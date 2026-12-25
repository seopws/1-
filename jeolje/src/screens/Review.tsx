import { useState } from 'react';
import { approveReview, savePlan } from '../data/store';
import { addDays, formatKo } from '../domain/date';
import { createPlan } from '../domain/defaults';
import { avgWeight, canSkipCut, dayTarget } from '../domain/nutrition';
import { PHASE_REASON, phaseEnd } from '../domain/phases';
import { LIFT_KO, weekCompletion, type Lift } from '../domain/program';
import { weekReview } from '../domain/review';
import type { LiftResult } from '../domain/strength';
import { targetPlan, TARGET_KO, phaseWeight, type TargetKey } from '../domain/targets';
import type { Phase, Plan } from '../domain/types';
import { go, useApp } from '../ui/app-context';
import { BackHeader, Button, CheckRow, fmt, Section, Segmented, Stepper, toast } from '../ui/kit';

const RESULT_KO: Record<LiftResult, string> = { easy: '전부 성공, 여유 있음', success: '전부 성공', fail: '목표 반복에 못 미친 세트 있음', none: '기록 없음' };
const signed = (n: number, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;

export function WeeklyReview({ weekStart }: { weekStart: string }) {
  const { s, data, today } = useApp();
  const [hold, setHold] = useState<Lift[]>([]);
  const [kcalOk, setKcalOk] = useState(true);
  const r = weekReview(s, data.meals, data.skinLogs, weekStart, hold);
  const base = weekReview(s, data.meals, data.skinLogs, weekStart);
  if (!r || !base) return <><BackHeader title="주간 점검" to="#/records" /><Section><p className="text-sub">계획이 시작된 뒤에 볼 수 있습니다.</p></Section></>;
  const saved = data.reviews.find((x) => x.weekStart === weekStart);
  const early = today < addDays(weekStart, 6);
  const { advice, current } = r.kcal;
  const plan = s.plans.find((p) => p.id === r.ctx.pos.phase.id)!;
  const nextStart = addDays(weekStart, 7);
  const proposed = advice.toMaintenance ? dayTarget({ ...plan, maintenanceFrom: nextStart }, r.ctx.pos.phase, nextStart).kcal : current + advice.change;
  const c = weekCompletion(r.workouts.done, r.workouts.required);

  const approve = async () => {
    const yes = kcalOk && proposed !== current;
    await approveReview({ weekStart, today, phaseId: plan.id, kcalBefore: current, kcalAfter: yes ? proposed : current, toMaintenance: yes && advice.toMaintenance, nextStart, holdLifts: hold });
    toast('다음 주 계획에 반영했습니다');
    go('today');
  };

  return (
    <>
      <BackHeader title="주간 점검" to="#/today" />
      <p className="px-5 text-sub">{formatKo(weekStart)} ~ {formatKo(addDays(weekStart, 6))}</p>
      <Section title="이번 주">
        <p className="text-4xl font-extrabold">운동 {r.workouts.done}회</p>
        <p className="mt-1">{r.status === 'complete' ? `계획한 ${r.workouts.required}회를 채웠습니다.${c.extra ? ` 추가로 ${c.extra}회 더 했습니다.` : ''}` : r.status === 'maintained' ? '바쁜 주 최소 기준을 지켰습니다. 유지 성공입니다.' : `계획은 ${r.workouts.required}회입니다. 다음 주 첫 운동만 정해 두세요.`}</p>
      </Section>
      <Section title="체중과 피부">
        <dl className="divide-y divide-line">
          <Row label="체중 7일 평균" now={r.weight.now} before={r.weight.before} unit="kg" need="7일 중 4일 이상 기록 필요" />
          <Row label="붉은 트러블 평균" now={r.skin.now} before={r.skin.before} unit="개" need="기록 없음" />
        </dl>
      </Section>
      <Section title="다음 주 중량">
        {r.lifts.map((l, i) => (
          <div key={l.lift} className="border-b border-line py-3 last:border-0">
            <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{LIFT_KO[l.lift]}</span><span className="text-2xl font-extrabold">{r.lastWeek ? '새 구간' : l.next ? `${l.next.kg}kg ${l.next.sets}×${l.next.reps}` : '측정'}</span></div>
            <p className="text-sub">{RESULT_KO[l.result]}{l.change !== 0 && `, 보정 ${signed(l.change)}kg`}</p>
            {base.lifts[i]!.change > 0 && !saved && !r.lastWeek && <CheckRow on={hold.includes(l.lift)} onChange={(v) => setHold(v ? [...hold, l.lift] : hold.filter((x) => x !== l.lift))} label="이번에는 올리지 않기" />}
          </div>
        ))}
      </Section>
      <Section title="다음 주 열량">
        <p className="text-2xl font-extrabold">{proposed === current ? `${fmt(current)}kcal 그대로` : `${fmt(current)} → ${fmt(proposed)}kcal`}</p>
        <p className="mt-1 text-sub">{advice.reason}</p>
        {proposed !== current && !saved && <CheckRow on={!kcalOk} onChange={(v) => setKcalOk(!v)} label="열량은 바꾸지 않기" />}
      </Section>
      {saved ? <p className="px-5 text-sub">{formatKo(saved.approvedAt)}에 승인했습니다.</p>
        : early ? <p className="px-5 text-sub">일요일에 승인할 수 있습니다. 지금은 중간 상태입니다.</p>
          : <div className="px-5 pb-4"><Button variant="primary" big className="w-full" onClick={() => void approve()}>이대로 승인</Button></div>}
    </>
  );
}

function Row({ label, now, before, unit, need }: { label: string; now: number | null; before: number | null; unit: string; need: string }) {
  return <div className="flex min-h-14 items-center justify-between"><dt>{label}</dt><dd className="text-right">{now === null ? <span className="text-sub">{need}</span> : <><b className="text-xl font-extrabold">{now.toFixed(1)}{unit}</b>{before !== null && <span className="block text-sm text-sub">지난주보다 {signed(now - before)}{unit}</span>}</>}</dd></div>;
}

/** 구간이 끝나면 목표와 실제를 비교하고, 다음 구간 설정을 승인받는다. */
export function PhaseReview({ phase }: { phase: Phase }) {
  const { s, data, today, tl } = useApp();
  const index = s.phases.findIndex((p) => p.id === phase.id);
  const prev = s.phases[index - 1];
  const existing = s.plans.find((p) => p.id === phase.id);
  const weight = avgWeight(s.dailyLogs, today) ?? phaseWeight(s.dailyLogs, addDays(today, -21), today) ?? data.profile.startWeightKg;
  // 측정값은 구간 시작일 전에 들어오므로 시작 기준값을 그대로 쓴다.
  const derived = tl.phaseBase[phase.id]!;
  const last = [...s.maxTests].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const [base, setBase] = useState({ squat: derived.squat, bench: derived.bench, pullupReps: derived.pullupReps });
  const cutPhase = phase.kind === 'vacation' && index > 0;
  const prevSemester = [...s.phases.slice(0, index)].reverse().find((p) => p.kind === 'semester');
  const offerSkip = cutPhase && !!prevSemester && canSkipCut(s.dailyLogs, prevSemester);
  const [skip, setSkip] = useState(offerSkip);
  const options = phase.kind === 'vacation' ? [6, 5] as const : phase.kind === 'semester' ? [4, 3] as const : null;
  const [lifts, setLifts] = useState<Plan['weeklyLifts']>(existing?.weeklyLifts ?? (phase.kind === 'vacation' ? 6 : phase.kind === 'semester' ? 4 : phase.kind === 'transition' ? 3 : 2));
  const plan = createPlan(phase, data.profile, weight, { weeklyLifts: lifts, skipCut: skip || undefined });
  const c = prev && targetPlan(s.phases, s.maxTests, s.workouts).checkpoints.find((x) => x.phaseId === prev.id);
  const edited = base.squat !== derived.squat || base.bench !== derived.bench || base.pullupReps !== derived.pullupReps;

  const approve = async () => {
    await savePlan({ ...plan, baseMax: base, baseEdited: edited || undefined, approvedAt: today });
    toast(`${phase.name} 설정을 저장했습니다`);
    go('today');
  };
  return (
    <>
      <BackHeader title={`${phase.name} 시작 설정`} to="#/today" />
      <p className="px-5 text-sub">{formatKo(phase.startDate)} ~ {formatKo(phaseEnd(phase))}, {phase.weeks}주</p>
      {prev && c && (
        <Section title={`${prev.name} 결과`}>
          <table className="w-full"><thead><tr className="text-left text-sm text-sub"><th className="font-normal">항목</th><th className="text-right font-normal">중간 지점</th><th className="text-right font-normal">실제</th></tr></thead><tbody>
            <tr className="border-t border-line"><td className="py-2">체중</td><td className="py-2 text-right">{c.weightKg}kg</td><td className="py-2 text-right font-semibold">{weight.toFixed(1)}kg</td></tr>
            {(Object.keys(TARGET_KO) as TargetKey[]).map((k) => <tr key={k} className="border-t border-line"><td className="py-2">{TARGET_KO[k].name}</td><td className="py-2 text-right">{c.plan[k]}{TARGET_KO[k].unit}</td><td className="py-2 text-right font-semibold">{c.actual[k] === undefined ? '측정 안 함' : `${c.actual[k]}${TARGET_KO[k].unit}`}</td></tr>)}
          </tbody></table>
        </Section>
      )}
      <Section title="방식"><p>{PHASE_REASON[phase.id]}</p>
        {options && <div className="mt-3"><Segmented<Plan['weeklyLifts']> label="주당 웨이트" value={lifts} onChange={setLifts} options={options.map((n) => ({ value: n, label: `주 ${n}회` }))} />{phase.kind === 'semester' && <p className="mt-2 text-sub">최소는 3회입니다. 4회를 골라도 A, B, C만 마치면 100%입니다.</p>}</div>}
      </Section>
      <Section title="기준값">
        <p className="mb-3 text-sub">{derived.source === 'test' && last ? `${formatKo(last.date)} 측정값입니다.` : derived.source === 'estimate' ? '측정이 없어 최근 세트로 추정했습니다.' : '지금까지 이어 온 기준값입니다.'}</p>
        <div className="space-y-4">
          {([['squat', '스쿼트', 2.5, 'kg'], ['bench', '벤치프레스', 2.5, 'kg'], ['pullupReps', '풀업', 1, '회']] as const).map(([k, name, step, unit]) => <div key={k} className="grid grid-cols-[6rem_1fr] items-center"><span className="font-semibold">{name}</span><Stepper label={`${name} 기준값`} unit={unit} step={step} min={1} value={base[k]} onChange={(v) => setBase({ ...base, [k]: v })} /></div>)}
        </div>
      </Section>
      <Section title="식단">
        <p className="text-2xl font-extrabold">{fmt(plan.kcal)}kcal</p>
        <p className="mt-1 text-sub">체중 {weight.toFixed(1)}kg으로 계산했습니다. 단백질 {plan.proteinG}g, 탄수화물 {plan.carbG}g, 지방 {plan.fatG}g</p>
        {cutPhase && <CheckRow on={skip} onChange={setSkip} label="첫 4주 감량 건너뛰기" note={offerSkip ? '학기 동안 허리둘레가 2cm 미만으로 늘어 유지 칼로리를 권합니다' : '허리둘레가 2cm 넘게 늘었거나 기록이 모자라 감량이 기본입니다'} />}
      </Section>
      <div className="px-5 pb-4"><Button variant="primary" big className="w-full" onClick={() => void approve()}>승인하고 시작</Button></div>
    </>
  );
}
