import type { EquipmentId, ExerciseId } from './types';

export type Muscle =
  | 'upperChest' | 'chest' | 'sideDelt' | 'frontDelt' | 'rearDelt' | 'back' | 'biceps' | 'triceps' | 'quads' | 'hams' | 'hips' | 'core';

export const MUSCLE_KO: Record<Muscle, string> = {
  upperChest: '윗가슴', chest: '가슴 전체', sideDelt: '측면 어깨', frontDelt: '앞쪽 어깨', rearDelt: '뒤쪽 어깨',
  back: '등', biceps: '이두', triceps: '삼두', quads: '허벅지 앞', hams: '허벅지 뒤', hips: '안쪽·바깥쪽 허벅지', core: '복근',
};

/** 장기 목표에서 앞세우는 부위. 세트를 줄일 때 가장 나중에 줄인다. */
export const PRIORITY: Muscle[] = ['upperChest', 'sideDelt', 'back', 'biceps', 'triceps'];

export const EQUIPMENT_KO: Record<EquipmentId, string> = {
  rack: '바벨과 스쿼트 랙', flatBench: '플랫 벤치', inclineBench: '인클라인 벤치', dumbbell: '덤벨', smith: '스미스머신',
  flyMachine: '플라이머신', dips: '딥스 기구', pullupBar: '풀업 바', latPulldown: '랫풀다운', seatedRow: '시티드로우',
  cable: '케이블 (푸시다운, 암풀다운)', shoulderPress: '숄더프레스 머신', legExtension: '레그익스텐션', legCurl: '레그컬',
  hipMachine: '이너타이·아웃타이', ezBar: '이지바', curlMachine: '머신컬',
};
export const ALL_EQUIPMENT = Object.keys(EQUIPMENT_KO) as EquipmentId[];

export interface Exercise {
  id: ExerciseId;
  name: string;
  needs: EquipmentId[];
  muscles: Muscle[];
  /** 한 번에 올리는 폭 */
  step: number;
  /** 첫 기록 전 추정 시작 중량. null이면 맨몸 */
  startKg: number | null;
  perSide?: boolean;
  /** 자동 변경과 교체 목록의 순서 */
  alternatives: ExerciseId[];
  tip?: string;
}

const e = (
  id: ExerciseId, name: string, needs: EquipmentId[], muscles: Muscle[], startKg: number | null, alternatives: ExerciseId[],
  extra: Partial<Exercise> = {},
): Exercise => ({ id, name, needs, muscles, step: 2.5, startKg, alternatives, ...extra });

const DB = { step: 2, perSide: true };
const SMITH_TIP = '스미스머신은 기구마다 바 무게가 다릅니다. 이 기구에 끼운 원판 무게만 적고, 프리웨이트 기록과 따로 봅니다.';
const INCLINE_TIP = '벤치 각도는 30도. 어깨 앞쪽에 자극이 몰리면 한 칸 낮추세요.';

