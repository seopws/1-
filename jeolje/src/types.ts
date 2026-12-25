// 데이터 모델. 기준 스키마(명세 12장)에 화면 구현에 필요한 선택 필드만 더했다(「추가」 표시).
export type MuscleId =
  | 'chest_upper' | 'chest' | 'delt_front' | 'delt_side' | 'delt_rear'
  | 'biceps' | 'triceps' | 'forearms' | 'lats' | 'traps' | 'upper_back'
  | 'abs' | 'lower_back' | 'glutes' | 'abductors' | 'quads' | 'adductors'
  | 'hamstrings' | 'calves';

export interface Profile {
  heightCm: number;
  weightKg: number;
  birthYear: number;
  sex: 'male' | 'female';
  allergies: string[];
  medications: string[];
  equipment: string[];
  barWeightKg: number;
  smithBarKg: number;
  detectKg: { fat: number; lean: number };
  maintenanceOffsetKcal: number;
  vacationGoal: { benchKg: number; squatKg: number; pullupReps: number; weightKg: number };
  /** 추가: 앱을 쓰기 시작한 논리 날짜. 게이지·누적 계산의 시작점을 정한다. */
  startedOn: string;
  /** 추가: 유지 칼로리 보정이 언제부터 적용됐는지. 지난 계산이 바뀌지 않게 한다. */
  offsetHistory?: { from: string; kcal: number }[];
  updatedAt: string;
}

export interface Phase {
  id: string;
  name: string;
  kind: 'vacation' | 'transition' | 'semester' | 'rest';
  startDate: string;
  weeks: number;
  weeklyLifts: number;
  weeklyRuns: number;
  nutrition: { fromWeek: number; kcalDelta: number }[];
  examWeeks: string[];
  maintenanceKcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  baseKg: { squat: number; bench: number };
  pullupMax: number;
  updatedAt: string;
  /** 추가: 메뉴에서 기준값을 직접 고친 기록 */
  baseEvents?: { date: string; squat?: number; bench?: number }[];
  /** 추가: 주간 점검에서 앞당기기로 한 회복 주의 월요일 */
  earlyDeloads?: string[];
  /** 추가: 구간 시작 시점의 체중으로 유지 칼로리를 다시 계산했는지 */
  snapshotAt?: string;
}

export interface Cycle {
  id: string;
  phaseId: string;
  kind: 'muscle' | 'strength' | 'final';
  startDate: string;
  /** 추가: 구간 길이를 바꿨을 때 4주보다 짧은 주기가 생길 수 있다 */
  weeks: number;
}

export interface DailyLog {
  date: string;
  weightKg?: number;
  sleepHours?: number;
  doneTaskIds: string[];
  postponedWorkout?: boolean;
  veggieChecked?: boolean;
  fruitChecked?: boolean;
  waterChecked?: boolean;
  updatedAt: string;
}

export interface PausePeriod {
  id: string;
  startDate: string;
  endDate?: string;
  reason: 'sick' | 'injury';
}

export interface BodyScan {
  id: string;
  date: string;
  weightKg: number;
  skeletalMuscleKg?: number;
  fatKg: number;
  bodyFatPct?: number;
  updatedAt: string;
}

export interface TapeLog {
  id: string;
  date: string;
  neckCm?: number;
  waistCm?: number;
  hipCm?: number;
  shoulderCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  updatedAt: string;
}

export interface BodyPhoto {
  id: string;
  date: string;
  angle: 'front' | 'side' | 'back';
  blob: Blob;
}

export interface BodyEstimate {
  date: string;
  recorded: boolean;
  fatG?: number;
  muscleG?: number;
  waterG?: number;
  muscleByPart: Partial<Record<MuscleId, number>>;
  warning?: string;
}

export interface Exercise {
  id: string;
  name: string;
  direct: MuscleId[];
  indirect: MuscleId[];
  equipment: string[];
  loadType: 'total' | 'perHand' | 'bodyweight';
  /** 추가: 첫 세션에 채워 둘 중량(perHand는 한쪽) */
  startKg?: number;
  startReps?: number;
  stepKg: number;
  cues: string[];
  memo?: string;
  custom: boolean;
}

export interface SetLog {
  weightKg: number;
  reps: number;
  plannedWeightKg?: number;
  plannedReps?: number;
  rir?: number;
  depthOk?: boolean;
  warmup?: boolean;
  done: boolean;
  completedAt?: string;
}

export interface SetPlan {
  role: 'main' | 'accessory';
  /** 이 세션 결과를 기준값·보조 중량 조정에 쓰는지 */
  counts: boolean;
  /** 메인 종목 마지막 세트의 예상 RIR */
  rir?: number;
  startReps?: number;
  restSec: number;
  weekType?: 'normal' | 'deload' | 'light' | 'test' | 'exam';
  /** 기구가 없어 자동으로 바뀐 경우의 원래 종목 */
  replaced?: string;
}

