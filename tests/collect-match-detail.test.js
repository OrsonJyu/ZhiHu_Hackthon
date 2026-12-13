// 收集经历、配提问、取细节三段的新规则（D033）：只加不换、主题清单、出处多记三样、“有没有人看”、
// 没读回答不收“缺什么”、答过的提问去掉、侧重面、取细节交回多条经历和可附的东西、推荐和回答一天只取一次。
// 存储和知乎都是假的，数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

import { handle } from '../prototype/worker/app.js';
import { SessionStore, Invalid, MAX_EXPERIENCES, MAX_SEEN, SPEND_MAX, sameThing, readEnough } from '../prototype/worker/store.js';
import { attentionOf, LENSES, ZhihuError } from '../prototype/worker/zhihu.js';
import { GUIDE, MATERIAL_PICK, SHARED_RULES, PICK_RULES, WRITE_RULES, TOOLS } from '../prototype/worker/guide.js';

const BASE = 'https://demo.test';
const TOKEN = 'cmdexample0000000001';
const API = `/api/s/${TOKEN}`;
const MCP = `/mcp/${TOKEN}`;
const REVIEW = '2081315796362474610', TRIP = '2094239068095602796', NEWBIE = '2094233983907094709';
const month = back => { const d = new Date(Date.now() - back * 30 * 864e5); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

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

function fakeZhihu(overrides = {}) {
  const calls = { search: [], answers: [], recommend: [], hot: 0 };
  return {
    calls, configured: true,
    async search(query, lens) {
      calls.search.push([query, lens]);
      return { total: 3, articles: 0, questions: [
        { question_id: REVIEW, title: '为什么团队引入 AI 编程助手后，代码审查反而变慢了？', url: `https://www.zhihu.com/question/${REVIEW}`, asked: month(14), last_answer: month(1), top_votes: 320, answers_seen: 3, answer_excerpts: ['动不动几万行代码的改动，你让我审查什么。'], reader_comments: ['那测试谁来审？总不能也交给 AI 吧。'] },
        { question_id: TRIP, title: '第一次去京都，五天怎么排行程？', url: `https://www.zhihu.com/question/${TRIP}`, asked: month(30), last_answer: month(20), top_votes: 4, answers_seen: 1, answer_excerpts: [], reader_comments: [] },
      ] };
    },
    async recommend(topic) {
      calls.recommend.push(topic);
      return [{ question_id: NEWBIE, title: '从入行第一天起就有 AI 帮忙写代码，新人该怎么成长？', url: `https://www.zhihu.com/question/${NEWBIE}`, asked: month(1), answers_seen: 0, answer_excerpts: [], reader_comments: [] }];
    },
    async answers(id) { calls.answers.push(id); return { total: null, more: true, answers: ['先说结论：写代码的人把思考的债务转移给了审代码的人。', '我们组的做法是限制单次提交的行数。'] }; },
    async hot() { calls.hot++; return [{ title: '第一次去京都，五天怎么排行程？', url: `https://www.zhihu.com/question/${TRIP}`, summary: '' }, { title: '一篇热榜文章', url: 'https://zhuanlan.zhihu.com/p/1', summary: '' }]; },
    async userData(token, kind) { return kind === 'contents' ? [{ title: '第一次去京都，五天怎么排行程？', summary: '我去年答过。', question_id: TRIP, likes: 12 }] : []; },
    ...overrides,
  };
}

function stack(zhihu = fakeZhihu(), notion = null) {
  const stores = new Map();
  const storage = token => { if (!stores.has(token)) stores.set(token, memoryStorage()); return stores.get(token); };
  const sessions = token => ({
    async call(op, ...args) {
      try { return await new SessionStore(storage(token))[op](...args); }
      catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
    },
  });
  let id = 0;
  const call = (path, init) => handle(new Request(BASE + path, init), sessions, zhihu, null, notion);
  const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const get = async path => (await call(path)).json();
  const tool = async (name, args = {}) => (await (await post(MCP, { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).json()).result;
  const found = async args => JSON.parse((await tool('find_zhihu_questions', args)).content[0].text.split('\n\n挑提问的原则')[0]);
  return { post, get, tool, found, storage, zhihu, store: () => new SessionStore(storage(TOKEN)) };
}

const exp = (title, more = {}) => ({ title, points: ['你发现慢的其实是审查'], situation: '六个人的小组。', confidence: '有结果', ...more });
const REVIEW_EXP = exp('代码审查改成只看测试和接口', { theme: '用 AI 写代码', practice: '人只审测试和接口，实现交给 AI 互审。', sources: [{ ref: '审查流程调整', date: '2026-11-18', kind: 'Codex 会话', id: 'rollout-2026-11-18T10-00-00-abc.jsonl', clues: ['互审', '排队两天', '只审测试', '第四个不要'] }] });
const TRIP_EXP = exp('按天气倒排京都五天的行程', { theme: '日本旅行', sources: [{ ref: '京都行程', date: '2026-10-02', kind: '随便写的类型' }] });

test('规则文字：两层写法、主题清单、三个问题、保留通用词；服务端 agent 从第二节起和作者的 AI 用同一份', () => {
  assert.match(GUIDE, /你能读到本机的对话记录（Codex、Claude Code 这类）/);
  assert.match(GUIDE, /你只能回想以前的对话（ChatGPT 这类聊天应用）/);
  assert.match(GUIDE, /三个问题都答“是”才收/);
  assert.match(GUIDE, /主题清单随 submit_experience_card 的 themes 一起交/);
  assert.match(GUIDE, /第一条用“你”来写/);
  assert.match(GUIDE, /有具体的做法、数字或坑更好，没有不强求/);
  assert.ok(GUIDE.endsWith(SHARED_RULES), '第二节起是共用的一份');
  assert.ok(SHARED_RULES.startsWith('## 二、'));
  assert.match(MATERIAL_PICK, /^## 一、/);
  assert.doesNotMatch(GUIDE + MATERIAL_PICK, /3 到 8 条|凑不出 3 条|只搜到文章/);
  assert.match(PICK_RULES, /写着“没什么人看”的不推/);
  assert.match(PICK_RULES, /侧重面不要求有读者提过/);
  assert.match(PICK_RULES, /服务端会核对，没读过的这几栏不收/);
  assert.match(WRITE_RULES, /已有的回答和评论是次要参考/);
  assert.match(WRITE_RULES, /写成“另一次……”/);
  assert.match(WRITE_RULES, /能直接放进回答的材料/);
  const names = Object.fromEntries(TOOLS.map(t => [t.name, t.inputSchema.properties]));
  assert.deepEqual(names.find_zhihu_questions.lens.enum, ['近期有回答', '高赞', '老回答', '讨论多']);
  assert.ok(names.submit_experience_card.themes && names.submit_experience_card.experiences.items.properties.sources.items.properties.clues);
  assert.ok(names.submit_topic_matches.matches.items.properties.facets);
  assert.ok(names.submit_writing_details.angles.items.properties.attachments);
  assert.deepEqual(Object.keys(LENSES).sort(), ['fresh', 'liked', 'old', 'talked']);
});

test('规则文字：在几件事里反复出现的做法单独算一条，两条路都要横着再看一遍', () => {
  for (const rules of [GUIDE, MATERIAL_PICK + SHARED_RULES]) {
    assert.match(rules, /4\. 横着再看一遍。跨主题找反复出现的做法/);
    assert.match(rules, /反复出现的做法单独算一条：.*在两件以上不同的事里出现过（可以跨主题）/);
    assert.match(rules, /sources 每件事各记一个出处，至少两个/);
    assert.match(rules, /点不出两件具体的事就不交/);
  }
  assert.match(MATERIAL_PICK, /5\. 素材里一条像样的经历都没有/);
});

test('再整理一次：已有经历的清单带着第一条要点交给 AI，方便它认出换了标题的同一件事', async () => {
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP, TRIP_EXP] });
  const status = (await s.tool('start_topic_search')).content[0].text;
  assert.match(status, /- x1：代码审查改成只看测试和接口（用 AI 写代码）：你发现慢的其实是审查/);
  assert.match(status, /哪怕你这次起的标题不一样，也不要当成新的交/);
});

test('收集：主题清单和出处的类型、编号、线索词存下来；没交经历的主题会被点出来', async () => {
  const s = stack();
  const sent = await s.tool('submit_experience_card', {
    themes: [{ name: '用 AI 写代码', doing: '带六个人的小组用 AI 写业务代码' }, { name: '日本旅行', doing: '第一次自己排行程' }, { name: '装修', doing: '刚开始看' }, { name: '装修' }, { doing: '没有名字的不要' }],
    experiences: [REVIEW_EXP, TRIP_EXP],
  });
  assert.equal(sent.isError, false);
  assert.match(sent.content[0].text, /这几个主题没有交经历：装修。/);
  const { card } = await s.get(API);
  assert.deepEqual(card.themes.map(t => t.name), ['用 AI 写代码', '日本旅行', '装修']);
  assert.deepEqual(card.experiences.map(e => [e.id, e.theme]), [['x1', '用 AI 写代码'], ['x2', '日本旅行']]);
  assert.deepEqual(card.experiences[0].sources, [{ ref: '审查流程调整', date: '2026-11-18', kind: 'Codex 会话', id: 'rollout-2026-11-18T10-00-00-abc.jsonl', clues: ['互审', '排队两天', '只审测试'] }]);
  assert.deepEqual(card.experiences[1].sources, [{ ref: '京都行程', date: '2026-10-02' }], '不认识的来源类型不留');
  assert.ok(!('want' in card.experiences[0]));
});

test('能读本机文件夹的 AI（WorkBuddy）：规则有第三类，只读关联的文件夹和自己接的腾讯文档、ima，不读邮箱和别的 AI 的记录；这几种出处存得下', async () => {
  assert.match(GUIDE, /你能读用户电脑上关联给你的文件夹（WorkBuddy、豆包工作这类办公助手）/);
  assert.match(GUIDE, /你自己的记忆和以前的任务有就先看.*是空的就直接跳过，不要硬想/);
  assert.match(GUIDE, /不要出这些文件夹，也不要去翻别的 AI 的记录/);
  assert.match(GUIDE, /你自己接好了腾讯文档、ima 知识库的.*邮箱不读/);
  // 一条经历切多大按材料分、不按工具分，写在两条路共用的第二节：有记录的一次决定一条；只有文件的按项目拼，一个项目先一条、最多两条；两样都有以对话为主线
  // 12-06 用户定：一条经历是一件事（有起因、经过、结果的一条线），材料只决定这条线去哪里拼，条数不跟着记录多少走
  assert.match(SHARED_RULES, /一条经历多大：一件事一条。一件事是一条有头有尾的线/);
  assert.match(SHARED_RULES, /同一件事聊过好几次、试过好几个办法、做过好几次决定，都合进这一条。不要一段对话、一次尝试、一个决定各交一条/);
  assert.match(SHARED_RULES, /条数跟着事情走，不跟着记录多少走/);
  assert.match(SHARED_RULES, /这条线去哪里拼，看这件事手上有什么材料，不看你是哪个工具/);
  assert.match(SHARED_RULES, /有对话或任务记录的事（用户和你聊过、让你做过）：经过都在记录里。把讲这件事的几段对话放在一起看/);
  assert.doesNotMatch(SHARED_RULES, /一条经历是一次决定或一个转折/);
  assert.match(SHARED_RULES, /只有文件、笔记、文档、页面的事.*一份文件不算一件事。按项目归.*先读总览类的（README、计划、进度或状态、日志、目录页）.*一个项目先交一条讲整件事的.*一个项目最多两条/);
  // 一份周记、日记里记了几件不相干的事：按事分开，不因为“按项目拼”把它们并成一两条（只传了一个文件的作者不该只得到一两条经历）
  assert.match(SHARED_RULES, /一份材料里记了几件不相干的事（周记、日记、零散的笔记），按事分开，每件事各算各的，下面的条数也是每件事各算/);
  assert.match(SHARED_RULES, /两样都有：以对话或任务记录为主线，文件只用来补数字和结果，写进同一条的 sources，不单独成条/);
  assert.match(GUIDE, /任务记录里的事按第二节“有对话或任务记录的事”取/);
  assert.match(GUIDE, /再按项目挑着读，怎么读、一个项目交几条见第二节“只有文件、笔记、文档、页面的事”/);
  assert.match(MATERIAL_PICK, /第二节“一条经历多大”那里，这些来源都按“只有文件、笔记、文档、页面的事”取/);
  assert.match(GUIDE, /ref 写“本机文件：文件在关联文件夹里的相对路径”，id 也填这个相对路径，不写用户名和完整路径/);
  assert.match(WRITE_RULES, /你能读用户电脑上关联给你的文件夹（WorkBuddy、豆包工作这类办公助手）：出处是“本机文件：”开头的，按 id 里的相对路径把那份文件整份读完/);
  assert.ok(WRITE_RULES.indexOf('出处是“本机文件：”') < WRITE_RULES.indexOf('经历带着 from_other_ai 的'), '本机文件的读法排在“别的 AI 整理的经历”前面');
  const kinds = TOOLS.find(t => t.name === 'submit_experience_card').inputSchema.properties.experiences.items.properties.sources.items.properties.kind.enum;
  for (const k of ['WorkBuddy 任务', '本机文件', '腾讯文档', 'ima 笔记']) assert.ok(kinds.includes(k), k);
  const s = stack();
  await s.tool('submit_experience_card', { tool: 'WorkBuddy', experiences: [exp('周报改成先写结论', { sources: [
    { ref: '本机文件：周报/2026-11.md', date: '2026-11-20', kind: '本机文件', id: '周报/2026-11.md', clues: ['先写结论'] },
    { ref: '腾讯文档：团队周报模板', date: '2026-11-10', kind: '腾讯文档' },
    { ref: 'ima：读书会笔记', date: '2026-10-08', kind: 'ima 笔记' },
  ] })] });
  const { card } = await s.get(API);
  assert.deepEqual(card.experiences[0].sources.map(x => x.kind), ['本机文件', '腾讯文档', 'ima 笔记']);
  assert.equal(card.experiences[0].sources[0].id, '周报/2026-11.md');
});

test('只加不换：带编号或标题对得上的改写原来那条，别的加在前面；没填的栏位留旧的；超过上限先去掉没配上提问的旧经历', async () => {
  assert.equal(sameThing('代码审查改成只看测试和接口', '代码审查改成只看测试和接口。'), true);
  assert.equal(sameThing('代码审查改成只看测试和接口', '把代码审查改成只看测试和接口'), true);
  assert.equal(sameThing('代码审查改成只看测试和接口', '按天气倒排京都五天的行程'), false);

  const store = new SessionStore(memoryStorage());
  await store.putCard({ experiences: [REVIEW_EXP, TRIP_EXP], tool: 'Codex', thread_id: '019b2f6e-1c2d-7e3f-8a4b-5c6d7e8f9a0b' });
  const second = await store.putCard({ tool: 'ChatGPT', experiences: [
    exp('把代码审查改成只看测试和接口', { outcome: '排队从一周降到两天。', sources: [{ ref: '审查复盘', date: '2026-12-01' }] }),
    exp('给新人定了“先讲思路再提交”', { theme: '用 AI 写代码' }),
    { ...exp('京都行程改成按天气倒排'), id: 'x2' },
    { ...exp('编号不存在就当新的'), id: 'x9' },
  ] });
  assert.deepEqual(second.experiences.map(e => e.id), ['x1', 'x3', 'x2', 'x4']);
  assert.deepEqual([second.fresh, second.updated], [['x1', 'x3', 'x2', 'x4'], ['x1', 'x2']]);
  const [review, , trip] = second.experiences;
  assert.equal(review.title, '把代码审查改成只看测试和接口', '新标题盖旧标题');
  assert.equal(review.practice, '人只审测试和接口，实现交给 AI 互审。', '这次没填的栏位留旧的');
  assert.equal(review.outcome, '排队从一周降到两天。');
  assert.deepEqual(review.sources.map(x => x.ref), ['审查复盘', '审查流程调整'], '出处合在一起');
  assert.deepEqual([review.tool, review.thread, trip.theme], ['ChatGPT', '019b2f6e-1c2d-7e3f-8a4b-5c6d7e8f9a0b', '日本旅行']);
  assert.equal((await store.card()).thread, undefined, '整张卡只记最近一次的对话编号，每条经历各记各的');

  // 配上提问的旧经历留到最后才去掉
  await store.noteSeen([{ question_id: TRIP, title: '第一次去京都，五天怎么排行程？', url: `https://www.zhihu.com/question/${TRIP}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]);
  await store.putMatches({ matches: [{ experience_id: 'x4', question_id: TRIP, why_you: '你排过。' }] });
  const things = ['装修选了水电全包', '给孩子挑了公立小学', '把博客从静态站迁到数据库', '半年读完十本经济学入门', '用表格管家庭预算', '学会了游泳换气', '给父母换了智能手机', '第一次自驾去川西',
    '团建改成了徒步', '面试题换成现场改代码', '周报改成只写三句话', '搬家只请了半天假', '养猫半年的开销', '把通勤换成骑车', '退掉了健身房年卡', '戒掉了睡前刷手机',
    '阳台改成了小菜园', '年会节目自己剪视频', '把旧电脑改成下载机', '报税前先理一遍发票', '带父母第一次出国', '给团队写了值班手册', '换了三次键盘才合手', '用番茄钟管住了开会'];
  assert.equal(sameThing('代码审查改成只看测试和接口', '代码评审流程改成先看设计文档'), false, '只是相近的两件事不并成一件');
  for (let round = 0; round < 3; round++) await store.putCard({ experiences: things.slice(round * 8, round * 8 + 8).map(t => exp(t)) });
  const full = await store.card();
  assert.equal(full.experiences.length, MAX_EXPERIENCES);
  assert.ok(full.experiences.some(e => e.id === 'x4'), '配上提问的那条还在');
  assert.ok(!full.experiences.some(e => ['x1', 'x2', 'x3'].includes(e.id)), '最早的、没配上提问的先去掉');
  assert.equal((await store.s.get('matches')).length, 1);
});

test('重复的留优先级高的：AI 用 replaces 说取代了已有的哪几条，配上提问的留着，别的换成新的、出处并过来；不沾边、不存在的编号不算', async () => {
  const store = new SessionStore(memoryStorage());
  await store.putCard({ tool: 'WorkBuddy', experiences: [
    exp('消息全来自一个聊天，怎么分任务', { theme: '个人 Agent', sources: [{ ref: '本机文件：agent/ROUTING.md', date: '2026-11-26' }] }),
    exp('记账任务撑到 12 万 token 才压缩', { theme: '个人 Agent', sources: [{ ref: '本机文件：agent/ledger.md', date: '2026-12-02' }] }),
    exp('南岛单程租车，两个方向差七百', { theme: '旅行', sources: [{ ref: '本机文件：trip/car.pdf', date: '2026-07-19' }] }),
  ] });
  await store.noteSeen([{ question_id: TRIP, title: '个人怎么低成本搭自己的 AI Agent？', url: `https://www.zhihu.com/question/${TRIP}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]);
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: TRIP, why_you: '你拆过路由。' }] });
  const next = await store.putCard({ tool: 'WorkBuddy', experiences: [
    { ...exp('自己搭了个随身 AI 助手', { theme: '个人 Agent', sources: [{ ref: '本机文件：agent/README.md', date: '2026-12-05' }] }), replaces: ['x1', 'x2', 'x3', 'x9', 'x4'] },
  ] });
  assert.deepEqual(next.experiences.map(e => e.id), ['x4', 'x1', 'x3']);
  assert.deepEqual([next.dropped, next.kept], [['x2'], ['x1']], '配上提问的 x1 留着，没配上的 x2 被替换；x3 不沾边、x9 不存在、x4 是自己，都不算');
  assert.deepEqual(next.experiences[0].sources.map(x => x.ref), ['本机文件：agent/README.md', '本机文件：agent/ledger.md'], '被替换的那条的出处并过来');
  assert.equal(next.experiences[0].replaces, undefined, 'replaces 不存');
  assert.equal((await store.s.get('matches'))[0].experience, 'x1', '配好的提问不动');
});

