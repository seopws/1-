import { Camera, Check, Upload } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { BlobImage } from '@/components/Photo';
import { toast } from '@/components/toast';
import { Button, Chip, NumberInput, Progress, Segmented, TextInput } from '@/components/ui';
import { ALL_EQUIPMENT, EQUIPMENT } from '@/data/exercises';
import { importJsonFile } from '@/db/backup';
import { requestPersist, save, saveMany, savePhases, saveProfile, patchSettings, seedCatalog, uid } from '@/db/storage';
import { isoLocal, logicalDate, maxDate } from '@/domain/date';
import { est1Rm, roundTo2_5 } from '@/domain/oneRm';
import { ROADMAP_START, seedPhases } from '@/domain/roadmap';
import { toJpeg } from '@/state/photo';
import type { BodyPhoto, Profile } from '@/types';

interface Form {
  sex: 'male' | 'female'; birthYear?: number; heightCm?: number; weightKg?: number;
  benchKg?: number; benchReps?: number; squatKg?: number; squatReps?: number; pullups?: number;
  neck?: number; waist?: number; hip?: number; shoulder?: number; chest?: number; arm?: number; thigh?: number;
  scanMuscle?: number; scanFat?: number; scanPct?: number;
  allergies: string; medications: string; equipment: string[]; barWeightKg?: number; smithBarKg?: number;
  goalBench?: number; goalSquat?: number; goalPullup?: number; goalWeight?: number;
}
const EMPTY: Form = { sex: 'male', allergies: '', medications: '', equipment: ALL_EQUIPMENT, barWeightKg: 20, smithBarKg: 15 };
/** 명세가 허용한 예시값. 누르기 전에는 어디에도 적용하지 않는다. */
const PRESET: Partial<Form> = { sex: 'male', birthYear: 2001, heightCm: 167, weightKg: 65, benchKg: 70, benchReps: 3, squatKg: 70, squatReps: 3, pullups: 8 };

