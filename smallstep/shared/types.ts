import type { Mood, PersonaId, PolishTone, ScenarioId } from './constants.js';

export interface ApiErrorBody {
  error: { code: string; message: string; retryable: boolean };
}

export interface SessionInfo {
  nickname: string | null;
}

export interface Mission {
  id: string;
  title: string;
  category: string;
  tip: string;
}

export interface MissionLog {
  date: string;
  title: string;
  reflection: string;
}

export interface TodayResponse {
  date: string;
  mission: Mission;
  /** 오늘 완료했으면 소감(빈 문자열 가능), 아직이면 null */
  log: { reflection: string } | null;
  week: { date: string; done: boolean }[];
  weekDone: number;
  /** 주 3회를 기준으로 한 달성률, 0~100 */
  weekRate: number;
  streak: number;
  recent: MissionLog[];
}

export interface CoachFeedback {
  strength: string;
  improvement: string;
  alternatives: string[];
}

export interface FeedbackResponse {
  feedback: CoachFeedback;
  /** true면 AI 분석이 아니라 준비된 일반 기준이다. */
  fallback: boolean;
}

export type ThreadStatus = 'active' | 'ended';

export interface RoleplayThread {
  id: string;
  scenario: ScenarioId;
  persona: PersonaId;
  status: ThreadStatus;
  createdAt: string;
}

export interface RoleplayMessage {
  id: string;
  role: 'user' | 'partner';
  content: string;
  feedback: CoachFeedback | null;
}

export interface ThreadDetail {
  thread: RoleplayThread;
  messages: RoleplayMessage[];
}

export interface SignalResult {
  friendly_probability_note: string;
  romantic_signal_note: string;
  uncertain_points: string[];
  next_low_pressure_step: string;
}

export interface SignalCheck {
  /** 일반 기준으로 대신한 결과는 저장하지 않으므로 null이다. */
  id: string | null;
  inputText: string;
  result: SignalResult;
  fallback: boolean;
  createdAt: string;
}

export interface PolishVersion {
  tone: PolishTone;
  text: string;
  note: string;
}

export interface PolishResponse {
  versions: PolishVersion[];
  followUps: { groupRedirect: string; declined: string };
}

export interface JournalContent {
  felt: string;
  masked: string;
  honest: string;
}

export interface JournalEntry {
  id: string;
  mood: Mood;
  content: JournalContent;
  createdAt: string;
}

export interface JournalPage {
  entries: JournalEntry[];
  nextBefore: string | null;
}
