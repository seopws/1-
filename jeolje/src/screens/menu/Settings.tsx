import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Chip, IconButton, NumberInput, Row, Section, Segmented, Sheet, SubHeader, TextInput } from '@/components/ui';
import { EQUIPMENT, usable } from '@/data/exercises';
import { ALL_MUSCLES, MUSCLE_KO } from '@/data/muscles';
import { ROUTINES, routineItems } from '@/data/routines';
import { patchSettings, remove, save, saveProfile, uid } from '@/db/storage';
import { useApp } from '@/state/app';
import { go } from '@/state/router';
import type { Exercise, MuscleId, Profile, RoutineItem } from '@/types';

const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

export function ProfileScreen() {
  const { profile } = useApp();
  const [p, setP] = useState<Profile>(profile);
  const [allergies, setAllergies] = useState(profile.allergies.join(', '));
  const [medications, setMedications] = useState(profile.medications.join(', '));
  const n = (k: 'heightCm' | 'weightKg' | 'birthYear', label: string, unit: string) => (
    <NumberInput label={label} unit={unit} value={p[k]} onChange={(v) => v && setP({ ...p, [k]: v })} />
  );
  return (
    <>
      <SubHeader title="내 정보" onBack={() => go('menu')} />
      <Section className="space-y-4">
        <Segmented label="성별" value={p.sex} onChange={(sex) => setP({ ...p, sex })} options={[{ value: 'male', label: '남성' }, { value: 'female', label: '여성' }]} />
        {n('birthYear', '출생연도', '년')}{n('heightCm', '키', 'cm')}{n('weightKg', '시작 체중', 'kg')}
        <TextInput label="알레르기" value={allergies} onChange={setAllergies} />
        <TextInput label="복용 약" value={medications} onChange={setMedications} />
        <Button variant="primary" className="w-full" onClick={() => void saveProfile({ ...p, allergies: list(allergies), medications: list(medications) }).then(() => toast('저장함'))}>저장</Button>
      </Section>
    </>
  );
}

export function EquipmentScreen() {
  const { profile, exercises } = useApp();
  const toggle = (id: string) => saveProfile({ ...profile, equipment: profile.equipment.includes(id) ? profile.equipment.filter((x) => x !== id) : [...profile.equipment, id] });
  const hidden = exercises.filter((e) => !usable(e, profile.equipment));
  return (
    <>
      <SubHeader title="기구" onBack={() => go('menu')} />
      <Section title="쓸 수 있는 기구">
        <div className="flex flex-wrap gap-2">
          {EQUIPMENT.map((e) => <Chip key={e.id} active={profile.equipment.includes(e.id)} onClick={() => void toggle(e.id)}>{e.label}</Chip>)}
        </div>
        {hidden.length > 0 && <p className="mt-4 text-[15px] text-sub">숨긴 종목: {hidden.map((e) => e.name).join(', ')}. 루틴에서는 가능한 종목으로 바뀜</p>}
      </Section>
      <Section title="바 무게">
        <div className="grid grid-cols-2 gap-3">
          <NumberInput label="빈 바" unit="kg" value={profile.barWeightKg} onChange={(v) => v && void saveProfile({ ...profile, barWeightKg: v })} />
          <NumberInput label="스미스머신 바" unit="kg" value={profile.smithBarKg} onChange={(v) => v != null && void saveProfile({ ...profile, smithBarKg: v })} />
        </div>
        <p className="mt-3 text-[15px] text-sub">스미스머신 중량은 이 바 무게를 포함한 합계로 따로 기록함</p>
      </Section>
    </>
  );
}

const ROLE_KO: Record<RoutineItem['role'], string> = { main: '주차표', second: '기준값 70%', half: '최대 횟수의 절반', accessory: '' };

