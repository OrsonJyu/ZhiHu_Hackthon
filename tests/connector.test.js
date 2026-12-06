// 连接器测试：用内存存储代替 Durable Object、用假的知乎客户端代替实时接口，按 MCP 客户端的方式走完整流程。
// 真实的知乎接口客户端另外用模拟的 HTTP 响应测（见文件末尾）。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

import { handle } from '../prototype/worker/app.js';
import { SessionStore, Invalid } from '../prototype/worker/store.js';
import { zhihuClient, groupByQuestion, askedFromId, ZhihuError } from '../prototype/worker/zhihu.js';

const REVIEW = '2081315796362474610';
// 假的知乎：搜索按关键词给固定的题，回答列表给固定的摘要
function fakeZhihu(overrides = {}) {
  const calls = { search: [], answers: [], recommend: [] };
  return {
    calls,
    configured: true,
    async search(query) {
      calls.search.push(query);
      if (/审查|Review/i.test(query)) return { total: 3, articles: 0, questions: [
        { question_id: REVIEW, title: '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', url: `https://www.zhihu.com/question/${REVIEW}`, asked: '2026-09', answers_seen: 2, answer_excerpts: ['动不动几万行代码的改动，你让我审查什么。'], reader_comments: ['会批 diff 不代表你会审，人还得盯住该不该合。'] },
        { question_id: '2094239068095602796', title: 'AI 写代码太快，Review 不过来，要不要违背祖训放弃 Review？', url: 'https://www.zhihu.com/question/2094239068095602796', asked: '2026-10', answers_seen: 1, answer_excerpts: [], reader_comments: [] },
      ] };
      return { total: 4, articles: 4, questions: [] };
    },
    async recommend(topic) {
      calls.recommend.push(topic);
      return [{ question_id: '2094233983907094709', title: '如果从入行第一天起就有 AI 帮忙写代码，程序员该怎么成长？', url: 'https://www.zhihu.com/question/2094233983907094709?utm_source=abc', asked: '2026-10', answers_seen: 0, answer_excerpts: [], reader_comments: [] }];
    },
    async answers(id) {
      calls.answers.push(id);
      return { total: 26, answers: ['先说结论：因为团队引入 AI 后，写代码的人把思考的债务转移给了审代码的人。后面还有很多。', '动不动几万行代码的改动，你让我审查什么。'] };
    },
    ...overrides,
  };
}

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

// 网页本身：插件面板里放的就是它
const page = () => readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');

function stack(zhihu = fakeZhihu(), getPage = page) {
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
  const post = (path, body, headers = {}) => handle(new Request(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }), sessions, zhihu, getPage);
  const rpc = async (path, method, params, headers) => {
    const res = await post(path, { jsonrpc: '2.0', id: ++id, method, params }, headers);
    return { res, body: await res.json() };
  };
  const tool = async (path, name, args = {}) => (await rpc(path, 'tools/call', { name, arguments: args })).body.result;
  const get = async (path) => (await handle(new Request(base + path), sessions, zhihu, getPage)).json();
  return { stores, post, rpc, tool, get, base, zhihu };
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

test('工具列表：九个工具，都有输入格式', async () => {
  const s = stack();
  const { body } = await s.rpc(MCP, 'tools/list', {});
  assert.deepEqual(body.result.tools.map(t => t.name), ['start_topic_search', 'list_connected_sources', 'read_connected_source', 'submit_experience_card', 'find_zhihu_questions', 'get_question_answers', 'submit_topic_matches', 'get_writing_task', 'submit_writing_details']);
  for (const t of body.result.tools) assert.equal(t.inputSchema.type, 'object');
});

test('网页保存知识来源：快照只留下白名单里的 id，非法请求不改动选择', async () => {
  const s = stack();
  const path = `/api/s/${TOKEN}`;
  assert.deepEqual((await s.get(path)).sources, []);
  const res = await s.post(`${path}/sources`, { sources: ['flomo', 'notion', 'unknown', 'flomo', 'constructor', '__proto__', 'feishu', 'gdrive', 'github'] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  const expected = ['flomo', 'notion', 'feishu', 'gdrive', 'github'];
  assert.deepEqual((await s.get(path)).sources, expected);
  for (const body of [null, {}, { sources: 'flomo' }, { sources: [42] }]) {
    const bad = await s.post(`${path}/sources`, body);
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'bad request' });
  }
  assert.deepEqual((await s.get(path)).sources, expected);
  await s.post(`${path}/sources`, { sources: [] });
  assert.deepEqual((await s.get(path)).sources, []);
});

test('开始找题：选过知识来源才在当前状态之后说明怎么读应用', async () => {
  const s = stack();
  const guide = async () => (await s.tool(MCP, 'start_topic_search')).content[0].text;
  const pattern = /flomo|Notion|飞书文档|Google Drive|GitHub|apps_read|apps_missing/;
  assert.doesNotMatch(await guide(), pattern);

  await s.post(`/api/s/${TOKEN}/sources`, { sources: ['flomo', 'notion', 'feishu', 'gdrive', 'github'] });
  const text = await guide();
  assert.match(text, /^当前状态：[^\n]+\n今天是 \d{4}-\d{2}-\d{2}。“最近半年”指 \d{4}-\d{2} 到 \d{4}-\d{2}[^\n]+\n\n[^\n]+flomo、Notion、飞书文档、Google Drive、GitHub/);
  assert.match(text, /最近半年/);
  assert.match(text, /apps_read/);
  assert.match(text, /apps_missing/);
});

test('开始找题：经历不限工作，聊天应用要分几次回想（D012）', async () => {
  const s = stack();
  const text = (await s.tool(MCP, 'start_topic_search')).content[0].text;
  assert.match(text, /工作和生活都算/);
  assert.match(text, /逐月回想/);
  assert.match(text, /他提的要求、改动和取舍算他的做法/);
  assert.match(text, /每个主题 1 到 3 条/);
  assert.doesNotMatch(text, /3 到 8 条|凑不出 3 条/, '两句互相打架的数量要求去掉了（队友三模型实测）');
  assert.match(text, /领域里通用的词保留原词/, '大白话不等于把 Agent 这类通用词换掉');
  assert.doesNotMatch(text, /和工作有关的对话|生活琐事、娱乐、和专业无关的都丢掉|和专业无关的，直接放掉/);
});

