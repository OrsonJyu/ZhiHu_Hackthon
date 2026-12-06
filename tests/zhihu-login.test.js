// 知乎登录（Worker 版，prototype/worker/zhihu-login.js）的测试：用内存存储代替 Durable Object，用假的 fetch 代替知乎。
// Mock 通过不代表线上联调通过；真实授权要在 zhihu.tanghao.space 上由本人走一遍。

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  handleZhihuLogin, currentZhihuLogin, loginConfig, safeReturnTo, SESSION_COOKIE, PENDING_COOKIE,
} from '../prototype/worker/zhihu-login.js';

const ORIGIN = 'https://zhihu.tanghao.space';
const ENV = {
  ZHIHU_OAUTH_APP_ID: 'app-123',
  ZHIHU_OAUTH_APP_KEY: 'key-secret-456',
  ZHIHU_OAUTH_REDIRECT_URI: `${ORIGIN}/auth/zhihu/callback`,
};
const TOKEN = 'oauth-token-789';

// 和 index.js 里的 ZhihuLogin 对象同样的四个方法
function memoryLogins(clock) {
  const map = new Map();
  const logins = (name) => ({
    async get() { const v = map.get(name); return v && v.expiresAt > clock.now ? v : null; },
    async put(value, expiresAt) { map.set(name, { ...value, expiresAt }); },
    async take() { const v = map.get(name); map.delete(name); return v && v.expiresAt > clock.now ? v : null; },
    async drop() { map.delete(name); },
  });
  logins.map = map;
  return logins;
}

// 假知乎：记下每次请求，按需返回
function fakeZhihu(overrides = {}) {
  const calls = [];
  // 和 Workers 一样：fetch 被当成别的对象的方法调用时报 Illegal invocation
  const fetch = async function (url, init = {}) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    const u = new URL(url);
    calls.push({ path: u.pathname, init });
    const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.pathname === '/access_token') return overrides.token ? overrides.token(init) : reply(200, { access_token: TOKEN, token_type: 'Bearer', expires_in: 3600 });
    if (u.pathname === '/user') return overrides.user ? overrides.user(init) : reply(200, '{"uid":969570047710216200,"hash_id":"0e4f7a","fullname":"测试答主","headline":"后端工程师","avatar_path":"https://picx.zhimg.com/a.jpg","email":"x@example.com","phone_no":"13800000000"}');
    return reply(404, {});
  };
  return { fetch, calls };
}

// 极简浏览器：记 Cookie，不跟随跳转
function setup({ env = ENV, zhihu = fakeZhihu() } = {}) {
  const clock = { now: 1_800_000_000_000 };
  const logins = memoryLogins(clock);
  const jar = new Map();
  const logs = [];
  const original = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  async function go(path, init = {}) {
    const headers = new Headers(init.headers);
    if (jar.size) headers.set('Cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const request = new Request(ORIGIN + path, { ...init, headers, redirect: 'manual' });
    const res = await handleZhihuLogin(request, env, logins, { fetch: zhihu.fetch, now: () => clock.now });
    if (res) for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [k, v] = pair.split('=');
      if (/Max-Age=0/.test(c)) jar.delete(k); else jar.set(k, v);
    }
    return res;
  }
  return { go, jar, clock, logins, zhihu, logs, restore: () => { console.log = original; } };
}

async function login(t) {
  const start = await t.go('/auth/zhihu/login?return_to=/');
  const authorize = new URL(start.headers.get('Location'));
  return t.go(`/auth/zhihu/callback?authorization_code=abc-code`).then((res) => ({ res, authorize }));
}

test('不是登录相关的路径交给后面处理', async () => {
  const t = setup();
  try {
    assert.equal(await t.go('/api/hot'), null);
    assert.equal(await t.go('/mcp/abc'), null);
    assert.equal(await t.go('/'), null);
  } finally { t.restore(); }
});

test('没配凭证：网页不显示登录，点了也直接回来', async () => {
  const t = setup({ env: {} });
  try {
    assert.deepEqual(await (await t.go('/api/zhihu/me')).json(), { configured: false, user: null });
    const res = await t.go('/auth/zhihu/login?return_to=/');
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('Location'), '/?zhihu=off');
  } finally { t.restore(); }
});

