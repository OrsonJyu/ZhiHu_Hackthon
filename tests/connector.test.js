// 连接器测试：用内存存储代替 Durable Object，按 MCP 客户端的方式走完整流程。

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handle } from '../prototype/worker/app.js';
import { search, tokens, askedFromId } from '../prototype/worker/search.js';
import { SessionStore, Invalid } from '../prototype/worker/store.js';

function memoryStorage() {
  const map = new Map();
  let alarm = null;
  return {
    async get(key) { return structuredClone(map.get(key)); },
    async put(key, value) { map.set(key, structuredClone(value)); },
    async delete(keys) { for (const k of [].concat(keys)) map.delete(k); },
    async deleteAll() { map.clear(); alarm = null; },
    async getAlarm() { return alarm; },
    async setAlarm(t) { alarm = t; },
    get alarm() { return alarm; },
  };
}

function stack() {
  const stores = new Map();
  const sessions = (token) => ({
    async call(op, ...args) {
      if (!stores.has(token)) stores.set(token, memoryStorage());
      try { return await new SessionStore(stores.get(token))[op](...args); }
      catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
    },
  });
  const base = 'https://demo.test';
  let id = 0;
  const post = (path, body, headers = {}) => handle(new Request(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }), sessions);
  const rpc = async (path, method, params, headers) => {
    const res = await post(path, { jsonrpc: '2.0', id: ++id, method, params }, headers);
    return { res, body: await res.json() };
  };
  const tool = async (path, name, args = {}) => (await rpc(path, 'tools/call', { name, arguments: args })).body.result;
  const get = async (path) => (await handle(new Request(base + path), sessions)).json();
  return { stores, post, rpc, tool, get, base };
}

const TOKEN = 'abcdefghij0123456789';
const MCP = `/mcp/${TOKEN}`;
const CARD = {
  tool: 'Claude Code',
  author: { domain: '后端开发', role: '带 6 人小组' },
  experiences: [
    { title: 'AI 写代码后，代码审查排队一周', situation: '6 人小组都用上 AI 编程助手后，提交量翻倍', change: '以前逐行审，现在只审测试和接口', practice: '人只审测试和接口改动', rejected: '全部交给 AI 审', outcome: '排队从一周降到两天', sources: [{ ref: '审查流程调整', date: '2026-11-18' }], confidence: '有结果' },
    { title: '组里新人的代码全靠 AI 写，怎么带', situation: '两个应届生的代码基本都让 AI 写', practice: '提交前先口头讲一遍思路', sources: [], confidence: '还在摸索' },
  ],
};

test('握手：协商版本，返回工具能力，并把令牌标成已连上', async () => {
  const s = stack();
  const { res, body } = await s.rpc(MCP, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } });
  assert.equal(res.status, 200);
  assert.equal(body.result.protocolVersion, '2025-06-18');
  assert.ok(body.result.capabilities.tools);
  assert.equal(body.result.serverInfo.name, 'zhihu-topics');
  assert.equal(res.headers.get('mcp-session-id'), TOKEN);

  const note = await s.post(MCP, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(note.status, 202);

  const snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.connected, true);
  assert.equal(snap.client, 'claude-ai');
  assert.equal(snap.card, null);
});

test('不认识的协议版本退回到我们支持的最新版；不认识的方法报错', async () => {
  const s = stack();
  const init = await s.rpc(MCP, 'initialize', { protocolVersion: '1999-01-01' });
  assert.equal(init.body.result.protocolVersion, '2025-11-25');
  const bad = await s.rpc(MCP, 'no/such/method', {});
  assert.equal(bad.body.error.code, -32601);
  const parse = await handle(new Request(s.base + MCP, { method: 'POST', body: '{oops' }), () => ({}));
  assert.equal(parse.status, 400);
  assert.equal((await parse.json()).error.code, -32700);
  const getRes = await handle(new Request(s.base + MCP), () => ({}));
  assert.equal(getRes.status, 405);
});

test('工具列表：六个工具，都有输入格式', async () => {
  const s = stack();
  const { body } = await s.rpc(MCP, 'tools/list', {});
  assert.deepEqual(body.result.tools.map(t => t.name), ['start_topic_search', 'submit_experience_card', 'find_zhihu_questions', 'submit_topic_matches', 'get_writing_task', 'submit_writing_details']);
  for (const t of body.result.tools) assert.equal(t.inputSchema.type, 'object');
});

