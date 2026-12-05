// 测试站借正式站的回调登录（D022，prototype/worker/zhihu-login.js 开头的“测试站登录”）。
// 两个站各有自己的存储（线上是两个 Worker 的 Durable Object），浏览器按 Domain 规则带 Cookie。

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handleZhihuLogin, loginConfig, RELAY_COOKIE, PENDING_COOKIE, SESSION_COOKIE } from '../prototype/worker/zhihu-login.js';

const PROD = 'https://zhihu.tanghao.space';
const TEST = 'https://test.zhihu.tanghao.space';
const CALLBACK = `${PROD}/auth/zhihu/callback`;
const BASE = { ZHIHU_OAUTH_APP_ID: 'app-123', ZHIHU_OAUTH_APP_KEY: 'key-secret-456', ZHIHU_OAUTH_REDIRECT_URI: CALLBACK };
const PROD_ENV = { ...BASE, ZHIHU_OAUTH_RELAY_TO: TEST };
const TEST_ENV = { ...BASE, ZHIHU_OAUTH_RELAY_TO: '' };

function memoryLogins(clock) {
  const map = new Map();
  return (name) => ({
    async get() { const v = map.get(name); return v && v.expiresAt > clock.now ? v : null; },
    async put(value, expiresAt) { map.set(name, { ...value, expiresAt }); },
    async take() { const v = map.get(name); map.delete(name); return v && v.expiresAt > clock.now ? v : null; },
    async drop() { map.delete(name); },
  });
}

function fakeZhihu() {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, body: String(init.body || '') });
    const reply = (body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    if (u.pathname === '/access_token') return reply({ access_token: 'oauth-token-789', expires_in: 3600 });
    if (u.pathname === '/user') return reply('{"uid":1,"hash_id":"0e4f7a","fullname":"测试答主","headline":"","avatar_path":""}');
    return new Response('{}', { status: 404 });
  };
  return { fetch, calls };
}

// 一个浏览器、两个站：Cookie 带 Domain 的两个站都带，不带的只回本站
function setup({ prodEnv = PROD_ENV, testEnv = TEST_ENV } = {}) {
  const clock = { now: 1_800_000_000_000 };
  const zhihu = fakeZhihu();
  const sites = {
    [PROD]: { env: prodEnv, logins: memoryLogins(clock) },
    [TEST]: { env: testEnv, logins: memoryLogins(clock) },
  };
  const jar = []; // { name, value, host, domain, path }
  const original = console.log;
  console.log = () => {};
  const matches = (c, u) => (c.domain ? u.hostname === c.domain || u.hostname.endsWith('.' + c.domain) : u.hostname === c.host) && u.pathname.startsWith(c.path);
  async function go(href) {
    const u = new URL(href);
    const headers = new Headers();
    const sent = jar.filter((c) => matches(c, u));
    if (sent.length) headers.set('Cookie', sent.map((c) => `${c.name}=${c.value}`).join('; '));
    const site = sites[u.origin];
    const res = await handleZhihuLogin(new Request(href, { headers, redirect: 'manual' }), site.env, site.logins, { fetch: zhihu.fetch, now: () => clock.now });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';').map((s) => s.trim());
      const [name, value] = pair.split('=');
      const attr = (k) => (attrs.find((a) => a.toLowerCase().startsWith(k.toLowerCase() + '=')) || '').split('=')[1];
      const domain = attr('Domain') || '';
      if (domain) assert.ok(u.hostname === domain || u.hostname.endsWith('.' + domain), `${u.hostname} 不能给 ${domain} 种 Cookie`);
      const cookie = { name, value, host: u.hostname, domain, path: attr('Path') || '/' };
      const i = jar.findIndex((c) => c.name === name && c.host === cookie.host && c.domain === domain && c.path === cookie.path);
      if (i >= 0) jar.splice(i, 1);
      const sameDomain = jar.findIndex((c) => c.name === name && domain && c.domain === domain && c.path === cookie.path);
      if (sameDomain >= 0) jar.splice(sameDomain, 1);
      if (!/Max-Age=0/.test(line)) jar.push(cookie);
    }
    return res;
  }
  const has = (name, origin) => jar.some((c) => c.name === name && matches(c, new URL(origin + '/auth/zhihu/x')));
  return { go, jar, zhihu, has, restore: () => { console.log = original; } };
}

