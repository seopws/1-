// 캘린더 알림 파일. 웹 푸시 대신 아이폰 캘린더의 반복 일정과 알림을 쓴다.
export type IcsDay = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU';
export const ICS_DAYS: { id: IcsDay; label: string }[] = [{ id: 'MO', label: '월' }, { id: 'TU', label: '화' }, { id: 'WE', label: '수' }, { id: 'TH', label: '목' }, { id: 'FR', label: '금' }, { id: 'SA', label: '토' }, { id: 'SU', label: '일' }];
export interface IcsEvent { uid: string; title: string; note?: string; time: string; days: IcsDay[]; from: string; until: string; minutes: number }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
/** 한 줄은 75바이트까지. 한글이 잘리지 않게 글자 단위로 접는다. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = []; let cur = ''; let n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out.push(cur); cur = ' '; n = 1; }
    cur += ch; n += b;
  }
  return [...out, cur].join('\r\n');
}
const two = (n: number) => String(n).padStart(2, '0');
const local = (date: string, min: number) => `${date.replace(/-/g, '')}T${two(Math.floor(min / 60))}${two(min % 60)}00`;
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** 시작일 이후 처음 해당하는 요일. 반복 일정의 첫 날이 규칙과 어긋나지 않게 맞춘다. */
export function firstDay(from: string, days: IcsDay[]): string {
  let d = from;
  for (let i = 0; i < 7; i++) {
    if (days.includes(ICS_DAYS[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7].id)) return d;
    d = nextDay(d);
  }
  return from;
}

export function buildIcs(events: IcsEvent[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jeolje//reminders//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:절제', 'X-WR-TIMEZONE:Asia/Seoul',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
  for (const e of events) {
    if (!e.days.length) continue;
    const at = toMin(e.time); const day = firstDay(e.from, e.days);
    const end = at + e.minutes;
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${Math.floor(now.getTime() / 60_000) - 29_000_000}`, `SUMMARY:${esc(e.title)}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    lines.push(`DTSTART;TZID=Asia/Seoul:${local(day, at)}`, `DTEND;TZID=Asia/Seoul:${end >= 1440 ? local(nextDay(day), end - 1440) : local(day, end)}`);
    // UNTIL은 UTC로 적는다. 마지막 날 한국 시각 23:59:59까지.
    lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${e.days.join(',')};UNTIL=${e.until.replace(/-/g, '')}T145959Z`, 'TRANSP:TRANSPARENT');
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
