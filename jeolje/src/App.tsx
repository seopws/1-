import { useState } from 'react';
import { TabBar } from './components/TabBar';
import { ToastHost } from './components/toast';
import { ScreenTitle } from './components/ui';
import { UpdatePrompt } from './components/UpdatePrompt';
import { InstallGuide } from './screens/InstallGuide';
import { isIOS, isStandalone } from './state/platform';
import { useRoute } from './state/router';

const TITLES: Record<string, string> = { home: '홈', record: '기록', stats: '통계', social: '소셜', menu: '메뉴' };

export function App() {
  const [tab = 'home'] = useRoute();
  const [bypass, setBypass] = useState(false);
  if (isIOS() && !isStandalone() && !bypass) return <InstallGuide onContinue={() => setBypass(true)} />;
  return (
    <div className="mx-auto min-h-dvh max-w-[430px] pt-[env(safe-area-inset-top)] pb-[calc(64px+env(safe-area-inset-bottom))]">
      <UpdatePrompt />
      <ScreenTitle title={TITLES[tab] ?? '홈'} />
      <ToastHost />
      <TabBar active={tab} />
    </div>
  );
}
