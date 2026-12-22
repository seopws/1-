import { useEffect, useState } from 'react';
import { localDate } from '../lib/format';

/** 홈 화면 앱은 며칠씩 켜져 있을 수 있어, 다시 돌아올 때 날짜를 확인한다. */
export function useToday(): string {
  const [today, setToday] = useState(localDate);
  useEffect(() => {
    const update = () => setToday(localDate());
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return today;
}