test('盘点核对：一轮里第一次交的经历（3 条以上）全出自同一个月，提醒把别的月份也列一遍；只提醒一次，出自几个月的不提醒', async () => {
  const one = (title, date) => exp(title, { sources: [{ ref: title, date }] });
  const s = stack();
  await s.tool('start_topic_search');
  const first = (await s.tool('submit_experience_card', { experiences: [one('让家庭自动化独立运行', '2026-11-04'), one('给常驻助手单独设消息账号', '2026-11-03'), one('换图标背景时锁住主体', '2026-11-19')] })).content[0].text;
  assert.match(first, /盘点核对：这次交的 3 条都出自 2026-11。最近半年是 \d{4}-\d{2} 到 \d{4}-\d{2}：别的月份如果还没有逐个列过/);
  const again = (await s.tool('submit_experience_card', { experiences: [one('用红线规定地图折叠轮廓', '2026-11-25'), one('按握持方式修插画手指', '2026-11-25'), one('先定截图尺寸再估成本', '2026-11-08')] })).content[0].text;
  assert.doesNotMatch(again, /盘点核对/, '同一轮里只提醒一次');
  const wide = stack();
  await wide.tool('start_topic_search');
  const spread = (await wide.tool('submit_experience_card', { experiences: [one('旅行流水按交易当天汇率算', '2026-10-07'), one('一张小票拆成共同和个人消费', '2026-09-28'), one('先定截图尺寸再估成本', '2026-08-04')] })).content[0].text;
  assert.doesNotMatch(spread, /盘点核对/);
  assert.deepEqual(TOOLS.find(t => t.name === 'submit_topic_matches').inputSchema.properties.matches.items.required, ['experience_id', 'why_you', 'about']);
});