const baseOf = (kg?: number, reps?: number) => (kg && reps ? roundTo2_5(est1Rm(kg, Math.min(10, reps)) ?? kg) : undefined);
const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
type Angle = BodyPhoto['angle'];
const ANGLES: [Angle, string][] = [['front', '정면'], ['side', '옆'], ['back', '뒤']];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(EMPTY);
  const [photos, setPhotos] = useState<Partial<Record<Angle, Blob>>>({});
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: keyof Form, label: string, unit: string, placeholder?: string) => (
    <NumberInput label={label} unit={unit} placeholder={placeholder} value={f[k] as number | undefined} onChange={set(k) as (v: number | undefined) => void} />
  );
  const bench = baseOf(f.benchKg, f.benchReps);
  const squat = baseOf(f.squatKg, f.squatReps);

  const restore = async (file: File) => {
    try {
      await importJsonFile(file, 'replace');
      toast('백업을 불러옴');
    } catch (e) { toast((e as Error).message); }
  };

  const finish = async () => {
    setBusy(true);
    try {
      const today = logicalDate();
      const weightKg = f.weightKg!;
      const profile: Profile = {
        heightCm: f.heightCm!, weightKg, birthYear: f.birthYear!, sex: f.sex,
        allergies: list(f.allergies), medications: list(f.medications), equipment: f.equipment,
        barWeightKg: f.barWeightKg ?? 20, smithBarKg: f.smithBarKg ?? 15, detectKg: { fat: 2.1, lean: 2.3 }, maintenanceOffsetKcal: 0,
        vacationGoal: {
          benchKg: f.goalBench ?? goal.bench, squatKg: f.goalSquat ?? goal.squat, pullupReps: f.goalPullup ?? goal.pullup, weightKg: f.goalWeight ?? goal.weight,
        },
        startedOn: today, updatedAt: isoLocal(),
      };
      await seedCatalog();
      // 프로그램 시작일이 이미 지났어도 로드맵 날짜는 그대로 두고, 필요하면 메뉴에서 옮긴다.
      await savePhases(seedPhases(profile, { squat: squat!, bench: bench! }, f.pullups!, ROADMAP_START));
      const tape = { neckCm: f.neck, waistCm: f.waist, hipCm: f.hip, shoulderCm: f.shoulder, chestCm: f.chest, armCm: f.arm, thighCm: f.thigh };
      if (Object.values(tape).some((v) => v != null)) await save('tapes', { id: uid(), date: today, ...tape, updatedAt: '' });
      if (f.scanFat != null) await save('scans', { id: uid(), date: today, weightKg, fatKg: f.scanFat, skeletalMuscleKg: f.scanMuscle, bodyFatPct: f.scanPct, updatedAt: '' });
      await save('daily', { date: today, weightKg, doneTaskIds: [], updatedAt: '' });
      await saveMany('bodyPhotos', ANGLES.flatMap(([angle]) => (photos[angle] ? [{ id: uid(), date: today, angle, blob: photos[angle]! }] : [])));
      await patchSettings({ skinStage: { stage: 1, startedOn: maxDate(today, ROADMAP_START) }, lastBackupAt: undefined });
      void requestPersist();
      await saveProfile(profile);
    } catch (e) {
      toast(`저장하지 못함: ${(e as Error).message}`);
      setBusy(false);
    }
  };

  // 목표 기본값은 시작 기록에서 비례해 잡는다(75→100, 75→120, 8→20회, 65→63kg과 같은 비율).
  const goal = {
    bench: roundTo2_5((bench ?? 75) * (100 / 75)), squat: roundTo2_5((squat ?? 75) * (120 / 75)), pullup: (f.pullups ?? 8) + 12, weight: (f.weightKg ?? 65) - 2,
  };

  const steps: { title: string; sub: string; ok: boolean; skip?: boolean; body: ReactNode }[] = [
    {
      title: '기본 정보', sub: '모든 입력은 이 기기 안에만 저장됨', ok: !!(f.birthYear && f.birthYear > 1900 && f.heightCm && f.weightKg),
      body: (
        <>
          <Button className="w-full" onClick={() => setF((x) => ({ ...x, ...PRESET }))}>예시값으로 채우기 (25세 남성, 167cm, 65kg)</Button>
          <Segmented label="성별" value={f.sex} onChange={set('sex')} options={[{ value: 'male', label: '남성' }, { value: 'female', label: '여성' }]} />
          {num('birthYear', '출생연도', '년')}
          {num('heightCm', '키', 'cm')}
          {num('weightKg', '시작 체중', 'kg')}
        </>
      ),
    },
    {
      title: '지금 힘', sub: '최근에 성공한 중량과 횟수. 10회 이하만 씀', ok: !!(bench && squat && f.pullups != null),
      body: (
        <>
          <div className="grid grid-cols-2 gap-3">{num('benchKg', '벤치프레스', 'kg')}{num('benchReps', '횟수', '회')}</div>
          <div className="grid grid-cols-2 gap-3">{num('squatKg', '스쿼트', 'kg')}{num('squatReps', '횟수', '회')}</div>
          {num('pullups', '풀업 연속', '회')}
          {bench && squat ? <p className="num text-[15px] text-sub">예상 1RM: 벤치 {bench}kg, 스쿼트 {squat}kg. 이 값으로 훈련 중량을 계산함</p> : null}
        </>
      ),
    },
    {
      title: '둘레', sub: '2번 재서 평균. 나중에 통계에서 입력해도 됨', ok: true, skip: true,
      body: (
        <>
          <div className="grid grid-cols-2 gap-3">
            {num('neck', '목', 'cm')}{num('waist', '허리(배꼽 높이)', 'cm')}{num('shoulder', '어깨', 'cm')}{num('chest', '가슴', 'cm')}{num('arm', '팔(힘 준 상태)', 'cm')}{num('thigh', '허벅지', 'cm')}
            {f.sex === 'female' && num('hip', '엉덩이', 'cm')}
          </div>
          {f.sex === 'female' && <p className="text-[15px] text-sub">엉덩이 둘레가 없으면 둘레로 추정하는 체지방률은 생략함</p>}
        </>
      ),
    },
    {
      title: '인바디', sub: '있으면 입력. 결과지의 골격근량과 체지방량', ok: true, skip: true,
      body: <>{num('scanMuscle', '골격근량', 'kg')}{num('scanFat', '체지방량', 'kg')}{num('scanPct', '체지방률', '%')}</>,
    },
    {
      title: '알레르기와 약', sub: '쉼표로 나눠 입력. 없으면 비워 둠', ok: true, skip: true,
      body: <><TextInput label="알레르기" value={f.allergies} onChange={set('allergies')} /><TextInput label="복용 약" value={f.medications} onChange={set('medications')} /></>,
    },
    {
      title: '쓸 수 있는 기구', sub: '꺼진 기구가 필요한 종목은 보이지 않음', ok: f.equipment.length > 0,
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            {EQUIPMENT.map((e) => (
              <Chip key={e.id} active={f.equipment.includes(e.id)} onClick={() => set('equipment')(f.equipment.includes(e.id) ? f.equipment.filter((x) => x !== e.id) : [...f.equipment, e.id])}>{e.label}</Chip>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">{num('barWeightKg', '빈 바', 'kg')}{num('smithBarKg', '스미스머신 바', 'kg')}</div>
        </>
      ),
    },
    {
      title: '방학 목표', sub: '비우면 회색 값으로 저장', ok: true,
      body: (
        <>
          {num('goalBench', '벤치프레스 1RM', 'kg', String(goal.bench))}
          {num('goalSquat', '스쿼트 1RM', 'kg', String(goal.squat))}
          {num('goalPullup', '풀업 연속', '회', String(goal.pullup))}
          {num('goalWeight', '체중', 'kg', String(goal.weight))}
        </>
      ),
    },
    {
      title: '시작 사진', sub: '4주 뒤 같은 각도로 찍어 비교함. 이 기기에만 저장', ok: true, skip: true,
      body: (
        <div className="grid grid-cols-3 gap-3">
          {ANGLES.map(([angle, label]) => (
            <label key={angle} className="block cursor-pointer">
              <span className="grid aspect-[3/4] place-items-center overflow-hidden rounded-xl bg-raised">
                {photos[angle] ? <BlobImage blob={photos[angle]!} alt={`${label} 사진`} className="size-full object-cover" /> : <Camera size={28} className="text-sub" />}
              </span>
              <span className="mt-2 block text-center text-[15px]">{label}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try { const blob = await toJpeg(file); setPhotos((p) => ({ ...p, [angle]: blob })); } catch { toast('이 사진은 읽을 수 없음'); }
              }} />
            </label>
          ))}
        </div>
      ),
    },
  ];

  if (step === 0) {
    return (
      <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-[430px] flex-col px-6">
        <div className="flex flex-1 flex-col justify-center">
          <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" className="size-16 rounded-2xl border border-line" />
          <h1 className="mt-6 text-[40px] leading-tight font-bold">절제</h1>
          <p className="mt-3 text-lg text-sub">14개월 동안 근육량과 체지방이<br />얼마나 변하는지 기록함</p>
          <ul className="mt-8 space-y-3 text-[15px]">
            {['회원가입과 서버 없음. 기록은 이 기기에만 저장', '인터넷이 끊겨도 기록 가능', '몸에 관한 숫자에는 계산 근거를 함께 표시'].map((t) => (
              <li key={t} className="flex gap-3"><Check size={20} className="shrink-0 text-accent" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          <Button variant="primary" className="w-full" onClick={() => setStep(1)}>시작하기</Button>
          <Button variant="ghost" className="w-full" onClick={() => file.current?.click()}><Upload size={18} />백업 JSON 불러오기</Button>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
        </div>
      </main>
    );
  }
  const s = steps[step - 1];
  const last = step === steps.length;
  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-[430px] flex-col px-6">
      <div className="pt-4"><Progress label="온보딩 진행" value={(step / steps.length) * 100} /></div>
      <div className="flex-1 pt-8 pb-28">
        <p className="num text-sm text-sub">{step} / {steps.length}</p>
        <h1 className="mt-1 text-[28px] font-bold">{s.title}</h1>
        <p className="mt-1 text-[15px] text-sub">{s.sub}</p>
        <div className="mt-6 space-y-4">{s.body}</div>
      </div>
      <div className="pb-safe fixed inset-x-0 bottom-0 mx-auto flex max-w-[430px] gap-2 border-t border-line bg-bg px-6 pt-3">
        <Button className="flex-1" onClick={() => setStep(step - 1)}>이전</Button>
        <Button variant="primary" className="flex-[2]" disabled={!s.ok || busy} onClick={() => (last ? void finish() : (setStep(step + 1), window.scrollTo(0, 0)))}>
          {last ? '저장하고 시작' : '다음'}
        </Button>
      </div>
    </main>
  );
}