test('完整流程：取规则、发经验卡、找题、发配对、选题、取写作任务、发角度', async () => {
  const s = stack();

  const guide = await s.tool(MCP, 'start_topic_search');
  assert.match(guide.content[0].text, /先给用户看/);

  const sent = await s.tool(MCP, 'submit_experience_card', CARD);
  assert.equal(sent.isError, false);
  assert.match(sent.content[0].text, /已收到 2 条经验/);
  assert.match(sent.content[0].text, new RegExp(`${s.base}/#s=${TOKEN}`));

  let snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.card.experiences.length, 2);
  assert.deepEqual(snap.card.experiences.map(e => [e.id, e.phase]), [['x1', 'done'], ['x2', 'open']]);
  assert.equal(snap.card.tool, 'Claude Code');
  assert.ok(s.stores.get(TOKEN).alarm > Date.now(), '到期时间已设');

  const found = await s.tool(MCP, 'find_zhihu_questions', { queries: ['AI 编程助手 代码审查 变慢', '新人 AI 写代码 怎么成长'] });
  const payload = JSON.parse(found.content[0].text.split('\n\n选题原则')[0]);
  const all = payload.results.flatMap(r => r.questions);
  const review = all.find(q => q.question_id === '2081315796362474610');
  assert.ok(review, '能找到“代码审查反而变慢”这道题');
  assert.equal(review.url, 'https://www.zhihu.com/question/2081315796362474610');
  assert.equal(review.asked, '2026-09');
  assert.ok(review.answer_excerpts.length > 0);

  const matched = await s.tool(MCP, 'submit_topic_matches', { matches: [
    { experience_id: 'x1', question_id: review.question_id, reader: '同行', why_you: '你把审查改成只看测试和接口，排队从一周降到两天。', gap: '26 个回答，3 个讲了自己怎么做', answers_seen: 26, answers_firsthand: 3 },
    { experience_id: 'x2', url: 'https://www.zhihu.com/question/2094233983907094709', title: '如果从入行第一天起就有 AI 帮忙写代码，程序员该怎么成长？', reader: '新人', why_you: '你正在试：提交前先口头讲一遍思路。' },
  ] });
  assert.equal(matched.isError, false);
  snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.matches.length, 2);
  assert.deepEqual(snap.matches[0].dots, { n: 26, k: 3 });
  assert.equal(snap.matches[0].reader, 'peer');
  assert.equal(snap.matches[1].asked, '2026-10');
  assert.equal(snap.matches[1].reader, 'newbie');

  const early = await s.tool(MCP, 'get_writing_task');
  assert.equal(early.isError, true, '还没选题时要说清楚');
  assert.match(early.content[0].text, /还没有在网页上选题/);

  const pick = await s.post(`/api/s/${TOKEN}/pick`, { question_id: review.question_id });
  assert.equal(pick.status, 200);
  const badPick = await s.post(`/api/s/${TOKEN}/pick`, { question_id: '123' });
  assert.equal(badPick.status, 400);

  const task = await s.tool(MCP, 'get_writing_task');
  const taskData = JSON.parse(task.content[0].text.split('\n\n接下来')[0]);
  assert.equal(taskData.question.title, review.title);
  assert.equal(taskData.experience.sources[0].ref, '审查流程调整');
  assert.ok(taskData.reader_voices.length > 0, '带上读者原话');

  const voice = taskData.reader_voices[0];
  const details = await s.tool(MCP, 'submit_writing_details', { angles: [
    { heading: '为什么我们组的审查会变慢', yours: '6 人小组，提交量翻倍，排队一周。', reader_voice: voice.index },
    { heading: '我们改了什么', yours: '人只审测试和接口改动。', reader_voice: 999 },
    { heading: '还没解决的', ask: '现在还卡在哪？' },
  ] });
  assert.equal(details.isError, false);
  snap = await s.get(`/api/s/${TOKEN}`);
  const angles = snap.details[review.question_id].angles;
  assert.equal(angles.length, 3);
  assert.equal(angles[0].voice, voice.text, '读者原话由服务端按编号填，不能由 AI 编');
  assert.equal(angles[1].voice, undefined, '编号对不上的读者原话不收');
  assert.equal(angles[2].ask, '现在还卡在哪？');
});

test('输入不对时返回能看懂的错误，不改动已有数据', async () => {
  const s = stack();
  const empty = await s.tool(MCP, 'submit_experience_card', { experiences: [] });
  assert.equal(empty.isError, true);
  const noCard = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: '2081315796362474610', why_you: '你……' }] });
  assert.match(noCard.content[0].text, /还没有经验卡/);

  await s.tool(MCP, 'submit_experience_card', CARD);
  const wrongExp = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x9', question_id: '2081315796362474610', why_you: '你……' }] });
  assert.match(wrongExp.content[0].text, /experience_id 不对/);
  const notZhihu = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', url: 'https://example.com/question/1', title: '别处的题', why_you: '你……' }] });
  assert.equal(notZhihu.isError, true, '只收知乎的问题链接');
  assert.equal((await s.get(`/api/s/${TOKEN}`)).matches, null);
  const unknown = await s.tool(MCP, 'no_such_tool');
  assert.equal(unknown.isError, true);
});

test('重新发卡会清掉旧的配对；重置会清空整个令牌', async () => {
  const s = stack();
  await s.tool(MCP, 'submit_experience_card', CARD);
  await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: '2081315796362474610', why_you: '你……' }] });
  await s.tool(MCP, 'submit_experience_card', CARD);
  assert.equal((await s.get(`/api/s/${TOKEN}`)).matches, null);
  await s.post(`/api/s/${TOKEN}/reset`, {});
  const snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.card, null);
  assert.equal(snap.connected, false);
});

test('地址里不带令牌时，用会话编号配对，并把网页链接还给用户', async () => {
  const s = stack();
  const init = await s.rpc('/mcp', 'initialize', { protocolVersion: '2025-03-26' });
  const sid = init.res.headers.get('mcp-session-id');
  assert.match(sid, /^[a-z0-9]{20}$/);
  const res = await s.post('/mcp', { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'submit_experience_card', arguments: CARD } }, { 'Mcp-Session-Id': sid });
  const body = await res.json();
  assert.match(body.result.content[0].text, new RegExp(`#s=${sid}`));
  assert.equal((await s.get(`/api/s/${sid}`)).card.experiences.length, 2);
});

test('令牌格式不对的请求被拒绝', async () => {
  const s = stack();
  assert.equal((await s.post('/mcp/short', { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 404);
  assert.equal((await handle(new Request(s.base + '/api/s/UPPER'), () => ({}))).status, 400);
});

test('找题：按两个字一组比对，不相干的查询不返回结果', () => {
  assert.ok(tokens('代码审查 AI').has('代码'));
  assert.ok(tokens('代码审查 AI').has('ai'));
  assert.equal(search('量子力学 薛定谔方程 推导').length, 0);
  const hits = search('保守技术选型 程序员');
  assert.ok(hits.some(q => q.title.includes('保守技术选型')));
  assert.equal(askedFromId('355728035'), null, '旧编号算不出时间');
});
