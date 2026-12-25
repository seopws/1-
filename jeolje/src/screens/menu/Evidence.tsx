import { ExternalLink } from 'lucide-react';
import { toast } from '@/components/toast';
import { Button, NumberInput, Section, SubHeader } from '@/components/ui';
import { EVIDENCE, FORMULAS } from '@/data/evidence';
import { saveProfile } from '@/db/storage';
import { fmtShort } from '@/domain/date';
import { offsetAt } from '@/domain/nutrition';
import { useApp } from '@/state/app';
import { go } from '@/state/router';

export function EvidenceScreen() {
  const { profile, today } = useApp();
  const offset = offsetAt(profile, today);
  const last = [...(profile.offsetHistory ?? [])].sort((a, b) => a.from.localeCompare(b.from)).filter((h) => h.from <= today).at(-1);
  const detect = (k: 'fat' | 'lean', v?: number) => { if (v) void saveProfile({ ...profile, detectKg: { ...profile.detectKg, [k]: v } }); };
  const reset = async () => {
    const prev = profile;
    await saveProfile({ ...profile, maintenanceOffsetKcal: 0, offsetHistory: [...(profile.offsetHistory ?? []).filter((h) => h.from !== today), { from: today, kcal: 0 }] });
    toast('보정값을 0으로 되돌림', () => saveProfile(prev));
  };
  return (
    <>
      <SubHeader title="계산 근거" onBack={() => go('menu')} />
      <Section>
        <p>연구는 여러 사람의 평균이라 내 몸에서는 다를 수 있음.</p>
        <p className="mt-2">하루 근육 8g, 부위 배분 식, 피로도 식은 연구 결과를 바탕으로 이 앱이 단순하게 만든 모형. 연구에 나온 공식이 아님.</p>
        <p className="mt-2">테스토스테론 게이지는 실제 호르몬 수치가 아니라 앱의 실천 점수.</p>
      </Section>
      <Section title="근거">
        {EVIDENCE.map((e) => (
          <div key={e.url} className="border-b border-line py-3 last:border-0">
            <p className="font-semibold">{e.what}</p>
            <a href={e.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-[15px] text-sub underline underline-offset-4"><span className="flex-1">{e.text}</span><ExternalLink size={16} className="shrink-0" /></a>
            {e.after && <p className="text-sm text-sub">{e.after}</p>}
          </div>
        ))}
      </Section>
      <Section title="계산식">
        {FORMULAS.map((f) => <div key={f.title} className="border-b border-line py-3 last:border-0"><p className="font-semibold">{f.title}</p>{f.lines.map((l) => <p key={l} className="num mt-1 text-[15px] text-sub">{l}</p>)}</div>)}
      </Section>
      <Section title="실측 판정 기준">
        <div className="grid grid-cols-2 gap-3">
          <NumberInput label="체지방" unit="kg" value={profile.detectKg.fat} onChange={(v) => detect('fat', v)} />
          <NumberInput label="제지방" unit="kg" value={profile.detectKg.lean} onChange={(v) => detect('lean', v)} />
        </div>
        <p className="mt-3 text-sm text-sub">이만큼 이상 변해야 '확인됨'으로 표시. 쓰는 인바디 기종의 오차를 알면 그 값으로 바꾸기</p>
      </Section>
      <Section title="유지 칼로리 보정">
        <p className="num text-2xl font-bold">{offset > 0 ? '+' : ''}{offset}kcal</p>
        <p className="num mt-1 text-sm text-sub">{last ? `${fmtShort(last.from)}부터 적용. ` : ''}4주마다 주간 점검에서 실제 체중으로 고침. 몸 변화 예상에만 쓰고 식단 목표에는 쓰지 않음</p>
        {offset !== 0 && <Button className="mt-3 w-full" onClick={() => void reset()}>0으로 되돌리기</Button>}
      </Section>
    </>
  );
}