test('经验卡：保存已读和未接上的应用名，名单和单项都有长度上限', async () => {
  const s = stack();
  const path = `/api/s/${TOKEN}`;
  s.stores.set(TOKEN, memoryStorage());
  await s.stores.get(TOKEN).put('card', { experiences: [] });
  let { card } = await s.get(path);
  assert.deepEqual([card.apps_read, card.apps_missing], [[], []]);

  const sent = await s.tool(MCP, 'submit_experience_card', {
    ...CARD,
    apps_read: [' flomo ', 'Notion', '飞书文档', 'Google Drive', 'GitHub', '自建文档', '第七个应用'],
    apps_missing: ['很'.repeat(21)],
  });
  assert.equal(sent.isError, false);
  assert.match(sent.content[0].text, /已读应用：flomo、Notion/);
  assert.match(sent.content[0].text, /未接上的应用：很/);
  ({ card } = await s.get(path));
  assert.deepEqual(card.apps_read, ['flomo', 'Notion', '飞书文档', 'Google Drive', 'GitHub', '自建文档']);
  assert.deepEqual(card.apps_missing, ['很'.repeat(19) + '…']);
  await s.tool(MCP, 'submit_experience_card', CARD);
  ({ card } = await s.get(path));
  assert.deepEqual([card.apps_read, card.apps_missing], [[], []]);
});

test('重置后保留知识来源，没连过 AI 也能保留', async () => {
  const s = stack();
  const path = `/api/s/${TOKEN}`;
  await s.post(`${path}/sources`, { sources: ['notion', 'github'] });
  const before = await s.get(path);
  await s.post(`${path}/reset`, {});
  const after = await s.get(path);
  assert.deepEqual(after.sources, ['notion', 'github']);
  assert.equal(after.connected, false);
  assert.ok(after.v > before.v);
  assert.ok(s.stores.get(TOKEN).alarm > Date.now());
});

