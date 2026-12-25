import { useMemo } from 'react';
import { addDays } from '@/domain/date';
import { forecast, measureWeeks, METRIC_KO, testSeries, type Forecast, type ForecastInput, type Metric } from '@/domain/forecast';
import { groupBy, mean } from '@/domain/group';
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

/** 측정 시점별 예상 범위. 측정값이 들어오면 실제 속도로 보정된다. */
export function useForecasts(): Record<Metric, Forecast> {
  const d = useApp();
  return useMemo(() => {
    const p0 = d.phases[0];
    const weightAt = measureWeeks(d.phases).flatMap((w) => {
      const v = mean(d.daily.filter((x) => x.weightKg && x.date >= w && x.date <= addDays(w, 6)).map((x) => x.weightKg!));
      return v == null ? [] : [{ date: w, value: v }];
    });
    const input: ForecastInput = {
      phases: d.phases,
      start: { weight: startWeight(d), bench: p0.baseKg.bench, squat: p0.baseKg.squat, incline8: d.exerciseBy.get('incline_bench')?.startKg ?? 45, pullup: p0.pullupMax },
      measured: { weight: weightAt, bench: testSeries(d.maxTests, 'benchKg'), squat: testSeries(d.maxTests, 'squatKg'), incline8: testSeries(d.maxTests, 'incline8Kg'), pullup: testSeries(d.maxTests, 'pullupReps') },
    };
    return Object.fromEntries((Object.keys(METRIC_KO) as Metric[]).map((m) => [m, forecast(m, input)])) as Record<Metric, Forecast>;
  }, [d]);
}
/** 시작 첫 주의 첫 체중 기록, 없으면 온보딩 체중 */
export const startWeight = (d: Pick<AppData, 'daily' | 'profile' | 'start'>) => d.daily.find((x) => x.weightKg && x.date >= d.start && x.date <= addDays(d.start, 6))?.weightKg ?? d.profile.weightKg;
