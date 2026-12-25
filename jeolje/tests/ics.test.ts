import { describe, expect, it } from 'vitest';
import { buildIcs, firstDay, fold, type IcsEvent } from '@/domain/ics';

const base: IcsEvent = { uid: 'w@app', title: '운동', time: '18:00', days: ['MO', 'WE', 'FR'], from: '2026-12-29', until: '2028-02-20', minutes: 75 };
const now = new Date('2026-12-28T00:00:00Z');
const unfold = (s: string) => s.replace(/\r\n /g, '').split('\r\n');

describe('캘린더 알림', () => {
  it('시간대, 반복, 알림을 모두 담는다', () => {
    const l = unfold(buildIcs([base], now));
    expect(l).toContain('TZID:Asia/Seoul');
    // 12-29는 화요일이라 첫 일정은 수요일
    expect(l).toContain('DTSTART;TZID=Asia/Seoul:20261230T180000');
    expect(l).toContain('DTEND;TZID=Asia/Seoul:20261230T191500');
    expect(l).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20280220T145959Z');
    expect(l.filter((x) => x === 'BEGIN:VALARM')).toHaveLength(1);
    expect(l).toContain('TRIGGER:PT0M');
    expect(l[0]).toBe('BEGIN:VCALENDAR'); expect(l.at(-2)).toBe('END:VCALENDAR');
  });
  it('자정을 넘기는 일정의 끝은 다음 날', () => {
    expect(unfold(buildIcs([{ ...base, time: '23:55', minutes: 10 }], now))).toContain('DTEND;TZID=Asia/Seoul:20261231T000500');
  });
  it('요일이 없으면 일정을 만들지 않는다', () => { expect(buildIcs([{ ...base, days: [] }], now)).not.toContain('BEGIN:VEVENT'); });
  it('한 줄은 75바이트를 넘지 않고 접었다 펴면 같다', () => {
    const long = `DESCRIPTION:${'세안, 보습, 자외선차단제 '.repeat(12)}`; const f = fold(long);
    for (const x of f.split('\r\n')) expect(new TextEncoder().encode(x).length).toBeLessThanOrEqual(75);
    expect(f.replace(/\r\n /g, '')).toBe(long);
  });
  it('쉼표와 줄바꿈을 규격대로 적는다', () => { expect(unfold(buildIcs([{ ...base, note: 'a, b; c\nd' }], now))).toContain('DESCRIPTION:a\\, b\\; c\\nd'); });
  it('첫 날은 고른 요일 중 가장 빠른 날', () => { expect(firstDay('2026-12-28', ['MO'])).toBe('2026-12-28'); expect(firstDay('2026-12-28', ['SU'])).toBe('2027-01-03'); });
});