export function RoutinesScreen() {
  const { settings, exerciseBy, exercises, profile } = useApp();
  const [id, setId] = useState<string | null>(null);
  const [pick, setPick] = useState<number | 'add' | null>(null);
  const [custom, setCustom] = useState(false);
  const r = ROUTINES.find((x) => x.id === id);
  const items = r ? routineItems(r.id, settings.routineOverrides) : [];
  const write = (next: RoutineItem[]) => patchSettings({ routineOverrides: { ...settings.routineOverrides, [r!.id]: next } });
  const change = (i: number, patch: Partial<RoutineItem>) => write(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; void write(n); };

  if (r) {
    return (
      <>
        <SubHeader title={r.name} onBack={() => setId(null)} right={settings.routineOverrides?.[r.id] && (
          <IconButton label="기본 루틴으로 되돌리기" onClick={() => {
            const prev = settings.routineOverrides;
            const { [r.id]: _, ...rest } = prev ?? {};
            void patchSettings({ routineOverrides: rest }).then(() => toast('기본 루틴으로 되돌림', () => patchSettings({ routineOverrides: prev })));
          }}><RotateCcw size={20} /></IconButton>
        )} />
        <Section>
          {items.map((it, i) => (
            <div key={i} className="border-b border-line py-4">
              <div className="flex items-center">
                <button type="button" className="min-h-12 min-w-0 flex-1 text-left active:opacity-60" onClick={() => setPick(i)}>
                  <span className="block font-semibold">{exerciseBy.get(it.exerciseId)?.name ?? it.exerciseId}</span>
                  <span className="block text-sm text-sub">{[ROLE_KO[it.role], it.group && '묶음 세트', it.fromWeek && `${it.fromWeek}주차부터`].filter(Boolean).join(', ') || '눌러서 종목 바꾸기'}</span>
                </button>
                <IconButton label="위로" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={20} /></IconButton>
                <IconButton label="아래로" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={20} /></IconButton>
                <IconButton label="빼기" onClick={() => void write(items.filter((_, k) => k !== i)).then(() => toast('종목을 뺌', () => write(items)))}><Trash2 size={20} /></IconButton>
              </div>
              {it.role !== 'main' && (
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <NumberInput hideLabel label="세트" unit="세트" value={it.sets} onChange={(v) => v && void change(i, { sets: Math.min(10, Math.max(1, Math.round(v))) })} />
                  {it.role !== 'half' && <NumberInput hideLabel label="반복" unit="회" value={it.reps} onChange={(v) => v && void change(i, { reps: Math.max(1, Math.round(v)) })} />}
                </div>
              )}
            </div>
          ))}
          <Button className="mt-4 w-full" onClick={() => setPick('add')}><Plus size={18} />종목 추가</Button>
        </Section>
        <ExercisePicker open={pick !== null} onClose={() => setPick(null)} onPick={(e) => {
          if (pick === 'add') void write([...items, { exerciseId: e.id, sets: 3, reps: e.startReps ?? 12, role: 'accessory' }]);
          else if (pick !== null) void change(pick, { exerciseId: e.id, role: items[pick].role === 'main' || items[pick].role === 'second' ? 'accessory' : items[pick].role });
          setPick(null);
        }} />
      </>
    );
  }
  return (
    <>
      <SubHeader title="루틴" onBack={() => go('menu')} />
      <Section title="방학">{ROUTINES.slice(0, 7).map((x) => <Row key={x.id} title={x.name} sub={x.focus} onClick={() => setId(x.id)} right={settings.routineOverrides?.[x.id] ? '수정됨' : undefined} />)}</Section>
      <Section title="학기·전환">{ROUTINES.slice(7).map((x) => <Row key={x.id} title={x.name} sub={x.focus} onClick={() => setId(x.id)} right={settings.routineOverrides?.[x.id] ? '수정됨' : undefined} />)}</Section>
      <Section title="직접 추가한 종목" action={<Button onClick={() => setCustom(true)}><Plus size={18} />추가</Button>}>
        {exercises.filter((e) => e.custom).map((e) => (
          <Row key={e.id} title={e.name} sub={`${e.direct.map((m) => MUSCLE_KO[m]).join(', ')}${usable(e, profile.equipment) ? '' : ', 기구 없음'}`}
            right={<IconButton label={`${e.name} 삭제`} onClick={() => void remove('exercises', e.id).then((undo) => toast(`${e.name} 삭제함`, undo))}><Trash2 size={18} /></IconButton>} />
        ))}
        {!exercises.some((e) => e.custom) && <p className="text-[15px] text-sub">기본 종목에 없는 운동을 추가할 수 있음</p>}
      </Section>
      <CustomExercise open={custom} onClose={() => setCustom(false)} />
    </>
  );
}

