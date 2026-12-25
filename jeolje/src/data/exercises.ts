import type { Exercise, MuscleId } from '@/types';

export const EQUIPMENT: { id: string; label: string }[] = [
  { id: 'barbell', label: '바벨·랙' }, { id: 'bench', label: '플랫 벤치' }, { id: 'incline_bench', label: '인클라인 벤치' },
  { id: 'dumbbell', label: '덤벨' }, { id: 'ez_bar', label: '이지바' }, { id: 'smith', label: '스미스머신' }, { id: 'cable', label: '케이블' },
  { id: 'pullup_bar', label: '풀업바' }, { id: 'dip_bar', label: '딥스바' }, { id: 'lat_pulldown', label: '랫풀다운' },
  { id: 'seated_row', label: '시티드로우' }, { id: 'fly_machine', label: '플라이머신' }, { id: 'shoulder_press', label: '숄더프레스 머신' },
  { id: 'leg_extension', label: '레그익스텐션' }, { id: 'leg_curl', label: '레그컬' }, { id: 'thigh_machine', label: '이너타이·아웃타이' },
  { id: 'curl_machine', label: '컬 머신' }, { id: 'treadmill', label: '러닝머신·야외' }, { id: 'stairs', label: '천국의 계단' },
];
export const ALL_EQUIPMENT = EQUIPMENT.map((e) => e.id);
export const EQUIPMENT_KO = Object.fromEntries(EQUIPMENT.map((e) => [e.id, e.label]));

