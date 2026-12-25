import type { CycleKind, ExerciseId, Role, TemplateId } from './types';

/** 메인 종목 처방. kg은 첫 겨울방학 표, pct는 기준값에 대한 비율 */
export interface MainRx { sets: number; reps: number; kg?: number; pct?: number }
export type WeekType = 'build' | 'recovery' | 'test' | 'light';

/** 첫 겨울방학. 8주차는 측정이라 처방이 없다. */
export const FIRST_VACATION: { type: WeekType; squat?: MainRx; bench?: MainRx; pullupTotal?: number }[] = [
  { type: 'build', squat: { kg: 60, sets: 4, reps: 5 }, bench: { kg: 60, sets: 4, reps: 5 }, pullupTotal: 25 },
  { type: 'build', squat: { kg: 62.5, sets: 4, reps: 5 }, bench: { kg: 62.5, sets: 4, reps: 5 }, pullupTotal: 28 },
  { type: 'build', squat: { kg: 65, sets: 4, reps: 4 }, bench: { kg: 65, sets: 4, reps: 4 }, pullupTotal: 32 },
  { type: 'build', squat: { kg: 70, sets: 4, reps: 3 }, bench: { kg: 67.5, sets: 4, reps: 3 }, pullupTotal: 36 },
  { type: 'recovery', squat: { kg: 55, sets: 3, reps: 5 }, bench: { kg: 52.5, sets: 3, reps: 5 }, pullupTotal: 18 },
  { type: 'build', squat: { kg: 75, sets: 4, reps: 3 }, bench: { kg: 70, sets: 4, reps: 3 }, pullupTotal: 40 },
  { type: 'build', squat: { kg: 80, sets: 3, reps: 2 }, bench: { kg: 75, sets: 3, reps: 2 }, pullupTotal: 44 },
  { type: 'test' },
];

/** 2027년 여름과 다음 겨울방학. 스쿼트와 벤치프레스가 같다. */
export const LATER_VACATION: { type: WeekType; rx?: MainRx }[] = [
  { type: 'build', rx: { pct: 77.5, sets: 4, reps: 5 } },
  { type: 'build', rx: { pct: 80, sets: 4, reps: 5 } },
  { type: 'build', rx: { pct: 82.5, sets: 4, reps: 4 } },
  { type: 'build', rx: { pct: 85, sets: 4, reps: 3 } },
  { type: 'recovery', rx: { pct: 70, sets: 3, reps: 5 } },
  { type: 'build', rx: { pct: 87.5, sets: 4, reps: 3 } },
  { type: 'build', rx: { pct: 92.5, sets: 3, reps: 2 } },
  { type: 'test' },
];

export const LIGHT_RX: MainRx = { pct: 65, sets: 3, reps: 5 };

export const CYCLE_TABLE: Record<CycleKind, { type: WeekType; rx?: MainRx }[]> = {
  muscle: [
    { type: 'build', rx: { pct: 70, sets: 4, reps: 8 } },
    { type: 'build', rx: { pct: 72.5, sets: 4, reps: 7 } },
    { type: 'build', rx: { pct: 75, sets: 4, reps: 6 } },
    { type: 'recovery', rx: LIGHT_RX },
  ],
  strength: [
    { type: 'build', rx: { pct: 77.5, sets: 4, reps: 5 } },
    { type: 'build', rx: { pct: 80, sets: 4, reps: 4 } },
    { type: 'build', rx: { pct: 85, sets: 4, reps: 3 } },
    { type: 'recovery', rx: LIGHT_RX },
  ],
  final: [
    { type: 'build', rx: { pct: 77.5, sets: 4, reps: 5 } },
    { type: 'build', rx: { pct: 82.5, sets: 4, reps: 3 } },
    { type: 'recovery', rx: LIGHT_RX },
    { type: 'test' },
  ],
};

/**
 * kind: 'table'   주차표나 주기표를 따르는 메인 종목
 *       'ofMain'  그 주 메인 중량의 비율 (2.5kg 내림)
 *       'ofBase'  기준값의 비율 (가장 가까운 2.5kg)
 *       'total'   총 반복을 나눠 채우는 풀업
 *       'halfMax' 최대 반복의 절반씩
 */
export interface TemplateItem {
  ex: ExerciseId;
  sets: number;
  reps: number;
  role: Role;
  load?: { kind: 'table' | 'ofMain' | 'ofBase' | 'total' | 'halfMax'; pct?: number };
  /** 같은 글자끼리 번갈아 하고 쉰다 */
  superset?: string;
  /** 근육 주기에 한 세트 더 한다 */
  growth?: boolean;
  /** 3주차부터 */
  fromWeek?: number;
}

export interface Template {
  id: TemplateId;
  name: string;
  short: string;
  /** 하루를 못 했을 때 빼는 순서. 작을수록 먼저 뺀다. */
  dropRank: number;
  cardio?: { type: 'run' | 'stairs'; min: number; max: number; note: string };
  items: TemplateItem[];
}

const a = (ex: ExerciseId, sets: number, reps: number, extra: Partial<TemplateItem> = {}): TemplateItem => ({ ex, sets, reps, role: 'accessory', ...extra });
const main = (ex: ExerciseId): TemplateItem => ({ ex, sets: 4, reps: 5, role: 'main', load: { kind: 'table' } });

const LATERAL = a('lateralRaise', 4, 15);

