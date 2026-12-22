import type {
  ApiErrorBody,
  FeedbackResponse,
  JournalContent,
  JournalEntry,
  JournalPage,
  PolishResponse,
  RoleplayThread,
  SessionInfo,
  SignalCheck,
  ThreadDetail,
  TodayResponse,
} from '../../shared/types';
import type { Mood, PersonaId, ScenarioId } from '../../shared/constants';
import { getSessionId } from './session';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

/** 무료 서버가 잠들어 있으면 첫 응답까지 1분 가까이 걸릴 수 있다. */
const TIMEOUT_MS = 90_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  let payload: unknown = null;
  try {
    response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      headers: {
        'X-Session-Id': getSessionId(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 204) return undefined as T;
    payload = await response.json().catch(() => null);
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === 'TimeoutError';
    throw new ApiError(
      isTimeout
        ? '응답이 너무 오래 걸려서 멈췄어요. 다시 시도해 주세요.'
        : '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
      isTimeout ? 'TIMEOUT' : 'OFFLINE',
      true,
    );
  }
  if (response.ok && payload !== null) return payload as T;
  const detail = (payload as ApiErrorBody | null)?.error;
  throw new ApiError(
    detail?.message ?? '서버가 잠깐 응답하지 않아요. 조금 뒤에 다시 시도해 주세요.',
    detail?.code ?? 'UNKNOWN',
    detail?.retryable ?? true,
  );
}

export const api = {
  session: () => request<SessionInfo>('GET', '/session'),
  rename: (nickname: string) => request<SessionInfo>('PATCH', '/session', { nickname }),
  deleteEverything: () => request<void>('DELETE', '/session'),

  today: (date: string) => request<TodayResponse>('GET', `/missions/today?date=${date}`),
  saveMission: (date: string, reflection: string) =>
    request<void>('PUT', `/missions/logs/${date}`, { reflection }),
  undoMission: (date: string) => request<void>('DELETE', `/missions/logs/${date}`),

  threads: () => request<RoleplayThread[]>('GET', '/roleplay/threads'),
  createThread: (scenario: ScenarioId, persona: PersonaId) =>
    request<RoleplayThread>('POST', '/roleplay/threads', { scenario, persona }),
  thread: (id: string) => request<ThreadDetail>('GET', `/roleplay/threads/${id}`),
  sendMessage: (threadId: string, content: string) =>
    request<ThreadDetail>('POST', `/roleplay/threads/${threadId}/messages`, { content }),
  feedback: (threadId: string, messageId: string) =>
    request<FeedbackResponse>('POST', `/roleplay/threads/${threadId}/messages/${messageId}/feedback`),
  endThread: (id: string) => request<void>('POST', `/roleplay/threads/${id}/end`),
  deleteThread: (id: string) => request<void>('DELETE', `/roleplay/threads/${id}`),

  signals: () => request<SignalCheck[]>('GET', '/signals'),
  checkSignal: (text: string) => request<SignalCheck>('POST', '/signals', { text }),
  deleteSignal: (id: string) => request<void>('DELETE', `/signals/${id}`),

  polish: (draft: string) => request<PolishResponse>('POST', '/polish', { draft }),

  journals: (before?: string | null) =>
    request<JournalPage>('GET', `/journals${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  addJournal: (mood: Mood, content: JournalContent) =>
    request<JournalEntry>('POST', '/journals', { mood, content }),
  deleteJournal: (id: string) => request<void>('DELETE', `/journals/${id}`),
};