const LIST: Exercise[] = [
  // 하체
  e('squat', '스쿼트', ['rack'], ['quads'], 60, ['smithSquat'], { tip: '허벅지가 바닥과 수평이 될 때까지 앉은 반복만 셉니다. 헷갈리면 폰을 옆에 세워 찍어 보세요.' }),
  e('smithSquat', '스미스머신 스쿼트', ['smith'], ['quads'], 40, ['squat', 'gobletSquat'], { tip: SMITH_TIP }),
  e('rdl', '루마니안 데드리프트', ['rack'], ['hams'], 50, ['dbRdl']),
  e('dbRdl', '덤벨 루마니안 데드리프트', ['dumbbell'], ['hams'], 16, ['rdl'], DB),
  e('legExtension', '레그익스텐션', ['legExtension'], ['quads'], 30, ['gobletSquat', 'dbLunge']),
  e('legCurl', '레그컬', ['legCurl'], ['hams'], 25, ['dbRdl']),
  e('bulgarian', '불가리안 스플릿 스쿼트', ['dumbbell'], ['quads'], 10, ['dbLunge', 'gobletSquat'], { ...DB, tip: '한쪽씩 같은 횟수를 하고, 양쪽을 마치면 한 세트입니다.' }),
  e('dbLunge', '덤벨 런지', ['dumbbell'], ['quads'], 10, ['bulgarian', 'gobletSquat'], DB),
  e('gobletSquat', '고블릿 스쿼트', ['dumbbell'], ['quads'], 18, ['dbLunge', 'bulgarian'], { step: 2 }),
  e('innerThigh', '이너타이', ['hipMachine'], ['hips'], 30, []),
  e('outerThigh', '아웃타이', ['hipMachine'], ['hips'], 30, []),
  // 가슴
  e('bench', '플랫 벤치프레스', ['rack', 'flatBench'], ['chest'], 60, ['dbPress', 'dips']),
  e('dbPress', '덤벨프레스', ['dumbbell', 'flatBench'], ['chest'], 20, ['bench', 'dips'], DB),
  e('dips', '딥스', ['dips'], ['chest'], null, ['dbPress', 'bench']),
  e('inclineBench', '인클라인 벤치프레스', ['rack', 'inclineBench'], ['upperChest', 'chest'], 45, ['inclineSmith', 'inclineDb'], { tip: INCLINE_TIP }),
  e('inclineSmith', '인클라인 스미스머신 프레스', ['smith', 'inclineBench'], ['upperChest', 'chest'], 35, ['inclineDb', 'inclineBench'], { tip: `${INCLINE_TIP} ${SMITH_TIP}` }),
  e('inclineDb', '인클라인 덤벨프레스', ['dumbbell', 'inclineBench'], ['upperChest', 'chest'], 16, ['inclineBench', 'inclineSmith'], { ...DB, tip: INCLINE_TIP }),
  e('flyMachine', '플라이머신', ['flyMachine'], ['chest'], 25, ['dips', 'dbPress']),
  // 어깨
  e('ohp', '오버헤드프레스', ['rack'], ['frontDelt'], 30, ['dbShoulderPress', 'seatedPress']),
  e('seatedPress', '시티드 숄더프레스', ['shoulderPress'], ['frontDelt'], 25, ['ohp', 'dbShoulderPress']),
  e('dbShoulderPress', '덤벨 숄더프레스', ['dumbbell'], ['frontDelt'], 12, ['ohp', 'seatedPress'], DB),
  e('lateralRaise', '사이드 레터럴 레이즈', ['dumbbell'], ['sideDelt'], 6, [], DB),
  e('rearDelt', '덤벨 리어 델트 플라이', ['dumbbell'], ['rearDelt'], 5, [], DB),
  // 등
  e('pullup', '풀업', ['pullupBar'], ['back'], null, ['latPulldown', 'armPulldown']),
  e('latPulldown', '랫풀다운', ['latPulldown'], ['back'], 40, ['pullup', 'armPulldown']),
  e('seatedRow', '시티드로우', ['seatedRow'], ['back'], 40, ['oneArmRow', 'barbellRow']),
  e('oneArmRow', '원암 덤벨로우', ['dumbbell'], ['back'], 18, ['seatedRow', 'barbellRow'], DB),
  e('barbellRow', '바벨로우', ['rack'], ['back'], 40, ['oneArmRow', 'seatedRow']),
  e('armPulldown', '암풀다운', ['cable'], ['back'], 15, ['latPulldown', 'pullup']),
  // 팔
  e('ezCurl', '이지바컬', ['ezBar'], ['biceps'], 20, ['dbCurl', 'hammerCurl', 'machineCurl']),
  e('dbCurl', '덤벨컬', ['dumbbell'], ['biceps'], 8, ['ezCurl', 'hammerCurl', 'machineCurl'], DB),
  e('hammerCurl', '해머컬', ['dumbbell'], ['biceps'], 10, ['dbCurl', 'ezCurl', 'machineCurl'], DB),
  e('machineCurl', '머신컬', ['curlMachine'], ['biceps'], 20, ['ezCurl', 'dbCurl', 'hammerCurl']),
  e('lyingExt', '라잉 트라이셉스 익스텐션', ['ezBar'], ['triceps'], 20, ['pushdown']),
  e('pushdown', '케이블 푸시다운', ['cable'], ['triceps'], 20, ['lyingExt']),
  // 복근
  e('legRaise', '행잉 레그레이즈', ['pullupBar'], ['core'], null, ['reverseCrunch']),
  e('reverseCrunch', '리버스 크런치', [], ['core'], null, ['legRaise']),
];

export const EXERCISES = Object.fromEntries(LIST.map((x) => [x.id, x])) as Record<ExerciseId, Exercise>;

export const isAvailable = (id: ExerciseId, equipment: readonly EquipmentId[]) =>
  EXERCISES[id].needs.every((n) => equipment.includes(n));

/** 지금 가진 기구로 할 수 있는 교체 후보 */
export function alternativesFor(id: ExerciseId, equipment: readonly EquipmentId[], exclude: readonly ExerciseId[] = []): ExerciseId[] {
  return EXERCISES[id].alternatives.filter((a) => isAvailable(a, equipment) && !exclude.includes(a));
}

/**
 * 표의 종목을 실제로 할 종목으로 바꾼다. 기구가 없으면 대체 종목, 대체도 없으면 null.
 * 이미 오늘 하는 종목은 되도록 피한다.
 */
export function resolveExercise(id: ExerciseId, equipment: readonly EquipmentId[], used: readonly ExerciseId[], swapTo?: ExerciseId): ExerciseId | null {
  if (swapTo && isAvailable(swapTo, equipment) && !used.includes(swapTo)) return swapTo;
  if (isAvailable(id, equipment)) return id;
  return alternativesFor(id, equipment, used)[0] ?? alternativesFor(id, equipment)[0] ?? null;
}
