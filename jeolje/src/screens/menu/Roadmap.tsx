import { useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Chip, NumberInput, Section, Segmented, Sheet, SubHeader, TextInput } from '@/components/ui';
import { savePhases } from '@/db/storage';
import { addDays, fmtShort, isoLocal, mondayOf } from '@/domain/date';
import { dietPlan, KCAL_FLOOR } from '@/domain/nutrition';
import { phaseAt, phaseEnd, shiftPhases, weekIndexOf, weekPlans } from '@/domain/roadmap';
import { useApp } from '@/state/app';
import { go } from '@/state/router';
import type { Phase } from '@/types';

export function Roadmap() {
  const { phases, today } = useApp();
  const [edit, setEdit] = useState<Phase | null>(null);
  const cur = phaseAt(phases, today);
  return (
    <>
      <SubHeader title="로드맵" onBack={() => go('menu')} />
      <Section>
        <ol>
          {phases.map((p) => {
            const active = p.id === cur?.id;
            const done = phaseEnd(p) < today;
            const d = dietPlan(p, p.startDate);
            return (
              <li key={p.id}>
                <button type="button" onClick={() => setEdit(p)} className={`flex w-full gap-4 border-b border-line py-4 text-left active:opacity-60 ${done ? 'opacity-50' : ''}`}>
                  <span className={`mt-1.5 h-auto w-1 shrink-0 self-stretch rounded-full ${active ? 'bg-accent' : 'bg-line'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-bold">{p.name}</span>
                      <span className="num text-[15px] text-sub">{p.weeks}주</span>
                    </span>
                    <span className="num mt-0.5 block text-[15px] text-sub">{p.startDate} ~ {phaseEnd(p)}</span>
                    <span className="num mt-1 block text-[15px]">
                      주 {p.weeklyLifts}회{p.kind === 'transition' || p.kind === 'rest' ? ', 가볍게' : ''} · {d.kcal.toLocaleString()}kcal ({d.delta === 0 ? '유지' : `${d.delta > 0 ? '+' : ''}${d.delta}`})
                    </span>
                    {active && <span className="num mt-1 block text-[15px] font-semibold text-accent">지금 {weekIndexOf(p, today) + 1}주차</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-[15px] text-sub">시작일이나 길이를 바꾸면 뒤 구간과 시험 주도 같은 일수만큼 밀림</p>
      </Section>
      {edit && <EditPhase key={edit.id} phase={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function EditPhase({ phase, onClose }: { phase: Phase; onClose: () => void }) {
  const { phases, cycles } = useApp();
  const [start, setStart] = useState(phase.startDate);
  const [weeks, setWeeks] = useState<number | undefined>(phase.weeks);
  const [lifts, setLifts] = useState(phase.weeklyLifts);
  const [nutrition, setNutrition] = useState(phase.nutrition);
  const [exams, setExams] = useState(phase.examWeeks);
  const preview = useMemo(
    () => shiftPhases(phases, phase.id, { startDate: start || phase.startDate, weeks: weeks || phase.weeks }),
    [phases, phase, start, weeks],
  );
  const me = preview.find((p) => p.id === phase.id)!;
  const examDelta = preview.findIndex((p) => p.id === phase.id);
  const examsMoved = me.startDate !== phase.startDate;
  const nextExams = examsMoved ? exams.map((d) => addDays(d, Math.round((Date.parse(me.startDate) - Date.parse(phase.startDate)) / 864e5))) : exams;
  const plans = weekPlans({ ...me, examWeeks: nextExams }, cycles);
  const next = preview[examDelta + 1];

  const save = async () => {
    const before = phases;
    await savePhases(preview.map((p) => (p.id === phase.id
      ? { ...p, weeklyLifts: lifts, nutrition: [...nutrition].sort((a, b) => a.fromWeek - b.fromWeek), examWeeks: [...new Set(nextExams.map(mondayOf))].sort(), updatedAt: isoLocal() } : p)));
    toast('로드맵을 저장함', () => savePhases(before));
    onClose();
  };
  return (
    <Sheet open title={phase.name} onClose={onClose} footer={<Button variant="primary" className="w-full" onClick={() => void save()}>저장</Button>}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <TextInput type="date" label="시작일(월요일로 맞춤)" value={start} onChange={setStart} />
          <NumberInput label="길이" unit="주" value={weeks} onChange={setWeeks} />
        </div>
        <p className="num text-[15px] text-sub">{me.startDate} ~ {phaseEnd(me)}{next ? `, 다음 ${next.name} ${next.startDate} 시작` : ''}</p>
        {phase.kind === 'vacation' && (
          <Segmented label="주간 횟수" value={String(lifts) as '5' | '6'} onChange={(v) => setLifts(Number(v))} options={[{ value: '6', label: '주 6회' }, { value: '5', label: '주 5회(금요일 통합)' }]} />
        )}
        <div>
          <p className="mb-2 text-sm text-sub">유지 칼로리 대비 조정 (하한 {KCAL_FLOOR.toLocaleString()}kcal)</p>
          {nutrition.map((n, i) => (
            <div key={i} className="mb-2 grid grid-cols-[1fr_1.4fr] gap-3">
              <NumberInput hideLabel label="시작 주차" unit="주차부터" value={n.fromWeek} onChange={(v) => v && setNutrition(nutrition.map((x, k) => (k === i ? { ...x, fromWeek: Math.max(1, Math.round(v)) } : x)))} />
              <div className="flex gap-2">
                <Button className="px-3" onClick={() => setNutrition(nutrition.map((x, k) => (k === i ? { ...x, kcalDelta: x.kcalDelta - 50 } : x)))} aria-label="50kcal 줄이기">−</Button>
                <span className="num grid min-h-12 flex-1 place-items-center rounded-xl bg-raised">{n.kcalDelta > 0 ? '+' : ''}{n.kcalDelta}</span>
                <Button className="px-3" onClick={() => setNutrition(nutrition.map((x, k) => (k === i ? { ...x, kcalDelta: x.kcalDelta + 50 } : x)))} aria-label="50kcal 늘리기">+</Button>
              </div>
            </div>
          ))}
        </div>
        {phase.kind === 'semester' && (
          <div>
            <p className="mb-2 text-sm text-sub">시험 주. 누르면 켜고 꺼짐</p>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: me.weeks }, (_, i) => addDays(me.startDate, i * 7)).map((d, i) => {
                const raw = addDays(phase.startDate, i * 7);
                return <Chip key={d} active={exams.includes(raw)} onClick={() => setExams(exams.includes(raw) ? exams.filter((x) => x !== raw) : [...exams, raw])}>{i + 1}주 {d.slice(5)}</Chip>;
              })}
            </div>
          </div>
        )}
        <div>
          <p className="mb-1 text-sm text-sub">메인 종목 주차표</p>
          <ol>
            {plans.map((p, i) => (
              <li key={i} className="num flex justify-between border-b border-line py-2.5 text-[15px] last:border-0">
                <span>{i + 1}주 <span className="text-sub">{fmtShort(addDays(me.startDate, i * 7))}</span></span>
                <span>{p.type === 'test' ? '1RM 측정' : `${p.pct}% ${p.sets}×${p.reps}${p.rir != null ? ` (${p.rir})` : ''}`}{p.type !== 'normal' && p.type !== 'test' ? <span className="text-sub"> {p.label}</span> : null}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Sheet>
  );
}
