import type { ISODate } from './date';

export type Mode = 'vacation' | 'semester';

export interface Profile {
  id: 'me';
  heightCm: number;
  birthYear: number;
  sex: 'male' | 'female';
  trainingYears: number;
  startWeightKg: number;
  bodyFatPct?: number;
  allergies: string[];
  medications: string[];
  equipment: EquipmentId[];
}

export interface Lifts { squat: number; bench: number }

export interface Plan {
  /** 구간(Phase) id와 같다. 구간마다 계획이 하나다. */
  id: string;
  mode: Mode;
  startDate: ISODate;
  weeklyLifts: 2 | 3 | 4 | 5 | 6;
  weeklyRuns: number;
  /** 구간 첫 주 기준 열량. 승인한 조정분이 더해진다. */
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  baseMax: Lifts & { pullupReps: number };
  /** 구간 시작 보정값. 이후 보정은 운동 기록에서 계산한다. */
  offsetKg: Lifts;
  /** 사용자가 기준값을 직접 고쳤는지 */
  baseEdited?: boolean;
  /** 방학 첫 4주 감량을 건너뜀 */
  skipCut?: boolean;
  /** 이 날짜부터 유지 칼로리 */
  maintenanceFrom?: ISODate;
  approvedAt?: ISODate;
}

export interface DailyLog {
  date: ISODate;
  weightKg?: number;
  waistCm?: number;
  shoulderCm?: number;
  chestCm?: number;
  armCm?: number;
  sleepHours?: number;
  doneTaskIds: string[];
  plannedTaskIds: string[];
  /** 오늘 운동을 하루 미룸 */
  postponed?: boolean;
}

export interface SetLog { weightKg: number; reps: number; rir?: number; depthOk?: boolean; done: boolean }

export type Role = 'main' | 'secondary' | 'accessory';

export interface ExerciseLog {
  exerciseId: ExerciseId;
  /** 표에 있던 원래 종목. 교체했을 때만 다르다. */
  plannedId?: ExerciseId;
  role?: Role;
  target?: { sets: number; reps: number; weightKg: number | null };
  /** 같은 글자끼리 번갈아 하는 묶음 */
  superset?: string;
  sets: SetLog[];
  pain?: 'mild' | 'sharp';
}

export interface WorkoutLog {
  id: string;
  date: ISODate;
  templateId: TemplateId;
  exercises: ExerciseLog[];
  cardio?: { type: 'run' | 'stairs'; minutes: number; distanceKm?: number };
  startedAt?: number;
  finishedAt?: number;
}

export type MealKind = 'home' | 'out' | 'supplement';
export interface MealPreset { id: string; name: string; kcal: number; proteinG: number; approx: boolean; kind?: MealKind }
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export interface MealLog {
  id: string; date: ISODate; slot: MealSlot; presetId?: string; name: string; kcal: number; proteinG: number; kind?: MealKind;
}

export type Score = 0 | 1 | 2 | 3;
export type SkinStage = 1 | 2 | 3;
export interface SkinLog {
  id: string; date: ISODate; stage: SkinStage; lesionCount: number;
  oil: Score; sting: Score; itch: Score;
  shaved: boolean; dairy: boolean; whey: boolean; redFlags: string[];
}

export type SkinAngle = 'front' | 'left' | 'right';
export type BodyAngle = 'front' | 'side' | 'back';
export interface SkinPhoto { id: string; date: ISODate; angle: SkinAngle; blob: Blob }
export interface BodyPhoto { id: string; date: ISODate; angle: BodyAngle; blob: Blob }

export type PhaseKind = 'vacation' | 'transition' | 'semester' | 'rest';
export interface PhaseTarget { weightKg: number; benchKg: number; squatKg: number; incline8Kg: number; pullupReps: number }
export interface Phase {
  id: string;
  name: string;
  kind: PhaseKind;
  startDate: ISODate;
  weeks: number;
  nutrition: { fromWeek: number; kcalDelta: number }[];
  examWeeks: ISODate[];
  target?: PhaseTarget;
}

export type CycleKind = 'muscle' | 'strength' | 'final';
/** 사용자가 직접 바꾼 주기만 저장한다. 나머지는 기록에서 계산한다. */
export interface Cycle {
  id: string;
  phaseId: string;
  kind: CycleKind;
  startDate: ISODate;
  baseKg?: Partial<Lifts>;
  /** 정체 대응 2단계: 종목별로 더한 주당 세트 */
  extraSets?: Partial<Lifts>;
}

export interface MaxTest {
  id: string; date: ISODate; squatKg?: number; benchKg?: number; incline8Kg?: number; pullupReps?: number; run5kSec?: number;
}

export interface Product {
  id: string; name: string; startDate: ISODate; endDate?: ISODate; prescribed: boolean;
  slot?: 'am' | 'pm' | 'both';
  /** 3단계에서 다시 시도하는 기존 앰플 */
  retry?: boolean;
}

export type TreatmentId = 'benzoyl' | 'salicylic' | 'azelaic' | 'retinoid';
export interface SkinState {
  stage: SkinStage;
  stageStart: ISODate;
  treatment?: { id: TreatmentId; startDate: ISODate; everyDays: 1 | 2 | 3 };
}

export interface Review {
  /** 점검한 주의 월요일 */
  weekStart: ISODate;
  approvedAt: ISODate;
  kcalBefore: number;
  kcalAfter: number;
  /** 승인하지 않고 보정값을 그대로 두기로 한 종목 */
  holdLifts: (keyof Lifts)[];
}

export interface Goals { benchKg: number; squatKg: number; pullupReps: number; weightKg: [number, number] }

export interface Settings {
  id: 'app';
  createdAt: ISODate;
  goals: Goals;
  skin: SkinState;
  alarms: { am: string; workout: string; pm: string };
  semesterDays: number[];
  lastBackupAt?: ISODate;
  dismissed: string[];
}

export interface ExercisePref {
  exerciseId: ExerciseId;
  /** 첫 기록 전에 쓰는 시작 중량 */
  startKg?: number;
  /** 이 종목 대신 항상 할 종목 */
  swapTo?: ExerciseId;
}

export type EquipmentId =
  | 'rack' | 'flatBench' | 'inclineBench' | 'dumbbell' | 'smith' | 'flyMachine' | 'dips'
  | 'pullupBar' | 'latPulldown' | 'seatedRow' | 'cable' | 'shoulderPress'
  | 'legExtension' | 'legCurl' | 'hipMachine' | 'ezBar' | 'curlMachine';

export type ExerciseId =
  | 'squat' | 'smithSquat' | 'rdl' | 'dbRdl' | 'legExtension' | 'legCurl' | 'bulgarian' | 'dbLunge' | 'gobletSquat' | 'innerThigh' | 'outerThigh'
  | 'bench' | 'dbPress' | 'dips' | 'inclineBench' | 'inclineSmith' | 'inclineDb' | 'flyMachine'
  | 'ohp' | 'seatedPress' | 'dbShoulderPress' | 'lateralRaise' | 'rearDelt'
  | 'pullup' | 'latPulldown' | 'seatedRow' | 'oneArmRow' | 'barbellRow' | 'armPulldown'
  | 'ezCurl' | 'dbCurl' | 'hammerCurl' | 'machineCurl' | 'lyingExt' | 'pushdown'
  | 'legRaise' | 'reverseCrunch';

export type TemplateId =
  | 'v-legs-heavy' | 'v-push-heavy' | 'v-pull-heavy' | 'v-legs-volume' | 'v-push-volume' | 'v-pull-volume' | 'v-upper-merged'
  | 's-a' | 's-b' | 's-c' | 's-d';
