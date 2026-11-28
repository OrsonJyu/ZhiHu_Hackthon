// 读取并校验运行配置。密钥只从环境变量读，不写进代码。

const DEFAULT_OAUTH_BASE = 'https://openapi.zhihu.com';
const DEFAULT_DEVELOPER_BASE = 'https://developer.zhihu.com';

export class ConfigError extends Error {}

function flag(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function trimmed(value) {
  return String(value || '').trim();
}

/**
 * 从环境变量生成配置。
 * 非 Mock 模式下缺 App ID、App Key 或回调地址会直接报错，避免带着残缺配置上线。
 */
export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '3000', 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new ConfigError(`PORT 不是有效端口：${env.PORT}`);
  }

  const mock = flag(env.ZHIHU_MOCK);
  const localBase = `http://localhost:${port}`;

  const config = {
    port,
    mock,
    appId: trimmed(env.ZHIHU_OAUTH_APP_ID),
    appKey: trimmed(env.ZHIHU_OAUTH_APP_KEY),
    redirectUri: trimmed(env.ZHIHU_OAUTH_REDIRECT_URI),
    accessSecret: trimmed(env.ZHIHU_ACCESS_SECRET),
    oauthBase: trimmed(env.ZHIHU_OAUTH_BASE) || DEFAULT_OAUTH_BASE,
    developerBase: trimmed(env.ZHIHU_DEVELOPER_BASE) || DEFAULT_DEVELOPER_BASE,
    requestTimeoutMs: 10_000,
  };

  if (mock) {
    // Mock 模式：假知乎挂在本服务的 /__mock 下，凭证用占位值。
    config.appId ||= 'mock-app-id';
    config.appKey ||= 'mock-app-key';
    config.accessSecret ||= 'mock-access-secret';
    config.redirectUri ||= `${localBase}/auth/zhihu/callback`;
    if (!trimmed(env.ZHIHU_OAUTH_BASE)) config.oauthBase = `${localBase}/__mock/zhihu`;
    if (!trimmed(env.ZHIHU_DEVELOPER_BASE)) config.developerBase = `${localBase}/__mock/developer`;
  } else {
    const missing = [];
    if (!config.appId) missing.push('ZHIHU_OAUTH_APP_ID');
    if (!config.appKey) missing.push('ZHIHU_OAUTH_APP_KEY');
    if (!config.redirectUri) missing.push('ZHIHU_OAUTH_REDIRECT_URI');
    if (missing.length) {
      throw new ConfigError(`缺少配置：${missing.join('、')}。本地没有凭证时可设 ZHIHU_MOCK=1。`);
    }
  }

  let redirect;
  try {
    redirect = new URL(config.redirectUri);
  } catch {
    throw new ConfigError(`ZHIHU_OAUTH_REDIRECT_URI 不是有效 URL：${config.redirectUri}`);
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(redirect.hostname);
  if (redirect.protocol !== 'https:' && !isLocal) {
    throw new ConfigError('ZHIHU_OAUTH_REDIRECT_URI 必须是 HTTPS（本机调试除外）。');
  }

  // 回调路由跟着登记的回调地址走，保证两边一致。
  config.callbackPath = redirect.pathname;
  // HTTPS 回调时 Cookie 带 Secure；本机 http 调试时浏览器不会接收 Secure Cookie。
  config.cookieSecure = redirect.protocol === 'https:';

  return Object.freeze(config);
}
