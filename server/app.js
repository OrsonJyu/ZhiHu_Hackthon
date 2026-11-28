// HTTP 路由：知乎登录、回调、会话、登出和登录用户数据。
//
// 安全要点（见 docs/workstreams/active/ws-oauth/README.md）：
// - OAuth Token 和 App Key 只在服务端；浏览器只拿随机会话标识（HttpOnly Cookie）。
// - 知乎回调不回传 state，所以登录开始时另发一个短期 HttpOnly Cookie，
//   回调时要求同一浏览器带着它回来；如果知乎以后回传 state，也会校验。
// - Token 约 1 小时过期且没有 refresh token，过期后清掉会话，等用户主动重新登录。
// - 鉴权失败时停止读取，不切换到 Access Secret 所属账号。

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  appendCookie, parseCookies, redirect, safeReturnTo, sendJson, serializeCookie, serveStatic,
} from './http-utils.js';
import { MemoryStore, randomId } from './sessions.js';
import {
  buildAuthorizeUrl, exchangeCode, fetchUser, readAuthorizationCode, ZhihuApiError,
} from './zhihu/oauth.js';
import { fetchUserData, USER_DATA_KINDS } from './zhihu/user-data.js';
import { createMockZhihu } from './mock/zhihu-mock.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');

export const SESSION_COOKIE = 'zh_sid';
export const LOGIN_COOKIE = 'zh_login';
const LOGIN_TTL_MS = 10 * 60 * 1000;
// 比知乎给的有效期早一点结束会话，避免请求发出时 Token 刚好过期。
const EXPIRY_SKEW_MS = 30 * 1000;

function log(level, message) {
  // 只记事件和状态码，不记 Token、授权码、密钥或用户隐私字段。
  console[level](`[auth] ${message}`);
}