export const TEMPLATES: Record<TemplateId, Template> = {
  'v-legs-heavy': {
    id: 'v-legs-heavy', name: '하체 강 + 어깨', short: '하체 강', dropRank: 6,
    items: [main('squat'), a('rdl', 3, 8), a('legExtension', 3, 12), a('legCurl', 3, 12), LATERAL],
  },
  'v-push-heavy': {
    id: 'v-push-heavy', name: '푸시 강', short: '푸시 강', dropRank: 5,
    cardio: { type: 'stairs', min: 20, max: 20, note: '웨이트를 끝낸 뒤' },
    items: [main('bench'), a('inclineSmith', 4, 8), a('flyMachine', 2, 12), a('ohp', 3, 8), a('pushdown', 4, 12)],
  },
  'v-pull-heavy': {
    id: 'v-pull-heavy', name: '풀 강', short: '풀 강', dropRank: 4,
    cardio: { type: 'run', min: 25, max: 30, note: '대화 가능한 속도' },
    items: [
      { ex: 'pullup', sets: 5, reps: 5, role: 'main', load: { kind: 'total' } },
      a('barbellRow', 4, 8), a('seatedRow', 3, 10), a('rearDelt', 3, 15), a('ezCurl', 4, 10),
    ],
  },
  'v-legs-volume': {
    id: 'v-legs-volume', name: '하체 볼륨 + 어깨', short: '하체 볼륨', dropRank: 3,
    items: [
      { ex: 'squat', sets: 4, reps: 6, role: 'secondary', load: { kind: 'ofMain', pct: 80 } },
      a('bulgarian', 3, 10), a('legCurl', 3, 12), a('innerThigh', 2, 15), a('outerThigh', 2, 15), a('seatedPress', 3, 10), LATERAL,
    ],
  },
  'v-push-volume': {
    id: 'v-push-volume', name: '푸시 볼륨', short: '푸시 볼륨', dropRank: 2,
    cardio: { type: 'stairs', min: 20, max: 20, note: '웨이트를 끝낸 뒤' },
    items: [
      a('inclineBench', 4, 8),
      { ex: 'bench', sets: 3, reps: 8, role: 'secondary', load: { kind: 'ofMain', pct: 80 } },
      a('inclineDb', 3, 10), LATERAL, a('lyingExt', 4, 10),
    ],
  },
  'v-pull-volume': {
    id: 'v-pull-volume', name: '풀 볼륨', short: '풀 볼륨', dropRank: 1,
    cardio: { type: 'run', min: 35, max: 45, note: '천천히' },
    items: [
      a('latPulldown', 4, 10), a('seatedRow', 3, 10), a('armPulldown', 3, 12),
      { ex: 'pullup', sets: 3, reps: 4, role: 'accessory', load: { kind: 'halfMax' } },
      a('hammerCurl', 4, 12), a('legRaise', 3, 12),
      a('dbCurl', 2, 12, { superset: 'A', fromWeek: 3 }), a('pushdown', 2, 12, { superset: 'A', fromWeek: 3 }),
    ],
  },
  'v-upper-merged': {
    id: 'v-upper-merged', name: '상체 볼륨', short: '상체 볼륨', dropRank: 2,
    cardio: { type: 'run', min: 35, max: 45, note: '천천히' },
    items: [
      a('inclineBench', 4, 8), a('latPulldown', 4, 10), a('inclineDb', 3, 10), a('seatedRow', 3, 10), LATERAL,
      a('hammerCurl', 3, 12, { superset: 'A' }), a('lyingExt', 3, 12, { superset: 'A' }),
    ],
  },
  's-a': {
    id: 's-a', name: '전신 A', short: 'A', dropRank: 9,
    items: [main('squat'), a('inclineBench', 4, 8, { growth: true }), a('barbellRow', 3, 8, { growth: true }), a('legCurl', 3, 12), LATERAL],
  },
  's-b': {
    id: 's-b', name: '전신 B', short: 'B', dropRank: 8,
    items: [
      main('bench'), { ex: 'pullup', sets: 5, reps: 5, role: 'main', load: { kind: 'total' } }, a('ohp', 3, 8), a('rdl', 3, 8),
      a('ezCurl', 3, 10, { superset: 'A', growth: true }), a('pushdown', 3, 12, { superset: 'A', growth: true }),
    ],
  },
  's-c': {
    id: 's-c', name: '전신 C', short: 'C', dropRank: 7,
    items: [
      { ex: 'squat', sets: 4, reps: 6, role: 'secondary', load: { kind: 'ofBase', pct: 70 } },
      { ex: 'bench', sets: 3, reps: 8, role: 'secondary', load: { kind: 'ofBase', pct: 70 } },
      a('inclineDb', 3, 10, { growth: true }), a('latPulldown', 3, 10, { growth: true }), LATERAL,
      a('hammerCurl', 2, 12, { superset: 'A' }), a('lyingExt', 2, 12, { superset: 'A' }),
    ],
  },
  's-d': {
    id: 's-d', name: '보강 D', short: 'D', dropRank: 1,
    items: [
      a('inclineSmith', 4, 8, { growth: true }), a('bulgarian', 3, 10), a('seatedRow', 3, 10), a('armPulldown', 3, 12), LATERAL,
      a('dbCurl', 3, 12, { superset: 'A', growth: true }), a('pushdown', 3, 12, { superset: 'A', growth: true }),
    ],
  },
};

export const VACATION_6: TemplateId[] = ['v-legs-heavy', 'v-push-heavy', 'v-pull-heavy', 'v-legs-volume', 'v-push-volume', 'v-pull-volume'];
export const VACATION_5: TemplateId[] = ['v-legs-heavy', 'v-push-heavy', 'v-pull-heavy', 'v-legs-volume', 'v-upper-merged'];
export const SEMESTER: TemplateId[] = ['s-a', 's-b', 's-c', 's-d'];
