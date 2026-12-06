// 备用知乎 Access Secret（D041）：主 Secret 额度用完或鉴权失败时换备用的；只有公开数据的接口换；用完的记到北京时间零点、最多一小时。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zhihuClient, nextBeijingMidnight, ZhihuError } from '../prototype/worker/zhihu.js';

const Q = '2094233983907094709';
const OK = {
  recommend: { Code: 0, Data: { Items: [{ Title: '新人怎么成长？', Url: `https://www.zhihu.com/question/${Q}` }] } },
  answers: { Code: 0, Data: { Items: [{ Summary: '一条回答的摘要。' }], Paging: { IsEnd: true } } },
  search: { Code: 0, Data: { Items: [{ Title: '题', Url: `https://www.zhihu.com/question/${Q}/answer/1`, ContentText: '回答' }] } },
  user: { Code: 0, Data: { Items: [{ Title: '我的回答', Summary: '摘要', ContentType: 'answer' }] } },
};
const quota = (id, left) => ({ Code: 0, Data: [{ APIID: id, APIName: id === 'question_discovery' ? '问题发现' : id, TotalQuota: 100, RemainingQuota: left }] });

// 假知乎：每个 Secret 一种状态。ok 正常；used 当天这类额度用完（30001，查额度剩 0）；auth 鉴权失败；limit 只是限流；cap 回 30002
function fakeZhihu(states) {
  const requests = [];
  const fetch = async (url, init) => {
    const u = new URL(url), secret = init.headers.Authorization.replace('Bearer ', '');
    requests.push({ path: u.pathname.replace('/api/v1', ''), secret, oauth: init.headers['X-OAuth-Token'] || null });
    const state = states[secret] || 'auth';
    const group = u.searchParams.get('APIIDs');
    let body;
    if (state === 'auth') body = { Code: 20001, Message: 'Authorization failed' };
    else if (u.pathname.endsWith('/quota')) body = quota(group, state === 'used' ? 0 : 40);
    else if (state === 'used' || state === 'limit') body = { Code: 30001, Message: 'limit' };
    else if (state === 'cap') body = { Code: 30002, Message: 'quota exhausted' };
    else if (u.pathname.endsWith('/question_recommendations')) body = OK.recommend;
    else if (u.pathname.endsWith('/question_answers')) body = OK.answers;
    else if (u.pathname.endsWith('/zhihu_search')) body = OK.search;
    else body = OK.user;
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetch, requests, states };
}
const env = { ZHIHU_ACCESS_SECRET: 'main', ZHIHU_ACCESS_SECRET_2: 'spare' };
const used = (reqs, secret) => reqs.filter(r => r.secret === secret && r.path !== '/quota').length;

test('主 Secret 的“问题发现”用完了：换备用的重发这一次，之后直接用备用的，不再先撞主的', async () => {
  const z = fakeZhihu({ main: 'used', spare: 'ok' });
  const bench = new Map();
  const warn = console.warn; const warned = []; console.warn = (...a) => warned.push(a.join(' '));
  try {
    const recs = await zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).recommend('新人 成长');
    assert.deepEqual(recs.map(q => q.question_id), [Q]);
  } finally { console.warn = warn; }
  assert.deepEqual(z.requests.map(r => [r.secret, r.path]), [
    ['main', '/user/question_recommendations'], ['main', '/user/question_recommendations'], ['main', '/user/question_recommendations'],
    ['main', '/quota'], ['spare', '/user/question_recommendations'],
  ], '主的被挡三次后查额度，确认用完了才换');
  assert.match(warned.join('\n'), /secret #1 question_discovery quota used up, trying backup/);
  assert.doesNotMatch(warned.join('\n'), /main|spare/, '日志里不写 Secret');

  // 同一份记录的新客户端（同一个 Worker 实例里的下一次请求）：回答摘要和推荐同一组，直接走备用的
  z.requests.length = 0;
  const got = await zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).answers(Q);
  assert.deepEqual(got.answers, ['一条回答的摘要。']);
  assert.deepEqual(z.requests.map(r => r.secret), ['spare']);

  // 别的额度组不受影响：知乎搜索仍先用主的
  z.states.main = 'ok';
  z.requests.length = 0;
  await zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).search('代码审查');
  assert.deepEqual(z.requests.map(r => r.secret), ['main']);
});

