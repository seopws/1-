import { useState } from 'react';
import { initialize } from '../data/store';
import { importJson, parseBackup } from '../data/backup';
import { formatKo, mondayOf, type ISODate } from '../domain/date';
import { createPlan, DEFAULT_PROFILE } from '../domain/defaults';
import { createPhases, DEFAULT_START } from '../domain/phases';
import { START_MAX } from '../domain/program';
import { Button, Field, fmt, inputClass, Section, Segmented, Stepper } from '../ui/kit';
import { EquipmentPicker } from './EquipmentPicker';

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function Onboarding({ today }: { today: ISODate }) {
  const year = Number(today.slice(0, 4));
  const [p, setP] = useState(DEFAULT_PROFILE);
  const [max, setMax] = useState(START_MAX);
  const [waist, setWaist] = useState('');
  const [fat, setFat] = useState('');
  const [allergies, setAllergies] = useState('');
  const [meds, setMeds] = useState('');
  const [start, setStart] = useState(today > DEFAULT_START ? mondayOf(today) : DEFAULT_START);
  const [error, setError] = useState('');
  const plan = createPlan(createPhases(start)[0]!, p, p.startWeightKg);
  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : undefined; };

  const submit = () => initialize({
    profile: { ...p, bodyFatPct: num(fat), allergies: list(allergies), medications: list(meds) }, startDate: start, waistCm: num(waist), startMax: max, today,
  });
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      await importJson(parseBackup(await file.text()), 'replace');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="safe-top mx-auto max-w-lg space-y-3 pb-32">
      <header className="px-5 pt-8">
        <h1 className="text-3xl font-extrabold">절제</h1>
        <p className="mt-2 text-sub">계획을 계산할 정보를 확인하세요. 나중에 설정에서 모두 바꿀 수 있습니다.</p>
        <label className="mt-2 inline-flex min-h-12 cursor-pointer items-center font-semibold text-accent">
          백업 파일에서 불러오기
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void restore(e.target.files?.[0])} />
        </label>
        {error && <p role="alert">{error}</p>}
      </header>

      <Section title="몸">
        <div className="space-y-4">
          <Labeled label="나이"><Stepper label="나이" unit="세" step={1} min={14} max={90} value={year - p.birthYear} onChange={(v) => setP({ ...p, birthYear: year - v })} /></Labeled>
          <Labeled label="성별"><Segmented label="성별" value={p.sex} onChange={(sex) => setP({ ...p, sex })} options={[{ value: 'male', label: '남성' }, { value: 'female', label: '여성' }]} /></Labeled>
          <Labeled label="운동 경력"><Stepper label="운동 경력" unit="년" step={1} max={50} value={p.trainingYears} onChange={(trainingYears) => setP({ ...p, trainingYears })} /></Labeled>
          <Labeled label="키"><Stepper label="키" unit="cm" step={1} min={130} max={220} value={p.heightCm} onChange={(heightCm) => setP({ ...p, heightCm })} /></Labeled>
          <Labeled label="체중"><Stepper label="체중" unit="kg" step={0.5} min={35} max={200} value={p.startWeightKg} onChange={(startWeightKg) => setP({ ...p, startWeightKg })} /></Labeled>
        </div>
        <p className="mt-4 text-sub">하루 <b className="text-ink">{fmt(plan.kcal)}kcal</b>, 단백질 <b className="text-ink">{plan.proteinG}g</b>, 탄수화물 {plan.carbG}g, 지방 {plan.fatG}g으로 시작합니다.</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Field label="허리둘레 (cm)"><input className={inputClass} inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value)} placeholder="배꼽 높이" /></Field>
          <Field label="체지방률 (%)"><input className={inputClass} inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="선택" /></Field>
        </div>
        <Field label="알레르기" hint="쉼표로 나눠 적으면 끼니 추천에서 뺍니다."><input className={inputClass} value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="없으면 비워 두세요" /></Field>
        <Field label="복용 중인 약" hint="피부 치료 성분을 고를 때 약사에게 보여주세요."><input className={inputClass} value={meds} onChange={(e) => setMeds(e.target.value)} placeholder="없으면 비워 두세요" /></Field>
      </Section>

      <Section title="지금 실력">
        <div className="space-y-4">
          <Labeled label="벤치 1회 최대"><Stepper label="벤치프레스 1회 최대" unit="kg" step={2.5} min={20} value={max.bench} onChange={(bench) => setMax({ ...max, bench })} /></Labeled>
          <Labeled label="스쿼트 1회 최대"><Stepper label="스쿼트 1회 최대" unit="kg" step={2.5} min={20} value={max.squat} onChange={(squat) => setMax({ ...max, squat })} /></Labeled>
          <Labeled label="풀업 연속"><Stepper label="풀업 연속" unit="회" step={1} max={60} value={max.pullupReps} onChange={(pullupReps) => setMax({ ...max, pullupReps })} /></Labeled>
        </div>
      </Section>

      <Section title="헬스장에 있는 기구">
        <EquipmentPicker value={p.equipment} onChange={(equipment) => setP({ ...p, equipment })} />
      </Section>

      <Section title="시작일">
        <input type="date" aria-label="시작일" className={inputClass} value={start} onChange={(e) => e.target.value && setStart(mondayOf(e.target.value))} />
        <p className="mt-2 text-sub">{formatKo(start)}에 시작합니다. 다른 요일을 고르면 그 주 월요일로 맞춥니다.</p>
      </Section>

      <div className="fixed inset-x-0 bottom-0 bg-page px-5 pt-3" style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <Button variant="primary" big className="mx-auto block w-full max-w-lg" onClick={() => void submit()}>계획 만들기</Button>
      </div>
    </main>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[7.5rem_1fr] items-center gap-2"><span className="font-semibold">{label}</span>{children}</div>;
}
