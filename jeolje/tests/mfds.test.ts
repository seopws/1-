import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 타입 선언이 없는 Node 스크립트
import { convert, mapHeader } from '../scripts/convert-mfds.mjs';

const read = (f: string) => ({ file: f, buf: readFileSync(new URL(`./fixtures/${f}`, import.meta.url)) });
describe('식약처 CSV 변환', () => {
  it('EUC-KR과 UTF-8-SIG를 구분하고 1인분 기준으로 바꾼다', () => {
    const { rows, report } = convert([read('mfds-euckr.csv'), read('mfds-utf8bom.csv')]);
    expect(report.map((r: { encoding: string }) => r.encoding)).toEqual(['EUC-KR', 'UTF-8-SIG']);
    const by = Object.fromEntries(rows.map((r: unknown[]) => [r[1], r]));
    expect(by['시험용 김밥, 야채']).toEqual(['T-001', '시험용 김밥, 야채', 250, 375, 60, 12.5, 10]);
    expect(by['시험용 국밥']).toEqual(['T-002', '시험용 국밥', 1000, 800, 90, 40, null]);
    expect(by['시험용 과자'].slice(2)).toEqual([30, 150, 18, 1.8, 7.5]);
    expect(rows).toHaveLength(3);
  });
  it('필요한 열이 없으면 이유를 알려준다', () => {
    expect(() => mapHeader(['a', 'b'])).toThrow('식품명');
  });
});
