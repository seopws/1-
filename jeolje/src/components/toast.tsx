import { useSyncExternalStore } from 'react';

interface Toast { id: number; text: string; undo?: () => void | Promise<void> }
let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** 아래쪽 알림. 삭제처럼 되돌릴 수 있는 동작은 undo를 함께 넘긴다. */
export function toast(text: string, undo?: () => void | Promise<void>) {
  current = { id: Date.now(), text, undo };
  clearTimeout(timer);
  timer = setTimeout(() => { current = null; emit(); }, undo ? 6000 : 2600);
  emit();
}

/** 시트가 열릴 때 지난 알림이 버튼을 가리지 않게 한다. 되돌리기가 있는 알림은 남긴다. */
export function clearToast() { if (current && !current.undo) { current = null; clearTimeout(timer); emit(); } }

export function ToastHost() {
  const t = useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => current);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] flex justify-center px-5">
      {t && (
        <div key={t.id} className="fade-in pointer-events-auto flex min-h-12 w-full max-w-[390px] items-center gap-3 rounded-xl bg-ink px-4 text-[15px] text-black">
          <span className="flex-1 py-2.5">{t.text}</span>
          {t.undo && (
            <button type="button" className="min-h-12 px-2 font-bold" onClick={() => { void t.undo?.(); current = null; clearTimeout(timer); emit(); }}>되돌리기</button>
          )}
        </div>
      )}
    </div>
  );
}
