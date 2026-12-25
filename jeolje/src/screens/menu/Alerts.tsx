import { CalendarPlus, Share } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Section, SubHeader, TextInput, Toggle } from '@/components/ui';
import { shareOrDownload } from '@/db/backup';
import { patchSettings } from '@/db/storage';
import { maxDate } from '@/domain/date';
import { buildIcs, ICS_DAYS, type IcsDay } from '@/domain/ics';
import { phaseAt, phaseEnd } from '@/domain/roadmap';
import { useApp } from '@/state/app';
import { go } from '@/state/router';

const ALL = ICS_DAYS.map((x) => x.id);
const fits = (f: File) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };

export function AlertsScreen() {
  const { settings, phases, today } = useApp();
  const t = settings.notificationTimes;
  const phase = phaseAt(phases, today) ?? phases[0];
  const [days, setDays] = useState<IcsDay[]>(() => (phase.weeklyLifts >= 6 ? ALL.slice(0, 6) : phase.weeklyLifts >= 5 ? ALL.slice(0, 5) : phase.weeklyLifts >= 4 ? ['MO', 'TU', 'TH', 'FR'] : ['MO', 'WE', 'FR']));
  const setTime = (k: keyof typeof t, v: string) => { if (/^\d{2}:\d{2}$/.test(v)) void patchSettings({ notificationTimes: { ...t, [k]: v } }); };
  const file = () => {
    const from = maxDate(today, phases[0].startDate); const until = phaseEnd(phases[phases.length - 1]);
    const text = buildIcs([
      { uid: 'jeolje-skin-am@app', title: '아침 피부 루틴', note: '세안, 보습, 자외선차단제', time: t.skinAm, days: ALL, from, until, minutes: 10 },
      { uid: 'jeolje-workout@app', title: '운동', note: '절제에서 오늘의 루틴 확인', time: t.workout, days, from, until, minutes: 75 },
      { uid: 'jeolje-skin-pm@app', title: '저녁 피부 루틴', note: '세안, 보습', time: t.skinPm, days: ALL, from, until, minutes: 10 },
    ]);
    return new Blob([text], { type: 'text/calendar;charset=utf-8' });
  };
  const save = async (share: boolean) => { const r = await shareOrDownload(file(), 'jeolje-alarm.ics', share); if (r === 'downloaded') toast('파일을 열어 모두 추가를 누르면 됨'); };
  const canShare = fits(new File([''], 'a.ics', { type: 'text/calendar' }));
  return (
    <>
      <SubHeader title="알림" onBack={() => go('menu')} />
      <Section title="알림 시각">
        <div className="space-y-4">
          <TextInput type="time" label="아침 피부 루틴" value={t.skinAm} onChange={(v) => setTime('skinAm', v)} />
          <TextInput type="time" label="운동" value={t.workout} onChange={(v) => setTime('workout', v)} />
          <div><p className="mb-2 text-sm text-sub">운동 알림 요일</p><div className="grid grid-cols-7 gap-1.5">{ICS_DAYS.map((x) => {
            const on = days.includes(x.id);
            return <button key={x.id} type="button" aria-pressed={on} aria-label={`${x.label}요일`} onClick={() => setDays(ALL.filter((y) => (y === x.id ? !on : days.includes(y))))} className={`min-h-12 rounded-xl font-semibold ${on ? 'bg-accent text-black' : 'bg-raised text-sub'}`}>{x.label}</button>;
          })}</div></div>
          <TextInput type="time" label="저녁 피부 루틴" value={t.skinPm} onChange={(v) => setTime('skinPm', v)} />
        </div>
        <Button variant="primary" className="mt-6 min-h-14 w-full text-lg" onClick={() => void save(false)}><CalendarPlus size={20} />캘린더 파일 받기</Button>
        {canShare && <Button className="mt-2 w-full" onClick={() => void save(true)}><Share size={18} />공유 시트로 열기</Button>}
        <p className="mt-3 text-sm text-sub">받은 파일을 열고 캘린더에 모두 추가하면 매주 알림이 옴. 시각이나 요일을 바꿨으면 캘린더에서 이전 일정을 지우고 새 파일을 추가하기</p>
      </Section>
      <Section title="휴식 타이머">
        <Toggle label="끝날 때 소리" sub="꺼 두면 화면 색만 바뀜. 무음 스위치가 켜져 있으면 소리가 나지 않을 수 있음" checked={settings.restTimerSound} onChange={(v) => void patchSettings({ restTimerSound: v })} />
      </Section>
    </>
  );
}
