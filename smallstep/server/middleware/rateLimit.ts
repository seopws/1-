import { Router, type RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';
import { HttpError } from '../lib/errors.js';
import { sessionIdOf } from './session.js';

const MINUTE = 60_000;

const reject: Options['handler'] = (_req, _res, next) => {
  next(new HttpError(429, 'TOO_MANY', '요청이 잠깐 몰렸어요. 1분쯤 쉬었다가 다시 시도해 주세요.', true));
};

const common = { standardHeaders: 'draft-8', legacyHeaders: false, handler: reject } as const;

export const createApiLimiter = (): RequestHandler =>
  rateLimit({ ...common, windowMs: MINUTE, limit: 300 });

/**
 * 가입이 없어 세션 ID는 얼마든지 새로 만들 수 있다. 그래서 세션과 IP 양쪽을 제한한다.
 * 학교 와이파이처럼 여럿이 한 IP를 쓰는 경우를 생각해 IP 쪽은 넉넉하게 둔다.
 */
export const createAiLimiter = (): RequestHandler =>
  Router().use(
    rateLimit({ ...common, windowMs: MINUTE, limit: 12, keyGenerator: (req) => `s:${sessionIdOf(req)}` }),
    rateLimit({ ...common, windowMs: MINUTE, limit: 60, keyGenerator: (req) => `ip:${ipKeyGenerator(req.ip ?? '')}` }),
  );
