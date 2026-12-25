import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useProfile, useRows, useSettings } from '@/db/storage';
import { logicalDate, maxDate } from '@/domain/date';
import { sortPhases } from '@/domain/roadmap';
import type {
  AppSettings, BodyScan, Cycle, DailyLog, Exercise, Food, FoodLog, MaxTest, PausePeriod, Phase, Product, Profile, SkinLog, TapeLog, WeeklyReview, WorkoutLog,
} from '@/types';

export interface AppData {
  profile: Profile; settings: AppSettings; today: string;
  /** 게이지·누적 계산이 시작되는 날: 로드맵 시작일과 앱 시작일 중 늦은 날 */
  start: string;
  phases: Phase[]; cycles: Cycle[]; daily: DailyLog[]; dailyBy: Map<string, DailyLog>; pauses: PausePeriod[]; scans: BodyScan[]; tapes: TapeLog[];
  exercises: Exercise[]; exerciseBy: Map<string, Exercise>; workouts: WorkoutLog[]; maxTests: MaxTest[]; foods: Food[]; foodLogs: FoodLog[];
  skinLogs: SkinLog[]; products: Product[]; reviews: WeeklyReview[];
}
const Ctx = createContext<AppData | null>(null);
export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider 밖에서 사용함');
  return v;
};

/** 새벽 4시가 지나거나 앱으로 돌아오면 오늘 날짜를 갱신한다. */
export function useToday() {
  const [d, setD] = useState(() => logicalDate());
  useEffect(() => {
    const tick = () => setD(logicalDate());
    const t = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); window.removeEventListener('focus', tick); };
  }, []);
  return d;
}
const byDate = <T extends { date: string }>(a: T, b: T) => a.date.localeCompare(b.date);

export function AppProvider({ children, loading, onboarding }: { children: ReactNode; loading: ReactNode; onboarding: ReactNode }) {
  const today = useToday();
  const profile = useProfile();
  const settings = useSettings();
  const phases = useRows('phases'); const cycles = useRows('cycles'); const daily = useRows('daily'); const pauses = useRows('pauses');
  const scans = useRows('scans'); const tapes = useRows('tapes'); const exercises = useRows('exercises'); const workouts = useRows('workouts');
  const maxTests = useRows('maxTests'); const foods = useRows('foods'); const foodLogs = useRows('foodLogs'); const skinLogs = useRows('skinLogs');
  const products = useRows('products'); const reviews = useRows('reviews');

  const value = useMemo<AppData | null>(() => {
    if (!profile || !settings || !phases?.length || !cycles || !daily || !pauses || !scans || !tapes || !exercises || !workouts || !maxTests || !foods || !foodLogs || !skinLogs || !products || !reviews) return null;
    const ps = sortPhases(phases);
    return {
      profile, settings, today, start: maxDate(ps[0].startDate, profile.startedOn), phases: ps, cycles,
      daily: [...daily].sort(byDate), dailyBy: new Map(daily.map((d) => [d.date, d])), pauses,
      scans: [...scans].sort(byDate), tapes: [...tapes].sort(byDate), exercises, exerciseBy: new Map(exercises.map((e) => [e.id, e])),
      workouts: [...workouts].sort((a, b) => a.startedAt.localeCompare(b.startedAt)), maxTests: [...maxTests].sort(byDate), foods,
      foodLogs: [...foodLogs].sort((a, b) => a.eatenAt.localeCompare(b.eatenAt)), skinLogs: [...skinLogs].sort(byDate), products,
      reviews: [...reviews].sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate)),
    };
  }, [today, profile, settings, phases, cycles, daily, pauses, scans, tapes, exercises, workouts, maxTests, foods, foodLogs, skinLogs, products, reviews]);

  if (profile === undefined) return loading;
  if (profile === null) return onboarding;
  if (!value) return loading;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
