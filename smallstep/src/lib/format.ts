const pad = (value: number) => String(value).padStart(2, '0');

/** 기기 시간대 기준 YYYY-MM-DD */
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const parseDate = (date: string) => new Date(`${date}T00:00:00`);

const dayFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
const weekdayFormat = new Intl.DateTimeFormat('ko-KR', { weekday: 'narrow' });
const momentFormat = new Intl.DateTimeFormat('ko-KR', {
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export const formatDay = (date: string) => dayFormat.format(parseDate(date));
export const formatWeekday = (date: string) => weekdayFormat.format(parseDate(date));
export const formatMoment = (iso: string) => momentFormat.format(new Date(iso));
