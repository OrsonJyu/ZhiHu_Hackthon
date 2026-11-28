// 知乎开放平台用户数据 API：代表登录用户读取创作列表（标题 + 摘要）、关注、近期收藏。
// 需要 Access Secret（鉴权调用方）+ X-OAuth-Token（指明被代表的用户）。
// 本人全文、评论、统计只认 Access Secret 本人，不能通过 OAuth 切换身份，这里不提供。

import { ZhihuApiError } from './oauth.js';
import { parseJsonLossless } from './json.js';

const ENDPOINTS = {
  contents: {
    path: '/api/v1/user/contents',
    query: (q) => ({
      ContentType: ['all', 'answer', 'article', 'zvideo', 'pin', 'question'].includes(q.type) ? q.type : 'all',
      SortField: q.sort === 'like_count' ? 'like_count' : 'ts',
      Offset: q.offset,
      Limit: q.limit,
    }),
  },
  followees: { path: '/api/v1/user/followees', query: (q) => ({ Offset: q.offset, Limit: q.limit }) },
  collections: { path: '/api/v1/user/collections', query: (q) => ({ Limit: q.limit }) },
};

export const USER_DATA_KINDS = Object.keys(ENDPOINTS);

function clampLimit(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? String(Math.min(n, 50)) : '20';
}

function cleanOffset(value) {
  return /^\d{1,19}$/.test(String(value || '')) ? String(value) : '';
}

const CODE_KIND = { 20001: 'auth', 30001: 'rate_limit', 30002: 'quota' };

/**
 * @param {'contents'|'followees'|'collections'} kind
 * @param {{type?: string, sort?: string, offset?: string, limit?: string}} query 来自浏览器，已在此清洗
 */
export async function fetchUserData(config, oauthToken, kind, query = {}) {
  const endpoint = ENDPOINTS[kind];
  if (!endpoint) throw new ZhihuApiError(`不支持的数据类型：${kind}`, { kind: 'protocol' });

  const params = endpoint.query({
    type: query.type, sort: query.sort, offset: cleanOffset(query.offset), limit: clampLimit(query.limit),
  });
  const url = new URL(`${config.developerBase}${endpoint.path}`);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);

  let response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${config.accessSecret}`,
        'X-OAuth-Token': oauthToken,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
  } catch {
    throw new ZhihuApiError('请求知乎用户数据接口失败', { kind: 'upstream' });
  }

  const status = response.status;
  let body;
  try {
    body = parseJsonLossless(await response.text());
  } catch {
    throw new ZhihuApiError(`用户数据接口返回的不是 JSON（HTTP ${status}）`, { status, kind: 'protocol' });
  }
  if (status === 401 || status === 403) {
    throw new ZhihuApiError('用户数据接口鉴权失败', { status, kind: 'auth' });
  }
  if (!body || body.Code !== 0) {
    const kindOfError = CODE_KIND[body?.Code] || 'upstream';
    throw new ZhihuApiError(`用户数据接口返回错误 ${body?.Code ?? ''}（HTTP ${status}）`.trim(),
      { status, kind: kindOfError });
  }
  const data = body.Data || {};
  return { items: Array.isArray(data.Items) ? data.Items : [], paging: data.Paging || null };
}
