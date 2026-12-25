import { Check } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { toast } from '@/components/toast';
import { Button, Empty, Notice, Section, SubHeader } from '@/components/ui';
import { applyReview } from '@/db/storage';
import { fmtShort, isoLocal } from '@/domain/date';
import { buildReview, decide, STALL_STEPS, type Change, type Pick } from '@/domain/review';
import { LIFT_KO } from '@/domain/training';
import { useCalc } from '@/state/derived';
import { useReviewWeek } from '@/state/review';
import { go } from '@/state/router';

const signed = (v: number, digits: number) => (Math.abs(v) < 0.5 / 10 ** digits ? '그대로' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`);

export function ReviewScreen() {
  const week = useReviewWeek();
  if (!week) return <><SubHeader title="주간 점검" onBack={() => go('home')} /><Section><Empty>지금 점검할 주가 없음. 일요일 저녁 6시부터 볼 수 있음</Empty></Section></>;
  return <Body key={week} week={week} />;
}

function Body({ week }: { week: string }) {
  const d = useCalc();
  const r = useMemo(() => buildReview(d, week), [d, week]);
  const changed = r.lifts.filter((l) => l.to !== l.heldTo);
  const items = [...changed.map((l) => l.lift), ...(r.kcal ? ['kcal' as const] : []), ...(r.deload ? ['deload' as const] : []), ...(r.skipCut ? ['skipCut' as const] : []), ...(r.offset ? ['offset' as const] : [])] as Pick[];
  const [off, setOff] = useState<Pick[]>([]);
  const [busy, setBusy] = useState(false);
  const on = (x: Pick) => !off.includes(x);
  const flip = (x: Pick) => setOff(on(x) ? [...off, x] : off.filter((y) => y !== x));
  const finish = async (approve: boolean) => {
    setBusy(true);
    const undo = await applyReview(decide(d, r, approve, new Set(items.filter(on)), isoLocal()));
    toast(!items.length ? '점검을 마침' : approve ? `승인함. ${when}부터 적용` : `보류함. ${when}도 지금 그대로`, undo);
    go('home');
  };
  // 월요일이 지난 뒤에 열면 '다음 주'가 이미 시작한 이번 주다.
  const late = d.today >= r.next;
  const when = late ? '이번 주' : '다음 주';
  const nextLift = (l: (typeof r.lifts)[number]) => r.nextPhase ? undefined : on(l.lift) || l.to === l.heldTo ? l.next : undefined;
  return (
    <>
      <SubHeader title="주간 점검" onBack={() => go('home')} />
      <Section className="!pt-2">
        <p className="num text-[15px] text-sub">{fmtShort(r.week)}~{fmtShort(r.end)}, {r.phaseName}</p>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6">
          <Stat label="7일 평균 체중" unit="kg" digits={1} c={r.weight} empty="4일 이상 필요" />
          <Stat label="붉은 트러블 평균" unit="개" digits={1} c={r.lesions} empty="기록 없음" />
          <Stat label="평균 수면" unit="시간" digits={1} c={r.sleep} empty="3일 이상 필요" />
          <div><p className="text-sm text-sub">운동</p><p className="num text-[32px] leading-tight font-bold">{r.workouts?.done ?? 0}<span className="text-lg font-normal text-sub"> / {r.workouts?.need ?? 0}회</span></p>{!!r.workouts?.extra && <p className="num text-sm text-sub">추가 {r.workouts.extra}회</p>}</div>
        </div>
        {r.food.days > 0 && <p className="num mt-5 text-[15px] text-sub">식단 {r.food.days}일 기록, 하루 평균 {Math.round(r.food.kcal!).toLocaleString()}kcal(계획 {r.food.planKcal.toLocaleString()}), 단백질 {Math.round(r.food.proteinG!)}g</p>}
      </Section>

      <Section title="중량">
        {r.lifts.map((l) => {
          const change = l.to !== l.heldTo;
          return (
            <Item key={l.lift} pick={change ? l.lift : undefined} on={on(l.lift)} onFlip={flip} title={l.name}
              value={l.from === l.to ? <>{l.to}kg</> : <>{l.from} → {change && !on(l.lift) ? l.heldTo : l.to}kg</>}
              sub={<>
                {l.did ? `${l.did.kg}kg ${l.did.sets}세트 ${l.did.ok ? '성공' : '일부 미달'}` : '메인 기록 없음'}{l.reasons.length ? `. ${[...new Set(l.reasons)].join(', ')}` : ''}
                {nextLift(l) && <span className="block font-semibold text-ink">{when} {nextLift(l)}</span>}
              </>} />
          );
        })}
        <p className="mt-3 text-sm text-sub">오른쪽 숫자는 1RM 기준값. {late ? '승인하면 남은 이번 주 운동부터 적용' : '다음 월요일부터 적용'}</p>
        {r.nextPhase && <p className="mt-1 text-[15px]">{when}부터 {r.nextPhase.name}. 그 구간의 첫 주 처방으로 시작</p>}
      </Section>

      <Section title="칼로리">
        {r.kcal ? <Item pick="kcal" on={on('kcal')} onFlip={flip} title={r.kcal.maintain ? '유지 칼로리로 바꾸기' : r.kcal.to > r.kcal.from ? '늘리기' : '줄이기'} value={<>{r.kcal.from.toLocaleString()} → {r.kcal.to.toLocaleString()}kcal</>} sub={`${r.kcal.reason}. ${fmtShort(r.kcalFrom)}부터 적용`} />
          : <p className="text-[15px]">{r.nextPhase ? '새 구간 계획을 따름' : r.lastWeek ? '계획의 마지막 주' : '그대로 유지'}{r.kcalNote ? <span className="block text-sm text-sub">{r.kcalNote}</span> : null}</p>}
      </Section>

      {(r.deload || r.skipCut || r.offset) && (
        <Section title="다른 제안">
          {r.deload && <Item pick="deload" on={on('deload')} onFlip={flip} title={`${when}를 회복 주로`} sub={`${r.deload.reasons.join(', ')}. 가볍게 한 주 보내고 이어서 하기`} />}
          {r.skipCut && <Item pick="skipCut" on={on('skipCut')} onFlip={flip} title="다음 방학은 감량 없이" sub={`학기 동안 허리가 ${r.skipCut.waist.toFixed(1)}cm만 늘었음. ${r.skipCut.phase.name}을 유지 칼로리로 진행`} />}
          {r.offset && <Item pick="offset" on={on('offset')} onFlip={flip} title="몸 변화 계산 보정" value={<>{r.offset.to > 0 ? '+' : ''}{r.offset.to}kcal</>} sub={`4주 실제 체중 ${signed(r.offset.actual, 1)}kg, 예상 ${signed(r.offset.predicted, 1)}kg. 예상 계산에만 쓰고 식단 목표는 그대로`} />}
        </Section>
      )}
      {r.stall.map((s) => <Section key={s.lift} className="!py-2"><Notice>{LIFT_KO[s.lift]} 기준값이 두 주기 동안 그대로. 다음에 해 볼 것: {STALL_STEPS[s.step]}</Notice></Section>)}

      <Section className="!pb-10">
        {items.length ? (
          <div className="flex gap-2">
            <Button className="min-h-14 flex-1" disabled={busy} onClick={() => void finish(false)}>보류</Button>
            <Button variant="primary" className="min-h-14 flex-[2] text-lg" disabled={busy || off.length === items.length} onClick={() => void finish(true)}>{off.length ? `${items.length - off.length}개 승인` : '승인'}</Button>
          </div>
        ) : <Button variant="primary" className="min-h-14 w-full text-lg" disabled={busy} onClick={() => void finish(true)}>확인</Button>}
      </Section>
    </>
  );
}

function Stat({ label, unit, digits, c, empty }: { label: string; unit: string; digits: number; c: Change; empty: string }) {
  return (
    <div>
      <p className="text-sm text-sub">{label}</p>
      {c.now == null ? <p className="mt-2 text-[15px] text-sub">{empty}</p> : <p className="num text-[32px] leading-tight font-bold">{c.now.toFixed(digits)}<span className="ml-0.5 text-lg font-normal text-sub">{unit}</span></p>}
      {c.now != null && c.before != null && <p className="num text-sm text-sub">지난주보다 {signed(c.now - c.before, digits)}</p>}
    </div>
  );
}
function Item({ pick, on, onFlip, title, value, sub }: { pick?: Pick; on?: boolean; onFlip: (p: Pick) => void; title: string; value?: ReactNode; sub?: ReactNode }) {
  const body = (
    <>
      {pick && <span aria-hidden className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 ${on ? 'border-accent bg-accent text-black' : 'border-sub'}`}>{on && <Check size={15} strokeWidth={3} />}</span>}
      <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{title}</span>{value && <span className={`num shrink-0 font-bold ${pick && on ? 'text-accent' : ''}`}>{value}</span>}</span>{sub && <span className="num mt-0.5 block text-[15px] text-sub">{sub}</span>}</span>
    </>
  );
  const cls = 'flex w-full items-start gap-3 border-b border-line py-3.5 text-left last:border-0';
  return pick ? <button type="button" role="checkbox" aria-checked={on} className={`${cls} active:opacity-60`} onClick={() => onFlip(pick)}>{body}</button> : <div className={cls}>{body}</div>;
}
