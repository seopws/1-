import { patchRow, remove, save, uid } from '@/db/storage';
import { addDays } from '@/domain/date';
import { isPaused, pauseEnd } from '@/domain/schedule';
import type { PausePeriod } from '@/types';

export const currentPause = (ps: PausePeriod[], today: string) => ps.find((p) => isPaused([p], today));
export const pauseUntil = (p: PausePeriod) => pauseEnd(p);
export const startPause = (today: string, reason: PausePeriod['reason']) => save('pauses', { id: uid(), startDate: today, reason });
/** 오늘부터 다시 시작한다. 오늘 멈췄다면 멈춤 자체를 지운다. */
export const endPause = (p: PausePeriod, today: string) =>
  p.startDate >= today ? remove('pauses', p.id) : patchRow('pauses', p.id, (x) => ({ ...x, endDate: addDays(today, -1) }));
