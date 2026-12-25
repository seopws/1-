/** 모든 날짜는 기기 현지 시간 기준 'YYYY-MM-DD' 문자열이다. UTC 변환을 거치지 않는다. */
export type ISODate = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISO(now);
}

const parts = (iso: ISODate) => iso.split('-').map(Number) as [number, number, number];

/** 현지 시간 정오. 서머타임 경계에서도 날짜가 바뀌지 않는다. */
export function fromISO(iso: ISODate): Date {
  const [y, m, d] = parts(iso);
  return new Date(y, m - 1, d, 12);
}

/** 달력 날짜만으로 센 일련번호. 시간대의 영향을 받지 않는다. */
function serial(iso: ISODate): number {
  const [y, m, d] = parts(iso);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** b − a (일) */
export function diffDays(a: ISODate, b: ISODate): number {
  return serial(b) - serial(a);
}

/** 월=0 … 일=6 */
export function weekday(iso: ISODate): number {
  return (fromISO(iso).getDay() + 6) % 7;
}

export function mondayOf(iso: ISODate): ISODate {
  return addDays(iso, -weekday(iso));
}

export const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일'] as const;

export function formatKo(iso: ISODate, withWeekday = true): string {
  const [, m, d] = parts(iso);
  return `${m}월 ${d}일${withWeekday ? ` (${WEEKDAY_KO[weekday(iso)]})` : ''}`;
}

export function formatShort(iso: ISODate): string {
  const [y, m, d] = parts(iso);
  return `${String(y).slice(2)}.${m}.${d}`;
}

export const inRange = (d: ISODate, from: ISODate, to: ISODate) => d >= from && d <= to;

export function range(from: ISODate, to: ISODate): ISODate[] {
  const n = diffDays(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

export const monthOf = (iso: ISODate) => iso.slice(0, 7);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y!, m! - 1 + n, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function lastDayOfMonth(month: string): ISODate {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}
