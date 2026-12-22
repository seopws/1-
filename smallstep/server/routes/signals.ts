import { randomUUID } from 'node:crypto';
import type { Client } from '@libsql/client';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { LIMITS } from '../../shared/constants.js';
import type { SignalCheck } from '../../shared/types.js';
import { sessionIdOf } from '../middleware/session.js';
import { analyzeSignal } from '../services/coach.js';
import type { Ai } from '../services/gemini.js';

const inputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(LIMITS.signalMin, '상황을 조금만 더 적어 주세요.')
    .max(LIMITS.signalMax, `${LIMITS.signalMax}자까지 살펴볼 수 있어요.`),
});

export function signalRoutes(db: Client, ai: Ai, aiLimiter: RequestHandler): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { rows } = await db.execute({
      sql: `SELECT id, input_text, result_json, created_at FROM signal_checks
            WHERE session_id = ? ORDER BY created_at DESC LIMIT 20`,
      args: [sessionIdOf(req)],
    });
    const body: SignalCheck[] = rows.map((row) => ({
      id: String(row.id),
      inputText: String(row.input_text),
      result: JSON.parse(String(row.result_json)),
      fallback: false,
      createdAt: String(row.created_at),
    }));
    res.json(body);
  });

  router.post('/', aiLimiter, async (req, res) => {
    const { text } = inputSchema.parse(req.body);
    const { result, fallback } = await analyzeSignal(ai, text);
    const check: SignalCheck = {
      id: fallback ? null : randomUUID(),
      inputText: text,
      result,
      fallback,
      createdAt: new Date().toISOString(),
    };
    if (check.id) {
      await db.execute({
        sql: `INSERT INTO signal_checks (id, session_id, input_text, result_json, created_at)
              VALUES (?, ?, ?, ?, ?)`,
        args: [check.id, sessionIdOf(req), text, JSON.stringify(result), check.createdAt],
      });
    }
    res.json(check);
  });

  router.delete('/:id', async (req, res) => {
    await db.execute({
      sql: 'DELETE FROM signal_checks WHERE id = ? AND session_id = ?',
      args: [req.params.id, sessionIdOf(req)],
    });
    res.status(204).end();
  });

  return router;
}
