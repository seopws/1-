import type { Client } from '@libsql/client';
import type { Request, RequestHandler } from 'express';
import { HttpError } from '../lib/errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_KNOWN = 10_000;

declare module 'express-serve-static-core' {
  interface Locals {
    sessionId?: string;
  }
}

export function sessionIdOf(req: Request): string {
  const id = req.res?.locals.sessionId;
  if (!id) throw new Error('requireSession 미들웨어가 먼저 실행되어야 합니다.');
  return id;
}

export interface SessionGate {
  requireSession: RequestHandler;
  /** 세션을 지운 뒤 같은 ID로 다시 쓰면 행을 새로 만들도록 캐시에서 뺀다. */
  forget(sessionId: string): void;
}

/** 읽기만 하는 방문은 행을 만들지 않고, 처음 기록을 남길 때 sessions 행을 만든다. */
export function createSessionGate(db: Client): SessionGate {
  const known = new Set<string>();

  return {
    async requireSession(req, res, next) {
      const id = req.header('x-session-id')?.toLowerCase();
      if (!id || !UUID.test(id)) {
        throw new HttpError(401, 'NO_SESSION', '기기 정보를 확인하지 못했어요. 앱을 새로고침해 주세요.');
      }
      if (req.method !== 'GET' && !known.has(id)) {
        await db.execute({
          sql: 'INSERT INTO sessions (id, created_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING',
          args: [id, new Date().toISOString()],
        });
        if (known.size >= MAX_KNOWN) known.clear();
        known.add(id);
      }
      res.locals.sessionId = id;
      next();
    },
    forget(sessionId) {
      known.delete(sessionId);
    },
  };
}
