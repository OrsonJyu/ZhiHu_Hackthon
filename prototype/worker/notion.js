const BASE = "https://api.notion.com/v1";
export const NOTION_CALLBACK = "/api/notion/callback";
export const NOTION_COOKIE = "zhixin_notion_oauth";
export const NOTION_STATE_MS = 10 * 60 * 1000;

export function notionClient(env, doFetch = fetch) {
  const { NOTION_CLIENT_ID: id, NOTION_CLIENT_SECRET: secret, NOTION_REDIRECT_URI: redirect } = env;
  const configured = !!(id && secret && redirect);
  async function request(path, authorization, body) {
    const r = await doFetch(BASE + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: authorization, "Notion-Version": "2026-03-11", "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      // Workers 默认不支持 "error"；"manual" 同样不跟随跳转，3xx 不算 ok，下面按失败处理
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    // 只带状态码和 Notion 的错误码（如 invalid_client），不带凭证，便于排查
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      throw new Error(`Notion 请求失败 ${r.status} ${e.error || e.code || ""}`.trim());
    }
    return r.json();
  }
  return {
    configured,
    redirect,
    authorize(state) {
      const query = new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", owner: "user", state });
      return BASE + "/oauth/authorize?" + query;
    },
    async exchange(code) {
      const result = await request("/oauth/token", "Basic " + btoa(id + ":" + secret), {
        grant_type: "authorization_code", code, redirect_uri: redirect,
      });
      if (typeof result.access_token !== "string" || !result.access_token) throw new Error("Notion 授权失败");
      return result.access_token;
    },
    // 作废一个授权（作者在网页上点了“断开”）。Notion 那边作废不了也不拦：我们这边的令牌已经删掉了
    async revoke(token) {
      await request("/oauth/revoke", "Basic " + btoa(id + ":" + secret), { token });
    },
    async recent(token) {
      const { results } = await request("/search", "Bearer " + token, {
        page_size: 8, filter: { property: "object", value: "page" },
        sort: { timestamp: "last_edited_time", direction: "descending" },
      });
      return results.slice(0, 8).map(p => {
        const title = Object.values(p.properties || {}).find(v => v.type === "title");
        const name = (title?.title || []).map(part => part.plain_text || "").join("").slice(0, 160);
        return { id: p.id, title: name || "无标题", edited: p.last_edited_time };
      });
    },
    async read(token, id) {
      const { markdown, truncated } = await request("/pages/" + encodeURIComponent(id) + "/markdown", "Bearer " + token);
      return { text: markdown.slice(0, 4000), truncated: !!truncated || markdown.length > 4000 };
    },
  };
}
