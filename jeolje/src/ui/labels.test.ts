import { expect, it } from 'vitest';
import { josa } from './labels';

it('받침에 맞는 조사를 붙인다', () => {
  expect(['집밥', '치킨 반 마리', '닭가슴살 1팩 (100g)', 'D', 'A, B, C'].map((w) => josa(w, '을/를'))).toEqual(['집밥을', '치킨 반 마리를', '닭가슴살 1팩 (100g)을', 'D를', 'A, B, C를']);
  expect(['집밥', '치킨 반 마리', '보충제 1스쿱', '비빔면 1', '쌀'].map((w) => josa(w, '으로/로'))).toEqual(['집밥으로', '치킨 반 마리로', '보충제 1스쿱으로', '비빔면 1로', '쌀로']);
});
