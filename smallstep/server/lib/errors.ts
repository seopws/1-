import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '../../shared/types.js';
import { AiError, type AiErrorKind } from '../services/gemini.js';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}

export const notFound = (what: string) =>
  new HttpError(404, 'NOT_FOUND', `${what}을(를) 찾지 못했어요. 이미 지워졌을 수 있어요.`);

const AI_ERRORS: Record<AiErrorKind, HttpError> = {
  not_configured: new HttpError(
    503,
    'AI_NOT_CONFIGURED',
    'AI 연결이 아직 준비되지 않았어요. 서버 설정이 필요한 문제라 다시 눌러도 같아요.',
  ),
  blocked: new HttpError(
    422,
    'AI_BLOCKED',
    'AI가 답하기 어려운 내용이 들어 있어요. 표현을 조금 바꿔서 보내 주세요.',
  ),
  rate_limited: new HttpError(429, 'AI_BUSY', '지금 요청이 몰려 있어요. 1분쯤 뒤에 다시 시도해 주세요.', true),
  invalid_output: new HttpError(502, 'AI_FAILED', 'AI 답변이 온전히 오지 않았어요. 다시 시도해 주세요.', true),
  unavailable: new HttpError(502, 'AI_FAILED', 'AI 연결이 잠깐 끊겼어요. 다시 시도해 주세요.', true),
};

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof AiError) return AI_ERRORS[error.kind];
  if (error instanceof ZodError) {
    return new HttpError(400, 'INVALID_INPUT', error.issues[0]?.message ?? '입력을 다시 확인해 주세요.');
  }
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 404) return new HttpError(404, 'NOT_FOUND', '없는 파일이에요.');
  if (status === 413) return new HttpError(413, 'TOO_LARGE', '내용이 너무 길어요. 조금 줄여서 보내 주세요.');
  if (status === 400) return new HttpError(400, 'INVALID_INPUT', '요청 형식이 올바르지 않아요.');
  return new HttpError(500, 'INTERNAL', '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.', true);
}

export const apiNotFound: RequestHandler = () => {
  throw new HttpError(404, 'NOT_FOUND', '없는 주소예요.');
};

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const http = toHttpError(error);
  // 대화·일기 본문이 로그에 남지 않도록 경로와 에러만 기록한다.
  if (http.status >= 500) console.error(`${req.method} ${req.baseUrl}${req.path}`, error);
  const body: ApiErrorBody = {
    error: { code: http.code, message: http.message, retryable: http.retryable },
  };
  res.status(http.status).json(body);
};
