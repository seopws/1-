import { Footprints, MessagesSquare, NotebookPen, PenLine, Radar, type LucideIcon } from 'lucide-react';
import { hrefFor, type TabId } from '../lib/router';

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'today', label: '오늘', icon: Footprints },
  { id: 'practice', label: '연습', icon: MessagesSquare },
  { id: 'signal', label: '시그널', icon: Radar },
  { id: 'polish', label: '다듬기', icon: PenLine },
  { id: 'journal', label: '노트', icon: NotebookPen },
];

interface TabBarProps {
  current: TabId;
  /** 진행하던 연습. 다른 탭에서 돌아오면 그 대화로, 연습 탭에서 다시 누르면 목록으로 간다. */
  openThread: string | null;
}

export function TabBar({ current, openThread }: TabBarProps) {
  return (
    <nav aria-label="주요 메뉴" className="pb-safe border-t border-line bg-card">
      <ul className="grid grid-cols-5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isCurrent = id === current;
          return (
            <li key={id}>
              <a
                href={hrefFor(id, id === 'practice' && !isCurrent && openThread ? openThread : undefined)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[12px] ${
                  isCurrent ? 'font-bold text-sage' : 'font-medium text-slate'
                }`}
              >
                <Icon size={22} strokeWidth={isCurrent ? 2.2 : 1.8} aria-hidden />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