test('完整流程：取规则、发经验卡、找题、发配对、选题、取写作任务、发角度', async () => {
  const s = stack();

  const guide = await s.tool(MCP, 'start_topic_search');
  assert.match(guide.content[0].text, /不用等确认：整理好就直接调用 submit_experience_card/);
  assert.match(guide.content[0].text, /^当前状态：网页上现在是空的/, '先告诉 AI 网页上真有什么，免得它凭记忆以为提交过');
  assert.ok((await s.get(`/api/s/${TOKEN}`)).started > 0, '网页看得到 AI 已经开始整理');

  const sent = await s.tool(MCP, 'submit_experience_card', CARD);
  assert.equal(sent.isError, false);
  assert.match(sent.content[0].text, /已收到 2 条经验/);
  assert.match(sent.content[0].text, new RegExp(`${s.base}/#s=${TOKEN}`));

  let snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.card.experiences.length, 2);
  assert.deepEqual(snap.card.experiences.map(e => [e.id, e.phase]), [['x1', 'done'], ['x2', 'open']]);
  assert.equal(snap.card.tool, 'Claude Code');
  assert.ok(s.stores.get(TOKEN).alarm > Date.now(), '到期时间已设');

  const found = await s.tool(MCP, 'find_zhihu_questions', { queries: ['AI 编程助手 代码审查 变慢', '新人 AI 写代码 怎么成长'], topics: ['新人 成长'] });
  const payload = JSON.parse(found.content[0].text.split('\n\n挑提问的原则')[0]);
  const all = payload.results.flatMap(r => r.questions);
  const review = all.find(q => q.question_id === REVIEW);
  assert.ok(review, '能找到“代码审查反而变慢”这道题');
  assert.deepEqual(s.zhihu.calls.search, ['AI 编程助手 代码审查 变慢', '新人 AI 写代码 怎么成长'], '每个查询都实时调一次知乎搜索');
  assert.match(found.content[0].text, /必须调用 submit_topic_matches/, '每一步都提醒把题发到网页');
  const mid = await s.get(`/api/s/${TOKEN}`);
  assert.deepEqual([mid.candidates, mid.matches], [3, null], '网页看得到“找到了候选题但还没发来”');
  assert.match(found.content[0].text, /刚刚实时取得/);
  assert.equal(payload.results[1].articles_skipped, 4);
  assert.match(payload.results[1].hint, /搜到的都是文章/, '只搜到文章时，让 AI 换成提问的句式');
  assert.deepEqual(payload.results[1].questions, []);
  assert.deepEqual(s.zhihu.calls.recommend, ['新人 成长'], '主题词走知乎的问题推荐');
  assert.match(payload.results[2].from, /问题推荐/);
  assert.equal(payload.results[2].questions[0].question_id, '2094233983907094709');

  const listed = await s.tool(MCP, 'get_question_answers', { question_id: REVIEW });
  const listedData = JSON.parse(listed.content[0].text.split('\n\n最多列出')[0]);
  assert.deepEqual([listedData.answers_total, listedData.answers_listed], [26, 2]);
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW]);

  const matched = await s.tool(MCP, 'submit_topic_matches', { matches: [
    { experience_id: 'x1', question_id: review.question_id, reader: '同行', why_you: '你把审查改成只看测试和接口，排队从一周降到两天。', about: '团队用上 AI 助手后审查排起了队，想知道慢在哪、别的团队怎么处理。', fit: '直接回答', gap: '26 个回答，3 个讲了自己怎么做', answers_seen: 26, answers_firsthand: 3, related_question_ids: ['2094239068095602796', '999'] },
    { experience_id: 'x2', question_id: '2094233983907094709', reader: '新人', why_you: '你正在试：提交前先口头讲一遍思路。' },
  ] });
  assert.equal(matched.isError, false);
  snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.matches.length, 2);
  assert.deepEqual(snap.matches[0].dots, { n: 26, k: 3 });
  assert.deepEqual(snap.matches[0].related.map(r => r.title), ['AI 写代码太快，Review 不过来，要不要违背祖训放弃 Review？'], '相近的题只认这次搜到过的');
  assert.equal(snap.matches[0].reader, 'peer');
  assert.equal(snap.matches[0].fit, 'full', '对得上多少由 AI 标，网页按它排');
  assert.match(snap.matches[0].about, /想知道慢在哪/);
  assert.ok(snap.matches[0].voices.length > 0 && snap.matches[0].voices.every(v => v.text && v.from), '找提问时见过的读者原话跟着提问一起到网页');
  assert.equal(snap.matches[1].fit, undefined);
  assert.equal(snap.matches[1].asked, '2026-10');
  assert.equal(snap.matches[1].url, 'https://www.zhihu.com/question/2094233983907094709?utm_source=abc', '接口给的溯源参数原样保留');
  assert.equal(snap.matches[1].reader, 'newbie');

  const early = await s.tool(MCP, 'get_writing_task');
  assert.equal(early.isError, true, '还没选题时要说清楚');
  assert.match(early.content[0].text, /还没有在网页上选提问/);

  const pick = await s.post(`/api/s/${TOKEN}/pick`, { question_id: review.question_id });
  assert.equal(pick.status, 200);
  const badPick = await s.post(`/api/s/${TOKEN}/pick`, { question_id: '123' });
  assert.equal(badPick.status, 400);

  const task = await s.tool(MCP, 'get_writing_task');
  const taskData = JSON.parse(task.content[0].text.split('\n\n接下来')[0]);
  assert.equal(taskData.question.title, review.title);
  assert.equal(taskData.experiences[0].sources[0].ref, '审查流程调整');
  assert.ok(taskData.reader_voices.length > 0, '带上读者原话');
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW], '回答摘要每天额度少：这次配对里取过的不再取');
  assert.deepEqual(taskData.reader_voices.map(v => v.from), ['这个提问下的评论', '这个提问下的一条回答', '这个提问下的一条回答']);

  const voice = taskData.reader_voices[0];
  // AI 取了写作任务：网页看得到它在取哪道题的细节
  const working = (await s.get(`/api/s/${TOKEN}`)).task;
  assert.equal(working.id, review.question_id);
  assert.ok(working.at > 0);
  assert.deepEqual(taskData.existing_answers.length, 2, '已有回答的摘要一起给 AI，用来看别人讲了什么');
  const details = await s.tool(MCP, 'submit_writing_details', {
    angles: [
      { heading: '我们改了什么', yours: '人只审测试和接口改动。', reader_voice: 999 },
      { part: '当时的情况', heading: '为什么审查会变慢', details: ['6 人小组，10 月起都用上 AI 编程助手', '提交量翻倍，排队一周', '', 3, 4, 5, 6, 7], reader_voice: voice.index },
      { heading: '我们改了什么', yours: '同名的方面只留第一个。' },
      { heading: '还没解决的', ask: '现在还卡在哪？' },
    ],
    covered: ['推荐工具', '定流程规范', '推荐工具', ''], avoid: '不用再列工具清单，已经有很多回答列过。', angle: '你有改之前和改之后的排队时间。',
  });
  assert.equal(details.isError, false);
  snap = await s.get(`/api/s/${TOKEN}`);
  const got = snap.details[review.question_id], angles = got.angles;
  assert.deepEqual(angles.map(a => a.heading), ['我们改了什么', '为什么审查会变慢', '还没解决的'], '分成哪几个方面、什么顺序都照 AI 给的，不套固定的框架');
  assert.ok(angles.every(a => !('part' in a)), '旧的 part 不再用');
  assert.deepEqual(angles[1].details.slice(0, 2), ['6 人小组，10 月起都用上 AI 编程助手', '提交量翻倍，排队一周']);
  assert.equal(angles[1].details.length, 4, '每个方面最多 4 条细节（规则是 2 到 4 条）');
  assert.match(angles[1].yours, /^6 人小组/, '旧的一段话写法由细节拼出来');
  assert.equal(angles[1].voice, voice.text, '读者原话由服务端按编号填，不能由 AI 编');
  assert.equal(angles[0].voice, undefined, '编号对不上的读者原话不收');
  assert.equal(angles[2].ask, '现在还卡在哪？');
  assert.deepEqual([got.covered, got.avoid, got.angle], [['推荐工具', '定流程规范'], '不用再列工具清单，已经有很多回答列过。', '你有改之前和改之后的排队时间。'], '已有回答讲了什么、不必再写什么、作者的不同，跟着细节一起到网页');
  const one = await s.tool(MCP, 'submit_writing_details', { angles: [{ heading: '同一个', yours: '甲' }, { heading: '同一个', yours: '乙' }] });
  assert.equal(one.isError, false, '只有一面值得写就只有一部分，不凑数');
  assert.deepEqual((await s.get(`/api/s/${TOKEN}`)).details[review.question_id].angles.map(a => a.yours), ['甲'], '同名的只留第一个');
});

test('输入不对时返回能看懂的错误，不改动已有数据', async () => {
  const s = stack();
  const empty = await s.tool(MCP, 'submit_experience_card', { experiences: [] });
  assert.equal(empty.isError, true);
  const noCard = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你……' }] });
  assert.match(noCard.content[0].text, /还没有经验卡/);

  await s.tool(MCP, 'submit_experience_card', CARD);
  const wrongExp = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x9', question_id: REVIEW, why_you: '你……' }] });
  const notSearched = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你……' }] });
  assert.match(notSearched.content[0].text, /不是这次 find_zhihu_questions 找到的/, '没搜到过的题不能只凭编号提交');
  assert.match(wrongExp.content[0].text, /experience_id 不对/);
  const notZhihu = await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', url: 'https://example.com/question/1', title: '别处的题', why_you: '你……' }] });
  assert.equal(notZhihu.isError, true, '只收知乎的问题链接');
  assert.equal((await s.get(`/api/s/${TOKEN}`)).matches, null);
  const unknown = await s.tool(MCP, 'no_such_tool');
  assert.equal(unknown.isError, true);
});

