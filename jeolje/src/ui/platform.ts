import { useEffect, useState } from 'react';

const ua = navigator.userAgent;
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/.test(ua);
export const isPhone = isIOS || isAndroid;
/** 카카오톡, 네이버 같은 앱 안의 브라우저에서는 홈 화면에 추가할 수 없다. */
export const isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua);

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

interface InstallEvent extends Event { prompt: () => Promise<void> }
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e as InstallEvent;
  listeners.forEach((f) => f());
});
export function useInstallPrompt(): (() => void) | null {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  return installEvent ? () => void installEvent!.prompt() : null;
}

/** 공유 시트가 되면 공유, 안 되면 내려받기. 취소하면 false */
export async function saveFile(name: string, data: BlobPart, type: string): Promise<boolean> {
  const file = new File([data], name, { type });
  if (isPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** 운동 화면이 떠 있는 동안 화면이 꺼지지 않게 한다. 지원하지 않으면 아무 일도 하지 않는다. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => { if (live) lock = l; else void l.release(); }, () => {});
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', get);
      void lock?.release();
    };
  }, [on]);
}
