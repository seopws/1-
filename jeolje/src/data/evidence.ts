/** 명세 14장의 링크만 쓴다. 근거를 더할 때는 확인한 링크가 없으면 url을 비워 둔다. */
export interface Evidence { what: string; text: string; url: string; after?: string }
export const EVIDENCE: Evidence[] = [
  { what: '부족분을 300kcal로, 500kcal 부족에서 근육 증가를 0으로', text: '하루 약 500kcal 부족이면 제지방 증가가 막힌다는 메타분석', url: 'https://www.pubmed.gov/34623696/' },
  { what: '단백질 계수의 1.6g/kg', text: '약 1.6g/kg을 넘으면 제지방이 더 늘지 않는다는 메타분석', url: 'https://pubmed.ncbi.nlm.nih.gov/28698222/' },
  { what: '넘친 칼로리의 저장률', text: '탄수화물과 지방을 과식했을 때의 저장 비율 연구', url: 'https://pubmed.ncbi.nlm.nih.gov/7598063/' },
  { what: '일시적 수분', text: '글리코겐 1g에 물 3g 이상이 함께 저장된다는 연구', url: 'https://www.pubmed.gov/25911631/' },
  { what: '알코올 계수', text: '운동 뒤 과음이 단백질과 함께여도 근육 합성을 24% 낮춘 연구', url: 'https://pubmed.ncbi.nlm.nih.gov/24533082/' },
  { what: '부위별 주 10세트 이상', text: '주간 세트 수와 근육 성장 검토', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9302196' },
  { what: '근육 크기 비율', text: 'MRI로 잰 상체 근육 부피', url: 'https://mobl.wordpress.ncsu.edu/files/2018/06/Holzbaur2007b.pdf', after: '팔과 어깨에 씀. 나머지 부위는 어림값' },
  { what: '실측 판정 기준 2.1kg과 2.3kg', text: '남자 운동선수를 하루 간격으로 잰 연구', url: 'https://dro.dur.ac.uk/34185', after: '생체전기저항(BIS) 측정의 최소 변화량 3.6kg과 4.0kg을 3번 평균에 맞춰 √3으로 나눈 값. 인바디 기종에 따라 다를 수 있음' },
  { what: '둘레로 추정한 체지방률', text: '미 해군 연구소의 남성용 식', url: 'https://apps.dtic.mil/sti/tr/pdf/ADA143890.pdf' },
  { what: '피로도 회복 시간', text: '실패 지점까지 하면 회복이 24~48시간 늦어진다는 연구', url: 'https://pubmed.ncbi.nlm.nih.gov/28965198/' },
  { what: '수면 7시간', text: '성인 수면 권고', url: 'https://pubmed.ncbi.nlm.nih.gov/26890214/' },
];
/** 이 앱이 쓰는 식. 명세 7장과 같은 내용을 짧게 적는다. */
export const FORMULAS: { title: string; lines: string[] }[] = [
  { title: '예상 체지방', lines: ['부족한 날: 부족한 칼로리 ÷ 7.7g, 계획한 부족분의 1.1배까지만', '넘친 날: 넘친 칼로리 × 저장률 ÷ 7.7g. 탄수화물·단백질 0.80, 지방 0.93, 모르면 0.85'] },
  { title: '예상 근육', lines: ['하루 최대 8g × 운동 계획 수행 × 단백질 × 칼로리 × 알코올 계수', '최근 7일 평균 부족이 500kcal이면 0g'] },
  { title: '일시적 수분', lines: ['계획보다 더 먹은 탄수화물 1g에 4g, 하루 100g까지. 체지방에는 넣지 않음'] },
  { title: '부위 배분', lines: ['근육 부피 × 자극 세트 ÷ (자극 세트 + 10)에 비례'] },
  { title: '예상 피로도', lines: ['1 − e^(−자극 세트 ÷ 6)에서 시작해 시간이 지나며 줄어듦. 여유 1회 이하로 했으면 더 천천히'] },
  { title: '예상 1RM', lines: ['10회 이하 세트로 계산한 Epley 식과 Brzycki 식의 평균'] },
  { title: '유지 칼로리', lines: ['Mifflin-St Jeor 식 × 방학 1.6, 학기 1.5. 4주마다 실제 체중으로 보정'] },
];
