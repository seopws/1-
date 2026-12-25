import { useMemo } from 'react';
import { groupBy } from '@/domain/group';
import type { GaugeData } from '@/domain/gauge';
import { useApp, type AppData } from './app';

/** 화면 데이터를 계산 함수가 받는 모양으로 바꾼다. */
export function useCalc(): AppData & GaugeData {
  const d = useApp();
  const foodBy = useMemo(() => groupBy(d.foodLogs, (l) => l.date), [d.foodLogs]);
  return useMemo(() => ({ ...d, foodBy }), [d, foodBy]);
}
export function bodyKgAt(d: Pick<AppData, 'daily' | 'profile'>, date: string): number {
  for (let i = d.daily.length - 1; i >= 0; i--) if (d.daily[i].date <= date && d.daily[i].weightKg) return d.daily[i].weightKg!;
  return d.profile.weightKg;
}
