// 能放进回答的材料：是哪一类（kind）、配的是第几条细节（detail），三类带内容：网页的网址（url）、表格（rows）、原文（text）。
// 内容是放入时用的完整一块，表格和原文要写清出处；图、代码、文档照旧只是提示。数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

import { cleanDetails, mine } from '../prototype/worker/store.js';
import { WRITE_RULES, TOOLS } from '../prototype/worker/guide.js';

const task = { experiences: [{ id: 'x1' }], related: [], voices: [] };
const clean = attachments => cleanDetails({ angles: [{ heading: '后来只审两样', details: ['我们六个人，提交量翻了一倍', '', '11 月定了规矩：人只审测试和接口', '排队从两天降到半天'], experience_id: 'x1', attachments }] }, task)[0];

test('附件带类别，并且跟着它配的那一条细节；空的细节去掉以后位置照样对得上', () => {
  const a = clean([
    { what: '排队时长的图', where: '文件：审查周报.xlsx', shows: '9 月到 11 月每周的排队天数', kind: 'image', detail: 4 },
    { what: '审查清单', kind: 'doc', detail: 3 },
    { what: '没说类别的', where: 'Notion：组会记录' },
  ]);
  assert.deepEqual(a.details, ['我们六个人，提交量翻了一倍', '11 月定了规矩：人只审测试和接口', '排队从两天降到半天']);
  assert.deepEqual(a.attach, [
    { what: '排队时长的图', where: '文件：审查周报.xlsx', shows: '9 月到 11 月每周的排队天数', kind: 'image', at: 2 },
    { what: '审查清单', where: '', shows: '', kind: 'doc', at: 1 },
    { what: '没说类别的', where: 'Notion：组会记录', shows: '' },
  ]);
});

test('类别不认识的、配到不存在的细节的，这两样不留，附件本身还在', () => {
  const a = clean([{ what: '一张表', kind: 'spreadsheet', detail: 9 }, { what: '配到空的那一条', kind: 'table', detail: 2 }, { what: '写成字的', detail: '3' }]);
  assert.deepEqual(a.attach, [{ what: '一张表', where: '', shows: '' }, { what: '配到空的那一条', where: '', shows: '', kind: 'table' }, { what: '写成字的', where: '', shows: '' }]);
});

test('三类带内容：网页带网址、表格带一张表、原文带那段原话；别的类别带了也不收，图、代码、文档的内容不进来', () => {
  const rows = [['改动', '谁来审'], ['测试', '人'], ['接口', '人，要附一句为什么改']];
  const text = '11 月开始我们定了规矩：人只审测试和接口，实现交给两个 AI 互相审，人不再逐行看。';
  const a = clean([
    { what: '团队的审查约定', kind: 'link', url: 'https://example.com/review?a=1&b=2', detail: 3 },
    { what: '谁审什么', where: '文件：审查约定.md · 分工表', kind: 'table', rows, detail: 3 },
    { what: '定规矩那天的原话', where: '文件：审查约定.md · 11 月 18 日', kind: 'quote', text, detail: 3 },
    { what: '一段脚本', kind: 'code', url: 'https://example.com/x', rows, text, content: 'rm -rf' },
  ]);
  assert.deepEqual(a.attach[0], { what: '团队的审查约定', where: '', shows: '', kind: 'link', at: 1, url: 'https://example.com/review?a=1&b=2' });
  assert.deepEqual(a.attach[1], { what: '谁审什么', where: '文件：审查约定.md · 分工表', shows: '', kind: 'table', at: 1, rows });
  assert.deepEqual(a.attach[2], { what: '定规矩那天的原话', where: '文件：审查约定.md · 11 月 18 日', shows: '', kind: 'quote', at: 1, text });
  assert.deepEqual(a.attach[3], { what: '一段脚本', where: '', shows: '', kind: 'code' });
});

test('表格和原文要写清出处在哪，没写的不收内容；原文最多 200 字', () => {
  const rows = [['改动', '谁来审'], ['测试', '人']];
  const a = clean([
    { what: '谁审什么', kind: 'table', rows, detail: 3 },
    { what: '原话', kind: 'quote', text: '人只审测试和接口', detail: 3 },
    { what: '很长的原话', where: '文件：审查约定.md · 开头', kind: 'quote', text: '人只审测试和接口。'.repeat(40), detail: 3 },
  ]);
  assert.deepEqual(a.attach[0], { what: '谁审什么', where: '', shows: '', kind: 'table', at: 1 });
  assert.deepEqual(a.attach[1], { what: '原话', where: '', shows: '', kind: 'quote', at: 1 });
  assert.equal(a.attach[2].text.length, 200);
});