test('提问卡标题下那一行是推断：规则要 AI 综合题目、读到的回答和作者的经历来推；网页在前面写“可能想问”，AI 自己写了也不重复', async () => {
  for (const rules of [PICK_RULES, TOOLS.find(t => t.name === 'submit_topic_matches').inputSchema.properties.matches.items.properties.about.description]) {
    assert.match(rules, /推断提问的人可能想问什么/);
    assert.match(rules, /已有回答和评论/);
    assert.match(rules, /用户的经历/);
  }
  // 漏填 about 不退回整批：照常放上去，回复里点名请它补交
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP] });
  await s.found({ queries: ['AI 写代码后 Review 变慢怎么办'] });
  const bare = await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试。' }] });
  assert.equal(bare.isError, false);
  assert.match(bare.content[0].text, /这 1 个提问没有填 about/);
  const filled = await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试。', about: '小组用了 AI 写代码，审查排队变长，想知道怎么改流程' }] });
  assert.doesNotMatch(filled.content[0].text, /没有填 about/);
  assert.equal((await s.get(API)).matches.length, 1, '补交的盖掉刚才那份，不多出一个');
  const page = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
  assert.ok(page.includes('<p class="about">可能想问：${esc(maybe(q.about))}</p>'));
  const maybe = new Function(`${page.match(/^const maybe = .*$/m)[0]}; return maybe;`)();
  assert.equal(maybe('刚接手一个老项目，想知道代码审查从哪开始'), '刚接手一个老项目，想知道代码审查从哪开始');
  assert.equal(maybe('可能想问：几个人一起旅行怎么分账才不吵'), '几个人一起旅行怎么分账才不吵');
  assert.equal(maybe('提问者想知道，几个人一起旅行怎么分账才不吵'), '几个人一起旅行怎么分账才不吵');
});

test('会话只认第一次绑上的知乎账号：别的账号绑不上来，原来那个账号的登录过期了也一样；清空经历后还认', async () => {
  const store = new SessionStore(memoryStorage());
  const soon = Date.now() + 3600e3;
  assert.equal(await store.saveZhihuAuthorization('token-a', soon, '1001'), true);
  assert.equal(await store.saveZhihuAuthorization('token-b', soon, '2002'), false, '另一个账号绑不上');
  await store.s.put('zhihuAuthorization', { token: 'token-a', expiresAt: Date.now() - 1, at: Date.now() - 10, uid: '1001' });
  assert.equal(await store.saveZhihuAuthorization('token-b', soon, '2002'), false, '原来的登录过期了，别的账号还是绑不上');
  assert.equal(await store.saveZhihuAuthorization('token-a2', soon, '1001'), true, '同一个账号可以续上');
  await store.reset();
  assert.equal(await store.saveZhihuAuthorization('token-b', soon, '2002'), false, '清空经历和提问不改这个会话是谁的');
});

