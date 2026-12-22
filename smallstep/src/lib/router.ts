import { useSyncExternalStore } from 'react';

export const TAB_IDS = ['today', 'practice', 'signal', 'polish', 'journal'] as const;
export type TabId = (typeof TAB_IDS)[number];

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** 주소는 #/탭 또는 #/practice/연습ID. 새로고침과 뒤로 가기가 그대로 통한다. */
export function useRoute(): { tab: TabId; param: string | null } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [tab, param] = hash.replace(/^#\/?/, '').split('/');
  return {
    tab: TAB_IDS.find((id) => id === tab) ?? 'today',
    param: param || null,
  };
}

export const hrefFor = (tab: TabId, param?: string) => `#/${tab}${param ? `/${param}` : ''}`;

export function navigate(tab: TabId, param?: string): void {
  window.location.hash = hrefFor(tab, param);
}
