// 知乎 OAuth：授权地址、授权码换 Token、读取登录用户基础信息。
// 协议依据官方 zhihu-cli Skill 的 references/oauth.md、hackathon-oauth.md、
// hackathon-user-profile-api.md（知乎 2077 项目 2026-05 实测的协议偏差已按文档处理）。

import { idToString, parseJsonLossless } from './json.js';

export class ZhihuApiError extends Error {
  /**
   * @param {string} message 不含任何 Token 或密钥
   * @param {{status?: number, kind?: 'auth'|'rate_limit'|'quota'|'upstream'|'protocol'}} info
   */
  constructor(message, { status = 0, kind = 'upstream' } = {}) {
    super(message);
    this.status = status;
    this.kind = kind;
  }
}

const DEFAULT_EXPIRES_IN = 3600;

/** 授权页地址。会带上 state，但知乎目前不回传它，见 app.js 里的登录关联校验。 */
export function buildAuthorizeUrl(config, state) {
  const url = new URL(`${config.oauthBase}/authorize`);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('app_id', config.appId);
  url.searchParams.set('response_type', 'code');
  if (state) url.searchParams.set('state', state);
  return url.toString();
}

/** 回调参数实测叫 authorization_code；兼容可能的协议修订，也接受 code。 */
export function readAuthorizationCode(searchParams) {
  return searchParams.get('authorization_code') || searchParams.get('code') || '';
}

async function requestJson(url, init, timeoutMs) {
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const kind = error?.name === 'TimeoutError' ? '超时' : '网络错误';
    throw new ZhihuApiError(`请求知乎接口${kind}`, { kind: 'upstream' });
  }
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = parseJsonLossless(text);
    } catch {
      throw new ZhihuApiError(`知乎接口返回的不是 JSON（HTTP ${response.status}）`,
        { status: response.status, kind: 'protocol' });
    }
  }
  return { status: response.status, body };
}

function pickPayload(body, isValid) {
  // 成功体可能在顶层，也可能包在 data 里；业务 code 20000 表示成功，不当错误。
  if (body && typeof body === 'object') {
    if (isValid(body)) return body;
    if (body.data && typeof body.data === 'object' && isValid(body.data)) return body.data;
  }
  return null;
}

/** 用授权码换 OAuth access_token。只在服务端调用。 */
export async function exchangeCode(config, code) {
  const form = new URLSearchParams({
    app_id: config.appId,
    app_key: config.appKey,
    grant_type: 'authorization_code',
    redirect_uri: config.redirectUri,
    code,
  });
  const { status, body } = await requestJson(`${config.oauthBase}/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
  }, config.requestTimeoutMs);

  const payload = pickPayload(body, (b) => typeof b.access_token === 'string' && b.access_token);
  if (!payload) {
    const kind = status === 401 || status === 403 ? 'auth' : 'protocol';
    throw new ZhihuApiError(`换取 Token 失败（HTTP ${status}）`, { status, kind });
  }
  const expiresIn = Number(payload.expires_in);
  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type || 'Bearer',
    expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : DEFAULT_EXPIRES_IN,
  };
}

/** 读取当前授权用户的基础信息。只返回应用需要的字段，不带邮箱和手机号。 */
export async function fetchUser(config, accessToken) {
  const { status, body } = await requestJson(`${config.oauthBase}/user`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  }, config.requestTimeoutMs);

  if (status === 401 || status === 403) {
    throw new ZhihuApiError('OAuth Token 无效或已过期', { status, kind: 'auth' });
  }
  const payload = pickPayload(body, (b) => idToString(b.uid) || (typeof b.hash_id === 'string' && b.hash_id));
  if (!payload) {
    throw new ZhihuApiError(`读取知乎用户信息失败（HTTP ${status}）`, { status, kind: 'protocol' });
  }
  return {
    uid: idToString(payload.uid),
    hashId: typeof payload.hash_id === 'string' ? payload.hash_id : '',
    fullname: payload.fullname || '',
    headline: payload.headline || '',
    avatar: payload.avatar_path || '',
    gender: payload.gender || 'unknown',
  };
}
