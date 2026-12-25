import { useEffect, useMemo, useState } from 'react';
import { reviewWeek } from '@/domain/review';
import { useCalc } from './derived';

/** 지금 점검할 주. 일요일 저녁 6시가 되면 화면을 열어 둔 채로도 나타난다. */
export function useReviewWeek() {
  const d = useCalc();
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const tick = () => setHour(new Date().getHours());
    const t = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return useMemo(() => reviewWeek(d, hour), [d, hour]);
}