test('重新发卡只加不换：同一件事沿用编号，配好的提问留着；重置只清数据，配对和已连上的状态留着', async () => {
  const s = stack();
  await s.tool(MCP, 'submit_experience_card', CARD);
  await s.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查'] });
  await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你……' }] });
  assert.equal((await s.get(`/api/s/${TOKEN}`)).matches.length, 1);
  await s.tool(MCP, 'submit_experience_card', CARD);
  let now = await s.get(`/api/s/${TOKEN}`);
  assert.deepEqual([now.card.experiences.map(e => e.id), now.matches.length], [['x1', 'x2'], 1], '同样两件事再交一次：不重复，编号不变，配好的提问还在');
  const status = (await s.tool(MCP, 'start_topic_search')).content[0].text;
  assert.match(status, /^当前状态：网页上现在有 2 条经验和 1 个配好的提问：\n- x1：/);
  assert.match(status, /这些会留着，不用重交/);
  const added = await s.tool(MCP, 'submit_experience_card', { experiences: [{ title: '按天气倒排京都五天的行程', points: ['你先定了不能改的那一天'], situation: '五天的行程。', confidence: '有结果' }] });
  assert.match(added.content[0].text, /已收到 1 条经验，网页会自动刷新；网页上原有的 2 条还在。\n- x3：/);
  now = await s.get(`/api/s/${TOKEN}`);
  assert.deepEqual(now.card.experiences.map(e => e.id), ['x3', 'x1', 'x2'], '新的一条加在前面，编号接着往后排');
  assert.equal(now.matches.length, 1);
  await s.post(`/api/s/${TOKEN}/reset`, {});
  const snap = await s.get(`/api/s/${TOKEN}`);
  assert.equal(snap.started, null, '重置后“已经开始整理”也清掉');
  assert.match((await s.tool(MCP, 'start_topic_search')).content[0].text, /^当前状态：网页上现在是空的/, '重置后再问，状态如实是空的');
  assert.equal(snap.card, null);
  assert.equal(snap.matches, null);
  assert.equal(snap.connected, true, '作者的 AI 里还存着这个地址，不用重新加连接器');
  const again = await s.tool(MCP, 'submit_experience_card', CARD);
  assert.equal(again.isError, false, '重置后同一个地址接着用');
  assert.equal((await s.get(`/api/s/${TOKEN}`)).card.experiences.length, 2);

  const never = stack();
  await never.post(`/api/s/${TOKEN}/reset`, {});
  assert.equal((await never.get(`/api/s/${TOKEN}`)).connected, false, '没连过的令牌，重置后也不会变成已连上');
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

test('网页找题：作者自己写的一句话直接搜知乎，只给题目、链接和提问时间', async () => {
  const s = stack();
  const found = await s.get(`/api/s/${TOKEN}/find?q=${encodeURIComponent('  代码审查  改成只看测试和接口 ')}`);
  assert.deepEqual(s.zhihu.calls.search, ['代码审查 改成只看测试和接口']);
  assert.deepEqual(found.questions.map(q => q.id), [REVIEW, '2094239068095602796']);
  assert.deepEqual(Object.keys(found.questions[0]), ['id', 'title', 'url', 'asked']);

  assert.deepEqual(await s.get(`/api/s/${TOKEN}/find?q=a`), { error: 'bad query' });
  assert.equal((await s.post(`/api/s/${TOKEN}/find?q=${encodeURIComponent('代码审查')}`, {})).status, 405);

  const down = stack(fakeZhihu({ async search() { throw new ZhihuError('知乎接口限流了，过几秒再试。'); } }));
  const res = await handle(new Request(`${down.base}/api/s/${TOKEN}/find?q=${encodeURIComponent('代码审查')}`), () => ({}), down.zhihu);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'zhihu unavailable' });
});

test('热榜：给网页首页用，一小时内只调一次知乎接口', async () => {
  let calls = 0;
  const s = stack(fakeZhihu({ async hot() { calls++; return [{ title: '热榜上的一道题', url: 'https://www.zhihu.com/question/123456', summary: '摘要' }]; } }));
  const first = await s.get('/api/hot');
  assert.deepEqual(first.questions, [{ title: '热榜上的一道题', url: 'https://www.zhihu.com/question/123456', summary: '摘要' }]);
  await s.get('/api/hot');
  assert.equal(calls, 1);

  const down = stack(fakeZhihu({ async hot() { throw new ZhihuError('知乎接口限流了，过几秒再试。'); } }));
  assert.deepEqual(await down.get('/api/hot'), { error: 'zhihu unavailable' });
});

test('知乎客户端：热榜只留标题、链接和摘要，不是知乎链接的丢掉', async () => {
  const client = zhihuClient({ ZHIHU_ACCESS_SECRET: 'x' }, { gapMs: 0, fetch: async (url) => {
    assert.match(String(url), /\/api\/v1\/content\/hot_list\?Limit=30$/);
    return new Response(JSON.stringify({ Code: 0, Data: { Items: [
      { Title: '一道热榜题', Url: 'https://www.zhihu.com/question/2081315796362474610?utm_source=abc', Summary: '<p>摘要</p>', ThumbnailUrl: 'https://pic.example/x.jpg' },
      { Title: '外站', Url: 'https://example.com/x', Summary: '' },
    ] } }));
  } });
  assert.deepEqual(await client.hot(), [{ title: '一道热榜题', url: 'https://www.zhihu.com/question/2081315796362474610?utm_source=abc', summary: '摘要' }]);
});

