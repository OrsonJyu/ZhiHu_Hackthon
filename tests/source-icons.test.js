// 经历卡上的来源图标：只有“出处写的是这个应用、而且这个应用现在接在网页上”才标应用的图标；
// 标题里提到应用名的对话、作者的 AI 自己读到的文档，都算对话。数据全是虚构的。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
const pick = re => { const m = html.match(re); assert.ok(m, '网页里找不到 ' + re); return m[0]; };
const code = [pick(/^const APPS = .*$/m), pick(/^const CONN = .*$/m), pick(/^function srcFrom[\s\S]*?^}$/m)].join('\n');
const srcFrom = new Function('R', code + '\nreturn srcFrom;')(() => ({}));

test('没接飞书：出处写着飞书文档，也算和自己的 AI 的对话', () => {
  assert.equal(srcFrom({ ref: '飞书文档：旅行账单', kind: '飞书文档' }, {}), '');
  assert.equal(srcFrom({ ref: '帮我核对飞书文档里的旅行垫付款', kind: 'Codex 会话' }, {}), '');
});

test('接了飞书：出处的类型或开头是飞书文档才算；只是标题里提到的不算', () => {
  const r = { feishu_connected: true };
  assert.equal(srcFrom({ ref: '飞书文档：旅行账单' }, r), 'feishu');
  assert.equal(srcFrom({ ref: '旅行账单', kind: '飞书文档' }, r), 'feishu');
  assert.equal(srcFrom({ ref: '帮我核对飞书文档里的旅行垫付款', kind: 'Codex 会话' }, r), '');
});

test('别的应用、上传的文件、知乎回答', () => {
  const r = { notion_connected: true, google_connected: true, files: [{ id: 'f1' }] };
  assert.equal(srcFrom({ ref: 'Notion：组会记录' }, r), 'notion');
  assert.equal(srcFrom({ ref: 'Google Drive: 周报.docx' }, r), 'gdrive');
  assert.equal(srcFrom({ ref: 'GitHub：demo/repo' }, r), '', 'GitHub 没接');
  assert.equal(srcFrom({ ref: '文件：复盘.md' }, r), 'file');
  assert.equal(srcFrom({ ref: '文件：复盘.md' }, {}), '', '文件已经删了');
  assert.equal(srcFrom({ ref: '知乎回答：怎么开周会' }, {}), 'zhihu');
  assert.equal(srcFrom({ ref: '周会改版的那次对话', date: '2026-11-12' }, r), '');
});
