import { Pencil, Search, Star } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Chip, IconButton, NumberInput, Row, Segmented, Sheet, TextInput } from '@/components/ui';
import { patchRow, save, uid } from '@/db/storage';
import { foodImpact } from '@/domain/body';
import { alcoholGrams, SLOTS } from '@/domain/nutrition';
import { useCalc } from '@/state/derived';
import { addFood, addLog, loadMfds, makeLog, removeLog, searchFoods, type Target } from '@/state/food';
import type { Food, FoodLog } from '@/types';

type Tab = 'find' | 'label' | 'kcal' | 'alcohol';
const TABS: { value: Tab; label: string }[] = [{ value: 'find', label: '찾기' }, { value: 'label', label: '성분표' }, { value: 'kcal', label: '칼로리만' }, { value: 'alcohol', label: '술' }];
export const signed = (v: number) => { const r = Math.round(v); return r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : '0'; };

/** 추가한 음식이 하루 예상에 준 영향 한 줄 */
export function ImpactText({ log }: { log: FoodLog }) {
  const d = useCalc();
  const i = useMemo(() => foodImpact(d, log.date, log), [d, log]);
  if (!i) return null;
  const water = Math.round(i.waterG);
  return (
    <span className="num">
      예상 지방 {signed(i.fatG)}g{water >= 50 ? `, 일시적 수분 +${water}g` : ''}
    </span>
  );
}
/** 체중계 숫자와 지방 예상이 다를 때 덧붙이는 설명. 하루 합계를 받는다. */
export function impactSentence(fatG: number, waterG: number) {
  const kg = Math.round((waterG / 1000) * 10) / 10;
  return kg >= 0.1 ? `체중계는 ${kg}kg쯤 늘어 보여도 이날 지방은 예상 ${signed(fatG)}g` : null;
}

export const foodSub = (f: Pick<Food, 'kcal' | 'proteinG' | 'servingG' | 'source'>) =>
  `${f.source === 'preset' ? '대략 ' : ''}${f.kcal.toLocaleString()}kcal${f.proteinG != null ? `, 단백질 ${f.proteinG}g` : ''}${f.servingG ? `, 1인분 ${f.servingG}g` : ''}`;

