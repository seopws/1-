import { Check, ChevronRight } from 'lucide-react';
import { ScreenTitle, Section } from '@/components/ui';
import { routineById } from '@/data/routines';
import { patchSettings, useKeys } from '@/db/storage';
import { diffDays, fmtDate, fmtShort } from '@/domain/date';
import { dayPlan } from '@/domain/schedule';
import { useCalc } from '@/state/derived';
import { go } from '@/state/router';
import { SessionPreview } from '../record/WorkoutPanel';

/** 시작 전: 남은 날과 준비할 것만 보여준다. */
export function Before() {
  const d = useCalc();
  const first = d.phases[0].startDate;
  const left = diffDays(d.today, first);
  const photos = useKeys('bodyPhotos');
  const prep = d.settings.prepDone ?? [];
  const flip = (id: string) => void patchSettings({ prepDone: prep.includes(id) ? prep.filter((x) => x !== id) : [...prep, id] });
  const plan = dayPlan(d, first);
  const items = [
    { id: 'profile', title: '내 정보와 기구 확인', sub: `${d.profile.heightCm}cm, ${d.profile.weightKg}kg, 기구 ${d.profile.equipment.length}개`, done: prep.includes('profile'), onClick: () => { if (!prep.includes('profile')) flip('profile'); go('menu/profile'); } },
    { id: 'clinic', title: '피부과 예약', sub: '첫 주에 진료받을 수 있게', done: prep.includes('clinic'), onClick: () => flip('clinic') },
    { id: 'scan', title: '인바디', sub: '다른 날 3번 재면 가장 정확함', done: d.scans.length > 0, onClick: () => go('stats') },
    { id: 'tape', title: '둘레', sub: '목, 허리, 어깨, 가슴, 팔, 허벅지', done: d.tapes.length > 0, onClick: () => go('stats') },
    { id: 'photo', title: '시작 사진', sub: '정면, 옆, 뒤', done: (photos?.length ?? 0) > 0, onClick: () => go('stats') },
  ];
  return (
    <>
      <ScreenTitle title={fmtShort(d.today)} sub="시작 전" />
      <Section>
        <p className="text-[15px] text-sub">시작까지</p>
        <p className="num text-[72px] leading-none font-bold">{left}<span className="text-3xl font-semibold text-sub">일</span></p>
        <p className="mt-3 font-semibold">{fmtDate(first)}, {d.phases[0].name} 1주차</p>
      </Section>
      <Section title="준비">
        {items.map((r) => (
          <button key={r.id} type="button" onClick={r.onClick} className="flex min-h-16 w-full items-center gap-3 border-b border-line py-2 text-left last:border-0 active:opacity-60">
            <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${r.done ? 'border-accent bg-accent text-black' : 'border-sub'}`}>{r.done && <Check size={16} strokeWidth={3} />}</span>
            <span className="flex-1"><span className={r.done ? 'text-sub' : 'font-semibold'}>{r.title}</span><span className="num block text-sm text-sub">{r.sub}</span></span>
            {r.id !== 'clinic' && <ChevronRight size={18} className="text-sub" aria-hidden />}
          </button>
        ))}
      </Section>
      {plan.routineId && <Section title={`첫날 ${routineById(plan.routineId)?.name}`}><SessionPreview routineId={plan.routineId} date={first} /></Section>}
    </>
  );
}