test('令牌格式不对的请求被拒绝', async () => {
  const s = stack();
  assert.equal((await s.post('/mcp/short', { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 404);
  assert.equal((await handle(new Request(s.base + '/api/s/UPPER'), () => ({}))).status, 400);
});

test('插件地址：多一个对话旁面板，普通连接器地址不受影响', async () => {
  const s = stack();
  const PANEL = `${MCP}/panel`;

  // 普通地址：没有面板工具，也没有面板资源
  const plain = await s.rpc(MCP, 'tools/list', {});
  assert.equal(plain.body.result.tools.length, 9);
  assert.deepEqual((await s.rpc(MCP, 'resources/list', {})).body.result.resources, []);
  assert.equal((await s.rpc(MCP, 'resources/read', { uri: 'ui://zhihu-topics/panel' })).body.error.code, -32601);
  assert.equal((await s.tool(MCP, 'get_panel_state')).isError, true);

  // 插件地址：握手声明有资源；工具多两个
  const init = await s.rpc(PANEL, 'initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'codex' } });
  assert.ok(init.body.result.capabilities.resources);
  assert.equal(init.res.headers.get('mcp-session-id'), TOKEN);
  const { tools } = (await s.rpc(PANEL, 'tools/list', {})).body.result;
  assert.equal(tools.length, 11);
  const open = tools.find(t => t.name === 'open_topic_panel');
  assert.equal(open._meta.ui.resourceUri, 'ui://zhihu-topics/panel');
  assert.deepEqual(open._meta['openai/ui'].entrypoints, [{ type: 'thread' }]);
  assert.deepEqual(open.inputSchema.properties, {});
  assert.deepEqual(tools.find(t => t.name === 'get_panel_state')._meta.ui.visibility, ['app']);
  // 开始找题的工具带着面板：ChatGPT 一调用，宿主就把面板显示出来。普通地址下它不带
  assert.equal(tools.find(t => t.name === 'start_topic_search')._meta.ui.resourceUri, 'ui://zhihu-topics/panel');
  assert.equal(plain.body.result.tools.find(t => t.name === 'start_topic_search')._meta, undefined);
  assert.equal(tools.filter(t => t._meta && t._meta.ui).length, 3);

  // 面板入口被打开时，宿主用空参数调这个工具
  assert.equal((await s.tool(PANEL, 'open_topic_panel', {})).isError, false);

  // 面板内容：就是网页本身，前面塞了这个安装自己的令牌；只允许连我们自己的域名
  const list = (await s.rpc(PANEL, 'resources/list', {})).body.result.resources;
  assert.equal(list[0].uri, 'ui://zhihu-topics/panel');
  const [content] = (await s.rpc(PANEL, 'resources/read', { uri: 'ui://zhihu-topics/panel' })).body.result.contents;
  assert.equal(content.mimeType, 'text/html;profile=mcp-app');
  assert.match(content.text, /^<!doctype html>/);
  assert.ok(content.text.includes(`<script>window.JXT_PANEL = {"token":"${TOKEN}","origin":"${s.base}"`));
  assert.ok(content.text.indexOf('window.JXT_PANEL = {') < content.text.indexOf('</head>'));
  assert.equal(content.text.replace(/<script>window\.JXT_PANEL = .*<\/script>\n/, ''), await page());
  assert.ok(content.text.includes('ui/message'));
  assert.deepEqual(content._meta.ui.csp.connectDomains, [s.base]);
  assert.equal((await s.rpc(PANEL, 'resources/read', { uri: 'ui://other' })).body.error.code, -32601);

  // 面板读状态：和网页轮询的接口给的是同一份
  assert.deepEqual((await s.tool(PANEL, 'get_panel_state')).structuredContent, await s.get(`/api/s/${TOKEN}`));
  await s.tool(MCP, 'start_topic_search');
  await s.tool(PANEL, 'submit_experience_card', CARD);
  const state = (await s.tool(PANEL, 'get_panel_state')).structuredContent;
  assert.deepEqual(state.card.experiences.map(e => e.title), CARD.experiences.map(e => e.title));
  assert.deepEqual(state, await s.get(`/api/s/${TOKEN}`));

  // 取不到网页时，面板退成一个去网页的链接
  const broken = stack(fakeZhihu(), async () => { throw new Error('no page'); });
  const [spare] = (await broken.rpc(PANEL, 'resources/read', { uri: 'ui://zhihu-topics/panel' })).body.result.contents;
  assert.ok(spare.text.includes(`${broken.base}/#s=${TOKEN}`));
});

test('新一轮：AI 重新取规则后，上一轮的经验卡认得出是旧的', async () => {
  const s = stack();
  await s.tool(MCP, 'start_topic_search');
  await s.tool(MCP, 'submit_experience_card', CARD);
  let snap = await s.get(`/api/s/${TOKEN}`);
  assert.ok(snap.card_at >= snap.started); // 这一轮发来的卡：不算旧
  await new Promise(r => setTimeout(r, 5));
  await s.tool(MCP, 'start_topic_search');
  snap = await s.get(`/api/s/${TOKEN}`);
  assert.ok(snap.started > snap.card_at); // AI 又开了一轮：网页上那张是上一轮的
  await s.tool(MCP, 'submit_experience_card', CARD);
  snap = await s.get(`/api/s/${TOKEN}`);
  assert.ok(snap.card_at >= snap.started);

  // 没记过时间的旧卡：新一轮开始时补上，同样认得出
  const store = s.stores.get(TOKEN);
  const meta = await store.get('meta');
  delete meta.cardAt;
  await store.put('meta', meta);
  assert.equal((await s.get(`/api/s/${TOKEN}`)).card_at, null);
  await s.tool(MCP, 'start_topic_search');
  snap = await s.get(`/api/s/${TOKEN}`);
  assert.ok(snap.card_at && snap.started > snap.card_at);
});

test('知乎接口出错时，把原因告诉作者的 AI，不编结果', async () => {
  const down = stack(fakeZhihu({ async search() { throw new ZhihuError('知乎接口今天的额度用完了，明天再试。'); } }));
  const r = await down.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查'] });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /额度用完了/);
});

/* ---------- 真实的知乎接口客户端，用模拟的 HTTP 响应 ---------- */

function mockFetch(replies) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: new URL(url), headers: init.headers });
    const body = replies.length > 1 ? replies.shift() : replies[0];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
  };
  return { fetch, requests };
}
const SEARCH_OK = { Code: 0, Data: { Items: [
  { Title: '为什么团队引入 <em>AI</em> 编程助手后，代码审查反而变慢了？', Url: `https://www.zhihu.com/question/${REVIEW}/answer/2082951199930717145?utm_medium=openapi_platform&utm_source=c2f0&x=1`, ContentType: 'Answer', ContentText: '先说结论：\n写代码的人把思考的债务转移给了审代码的人。', VoteUpCount: 12, CommentInfoList: [{ Content: '会批 diff 不代表你会审，人还得盯住该不该合。' }, { Content: '加我微信领资料' }] },
  { Title: '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', Url: `https://www.zhihu.com/question/${REVIEW}/answer/2082951199930717999`, ContentType: 'Answer', ContentText: '动不动几万行代码的改动，你让我审查什么。' },
  { Title: '一篇专栏文章', Url: 'https://zhuanlan.zhihu.com/p/2101060029101168227', ContentType: 'Article', ContentText: '文章不是题' },
  { Title: '老问题', Url: 'https://www.zhihu.com/question/355728035/answer/1', ContentType: 'Answer', ContentText: '旧编号' },
] } };

