import type { MuscleId } from '@/types';

export const MUSCLE_KO: Record<MuscleId, string> = {
  chest_upper: '윗가슴', chest: '가슴', delt_front: '앞 어깨', delt_side: '측면 어깨', delt_rear: '뒤 어깨',
  biceps: '이두', triceps: '삼두', forearms: '전완', lats: '광배', traps: '등 가운데', upper_back: '등 가운데',
  abs: '복근', lower_back: '허리', glutes: '둔근', abductors: '엉덩이 옆', quads: '허벅지 앞', adductors: '허벅지 안쪽',
  hamstrings: '허벅지 뒤', calves: '종아리',
};
export const ALL_MUSCLES = Object.keys(MUSCLE_KO) as MuscleId[];

/** 근육 크기(cm³, 양쪽 합). 등 가운데는 upper_back과 traps를 합친 값이다. */
export const MUSCLE_CM3: Partial<Record<MuscleId, number>> = {
  quads: 3600, adductors: 1850, glutes: 1700, hamstrings: 1500, upper_back: 700, lower_back: 700, abductors: 650,
  triceps: 740, biceps: 570, lats: 520, chest: 400, abs: 350, delt_front: 250, delt_side: 250, delt_rear: 250, chest_upper: 180,
};
/** 계산에 쓰는 부위. traps는 upper_back을 공유하고 forearms·calves는 연결 종목이 없다. */
export const SIZED_MUSCLES = Object.keys(MUSCLE_CM3) as MuscleId[];
/** 부위별 표시 순서: 약점·목표 부위를 위로 */
export const MUSCLE_ORDER: MuscleId[] = [
  'chest_upper', 'delt_side', 'lats', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'adductors', 'abductors',
  'chest', 'upper_back', 'delt_front', 'delt_rear', 'abs', 'lower_back',
];
export const sharedMuscle = (m: MuscleId): MuscleId => (m === 'traps' ? 'upper_back' : m);
