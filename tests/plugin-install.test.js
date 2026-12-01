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
  const server = json(mcp).mcpServers['zhihu-topics'];
  const url = server.args[1];
  assert.match(url, /^https:\/\/zhihu\.tanghao\.space\/mcp\/[a-z0-9]{20}\/panel$/);
  // 连接器是本机启动的转发脚本，跟着插件一起复制过去
  assert.deepEqual({ type: server.type, command: server.command, cwd: server.cwd }, { type: 'stdio', command: 'sh', cwd: '${PLUGIN_ROOT}' });
  assert.equal(server.args[0], '${PLUGIN_ROOT}/mcp/bridge.sh');
  assert.equal(existsSync(join(home, '.codex', 'plugins', 'zhihu-topics', 'mcp', 'bridge.sh')), true);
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
  assert.equal(json(mcp).mcpServers['zhihu-topics'].args[1], url, '重装不换令牌');
  assert.equal(json(market).plugins.length, 2);
  assert.deepEqual(json(join(cached, 'mcp.json')), json(mcp));
  assert.equal(existsSync(join(cached, 'mcp', 'bridge.sh')), true);
  assert.equal(existsSync(join(home, '.codex', 'plugins', 'cache', 'openai', 'zhihu-topics')), false, '不在别的来源下凭空造一份');

  // 上一版把地址直接写在 url 里：升级时令牌照样沿用
  writeFileSync(mcp, JSON.stringify({ mcpServers: { 'zhihu-topics': { type: 'streamable-http', url } } }));
  run(home);
  assert.equal(json(mcp).mcpServers['zhihu-topics'].args[1], url);

  run(home, '--remove');
  assert.equal(existsSync(mcp), false);
  assert.deepEqual(json(market).plugins, [other]);
});

test('仓库里的插件文件不带真实令牌；服务器条目只有应用认的字段', () => {
  const repo = json(new URL('../plugin/zhihu-topics/mcp.json', import.meta.url).pathname);
  const entry = repo.mcpServers['zhihu-topics'];
  assert.deepEqual(entry.args, ['${PLUGIN_ROOT}/mcp/bridge.sh', 'https://zhihu.tanghao.space/mcp/TOKEN/panel']);
  // 应用里的规则：命令只能是裸命令名或 ./ 开头的插件内路径；不认的字段会让整个连接器被丢掉
  assert.match(entry.command, /^(\.\/|[a-z0-9_-]+$)/);
  assert.deepEqual(Object.keys(entry).sort(), ['args', 'command', 'cwd', 'type']);
});

test('转发脚本：一行请求换一行回应，通知不回，连不上时给带编号的错误', async () => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const seen = [];
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    seen.push({ path: req.url, type: req.headers['content-type'], msg });
    if (req.url === '/refuse') { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"bad token"}'); return; }
    if (msg.params && msg.params.wait) await new Promise(r => setTimeout(r, msg.params.wait));
    if (msg.id === undefined) { res.writeHead(202); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { echo: msg.params, text: '第一行\n第二行 “引号” $HOME `x`' } }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const bridge = new URL('../plugin/zhihu-topics/mcp/bridge.sh', import.meta.url).pathname;
  const talk = (url, lines) => new Promise((resolve, reject) => {
    const child = spawn('/bin/sh', [bridge, url], { env: { PATH: process.env.PATH, NO_PROXY: '*', no_proxy: '*' } });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('error', reject);
    child.on('close', () => resolve(out.split('\n').filter(Boolean).map(l => JSON.parse(l))));
    child.stdin.end(lines.map(l => JSON.stringify(l)).join('\n') + '\n');
  });
  const tricky = { name: 'x', arguments: { text: '带 "引号"、\\反斜杠、$(echo no)、单引号 \' 和换行\n的内容', id: 999 } };
  const replies = await talk(`http://127.0.0.1:${server.address().port}/mcp/abc/panel`, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 'two', method: 'tools/call', params: tricky },
  ]);
  // 慢的请求不挡住后面的：第一条要等 600 毫秒，第二条先回来；大回应不会和别的搅在一起
  const order = await talk(`http://127.0.0.1:${server.address().port}/slow`, [
    { jsonrpc: '2.0', id: 'slow', method: 'tools/call', params: { wait: 600, pad: 'x'.repeat(200000) } },
    { jsonrpc: '2.0', id: 'fast', method: 'tools/call', params: { pad: 'y'.repeat(200000) } },
  ]);
  assert.deepEqual(order.map(r => r.id), ['fast', 'slow']);
  assert.equal(order[1].result.echo.pad.length, 200000);
  // 服务器回了错误页（比如令牌不对）：也给带编号的错误
  const refused = await talk(`http://127.0.0.1:${server.address().port}/refuse`, [{ jsonrpc: '2.0', id: 5, method: 'tools/list' }]);
  assert.deepEqual(refused.map(r => [r.id, r.error.code]), [[5, -32000]]);
  server.close();
  // 请求各跑各的，回应的先后不保证，按编号对
  const by = Object.fromEntries(replies.map(r => [r.id, r]));
  assert.deepEqual(Object.keys(by).sort(), ['1', 'two']);
  assert.deepEqual(by.two.result.echo, tricky, '内容原样送到，原样回来');
  assert.equal(by.two.result.text, '第一行\n第二行 “引号” $HOME `x`');
  const mine = seen.filter(x => x.path === '/mcp/abc/panel');
  assert.equal(mine.length, 3);
  assert.equal(mine[0].type, 'application/json');

  const down = await talk('http://127.0.0.1:9/mcp/abc/panel', [
    { jsonrpc: '2.0', id: 7, method: 'tools/list', params: { id: 'inner' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', method: 'tools/call', params: { arguments: { id: 1 } }, id: 'last' },
  ]);
  assert.deepEqual(down.map(r => [r.id, r.error.code]).sort(), [['last', -32000], [7, -32000]].sort());
});
