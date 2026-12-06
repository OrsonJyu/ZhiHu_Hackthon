// 飞书文档：用我们在飞书开放平台建的企业自建应用拿作者的授权（D031）。自建应用只有本企业的成员能授权，
// 读得到的是作者本人在飞书里看得到的文档。授权和换令牌的地址照官方 lark-openapi-mcp 的写法。
// 文档：https://open.feishu.cn/document/authentication-management/access-token/get-user-access-token
const BASE = "https://open.feishu.cn/open-apis";
// 令牌不对或过期（2 小时）的错误码：调用方据此请作者重新连接
const EXPIRED = [99991663, 99991668, 99991677];
const DOC_TYPES = ["doc", "docx"];

export function feishuClient(env, doFetch = fetch) {
  const { FEISHU_APP_ID: id, FEISHU_APP_SECRET: secret, FEISHU_REDIRECT_URI: redirect } = env;
  const configured = !!(id && secret && redirect);
  async function request(path, token, body) {
    const r = await doFetch(BASE + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body && JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    const result = await r.json().catch(() => ({}));
    // 飞书出错时 HTTP 状态可能还是 200，要看 code。只带状态码和错误码，不带凭证
    if (!r.ok || result.code) {
      throw Object.assign(new Error(`飞书请求失败 ${r.status} ${result.code ?? ""}`.trim()), { status: r.status, code: result.code, expired: EXPIRED.includes(result.code) });
    }
    return result;
  }
  const doc = (token, title, edited) => ({ id: token, title: String(title || "").slice(0, 160) || "无标题", ...(edited ? { edited } : {}) });
  return {
    configured,
    redirect,
    // 不带 scope：授予应用在开发者后台开通的全部用户身份权限
    authorize(state) {
      return BASE + "/authen/v1/authorize?" + new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: redirect, state });
    },
    // shortcut: 只存访问令牌，2 小时后过期就请作者重新连接；要无感续期再开 offline_access、存 refresh_token
    async exchange(code) {
      const result = await request("/authen/v2/oauth/token", null, {
        grant_type: "authorization_code", client_id: id, client_secret: secret, code, redirect_uri: redirect,
      });
      if (typeof result.access_token !== "string" || !result.access_token) throw new Error("飞书授权失败");
      return result.access_token;
    },
    // 没有 query：云空间根目录里最近编辑的文档；有 query：按关键词搜作者看得到的文档。只留文档，最多 8 篇
    // shortcut: 知识库（wiki）里的文档搜不到也列不出；要读再加 wiki 的节点接口
    async recent(token, query) {
      if (query) {
        const { data } = await request("/suite/docs-api/search/object", token, { search_key: query, count: 20, docs_types: ["doc"] });
        return (data?.docs_entities || []).filter(d => DOC_TYPES.includes(d.docs_type)).slice(0, 8).map(d => doc(d.docs_token, d.title));
      }
      const { data } = await request("/drive/v1/files?" + new URLSearchParams({ order_by: "EditedTime", direction: "DESC" }), token);
      return (data?.files || []).filter(f => DOC_TYPES.includes(f.type)).slice(0, 8)
        .map(f => doc(f.token, f.name, f.modified_time && new Date(Number(f.modified_time) * 1000).toISOString()));
    },
    async read(token, id, max = 4000) {
      const { data } = await request(`/docx/v1/documents/${encodeURIComponent(id)}/raw_content`, token);
      const text = String(data?.content || "");
      return { text: text.slice(0, max), truncated: text.length > max };
    },
  };
}