test('带内容的附件和它配的细节对不上，就不挂在那条细节下面；一条细节最多 3 个，一部分最多 5 个', () => {
  const where = '文件：审查周报.xlsx · 排队';
  const off = clean([{ what: '团建预算', where, kind: 'table', rows: [['项目', '金额'], ['场地', '800 元']], detail: 3 }]).attach[0];
  assert.equal('at' in off, false, '说的不是同一件事');
  assert.ok(off.rows, '内容还在，只是不挂在那条下面');
  const on = clean([{ what: '每周排队天数', where, kind: 'table', rows: [['月份', '排队'], ['9 月', '两天'], ['11 月', '半天']], detail: 4 }]).attach[0];
  assert.equal(on.at, 2, '细节里的“排队”“两天”“半天”在表里');
  const many = clean([1, 2, 3, 4].map(n => ({ what: `排队的图 ${n}`, kind: 'image', detail: 4 })).concat([{ what: '清单', kind: 'doc', detail: 3 }, { what: '另一份', kind: 'doc', detail: 1 }, { what: '第六个', kind: 'doc' }])).attach;
  assert.deepEqual(many.map(x => [x.what, x.at]), [['排队的图 1', 2], ['排队的图 2', 2], ['排队的图 3', 2], ['清单', 1], ['另一份', 0]]);
});

test('网址只收公开的 http(s) 地址；表格最多 12 行 6 列，按表头的列数补齐，不到两行两列的不算表', () => {
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'http://localhost/x', 'https://a.example.com/has space', 'notion://page', '', null, 42]) {
    assert.equal('url' in clean([{ what: '网页', kind: 'link', url }]).attach[0], false, String(url));
  }
  const where = '文件：审查周报.xlsx';
  const big = Array.from({ length: 15 }, (_, r) => Array.from({ length: 8 }, (_, c) => `第 ${r} 行第 ${c} 格`));
  const t = clean([{ what: '大表', where, kind: 'table', rows: big }]).attach[0].rows;
  assert.deepEqual([t.length, t[0].length], [12, 6]);
  assert.deepEqual(clean([{ what: '缺格的', where, kind: 'table', rows: [['月份', '排队天数', '人数'], ['9 月'], ['11 月', 0.5, 6, '多出来的']] }]).attach[0].rows, [['月份', '排队天数', '人数'], ['9 月', '', ''], ['11 月', '0.5', '6']]);
  for (const rows of [[['只有表头', '没有内容']], [['只有一列'], ['a'], ['b']], '不是表', [['a', 'b'], '不是行']]) {
    assert.equal('rows' in clean([{ what: '不算表', where, kind: 'table', rows }]).attach[0], false, JSON.stringify(rows));
  }
});

test('规则和工具说明里写了这几样，也写了内容只抄不改写、图和代码和文档的内容不发', () => {
  const att = TOOLS.find(t => t.name === 'submit_writing_details').inputSchema.properties.angles.items.properties.attachments;
  const item = att.items;
  assert.equal(att.maxItems, 5);
  assert.deepEqual(Object.keys(item.properties), ['what', 'where', 'shows', 'kind', 'detail', 'url', 'rows', 'text']);
  assert.deepEqual(item.properties.kind.enum, ['image', 'table', 'code', 'link', 'doc', 'quote']);
  assert.deepEqual([item.properties.rows.maxItems, item.properties.rows.items.maxItems], [12, 6]);
  assert.deepEqual(item.required, ['what']);
  for (const word of ['kind 是哪一类', 'detail 是它配的是 details 里的第几条', 'link 带 url', 'table 带 rows', 'quote 带 text', '只抄、不改写、不概括', 'where 是出处，要写到具体位置', '一条细节最多配 3 个，一部分最多 5 个', '图、代码、文档的内容不要发过来']) assert.ok(WRITE_RULES.includes(word), word);
  assert.ok(WRITE_RULES.includes('代码一律不发'), '脱敏那条规则没动');
});

