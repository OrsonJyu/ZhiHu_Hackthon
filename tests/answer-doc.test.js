// 回答页的整页文档：服务端的方面、补充和评论，加上浏览器里存的文档，算出这一页有哪些块；以及作者的各种动作。
// 这段逻辑写在 prototype/index.html 里（DOC:START 到 DOC:END 之间，不碰页面），这里把它单独取出来测。数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
const Doc = new Function(`${page.match(/\/\* DOC:START \*\/([\s\S]*?)\/\* DOC:END \*\//)[1]}; return Doc;`)();

const Q = 'q1';
const part = (name, facts, more = {}) => ({ key: `${Q}-${name}`, name, facts, ask: '', via: '', exp: '', attach: [], ...more });
const PARTS = () => [
  part('为什么先停', ['改之前 12 个人轮流讲', '要讨论的事排到最后'], { ask: '是谁先提的？' }),
  part('周报怎么写', ['周日晚上写', '标了讨论的才上会'], { exp: 'x2', via: '三行周报模板', attach: [{ what: '周报模板', where: 'Notion', shows: '' }] }),
];
const K1 = `${Q}-为什么先停`, K2 = `${Q}-周报怎么写`;
let seq = 0;
const id = () => 'n' + ++seq;
const shape = secs => secs.map(s => [s.name, s.items.map(i => i.t + ':' + (i.x || '')).join(' | ')]);
const nameOf = s => s.name;
// 页面上每个动作都是：算出现在的块、改、存回去
const run = (doc, fn, parts = PARTS(), adds = [], asks = []) => { const secs = Doc.view(parts, adds, asks, doc); return Doc.keep(fn(secs) || secs); };

test('第一次打开：方面照 AI 给的顺序，细节都是灰字，可以附的东西排在灰字后面', () => {
  const secs = Doc.view(PARTS(), [], [], null);
  assert.deepEqual(shape(secs), [['为什么先停', 'd:改之前 12 个人轮流讲 | d:要讨论的事排到最后'], ['周报怎么写', 'd:周日晚上写 | d:标了讨论的才上会 | a:']]);
  assert.equal(secs[1].via, '三行周报模板');
  assert.equal(secs[1].items[2].list[0].what, '周报模板');
  assert.equal(secs[0].ask, '是谁先提的？');
});

test('旧草稿搬进来：写过的字一行不丢，顺序、自己加的段、开头那一格都还在；放进去过的细节不再是灰字', () => {
  const old = {
    free: '开头的一段\n第二行', freeKey: `${Q}-free`,
    drafts: { [K1]: '改之前 12 个人轮流讲\n我接着写的一句。\n\n另起一段', [K2]: '标了讨论的才上会，这句我改过', [`${Q}-xa`]: '自己加的段' },
    extra: [{ key: `${Q}-xa`, after: K1, name: '我加的小标题' }],
    order: [K2, K1, `${Q}-xa`],
  };
  const doc = Doc.migrate(PARTS(), old, id), secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(shape(secs), [
    ['', 'p:开头的一段\n第二行'],
    ['周报怎么写', 'd:周日晚上写 | a: | p:标了讨论的才上会，这句我改过'],
    ['为什么先停', 'd:要讨论的事排到最后 | p:改之前 12 个人轮流讲 | p:我接着写的一句。 | p:另起一段'],
    ['我加的小标题', 'p:自己加的段'],
  ]);
  assert.equal(secs[2].items[1].src, '改之前 12 个人轮流讲', '整行放进去的细节记着原话，可以退回');
  assert.deepEqual(doc.secs[1].no, ['标了讨论的才上会'], '放进去以后改过的那条不再摆成灰字');
  const text = Doc.article(secs, nameOf, () => false).map(b => (b.h ? b.h + '\n' : '') + b.text).join('\n');
  for (const piece of ['开头的一段\n第二行', '我接着写的一句。', '另起一段', '标了讨论的才上会，这句我改过', '自己加的段']) assert.ok(text.includes(piece), piece);
  // 没写过字的提问：搬过来就是全灰的一页
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], Doc.migrate(PARTS(), { drafts: {} }, id))), shape(Doc.view(PARTS(), [], [], null)));
});

