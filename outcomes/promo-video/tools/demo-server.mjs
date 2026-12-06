// 本地演示服务：真实的网页（prototype/index.html）和服务端代码（prototype/worker/app.js），
// 存储、知乎和知乎登录都是假的，数据全是虚构的。用来截宣传视频里的界面，不连任何线上服务。
// 用法：node tools/demo-server.mjs [端口]，打开它打印的地址。

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { handle } from '../../../prototype/worker/app.js';
import { SessionStore, Invalid } from '../../../prototype/worker/store.js';

const PORT = Number(process.argv[2] || 8787);
const TOKEN = 'promodemo00000000001';
const PAGE = fileURLToPath(new URL('../../../prototype/index.html', import.meta.url));

const REVIEW = '2081315796362474610', NEWBIE = '2094233983907094709', OWNER = '2088812345678901234', TRIP = '2094239068095602796';
const url = id => `https://www.zhihu.com/question/${id}`;
const QUESTIONS = [
  { question_id: REVIEW, title: '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', url: url(REVIEW), asked: '2025-10', last_answer: '2026-11', top_votes: 1320, answers_seen: 26,
    answer_excerpts: ['动不动几万行的改动，你让我审查什么。', '写代码的人把思考的债务转移给了审代码的人。'], reader_comments: ['那测试谁来审？总不能也交给 AI 吧。', '有没有人真的改过流程？想看具体怎么做的。'] },
  { question_id: NEWBIE, title: '从入行第一天起就有 AI 帮忙写代码，新人该怎么成长？', url: url(NEWBIE), asked: '2026-09', last_answer: '2026-11', top_votes: 860, answers_seen: 14,
    answer_excerpts: ['先学会读代码，再学会让 AI 写代码。'], reader_comments: ['带新人的人能不能出来讲讲，你们到底怎么带？'] },
  { question_id: OWNER, title: 'AI 写的代码出了线上事故，责任该算谁的？', url: url(OWNER), asked: '2026-06', last_answer: '2026-10', top_votes: 540, answers_seen: 9,
    answer_excerpts: ['谁合并谁负责，这一点不会因为 AI 改变。'], reader_comments: ['道理都懂，流程上怎么落地？'] },
  { question_id: TRIP, title: '第一次去京都，五天怎么排行程？', url: url(TRIP), asked: '2024-03', last_answer: '2026-11', top_votes: 2100, answers_seen: 18,
    answer_excerpts: ['清水寺一定要早上七点前去。'], reader_comments: ['碰上下雨怎么办？'] },
];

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
  };
}

const zhihu = {
  configured: true,
  async search() { return { total: QUESTIONS.length, articles: 0, questions: QUESTIONS }; },
  async recommend() { return []; },
  async answers(id) { const q = QUESTIONS.find(x => x.question_id === id); return { total: q ? q.answers_seen : 0, more: false, answers: q ? q.answer_excerpts : [] }; },
  async hot() { return QUESTIONS.map(q => ({ title: q.title, url: q.url, summary: '' })); },
  async userData() { return []; },
};

const stores = new Map();
const storage = token => { if (!stores.has(token)) stores.set(token, memoryStorage()); return stores.get(token); };
const sessions = token => ({
  async call(op, ...args) {
    try { return await new SessionStore(storage(token))[op](...args); }
    catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
  },
});

