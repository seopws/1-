import { addDays, weekday, type ISODate } from './date';
import { phaseEnd } from './phases';
import type { Phase, Settings } from './types';

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const stamp = (d: ISODate, time: string) => `${d.replaceAll('-', '')}T${time.replace(':', '')}00`;
const plus = (time: string, minutes: number) => {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const t = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** RFC 5545: 한 줄은 75바이트까지 */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export interface IcsInput { phases: readonly Phase[]; alarms: Settings['alarms']; daysOf: (p: Phase) => number[]; from: ISODate; stampUtc: string }

/** 아침 루틴, 운동, 저녁 루틴. 시간대를 적지 않아 기기의 현지 시각으로 울린다. */
export function buildIcs({ phases, alarms, daysOf, from, stampUtc }: IcsInput): string {
  const end = phaseEnd(phases[phases.length - 1]!);
  const first = from > phases[0]!.startDate ? from : phases[0]!.startDate;
  const event = (uid: string, title: string, start: ISODate, time: string, minutes: number, rule: string) => [
    'BEGIN:VEVENT', `UID:${uid}@jeolje`, `DTSTAMP:${stampUtc}`, `DTSTART:${stamp(start, time)}`, `DTEND:${stamp(start, plus(time, minutes))}`,
    `RRULE:${rule}`, `SUMMARY:${title}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ];
  const until = (d: ISODate) => `UNTIL=${stamp(d, '23:59')}`;
  const workouts = phases.filter((p) => phaseEnd(p) >= first).flatMap((p) => {
    const days = daysOf(p);
    let start = p.startDate > first ? p.startDate : first;
    while (!days.includes(weekday(start))) start = addDays(start, 1);
    if (start > phaseEnd(p)) return [];
    return event(`workout-${p.id}`, `절제: 운동 (${p.name})`, start, alarms.workout, 75, `FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(',')};${until(phaseEnd(p))}`);
  });
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jeolje//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:절제',
    ...event('am', '절제: 아침 피부 루틴', first, alarms.am, 10, `FREQ=DAILY;${until(end)}`),
    ...workouts,
    ...event('pm', '절제: 저녁 피부 루틴', first, alarms.pm, 10, `FREQ=DAILY;${until(end)}`),
    'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
