import { randomUUID } from 'node:crypto';
import type { Client } from '@libsql/client';
import { Router } from 'express';
import { z } from 'zod';
import { LIMITS, WEEKLY_GOAL } from '../../shared/constants.js';
import type { Mission, TodayResponse } from '../../shared/types.js';
import { dayNumber, parseLocalDate, streakUntil, weekOf } from '../lib/dates.js';
import { HttpError } from '../lib/errors.js';
import { sessionIdOf } from '../middleware/session.js';

const logSchema = z.object({
  reflection: z
    .string()
    .trim()
    .max(LIMITS.reflection, `소감은 ${LIMITS.reflection}자까지 쓸 수 있어요.`)
    .default(''),
});

/** 사람마다 시작 지점이 다르고, 하루에 하나씩 넘어가 전체를 돌기 전에는 겹치지 않는다. */
function missionIndex(sessionId: string, date: string, count: number): number {
  const offset = parseInt(sessionId.slice(0, 8), 16);
  return (offset + dayNumber(date)) % count;
}

export function missionRoutes(db: Client): Router {
  const router = Router();

  async function missionFor(sessionId: string, date: string): Promise<Mission> {
    const { rows } = await db.execute(
      'SELECT id, title, category, tip FROM daily_missions WHERE is_default = 1 ORDER BY id',
    );
    const row = rows[missionIndex(sessionId, date, rows.length)];
    if (!row) throw new HttpError(500, 'NO_MISSIONS', '미션 목록이 비어 있어요.');
    return {
      id: String(row.id),
      title: String(row.title),
      category: String(row.category),
      tip: String(row.tip),
    };
  }

  router.get('/today', async (req, res) => {
    const sessionId = sessionIdOf(req);
    const date = parseLocalDate(req.query.date);
    const { rows } = await db.execute({
      sql: `SELECT l.completed_date, l.reflection, m.id, m.title, m.category, m.tip
            FROM mission_logs l JOIN daily_missions m ON m.id = l.mission_id
            WHERE l.session_id = ? AND l.completed_date <= ?
            ORDER BY l.completed_date DESC LIMIT 400`,
      args: [sessionId, date],
    });

    const logs = rows.map((row) => ({
      date: String(row.completed_date),
      title: String(row.title),
      reflection: String(row.reflection),
      mission: {
        id: String(row.id),
        title: String(row.title),
        category: String(row.category),
        tip: String(row.tip),
      },
    }));
    const doneDates = new Set(logs.map((log) => log.date));
    const todayLog = logs.find((log) => log.date === date);
    const week = weekOf(date).map((day) => ({ date: day, done: doneDates.has(day) }));
    const weekDone = week.filter((day) => day.done).length;

    const body: TodayResponse = {
      date,
      mission: todayLog?.mission ?? (await missionFor(sessionId, date)),
      log: todayLog ? { reflection: todayLog.reflection } : null,
      week,
      weekDone,
      weekRate: Math.min(100, Math.round((weekDone / WEEKLY_GOAL) * 100)),
      streak: streakUntil(date, doneDates),
      recent: logs
        .filter((log) => log.date !== date)
        .slice(0, 5)
        .map(({ date: day, title, reflection }) => ({ date: day, title, reflection })),
    };
    res.json(body);
  });

  router.put('/logs/:date', async (req, res) => {
    const sessionId = sessionIdOf(req);
    const date = parseLocalDate(req.params.date);
    const { reflection } = logSchema.parse(req.body ?? {});
    const mission = await missionFor(sessionId, date);
    await db.execute({
      sql: `INSERT INTO mission_logs (id, session_id, mission_id, completed_date, reflection, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(session_id, completed_date) DO UPDATE SET reflection = excluded.reflection`,
      args: [randomUUID(), sessionId, mission.id, date, reflection, new Date().toISOString()],
    });
    res.status(204).end();
  });

  router.delete('/logs/:date', async (req, res) => {
    await db.execute({
      sql: 'DELETE FROM mission_logs WHERE session_id = ? AND completed_date = ?',
      args: [sessionIdOf(req), parseLocalDate(req.params.date)],
    });
    res.status(204).end();
  });

  return router;
}
