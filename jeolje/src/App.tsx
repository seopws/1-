import { lazy, Suspense, useState } from 'react';
import { TabBar } from './components/TabBar';
import { ToastHost } from './components/toast';
import { EmergencyScreen } from './components/Safety';
import { ScreenTitle } from './components/ui';
import { UpdatePrompt } from './components/UpdatePrompt';
import { acceptBrowser, browserAccepted } from './db/storage';
import { Home } from './screens/home/Home';
import { ReviewScreen } from './screens/home/Review';
import { InstallGuide } from './screens/InstallGuide';
import { Menu } from './screens/menu/Menu';
import { Onboarding } from './screens/Onboarding';
import { RecordScreen } from './screens/record/RecordScreen';
import { Social } from './screens/social/Social';
import { WorkoutSummary } from './screens/workout/Summary';
import { WorkoutScreen } from './screens/workout/WorkoutScreen';
import { AppProvider } from './state/app';
import { isIOS, isStandalone } from './state/platform';
import { useRoute } from './state/router';
import { usePhaseSnapshot } from './state/snapshot';

const StatsScreen = lazy(() => import('./screens/stats/StatsScreen'));
const ReportScreen = lazy(() => import('./screens/stats/Report'));

export function App() {
  const [ok, setOk] = useState(() => !isIOS() || isStandalone() || browserAccepted());
  if (!ok) return <InstallGuide onContinue={() => { acceptBrowser(); setOk(true); }} />;
  return (
    <>
      <AppProvider loading={<div className="min-h-dvh" />} onboarding={<Onboarding />}><Shell /></AppProvider>
      <ToastHost />
    </>
  );
}

function Shell() {
  const [tab = 'home', sub, id] = useRoute();
  usePhaseSnapshot();
  if (tab === 'workout') return <main className="mx-auto min-h-dvh max-w-[430px] pt-[env(safe-area-inset-top)]"><WorkoutScreen /><EmergencyScreen /></main>;
  return (
    <div className="mx-auto min-h-dvh max-w-[430px] pt-[env(safe-area-inset-top)] pb-[calc(64px+env(safe-area-inset-bottom))]">
      <UpdatePrompt />
      <main>
        {tab === 'menu' ? <Menu sub={sub} />
          : tab === 'record' && sub === 'summary' && id ? <WorkoutSummary key={id} id={id} />
            : tab === 'record' ? <RecordScreen area={sub} />
              : tab === 'stats' && sub === 'report' ? <Suspense fallback={null}><ReportScreen ym={id} /></Suspense>
              : tab === 'stats' ? <Suspense fallback={<ScreenTitle title="통계" sub="몸 변화" />}><StatsScreen /></Suspense>
                : tab === 'social' ? <Social />
                  : sub === 'review' ? <ReviewScreen /> : <Home />}
      </main>
      <TabBar active={tab} />
      <EmergencyScreen />
    </div>
  );
}
