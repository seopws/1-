import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import type { Client } from '@libsql/client';
import { z } from 'zod';
import { LIMITS } from '../shared/constants.js';
import { createApp } from './app.js';
import { createDb, initDb } from './db/index.js';
import { streakUntil, weekOf } from './lib/dates.js';
import { feedbackSchema, polishSchema, signalSchema } from './services/coach.js';
import { AiError, parseJson, toGeminiSchema, type Ai, type AiErrorKind } from './services/gemini.js';

const dir = mkdtempSync(path.join(tmpdir(), 'smallstep-'));
const today = new Date().toISOString().slice(0, 10);

let db: Client;
let server: Server;
let base: string;
let failure: AiErrorKind | null = null;
let aiCalls = 0;

const AI_OUTPUT = {
  reply: '네, 오늘 좀 춥네요.',
  strength: '짧고 편했어요.',
  improvement: '고칠 점이 거의 없어요.',
  alternatives: ['안녕하세요.', '오늘 춥네요.'],
  friendly_probability_note: '친절일 수 있어요.',
  romantic_signal_note: '근거가 약해요.',
  uncertain_points: ['한 번으로는 몰라요.'],
  next_low_pressure_step: '가볍게 인사해 보세요.',
  plain: { text: '밥 먹을래요?', note: '사과를 뺐어요.' },
  friendly: { text: '배고픈데 밥 먹을래요?', note: '내 상태를 더했어요.' },
  relaxed: { text: '시간 되면 밥 먹어요.', note: '여지를 남겼어요.' },
  group_redirect: '좋아요, 다 같이 봐요.',
  declined: '네, 편할 때 봐요.',
};

const ai: Ai = {
  enabled: true,
  async generate({ schema }) {
    aiCalls += 1;
    if (failure) throw new AiError(failure);
    return schema.parse(AI_OUTPUT);
  },
};

async function call(session: string, method: string, url: string, body?: unknown) {
  const response = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Session-Id': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  db = createDb(`file:${path.join(dir, 'test.db')}`);
  await initDb(db);
  await initDb(db);
  server = createApp({ db, ai }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  failure = null;
  aiCalls = 0;
});

test('시드는 여러 번 초기화해도 14개다', async () => {
  const { rows } = await db.execute('SELECT COUNT(*) AS n FROM daily_missions WHERE is_default = 1');
  assert.equal(Number(rows[0]?.n), 14);
});

test('세션 ID가 없거나 UUID가 아니면 거절한다', async () => {
  assert.equal((await call('not-a-uuid', 'GET', '/journals')).status, 401);
});

test('미션을 완료하고 소감을 고치고 되돌린다', async () => {
  const me = randomUUID();
  const first = await call(me, 'GET', `/missions/today?date=${today}`);
  assert.equal(first.body.log, null);
  assert.equal(first.body.week.length, 7);

  assert.equal((await call(me, 'PUT', `/missions/logs/${today}`, {})).status, 204);
  await call(me, 'PUT', `/missions/logs/${today}`, { reflection: '생각보다 편했다' });
  const done = await call(me, 'GET', `/missions/today?date=${today}`);
  assert.deepEqual(done.body.log, { reflection: '생각보다 편했다' });
  assert.equal(done.body.mission.id, first.body.mission.id);
  assert.equal(done.body.weekDone, 1);
  assert.equal(done.body.weekRate, 33);
  assert.equal(done.body.streak, 1);

  await call(me, 'DELETE', `/missions/logs/${today}`);
  assert.equal((await call(me, 'GET', `/missions/today?date=${today}`)).body.log, null);
  assert.equal((await call(me, 'PUT', '/missions/logs/2020-01-01', {})).status, 400);
});

test('연습 대화는 답장이 와야 저장되고, 피드백은 요청할 때만 만들어 재사용한다', async () => {
  const me = randomUUID();
  const thread = (await call(me, 'POST', '/roleplay/threads', { scenario: 'meal', persona: 'busy' })).body;
  const url = `/roleplay/threads/${thread.id}`;
  assert.equal((await call(me, 'GET', url)).body.messages.length, 1);

  failure = 'unavailable';
  const failed = await call(me, 'POST', `${url}/messages`, { content: '밥 먹을래요?' });
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error.retryable, true);
  assert.equal((await call(me, 'GET', url)).body.messages.length, 1);

  failure = null;
  const sent = await call(me, 'POST', `${url}/messages`, { content: '밥 먹을래요?' });
  assert.equal(sent.status, 201);
  const [mine] = sent.body.messages;
  assert.equal(mine.feedback, null);

  const feedbackUrl = `${url}/messages/${mine.id}/feedback`;
  failure = 'unavailable';
  assert.equal((await call(me, 'POST', feedbackUrl)).body.fallback, true);
  failure = null;
  assert.equal((await call(me, 'POST', feedbackUrl)).body.fallback, false);
  const calls = aiCalls;
  assert.equal((await call(me, 'POST', feedbackUrl)).body.feedback.alternatives.length, 2);
  assert.equal(aiCalls, calls);

  await call(me, 'POST', `${url}/end`);
  assert.equal((await call(me, 'POST', `${url}/messages`, { content: '하나 더' })).status, 409);
});

