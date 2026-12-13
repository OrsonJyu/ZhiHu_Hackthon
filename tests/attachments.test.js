// 可以附上的东西加了四样：是哪一类（kind）、配的是第几条细节（detail）、网页的网址（url）、表格的一张小表（rows）。
// 只有网址和小表把内容带过来，作者点一下能放进回答；图、代码、文档照旧只是提示。数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

import { cleanDetails } from '../prototype/worker/store.js';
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

test('只有网页带网址、表格带小表；别的类别带了也不收，图、代码、文档的内容不进来', () => {
  const rows = [['改动', '谁来审'], ['测试', '人'], ['接口', '人，要附一句为什么改']];
  const a = clean([
    { what: '团队的审查约定', kind: 'link', url: 'https://example.com/review?a=1&b=2', detail: 3 },
    { what: '谁审什么', kind: 'table', rows, detail: 3 },
    { what: '一段脚本', kind: 'code', url: 'https://example.com/x', rows, content: 'rm -rf' },
  ]);
  assert.deepEqual(a.attach[0], { what: '团队的审查约定', where: '', shows: '', kind: 'link', at: 1, url: 'https://example.com/review?a=1&b=2' });
  assert.deepEqual(a.attach[1], { what: '谁审什么', where: '', shows: '', kind: 'table', at: 1, rows });
  assert.deepEqual(a.attach[2], { what: '一段脚本', where: '', shows: '', kind: 'code' });
});

test('网址只收公开的 http(s) 地址；小表最多 6 行 4 列，按表头的列数补齐，不到两行两列的不算表', () => {
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'http://localhost/x', 'https://a.example.com/has space', 'notion://page', '', null, 42]) {
    assert.equal('url' in clean([{ what: '网页', kind: 'link', url }]).attach[0], false, String(url));
  }
  const big = Array.from({ length: 9 }, (_, r) => Array.from({ length: 6 }, (_, c) => `第 ${r} 行第 ${c} 格`));
  const t = clean([{ what: '大表', kind: 'table', rows: big }]).attach[0].rows;
  assert.deepEqual([t.length, t[0].length], [6, 4]);
  assert.deepEqual(clean([{ what: '缺格的', kind: 'table', rows: [['月份', '排队天数', '人数'], ['9 月'], ['11 月', 0.5, 6, '多出来的']] }]).attach[0].rows, [['月份', '排队天数', '人数'], ['9 月', '', ''], ['11 月', '0.5', '6']]);
  for (const rows of [[['只有表头', '没有内容']], [['只有一列'], ['a'], ['b']], '不是表', [['a', 'b'], '不是行']]) {
    assert.equal('rows' in clean([{ what: '不算表', kind: 'table', rows }]).attach[0], false, JSON.stringify(rows));
  }
});

test('规则和工具说明里写了这四样，也写了图、代码、文档的内容不发', () => {
  const item = TOOLS.find(t => t.name === 'submit_writing_details').inputSchema.properties.angles.items.properties.attachments.items;
  assert.deepEqual(Object.keys(item.properties), ['what', 'where', 'shows', 'kind', 'detail', 'url', 'rows']);
  assert.deepEqual(item.properties.kind.enum, ['image', 'table', 'code', 'link', 'doc']);
  assert.deepEqual(item.required, ['what']);
  for (const word of ['kind 是哪一类', 'detail 是它配的是 details 里的第几条', 'link 带 url', 'table 带 rows', '图、代码、文档的内容不要发过来']) assert.ok(WRITE_RULES.includes(word), word);
  assert.ok(WRITE_RULES.includes('代码一律不发'), '脱敏那条规则没动');
});

test('网页上：带内容的附件点了放进草稿的字，复制全文时变成真的链接和表格', async () => {
  const page = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
  const esc = new Function(`${page.match(/^const esc = .*$/m)[0]}; return esc;`)();
  const attText = new Function(`${page.match(/^const attText = [\s\S]*?: "";$/m)[0]}; return attText;`)();
  const richHtml = new Function('esc', `${page.slice(page.indexOf('const mdLink = '), page.indexOf('const fullHtml = '))}; return richHtml;`)(esc);

  const link = attText({ what: '团队的[审查]约定', kind: 'link', url: 'https://example.com/review?a=1&b=2' });
  assert.equal(link, '[团队的审查约定](https://example.com/review?a=1&b=2)');
  const table = attText({ what: '谁审什么', kind: 'table', rows: [['改动', '谁来审'], ['测试', '人'], ['接口', '人|机器']] });
  assert.equal(table, '| 改动 | 谁来审 |\n| --- | --- |\n| 测试 | 人 |\n| 接口 | 人／机器 |');
  for (const a of [{ what: '图', kind: 'image' }, { what: '代码', kind: 'code', url: 'https://example.com' }, { what: '没网址', kind: 'link' }, { what: '没内容', kind: 'table' }, { what: '旧数据' }]) assert.equal(attText(a), '');

  assert.equal(richHtml('第一段\n同一段的第二行\n\n第二段 <b>'), '<p>第一段<br>同一段的第二行</p><p>第二段 &lt;b&gt;</p>', '没有链接和表格时和原来一样');
  assert.equal(richHtml(`我们定了规矩，见 ${link}。\n\n${table}\n排队从两天降到半天。`),
    '<p>我们定了规矩，见 <a href="https://example.com/review?a=1&amp;b=2">团队的审查约定</a>。</p>'
    + '<table><thead><tr><th>改动</th><th>谁来审</th></tr></thead><tbody><tr><td>测试</td><td>人</td></tr><tr><td>接口</td><td>人／机器</td></tr></tbody></table>'
    + '<p>排队从两天降到半天。</p>');
  assert.equal(richHtml('| 只有一行不算表 |'), '<p>| 只有一行不算表 |</p>');
  assert.equal(richHtml('[不是网址](javascript:alert(1))'), '<p>[不是网址](javascript:alert(1))</p>');

  assert.ok(page.includes('<li class="atts">${att.filter(a => a.at === n).map(a => attItem(a, k, d)).join("")}</li>'), '配着细节的附件跟在那一条下面');
  assert.ok(page.includes('attachList(b.attach.filter(a => !(a.at >= 0 && a.at < b.facts.length)), k, d)'), '说不出配哪条的照旧排在细节后面');
});
