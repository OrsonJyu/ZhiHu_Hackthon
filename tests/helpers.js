// 测试工具：起一个假知乎和一个应用服务，用带 Cookie 的 fetch 走完整登录流程。

import { createServer } from 'node:http';

import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createMockZhihu } from '../server/mock/zhihu-mock.js';

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

/**
 * @param {{env?: object, mock?: object}} options env 覆盖应用配置，mock 覆盖假知乎行为
 */
export async function startStack({ env = {}, mock: mockOptions = {} } = {}) {
  const credentials = { appId: 'test-app', appKey: 'test-key', accessSecret: 'test-secret' };
  const mock = createMockZhihu({ ...credentials, autoApprove: true, ...mockOptions });
  const zhihuServer = createServer(async (req, res) => {
    if (!await mock.handle(req, res, new URL(req.url, 'http://localhost'))) {
      res.statusCode = 404;
      res.end();
    }
  });
  const zhihuPort = await listen(zhihuServer);

  let handler;
  const appServer = createServer((req, res) => handler(req, res));
  const appPort = await listen(appServer);
  const base = `http://127.0.0.1:${appPort}`;
  const config = loadConfig({
    PORT: String(appPort),
    ZHIHU_OAUTH_APP_ID: credentials.appId,
    ZHIHU_OAUTH_APP_KEY: credentials.appKey,
    ZHIHU_ACCESS_SECRET: credentials.accessSecret,
    ZHIHU_OAUTH_REDIRECT_URI: `${base}/auth/zhihu/callback`,
    ZHIHU_OAUTH_BASE: `http://127.0.0.1:${zhihuPort}`,
    ZHIHU_DEVELOPER_BASE: `http://127.0.0.1:${zhihuPort}`,
    ...env,
  });
  handler = createApp(config);

  const quiet = ['info', 'warn', 'error'].map((level) => [level, console[level]]);
  for (const [level] of quiet) console[level] = () => {};

  return {
    base,
    config,
    mock,
    browser: new Browser(),
    async close() {
      for (const [level, fn] of quiet) console[level] = fn;
      await Promise.all([appServer, zhihuServer].map((s) => new Promise((r) => s.close(r))));
    },
  };
}

/** 极简浏览器：记 Cookie、不自动跟随跳转，方便检查每一步。 */
export class Browser {
  constructor() {
    this.cookies = new Map(); // name -> {value, attributes}
  }

  async fetch(url, init = {}) {
    const header = [...this.cookies].map(([name, c]) => `${name}=${c.value}`).join('; ');
    const response = await fetch(url, {
      ...init, redirect: 'manual', headers: { ...(init.headers || {}), ...(header ? { Cookie: header } : {}) },
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';').map((s) => s.trim());
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (/Max-Age=0\b/i.test(line) || value === '') this.cookies.delete(name);
      else this.cookies.set(name, { value, attributes, raw: line });
    }
    return response;
  }

  /** 从应用的登录入口一路跟到回调结束，返回最后一个响应。 */
  async login(base, path = '/auth/zhihu/login') {
    const start = await this.fetch(`${base}${path}`);
    const authorize = await this.fetch(start.headers.get('location'));
    const callback = await this.fetch(authorize.headers.get('location'));
    return { start, authorize, callback };
  }
}
