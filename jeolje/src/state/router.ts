import { useSyncExternalStore } from 'react';

// 정적 호스팅 어디서나 동작하도록 해시 경로를 쓴다. 예: #/menu/roadmap
const read = () => window.location.hash.replace(/^#\/?/, '') || 'home';
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, read).split('/').filter(Boolean);
}

export function go(path: string, replace = false) {
  const hash = `#/${path}`;
  if (window.location.hash === hash) return;
  if (replace) window.location.replace(hash);
  else window.location.hash = hash;
}
