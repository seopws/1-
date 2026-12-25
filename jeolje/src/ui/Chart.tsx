import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addDays, diffDays, formatKo, formatShort, type ISODate } from '../domain/date';
import { Button } from './kit';

export interface ChartPoint { date: ISODate; value: number }

/** 한 줄 그래프. x축은 날짜 간격 그대로라 기록이 없는 기간도 폭으로 보인다. */
export function Chart({ title, unit, points, digits = 1, goal, range, from, to, empty }: {
  title: string; unit: string; points: readonly ChartPoint[]; digits?: number; goal?: { value: number; label: string }; range?: [number, number]; from: ISODate; to: ISODate; empty: string;
}) {
  const [table, setTable] = useState(false);
  const shown = points.filter((p) => p.date >= from && p.date <= to);
  const last = shown[shown.length - 1];
  const f = (n: number) => `${n.toFixed(digits)}${unit}`;
  if (!last) return <div className="py-4"><h3 className="font-extrabold">{title}</h3><p className="mt-1 text-sub">{empty}</p></div>;
  const data = shown.map((p) => ({ x: diffDays(from, p.date), value: p.value }));
  const values = [...shown.map((p) => p.value), ...(goal ? [goal.value] : [])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.12, digits ? 0.5 : 1);
  const span = Math.max(7, diffDays(from, to));
  const step = [1, 2, 5, 10, 20, 25, 50].find((n) => (hi - lo + pad * 2) / n <= 5) ?? 100;
  const min = range?.[0] ?? Math.max(0, Math.floor((lo - pad) / step) * step);
  const max = range?.[1] ?? Math.ceil((hi + pad) / step) * step;
  const gap = range ? (max - min) / 4 : step;
  const ticks = Array.from({ length: Math.round((max - min) / gap) + 1 }, (_, i) => min + i * gap);
  return (
    <div className="py-4">
      <div className="flex items-end justify-between gap-3">
        <div><h3 className="font-extrabold">{title}</h3><p><span className="text-2xl font-extrabold">{f(last.value)}</span> <span className="text-sm text-sub">{formatKo(last.date, false)}</span></p></div>
        <Button variant="quiet" className="-mr-4" aria-pressed={table} onClick={() => setTable(!table)}>{table ? '그래프' : '표'}</Button>
      </div>
      {table ? (
        <div className="mt-2 max-h-56 overflow-y-auto">
          <table className="w-full"><tbody>{[...shown].reverse().map((p) => <tr key={p.date} className="border-b border-line"><td className="py-2 text-sub">{formatShort(p.date)}</td><td className="py-2 text-right font-semibold">{f(p.value)}</td></tr>)}</tbody></table>
          {goal && <p className="py-2 text-sub">{goal.label} {f(goal.value)}</p>}
        </div>
      ) : (
        <div className="mt-2 h-44" role="img" aria-label={`${title}: ${f(shown[0]!.value)}에서 ${f(last.value)}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="x" type="number" domain={[0, span]} ticks={[0, Math.round(span / 2), span]} tickFormatter={(x: number) => { const [, m, d] = addDays(from, x).split('-'); return `${Number(m)}.${Number(d)}`; }}
                tick={{ fill: 'var(--sub)', fontSize: 14 }} tickLine={false} axisLine={{ stroke: 'var(--line)' }} tickMargin={6} />
              <YAxis domain={[min, max]} ticks={ticks} width={44} tick={{ fill: 'var(--sub)', fontSize: 14 }} tickLine={false} axisLine={false} />
              {goal && <ReferenceLine y={goal.value} stroke="var(--sub)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: `${goal.label} ${goal.value}${unit}`, position: 'insideTopLeft', fill: 'var(--sub)', fontSize: 14 }} />}
              <Tooltip cursor={{ stroke: 'var(--sub)', strokeWidth: 1 }} isAnimationActive={false}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as { x: number; value: number } | undefined;
                  return active && p ? <div className="rounded-lg bg-ink px-3 py-2 text-page"><b>{f(p.value)}</b> <span className="text-sm">{formatKo(addDays(from, p.x), false)}</span></div> : null;
                }} />
              <Line dataKey="value" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" isAnimationActive={false}
                dot={data.length <= 12 ? { r: 4, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 } : false}
                activeDot={{ r: 5, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
