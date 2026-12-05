// 猜你想答用的模型调用：请求格式、解析和出错
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guessModel, ModelError } from '../prototype/worker/guess-model.js';

const fakeFetch = (reply, status = 200) => {
  const requests = [];
  return { requests, fetch: async (url, init) => { requests.push({ url, ...init, body: JSON.parse(init.body) }); return new Response(JSON.stringify(reply), { status }); } };
};
const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };

test('猜你想答的模型：没配 Key 就不用模型', () => {
  assert.equal(guessModel({ MODEL_BASE_URL: 'https://api.openai.com/v1' }), null);
});

test('猜你想答的模型：Responses 接口，默认 gpt-6-luna、推理强度 medium，按 JSON 格式返回', async () => {
  const f = fakeFetch({ output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }] });
  const brain = guessModel({ MODEL_API_KEY: 'test-key', MODEL_BASE_URL: 'https://api.openai.com/v1/', MODEL_API: 'responses', MODEL_NAME: 'gpt-6.2-sol' }, { fetch: f.fetch });
  assert.equal(brain.name, 'gpt-6-luna', '不跟知新 agent 用同一个模型');
  assert.deepEqual(await brain.json('probe', '说明', { a: 1 }, schema), { ok: true });
  const r = f.requests[0];
  assert.equal(r.url, 'https://api.openai.com/v1/responses');
  assert.equal(r.headers.Authorization, 'Bearer test-key');
  assert.equal(r.body.model, 'gpt-6-luna');
  assert.deepEqual(r.body.reasoning, { effort: 'medium' });
  assert.equal(r.body.instructions, '说明');
  assert.equal(r.body.input, '{"a":1}');
  assert.deepEqual(r.body.text.format, { type: 'json_schema', name: 'probe', schema, strict: true });
});

test('猜你想答的模型：没写 MODEL_API 时走 Chat Completions；模型和强度可以单独配', async () => {
  const f = fakeFetch({ choices: [{ message: { content: '{"ok":false}' } }] });
  const brain = guessModel({ MODEL_API_KEY: 'test-key', MODEL_BASE_URL: 'https://example.test/v1', GUESS_MODEL_NAME: 'some-model' }, { fetch: f.fetch });
  assert.deepEqual(await brain.json('probe', '说明', '原文', schema), { ok: false });
  const r = f.requests[0];
  assert.equal(r.url, 'https://example.test/v1/chat/completions');
  assert.equal(r.body.model, 'some-model');
  assert.deepEqual(r.body.messages, [{ role: 'system', content: '说明' }, { role: 'user', content: '原文' }]);
  assert.deepEqual(r.body.response_format, { type: 'json_schema', json_schema: { name: 'probe', schema, strict: true } });
});

test('猜你想答的模型：服务报错、格式不对都抛 ModelError，不带 Key', async () => {
  const bad = guessModel({ MODEL_API_KEY: 'test-key', MODEL_BASE_URL: 'https://x.test', MODEL_API: 'responses' }, { fetch: fakeFetch({ error: { message: 'Rate limit reached' } }, 429).fetch });
  await assert.rejects(() => bad.json('p', 'i', {}, schema), e => e instanceof ModelError && /HTTP 429/.test(e.message) && !/test-key/.test(e.message));
  const junk = guessModel({ MODEL_API_KEY: 'test-key', MODEL_BASE_URL: 'https://x.test', MODEL_API: 'responses' }, { fetch: fakeFetch({ output: [{ type: 'message', content: [{ type: 'output_text', text: '不是 JSON' }] }] }).fetch });
  await assert.rejects(() => junk.json('p', 'i', {}, schema), ModelError);
});
