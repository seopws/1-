import { useEffect, useRef, useState } from 'react';
import { patchSettings } from '@/db/storage';
import { beep } from '@/state/sound';
import type { AppSettings } from '@/types';

export const remainingSec = (rest: NonNullable<AppSettings['rest']>, now = Date.now()) => rest.seconds - (now - Date.parse(rest.startedAt)) / 1000;
export const mmss = (s: number) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };

/** 시작 시각으로 남은 시간을 계산하므로 화면이 꺼졌다 켜져도 맞는다. */
export function useRest(rest: AppSettings['rest']) {
  const [left, setLeft] = useState(() => (rest ? remainingSec(rest) : 0));
  const rang = useRef<string | null>(null);
  useEffect(() => {
    if (!rest) return;
    const tick = () => {
      const l = remainingSec(rest);
      setLeft(l);
      // 돌아왔을 때 이미 한참 지난 알림은 울리지 않는다.
      if (l <= 0 && rang.current !== rest.startedAt) { rang.current = rest.startedAt; if (l > -2) beep(); }
    };
    tick();
    const t = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [rest]);
  return rest ? left : null;
}

export function RestBar({ rest, left }: { rest: NonNullable<AppSettings['rest']>; left: number }) {
  const over = left <= 0;
  const bump = (d: number) => patchSettings({ rest: { ...rest, seconds: Math.max(0, rest.seconds + d) } });
  const btn = `min-h-12 rounded-xl px-3 text-[15px] font-semibold ${over ? 'bg-black/15' : 'bg-raised'}`;
  return (
    <div role="timer" aria-label="휴식 타이머" className={`flex items-center gap-2 px-5 py-2 transition-colors duration-300 ${over ? 'bg-accent text-black' : 'border-b border-line'}`}>
      <div className="min-w-0 flex-1">
        <span className="num block text-[40px] leading-none font-bold">{over ? '휴식 끝' : mmss(left)}</span>
      </div>
      {!over && <button type="button" className={`${btn} num`} onClick={() => void bump(-15)}>-15초</button>}
      <button type="button" className={`${btn} num`} onClick={() => void (over ? patchSettings({ rest: { ...rest, startedAt: new Date().toISOString(), seconds: 15 } }) : bump(15))}>+15초</button>
      <button type="button" className={btn} onClick={() => void patchSettings({ rest: undefined })}>{over ? '닫기' : '건너뛰기'}</button>
    </div>
  );
}