test('知乎客户端：带凭证实时调搜索接口，结果按问题归并', async () => {
  const m = mockFetch([SEARCH_OK]);
  const client = zhihuClient({ ZHIHU_ACCESS_SECRET: 'test-secret' }, { fetch: m.fetch, gapMs: 0 });
  const found = await client.search('AI 代码审查');
  assert.deepEqual([found.total, found.articles], [4, 1]);
  const qs = found.questions;
  assert.equal(m.requests.length, 1);
  assert.equal(m.requests[0].url.origin + m.requests[0].url.pathname, 'https://developer.zhihu.com/api/v1/content/zhihu_search');
  assert.equal(m.requests[0].url.searchParams.get('Query'), 'AI 代码审查');
  assert.equal(m.requests[0].headers.Authorization, 'Bearer test-secret');
  assert.deepEqual(qs.map(q => q.question_id), [REVIEW, '355728035'], '文章不算题');
  assert.equal(qs[0].title, '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', '去掉高亮标签');
  assert.equal(qs[0].answers_seen, 2);
  assert.equal(qs[0].url, `https://www.zhihu.com/question/${REVIEW}?utm_medium=openapi_platform&utm_source=c2f0`, '问题链接带上溯源参数');
  assert.equal(qs[0].asked, '2026-09');
  assert.deepEqual(qs[0].reader_comments, ['会批 diff 不代表你会审，人还得盯住该不该合。'], '广告评论不要');
  assert.equal(qs[1].asked, undefined, '旧编号算不出时间');
  assert.deepEqual([qs[0].top_votes, qs[0].last_answer], [12, '2026-09'], '搜到的回答里最高的赞同数；最近一条回答的月份从回答编号里算');
  assert.deepEqual([qs[1].top_votes, qs[1].last_answer], [undefined, undefined], '没有赞同数、编号又算不出时间就不带');
  const dated = groupByQuestion([
    { Title: '题', Url: `https://www.zhihu.com/question/${REVIEW}/answer/1`, VoteUpCount: 3, CreateTime: 1764547200 },
    { Title: '题', Url: `https://www.zhihu.com/question/${REVIEW}/answer/2`, VoteUpCount: '15000', CreateTime: '2026-03-02T08:00:00Z' },
    { Title: '题', Url: `https://www.zhihu.com/question/${REVIEW}/answer/3`, CreateTime: 4102444800 },
  ])[0];
  assert.deepEqual([dated.top_votes, dated.last_answer], [15000, '2026-03'], '接口给了发布时间就用它，秒和日期字符串都认；还没到的时间不算');
  assert.equal(askedFromId('355728035'), null);
  assert.equal(groupByQuestion([]).length, 0);
  assert.equal(groupByQuestion([{ Title: '为什么代码审查变慢了? - 知乎', Url: `https://www.zhihu.com/question/${REVIEW}/answer/1` }])[0].title, '为什么代码审查变慢了?', '去掉标题里“ - 知乎”的尾巴');
});

test('知乎客户端：回答列表、限流重试、各种错误', async () => {
  const ok = mockFetch([{ Code: 30001, Message: 'second limit exceeded' }, { Code: 0, Data: { Items: [{ Summary: '第一条回答的摘要。' }, { Summary: '' }], Paging: { IsEnd: false, NextOffset: 20, Totals: 26 } } }]);
  const client = zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: ok.fetch, gapMs: 0 });
  assert.deepEqual(await client.answers(REVIEW), { answers: ['第一条回答的摘要。'], total: 26, more: true }, 'more：后面还有回答（真实接口只给 IsEnd，不给总数）');
  assert.equal(ok.requests.length, 2, '被限流后重试一次');
  assert.equal(ok.requests[0].url.searchParams.get('QuestionUrl'), `https://www.zhihu.com/question/${REVIEW}`);

  const cases = [
    [{ Code: 20001, Message: 'Authorization failed' }, /鉴权失败/],
    [{ Code: 10001, Message: 'invalid param Query' }, /10001：invalid param Query/],
    ['<html>bad gateway</html>', /连不上知乎接口/],
  ];
  for (const [reply, pattern] of cases) {
    const c = zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: mockFetch([reply]).fetch, gapMs: 0 });
    await assert.rejects(() => c.search('x'), (e) => e instanceof ZhihuError && pattern.test(e.message));
  }
  // 一直被限流：查额度，分清是限流还是当天用完
  const usedUp = mockFetch([{ Code: 30001 }, { Code: 30001 }, { Code: 30001 }, { Code: 0, Data: [{ APIID: 'zhihu_search', APIName: '知乎搜索', TotalQuota: 5000, RemainingQuota: 0 }] }]);
  await assert.rejects(() => zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: usedUp.fetch, gapMs: 0 }).search('x'), /知乎搜索每天 5000 次/);
  assert.equal(usedUp.requests[3].url.pathname, '/api/v1/quota');
  const throttled = mockFetch([{ Code: 30001 }, { Code: 30001 }, { Code: 30001 }, { Code: 0, Data: [{ APIID: 'zhihu_search', TotalQuota: 5000, RemainingQuota: 4000 }] }]);
  await assert.rejects(() => zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: throttled.fetch, gapMs: 0 }).search('x'), /限流了/);

  const rec = mockFetch([{ Code: 0, Data: { Items: [{ Title: '新人怎么成长？', Url: 'https://www.zhihu.com/question/2094233983907094709?utm_source=c2f0' }, { Title: '没有链接的', Url: '' }] } }]);
  const recs = await zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: rec.fetch, gapMs: 0 }).recommend('新人 成长');
  assert.equal(rec.requests[0].url.pathname, '/api/v1/user/question_recommendations');
  assert.deepEqual([rec.requests[0].url.searchParams.get('Query'), rec.requests[0].url.searchParams.get('Count')], ['新人 成长', '10']);
  assert.deepEqual(recs.map(q => [q.question_id, q.asked, q.url]), [['2094233983907094709', '2026-10', 'https://www.zhihu.com/question/2094233983907094709?utm_source=c2f0']]);

  const none = mockFetch([SEARCH_OK]);
  const unconfigured = zhihuClient({}, { fetch: none.fetch, gapMs: 0 });
  assert.equal(unconfigured.configured, false);
  await assert.rejects(() => unconfigured.search('x'), /还没有配置知乎凭证/);
  assert.equal(none.requests.length, 0, '没有凭证时不发请求');
});

