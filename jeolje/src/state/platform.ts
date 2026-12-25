export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let lock: WakeLockSentinel | null = null;
/** 운동 기록 화면에서 화면이 꺼지지 않게 한다. 지원하지 않으면 조용히 넘어간다. */
export async function keepAwake(on: boolean) {
  try {
    if (on && !lock && document.visibilityState === 'visible') {
      lock = (await navigator.wakeLock?.request('screen')) ?? null;
      lock?.addEventListener('release', () => { lock = null; });
    } else if (!on) {
      await lock?.release();
      lock = null;
    }
  } catch { /* 저전력 모드 등에서는 거부될 수 있다 */ }
}