const BASE = `http://127.0.0.1:${PORT}`;
const call = req => handle(req, sessions, zhihu, null, null);
let rpc = 0;
async function tool(name, args = {}) {
  const r = await call(new Request(`${BASE}/mcp/${TOKEN}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } }) }));
  const out = (await r.json()).result;
  if (out && out.isError) throw new Error(`${name}: ${out.content[0].text}`);
  return out;
}
const post = (action, body) => call(new Request(`${BASE}/api/s/${TOKEN}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

// 示例答主的经验卡：三条经历
const CARD = {
  tool: 'Codex', apps_read: ['Notion', 'flomo'],
  author: { domain: '后端开发', role: '小组负责人' },
  experiences: [
    { title: '代码审查改成只审测试和接口', theme: '用 AI 写代码', confidence: '有结果',
      points: ['组里用上 AI 写代码后，提交量翻了一倍，审查排队要一周。', '改成人只审测试和接口，实现交给 AI 互审，再抽查。', '排队从一周降到两天，三个月里线上问题没有变多。'],
      situation: '六个人的后端小组，用 Codex 写代码三个月，想让审查不再拖慢上线。', practice: '人只看测试有没有覆盖需求、接口有没有变，实现部分让两个 AI 互审。',
      rejected: '试过限制每次提交的行数，大家开始拆碎提交，反而更难看懂。', outcome: '审查排队从一周降到两天。',
      sources: [{ ref: '审查流程调整', date: '2026-11-18', kind: 'Codex 会话', clues: ['互审', '排队两天', '只审测试'] }, { ref: '11 月小组复盘', date: '2026-11-28', kind: 'Notion' }] },
    { title: '给新人定了“先讲思路再提交”', theme: '用 AI 写代码', confidence: '做到一半',
      points: ['新人用 AI 写得很快，但说不清代码为什么这样写。', '规定提交前先用三句话讲思路，讲不清就先别提交。', '两个月后，新人自己能指出 AI 写错的地方了。'],
      situation: '组里来了两个应届生，想让他们用 AI 的同时还能长本事。',
      sources: [{ ref: '新人带教记录', date: '2026-10-21', kind: 'Notion' }] },
    { title: '按天气倒排京都五天的行程', theme: '日本旅行', confidence: '有结果',
      points: ['出发前一周看天气，把下雨的两天排给博物馆和室内。', '寺庙都排在早上七点前，避开旅行团。', '五天走了十二个地方，没有一天在雨里排队。'],
      situation: '十月第一次去京都，正赶上台风季。',
      sources: [{ ref: '京都行程', date: '2026-10-02', kind: 'flomo' }] },
  ],
};

async function seed() {
  // 网页上显示接好了 Notion 和 flomo：存假的令牌，演示服务不会拿它去请求
  await storage(TOKEN).put('notionAccessToken', 'demo');
  await storage(TOKEN).put('flomoAccessToken', 'demo');
  await call(new Request(`${BASE}/mcp/${TOKEN}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpc, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'openai-mcp', version: '1.0.0' } } }) }));
  await tool('start_topic_search');
  await tool('submit_experience_card', CARD);
  await tool('find_zhihu_questions', { queries: ['代码审查 AI 变慢', '新人 AI 编程 成长', 'AI 代码 事故 责任', '京都 五天 行程'] });
  await tool('submit_topic_matches', { matches: [
    { experience_id: 'x1', question_id: REVIEW, fit: '直接回答', reader: '同行',
      about: '团队用上 AI 写代码后，审查排起了长队，想知道慢在哪、流程怎么改。',
      why_you: '你把审查改成只审测试和接口，排队从一周降到两天。',
      gap: '多数回答在讲为什么慢，没人讲改了流程以后怎么样', answers_seen: 26, answers_firsthand: 3,
      covered: ['改动太大看不过来', '审查的人成了瓶颈'], avoid: '不用再解释为什么会变慢', angle: '你真的改过流程，还有三个月的结果',
      facets: [
        { side: '慢在哪', experience_id: 'x1', from: '提问问的', why: '你发现排队的是审查，不是写代码。' },
        { side: '测试谁来审', experience_id: 'x1', from: '读者追问过', quote: '那测试谁来审？总不能也交给 AI 吧。', why: '你让人只审测试。' },
        { side: '新人怎么办', experience_id: 'x2', from: '你的经历能补的', why: '你让新人先讲思路再提交。' },
      ] },
    { experience_id: 'x2', question_id: NEWBIE, fit: '回答一部分', reader: '新人',
      about: '新人从一开始就用 AI 写代码，担心自己学不到真本事。',
      why_you: '你给新人定了先讲思路再提交，两个月后他们能指出 AI 的错。',
      gap: '回答多是建议，带过新人的人很少', answers_seen: 14, answers_firsthand: 2,
      covered: ['先学会读代码'], angle: '你是带新人的那个人' },
    { experience_id: 'x1', question_id: OWNER, fit: '回答一部分', reader: '同行',
      about: 'AI 写的代码出了事故，想知道责任和流程怎么定。',
      why_you: '你让人只审测试和接口，等于把“谁对结果负责”写进了流程。',
      gap: '都在讲原则，没人讲流程怎么落地', answers_seen: 9, answers_firsthand: 1 },
    { experience_id: 'x3', question_id: TRIP, fit: '直接回答', reader: '同行',
      about: '第一次去京都，想把五天排得不累又不错过。',
      why_you: '你按天气倒排了五天，雨天全排在室内。',
      gap: '很少有人讲碰上下雨怎么调整', answers_seen: 18, answers_firsthand: 6 },
  ] });
  await post('pick', { question_id: REVIEW });
  await tool('get_writing_task');
  await tool('submit_writing_details', { angles: [
    { heading: '慢的其实是审查', experience_id: 'x1', reader_voice: 4,
      details: ['六个人的后端小组，用 Codex 写代码三个月。', '提交量翻了一倍，审查排队从一天拉长到一周。', '算了一下：写代码的时间少了一半，等审查的时间多了三倍。'] },
    { heading: '人只审测试和接口', experience_id: 'x1', reader_voice: 1,
      details: ['人只看两件事：测试有没有覆盖需求，接口有没有变。', '实现部分让两个 AI 互审，有分歧再叫人。', '试过限制提交行数，大家开始拆碎提交，反而更难看懂，第二周就停了。'],
      attachments: [{ what: '审查清单', where: '11 月 18 日那段对话', shows: '人只看哪几项' }] },
    { heading: '三个月以后', experience_id: 'x1',
      details: ['排队从一周降到两天。', '三个月里线上问题没有变多。'], ask: '有没有一次 AI 互审漏掉、被测试拦下来的例子？' },
    { heading: '新人那边', experience_id: 'x2',
      details: ['新人提交前先用三句话讲思路，讲不清就先别提交。'] },
  ] });
}

// 另外两个会话：没接自己的 AI，只接了 Notion 和 flomo，由内置的知新整理。BUSY 是读到一半，DONE 是整理完、提问也配好了
const BUSY = 'promodemo00000000002', DONE = 'promodemo00000000003';
async function seedAgent(token, done) {
  const st = storage(token), store = new SessionStore(st);
  await st.put('notionAccessToken', 'demo');
  await st.put('flomoAccessToken', 'demo');
  await st.put('agent', { id: 'demo', status: done ? 'done' : 'running', kind: 'topics', at: Date.now(),
    messages: [{ role: 'user', text: '回顾我接入的资料，整理经历并找提问' }, ...(done ? [{ role: 'assistant', text: '这一轮已完成。' }] : [])] });
  for (const kind of ['notion', 'notion', 'flomo']) await store.note('read', { kind });
  if (!done) return;
  const main = await new SessionStore(storage(TOKEN)).snapshot();
  await store.putCard({ ...CARD, tool: '知新', experiences: CARD.experiences.map(e => ({ ...e, sources: e.sources.map(x => x.kind === 'Codex 会话' ? { ...x, kind: 'Notion' } : x) })) }, false, 'demo/0');
  await store.noteSeen(QUESTIONS);
  await st.put('matches', main.matches);
  await store.bump();
}
await seed();
await seedAgent(BUSY, false);
await seedAgent(DONE, true);
createServer(async (req, res) => {
  const u = new URL(req.url, BASE);
  let r;
  if (u.pathname === '/api/zhihu/me') r = Response.json({ configured: true, user: { name: '刘看山', avatar: '', headline: '后端工程师', key: 'demo-author' } });
  // /promo/<文件>：宣传视频的动画页面。和网页同一个地址，动画页面才能把真实网页放进 iframe 里直接操作
  else if (u.pathname.startsWith('/promo/')) {
    const name = u.pathname.slice(7);
    r = /^[\w.-]+\.(html|js)$/.test(name) ? new Response(await readFile(new URL('../' + name, import.meta.url)), { headers: { 'Content-Type': name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' } }) : new Response('not found', { status: 404 });
  }
  else if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/mcp')) {
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await new Promise(ok => { const b = []; req.on('data', c => b.push(c)); req.on('end', () => ok(Buffer.concat(b))); });
    r = await call(new Request(BASE + req.url, { method: req.method, headers: req.headers, body }));
  } else r = new Response(await readFile(PAGE), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`${BASE}/#s=${TOKEN}`));
