import { ChartNoAxesColumn, House, Menu, NotebookPen, Share2 } from 'lucide-react';
import { go } from '@/state/router';

const TABS = [
  { id: 'home', label: '홈', Icon: House },
  { id: 'record', label: '기록', Icon: NotebookPen },
  { id: 'stats', label: '통계', Icon: ChartNoAxesColumn },
  { id: 'social', label: '소셜', Icon: Share2 },
  { id: 'menu', label: '메뉴', Icon: Menu },
];

export function TabBar({ active }: { active: string }) {
  return (
    <nav aria-label="하단 탭" className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[430px] border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
      {TABS.map(({ id, label, Icon }) => (
        <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => { go(id); window.scrollTo(0, 0); }}
          className={`flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold ${active === id ? 'text-accent' : 'text-sub'}`}>
          <Icon size={24} strokeWidth={active === id ? 2.4 : 1.9} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  );
}
