import { useState } from 'react';
import { TabBar } from './components/TabBar';
import { ToastHost } from './components/toast';
import { ScreenTitle } from './components/ui';
import { UpdatePrompt } from './components/UpdatePrompt';
import { acceptBrowser, browserAccepted } from './db/storage';
import { InstallGuide } from './screens/InstallGuide';
import { Menu } from './screens/menu/Menu';
import { Onboarding } from './screens/Onboarding';
import { AppProvider } from './state/app';
import { isIOS, isStandalone } from './state/platform';
import { useRoute } from './state/router';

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
  const [tab = 'home', sub] = useRoute();
  return (
    <div className="mx-auto min-h-dvh max-w-[430px] pt-[env(safe-area-inset-top)] pb-[calc(64px+env(safe-area-inset-bottom))]">
      <UpdatePrompt />
      <main>
        {tab === 'menu' ? <Menu sub={sub} /> : <ScreenTitle title="홈" />}
      </main>
      <TabBar active={tab} />
    </div>
  );
}
