// 날짜 규칙: 하루는 새벽 04:00에 바뀐다. 날짜 문자열은 모두 현지 시간 기준 YYYY-MM-DD.
export const DAY_BOUNDARY_HOUR = 4;
const DAY = 86_400_000;
const WD = ['월', '화', '수', '목', '금', '토', '일'];
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

const toUtc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * DAY);
/** b - a (일) */
export const diffDays = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DAY);
/** 월=0 … 일=6 */
export const weekday = (d: string) => (new Date(toUtc(d)).getUTCDay() + 6) % 7;
export const mondayOf = (d: string) => addDays(d, -weekday(d));
export const weekdayKo = (d: string) => WD[weekday(d)];
export const maxDate = (a: string, b: string) => (a > b ? a : b);
export const minDate = (a: string, b: string) => (a < b ? a : b);

/** 기기 현지 시각을 오프셋 포함 ISO 문자열로 */
export function isoLocal(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset();
  const s = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** 새벽 4시 경계를 적용한 논리 날짜. 오프셋이 있는 문자열은 그 문자열의 벽시계 시각을 쓴다. */
export function logicalDate(input: Date | string = new Date()): string {
  const iso = typeof input === 'string' ? input : isoLocal(input);
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})/.exec(iso);
  if (!m) return iso.slice(0, 10);
  if (/Z$/.test(iso)) return logicalDate(new Date(iso));
  return Number(m[2]) < DAY_BOUNDARY_HOUR ? addDays(m[1], -1) : m[1];
}

/** 논리 날짜가 시작하는 실제 시각(그날 04:00) */
export function startOfLogicalDay(d: string): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day, DAY_BOUNDARY_HOUR);
}

export const fmtDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return `${y}년 ${m}월 ${day}일 (${weekdayKo(d)})`;
};
export const fmtShort = (d: string) => {
  const [, m, day] = d.split('-').map(Number);
  return `${m}월 ${day}일 (${weekdayKo(d)})`;
};
export const fmtHour = (d: Date) => {
  const day = isoLocal(d).slice(0, 10);
  return `${fmtDate(day)} ${d.getHours()}시`;
};
export const datesBetween = (a: string, b: string) => {
  const n = diffDays(a, b);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(a, i));
};
export const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};
