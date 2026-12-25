import { useEffect, useState } from 'react';
import { exportJson, exportPhotosZip, importJson, importPhotosZip, parseBackup, type BackupFile } from '../data/backup';
import { patchSettings, photoCount, savePhases, savePlan, saveProfile, wipe } from '../data/store';
import { formatKo, mondayOf, todayISO, WEEKDAY_KO } from '../domain/date';
import { buildIcs } from '../domain/ics';
import { setPlanStart } from '../domain/phases';
import { weekSessions } from '../domain/program';
import { START } from '../domain/targets';
import type { Goals, Plan } from '../domain/types';
import { useApp } from '../ui/app-context';
import { BackHeader, Button, Field, inputClass, Section, Segmented, Sheet, Stepper, toast, Toggle } from '../ui/kit';
import { saveFile } from '../ui/platform';
import { EquipmentPicker } from './EquipmentPicker';

const Labeled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[7rem_1fr] items-center gap-2 py-2"><span className="font-semibold">{label}</span>{children}</div>
);

export function Settings({ focus }: { focus?: string }) {
  const { s, data, today, ctx } = useApp();
  const { profile, settings } = data;
  const first = s.phases[0]!;
  const phase = ctx?.pos.phase ?? first;
  const plan = s.plans.find((p) => p.id === phase.id);
  const year = Number(today.slice(0, 4));
  const goals = (patch: Partial<Goals>) => void patchSettings((x) => ({ goals: { ...x.goals, ...patch } }));
  const profilePatch = (patch: Partial<typeof profile>) => void saveProfile({ ...profile, ...patch }, phase);
  useEffect(() => { if (focus) document.getElementById(focus)?.scrollIntoView(); }, [focus]);

  return (
    <>
      <BackHeader title="설정" to="#/today" />

      <Section title="방학 목표">
        <Labeled label="벤치프레스"><Stepper label="벤치 목표" unit="kg" step={2.5} min={20} value={settings.goals.benchKg} onChange={(benchKg) => goals({ benchKg })} /></Labeled>
        <Labeled label="스쿼트"><Stepper label="스쿼트 목표" unit="kg" step={2.5} min={20} value={settings.goals.squatKg} onChange={(squatKg) => goals({ squatKg })} /></Labeled>
        <Labeled label="풀업"><Stepper label="풀업 목표" unit="회" step={1} min={1} value={settings.goals.pullupReps} onChange={(pullupReps) => goals({ pullupReps })} /></Labeled>
        <p className="mt-2 text-sub">목표를 바꿔도 주차별 중량표는 그대로입니다. 중량은 세트를 성공한 만큼 올라갑니다.</p>
      </Section>

      <Section title="일정">
        <Field label="계획 시작일" hint="고른 날이 있는 주의 월요일로 맞추고, 뒤 구간이 모두 함께 움직입니다.">
          <input type="date" className={inputClass} value={first.startDate} onChange={(e) => {
            if (!e.target.value) return;
            const start = mondayOf(e.target.value);
            void savePhases(setPlanStart(s.phases, start));
            if (settings.skin.stageStart === first.startDate) void patchSettings((x) => ({ skin: { ...x.skin, stageStart: start } }));
          }} />
        </Field>
        <a href="#/roadmap" className="inline-flex min-h-12 items-center font-semibold text-accent">구간 길이와 시험 주 바꾸기</a>
        {plan && phase.kind === 'vacation' && <Labeled label="방학 웨이트"><Segmented<Plan['weeklyLifts']> label="방학 주당 웨이트" value={plan.weeklyLifts} onChange={(weeklyLifts) => void savePlan({ ...plan, weeklyLifts })} options={[{ value: 6, label: '주 6회' }, { value: 5, label: '주 5회' }]} /></Labeled>}
        <div className="py-2">
          <p className="mb-1 font-semibold">학기 운동 요일</p>
          <div className="flex flex-wrap gap-2">{WEEKDAY_KO.map((d, i) => <Toggle key={d} on={settings.semesterDays.includes(i)} onChange={(on) => { const next = on ? [...settings.semesterDays, i].sort() : settings.semesterDays.filter((x) => x !== i); if (next.length >= 3) void patchSettings({ semesterDays: next }); else toast('학기에는 사흘 이상 골라 주세요'); }}>{d}</Toggle>)}</div>
        </div>
      </Section>

      <CalendarSection />

      <Section title="몸">
        <Labeled label="나이"><Stepper label="나이" unit="세" step={1} min={14} max={90} value={year - profile.birthYear} onChange={(v) => profilePatch({ birthYear: year - v })} /></Labeled>
        <Labeled label="성별"><Segmented label="성별" value={profile.sex} onChange={(sex) => profilePatch({ sex })} options={[{ value: 'male', label: '남성' }, { value: 'female', label: '여성' }]} /></Labeled>
        <Labeled label="키"><Stepper label="키" unit="cm" step={1} min={130} max={220} value={profile.heightCm} onChange={(heightCm) => profilePatch({ heightCm })} /></Labeled>
        <Labeled label="시작 체중"><Stepper label="시작 체중" unit="kg" step={0.5} min={35} max={200} value={profile.startWeightKg ?? START.weightKg} onChange={(startWeightKg) => profilePatch({ startWeightKg })} /></Labeled>
        <Texts />
        <p className="mt-2 text-sub">체격을 고치면 지금 구간의 열량을 다시 계산합니다. 점검에서 승인한 조정분은 남습니다.</p>
      </Section>

      <Section title="헬스장에 있는 기구"><EquipmentPicker value={profile.equipment} onChange={(equipment) => profilePatch({ equipment })} /></Section>

      <Backup />
    </>
  );
}

