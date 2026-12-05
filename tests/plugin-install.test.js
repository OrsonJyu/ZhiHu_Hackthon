// 插件安装脚本：装到一个临时的"家目录"里，看它只动该动的文件。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = new URL('../plugin/install.mjs', import.meta.url).pathname;
const run = (home, ...args) => execFileSync(process.execPath, [script, ...args], { env: { ...process.env, JXT_HOME: home }, encoding: 'utf8' });
const json = file => JSON.parse(readFileSync(file, 'utf8'));

test('安装：生成本机令牌，登记到个人插件源；重装沿用令牌；卸载只去掉自己', () => {
  const home = mkdtempSync(join(tmpdir(), 'jxt-'));
  const market = join(home, '.agents', 'plugins', 'marketplace.json');
  const mcp = join(home, '.codex', 'plugins', 'zhihu-topics', 'mcp.json');
  // 作者原来就有别的本机插件
  mkdirSync(join(home, '.agents', 'plugins'), { recursive: true });
  const other = { name: 'other', source: './.codex/plugins/other', policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity' };
  writeFileSync(market, JSON.stringify({ name: 'mine', interface: { displayName: '我的插件' }, plugins: [other] }));

  assert.match(run(home), /我的插件/);
  const url = json(mcp).mcpServers['zhihu-topics'].url;
  assert.match(url, /^https:\/\/zhihu\.tanghao\.space\/mcp\/[a-z0-9]{20}\/panel$/);
  assert.equal(json(mcp).mcpServers['zhihu-topics'].type, 'streamable-http');
  assert.equal(json(join(home, '.codex', 'plugins', 'zhihu-topics', 'plugin.json')).name, 'zhihu-topics');
  let m = json(market);
  assert.equal(m.name, 'mine');
  assert.deepEqual(m.plugins.map(p => p.name), ['other', 'zhihu-topics']);
  assert.deepEqual(m.plugins[0], other);
  assert.deepEqual(m.plugins[1].source, { source: 'local', path: './.codex/plugins/zhihu-topics' });

  // 应用里已经装过：它读的是缓存里的拷贝，重装时一起换掉
  const cached = join(home, '.codex', 'plugins', 'cache', 'local', 'zhihu-topics', '0.1.0');
  mkdirSync(cached, { recursive: true });
  writeFileSync(join(cached, 'mcp.json'), JSON.stringify({ mcpServers: { 'zhihu-topics': { url: 'https://old.example/mcp', extensions: {} } } }));
  mkdirSync(join(home, '.codex', 'plugins', 'cache', 'openai', 'figma', '1.0.0'), { recursive: true });

  assert.match(run(home), /已更新应用里装好的那一份：1 处/);
  assert.equal(json(mcp).mcpServers['zhihu-topics'].url, url, '重装不换令牌');
  assert.equal(json(market).plugins.length, 2);
  assert.deepEqual(json(join(cached, 'mcp.json')), json(mcp));
  assert.equal(existsSync(join(home, '.codex', 'plugins', 'cache', 'openai', 'zhihu-topics')), false, '不在别的来源下凭空造一份');

  // 试验期间装过"本机转发"那一版（地址写在 args 里）：换回来时令牌也要留住
  writeFileSync(mcp, JSON.stringify({ mcpServers: { 'zhihu-topics': { type: 'stdio', command: 'sh', args: ['${PLUGIN_ROOT}/mcp/bridge.sh', url], cwd: '${PLUGIN_ROOT}' } } }));
  mkdirSync(join(home, '.codex', 'plugins', 'zhihu-topics', 'mcp'), { recursive: true });
  writeFileSync(join(home, '.codex', 'plugins', 'zhihu-topics', 'mcp', 'bridge.sh'), '#!/bin/sh\n');
  run(home);
  assert.deepEqual(json(mcp).mcpServers['zhihu-topics'], { type: 'streamable-http', url });
  assert.deepEqual(json(join(cached, 'mcp.json')), json(mcp));
  assert.equal(existsSync(join(home, '.codex', 'plugins', 'zhihu-topics', 'mcp')), false, '旧的转发脚本不留');

  run(home, '--remove');
  assert.equal(existsSync(mcp), false);
  assert.deepEqual(json(market).plugins, [other]);
});

test('仓库里的插件文件不带真实令牌；服务器条目只有应用认的字段', () => {
  const repo = json(new URL('../plugin/zhihu-topics/mcp.json', import.meta.url).pathname);
  assert.equal(repo.mcpServers['zhihu-topics'].url, 'https://zhihu.tanghao.space/mcp/TOKEN/panel');
  // 桌面应用的加载器遇到 url、headers、type 之外的字段会丢掉整个连接器
  assert.deepEqual(Object.keys(repo.mcpServers['zhihu-topics']).sort(), ['type', 'url']);
});
