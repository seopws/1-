import type { Client } from '@libsql/client';
import { Router } from 'express';
import { z } from 'zod';
import { LIMITS } from '../../shared/constants.js';
import type { SessionInfo } from '../../shared/types.js';
import { sessionIdOf, type SessionGate } from '../middleware/session.js';

const patchSchema = z.object({
  nickname: z.string().trim().max(LIMITS.nickname, `이름은 ${LIMITS.nickname}자까지 쓸 수 있어요.`),
});

export function sessionRoutes(db: Client, gate: SessionGate): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { rows } = await db.execute({
      sql: 'SELECT nickname FROM sessions WHERE id = ?',
      args: [sessionIdOf(req)],
    });
    const body: SessionInfo = { nickname: (rows[0]?.nickname as string | null | undefined) ?? null };
    res.json(body);
  });

  router.patch('/', async (req, res) => {
    const nickname = patchSchema.parse(req.body).nickname || null;
    await db.execute({
      sql: 'UPDATE sessions SET nickname = ? WHERE id = ?',
      args: [nickname, sessionIdOf(req)],
    });
    const body: SessionInfo = { nickname };
    res.json(body);
  });

  router.delete('/', async (req, res) => {
    const id = sessionIdOf(req);
    await db.batch(
      [
        {
          sql: 'DELETE FROM roleplay_messages WHERE thread_id IN (SELECT id FROM roleplay_threads WHERE session_id = ?)',
          args: [id],
        },
        { sql: 'DELETE FROM roleplay_threads WHERE session_id = ?', args: [id] },
        { sql: 'DELETE FROM mission_logs WHERE session_id = ?', args: [id] },
        { sql: 'DELETE FROM signal_checks WHERE session_id = ?', args: [id] },
        { sql: 'DELETE FROM journals WHERE session_id = ?', args: [id] },
        { sql: 'DELETE FROM sessions WHERE id = ?', args: [id] },
      ],
      'write',
    );
    gate.forget(id);
    res.status(204).end();
  });

  return router;
}
