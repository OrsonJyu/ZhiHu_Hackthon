// 登录全流程：用假知乎验证授权、回调、会话、登出、过期和失败处理。
// Mock 通过不代表线上联调通过；线上联调要用公网 HTTPS 回调实际授权一次。

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { LOGIN_COOKIE, SESSION_COOKIE } from '../server/app.js';
import { Browser, startStack } from './helpers.js';

describe('知乎 OAuth 登录流程', () => {
  let stack;
  before(async () => { stack = await startStack(); });
  after(async () => { await stack.close(); });

  test('登录入口跳到知乎授权页，参数和登记的回调地址一致', async () => {
    const browser = new Browser();
    const response = await browser.fetch(`${stack.base}/auth/zhihu/login`);
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get('location'));
    assert.equal(location.pathname, '/authorize');
    assert.equal(location.searchParams.get('app_id'), 'test-app');
    assert.equal(location.searchParams.get('response_type'), 'code');
    assert.equal(location.searchParams.get('redirect_uri'), stack.config.redirectUri);
    assert.ok(location.searchParams.get('state'));
    const login = browser.cookies.get(LOGIN_COOKIE);
    assert.ok(login, '应发登录关联 Cookie');
    assert.ok(login.attributes.includes('HttpOnly'));
    assert.ok(login.attributes.includes('SameSite=Lax'));
  });

  test('完成授权后建立会话，Token 不进浏览器', async () => {
    const browser = new Browser();
    const { authorize, callback } = await browser.login(stack.base, '/auth/zhihu/login?return_to=/workspace');

    const callbackUrl = new URL(authorize.headers.get('location'));
    assert.ok(callbackUrl.searchParams.get('authorization_code'), '回调参数是 authorization_code');
    assert.equal(callbackUrl.searchParams.get('state'), null, '与线上一致，不回传 state');

    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), '/workspace');
    const sid = browser.cookies.get(SESSION_COOKIE);
    assert.ok(sid);
    assert.ok(sid.attributes.includes('HttpOnly'));
    assert.ok(!browser.cookies.has(LOGIN_COOKIE), '登录关联 Cookie 用完即清');

    const exchange = stack.mock.calls.filter((c) => c.endpoint === 'access_token').at(-1);
    assert.equal(exchange.form.code, callbackUrl.searchParams.get('authorization_code'), '换 Token 时作为 code 提交');
    assert.equal(exchange.form.grant_type, 'authorization_code');
    assert.equal(exchange.form.redirect_uri, stack.config.redirectUri);

    const meResponse = await browser.fetch(`${stack.base}/api/me`);
    const text = await meResponse.text();
    const me = JSON.parse(text);
    assert.equal(me.loggedIn, true);
    assert.equal(me.user.uid, '969570047710216200', 'uid 无损保留为字符串');
    assert.equal(me.user.fullname, '演示用户（Mock）');
    assert.equal('email' in me.user, false);
    for (const token of stack.mock.issuedTokens()) {
      assert.ok(!text.includes(token), '响应里不能有 OAuth Token');
      assert.notEqual(sid.value, token, 'Cookie 里不能是 OAuth Token');
    }
  });

  test('读取登录用户的创作列表', async () => {
    const browser = new Browser();
    await browser.login(stack.base);
    const response = await browser.fetch(`${stack.base}/api/me/contents?type=answer&limit=999`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.items.length, 2);
    assert.equal(body.items[0].Title, '（示例）零基础怎样在三个月里入门机器学习？');
  });

  test('退出后会话失效，不会自动重新登录', async () => {
    const browser = new Browser();
    await browser.login(stack.base);
    const logout = await browser.fetch(`${stack.base}/auth/logout`, { method: 'POST' });
    assert.equal(logout.status, 200);
    assert.ok(!browser.cookies.has(SESSION_COOKIE));
    const me = await (await browser.fetch(`${stack.base}/api/me`)).json();
    assert.equal(me.loggedIn, false);
  });

  test('没登录时读数据返回 401', async () => {
    const response = await new Browser().fetch(`${stack.base}/api/me/contents`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'not_logged_in');
  });

  test('知乎 Token 过期后清掉会话，提示重新登录', async () => {
    const browser = new Browser();
    await browser.login(stack.base);
    stack.mock.expireAllTokens();
    const response = await browser.fetch(`${stack.base}/api/me/contents`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'session_expired');
    assert.ok(!browser.cookies.has(SESSION_COOKIE));
  });
});