test('点灰字原地转正，退回变回 AI 的原话；不要的灰字不再出现', () => {
  let doc = run(null, secs => Doc.take(secs, K1, '要讨论的事排到最后', 'p1'));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc))[0], ['为什么先停', 'd:改之前 12 个人轮流讲 | p:要讨论的事排到最后。']);
  doc.secs[0].items[1].x = '我改过的字';
  doc = run(doc, secs => Doc.back(secs, 'p1'));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc))[0], ['为什么先停', 'd:改之前 12 个人轮流讲 | d:要讨论的事排到最后']);
  doc = run(doc, secs => Doc.drop(secs, K1, '改之前 12 个人轮流讲'));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc))[0], ['为什么先停', 'd:要讨论的事排到最后']);
});

test('AI 后来多给的细节接在灰字后面；已经转正的、不要的不回来；方面没了，作者写的字留成自己的一节', () => {
  let doc = run(null, secs => Doc.take(secs, K1, '改之前 12 个人轮流讲', 'p1'));
  doc = run(doc, secs => Doc.drop(secs, K2, '周日晚上写'));
  const more = PARTS();
  more[0].facts.push('新给的一条');
  more.push(part('新的方面', ['新方面的细节']));
  assert.deepEqual(shape(Doc.view(more, [], [], doc)), [
    ['为什么先停', 'p:改之前 12 个人轮流讲。 | d:要讨论的事排到最后 | d:新给的一条'],
    ['周报怎么写', 'd:标了讨论的才上会 | a:'],
    ['新的方面', 'd:新方面的细节'],
  ]);
  const gone = Doc.view([more[1]], [], [], doc);
  assert.deepEqual(shape(gone), [['为什么先停', 'p:改之前 12 个人轮流讲。'], ['周报怎么写', 'd:标了讨论的才上会 | a:']]);
  assert.equal(gone[0].own, 1);
});

test('评论：存着是待处理，服务端取走是正在找，交回以后原位换成补充；逐条用、不用，处理完就收起', () => {
  let doc = run(null, secs => Doc.insert(secs, K1, 'd:改之前 12 个人轮流讲', { t: 'c', id: 'a1', x: '当时为什么想改', kind: 'detail', st: 'pending' }));
  doc = run(doc, secs => Doc.insert(secs, K2, '$end', { t: 'c', id: 'a2', x: '有人不写怎么办', kind: 'detail', st: 'pending' }));
  let secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(Doc.pending(secs, nameOf, 'x1'), [
    { id: 'a1', kind: 'detail', text: '当时为什么想改', section: '为什么先停', experience: 'x1', before: '改之前 12 个人轮流讲' },
    { id: 'a2', kind: 'detail', text: '有人不写怎么办', section: '周报怎么写', experience: 'x2', before: '标了讨论的才上会' },
  ]);
  secs = Doc.view(PARTS(), [], [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }], doc);
  assert.deepEqual(secs.flatMap(s => s.items).filter(i => i.t === 'c').map(i => i.st), ['running', 'running']);
  assert.deepEqual(Doc.pending(secs, nameOf, 'x1'), [], '取走的不再重交');

  const adds = [
    { id: 'a1', details: ['连着两周没讲完', '是我先提的'], attach: [{ what: '会议记录', where: '文件', shows: '' }], by: '知新' },
    { id: 'a2', details: [], ask: '资料里没记，你还记得吗？', by: '知新' },
  ];
  const asks = [{ id: 'a1', status: 'done' }, { id: 'a2', status: 'none' }];
  secs = Doc.view(PARTS(), adds, asks, doc);
  const box = secs[0].items[1];
  assert.deepEqual([box.t, box.st, box.by, box.res], ['box', 'done', '知新', ['连着两周没讲完', '是我先提的']]);
  assert.deepEqual([secs[0].items[2].t, secs[0].items[2].list.map(a => a.what)], ['a', ['会议记录']], '补充带来的可以附的东西跟在这条补充后面');
  assert.deepEqual(Doc.keep(secs).secs[0].items.map(i => i.t), ['d', 'c', 'd'], '它跟着补充走，不存进文档');
  assert.deepEqual([secs[1].items.at(-1).st, secs[1].items.at(-1).ask], ['none', '资料里没记，你还记得吗？']);

  doc = run(doc, s => Doc.takeAdd(s, 'a1', '是我先提的', 'p9'), PARTS(), adds, asks);
  secs = Doc.view(PARTS(), adds, asks, doc);
  assert.deepEqual(shape(secs)[0][1].split(' | ').slice(0, 3), ['d:改之前 12 个人轮流讲', 'p:是我先提的。', 'box:当时为什么想改'], '用上的排在「补充」上面');
  assert.deepEqual(secs[0].items[2].res, ['连着两周没讲完']);
  doc = run(doc, s => Doc.dropAdd(s, 'a1', '连着两周没讲完'), PARTS(), adds, asks);
  secs = Doc.view(PARTS(), adds, asks, doc);
  assert.equal(secs[0].items[2].st, 'used', '都处理完：不再摆出来');
  assert.equal(secs[0].items[3].of, 'a1', '用上了一条：它带来的可以附的东西留着');
  doc = run(doc, s => Doc.back(s, 'p9'), PARTS(), adds, asks);
  secs = Doc.view(PARTS(), adds, asks, doc);
  assert.deepEqual([secs[0].items[1].st, secs[0].items[1].res], ['done', ['是我先提的']], '退回成细节：回到那组补充里');
});

