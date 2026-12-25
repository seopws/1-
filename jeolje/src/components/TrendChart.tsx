import { ChartLine, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ComposedChart, CartesianGrid, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { IconButton } from './ui';
import { addDays, diffDays, fmtDate } from '@/domain/date';
import type { Point } from '@/domain/stats';

/** line: 계산값, plan: 앞으로의 계획값, dot·ring: 실제 측정값(이어 그리지 않음), record: 기록을 이은 선 */
export interface Series { key: string; name: string; form: 'line' | 'plan' | 'dot' | 'ring' | 'record'; points: Point[] }
const ACCENT = '#ff453a'; const INK = '#f5f5f7'; const SUB = '#a1a1a8'; const LINE = '#29292d';
type Row = { x: number } & Record<string, number>;

function Key({ form }: { form: Series['form'] }) {
  return (
    <svg width="18" height="10" aria-hidden className="shrink-0">
      {form === 'dot' ? <circle cx="9" cy="5" r="4" fill={INK} />
        : form === 'ring' ? <circle cx="9" cy="5" r="3.2" fill="none" stroke={SUB} strokeWidth="2" />
          : <line x1="1" y1="5" x2="17" y2="5" stroke={ACCENT} strokeOpacity={form === 'plan' ? 0.45 : 1} strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

export function TrendChart({ label, unit, series, range, goal, digits = 1, domain, height = 200, note }: {
  label: string; unit: string; series: Series[]; range: [string, string]; goal?: { value: number; name: string }; digits?: number;
  domain?: [number, number]; height?: number; note?: string;
}) {
  const [table, setTable] = useState(false);
  const [from, to] = range;
  const span = Math.max(1, diffDays(from, to));
  const shown = useMemo(() => series.map((s) => ({ ...s, points: s.points.filter((p) => p.date >= from && p.date <= to) })).filter((s) => s.points.length), [series, from, to]);
  const rows = useMemo(() => {
    const m = new Map<number, Row>();
    for (const s of shown) for (const p of s.points) {
      const x = diffDays(from, p.date);
      if (!m.has(x)) m.set(x, { x });
      m.get(x)![s.key] = p.value;
    }
    return [...m.values()].sort((a, b) => a.x - b.x);
  }, [shown, from]);
  const f = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  const day = (x: number) => { const [, m, d] = addDays(from, x).split('-').map(Number); return `${m}.${d}`; };
  const ticks = span < 4 ? Array.from({ length: span + 1 }, (_, i) => i) : [0, Math.round(span / 3), Math.round((span * 2) / 3), span];
  const values = [...shown.flatMap((s) => s.points.map((p) => p.value)), ];
  // 목표선 글자가 축과 겹치지 않게 한 칸 여유를 둔다.
  const bounds = goal ? [...values, goal.value * 1.001, goal.value * 0.999] : values;
  const yTicks = domain ? niceTicks(domain[0], domain[1], 25) : niceTicks(Math.min(...bounds), Math.max(...bounds), digits ? 10 ** -digits * 5 : 1);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const measured = shown.some((s) => s.form === 'dot' || s.form === 'ring' || s.form === 'record');

  if (!rows.length) return <Frame label={label}><p className="py-10 text-center text-[15px] text-sub">이 기간에는 기록이 없음</p></Frame>;
  return (
    <Frame label={label} right={<IconButton label={table ? '그래프로 보기' : '표로 보기'} onClick={() => setTable(!table)}>{table ? <ChartLine size={20} className="text-sub" /> : <Table2 size={20} className="text-sub" />}</IconButton>}>
      {table ? (
        <div className="max-h-64 overflow-auto">
          <table className="num w-full text-[15px]">
            <thead><tr className="text-left text-sm text-sub"><th className="py-1.5 pr-2 font-normal">날짜</th>{shown.map((s) => <th key={s.key} className="py-1.5 pl-2 text-right font-normal">{s.name}</th>)}</tr></thead>
            <tbody>{rows.filter((r, i) => i === rows.length - 1 || r.x % 7 === 0 || (measured && shown.some((s) => s.form !== 'line' && s.form !== 'plan' && r[s.key] != null))).map((r) => (
              <tr key={r.x} className="border-t border-line"><td className="py-2 pr-2 whitespace-nowrap">{day(r.x)}</td>{shown.map((s) => <td key={s.key} className="py-2 pl-2 text-right">{r[s.key] == null ? '' : f(r[s.key])}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }} role="img" aria-label={`${label} 그래프`} className="-ml-1 touch-pan-y">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 14, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={LINE} />
              <XAxis dataKey="x" type="number" domain={[0, span]} ticks={ticks} tickFormatter={day} tick={{ fill: SUB, fontSize: 13 }} tickLine={false} axisLine={{ stroke: LINE }} interval="preserveStartEnd" padding={{ left: 6, right: 6 }} />
              <YAxis width={46} tick={{ fill: SUB, fontSize: 13 }} tickFormatter={f} tickLine={false} axisLine={false} domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} interval={0} />
              {goal && <ReferenceLine y={goal.value} stroke={SUB} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: `${goal.name} ${f(goal.value)}${unit}`, position: goal.value >= mean ? 'insideBottomRight' : 'insideTopRight', fill: SUB, fontSize: 13 }} />}
              <Tooltip isAnimationActive={false} cursor={{ stroke: SUB, strokeWidth: 1 }} content={({ active, label: x }) => {
                const r = active ? rows.find((q) => q.x === x) : undefined;
                if (!r) return null;
                return (
                  <div className="num rounded-xl border border-line bg-raised px-3 py-2 text-sm">
                    <p className="text-sub">{fmtDate(addDays(from, r.x))}</p>
                    {shown.filter((s) => r[s.key] != null).map((s) => <p key={s.key} className="mt-0.5 flex items-center gap-1.5"><Key form={s.form} /><b>{f(r[s.key])}{unit}</b><span className="text-sub">{s.name}</span></p>)}
                  </div>
                );
              }} />
              {shown.map((s) => s.form === 'dot' || s.form === 'ring'
                ? <Line key={s.key} dataKey={s.key} name={s.name} stroke="none" isAnimationActive={false} activeDot={{ r: 6, fill: s.form === 'dot' ? INK : SUB, stroke: '#000', strokeWidth: 2 }}
                    dot={s.form === 'dot' ? { r: s.points.length > 20 ? 3 : 4.5, fill: INK, stroke: '#000', strokeWidth: s.points.length > 20 ? 1 : 2 } : { r: 4, fill: '#000', stroke: SUB, strokeWidth: 2 }} />
                : <Line key={s.key} dataKey={s.key} name={s.name} type={s.form === 'record' ? 'linear' : 'monotone'} connectNulls stroke={ACCENT} strokeOpacity={s.form === 'plan' ? 0.45 : 1} strokeWidth={2} strokeLinecap="round" isAnimationActive={false}
                    dot={s.form === 'record' && s.points.length <= 20 || s.points.length === 1 ? { r: 4, fill: ACCENT, stroke: '#000', strokeWidth: 2 } : false} activeDot={{ r: 5, fill: ACCENT, stroke: '#000', strokeWidth: 2 }} />)}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {shown.length > 1 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-sub">{shown.map((s) => <span key={s.key} className="flex items-center gap-1.5"><Key form={s.form} />{s.name}</span>)}</p>}
      {note && <p className="mt-2 text-sm text-sub">{note}</p>}
    </Frame>
  );
}
/** 1·2·2.5·5 간격으로 눈금 4~5개를 만든다. minStep이 1 이상이면 정수 간격만 쓴다. */
export function niceTicks(lo: number, hi: number, minStep: number): number[] {
  const raw = Math.max((hi - lo) / 3, minStep, 1e-6);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw - 1e-9 && x >= minStep && (minStep < 1 || Number.isInteger(x)))!;
  const first = Math.floor(lo / step + 1e-9);
  const out: number[] = [];
  for (let i = first; ; i++) { out.push(Math.round(i * step * 1e6) / 1e6); if (i * step >= hi - 1e-9 && out.length > 1) return out; }
}

function Frame({ label, right, children }: { label: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-4 first:mt-0">
      <div className="flex min-h-12 items-center justify-between"><h3 className="text-base font-semibold">{label}</h3>{right}</div>
      {children}
    </div>
  );
}
