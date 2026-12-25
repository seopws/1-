import { Check, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Empty, Notice, Progress, Row, Section, Sheet } from '@/components/ui';
import { PROTEIN_FIXES } from '@/data/foods';
import { patchDaily, save, saveMany } from '@/db/storage';
import { foodImpact } from '@/domain/body';
import { addDays, diffDays, mondayOf } from '@/domain/date';
import { dietPlan, EATING_OUT, proteinGap, slotPlan, sumIntake } from '@/domain/nutrition';
import { phaseAt } from '@/domain/roadmap';
import { useCalc } from '@/state/derived';
import { addFood, makeLog, removeLog, type Target } from '@/state/food';
import type { FoodLog } from '@/types';
import { Amount, FoodSheet, ImpactText, impactSentence } from '../food/FoodSheet';

const CHECKS = [['veggieChecked', '채소'], ['fruitChecked', '과일'], ['waterChecked', '물']] as const;

export function DietPanel({ date }: { date: string }) {
  const d = useCalc();
  const [target, setTarget] = useState<Target | null>(null);
  const [editing, setEditing] = useState<FoodLog | null>(null);
  const logs = useMemo(() => d.foodBy.get(date) ?? [], [d, date]);
  const phase = phaseAt(d.phases, date);
  if (!phase) return <Section><Empty>{date < d.phases[0].startDate ? '계획이 시작되기 전' : '계획이 끝난 뒤'}</Empty></Section>;
  if (date > d.today) return <Section><Empty>아직 오지 않은 날</Empty></Section>;
  // 지난 기록은 이틀 전까지만 고칠 수 있다.
  const editable = diffDays(date, d.today) <= 2;
  const plan = dietPlan(phase, date);
  const sum = sumIntake(logs);
  const slots = slotPlan(plan);
  const extra = logs.filter((l) => l.kind === 'extra');
  const planLog = (s: (typeof slots)[number]) => ({ ...makeLog({ date, kind: 'planned', slot: s.id }, { name: '계획한 식사', kcal: s.kcal, proteinG: s.proteinG, carbG: s.carbG, fatG: s.fatG }, 1), approx: true });
  const empty = slots.filter((s) => !logs.some((l) => l.slot === s.id));
  const gap = proteinGap(logs, plan);
  const fix = gap ? pickFix(d.foods, d.profile.allergies) : undefined;
  const monday = mondayOf(date);
  const out = d.foodLogs.filter((l) => l.date >= monday && l.date <= addDays(monday, 6) && EATING_OUT.includes(l.foodId ?? '')).length;
  const day = d.dailyBy.get(date);
  const total = extra.length ? foodImpact(d, date, extra[extra.length - 1])?.day : undefined;
  const sentence = total && impactSentence(total.fatG, total.waterG);

  return (
    <>
      <Section>
        <p className="num text-[44px] leading-none font-bold">{sum.kcal.toLocaleString()}<span className="ml-2 text-lg font-normal text-sub">/ {plan.kcal.toLocaleString()}kcal</span></p>
        <div className="mt-4"><Progress label="칼로리" value={(sum.kcal / plan.kcal) * 100} /></div>
        <dl className="num mt-5 grid grid-cols-3 gap-3">
          {([['단백질', sum.proteinG, plan.proteinG, sum.missing.protein], ['탄수화물', sum.carbG, plan.carbG, sum.missing.carb], ['지방', sum.fatG, plan.fatG, sum.missing.fat]] as const).map(([k, v, p, miss]) => (
            <div key={k}>
              <dt className="text-sm text-sub">{k}</dt>
              <dd className="mt-0.5 text-xl font-bold">{Math.round(v)}<span className="text-sm font-normal text-sub"> / {p}g</span></dd>
              {miss && <dd className="text-sm text-sub">일부 미입력</dd>}
            </div>
          ))}
        </dl>
      </Section>
      <Section title="끼니" action={editable && empty.length > 1 ? <button type="button" className="min-h-11 text-[15px] font-semibold text-accent" onClick={() => void saveMany('foodLogs', empty.map(planLog)).then(() => toast('빈 끼니를 계획대로 기록함'))}>모두 계획대로</button> : undefined}>
        {slots.map((s) => {
          const mine = logs.filter((l) => l.slot === s.id);
          const m = sumIntake(mine);
          return (
            <div key={s.id} className="border-b border-line py-3 last:border-0">
              <div className="flex min-h-11 items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.label}</p>
                  <p className="num text-sm text-sub">{mine.length ? `${m.kcal.toLocaleString()}kcal, 단백질 ${Math.round(m.proteinG)}g${m.missing.protein ? ' (일부 미입력)' : ''}` : `목표 ${s.kcal.toLocaleString()}kcal, 단백질 ${s.proteinG}g`}</p>
                </div>
                {editable && !mine.length && <Button onClick={() => void save('foodLogs', planLog(s))}><Check size={18} />계획대로</Button>}
                {editable && <Button aria-label={`${s.label} 메뉴 고르기`} className="!px-3" onClick={() => setTarget({ date, kind: 'planned', slot: s.id })}><Plus size={20} /></Button>}
              </div>
              {mine.map((l) => <LogRow key={l.id} log={l} onClick={editable ? () => setEditing(l) : undefined} />)}
            </div>
          );
        })}
        <p className="mt-3 text-sm text-sub">
          {!logs.length ? '기록이 없으면 누적에서 빼고, 0kcal로 보지 않음' : empty.length ? (date === d.today || !logs.some((l) => l.kind === 'planned') ? '비어 있는 끼니는 계획대로 먹은 것으로 계산함' : '비어 있는 끼니는 먹지 않은 것으로 계산함') : '모든 끼니를 기록함'}
          {out ? `. 이번 주 외식·배달 ${out}회, 기본 3회` : ''}
        </p>
      </Section>
      {fix && editable && (
        <Section className="!pt-0">
          <Notice action={<Button onClick={() => void addFood({ date, kind: 'extra' }, fix, 1).then(() => toast(`${fix.name} 기록함`))}><Plus size={18} />{fix.name}</Button>}>단백질이 {gap}g 모자람. {fix.name} 하나면 {fix.proteinG}g 보충</Notice>
        </Section>
      )}
      <Section title="추가 음식">
        {extra.map((l) => <LogRow key={l.id} log={l} onClick={editable ? () => setEditing(l) : undefined} impact />)}
        {editable ? <Button variant="primary" className="mt-3 min-h-14 w-full text-lg" onClick={() => setTarget({ date, kind: 'extra' })}><Plus size={20} />음식 추가</Button> : <p className="text-[15px] text-sub">{extra.length ? '' : '추가한 음식이 없음. '}기록은 이틀 전까지 고칠 수 있음</p>}
        {extra.length > 0 && <p className="num mt-3 text-sm text-sub">{sentence && `${sentence}. `}짠 음식은 붓기 때문에 체중이 잠깐 늘어 보일 수 있음</p>}
      </Section>
      <Section title="채소·과일·물">
        <div className="grid grid-cols-3 gap-2">
          {CHECKS.map(([k, label]) => (
            <button key={k} type="button" disabled={!editable} aria-pressed={!!day?.[k]} onClick={() => void patchDaily(date, (x) => ({ [k]: !x[k] }))}
              className={`flex min-h-14 items-center justify-center gap-2 rounded-xl font-semibold ${day?.[k] ? 'bg-raised' : 'bg-panel text-sub'}`}>
              {day?.[k] && <Check size={18} className="text-accent" aria-hidden />}{label}
            </button>
          ))}
        </div>
      </Section>
      <FoodSheet target={target} onClose={() => setTarget(null)} />
      <EditLog log={editing} onClose={() => setEditing(null)} />
    </>
  );
}

