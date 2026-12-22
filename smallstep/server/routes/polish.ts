import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { LIMITS } from '../../shared/constants.js';
import { polishDraft } from '../services/coach.js';
import type { Ai } from '../services/gemini.js';

const inputSchema = z.object({
  draft: z
    .string()
    .trim()
    .min(LIMITS.polishMin, '다듬을 초안을 적어 주세요.')
    .max(LIMITS.polishMax, `초안은 ${LIMITS.polishMax}자까지 넣을 수 있어요.`),
});

/** 초안은 저장하지 않는다. */
export function polishRoutes(ai: Ai, aiLimiter: RequestHandler): Router {
  const router = Router();
  router.post('/', aiLimiter, async (req, res) => {
    res.json(await polishDraft(ai, inputSchema.parse(req.body).draft));
  });
  return router;
}
