import { randomUUID } from 'node:crypto';
import type { Client, Row } from '@libsql/client';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  LIMITS,
  PERSONAS,
  SCENARIOS,
  type PersonaId,
  type Scenario,
  type ScenarioId,
} from '../../shared/constants.js';
import type { FeedbackResponse, RoleplayMessage, RoleplayThread, ThreadDetail } from '../../shared/types.js';
import { HttpError, notFound } from '../lib/errors.js';
import { sessionIdOf } from '../middleware/session.js';
import { generateFeedback, generateReply } from '../services/coach.js';
import type { Ai } from '../services/gemini.js';

const threadSchema = z.object({
  scenario: z.enum(SCENARIOS.map((scenario) => scenario.id) as [ScenarioId, ...ScenarioId[]], '상황을 골라 주세요.'),
  persona: z.enum(PERSONAS.map((persona) => persona.id) as [PersonaId, ...PersonaId[]], '상대 성격을 골라 주세요.'),
});

const messageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, '보낼 말을 적어 주세요.')
    .max(LIMITS.roleplayMessage, `한 번에 ${LIMITS.roleplayMessage}자까지 보낼 수 있어요.`),
});

const toThread = (row: Row): RoleplayThread => ({
  id: String(row.id),
  scenario: row.scenario as ScenarioId,
  persona: row.persona as PersonaId,
  status: row.status as RoleplayThread['status'],
  createdAt: String(row.created_at),
});

const toMessage = (row: Row): RoleplayMessage => ({
  id: String(row.id),
  role: row.role as RoleplayMessage['role'],
  content: String(row.content),
  feedback: row.feedback_json ? JSON.parse(String(row.feedback_json)) : null,
});

export function roleplayRoutes(db: Client, ai: Ai, aiLimiter: RequestHandler): Router {
  const router = Router();

  async function loadThread(threadId: string, sessionId: string): Promise<ThreadDetail> {
    const [threads, messages] = await db.batch(
      [
        {
          sql: 'SELECT id, scenario, persona, status, created_at FROM roleplay_threads WHERE id = ? AND session_id = ?',
          args: [threadId, sessionId],
        },
        {
          sql: `SELECT id, role, content, feedback_json FROM roleplay_messages
                WHERE thread_id = ? ORDER BY created_at, rowid`,
          args: [threadId],
        },
      ],
      'read',
    );
    const row = threads?.rows[0];
    if (!row || !messages) throw notFound('연습 기록');
    return { thread: toThread(row), messages: messages.rows.map(toMessage) };
  }

  router.get('/threads', async (req, res) => {
    const { rows } = await db.execute({
      sql: `SELECT id, scenario, persona, status, created_at FROM roleplay_threads
            WHERE session_id = ? ORDER BY created_at DESC LIMIT 10`,
      args: [sessionIdOf(req)],
    });
    res.json(rows.map(toThread));
  });

  router.post('/threads', async (req, res) => {
    const { scenario: scenarioId, persona } = threadSchema.parse(req.body);
    const scenario: Scenario = SCENARIOS.find((item) => item.id === scenarioId)!;
    const thread: RoleplayThread = {
      id: randomUUID(),
      scenario: scenarioId,
      persona,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    const opener = scenario.openers?.[persona];
    await db.batch(
      [
        {
          sql: `INSERT INTO roleplay_threads (id, session_id, scenario, persona, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [thread.id, sessionIdOf(req), scenarioId, persona, thread.status, thread.createdAt],
        },
        ...(opener
          ? [
              {
                sql: `INSERT INTO roleplay_messages (id, thread_id, role, content, created_at)
                      VALUES (?, ?, 'partner', ?, ?)`,
                args: [randomUUID(), thread.id, opener, thread.createdAt],
              },
            ]
          : []),
      ],
      'write',
    );
    res.status(201).json(thread);
  });

  router.get('/threads/:id', async (req, res) => {
    res.json(await loadThread(req.params.id, sessionIdOf(req)));
  });

  router.post('/threads/:id/messages', aiLimiter, async (req, res) => {
    const { content } = messageSchema.parse(req.body);
    const { thread, messages } = await loadThread(String(req.params.id), sessionIdOf(req));
    if (thread.status === 'ended') {
      throw new HttpError(409, 'THREAD_ENDED', '이미 마친 연습이에요. 새 연습을 시작해 주세요.');
    }

    // 답장까지 받은 뒤 한꺼번에 저장한다. 실패하면 아무것도 남지 않아 그대로 다시 보낼 수 있다.
    const sentAt = new Date().toISOString();
    const reply = await generateReply(ai, thread.scenario, thread.persona, [
      ...messages,
      { role: 'user', content },
    ]);

    const turns = messages.filter((message) => message.role === 'user').length + 1;
    const status = turns >= LIMITS.roleplayTurns ? 'ended' : 'active';
    const added: RoleplayMessage[] = [
      { id: randomUUID(), role: 'user', content, feedback: null },
      { id: randomUUID(), role: 'partner', content: reply, feedback: null },
    ];
    const repliedAt = new Date().toISOString();
    await db.batch(
      [
        ...added.map((message) => ({
          sql: 'INSERT INTO roleplay_messages (id, thread_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
          args: [message.id, thread.id, message.role, message.content, message.role === 'user' ? sentAt : repliedAt],
        })),
        { sql: 'UPDATE roleplay_threads SET status = ? WHERE id = ?', args: [status, thread.id] },
      ],
      'write',
    );
    const body: ThreadDetail = { thread: { ...thread, status }, messages: added };
    res.status(201).json(body);
  });

  router.post('/threads/:id/end', async (req, res) => {
    await db.execute({
      sql: `UPDATE roleplay_threads SET status = 'ended' WHERE id = ? AND session_id = ?`,
      args: [req.params.id, sessionIdOf(req)],
    });
    res.status(204).end();
  });

  router.delete('/threads/:id', async (req, res) => {
    const args = [req.params.id, sessionIdOf(req)];
    await db.batch(
      [
        {
          sql: `DELETE FROM roleplay_messages
                WHERE thread_id IN (SELECT id FROM roleplay_threads WHERE id = ? AND session_id = ?)`,
          args,
        },
        { sql: 'DELETE FROM roleplay_threads WHERE id = ? AND session_id = ?', args },
      ],
      'write',
    );
    res.status(204).end();
  });

  router.post('/threads/:id/messages/:messageId/feedback', aiLimiter, async (req, res) => {
    const { thread, messages } = await loadThread(String(req.params.id), sessionIdOf(req));
    const index = messages.findIndex(
      (message) => message.id === req.params.messageId && message.role === 'user',
    );
    const message = messages[index];
    if (!message) throw notFound('메시지');

    let body: FeedbackResponse;
    if (message.feedback) {
      body = { feedback: message.feedback, fallback: false };
    } else {
      const { result, fallback } = await generateFeedback(
        ai,
        thread.scenario,
        thread.persona,
        messages.slice(0, index + 1),
      );
      if (!fallback) {
        await db.execute({
          sql: 'UPDATE roleplay_messages SET feedback_json = ? WHERE id = ?',
          args: [JSON.stringify(result), message.id],
        });
      }
      body = { feedback: result, fallback };
    }
    res.json(body);
  });

  return router;
}