test('知乎客户端：搜索可以按老回答、讨论多筛；作者的回答带数字；收藏夹；全网搜索只留站外最近的', async () => {
  const now = Math.floor(Date.now() / 1000);
  const m = mockFetch([SEARCH_OK]);
  const client = zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: m.fetch, gapMs: 0 });
  await client.search('签证', 'old');
  await client.search('签证', 'talked');
  await client.search('签证');
  await client.search('签证', 'fresh');
  await client.search('签证', 'liked');
  const [old, talked, plain, fresh, liked] = m.requests.map(r => r.url.searchParams.get('SortBy'));
  assert.ok(Math.abs(Number(/^EditTime:none:\((\d+),\)$/.exec(fresh)[1]) - (now - 90 * 86400)) < 60, '近期有回答：只看最近 90 天写的或改过的');
  assert.equal(liked, 'VoteUpCount:none:(100,)');
  const cut = Number(/^EditTime:none:\(,(\d+)\)$/.exec(old)[1]);
  assert.ok(Math.abs(cut - (now - 365 * 86400)) < 60, '老回答：只看一年多没改过的');
  assert.deepEqual([talked, plain], ['CommentCount:none:(3,)', null], '讨论多：12-06 线上实测 10 条太狠，降到 3 条');

  const top = mockFetch([{ Code: 0, Data: { Items: [
    { ContentType: 'answer', Url: 'https://www.zhihu.com/question/2081315796362474610/answer/2', CreatedAt: 1709251200, LikeCount: 320, CommentCount: 12, FavoriteCount: 40, Title: '代码审查为什么变慢', Summary: '<p>摘要</p>' },
    { ContentType: 'article', Url: 'https://zhuanlan.zhihu.com/p/1', Title: '一篇文章' },
  ], Paging: { IsEnd: true } } }]);
  const rows = await zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: top.fetch, gapMs: 0 }).userData('oauth-x', 'top');
  const q = top.requests[0];
  assert.equal(q.url.pathname, '/api/v1/user/contents');
  assert.deepEqual(['ContentType', 'SortField', 'SortOrder', 'Limit'].map(k => q.url.searchParams.get(k)), ['answer', 'like_count', 'desc', '10']);
  assert.equal(q.headers['X-OAuth-Token'], 'oauth-x');
  assert.deepEqual(rows, [{ title: '代码审查为什么变慢', summary: '摘要', question_id: '2081315796362474610', url: 'https://www.zhihu.com/question/2081315796362474610/answer/2', likes: 320, comments: 12, favorites: 40, month: '2024-03' }], '只留回答，带点赞、评论、收藏数和月份');

  const works = mockFetch([{ Code: 0, Data: { Items: [
    { ContentType: 'answer', Url: 'https://www.zhihu.com/question/1/answer/2', Title: '一个回答' },
    { ContentType: 'article', Url: 'https://zhuanlan.zhihu.com/p/3', Title: '我怎么排京都路线', Summary: '' },
    { ContentType: 'question', Url: 'https://www.zhihu.com/question/4', Title: '京都冬天冷吗' },
  ], Paging: { IsEnd: true } } }]);
  const mineOther = await zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: works.fetch, gapMs: 0 }).userData('oauth-x', 'works');
  assert.deepEqual(['ContentType', 'SortField', 'Limit'].map(k => works.requests[0].url.searchParams.get(k)), ['all', 'ts', '10']);
  assert.deepEqual(mineOther, [{ title: '我怎么排京都路线', summary: '', type: 'article' }, { title: '京都冬天冷吗', summary: '', type: 'question' }], 'works 只留回答以外的：文章、想法、提过的问题');

  const nine = Array.from({ length: 9 }, (_, i) => ({ Title: `第三个里的第 ${i + 1} 条`, FavTime: 1000 - i }));
  const fav = mockFetch([
    { Code: 0, Data: { Items: [{ UrlToken: 11, Title: '旅行', Description: '路线和攻略', IsPublic: true }, { UrlToken: 12, Title: '装修' }, { UrlToken: 13, Title: '第三个' }, { UrlToken: 14, Title: '第四个' }] } },
    { Code: 0, Data: { Items: [{ Title: '旧的一条', FavTime: 100 }, { Title: '京都五天怎么安排', FavTime: 300 }, { Title: '', FavTime: 400 }] } },
    { Code: 0, Data: { Items: [] } },
    { Code: 0, Data: { Items: nine } },
  ]);
  const lists = await zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: fav.fetch, gapMs: 0 }).userData('oauth-x', 'favlists');
  assert.deepEqual(fav.requests.map(r => [r.url.pathname, r.url.searchParams.get('FavlistUrlToken'), r.url.searchParams.get('Limit')]), [
    ['/api/v1/user/favlists', null, '10'], ['/api/v1/user/favlist_contents', '11', '10'], ['/api/v1/user/favlist_contents', '12', '10'], ['/api/v1/user/favlist_contents', '13', '10'],
  ], '按顺序读收藏夹里的内容，凑够 10 条就不再读');
  assert.deepEqual(lists, [
    { title: '旅行', summary: '路线和攻略', recent: ['京都五天怎么安排', '旧的一条'] },
    { title: '装修', summary: '', recent: [] },
    { title: '第三个', summary: '', recent: nine.slice(0, 8).map(r => r.Title) },
    { title: '第四个', summary: '' },
  ]);
  await assert.rejects(() => client.userData('oauth-x', 'views'), /知乎用户数据不可用/);

  const web = mockFetch([{ Code: 0, Data: { Items: [
    { Title: '知乎上的回答', Url: 'https://www.zhihu.com/question/1/answer/2', ContentText: '站内的', EditTime: now },
    { Title: '专栏', Url: 'https://zhuanlan.zhihu.com/p/3', ContentText: '站内的', EditTime: now },
    { Title: '签证预约方式调整的通知', Url: 'https://www.example.gov/notice?utm_source=x', ContentText: '<em>签证</em>改为线上预约', EditTime: 1762041600 },
    { Title: '第二条', Url: 'https://news.example.com/a', ContentText: '' },
    { Title: '第三条', Url: 'https://b.example.com/a', ContentText: '' },
    { Title: '第四条', Url: 'https://c.example.com/a', ContentText: '' },
  ] } }]);
  const recent = await zhihuClient({ ZHIHU_ACCESS_SECRET: 's' }, { fetch: web.fetch, gapMs: 0 }).recent('签证怎么预约');
  assert.equal(web.requests[0].url.pathname, '/api/v1/content/global_search');
  const since = Number(/^publish_time>=(\d+)$/.exec(web.requests[0].url.searchParams.get('Filter'))[1]);
  assert.ok(Math.abs(since - (now - 183 * 86400)) < 60, '只要最近半年的');
  assert.deepEqual(recent.map(r => [r.title, r.source, r.month]), [['签证预约方式调整的通知', 'example.gov', '2025-11'], ['第二条', 'news.example.com', undefined], ['第三条', 'b.example.com', undefined]], '知乎站内的不要，最多 3 条');
  assert.equal(recent[0].summary, '签证改为线上预约');
});

