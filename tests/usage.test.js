// 开发者监控：模型用量写进 Worker 日志的格式
import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import { logUsage } from '../prototype/worker/usage.js';
import { guessModel } from '../prototype/worker/guess-model.js';

function captured(fn) {
  const log = mock.method(console, 'log', () => {});
  try { return Promise.resolve(fn()).then(() => log.mock.calls.map(c => JSON.parse(c.arguments[0]))); }
  finally { setImmediate(() => log.mock.restore()); }
}

test('用量：Agents SDK、Responses、Chat Completions 三种字段都换成 input/output/total', async () => {
  const lines = await captured(() => {
    logUsage('agent:collect', 'm1', { requests: 4, inputTokens: 100, outputTokens: 20, totalTokens: 120 });
    logUsage('guess:x', 'm2', { input_tokens: 7, output_tokens: 3 });
    logUsage('guess:y', 'm3', { prompt_tokens: 5, completion_tokens: 1 });
    logUsage('guess:z', 'm4', undefined);
  });
  assert.deepEqual(lines, [
    { event: 'model_usage', kind: 'agent:collect', model: 'm1', input: 100, output: 20, total: 120, requests: 4 },
    { event: 'model_usage', kind: 'guess:x', model: 'm2', input: 7, output: 3, total: 10, requests: 1 },
    { event: 'model_usage', kind: 'guess:y', model: 'm3', input: 5, output: 1, total: 6, requests: 1 },
  ]);
});

test('用量：猜你想答每调一次模型就记一行', async () => {
  const reply = { output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }], usage: { input_tokens: 11, output_tokens: 2 } };
  const brain = guessModel({ MODEL_API_KEY: 'k', MODEL_BASE_URL: 'https://api.openai.com/v1', MODEL_API: 'responses' }, { fetch: async () => new Response(JSON.stringify(reply)) });
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
  const lines = await captured(() => brain.json('probe', '说明', 'x', schema));
  assert.deepEqual(lines, [{ event: 'model_usage', kind: 'guess:probe', model: 'gpt-6-luna', input: 11, output: 2, total: 13, requests: 1 }]);
});
