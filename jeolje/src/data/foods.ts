import type { Food } from '@/types';

// 끼니 프리셋. 단백질과 칼로리는 명세값, 탄수화물·지방은 칼로리에 맞춘 어림값이라 화면에 '대략'으로 표시한다.
export const FOOD_PRESETS: Food[] = [
  { id: 'preset-home', name: '집밥', kcal: 650, proteinG: 35, carbG: 90, fatG: 16, source: 'preset' },
  { id: 'preset-egg-yogurt', name: '계란 2개와 그릭요거트', kcal: 300, proteinG: 25, carbG: 13, fatG: 16, source: 'preset' },
  { id: 'preset-chicken', name: '닭가슴살 100g', servingG: 100, kcal: 120, proteinG: 23, carbG: 1, fatG: 2, source: 'preset' },
  { id: 'preset-whey', name: '단백질 보충제 1스쿱', kcal: 120, proteinG: 24, carbG: 3, fatG: 1, source: 'preset' },
  { id: 'preset-hoedeopbap', name: '회덮밥', kcal: 600, proteinG: 30, carbG: 90, fatG: 13, source: 'preset' },
  { id: 'preset-gukbap', name: '국밥', kcal: 750, proteinG: 35, carbG: 90, fatG: 27, source: 'preset' },
  { id: 'preset-jeyuk', name: '제육덮밥', kcal: 850, proteinG: 30, carbG: 115, fatG: 30, source: 'preset' },
  { id: 'preset-fried-chicken', name: '치킨 반 마리', kcal: 900, proteinG: 55, carbG: 40, fatG: 57, source: 'preset' },
  { id: 'preset-ramen', name: '라면 1개', kcal: 500, proteinG: 10, carbG: 79, fatG: 16, source: 'preset' },
];
/** 저녁 단백질이 20g 넘게 모자랄 때 하나만 제안한다. */
export const PROTEIN_FIXES = ['preset-whey', 'preset-chicken', 'preset-egg-yogurt'];