test('超过上限时留哪些：这次交的都留；以前的先去掉还在摸索的，再去掉做到一半的，同一档里先去掉早的；配到提问的留到最后', async () => {
  const store = new SessionStore(memoryStorage());
  const names = n => Array.from({ length: n }, (_, i) => `第${'一二三四五六七八九十甲乙丙丁戊己庚辛壬癸子丑寅卯'[i]}件完全不同的事${i * 7919}`);
  await store.putCard({ experiences: [exp('很早的一条有结果的经历'), exp('很早的一条还在摸索的经历', { confidence: '还在摸索' }), exp('很早的一条做到一半的经历', { confidence: '做到一半' }), exp('很早但配到提问的摸索', { confidence: '还在摸索' })] });
  await store.noteSeen([{ question_id: TRIP, title: '第一次去京都，五天怎么排行程？', url: `https://www.zhihu.com/question/${TRIP}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]);
  await store.putMatches({ matches: [{ experience_id: 'x4', question_id: TRIP, why_you: '你排过。' }] });
  await new Promise(r => setTimeout(r, 5));
  const fill = names(MAX_EXPERIENCES - 3);
  await store.putCard({ experiences: fill.slice(0, 12).map(t => exp(t)) });
  let card = await store.putCard({ experiences: fill.slice(12).map(t => exp(t)) });
  const titles = () => card.experiences.map(e => e.title);
  assert.equal(card.experiences.length, MAX_EXPERIENCES);
  assert.ok(!titles().includes('很早的一条还在摸索的经历'), '多出一条：先去掉还在摸索、没配到提问的');
  assert.ok(titles().includes('很早的一条做到一半的经历') && titles().includes('很早的一条有结果的经历') && titles().includes('很早但配到提问的摸索'));
  card = await store.putCard({ experiences: [exp('又来一条新的经历甲')] });
  assert.ok(!titles().includes('很早的一条做到一半的经历') && titles().includes('很早的一条有结果的经历'), '再多一条：去掉做到一半的');
  card = await store.putCard({ experiences: [exp('又来一条新的经历乙，和上一条不是一件事')] });
  assert.ok(!titles().includes('很早的一条有结果的经历') && titles().includes('很早但配到提问的摸索'), '再多一条：去掉最早的有结果的；配到提问的还在');
});

test('取细节后重写“你能讲什么”：交了 why_you 就存下来，网页的高亮句用它', async () => {
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP] });
  await s.found({ queries: ['AI 写代码后 Review 变慢怎么办'] });
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试。' }] });
  await s.post(`${API}/pick`, { question_id: REVIEW });
  await s.tool('get_writing_task');
  const sent = await s.tool('submit_writing_details', { why_you: '你把审查改成只看测试和接口，排队从一周降到两天。', angles: [{ heading: '为什么只审测试', details: ['排队从一周降到两天。'] }] });
  assert.ok(!sent.isError, JSON.stringify(sent));
  assert.equal((await s.get(API)).details[REVIEW].why, '你把审查改成只看测试和接口，排队从一周降到两天。');
  assert.match(WRITE_RULES, /7\. 重写那句“你能讲什么”，放 why_you/);
  assert.match(GUIDE, /这一次最多交 12 条：网页上已有的不算在这 12 条里/);
});

test('知新服务端的一轮：同一家模型里再交是接着加；换了一家从头跑，上一家交的换掉；以前几轮的留着', async () => {
  const store = new SessionStore(memoryStorage());
  await store.putCard({ experiences: [REVIEW_EXP] }, false, 'job-1/MODEL2');
  await store.noteSeen([REVIEW, TRIP, NEWBIE].map(id => ({ question_id: id, title: '提问 ' + id, url: `https://www.zhihu.com/question/${id}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] })));
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你改过。' }] }, 'job-1/MODEL2');
  // 第二轮，第一家模型：交了一条，被提醒有主题没交，又补了一条——两条都在
  await store.putCard({ experiences: [exp('第一家模型写的一条')] }, false, 'job-2/MODEL2');
  const added = await store.putCard({ experiences: [exp('补交的另一条，说的是别的事')] }, false, 'job-2/MODEL2');
  assert.deepEqual(added.experiences.map(e => e.id), ['x3', 'x2', 'x1'], '同一家里再交是接着加，不顶掉刚交的');
  await store.putMatches({ matches: [{ experience_id: 'x2', question_id: NEWBIE, why_you: '你凑的。' }] }, 'job-2/MODEL2');
  // 第一家出错，换第二家，这一轮从头跑
  const again = await store.putCard({ experiences: [TRIP_EXP] }, false, 'job-2/MODEL3');
  assert.deepEqual(again.experiences.map(e => e.id), ['x4', 'x1'], '上一家在这一轮交的两条去掉，上一轮的 x1 留着');
  assert.deepEqual((await store.s.get('matches')).map(m => m.id), [REVIEW], '经历没了，配给它的提问跟着去掉');
  const r = await store.putMatches({ matches: [{ experience_id: 'x4', question_id: TRIP, why_you: '你排过。' }] }, 'job-2/MODEL3');
  assert.deepEqual([r.matches.map(m => m.id), r.total], [[TRIP], 2]);
});

test('复查补的几处：AI 没交新经历直接交提问时网页不再卡在“正在整理”；没搜到过但读过回答的提问也认；推荐和回答摘要一轮里有上限、新一轮从头算，取不到不连累搜索', async () => {
  // 新一轮直接交提问
  const store = new SessionStore(memoryStorage());
  await store.putCard({ experiences: [REVIEW_EXP] });
  await new Promise(r => setTimeout(r, 5));
  await store.start();
  let snap = await store.snapshot();
  assert.ok(snap.started > snap.card_at, '新一轮开始了，卡还是上一轮的');
  await store.noteAnswers(REVIEW, ['一条回答的摘要'], null, '2026-10', false);
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: REVIEW, title: '为什么代码审查反而变慢了？', why_you: '你改过。', gap: '读了 1 个回答，没讲亲身做法' }] });
  snap = await store.snapshot();
  assert.ok(snap.card_at >= snap.started, '交了提问：这张卡算这一轮的');
  assert.deepEqual([snap.matches[0].title, snap.matches[0].gap], ['为什么代码审查反而变慢了？', '读了 1 个回答，没讲亲身做法'], '没搜到过、但读过回答的提问：题目用 AI 给的，“缺什么”照收');
  await assert.rejects(store.putMatches({ matches: [{ experience_id: 'x1', question_id: TRIP, title: '只给编号和题目，没读过也没搜到过', why_you: '你……' }] }), /不是这次 find_zhihu_questions 找到的/);

  // 上限和取不到
  let down = false;
  const s = stack(fakeZhihu({ async recommend(topic) { if (down) throw new ZhihuError('知乎接口今天的额度用完了'); return [{ question_id: NEWBIE, title: '新人该怎么成长？' + topic, url: `https://www.zhihu.com/question/${NEWBIE}`, answers_seen: 0, answer_excerpts: [], reader_comments: [] }]; }, async hot() { throw new ZhihuError('知乎接口限流了'); } }));
  await s.found({ topics: ['甲', '乙', '丙'] });
  down = true;
  const sixth = await s.found({ queries: ['代码审查 变慢'], topics: ['己'], hot: true });
  assert.equal(sixth.results[0].questions.length, 2, '推荐和热榜取不到，搜索的结果照常给');
  assert.match(sixth.results[1].hint, /知乎推荐这次没取到/);
  assert.match(sixth.results[2].hint, /知乎热榜这次没取到/);
  down = false;
  const over = await s.found({ topics: ['庚'] });
  assert.equal(SPEND_MAX.rec, 4);
  assert.match(over.results[0].hint, /这一轮里知乎推荐的次数用完了/, '一轮里新的推荐主题词最多 4 个（取不到的那一次也算）');
  assert.equal((await s.found({ topics: ['甲'] })).results[0].hint, undefined, '取过的主题词不算');
  for (let i = 0; i < SPEND_MAX.ans; i++) assert.equal((await s.tool('get_question_answers', { question_id: String(20000000 + i) })).isError, false);
  const next = await s.tool('get_question_answers', { question_id: '20000009' });
  assert.match(next.content[0].text, /这一轮里读回答摘要的次数用完了/);
  // 新一轮（AI 再取一次规则）：额度从头算，上一轮用完了不连累这一轮
  await new Promise(r => setTimeout(r, 3));
  await s.tool('start_topic_search');
  assert.equal((await s.tool('get_question_answers', { question_id: '20000009' })).isError, false);
  assert.equal((await s.found({ topics: ['庚'] })).results[0].hint, undefined);
  // 知新服务端的一轮按任务编号算
  const st = new SessionStore(memoryStorage());
  for (let i = 0; i < SPEND_MAX.ans; i++) assert.equal(await st.spend('ans', 'job-1/MODEL2'), true);
  assert.equal(await st.spend('ans', 'job-1/MODEL2'), false);
  assert.equal(await st.spend('ans', 'job-2/MODEL2'), true);
});