test('网页上：带内容的附件换成能放进正文的字，复制全文时变成真的链接和表格', async () => {
  const page = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
  const esc = new Function(`${page.match(/^const esc = .*$/m)[0]}; return esc;`)();
  const attText = new Function(`${page.match(/^const attText = [\s\S]*?: "";$/m)[0]}; return attText;`)();
  const richHtml = new Function('esc', `${page.slice(page.indexOf('const mdLink = '), page.indexOf('const fullHtml = '))}; return richHtml;`)(esc);

  const link = attText({ what: '团队的[审查]约定', kind: 'link', url: 'https://example.com/review?a=1&b=2' });
  assert.equal(link, '[团队的审查约定](https://example.com/review?a=1&b=2)');
  const table = attText({ what: '谁审什么', kind: 'table', rows: [['改动', '谁来审'], ['测试', '人'], ['接口', '人|机器']] });
  assert.equal(table, '| 改动 | 谁来审 |\n| --- | --- |\n| 测试 | 人 |\n| 接口 | 人／机器 |');
  assert.equal(attText({ what: '原话', kind: 'quote', text: '人只审测试和接口。' }), '人只审测试和接口。');
  for (const a of [{ what: '图', kind: 'image' }, { what: '代码', kind: 'code', url: 'https://example.com' }, { what: '没网址', kind: 'link' }, { what: '没内容', kind: 'table' }, { what: '旧数据' }]) assert.equal(attText(a), '');

  assert.equal(richHtml('第一段\n同一段的第二行\n\n第二段 <b>'), '<p>第一段<br>同一段的第二行</p><p>第二段 &lt;b&gt;</p>', '没有链接和表格时和原来一样');
  assert.equal(richHtml(`我们定了规矩，见 ${link}。\n\n${table}\n排队从两天降到半天。`),
    '<p>我们定了规矩，见 <a href="https://example.com/review?a=1&amp;b=2">团队的审查约定</a>。</p>'
    + '<table><thead><tr><th>改动</th><th>谁来审</th></tr></thead><tbody><tr><td>测试</td><td>人</td></tr><tr><td>接口</td><td>人／机器</td></tr></tbody></table>'
    + '<p>排队从两天降到半天。</p>');
  assert.equal(richHtml('| 只有一行不算表 |'), '<p>| 只有一行不算表 |</p>');
  // 网址里的括号换成 %28 %29，不然复制全文时链接会断在第一个右括号上
  const paren = attText({ what: '词条', kind: 'link', url: 'https://example.com/wiki/Foo_(bar)' });
  assert.equal(paren, '[词条](https://example.com/wiki/Foo_%28bar%29)');
  assert.equal(richHtml(paren), '<p><a href="https://example.com/wiki/Foo_%28bar%29">词条</a></p>');
  // 只有表头下面那一行是分隔行；格子里只写了“-”的一行是内容，留着
  assert.equal(richHtml(attText({ what: '对比', kind: 'table', rows: [['项', '改前', '改后'], ['加班', '-', '-'], ['时长', '60', '22']] })),
    '<table><thead><tr><th>项</th><th>改前</th><th>改后</th></tr></thead><tbody><tr><td>加班</td><td>-</td><td>-</td></tr><tr><td>时长</td><td>60</td><td>22</td></tr></tbody></table>');
  assert.equal(richHtml('[不是网址](javascript:alert(1))'), '<p>[不是网址](javascript:alert(1))</p>');
});

// 整页文档上的胶囊：带着内容的附件跟着它配的那条细节，放入以后原地成为正文
const pageDoc = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
const Doc = new Function(`${pageDoc.match(/\/\* DOC:START \*\/([\s\S]*?)\/\* DOC:END \*\//)[1]}; return Doc;`)();
const TABLE = { what: '三行周报模板', kind: 'table', at: 0, where: 'Notion：团队周报模板', rows: [['栏', '写什么'], ['这周的结果', '做完了什么']] };
const LINK = { what: '会议时长记录', kind: 'link', at: 1, where: '文件：周会记录.md', url: 'https://docs.example.com/weekly' };
const QUOTE = { what: '复盘里的原话', kind: 'quote', at: 1, where: '文件：周会记录.md', text: '改完第 6 周，平均 22 分钟。' };
const HINT = { what: '日历截图', kind: 'image', at: 1, where: '文件：日历截图.png', shows: '改版前后的日程' };
const CAP_PARTS = () => [{ key: 'q1-变化', name: '变化', facts: ['周日晚上写在共享文档里', '连续 6 周平均 22 分钟', '新人更容易跟上'], ask: '', via: '', exp: '', attach: [TABLE, LINK, QUOTE, HINT, { what: '没说配哪条', kind: 'link', url: 'https://example.com/a' }] }];
const K = 'q1-变化';
const look = secs => secs[0].items.map(i => `${i.t}:${i.x || ''}` + (i.caps && i.caps.length ? ` [${i.caps.map(a => a.what).join('、')}]` : '') + (i.t === 'a' ? ` (${i.list.map(a => a.what).join('、')})` : ''));
const step = (doc, fn) => { const secs = Doc.view(CAP_PARTS(), [], [], doc); return Doc.keep(fn(secs) || secs); };
const capOf = (secs, what) => { const it = secs[0].items.find(i => (i.caps || []).some(a => a.what === what)); return [Doc.ref(it), it.caps.find(a => a.what === what)]; };

