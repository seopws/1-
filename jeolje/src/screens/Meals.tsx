import { useState } from 'react';
import { addMeals, deleteMeal, deletePreset, newId, savePreset } from '../data/store';
import { addDays } from '../domain/date';
import { dayTarget, orderPresets, suggestMeal, sumMeals } from '../domain/nutrition';
import type { MealKind, MealLog, MealPreset, MealSlot } from '../domain/types';
import { useApp } from '../ui/app-context';
import { Bar, Button, Field, fmt, Icon, inputClass, Notice, PageTitle, Section, Segmented, Sheet, toast } from '../ui/kit';
import { josa } from '../ui/labels';

const SLOTS: { value: MealSlot; label: string; protein: number }[] = [
  { value: 'breakfast', label: '아침', protein: 30 },
  { value: 'lunch', label: '점심', protein: 35 },
  { value: 'dinner', label: '저녁', protein: 40 },
  { value: 'snack', label: '간식', protein: 25 },
];
const slotAt = (hour: number): MealSlot => (hour < 10 ? 'breakfast' : hour < 15 ? 'lunch' : hour >= 17 && hour < 21 ? 'dinner' : 'snack');
/** 외식할 때 고르는 순서 */
const OUT_ORDER = '구이, 회, 덮밥, 국밥';

export function Meals() {
  const { data, s, today, hour, ctx, week } = useApp();
  const [slot, setSlot] = useState<MealSlot>(slotAt(hour));
  const [sheet, setSheet] = useState<'custom' | 'presets' | null>(null);
  const [editing, setEditing] = useState<MealPreset | null>(null);
  const plan = s.plans.find((p) => p.id === ctx?.pos.phase.id) ?? s.plans[0]!;
  const target = dayTarget(plan, ctx?.pos.phase ?? s.phases[0]!, ctx ? today : s.phases[0]!.startDate);
  const meals = data.meals.filter((m) => m.date === today);
  const total = sumMeals(meals);
  const leftP = Math.max(0, Math.round(target.proteinG - total.proteinG));
  const yesterday = data.meals.filter((m) => m.date === addDays(today, -1));
  const weekStart = week?.weekStart ?? addDays(today, -6);
  const outCount = data.meals.filter((m) => m.kind === 'out' && m.date >= weekStart && m.date <= today).length;
  const presets = orderPresets(data.presets, data.meals.filter((m) => m.date < today), slot, today);
  const suggestion = hour >= 18 ? suggestMeal(data.presets, leftP, data.profile.allergies) : null;

  const add = (m: Pick<MealLog, 'name' | 'kcal' | 'proteinG' | 'presetId' | 'kind'>) => {
    const row: MealLog = { ...m, id: newId(), date: today, slot };
    void addMeals([row]);
    toast(`${m.name} 추가, 단백질 +${m.proteinG}g`, () => void deleteMeal(row.id));
  };
  const addPreset = (p: MealPreset) => add({ name: p.name, kcal: p.kcal, proteinG: p.proteinG, presetId: p.id, kind: p.kind });
  const copy = (only?: MealSlot) => {
    const rows = yesterday.filter((m) => !only || m.slot === only).map((m) => ({ ...m, id: newId(), date: today }));
    void addMeals(rows);
    toast(`어제 식사 ${rows.length}건을 복사했습니다`, () => rows.forEach((r) => void deleteMeal(r.id)));
  };

  return (
    <>
      <PageTitle>식단</PageTitle>
      <Section>
        <p className="font-semibold text-sub">남은 단백질</p>
        <p className="mt-1 text-6xl font-extrabold leading-none" data-testid="protein-left">{leftP}<span className="text-2xl text-sub">g</span></p>
        <div className="mt-4 space-y-3">
          <div><div className="mb-1 flex justify-between"><span>단백질</span><span className="text-sub">{fmt(total.proteinG)} / {target.proteinG}g</span></div><Bar label="단백질" pct={(total.proteinG / target.proteinG) * 100} /></div>
          <div><div className="mb-1 flex justify-between"><span>열량</span><span className="text-sub">{fmt(total.kcal)} / {fmt(target.kcal)}kcal</span></div><Bar label="열량" pct={(total.kcal / target.kcal) * 100} /></div>
        </div>
        <p className="mt-3 text-sub">탄수화물 {target.carbG}g, 지방 {target.fatG}g이 기준입니다.</p>
      </Section>

      {suggestion && <Notice action={<Button variant="primary" onClick={() => addPreset(suggestion)}>추가</Button>}>단백질이 {leftP}g 모자랍니다. <b>{josa(suggestion.name, '으로/로')}</b> {suggestion.proteinG}g을 채울 수 있습니다.</Notice>}

      <Section title="끼니 추가" action={<Button variant="quiet" className="-mr-4" onClick={() => setSheet('presets')}>목록 고치기</Button>}>
        <Segmented label="끼니" value={slot} onChange={setSlot} options={SLOTS} />
        <p className="mt-2 text-sub">{SLOTS.find((x) => x.value === slot)!.label} 단백질 기준은 {SLOTS.find((x) => x.value === slot)!.protein}g입니다.</p>
        <ul className="mt-2 divide-y divide-line">
          {presets.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => addPreset(p)} className="flex min-h-14 w-full items-center gap-3 text-left active:opacity-60">
                <span className="flex-1">{p.name}<span className="block text-sm text-sub">{p.approx && '대략 '}{fmt(p.kcal)}kcal, 단백질 {p.proteinG}g</span></span>
                <Icon name="plus" className="text-accent" />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button onClick={() => setSheet('custom')}>직접 입력</Button>
          <Button disabled={!yesterday.length} onClick={() => copy()}>어제 식사 복사</Button>
        </div>
      </Section>

      <Section title="오늘 먹은 것">
        {!meals.length && <p className="text-sub">아직 기록이 없습니다. 위에서 끼니를 누르면 바로 추가됩니다.</p>}
        {SLOTS.map(({ value, label }) => {
          const list = meals.filter((m) => m.slot === value);
          const from = yesterday.some((m) => m.slot === value);
          if (!list.length) return meals.length && from ? <button key={value} type="button" className="flex min-h-12 w-full items-center justify-between" onClick={() => copy(value)}><span className="text-sub">{label}</span><span className="font-semibold text-accent">어제와 같게</span></button> : null;
          return (
            <div key={value} className="border-b border-line py-2 last:border-0">
              <p className="flex justify-between font-semibold"><span>{label}</span><span>{fmt(sumMeals(list).kcal)}kcal, {fmt(sumMeals(list).proteinG)}g</span></p>
              {list.map((m) => (
                <div key={m.id} className="flex min-h-12 items-center gap-2">
                  <span className="flex-1">{m.name}</span><span className="text-sub">{fmt(m.kcal)}kcal, {m.proteinG}g</span>
                  <button type="button" aria-label={`${m.name} 지우기`} className="-mr-3 grid size-12 place-items-center text-sub" onClick={() => { void deleteMeal(m.id); toast(`${josa(m.name, '을/를')} 지웠습니다`, () => void addMeals([m])); }}><Icon name="close" size={20} /></button>
                </div>
              ))}
            </div>
          );
        })}
      </Section>

      <Section title="먹는 기준">
        <ul className="list-disc space-y-1 pl-5">
          <li>집밥은 가족과 같은 반찬을 먹되 단백질 반찬부터 담으세요. 모자라면 계란, 두부, 닭가슴살로 채웁니다.</li>
          <li>외식과 배달은 주 3회가 기준입니다. 이번 주는 {outCount}회입니다.</li>
          <li>메뉴는 {OUT_ORDER} 순으로 고르고, 음료는 물이나 제로로 하세요.</li>
        </ul>
      </Section>

      <Sheet open={sheet === 'custom'} onClose={() => setSheet(null)} title="직접 입력">
        <MealForm onSave={(m, keep) => {
          const preset = keep ? { ...m, id: newId(), approx: true } : undefined;
          if (preset) void savePreset(preset);
          add({ ...m, presetId: preset?.id });
          setSheet(null);
        }} />
      </Sheet>
      <Sheet open={sheet === 'presets'} onClose={() => { setSheet(null); setEditing(null); }} title={editing ? '끼니 고치기' : '저장된 끼니'}>
        {editing ? (
          <>
            <MealForm key={editing.id} initial={editing} onSave={(m) => { void savePreset({ ...editing, ...m }); setEditing(null); }} />
            <Button className="mt-2 w-full" onClick={() => { const p = editing; void deletePreset(p.id); setEditing(null); toast(`${josa(p.name, '을/를')} 목록에서 뺐습니다`, () => void savePreset(p)); }}>목록에서 빼기</Button>
          </>
        ) : (
          <ul className="divide-y divide-line">
            {data.presets.map((p) => <li key={p.id}><button type="button" className="flex min-h-14 w-full items-center justify-between text-left" onClick={() => setEditing(p)}>{p.name}<Icon name="next" size={20} className="text-sub" /></button></li>)}
          </ul>
        )}
      </Sheet>
    </>
  );
}

