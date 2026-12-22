import { createClient, type Client, type InStatement } from '@libsql/client';
import { DEFAULT_MISSIONS } from './seed.js';

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    nickname TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS daily_missions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    tip TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS mission_logs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    mission_id TEXT NOT NULL REFERENCES daily_missions(id),
    completed_date TEXT NOT NULL,
    reflection TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_mission_logs_day
    ON mission_logs (session_id, completed_date)`,
  `CREATE TABLE IF NOT EXISTS roleplay_threads (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    scenario TEXT NOT NULL,
    persona TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_roleplay_threads_session
    ON roleplay_threads (session_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS roleplay_messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES roleplay_threads(id),
    role TEXT NOT NULL CHECK (role IN ('user', 'partner')),
    content TEXT NOT NULL,
    feedback_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_roleplay_messages_thread
    ON roleplay_messages (thread_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS signal_checks (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    input_text TEXT NOT NULL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_signal_checks_session
    ON signal_checks (session_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS journals (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    mood_tag TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_journals_session
    ON journals (session_id, created_at)`,
];

export function createDb(url: string, authToken?: string): Client {
  return createClient({ url, authToken });
}

/** 여러 번 실행해도 안전하다. 시드 문구를 고쳐 재배포하면 기존 행에도 반영된다. */
export async function initDb(db: Client): Promise<void> {
  await db.batch(SCHEMA, 'write');
  const seeds: InStatement[] = DEFAULT_MISSIONS.map((mission) => ({
    sql: `INSERT INTO daily_missions (id, title, category, tip, is_default)
          VALUES (?, ?, ?, ?, 1)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title, category = excluded.category, tip = excluded.tip`,
    args: [mission.id, mission.title, mission.category, mission.tip],
  }));
  await db.batch(seeds, 'write');
}