test('在小标题上留评论：AI 交回一整节，用了一条小标题一起认下来', () => {
  let doc = run(null, secs => Doc.toHead(secs, K2, '', 'new'));
  doc = run(doc, secs => Doc.insert(secs, 'new', '', { t: 'c', id: 's1', x: '写一节：遇到的阻力', kind: 'section', st: 'pending' }));
  assert.deepEqual(Doc.pending(Doc.view(PARTS(), [], [], doc), nameOf, 'x1'), [{ id: 's1', kind: 'section', text: '写一节：遇到的阻力', section: '', experience: 'x1', before: '' }]);
  const adds = [{ id: 's1', heading: '推行时的阻力', details: ['头两周有人不习惯', '后来减了两栏'], attach: [], by: 'ChatGPT' }];
  let secs = Doc.view(PARTS(), adds, [], doc);
  assert.deepEqual([secs[2].name, secs[2].items[0].h, secs[2].items[0].kind], ['', '推行时的阻力', 'section']);
  doc = Doc.keep(Doc.takeAdd(secs, 's1', '头两周有人不习惯', 'p5'));
  secs = Doc.view(PARTS(), adds, [], doc);
  assert.deepEqual(shape(secs)[2], ['推行时的阻力', 'p:头两周有人不习惯。 | box:写一节：遇到的阻力']);
});

test('拖动、插入、转为小标题、删掉；写好的文章只算正文，忽略的节不算', () => {
  let doc = run(null, secs => Doc.take(secs, K1, '改之前 12 个人轮流讲', 'p1'));
  doc = run(doc, secs => Doc.take(secs, K2, '周日晚上写', 'p2'));
  doc = run(doc, secs => Doc.insert(secs, K2, '#p2', { t: 'p', id: 'p3', x: '我自己写的一段' }));
  // 一段正文拖到另一节的灰字前面；拖到最后的空行上是放到最后；拖到小标题上是放到最前
  doc = run(doc, secs => Doc.move(secs, 'p3', K1, 'd:要讨论的事排到最后', true));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc))[0], ['为什么先停', 'p:改之前 12 个人轮流讲。 | p:我自己写的一段 | d:要讨论的事排到最后']);
  doc = run(doc, secs => Doc.move(secs, 'p1', K2, '$end', true));
  doc = run(doc, secs => Doc.move(secs, 'p3', K2, '', false));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc)), [['为什么先停', 'd:要讨论的事排到最后'], ['周报怎么写', 'p:我自己写的一段 | p:周日晚上写。 | d:标了讨论的才上会 | a: | p:改之前 12 个人轮流讲。']]);
  // 拖小标题：整节一起走
  doc = run(doc, secs => Doc.moveSec(secs, K2, K1, true));
  assert.deepEqual(Doc.view(PARTS(), [], [], doc).map(s => s.name), ['周报怎么写', '为什么先停']);
  // 转为小标题：这一段成了新一节的小标题，它后面作者写的跟着走，灰字留在原来那一节
  doc = run(doc, secs => Doc.toHead(secs, K2, 'p2', 'own1'));
  let secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(shape(secs), [['周报怎么写', 'p:我自己写的一段 | d:标了讨论的才上会 | a:'], ['周日晚上写。', 'p:改之前 12 个人轮流讲。'], ['为什么先停', 'd:要讨论的事排到最后']]);
  assert.deepEqual(Doc.article(secs, nameOf, () => false), [{ h: '周报怎么写', text: '我自己写的一段' }, { h: '周日晚上写。', text: '改之前 12 个人轮流讲。' }]);
  assert.deepEqual(Doc.article(secs, nameOf, k => k === K2), [{ h: '周日晚上写。', text: '改之前 12 个人轮流讲。' }]);
  doc = Doc.keep(Doc.removeSec(Doc.remove(secs, 'p3'), 'own1'));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc)), [['周报怎么写', 'd:标了讨论的才上会 | a:'], ['为什么先停', 'd:要讨论的事排到最后 | d:改之前 12 个人轮流讲']],
    '删掉的那一节里有一段是采纳来的：那条细节变回灰字；转成小标题的那条算用掉了，不回来');
});