test('主 Secret 好好的就只用主的；只是限流、或者参数错了不换', async () => {
  const z = fakeZhihu({ main: 'ok', spare: 'ok' });
  await zhihuClient(env, { fetch: z.fetch, gapMs: 0 }).recommend('新人 成长');
  assert.equal(used(z.requests, 'spare'), 0);

  const limited = fakeZhihu({ main: 'limit', spare: 'ok' });
  await assert.rejects(() => zhihuClient(env, { fetch: limited.fetch, gapMs: 0 }).recommend('新人 成长'), /限流了/);
  assert.equal(used(limited.requests, 'spare'), 0, '限流时换账号也绕不过去，不换');

  const bad = { Code: 10001, Message: 'invalid param' };
  const reqs = [];
  const client = zhihuClient(env, { gapMs: 0, fetch: async (url, init) => { reqs.push(init.headers.Authorization); return new Response(JSON.stringify(bad)); } });
  await assert.rejects(() => client.search('x'), /10001/);
  assert.deepEqual(reqs, ['Bearer main']);
});

test('主 Secret 鉴权失败、或回 30002：换备用的；鉴权失败的 10 分钟内所有公开接口都不再试它', async () => {
  const z = fakeZhihu({ main: 'auth', spare: 'ok' });
  const bench = new Map();
  const warn = console.warn; console.warn = () => {};
  try {
    const found = await zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).search('代码审查');
    assert.equal(found.questions.length, 1);
    assert.deepEqual(z.requests.map(r => r.secret), ['main', 'spare']);
    z.requests.length = 0;
    await zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).recommend('新人 成长');
    assert.deepEqual(z.requests.map(r => r.secret), ['spare'], '换了一类接口也直接用备用的');

    const capped = fakeZhihu({ main: 'cap', spare: 'ok' });
    await zhihuClient(env, { fetch: capped.fetch, gapMs: 0 }).answers(Q);
    assert.deepEqual(capped.requests.map(r => r.secret), ['main', 'spare']);
  } finally { console.warn = warn; }
});

test('两个都用完了：照实说额度用完了；记住以后不再发请求，过了北京时间零点再试', async () => {
  const z = fakeZhihu({ main: 'used', spare: 'used' });
  const bench = new Map();
  let clock = Date.UTC(2026, 11, 6, 10, 46); // 北京时间 18:46
  const client = () => zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench, now: () => clock });
  const warn = console.warn; console.warn = () => {};
  try {
    await assert.rejects(() => client().recommend('新人 成长'), e => e instanceof ZhihuError && /今天的额度用完了（问题发现每天 100 次）/.test(e.message));
    assert.deepEqual([used(z.requests, 'main'), used(z.requests, 'spare')], [3, 3]);

    z.requests.length = 0;
    await assert.rejects(() => client().answers(Q), /今天的额度用完了/);
    assert.equal(z.requests.length, 0, '记着用完了：不再去撞');

    clock += 30 * 60e3; // 半小时后仍记着
    await assert.rejects(() => client().answers(Q), /今天的额度用完了/);
    assert.equal(z.requests.length, 0);

    clock = Date.UTC(2026, 11, 6, 16, 0); // 北京时间零点：额度重置，主的又能用
    z.states.main = 'ok';
    await client().answers(Q);
    assert.deepEqual(z.requests.map(r => r.secret), ['main']);
  } finally { console.warn = warn; }
});

test('记“用完了”最多一小时：知乎中途加了额度也能接上', async () => {
  const z = fakeZhihu({ main: 'used', spare: 'ok' });
  const bench = new Map();
  let clock = Date.UTC(2026, 11, 6, 2, 0); // 北京时间 10:00，离零点还有 14 小时
  const client = () => zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench, now: () => clock });
  const warn = console.warn; console.warn = () => {};
  try {
    await client().recommend('新人 成长');
    z.states.main = 'ok';
    z.requests.length = 0;
    clock += 59 * 60e3;
    await client().recommend('新人 成长');
    assert.deepEqual(z.requests.map(r => r.secret), ['spare']);
    z.requests.length = 0;
    clock += 2 * 60e3;
    await client().recommend('新人 成长');
    assert.deepEqual(z.requests.map(r => r.secret), ['main']);
  } finally { console.warn = warn; }
});

