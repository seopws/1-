import { randomUUID } from 'node:crypto';
import type { Client } from '@libsql/client';
import { Router } from 'express';
import { z } from 'zod';
import { LIMITS, MOODS, type Mood } from '../../shared/constants.js';
import type { JournalEntry, JournalPage } from '../../shared/types.js';
import { sessionIdOf } from '../middleware/session.js';

const PAGE_SIZE = 20;

const line = z.string().trim().max(LIMITS.journalLine, `한 줄은 ${LIMITS.journalLine}자까지 쓸 수 있어요.`);

const entrySchema = z.object({
  mood: z.enum(MOODS, '지금 감정에 가까운 태그를 하나 골라 주세요.'),
  content: z
    .object({ felt: line, masked: line, honest: line })
    .refine((content) => content.felt || content.masked || content.honest, '한 줄만이라도 적어 주세요.'),
});

export function journalRoutes(db: Client): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const before = typeof req.query.before === 'string' ? req.query.before : '9999';
    const { rows } = await db.execute({
      sql: `SELECT id, mood_tag, content, created_at FROM journals
            WHERE session_id = ? AND created_at < ?
            ORDER BY created_at DESC LIMIT ?`,
      args: [sessionIdOf(req), before, PAGE_SIZE + 1],
    });
    const entries: JournalEntry[] = rows.slice(0, PAGE_SIZE).map((row) => ({
      id: String(row.id),
      mood: row.mood_tag as Mood,
      content: JSON.parse(String(row.content)),
      createdAt: String(row.created_at),
    }));
    const body: JournalPage = {
      entries,
      nextBefore: rows.length > PAGE_SIZE ? (entries.at(-1)?.createdAt ?? null) : null,
    };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const { mood, content } = entrySchema.parse(req.body);
    const entry: JournalEntry = { id: randomUUID(), mood, content, createdAt: new Date().toISOString() };
    await db.execute({
      sql: 'INSERT INTO journals (id, session_id, mood_tag, content, created_at) VALUES (?, ?, ?, ?, ?)',
      args: [entry.id, sessionIdOf(req), mood, JSON.stringify(content), entry.createdAt],
    });
    res.status(201).json(entry);
  });

  router.delete('/:id', async (req, res) => {
    await db.execute({
      sql: 'DELETE FROM journals WHERE id = ? AND session_id = ?',
      args: [req.params.id, sessionIdOf(req)],
    });
    res.status(204).end();
  });

  return router;
}