export function ExercisePicker({ open, onClose, onPick, first = [] }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void; first?: Exercise[] }) {
  const { exercises, profile } = useApp();
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState(false);
  const rest = exercises.filter((e) => usable(e, profile.equipment) && !first.includes(e));
  const show = (xs: Exercise[]) => xs.filter((e) => e.name.includes(q.trim())).map((e) => (
    <Row key={e.id} title={e.name} sub={e.direct.map((m) => MUSCLE_KO[m]).join(', ')} onClick={() => onPick(e)} chevron={false} />
  ));
  return (
    <>
      <Sheet open={open && !custom} title="종목 고르기" onClose={onClose}>
        <TextInput hideLabel label="종목 검색" placeholder="종목 검색" value={q} onChange={setQ} />
        {first.length > 0 && <><h3 className="mt-5 text-sm text-sub">같은 부위</h3>{show(first)}</>}
        <h3 className="mt-5 text-sm text-sub">전체</h3>
        {show(rest)}
        <Button className="mt-4 w-full" onClick={() => setCustom(true)}><Plus size={18} />직접 추가</Button>
      </Sheet>
      <CustomExercise open={open && custom} onClose={() => setCustom(false)} onSaved={onPick} />
    </>
  );
}

export function CustomExercise({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: (e: Exercise) => void }) {
  const [name, setName] = useState('');
  const [direct, setDirect] = useState<MuscleId[]>([]);
  const [load, setLoad] = useState<Exercise['loadType']>('total');
  const [startKg, setStartKg] = useState<number | undefined>(20);
  const [stepKg, setStepKg] = useState<number | undefined>(2.5);
  const submit = async () => {
    const e: Exercise = { id: `custom-${uid()}`, name: name.trim(), direct, indirect: [], equipment: [], loadType: load, startKg: startKg ?? 0, startReps: 12, stepKg: stepKg || 2.5, cues: [], custom: true };
    await save('exercises', e);
    toast(`${e.name} 추가함`);
    setName(''); setDirect([]);
    onClose();
    onSaved?.(e);
  };
  return (
    <Sheet open={open} title="종목 직접 추가" onClose={onClose} footer={<Button variant="primary" className="w-full" disabled={!name.trim() || !direct.length} onClick={() => void submit()}>추가</Button>}>
      <div className="space-y-5">
        <TextInput label="이름" value={name} onChange={setName} />
        <div>
          <p className="mb-2 text-sm text-sub">직접 쓰는 부위</p>
          <div className="flex flex-wrap gap-2">
            {ALL_MUSCLES.filter((m) => m !== 'traps').map((m) => <Chip key={m} active={direct.includes(m)} onClick={() => setDirect(direct.includes(m) ? direct.filter((x) => x !== m) : [...direct, m])}>{MUSCLE_KO[m]}</Chip>)}
          </div>
        </div>
        <Segmented label="중량 기록 방식" value={load} onChange={setLoad} options={[{ value: 'total', label: '전체 무게' }, { value: 'perHand', label: '한쪽 덤벨' }, { value: 'bodyweight', label: '맨몸+추가' }]} />
        <div className="grid grid-cols-2 gap-3">
          <NumberInput label="첫 중량" unit="kg" value={startKg} onChange={setStartKg} />
          <NumberInput label="한 단계" unit="kg" value={stepKg} onChange={setStepKg} />
        </div>
      </div>
    </Sheet>
  );
}
