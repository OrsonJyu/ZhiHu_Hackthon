// 配置、JSON 解析、Cookie 和会话存储的单元测试。

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ConfigError, loadConfig } from '../server/config.js';
import { safeReturnTo, serializeCookie } from '../server/http-utils.js';
import { MemoryStore } from '../server/sessions.js';
import { parseJsonLossless, quoteUnsafeIntegers } from '../server/zhihu/json.js';
import { readAuthorizationCode } from '../server/zhihu/oauth.js';

const REAL = {
  ZHIHU_OAUTH_APP_ID: 'id',
  ZHIHU_OAUTH_APP_KEY: 'key',
  ZHIHU_OAUTH_REDIRECT_URI: 'https://demo.example/auth/zhihu/callback',
};

describe('配置', () => {
  test('非 Mock 模式缺凭证直接报错', () => {
    assert.throws(() => loadConfig({}), ConfigError);
  });

  test('线上回调必须是 HTTPS', () => {
    assert.throws(() => loadConfig({ ...REAL, ZHIHU_OAUTH_REDIRECT_URI: 'http://demo.example/cb' }), ConfigError);
  });

  test('回调路由跟登记地址走，HTTPS 时 Cookie 带 Secure', () => {
    const config = loadConfig({ ...REAL, ZHIHU_OAUTH_REDIRECT_URI: 'https://demo.example/zhihu/cb/' });
    assert.equal(config.callbackPath, '/zhihu/cb/');
    assert.equal(config.cookieSecure, true);
    assert.equal(config.oauthBase, 'https://openapi.zhihu.com');
  });

  test('Mock 模式不需要凭证，接口指向本服务', () => {
    const config = loadConfig({ ZHIHU_MOCK: '1', PORT: '4000' });
    assert.equal(config.oauthBase, 'http://localhost:4000/__mock/zhihu');
    assert.equal(config.redirectUri, 'http://localhost:4000/auth/zhihu/callback');
    assert.equal(config.cookieSecure, false);
  });
});

describe('无损 JSON', () => {
  const raw = '{"uid":969570047710216200,"n":3,"f":1.5,"s":"a \\"uid\\":969570047710216200 b"}';

  test('超出安全范围的 uid 保留原始数字', () => {
    const parsed = parseJsonLossless(raw);
    assert.equal(parsed.uid, '969570047710216200');
    assert.equal(parsed.n, 3);
    assert.equal(parsed.f, 1.5);
  });

  test('旧版 Node 的兜底扫描不改字符串里的内容', () => {
    const parsed = JSON.parse(quoteUnsafeIntegers(raw));
    assert.equal(parsed.uid, '969570047710216200');
    assert.equal(parsed.s, 'a "uid":969570047710216200 b');
    assert.equal(parsed.n, 3);
  });
});

describe('小工具', () => {
  test('return_to 防开放跳转', () => {
    assert.equal(safeReturnTo('/a?b=1'), '/a?b=1');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', '/\t/evil.example', null]) {
      assert.equal(safeReturnTo(bad), '/');
    }
  });

  test('回调同时接受 authorization_code 和 code', () => {
    assert.equal(readAuthorizationCode(new URLSearchParams('authorization_code=a&code=b')), 'a');
    assert.equal(readAuthorizationCode(new URLSearchParams('code=b')), 'b');
  });

  test('Cookie 默认 HttpOnly、SameSite=Lax', () => {
    const cookie = serializeCookie('zh_sid', 'x', { maxAge: 60, secure: true });
    assert.equal(cookie, 'zh_sid=x; Path=/; SameSite=Lax; HttpOnly; Secure; Max-Age=60');
  });

  test('会话到期自动失效，take 只能取一次', () => {
    let clock = 1000;
    const store = new MemoryStore({ now: () => clock });
    const id = store.create({ a: 1 }, 2000);
    assert.equal(store.get(id).a, 1);
    clock = 2000;
    assert.equal(store.get(id), null);
    const once = store.create({ b: 2 }, 5000);
    assert.equal(store.take(once).b, 2);
    assert.equal(store.take(once), null);
  });

  test('会话数量有上限', () => {
    const store = new MemoryStore({ maxEntries: 2 });
    const first = store.create({}, Date.now() + 1000);
    store.create({}, Date.now() + 1000);
    store.create({}, Date.now() + 1000);
    assert.equal(store.size, 2);
    assert.equal(store.get(first), null);
  });
});