test('测试站登录：授权页回正式站的回调，正式站转给测试站，测试站自己换 Token', async () => {
  const t = setup();
  try {
    const start = await t.go(`${TEST}/auth/zhihu/login?return_to=/`);
    assert.equal(start.status, 302);
    const authorize = new URL(start.headers.get('Location'));
    assert.equal(authorize.searchParams.get('redirect_uri'), CALLBACK, '知乎只认登记的正式站回调');
    assert.ok(t.has(RELAY_COOKIE, PROD), '正式站要带得上转交 Cookie');
    const relay = start.headers.getSetCookie().find((c) => c.startsWith(RELAY_COOKIE + '='));
    assert.match(relay, /Domain=zhihu\.tanghao\.space/);
    assert.match(relay, /HttpOnly/);
    assert.match(relay, /Secure/);
    assert.match(relay, /Max-Age=600/);

    // 知乎跳回正式站的回调
    const hop = await t.go(`${CALLBACK}?authorization_code=abc-code&state=${authorize.searchParams.get('state')}`);
    assert.equal(hop.status, 302);
    assert.equal(hop.headers.get('Location'), `${TEST}/auth/zhihu/callback?authorization_code=abc-code&state=${authorize.searchParams.get('state')}`);
    assert.equal(t.zhihu.calls.length, 0, '正式站不换 Token');
    assert.equal(t.has(RELAY_COOKIE, PROD), false, '转一次就清掉');

    // 浏览器跟到测试站
    const done = await t.go(hop.headers.get('Location'));
    assert.equal(done.status, 303);
    assert.equal(done.headers.get('Location'), '/');
    assert.deepEqual(t.zhihu.calls.map((c) => c.path), ['/access_token', '/user']);
    assert.equal(new URLSearchParams(t.zhihu.calls[0].body).get('redirect_uri'), CALLBACK, '换 Token 时的回调地址也要和登记的一致');
    assert.ok(t.jar.some((c) => c.name === SESSION_COOKIE && c.host === 'test.zhihu.tanghao.space' && !c.domain), '会话 Cookie 只在测试站');
    assert.equal(t.jar.some((c) => c.name === SESSION_COOKIE && c.host === 'zhihu.tanghao.space'), false, '正式站没有登录');

    const me = await (await t.go(`${TEST}/api/zhihu/me`)).json();
    assert.equal(me.user.name, '测试答主');
  } finally { t.restore(); }
});

test('正式站自己的登录不受影响：开始登录时清掉测试站留下的转交 Cookie', async () => {
  const t = setup();
  try {
    await t.go(`${TEST}/auth/zhihu/login?return_to=/`); // 测试站开了个头没走完
    assert.ok(t.has(RELAY_COOKIE, PROD));
    const start = await t.go(`${PROD}/auth/zhihu/login?return_to=/`);
    assert.equal(t.has(RELAY_COOKIE, PROD), false);
    assert.equal(new URL(start.headers.get('Location')).searchParams.get('redirect_uri'), CALLBACK);
    const done = await t.go(`${CALLBACK}?authorization_code=abc-code`);
    assert.equal(done.status, 303);
    assert.deepEqual(t.zhihu.calls.map((c) => c.path), ['/access_token', '/user']);
    assert.ok(t.jar.some((c) => c.name === SESSION_COOKIE && c.host === 'zhihu.tanghao.space'));
  } finally { t.restore(); }
});

test('别人塞来的回调：测试站没有自己开始登录时的 Cookie，不换 Token', async () => {
  const t = setup();
  try {
    const res = await t.go(`${TEST}/auth/zhihu/callback?authorization_code=stolen`);
    assert.equal(res.status, 303);
    assert.match(res.headers.get('Location'), /zhihu=expired/);
    assert.equal(t.zhihu.calls.length, 0);
  } finally { t.restore(); }
});

test('正式站没配 ZHIHU_OAUTH_RELAY_TO：带着转交 Cookie 也照常自己处理', async () => {
  const t = setup({ prodEnv: BASE });
  try {
    await t.go(`${TEST}/auth/zhihu/login?return_to=/`);
    const res = await t.go(`${CALLBACK}?authorization_code=abc-code`);
    assert.equal(res.status, 303, '没有转交');
    assert.match(res.headers.get('Location'), /zhihu=expired/, '正式站没有这次登录的记录');
  } finally { t.restore(); }
});

test('只转给正式站的子域名，并且都要 HTTPS', () => {
  const at = (href, env) => loginConfig(env, new URL(href));
  assert.equal(at(PROD, PROD_ENV).relayTo, TEST);
  assert.equal(at(PROD, { ...BASE, ZHIHU_OAUTH_RELAY_TO: 'https://evil.example.com' }).relayTo, '');
  assert.equal(at(PROD, { ...BASE, ZHIHU_OAUTH_RELAY_TO: 'https://eviltanghao.space' }).relayTo, '');
  assert.equal(at(PROD, { ...BASE, ZHIHU_OAUTH_RELAY_TO: 'http://test.zhihu.tanghao.space' }).relayTo, '');
  assert.equal(at(PROD, { ...BASE, ZHIHU_OAUTH_RELAY_TO: PROD }).relayTo, '', '不转给自己');
  assert.equal(at(PROD, PROD_ENV).relayFrom, false);
  assert.equal(at(TEST, TEST_ENV).relayFrom, true);
  assert.equal(at('https://other.example.com', TEST_ENV).relayFrom, false);
  assert.equal(at('http://localhost:8787', { ...BASE, ZHIHU_OAUTH_MOCK: '1', ZHIHU_OAUTH_REDIRECT_URI: '' }).relayFrom, false, '本机 Mock 不转交');
});

test('没走转交的站不种转交 Cookie', async () => {
  const t = setup({ prodEnv: BASE });
  try {
    const start = await t.go(`${PROD}/auth/zhihu/login?return_to=/`);
    assert.equal(start.headers.getSetCookie().some((c) => c.startsWith(RELAY_COOKIE + '=')), false);
    assert.ok(start.headers.getSetCookie().some((c) => c.startsWith(PENDING_COOKIE + '=')));
  } finally { t.restore(); }
});
