import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { savePlan, useAppData, type AppData } from './data/store';
import { addDays, todayISO } from './domain/date';
import { createPlan } from './domain/defaults';
import { avgWeight } from './domain/nutrition';
import { phaseWeight } from './domain/targets';
import { Install } from './screens/Install';
import { Meals } from './screens/Meals';
import { Onboarding } from './screens/Onboarding';
import { History, Month, Records } from './screens/Records';
import { PhaseReview, WeeklyReview } from './screens/Review';
import { Roadmap } from './screens/Roadmap';
import { Settings } from './screens/Settings';
import { Skin } from './screens/Skin';
import { Today } from './screens/Today';
import { Workout } from './screens/Workout';
import { Ctx, useApp, useBuildContext, useNow, useRoute, type AppContext } from './ui/app-context';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Button, cx, Icon, Toaster, type IconName } from './ui/kit';
import { isPhone, isStandalone } from './ui/platform';
import { RestBar, useRest } from './ui/rest-timer';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: 'today', label: '오늘', icon: 'today' },
  { path: 'workout', label: '운동', icon: 'workout' },
  { path: 'meals', label: '식단', icon: 'meals' },
  { path: 'skin', label: '피부', icon: 'skin' },
  { path: 'records', label: '기록', icon: 'records' },
];
const PARENT: Record<string, string> = { settings: 'today', review: 'records', phase: 'today', month: 'records', roadmap: 'records', history: 'records' };
const SKIP_KEY = 'jeolje.browser';

export function App() {
  const [skip, setSkip] = useState(() => localStorage.getItem(SKIP_KEY) === '1');
  if (isPhone && !isStandalone() && !skip) {
    return <Install onSkip={() => { localStorage.setItem(SKIP_KEY, '1'); setSkip(true); }} />;
  }
  return <><ErrorBoundary><Main /></ErrorBoundary><Toaster /><Updater /></>;
}

function Main() {
  const data = useAppData();
  const app = useBuildContext(data, useNow());
  useEnsurePlan(data, app);
  // 첫 실행 때 저장 공간이 지워지지 않게 요청한다.
  useEffect(() => { void navigator.storage?.persist?.(); }, []);
  if (data === undefined) return null;
  if (!app) return <Onboarding today={todayISO()} />;
  return <Ctx.Provider value={app}><Shell /></Ctx.Provider>;
}

/** 새 구간에 들어섰는데 계획이 없으면 지금 체중으로 만들어 둔다. 승인 전까지 오늘 화면에 확인 안내가 뜬다. */
function useEnsurePlan(data: AppData | null | undefined, app: AppContext | null) {
  useEffect(() => {
    const phase = app?.ctx?.pos.phase;
    if (!data || !app || !phase || data.plans.some((p) => p.id === phase.id)) return;
    const weight = avgWeight(data.dailyLogs, app.today) ?? phaseWeight(data.dailyLogs, addDays(app.today, -21), app.today) ?? data.profile.startWeightKg;
    void savePlan(createPlan(phase, data.profile, weight));
  }, [data, app]);
}

function Shell() {
  const [page = 'today', arg] = useRoute();
  const tab = PARENT[page] ?? page;
  const resting = useRest() !== null;
  useEffect(() => { if (!arg) window.scrollTo(0, 0); }, [page, arg]);
  return (
    <div className="mx-auto min-h-dvh max-w-5xl md:flex">
      <nav aria-label="주요 화면" className="hidden w-44 shrink-0 md:block">
        <div className="sticky top-0 py-6 pl-5">
          <p className="px-3 pb-6 text-2xl font-extrabold">절제</p>
          {TABS.map((t) => (
            <a key={t.path} href={`#/${t.path}`} aria-current={tab === t.path ? 'page' : undefined} className={cx('flex min-h-12 items-center gap-3 rounded-xl px-3', tab === t.path ? 'bg-accent-wash font-semibold' : 'text-sub')}><Icon name={t.icon} />{t.label}</a>
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <main className={cx('safe-top mx-auto max-w-2xl space-y-3 md:pt-4', resting ? 'pb-[calc(var(--nav)+116px)]' : 'pb-[calc(var(--nav)+24px)]')}><ErrorBoundary key={`${page}/${arg ?? ''}`}><Screen page={page} arg={arg} /></ErrorBoundary></main>
        <div className="fixed inset-x-0 bottom-0 z-20 md:left-auto md:right-6 md:w-96 md:pb-6"><RestBar />
          <nav aria-label="주요 화면" className="safe-bottom border-t border-line bg-surface md:hidden">
            <ul className="grid grid-cols-5">
              {TABS.map((t) => (
                <li key={t.path}><a href={`#/${t.path}`} aria-current={tab === t.path ? 'page' : undefined} className={cx('grid min-h-14 place-items-center content-center text-sm', tab === t.path ? 'font-semibold text-accent' : 'text-sub')}><Icon name={t.icon} />{t.label}</a></li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </div>
  );
}

function Screen({ page, arg }: { page: string; arg?: string }) {
  const { phases } = useApp().s;
  switch (page) {
    case 'workout': return <Workout />;
    case 'meals': return <Meals />;
    case 'skin': return <Skin />;
    case 'records': return <Records />;
    case 'roadmap': return <Roadmap />;
    case 'history': return <History />;
    case 'settings': return <Settings focus={arg} />;
    case 'review': return /^\d{4}-\d{2}-\d{2}$/.test(arg ?? '') ? <WeeklyReview key={arg} weekStart={arg!} /> : <Today />;
    case 'month': return /^\d{4}-\d{2}$/.test(arg ?? '') ? <Month month={arg!} /> : <Records />;
    case 'phase': {
      const phase = phases.find((p) => p.id === arg);
      return phase ? <PhaseReview key={phase.id} phase={phase} /> : <Today />;
    }
    default: return <Today />;
  }
}

/** 새 버전은 바로 적용하지 않는다. 운동 중 입력이 끊기지 않게 사용자가 누를 때 바꾼다. */
function Updater() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW();
  if (!need) return null;
  return (
    <div role="status" className="safe-top fixed inset-x-0 top-0 z-30 bg-accent-wash">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-2"><span>새 버전이 준비됐습니다.</span><Button variant="primary" onClick={() => void updateServiceWorker(true)}>적용</Button></div>
    </div>
  );
}