test('带知乎登录 Token 的用户数据只用主 Secret，不换；登录过期不记在 Secret 头上', async () => {
  const z = fakeZhihu({ main: 'used', spare: 'ok' });
  const bench = new Map();
  await assert.rejects(() => zhihuClient(env, { fetch: z.fetch, gapMs: 0, bench }).userData('oauth-x', 'contents'), /今天的额度用完了/);
  assert.equal(used(z.requests, 'spare'), 0);
  assert.ok(z.requests.every(r => r.secret === 'main'));

  const expired = fakeZhihu({ main: 'auth', spare: 'ok' });
  const b2 = new Map();
  await assert.rejects(() => zhihuClient(env, { fetch: expired.fetch, gapMs: 0, bench: b2 }).userData('oauth-x', 'contents'), /鉴权失败/);
  assert.equal(b2.size, 0, '带登录 Token 的鉴权失败可能是登录过期，不把主 Secret 记成坏的');
  expired.states.main = 'ok';
  expired.requests.length = 0;
  await zhihuClient(env, { fetch: expired.fetch, gapMs: 0, bench: b2 }).search('x');
  assert.deepEqual(expired.requests.map(r => r.secret), ['main']);
});

test('没配备用的：和以前一样，只是用完了会记住、不反复去撞；只配了备用的也能用；两个填成一样只算一个', async () => {
  const z = fakeZhihu({ main: 'used' });
  const bench = new Map();
  const only = { ZHIHU_ACCESS_SECRET: 'main' };
  await assert.rejects(() => zhihuClient(only, { fetch: z.fetch, gapMs: 0, bench }).recommend('x'), /今天的额度用完了/);
  z.requests.length = 0;
  await assert.rejects(() => zhihuClient(only, { fetch: z.fetch, gapMs: 0, bench }).recommend('x'), /今天的额度用完了/);
  assert.equal(z.requests.length, 0);

  const spareOnly = fakeZhihu({ spare: 'ok' });
  const c = zhihuClient({ ZHIHU_ACCESS_SECRET: ' ', ZHIHU_ACCESS_SECRET_2: 'spare' }, { fetch: spareOnly.fetch, gapMs: 0 });
  assert.equal(c.configured, true);
  await c.search('x');
  assert.deepEqual(spareOnly.requests.map(r => r.secret), ['spare']);

  const same = fakeZhihu({ main: 'used' });
  await assert.rejects(() => zhihuClient({ ZHIHU_ACCESS_SECRET: 'main', ZHIHU_ACCESS_SECRET_2: 'main ' }, { fetch: same.fetch, gapMs: 0 }).recommend('x'), /额度用完了/);
  assert.equal(used(same.requests, 'main'), 3, '同一个 Secret 不试第二遍');
});

test('北京时间零点', () => {
  assert.equal(new Date(nextBeijingMidnight(Date.UTC(2026, 11, 6, 10, 46))).toISOString(), '2026-12-06T16:00:00.000Z');
  assert.equal(new Date(nextBeijingMidnight(Date.UTC(2026, 11, 6, 16, 0))).toISOString(), '2026-12-07T16:00:00.000Z');
  assert.equal(new Date(nextBeijingMidnight(Date.UTC(2026, 11, 6, 15, 59))).toISOString(), '2026-12-06T16:00:00.000Z');
});

test('查两个 Secret 今天的额度：只给登录了的人看，不返回 Secret，一个查不到不影响另一个', async () => {
  const { handle } = await import('../prototype/worker/app.js');
  const z = fakeZhihu({ main: 'used', spare: 'auth' });
  const client = zhihuClient(env, { fetch: z.fetch, gapMs: 0 });
  const req = () => new Request('https://zhihu.test/api/quota');
  const out = await handle(req(), () => null, client, null, null, async () => null);
  assert.equal(out.status, 401);
  assert.equal(z.requests.length, 0);

  const res = await handle(req(), () => null, client, null, null, async () => ({ token: 'oauth-x' }));
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.doesNotMatch(body, /spare|Bearer/, '不带 Secret');
  const { secrets } = JSON.parse(body);
  assert.deepEqual(secrets.map(s => s.which), ['main', 'backup']);
  assert.deepEqual(secrets[0].quota.map(r => r.left), [0]);
  assert.match(secrets[1].error, /鉴权失败/);
  assert.ok(z.requests.every(r => r.path === '/quota'), '只查额度，不调业务接口');
});