test('整页文档：胶囊跟着配的那条灰字，没带内容的照旧是一行提示，说不出配哪条的留在附件的位置', () => {
  assert.deepEqual(look(Doc.view(CAP_PARTS(), [], [], null)), [
    'd:周日晚上写在共享文档里 [三行周报模板]', 'd:连续 6 周平均 22 分钟 [会议时长记录、复盘里的原话]', 'd:新人更容易跟上', 'a: [没说配哪条] (日历截图)']);
});

test('整页文档：细节转成正文，胶囊跟着那一段；细节不要了，它的胶囊一起收走', () => {
  const taken = step(null, secs => Doc.take(secs, K, '周日晚上写在共享文档里', 'p1'));
  assert.equal(look(Doc.view(CAP_PARTS(), [], [], taken))[0], 'p:周日晚上写在共享文档里。 [三行周报模板]');
  const dropped = step(null, secs => Doc.drop(secs, K, '连续 6 周平均 22 分钟'));
  assert.deepEqual(look(Doc.view(CAP_PARTS(), [], [], dropped)), ['d:周日晚上写在共享文档里 [三行周报模板]', 'd:新人更容易跟上', 'a: [没说配哪条] (日历截图)']);
});

test('整页文档：放入表格和链接，原地成为一块正文，胶囊收走；退回以后胶囊回来；复制全文里有它', () => {
  let doc = step(null, secs => { const [at, a] = capOf(secs, '三行周报模板'); return Doc.putCap(secs, K, at, a, 'm1'); });
  let secs = Doc.view(CAP_PARTS(), [], [], doc);
  assert.deepEqual(look(secs).slice(0, 3), ['d:周日晚上写在共享文档里', 'm:| 栏 | 写什么 |\n| --- | --- |\n| 这周的结果 | 做完了什么 |', 'd:连续 6 周平均 22 分钟 [会议时长记录、复盘里的原话]']);
  assert.deepEqual(secs[0].items[1].a, { what: '三行周报模板', kind: 'table', rows: TABLE.rows });
  assert.deepEqual(Doc.article(secs, s => s.name, () => false), [{ h: '变化', text: '| 栏 | 写什么 |\n| --- | --- |\n| 这周的结果 | 做完了什么 |' }]);
  doc = step(doc, secs => { const [at, a] = capOf(secs, '会议时长记录'); return Doc.putCap(secs, K, at, a, 'm2'); });
  secs = Doc.view(CAP_PARTS(), [], [], doc);
  assert.deepEqual(look(secs).slice(2, 4), ['d:连续 6 周平均 22 分钟', 'm:[会议时长记录](https://docs.example.com/weekly) [复盘里的原话]'], '剩下的胶囊排在放进去的块后面');
  doc = step(doc, secs => Doc.remove(secs, 'm1'));
  assert.equal(look(Doc.view(CAP_PARTS(), [], [], doc))[0], 'd:周日晚上写在共享文档里 [三行周报模板]');
  doc = step(doc, secs => { const [at, a] = capOf(secs, '没说配哪条'); return Doc.putCap(secs, K, at, a, 'm3'); });
  assert.deepEqual(look(Doc.view(CAP_PARTS(), [], [], doc)).slice(-2), ['m:[没说配哪条](https://example.com/a)', 'a: (日历截图)'], '附件位置上的胶囊放在那个位置前面');
});

