// 假知乎：本地开发（ZHIHU_MOCK=1）和自动化测试用。
// 按官方文档和知乎 2077 的实测行为模拟：回调参数叫 authorization_code、不回传 state、
// Token 1 小时过期且没有 refresh token、/user 的 uid 超出 JS 安全整数范围。
// 数据全部虚构，不含真实用户。Mock 通过不代表线上联调通过。

import { randomBytes } from 'node:crypto';

import { escapeHtml, sendHtml, sendJson } from '../http-utils.js';

const MOCK_UID = '969570047710216200'; // 超过 Number.MAX_SAFE_INTEGER
const MOCK_USER_JSON = (extra = '') => `{"uid":${MOCK_UID},"hash_id":"mock0e4f7a",`
  + '"fullname":"演示用户（Mock）","gender":"unknown","headline":"这是虚构的测试账号",'
  + '"description":"","avatar_path":"","url":"","email":"","phone_no":"","phone":""'
  + `${extra}}`;

const MOCK_CONTENTS = [
  {
    ContentType: 'answer', Url: 'https://www.zhihu.com/question/0/answer/1', CreatedAt: 1730000000,
    LikeCount: 128, CommentCount: 12, FavoriteCount: 40,
    Title: '（示例）零基础怎样在三个月里入门机器学习？', Summary: '这是 Mock 数据里的回答摘要。',
  },
  {
    ContentType: 'article', Url: 'https://zhuanlan.zhihu.com/p/0', CreatedAt: 1720000000,
    LikeCount: 56, CommentCount: 3, FavoriteCount: 21,
    Title: '（示例）我的英国留学签证办理记录', Summary: '这是 Mock 数据里的文章摘要。',
  },
];

function token() {
  return randomBytes(18).toString('base64url');
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * @param {{oauthPrefix?: string, developerPrefix?: string, appId: string, appKey: string,
 *   accessSecret?: string, autoApprove?: boolean, nestedResponses?: boolean,
 *   expiresIn?: number, now?: () => number}} options
 */
export function createMockZhihu({
  oauthPrefix = '', developerPrefix = '', appId, appKey, accessSecret = '',
  autoApprove = false, nestedResponses = false, expiresIn = 3600, now = Date.now,
}) {
  const codes = new Map(); // authorization_code -> redirect_uri
  const tokens = new Map(); // access_token -> expiresAt
  const calls = [];

  const wrap = (fields) => (nestedResponses ? `{"code":20000,"data":${fields}}` : fields);
  const sendRaw = (res, status, text) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(text);
  };
  const bearer = (req) => /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
  const tokenValid = (value) => Boolean(value) && (tokens.get(value) ?? 0) > now();

  function authorize(req, res, url) {
    const redirectUri = url.searchParams.get('redirect_uri') || '';
    if (url.searchParams.get('app_id') !== appId || url.searchParams.get('response_type') !== 'code' || !redirectUri) {
      return sendHtml(res, 400, '<p>Mock 知乎：授权参数不对（app_id、response_type 或 redirect_uri）。</p>');
    }
    const code = token();
    codes.set(code, redirectUri);
    // 与线上实测一致：只回传 authorization_code，不回传 state。
    const approve = new URL(redirectUri);
    approve.searchParams.set('authorization_code', code);
    if (autoApprove) {
      res.statusCode = 302;
      res.setHeader('Location', approve.toString());
      return res.end();
    }
    const deny = new URL(redirectUri);
    deny.searchParams.set('error', 'access_denied'); // 线上拒绝授权的参数未知，这里只是占位
    return sendHtml(res, 200, `<!doctype html><meta charset="utf-8"><title>Mock 知乎授权</title>
<body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem">
<h1>Mock 知乎授权页</h1><p>这是本地假知乎，不会连接真实账号。</p>
<p><a href="${escapeHtml(approve)}">同意授权</a> · <a href="${escapeHtml(deny)}">拒绝</a></p></body>`);
  }

  async function accessToken(req, res) {
    const form = new URLSearchParams(await readBody(req));
    calls.push({ endpoint: 'access_token', form: Object.fromEntries(form) });
    const code = form.get('code') || '';
    const redirectUri = codes.get(code);
    codes.delete(code); // 授权码一次性
    const ok = form.get('app_id') === appId && form.get('app_key') === appKey
      && form.get('grant_type') === 'authorization_code' && redirectUri && form.get('redirect_uri') === redirectUri;
    if (!ok) return sendJson(res, 400, { code: 40001, message: 'invalid authorization code or app credentials' });
    const value = token();
    tokens.set(value, now() + expiresIn * 1000);
    return sendRaw(res, 200, wrap(JSON.stringify({ access_token: value, token_type: 'Bearer', expires_in: expiresIn })));
  }

  function user(req, res) {
    calls.push({ endpoint: 'user' });
    if (!tokenValid(bearer(req))) return sendJson(res, 401, { code: 401, message: 'invalid token' });
    return sendRaw(res, 200, wrap(MOCK_USER_JSON()));
  }

  function userData(req, res, kind) {
    calls.push({ endpoint: kind, oauthToken: req.headers['x-oauth-token'] ? 'present' : 'missing' });
    if (bearer(req) !== accessSecret || !tokenValid(req.headers['x-oauth-token'])
        || !req.headers['x-request-timestamp']) {
      return sendJson(res, 200, { Code: 20001, Message: 'auth failed', Data: null });
    }
    const items = kind === 'contents' ? MOCK_CONTENTS : [];
    const Data = kind === 'collections' ? { Items: items } : { Items: items, Paging: { IsEnd: true, Totals: items.length } };
    return sendJson(res, 200, { Code: 0, Message: 'success', Data });
  }

  return {
    calls,
    /** 已发出的 Token，只给测试检查“Token 没有漏到浏览器”用。 */
    issuedTokens: () => [...tokens.keys()],
    /** 让所有已发 Token 立刻过期，用来测会话失效。 */
    expireAllTokens() {
      for (const key of tokens.keys()) tokens.set(key, 0);
    },
    /** 处理请求；不是 Mock 路由时返回 false。 */
    async handle(req, res, url) {
      const p = url.pathname;
      if (req.method === 'GET' && p === `${oauthPrefix}/authorize`) return authorize(req, res, url), true;
      if (req.method === 'POST' && p === `${oauthPrefix}/access_token`) return await accessToken(req, res), true;
      if (req.method === 'GET' && p === `${oauthPrefix}/user`) return user(req, res), true;
      const match = /^\/api\/v1\/user\/(contents|followees|collections)$/.exec(p.slice(developerPrefix.length));
      if (req.method === 'GET' && p.startsWith(developerPrefix) && match) return userData(req, res, match[1]), true;
      return false;
    },
  };
}