describe('回调的关联校验和失败处理', () => {
  let stack;
  before(async () => { stack = await startStack(); });
  after(async () => { await stack.close(); });

  async function authorizedCallbackUrl(browser) {
    const start = await browser.fetch(`${stack.base}/auth/zhihu/login`);
    const authorize = await browser.fetch(start.headers.get('location'));
    return authorize.headers.get('location');
  }

  test('不是本浏览器发起的回调被拒绝', async () => {
    const callbackUrl = await authorizedCallbackUrl(new Browser());
    const stranger = new Browser();
    const response = await stranger.fetch(callbackUrl);
    assert.equal(response.headers.get('location'), '/?login_error=login_expired');
    assert.ok(!stranger.cookies.has(SESSION_COOKIE));
  });

  test('同一个回调不能重放', async () => {
    const browser = new Browser();
    const callbackUrl = await authorizedCallbackUrl(browser);
    const login = browser.cookies.get(LOGIN_COOKIE).value;
    await browser.fetch(callbackUrl);
    const replay = new Browser();
    replay.cookies.set(LOGIN_COOKIE, { value: login, attributes: [] });
    const response = await replay.fetch(callbackUrl);
    assert.equal(response.headers.get('location'), '/?login_error=login_expired');
  });

  test('知乎如果回传了 state，必须一致', async () => {
    const browser = new Browser();
    const callbackUrl = new URL(await authorizedCallbackUrl(browser));
    callbackUrl.searchParams.set('state', 'forged');
    const response = await browser.fetch(callbackUrl);
    assert.equal(response.headers.get('location'), '/?login_error=state_mismatch');
  });

  test('用户拒绝授权（没有授权码）', async () => {
    const browser = new Browser();
    await browser.fetch(`${stack.base}/auth/zhihu/login`);
    const response = await browser.fetch(`${stack.base}/auth/zhihu/callback?error=access_denied`);
    assert.equal(response.headers.get('location'), '/?login_error=denied');
  });

  test('授权码无效时不建立会话', async () => {
    const browser = new Browser();
    await browser.fetch(`${stack.base}/auth/zhihu/login`);
    const response = await browser.fetch(`${stack.base}/auth/zhihu/callback?authorization_code=bogus`);
    assert.equal(response.headers.get('location'), '/?login_error=zhihu_error');
    assert.ok(!browser.cookies.has(SESSION_COOKIE));
  });

  test('return_to 只接受站内路径', async () => {
    const browser = new Browser();
    const { callback } = await browser.login(stack.base, '/auth/zhihu/login?return_to=//evil.example');
    assert.equal(callback.headers.get('location'), '/');
  });
});

describe('部署配置差异', () => {
  test('响应包在 data 里、带 code 20000 时也能登录', async () => {
    const stack = await startStack({ mock: { nestedResponses: true } });
    try {
      const browser = new Browser();
      await browser.login(stack.base);
      const me = await (await browser.fetch(`${stack.base}/api/me`)).json();
      assert.equal(me.loggedIn, true);
      assert.equal(me.user.uid, '969570047710216200');
    } finally {
      await stack.close();
    }
  });

  test('没配 Access Secret 时只做登录，读数据返回 501', async () => {
    const stack = await startStack({ env: { ZHIHU_ACCESS_SECRET: '' } });
    try {
      const browser = new Browser();
      await browser.login(stack.base);
      const me = await (await browser.fetch(`${stack.base}/api/me`)).json();
      assert.equal(me.loggedIn, true);
      assert.equal(me.features.userData, false);
      const response = await browser.fetch(`${stack.base}/api/me/contents`);
      assert.equal(response.status, 501);
    } finally {
      await stack.close();
    }
  });

  test('服务端 Access Secret 错了不踢用户下线，返回 502', async () => {
    const stack = await startStack({ env: { ZHIHU_ACCESS_SECRET: 'wrong-secret' } });
    try {
      const browser = new Browser();
      await browser.login(stack.base);
      const response = await browser.fetch(`${stack.base}/api/me/contents`);
      assert.equal(response.status, 502);
      assert.equal((await response.json()).error, 'upstream_auth');
      assert.ok(browser.cookies.has(SESSION_COOKIE));
    } finally {
      await stack.close();
    }
  });
});