test('找提问可以用 lens 筛，知乎不认筛选时退回不筛；取细节时带上全网最近的变化，取不到也照常', async () => {
  const lensCalls = [];
  const base = fakeZhihu();
  const s = stack(fakeZhihu({
    async search(query, lens) {
      lensCalls.push(lens);
      if (lens === 'talked') throw new ZhihuError('知乎接口返回错误 10001：invalid SortBy（HTTP 200）');
      return base.search(query);
    },
    async recent(query) { return [{ title: '审查工具今年改了收费', source: 'example.com', month: '2026-10', summary: '摘要', url: 'https://example.com/a', query }]; },
  }));
  const old = JSON.parse((await s.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查 变慢'], lens: '老回答' })).content[0].text.split('\n\n挑提问的原则')[0]);
  assert.match(old.results[0].from, /一年多没改过/);
  assert.equal(old.results[0].questions[0].question_id, REVIEW);
  const talked = JSON.parse((await s.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查 变慢'], lens: '讨论多' })).content[0].text.split('\n\n挑提问的原则')[0]);
  assert.equal(talked.results[0].from, '知乎搜索');
  assert.match(talked.results[0].lens_unavailable, /暂时不认/);
  await s.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查 变慢'], lens: '随便写的' });
  assert.deepEqual(lensCalls, ['old', 'talked', undefined, undefined], '不认识的 lens 当没写');

  await s.tool(MCP, 'submit_experience_card', CARD);
  await s.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试。' }] });
  await s.post(`/api/s/${TOKEN}/pick`, { question_id: REVIEW });
  const task = await s.tool(MCP, 'get_writing_task');
  const data = JSON.parse(task.content[0].text.split('\n\n接下来')[0]);
  assert.deepEqual(data.recent_changes.map(r => [r.title, r.query]), [['审查工具今年改了收费', '为什么团队引入 AI 编程助手后，代码审查反而变慢了？']], '用提问的标题去搜');
  assert.match(task.content[0].text, /recent_changes 是全网最近半年/);

  const quiet = stack(fakeZhihu({ async recent() { throw new ZhihuError('知乎接口今天的额度用完了'); } }));
  await quiet.tool(MCP, 'find_zhihu_questions', { queries: ['代码审查'] });
  await quiet.tool(MCP, 'submit_experience_card', CARD);
  await quiet.tool(MCP, 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试。' }] });
  await quiet.post(`/api/s/${TOKEN}/pick`, { question_id: REVIEW });
  const calm = await quiet.tool(MCP, 'get_writing_task');
  assert.equal(calm.isError, false);
  assert.equal(JSON.parse(calm.content[0].text.split('\n\n接下来')[0]).recent_changes, undefined);
});

test('经验卡可以带原对话的编号：只认 UUID，别的不留', async () => {
  const s = stack();
  const id = '019b2f6e-1c2d-7e3f-8a4b-5c6d7e8f9a0b';
  await s.tool(MCP, 'submit_experience_card', { ...CARD, thread_id: id });
  assert.equal((await s.get(`/api/s/${TOKEN}`)).card.thread, id);
  await s.tool(MCP, 'submit_experience_card', { ...CARD, thread_id: '"><script>alert(1)</script>' });
  assert.equal((await s.get(`/api/s/${TOKEN}`)).card.thread, undefined);
});
