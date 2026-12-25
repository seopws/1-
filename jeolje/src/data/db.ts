import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyPhoto, Cycle, DailyLog, ExercisePref, MaxTest, MealLog, MealPreset, Phase, Plan, Product, Profile, Review, Settings, SkinLog, SkinPhoto, WorkoutLog,
} from '../domain/types';

/** 데이터 구조를 바꾸면 version(2)를 추가하고 upgrade()에서 기존 기록을 옮긴다. 지우고 새로 만들지 않는다. */
export const SCHEMA = 1;

export class JeoljeDB extends Dexie {
  profile!: EntityTable<Profile, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  phases!: EntityTable<Phase, 'id'>;
  plans!: EntityTable<Plan, 'id'>;
  cycles!: EntityTable<Cycle, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'date'>;
  workouts!: EntityTable<WorkoutLog, 'id'>;
  maxTests!: EntityTable<MaxTest, 'id'>;
  prefs!: EntityTable<ExercisePref, 'exerciseId'>;
  mealPresets!: EntityTable<MealPreset, 'id'>;
  meals!: EntityTable<MealLog, 'id'>;
  skinLogs!: EntityTable<SkinLog, 'id'>;
  products!: EntityTable<Product, 'id'>;
  reviews!: EntityTable<Review, 'weekStart'>;
  skinPhotos!: EntityTable<SkinPhoto, 'id'>;
  bodyPhotos!: EntityTable<BodyPhoto, 'id'>;

  constructor(name = 'jeolje') {
    super(name);
    this.version(1).stores({
      profile: 'id', settings: 'id', phases: 'id, startDate', plans: 'id', cycles: 'id', dailyLogs: 'date', workouts: 'id, date', maxTests: 'id, date',
      prefs: 'exerciseId', mealPresets: 'id', meals: 'id, date', skinLogs: 'id, date', products: 'id', reviews: 'weekStart',
      skinPhotos: 'id, date, angle', bodyPhotos: 'id, date, angle',
    });
  }
}

export const db = new JeoljeDB();

/** JSON 백업에 들어가는 표. 사진은 ZIP으로 따로 내보낸다. */
export const RECORD_TABLES = [
  'profile', 'settings', 'phases', 'plans', 'cycles', 'dailyLogs', 'workouts', 'maxTests', 'prefs', 'mealPresets', 'meals', 'skinLogs', 'products', 'reviews',
] as const;
export type RecordTable = (typeof RECORD_TABLES)[number];