type MealInput = Pick<MealPreset, 'name' | 'kcal' | 'proteinG' | 'kind'>;
function MealForm({ initial, onSave }: { initial?: MealPreset; onSave: (m: MealInput, keep: boolean) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [kcal, setKcal] = useState(initial ? String(initial.kcal) : '');
  const [protein, setProtein] = useState(initial ? String(initial.proteinG) : '');
  const [kind, setKind] = useState<MealKind>(initial?.kind ?? 'home');
  const k = parseFloat(kcal);
  const p = parseFloat(protein);
  const ok = name.trim() !== '' && k >= 0 && k <= 5000 && p >= 0 && p <= 400;
  const value = { name: name.trim(), kcal: Math.round(k), proteinG: Math.round(p), kind };
  return (
    <div>
      <Field label="이름"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="열량 (kcal)"><input className={inputClass} inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} /></Field>
        <Field label="단백질 (g)"><input className={inputClass} inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} /></Field>
      </div>
      <div className="py-2"><Segmented label="종류" value={kind} onChange={setKind} options={[{ value: 'home', label: '집' }, { value: 'out', label: '외식·배달' }, { value: 'supplement', label: '보충제' }]} /></div>
      <div className="mt-2 grid gap-2">
        <Button variant="primary" big disabled={!ok} onClick={() => onSave(value, false)}>{initial ? '저장' : '추가'}</Button>
        {!initial && <Button disabled={!ok} onClick={() => onSave(value, true)}>추가하고 목록에도 저장</Button>}
      </div>
    </div>
  );
}