export function FoodSheet({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('find');
  const [food, setFood] = useState<Food | null>(null);
  const [edit, setEdit] = useState(false);
  useEffect(() => { if (target) { setTab('find'); setFood(null); setEdit(false); } }, [target]);
  if (!target) return null;
  const title = food ? food.name : target.kind === 'extra' ? '음식 추가' : `${SLOTS.find((s) => s.id === target.slot)?.label} 메뉴`;
  const done = (log: FoodLog) => { onClose(); toast(`${log.name} 기록함`, async () => { await removeLog(log.id); }); };
  return (
    <Sheet open title={title} onClose={onClose}>
      {food ? (
        edit ? <FoodForm food={food} onSave={(f) => { void save('foods', f); setFood(f); setEdit(false); }} />
          : <Amount key={food.id + food.kcal} food={food} target={target} onEdit={() => setEdit(true)} onBack={() => setFood(null)} onSave={(n) => void addFood(target, food, n).then(done)} />
      ) : (
        <>
          <Segmented label="입력 방법" value={tab} options={target.kind === 'extra' ? TABS : TABS.slice(0, 3)} onChange={setTab} className="mb-4 !bg-bg" />
          {tab === 'find' && <Find target={target} onPick={setFood} onSkip={() => void addLog(skipLog(target)).then(onClose)} />}
          {tab === 'label' && <FoodForm onSave={(f) => { void save('foods', f); setFood(f); }} />}
          {tab === 'kcal' && <KcalOnly onSave={(name, kcal) => { const l = makeLog(target, { name, kcal }, 1); void addLog(l).then(() => done(l)); }} />}
          {tab === 'alcohol' && <Alcohol onSave={(x) => { const l = { ...makeLog(target, x, 1), alcoholG: x.alcoholG, volumeMl: x.volumeMl, abvPct: x.abvPct, approx: x.approx }; void addLog(l).then(() => done(l)); }} />}
        </>
      )}
    </Sheet>
  );
}
const skipLog = (t: Target): FoodLog => makeLog(t, { name: '안 먹음', kcal: 0, carbG: 0, proteinG: 0, fatG: 0 }, 1);

function Find({ target, onPick, onSkip }: { target: Target; onPick: (f: Food) => void; onSkip: () => void }) {
  const { foods } = useCalc();
  const [q, setQ] = useState('');
  const [mfds, setMfds] = useState<Food[] | null>();
  useEffect(() => { let on = true; void loadMfds().then((r) => { if (on) setMfds(r); }); return () => { on = false; }; }, []);
  const recent = useMemo(() => [...foods].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '')), [foods]);
  const hits = useMemo(() => (q.trim() ? searchFoods(q, [recent, mfds ?? []]) : recent.slice(0, 30)), [q, recent, mfds]);
  const star = (f: Food) => void (foods.some((x) => x.id === f.id) ? patchRow('foods', f.id, (x) => ({ ...x, favorite: !x.favorite })) : save('foods', { ...f, favorite: true }));
  return (
    <>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute top-4 left-3 text-sub" aria-hidden />
        <input type="search" aria-label="음식 이름 검색" placeholder="음식 이름" value={q} onChange={(e) => setQ(e.target.value)} className="min-h-12 w-full appearance-none rounded-xl bg-raised pr-3 pl-10 outline-none focus:ring-2 focus:ring-accent" />
      </div>
      {!q.trim() && <p className="mt-4 mb-1 text-sm text-sub">{target.kind === 'planned' ? '집밥은 단백질 반찬부터 담기. 외식·배달은 주 3회가 기본' : '즐겨찾기와 최근'}</p>}
      <ul>
        {hits.map((f) => (
          <li key={f.id} className="flex items-center border-b border-line last:border-0">
            <button type="button" className="min-h-14 min-w-0 flex-1 py-2.5 text-left active:opacity-60" onClick={() => onPick(f)}>
              <span className="block">{f.name}</span>
              <span className="num block text-sm text-sub">{foodSub(f)}</span>
            </button>
            <IconButton label={f.favorite ? `${f.name} 즐겨찾기 해제` : `${f.name} 즐겨찾기`} aria-pressed={!!f.favorite} onClick={() => star(f)}>
              <Star size={20} className={f.favorite ? 'text-accent' : 'text-sub'} fill={f.favorite ? 'currentColor' : 'none'} />
            </IconButton>
          </li>
        ))}
      </ul>
      {q.trim() && !hits.length && <p className="py-6 text-center text-[15px] text-sub">{mfds === undefined ? '찾는 중' : '찾는 음식이 없음. 성분표나 칼로리만으로 넣을 수 있음'}</p>}
      {q.trim() && mfds === null && <p className="mt-3 text-sm text-sub">식약처 데이터를 넣으면 더 많은 음식을 찾을 수 있음. 방법은 README에 있음</p>}
      {target.kind === 'planned' && !q.trim() && <Button className="mt-4 w-full" onClick={onSkip}>안 먹음</Button>}
    </>
  );
}

/** 양 고르기. 기록 수정에도 같이 쓴다. */
export function Amount({ food, target, initial = 1, onSave, onEdit, onBack, saveLabel = '추가', logId }: {
  food: Food; target: Target; initial?: number; onSave: (servings: number) => void; onEdit?: () => void; onBack?: () => void; saveLabel?: string; logId?: string;
}) {
  const d = useCalc();
  const [n, setN] = useState(initial);
  const [byG, setByG] = useState(false);
  const log = useMemo(() => ({ ...makeLog(target, food, n), ...(logId ? { id: logId } : {}) }), [target, food, n, logId]);
  const impact = useMemo(() => (target.kind === 'extra' ? foodImpact(d, target.date, log) : null), [d, target, log]);
  const sentence = impact && impactSentence(impact.day.fatG, impact.day.waterG);
  const v = (x?: number) => (x == null ? '모름' : `${Math.round(x)}g`);
  return (
    <div className="pb-4">
      <p className="num text-[40px] leading-tight font-bold">{log.kcal.toLocaleString()}<span className="ml-1 text-base font-normal text-sub">kcal{log.approx ? ' 대략' : ''}</span></p>
      <p className="num mt-1 text-[15px] text-sub">단백질 {v(log.proteinG)}, 탄수화물 {v(log.carbG)}, 지방 {v(log.fatG)}</p>
      {impact && <p className="num mt-3 text-[15px]">이 음식 몫은 예상 지방 {signed(impact.fatG)}g{sentence && <span className="mt-0.5 block text-sub">{sentence}</span>}</p>}
      {food.servingG && <Segmented label="단위" className="mt-5 !bg-bg" value={byG ? 'g' : 'serving'} options={[{ value: 'serving', label: '인분' }, { value: 'g', label: 'g' }]} onChange={(x) => setByG(x === 'g')} />}
      <div className="mt-4">
        {byG && food.servingG
          ? <NumberInput label="먹은 양" unit="g" value={Math.round(n * food.servingG)} onChange={(g) => g && setN(g / food.servingG!)} />
          : <div className="flex flex-wrap gap-2">{[0.5, 1, 1.5, 2].map((x) => <Chip key={x} active={n === x} onClick={() => setN(x)}>{x}인분</Chip>)}</div>}
      </div>
      <Button variant="primary" className="mt-6 min-h-14 w-full text-lg" onClick={() => onSave(n)}>{saveLabel}</Button>
      <div className="mt-2 flex gap-2">
        {onBack && <Button variant="ghost" className="flex-1" onClick={onBack}>다른 음식</Button>}
        {onEdit && <Button variant="ghost" className="flex-1" onClick={onEdit}><Pencil size={16} />영양 수정</Button>}
      </div>
    </div>
  );
}

