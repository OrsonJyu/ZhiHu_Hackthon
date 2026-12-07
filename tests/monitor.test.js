// 开发者监控：用量换算、按小时累计、隐藏地址的密钥校验
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMetrics, hourKey, monitorResponse, readMetrics, record, usageCounts } from '../prototype/worker/monitor.js';

// 够用的 Durable Object storage：get / put / list(prefix, end, limit) / delete(keys)
function memoryStorage() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.get(k); },
    async put(k, v) { m.set(k, structuredClone(v)); },
    async delete(keys) { for (const k of keys) m.delete(k); },
    async list({ prefix = '', end, limit = Infinity } = {}) {
      return new Map([...m].filter(([k]) => k.startsWith(prefix) && (end === undefined || k < end)).sort().slice(0, limit));
    },
  };
}

test('监控：三种用量写法换成同一组计数，缓存命中单独记', () => {
  assert.deepEqual(usageCounts('agent:collect', 'm1', { requests: 4, inputTokens: 100, outputTokens: 20, inputTokensDetails: [{ cached_tokens: 30 }, { cached_tokens: 10 }] }),
    { 'tok|m1|agent:collect|in': 100, 'tok|m1|agent:collect|cached': 40, 'tok|m1|agent:collect|out': 20, 'tok|m1|agent:collect|req': 4, 'tok|m1|agent:collect|calls': 1 });
  assert.deepEqual(usageCounts('guess:x', 'm2', { input_tokens: 7, output_tokens: 3, input_tokens_details: { cached_tokens: 2 } }),
    { 'tok|m2|guess:x|in': 7, 'tok|m2|guess:x|cached': 2, 'tok|m2|guess:x|out': 3, 'tok|m2|guess:x|req': 1, 'tok|m2|guess:x|calls': 1 });
  assert.deepEqual(usageCounts('guess:y', 'm3', { prompt_tokens: 5, completion_tokens: 1 })['tok|m3|guess:y|cached'], 0);
  assert.deepEqual(usageCounts('guess:z', 'm4', undefined), {});
});

test('监控：同一小时累加，换小时时删掉 8 天前的', async () => {
  const s = memoryStorage();
  const old = hourKey(Date.now() - 9 * 24 * 3600e3), keep = hourKey(Date.now() - 2 * 24 * 3600e3), now = hourKey();
  await s.put('h:' + old, { runs_ok: 1 });
  await s.put('h:' + keep, { runs_ok: 2 });
  await addMetrics(s, now, { runs_ok: 1, logins: 0 });
  await addMetrics(s, now, { runs_ok: 2, 'tok|m|k|in': 50 });
  assert.deepEqual(await readMetrics(s), { [keep]: { runs_ok: 2 }, [now]: { runs_ok: 3, 'tok|m|k|in': 50 } });
});

test('监控：没有 SESSIONS 时不记，也不报错', async () => {
  await record({}, { runs_ok: 1 });
  await record(undefined, { runs_ok: 1 });
});

test('监控：隐藏地址只认对的密钥，其他情况当不存在', async () => {
  const read = async () => ({ hours: {} });
  const req = (path, auth) => new Request('https://x.test' + path, auth ? { headers: { Authorization: auth } } : {});
  assert.equal(await monitorResponse(req('/internal/metrics', 'Bearer s3cret'), {}, read), null, '没配密钥');
  assert.equal(await monitorResponse(req('/internal/metrics'), { MONITOR_TOKEN: 's3cret' }, read), null, '没带密钥');
  assert.equal(await monitorResponse(req('/internal/metrics', 'Bearer s3creX'), { MONITOR_TOKEN: 's3cret' }, read), null, '密钥不对');
  assert.equal(await monitorResponse(req('/internal/metrics', 'Bearer s3cret!'), { MONITOR_TOKEN: 's3cret' }, read), null, '长度不对');
  assert.equal(await monitorResponse(req('/api/hot', 'Bearer s3cret'), { MONITOR_TOKEN: 's3cret' }, read), null, '别的地址');
  const ok = await monitorResponse(req('/internal/metrics', 'Bearer s3cret'), { MONITOR_TOKEN: 's3cret' }, read);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(Object.keys(await ok.json()).sort(), ['at', 'hours']);
});