test('정해진 횟수를 채우면 연습이 끝난다', async () => {
  const me = randomUUID();
  const thread = (await call(me, 'POST', '/roleplay/threads', { scenario: 'classroom', persona: 'calm' })).body;
  const inserts = Array.from({ length: LIMITS.roleplayTurns - 1 }, (_, i) => ({
    sql: `INSERT INTO roleplay_messages (id, thread_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)`,
    args: [randomUUID(), thread.id, `말 ${i}`, new Date().toISOString()],
  }));
  await db.batch(inserts, 'write');
  const last = await call(me, 'POST', `/roleplay/threads/${thread.id}/messages`, { content: '마지막' });
  assert.equal(last.body.thread.status, 'ended');
});

test('시그널: AI 장애면 일반 기준을 주되 저장하지 않고, 설정 오류와 차단은 그대로 알린다', async () => {
  const me = randomUUID();
  const body = { text: '먼저 커피 마시자고 했어요' };
  failure = 'invalid_output';
  assert.deepEqual(
    await call(me, 'POST', '/signals', body).then(({ body: b }) => [b.fallback, b.id]),
    [true, null],
  );
  failure = 'not_configured';
  assert.equal((await call(me, 'POST', '/signals', body)).body.error.code, 'AI_NOT_CONFIGURED');
  failure = 'blocked';
  assert.equal((await call(me, 'POST', '/signals', body)).status, 422);
  assert.equal((await call(me, 'GET', '/signals')).body.length, 0);

  failure = null;
  const saved = (await call(me, 'POST', '/signals', body)).body;
  assert.deepEqual(Object.keys(saved.result).sort(), [
    'friendly_probability_note',
    'next_low_pressure_step',
    'romantic_signal_note',
    'uncertain_points',
  ]);
  assert.equal((await call(me, 'GET', '/signals')).body[0].id, saved.id);
});

test('다듬기는 세 가지 말투와 후속 멘트를 준다', async () => {
  const { body } = await call(randomUUID(), 'POST', '/polish', { draft: '죄송한데 혹시 밥…' });
  assert.deepEqual(
    body.versions.map((version: { tone: string }) => version.tone),
    ['담백형', '친근형', '여유형'],
  );
  assert.ok(body.followUps.groupRedirect && body.followUps.declined);
});

test('다른 기기의 기록은 볼 수도 지울 수도 없고, 전체 삭제는 내 것만 지운다', async () => {
  const me = randomUUID();
  const other = randomUUID();
  const entry = { mood: '긴장했어요', content: { felt: '떨렸다', masked: '', honest: '' } };
  const mine = (await call(me, 'POST', '/journals', entry)).body;
  await call(other, 'POST', '/journals', entry);
  const thread = (await call(me, 'POST', '/roleplay/threads', { scenario: 'meal', persona: 'calm' })).body;
  await call(me, 'PUT', `/missions/logs/${today}`, {});
  await call(me, 'PATCH', '/session', { nickname: '민트' });

  await call(other, 'DELETE', `/journals/${mine.id}`);
  await call(other, 'DELETE', `/roleplay/threads/${thread.id}`);
  assert.equal((await call(other, 'GET', `/roleplay/threads/${thread.id}`)).status, 404);
  assert.equal((await call(me, 'GET', `/roleplay/threads/${thread.id}`)).body.messages.length, 1);
  assert.equal((await call(me, 'GET', '/journals')).body.entries.length, 1);

  assert.equal((await call(me, 'DELETE', '/session')).status, 204);
  assert.equal((await call(me, 'GET', '/journals')).body.entries.length, 0);
  assert.equal((await call(me, 'GET', '/session')).body.nickname, null);
  assert.equal((await call(me, 'GET', `/roleplay/threads/${thread.id}`)).status, 404);
  assert.equal((await call(other, 'GET', '/journals')).body.entries.length, 1);
  assert.equal((await call(me, 'POST', '/journals', entry)).status, 201);
});

test('빈 일기는 저장하지 않는다', async () => {
  const { status, body } = await call(randomUUID(), 'POST', '/journals', {
    mood: '긴장했어요',
    content: { felt: ' ', masked: '', honest: '' },
  });
  assert.equal(status, 400);
  assert.equal(body.error.message, '한 줄만이라도 적어 주세요.');
});

test('Gemini에 지원하지 않는 스키마 키워드를 보내지 않는다', () => {
  for (const schema of [feedbackSchema, signalSchema, polishSchema]) {
    assert.doesNotMatch(JSON.stringify(toGeminiSchema(schema)), /"(\$schema|minLength|maxLength|pattern)"/);
  }
});

test('AI 응답에서 JSON만 꺼낸다', () => {
  const schema = z.object({ reply: z.string().min(1) });
  assert.deepEqual(parseJson('```json\n{"reply":"네"}\n```', schema), { reply: '네' });
  for (const bad of ['', '죄송합니다', '{"reply":""}', '{"reply":"잘린']) {
    assert.throws(() => parseJson(bad, schema), { kind: 'invalid_output' });
  }
});

test('주간 범위와 연속 일수', () => {
  assert.deepEqual(weekOf('2026-03-01').at(0), '2026-02-23');
  assert.deepEqual(weekOf('2026-03-01').at(-1), '2026-03-01');
  const done = new Set(['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.equal(streakUntil('2026-03-01', done), 3);
  assert.equal(streakUntil('2026-03-02', done), 3);
  assert.equal(streakUntil('2026-03-03', done), 0);
});