type Def = [id: string, name: string, direct: MuscleId[], indirect: MuscleId[], equipment: string[], loadType: Exercise['loadType'], startKg: number, stepKg: number, cues: [string, string, string]];
const D: Def[] = [
  ['squat', '스쿼트', ['quads', 'glutes'], ['adductors'], ['barbell'], 'total', 57.5, 2.5, ['발은 어깨너비, 무릎은 발끝 방향으로', '숨을 채워 배를 단단히 한 뒤 내려가기', '허벅지가 바닥과 평행해질 때까지 앉기']],
  ['smith_squat', '스미스머신 스쿼트', ['quads', 'glutes'], ['adductors'], ['smith'], 'total', 50, 2.5, ['발을 바보다 반 발 앞에 두기', '허리를 패드에 기대듯 곧게 유지', '무릎이 안으로 모이지 않게 밀기']],
  ['bulgarian_split_squat', '불가리안 스플릿 스쿼트', ['quads', 'glutes'], ['adductors'], ['dumbbell', 'bench'], 'perHand', 10, 2, ['앞발에 체중 80% 싣기', '상체는 살짝만 숙이기', '앞무릎이 발끝 방향을 따라가게']],
  ['dumbbell_lunge', '덤벨 런지', ['quads', 'glutes'], ['adductors'], ['dumbbell'], 'perHand', 12, 2, ['보폭은 두 무릎이 90도가 될 만큼', '뒷무릎은 바닥에 닿기 직전까지', '앞발 뒤꿈치로 밀어 올라오기']],
  ['romanian_deadlift', '루마니안 데드리프트', ['hamstrings', 'glutes'], ['lower_back'], ['barbell'], 'total', 50, 2.5, ['무릎은 살짝만 굽히고 고정', '엉덩이를 뒤로 밀며 바를 다리에 붙이기', '허벅지 뒤가 당기는 지점에서 멈추기']],
  ['dumbbell_rdl', '덤벨 루마니안 데드리프트', ['hamstrings', 'glutes'], ['lower_back'], ['dumbbell'], 'perHand', 18, 2, ['덤벨을 허벅지 앞에 붙여 내리기', '등을 길게 편 상태 유지', '엉덩이를 조이며 일어나기']],
  ['leg_extension', '레그익스텐션', ['quads'], [], ['leg_extension'], 'total', 35, 5, ['무릎 축을 기계 축에 맞추기', '끝에서 1초 멈추기', '내릴 때 3초']],
  ['leg_curl', '레그컬', ['hamstrings'], [], ['leg_curl'], 'total', 30, 5, ['골반을 패드에 붙이기', '발끝을 몸쪽으로 당기기', '반동 없이 천천히 펴기']],
  ['inner_thigh', '이너타이', ['adductors'], [], ['thigh_machine'], 'total', 35, 5, ['등을 패드에 붙이기', '모은 지점에서 1초 멈추기', '벌릴 때 버티며 열기']],
  ['outer_thigh', '아웃타이', ['abductors'], [], ['thigh_machine'], 'total', 35, 5, ['상체를 살짝 숙여 엉덩이 옆에 힘', '무릎 바깥으로 밀기', '닫힐 때 버티기']],
  ['bench', '플랫 벤치프레스', ['chest'], ['chest_upper', 'delt_front', 'triceps'], ['barbell', 'bench'], 'total', 57.5, 2.5, ['날개뼈를 모아 벤치에 붙이기', '바는 가슴 아래쪽에 닿게', '발로 바닥을 밀며 올리기']],
  ['dumbbell_press', '덤벨프레스', ['chest'], ['chest_upper', 'delt_front', 'triceps'], ['dumbbell', 'bench'], 'perHand', 20, 2, ['덤벨을 가슴 옆까지 깊게 내리기', '손목은 팔꿈치 위에 세우기', '위에서 덤벨을 부딪치지 않기']],
  ['dips', '딥스', ['chest'], ['chest_upper', 'delt_front', 'triceps'], ['dip_bar'], 'bodyweight', 0, 2.5, ['상체를 앞으로 기울이기', '어깨가 팔꿈치 높이까지 내려가기', '어깨를 으쓱하지 않기']],
  ['incline_bench', '인클라인 벤치프레스', ['chest_upper'], ['chest', 'delt_front', 'triceps'], ['barbell', 'incline_bench'], 'total', 45, 2.5, ['각도는 30도', '바는 쇄골 아래로 내리기', '팔꿈치는 몸통에서 45~60도']],
  ['incline_smith', '인클라인 스미스머신 프레스', ['chest_upper'], ['chest', 'delt_front', 'triceps'], ['smith', 'incline_bench'], 'total', 40, 2.5, ['바가 쇄골 아래로 오게 벤치 맞추기', '가슴에 닿기 직전까지 내리기', '어깨가 앞으로 말리지 않게']],
  ['incline_dumbbell', '인클라인 덤벨프레스', ['chest_upper'], ['chest', 'delt_front', 'triceps'], ['dumbbell', 'incline_bench'], 'perHand', 16, 2, ['벤치 30도', '덤벨을 윗가슴 옆까지 내리기', '위에서 윗가슴을 모으듯 밀기']],
  ['fly_machine', '플라이머신', ['chest'], [], ['fly_machine'], 'total', 35, 5, ['팔꿈치 각도를 고정', '가슴으로 껴안듯 모으기', '열 때 어깨가 뒤로 빠지지 않게']],
  ['overhead_press', '오버헤드프레스', ['delt_front'], ['delt_side', 'triceps'], ['barbell'], 'total', 30, 2.5, ['엉덩이와 배를 단단히', '바를 얼굴 앞으로 곧게 올리기', '올린 뒤 머리를 앞으로 넣기']],
  ['seated_shoulder_press', '시티드 숄더프레스', ['delt_front'], ['delt_side', 'triceps'], ['shoulder_press'], 'total', 30, 5, ['등을 패드에 붙이기', '귀 높이까지 내리기', '팔꿈치를 살짝 앞으로']],
  ['side_lateral', '사이드 레터럴 레이즈', ['delt_side'], [], ['dumbbell'], 'perHand', 6, 1, ['팔꿈치를 먼저 들어 올리기', '어깨 높이까지만', '내릴 때 3초']],
  ['rear_delt_fly', '덤벨 리어 델트 플라이', ['delt_rear'], ['upper_back'], ['dumbbell'], 'perHand', 5, 1, ['상체를 거의 바닥과 평행하게', '새끼손가락 쪽으로 벌리기', '날개뼈를 과하게 모으지 않기']],
  ['pullup', '풀업', ['lats'], ['biceps', 'upper_back'], ['pullup_bar'], 'bodyweight', 0, 2.5, ['어깨를 끌어내린 뒤 당기기', '가슴을 바 쪽으로', '끝까지 펴고 다시 시작']],
  ['lat_pulldown', '랫풀다운', ['lats'], ['biceps', 'upper_back'], ['lat_pulldown'], 'total', 45, 5, ['가슴을 들고 쇄골 쪽으로 당기기', '팔꿈치를 옆구리로 내리기', '올릴 때 광배가 늘어나게']],
  ['arm_pulldown', '암풀다운', ['lats'], [], ['cable'], 'total', 20, 2.5, ['팔꿈치를 살짝 굽혀 고정', '바를 허벅지까지 쓸어내리기', '상체 반동 없이']],
  ['barbell_row', '바벨로우', ['lats', 'upper_back'], ['biceps', 'delt_rear'], ['barbell'], 'total', 45, 2.5, ['상체 45도 유지', '배꼽 쪽으로 당기기', '허리가 말리지 않게']],
  ['seated_row', '시티드로우', ['lats', 'upper_back'], ['biceps', 'delt_rear'], ['seated_row'], 'total', 45, 5, ['가슴을 편 채 당기기', '당긴 지점에서 1초', '펼 때 어깨까지 앞으로']],
  ['ez_curl', '이지바컬', ['biceps'], [], ['ez_bar'], 'total', 20, 2.5, ['팔꿈치를 옆구리에 고정', '손목을 꺾지 않기', '내릴 때 끝까지 펴기']],
  ['dumbbell_curl', '덤벨컬', ['biceps'], [], ['dumbbell'], 'perHand', 9, 1, ['올리며 손바닥을 위로 돌리기', '몸을 흔들지 않기', '내릴 때 3초']],
  ['hammer_curl', '해머컬', ['biceps'], [], ['dumbbell'], 'perHand', 10, 1, ['손바닥이 서로 마주 보게', '팔꿈치 고정', '어깨가 앞으로 나오지 않게']],
  ['machine_curl', '머신컬', ['biceps'], [], ['curl_machine'], 'total', 20, 2.5, ['겨드랑이를 패드에 붙이기', '위에서 1초 멈추기', '끝까지 펴기']],
  ['cable_pushdown', '케이블 푸시다운', ['triceps'], [], ['cable'], 'total', 20, 2.5, ['팔꿈치를 옆구리에 고정', '끝까지 밀어 1초', '가슴 높이까지만 올리기']],
  ['lying_triceps', '라잉 트라이셉스 익스텐션', ['triceps'], [], ['ez_bar', 'bench'], 'total', 20, 2.5, ['팔꿈치는 천장 방향', '이마 뒤쪽으로 내리기', '팔꿈치가 벌어지지 않게']],
  ['hanging_leg_raise', '행잉 레그레이즈', ['abs'], [], ['pullup_bar'], 'bodyweight', 0, 1, ['골반을 말아 올리기', '몸이 흔들리지 않게', '내릴 때 천천히']],
];

