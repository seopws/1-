import type { RoutineItem } from '@/types';

export interface Cardio { type: 'run' | 'stairs'; min: number; max: number }
export interface Routine { id: string; name: string; focus: string; items: RoutineItem[]; cardio?: Cardio }

const main = (exerciseId: string): RoutineItem => ({ exerciseId, sets: 4, reps: 5, role: 'main' });
const second = (exerciseId: string, sets: number, reps: number): RoutineItem => ({ exerciseId, sets, reps, role: 'second' });
const a = (exerciseId: string, sets: number, reps: number, o: Partial<RoutineItem> = {}): RoutineItem => ({ exerciseId, sets, reps, role: 'accessory', ...o });
const P = { priority: true };

export const ROUTINES: Routine[] = [
  { id: 'LEG1', name: 'LEG 1', focus: '하체, 측면 어깨', items: [main('squat'), a('romanian_deadlift', 3, 8), a('leg_extension', 3, 12), a('leg_curl', 3, 12), a('side_lateral', 4, 15)] },
  { id: 'PUSH1', name: 'PUSH 1', focus: '가슴, 윗가슴, 삼두', cardio: { type: 'stairs', min: 20, max: 20 }, items: [main('bench'), a('incline_smith', 4, 8), a('fly_machine', 2, 12), a('overhead_press', 3, 8), a('cable_pushdown', 4, 12)] },
  { id: 'PULL1', name: 'PULL 1', focus: '등, 이두', cardio: { type: 'run', min: 25, max: 30 }, items: [main('pullup'), a('barbell_row', 3, 8), a('arm_pulldown', 3, 12), a('rear_delt_fly', 3, 15), a('ez_curl', 4, 10)] },
  { id: 'LEG2', name: 'LEG 2', focus: '하체, 어깨', items: [second('squat', 4, 6), a('bulgarian_split_squat', 3, 10), a('leg_curl', 3, 12), a('inner_thigh', 2, 15), a('outer_thigh', 2, 15), a('seated_shoulder_press', 3, 10), a('side_lateral', 4, 15)] },
  { id: 'PUSH2', name: 'PUSH 2', focus: '윗가슴, 측면 어깨, 삼두', cardio: { type: 'stairs', min: 20, max: 20 }, items: [a('incline_bench', 4, 8), second('bench', 3, 8), a('incline_dumbbell', 3, 10), a('side_lateral', 4, 15), a('lying_triceps', 4, 10)] },
  { id: 'PULL2', name: 'PULL 2', focus: '등, 팔, 복근', cardio: { type: 'run', min: 35, max: 45 }, items: [a('lat_pulldown', 3, 10), a('seated_row', 3, 10), { exerciseId: 'pullup', sets: 3, reps: 4, role: 'half' }, a('hammer_curl', 4, 12), a('hanging_leg_raise', 3, 12), a('dumbbell_curl', 2, 12, { group: 'arm', fromWeek: 3 }), a('cable_pushdown', 2, 12, { group: 'arm', fromWeek: 3 })] },
  { id: 'PUSHPULL', name: 'PUSH 2 + PULL 2', focus: '윗가슴, 등, 팔', cardio: { type: 'stairs', min: 20, max: 20 }, items: [a('incline_bench', 4, 8), a('lat_pulldown', 3, 10), a('incline_dumbbell', 3, 10), a('seated_row', 3, 10), a('side_lateral', 4, 15), a('hammer_curl', 3, 12), a('lying_triceps', 3, 12)] },
  { id: 'FULLA', name: 'FULL A', focus: '하체, 윗가슴, 등', items: [main('squat'), a('incline_bench', 4, 8, P), a('barbell_row', 3, 8, P), a('leg_curl', 3, 12), a('side_lateral', 4, 15)] },
  { id: 'FULLB', name: 'FULL B', focus: '가슴, 광배, 팔', items: [main('bench'), main('pullup'), a('overhead_press', 3, 8), a('romanian_deadlift', 3, 8), a('ez_curl', 3, 10, { group: 'arm', ...P }), a('cable_pushdown', 3, 12, { group: 'arm', ...P })] },
  { id: 'FULLC', name: 'FULL C', focus: '하체, 가슴, 팔', items: [second('squat', 4, 6), second('bench', 3, 8), a('incline_dumbbell', 3, 10, P), a('lat_pulldown', 3, 10, P), a('side_lateral', 4, 15), a('hammer_curl', 2, 12, { group: 'arm' }), a('lying_triceps', 2, 12, { group: 'arm' })] },
  { id: 'PLUS', name: 'PLUS', focus: '윗가슴, 하체, 팔', items: [a('incline_smith', 4, 8, P), a('bulgarian_split_squat', 3, 10), a('seated_row', 3, 10), a('arm_pulldown', 3, 12), a('side_lateral', 4, 15), a('dumbbell_curl', 3, 12, { group: 'arm', ...P }), a('cable_pushdown', 3, 12, { group: 'arm', ...P })] },
];
export const routineById = (id: string) => ROUTINES.find((r) => r.id === id);
export const routineItems = (id: string, overrides?: Record<string, RoutineItem[]>) => overrides?.[id] ?? routineById(id)?.items ?? [];

/** 방학 주간 배치(월~일). null은 REST */
export const VACATION_WEEK: Record<5 | 6, (string | null)[]> = {
  6: ['LEG1', 'PUSH1', 'PULL1', 'LEG2', 'PUSH2', 'PULL2', null],
  5: ['LEG1', 'PUSH1', 'PULL1', 'LEG2', 'PUSHPULL', null, null],
};
export const SEQUENCE = ['FULLA', 'FULLB', 'FULLC', 'PLUS'];

/** 참고용 주간 세트 목표(윗가슴, 가슴 전체, 측면 어깨, 등 전체, 이두, 삼두, 허벅지 앞, 허벅지 뒤) */
export const SET_GUIDE = {
  vacation: { label: '방학', chest_upper: '11', chest: '20', delt_side: '12', back: '21', biceps: '8~10', triceps: '8~10', quads: '14', hamstrings: '9' },
  semester3: { label: '학기 3회', chest_upper: '7', chest: '14', delt_side: '8', back: '11', biceps: '5', triceps: '5', quads: '8', hamstrings: '6' },
  semester4: { label: '학기 4회', chest_upper: '11', chest: '18', delt_side: '12', back: '17', biceps: '8', triceps: '8', quads: '11', hamstrings: '6' },
  semester4muscle: { label: '4회 근육 주기', chest_upper: '14', chest: '21', delt_side: '12', back: '19', biceps: '10', triceps: '10', quads: '11', hamstrings: '6' },
} as const;
