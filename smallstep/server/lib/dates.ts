import { HttpError } from './errors.js';

const DAY_MS = 86_400_000;

const toUtc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export const dayNumber = (date: string) => Math.floor(toUtc(date) / DAY_MS);

/**
 * "오늘"은 사용자 기기의 날짜다. 서버(UTC)로 계산하면 한국에서 오전 9시에 날짜가 바뀐다.
 * 어느 시간대든 서버 날짜와 하루 넘게 차이 나지 않으므로 그 밖의 값은 거절한다.
 */
export function parseLocalDate(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const time = toUtc(value);
    const isRealDate = !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
    const today = dayNumber(new Date().toISOString().slice(0, 10));
    if (isRealDate && Math.abs(dayNumber(value) - today) <= 1) return value;
  }
  throw new HttpError(400, 'INVALID_DATE', '기기의 날짜 설정을 확인해 주세요.');
}

/** 월요일부터 일요일까지 7일 */
export function weekOf(date: string): string[] {
  const weekday = (new Date(toUtc(date)).getUTCDay() + 6) % 7;
  const monday = addDays(date, -weekday);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** 오늘 아직 안 했더라도 어제까지 이어졌다면 연속으로 본다. */
export function streakUntil(today: string, done: ReadonlySet<string>): number {
  let cursor = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (done.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}