test('完整登录：跳授权页、回调换 Token、读用户、发会话 Cookie，Token 不到浏览器', async () => {
  const t = setup();
  try {
    assert.deepEqual(await (await t.go('/api/zhihu/me')).json(), { configured: true, user: null });

    const start = await t.go('/auth/zhihu/login?return_to=/');
    assert.equal(start.status, 302);
    const authorize = new URL(start.headers.get('Location'));
    assert.equal(authorize.origin + authorize.pathname, 'https://openapi.zhihu.com/authorize');
    assert.equal(authorize.searchParams.get('app_id'), 'app-123');
    assert.equal(authorize.searchParams.get('redirect_uri'), ENV.ZHIHU_OAUTH_REDIRECT_URI);
    assert.equal(authorize.searchParams.get('response_type'), 'code');
    assert.ok(authorize.searchParams.get('state'));
    assert.ok(!start.headers.get('Location').includes('key-secret'), '授权地址里没有 App Key');
    const pendingCookie = start.headers.getSetCookie()[0];
    assert.match(pendingCookie, new RegExp(`^${PENDING_COOKIE}=[A-Za-z0-9_-]{43}; Path=/auth/zhihu; Max-Age=600; HttpOnly; SameSite=Lax; Secure$`));

    const back = await t.go('/auth/zhihu/callback?authorization_code=abc-code');
    assert.equal(back.status, 303);
    assert.equal(back.headers.get('Location'), '/');
    const cookies = back.headers.getSetCookie();
    assert.ok(cookies.some((c) => c.startsWith(`${PENDING_COOKIE}=;`) && c.includes('Max-Age=0')), '一次性的登录 Cookie 被清掉');
    const session = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    assert.match(session, /; Path=\/; Max-Age=3570; HttpOnly; SameSite=Lax; Secure$/);

    // 换 Token 的表单：授权码作为 code 提交，redirect_uri 和授权时一致
    const exchange = t.zhihu.calls.find((c) => c.path === '/access_token');
    assert.equal(exchange.init.method, 'POST');
    const form = new URLSearchParams(exchange.init.body);
    assert.deepEqual(Object.fromEntries(form), {
      app_id: 'app-123', app_key: 'key-secret-456', grant_type: 'authorization_code',
      redirect_uri: ENV.ZHIHU_OAUTH_REDIRECT_URI, code: 'abc-code',
    });
    const user = t.zhihu.calls.find((c) => c.path === '/user');
    assert.equal(new Headers(user.init.headers).get('Authorization'), `Bearer ${TOKEN}`);

    const me = await t.go('/api/zhihu/me');
    const text = await me.text();
    const { key, ...shown } = JSON.parse(text).user;
    assert.deepEqual(shown, { name: '测试答主', avatar: 'https://picx.zhimg.com/a.jpg', headline: '后端工程师' });
    assert.match(key, /^[0-9a-f]{16}$/, '账号的短指纹：网页用它认出换了账号');
    assert.ok(!text.includes('969570047710216'), '不把 uid 原样给网页');
    for (const secret of [TOKEN, 'key-secret-456', '13800000000', 'x@example.com']) assert.ok(!text.includes(secret), `接口不返回 ${secret}`);
    assert.ok(!t.logs.join('\n').includes(TOKEN) && !t.logs.join('\n').includes('abc-code'), '日志里没有 Token 和授权码');

    // 服务端别的接口能取到 Token 和无损的 uid
    const request = new Request(ORIGIN + '/api/x', { headers: { Cookie: `${SESSION_COOKIE}=${t.jar.get(SESSION_COOKIE)}` } });
    const current = await currentZhihuLogin(request, t.logins, () => t.clock.now);
    assert.equal(current.token, TOKEN);
    assert.equal(current.user.uid, '969570047710216200');
  } finally { t.restore(); }
});

test('回调用 code 参数也行；成功体包在 data 里、带业务码 20000 也行', async () => {
  const zhihu = fakeZhihu({
    token: () => new Response(JSON.stringify({ code: 20000, data: { access_token: TOKEN, expires_in: 7200 } }), { status: 200 }),
    user: () => new Response('{"code":20000,"data":{"uid":"123","fullname":"包在 data 里","avatar_path":"javascript:alert(1)"}}', { status: 200 }),
  });
  const t = setup({ zhihu });
  try {
    await t.go('/auth/zhihu/login');
    const back = await t.go('/auth/zhihu/callback?code=abc');
    assert.equal(back.headers.get('Location'), '/');
    const { user } = await (await t.go('/api/zhihu/me')).json();
    assert.equal(user.name, '包在 data 里');
    assert.equal(user.avatar, '', '不是 https 的头像地址不用');
  } finally { t.restore(); }
});

