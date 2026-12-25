import { useState } from 'react';
import { CHARGE, CHARGE_KO, DECAY, stageOf, type ChargeKey } from '../domain/gauge';
import { useApp } from './app-context';
import { Bar, Icon, Sheet } from './kit';

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** 오늘 화면 맨 위. 지금 값, 운동하면 오를 값, 이대로 자정이 되면 떨어질 값을 함께 보여준다. */
export function GaugePanel() {
  const { gauge: g, s, today } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <section className="bg-surface px-5 py-5 sm:rounded-2xl">
      <button type="button" onClick={() => setOpen(true)} className="block w-full text-left">
        <span className="flex items-center justify-between text-sub">
          <span className="font-semibold">테스토스테론 게이지</span>
          <Icon name="next" size={20} />
        </span>
        <span className="mt-1 flex items-baseline gap-3">
          <span data-testid="gauge" className="text-6xl font-extrabold leading-none">{g.level}</span>
          <span className="text-lg font-semibold">{stageOf(g.level)}</span>
        </span>
      </button>
      <div className="mt-4"><Bar label="테스토스테론 게이지" pct={g.level} ghost={g.ifWorkout ?? undefined} /></div>
      {today < s.phases[0]!.startDate ? <p className="mt-3 text-sub">시작일부터 자정마다 {DECAY} 떨어지고, 운동을 끝내면 {CHARGE.workout} 충전됩니다.</p> : <div className="mt-3 flex justify-between gap-4">
        <span>{g.ifWorkout !== null ? <>운동을 끝내면 <b className="font-extrabold">{g.ifWorkout}</b></> : '오늘 충전 완료'}</span>
        <span className="text-right text-sub">이대로 자정이 되면 <b className="font-extrabold text-ink">{g.ifStop}</b></span>
      </div>}

      <Sheet open={open} onClose={() => setOpen(false)} title="테스토스테론 게이지">
        <p className="text-sub">실제 호르몬 수치가 아니라, 운동·식사·수면 기록으로 계산하는 점수입니다. 자정마다 {DECAY} 떨어지고 그날 한 만큼 충전됩니다.</p>
        <dl className="mt-4 divide-y divide-line">
          <Row label="오늘 아침" value={String(g.morning)} />
          {g.today.map((x) => <Row key={x.key} label={CHARGE_KO[x.key]} value={signed(x.value)} />)}
          <Row label="지금" value={String(g.level)} strong />
        </dl>
        <h3 className="mt-6 font-extrabold">충전과 방전</h3>
        <dl className="divide-y divide-line">
          {(Object.keys(CHARGE) as ChargeKey[]).map((k) => <Row key={k} label={CHARGE_KO[k]} value={signed(CHARGE[k])} />)}
        </dl>
      </Sheet>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex min-h-12 items-center justify-between"><dt className={strong ? 'font-extrabold' : ''}>{label}</dt><dd className="font-semibold">{value}</dd></div>;
}