test('见过的提问：一轮见到一百多个也都认得；推荐或热榜后来再见到，不冲掉先前搜到的回答；最早见到的先去，配好的留着', async () => {
  const store = new SessionStore(memoryStorage());
  await store.putCard({ experiences: [REVIEW_EXP] });
  const q = (id, more = {}) => ({ question_id: String(id), title: '提问 ' + id, url: `https://www.zhihu.com/question/${id}`, answers_seen: 0, answer_excerpts: [], reader_comments: [], ...more });
  // 短编号的老提问（在对象里总排最前）先搜到，带着回答
  await store.noteSeen([q(19550225, { answers_seen: 3, answer_excerpts: ['甲', '乙', '丙'], reader_comments: ['读者问了一句'], top_votes: 500 })]);
  await store.putMatches({ matches: [{ experience_id: 'x1', question_id: '19550225', why_you: '你改过。', about: '想知道从哪开始', gap: '读了 3 个回答' }] });
  await store.noteSeen([q(264789012, { answers_seen: 4, answer_excerpts: ['子', '丑', '寅'] })]);
  await new Promise(r => setTimeout(r, 3));
  // 又见到 120 个新的；其中推荐再次带出那个老提问，只有题目
  await store.noteSeen([q(264789012), ...Array.from({ length: 120 }, (_, i) => q('20943000000000' + String(10000 + i)))]);
  let seen = await store.s.get('seen');
  assert.equal(Object.keys(seen).length, 122, '一轮见到一百多个，都还在');
  assert.deepEqual([seen['264789012'].answers_seen, seen['264789012'].answer_excerpts.length], [4, 3], '推荐后来再见到，先前搜到的回答还在');
  await new Promise(r => setTimeout(r, 3));
  await store.noteSeen(Array.from({ length: MAX_SEEN }, (_, i) => q('20950000000000' + String(10000 + i))));
  seen = await store.s.get('seen');
  assert.equal(Object.keys(seen).length, MAX_SEEN);
  assert.ok(seen['19550225'], '配好的提问留着');
  assert.equal(seen['209430000000001' + '0000'], undefined, '最早见到的先去');
});

test('带编号改写：和那条经历不沾边的不认，当成新经历加进去，原来那条和它名下的提问不动', async () => {
  const store = new SessionStore(memoryStorage());
  await store.putCard({ experiences: [exp('代码审查改成只看测试和接口', { sources: [{ ref: '审查流程复盘', date: '2026-10-08' }] })] });
  // 有的模型给新经历自己编 x1
  const stray = await store.putCard({ experiences: [{ ...exp('旅行流水按交易当天汇率算', { sources: [{ ref: '京都旅行记账', date: '2026-09-20' }] }), id: 'x1' }] });
  assert.deepEqual([stray.updated, stray.fresh], [[], ['x2']]);
  assert.equal(stray.experiences.find(e => e.id === 'x1').title, '代码审查改成只看测试和接口');
  // 真的改写：换了标题，出处是同一个
  const real = await store.putCard({ experiences: [{ ...exp('人只审测试和接口，实现交给 AI 互审', { sources: [{ ref: '审查流程复盘', date: '2026-10-08' }] }), id: 'x1' }] });
  assert.deepEqual(real.updated, ['x1']);
  assert.equal(real.experiences.length, 2);
});

test('有没有人看：服务端按提出时间、最近回答、最高赞同、是否在热榜算好，跟着每个提问给 AI', async () => {
  assert.equal(attentionOf({ asked: month(1) }), '90 天内的新提问');
  assert.equal(attentionOf({ asked: month(14), last_answer: month(1), top_votes: 320, answers_seen: 3 }), '近 90 天有新回答，最高赞同 320');
  assert.equal(attentionOf({ asked: month(30), answers_seen: 0 }), '还没有数据');
  assert.equal(attentionOf({ asked: month(30), last_answer: month(20), top_votes: 4, answers_seen: 1 }), '没什么人看');
  assert.equal(attentionOf({ asked: month(30), last_answer: month(20), top_votes: 40, answers_seen: 1 }), '有人看过（最高赞同 40），近期不活跃');
  assert.equal(attentionOf({ asked: month(30), answers_seen: 1 }, { hot: true }), '在热榜上');

  const s = stack();
  const plain = await s.found({ queries: ['代码审查 变慢'], topics: ['AI 编程 新人'] });
  assert.deepEqual(plain.results.flatMap(r => r.questions).map(q => q.attention), ['近 90 天有新回答，最高赞同 320', '没什么人看', '90 天内的新提问']);
  assert.equal(s.zhihu.calls.hot, 0, '没要热榜就不取');
  const hot = await s.found({ queries: ['京都 行程'], lens: '近期有回答', hot: true });
  assert.deepEqual(s.zhihu.calls.search.at(-1), ['京都 行程', 'fresh']);
  assert.match(hot.results[0].from, /最近 90 天/);
  assert.equal(hot.results[0].questions.find(q => q.question_id === TRIP).attention, '在热榜上');
  assert.deepEqual(hot.results[1].questions, [], '热榜上的提问前面已经搜到过，不重复列；文章不是提问');
  await s.found({ queries: ['京都'], lens: '高赞' });
  assert.deepEqual(s.zhihu.calls.search.at(-1), ['京都', 'liked']);
});

test('配提问：没读过回答不收“缺什么”，答过的提问去掉，都照实告诉 AI；已有的提问留着', async () => {
  assert.deepEqual([readEnough(null), readEnough({ answers_seen: 2 }), readEnough({ answers_seen: 3 }), readEnough({ answers_seen: 0, answers_listed: 1 })], [false, false, true, true]);
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP, TRIP_EXP] });
  await s.found({ queries: ['代码审查 变慢'], topics: ['AI 编程 新人'] });
  // 登录了知乎：列资料时记下答过的提问
  await s.store().saveZhihuAuthorization('fake-author-token', Date.now() + 60000);
  await s.tool('list_connected_sources');
  const sent = await s.tool('submit_topic_matches', { matches: [
    { experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试和接口。', gap: '搜到 3 个回答，都在讲道理', covered: ['讲道理'], angle: '你有前后对比' },
    { experience_id: 'x1', question_id: NEWBIE, why_you: '你给新人定过规矩。', gap: '没人讲过亲身做法', answers_seen: 20, answers_firsthand: 0 },
    { experience_id: 'x2', question_id: TRIP, why_you: '你排过五天的行程。' },
  ] });
  assert.equal(sent.isError, false);
  assert.match(sent.content[0].text, /已把 2 个提问放到网页上/);
  assert.match(sent.content[0].text, /这 1 个提问用户已经在知乎上答过，没有放上去：第一次去京都/);
  assert.match(sent.content[0].text, /这 1 个提问你没有读过它的回答[^\n]+从入行第一天起/);
  let { matches } = await s.get(API);
  assert.deepEqual(matches.map(m => [m.id, m.gap, m.covered, m.dots]), [[REVIEW, '搜到 3 个回答，都在讲道理', ['讲道理'], undefined], [NEWBIE, '', undefined, undefined]], '搜索结果里带着 3 条以上回答算读过；推荐来的只有标题，不算');

  // 读过回答再交一次：收下，并且盖掉原来那一个，不重复
  await s.tool('get_question_answers', { question_id: NEWBIE });
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: NEWBIE, why_you: '你给新人定过规矩。', gap: '读了 2 个回答，没人讲亲身做法', answers_seen: 2, answers_firsthand: 0 }] });
  ({ matches } = await s.get(API));
  assert.deepEqual(matches.map(m => [m.id, m.gap]), [[NEWBIE, '读了 2 个回答，没人讲亲身做法'], [REVIEW, '搜到 3 个回答，都在讲道理']], '新交的在前，原来的留着');
  assert.deepEqual(matches[0].dots, { n: 2, k: 0 });

  const none = await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x2', question_id: TRIP, why_you: '你排过。' }] });
  assert.equal(none.isError, true);
  assert.match(none.content[0].text, /这次没有新的提问放到网页上/);
  assert.equal((await s.get(API)).matches.length, 2);
});