test('评论的前一块只带开头 120 字', () => {
  const long = '很长的一段。'.repeat(40);
  let doc = run(null, secs => Doc.insert(secs, K1, '', { t: 'p', id: 'p1', x: long }));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p1', { t: 'c', id: 'a1', x: '补一下', kind: 'detail', st: 'pending' }));
  const [ask] = Doc.pending(Doc.view(PARTS(), [], [], doc), nameOf, 'x1');
  assert.equal(ask.before, long.slice(0, 120));
});

test('正文里的 @：段尾、段中、行首、标点和空格后面都叫得出菜单；紧挨着字母数字的（邮箱）不算；输入法拼字时不算', () => {
  const at = text => Doc.atAt(text, text.length);
  const walk = '我们找了 5 位刚到这座城市的人，请他们用自己手机走同一条路线，我们步行暗中跟随。';
  assert.equal(at(walk + '@'), walk.length, '段尾，紧跟在中文句号后面');
  assert.equal(at(walk + '＠'), walk.length, '全角的 @');
  for (const lead of ['', '第一行\n', '写到这里 ', '写到这里，', '写到这里.', '(', '写到这里！', '“引号”', '跟随']) assert.equal(at(lead + '@'), lead.length, JSON.stringify(lead));
  // 段中：光标在 @ 后面，后面还有字
  const mid = '先停掉口头汇报。@后面还有一句。';
  assert.equal(Doc.atAt(mid, 9), 8);
  assert.equal(Doc.atAt(mid, 12), -1, '光标不在 @ 后面');
  for (const mail of ['发到 lin@', '编号 42@', 'a.b_c9@']) assert.equal(at(mail), -1, mail);
  assert.equal(at('没有'), -1);
  assert.equal(Doc.atAt('@', 0), -1);
  // 刚打出来的才算；拼字中的不算，拼完上屏的那一下才算
  assert.equal(Doc.typedAt('@', false), true);
  assert.equal(Doc.typedAt('＠', false), true);
  assert.equal(Doc.typedAt('@', true), false, '输入法还在拼字');
  assert.equal(Doc.typedAt('你好', false), false);
  assert.equal(Doc.typedAt(null, false), false, '删字、粘贴不算');
});

test('正文里的 @ 选了 AI：@ 从正文里去掉，评论排在这一段正下方、带着这一段的开头；AI 补回来的接在这一段后面', () => {
  const text = '我们步行暗中跟随。@后面还有一句。';
  assert.equal(Doc.cutAt(text, 9), '我们步行暗中跟随。后面还有一句。');
  assert.equal(Doc.cutAt('我们步行暗中跟随。', 9), '我们步行暗中跟随。', '那个位置上已经不是 @：不动');
  let doc = run(null, secs => Doc.insert(secs, K1, '', { t: 'p', id: 'p1', x: Doc.cutAt(text, 9) }));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p1', { t: 'p', id: 'p2', x: '下一段' }));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p1', { t: 'c', id: 'a1', x: '他们走错过吗', kind: 'detail', st: 'pending' }));
  let secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(shape(secs)[0][1].split(' | ').slice(0, 3), ['p:我们步行暗中跟随。后面还有一句。', 'c:他们走错过吗', 'p:下一段']);
  assert.deepEqual(Doc.pending(secs, nameOf, 'x1'), [{ id: 'a1', kind: 'detail', text: '他们走错过吗', section: '为什么先停', experience: 'x1', before: '我们步行暗中跟随。后面还有一句。' }]);
  secs = Doc.view(PARTS(), [{ id: 'a1', details: ['有两个人在出站口走反了'], attach: [], by: '知新' }], [{ id: 'a1', status: 'done' }], doc);
  assert.deepEqual(secs[0].items.slice(0, 3).map(i => i.t), ['p', 'box', 'p'], '补充原位换掉评论，就在这一段后面');
  assert.deepEqual(secs[0].items[1].res, ['有两个人在出站口走反了']);
});

