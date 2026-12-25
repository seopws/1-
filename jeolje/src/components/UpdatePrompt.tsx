import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdatePrompt() {
  const { needRefresh: [need, setNeed], updateServiceWorker } = useRegisterSW();
  if (!need) return null;
  return (
    <div className="mx-5 mt-3 flex min-h-12 items-center gap-2 rounded-xl bg-panel pl-4 text-[15px]">
      <span className="flex-1">새 버전이 있음</span>
      <button type="button" className="min-h-12 px-2 text-sub" onClick={() => setNeed(false)}>나중에</button>
      <button type="button" className="min-h-12 px-4 font-bold text-accent" onClick={() => void updateServiceWorker(true)}>적용</button>
    </div>
  );
}