test('回调没带开始登录时的 Cookie：不换 Token', async () => {
  const t = setup();
  try {
    const res = await t.go('/auth/zhihu/callback?authorization_code=stolen');
    assert.equal(res.headers.get('Location'), '/?zhihu=expired');
    assert.equal(t.zhihu.calls.length, 0);
    assert.ok(!t.jar.has(SESSION_COOKIE));
  } finally { t.restore(); }
});

test('同一次登录的回调只能用一次', async () => {
  const t = setup();
  try {
    await t.go('/auth/zhihu/login');
    const pending = t.jar.get(PENDING_COOKIE);
    await t.go('/auth/zhihu/callback?authorization_code=abc');
    t.jar.set(PENDING_COOKIE, pending);
    t.jar.delete(SESSION_COOKIE);
    const again = await t.go('/auth/zhihu/callback?authorization_code=abc');
    assert.equal(again.headers.get('Location'), '/?zhihu=expired');
    assert.equal(t.zhihu.calls.filter((c) => c.path === '/access_token').length, 1);
  } finally { t.restore(); }
});

test('开始登录超过 10 分钟才回来：算过期', async () => {
  const t = setup();
  try {
    await t.go('/auth/zhihu/login');
    t.clock.now += 11 * 60 * 1000;
    const res = await t.go('/auth/zhihu/callback?authorization_code=abc');
    assert.equal(res.headers.get('Location'), '/?zhihu=expired');
    assert.equal(t.zhihu.calls.length, 0);
  } finally { t.restore(); }
});

test('知乎回传了 state 就校验', async () => {
  const t = setup();
  try {
    await t.go('/auth/zhihu/login');
    const res = await t.go('/auth/zhihu/callback?authorization_code=abc&state=wrong');
    assert.equal(res.headers.get('Location'), '/?zhihu=failed');
    assert.equal(t.zhihu.calls.length, 0);
  } finally { t.restore(); }
});

test('用户拒绝授权（回调没有授权码）', async () => {
  const t = setup();
  try {
    await t.go('/auth/zhihu/login?return_to=/');
    const res = await t.go('/auth/zhihu/callback?error=access_denied');
    assert.equal(res.headers.get('Location'), '/?zhihu=denied');
    assert.ok(!t.jar.has(SESSION_COOKIE));
  } finally { t.restore(); }
});

test('换 Token 失败、读用户失败、网络出错：都不建会话', async () => {
  const cases = {
    token401: { token: () => new Response('{"error":"invalid_client"}', { status: 401 }) },
    tokenHtml: { token: () => new Response('<html>bad gateway</html>', { status: 502 }) },
    userNotFound: { user: () => new Response('{"code":404,"data":"User don\'t exist"}', { status: 200 }) },
    user401: { user: () => new Response('{}', { status: 401 }) },
    network: { token: () => { throw new TypeError('fetch failed'); } },
  };
  for (const [name, overrides] of Object.entries(cases)) {
    const t = setup({ zhihu: fakeZhihu(overrides) });
    try {
      await t.go('/auth/zhihu/login');
      const res = await t.go('/auth/zhihu/callback?authorization_code=abc');
      assert.equal(res.headers.get('Location'), '/?zhihu=failed', name);
      assert.ok(!t.jar.has(SESSION_COOKIE), name);
      assert.ok(!t.logs.join('\n').includes('key-secret'), name);
    } finally { t.restore(); }
  }
});

test('知乎用 HTTP 200 加错误码回错：日志里写明哪一步、错误码和说明，不带密钥和授权码', async () => {
  const zhihu = fakeZhihu({ token: () => new Response('{"code": 20001, "data": "Access denied: not exists key-secret-456 abc-code"}', { status: 200 }) });
  const t = setup({ zhihu });
  try {
    await t.go('/auth/zhihu/login');
    const res = await t.go('/auth/zhihu/callback?authorization_code=abc-code');
    assert.equal(res.headers.get('Location'), '/?zhihu=failed');
    const logs = t.logs.join('\n');
    assert.match(logs, /login failed: \/access_token HTTP 200 code 20001: Access denied: not exists/);
    assert.ok(!logs.includes('key-secret-456') && !logs.includes('abc-code'), '日志里没有 App Key 和授权码');
  } finally { t.restore(); }
});