test('侧重面：一个提问的几面配给不同的经历，最多 3 条经历；说“读者追问过”要引得出这次见过的原话', async () => {
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP, exp('给新人定了“先讲思路再提交”', { theme: '用 AI 写代码' }), TRIP_EXP, exp('第四条经历')] });
  await s.found({ queries: ['代码审查 变慢'] });
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试和接口。', facets: [
    { side: '慢在哪', experience_id: 'x1', why: '你发现排队的是审查，不是写。', from: '提问问的' },
    { side: '测试谁来审', experience_id: 'x2', why: '你让新人先讲思路。', from: '读者追问过', quote: '那测试谁来审？总不能也交给 AI 吧。' },
    { side: '编出来的追问', experience_id: 'x3', from: '读者追问过', quote: '这句话没人说过，是编的。' },
    { side: '第四条经历挂不上', experience_id: 'x4', from: '你的经历能补的' },
    { side: '超过四面的不要', experience_id: 'x1' },
    { side: '经历编号不对的不要', experience_id: 'x9' },
  ] }] });
  const [m] = (await s.get(API)).matches;
  assert.deepEqual(m.facets, [
    { side: '慢在哪', experience: 'x1', why: '你发现排队的是审查，不是写。', from: 'asked' },
    { side: '测试谁来审', experience: 'x2', why: '你让新人先讲思路。', from: 'reader', quote: '那测试谁来审？总不能也交给 AI 吧。' },
    { side: '编出来的追问', experience: 'x3' },
  ], '引不出原话的不记“读者追问过”；一个提问最多挂 3 条经历');
});

test('取细节：交回这个提问用得上的几条经历和出处、侧重面、同主题的其他经历；每部分可以记来自哪条经历和可以附上的东西', async () => {
  const s = stack();
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP, exp('给新人定了“先讲思路再提交”', { theme: '用 AI 写代码' }), exp('用 AI 重写了内部的发布脚本', { theme: '用 AI 写代码' }), TRIP_EXP] });
  await s.found({ queries: ['代码审查 变慢'] });
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你把审查改成只看测试和接口。', facets: [
    { side: '慢在哪', experience_id: 'x1', from: '提问问的' }, { side: '新人怎么办', experience_id: 'x2', from: '你的经历能补的' },
  ] }] });
  await s.post(`${API}/pick`, { question_id: REVIEW });
  const task = await s.tool('get_writing_task');
  const data = JSON.parse(task.content[0].text.split('\n\n接下来')[0]);
  assert.deepEqual(data.experiences.map(e => e.id), ['x1', 'x2'], '最对得上的在最前，后面是侧重面配到的');
  assert.deepEqual(data.experiences[0].sources[0].clues, ['互审', '排队两天', '只审测试'], '出处带着线索词，靠它回去挖');
  assert.deepEqual(data.facets, [{ side: '慢在哪', experience_id: 'x1', from: '提问问的' }, { side: '新人怎么办', experience_id: 'x2', from: '你的经历能补的' }]);
  assert.deepEqual(data.related_experiences.map(e => e.id), ['x3'], '同一个主题下的其他经历；别的主题的不给');
  assert.equal(data.existing_answers.length, 2);
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW]);
  await s.tool('get_writing_task');
  await s.tool('get_question_answers', { question_id: REVIEW });
  assert.deepEqual(s.zhihu.calls.answers, [REVIEW], '同一个提问的回答摘要，这次配对里只取一次');

  const sent = await s.tool('submit_writing_details', { angles: [
    { heading: '为什么只审测试', details: ['六个人的小组，提交量翻倍'], experience_id: 'x1', attachments: [{ what: '审查清单', where: '11 月 18 日那段对话', shows: '人只看哪几项' }, { where: '没有名字的不要' }, { what: '排队时间的表' }, { what: '第三个' }, { what: '第四个' }, { what: '第五个' }, { what: '第六个不要' }] },
    { heading: '新人那边', details: ['另一次：让新人提交前先口头讲一遍思路'], experience_id: 'x2' },
    { heading: '编号不对的', ask: '现在还卡在哪？', experience_id: 'x9' },
  ] });
  assert.equal(sent.isError, false);
  const { angles } = (await s.get(API)).details[REVIEW];
  assert.deepEqual(angles.map(a => a.experience), ['x1', 'x2', undefined]);
  assert.deepEqual(angles[0].attach, [{ what: '审查清单', where: '11 月 18 日那段对话', shows: '人只看哪几项' }, { what: '排队时间的表', where: '', shows: '' }, { what: '第三个', where: '', shows: '' }, { what: '第四个', where: '', shows: '' }, { what: '第五个', where: '', shows: '' }]);
});

test('知乎推荐一天里同一个主题词只取一次；Notion 可以按线索词搜，搜到的页面才读得到，取细节时读全', async () => {
  const calls = [];
  const notion = {
    configured: true,
    async recent(token, query) { calls.push(['recent', query || '']); return query ? [{ id: 'aaaaaaaa-1234-1234-1234-123456789abc', title: '互审试行记录', edited: '2026-11-20T00:00:00.000Z' }] : [{ id: 'bbbbbbbb-1234-1234-1234-123456789abc', title: '审查周记', edited: '2026-12-01T00:00:00.000Z' }]; },
    async read(token, id, max) { calls.push(['read', id, max]); return { text: '每次先审测试。', truncated: false }; },
  };
  const s = stack(fakeZhihu(), notion);
  await s.found({ topics: ['AI 编程 新人'] });
  await s.found({ topics: ['AI 编程 新人', '日本旅行'] });
  assert.deepEqual(s.zhihu.calls.recommend, ['AI 编程 新人', '日本旅行']);

  await s.storage(TOKEN).put('notionAccessToken', 'fake-notion-token');
  await s.tool('list_connected_sources');
  const searched = await s.tool('list_connected_sources', { query: ' 互审 ' });
  assert.match(searched.content[0].text, /互审试行记录/);
  assert.deepEqual(calls.slice(0, 2), [['recent', ''], ['recent', '互审']]);
  assert.equal((await s.tool('read_connected_source', { kind: 'notion', id: 'bbbbbbbb-1234-1234-1234-123456789abc' })).isError, false, '搜过以后，原来列出的页面还读得到');
  await s.tool('read_connected_source', { kind: 'notion', id: 'aaaaaaaa-1234-1234-1234-123456789abc', full: true });
  assert.deepEqual(calls.slice(2).map(c => c[2]), [undefined, 20000], '整理经历时按默认长度读，取细节时读全');
  await s.post(`${API}/files`, { name: '周记.md', text: '字'.repeat(20000) });
  const brief = JSON.parse((await s.tool('read_connected_source', { kind: 'file', id: 'f1' })).content[0].text.split('\n\n以上是')[0]);
  const whole = JSON.parse((await s.tool('read_connected_source', { kind: 'file', id: 'f1', full: true })).content[0].text.split('\n\n以上是')[0]);
  assert.deepEqual([brief.text.length, brief.truncated, whole.text.length, whole.truncated], [12000, true, 20000, false]);
});

