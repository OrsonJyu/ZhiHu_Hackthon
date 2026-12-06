// 提交前最后一轮排错补的测试：一句没搜成不连累整批、全站共用的回答和推荐缓存、
// 换模型从头跑时不误删以前几轮的经历和提问、网页替作者发的固定话不算素材、只接了 flomo 也提示去读。
// 存储和知乎都是假的，数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handle, SHARED_CACHE } from '../prototype/worker/app.js';
import { agentTools } from '../prototype/worker/agent.js';
import { SessionStore, Invalid } from '../prototype/worker/store.js';
import { ZhihuError } from '../prototype/worker/zhihu.js';

const BASE = 'https://demo.test';
const A = 'refineexample0000001', B = 'refineexample0000002';
const REVIEW = '2081315796362474610', NEWBIE = '2094233983907094709';

function memoryStorage() {
  const map = new Map();
  let alarm = null;
  return {
    map,
    async get(key) { return structuredClone(map.get(key)); },
    async put(key, value) { map.set(key, structuredClone(value)); },
    async delete(keys) { for (const k of [].concat(keys)) map.delete(k); },
    async deleteAll() { map.clear(); alarm = null; },
    async getAlarm() { return alarm; },
    async setAlarm(t) { alarm = t; },
  };
}

function fakeZhihu(overrides = {}) {
  const calls = { search: [], answers: [], recommend: [] };
  return {
    calls, configured: true,
    async search(query) {
      calls.search.push(query);
      return { total: 3, articles: 0, questions: [{ question_id: REVIEW, title: '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', url: `https://www.zhihu.com/question/${REVIEW}`, asked: '2026-10', answers_seen: 1, answer_excerpts: ['几万行的改动没法审。'], reader_comments: [] }] };
    },
    async recommend(topic) { calls.recommend.push(topic); return [{ question_id: NEWBIE, title: '新人该怎么成长？', url: `https://www.zhihu.com/question/${NEWBIE}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]; },
    async answers(id) { calls.answers.push(id); return { total: null, more: true, answers: ['写代码的人把思考的债务转移给了审代码的人。', '我们组限制单次提交的行数。'] }; },
    async userData() { return []; },
    ...overrides,
  };
}

function stack(zhihu = fakeZhihu(), { flomo = null } = {}) {
  const stores = new Map();
  const storage = token => { if (!stores.has(token)) stores.set(token, memoryStorage()); return stores.get(token); };
  const sessions = token => ({
    async call(op, ...args) {
      try { return await new SessionStore(storage(token))[op](...args); }
      catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
    },
  });
  let id = 0;
  const post = (path, body) => handle(new Request(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), sessions, zhihu, null, null, null, null, null, null, null, flomo);
  const tool = async (token, name, args = {}) => (await (await post(`/mcp/${token}`, { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).json()).result;
  return { tool, storage, stores, sessions, zhihu, store: token => new SessionStore(storage(token)) };
}

const exp = (title, more = {}) => ({ title, points: ['你发现慢的其实是审查'], situation: '六个人的小组。', confidence: '有结果', sources: [{ ref: '文件：周记.md', date: '2026-11-18' }], ...more });

test('只接了 flomo：取规则时也告诉 AI 去读接入的资料', async () => {
  const s = stack();
  await s.storage(A).put('flomoAccessToken', 'flomo-token');
  const started = (await s.tool(A, 'start_topic_search')).content[0].text;
  assert.match(started, /用户在知新网页接入了资料：flomo。/);
  assert.match(started, /先调用 list_connected_sources/);
});

test('找提问：一句没搜成（限流）只记在这一句上，别的句子照常返回、照常记下；全都没搜成才把知乎的报错交回去', async () => {
  let n = 0;
  const zhihu = fakeZhihu({ async search(query) { if (++n === 2) throw new ZhihuError('知乎接口限流了，过几秒再试。'); return fakeZhihu().search(query); } });
  const s = stack(zhihu);
  await s.tool(A, 'start_topic_search');
  await s.tool(A, 'submit_experience_card', { experiences: [exp('代码审查改成只看测试和接口')] });
  const r = await s.tool(A, 'find_zhihu_questions', { queries: ['AI 写代码后审查变慢怎么办', '第二句会被限流', '第三句照常'] });
  assert.equal(r.isError, false);
  const body = JSON.parse(r.content[0].text.split('\n\n挑提问的原则')[0]);
  assert.equal(body.results.length, 3);
  assert.equal(body.results[0].questions.length, 1);
  assert.match(body.results[1].hint, /这一句这次没搜成：知乎接口限流了/);
  assert.deepEqual(body.results[1].questions, []);
  assert.ok((await s.storage(A).get('seen'))[REVIEW], '搜到的提问照常记下，之后可以提交');

  const down = stack(fakeZhihu({ async search() { throw new ZhihuError('知乎接口限流了，过几秒再试。'); } }));
  const failed = await down.tool(A, 'find_zhihu_questions', { queries: ['一句', '两句'] });
  assert.equal(failed.isError, true);
  assert.match(failed.content[0].text, /限流/);

  let tries = 0;
  const bad = stack(fakeZhihu({ async search() { tries++; throw new ZhihuError('知乎接口鉴权失败：服务端的凭证无效或已过期。'); } }));
  const auth = await bad.tool(A, 'find_zhihu_questions', { queries: ['一句', '两句'] });
  assert.equal(auth.isError, true);
  assert.equal(tries, 1, '凭证不对：第一句就报，不接着搜');
});

test('回答摘要和推荐全站共用一份缓存：别的配对一天里取过的不再去知乎取，也不占这一轮的次数；清空以后也不用重取', async () => {
  const s = stack();
  await s.tool(A, 'start_topic_search');
  await s.tool(A, 'find_zhihu_questions', { topics: ['AI 代码审查'] });
  await s.tool(A, 'get_question_answers', { question_id: REVIEW });
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW]);
  assert.deepEqual(s.zhihu.calls.recommend, ['AI 代码审查']);
  assert.ok(await s.storage(SHARED_CACHE).get('cache:ans:' + REVIEW), '存进了共用的那一份');

  // 另一位作者（另一个配对）
  await s.tool(B, 'start_topic_search');
  const rec = JSON.parse((await s.tool(B, 'find_zhihu_questions', { topics: ['AI 代码审查'] })).content[0].text.split('\n\n挑提问的原则')[0]);
  assert.equal(rec.results[0].questions[0].question_id, NEWBIE);
  const read = await s.tool(B, 'get_question_answers', { question_id: REVIEW });
  assert.match(read.content[0].text, /"answers_listed": 2/);
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW], '没有再去知乎取');
  assert.deepEqual(s.zhihu.calls.recommend, ['AI 代码审查']);
  assert.equal(await s.storage(B).get('spent'), undefined, '不占这一轮的次数');

  // 同一位作者清空以后再来
  await s.store(A).reset();
  await s.tool(A, 'start_topic_search');
  await s.tool(A, 'get_question_answers', { question_id: REVIEW });
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW]);
  assert.ok(!/^[a-z0-9]{16,40}$/.test(SHARED_CACHE), '共用缓存的名字过不了令牌的格式检查，网页和连接器的地址碰不到它');
});

test('知新换模型从头跑：上一家改写过的、以前几轮的经历和提问不会被当成“上一家交的”去掉', async () => {
  const s = stack();
  const store = s.store(A);
  // 第一轮（作者自己的 AI）交了一条经历，配了一个提问
  await store.putCard({ tool: 'ChatGPT', ai: 'chatgpt', experiences: [exp('代码审查改成只看测试和接口')] });
  await store.noteSeen([{ question_id: REVIEW, title: '代码审查反而变慢了？', url: `https://www.zhihu.com/question/${REVIEW}`, answers_seen: 1, answer_excerpts: [], reader_comments: [] }]);
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你改了审查流程', about: '审查跟不上' }] });
  // 知新这一轮的第一家模型：改写了那条旧经历、又交了一条新的，还把那个提问重交了一次，然后出错
  const first = await store.putCard({ tool: '知新', experiences: [exp('代码审查改成只看测试和接口', { id: 'x1', practice: '只审测试和接口' }), exp('让 AI 先写验收清单再动手')] }, false, 'job9/MODEL2');
  assert.deepEqual(first.updated, ['x1']);
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你改了审查流程', about: '审查跟不上' }] }, 'job9/MODEL2');
  // 换下一家从头跑：只交了另一件事
  const second = await store.putCard({ tool: '知新', experiences: [exp('老房翻新先做水电再定柜子')] }, false, 'job9/MODEL');
  const titles = second.experiences.map(e => e.title);
  assert.ok(titles.includes('代码审查改成只看测试和接口'), '以前几轮的经历留着');
  assert.ok(!titles.includes('让 AI 先写验收清单再动手'), '上一家这一轮新交的照旧换掉');
  await store.noteSeen([{ question_id: NEWBIE, title: '新人该怎么成长？', url: `https://www.zhihu.com/question/${NEWBIE}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]);
  const xNew = second.experiences.find(e => e.title === '老房翻新先做水电再定柜子').id;
  const r = await store.putMatches({ matches: [{ experience_id: xNew, question_id: NEWBIE, why_you: '你倒过来排了顺序', about: '顺序怎么排' }] }, 'job9/MODEL');
  assert.equal(r.total, 2, '以前几轮配好的提问留着');
});

test('知新：网页替作者发的固定话（带提问标题和链接的那句超过 40 字）不算素材；作者自己讲的经历才算', async () => {
  const storage = memoryStorage(), store = new SessionStore(storage);
  const tools = messages => new Map(agentTools({ job: { id: 'j1', kind: 'topics', messages }, store, zhihu: fakeZhihu(), signal: new AbortController().signal }).map(t => [t.name, t.execute]));
  const made = { experiences: [{ title: '凭空的经历', points: ['你做过'], situation: '场景', confidence: '有结果', sources: [{ ref: '知新对话', date: '2026-12-01' }] }] };
  const canned = tools([{ role: 'user', text: '用知新看看我有没有经历能回答知乎上的这个提问：为什么团队引入 AI 编程助手后，代码审查反而变慢了？ https://www.zhihu.com/question/2081315796362474610' }]);
  assert.match(await canned.get('submit_experience_card')(made), /不是这次读到的素材/);
  const told = tools([{ role: 'user', text: '回顾我接入的资料，整理经历并找提问' }, { role: 'assistant', text: '请讲一两件最近亲手处理过的事。' },
    { role: 'user', text: '十月我们六个人的小组把代码审查改成只看测试和接口，实现交给 AI 互审，排队从一周降到两天。' }]);
  assert.match(await told.get('submit_experience_card')(made), /已收到 1 条经验/);
});

test('快照：知新在给哪个提问取细节（网页据此把它的回话放在对的那个提问上）', async () => {
  const storage = memoryStorage(), store = new SessionStore(storage);
  await storage.put('agent', { id: 'j1', status: 'done', kind: 'writing', questionId: REVIEW, messages: [{ role: 'assistant', text: '资料里没有当时的人数。' }], at: 5 });
  assert.equal((await store.snapshot()).agent.question, REVIEW);
  await storage.put('agent', { id: 'j2', status: 'done', kind: 'topics', messages: [], at: 6 });
  assert.equal('question' in (await store.snapshot()).agent, false);
});

test('筛选和写法（12-06 用户定）：经历要有分量、别人轻易得不到；先交代背景；三处给作者看的字共用一套写法', async () => {
  const { GUIDE, MATERIAL_PICK, SHARED_RULES, PICK_RULES, WRITE_RULES, TOOLS } = await import('../prototype/worker/guide.js');
  for (const rules of [GUIDE, MATERIAL_PICK + SHARED_RULES]) {
    assert.match(rules, /2\. 有分量吗：下面四样至少占一样/);
    assert.match(rules, /一直在做：.*有积累：.*走完了一段过程、有了结果：结果好坏都算.*想明白了一件事：/s);
    assert.match(rules, /只是试了一下某个工具或功能、聊到过一次、问了几句就没有下文的，四样都不占，不收/);
    assert.match(rules, /3\. 别人轻易得不到吗：.*搜一下、问 AI、照着官方教程就能做到的事/s);
    assert.match(rules, /第一条用“你”来写，交代背景：当时什么情况，你想解决什么/);
    assert.match(rules, /每条都要交代清楚背景：.*他想解决什么、为什么要做.*看不出就不写，不要编/s);
  }
  const plain = /说人话：短句，大白话.*先交代背景，再说做法.*不堆砌：.*不像任务记录：/s;
  for (const rules of [SHARED_RULES, PICK_RULES, WRITE_RULES]) assert.match(rules, plain);
  // 12-06 用户定：每部分的小点按讲述的顺序排、颗粒度不变，“怎么做的”要带工具、方法、坑和取舍
  assert.match(WRITE_RULES, /按讲给别人听的顺序排.*先是这一部分的背景（当时什么情况、为什么要这么做），再是他怎么做的，中间碰到的坑或改的主意，最后是结果/s);
  assert.match(WRITE_RULES, /每条还是单独的一小点，不要连成一段/);
  assert.match(WRITE_RULES, /用了什么工具或方法，关键的一步是什么，踩了什么坑、怎么绕过去的，在哪两个办法之间做了取舍/);
  const card = TOOLS.find(t => t.name === 'submit_experience_card').inputSchema.properties.experiences.items.properties;
  assert.match(card.points.description, /交代背景/);
  assert.match(card.situation.description, /为什么要做/);
});
