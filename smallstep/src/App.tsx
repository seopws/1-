import { useEffect, useRef, type ReactNode } from 'react';
import { AiConsent, useAiConsent } from './components/AiConsent';
import { TabBar } from './components/TabBar';
import { useKeyboardInset } from './hooks/useKeyboardInset';
import { TAB_IDS, useRoute, type TabId } from './lib/router';
import { JournalPage } from './pages/JournalPage';
import { PolishPage } from './pages/PolishPage';
import { PracticePage } from './pages/PracticePage';
import { SignalPage } from './pages/SignalPage';
import { TodayPage } from './pages/TodayPage';

const AI_TABS: ReadonlySet<TabId> = new Set(['practice', 'signal', 'polish']);

export function App() {
  const { tab, param } = useRoute();
  const keyboardOpen = useKeyboardInset();
  const [agreed, agree] = useAiConsent();

  // 한 번 연 탭은 감추기만 한다. 쓰던 초안과 대화, 스크롤 위치가 탭을 오가도 남는다.
  const visited = useRef(new Set<TabId>());
  visited.current.add(tab);
  const practiceThread = useRef<string | null>(null);
  if (tab === 'practice') practiceThread.current = param;

  const pages: Record<TabId, ReactNode> = {
    today: <TodayPage />,
    practice: <PracticePage threadId={practiceThread.current} />,
    signal: <SignalPage />,
    polish: <PolishPage />,
    journal: <JournalPage />,
  };

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('서비스 워커를 등록하지 못했습니다.', error);
    });
  }, []);

  return (
    <div className="app-shell mx-auto flex max-w-[480px] flex-col">
      <main className="pt-safe relative min-h-0 flex-1">
        {TAB_IDS.filter((id) => visited.current.has(id)).map((id) => (
          <div key={id} hidden={id !== tab} className="h-full overflow-y-auto overscroll-contain">
            {AI_TABS.has(id) && !agreed ? <AiConsent onAgree={agree} /> : pages[id]}
          </div>
        ))}
      </main>
      {!keyboardOpen && <TabBar current={tab} openThread={practiceThread.current} />}
    </div>
  );
}