test('一次只连一个 AI（D037）：每个 AI 一个地址，只认网页上选的那个；换了以后经历留着，旧 AI 整理的经历由现在这个取细节', async () => {
  const s = stack();
  const call = (path, init) => handle(new Request(BASE + path, init), t => ({ call: (op, ...a) => s.store()[op](...a) }), s.zhihu, null, null);
  const link = (body, origin = BASE) => call(`${API}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  let n = 100;
  const via = async (ai, method, params) => (await (await s.post(`${MCP}/${ai}`, { jsonrpc: '2.0', id: ++n, method, params })).json()).result;
  const tool = (ai, name, args = {}) => via(ai, 'tools/call', { name, arguments: args });

  // 没选过：默认是 ChatGPT，老地址（不带 AI）和 /chatgpt 都算它；WorkBuddy 的地址连不上、也写不进
  await s.tool('submit_experience_card', { tool: 'Codex', experiences: [REVIEW_EXP, exp('给新人定了“先讲思路再提交”', { theme: '用 AI 写代码' })] });
  assert.deepEqual([(await s.get(API)).ai, (await s.get(API)).connected], ['chatgpt', true]);
  await via('workbuddy', 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'WorkBuddy' } });
  assert.equal((await s.get(API)).client, '', '不是现在选的 AI 来握手，不改“连的是谁”');
  const refused = await tool('workbuddy', 'submit_experience_card', { experiences: [exp('不该写进去')] });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0].text, /现在连的是 ChatGPT.*一次只连一个 AI.*选 WorkBuddy/s);
  assert.equal((await s.get(API)).card.experiences.length, 2);
  assert.equal((await s.post(`${MCP}/nosuchai`, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 404);

  // 在网页上换成 WorkBuddy：只认本站网页；换了以后原来的经历都在，ChatGPT 的地址读不到也写不进
  assert.equal((await link({ ai: 'workbuddy' }, 'https://elsewhere.test')).status, 403);
  assert.equal((await link({ ai: 'deepseek' })).status, 400);
  assert.equal((await link({ ai: 'workbuddy' })).status, 200);
  let snap = await s.get(API);
  assert.deepEqual([snap.ai, snap.connected, snap.card.experiences.length], ['workbuddy', false, 2]);
  const old = await s.tool('list_connected_sources');
  assert.equal(old.isError, true);
  assert.match(old.content[0].text, /现在连的是 WorkBuddy.*选 ChatGPT/s);
  await via('workbuddy', 'tools/list', {});
  assert.equal((await s.get(API)).connected, true);

  // WorkBuddy 再交一条：记下是它整理的；取细节时，ChatGPT 那时整理的经历标明出自另一个 AI，它自己的不标
  await tool('workbuddy', 'submit_experience_card', { tool: 'WorkBuddy', experiences: [exp('用 AI 重写了内部的发布脚本', { theme: '用 AI 写代码' })] });
  snap = await s.get(API);
  assert.deepEqual(snap.card.experiences.map(e => [e.id, e.ai]).sort(), [['x1', 'chatgpt'], ['x2', 'chatgpt'], ['x3', 'workbuddy']]);
  await tool('workbuddy', 'find_zhihu_questions', { queries: ['代码审查 变慢'] });
  await tool('workbuddy', 'submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, about: '审查排起了队，想知道慢在哪。', why_you: '你把审查改成只看测试和接口。', facets: [
    { side: '慢在哪', experience_id: 'x1', from: '提问问的' }, { side: '脚本怎么办', experience_id: 'x3', from: '你的经历能补的' },
  ] }] });
  await s.post(`${API}/pick`, { question_id: REVIEW });
  const task = await tool('workbuddy', 'get_writing_task');
  const data = JSON.parse(task.content[0].text.split('\n\n接下来')[0]);
  assert.deepEqual(data.experiences.map(e => [e.id, e.from_other_ai]), [['x1', 'ChatGPT'], ['x3', undefined]]);
  assert.deepEqual(data.related_experiences.map(e => [e.id, e.from_other_ai]), [['x2', 'ChatGPT']]);
  assert.match(WRITE_RULES, /经历带着 from_other_ai 的：.*你回不去.*也不要请用户回那个 AI.*用 ask 问用户/s);

  // 换回 ChatGPT：它在这次会话里连上过，地址还在它那边，直接算连着；清空经历不改选的是谁
  assert.equal((await link({ ai: 'chatgpt' })).status, 200);
  snap = await s.get(API);
  assert.deepEqual([snap.ai, snap.connected], ['chatgpt', true]);
  assert.equal((await tool('workbuddy', 'list_connected_sources')).isError, true);
  assert.equal((await link({ ai: 'workbuddy' })).status, 200);
  assert.equal((await s.post(`${API}/reset`, {})).status, 200);
  assert.equal((await s.get(API)).ai, 'workbuddy');
});

test('“用知新继续回答”时 AI 先取了一次规则再取写作任务：撤回那一轮，网页不显示“正在整理”；真的新一轮不撤回', async () => {
  const s = stack();
  const tick = () => new Promise(r => setTimeout(r, 5));
  await s.tool('start_topic_search'); await tick();
  await s.tool('submit_experience_card', { tool: 'Codex', experiences: [REVIEW_EXP] }); await tick();
  await s.tool('find_zhihu_questions', { queries: ['代码审查 变慢'] }); await tick();
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, about: '审查排起了队，想知道慢在哪。', why_you: '你把审查改成只看测试和接口。' }] }); await tick();
  const before = await s.get(API);
  await s.post(`${API}/pick`, { question_id: REVIEW }); await tick();
  await s.tool('start_topic_search'); await tick();
  assert.ok((await s.get(API)).started > before.card_at, '取规则那一刻看着像新一轮');
  assert.equal((await s.tool('get_writing_task')).isError, false);
  let snap = await s.get(API);
  assert.equal(snap.started, before.started, '撤回到原来那一轮');
  assert.ok(snap.card_at > snap.started);
  assert.ok(snap.log.some(x => x.s === 'matches') && snap.log.some(x => x.s === 'task'), '上一轮的步骤和取细节的步骤都在');
  assert.match(TOOLS.find(t => t.name === 'start_topic_search').description, /用知新继续回答……这个提问”时不用调用它，直接调用 get_writing_task/);

  // 真的新一轮：取了规则、交了经历，之后再取写作任务也不撤回
  await s.tool('start_topic_search'); await tick();
  await s.tool('submit_experience_card', { tool: 'Codex', experiences: [TRIP_EXP] }); await tick();
  const round = (await s.get(API)).started;
  await s.tool('get_writing_task');
  assert.equal((await s.get(API)).started, round);
});

test('挑经历的门槛：一次性的小事不收，拿不准的不交', () => {
  assert.match(SHARED_RULES, /一次性的小事也不算：只是让你查个信息、问个事实（价格、营业时间、放不放假、快递到哪了），一次设置或格式调整，交代你做事时顺手定的小规矩/);
  assert.match(SHARED_RULES, /拿不准的不交：宁可少几条，也不要拿碎事把列表填满/);
  assert.match(MATERIAL_PICK + SHARED_RULES, /撑得起一段回答/);
});

test('豆包工作和 WorkBuddy 同一类（能读本机文件夹）：有自己的地址，换过去以后交的经历记成它的，出处能写“豆包工作任务”；云电脑上读不到本机文件就请用户换本地电脑', async () => {
  const s = stack();
  const call = (path, init) => handle(new Request(BASE + path, init), t => ({ call: (op, ...a) => s.store()[op](...a) }), s.zhihu, null, null);
  const link = body => call(`${API}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify(body) });
  let n = 200;
  const via = async (method, params) => (await (await s.post(`${MCP}/doubao`, { jsonrpc: '2.0', id: ++n, method, params })).json()).result;
  const tool = (name, args = {}) => via('tools/call', { name, arguments: args });
  assert.match(GUIDE, /你自己的记忆和以前的任务有就先看（用户从别的地方导进来的对话和记忆也算你自己的）/);
  assert.match(GUIDE, /没关联文件夹、工作区是空的也照样看，不用让用户换地方，也不用等他点头：看用户的桌面和文稿.*读之前先在对话里说一句“我准备看桌面和文稿里的这几个文件夹：……”，说完直接开始读，不用等回答，用户喊停就停/);
  assert.doesNotMatch(GUIDE, /一次问用户读哪几个/);
  assert.match(GUIDE, /任务记录再多也不要停在这里，文件夹一定要看.*名额先留给文件夹里的项目，不要让任务记录占满/);
  assert.match(GUIDE, /在云电脑上跑、读不到用户电脑上的文件时，请用户把任务换成在“本地电脑”上跑/);

  const refused = await tool('submit_experience_card', { experiences: [exp('不该写进去')] });
  assert.match(refused.content[0].text, /现在连的是 ChatGPT.*选 豆包工作/s);
  assert.equal((await link({ ai: 'doubao' })).status, 200);
  await via('tools/list', {});
  await tool('submit_experience_card', { tool: '豆包工作', experiences: [exp('把季度复盘改成按客户分', { sources: [
    { ref: '豆包工作任务：整理季度复盘', date: '2026-11-28', kind: '豆包工作任务' },
    { ref: '本机文件：复盘/2026Q4.md', date: '2026-11-30', kind: '本机文件', id: '复盘/2026Q4.md' },
  ] })] });
  const snap = await s.get(API);
  assert.deepEqual([snap.ai, snap.connected], ['doubao', true]);
  assert.deepEqual(snap.card.experiences.map(e => [e.ai, e.sources.map(x => x.kind)]), [['doubao', ['豆包工作任务', '本机文件']]]);
  assert.equal((await s.tool('list_connected_sources')).isError, true, 'ChatGPT 的地址这时连不上');
});

