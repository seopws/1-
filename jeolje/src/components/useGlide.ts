import { useEffect, useRef, useState } from 'react';

/** 목표가 바뀔 때마다 지금 보이는 값에서 목표까지 부드럽게 움직인다. */
export function useGlide(target: number, initial = target, ms = 1000) {
  const [v, setV] = useState(initial);
  const cur = useRef(initial);
  useEffect(() => {
    const from = cur.current;
    const put = (x: number) => { cur.current = x; setV(x); };
    if (from === target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { put(target); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      put(k >= 1 ? target : from + (target - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
