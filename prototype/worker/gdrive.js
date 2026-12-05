// Google Drive：作者在 Google 的授权页同意后，服务端只存刷新令牌；知新 agent 每次运行拿它换一个一小时的访问令牌，
// 经 Google 官方的 Drive MCP 服务器搜文件、读文件（D029）。用 /mcp/v1self 那一套：不需要中途弹窗确认，适合在服务端跑的 agent
const MCP = "https://drivemcp.googleapis.com/mcp/v1self";
const OAUTH = "https://oauth2.googleapis.com";
export const GOOGLE_CALLBACK = "/api/google/callback";
export const GOOGLE_COOKIE = "zhixin_google_oauth";
const SCOPES = ["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/drive.file"];

export function gdriveClient(env, doFetch = fetch) {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, GOOGLE_REDIRECT_URI: redirect } = env;
  const configured = !!(id && secret && redirect);
  const form = (path, params) => doFetch(OAUTH + path, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params),
    redirect: "manual", signal: AbortSignal.timeout(10000),
  });
  async function token(params) {
    const r = await form("/token", { client_id: id, client_secret: secret, ...params });
    const d = await r.json().catch(() => ({}));
    // 只带状态码和 Google 的错误码（如 invalid_grant），不带凭证
    if (!r.ok || typeof d.access_token !== "string") throw new Error(`Google 授权失败 ${r.status} ${d.error || ""}`.trim());
    return d;
  }
  return {
    configured,
    redirect,
    authorize(state) {
      // offline + consent：每次都拿到刷新令牌
      return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: id, redirect_uri: redirect, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state,
      });
    },
    async exchange(code) {
      const d = await token({ grant_type: "authorization_code", code, redirect_uri: redirect });
      // 授权页上作者可以只勾一部分；没给读云盘的权限就当没连上
      if (!String(d.scope || "").split(" ").includes(SCOPES[0]) || !d.refresh_token) throw new Error("Google 授权不全");
      return d.refresh_token;
    },
    async access(refreshToken) {
      return (await token({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token;
    },
    // 作废授权（作者点了“断开”）。Google 那边作废不了也不拦：我们这边的令牌已经删掉了
    async revoke(refreshToken) {
      await form("/revoke", { token: refreshToken });
    },
    // 调 Drive MCP 的一个工具，返回它的结构化结果（search_files 是 {files}，read_file_content 是 {title, fileContent}）。
    // 工具自己报的错（比如搜索语法不对）返回 {error}，让模型改了再试
    async call(accessToken, name, args) {
      const r = await doFetch(MCP, {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        redirect: "manual", signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) throw new Error(`Drive MCP 请求失败 ${r.status}`);
      const raw = await r.text();
      // 可能直接回 JSON，也可能按 SSE 回 data: 行
      const msg = raw.trim().startsWith("{") ? JSON.parse(raw)
        : raw.split("\n").filter(l => l.startsWith("data:")).map(l => JSON.parse(l.slice(5))).find(m => m.id === 1);
      if (!msg || msg.error) throw new Error(`Drive MCP 出错 ${msg?.error?.code ?? "no result"}`);
      const text = (msg.result?.content || []).filter(c => c.type === "text").map(c => c.text).join("\n");
      if (msg.result?.isError) return { error: "Drive 报错：" + text.slice(0, 500) };
      if (msg.result?.structuredContent) return msg.result.structuredContent;
      try { return JSON.parse(text); } catch (e) { throw new Error("Drive MCP 返回的不是 JSON"); }
    },
  };
}