const comment = (id, kind = 'detail') => ({
  id, kind, text: '当时要等几天？', section: '审查排队', experience: 'x1', before: '我接手时', status: 'pending',
});
async function writingPage() {
  const s = stack(fakeZhihu({ async recent() { assert.fail('补充任务不能搜全网'); } }));
  await s.tool('submit_experience_card', { experiences: [REVIEW_EXP] });
  await s.found({ queries: ['审查排队'] });
  await s.tool('submit_topic_matches', { matches: [{ experience_id: 'x1', question_id: REVIEW, why_you: '你亲自改了流程。' }] });
  await s.post(API + '/pick', { question_id: REVIEW });
  await s.tool('submit_writing_details', { why_you: '你亲自改了流程。', covered: ['效率'], angles: [{ heading: '审查排队', details: ['我接手时有积压。'] }] });
  const sync = asks => s.post(API + '/asks', { qid: REVIEW, asks });
  const submit = angles => s.tool('submit_writing_details', { angles });
  const snapshot = () => s.get(API);
  return { ...s, sync, submit, snapshot };
}

test('评论同步只替换待处理项，校验提问、编号、条数和字数，前文最多保留 120 字', async () => {
  const s = await writingPage();
  const eight = Array.from({ length: 8 }, (_, i) => comment('a' + i));
  const valid = { ...comment('ok'), text: '字'.repeat(200), before: '前'.repeat(121) };
  assert.equal((await s.sync(eight)).status, 200);
  for (const invalid of [[...eight, valid], [{ ...valid, text: valid.text + '字' }], [valid, valid], [comment('')], [comment('1', 'body')], null]) {
    assert.equal((await s.sync(invalid)).status, 400);
  }
  assert.equal((await s.post(API + '/asks', { qid: TRIP, asks: [valid] })).status, 400);
  assert.equal((await s.snapshot()).asks[REVIEW].length, 8);
  const saved = (await (await s.sync([valid])).json()).asks;
  assert.deepEqual(saved, [{ ...valid, before: '前'.repeat(120), at: saved[0].at }]);
  assert.ok(saved[0].at > 0);
  assert.deepEqual((await s.snapshot()).asks[REVIEW], saved);
  await s.sync([]);
  assert.deepEqual((await s.snapshot()).asks[REVIEW], []);
});

test('补充任务不读知乎也不搜全网，保留原方面，按编号追加细节和反问，重试不会重交', async () => {
  const s = await writingPage();
  const before = (await s.snapshot()).details[REVIEW];
  const requests = [comment('one'), comment('two'), { ...comment('three', 'section'), section: '' }];
  await s.sync(requests);
  const noRequest = [{ heading: '不该覆盖', details: ['我忘了带编号。'] }];
  assert.match((await s.submit(noRequest)).content[0].text, /请为每条评论带上 request/);
  const fetchTask = async () => JSON.parse((await s.tool('get_writing_task')).content[0].text.split('\n\n接下来')[0]);
  const task = await fetchTask();
  assert.deepEqual(task.asks.map(a => a.status), ['running', 'running', 'running']);
  assert.equal(task.experiences[0].sources[0].ref, '审查流程调整');
  assert.equal(task.angles[0].details[0], '我接手时有积压。');
  assert.ok(!('existing_answers' in task) && !('recent_changes' in task));
  assert.deepEqual(await fetchTask(), task);
  assert.deepEqual(s.zhihu.calls.answers, []);
  assert.equal(s.zhihu.calls.search.length, 1, '只有配提问时搜了一次');
  assert.match((await s.submit(noRequest)).content[0].text, /请为每条评论带上 request/);
  await s.sync(requests);
  await s.sync([]);
  assert.deepEqual((await s.snapshot()).asks[REVIEW], task.asks, '不允许旧快照覆盖已领取的任务');
  const one = { request: 'one', details: ['我等了一周。', '我找了两人。', '我们分开审。', '多余'], attachments: [{ what: '排期表' }] };
  for (const invalid of [[one, one], [one, { request: 'three', details: ['没有小标题'] }], [{ request: 'two', details: [] }], [{ ...one, request: 'unknown' }]]) {
    assert.equal((await s.submit(invalid)).isError, true);
  }
  assert.deepEqual((await s.snapshot()).details[REVIEW], before);
  assert.deepEqual((await s.snapshot()).asks[REVIEW], task.asks);
  assert.equal((await s.submit([one, { heading: '[ask:two]审查排队', details: [], ask: '有多少人？' },
    { heading: '[ask:three] 后来怎么改', details: ['我先试了一次。', '二', '三', '四', '五', '六'] }])).isError, false);
  const snap = await s.snapshot();
  assert.deepEqual(snap.asks[REVIEW].map(a => a.status), ['done', 'none', 'done']);
  const { adds, at, ...unchanged } = snap.details[REVIEW];
  assert.deepEqual({ ...unchanged, at: before.at }, before);
  assert.deepEqual(adds.map(a => a.id), ['one', 'two', 'three']);
  assert.deepEqual(adds[0].details, one.details.slice(0, 3));
  assert.equal(adds[0].attach[0].what, '排期表');
  assert.ok(adds.every(a => a.by === 'ChatGPT' && a.at > 0));
  assert.deepEqual(adds[1].details, []);
  assert.equal(adds[1].ask, '有多少人？');
  assert.equal(adds[2].heading, '后来怎么改');
  assert.equal(adds[2].details.length, 5);
  assert.equal((await s.submit([one])).isError, true);
  assert.equal((await s.sync(Array.from({ length: 6 }, (_, i) => comment('new' + i)))).status, 400);
  await s.sync([comment('four')]);
  const again = await fetchTask();
  assert.deepEqual(again.asks.map(a => a.id), ['four']);
  assert.deepEqual(again.adds, adds);
  assert.deepEqual(s.zhihu.calls.answers, []);
});

test('一次能处理 8 条评论，混交时仅普通方面整份替换，后续普通写作仍保留补充', async () => {
  const s = await writingPage();
  const items = Array.from({ length: 8 }, (_, i) => comment('n' + i));
  const schema = TOOLS.find(t => t.name === 'submit_writing_details').inputSchema.properties.angles;
  assert.equal(TOOLS.length, 9);
  assert.ok(schema.maxItems >= 8 && schema.items.properties.request);
  assert.ok(!schema.items.required.includes('request'));
  await s.sync(items);
  const base = { heading: '更新', details: ['我重新整理了。'] };
  assert.equal((await s.submit([...items.map(a => ({ request: a.id, details: ['我等了两天。'] })), base])).isError, false);
  const result = (await s.snapshot()).details[REVIEW];
  assert.deepEqual(result.angles.map(a => a.heading), ['更新']);
  assert.deepEqual(result.adds.map(a => a.id), items.map(a => a.id));
  assert.equal((await s.submit([{ ...base, heading: '再次更新' }])).isError, false);
  assert.deepEqual((await s.snapshot()).details[REVIEW].adds, result.adds);
});

test('留评论时带上这一页已经写下的正文：补充任务里看得到，评论被取走以后还留着，都交回才清掉', async () => {
  const s = await writingPage();
  const page = [{ heading: '审查排队', written: ['我接手时有积压。', '  '] }, { heading: '', written: ['字'.repeat(700)] }, { heading: '', written: [] }];
  await s.post(API + '/asks', { qid: REVIEW, asks: [comment('one')], page });
  const fetchTask = async () => JSON.parse((await s.tool('get_writing_task')).content[0].text.split('\n\n接下来')[0]);
  const task = await fetchTask();
  assert.deepEqual(task.written.map(b => b.heading), ['审查排队', '']);
  assert.deepEqual(task.written[0].written, ['我接手时有积压。']);
  assert.equal(task.written[1].written[0].length, 600);
  // 评论取走以后网页同步过来的是空的：还有没交回的评论，原来那份留着，重试时还带着
  await s.post(API + '/asks', { qid: REVIEW, asks: [], page: [] });
  assert.deepEqual((await fetchTask()).written, task.written);
  // 没写正文的不带这一项
  const bare = await writingPage();
  await bare.post(API + '/asks', { qid: REVIEW, asks: [comment('one')], page: [] });
  assert.equal((await (async () => JSON.parse((await bare.tool('get_writing_task')).content[0].text.split('\n\n接下来')[0]))()).written, undefined);
});