test('Token 过期后会话自动结束，清掉 Cookie', async () => {
  const t = setup();
  try {
    await login(t);
    t.clock.now += 3571 * 1000;
    const me = await t.go('/api/zhihu/me');
    assert.deepEqual(await me.json(), { configured: true, user: null });
    assert.ok(!t.jar.has(SESSION_COOKIE));
  } finally { t.restore(); }
});

test('退出：删掉服务端的 Token，清 Cookie；别的网站发来的退出不理', async () => {
  const t = setup();
  try {
    await login(t);
    const sid = t.jar.get(SESSION_COOKIE);
    assert.equal((await t.go('/auth/zhihu/logout', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.ok(t.logins.map.has('s:' + sid));
    const res = await t.go('/auth/zhihu/logout', { method: 'POST', headers: { Origin: ORIGIN } });
    assert.equal(res.status, 200);
    assert.ok(!t.logins.map.has('s:' + sid));
    assert.ok(!t.jar.has(SESSION_COOKIE));
    assert.deepEqual(await (await t.go('/api/zhihu/me')).json(), { configured: true, user: null });
    assert.equal((await t.go('/auth/zhihu/logout')).status, 405, '退出只接受 POST');
  } finally { t.restore(); }
});

test('重新登录时旧会话作废', async () => {
  const t = setup();
  try {
    await login(t);
    const first = t.jar.get(SESSION_COOKIE);
    await login(t);
    assert.notEqual(t.jar.get(SESSION_COOKIE), first);
    assert.ok(!t.logins.map.has('s:' + first));
  } finally { t.restore(); }
});

test('登录后只回本站的相对路径', () => {
  assert.equal(safeReturnTo('/'), '/');
  assert.equal(safeReturnTo('/write?x=1'), '/write?x=1');
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'evil', '', null, '/\nx']) assert.equal(safeReturnTo(bad), '/', String(bad));
});

test('Mock 只在本机生效；回调地址必须是 HTTPS', () => {
  const local = new URL('http://localhost:8787/');
  const mock = loginConfig({ ZHIHU_OAUTH_MOCK: '1' }, local);
  assert.equal(mock.configured, true);
  assert.equal(mock.mock, true);
  assert.equal(mock.redirectUri, 'http://localhost:8787/auth/zhihu/callback');
  assert.equal(mock.secure, false);
  const online = loginConfig({ ZHIHU_OAUTH_MOCK: '1' }, new URL(ORIGIN));
  assert.equal(online.mock, false);
  assert.equal(online.configured, false);
  assert.equal(loginConfig({ ...ENV, ZHIHU_OAUTH_REDIRECT_URI: 'http://zhihu.tanghao.space/auth/zhihu/callback' }, new URL(ORIGIN)).configured, false);
});

test('本机 Mock 走得通：模拟授权页、换 Token、读用户', async () => {
  const env = { ZHIHU_OAUTH_MOCK: '1' };
  const logins = memoryLogins({ now: Date.now() + 0 });
  const original = console.log; console.log = () => {};
  try {
    const base = 'http://localhost:8787';
    const go = (path, cookie) => handleZhihuLogin(new Request(base + path, { headers: cookie ? { Cookie: cookie } : {} }), env, logins);
    const start = await go('/auth/zhihu/login');
    const pending = start.headers.getSetCookie()[0].split(';')[0];
    assert.doesNotMatch(start.headers.getSetCookie()[0], /Secure/);
    const page = await go(new URL(start.headers.get('Location')).pathname + new URL(start.headers.get('Location')).search);
    const allow = /id="allow" href="([^"]+)"/.exec(await page.text())[1].replace(/&amp;/g, '&');
    const back = await go(new URL(allow).pathname + new URL(allow).search, pending);
    const sid = back.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE + "=")).split(';')[0];
    const me = await (await go('/api/zhihu/me', sid)).json();
    assert.equal(me.user.name, '示例答主');
  } finally { console.log = original; }
});
