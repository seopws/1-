import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

export type AiErrorKind = 'not_configured' | 'blocked' | 'rate_limited' | 'invalid_output' | 'unavailable';

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    options?: ErrorOptions,
  ) {
    super(`AI 호출 실패: ${kind}`, options);
  }
}

export interface AiRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
}

export interface Ai {
  readonly enabled: boolean;
  generate<T>(request: AiRequest<T>): Promise<T>;
}

export interface GeminiOptions {
  apiKey: string | undefined;
  model: string;
  fallbackModel: string;
}

const TIMEOUT_MS = 25_000;

const BLOCKED_REASONS = new Set<FinishReason>([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/** Gemini가 지원한다고 밝힌 키워드만 남긴다. 빈 문자열은 응답을 받은 뒤 zod로 거른다. */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema, {
    override: ({ jsonSchema: node }) => {
      delete node.minLength;
    },
  });
  return jsonSchema;
}

/** 코드 블록이나 앞뒤 설명이 섞여 와도 JSON 본문만 꺼내 검증한다. */
export function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const candidates = [text, text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
  let cause: unknown;
  for (const candidate of candidates) {
    try {
      return schema.parse(JSON.parse(candidate));
    } catch (error) {
      cause = error;
    }
  }
  throw new AiError('invalid_output', { cause });
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof ApiError) {
    if (error.status === 429) return new AiError('rate_limited', { cause: error });
    if (error.status === 400 || error.status === 401 || error.status === 403) {
      return new AiError('not_configured', { cause: error });
    }
  }
  return new AiError('unavailable', { cause: error });
}

export function createGemini({ apiKey, model, fallbackModel }: GeminiOptions): Ai {
  const client = apiKey
    ? new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS, retryOptions: { attempts: 1 } } })
    : null;

  async function callModel<T>(ai: GoogleGenAI, modelId: string, request: AiRequest<T>): Promise<T> {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: request.prompt,
      config: {
        systemInstruction: request.system,
        temperature: request.temperature,
        responseMimeType: 'application/json',
        responseJsonSchema: toGeminiSchema(request.schema),
        // 짧은 대화 답장이라 추론을 가장 낮은 단계로 둔다. MINIMAL은 3.8 Flash가 거부한다.
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const finishReason = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || (finishReason && BLOCKED_REASONS.has(finishReason))) {
      throw new AiError('blocked');
    }
    return parseJson(response.text ?? '', request.schema);
  }

  return {
    enabled: client !== null,
    async generate(request) {
      if (!client) throw new AiError('not_configured');
      try {
        return await callModel(client, model, request);
      } catch (error) {
        const first = toAiError(error);
        // 차단된 내용이나 잘못된 키는 모델을 바꿔도 결과가 같다.
        if (first.kind === 'blocked' || first.kind === 'not_configured') throw first;
        console.warn(`Gemini ${model} 실패(${first.kind}), ${fallbackModel}로 다시 시도합니다.`);
      }
      try {
        return await callModel(client, fallbackModel, request);
      } catch (error) {
        throw toAiError(error);
      }
    },
  };
}