export interface WorkoutLog {
  id: string;
  date: string;
  routineId: string;
  phaseId: string;
  weekIndex: number;
  startedAt: string;
  endedAt?: string;
  exercises: {
    exerciseId: string;
    groupId?: string;
    sets: SetLog[];
    pain?: 'mild' | 'sharp';
    /** 추가: 기록 당시의 처방. 나중에 로드맵을 고쳐도 지난 판정이 흔들리지 않는다. */
    plan?: SetPlan;
  }[];
  cardio?: { type: 'run' | 'stairs'; minutes: number; distanceKm?: number };
  /** 추가: 지난 기록을 고치려고 다시 열었을 때의 원래 종료 시각 */
  reopenedEnd?: string;
  updatedAt: string;
}

export interface MaxTest {
  id: string;
  date: string;
  squatKg?: number;
  benchKg?: number;
  incline8Kg?: number;
  pullupReps?: number;
  pullupAddedKg?: number;
  run5kSec?: number;
}

export interface Food {
  id: string;
  name: string;
  servingG?: number;
  kcal: number;
  carbG?: number;
  proteinG?: number;
  fatG?: number;
  source: 'preset' | 'mfds' | 'label' | 'custom';
  favorite?: boolean;
  lastUsedAt?: string;
}

export interface FoodLog {
  id: string;
  date: string;
  eatenAt: string;
  kind: 'planned' | 'extra';
  slot?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  foodId?: string;
  name: string;
  servings: number;
  kcal: number;
  carbG?: number;
  proteinG?: number;
  fatG?: number;
  alcoholG?: number;
  volumeMl?: number;
  abvPct?: number;
  approx: boolean;
  updatedAt: string;
}

export interface SkinLog {
  id: string;
  date: string;
  stage: 1 | 2 | 3;
  lesionCount: number;
  oil: 0 | 1 | 2 | 3;
  sting: 0 | 1 | 2 | 3;
  itch: 0 | 1 | 2 | 3;
  shaved: boolean;
  dairy: boolean;
  whey: boolean;
  newProductIds: string[];
  redFlags: string[];
  emergencyTriggered?: boolean;
  /** 추가: 위험 신호만 먼저 체크해 트러블 수가 아직 없는 기록. 평균에서 뺀다. */
  uncounted?: boolean;
  /** 추가: 위험 신호를 마지막으로 체크한 시각. 다른 항목을 고쳐도 끈 배너가 다시 뜨지 않게 한다. */
  flaggedAt?: string;
  updatedAt: string;
}

export interface SkinPhoto {
  id: string;
  date: string;
  angle: 'front' | 'left' | 'right';
  blob: Blob;
}

export interface Product {
  id: string;
  name: string;
  startDate: string;
  endDate?: string;
  prescribed: boolean;
  /** 추가: 진정 단계에서 숨길 성분을 가리기 위한 구분 */
  kind?: 'cleanser' | 'moisturizer' | 'sunscreen' | 'treatment' | 'vitaminC' | 'niacinamide' | 'other';
}

export interface Anchor {
  muscle: MuscleId;
  p: [number, number, number];
  r: number;
  side: 'front' | 'back' | 'any';
}

export interface BodyModel {
  id: string;
  name: string;
  blob: Blob;
  yawDeg: number;
  mode: 'auto' | 'mesh' | 'anchor';
  anchors: Anchor[];
  active: boolean;
  updatedAt: string;
}

export interface WeeklyReview {
  id: string;
  weekStartDate: string;
  approved: boolean;
  /** 구체적인 모양은 domain/review.ts의 Adjustments */
  adjustments: Record<string, unknown>;
  createdAt: string;
}

export interface AppSettings {
  restTimerSound: boolean;
  prescribedSkinMode: boolean;
  notificationTimes: { skinAm: string; workout: string; skinPm: string };
  lastBackupAt?: string;
  lastPhotoBackupAt?: string;
  activeModelId?: string;
  redFlagBannerDismissedAt?: string;
  /** 아래는 모두 추가 필드 */
  skinStage?: { stage: 1 | 2 | 3; startedOn: string; treatment?: string };
  routineOverrides?: Record<string, RoutineItem[]>;
  installGuideDismissed?: boolean;
  rest?: { startedAt: string; seconds: number; label: string };
  lastSeenGauge?: { date: string; value: number };
  prepDone?: string[];
  /** 마지막으로 열어 본 월간 리포트(YYYY-MM) */
  reportSeen?: string;
  clinicVisitDate?: string;
}

/** 추가: 루틴 안의 종목 한 줄 */
export interface RoutineItem {
  exerciseId: string;
  sets: number;
  reps: number;
  /** main: 주차표를 따름, second: 둘째 날 70%, half: 최대 횟수의 절반 */
  role: 'main' | 'second' | 'half' | 'accessory';
  group?: string;
  /** 근육 주기에서 1세트 더하는 우선 부위 */
  priority?: boolean;
  /** 방학 3주차부터 추가되는 묶음 */
  fromWeek?: number;
}