export function createApp(config, { sessions = new MemoryStore(), logins = new MemoryStore(), now = Date.now } = {}) {
  const mock = config.mock ? createMockZhihu({
    oauthPrefix: '/__mock/zhihu',
    developerPrefix: '/__mock/developer',
    appId: config.appId,
    appKey: config.appKey,
    accessSecret: config.accessSecret,
  }) : null;

  const cookie = (name, value, maxAgeSeconds) => serializeCookie(name, value,
    { maxAge: maxAgeSeconds, secure: config.cookieSecure });

  function currentSession(req) {
    const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const session = sessions.get(sid);
    return session ? { sid, ...session } : null;
  }

  function endSession(res, sid) {
    sessions.destroy(sid);
    appendCookie(res, cookie(SESSION_COOKIE, '', 0));
  }

  function loginFailed(res, reason) {
    redirect(res, `/?login_error=${encodeURIComponent(reason)}`);
  }

  async function startLogin(req, res, url) {
    const state = randomId(16);
    const returnTo = safeReturnTo(url.searchParams.get('return_to'));
    const loginId = logins.create({ state, returnTo }, now() + LOGIN_TTL_MS);
    appendCookie(res, cookie(LOGIN_COOKIE, loginId, LOGIN_TTL_MS / 1000));
    redirect(res, buildAuthorizeUrl(config, state));
  }

  async function handleCallback(req, res, url) {
    const loginId = parseCookies(req.headers.cookie)[LOGIN_COOKIE];
    appendCookie(res, cookie(LOGIN_COOKIE, '', 0));
    const pending = logins.take(loginId);
    if (!pending) {
      log('warn', 'callback without a matching login attempt');
      return loginFailed(res, 'login_expired');
    }
    const returnedState = url.searchParams.get('state');
    if (returnedState && returnedState !== pending.state) {
      log('warn', 'callback state mismatch');
      return loginFailed(res, 'state_mismatch');
    }
    const code = readAuthorizationCode(url.searchParams);
    if (!code) {
      log('info', 'callback without authorization code (user may have declined)');
      return loginFailed(res, 'denied');
    }

    try {
      const token = await exchangeCode(config, code);
      const user = await fetchUser(config, token.accessToken);
      const ttl = token.expiresIn * 1000;
      const expiresAt = now() + (ttl > EXPIRY_SKEW_MS * 2 ? ttl - EXPIRY_SKEW_MS : ttl);

      const previous = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      if (previous) sessions.destroy(previous);
      const sid = sessions.create({ accessToken: token.accessToken, user }, expiresAt);
      appendCookie(res, cookie(SESSION_COOKIE, sid, (expiresAt - now()) / 1000));
      log('info', 'login succeeded');
      return redirect(res, pending.returnTo);
    } catch (error) {
      const status = error instanceof ZhihuApiError ? ` (${error.kind}, HTTP ${error.status})` : '';
      log('warn', `login failed${status}: ${error instanceof ZhihuApiError ? error.message : 'unexpected error'}`);
      return loginFailed(res, 'zhihu_error');
    }
  }

  function handleMe(req, res) {
    const session = currentSession(req);
    const features = { userData: Boolean(config.accessSecret), mock: config.mock };
    if (!session) return sendJson(res, 200, { loggedIn: false, features });
    return sendJson(res, 200, {
      loggedIn: true,
      user: session.user,
      expiresAt: new Date(session.expiresAt).toISOString(),
      features,
    });
  }

  async function handleUserData(req, res, url, kind) {
    const session = currentSession(req);
    if (!session) return sendJson(res, 401, { error: 'not_logged_in', message: '请先用知乎登录' });
    if (!config.accessSecret) {
      return sendJson(res, 501, { error: 'user_data_not_configured', message: '服务端没有配置 Access Secret' });
    }
    const query = Object.fromEntries(url.searchParams);
    try {
      return sendJson(res, 200, await fetchUserData(config, session.accessToken, kind, query));
    } catch (error) {
      if (!(error instanceof ZhihuApiError)) throw error;
      if (error.kind === 'auth') {
        // 鉴权失败可能是用户 Token 过期，也可能是服务端 Access Secret 有问题，先分清楚。
        try {
          await fetchUser(config, session.accessToken);
        } catch (checkError) {
          if (checkError instanceof ZhihuApiError && checkError.kind === 'auth') {
            endSession(res, session.sid);
            return sendJson(res, 401, { error: 'session_expired', message: '知乎授权已过期，请重新登录' });
          }
          return sendJson(res, 502, { error: 'upstream_error', message: '知乎接口暂时不可用，请稍后再试' });
        }
        log('error', 'user data auth failed while OAuth token is valid; check ZHIHU_ACCESS_SECRET');
        return sendJson(res, 502, { error: 'upstream_auth', message: '服务端知乎凭证无效，请联系作者' });
      }
      if (error.kind === 'rate_limit' || error.kind === 'quota') {
        return sendJson(res, 429, { error: 'quota_exceeded', message: '知乎接口额度暂时用完了，请稍后再试' });
      }
      log('warn', `user data request failed (${error.kind}, HTTP ${error.status})`);
      return sendJson(res, 502, { error: 'upstream_error', message: '知乎接口暂时不可用，请稍后再试' });
    }
  }

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    const method = req.method || 'GET';

    try {
      if (mock && await mock.handle(req, res, url)) return;

      if (method === 'GET' && pathname === '/auth/zhihu/login') return await startLogin(req, res, url);
      if (method === 'GET' && pathname === config.callbackPath) return await handleCallback(req, res, url);
      if (method === 'POST' && pathname === '/auth/logout') {
        const session = currentSession(req);
        if (session) endSession(res, session.sid);
        else appendCookie(res, cookie(SESSION_COOKIE, '', 0));
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && pathname === '/api/me') return handleMe(req, res);
      const dataMatch = /^\/api\/me\/([a-z]+)$/.exec(pathname);
      if (method === 'GET' && dataMatch && USER_DATA_KINDS.includes(dataMatch[1])) {
        return await handleUserData(req, res, url, dataMatch[1]);
      }
      if (method === 'GET' && pathname === '/healthz') return sendJson(res, 200, { ok: true });

      if (method === 'GET' && await serveStatic(res, PUBLIC_DIR, pathname)) return;
      return sendJson(res, 404, { error: 'not_found' });
    } catch (error) {
      log('error', `unhandled error on ${method} ${pathname}: ${error?.name || 'Error'}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
      else res.end();
    }
  };
}