function Texts() {
  const { data } = useApp();
  const { profile } = data;
  const [allergies, setAllergies] = useState(profile.allergies.join(', '));
  const [meds, setMeds] = useState(profile.medications.join(', '));
  const list = (x: string) => x.split(',').map((y) => y.trim()).filter(Boolean);
  const save = () => void saveProfile({ ...profile, allergies: list(allergies), medications: list(meds) }, undefined);
  return (
    <>
      <Field label="알레르기" hint="쉼표로 나눠 적으세요."><input className={inputClass} value={allergies} onChange={(e) => setAllergies(e.target.value)} onBlur={save} /></Field>
      <Field label="복용 중인 약"><input className={inputClass} value={meds} onChange={(e) => setMeds(e.target.value)} onBlur={save} /></Field>
    </>
  );
}

function CalendarSection() {
  const { s, data, today } = useApp();
  const { alarms } = data.settings;
  const set = (k: keyof typeof alarms, v: string) => v && void patchSettings((x) => ({ alarms: { ...x.alarms, [k]: v } }));
  const save = () => {
    const ics = buildIcs({
      phases: s.phases, alarms, from: today, stampUtc: new Date().toISOString().replace(/[-:]|\.\d+/g, ''),
      daysOf: (p) => weekSessions(s, p, false).days,
    });
    void saveFile('jeolje.ics', ics, 'text/calendar');
  };
  return (
    <Section title="알림">
      <p className="mb-2 text-sub">아이폰 캘린더에 아침 루틴, 운동, 저녁 루틴 알림을 넣습니다. 파일을 저장한 뒤 파일 앱에서 열어 ‘모두 추가’를 누르세요.</p>
      <div>
        {([['am', '아침 루틴'], ['workout', '운동'], ['pm', '저녁 루틴']] as const).map(([k, label]) => <label key={k} className="grid grid-cols-[7rem_1fr] items-center gap-2 py-1"><span className="font-semibold">{label}</span><input type="time" className={inputClass} value={alarms[k]} onChange={(e) => set(k, e.target.value)} /></label>)}
      </div>
      <Button className="mt-2 w-full" onClick={save}>캘린더 파일 만들기</Button>
      <p className="mt-2 text-sub">시각이나 일정을 바꾸면 캘린더에서 이전 ‘절제’ 일정을 지우고 새 파일을 넣으세요.</p>
    </Section>
  );
}