export function FoodForm({ food, onSave }: { food?: Food; onSave: (f: Food) => void }) {
  const [name, setName] = useState(food?.name ?? '');
  const [x, setX] = useState<Partial<Food>>(food ?? {});
  const set = (k: keyof Food) => (v: number | undefined) => setX((o) => ({ ...o, [k]: v }));
  const ok = name.trim() && x.kcal != null;
  return (
    <div className="space-y-4 pb-4">
      <TextInput label="이름" value={name} onChange={setName} />
      <div className="grid grid-cols-2 gap-3">
        <NumberInput label="칼로리" unit="kcal" value={x.kcal} onChange={set('kcal')} />
        <NumberInput label="1인분(선택)" unit="g" value={x.servingG} onChange={set('servingG')} />
        <NumberInput label="탄수화물" unit="g" value={x.carbG} onChange={set('carbG')} />
        <NumberInput label="단백질" unit="g" value={x.proteinG} onChange={set('proteinG')} />
        <NumberInput label="지방" unit="g" value={x.fatG} onChange={set('fatG')} />
      </div>
      <p className="text-sm text-sub">1인분 기준. 모르는 칸은 비워 두기</p>
      <Button variant="primary" className="w-full" disabled={!ok}
        onClick={() => onSave({ id: food?.id ?? `food-${uid()}`, favorite: food?.favorite, lastUsedAt: food?.lastUsedAt, name: name.trim(), kcal: x.kcal!, servingG: x.servingG, carbG: x.carbG, proteinG: x.proteinG, fatG: x.fatG, source: food?.source === 'mfds' || !food ? 'label' : food.source === 'preset' ? 'custom' : food.source })}>다음</Button>
    </div>
  );
}

function KcalOnly({ onSave }: { onSave: (name: string, kcal: number) => void }) {
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState<number>();
  return (
    <div className="space-y-4 pb-4">
      <NumberInput big label="칼로리" unit="kcal" value={kcal} onChange={setKcal} />
      <TextInput label="이름(선택)" value={name} onChange={setName} />
      <Button variant="primary" className="w-full" disabled={!kcal} onClick={() => onSave(name.trim() || '추가 음식', kcal!)}>추가</Button>
    </div>
  );
}

const DRINKS = [{ name: '소주', ml: 360, abv: 16 }, { name: '맥주', ml: 500, abv: 4.5 }, { name: '막걸리', ml: 750, abv: 6 }];
function Alcohol({ onSave }: { onSave: (x: { name: string; kcal: number; alcoholG: number; volumeMl: number; abvPct: number; approx: boolean }) => void }) {
  const [name, setName] = useState('소주');
  const [ml, setMl] = useState<number | undefined>(360);
  const [abv, setAbv] = useState<number | undefined>(16);
  const [kcal, setKcal] = useState<number>();
  const g = alcoholGrams(ml ?? 0, abv ?? 0);
  const auto = Math.ceil(g * 7);
  return (
    <div className="space-y-4 pb-4">
      <div className="flex flex-wrap gap-2">{DRINKS.map((x) => <Chip key={x.name} active={name === x.name} onClick={() => { setName(x.name); setMl(x.ml); setAbv(x.abv); }}>{x.name}</Chip>)}</div>
      <div className="grid grid-cols-2 gap-3">
        <NumberInput label="마신 양" unit="ml" value={ml} onChange={setMl} />
        <NumberInput label="도수" unit="%" value={abv} onChange={setAbv} />
      </div>
      <NumberInput label="칼로리(선택)" unit="kcal" placeholder={g ? `비우면 대략 ${auto}` : ''} value={kcal} onChange={setKcal} />
      <Row title="순알코올" right={`${g.toFixed(1)}g`} />
      <Button variant="primary" className="w-full" disabled={!g} onClick={() => onSave({ name, kcal: kcal ?? auto, alcoholG: Math.round(g * 10) / 10, volumeMl: ml!, abvPct: abv!, approx: kcal == null })}>추가</Button>
    </div>
  );
}