test('整页文档：放入原文，取代它配的那条灰字，成为一段能改的正文；退回以后灰字和胶囊都回来', () => {
  let doc = step(null, secs => { const [at, a] = capOf(secs, '复盘里的原话'); return Doc.putCap(secs, K, at, a, 'p9'); });
  let secs = Doc.view(CAP_PARTS(), [], [], doc);
  assert.deepEqual(look(secs).slice(0, 3), ['d:周日晚上写在共享文档里 [三行周报模板]', 'p:改完第 6 周，平均 22 分钟。 [会议时长记录]', 'd:新人更容易跟上']);
  assert.deepEqual(doc.secs[0].items[1], { t: 'p', id: 'p9', x: '改完第 6 周，平均 22 分钟。', src: '连续 6 周平均 22 分钟', cap: 'quote:复盘里的原话' });
  doc = step(doc, secs => Doc.back(secs, 'p9'));
  assert.equal(look(Doc.view(CAP_PARTS(), [], [], doc))[1], 'd:连续 6 周平均 22 分钟 [会议时长记录、复盘里的原话]');
  // 那条细节已经转成了正文：原文另起一段，排在它后面
  doc = step(null, secs => Doc.take(secs, K, '连续 6 周平均 22 分钟', 'p1'));
  doc = step(doc, secs => { const [at, a] = capOf(secs, '复盘里的原话'); return Doc.putCap(secs, K, at, a, 'p2'); });
  assert.deepEqual(look(Doc.view(CAP_PARTS(), [], [], doc)).slice(1, 3), ['p:连续 6 周平均 22 分钟。 [会议时长记录]', 'p:改完第 6 周，平均 22 分钟。']);
});

// ---------- 留评论请 AI 补细节时，带上这一页已经写下的正文 ----------
test('补充带来的胶囊：补充并进上面那段正文以后还在；那段话删了才收走；隔着处理完的补充，行首删除键照样能并上去', () => {
  const adds = [{ id: 'c1', details: ['是我先提的'], by: '知新', attach: [{ what: '会后提问次数', kind: 'table', where: '文件：周会记录.md', rows: [['周', '次数'], ['第 1 周', '3']] }] }];
  const asks = [{ id: 'c1', status: 'done' }];
  const at = (doc, fn) => { const secs = Doc.view(CAP_PARTS(), adds, asks, doc); return Doc.keep(fn(secs) || secs); };
  const caps = doc => Doc.view(CAP_PARTS(), adds, asks, doc)[0].items.flatMap(i => i.of ? i.caps.map(a => a.what) : []);
  // 评论紧跟在一段正文下面：用它的补充，字并进那段话
  let doc = at(null, secs => { Doc.insert(secs, K, '', { t: 'p', id: 'p1', x: '我写的一段。' }); return Doc.insert(secs, K, '#p1', { t: 'c', id: 'c1', x: '是谁先提的', kind: 'detail' }); });
  assert.deepEqual(caps(doc), ['会后提问次数']);
  doc = at(doc, secs => Doc.takeAdd(secs, 'c1', '是我先提的', 'p2'));
  const merged = Doc.view(CAP_PARTS(), adds, asks, doc)[0].items;
  assert.deepEqual([merged[0].x, merged[0].got, merged[1].st], ['我写的一段。是我先提的。', ['c1'], 'used']);
  assert.deepEqual(caps(doc), ['会后提问次数'], '补充都用完了，胶囊还跟着并进去的那段话');
  // 那段话删了，胶囊一起收走
  assert.deepEqual(caps(at(doc, s => Doc.remove(s, 'p1'))), []);
  // 另一条补充没带胶囊、都处理完了（页面上不画）：它下面那一段行首按删除键，照样并到上面那段
  const adds2 = [{ id: 'c2', details: ['第二周就有人照做'], by: '知新', attach: [] }], asks2 = [{ id: 'c2', status: 'done' }];
  const at2 = (d, fn) => { const secs = Doc.view(CAP_PARTS(), adds2, asks2, d); return Doc.keep(fn(secs) || secs); };
  let d2 = at2(null, secs => { Doc.insert(secs, K, '', { t: 'p', id: 'p1', x: '我写的一段。' }); Doc.insert(secs, K, '#p1', { t: 'c', id: 'c2', x: '后来呢', kind: 'detail', used: ['第二周就有人照做'] }); return Doc.insert(secs, K, '#c2', { t: 'p', id: 'p3', x: '接着写。' }); });
  const secs = Doc.view(CAP_PARTS(), adds2, asks2, d2);
  assert.deepEqual(secs[0].items.slice(0, 3).map(i => i.t + (i.st ? ':' + i.st : '')), ['p', 'box:used', 'p']);
  assert.equal(Doc.prevP(secs, 'p3').id, 'p1');
  d2 = at2(d2, s => Doc.join(s, 'p3'));
  assert.equal(Doc.view(CAP_PARTS(), adds2, asks2, d2)[0].items[0].x, '我写的一段。接着写。');
});