function Backup() {
  const { data } = useApp();
  const [incoming, setIncoming] = useState<BackupFile | null>(null);
  const [photos, setPhotos] = useState(0);
  const [wiping, setWiping] = useState(false);
  const [confirm, setConfirm] = useState('');
  useEffect(() => { void photoCount().then(setPhotos); }, []);
  const stamp = todayISO();

  const saveJson = async () => {
    if (await saveFile(`jeolje-${stamp}.json`, JSON.stringify(await exportJson()), 'application/json')) {
      await patchSettings({ lastBackupAt: stamp });
      toast('백업 파일을 만들었습니다');
    }
  };
  const saveZip = async () => {
    const zip = await exportPhotosZip();
    if (!zip) toast('내보낼 사진이 없습니다');
    else await saveFile(`jeolje-photos-${stamp}.zip`, zip as BlobPart, 'application/zip');
  };
  const open = async (file: File | undefined, zip: boolean) => {
    if (!file) return;
    try {
      if (zip) {
        const n = await importPhotosZip(new Uint8Array(await file.arrayBuffer()));
        setPhotos(await photoCount());
        toast(`사진 ${n}장을 불러왔습니다`);
      } else setIncoming(parseBackup(await file.text()));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const apply = async (mode: 'replace' | 'merge') => {
    await importJson(incoming!, mode);
    setIncoming(null);
    toast('기록을 불러왔습니다');
  };
  const picker = (label: string, accept: string, zip: boolean) => (
    <label className="grid min-h-12 cursor-pointer place-items-center rounded-xl bg-track px-4 text-center font-semibold focus-within:outline-2 focus-within:outline-accent">{label}<input type="file" accept={accept} className="sr-only" onChange={(e) => { void open(e.target.files?.[0], zip); e.target.value = ''; }} /></label>
  );

  return (
    <>
      <div id="backup" className="scroll-mt-4" />
      <Section title="백업과 복원">
        <p className="mb-3 text-sub">{data.settings.lastBackupAt ? `마지막 백업 ${formatKo(data.settings.lastBackupAt)}.` : '아직 백업한 적이 없습니다.'} 기록은 이 기기에만 있습니다. 폰과 PC 사이는 이 파일로 옮기세요.</p>
        <div className="grid gap-2">
          <Button variant="primary" onClick={() => void saveJson()}>기록 내보내기 (JSON)</Button>
          {picker('기록 불러오기', 'application/json,.json', false)}
          <Button onClick={() => void saveZip()}>사진 {photos}장 내보내기 (ZIP)</Button>
          {picker('사진 불러오기', 'application/zip,.zip', true)}
        </div>
      </Section>
      <Section title="앱 데이터 지우기"><p className="mb-3 text-sub">이 기기의 기록과 사진을 모두 지웁니다. 먼저 백업하세요.</p><Button onClick={() => setWiping(true)}>모두 지우기</Button></Section>

      <Sheet open={!!incoming} onClose={() => setIncoming(null)} title="불러오기">
        {incoming && (
          <>
            <p>{formatKo(todayISO(new Date(incoming.exportedAt)))}에 만든 파일입니다. 운동 {incoming.tables.workouts.length}회, 식사 {incoming.tables.meals.length}건, 피부 {incoming.tables.skinLogs.length}건이 들어 있습니다.</p>
            <div className="mt-4 grid gap-2">
              <Button variant="primary" big onClick={() => void apply('merge')}>지금 기록과 합치기</Button>
              <p className="text-sub">같은 날 기록이 양쪽에 있으면 파일 쪽을 씁니다.</p>
              <Button onClick={() => void apply('replace')}>지금 기록을 지우고 파일로 바꾸기</Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={wiping} onClose={() => { setWiping(false); setConfirm(''); }} title="모두 지우기">
        <p>되돌릴 수 없습니다. 계속하려면 ‘삭제’라고 입력하세요.</p>
        <input aria-label="확인 문구" className={`${inputClass} mt-3`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Button big className="mt-3 w-full" disabled={confirm.trim() !== '삭제'} onClick={() => void wipe()}>모두 지우기</Button>
      </Sheet>
    </>
  );
}