export const EXERCISES: Exercise[] = D.map(([id, name, direct, indirect, equipment, loadType, startKg, stepKg, cues]) => ({
  id, name, direct, indirect, equipment, loadType, startKg, stepKg, cues, custom: false,
}));

/** 표에 있는 대체 종목. 앞에 있을수록 먼저 추천한다. */
export const SUBSTITUTES: Record<string, string[]> = {
  bench: ['dumbbell_press', 'dips'], incline_bench: ['incline_smith', 'incline_dumbbell'], squat: ['smith_squat'],
  bulgarian_split_squat: ['dumbbell_lunge'], leg_curl: ['dumbbell_rdl'], lat_pulldown: ['pullup', 'arm_pulldown'],
  seated_row: ['barbell_row'], seated_shoulder_press: ['overhead_press'], cable_pushdown: ['lying_triceps'],
  ez_curl: ['dumbbell_curl', 'machine_curl'],
};

export const usable = (e: Exercise, owned: string[]) => e.equipment.every((q) => owned.includes(q));

/** 종목 바꾸기 후보: 표의 대체 종목 → 같은 직접 부위. 보유하지 않은 기구의 종목은 넣지 않는다. */
export function alternatives(id: string, all: Exercise[], owned: string[], exclude: string[] = []): Exercise[] {
  const me = all.find((e) => e.id === id);
  if (!me) return [];
  const pool = all.filter((e) => e.id !== id && !exclude.includes(e.id) && usable(e, owned));
  const table = (SUBSTITUTES[id] ?? []).map((s) => pool.find((e) => e.id === s)).filter((e): e is Exercise => !!e);
  const same = pool.filter((e) => !table.includes(e) && e.direct.some((m) => me.direct.includes(m)));
  const overlap = (e: Exercise) => e.direct.filter((m) => me.direct.includes(m)).length;
  return [...table, ...same.sort((a, b) => overlap(b) - overlap(a) || Number(a.custom) - Number(b.custom))];
}
