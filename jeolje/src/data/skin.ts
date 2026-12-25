export interface Otc { name: string; sale: '일반약' | '처방전 필수'; use: string; note?: string }
export const OTC: Otc[] = [
  { name: '벤조일퍼옥사이드', sale: '일반약', use: '붉은 트러블', note: '옷과 수건이 탈색될 수 있음' },
  { name: '살리실산 2%', sale: '일반약', use: '블랙헤드와 모공', note: '근거가 약한 편' },
  { name: '아젤라산', sale: '일반약', use: '트러블과 자국' },
  { name: '아다팔렌, 트레티노인', sale: '처방전 필수', use: '트러블의 기본 치료', note: '피부과에서 처방받아야 함' },
];
/** 명세 10장에 적힌 링크만 쓴다. */
export const SKIN_LINKS = [
  { label: '효과까지 걸리는 시간: 미국피부과학회', url: 'https://www.aad.org/public/diseases/acne/derm-treat/treat' },
  { label: '기본 치료: 여드름 진료 지침', url: 'https://www.aafp.org/pubs/afp/issues/2025/1100/practice-guidelines-acne-management.html' },
  { label: '구입 구분: 약국 복약지도 자료', url: 'https://www.dailypharm.com/user/news/99308' },
];
