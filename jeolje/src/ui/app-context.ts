import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { AppData } from '../data/store';
import { todayISO, type ISODate } from '../domain/date';
import { gauge, type Gauge } from '../domain/gauge';
import { timeline, weekContext, weekPlan, type ProgramState, type Timeline, type WeekContext, type WeekPlan } from '../domain/program';

export interface AppContext {
  data: AppData;
  today: ISODate;
  hour: number;
  s: ProgramState;
  tl: Timeline;
  ctx: WeekContext | null;
  week: WeekPlan | null;
  gauge: Gauge;
}
export const Ctx = createContext<AppContext | null>(null);
export function useApp(): AppContext {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppContext가 없습니다');
  return c;
}

export function useBuildContext(data: AppData | null | undefined, now: Date): AppContext | null {
  const today = todayISO(now);
  const hour = now.getHours();
  return useMemo(() => {
    if (!data) return null;
    const s: ProgramState = { ...data, today };
    const tl = timeline(s);
    const ctx = weekContext(s, today, tl);
    return { data, today, hour, s, tl, ctx, week: ctx ? weekPlan(s, ctx) : null, gauge: gauge(s, data.meals) };
  }, [data, today, hour]);
}

/** 1분마다, 그리고 화면이 다시 켜질 때 시각을 새로 읽는다. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const t = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, [intervalMs]);
  return now;
}

const subscribe = (f: () => void) => {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
};
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => hash.replace(/^#\/?/, '').split('/').filter(Boolean), [hash]);
}
export const go = (path: string) => { location.hash = `#/${path}`; };