test('评论紧跟在一段正文下面：用它的补充，字接在那段话的末尾，是同一块；整节的补充照旧一条一段', () => {
  let doc = run(null, secs => Doc.take(secs, K1, '改之前 12 个人轮流讲', 'p1'));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p1', { t: 'c', id: 'a1', x: '当时为什么想改', kind: 'detail', st: 'pending' }));
  const adds = [{ id: 'a1', details: ['连着两周没讲完', '是我先提的'], attach: [], by: 'ChatGPT' }], asks = [{ id: 'a1', status: 'done' }];
  let secs = Doc.view(PARTS(), adds, asks, doc);
  assert.equal(Doc.addInto(secs, 'a1').id, 'p1');
  doc = run(doc, s => Doc.takeAdd(s, 'a1', '是我先提的', 'p9'), PARTS(), adds, asks);
  secs = Doc.view(PARTS(), adds, asks, doc);
  assert.deepEqual(shape(secs)[0][1].split(' | ').slice(0, 2), ['p:改之前 12 个人轮流讲。是我先提的。', 'box:当时为什么想改'], '没有另起一行');
  assert.deepEqual(secs[0].items[1].res, ['连着两周没讲完'], '用过的那条不再摆在补充里');
  assert.equal(secs[0].items[0].mix, 1);
  assert.equal(shape(Doc.back(Doc.view(PARTS(), adds, asks, doc), 'p1'))[0][1].split(' | ')[0], 'p:改之前 12 个人轮流讲。是我先提的。', '并进了别的字：不能再退回成细节');
  assert.ok(!secs[0].items.some(i => i.t === 'd' && i.x === '改之前 12 个人轮流讲'), '原来那条细节也不摆回灰字');
  doc = run(doc, s => Doc.takeAdd(s, 'a1', '连着两周没讲完', 'p10'), PARTS(), adds, asks);
  secs = Doc.view(PARTS(), adds, asks, doc);
  assert.equal(secs[0].items[0].x, '改之前 12 个人轮流讲。是我先提的。连着两周没讲完。', '再用一条，还是接在同一块后面');
  assert.equal(secs[0].items[1].st, 'used');
});

test('行首按删除键：有字的并到上面那段正文的末尾，空行收掉；上面不是正文的不动', () => {
  let doc = run(null, secs => Doc.take(secs, K1, '改之前 12 个人轮流讲', 'p1'));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p1', { t: 'p', id: 'p2', x: '我接着写的一句' }));
  doc = run(doc, secs => Doc.insert(secs, K1, '#p2', { t: 'p', id: 'p3', x: '' }));
  let secs = Doc.view(PARTS(), [], [], doc);
  assert.equal(Doc.prevP(secs, 'p2').id, 'p1');
  doc = run(doc, s => Doc.join(s, 'p3'));
  assert.deepEqual(shape(Doc.view(PARTS(), [], [], doc))[0][1], 'p:改之前 12 个人轮流讲。 | p:我接着写的一句 | d:要讨论的事排到最后', '空行收掉，上面那段不动');
  doc = run(doc, s => Doc.join(s, 'p2'));
  secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(shape(secs)[0][1], 'p:改之前 12 个人轮流讲。我接着写的一句 | d:要讨论的事排到最后');
  assert.deepEqual([secs[0].items[0].src, secs[0].items[0].mix], ['改之前 12 个人轮流讲', 1], '原来是哪条细节还记着，只是不能再退回');
  // 上面是灰字：有字的这一段不动
  doc = run(null, secs => Doc.take(secs, K1, '要讨论的事排到最后', 'p5'));
  secs = Doc.view(PARTS(), [], [], doc);
  assert.equal(Doc.prevP(secs, 'p5'), null);
  assert.deepEqual(shape(Doc.join(secs, 'p5'))[0][1], 'd:改之前 12 个人轮流讲 | p:要讨论的事排到最后。');
  // 点灰字转来的那一段并上去以后，那条细节不再摆回灰字，配它的胶囊跟着上面那段走
  doc = run(null, secs => Doc.insert(secs, K2, '', { t: 'p', id: 'p6', x: '先说结论。' }));
  doc = run(doc, secs => { Doc.take(secs, K2, '周日晚上写', 'p7'); return Doc.move(secs, 'p7', K2, '#p6', false); });
  doc = run(doc, s => Doc.join(s, 'p7'));
  secs = Doc.view(PARTS(), [], [], doc);
  assert.deepEqual(shape(secs)[1][1], 'p:先说结论。周日晚上写。 | d:标了讨论的才上会 | a:');
  assert.deepEqual([secs[1].items[0].src, secs[1].items[0].mix], ['周日晚上写', 1]);
});
