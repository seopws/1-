import { useMemo, useState } from 'react';
import { Section, Segmented } from '@/components/ui';
import { MUSCLE_KO, MUSCLE_ORDER } from '@/data/muscles';
import { addDays, mondayOf } from '@/domain/date';
import { monthSummary, weekSummary, type SetSummary } from '@/domain/stats';
import { useCalc } from '@/state/derived';

type Tab = 'now' | 'week' | 'month';
const md = (d: string) => { const [, m, x] = d.split('-').map(Number); return `${m}.${x}`; };

export function SetsPanel() {
  const d = useCalc();
  const [tab, setTab] = useState<Tab>('now');
  const [picked, setPicked] = useState<number>();
  const weeks = useMemo(() => {
    const cur = mondayOf(d.today); const first = mondayOf(d.start);
    const n = Math.min(8, Math.max(1, Math.round((Date.parse(cur) - Date.parse(first)) / 6048e5) + 1));
    return Array.from({ length: n }, (_, i) => weekSummary(d, addDays(cur, -7 * (n - 1 - i))));
  }, [d]);
  const months = useMemo(() => {
    if (tab !== 'month') return [];
    const out: SetSummary[] = [];
    const [y, m] = d.today.split('-').map(Number);
    for (let k = 5; k >= 0; k--) {
      const ym = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      if (ym >= mondayOf(d.start).slice(0, 7)) out.push(monthSummary(d, ym));
    }
    return out;
  }, [d, tab]);
  const list = tab === 'month' ? months : weeks;
  const i = tab === 'now' || picked == null || picked >= list.length ? list.length - 1 : picked;
  const s = list[i];
  const name = (x: SetSummary) => (tab === 'month' ? `${Number(addDays(x.from, 3).slice(5, 7))}월` : md(x.from));
  return (
    <Section title="부위별 세트">
      <Segmented label="기간" value={tab} onChange={(t) => { setTab(t); setPicked(undefined); }} options={[{ value: 'now', label: '이번 주에' }, { value: 'week', label: '주별' }, { value: 'month', label: '월별' }]} />
      {tab !== 'now' && list.length > 0 && <Columns items={list.map((x) => ({ label: name(x), value: x.doneTotal }))} picked={i} onPick={setPicked} />}
      {s && (
        <>
          <p className="num mt-4 text-[15px] text-sub">{md(s.from)}~{md(s.to)} 직접 세트 {s.doneTotal}{s.planTotal ? ` / 계획 ${s.planTotal}` : ''}</p>
          <SetBars s={s} />
        </>
      )}
    </Section>
  );
}

export function SetBars({ s }: { s: SetSummary }) {
  return (
    <ul className="mt-2">
      {MUSCLE_ORDER.filter((m) => s.plan[m]?.direct || s.done[m]?.direct).map((m) => {
        const done = s.done[m]?.direct ?? 0; const plan = s.plan[m]?.direct ?? 0;
        return (
          <li key={m} className="num grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 py-2">
            <span>{MUSCLE_KO[m]}</span>
            <span className="h-2 overflow-hidden rounded-r bg-line"><span className="block h-full rounded-r bg-accent" style={{ width: `${plan ? Math.min(100, (done / plan) * 100) : 100}%` }} /></span>
            <span className="text-right"><b>{done}</b><span className="text-sm text-sub"> / {plan}</span></span>
          </li>
        );
      })}
    </ul>
  );
}

/** 세트 합계 기둥. 기둥을 누르면 그 기간의 부위별 값을 보여준다. */
function Columns({ items, picked, onPick }: { items: { label: string; value: number }[]; picked: number; onPick: (i: number) => void }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return (
    <div className="mt-4 flex h-36 items-end">
      {items.map((x, i) => (
        <button key={i} type="button" aria-pressed={i === picked} aria-label={`${x.label}, ${x.value}세트`} onClick={() => onPick(i)} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          <span className={`num text-sm ${i === picked ? 'font-bold' : 'text-sub'}`}>{x.value}</span>
          <span className="mt-1 flex w-full justify-center border-b border-line"><span className={`w-6 max-w-[70%] rounded-t ${i === picked ? 'bg-accent' : 'bg-[#48484e]'}`} style={{ height: `${(x.value / max) * 84}px` }} /></span>
          <span className={`num mt-1.5 mb-1 text-sm ${i === picked ? '' : 'text-sub'}`}>{x.label}</span>
        </button>
      ))}
    </div>
  );
}