test('Doc.written：照页面顺序一节一项，只算写下的正文；忽略的节不算，太长的截掉', () => {
  const secs = [
    { k: 'a', name: '为什么先停掉口头汇报', items: [{ t: 'd', x: '灰字不算' }, { t: 'p', id: 'p1', x: '改之前 12 个人轮流讲。' }, { t: 'c', id: 'c1', x: '评论不算', st: 'pending' }, { t: 'p', id: 'p2', x: '   ' }] },
    { k: 'b', name: '忽略的一节', items: [{ t: 'p', id: 'p3', x: '不带' }] },
    { k: 'c', name: '', own: 1, items: [{ t: 'p', id: 'p4', x: '字'.repeat(700) }] },
    { k: 'd', name: '只有小标题', items: [] },
  ];
  const w = Doc.written(secs, s => s.name, k => k === 'b');
  assert.deepEqual(w.map(b => b.heading), ['为什么先停掉口头汇报', '', '只有小标题']);
  assert.deepEqual(w[0].written, ['改之前 12 个人轮流讲。']);
  assert.equal(w[1].written[0].length, 600);
  assert.deepEqual(w[2].written, []);
});

test('Doc.addSec：两节之间新开的是独立的一节，不并进上一节', () => {
  const secs = [{ k: 'a', name: '一', items: [{ t: 'p', id: 'p1', x: '甲' }] }, { k: 'b', name: '二', items: [] }];
  Doc.addSec(secs, 'a', 'n1');
  assert.deepEqual(secs.map(s => s.k), ['a', 'n1', 'b']);
  assert.deepEqual(secs[1], { k: 'n1', own: 1, name: '', no: [], items: [] });
  assert.equal(secs[0].items.length, 1);
});

test('细节里写成“你”的，服务端换成“我”；引号里别人说的话不动，配它的胶囊位置照样对得上', () => {
  assert.equal(mine('当时净化器有读数，你再试空调，还是没反应。'), '当时净化器有读数，我再试空调，还是没反应。');
  assert.equal(mine('你们组六个人，同事问“你这周审了几个”，你答不上来。'), '我们组六个人，同事问“你这周审了几个”，我答不上来。');
  assert.equal(mine('他说「你先别动」，你就停了'), '他说「你先别动」，我就停了');
  assert.equal(mine('我对照网页，发现那一节放错了图'), '我对照网页，发现那一节放错了图');
  // 不是在称呼作者的“你”不动：“迷你”是一个词，“你追我赶”“你我”是你、我对着说的
  assert.equal(mine('你买了一台迷你主机，放在客厅'), '我买了一台迷你主机，放在客厅');
  assert.equal(mine('组里你追我赶，你我都清楚'), '组里你追我赶，你我都清楚');
  assert.equal(mine('你说“我来改”，然后你就改了'), '我说“我来改”，然后我就改了', '引号里的“我”不算');
  const rows = [['改动', '谁来审'], ['测试', '人'], ['接口', '人，要附一句为什么改']];
  const a = cleanDetails({ angles: [{ heading: '后来只审两样', details: ['你们六个人，提交量翻了一倍', '11 月你定了规矩：人只审测试和接口'], experience_id: 'x1',
    attachments: [{ what: '谁审什么', where: '文件：审查约定.md · 分工表', kind: 'table', rows, detail: 2 }] }] }, task)[0];
  assert.deepEqual(a.details, ['我们六个人，提交量翻了一倍', '11 月我定了规矩：人只审测试和接口']);
  assert.equal(a.attach[0].at, 1);
  assert.match(WRITE_RULES, /details：3 到 5 条用户自己的细节，用第一人称“我”写/);
  assert.match(WRITE_RULES, /不要照着那个人称抄/);
});