const AVOID: Record<string, RegExp> = { 'preset-whey': /우유|유제품|유청|유당/, 'preset-egg-yogurt': /우유|유제품|유청|유당|계란|달걀|난류/, 'preset-chicken': /닭/ };
const pickFix = (foods: ReturnType<typeof useCalc>['foods'], allergies: string[]) =>
  PROTEIN_FIXES.filter((id) => !allergies.some((a) => AVOID[id]?.test(a))).map((id) => foods.find((f) => f.id === id)).find((f) => f);

function LogRow({ log, onClick, impact }: { log: FoodLog; onClick?: () => void; impact?: boolean }) {
  return (
    <Row className="!min-h-12 !border-0 !py-1.5" onClick={onClick}
      title={<>{log.name}{log.servings !== 1 && <span className="num text-sub"> {Math.round(log.servings * 100) / 100}인분</span>}</>}
      sub={impact ? <ImpactText log={log} /> : undefined}
      right={<>{log.approx && log.kcal > 0 ? '대략 ' : ''}{log.kcal.toLocaleString()}kcal</>} />
  );
}

function EditLog({ log, onClose }: { log: FoodLog | null; onClose: () => void }) {
  if (!log) return null;
  const base = (v?: number) => (v == null ? undefined : v / log.servings);
  const target: Target = { date: log.date, kind: log.kind, slot: log.slot };
  return (
    <Sheet open title={log.name} onClose={onClose}>
      <Amount key={log.id} food={{ id: log.foodId ?? log.id, name: log.name, kcal: log.kcal / log.servings, carbG: base(log.carbG), proteinG: base(log.proteinG), fatG: base(log.fatG), source: log.approx ? 'preset' : 'custom' }}
        target={target} initial={log.servings} logId={log.id} saveLabel="저장"
        onSave={(n) => {
          const k = n / log.servings;
          const x = (v?: number) => (v == null ? undefined : Math.round(v * k * 10) / 10);
          void save('foodLogs', { ...log, servings: n, kcal: Math.round(log.kcal * k), carbG: x(log.carbG), proteinG: x(log.proteinG), fatG: x(log.fatG), alcoholG: x(log.alcoholG), volumeMl: x(log.volumeMl) }).then(onClose);
        }} />
      <Button variant="ghost" className="mb-3 w-full" onClick={() => void removeLog(log.id).then((undo) => { onClose(); toast(`${log.name} 삭제함`, undo); })}>삭제</Button>
    </Sheet>
  );
}
